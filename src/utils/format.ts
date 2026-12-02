import type { StoreSettings } from '../types'

export function formatPrice(value: number): string {
  return `Rs. ${Number(value).toLocaleString('en-PK', { maximumFractionDigits: 0 })}`
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function shortId(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`
}

/** Same rule as _delivery_fee() in the database. */
export function deliveryFeeFor(subtotal: number, settings: Pick<StoreSettings, 'delivery_fee' | 'free_delivery_threshold'>): number {
  if (subtotal === 0) return 0
  return subtotal >= settings.free_delivery_threshold ? 0 : settings.delivery_fee
}

export function discountPercent(price: number, originalPrice: number | null): number | null {
  if (!originalPrice || originalPrice <= price) return null
  return Math.round(((originalPrice - price) / originalPrice) * 100)
}

/** Supabase errors are plain objects, not Error instances. */
export function getErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message)
  }
  if (typeof error === 'string') return error
  return 'Something went wrong. Please try again.'
}

/** Downloads rows as a CSV file (opens in Excel). */
export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  const escape = (value: string | number) => {
    const text = String(value ?? '')
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const csv = '﻿' + rows.map((row) => row.map(escape).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
