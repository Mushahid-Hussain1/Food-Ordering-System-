import { Link } from 'react-router-dom'
import { APP_NAME } from '../utils/constants'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <Link to="/" className="brand">
            <span className="brand-mark">Z</span>
            <span className="brand-name">{APP_NAME}</span>
          </Link>
          <p className="footer-text">Fresh, hot food from the best local kitchens, delivered to your door.</p>
        </div>
        <div className="footer-links">
          <Link to="/menu">Menu</Link>
          <Link to="/cart">Cart</Link>
          <Link to="/orders">My Orders</Link>
        </div>
      </div>
      <div className="container footer-bottom">
        © {new Date().getFullYear()} {APP_NAME}. Built with React, TypeScript & Supabase.
      </div>
    </footer>
  )
}
