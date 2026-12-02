import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useToast } from '../../context/ToastContext'
import { createCoupon, deleteCoupon, fetchCoupons, updateCoupon } from '../../services/storeService'
import type { Coupon, CouponInput, DiscountType } from '../../types'
import { formatDate, formatPrice, getErrorMessage } from '../../utils/format'
import Icon from '../Icon'
import { EmptyState, ErrorState, PageLoader } from '../StateViews'

interface FormState {
  code: string
  description: string
  discount_type: DiscountType
  discount_value: string
  max_discount: string
  min_order: string
  usage_limit: string
  expires_at: string
}

const EMPTY: FormState = {
  code: '',
  description: '',
  discount_type: 'percent',
  discount_value: '10',
  max_discount: '',
  min_order: '0',
  usage_limit: '',
  expires_at: '',
}

function couponStatus(c: Coupon): { label: string; tone: string } {
  if (!c.is_active) return { label: 'Paused', tone: 'neutral' }
  if (c.expires_at && new Date(c.expires_at) < new Date()) return { label: 'Expired', tone: 'danger' }
  if (c.usage_limit !== null && c.used_count >= c.usage_limit) return { label: 'Used up', tone: 'danger' }
  return { label: 'Active', tone: 'success' }
}

function describe(c: Pick<Coupon, 'discount_type' | 'discount_value' | 'max_discount' | 'min_order'>): string {
  const value = c.discount_type === 'percent' ? `${c.discount_value}% off` : `${formatPrice(c.discount_value)} off`
  const cap = c.discount_type === 'percent' && c.max_discount ? ` (max ${formatPrice(c.max_discount)})` : ''
  const min = c.min_order > 0 ? ` on orders over ${formatPrice(c.min_order)}` : ''
  return value + cap + min
}

