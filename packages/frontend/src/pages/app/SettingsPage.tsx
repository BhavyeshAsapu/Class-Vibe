import { useState, useEffect, useRef, useId } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { Settings, Shield, Bell, Lock, LogOut, CheckCircle, AlertCircle, Loader2, ArrowLeft, Ban, Users, ChevronRight } from 'lucide-react'
import { useAuthStore, useUIStore, useNotificationStore } from '@/store'
import { usersApi, authApi } from '@/api'
import { useQueryClient } from '@tanstack/react-query'

const DEFAULT_PRIVACY = {
  whoCanSendFriendRequests: 'EVERYONE',
  whoCanSendMessages: 'EVERYONE',
  profileVisibility: 'SAME_ORG',
  showOnlineStatus: true,
  showLastSeen: true,
  allowAcademicHelpRequests: true,
}

const DEFAULT_NOTIFS = {
  messages: true,
  friendRequests: true,
  academicHelp: true,
  mentions: true,
  classGroupMessages: true,
  securityNotifications: true,
}

export function SettingsPage() {
  const { user, setUser, logout } = useAuthStore()
  const logoutPlacement = useUIStore((s) => s.logoutPlacement)
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)
  const resetAllCounts = useNotificationStore((s) => s.resetAllCounts)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const { data: blockedUsersData } = useQuery<any[]>({
    queryKey: ['blocked-users'],
    queryFn: () => usersApi.getBlockedUsers() as any,
  })
  const blockedCount = Array.isArray(blockedUsersData) ? blockedUsersData.length : 0

  const { data: blockedGroupsData } = useQuery<any[]>({
    queryKey: ['blocked-groups'],
    queryFn: () => usersApi.getBlockedGroups() as any,
  })
  const blockedGroupsCount = Array.isArray(blockedGroupsData) ? blockedGroupsData.length : 0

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

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => () => clearTimer(), [])

  // Sync complete user profile on mount if settings are missing
  useEffect(() => {
    if (!user?.privacySettings || !user?.notificationSettings) {
      authApi.me().then((updated) => setUser(updated as any)).catch(() => {})
    }
  }, [user, setUser])

  const privacyMutation = useMutation({
    mutationFn: (data: any) => usersApi.updatePrivacy(data),
    onSuccess: (updatedPrivacy: any) => {
      if (user) {
        setUser({
          ...user,
          privacySettings: {
            ...user.privacySettings,
            ...updatedPrivacy,
          },
        })
      }
      setSuccess('Privacy settings updated')
      setError('')
      clearTimer()
      timerRef.current = setTimeout(() => setSuccess(''), 3000)
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error?.message || 'Failed to update privacy settings')
      clearTimer()
      timerRef.current = setTimeout(() => setError(''), 4000)
    },
  })

  const notifMutation = useMutation({
    mutationFn: (data: any) => usersApi.updateNotifications(data),
    onSuccess: (updatedNotifs: any) => {
      if (user) {
        setUser({
          ...user,
          notificationSettings: {
            ...user.notificationSettings,
            ...updatedNotifs,
          },
        })
      }
      setSuccess('Notification settings updated')
      setError('')
      clearTimer()
      timerRef.current = setTimeout(() => setSuccess(''), 3000)
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error?.message || 'Failed to update notification settings')
      clearTimer()
      timerRef.current = setTimeout(() => setError(''), 4000)
    },
  })

  if (!user) return null

  const privacy: any = { ...DEFAULT_PRIVACY, ...(user.privacySettings || {}) }
  const notifs: any = { ...DEFAULT_NOTIFS, ...(user.notificationSettings || {}) }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        <h1 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2 mb-5 sm:mb-6">
          {mobileNavPlacement === 'BOTTOM' && (
            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label="Back to Profile"
              className="md:hidden inline-flex items-center justify-center w-10 h-10 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          )}
          <Settings size={20} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
          <span>Settings</span>
        </h1>

        {success && (
          <div className="alert-success mb-4 flex items-center gap-2 text-sm break-words" role="status">
            <CheckCircle size={16} className="flex-shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        {error && (
          <div className="alert-error mb-4 flex items-center gap-2 text-sm break-words" role="alert">
            <AlertCircle size={16} className="flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Privacy Settings */}
        <div className="card p-4 sm:p-5 mb-4 sm:mb-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-4">
            <Shield size={15} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span>Privacy</span>
            {privacyMutation.isPending && <Loader2 size={13} className="text-cv-400 animate-spin" aria-hidden="true" />}
          </h2>
          <div className="space-y-4">
            <SelectSetting label="Who can send me friend requests"
              value={privacy.whoCanSendFriendRequests}
              options={[['EVERYONE','Everyone'],['SAME_COURSE','Same Course'],['SAME_CLASS','Same Class'],['NOBODY','Nobody']]}
              onChange={v => privacyMutation.mutate({ whoCanSendFriendRequests: v })}
            />
            <SelectSetting label="Who can send me messages"
              value={privacy.whoCanSendMessages}
              options={[['EVERYONE','Everyone'],['FRIENDS_ONLY','Friends Only'],['SAME_COURSE','Same Course'],['NOBODY','Nobody']]}
              onChange={v => privacyMutation.mutate({ whoCanSendMessages: v })}
            />
            <SelectSetting label="Profile visibility"
              value={privacy.profileVisibility}
              options={[['EVERYONE','Everyone in organization'],['SAME_ORG','Same Organization'],['FRIENDS_ONLY','Friends Only']]}
              onChange={v => privacyMutation.mutate({ profileVisibility: v })}
            />
            <div className="border-t border-border-subtle pt-2 space-y-1">
              <ToggleSetting label="Show online status" value={privacy.showOnlineStatus}
                onChange={v => privacyMutation.mutate({ showOnlineStatus: v })} />
              <ToggleSetting label="Show last seen" value={privacy.showLastSeen}
                onChange={v => privacyMutation.mutate({ showLastSeen: v })} />
              <ToggleSetting label="Allow academic help requests" value={privacy.allowAcademicHelpRequests}
                onChange={v => privacyMutation.mutate({ allowAcademicHelpRequests: v })} />
            </div>
          </div>
        </div>

        {/* Notification Settings */}
        <div className="card p-4 sm:p-5 mb-4 sm:mb-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-3">
            <Bell size={15} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span>Notifications</span>
            {notifMutation.isPending && <Loader2 size={13} className="text-cv-400 animate-spin" aria-hidden="true" />}
          </h2>
          <div className="space-y-1">
            <ToggleSetting label="Messages" value={notifs.messages}
              onChange={v => notifMutation.mutate({ messages: v })} />
            <ToggleSetting label="Friend requests" value={notifs.friendRequests}
              onChange={v => notifMutation.mutate({ friendRequests: v })} />
            <ToggleSetting label="Academic help" value={notifs.academicHelp}
              onChange={v => notifMutation.mutate({ academicHelp: v })} />
            <ToggleSetting label="Mentions" value={notifs.mentions}
              onChange={v => notifMutation.mutate({ mentions: v })} />
            <div className="flex items-center justify-between gap-3 py-2.5 border-t border-border-subtle mt-2">
              <div className="min-w-0">
                <p className="text-sm text-slate-300">Security alerts</p>
                <p className="text-xs text-slate-500">Cannot be disabled — account protection</p>
              </div>
              <div
                className="relative w-11 h-6 rounded-full bg-cv-600 opacity-60 cursor-not-allowed flex-shrink-0"
                role="switch"
                aria-checked="true"
                aria-disabled="true"
                aria-label="Security alerts (always enabled)"
              >
                <div className="absolute top-1 translate-x-6 w-4 h-4 rounded-full bg-white/90" />
              </div>
            </div>
          </div>
        </div>

        {/* Blocked Users (opens dedicated sub-page) */}
        <Link
          to="/settings/blocked-users"
          className="card card-hover p-4 sm:p-5 mb-4 sm:mb-5 flex items-center justify-between gap-3 min-h-[64px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center flex-shrink-0">
              <Ban size={16} className="text-red-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Blocked Users</h2>
                {blockedCount > 0 && (
                  <span className="badge badge-danger text-[10px]">{blockedCount}</span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {blockedCount > 0
                  ? `${blockedCount} blocked user${blockedCount !== 1 ? 's' : ''}`
                  : 'View and unblock users'}
              </p>
            </div>
          </div>
          <ChevronRight size={18} className="text-slate-500 flex-shrink-0" aria-hidden="true" />
        </Link>

        {/* Blocked Groups (opens dedicated sub-page) */}
        <Link
          to="/settings/blocked-groups"
          className="card card-hover p-4 sm:p-5 mb-4 sm:mb-5 flex items-center justify-between gap-3 min-h-[64px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center flex-shrink-0">
              <Users size={16} className="text-red-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Blocked Groups</h2>
                {blockedGroupsCount > 0 && (
                  <span className="badge badge-danger text-[10px]">{blockedGroupsCount}</span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {blockedGroupsCount > 0
                  ? `${blockedGroupsCount} blocked group${blockedGroupsCount !== 1 ? 's' : ''}`
                  : 'View and unblock groups'}
              </p>
            </div>
          </div>
          <ChevronRight size={18} className="text-slate-500 flex-shrink-0" aria-hidden="true" />
        </Link>

        {/* Security */}
        <div className="card p-4 sm:p-5 mb-4 sm:mb-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-3">
            <Lock size={15} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span>Security</span>
          </h2>
          <Link
            to="/change-password"
            className="btn-secondary w-full min-h-[44px] sm:min-h-0 justify-start gap-2 inline-flex items-center"
          >
            <Lock size={14} aria-hidden="true" /> Change password
          </Link>
        </div>

        {/* Account / Sign Out */}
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
            <>
              {mobileNavPlacement === 'BOTTOM' && (
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="md:hidden btn-danger w-full min-h-[44px] flex items-center justify-center gap-2"
                >
                  {loggingOut ? (
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut size={15} aria-hidden="true" />
                  )}
                  <span>{loggingOut ? 'Signing out…' : 'Sign Out'}</span>
                </button>
              )}
              <p className={mobileNavPlacement === 'BOTTOM' ? 'hidden md:block text-sm text-slate-400' : 'text-xs sm:text-sm text-slate-400'}>
                Sign Out is currently placed in the left sidebar menu.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ToggleSetting({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 min-h-[44px] py-1.5">
      <span className="text-sm text-slate-300 min-w-0">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!value)}
        aria-label={label}
        className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-100 ${value ? 'bg-cv-600' : 'bg-surface-400'}`}
        role="switch"
        aria-checked={value}
      >
        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
    </div>
  )
}

function SelectSetting({ label, value, options, onChange }: {
  label: string; value: string; options: [string,string][]; onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-4 py-1">
      <label htmlFor={id} className="text-sm text-slate-300">{label}</label>
      <select
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="input w-full sm:w-auto sm:min-w-[180px] text-sm sm:text-xs py-2 sm:py-1.5 min-h-[42px] sm:min-h-0"
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}
