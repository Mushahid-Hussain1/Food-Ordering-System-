import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useCartDrawer } from '../context/CartDrawerContext'
import { useStore } from '../context/StoreContext'
import { useToast } from '../context/ToastContext'
import type { CartItem } from '../types'
import { deliveryFeeFor, formatPrice, getErrorMessage } from '../utils/format'
import Icon from './Icon'
import ProductImage from './ProductImage'
import SmartRecommendations from './SmartRecommendations'

/** Slide-in cart with "Complete your meal" suggestions. */
export default function AnimatedCartDrawer() {
  const { open, closeDrawer, lastAddedId } = useCartDrawer()
  const { user } = useAuth()
  const { items, subtotal, count, updateQuantity, removeItem } = useCart()
  const { settings } = useStore()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const closeRef = useRef<HTMLButtonElement>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const lastAdded = items.find((i) => i.product_id === lastAddedId)?.product ?? null
  const fee = deliveryFeeFor(subtotal, settings)
  const remainingForFree = Math.max(0, settings.free_delivery_threshold - subtotal)

  // Close on route change and with Escape; focus the close button when opened
  useEffect(() => {
    closeDrawer()
  }, [location.pathname, closeDrawer])

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDrawer()
    window.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [open, closeDrawer])

  async function changeQty(item: CartItem, quantity: number) {
    setBusyId(item.id)
    try {
      if (quantity < 1) await removeItem(item.id)
      else await updateQuantity(item.id, quantity)
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeDrawer}
          />
          <motion.aside
            className="cart-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Your cart"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
          >
            <header className="drawer-head">
              <div>
                <h2>Your cart</h2>
                <span className="muted small">
                  {count} item{count !== 1 && 's'}
                </span>
              </div>
              <button ref={closeRef} className="icon-btn" onClick={closeDrawer} aria-label="Close cart">
                <Icon name="x" />
              </button>
            </header>

            {!user ? (
              <div className="drawer-empty">
                <span className="drawer-empty-emoji">🔐</span>
                <h3>Log in to start your order</h3>
                <Link to="/login" className="btn btn-primary">
                  Log in
                </Link>
              </div>
            ) : items.length === 0 ? (
              <div className="drawer-empty">
                <span className="drawer-empty-emoji">🛒</span>
                <h3>Your cart is empty</h3>
                <p className="muted">Add something delicious to get started.</p>
                <Link to="/menu" className="btn btn-primary">
                  Browse the menu
                </Link>
              </div>
            ) : (
              <>
                <div className="drawer-body">
                  {lastAdded && (
                    <motion.div
                      key={lastAdded.id}
                      className="drawer-added"
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <span className="drawer-added-check">
                        <Icon name="check" size={16} />
                      </span>
                      <span>
                        <strong>{lastAdded.name}</strong> added to your cart
                      </span>
                    </motion.div>
                  )}

                  <SmartRecommendations
                    focus={lastAdded}
                    title="Complete your meal"
                    subtitle={lastAdded ? `Customers often pair these with ${lastAdded.name}` : 'Perfect add-ons for your order'}
                    limit={3}
                    showCombo
                  />

                  <ul className="drawer-items">
                    <AnimatePresence initial={false}>
                      {items.map((item) => (
                        <motion.li
                          key={item.id}
                          layout
                          initial={{ opacity: 0, x: 30 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -30, height: 0, marginBottom: 0 }}
                          className={`drawer-item ${busyId === item.id ? 'is-busy' : ''} ${item.product_id === lastAddedId ? 'is-new' : ''}`}
                        >
                          <ProductImage src={item.product.image_url} alt={item.product.name} category={item.product.category} className="drawer-thumb" />
                          <div className="drawer-item-info">
                            <strong>{item.product.name}</strong>
                            <span className="muted small">{formatPrice(item.product.price * item.quantity)}</span>
                          </div>
                          <div className="stepper stepper-sm">
                            <button onClick={() => changeQty(item, item.quantity - 1)} disabled={busyId === item.id} aria-label="Decrease">
                              <Icon name={item.quantity === 1 ? 'trash' : 'minus'} size={14} />
                            </button>
                            <span>{item.quantity}</span>
                            <button
                              onClick={() => changeQty(item, item.quantity + 1)}
                              disabled={busyId === item.id || item.quantity >= item.product.stock}
                              aria-label="Increase"
                            >
                              <Icon name="plus" size={14} />
                            </button>
                          </div>
                        </motion.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                </div>

                <footer className="drawer-foot">
                  {remainingForFree > 0 ? (
                    <p className="small">
                      🚚 Add <strong>{formatPrice(remainingForFree)}</strong> more for free delivery
                    </p>
                  ) : (
                    <p className="small text-success">🎉 You’ve unlocked free delivery!</p>
                  )}
                  <div className="progress">
                    <motion.div
                      animate={{ width: `${Math.min(100, (subtotal / Math.max(1, settings.free_delivery_threshold)) * 100)}%` }}
                      transition={{ duration: 0.5 }}
                    />
                  </div>
                  <div className="drawer-total">
                    <span>Subtotal</span>
                    <motion.strong key={subtotal} initial={{ scale: 1.15 }} animate={{ scale: 1 }}>
                      {formatPrice(subtotal)}
                    </motion.strong>
                  </div>
                  <p className="muted small">
                    Delivery {fee === 0 ? 'free' : formatPrice(fee)} · promo codes at checkout
                  </p>
                  <div className="drawer-actions">
                    <Link to="/cart" className="btn btn-outline">
                      View cart
                    </Link>
                    <button className="btn btn-primary" onClick={() => navigate('/checkout')}>
                      Checkout <Icon name="arrowRight" size={16} />
                    </button>
                  </div>
                </footer>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
