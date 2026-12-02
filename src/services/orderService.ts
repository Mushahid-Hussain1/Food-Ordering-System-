import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { AdminOrderDraft, AppliedCoupon, CheckoutInput, Order, OrderStatus, PaymentStatus } from '../types'

function normalize(row: unknown): Order {
  const order = row as Order
  return {
    ...order,
    subtotal: Number(order.subtotal),
    delivery_fee: Number(order.delivery_fee),
    discount: Number(order.discount ?? 0),
    coupon_code: order.coupon_code ?? null,
    total: Number(order.total),
    order_items: (order.order_items ?? []).map((item) => ({ ...item, unit_price: Number(item.unit_price) })),
  }
}

/** Checkout — runs the place_order() database function. Returns the new order id. */
export async function placeOrder(input: CheckoutInput): Promise<string> {
  const { data, error } = await supabase.rpc('place_order', {
    p_address: input.address,
    p_phone: input.phone,
    p_notes: input.notes,
    p_payment_method: input.paymentMethod,
    p_coupon_code: input.couponCode,
  })
  if (error) throw error
  return data as string
}

/** Checks a promo code against the user's current cart (computed on the server). */
export async function validateCoupon(code: string): Promise<AppliedCoupon> {
  const { data, error } = await supabase.rpc('validate_coupon', { p_code: code })
  if (error) throw error
  const result = data as AppliedCoupon
  return { ...result, discount: Number(result.discount) }
}

export async function fetchMyOrders(userId: string): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(normalize)
}

/** Cancels an order; the database returns its items to stock. */
export async function cancelOrder(orderId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_order', { p_order_id: orderId })
  if (error) throw error
}

// ---------------- Admin (enforced by Row Level Security + is_admin()) ----------------

export async function fetchAllOrders(): Promise<Order[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(normalize)
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
  const { error } = await supabase.from('orders').update({ status }).eq('id', orderId)
  if (error) throw error
}

export async function updatePaymentStatus(orderId: string, paymentStatus: PaymentStatus): Promise<void> {
  const { error } = await supabase.from('orders').update({ payment_status: paymentStatus }).eq('id', orderId)
  if (error) throw error
}

export async function adminCreateOrder(draft: AdminOrderDraft): Promise<string> {
  const { data, error } = await supabase.rpc('admin_create_order', {
    p_customer_name: draft.customerName,
    p_phone: draft.phone,
    p_address: draft.address,
    p_notes: draft.notes,
    p_payment_method: draft.paymentMethod,
    p_payment_status: draft.paymentStatus,
    p_items: draft.items,
    p_user_id: draft.userId,
  })
  if (error) throw error
  return data as string
}

export async function adminUpdateOrder(orderId: string, draft: AdminOrderDraft): Promise<void> {
  const { error } = await supabase.rpc('admin_update_order', {
    p_order_id: orderId,
    p_customer_name: draft.customerName,
    p_phone: draft.phone,
    p_address: draft.address,
    p_notes: draft.notes,
    p_payment_method: draft.paymentMethod,
    p_items: draft.items,
  })
  if (error) throw error
}

export async function adminDeleteOrder(orderId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_order', { p_order_id: orderId })
  if (error) throw error
}

// ---------------- Realtime ----------------

export type OrderChange = RealtimePostgresChangesPayload<Record<string, unknown>>

/**
 * Calls `onChange` whenever an order the current user may see is inserted,
 * updated or deleted. Pass a userId to listen only to that customer's orders.
 * Returns an unsubscribe function.
 */
export function subscribeToOrders(onChange: (change: OrderChange) => void, userId?: string): () => void {
  const channel = supabase
    .channel(`orders-${userId ?? 'all'}-${Math.random().toString(36).slice(2)}`)
    .on(
      'postgres_changes',
      userId
        ? { event: '*', schema: 'public', table: 'orders', filter: `user_id=eq.${userId}` }
        : { event: '*', schema: 'public', table: 'orders' },
      onChange,
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
