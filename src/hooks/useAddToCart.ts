import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useCartDrawer } from '../context/CartDrawerContext'
import { useToast } from '../context/ToastContext'
import { getErrorMessage } from '../utils/format'
import type { Product } from '../types'

interface Options {
  /** Open the cart drawer with "Complete your meal" after adding (default true) */
  openDrawer?: boolean
}

/** Shared "Add to cart" behaviour: login redirect, stock errors, drawer and toasts. */
export function useAddToCart({ openDrawer = true }: Options = {}) {
  const { user } = useAuth()
  const { addToCart } = useCart()
  const { notifyAdded } = useCartDrawer()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [addingId, setAddingId] = useState<string | null>(null)

  const add = useCallback(
    async (product: Product, quantity = 1): Promise<boolean> => {
      if (!user) {
        showToast('Please log in to start your order', 'info')
        navigate('/login', { state: { from: location.pathname + location.search } })
        return false
      }
      setAddingId(product.id)
      try {
        await addToCart(product, quantity)
        notifyAdded(product.id, openDrawer)
        if (!openDrawer) {
          showToast(`${quantity > 1 ? `${quantity} × ` : ''}${product.name} added`, 'success')
        }
        return true
      } catch (err) {
        showToast(getErrorMessage(err), 'error')
        return false
      } finally {
        setAddingId(null)
      }
    },
    [user, addToCart, notifyAdded, openDrawer, showToast, navigate, location.pathname, location.search],
  )

  return { add, addingId }
}
