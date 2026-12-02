import { motion } from 'motion/react'
import type { CartItem } from '../types'
import { formatPrice } from '../utils/format'
import Icon from './Icon'
import ProductImage from './ProductImage'

interface CartItemRowProps {
  item: CartItem
  busy: boolean
  onQuantityChange: (item: CartItem, quantity: number) => void
  onRemove: (item: CartItem) => void
}

export default function CartItemRow({ item, busy, onQuantityChange, onRemove }: CartItemRowProps) {
  const { product, quantity } = item
  const atMax = quantity >= product.stock
  const unavailable = !product.is_available || product.stock === 0

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.2 } }}
      className={`cart-row ${busy ? 'is-busy' : ''}`}
    >
      <ProductImage src={product.image_url} alt={product.name} category={product.category} className="cart-thumb" />

      <div className="cart-info">
        <h3>{product.name}</h3>
        <span className="muted">{formatPrice(product.price)} each</span>
        {unavailable && <span className="text-danger small">No longer available — please remove</span>}
        {!unavailable && quantity > product.stock && (
          <span className="text-danger small">Only {product.stock} left in stock</span>
        )}
      </div>

      <div className="stepper" aria-label={`Quantity of ${product.name}`}>
        <button onClick={() => onQuantityChange(item, quantity - 1)} disabled={busy} aria-label="Decrease">
          <Icon name="minus" size={16} />
        </button>
        <span>{quantity}</span>
        <button
          onClick={() => onQuantityChange(item, quantity + 1)}
          disabled={busy || atMax}
          aria-label="Increase"
          title={atMax ? 'No more in stock' : undefined}
        >
          <Icon name="plus" size={16} />
        </button>
      </div>

      <strong className="cart-line-total">{formatPrice(product.price * quantity)}</strong>

      <button className="icon-btn danger" onClick={() => onRemove(item)} disabled={busy} aria-label="Remove item">
        <Icon name="trash" size={18} />
      </button>
    </motion.li>
  )
}
