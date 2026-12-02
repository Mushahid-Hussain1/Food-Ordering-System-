import { useStore } from '../context/StoreContext'
import Icon from './Icon'

/** Shown across the site while the admin has the store set to "closed". */
export default function StoreBanner() {
  const { settings } = useStore()
  if (settings.is_open) return null
  return (
    <div className="store-banner" role="status">
      <Icon name="clock" size={16} />
      <span>
        <strong>We’re closed right now.</strong> {settings.closed_message} Opening hours: {settings.opening_hours}
      </span>
    </div>
  )
}
