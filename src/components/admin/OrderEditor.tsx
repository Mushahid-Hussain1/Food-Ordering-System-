import { useMemo, useState, type FormEvent } from 'react'
import { useStore } from '../../context/StoreContext'
import type { AdminOrderDraft, Order, OrderLine, PaymentMethod, Product, Profile } from '../../types'
import { deliveryFeeFor, formatPrice } from '../../utils/format'
import Icon from '../Icon'

interface OrderEditorProps {
  /** Pass an order to edit it, or null to create a new one */
  order: Order | null
  products: Product[]
  customers: Profile[]
  saving: boolean
  error: string | null
  onSubmit: (draft: AdminOrderDraft) => void
  onClose: () => void
}

const PHONE_PATTERN = /^\+?[0-9 -]{10,15}$/

export default function OrderEditor({ order, products, customers, saving, error, onSubmit, onClose }: OrderEditorProps) {
  const editing = order !== null
  const { settings } = useStore()

  // Quantities already reserved by this order (they go back to stock when it is saved)
  const reserved = useMemo(() => {
    const map = new Map<string, number>()
    order?.order_items.forEach((item) => {
      if (item.product_id) map.set(item.product_id, (map.get(item.product_id) ?? 0) + item.quantity)
    })
    return map
  }, [order])

  const [userId, setUserId] = useState<string | null>(order?.user_id ?? null)
  const [customerName, setCustomerName] = useState(order?.customer_name ?? '')
  const [phone, setPhone] = useState(order?.phone ?? '')
  const [address, setAddress] = useState(order?.address ?? '')
  const [notes, setNotes] = useState(order?.notes ?? '')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(order?.payment_method ?? 'cod')
  const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'paid'>('unpaid')
  const [lines, setLines] = useState<OrderLine[]>(() =>
    Array.from(reserved, ([product_id, quantity]) => ({ product_id, quantity })),
  )
  const [pickId, setPickId] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const missingItems = order ? order.order_items.filter((i) => !i.product_id).length : 0
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products])

  function availableFor(productId: string): number {
    return (productById.get(productId)?.stock ?? 0) + (reserved.get(productId) ?? 0)
  }

  function selectCustomer(id: string) {
    if (!id) {
      setUserId(null)
      return
    }
    const customer = customers.find((c) => c.id === id)
    setUserId(id)
    if (customer) {
      setCustomerName(customer.full_name)
      if (customer.phone) setPhone(customer.phone)
    }
  }

  function addLine() {
    if (!pickId) return
    setLines((current) => {
      const existing = current.find((l) => l.product_id === pickId)
      if (existing) {
        return current.map((l) =>
          l.product_id === pickId ? { ...l, quantity: Math.min(l.quantity + 1, availableFor(pickId)) } : l,
        )
      }
      return [...current, { product_id: pickId, quantity: 1 }]
    })
    setPickId('')
  }

  function setQuantity(productId: string, quantity: number) {
    if (quantity < 1) {
      setLines((current) => current.filter((l) => l.product_id !== productId))
      return
    }
    setLines((current) => current.map((l) => (l.product_id === productId ? { ...l, quantity } : l)))
  }

  const subtotal = lines.reduce((sum, l) => sum + (productById.get(l.product_id)?.price ?? 0) * l.quantity, 0)
  const deliveryFee = deliveryFeeFor(subtotal, settings)
  const discount = Math.min(order?.discount ?? 0, subtotal)

  const errors: Record<string, string> = {}
  if (customerName.trim().length < 2) errors.customerName = 'Enter the customer name'
  if (!PHONE_PATTERN.test(phone.trim())) errors.phone = 'Enter a valid phone number'
  if (address.trim().length < 5) errors.address = 'Enter the delivery address'
  if (lines.length === 0) errors.items = 'Add at least one item'
  const overStock = lines.find((l) => l.quantity > availableFor(l.product_id))
  if (overStock) {
    const p = productById.get(overStock.product_id)
    errors.items = `Only ${availableFor(overStock.product_id)} ${p?.name ?? 'items'} available`
  }
  const show = submitted ? errors : {}

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (Object.keys(errors).length > 0) return
    onSubmit({
      userId,
      customerName: customerName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      notes: notes.trim(),
      paymentMethod,
      paymentStatus,
      items: lines,
    })
  }

  const pickable = products.filter((p) => !lines.some((l) => l.product_id === p.id) && availableFor(p.id) > 0)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal modal-lg" onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()} noValidate>
        <div className="modal-head">
          <h2>{editing ? 'Edit order' : 'New order'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>

        <div className="editor-grid">
          <section className="editor-section">
            <h3 className="editor-title">Customer</h3>
            {!editing && (
              <label className="field">
                <span>Registered customer (optional)</span>
                <select className="input" value={userId ?? ''} onChange={(e) => selectCustomer(e.target.value)}>
                  <option value="">Walk-in / phone customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name || 'Unnamed'} {c.email ? `— ${c.email}` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>Name</span>
              <input
                className={`input ${show.customerName ? 'has-error' : ''}`}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
              {show.customerName && <small className="field-error">{show.customerName}</small>}
            </label>
            <label className="field">
              <span>Phone</span>
              <input
                className={`input ${show.phone ? 'has-error' : ''}`}
                type="tel"
                placeholder="0300 1234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              {show.phone && <small className="field-error">{show.phone}</small>}
            </label>
            <label className="field">
              <span>Address</span>
              <textarea
                className={`input ${show.address ? 'has-error' : ''}`}
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              {show.address && <small className="field-error">{show.address}</small>}
            </label>
            <label className="field">
              <span>Notes</span>
              <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <div className="field-row">
              <label className="field">
                <span>Payment method</span>
                <select
                  className="input"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                >
                  <option value="cod">Cash on delivery</option>
                  <option value="card">Card on delivery</option>
                </select>
              </label>
              {!editing && (
                <label className="field">
                  <span>Payment</span>
                  <select
                    className="input"
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'unpaid' | 'paid')}
                  >
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
              )}
            </div>
          </section>

          <section className="editor-section">
            <h3 className="editor-title">Items</h3>
            <div className="picker">
              <select className="input" value={pickId} onChange={(e) => setPickId(e.target.value)} aria-label="Choose a dish">
                <option value="">Choose a dish…</option>
                {pickable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatPrice(p.price)} ({availableFor(p.id)} left){p.is_available ? '' : ' · hidden'}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-outline" onClick={addLine} disabled={!pickId}>
                <Icon name="plus" size={16} /> Add
              </button>
            </div>

            {missingItems > 0 && (
              <p className="small text-danger">
                {missingItems} item(s) in this order were deleted from the menu and will be removed when you save.
              </p>
            )}

            {lines.length === 0 ? (
              <p className="editor-empty muted">No items yet — choose a dish above.</p>
            ) : (
              <ul className="editor-lines">
                {lines.map((line) => {
                  const product = productById.get(line.product_id)
                  const max = availableFor(line.product_id)
                  return (
                    <li key={line.product_id}>
                      <div>
                        <strong>{product?.name ?? 'Unknown item'}</strong>
                        <span className="muted small">
                          {formatPrice(product?.price ?? 0)} · {max} available
                        </span>
                      </div>
                      <div className="stepper stepper-sm">
                        <button type="button" onClick={() => setQuantity(line.product_id, line.quantity - 1)} aria-label="Decrease">
                          <Icon name="minus" size={14} />
                        </button>
                        <span className={line.quantity > max ? 'text-danger' : ''}>{line.quantity}</span>
                        <button
                          type="button"
                          onClick={() => setQuantity(line.product_id, line.quantity + 1)}
                          disabled={line.quantity >= max}
                          aria-label="Increase"
                        >
                          <Icon name="plus" size={14} />
                        </button>
                      </div>
                      <strong className="editor-line-total">{formatPrice((product?.price ?? 0) * line.quantity)}</strong>
                    </li>
                  )
                })}
              </ul>
            )}
            {show.items && <small className="field-error">{show.items}</small>}

            <dl className="summary-lines">
              <div>
                <dt>Subtotal</dt>
                <dd>{formatPrice(subtotal)}</dd>
              </div>
              <div>
                <dt>Delivery</dt>
                <dd>{deliveryFee === 0 ? 'Free' : formatPrice(deliveryFee)}</dd>
              </div>
              {discount > 0 && (
                <div className="summary-discount">
                  <dt>Discount {order?.coupon_code ? `(${order.coupon_code})` : ''}</dt>
                  <dd>− {formatPrice(discount)}</dd>
                </div>
              )}
              <div className="summary-total">
                <dt>Total</dt>
                <dd>{formatPrice(subtotal + deliveryFee - discount)}</dd>
              </div>
            </dl>
            {editing && <p className="small muted">Prices are recalculated from the current menu when you save.</p>}
          </section>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            <Icon name="alert" size={18} /> {error}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? <span className="spinner spinner-sm" /> : editing ? 'Save changes' : 'Create order'}
          </button>
        </div>
      </form>
    </div>
  )
}
