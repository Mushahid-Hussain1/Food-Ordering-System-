import { supabase } from '../lib/supabase'
import type { Category, Coupon, CouponInput, Review, StoreSettings } from '../types'

// ---------------- Store settings ----------------

function normalizeSettings(row: StoreSettings): StoreSettings {
  return {
    ...row,
    delivery_fee: Number(row.delivery_fee),
    free_delivery_threshold: Number(row.free_delivery_threshold),
    min_order: Number(row.min_order),
  }
}

export async function fetchSettings(): Promise<StoreSettings> {
  const { data, error } = await supabase.from('store_settings').select('*').eq('id', 1).single()
  if (error) throw error
  return normalizeSettings(data as StoreSettings)
}

export async function updateSettings(changes: Partial<StoreSettings>): Promise<StoreSettings> {
  const { data, error } = await supabase
    .from('store_settings')
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select()
    .single()
  if (error) throw error
  return normalizeSettings(data as StoreSettings)
}

export function subscribeToSettings(onChange: () => void): () => void {
  const channel = supabase
    .channel(`settings-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'store_settings' }, onChange)
    .subscribe()
  return () => {
    supabase.removeChannel(channel)
  }
}

// ---------------- Categories ----------------

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase.from('categories').select('*').order('sort_order').order('name')
  if (error) throw error
  return (data ?? []) as Category[]
}

export async function createCategory(input: Omit<Category, 'id'>): Promise<Category> {
  const { data, error } = await supabase.from('categories').insert(input).select().single()
  if (error) throw error
  return data as Category
}

export async function updateCategory(id: string, changes: Partial<Omit<Category, 'id'>>): Promise<Category> {
  const { data, error } = await supabase.from('categories').update(changes).eq('id', id).select().single()
  if (error) throw error
  return data as Category
}

export async function deleteCategory(id: string): Promise<void> {
  const { error } = await supabase.from('categories').delete().eq('id', id)
  if (error) {
    // 23503 = foreign key violation: products still use this category
    if (error.code === '23503') throw new Error('Move or delete the dishes in this category first')
    throw error
  }
}

// ---------------- Coupons (admin) ----------------

function normalizeCoupon(row: Coupon): Coupon {
  return {
    ...row,
    discount_value: Number(row.discount_value),
    max_discount: row.max_discount === null ? null : Number(row.max_discount),
    min_order: Number(row.min_order),
  }
}

export async function fetchCoupons(): Promise<Coupon[]> {
  const { data, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as Coupon[]).map(normalizeCoupon)
}

export async function createCoupon(input: CouponInput): Promise<Coupon> {
  const { data, error } = await supabase.from('coupons').insert(input).select().single()
  if (error) {
    if (error.code === '23505') throw new Error('A promo code with this name already exists')
    throw error
  }
  return normalizeCoupon(data as Coupon)
}

export async function updateCoupon(id: string, changes: Partial<CouponInput>): Promise<Coupon> {
  const { data, error } = await supabase.from('coupons').update(changes).eq('id', id).select().single()
  if (error) throw error
  return normalizeCoupon(data as Coupon)
}

export async function deleteCoupon(id: string): Promise<void> {
  const { error } = await supabase.from('coupons').delete().eq('id', id)
  if (error) throw error
}

// ---------------- Reviews ----------------

export async function fetchProductReviews(productId: string): Promise<Review[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(20)
  if (error) throw error
  return (data ?? []) as Review[]
}

export async function fetchMyReviews(userId: string): Promise<Review[]> {
  const { data, error } = await supabase.from('reviews').select('*').eq('user_id', userId)
  if (error) throw error
  return (data ?? []) as Review[]
}

export async function fetchAllReviews(): Promise<Review[]> {
  const { data, error } = await supabase.from('reviews').select('*').order('created_at', { ascending: false }).limit(200)
  if (error) throw error
  return (data ?? []) as Review[]
}

export async function submitReview(orderId: string, productId: string, rating: number, comment: string): Promise<void> {
  const { error } = await supabase.rpc('submit_review', {
    p_order_id: orderId,
    p_product_id: productId,
    p_rating: rating,
    p_comment: comment,
  })
  if (error) throw error
}

export async function deleteReview(id: string): Promise<void> {
  const { error } = await supabase.from('reviews').delete().eq('id', id)
  if (error) throw error
}
