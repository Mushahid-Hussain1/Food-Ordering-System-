import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { addCartItem, fetchCart, removeCartItem, updateCartItem } from '../services/cartService'
import type { CartItem, Product } from '../types'

interface CartContextValue {
  items: CartItem[]
  loading: boolean
  count: number
  subtotal: number
  /** Adds a product; throws if stock is not enough. */
  addToCart: (product: Product, quantity?: number) => Promise<void>
  /** Adds several products at once (e.g. "Order again"). Returns names that were skipped. */
  addManyToCart: (entries: { product: Product; quantity: number }[]) => Promise<string[]>
  updateQuantity: (itemId: string, quantity: number) => Promise<void>
  removeItem: (itemId: string) => Promise<void>
  refreshCart: () => Promise<void>
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const [items, setItems] = useState<CartItem[]>([])
  const [loading, setLoading] = useState(false)

  const refreshCart = useCallback(async () => {
    if (!userId) {
      setItems([])
      return
    }
    setItems(await fetchCart(userId))
  }, [userId])

  // Load the cart whenever the logged-in user changes
  useEffect(() => {
    if (!userId) {
      setItems([])
      return
    }
    let active = true
    setLoading(true)
    fetchCart(userId)
      .then((data) => {
        if (active) setItems(data)
      })
      .catch((err) => console.error('Failed to load cart:', err))
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  const addToCart = useCallback(
    async (product: Product, quantity = 1) => {
      if (!userId) throw new Error('Please log in to add items to your cart')
      const existing = items.find((item) => item.product_id === product.id)
      const nextQuantity = (existing?.quantity ?? 0) + quantity
      if (nextQuantity > product.stock) {
        throw new Error(`Only ${product.stock} ${product.name} left in stock`)
      }
      if (existing) {
        await updateCartItem(existing.id, nextQuantity)
        setItems((current) =>
          current.map((item) => (item.id === existing.id ? { ...item, quantity: nextQuantity } : item)),
        )
      } else {
        const created = await addCartItem(userId, product.id, quantity)
        setItems((current) => [...current, created])
      }
    },
    [items, userId],
  )

  const addManyToCart = useCallback(
    async (entries: { product: Product; quantity: number }[]) => {
      if (!userId) throw new Error('Please log in to add items to your cart')
      const skipped: string[] = []
      for (const { product, quantity } of entries) {
        const existing = items.find((item) => item.product_id === product.id)
        const available = product.is_available ? product.stock - (existing?.quantity ?? 0) : 0
        const toAdd = Math.min(quantity, available)
        if (toAdd <= 0) {
          skipped.push(product.name)
          continue
        }
        if (toAdd < quantity) skipped.push(product.name)
        if (existing) await updateCartItem(existing.id, existing.quantity + toAdd)
        else await addCartItem(userId, product.id, toAdd)
      }
      setItems(await fetchCart(userId))
      return skipped
    },
    [items, userId],
  )

  const removeItem = useCallback(async (itemId: string) => {
    await removeCartItem(itemId)
    setItems((current) => current.filter((item) => item.id !== itemId))
  }, [])

  const updateQuantity = useCallback(
    async (itemId: string, quantity: number) => {
      const item = items.find((i) => i.id === itemId)
      if (!item) return
      if (quantity < 1) {
        await removeItem(itemId)
        return
      }
      if (quantity > item.product.stock) {
        throw new Error(`Only ${item.product.stock} ${item.product.name} left in stock`)
      }
      await updateCartItem(itemId, quantity)
      setItems((current) => current.map((i) => (i.id === itemId ? { ...i, quantity } : i)))
    },
    [items, removeItem],
  )

  const count = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0)

  const value = useMemo<CartContextValue>(
    () => ({ items, loading, count, subtotal, addToCart, addManyToCart, updateQuantity, removeItem, refreshCart }),
    [items, loading, count, subtotal, addToCart, addManyToCart, updateQuantity, removeItem, refreshCart],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}
