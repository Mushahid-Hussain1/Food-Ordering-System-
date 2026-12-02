import type { ReactNode } from 'react'
import { APP_NAME } from '../utils/constants'

const AUTH_IMAGE = 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=900&q=80'

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-visual">
        <img src={AUTH_IMAGE} alt="" />
        <div className="auth-visual-overlay">
          <span className="brand-mark brand-mark-lg">Z</span>
          <h2>{APP_NAME}</h2>
          <p>Your favourite food, delivered hot and fresh.</p>
        </div>
      </div>
      <div className="auth-panel">
        <div className="auth-card">
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  )
}
