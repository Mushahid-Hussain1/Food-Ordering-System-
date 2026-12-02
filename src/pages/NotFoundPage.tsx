import { Link } from 'react-router-dom'
import { EmptyState } from '../components/StateViews'

export default function NotFoundPage() {
  return (
    <div className="container section">
      <EmptyState
        icon="search"
        title="Page not found"
        message="The page you’re looking for doesn’t exist."
        action={
          <Link to="/" className="btn btn-primary">
            Go home
          </Link>
        }
      />
    </div>
  )
}
