import { useState, type FormEvent } from 'react'
import { useStore } from '../../context/StoreContext'
import { useToast } from '../../context/ToastContext'
import { updateSettings } from '../../services/storeService'
import type { StoreSettings } from '../../types'
import { formatPrice, getErrorMessage } from '../../utils/format'
import Icon from '../Icon'

type FormState = Record<keyof StoreSettings, string | boolean>

function toForm(s: StoreSettings): FormState {
  return {
    is_open: s.is_open,
    closed_message: s.closed_message,
    delivery_fee: String(s.delivery_fee),
    free_delivery_threshold: String(s.free_delivery_threshold),
    min_order: String(s.min_order),
    estimated_delivery_minutes: String(s.estimated_delivery_minutes),
    contact_phone: s.contact_phone,
    opening_hours: s.opening_hours,
  }
}

export default function AdminSettings() {
  const { settings, setSettings } = useStore()
  const { showToast } = useToast()
  const [form, setForm] = useState<FormState>(() => toForm(settings))
  const [saving, setSaving] = useState(false)
  const [toggling, setToggling] = useState(false)

  function update(key: keyof StoreSettings, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function toggleOpen() {
    setToggling(true)
    try {
      const updated = await updateSettings({ is_open: !settings.is_open })
      setSettings(updated)
      update('is_open', updated.is_open)
      showToast(updated.is_open ? 'Store is now OPEN 🟢' : 'Store is now CLOSED 🔴', updated.is_open ? 'success' : 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setToggling(false)
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    const numbers = {
      delivery_fee: Number(form.delivery_fee),
      free_delivery_threshold: Number(form.free_delivery_threshold),
      min_order: Number(form.min_order),
      estimated_delivery_minutes: Number(form.estimated_delivery_minutes),
    }
    if (Object.values(numbers).some((n) => Number.isNaN(n) || n < 0)) {
      showToast('Please enter valid numbers', 'error')
      return
    }
    if (numbers.estimated_delivery_minutes < 5 || numbers.estimated_delivery_minutes > 240) {
      showToast('Delivery time must be between 5 and 240 minutes', 'error')
      return
    }
    setSaving(true)
    try {
      const updated = await updateSettings({
        ...numbers,
        closed_message: String(form.closed_message).trim() || settings.closed_message,
        contact_phone: String(form.contact_phone).trim(),
        opening_hours: String(form.opening_hours).trim(),
      })
      setSettings(updated)
      showToast('Settings saved', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="settings-layout">
      <div className={`card panel store-status ${settings.is_open ? 'open' : 'closed'}`}>
        <div>
          <span className="store-status-dot" />
          <div>
            <h3>Store is {settings.is_open ? 'open' : 'closed'}</h3>
            <p className="muted small">
              {settings.is_open
                ? 'Customers can place orders right now.'
                : 'Customers can browse the menu but cannot place orders.'}
            </p>
          </div>
        </div>
        <button className={`btn ${settings.is_open ? 'btn-danger-ghost' : 'btn-primary'}`} onClick={toggleOpen} disabled={toggling}>
          {toggling ? <span className="spinner spinner-sm" /> : settings.is_open ? 'Close store' : 'Open store'}
        </button>
      </div>

      <form className="card panel form-panel" onSubmit={handleSave}>
        <h3>Delivery & ordering</h3>
        <div className="field-row">
          <label className="field">
            <span>Delivery fee (Rs.)</span>
            <input className="input" type="number" min="0" value={String(form.delivery_fee)} onChange={(e) => update('delivery_fee', e.target.value)} />
          </label>
          <label className="field">
            <span>Free delivery above (Rs.)</span>
            <input
              className="input"
              type="number"
              min="0"
              value={String(form.free_delivery_threshold)}
              onChange={(e) => update('free_delivery_threshold', e.target.value)}
            />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Minimum order (Rs.)</span>
            <input className="input" type="number" min="0" value={String(form.min_order)} onChange={(e) => update('min_order', e.target.value)} />
          </label>
          <label className="field">
            <span>Estimated delivery (min)</span>
            <input
              className="input"
              type="number"
              min="5"
              max="240"
              value={String(form.estimated_delivery_minutes)}
              onChange={(e) => update('estimated_delivery_minutes', e.target.value)}
            />
          </label>
        </div>
        <p className="small muted">
          Preview: delivery costs {formatPrice(Number(form.delivery_fee) || 0)}, free above{' '}
          {formatPrice(Number(form.free_delivery_threshold) || 0)}, minimum order {formatPrice(Number(form.min_order) || 0)}.
        </p>

        <h3>Store info</h3>
        <div className="field-row">
          <label className="field">
            <span>Contact phone</span>
            <input className="input" value={String(form.contact_phone)} onChange={(e) => update('contact_phone', e.target.value)} />
          </label>
          <label className="field">
            <span>Opening hours</span>
            <input className="input" value={String(form.opening_hours)} onChange={(e) => update('opening_hours', e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Message shown when closed</span>
          <input className="input" value={String(form.closed_message)} onChange={(e) => update('closed_message', e.target.value)} />
        </label>

        <button className="btn btn-primary" disabled={saving}>
          {saving ? <span className="spinner spinner-sm" /> : (
            <>
              <Icon name="check" size={18} /> Save settings
            </>
          )}
        </button>
      </form>
    </div>
  )
}
