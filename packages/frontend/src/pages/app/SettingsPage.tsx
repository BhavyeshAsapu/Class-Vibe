import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Settings, Shield, Bell, Lock, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { useAuthStore } from '@/store'
import { usersApi, authApi } from '@/api'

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
  const { user, setUser } = useAuthStore()
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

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
      setTimeout(() => setSuccess(''), 3000)
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error?.message || 'Failed to update privacy settings')
      setTimeout(() => setError(''), 4000)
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
      setTimeout(() => setSuccess(''), 3000)
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error?.message || 'Failed to update notification settings')
      setTimeout(() => setError(''), 4000)
    },
  })

  if (!user) return null

  const privacy: any = { ...DEFAULT_PRIVACY, ...(user.privacySettings || {}) }
  const notifs: any = { ...DEFAULT_NOTIFS, ...(user.notificationSettings || {}) }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-6 py-8">
        <h1 className="text-xl font-semibold text-white flex items-center gap-2 mb-6">
          <Settings size={20} className="text-cv-400" /> Settings
        </h1>

        {success && (
          <div className="alert-success mb-4 flex items-center gap-2">
            <CheckCircle size={16} />
            <span>{success}</span>
          </div>
        )}

        {error && (
          <div className="alert-error mb-4 flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Privacy Settings */}
        <div className="card p-5 mb-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-4">
            <Shield size={15} className="text-cv-400" /> Privacy
            {privacyMutation.isPending && <Loader2 size={13} className="text-cv-400 animate-spin" />}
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
            <ToggleSetting label="Show online status" value={privacy.showOnlineStatus}
              onChange={v => privacyMutation.mutate({ showOnlineStatus: v })} />
            <ToggleSetting label="Show last seen" value={privacy.showLastSeen}
              onChange={v => privacyMutation.mutate({ showLastSeen: v })} />
            <ToggleSetting label="Allow academic help requests" value={privacy.allowAcademicHelpRequests}
              onChange={v => privacyMutation.mutate({ allowAcademicHelpRequests: v })} />
          </div>
        </div>

        {/* Notification Settings */}
        <div className="card p-5 mb-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-4">
            <Bell size={15} className="text-cv-400" /> Notifications
            {notifMutation.isPending && <Loader2 size={13} className="text-cv-400 animate-spin" />}
          </h2>
          <div className="space-y-3">
            <ToggleSetting label="Messages" value={notifs.messages}
              onChange={v => notifMutation.mutate({ messages: v })} />
            <ToggleSetting label="Friend requests" value={notifs.friendRequests}
              onChange={v => notifMutation.mutate({ friendRequests: v })} />
            <ToggleSetting label="Academic help" value={notifs.academicHelp}
              onChange={v => notifMutation.mutate({ academicHelp: v })} />
            <ToggleSetting label="Mentions" value={notifs.mentions}
              onChange={v => notifMutation.mutate({ mentions: v })} />
            <div className="flex items-center justify-between py-2 border-t border-border-subtle mt-2">
              <div>
                <p className="text-sm text-slate-300">Security alerts</p>
                <p className="text-xs text-slate-500">Cannot be disabled — account protection</p>
              </div>
              <div className="w-11 h-6 rounded-full bg-cv-600 opacity-50 cursor-not-allowed" />
            </div>
          </div>
        </div>

        {/* Security */}
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-slate-300 flex items-center gap-2 mb-3">
            <Lock size={15} className="text-cv-400" /> Security
          </h2>
          <Link to="/change-password" className="btn-secondary w-full justify-start gap-2 inline-flex items-center">
            <Lock size={14} /> Change password
          </Link>
        </div>
      </div>
    </div>
  )
}

function ToggleSetting({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <p className="text-sm text-slate-300">{label}</p>
      <button
        onClick={() => onChange(!value)}
        className={`relative w-11 h-6 rounded-full transition-colors ${value ? 'bg-cv-600' : 'bg-surface-400'}`}
        role="switch" aria-checked={value}
      >
        <div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
    </div>
  )
}

function SelectSetting({ label, value, options, onChange }: {
  label: string; value: string; options: [string,string][]; onChange: (v: string) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <p className="text-sm text-slate-300">{label}</p>
      <select value={value} onChange={e => onChange(e.target.value)} className="input w-auto text-xs py-1.5 min-w-[140px]">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  )
}
