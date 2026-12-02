import { useState } from 'react'
import { useStore } from '../context/StoreContext'

interface ProductImageProps {
  src: string | null
  alt: string
  category: string
  className?: string
}

/** Product photo with a branded fallback if the URL is missing or broken. */
export default function ProductImage({ src, alt, category, className = '' }: ProductImageProps) {
  const { categoryEmoji } = useStore()
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!src || failedSrc === src) {
    return (
      <div className={`img-fallback ${className}`} role="img" aria-label={alt}>
        <span>{categoryEmoji(category)}</span>
      </div>
    )
  }

  return <img src={src} alt={alt} className={className} loading="lazy" onError={() => setFailedSrc(src)} />
}