export default function AdminCoupons() {
  const { showToast } = useToast()
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setCoupons(await fetchCoupons())
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const value = Number(form.discount_value)
  let formError: string | null = null
  if (!/^[A-Z0-9]{3,20}$/.test(form.code)) formError = 'Code: 3–20 letters or numbers, no spaces'
  else if (!(value > 0)) formError = 'Discount must be more than 0'
  else if (form.discount_type === 'percent' && value > 100) formError = 'Percent cannot be more than 100'
  else if (form.max_discount !== '' && !(Number(form.max_discount) > 0)) formError = 'Max discount must be more than 0'
  else if (form.usage_limit !== '' && !(Number.isInteger(Number(form.usage_limit)) && Number(form.usage_limit) > 0))
    formError = 'Usage limit must be a whole number'

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (formError) {
      showToast(formError, 'error')
      return
    }
    const input: CouponInput = {
      code: form.code,
      description: form.description.trim(),
      discount_type: form.discount_type,
      discount_value: value,
      max_discount: form.discount_type === 'percent' && form.max_discount !== '' ? Number(form.max_discount) : null,
      min_order: Number(form.min_order) || 0,
      usage_limit: form.usage_limit === '' ? null : Number(form.usage_limit),
      expires_at: form.expires_at ? new Date(`${form.expires_at}T23:59:59`).toISOString() : null,
      is_active: true,
    }
    if (!input.description) input.description = describe(input)
    setSaving(true)
    try {
      const created = await createCoupon(input)
      setCoupons((current) => [created, ...current])
      setForm(EMPTY)
      showToast(`Promo code ${created.code} created`, 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  async function toggleActive(c: Coupon) {
    setBusyId(c.id)
    try {
      const updated = await updateCoupon(c.id, { is_active: !c.is_active })
      setCoupons((current) => current.map((x) => (x.id === c.id ? updated : x)))
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(c: Coupon) {
    if (!window.confirm(`Delete promo code ${c.code}?`)) return
    setBusyId(c.id)
    try {
      await deleteCoupon(c.id)
      setCoupons((current) => current.filter((x) => x.id !== c.id))
      showToast('Promo code deleted', 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-split">
      <form className="card panel form-panel" onSubmit={handleCreate} noValidate>
        <h3>New promo code</h3>
        <label className="field">
          <span>Code</span>
          <input
            className="input code-input"
            placeholder="e.g. EID25"
            value={form.code}
            onChange={(e) => update('code', e.target.value.toUpperCase().replace(/\s/g, ''))}
            maxLength={20}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Type</span>
            <select className="input" value={form.discount_type} onChange={(e) => update('discount_type', e.target.value as DiscountType)}>
              <option value="percent">Percent (%)</option>
              <option value="flat">Flat (Rs.)</option>
            </select>
          </label>
          <label className="field">
            <span>{form.discount_type === 'percent' ? 'Percent off' : 'Rs. off'}</span>
            <input className="input" type="number" min="1" value={form.discount_value} onChange={(e) => update('discount_value', e.target.value)} />
          </label>
        </div>
        <div className="field-row">
          {form.discount_type === 'percent' && (
            <label className="field">
              <span>Max discount (Rs.)</span>
              <input className="input" type="number" min="1" placeholder="No cap" value={form.max_discount} onChange={(e) => update('max_discount', e.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Min. order (Rs.)</span>
            <input className="input" type="number" min="0" value={form.min_order} onChange={(e) => update('min_order', e.target.value)} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Usage limit</span>
            <input className="input" type="number" min="1" placeholder="Unlimited" value={form.usage_limit} onChange={(e) => update('usage_limit', e.target.value)} />
          </label>
          <label className="field">
            <span>Expires on</span>
            <input className="input" type="date" value={form.expires_at} onChange={(e) => update('expires_at', e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Description (shown to customers)</span>
          <input
            className="input"
            placeholder={describe({
              discount_type: form.discount_type,
              discount_value: value || 0,
              max_discount: form.max_discount ? Number(form.max_discount) : null,
              min_order: Number(form.min_order) || 0,
            })}
            value={form.description}
            onChange={(e) => update('description', e.target.value)}
          />
        </label>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? <span className="spinner spinner-sm" /> : (
            <>
              <Icon name="tag" size={18} /> Create code
            </>
          )}
        </button>
      </form>

      <div>
        {loading ? (
          <PageLoader label="Loading promo codes…" />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : coupons.length === 0 ? (
          <EmptyState icon="tag" title="No promo codes" message="Create a code to run a promotion." />
        ) : (
          <div className="coupon-grid">
            {coupons.map((c) => {
              const status = couponStatus(c)
              return (
                <article key={c.id} className={`coupon-card ${busyId === c.id ? 'is-busy' : ''}`}>
                  <div className="coupon-top">
                    <span className="coupon-code">{c.code}</span>
                    <span className={`badge badge-${status.tone}`}>{status.label}</span>
                  </div>
                  <p className="small">{c.description || describe(c)}</p>
                  <div className="coupon-meta muted small">
                    <span>
                      Used {c.used_count}
                      {c.usage_limit !== null ? ` / ${c.usage_limit}` : ' times'}
                    </span>
                    <span>{c.expires_at ? `Expires ${formatDate(c.expires_at)}` : 'No expiry'}</span>
                  </div>
                  {c.usage_limit !== null && (
                    <div className="meter">
                      <div style={{ width: `${Math.min(100, (c.used_count / c.usage_limit) * 100)}%` }} />
                    </div>
                  )}
                  <div className="coupon-actions">
                    <label className="switch" title={c.is_active ? 'Pause' : 'Activate'}>
                      <input type="checkbox" checked={c.is_active} disabled={busyId === c.id} onChange={() => toggleActive(c)} aria-label="Active" />
                      <span />
                    </label>
                    <button className="icon-btn danger" onClick={() => handleDelete(c)} disabled={busyId === c.id} aria-label="Delete">
                      <Icon name="trash" size={18} />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
