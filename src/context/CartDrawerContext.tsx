import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

interface CartDrawerContextValue {
  open: boolean
  /** Product that was just added — the drawer celebrates it and pairs with it */
  lastAddedId: string | null
  /** Bumps on every add so the cart badge can animate */
  addPulse: number
  openDrawer: (lastAddedId?: string | null) => void
  closeDrawer: () => void
  notifyAdded: (productId: string, openDrawer: boolean) => void
}

const CartDrawerContext = createContext<CartDrawerContextValue | null>(null)

export function CartDrawerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const [addPulse, setAddPulse] = useState(0)

  const openDrawer = useCallback((id: string | null = null) => {
    setLastAddedId(id)
    setOpen(true)
  }, [])

  const closeDrawer = useCallback(() => setOpen(false), [])

  const notifyAdded = useCallback((productId: string, shouldOpen: boolean) => {
    setAddPulse((n) => n + 1)
    setLastAddedId(productId)
    if (shouldOpen) setOpen(true)
  }, [])

  const value = useMemo(
    () => ({ open, lastAddedId, addPulse, openDrawer, closeDrawer, notifyAdded }),
    [open, lastAddedId, addPulse, openDrawer, closeDrawer, notifyAdded],
  )

  return <CartDrawerContext.Provider value={value}>{children}</CartDrawerContext.Provider>
}

export function useCartDrawer(): CartDrawerContextValue {
  const ctx = useContext(CartDrawerContext)
  if (!ctx) throw new Error('useCartDrawer must be used inside <CartDrawerProvider>')
  return ctx
}
