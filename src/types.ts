export type Role = 'customer' | 'admin'

export interface Profile {
  id: string
  full_name: string
  email: string | null
  phone: string | null
  role: Role
  created_at: string
}

export interface Product {
  id: string
  name: string
  description: string
  price: number
  category: string
  image_url: string | null
  stock: number
  is_available: boolean
  rating: number
  review_count: number
  /** Price before discount; shown crossed out when set */
  original_price: number | null
  is_featured: boolean
  tags: ProductTag[]
  prep_time: number
  created_at: string
}

export type ProductTag = 'spicy' | 'veg' | 'bestseller' | 'new'

/** Fields an admin can create or edit. */
export type ProductInput = Pick<
  Product,
  | 'name'
  | 'description'
  | 'price'
  | 'original_price'
  | 'category'
  | 'image_url'
  | 'stock'
  | 'is_available'
  | 'rating'
  | 'is_featured'
  | 'tags'
  | 'prep_time'
>

export interface Category {
  id: string
  name: string
  emoji: string
  sort_order: number
}

export interface StoreSettings {
  is_open: boolean
  closed_message: string
  delivery_fee: number
  free_delivery_threshold: number
  min_order: number
  estimated_delivery_minutes: number
  contact_phone: string
  opening_hours: string
}

export type DiscountType = 'percent' | 'flat'

export interface Coupon {
  id: string
  code: string
  description: string
  discount_type: DiscountType
  discount_value: number
  max_discount: number | null
  min_order: number
  usage_limit: number | null
  used_count: number
  expires_at: string | null
  is_active: boolean
  created_at: string
}

export type CouponInput = Omit<Coupon, 'id' | 'used_count' | 'created_at'>

export interface AppliedCoupon {
  code: string
  description: string
  discount: number
}

export interface Review {
  id: string
  product_id: string
  order_id: string | null
  user_id: string | null
  reviewer_name: string
  rating: number
  comment: string | null
  created_at: string
}

export interface CartItem {
  id: string
  product_id: string
  quantity: number
  product: Product
}

export type OrderStatus = 'pending' | 'preparing' | 'out_for_delivery' | 'delivered' | 'cancelled'

export type PaymentMethod = 'cod' | 'card'

export type PaymentStatus = 'unpaid' | 'paid' | 'refunded'

export type OrderSource = 'online' | 'admin'

export interface OrderItem {
  id: string
  product_id: string | null
  product_name: string
  unit_price: number
  quantity: number
}

export interface Order {
  id: string
  /** null for walk-in / phone orders created by an admin */
  user_id: string | null
  customer_name: string
  status: OrderStatus
  payment_status: PaymentStatus
  source: OrderSource
  updated_at: string
  subtotal: number
  delivery_fee: number
  discount: number
  coupon_code: string | null
  total: number
  address: string
  phone: string
  notes: string | null
  payment_method: PaymentMethod
  created_at: string
  order_items: OrderItem[]
}

/** Line used when an admin creates or edits an order */
export interface OrderLine {
  product_id: string
  quantity: number
}

export interface AdminOrderDraft {
  userId: string | null
  customerName: string
  phone: string
  address: string
  notes: string
  paymentMethod: PaymentMethod
  paymentStatus: Exclude<PaymentStatus, 'refunded'>
  items: OrderLine[]
}

export interface CheckoutInput {
  address: string
  phone: string
  notes: string
  paymentMethod: PaymentMethod
  couponCode: string | null
}
