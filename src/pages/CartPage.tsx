import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence } from 'motion/react'
import CartItemRow from '../components/CartItemRow'
import Icon from '../components/Icon'
import SmartRecommendations from '../components/SmartRecommendations'
import { EmptyState, PageLoader } from '../components/StateViews'
import { useCart } from '../context/CartContext'
import { useStore } from '../context/StoreContext'
import { useToast } from '../context/ToastContext'
import type { CartItem } from '../types'
import { deliveryFeeFor, formatPrice, getErrorMessage } from '../utils/format'

export default function CartPage() {
  const { items, loading, subtotal, count, updateQuantity, removeItem } = useCart()
  const { showToast } = useToast()
  const { settings } = useStore()
  const navigate = useNavigate()
  const [busyId, setBusyId] = useState<string | null>(null)

  async function handleQuantity(item: CartItem, quantity: number) {
    setBusyId(item.id)
    try {
      await updateQuantity(item.id, quantity)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function handleRemove(item: CartItem) {
    setBusyId(item.id)
    try {
      await removeItem(item.id)
      showToast(`${item.product.name} removed`, 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <PageLoader label="Loading your cart…" />

  if (items.length === 0) {
    return (
      <div className="container section">
        <EmptyState
          icon="cart"
          title="Your cart is empty"
          message="Looks like you haven’t added anything yet. Let’s fix that!"
          action={
            <Link to="/menu" className="btn btn-primary">
              Browse the menu
            </Link>
          }
        />
      </div>
    )
  }

  const deliveryFee = deliveryFeeFor(subtotal, settings)
  const remainingForFree = Math.max(0, settings.free_delivery_threshold - subtotal)
  const progress = settings.free_delivery_threshold > 0 ? Math.min(100, (subtotal / settings.free_delivery_threshold) * 100) : 100
  const belowMinimum = subtotal < settings.min_order
  const hasProblem = items.some(
    (i) => !i.product.is_available || i.product.stock === 0 || i.quantity > i.product.stock,
  )

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>Your cart</h1>
          <p className="muted">
            {count} item{count !== 1 && 's'} ready for checkout
          </p>
        </div>
        <Link to="/menu" className="link-arrow">
          <Icon name="arrowLeft" size={16} /> Continue shopping
        </Link>
      </div>

      <div className="checkout-layout">
        <div className="cart-main">
          <ul className="card cart-list">
            <AnimatePresence initial={false}>
              {items.map((item) => (
                <CartItemRow
                  key={item.id}
                  item={item}
                  busy={busyId === item.id}
                  onQuantityChange={handleQuantity}
                  onRemove={handleRemove}
                />
              ))}
            </AnimatePresence>
          </ul>
          <SmartRecommendations
            title="Complete your meal"
            subtitle="Hand-picked add-ons that go perfectly with your order"
            limit={4}
            layout="cards"
            className="card cart-recs"
          />
        </div>

        <aside className="card summary-card">
          <h2>Order summary</h2>

          <div className="free-delivery">
            {remainingForFree > 0 ? (
              <span>
                Add <strong>{formatPrice(remainingForFree)}</strong> more for free delivery
              </span>
            ) : (
              <span className="text-success">
                <Icon name="check" size={14} /> You’ve unlocked free delivery!
              </span>
            )}
            <div className="progress">
              <div style={{ width: `${progress}%` }} />
            </div>
          </div>

          <dl className="summary-lines">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatPrice(subtotal)}</dd>
            </div>
            <div>
              <dt>Delivery fee</dt>
              <dd>{deliveryFee === 0 ? 'Free' : formatPrice(deliveryFee)}</dd>
            </div>
            <div className="summary-total">
              <dt>Total</dt>
              <dd>{formatPrice(subtotal + deliveryFee)}</dd>
            </div>
          </dl>

          <p className="small muted">Have a promo code? Apply it on the next step.</p>

          {hasProblem && <p className="text-danger small">Please fix the highlighted items before checkout.</p>}
          {belowMinimum && (
            <p className="text-danger small">
              Minimum order is {formatPrice(settings.min_order)} — add {formatPrice(settings.min_order - subtotal)} more.
            </p>
          )}
          {!settings.is_open && <p className="text-danger small">{settings.closed_message}</p>}

          <button
            className="btn btn-primary btn-lg btn-block"
            disabled={hasProblem || belowMinimum || !settings.is_open}
            onClick={() => navigate('/checkout')}
          >
            Proceed to checkout <Icon name="arrowRight" size={18} />
          </button>
        </aside>
      </div>
    </div>
  )
}
