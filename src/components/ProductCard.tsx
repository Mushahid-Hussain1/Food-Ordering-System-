import { useState, type PointerEvent } from 'react'
import type { Product } from '../types'
import { TAG_META } from '../utils/constants'
import { discountPercent, formatPrice } from '../utils/format'
import Icon from './Icon'
import ProductImage from './ProductImage'

interface ProductCardProps {
  product: Product
  quantityInCart: number
  adding: boolean
  onAdd: (product: Product) => Promise<boolean> | void
  onOpen?: (product: Product) => void
}

/** 3D tilt that follows the mouse (skipped for touch and reduced motion). */
function handleTilt(e: PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse') return
  const el = e.currentTarget
  const rect = el.getBoundingClientRect()
  const x = (e.clientX - rect.left) / rect.width - 0.5
  const y = (e.clientY - rect.top) / rect.height - 0.5
  el.style.setProperty('--ry', `${x * 10}deg`)
  el.style.setProperty('--rx', `${y * -10}deg`)
  el.style.setProperty('--gx', `${(x + 0.5) * 100}%`)
  el.style.setProperty('--gy', `${(y + 0.5) * 100}%`)
}

function resetTilt(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget
  el.style.setProperty('--ry', '0deg')
  el.style.setProperty('--rx', '0deg')
}

export default function ProductCard({ product, quantityInCart, adding, onAdd, onOpen }: ProductCardProps) {
  const soldOut = !product.is_available || product.stock === 0
  const lowStock = !soldOut && product.stock <= 5
  const off = discountPercent(product.price, product.original_price)
  const [justAdded, setJustAdded] = useState(false)

  async function handleAdd() {
    const ok = await onAdd(product)
    if (ok) {
      setJustAdded(true)
      window.setTimeout(() => setJustAdded(false), 1300)
    }
  }

  return (
    <article
      className={`product-card ${soldOut ? 'is-sold-out' : ''} ${onOpen ? 'is-clickable' : ''}`}
      onClick={() => onOpen?.(product)}
      onPointerMove={handleTilt}
      onPointerLeave={resetTilt}
    >
      <span className="card-shine" aria-hidden="true" />
      <div className="product-media">
        <ProductImage src={product.image_url} alt={product.name} category={product.category} />
        <div className="product-badges-left">
          {off && <span className="product-flag flag-sale">{off}% OFF</span>}
          {product.tags.includes('bestseller') && <span className="product-flag flag-light">🏆 Bestseller</span>}
          {!product.tags.includes('bestseller') && product.tags.includes('new') && (
            <span className="product-flag flag-light">✨ New</span>
          )}
        </div>
        {soldOut && <span className="product-flag flag-danger flag-right">Sold out</span>}
        {lowStock && <span className="product-flag flag-warning flag-right">Only {product.stock} left</span>}
        <span className="product-time">
          <Icon name="clock" size={12} /> {product.prep_time} min
        </span>
      </div>

      <div className="product-body">
        <div className="product-title-row">
          <h3>{product.name}</h3>
          <span className="rating" title={`${product.review_count} reviews`}>
            <Icon name="star" size={14} filled /> {product.rating.toFixed(1)}
            {product.review_count > 0 && <span className="muted">({product.review_count})</span>}
          </span>
        </div>
        <p className="product-desc">{product.description}</p>

        {(product.tags.includes('spicy') || product.tags.includes('veg')) && (
          <div className="tag-row">
            {product.tags
              .filter((t) => t === 'spicy' || t === 'veg')
              .map((t) => (
                <span key={t} className={`tag tag-${t}`}>
                  {TAG_META[t].icon} {TAG_META[t].label}
                </span>
              ))}
          </div>
        )}

        <div className="product-footer">
          <div className="price-block">
            <span className="price">{formatPrice(product.price)}</span>
            {product.original_price && <s className="price-old">{formatPrice(product.original_price)}</s>}
          </div>
          <button
            className={`btn btn-primary btn-sm add-btn ${justAdded ? 'is-added' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              handleAdd()
            }}
            disabled={soldOut || adding}
            aria-label={`Add ${product.name} to cart`}
          >
            {adding ? (
              <span className="spinner spinner-sm" />
            ) : justAdded ? (
              <>
                <Icon name="check" size={16} /> Added
              </>
            ) : (
              <>
                <Icon name="plus" size={16} /> Add
              </>
            )}
            {quantityInCart > 0 && !adding && <span className="in-cart-pill">{quantityInCart}</span>}
          </button>
        </div>
      </div>
    </article>
  )
}

export function ProductCardSkeleton() {
  return (
    <div className="product-card skeleton-card" aria-hidden="true">
      <div className="skeleton skeleton-media" />
      <div className="product-body">
        <div className="skeleton skeleton-line" style={{ width: '70%' }} />
        <div className="skeleton skeleton-line" />
        <div className="skeleton skeleton-line" style={{ width: '50%' }} />
      </div>
    </div>
  )
}
