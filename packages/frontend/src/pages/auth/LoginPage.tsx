import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Loader2, AlertCircle, Mail, Lock } from 'lucide-react'
import { authApi } from '@/api'
import { useAuthStore } from '@/store'
import { UserRole } from '@/types'

const schema = z.object({
  email:    z.string().email('Enter a valid email').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
})

type FormData = z.infer<typeof schema>

export function LoginPage() {
  const navigate     = useNavigate()
  const { setUser }  = useAuthStore()
  const [error, setError]           = useState('')
  const [showPassword, setShowPwd]  = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } =
    useForm<FormData>({ resolver: zodResolver(schema) })

  const onSubmit = async (data: FormData) => {
    setError('')
    try {
      const result = await authApi.login({ email: data.email, password: data.password }) as any
      let loggedUser = result?.user || result

      try {
        const fullProfile = await authApi.me()
        if (fullProfile) {
          loggedUser = { ...loggedUser, ...fullProfile }
        }
      } catch {
        /* non-fatal: fall back to login payload */
      }

      setUser(loggedUser)
      const user = loggedUser

      // Route based on role
      if (user?.role === UserRole.ADMIN) {
        navigate('/admin', { replace: true })
      } else {
        navigate('/dashboard', { replace: true })
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.error?.message ||
        err?.message ||
        'Invalid email or password.'
      )
    }
  }

  return (
    <div className="w-full max-w-md mx-auto">
      {/* Logo */}
      <div className="flex items-center gap-3 mb-8">
        <div className="w-9 h-9 rounded-xl bg-cv-600 flex items-center justify-center">
          <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 text-white">
            <path d="M12 2L2 7l10 5 10-5-10-5z" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M2 17l10 5 10-5M2 12l10 5 10-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <span className="text-xl font-bold text-white">ClassVibe</span>
      </div>

      <h1 className="text-2xl font-bold text-white mb-1">Welcome back</h1>
      <p className="text-sm text-slate-400 mb-6">
        Don't have an account?{' '}
        <Link to="/register" className="text-cv-400 hover:text-cv-300 font-medium">Sign up</Link>
      </p>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-5">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Email address</label>
          <div className="relative">
            <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              {...register('email')}
              type="email"
              placeholder="you@email.com"
              className="input w-full pl-9"
              autoComplete="email"
            />
          </div>
          {errors.email && <p className="text-xs text-red-400 mt-1">{errors.email.message}</p>}
        </div>

        <div>
          <div className="flex justify-between mb-1.5">
            <label className="text-xs font-medium text-slate-400">Password</label>
            <Link to="/forgot-password" className="text-xs text-cv-400 hover:text-cv-300">Forgot password?</Link>
          </div>
          <div className="relative">
            <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              {...register('password')}
              type={showPassword ? 'text' : 'password'}
              placeholder="Your password"
              className="input w-full pl-9 pr-9"
              autoComplete="current-password"
            />
            <button
              type="button"
              onClick={() => setShowPwd(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-red-400 mt-1">{errors.password.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="btn btn-primary w-full py-2.5 mt-2"
        >
          {isSubmitting ? (
            <><Loader2 size={16} className="animate-spin mr-2" />Signing in…</>
          ) : 'Sign in'}
        </button>
      </form>
    </div>
  )
}
