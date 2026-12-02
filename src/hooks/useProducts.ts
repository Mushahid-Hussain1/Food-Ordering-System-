import { useCallback, useEffect } from 'react'
import { useProductsContext } from '../context/ProductsContext'

/**
 * The shared menu. Opening a page silently refreshes it so stock levels
 * stay current while the cached list is shown instantly.
 */
export function useProducts() {
  const { products, setProducts, loading, error, refresh } = useProductsContext()

  useEffect(() => {
    refresh(true)
  }, [refresh])

  const reload = useCallback(() => {
    refresh()
  }, [refresh])

  return { products, setProducts, loading: loading && products.length === 0, error, reload }
}
