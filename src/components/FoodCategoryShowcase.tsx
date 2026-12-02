import { motion, useReducedMotion } from 'motion/react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import type { Product } from '../types'

interface FoodCategoryShowcaseProps {
  products: Product[]
}

/** Category cards using a real photo of each category's best dish. */
export default function FoodCategoryShowcase({ products }: FoodCategoryShowcaseProps) {
  const { categories } = useStore()
  const reduce = useReducedMotion()

  const cards = useMemo(
    () =>
      categories
        .map((category) => {
          const items = products.filter((p) => p.category === category.name)
          const cover = [...items]
            .filter((p) => p.image_url)
            .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || b.rating - a.rating)[0]
          const from = items.length ? Math.min(...items.map((p) => p.price)) : 0
          return { category, count: items.length, cover, from }
        })
        .filter((c) => c.count > 0),
    [categories, products],
  )

  return (
    <div className="cat-showcase">
      {cards.map(({ category, count, cover, from }, i) => (
        <motion.div
          key={category.id}
          initial={reduce ? false : { opacity: 0, y: 30, scale: 0.96 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.45, delay: (i % 6) * 0.06 }}
        >
          <Link to={`/menu?category=${encodeURIComponent(category.name)}`} className="cat-card">
            {cover?.image_url ? (
              <img src={cover.image_url} alt="" loading="lazy" />
            ) : (
              <span className="cat-card-fallback">{category.emoji}</span>
            )}
            <span className="cat-card-shade" />
            <span className="cat-card-emoji">{category.emoji}</span>
            <span className="cat-card-text">
              <strong>{category.name}</strong>
              <small>
                {count} dish{count !== 1 && 'es'} · from Rs. {from.toLocaleString('en-PK')}
              </small>
            </span>
          </Link>
        </motion.div>
      ))}
    </div>
  )
}
