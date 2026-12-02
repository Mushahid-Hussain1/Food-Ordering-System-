import { useCallback, useEffect, useRef, useState } from 'react'
import AdminCategories from '../components/admin/AdminCategories'
import AdminCoupons from '../components/admin/AdminCoupons'
import AdminCustomers from '../components/admin/AdminCustomers'
import AdminOrders from '../components/admin/AdminOrders'
import AdminOverview from '../components/admin/AdminOverview'
import AdminProducts from '../components/admin/AdminProducts'
import AdminReviews from '../components/admin/AdminReviews'
import AdminSettings from '../components/admin/AdminSettings'
import OrderEditor from '../components/admin/OrderEditor'
import Icon, { type IconName } from '../components/Icon'
import ProductForm from '../components/ProductForm'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import { useToast } from '../context/ToastContext'
import { useProducts } from '../hooks/useProducts'
import {
  adminCreateOrder,
  adminDeleteOrder,
  adminUpdateOrder,
  fetchAllOrders,
  subscribeToOrders,
  updateOrderStatus,
  updatePaymentStatus,
} from '../services/orderService'
import { createProduct, deleteProduct, fetchProducts, updateProduct } from '../services/productService'
import { fetchProfiles, updateProfileRole } from '../services/profileService'
import type { AdminOrderDraft, Order, OrderStatus, PaymentStatus, Product, ProductInput, Profile, Role } from '../types'
import { ACTIVE_STATUSES, PAYMENT_STATUS_META, STATUS_META } from '../utils/constants'
import { getErrorMessage, shortId } from '../utils/format'
import { printReceipt } from '../utils/receipt'

type Tab = 'overview' | 'orders' | 'products' | 'categories' | 'coupons' | 'reviews' | 'customers' | 'settings'

