import { Outlet, Navigate } from 'react-router-dom'
import { useAuthStore } from '@/store'

export function AuthLayout() {
  const { isAuthenticated, user } = useAuthStore()

  if (isAuthenticated && user && !user.mustChangePassword) {
    if (user.role === 'ADMIN') return <Navigate to="/admin" replace />
    return <Navigate to="/dashboard" replace />
  }

  return (
    <div className="min-h-screen bg-surface-0 flex items-center justify-center p-4">
      {/* Subtle background pattern */}
      <div
        className="absolute inset-0 opacity-5"
        style={{
          backgroundImage: `radial-gradient(circle at 1px 1px, #6366f1 1px, transparent 0)`,
          backgroundSize: '32px 32px',
        }}
      />
      <div className="relative z-10 w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-cv-600 flex items-center justify-center shadow-glow">
              <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6 text-white">
                <path d="M12 2L2 7l10 5 10-5-10-5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M2 17l10 5 10-5M2 12l10 5 10-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <span className="text-2xl font-bold text-white tracking-tight">ClassVibe</span>
          </div>
          <p className="text-sm text-slate-500">Connect. Learn. Belong.</p>
        </div>

        {/* Auth form card */}
        <div className="card p-6 shadow-cv-lg">
          <Outlet />
        </div>

        {/* Footer */}
        <p className="text-center text-xs text-slate-600 mt-6">
          By using ClassVibe, you agree to our Terms of Service and Privacy Policy.
          <br />
          Only verified university email addresses are accepted.
        </p>
      </div>
    </div>
  )
}
