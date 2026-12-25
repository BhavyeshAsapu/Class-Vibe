import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router-dom'
import {
  Eye, EyeOff, Loader2, AlertCircle, User, Mail,
  Lock, Building2, GraduationCap,
} from 'lucide-react'
import { authApi } from '@/api'
import { useAuthStore } from '@/store'
import type { Organization } from '@/types'

// ─── Validation ───────────────────────────────────────────────────────────────

const schema = z.object({
  fullName: z
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(200, 'Name is too long')
    .trim(),
  email: z
    .string()
    .email('Enter a valid email address')
    .max(320)
    .toLowerCase(),
  organizationId: z.string().min(1, 'Please select your university/organization'),
  year: z.coerce.number({ invalid_type_error: 'Please select your year' })
    .min(1).max(4, 'Year must be 1–4'),
  password: z
    .string()
    .min(8, 'At least 8 characters required')
    .regex(/[A-Z]/, 'Must include an uppercase letter')
    .regex(/[a-z]/, 'Must include a lowercase letter')
    .regex(/\d/, 'Must include a number'),
  confirmPassword: z.string().min(1, 'Please confirm your password'),
}).refine((d) => d.password === d.confirmPassword, {
  message: 'Passwords do not match',
  path:    ['confirmPassword'],
})

type FormData = z.infer<typeof schema>

const YEAR_OPTIONS = [
  { value: 1, label: '1st Year' },
  { value: 2, label: '2nd Year' },
  { value: 3, label: '3rd Year' },
  { value: 4, label: '4th Year' },
]

// ─── Component ────────────────────────────────────────────────────────────────

export function RegisterPage() {
  const navigate        = useNavigate()
  const { setUser }     = useAuthStore()
  const [serverError, setServerError] = useState('')
  const [showPassword, setShowPassword]   = useState(false)
  const [showConfirm,  setShowConfirm]    = useState(false)
  const [orgs,         setOrgs]           = useState<Organization[]>([])
  const [orgsLoading,  setOrgsLoading]    = useState(true)

  const {
    register, handleSubmit, formState: { errors, isSubmitting },
  } = useForm<FormData>({ resolver: zodResolver(schema) })

  // ── Fetch organisations ───────────────────────────────────────────────────
  useEffect(() => {
    authApi.getOrganizations()
      .then((data: any) => {
        setOrgs(Array.isArray(data) ? data : [])
      })
      .catch(() => setOrgs([]))
      .finally(() => setOrgsLoading(false))
  }, [])

  // ── Submit ────────────────────────────────────────────────────────────────
  const onSubmit = async (data: FormData) => {
    setServerError('')
    try {
      const result = await authApi.register({
        fullName:       data.fullName,
        email:          data.email,
        password:       data.password,
        organizationId: data.organizationId,
        year:           data.year,
      }) as any

      if (result?.user) {
        setUser(result.user)
        navigate('/dashboard', { replace: true })
      } else {
        const meResult = await authApi.me() as any
        setUser(meResult)
        navigate('/dashboard', { replace: true })
      }
    } catch (error: any) {
      setServerError(
        error?.response?.data?.error?.message ||
        error?.message ||
        'Registration failed. Please try again.'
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

      <h1 className="text-2xl font-bold text-white mb-1">Create an account</h1>
      <p className="text-sm text-slate-400 mb-6">
        Already have an account?{' '}
        <Link to="/login" className="text-cv-400 hover:text-cv-300 font-medium">Sign in</Link>
      </p>

      {serverError && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-5">
          <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Full name */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Full Name</label>
          <div className="relative">
            <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              {...register('fullName')}
              type="text"
              placeholder="Your full name"
              className="input w-full pl-9"
              autoComplete="name"
            />
          </div>
          {errors.fullName && <p className="text-xs text-red-400 mt-1">{errors.fullName.message}</p>}
        </div>

        {/* Email */}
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

        {/* Organization */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Organization</label>
          <div className="relative">
            <Building2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <select {...register('organizationId')} className="input w-full pl-9 appearance-none" disabled={orgsLoading}>
              <option value="">
                {orgsLoading ? 'Loading organizations…' : 'Select your organization'}
              </option>
              {orgs.map((org) => (
                <option key={org._id} value={org._id}>{org.name}</option>
              ))}
            </select>
          </div>
          {errors.organizationId && <p className="text-xs text-red-400 mt-1">{errors.organizationId.message}</p>}
        </div>

        {/* Year */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Academic Year</label>
          <div className="relative">
            <GraduationCap size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <select {...register('year')} className="input w-full pl-9 appearance-none">
              <option value="">Select your year</option>
              {YEAR_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          {errors.year && <p className="text-xs text-red-400 mt-1">{errors.year.message}</p>}
        </div>

        {/* Password */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Password</label>
          <div className="relative">
            <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              {...register('password')}
              type={showPassword ? 'text' : 'password'}
              placeholder="Min. 8 characters"
              className="input w-full pl-9 pr-9"
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-red-400 mt-1">{errors.password.message}</p>}
        </div>

        {/* Confirm password */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1.5">Confirm Password</label>
          <div className="relative">
            <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              {...register('confirmPassword')}
              type={showConfirm ? 'text' : 'password'}
              placeholder="Repeat your password"
              className="input w-full pl-9 pr-9"
              autoComplete="new-password"
            />
            <button
              type="button"
              onClick={() => setShowConfirm(!showConfirm)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              tabIndex={-1}
            >
              {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {errors.confirmPassword && <p className="text-xs text-red-400 mt-1">{errors.confirmPassword.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="btn btn-primary w-full py-2.5 mt-2"
        >
          {isSubmitting ? (
            <><Loader2 size={16} className="animate-spin mr-2" />Creating account…</>
          ) : 'Create account'}
        </button>
      </form>
    </div>
  )
}
