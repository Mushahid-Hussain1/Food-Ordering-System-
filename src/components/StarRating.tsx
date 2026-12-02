import { useState } from 'react'
import Icon from './Icon'

interface StarRatingProps {
  value: number
  /** When provided the stars become clickable */
  onChange?: (value: number) => void
  size?: number
}

const LABELS = ['', 'Poor', 'Okay', 'Good', 'Very good', 'Excellent']

export default function StarRating({ value, onChange, size = 18 }: StarRatingProps) {
  const [hover, setHover] = useState(0)
  const shown = hover || value

  if (!onChange) {
    return (
      <span className="stars" aria-label={`${value} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Icon key={n} name="star" size={size} filled={n <= Math.round(value)} className={n <= Math.round(value) ? 'on' : ''} />
        ))}
      </span>
    )
  }

  return (
    <span className="stars stars-input" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
        >
          <Icon name="star" size={size} filled={n <= shown} className={n <= shown ? 'on' : ''} />
        </button>
      ))}
      {shown > 0 && <span className="stars-label">{LABELS[shown]}</span>}
    </span>
  )
}
