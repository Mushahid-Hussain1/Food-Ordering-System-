import { useEffect, useState } from 'react'
import { fetchProductReviews } from '../services/storeService'
import type { Product, Review } from '../types'
import { TAG_META } from '../utils/constants'
import { discountPercent, formatDate, formatPrice } from '../utils/format'
import Icon from './Icon'
import ProductImage from './ProductImage'
import SmartRecommendations from './SmartRecommendations'
import StarRating from './StarRating'

interface ProductModalProps {
  product: Product
  quantityInCart: number
  adding: boolean
  onAdd: (product: Product, quantity: number) => void
  onClose: () => void
}

export default function ProductModal({ product, quantityInCart, adding, onAdd, onClose }: ProductModalProps) {
  const [quantity, setQuantity] = useState(1)
  const [reviews, setReviews] = useState<Review[]>([])
  const [reviewsLoading, setReviewsLoading] = useState(true)

  const soldOut = !product.is_available || product.stock === 0
  const maxQty = Math.max(0, product.stock - quantityInCart)
  const off = discountPercent(product.price, product.original_price)

  useEffect(() => {
    let active = true
    setReviewsLoading(true)
    fetchProductReviews(product.id)
      .then((data) => {
        if (active) setReviews(data)
      })
      .catch(() => {
        if (active) setReviews([])
      })
      .finally(() => {
        if (active) setReviewsLoading(false)
      })
    return () => {
      active = false
    }
  }, [product.id])

  // Close with the Escape key
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal product-modal" role="dialog" aria-modal="true" aria-label={product.name} onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn modal-close" onClick={onClose} aria-label="Close">
          <Icon name="x" />
        </button>

        <div className="product-modal-media">
          <ProductImage src={product.image_url} alt={product.name} category={product.category} />
          {off && <span className="product-flag flag-sale">{off}% OFF</span>}
        </div>

        <div className="product-modal-body">
          <span className="muted small">{product.category}</span>
          <h2>{product.name}</h2>
          <div className="product-modal-meta">
            <span className="rating">
              <Icon name="star" size={15} filled /> {product.rating.toFixed(1)}
              <span className="muted">({product.review_count} reviews)</span>
            </span>
            <span className="muted">
              <Icon name="clock" size={14} /> {product.prep_time} min
            </span>
            {!soldOut && product.stock <= 10 && <span className="text-danger small">Only {product.stock} left</span>}
          </div>

          {product.tags.length > 0 && (
            <div className="tag-row">
              {product.tags.map((t) => (
                <span key={t} className={`tag tag-${t}`}>
                  {TAG_META[t]?.icon} {TAG_META[t]?.label ?? t}
                </span>
              ))}
            </div>
          )}

          <p className="product-modal-desc">{product.description}</p>

          <div className="price-block price-lg">
            <span className="price">{formatPrice(product.price)}</span>
            {product.original_price && <s className="price-old">{formatPrice(product.original_price)}</s>}
          </div>

          <div className="product-modal-actions">
            <div className="stepper">
              <button onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label="Decrease">
                <Icon name="minus" size={16} />
              </button>
              <span>{quantity}</span>
              <button onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))} disabled={quantity >= maxQty} aria-label="Increase">
                <Icon name="plus" size={16} />
              </button>
            </div>
            <button
              className="btn btn-primary btn-lg"
              disabled={soldOut || adding || maxQty === 0}
              onClick={() => onAdd(product, Math.min(quantity, maxQty))}
            >
              {adding ? (
                <span className="spinner spinner-sm" />
              ) : soldOut ? (
                'Sold out'
              ) : maxQty === 0 ? (
                'All stock in your cart'
              ) : (
                <>Add {quantity} · {formatPrice(product.price * quantity)}</>
              )}
            </button>
          </div>
          {quantityInCart > 0 && <p className="small muted">{quantityInCart} already in your cart</p>}

          <SmartRecommendations focus={product} title="Goes great with" limit={3} layout="cards" className="modal-recs" />

          <section className="reviews">
            <h3>Customer reviews</h3>
            {reviewsLoading ? (
              <div className="skeleton skeleton-line" />
            ) : reviews.length === 0 ? (
              <p className="muted small">No reviews yet — order it and be the first to rate it!</p>
            ) : (
              <ul className="review-list">
                {reviews.map((r) => (
                  <li key={r.id}>
                    <div className="review-head">
                      <strong>{r.reviewer_name}</strong>
                      <StarRating value={r.rating} size={13} />
                      <span className="muted small">{formatDate(r.created_at)}</span>
                    </div>
                    {r.comment && <p>{r.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
