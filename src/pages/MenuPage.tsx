import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import ProductGrid from '../components/ProductGrid'
import { EmptyState, ErrorState } from '../components/StateViews'
import { useStore } from '../context/StoreContext'
import { useDebounce } from '../hooks/useDebounce'
import { useProducts } from '../hooks/useProducts'
import type { ProductTag } from '../types'
import { TAG_META } from '../utils/constants'

type SortOption = 'popular' | 'price-asc' | 'price-desc' | 'name' | 'fastest'
type QuickFilter = 'deals' | ProductTag

const QUICK_FILTERS: { id: QuickFilter; label: string }[] = [
  { id: 'deals', label: '🎁 On sale' },
  { id: 'bestseller', label: `${TAG_META.bestseller.icon} Bestsellers` },
  { id: 'new', label: `${TAG_META.new.icon} New` },
  { id: 'veg', label: `${TAG_META.veg.icon} Veg` },
  { id: 'spicy', label: `${TAG_META.spicy.icon} Spicy` },
]

export default function MenuPage() {
  const { products, loading, error, reload } = useProducts()
  const { categories } = useStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortOption>('popular')
  const [hideSoldOut, setHideSoldOut] = useState(false)
  const debouncedSearch = useDebounce(search, 300)

  const activeCategory = searchParams.get('category') ?? 'All'
  const quick = (searchParams.get('deals') ? 'deals' : searchParams.get('tag')) as QuickFilter | null

  function updateParams(category: string, nextQuick: QuickFilter | null) {
    const params: Record<string, string> = {}
    if (category !== 'All') params.category = category
    if (nextQuick === 'deals') params.deals = '1'
    else if (nextQuick) params.tag = nextQuick
    setSearchParams(params)
  }

  const visibleProducts = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase()
    const filtered = products.filter((p) => {
      if (activeCategory !== 'All' && p.category !== activeCategory) return false
      if (quick === 'deals' && !p.original_price) return false
      if (quick && quick !== 'deals' && !p.tags.includes(quick)) return false
      if (hideSoldOut && (!p.is_available || p.stock === 0)) return false
      if (!query) return true
      return (
        p.name.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query)
      )
    })
    const sorted = [...filtered]
    switch (sort) {
      case 'price-asc':
        sorted.sort((a, b) => a.price - b.price)
        break
      case 'price-desc':
        sorted.sort((a, b) => b.price - a.price)
        break
      case 'name':
        sorted.sort((a, b) => a.name.localeCompare(b.name))
        break
      case 'fastest':
        sorted.sort((a, b) => a.prep_time - b.prep_time)
        break
      default:
        sorted.sort((a, b) => b.rating - a.rating || b.review_count - a.review_count)
    }
    // Sold-out items go to the end
    return sorted.sort((a, b) => Number(b.is_available && b.stock > 0) - Number(a.is_available && a.stock > 0))
  }, [products, activeCategory, quick, debouncedSearch, sort, hideSoldOut])

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>()
    products.forEach((p) => map.set(p.category, (map.get(p.category) ?? 0) + 1))
    return map
  }, [products])

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>Our menu</h1>
          <p className="muted">Freshly cooked to order. Tap any dish to see details and reviews.</p>
        </div>
      </div>

      <div className="menu-toolbar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search dishes, e.g. biryani, pizza, shake"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search dishes"
          />
        </div>
        <select className="input sort-select" value={sort} onChange={(e) => setSort(e.target.value as SortOption)} aria-label="Sort dishes">
          <option value="popular">Most popular</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
          <option value="fastest">Fastest to prepare</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      <div className="chips" role="tablist" aria-label="Categories">
        <button
          role="tab"
          aria-selected={activeCategory === 'All'}
          className={`chip ${activeCategory === 'All' ? 'active' : ''}`}
          onClick={() => updateParams('All', quick)}
        >
          🍽️ All <span className="chip-count">{products.length}</span>
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            role="tab"
            aria-selected={activeCategory === category.name}
            className={`chip ${activeCategory === category.name ? 'active' : ''}`}
            onClick={() => updateParams(category.name, quick)}
          >
            {category.emoji} {category.name} <span className="chip-count">{countByCategory.get(category.name) ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="chips chips-secondary">
        {QUICK_FILTERS.map((f) => (
          <button
            key={f.id}
            className={`chip chip-soft ${quick === f.id ? 'active' : ''}`}
            onClick={() => updateParams(activeCategory, quick === f.id ? null : f.id)}
            aria-pressed={quick === f.id}
          >
            {f.label}
          </button>
        ))}
        <label className="chip chip-soft chip-check">
          <input type="checkbox" checked={hideSoldOut} onChange={(e) => setHideSoldOut(e.target.checked)} />
          In stock only
        </label>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !loading && visibleProducts.length === 0 ? (
        <EmptyState
          icon="search"
          title="No dishes found"
          message="Try a different search term or filter."
          action={
            <button
              className="btn btn-outline"
              onClick={() => {
                setSearch('')
                setHideSoldOut(false)
                updateParams('All', null)
              }}
            >
              Clear filters
            </button>
          }
        />
      ) : (
        <>
          {!loading && (
            <p className="result-count muted">
              Showing {visibleProducts.length} dish{visibleProducts.length !== 1 && 'es'}
            </p>
          )}
          <ProductGrid products={visibleProducts} loading={loading} />
        </>
      )}
    </div>
  )
}
