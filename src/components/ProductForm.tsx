import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useStore } from '../context/StoreContext'
import { uploadProductImage } from '../services/productService'
import type { Product, ProductInput, ProductTag } from '../types'
import { ALL_TAGS, TAG_META } from '../utils/constants'
import { discountPercent, getErrorMessage } from '../utils/format'
import Icon from './Icon'
import ProductImage from './ProductImage'

interface ProductFormProps {
  initial?: Product | null
  /** Pre-fill from another product ("Duplicate") */
  template?: Product | null
  saving: boolean
  onSubmit: (input: ProductInput) => void
  onCancel: () => void
}

interface FormState {
  name: string
  description: string
  price: string
  original_price: string
  category: string
  image_url: string
  stock: string
  rating: string
  prep_time: string
  is_available: boolean
  is_featured: boolean
  tags: ProductTag[]
}

type Errors = Partial<Record<keyof FormState, string>>

function toFormState(product: Product | null | undefined, defaultCategory: string, copy = false): FormState {
  return {
    name: product ? (copy ? `${product.name} (copy)` : product.name) : '',
    description: product?.description ?? '',
    price: product ? String(product.price) : '',
    original_price: product?.original_price ? String(product.original_price) : '',
    category: product?.category ?? defaultCategory,
    image_url: product?.image_url ?? '',
    stock: product ? String(product.stock) : '20',
    rating: product ? String(product.rating) : '4.5',
    prep_time: product ? String(product.prep_time) : '20',
    is_available: product?.is_available ?? true,
    is_featured: product?.is_featured ?? false,
    tags: product?.tags ?? [],
  }
}

