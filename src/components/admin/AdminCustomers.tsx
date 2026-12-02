import { useMemo, useState } from 'react'
import type { Order, Profile, Role } from '../../types'
import { formatDate, formatPrice } from '../../utils/format'
import Icon from '../Icon'
import { EmptyState, ErrorState, PageLoader } from '../StateViews'

interface AdminCustomersProps {
  customers: Profile[]
  orders: Order[]
  currentUserId: string | null
  loading: boolean
  error: string | null
  busyId: string | null
  onReload: () => void
  onViewOrders: (customer: Profile) => void
  onRoleChange: (customer: Profile, role: Role) => void
}

export default function AdminCustomers(props: AdminCustomersProps) {
  const { customers, orders, currentUserId, loading, error, busyId, onReload, onViewOrders, onRoleChange } = props
  const [search, setSearch] = useState('')

  const rows = useMemo(() => {
    const stats = new Map<string, { count: number; spent: number; last: string | null }>()
    orders.forEach((o) => {
      if (!o.user_id) return
      const s = stats.get(o.user_id) ?? { count: 0, spent: 0, last: null }
      s.count += 1
      if (o.status !== 'cancelled') s.spent += o.total
      if (!s.last || o.created_at > s.last) s.last = o.created_at
      stats.set(o.user_id, s)
    })
    const q = search.trim().toLowerCase()
    return customers
      .filter(
        (c) =>
          !q ||
          c.full_name.toLowerCase().includes(q) ||
          (c.email ?? '').toLowerCase().includes(q) ||
          (c.phone ?? '').includes(q),
      )
      .map((c) => ({ customer: c, ...(stats.get(c.id) ?? { count: 0, spent: 0, last: null }) }))
  }, [customers, orders, search])

  if (loading) return <PageLoader label="Loading customers…" />
  if (error) return <ErrorState message={error} onRetry={onReload} />

  return (
    <>
      <div className="admin-toolbar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search name, email or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search customers"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon="user" title="No customers found" message="Registered users will appear here." />
      ) : (
        <div className="card table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>Orders</th>
                <th>Total spent</th>
                <th>Last order</th>
                <th>Role</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ customer, count, spent, last }) => {
                const isSelf = customer.id === currentUserId
                return (
                  <tr key={customer.id} className={busyId === customer.id ? 'is-busy' : ''}>
                    <td>
                      <div className="table-product">
                        <span className="avatar">{(customer.full_name || customer.email || '?').charAt(0).toUpperCase()}</span>
                        <div className="stack">
                          <span>{customer.full_name || 'Unnamed'}</span>
                          <span className="muted small">{customer.email ?? '—'}</span>
                        </div>
                      </div>
                    </td>
                    <td>{customer.phone ?? '—'}</td>
                    <td>{count}</td>
                    <td>{formatPrice(spent)}</td>
                    <td className="muted small">{last ? formatDate(last) : '—'}</td>
                    <td>
                      <select
                        className="input input-sm"
                        value={customer.role}
                        disabled={isSelf || busyId === customer.id}
                        title={isSelf ? 'You cannot change your own role' : undefined}
                        onChange={(e) => onRoleChange(customer, e.target.value as Role)}
                        aria-label="Role"
                      >
                        <option value="customer">Customer</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => onViewOrders(customer)} disabled={count === 0}>
                        View orders
                      </button>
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
