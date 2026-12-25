import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Loader2, AlertCircle, CheckCircle, Eye, EyeOff } from 'lucide-react'
import { authApi } from '@/api'

const schema = z.object({
  email: z.string().email(),
  newPassword: z.string().min(8).regex(/[A-Z]/).regex(/[a-z]/).regex(/\d/).regex(/[!@#$%^&*]/),
  confirmPassword: z.string(),
}).refine(d => d.newPassword === d.confirmPassword, { message: 'Passwords do not match', path: ['confirmPassword'] })

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [showPw, setShowPw] = useState(false)
  const [serverError, setServerError] = useState('')
  const [success, setSuccess] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
  })

  const onSubmit = async (data: any) => {
    setServerError('')
    try {
      await authApi.resetPassword(data)
      setSuccess(true)
      setTimeout(() => navigate('/login'), 2000)
    } catch (err: any) {
      setServerError(err.response?.data?.error?.message || 'Reset failed')
    }
  }

  if (success) return (
    <div className="text-center py-6 animate-fade-in">
      <CheckCircle size={40} className="text-green-400 mx-auto mb-3" />
      <p className="text-slate-300">Password reset successfully! Redirecting to login...</p>
    </div>
  )

  return (
    <div className="animate-fade-in">
      <h1 className="text-xl font-semibold text-white mb-1">Set new password</h1>
      <p className="text-sm text-slate-500 mb-6">Enter your email and choose a new password</p>
      {serverError && <div className="alert-error mb-4"><AlertCircle size={16} /><span>{serverError}</span></div>}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label className="label">University Email</label>
          <input type="email" className={`input ${errors.email ? 'input-error' : ''}`} placeholder="your@university.edu" {...register('email')} />
          {errors.email && <p className="field-error">{errors.email.message as string}</p>}
        </div>
        <div>
          <label className="label">New Password</label>
          <div className="relative">
            <input type={showPw ? 'text' : 'password'} className={`input pr-10 ${errors.newPassword ? 'input-error' : ''}`} placeholder="Minimum 8 chars, include symbols" {...register('newPassword')} />
            <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" aria-label="Toggle password">
              {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {errors.newPassword && <p className="field-error">{errors.newPassword.message as string}</p>}
        </div>
        <div>
          <label className="label">Confirm Password</label>
          <input type="password" className={`input ${errors.confirmPassword ? 'input-error' : ''}`} placeholder="Repeat your password" {...register('confirmPassword')} />
          {errors.confirmPassword && <p className="field-error">{errors.confirmPassword.message as string}</p>}
        </div>
        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? <><Loader2 size={16} className="animate-spin" /> Resetting...</> : 'Reset Password'}
        </button>
      </form>
      <p className="text-center text-sm text-slate-500 mt-6">
        <Link to="/login" className="text-cv-400 hover:text-cv-300">← Back to login</Link>
      </p>
    </div>
  )
}
