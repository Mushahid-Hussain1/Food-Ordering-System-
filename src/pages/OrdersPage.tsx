import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import OrderCard from '../components/OrderCard'
import ReviewModal from '../components/ReviewModal'
import { EmptyState, ErrorState, PageLoader } from '../components/StateViews'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useStore } from '../context/StoreContext'
import { useToast } from '../context/ToastContext'
import { cancelOrder, fetchMyOrders, subscribeToOrders } from '../services/orderService'
import { fetchProducts } from '../services/productService'
import { fetchMyReviews, submitReview } from '../services/storeService'
import type { Order, Review } from '../types'
import { ACTIVE_STATUSES, STATUS_META } from '../utils/constants'
import { getErrorMessage, shortId } from '../utils/format'
import { printReceipt } from '../utils/receipt'

export default function OrdersPage() {
  const { user } = useAuth()
  const { addManyToCart } = useCart()
  const { showToast } = useToast()
  const { settings } = useStore()
  const location = useLocation()
  const navigate = useNavigate()
  const placedOrderId = (location.state as { placedOrderId?: string } | null)?.placedOrderId

  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [reviews, setReviews] = useState<Review[]>([])
  const [ratingOrder, setRatingOrder] = useState<Order | null>(null)
  const [savingReview, setSavingReview] = useState(false)

  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let active = true
    fetchMyReviews(userId)
      .then((data) => {
        if (active) setReviews(data)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [userId])

  async function handleSubmitReviews(entries: { productId: string; rating: number; comment: string }[]) {
    if (!ratingOrder || !userId) return
    setSavingReview(true)
    try {
      for (const entry of entries) {
        await submitReview(ratingOrder.id, entry.productId, entry.rating, entry.comment)
      }
      setReviews(await fetchMyReviews(userId))
      setRatingOrder(null)
      showToast('Thanks for your feedback! ⭐', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setSavingReview(false)
    }
  }

  const load = useCallback(
    async (silent = false) => {
      if (!userId) return
      if (!silent) {
        setLoading(true)
        setError(null)
      }
      try {
        setOrders(await fetchMyOrders(userId))
      } catch (err) {
        if (!silent) setError(getErrorMessage(err))
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [userId],
  )

  useEffect(() => {
    load()
  }, [load])

  // Latest orders for the realtime callback (the event only carries the new row)
  const ordersRef = useRef<Order[]>([])
  useEffect(() => {
    ordersRef.current = orders
  }, [orders])

  // Live status updates from the restaurant
  useEffect(() => {
    if (!userId) return
    return subscribeToOrders((change) => {
      if (change.eventType === 'UPDATE') {
        const next = change.new as Partial<Order>
        const previous = ordersRef.current.find((o) => o.id === next.id)
        if (next.id && next.status && previous && previous.status !== next.status) {
          showToast(`Order ${shortId(next.id)}: ${STATUS_META[next.status].label}`, 'info')
        }
      }
      load(true)
    }, userId)
  }, [userId, load, showToast])

  async function handleCancel(order: Order) {
    if (!window.confirm('Cancel this order?')) return
    setBusyId(order.id)
    try {
      await cancelOrder(order.id)
      setOrders((current) => current.map((o) => (o.id === order.id ? { ...o, status: 'cancelled' } : o)))
      showToast('Order cancelled', 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function handleReorder(order: Order) {
    setBusyId(order.id)
    try {
      const products = await fetchProducts()
      const entries = order.order_items
        .map((item) => ({ product: products.find((p) => p.id === item.product_id), quantity: item.quantity }))
        .filter((e): e is { product: (typeof products)[number]; quantity: number } => Boolean(e.product))
      const removed = order.order_items.length - entries.length
      const skipped = await addManyToCart(entries)
      if (skipped.length > 0 || removed > 0) {
        showToast('Some items are unavailable or low in stock and were not fully added', 'info')
      } else {
        showToast('Items added to your cart', 'success')
      }
      navigate('/cart')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <PageLoader label="Loading your orders…" />

  const activeCount = orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length

  return (
    <div className="container section narrow">
      <div className="page-head">
        <div>
          <h1>My orders</h1>
          <p className="muted">
            {activeCount > 0
              ? `${activeCount} active order${activeCount > 1 ? 's' : ''} — status updates live.`
              : 'Track current orders and view your order history.'}
          </p>
        </div>
        <button className="btn btn-outline btn-sm" onClick={() => load()}>
          Refresh
        </button>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => load()} />
      ) : orders.length === 0 ? (
        <EmptyState
          icon="box"
          title="No orders yet"
          message="When you place an order it will show up here."
          action={
            <Link to="/menu" className="btn btn-primary">
              Start ordering
            </Link>
          }
        />
      ) : (
        <div className="order-list">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              highlight={order.id === placedOrderId}
              busy={busyId === order.id}
              onCancel={handleCancel}
              onReorder={handleReorder}
              onRate={setRatingOrder}
              rated={reviews.some((r) => r.order_id === order.id)}
              onPrint={(o) => printReceipt(o, settings)}
            />
          ))}
        </div>
      )}

      {ratingOrder && (
        <ReviewModal
          order={ratingOrder}
          existing={reviews}
          saving={savingReview}
          onSubmit={handleSubmitReviews}
          onClose={() => setRatingOrder(null)}
        />
      )}
    </div>
  )
}