export default function AdminPage() {
  const { user } = useAuth()
  const { showToast } = useToast()
  const { settings } = useStore()
  const [tab, setTab] = useState<Tab>('overview')

  // ---------------- Data ----------------
  const { products, setProducts, loading: productsLoading, error: productsError, reload: reloadProducts } = useProducts()

  const [orders, setOrders] = useState<Order[]>([])
  const [ordersLoading, setOrdersLoading] = useState(true)
  const [ordersError, setOrdersError] = useState<string | null>(null)

  const [customers, setCustomers] = useState<Profile[]>([])
  const [customersLoading, setCustomersLoading] = useState(true)
  const [customersError, setCustomersError] = useState<string | null>(null)

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) {
      setOrdersLoading(true)
      setOrdersError(null)
    }
    try {
      setOrders(await fetchAllOrders())
    } catch (err) {
      if (!silent) setOrdersError(getErrorMessage(err))
    } finally {
      if (!silent) setOrdersLoading(false)
    }
  }, [])

  const loadCustomers = useCallback(async () => {
    setCustomersLoading(true)
    setCustomersError(null)
    try {
      setCustomers(await fetchProfiles())
    } catch (err) {
      setCustomersError(getErrorMessage(err))
    } finally {
      setCustomersLoading(false)
    }
  }, [])

  /** Re-reads stock levels without showing a loader */
  const refreshProducts = useCallback(async () => {
    try {
      setProducts(await fetchProducts())
    } catch {
      /* the table keeps showing the last known values */
    }
  }, [setProducts])

  useEffect(() => {
    loadOrders()
    loadCustomers()
  }, [loadOrders, loadCustomers])

  // ---------------- Realtime: new orders & changes ----------------
  const reloadTimer = useRef<number | undefined>(undefined)
  useEffect(() => {
    const unsubscribe = subscribeToOrders((change) => {
      if (change.eventType === 'INSERT' && (change.new as Partial<Order>).source === 'online') {
        showToast('🔔 New order received!', 'success')
      }
      // Several events can arrive together (e.g. insert + update) — reload once
      window.clearTimeout(reloadTimer.current)
      reloadTimer.current = window.setTimeout(() => {
        loadOrders(true)
        refreshProducts()
      }, 400)
    })
    return () => {
      window.clearTimeout(reloadTimer.current)
      unsubscribe()
    }
  }, [loadOrders, refreshProducts, showToast])

  // ---------------- Orders ----------------
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingOrder, setEditingOrder] = useState<Order | null>(null)
  const [editorSaving, setEditorSaving] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [customerFilter, setCustomerFilter] = useState<{ id: string; name: string } | null>(null)

  function openOrderEditor(order: Order | null) {
    setEditingOrder(order)
    setEditorError(null)
    setEditorOpen(true)
  }

  async function handleSaveOrder(draft: AdminOrderDraft) {
    setEditorSaving(true)
    setEditorError(null)
    try {
      if (editingOrder) {
        await adminUpdateOrder(editingOrder.id, draft)
        showToast(`Order ${shortId(editingOrder.id)} updated`, 'success')
      } else {
        const id = await adminCreateOrder(draft)
        showToast(`Order ${shortId(id)} created`, 'success')
      }
      setEditorOpen(false)
      await Promise.all([loadOrders(true), refreshProducts()])
    } catch (err) {
      setEditorError(getErrorMessage(err))
    } finally {
      setEditorSaving(false)
    }
  }

  async function handleStatusChange(order: Order, status: OrderStatus) {
    if (status === 'cancelled' && !window.confirm('Cancel this order? Its items will go back into stock.')) return
    setBusyOrderId(order.id)
    try {
      await updateOrderStatus(order.id, status)
      await loadOrders(true) // payment status may also change (delivered = paid)
      if (status === 'cancelled') refreshProducts()
      showToast(`Order ${shortId(order.id)} → ${STATUS_META[status].label}`, 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handlePaymentChange(order: Order, paymentStatus: PaymentStatus) {
    setBusyOrderId(order.id)
    try {
      await updatePaymentStatus(order.id, paymentStatus)
      setOrders((current) => current.map((o) => (o.id === order.id ? { ...o, payment_status: paymentStatus } : o)))
      showToast(`Payment marked as ${PAYMENT_STATUS_META[paymentStatus].label}`, 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyOrderId(null)
    }
  }

  async function handleDeleteOrder(order: Order) {
    const active = ACTIVE_STATUSES.includes(order.status)
    const message = `Permanently delete order ${shortId(order.id)}?${active ? ' Its items will go back into stock.' : ''}`
    if (!window.confirm(message)) return
    setBusyOrderId(order.id)
    try {
      await adminDeleteOrder(order.id)
      setOrders((current) => current.filter((o) => o.id !== order.id))
      if (active) refreshProducts()
      showToast('Order deleted', 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyOrderId(null)
    }
  }

  // ---------------- Products ----------------
  const [busyProductId, setBusyProductId] = useState<string | null>(null)
  const [productFormOpen, setProductFormOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [productTemplate, setProductTemplate] = useState<Product | null>(null)
  const [productSaving, setProductSaving] = useState(false)

  function openProductForm(product: Product | null, template: Product | null = null) {
    setEditingProduct(product)
    setProductTemplate(template)
    setProductFormOpen(true)
  }

  async function handleSaveProduct(input: ProductInput) {
    setProductSaving(true)
    try {
      if (editingProduct) {
        const updated = await updateProduct(editingProduct.id, input)
        setProducts((current) => current.map((p) => (p.id === updated.id ? updated : p)))
        showToast(`${updated.name} updated`, 'success')
      } else {
        const created = await createProduct(input)
        setProducts((current) => [...current, created])
        showToast(`${created.name} added to the menu`, 'success')
      }
      setProductFormOpen(false)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setProductSaving(false)
    }
  }

  async function handleDeleteProduct(product: Product) {
    if (!window.confirm(`Delete "${product.name}" from the menu? Past orders keep their history.`)) return
    setBusyProductId(product.id)
    try {
      await deleteProduct(product.id)
      setProducts((current) => current.filter((p) => p.id !== product.id))
      showToast(`${product.name} deleted`, 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyProductId(null)
    }
  }

  async function handleQuickUpdate(product: Product, changes: Partial<ProductInput>) {
    setBusyProductId(product.id)
    try {
      const updated = await updateProduct(product.id, changes)
      setProducts((current) => current.map((p) => (p.id === updated.id ? updated : p)))
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyProductId(null)
    }
  }

  // ---------------- Customers ----------------
  const [busyCustomerId, setBusyCustomerId] = useState<string | null>(null)

  async function handleRoleChange(customer: Profile, role: Role) {
    const label = role === 'admin' ? 'give admin access to' : 'remove admin access from'
    if (!window.confirm(`Are you sure you want to ${label} ${customer.full_name || customer.email}?`)) return
    setBusyCustomerId(customer.id)
    try {
      await updateProfileRole(customer.id, role)
      setCustomers((current) => current.map((c) => (c.id === customer.id ? { ...c, role } : c)))
      showToast('Role updated', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyCustomerId(null)
    }
  }

  function viewCustomerOrders(customer: Profile) {
    setCustomerFilter({ id: customer.id, name: customer.full_name || customer.email || 'Customer' })
    setTab('orders')
  }

  // ---------------- Render ----------------
  const activeCount = orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length
  const tabs: { id: Tab; label: string; icon: IconName; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: 'chart' },
    { id: 'orders', label: 'Orders', icon: 'box', count: activeCount },
    { id: 'products', label: 'Menu', icon: 'cart', count: products.length },
    { id: 'categories', label: 'Categories', icon: 'grid' },
    { id: 'coupons', label: 'Promo codes', icon: 'tag' },
    { id: 'reviews', label: 'Reviews', icon: 'message' },
    { id: 'customers', label: 'Customers', icon: 'user', count: customers.length },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ]

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>Admin dashboard</h1>
          <p className="muted">
            <span className="live-dot" /> Live — new orders appear automatically.
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => openOrderEditor(null)}>
          <Icon name="plus" size={18} /> New order
        </button>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            <Icon name={t.icon} size={16} /> {t.label}
            {t.count !== undefined && t.count > 0 && <span className="tab-count">{t.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <AdminOverview
          orders={orders}
          products={products}
          customers={customers}
          onOpenOrders={() => setTab('orders')}
          onOpenProducts={() => setTab('products')}
        />
      )}

      {tab === 'orders' && (
        <AdminOrders
          orders={orders}
          loading={ordersLoading}
          error={ordersError}
          busyId={busyOrderId}
          customerFilter={customerFilter}
          onClearCustomer={() => setCustomerFilter(null)}
          onReload={() => loadOrders()}
          onCreate={() => openOrderEditor(null)}
          onEdit={openOrderEditor}
          onDelete={handleDeleteOrder}
          onStatusChange={handleStatusChange}
          onPaymentChange={handlePaymentChange}
          onPrint={(order) => printReceipt(order, settings)}
        />
      )}

      {tab === 'products' && (
        <AdminProducts
          products={products}
          loading={productsLoading}
          error={productsError}
          busyId={busyProductId}
          onReload={reloadProducts}
          onCreate={() => openProductForm(null)}
          onEdit={(p) => openProductForm(p)}
          onDuplicate={(p) => openProductForm(null, p)}
          onDelete={handleDeleteProduct}
          onQuickUpdate={handleQuickUpdate}
        />
      )}

      {tab === 'categories' && <AdminCategories products={products} onRenamed={refreshProducts} />}

      {tab === 'coupons' && <AdminCoupons />}

      {tab === 'reviews' && <AdminReviews products={products} onChanged={refreshProducts} />}

      {tab === 'settings' && <AdminSettings />}

      {tab === 'customers' && (
        <AdminCustomers
          customers={customers}
          orders={orders}
          currentUserId={user?.id ?? null}
          loading={customersLoading}
          error={customersError}
          busyId={busyCustomerId}
          onReload={loadCustomers}
          onViewOrders={viewCustomerOrders}
          onRoleChange={handleRoleChange}
        />
      )}

      {editorOpen && (
        <OrderEditor
          key={editingOrder?.id ?? 'new'}
          order={editingOrder}
          products={products}
          customers={customers}
          saving={editorSaving}
          error={editorError}
          onSubmit={handleSaveOrder}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {productFormOpen && (
        <ProductForm
          key={editingProduct?.id ?? `new-${productTemplate?.id ?? ''}`}
          initial={editingProduct}
          template={productTemplate}
          saving={productSaving}
          onSubmit={handleSaveProduct}
          onCancel={() => setProductFormOpen(false)}
        />
      )}
    </div>
  )
}
