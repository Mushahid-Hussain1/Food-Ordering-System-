import { useMemo, useState } from 'react'
import { useStore } from '../../context/StoreContext'
import type { Product, ProductInput } from '../../types'
import { LOW_STOCK_LIMIT } from '../../utils/constants'
import { formatPrice } from '../../utils/format'
import Icon from '../Icon'
import ProductImage from '../ProductImage'
import { EmptyState, ErrorState, PageLoader } from '../StateViews'

interface AdminProductsProps {
  products: Product[]
  loading: boolean
  error: string | null
  busyId: string | null
  onReload: () => void
  onCreate: () => void
  onEdit: (product: Product) => void
  onDuplicate: (product: Product) => void
  onDelete: (product: Product) => void
  onQuickUpdate: (product: Product, changes: Partial<ProductInput>) => void
}

export default function AdminProducts(props: AdminProductsProps) {
  const { products, loading, error, busyId, onReload, onCreate, onEdit, onDuplicate, onDelete, onQuickUpdate } = props
  const { categories } = useStore()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [lowOnly, setLowOnly] = useState(false)

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter(
      (p) =>
        (category === 'All' || p.category === category) &&
        (!lowOnly || p.stock <= LOW_STOCK_LIMIT) &&
        (!q || p.name.toLowerCase().includes(q)),
    )
  }, [products, search, category, lowOnly])

  if (loading) return <PageLoader label="Loading menu…" />
  if (error) return <ErrorState message={error} onRetry={onReload} />

  return (
    <>
      <div className="admin-toolbar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search menu items"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search menu items"
          />
        </div>
        <select className="input toolbar-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="All">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.emoji} {c.name}
            </option>
          ))}
        </select>
        <button className={`btn ${lowOnly ? 'btn-primary' : 'btn-outline'}`} onClick={() => setLowOnly((v) => !v)}>
          Low stock
        </button>
        <button className="btn btn-primary" onClick={onCreate}>
          <Icon name="plus" size={18} /> Add item
        </button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon="box"
          title={products.length === 0 ? 'No menu items' : 'Nothing matches'}
          message={products.length === 0 ? 'Add your first dish to start taking orders.' : 'Try another search or filter.'}
        />
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th>Price</th>
                <th>Stock</th>
                <th>Available</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visible.map((product) => {
                const busy = busyId === product.id
                return (
                  <tr key={product.id} className={busy ? 'is-busy' : ''}>
                    <td>
                      <div className="table-product">
                        <ProductImage src={product.image_url} alt={product.name} category={product.category} className="table-thumb" />
                        <div className="stack">
                          <span>{product.name}</span>
                          <span className="table-tags">
                            {product.is_featured && <span className="mini-tag">⭐ Featured</span>}
                            {product.original_price && <span className="mini-tag sale">Sale</span>}
                            {product.review_count > 0 && (
                              <span className="muted small">
                                ★ {product.rating.toFixed(1)} ({product.review_count})
                              </span>
                            )}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="muted">{product.category}</td>
                    <td>
                      {formatPrice(product.price)}
                      {product.original_price && (
                        <s className="muted small block">{formatPrice(product.original_price)}</s>
                      )}
                    </td>
                    <td>
                      <div className="stepper stepper-sm">
                        <button
                          onClick={() => onQuickUpdate(product, { stock: product.stock - 1 })}
                          disabled={busy || product.stock === 0}
                          aria-label="Decrease stock"
                        >
                          <Icon name="minus" size={14} />
                        </button>
                        <span className={product.stock <= LOW_STOCK_LIMIT ? 'text-danger' : ''}>{product.stock}</span>
                        <button onClick={() => onQuickUpdate(product, { stock: product.stock + 1 })} disabled={busy} aria-label="Increase stock">
                          <Icon name="plus" size={14} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={product.is_available}
                          disabled={busy}
                          onChange={(e) => onQuickUpdate(product, { is_available: e.target.checked })}
                          aria-label={`${product.name} available`}
                        />
                        <span />
                      </label>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-btn" onClick={() => onEdit(product)} disabled={busy} aria-label="Edit" title="Edit">
                          <Icon name="edit" size={18} />
                        </button>
                        <button className="icon-btn" onClick={() => onDuplicate(product)} disabled={busy} aria-label="Duplicate" title="Duplicate">
                          <Icon name="copy" size={18} />
                        </button>
                        <button className="icon-btn danger" onClick={() => onDelete(product)} disabled={busy} aria-label="Delete">
                          <Icon name="trash" size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
