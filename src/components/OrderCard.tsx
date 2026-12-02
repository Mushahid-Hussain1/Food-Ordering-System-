import type { Order, OrderStatus, PaymentStatus } from '../types'
import { ALL_STATUSES, ORDER_STEPS, PAYMENT_STATUS_META, STATUS_META } from '../utils/constants'
import { formatDate, formatPrice, shortId } from '../utils/format'
import Icon from './Icon'
import StatusBadge from './StatusBadge'

interface OrderCardProps {
  order: Order
  highlight?: boolean
  busy?: boolean
  /** Admin view: customer info, status + payment selectors, edit / delete */
  admin?: boolean
  onStatusChange?: (order: Order, status: OrderStatus) => void
  onPaymentChange?: (order: Order, status: PaymentStatus) => void
  onEdit?: (order: Order) => void
  onDelete?: (order: Order) => void
  /** Customer view */
  onCancel?: (order: Order) => void
  onReorder?: (order: Order) => void
  onRate?: (order: Order) => void
  /** Already reviewed by this customer */
  rated?: boolean
  onPrint?: (order: Order) => void
}

export default function OrderCard({
  order,
  highlight,
  busy,
  admin,
  onStatusChange,
  onPaymentChange,
  onEdit,
  onDelete,
  onCancel,
  onReorder,
  onRate,
  rated,
  onPrint,
}: OrderCardProps) {
  const stepIndex = ORDER_STEPS.indexOf(order.status)
  const cancelled = order.status === 'cancelled'
  const delivered = order.status === 'delivered'
  const itemCount = order.order_items.reduce((sum, item) => sum + item.quantity, 0)
  const payment = PAYMENT_STATUS_META[order.payment_status]

  return (
    <article className={`order-card ${highlight ? 'is-highlighted' : ''} ${busy ? 'is-busy' : ''}`}>
      <header className="order-head">
        <div>
          <div className="order-id">
            Order {shortId(order.id)}
            {highlight && <span className="badge badge-success">New</span>}
            {admin && order.source === 'admin' && <span className="badge badge-neutral">Phone order</span>}
          </div>
          <div className="order-meta">
            <Icon name="clock" size={14} /> {formatDate(order.created_at)} · {itemCount} item{itemCount !== 1 && 's'}
          </div>
        </div>
        <div className="order-badges">
          <span className={`badge badge-${payment.tone}`}>{payment.label}</span>
          <StatusBadge status={order.status} />
        </div>
      </header>

      {!cancelled && (
        <ol className="order-progress" aria-label="Order progress">
          {ORDER_STEPS.map((step, i) => (
            <li key={step} className={i <= stepIndex ? 'done' : ''}>
              <span className="dot">{i < stepIndex ? <Icon name="check" size={12} /> : null}</span>
              <span className="step-label">{STATUS_META[step].label}</span>
            </li>
          ))}
        </ol>
      )}

      {admin && (
        <div className="order-customer">
          <span>
            <Icon name="user" size={14} /> {order.customer_name || 'Customer'}
            {!order.user_id && <em className="muted"> (walk-in)</em>}
          </span>
          <a href={`tel:${order.phone.replace(/\s/g, '')}`}>
            <Icon name="phone" size={14} /> {order.phone}
          </a>
        </div>
      )}

      <ul className="order-items">
        {order.order_items.map((item) => (
          <li key={item.id}>
            <span>
              <strong>{item.quantity}×</strong> {item.product_name}
            </span>
            <span>{formatPrice(item.unit_price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="order-address">
        <Icon name="pin" size={14} /> {order.address}
        {order.notes && <em> — “{order.notes}”</em>}
      </div>

      <footer className="order-foot">
        <div className="order-totals">
          <span>
            Subtotal {formatPrice(order.subtotal)} · Delivery{' '}
            {order.delivery_fee === 0 ? 'Free' : formatPrice(order.delivery_fee)} ·{' '}
            {order.discount > 0 && (
              <>
                <span className="text-success">
                  −{formatPrice(order.discount)}
                  {order.coupon_code ? ` (${order.coupon_code})` : ''}
                </span>{' '}
                ·{' '}
              </>
            )}
            {order.payment_method === 'cod' ? 'Cash on delivery' : 'Card on delivery'}
          </span>
          <strong>Total {formatPrice(order.total)}</strong>
        </div>

        <div className="order-actions">
          {onPrint && (
            <button className="icon-btn" onClick={() => onPrint(order)} aria-label="Print receipt" title="Print receipt">
              <Icon name="printer" size={18} />
            </button>
          )}
          {admin && onStatusChange && (
            <select
              className="input input-sm"
              value={order.status}
              disabled={busy || cancelled}
              onChange={(e) => onStatusChange(order, e.target.value as OrderStatus)}
              aria-label="Order status"
            >
              {ALL_STATUSES.map((status) => (
                <option key={status} value={status} disabled={status === 'cancelled' && delivered}>
                  {STATUS_META[status].label}
                </option>
              ))}
            </select>
          )}
          {admin && onPaymentChange && (
            <select
              className="input input-sm"
              value={order.payment_status}
              disabled={busy}
              onChange={(e) => onPaymentChange(order, e.target.value as PaymentStatus)}
              aria-label="Payment status"
            >
              {(Object.keys(PAYMENT_STATUS_META) as PaymentStatus[]).map((status) => (
                <option key={status} value={status}>
                  {PAYMENT_STATUS_META[status].label}
                </option>
              ))}
            </select>
          )}
          {admin && onEdit && !cancelled && !delivered && (
            <button className="icon-btn" onClick={() => onEdit(order)} disabled={busy} aria-label="Edit order" title="Edit order">
              <Icon name="edit" size={18} />
            </button>
          )}
          {admin && onDelete && (
            <button
              className="icon-btn danger"
              onClick={() => onDelete(order)}
              disabled={busy}
              aria-label="Delete order"
              title="Delete order"
            >
              <Icon name="trash" size={18} />
            </button>
          )}

          {!admin && onRate && delivered && (
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onRate(order)}>
              <Icon name="star" size={16} filled={rated} /> {rated ? 'Edit review' : 'Rate food'}
            </button>
          )}
          {!admin && onReorder && (cancelled || delivered) && (
            <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => onReorder(order)}>
              <Icon name="cart" size={16} /> Order again
            </button>
          )}
          {!admin && onCancel && order.status === 'pending' && (
            <button className="btn btn-danger-ghost btn-sm" disabled={busy} onClick={() => onCancel(order)}>
              {busy ? <span className="spinner spinner-sm" /> : 'Cancel order'}
            </button>
          )}
        </div>
      </footer>
    </article>
  )
}
