import type { OrderStatus } from '../types'
import { STATUS_META } from '../utils/constants'

export default function StatusBadge({ status }: { status: OrderStatus }) {
  const meta = STATUS_META[status]
  return <span className={`badge badge-${meta.tone}`}>{meta.label}</span>
}
