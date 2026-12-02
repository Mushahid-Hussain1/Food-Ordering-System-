import { useMemo, useState } from 'react'
import { useCart } from '../context/CartContext'
import { useAddToCart } from '../hooks/useAddToCart'
import type { Product } from '../types'
import ProductCard, { ProductCardSkeleton } from './ProductCard'
import ProductModal from './ProductModal'

interface ProductGridProps {
  products: Product[]
  loading?: boolean
  skeletonCount?: number
}

/** Grid of product cards with a detail popup and add-to-cart handling. */
export default function ProductGrid({ products, loading = false, skeletonCount = 8 }: ProductGridProps) {
  const { items } = useCart()
  const { add, addingId } = useAddToCart()
  const [openId, setOpenId] = useState<string | null>(null)

  const cartQuantities = useMemo(() => {
    const map = new Map<string, number>()
    items.forEach((item) => map.set(item.product_id, item.quantity))
    return map
  }, [items])

  // Look the product up again so the popup shows fresh stock values
  const openProduct = openId ? products.find((p) => p.id === openId) ?? null : null

  if (loading) {
    return (
      <div className="product-grid">
        {Array.from({ length: skeletonCount }, (_, i) => (
          <ProductCardSkeleton key={i} />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="product-grid">
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            adding={addingId === product.id}
            quantityInCart={cartQuantities.get(product.id) ?? 0}
            onAdd={(p) => add(p)}
            onOpen={(p) => setOpenId(p.id)}
          />
        ))}
      </div>

      {openProduct && (
        <ProductModal
          product={openProduct}
          quantityInCart={cartQuantities.get(openProduct.id) ?? 0}
          adding={addingId === openProduct.id}
          onAdd={async (p, quantity) => {
            const ok = await add(p, quantity)
            if (ok) setOpenId(null)
          }}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  )
}
