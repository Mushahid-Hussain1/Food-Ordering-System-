import { useCallback, useEffect, useMemo, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { deleteReview, fetchAllReviews } from '../../services/storeService'
import type { Product, Review } from '../../types'
import { formatDate, getErrorMessage } from '../../utils/format'
import Icon from '../Icon'
import StarRating from '../StarRating'
import { EmptyState, ErrorState, PageLoader } from '../StateViews'

interface AdminReviewsProps {
  products: Product[]
  /** Ratings change when reviews are deleted */
  onChanged: () => void
}

export default function AdminReviews({ products, onChanged }: AdminReviewsProps) {
  const { showToast } = useToast()
  const [reviews, setReviews] = useState<Review[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stars, setStars] = useState<number | 'all'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setReviews(await fetchAllReviews())
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const productName = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products])
  const average = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0
  const visible = stars === 'all' ? reviews : reviews.filter((r) => r.rating === stars)

  async function handleDelete(review: Review) {
    if (!window.confirm('Delete this review? The dish rating will be recalculated.')) return
    setBusyId(review.id)
    try {
      await deleteReview(review.id)
      setReviews((current) => current.filter((r) => r.id !== review.id))
      onChanged()
      showToast('Review deleted', 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  if (loading) return <PageLoader label="Loading reviews…" />
  if (error) return <ErrorState message={error} onRetry={load} />

  return (
    <>
      <div className="review-summary card panel">
        <div>
          <span className="review-average">{average ? average.toFixed(1) : '—'}</span>
          <StarRating value={average} size={18} />
          <span className="muted small">{reviews.length} reviews</span>
        </div>
        <div className="review-bars">
          {[5, 4, 3, 2, 1].map((n) => {
            const count = reviews.filter((r) => r.rating === n).length
            return (
              <button key={n} className={`review-bar ${stars === n ? 'active' : ''}`} onClick={() => setStars(stars === n ? 'all' : n)}>
                <span>{n}★</span>
                <span className="meter">
                  <span style={{ width: `${reviews.length ? (count / reviews.length) * 100 : 0}%` }} />
                </span>
                <span className="muted small">{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon="message" title="No reviews yet" message="Customers can rate dishes after their order is delivered." />
      ) : (
        <ul className="admin-review-list">
          {visible.map((r) => (
            <li key={r.id} className={`card ${busyId === r.id ? 'is-busy' : ''}`}>
              <div className="review-head">
                <strong>{productName.get(r.product_id) ?? 'Deleted dish'}</strong>
                <StarRating value={r.rating} size={14} />
              </div>
              {r.comment ? <p>“{r.comment}”</p> : <p className="muted small">No comment</p>}
              <div className="review-foot muted small">
                <span>
                  by {r.reviewer_name} · {formatDate(r.created_at)}
                </span>
                <button className="icon-btn danger" onClick={() => handleDelete(r)} disabled={busyId === r.id} aria-label="Delete review">
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