function validate(form: FormState): Errors {
  const errors: Errors = {}
  if (form.name.trim().length < 2) errors.name = 'Name must be at least 2 characters'
  if (!form.category) errors.category = 'Choose a category'
  const price = Number(form.price)
  if (form.price === '' || Number.isNaN(price) || price < 0) errors.price = 'Enter a valid price'
  if (form.original_price !== '') {
    const original = Number(form.original_price)
    if (Number.isNaN(original) || original <= price) errors.original_price = 'Must be higher than the price'
  }
  const stock = Number(form.stock)
  if (form.stock === '' || !Number.isInteger(stock) || stock < 0) errors.stock = 'Whole number, 0 or more'
  const rating = Number(form.rating)
  if (Number.isNaN(rating) || rating < 0 || rating > 5) errors.rating = 'Between 0 and 5'
  const prep = Number(form.prep_time)
  if (!Number.isInteger(prep) || prep < 1 || prep > 180) errors.prep_time = '1 – 180 minutes'
  if (form.image_url && !/^https?:\/\//.test(form.image_url.trim())) errors.image_url = 'Must start with http(s)://'
  return errors
}

export default function ProductForm({ initial, template, saving, onSubmit, onCancel }: ProductFormProps) {
  const { categories } = useStore()
  const [form, setForm] = useState<FormState>(() =>
    toFormState(initial ?? template, categories[0]?.name ?? '', !initial && Boolean(template)),
  )
  const [submitted, setSubmitted] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const errors = validate(form)
  const show = submitted ? errors : {}
  const off = discountPercent(Number(form.price), form.original_price ? Number(form.original_price) : null)

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function toggleTag(tag: ProductTag) {
    setForm((current) => ({
      ...current,
      tags: current.tags.includes(tag) ? current.tags.filter((t) => t !== tag) : [...current.tags, tag],
    }))
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    setUploadError(null)
    try {
      update('image_url', await uploadProductImage(file))
    } catch (err) {
      setUploadError(getErrorMessage(err))
    } finally {
      setUploading(false)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    if (Object.keys(errors).length > 0 || uploading) return
    onSubmit({
      name: form.name.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      original_price: form.original_price === '' ? null : Number(form.original_price),
      category: form.category,
      image_url: form.image_url.trim() || null,
      stock: Number(form.stock),
      rating: Number(form.rating),
      prep_time: Number(form.prep_time),
      is_available: form.is_available,
      is_featured: form.is_featured,
      tags: form.tags,
    })
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <form className="modal modal-lg" onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()} noValidate>
        <div className="modal-head">
          <h2>{initial ? 'Edit menu item' : 'Add menu item'}</h2>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>

        <div className="editor-grid">
          <section className="editor-section">
            <div className="image-picker">
              <ProductImage
                src={form.image_url.trim() || null}
                alt="Preview"
                category={form.category}
                className="image-preview"
              />
              <div className="image-picker-actions">
                <input ref={fileInput} type="file" accept="image/*" hidden onChange={handleFile} />
                <button type="button" className="btn btn-outline btn-sm" onClick={() => fileInput.current?.click()} disabled={uploading}>
                  {uploading ? <span className="spinner spinner-sm" /> : 'Upload photo'}
                </button>
                {form.image_url && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => update('image_url', '')}>
                    Remove
                  </button>
                )}
              </div>
              {uploadError && <small className="field-error">{uploadError}</small>}
            </div>

            <label className="field">
              <span>…or paste an image URL</span>
              <input
                className={`input ${show.image_url ? 'has-error' : ''}`}
                placeholder="https://…"
                value={form.image_url}
                onChange={(e) => update('image_url', e.target.value)}
              />
              {show.image_url && <small className="field-error">{show.image_url}</small>}
            </label>

            <fieldset className="field">
              <legend>Tags</legend>
              <div className="tag-picker">
                {ALL_TAGS.map((tag) => (
                  <button
                    type="button"
                    key={tag}
                    className={`chip ${form.tags.includes(tag) ? 'active' : ''}`}
                    onClick={() => toggleTag(tag)}
                    aria-pressed={form.tags.includes(tag)}
                  >
                    {TAG_META[tag].icon} {TAG_META[tag].label}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="checkbox">
              <input type="checkbox" checked={form.is_available} onChange={(e) => update('is_available', e.target.checked)} />
              <span>Available for ordering</span>
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={form.is_featured} onChange={(e) => update('is_featured', e.target.checked)} />
              <span>Featured on home page (Chef’s specials)</span>
            </label>
          </section>

          <section className="editor-section">
            <label className="field">
              <span>Name</span>
              <input className={`input ${show.name ? 'has-error' : ''}`} value={form.name} onChange={(e) => update('name', e.target.value)} />
              {show.name && <small className="field-error">{show.name}</small>}
            </label>

            <label className="field">
              <span>Description</span>
              <textarea className="input" rows={3} value={form.description} onChange={(e) => update('description', e.target.value)} />
            </label>

            <label className="field">
              <span>Category</span>
              <select className="input" value={form.category} onChange={(e) => update('category', e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
              {show.category && <small className="field-error">{show.category}</small>}
            </label>

            <div className="field-row">
              <label className="field">
                <span>Price (Rs.)</span>
                <input
                  className={`input ${show.price ? 'has-error' : ''}`}
                  type="number"
                  min="0"
                  value={form.price}
                  onChange={(e) => update('price', e.target.value)}
                />
                {show.price && <small className="field-error">{show.price}</small>}
              </label>
              <label className="field">
                <span>Original price {off ? <em className="text-success">· {off}% off</em> : '(for sale)'}</span>
                <input
                  className={`input ${show.original_price ? 'has-error' : ''}`}
                  type="number"
                  min="0"
                  placeholder="Optional"
                  value={form.original_price}
                  onChange={(e) => update('original_price', e.target.value)}
                />
                {show.original_price && <small className="field-error">{show.original_price}</small>}
              </label>
            </div>

            <div className="field-row field-row-3">
              <label className="field">
                <span>Stock</span>
                <input
                  className={`input ${show.stock ? 'has-error' : ''}`}
                  type="number"
                  min="0"
                  step="1"
                  value={form.stock}
                  onChange={(e) => update('stock', e.target.value)}
                />
                {show.stock && <small className="field-error">{show.stock}</small>}
              </label>
              <label className="field">
                <span>Prep (min)</span>
                <input
                  className={`input ${show.prep_time ? 'has-error' : ''}`}
                  type="number"
                  min="1"
                  max="180"
                  value={form.prep_time}
                  onChange={(e) => update('prep_time', e.target.value)}
                />
                {show.prep_time && <small className="field-error">{show.prep_time}</small>}
              </label>
              <label className="field">
                <span>Rating</span>
                <input
                  className={`input ${show.rating ? 'has-error' : ''}`}
                  type="number"
                  min="0"
                  max="5"
                  step="0.1"
                  value={form.rating}
                  onChange={(e) => update('rating', e.target.value)}
                />
                {show.rating && <small className="field-error">{show.rating}</small>}
              </label>
            </div>
          </section>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
            {saving ? <span className="spinner spinner-sm" /> : initial ? 'Save changes' : 'Add item'}
          </button>
        </div>
      </form>
    </div>
  )
}
