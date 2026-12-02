import { useMemo, useState } from 'react'
import type { Order, OrderStatus, PaymentStatus } from '../../types'
import { useDebounce } from '../../hooks/useDebounce'
import { ALL_STATUSES, PAYMENT_STATUS_META, STATUS_META } from '../../utils/constants'
import { downloadCsv, formatDate, formatPrice, shortId } from '../../utils/format'
import Icon from '../Icon'
import OrderCard from '../OrderCard'
import { EmptyState, ErrorState, PageLoader } from '../StateViews'

type StatusFilter = 'all' | 'active' | OrderStatus
type DateFilter = 'all' | 'today' | 'week'

interface AdminOrdersProps {
  orders: Order[]
  loading: boolean
  error: string | null
  busyId: string | null
  customerFilter: { id: string; name: string } | null
  onClearCustomer: () => void
  onReload: () => void
  onCreate: () => void
  onEdit: (order: Order) => void
  onDelete: (order: Order) => void
  onStatusChange: (order: Order, status: OrderStatus) => void
  onPaymentChange: (order: Order, status: PaymentStatus) => void
  onPrint: (order: Order) => void
}

export default function AdminOrders(props: AdminOrdersProps) {
  const { orders, loading, error, busyId, customerFilter, onClearCustomer, onReload, onCreate } = props
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('active')
  const [date, setDate] = useState<DateFilter>('all')
  const debounced = useDebounce(search, 250)

  const filtered = useMemo(() => {
    const q = debounced.trim().toLowerCase().replace(/^#/, '')
    const now = Date.now()
    return orders.filter((o) => {
      if (customerFilter && o.user_id !== customerFilter.id) return false
      if (status === 'active' && !['pending', 'preparing', 'out_for_delivery'].includes(o.status)) return false
      if (status !== 'all' && status !== 'active' && o.status !== status) return false
      const age = now - new Date(o.created_at).getTime()
      if (date === 'today' && new Date(o.created_at).toDateString() !== new Date().toDateString()) return false
      if (date === 'week' && age > 7 * 24 * 60 * 60 * 1000) return false
      if (!q) return true
      return (
        o.id.toLowerCase().startsWith(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.phone.replace(/\s/g, '').includes(q.replace(/\s/g, '')) ||
        o.address.toLowerCase().includes(q)
      )
    })
  }, [orders, debounced, status, date, customerFilter])

  function exportCsv() {
    const header = ['Order', 'Date', 'Customer', 'Phone', 'Address', 'Items', 'Subtotal', 'Delivery', 'Discount', 'Coupon', 'Total', 'Status', 'Payment', 'Method', 'Source']
    const rows = filtered.map((o) => [
      shortId(o.id),
      formatDate(o.created_at),
      o.customer_name,
      o.phone,
      o.address,
      o.order_items.map((i) => `${i.quantity}x ${i.product_name}`).join('; '),
      o.subtotal,
      o.delivery_fee,
      o.discount,
      o.coupon_code ?? '',
      o.total,
      STATUS_META[o.status].label,
      PAYMENT_STATUS_META[o.payment_status].label,
      o.payment_method === 'cod' ? 'Cash' : 'Card',
      o.source === 'admin' ? 'Phone/Admin' : 'Online',
    ])
    downloadCsv(`orders-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows])
  }

  const filteredTotal = filtered.filter((o) => o.status !== 'cancelled').reduce((sum, o) => sum + o.total, 0)

  const statusOptions: { value: StatusFilter; label: string }[] = [
    { value: 'active', label: 'Active' },
    { value: 'all', label: 'All' },
    ...ALL_STATUSES.map((s) => ({ value: s as StatusFilter, label: STATUS_META[s].label })),
  ]

  return (
    <>
      <div className="admin-toolbar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search order #, customer, phone or address"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search orders"
          />
        </div>
        <select className="input toolbar-select" value={date} onChange={(e) => setDate(e.target.value as DateFilter)} aria-label="Date range">
          <option value="all">All time</option>
          <option value="today">Today</option>
          <option value="week">Last 7 days</option>
        </select>
        <button className="btn btn-outline" onClick={onReload} title="Refresh">
          ↻
        </button>
        <button className="btn btn-outline" onClick={exportCsv} disabled={filtered.length === 0} title="Download as CSV (Excel)">
          <Icon name="download" size={18} /> Export
        </button>
        <button className="btn btn-primary" onClick={onCreate}>
          <Icon name="plus" size={18} /> New order
        </button>
      </div>

      <div className="chips">
        {customerFilter && (
          <button className="chip active" onClick={onClearCustomer}>
            Customer: {customerFilter.name} ✕
          </button>
        )}
        {statusOptions.map((opt) => (
          <button key={opt.value} className={`chip ${status === opt.value ? 'active' : ''}`} onClick={() => setStatus(opt.value)}>
            {opt.label}
          </button>
        ))}
      </div>

      {loading ? (
        <PageLoader label="Loading orders…" />
      ) : error ? (
        <ErrorState message={error} onRetry={onReload} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="box"
          title="No orders found"
          message={orders.length === 0 ? 'Orders will appear here as soon as customers place them.' : 'Try another filter or search.'}
        />
      ) : (
        <>
          <p className="result-count muted">
            {filtered.length} order{filtered.length !== 1 && 's'} · {formatPrice(filteredTotal)} (excl. cancelled)
          </p>
          <div className="order-list">
            {filtered.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                admin
                busy={busyId === order.id}
                onStatusChange={props.onStatusChange}
                onPaymentChange={props.onPaymentChange}
                onEdit={props.onEdit}
                onDelete={props.onDelete}
                onPrint={props.onPrint}
              />
            ))}
          </div>
        </>
      )}
    </>
  )
}
