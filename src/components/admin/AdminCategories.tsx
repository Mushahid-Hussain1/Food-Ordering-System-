import { useState, type FormEvent } from 'react'
import { useStore } from '../../context/StoreContext'
import { useToast } from '../../context/ToastContext'
import { createCategory, deleteCategory, updateCategory } from '../../services/storeService'
import type { Category, Product } from '../../types'
import { getErrorMessage } from '../../utils/format'
import Icon from '../Icon'
import { EmptyState } from '../StateViews'

const EMOJI_SUGGESTIONS = ['🍛', '🍢', '🍔', '🍕', '🥡', '🌯', '🍳', '🍟', '🍰', '🥤', '🎁', '🥗', '🍜', '🍗', '🦐', '🧁', '☕', '🥪']

interface AdminCategoriesProps {
  products: Product[]
  /** Called after a rename so product rows show the new category name */
  onRenamed: () => void
}

export default function AdminCategories({ products, onRenamed }: AdminCategoriesProps) {
  const { categories, refreshCategories } = useStore()
  const { showToast } = useToast()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('🍽️')
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editEmoji, setEditEmoji] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const counts = new Map<string, number>()
  products.forEach((p) => counts.set(p.category, (counts.get(p.category) ?? 0) + 1))

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) {
      showToast('Category name must be at least 2 characters', 'error')
      return
    }
    setSaving(true)
    try {
      const nextOrder = Math.max(0, ...categories.map((c) => c.sort_order)) + 1
      await createCategory({ name: name.trim(), emoji: emoji || '🍽️', sort_order: nextOrder })
      await refreshCategories()
      showToast(`Category “${name.trim()}” created`, 'success')
      setName('')
      setEmoji('🍽️')
    } catch (err) {
      const message = getErrorMessage(err)
      showToast(message.includes('duplicate') ? 'A category with this name already exists' : message, 'error')
    } finally {
      setSaving(false)
    }
  }

  function startEdit(category: Category) {
    setEditingId(category.id)
    setEditName(category.name)
    setEditEmoji(category.emoji)
  }

  async function saveEdit(category: Category) {
    if (editName.trim().length < 2) return
    setBusyId(category.id)
    try {
      await updateCategory(category.id, { name: editName.trim(), emoji: editEmoji || '🍽️' })
      await refreshCategories()
      if (editName.trim() !== category.name) onRenamed()
      setEditingId(null)
      showToast('Category updated', 'success')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function move(category: Category, direction: -1 | 1) {
    const index = categories.findIndex((c) => c.id === category.id)
    const other = categories[index + direction]
    if (!other) return
    setBusyId(category.id)
    try {
      // swap positions (use the index so equal sort_order values still move)
      await Promise.all([
        updateCategory(category.id, { sort_order: index + direction + 1 }),
        updateCategory(other.id, { sort_order: index + 1 }),
      ])
      await refreshCategories()
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(category: Category) {
    if (!window.confirm(`Delete the category “${category.name}”?`)) return
    setBusyId(category.id)
    try {
      await deleteCategory(category.id)
      await refreshCategories()
      showToast('Category deleted', 'info')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="admin-split">
      <form className="card panel form-panel" onSubmit={handleCreate}>
        <h3>New category</h3>
        <label className="field">
          <span>Name</span>
          <input className="input" placeholder="e.g. Seafood" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <div className="field">
          <span>Icon</span>
          <div className="emoji-picker">
            {EMOJI_SUGGESTIONS.map((e) => (
              <button type="button" key={e} className={emoji === e ? 'active' : ''} onClick={() => setEmoji(e)} aria-label={`Use ${e}`}>
                {e}
              </button>
            ))}
            <input className="input emoji-input" value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={4} aria-label="Custom emoji" />
          </div>
        </div>
        <button className="btn btn-primary" disabled={saving}>
          {saving ? <span className="spinner spinner-sm" /> : (
            <>
              <Icon name="plus" size={18} /> Add category
            </>
          )}
        </button>
        <p className="small muted">Customers see categories in this order on the home page and menu.</p>
      </form>

      {categories.length === 0 ? (
        <EmptyState icon="grid" title="No categories" message="Create your first category." />
      ) : (
        <ul className="card category-admin-list">
          {categories.map((category, index) => {
            const count = counts.get(category.name) ?? 0
            const busy = busyId === category.id
            const isEditing = editingId === category.id
            return (
              <li key={category.id} className={busy ? 'is-busy' : ''}>
                <div className="order-btns">
                  <button className="icon-btn" disabled={busy || index === 0} onClick={() => move(category, -1)} aria-label="Move up">
                    ▲
                  </button>
                  <button
                    className="icon-btn"
                    disabled={busy || index === categories.length - 1}
                    onClick={() => move(category, 1)}
                    aria-label="Move down"
                  >
                    ▼
                  </button>
                </div>
                {isEditing ? (
                  <>
                    <input className="input emoji-input" value={editEmoji} onChange={(e) => setEditEmoji(e.target.value)} maxLength={4} aria-label="Emoji" />
                    <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={40} aria-label="Name" />
                    <button className="btn btn-primary btn-sm" onClick={() => saveEdit(category)} disabled={busy}>
                      Save
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <span className="category-emoji small-emoji">{category.emoji}</span>
                    <div className="stack grow">
                      <strong>{category.name}</strong>
                      <span className="muted small">
                        {count} dish{count !== 1 && 'es'}
                      </span>
                    </div>
                    <button className="icon-btn" onClick={() => startEdit(category)} disabled={busy} aria-label="Edit">
                      <Icon name="edit" size={18} />
                    </button>
                    <button
                      className="icon-btn danger"
                      onClick={() => handleDelete(category)}
                      disabled={busy || count > 0}
                      title={count > 0 ? 'Move or delete its dishes first' : 'Delete'}
                      aria-label="Delete"
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
