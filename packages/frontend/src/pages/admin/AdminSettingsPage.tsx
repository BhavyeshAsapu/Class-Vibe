import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Settings, LogOut, PanelLeft, PanelBottom, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { adminApi, authApi } from '@/api'
import { useAuthStore, useUIStore, useNotificationStore, type LogoutPlacement, type MobileNavPlacement } from '@/store'
import { clsx } from 'clsx'

interface AdminSettingsResponse {
  logoutPlacement: LogoutPlacement
  mobileNavPlacement: MobileNavPlacement
}

export function AdminSettingsPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { logout } = useAuthStore()
  const resetAllCounts = useNotificationStore((s) => s.resetAllCounts)
  const {
    logoutPlacement: storePlacement,
    setLogoutPlacement,
    mobileNavPlacement: storeMobileNavPlacement,
    setMobileNavPlacement,
  } = useUIStore()
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const { data: settingsData, isLoading } = useQuery<AdminSettingsResponse>({
    queryKey: ['admin-settings'],
    queryFn: () => adminApi.getSettings() as Promise<AdminSettingsResponse>,
  })

  useEffect(() => {
    if (settingsData?.logoutPlacement === 'SETTINGS' || settingsData?.logoutPlacement === 'SIDEBAR') {
      setLogoutPlacement(settingsData.logoutPlacement)
    }
    if (settingsData?.mobileNavPlacement === 'BOTTOM' || settingsData?.mobileNavPlacement === 'SIDEBAR') {
      setMobileNavPlacement(settingsData.mobileNavPlacement)
    }
  }, [settingsData?.logoutPlacement, settingsData?.mobileNavPlacement, setLogoutPlacement, setMobileNavPlacement])

  const logoutPlacement: LogoutPlacement = settingsData?.logoutPlacement ?? storePlacement ?? 'SETTINGS'
  const mobileNavPlacement: MobileNavPlacement = settingsData?.mobileNavPlacement ?? storeMobileNavPlacement ?? 'BOTTOM'

  const updateMutation = useMutation({
    mutationFn: (placement: LogoutPlacement) =>
      adminApi.updateLogoutPlacement(placement) as Promise<AdminSettingsResponse>,
    onSuccess: (data) => {
      queryClient.setQueryData(['admin-settings'], data)
      setLogoutPlacement(data.logoutPlacement)
      showToast(
        data.logoutPlacement === 'SETTINGS'
          ? 'Sign Out button moved inside Settings for everyone'
          : 'Sign Out button moved outside to the Sidebar for everyone'
      )
    },
    onError: () => showToast('Failed to update Sign Out button placement', false),
  })

  const mobileNavMutation = useMutation({
    mutationFn: (placement: MobileNavPlacement) =>
      adminApi.updateMobileNavPlacement(placement) as Promise<AdminSettingsResponse>,
    onSuccess: (data) => {
      queryClient.setQueryData(['admin-settings'], data)
      setMobileNavPlacement(data.mobileNavPlacement)
      showToast(
        data.mobileNavPlacement === 'BOTTOM'
          ? 'Mobile view switched to Bottom Bar (Instagram-style)'
          : 'Mobile view switched to Left Sidebar'
      )
    },
    onError: () => showToast('Failed to update mobile navigation bar setting', false),
  })

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await authApi.logout()
    } finally {
      queryClient.clear()
      resetAllCounts()
      logout()
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-5 sm:mb-6">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cv-600 to-indigo-600 flex items-center justify-center flex-shrink-0">
            <Settings size={18} className="text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold text-white">Settings</h1>
            <p className="text-xs text-slate-500">
              Manage global app controls and your administrator account
            </p>
          </div>
        </div>

        {/* Toast */}
        {toast && (
          <div
            role={toast.ok ? 'status' : 'alert'}
            className={clsx(
              'flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium mb-5 border break-words',
              toast.ok
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            )}
          >
            {toast.ok ? <CheckCircle size={15} className="flex-shrink-0" aria-hidden="true" /> : <AlertCircle size={15} className="flex-shrink-0" aria-hidden="true" />}
            <span>{toast.msg}</span>
          </div>
        )}

        {/* Logout Button Placement Card */}
        <div className="card p-4 sm:p-6 mb-4 sm:mb-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-white">Logout Button Placement</h2>
                {!isLoading && (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border',
                      logoutPlacement === 'SETTINGS'
                        ? 'text-cv-300 bg-cv-500/10 border-cv-500/25'
                        : 'text-amber-400 bg-amber-500/10 border-amber-500/25'
                    )}
                  >
                    {logoutPlacement === 'SETTINGS' ? 'Inside Settings' : 'Outside (Sidebar)'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                Choose where the Sign Out button appears for both students and administrators.
                Default is inside Settings.
              </p>
            </div>
            {(isLoading || updateMutation.isPending) && (
              <Loader2 size={18} className="text-slate-500 animate-spin flex-shrink-0 mt-1" aria-hidden="true" />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Logout button placement">
            <button
              type="button"
              onClick={() => logoutPlacement !== 'SETTINGS' && updateMutation.mutate('SETTINGS')}
              disabled={isLoading || updateMutation.isPending}
              aria-pressed={logoutPlacement === 'SETTINGS'}
              className={clsx(
                'p-4 rounded-xl border text-left flex items-start gap-3 transition-colors min-h-[76px] disabled:opacity-60',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                logoutPlacement === 'SETTINGS'
                  ? 'border-cv-500 bg-cv-950/40 text-white'
                  : 'border-border-subtle bg-surface-200/50 text-slate-400 hover:text-slate-200 hover:bg-surface-200'
              )}
            >
              <div
                className={clsx(
                  'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                  logoutPlacement === 'SETTINGS' ? 'bg-cv-600 text-white' : 'bg-surface-300 text-slate-400'
                )}
              >
                <Settings size={17} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Inside Settings</p>
                <p className="text-xs text-slate-400 mt-0.5">Hidden from sidebar (default)</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => logoutPlacement !== 'SIDEBAR' && updateMutation.mutate('SIDEBAR')}
              disabled={isLoading || updateMutation.isPending}
              aria-pressed={logoutPlacement === 'SIDEBAR'}
              className={clsx(
                'p-4 rounded-xl border text-left flex items-start gap-3 transition-colors min-h-[76px] disabled:opacity-60',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                logoutPlacement === 'SIDEBAR'
                  ? 'border-amber-500 bg-amber-950/30 text-white'
                  : 'border-border-subtle bg-surface-200/50 text-slate-400 hover:text-slate-200 hover:bg-surface-200'
              )}
            >
              <div
                className={clsx(
                  'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                  logoutPlacement === 'SIDEBAR' ? 'bg-amber-600 text-white' : 'bg-surface-300 text-slate-400'
                )}
              >
                <PanelLeft size={17} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Outside (Sidebar)</p>
                <p className="text-xs text-slate-400 mt-0.5">Shown at bottom of sidebar</p>
              </div>
            </button>
          </div>
        </div>

        {/* Mobile View Navigation Bar Card */}
        <div className="card p-4 sm:p-6 mb-4 sm:mb-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-white">Mobile Navigation Bar</h2>
                {!isLoading && (
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border',
                      mobileNavPlacement === 'BOTTOM'
                        ? 'text-cv-300 bg-cv-500/10 border-cv-500/25'
                        : 'text-amber-400 bg-amber-500/10 border-amber-500/25'
                    )}
                  >
                    {mobileNavPlacement === 'BOTTOM' ? 'Bottom Bar' : 'Left Sidebar'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                Choose the mobile layout for students (phone view): an Instagram-style 5-icon bottom bar
                (default) or the classic left sidebar rail. Desktop layout stays unchanged.
              </p>
            </div>
            {(isLoading || mobileNavMutation.isPending) && (
              <Loader2 size={18} className="text-slate-500 animate-spin flex-shrink-0 mt-1" aria-hidden="true" />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Mobile navigation bar style">
            <button
              type="button"
              onClick={() => mobileNavPlacement !== 'BOTTOM' && mobileNavMutation.mutate('BOTTOM')}
              disabled={isLoading || mobileNavMutation.isPending}
              aria-pressed={mobileNavPlacement === 'BOTTOM'}
              className={clsx(
                'p-4 rounded-xl border text-left flex items-start gap-3 transition-colors min-h-[76px] disabled:opacity-60',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                mobileNavPlacement === 'BOTTOM'
                  ? 'border-cv-500 bg-cv-950/40 text-white'
                  : 'border-border-subtle bg-surface-200/50 text-slate-400 hover:text-slate-200 hover:bg-surface-200'
              )}
            >
              <div
                className={clsx(
                  'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                  mobileNavPlacement === 'BOTTOM' ? 'bg-cv-600 text-white' : 'bg-surface-300 text-slate-400'
                )}
              >
                <PanelBottom size={17} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Bottom Bar</p>
                <p className="text-xs text-slate-400 mt-0.5">5 icons at bottom (default)</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => mobileNavPlacement !== 'SIDEBAR' && mobileNavMutation.mutate('SIDEBAR')}
              disabled={isLoading || mobileNavMutation.isPending}
              aria-pressed={mobileNavPlacement === 'SIDEBAR'}
              className={clsx(
                'p-4 rounded-xl border text-left flex items-start gap-3 transition-colors min-h-[76px] disabled:opacity-60',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                mobileNavPlacement === 'SIDEBAR'
                  ? 'border-amber-500 bg-amber-950/30 text-white'
                  : 'border-border-subtle bg-surface-200/50 text-slate-400 hover:text-slate-200 hover:bg-surface-200'
              )}
            >
              <div
                className={clsx(
                  'w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0',
                  mobileNavPlacement === 'SIDEBAR' ? 'bg-amber-600 text-white' : 'bg-surface-300 text-slate-400'
                )}
              >
                <PanelLeft size={17} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Left Sidebar</p>
                <p className="text-xs text-slate-400 mt-0.5">Classic side rail menu</p>
              </div>
            </button>
          </div>
        </div>

        {/* Account / Sign Out Card */}
        <div className="card p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-3">
            <LogOut size={15} className="text-red-400 flex-shrink-0" aria-hidden="true" />
            <span>Account</span>
          </h2>
          {logoutPlacement === 'SETTINGS' ? (
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="btn-danger w-full min-h-[44px] sm:min-h-0 flex items-center justify-center gap-2"
            >
              {loggingOut ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <LogOut size={15} aria-hidden="true" />
              )}
              <span>{loggingOut ? 'Signing out…' : 'Sign Out'}</span>
            </button>
          ) : (
            <p className="text-xs sm:text-sm text-slate-400">
              Sign Out is currently shown outside in the left sidebar for both students and administrators.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
