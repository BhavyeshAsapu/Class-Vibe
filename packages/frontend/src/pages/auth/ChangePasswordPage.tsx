import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useState } from 'react'
import { Eye, EyeOff, Loader2, AlertCircle, ShieldAlert } from 'lucide-react'
import { authApi } from '@/api'
import { useAuthStore } from '@/store'

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).regex(/[A-Z]/).regex(/[a-z]/).regex(/\d/).regex(/[!@#$%^&*]/),
  confirmPassword: z.string(),
}).refine(d => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })

export function ChangePasswordPage() {
  const navigate = useNavigate()
  const { user, setUser } = useAuthStore()
  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew, setShowNew] = useState(false)
  const [serverError, setServerError] = useState('')

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
  })

  const onSubmit = async (data: any) => {
    setServerError('')
    try {
      await authApi.changePassword(data)
      // Update user to clear mustChangePassword flag
      const updated: any = await authApi.me()
      setUser(updated)
      navigate(updated?.role === 'ADMIN' ? '/admin' : '/dashboard', { replace: true })
    } catch (err: any) {
      setServerError(err.response?.data?.error?.message || 'Failed to change password')
    }
  }

  const isRequired = Boolean(user?.mustChangePassword)

  return (
    <div className="min-h-dvh bg-surface-0 flex items-center justify-center p-4">
      <div className="w-full max-w-md card p-6 shadow-cv-lg">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-amber-900/60 border border-amber-600/40 flex items-center justify-center">
            <ShieldAlert size={20} className="text-amber-400" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">
              {isRequired ? 'Password Change Required' : 'Change Password'}
            </h1>
            <p className="text-xs text-slate-500">
              {isRequired
                ? 'You must change your password before continuing'
                : 'Choose a strong password to protect your account'}
            </p>
          </div>
        </div>

        {serverError && <div className="alert-error mb-4"><AlertCircle size={16} /><span>{serverError}</span></div>}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <label className="label">Current Password</label>
            <div className="relative">
              <input type={showCurrent ? 'text' : 'password'} className={`input pr-10 ${errors.currentPassword ? 'input-error' : ''}`} {...register('currentPassword')} placeholder="Your current password" />
              <button type="button" onClick={() => setShowCurrent(!showCurrent)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-label="Toggle">
                {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errors.currentPassword && <p className="field-error">{errors.currentPassword.message as string}</p>}
          </div>
          <div>
            <label className="label">New Password</label>
            <div className="relative">
              <input type={showNew ? 'text' : 'password'} className={`input pr-10 ${errors.newPassword ? 'input-error' : ''}`} {...register('newPassword')} placeholder="Min 8 chars, uppercase, number, symbol" />
              <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-label="Toggle">
                {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errors.newPassword && <p className="field-error">{errors.newPassword.message as string}</p>}
          </div>
          <div>
            <label className="label">Confirm New Password</label>
            <input type="password" className={`input ${errors.confirmPassword ? 'input-error' : ''}`} {...register('confirmPassword')} placeholder="Repeat new password" />
            {errors.confirmPassword && <p className="field-error">{errors.confirmPassword.message as string}</p>}
          </div>
          <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
            {isSubmitting ? <><Loader2 size={16} className="animate-spin" /> Updating...</> : 'Update Password'}
          </button>
          {!isRequired && (
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.history.length > 1) {
                  navigate(-1)
                } else {
                  navigate(user?.role === 'ADMIN' ? '/admin/settings' : '/settings')
                }
              }}
              className="btn-secondary w-full mt-2"
            >
              Cancel
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
