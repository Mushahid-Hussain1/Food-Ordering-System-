import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchCategories, fetchSettings, subscribeToSettings } from '../services/storeService'
import type { Category, StoreSettings } from '../types'

/** Used until the database answers (and if the settings table is missing). */
export const DEFAULT_SETTINGS: StoreSettings = {
  is_open: true,
  closed_message: 'We are closed right now. Please come back during opening hours.',
  delivery_fee: 150,
  free_delivery_threshold: 2000,
  min_order: 300,
  estimated_delivery_minutes: 35,
  contact_phone: '0300 1234567',
  opening_hours: '11:00 AM – 2:00 AM',
}

interface StoreContextValue {
  settings: StoreSettings
  categories: Category[]
  loading: boolean
  categoryEmoji: (name: string) => string
  setSettings: (settings: StoreSettings) => void
  refreshCategories: () => Promise<void>
}

const StoreContext = createContext<StoreContextValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS)
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)

  const loadSettings = useCallback(async () => {
    try {
      setSettings(await fetchSettings())
    } catch (err) {
      console.warn('Using default store settings:', err)
    }
  }, [])

  const refreshCategories = useCallback(async () => {
    try {
      setCategories(await fetchCategories())
    } catch (err) {
      console.warn('Could not load categories:', err)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([loadSettings(), refreshCategories()]).finally(() => {
      if (active) setLoading(false)
    })
    // Store opening/closing and fee changes appear instantly for everyone
    const unsubscribe = subscribeToSettings(loadSettings)
    return () => {
      active = false
      unsubscribe()
    }
  }, [loadSettings, refreshCategories])

  const categoryEmoji = useCallback(
    (name: string) => categories.find((c) => c.name === name)?.emoji ?? '🍽️',
    [categories],
  )

  const value = useMemo<StoreContextValue>(
    () => ({ settings, categories, loading, categoryEmoji, setSettings, refreshCategories }),
    [settings, categories, loading, categoryEmoji, refreshCategories],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore must be used inside <StoreProvider>')
  return ctx
}
