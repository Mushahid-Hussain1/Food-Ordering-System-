import { supabase } from '../lib/supabase'
import type { CartItem } from '../types'
import { normalizeProduct } from './productService'

const CART_SELECT = 'id, product_id, quantity, product:products(*)'

function normalize(row: unknown): CartItem {
  const item = row as CartItem
  return { ...item, product: normalizeProduct(item.product) }
}

export async function fetchCart(userId: string): Promise<CartItem[]> {
  const { data, error } = await supabase
    .from('cart_items')
    .select(CART_SELECT)
    .eq('user_id', userId)
    .order('created_at')
  if (error) throw error
  // Items whose product was deleted come back without a product; skip them.
  return (data ?? []).filter((row) => (row as unknown as CartItem).product).map(normalize)
}

export async function addCartItem(userId: string, productId: string, quantity: number): Promise<CartItem> {
  const { data, error } = await supabase
    .from('cart_items')
    .insert({ user_id: userId, product_id: productId, quantity })
    .select(CART_SELECT)
    .single()
  if (error) throw error
  return normalize(data)
}

export async function updateCartItem(itemId: string, quantity: number): Promise<void> {
  const { error } = await supabase.from('cart_items').update({ quantity }).eq('id', itemId)
  if (error) throw error
}

export async function removeCartItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('cart_items').delete().eq('id', itemId)
  if (error) throw error
}
