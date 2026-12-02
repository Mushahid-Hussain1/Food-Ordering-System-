import { supabase } from '../lib/supabase'
import type { Product, ProductInput } from '../types'

const IMAGE_BUCKET = 'product-images'

export function normalizeProduct(row: Product): Product {
  return {
    ...row,
    price: Number(row.price),
    rating: Number(row.rating),
    original_price: row.original_price === null || row.original_price === undefined ? null : Number(row.original_price),
    review_count: row.review_count ?? 0,
    tags: row.tags ?? [],
    is_featured: row.is_featured ?? false,
    prep_time: row.prep_time ?? 20,
  }
}

// READ
export async function fetchProducts(): Promise<Product[]> {
  const { data, error } = await supabase.from('products').select('*').order('category').order('name')
  if (error) throw error
  return ((data ?? []) as Product[]).map(normalizeProduct)
}

// CREATE
export async function createProduct(input: ProductInput): Promise<Product> {
  const { data, error } = await supabase.from('products').insert(input).select().single()
  if (error) throw error
  return normalizeProduct(data as Product)
}

// UPDATE (inventory, price, availability ...)
export async function updateProduct(id: string, changes: Partial<ProductInput>): Promise<Product> {
  const { data, error } = await supabase.from('products').update(changes).eq('id', id).select().single()
  if (error) throw error
  return normalizeProduct(data as Product)
}

// DELETE
export async function deleteProduct(id: string): Promise<void> {
  const { error } = await supabase.from('products').delete().eq('id', id)
  if (error) throw error
}

/** Uploads a photo to Supabase Storage and returns its public URL (admin only). */
export async function uploadProductImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file')
  if (file.size > 5 * 1024 * 1024) throw new Error('Image must be smaller than 5 MB')
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, file, {
    cacheControl: '31536000',
    contentType: file.type,
  })
  if (error) throw error
  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
}
