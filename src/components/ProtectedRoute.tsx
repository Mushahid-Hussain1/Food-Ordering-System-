import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { EmptyState, PageLoader } from './StateViews'

interface ProtectedRouteProps {
  children: ReactNode
  adminOnly?: boolean
}

export default function ProtectedRoute({ children, adminOnly = false }: ProtectedRouteProps) {
  const { user, isAdmin, loading } = useAuth()
  const location = useLocation()

  if (loading) return <PageLoader />

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (adminOnly && !isAdmin) {
    return (
      <div className="container section">
        <EmptyState
          icon="shield"
          title="Admins only"
          message="You need an admin account to open the dashboard."
          action={
            <Link to="/menu" className="btn btn-primary">
              Back to menu
            </Link>
          }
        />
      </div>
    )
  }

  return <>{children}</>
}
