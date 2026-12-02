import type { OrderStatus, PaymentStatus, ProductTag } from '../types'

export const APP_NAME = 'Zaiqa Express'

export const ORDER_STEPS: OrderStatus[] = ['pending', 'preparing', 'out_for_delivery', 'delivered']

export const ALL_STATUSES: OrderStatus[] = [...ORDER_STEPS, 'cancelled']

export const ACTIVE_STATUSES: OrderStatus[] = ['pending', 'preparing', 'out_for_delivery']

export const STATUS_META: Record<OrderStatus, { label: string; tone: string }> = {
  pending: { label: 'Order placed', tone: 'warning' },
  preparing: { label: 'Preparing', tone: 'info' },
  out_for_delivery: { label: 'On the way', tone: 'brand' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
}

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: string }> = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  refunded: { label: 'Refunded', tone: 'neutral' },
}

export const TAG_META: Record<ProductTag, { label: string; icon: string }> = {
  bestseller: { label: 'Bestseller', icon: '🏆' },
  new: { label: 'New', icon: '✨' },
  spicy: { label: 'Spicy', icon: '🌶️' },
  veg: { label: 'Veg', icon: '🥬' },
}

export const ALL_TAGS = Object.keys(TAG_META) as ProductTag[]

export const LOW_STOCK_LIMIT = 5
