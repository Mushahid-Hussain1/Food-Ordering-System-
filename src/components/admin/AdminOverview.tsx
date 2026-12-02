import { useMemo } from 'react'
import type { Order, Product, Profile } from '../../types'
import { ACTIVE_STATUSES, ALL_STATUSES, LOW_STOCK_LIMIT, STATUS_META } from '../../utils/constants'
import { formatDate, formatPrice, shortId } from '../../utils/format'
import Icon, { type IconName } from '../Icon'
import StatusBadge from '../StatusBadge'

interface AdminOverviewProps {
  orders: Order[]
  products: Product[]
  customers: Profile[]
  onOpenOrders: () => void
  onOpenProducts: () => void
}

function isToday(iso: string): boolean {
  const d = new Date(iso)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

export default function AdminOverview({ orders, products, customers, onOpenOrders, onOpenProducts }: AdminOverviewProps) {
  const data = useMemo(() => {
    const valid = orders.filter((o) => o.status !== 'cancelled')
    const today = valid.filter((o) => isToday(o.created_at))
    const revenue = valid.reduce((sum, o) => sum + o.total, 0)

    const sales = new Map<string, { name: string; quantity: number; revenue: number }>()
    valid.forEach((o) =>
      o.order_items.forEach((item) => {
        const entry = sales.get(item.product_name) ?? { name: item.product_name, quantity: 0, revenue: 0 }
        entry.quantity += item.quantity
        entry.revenue += item.quantity * item.unit_price
        sales.set(item.product_name, entry)
      }),
    )
    const topSellers = [...sales.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5)

    const statusCounts = ALL_STATUSES.map((s) => ({ status: s, count: orders.filter((o) => o.status === s).length }))

    return {
      todayRevenue: today.reduce((sum, o) => sum + o.total, 0),
      todayOrders: today.length,
      revenue,
      avgOrder: valid.length ? revenue / valid.length : 0,
      active: orders.filter((o) => ACTIVE_STATUSES.includes(o.status)).length,
      unpaid: valid.filter((o) => o.payment_status === 'unpaid' && o.status !== 'delivered').length,
      topSellers,
      statusCounts,
      lowStock: products.filter((p) => p.stock <= LOW_STOCK_LIMIT).sort((a, b) => a.stock - b.stock),
      recent: orders.slice(0, 6),
    }
  }, [orders, products])

  const stats: { icon: IconName; label: string; value: string; hint?: string }[] = [
    { icon: 'chart', label: "Today's sales", value: formatPrice(data.todayRevenue), hint: `${data.todayOrders} orders today` },
    { icon: 'box', label: 'Total revenue', value: formatPrice(data.revenue), hint: `${orders.length} orders all time` },
    { icon: 'clock', label: 'Active orders', value: String(data.active), hint: 'Pending, preparing or on the way' },
    { icon: 'user', label: 'Customers', value: String(customers.length), hint: `Avg. order ${formatPrice(data.avgOrder)}` },
  ]

  const maxSold = data.topSellers[0]?.quantity ?? 1

  return (
    <div className="overview">
      <div className="stat-grid">
        {stats.map((s) => (
          <div key={s.label} className="stat-card">
            <span className="stat-icon">
              <Icon name={s.icon} />
            </span>
            <div>
              <span className="stat-label">{s.label}</span>
              <strong className="stat-value">{s.value}</strong>
              {s.hint && <span className="stat-hint">{s.hint}</span>}
            </div>
          </div>
        ))}
      </div>

      <div className="status-strip">
        {data.statusCounts.map(({ status, count }) => (
          <button key={status} className="status-pill" onClick={onOpenOrders}>
            <span className={`dot-tone tone-${STATUS_META[status].tone}`} />
            {STATUS_META[status].label}
            <strong>{count}</strong>
          </button>
        ))}
        {data.unpaid > 0 && (
          <span className="status-pill warn">
            <Icon name="alert" size={14} /> {data.unpaid} unpaid active
          </span>
        )}
      </div>

      <div className="overview-grid">
        <section className="card panel">
          <div className="panel-head">
            <h3>Recent orders</h3>
            <button className="link-arrow btn-reset" onClick={onOpenOrders}>
              All orders <Icon name="arrowRight" size={16} />
            </button>
          </div>
          {data.recent.length === 0 ? (
            <p className="muted panel-empty">No orders yet.</p>
          ) : (
            <ul className="mini-list">
              {data.recent.map((o) => (
                <li key={o.id}>
                  <div>
                    <strong>{o.customer_name || 'Customer'}</strong>
                    <span className="muted small">
                      {shortId(o.id)} · {formatDate(o.created_at)}
                    </span>
                  </div>
                  <span className="mini-amount">{formatPrice(o.total)}</span>
                  <StatusBadge status={o.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card panel">
          <div className="panel-head">
            <h3>Best sellers</h3>
          </div>
          {data.topSellers.length === 0 ? (
            <p className="muted panel-empty">Sales will appear here.</p>
          ) : (
            <ol className="rank-list">
              {data.topSellers.map((item, i) => (
                <li key={item.name}>
                  <span className="rank">{i + 1}</span>
                  <div className="rank-body">
                    <div className="rank-row">
                      <strong>{item.name}</strong>
                      <span className="muted small">
                        {item.quantity} sold · {formatPrice(item.revenue)}
                      </span>
                    </div>
                    <div className="meter">
                      <div style={{ width: `${(item.quantity / maxSold) * 100}%` }} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="card panel">
          <div className="panel-head">
            <h3>Low stock</h3>
            <button className="link-arrow btn-reset" onClick={onOpenProducts}>
              Manage <Icon name="arrowRight" size={16} />
            </button>
          </div>
          {data.lowStock.length === 0 ? (
            <p className="muted panel-empty">
              <Icon name="check" size={16} /> All items are well stocked.
            </p>
          ) : (
            <ul className="mini-list">
              {data.lowStock.map((p) => (
                <li key={p.id}>
                  <div>
                    <strong>{p.name}</strong>
                    <span className="muted small">{p.category}</span>
                  </div>
                  <span className={`badge ${p.stock === 0 ? 'badge-danger' : 'badge-warning'}`}>
                    {p.stock === 0 ? 'Out of stock' : `${p.stock} left`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
