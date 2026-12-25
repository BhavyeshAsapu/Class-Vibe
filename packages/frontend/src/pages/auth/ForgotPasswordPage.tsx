import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, AlertCircle, CheckCircle, Mail } from 'lucide-react'
import { authApi } from '@/api'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await authApi.forgotPassword(email)
      setSent(true)
    } catch (err: any) {
      setError(err.response?.data?.error?.message || 'Failed to send reset code')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-xl font-semibold text-white mb-1">Reset your password</h1>
      <p className="text-sm text-slate-500 mb-6">Enter your university email to receive a reset code</p>
      {sent ? (
        <div className="text-center py-4">
          <CheckCircle size={40} className="text-green-400 mx-auto mb-3" />
          <p className="text-sm text-slate-300 mb-4">If an account exists with this email, a reset code has been sent.</p>
          <Link to="/reset-password" state={{ email }} className="btn-primary">Enter reset code →</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="alert-error"><AlertCircle size={16} /><span>{error}</span></div>}
          <div>
            <label htmlFor="fp-email" className="label">University Email</label>
            <input id="fp-email" type="email" className="input" placeholder="your@university.edu" value={email} onChange={e => setEmail(e.target.value)} required />
          </div>
          <button type="submit" disabled={loading || !email} className="btn-primary w-full">
            {loading ? <><Loader2 size={16} className="animate-spin" /> Sending...</> : 'Send Reset Code'}
          </button>
        </form>
      )}
      <p className="text-center text-sm text-slate-500 mt-6">
        <Link to="/login" className="text-cv-400 hover:text-cv-300">← Back to login</Link>
      </p>
    </div>
  )
}
