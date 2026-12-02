import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { getErrorMessage } from '../utils/format'
import AuthLayout from './AuthLayout'

interface SignupForm {
  fullName: string
  phone: string
  email: string
  password: string
  confirmPassword: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^\+?[0-9 -]{10,15}$/

function validate(form: SignupForm): Partial<Record<keyof SignupForm, string>> {
  const errors: Partial<Record<keyof SignupForm, string>> = {}
  if (form.fullName.trim().length < 3) errors.fullName = 'Please enter your full name'
  if (!PHONE_PATTERN.test(form.phone.trim())) errors.phone = 'Enter a valid phone number'
  if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = 'Enter a valid email address'
  if (form.password.length < 6) errors.password = 'Password must be at least 6 characters'
  if (form.confirmPassword !== form.password) errors.confirmPassword = 'Passwords do not match'
  return errors
}

export default function SignupPage() {
  const { user, signUp } = useAuth()
  const { showToast } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/menu'

  const [form, setForm] = useState<SignupForm>({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [confirmationSentTo, setConfirmationSentTo] = useState<string | null>(null)

  if (user && !submitting) return <Navigate to={from} replace />

  const errors = validate(form)
  const showErrors = submitted ? errors : {}

  function update(key: keyof SignupForm, value: string) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setServerError(null)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      const { needsConfirmation } = await signUp({
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        password: form.password,
      })
      if (needsConfirmation) {
        setConfirmationSentTo(form.email.trim())
        setSubmitting(false)
      } else {
        showToast('Account created — welcome!', 'success')
        navigate(from, { replace: true })
      }
    } catch (err) {
      setServerError(getErrorMessage(err))
      setSubmitting(false)
    }
  }

  if (confirmationSentTo) {
    return (
      <AuthLayout title="Check your email" subtitle="One more step to activate your account.">
        <div className="alert alert-success">
          <Icon name="check" size={18} /> We sent a confirmation link to <strong>{confirmationSentTo}</strong>. Open
          it, then log in.
        </div>
        <Link to="/login" className="btn btn-primary btn-lg btn-block">
          Go to login
        </Link>
      </AuthLayout>
    )
  }

  const fields: { key: keyof SignupForm; label: string; type: string; placeholder: string; autoComplete: string }[] = [
    { key: 'fullName', label: 'Full name', type: 'text', placeholder: 'Ali Khan', autoComplete: 'name' },
    { key: 'phone', label: 'Phone number', type: 'tel', placeholder: '0300 1234567', autoComplete: 'tel' },
    { key: 'email', label: 'Email', type: 'email', placeholder: 'you@example.com', autoComplete: 'email' },
    { key: 'password', label: 'Password', type: 'password', placeholder: 'At least 6 characters', autoComplete: 'new-password' },
    { key: 'confirmPassword', label: 'Confirm password', type: 'password', placeholder: 'Repeat password', autoComplete: 'new-password' },
  ]

  return (
    <AuthLayout title="Create your account" subtitle="Sign up to order and track your food.">
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {fields.map((field) => (
          <label key={field.key} className="field">
            <span>{field.label}</span>
            <input
              className={`input ${showErrors[field.key] ? 'has-error' : ''}`}
              type={field.type}
              placeholder={field.placeholder}
              autoComplete={field.autoComplete}
              value={form[field.key]}
              onChange={(e) => update(field.key, e.target.value)}
            />
            {showErrors[field.key] && <small className="field-error">{showErrors[field.key]}</small>}
          </label>
        ))}

        {serverError && (
          <div className="alert alert-error" role="alert">
            <Icon name="alert" size={18} /> {serverError}
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={submitting}>
          {submitting ? <span className="spinner spinner-sm" /> : 'Create account'}
        </button>
      </form>
      <p className="auth-switch">
        Already have an account? <Link to="/login" state={{ from }}>Log in</Link>
      </p>
    </AuthLayout>
  )
}
