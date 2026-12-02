import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { fetchProducts } from '../services/productService'
import type { Product } from '../types'
import { getErrorMessage } from '../utils/format'

interface ProductsContextValue {
  products: Product[]
  setProducts: Dispatch<SetStateAction<Product[]>>
  /** True only for the very first load (later refreshes keep showing data) */
  loading: boolean
  error: string | null
  /** Re-fetch the menu. `silent` keeps the current list on screen. */
  refresh: (silent?: boolean) => Promise<void>
}

const ProductsContext = createContext<ProductsContextValue | null>(null)

/** One shared copy of the menu for pages, recommendations and the cart drawer. */
export function ProductsProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const refresh = useCallback(async (silent = false) => {
    const id = ++requestId.current
    if (!silent) {
      setLoading(true)
      setError(null)
    }
    try {
      const data = await fetchProducts()
      if (id === requestId.current) {
        setProducts(data)
        setError(null)
      }
    } catch (err) {
      if (id === requestId.current && !silent) setError(getErrorMessage(err))
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const value = useMemo(
    () => ({ products, setProducts, loading, error, refresh }),
    [products, loading, error, refresh],
  )

  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>
}

export function useProductsContext(): ProductsContextValue {
  const ctx = useContext(ProductsContext)
  if (!ctx) throw new Error('useProductsContext must be used inside <ProductsProvider>')
  return ctx
}
