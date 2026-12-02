import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { useCart } from '../context/CartContext'
import { useProductsContext } from '../context/ProductsContext'
import { useAddToCart } from '../hooks/useAddToCart'
import { getComboSuggestion, getRecommendations } from '../lib/recommendations'
import type { Product } from '../types'
import { formatPrice } from '../utils/format'
import Icon from './Icon'
import ProductImage from './ProductImage'

/** Session memory of what was suggested for each focus dish (survives drawer close). */
const sessionShown = new Map<string, Set<string>>()

interface SmartRecommendationsProps {
  /** Dish to pair with; without it the whole cart is used */
  focus?: Product | null
  title?: string
  subtitle?: string
  limit?: number
  layout?: 'list' | 'cards'
  showCombo?: boolean
  className?: string
}

/** "Complete your meal" — real, in-stock pairings with one-click add. */
export default function SmartRecommendations({
  focus = null,
  title = 'Complete your meal',
  subtitle,
  limit = 3,
  layout = 'list',
  showCombo = false,
  className = '',
}: SmartRecommendationsProps) {
  const { products } = useProductsContext()
  const { items } = useCart()
  const { add, addingId } = useAddToCart({ openDrawer: false })
  const [justAdded, setJustAdded] = useState<string | null>(null)

  // What was suggested for each focus dish. Suggestions made for *other*
  // dishes are deprioritised, so the customer sees variety instead of the
  // same drink every time — while the list for one dish stays stable.
  const focusKey = focus?.id ?? 'cart'

  const cartProducts = useMemo(() => items.map((i) => i.product), [items])
  const cartKey = items.map((i) => i.product_id).join(',')

  const recommendations = useMemo(
    () => {
      const avoid = new Set<string>()
      sessionShown.forEach((ids, key) => {
        if (key !== focusKey) ids.forEach((id) => avoid.add(id))
      })
      return getRecommendations({ products, cartProducts, focus, limit, avoid })
    },
    // cartKey covers cart membership; quantity changes should not reshuffle
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [products, cartKey, focus?.id, limit],
  )

  const combo = useMemo(
    () => (showCombo ? getComboSuggestion(products, focus, new Set(cartProducts.map((p) => p.id))) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showCombo, products, focus?.id, cartKey],
  )

  useEffect(() => {
    const ids = sessionShown.get(focusKey) ?? new Set<string>()
    recommendations.forEach((r) => ids.add(r.product.id))
    sessionShown.set(focusKey, ids)
  }, [recommendations, focusKey])

  async function handleAdd(product: Product) {
    const ok = await add(product)
    if (ok) {
      setJustAdded(product.id)
      window.setTimeout(() => setJustAdded((id) => (id === product.id ? null : id)), 1400)
    }
  }

  if (recommendations.length === 0 && !combo) return null

  return (
    <section className={`smart-recs smart-recs-${layout} ${className}`} aria-label={title}>
      <div className="smart-recs-head">
        <h3>
          <span aria-hidden="true">✨</span> {title}
        </h3>
        {subtitle && <p className="muted small">{subtitle}</p>}
      </div>

      {combo && (
        <button className="combo-card" onClick={() => handleAdd(combo.deal)} disabled={addingId === combo.deal.id}>
          <ProductImage src={combo.deal.image_url} alt={combo.deal.name} category={combo.deal.category} className="combo-thumb" />
          <span className="combo-text">
            <span className="combo-label">🎁 Combo deal — save {formatPrice(combo.saving)}</span>
            <strong>{combo.deal.name}</strong>
            <span className="small">
              {formatPrice(combo.deal.price)} <s className="muted">{formatPrice(combo.deal.original_price ?? 0)}</s>
            </span>
          </span>
          <span className="combo-add">{justAdded === combo.deal.id ? <Icon name="check" size={18} /> : <Icon name="plus" size={18} />}</span>
        </button>
      )}

      <ul className="smart-recs-list">
        <AnimatePresence initial={false} mode="popLayout">
          {recommendations.map((rec, i) => {
            const added = justAdded === rec.product.id
            return (
              <motion.li
                key={rec.product.id}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.9 }}
                transition={{ duration: 0.28, delay: i * 0.05 }}
                className="rec-item"
              >
                <ProductImage src={rec.product.image_url} alt={rec.product.name} category={rec.product.category} className="rec-thumb" />
                <div className="rec-info">
                  <strong>{rec.product.name}</strong>
                  <span className="rec-reason">{rec.reason}</span>
                  <span className="rec-price">{formatPrice(rec.product.price)}</span>
                </div>
                <motion.button
                  whileTap={{ scale: 0.85 }}
                  className={`rec-add ${added ? 'is-added' : ''}`}
                  onClick={() => handleAdd(rec.product)}
                  disabled={addingId === rec.product.id}
                  aria-label={`Add ${rec.product.name}`}
                >
                  {addingId === rec.product.id ? (
                    <span className="spinner spinner-sm" />
                  ) : added ? (
                    <Icon name="check" size={18} />
                  ) : (
                    <Icon name="plus" size={18} />
                  )}
                </motion.button>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ul>
    </section>
  )
}
