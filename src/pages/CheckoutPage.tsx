import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon'
import { PageLoader } from '../components/StateViews'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useProductsContext } from '../context/ProductsContext'
import { useStore } from '../context/StoreContext'
import { useToast } from '../context/ToastContext'
import { placeOrder, validateCoupon } from '../services/orderService'
import type { AppliedCoupon, CheckoutInput, PaymentMethod } from '../types'
import { deliveryFeeFor, formatPrice, getErrorMessage } from '../utils/format'

const PHONE_PATTERN = /^\+?[0-9 -]{10,15}$/

type FormFields = Omit<CheckoutInput, 'couponCode'>

export default function CheckoutPage() {
  const { profile } = useAuth()
  const { items, loading, subtotal, refreshCart } = useCart()
  const { settings } = useStore()
  const { refresh: refreshProducts } = useProductsContext()
  const { showToast } = useToast()
  const navigate = useNavigate()

  const [form, setForm] = useState<FormFields>({
    address: '',
    phone: profile?.phone ?? '',
    notes: '',
    paymentMethod: 'cod',
  })
  const [submitted, setSubmitted] = useState(false)
  const [placing, setPlacing] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState<AppliedCoupon | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)

  if (loading) return <PageLoader />
  // Nothing to check out (but stay on the page while the order is being placed)
  if (items.length === 0 && !placing) return <Navigate to="/cart" replace />

  const errors: Partial<Record<keyof FormFields, string>> = {}
  if (form.address.trim().length < 10) errors.address = 'Please enter your full address (house, street, area)'
  if (!PHONE_PATTERN.test(form.phone.trim())) errors.phone = 'Enter a valid phone number, e.g. 0300 1234567'
  const showErrors = submitted ? errors : {}

  const deliveryFee = deliveryFeeFor(subtotal, settings)
  const discount = coupon ? Math.min(coupon.discount, subtotal) : 0
  const total = subtotal + deliveryFee - discount
  const belowMinimum = subtotal < settings.min_order

  function update<K extends keyof FormFields>(key: K, value: FormFields[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function applyCoupon() {
    const code = couponInput.trim().toUpperCase()
    if (!code) return
    setCheckingCoupon(true)
    setCouponError(null)
    try {
      const result = await validateCoupon(code)
      setCoupon(result)
      setCouponInput('')
      showToast(`${result.code} applied — you save ${formatPrice(result.discount)}!`, 'success')
    } catch (err) {
      setCoupon(null)
      setCouponError(getErrorMessage(err))
    } finally {
      setCheckingCoupon(false)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setServerError(null)
    if (Object.keys(errors).length > 0 || belowMinimum || !settings.is_open) return

    setPlacing(true)
    try {
      const orderId = await placeOrder({ ...form, couponCode: coupon?.code ?? null })
      await refreshCart()
      refreshProducts(true)
      showToast('Order placed! We’re preparing your food.', 'success')
      navigate('/orders', { replace: true, state: { placedOrderId: orderId } })
    } catch (err) {
      setServerError(getErrorMessage(err))
      setPlacing(false)
      // Stock may have changed — reload the cart so the user sees current data
      refreshCart().catch(() => undefined)
    }
  }

  const paymentOptions: { value: PaymentMethod; title: string; text: string }[] = [
    { value: 'cod', title: '💵 Cash on delivery', text: 'Pay the rider in cash' },
    { value: 'card', title: '💳 Card on delivery', text: 'Rider brings a card machine' },
  ]

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>Checkout</h1>
          <p className="muted">
            Almost there — estimated delivery in about {settings.estimated_delivery_minutes} minutes.
          </p>
        </div>
        <Link to="/cart" className="link-arrow">
          <Icon name="arrowLeft" size={16} /> Back to cart
        </Link>
      </div>

      <form className="checkout-layout" onSubmit={handleSubmit} noValidate>
        <div className="card form-card">
          <h2>Delivery details</h2>

          <label className="field">
            <span>Name</span>
            <input className="input" value={profile?.full_name ?? ''} disabled />
          </label>

          <label className="field">
            <span>Phone number</span>
            <input
              className={`input ${showErrors.phone ? 'has-error' : ''}`}
              type="tel"
              placeholder="0300 1234567"
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
            />
            {showErrors.phone && <small className="field-error">{showErrors.phone}</small>}
          </label>

          <label className="field">
            <span>Delivery address</span>
            <textarea
              className={`input ${showErrors.address ? 'has-error' : ''}`}
              rows={3}
              placeholder="House 12, Street 4, DHA Phase 5, Lahore"
              value={form.address}
              onChange={(e) => update('address', e.target.value)}
            />
            {showErrors.address && <small className="field-error">{showErrors.address}</small>}
          </label>

          <label className="field">
            <span>Notes for the kitchen (optional)</span>
            <input
              className="input"
              placeholder="e.g. Less spicy, extra raita"
              value={form.notes}
              onChange={(e) => update('notes', e.target.value)}
            />
          </label>

          <fieldset className="field">
            <legend>Payment method</legend>
            <div className="radio-cards">
              {paymentOptions.map((option) => (
                <label key={option.value} className={`radio-card ${form.paymentMethod === option.value ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="payment"
                    value={option.value}
                    checked={form.paymentMethod === option.value}
                    onChange={() => update('paymentMethod', option.value)}
                  />
                  <strong>{option.title}</strong>
                  <span className="muted small">{option.text}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <aside className="card summary-card">
          <h2>Your order</h2>
          <ul className="summary-items">
            {items.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{item.quantity}×</strong> {item.product.name}
                </span>
                <span>{formatPrice(item.product.price * item.quantity)}</span>
              </li>
            ))}
          </ul>

          <div className="coupon-box">
            {coupon ? (
              <div className="coupon-applied">
                <span>
                  🎟️ <strong>{coupon.code}</strong>
                  <small className="muted">{coupon.description}</small>
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoupon(null)}>
                  Remove
                </button>
              </div>
            ) : (
              <>
                <div className="coupon-row">
                  <input
                    className="input"
                    placeholder="Promo code"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        applyCoupon()
                      }
                    }}
                    aria-label="Promo code"
                  />
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={applyCoupon}
                    disabled={checkingCoupon || !couponInput.trim()}
                  >
                    {checkingCoupon ? <span className="spinner spinner-sm" /> : 'Apply'}
                  </button>
                </div>
                {couponError ? (
                  <small className="field-error">{couponError}</small>
                ) : (
                  <small className="muted">Try WELCOME20 or ZAIQA100</small>
                )}
              </>
            )}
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
            {discount > 0 && (
              <div className="summary-discount">
                <dt>Discount ({coupon?.code})</dt>
                <dd>− {formatPrice(discount)}</dd>
              </div>
            )}
            <div className="summary-total">
              <dt>Total</dt>
              <dd>{formatPrice(total)}</dd>
            </div>
          </dl>

          {belowMinimum && (
            <p className="text-danger small">Minimum order is {formatPrice(settings.min_order)}.</p>
          )}
          {!settings.is_open && (
            <div className="alert alert-error" role="alert">
              <Icon name="clock" size={18} /> {settings.closed_message}
            </div>
          )}
          {serverError && (
            <div className="alert alert-error" role="alert">
              <Icon name="alert" size={18} /> {serverError}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg btn-block"
            disabled={placing || belowMinimum || !settings.is_open}
          >
            {placing ? (
              <>
                <span className="spinner spinner-sm" /> Placing order…
              </>
            ) : (
              <>Place order · {formatPrice(total)}</>
            )}
          </button>
        </aside>
      </form>
    </div>
  )
}
