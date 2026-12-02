import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useCartDrawer } from '../context/CartDrawerContext'
import { useToast } from '../context/ToastContext'
import { APP_NAME } from '../utils/constants'
import { getErrorMessage } from '../utils/format'
import Icon from './Icon'

export default function Navbar() {
  const { user, profile, isAdmin, signOut } = useAuth()
  const { count } = useCart()
  const { openDrawer, addPulse } = useCartDrawer()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  // Close the mobile menu after navigating
  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  async function handleLogout() {
    try {
      await signOut()
      showToast('You have been logged out', 'info')
      navigate('/')
    } catch (err) {
      showToast(getErrorMessage(err), 'error')
    }
  }

  const firstName = profile?.full_name?.split(' ')[0] || user?.email?.split('@')[0]

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to="/" className="brand">
          <span className="brand-mark">Z</span>
          <span className="brand-name">{APP_NAME}</span>
        </Link>

        <nav className={`nav-links ${menuOpen ? 'open' : ''}`}>
          <NavLink to="/" end>
            Home
          </NavLink>
          <NavLink to="/menu">Menu</NavLink>
          {user && <NavLink to="/orders">My Orders</NavLink>}
          {isAdmin && (
            <NavLink to="/admin" className="nav-admin">
              <Icon name="shield" size={16} /> Admin
            </NavLink>
          )}
          <div className="nav-auth-mobile">
            {user ? (
              <button className="btn btn-ghost btn-block" onClick={handleLogout}>
                <Icon name="logout" size={18} /> Log out
              </button>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-block">
                  Log in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-block">
                  Sign up
                </Link>
              </>
            )}
          </div>
        </nav>

        <div className="nav-actions">
          <button
            key={addPulse}
            className={`cart-button ${addPulse > 0 ? 'is-bumped' : ''}`}
            onClick={() => openDrawer()}
            aria-label={`Open cart, ${count} items`}
          >
            <Icon name="cart" size={22} />
            {count > 0 && <span className="cart-badge">{count}</span>}
          </button>

          <div className="nav-auth-desktop">
            {user ? (
              <>
                <span className="nav-user">
                  <span className="avatar">{firstName?.charAt(0).toUpperCase()}</span>
                  {firstName}
                </span>
                <button className="btn btn-ghost btn-sm" onClick={handleLogout} title="Log out">
                  <Icon name="logout" size={18} />
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-ghost btn-sm">
                  Log in
                </Link>
                <Link to="/signup" className="btn btn-primary btn-sm">
                  Sign up
                </Link>
              </>
            )}
          </div>

          <button
            className="menu-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
          >
            <Icon name={menuOpen ? 'x' : 'menu'} size={24} />
          </button>
        </div>
      </div>
    </header>
  )
}
