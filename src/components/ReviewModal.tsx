import { useState, type FormEvent } from 'react'
import type { Order, Review } from '../types'
import Icon from './Icon'
import StarRating from './StarRating'

interface ReviewModalProps {
  order: Order
  existing: Review[]
  saving: boolean
  onSubmit: (entries: { productId: string; rating: number; comment: string }[]) => void
  onClose: () => void
}

interface Entry {
  productId: string
  name: string
  rating: number
  comment: string
}

/** Lets a customer rate every dish of a delivered order. */
export default function ReviewModal({ order, existing, saving, onSubmit, onClose }: ReviewModalProps) {
  const [entries, setEntries] = useState<Entry[]>(() =>
    order.order_items
      .filter((item) => item.product_id)
      .map((item) => {
        const previous = existing.find((r) => r.order_id === order.id && r.product_id === item.product_id)
        return {
          productId: item.product_id!,
          name: item.product_name,
          rating: previous?.rating ?? 0,
          comment: previous?.comment ?? '',
        }
      }),
  )
  const [submitted, setSubmitted] = useState(false)

  const rated = entries.filter((e) => e.rating > 0)

  function update(productId: string, changes: Partial<Entry>) {
    setEntries((current) => current.map((e) => (e.productId === productId ? { ...e, ...changes } : e)))
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (rated.length === 0) return
    onSubmit(rated.map(({ productId, rating, comment }) => ({ productId, rating, comment: comment.trim() })))
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Rate your food</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <p className="muted small">Your reviews help other customers choose — and help our kitchen improve.</p>

        <ul className="review-form-list">
          {entries.map((entry) => (
            <li key={entry.productId}>
              <strong>{entry.name}</strong>
              <StarRating value={entry.rating} onChange={(rating) => update(entry.productId, { rating })} size={24} />
              <input
                className="input"
                placeholder="Tell us what you liked (optional)"
                maxLength={500}
                value={entry.comment}
                onChange={(e) => update(entry.productId, { comment: e.target.value })}
              />
            </li>
          ))}
        </ul>
        {entries.length === 0 && <p className="muted">The dishes in this order are no longer on the menu.</p>}
        {submitted && rated.length === 0 && <small className="field-error">Tap the stars to rate at least one dish</small>}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || entries.length === 0}>
            {saving ? <span className="spinner spinner-sm" /> : 'Submit reviews'}
          </button>
        </div>
      </form>
    </div>
  )
}
