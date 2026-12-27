import { useState, useRef } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { User, Mail, Building2, GraduationCap, Edit2, Check, X, Camera, Loader2, BookOpen, Settings, ArrowLeft, AlertCircle } from 'lucide-react'
import { useAuthStore, useUIStore, useNotificationStore } from '@/store'
import { usersApi, resolveAssetUrl } from '@/api'

const YEAR_LABELS: Record<number, string> = { 1: '1st Year', 2: '2nd Year', 3: '3rd Year', 4: '4th Year' }

export function ProfilePage() {
  const { userId: paramUserId } = useParams<{ userId?: string }>()
  const navigate = useNavigate()
  const { user: currentUser, setUser } = useAuthStore()
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)
  const academicHelpUnreadCount = useNotificationStore((s) => s.academicHelpUnreadCount)
  const queryClient = useQueryClient()
  const myId = currentUser?.id || currentUser?._id
  const viewingOther = Boolean(paramUserId && myId && paramUserId !== myId)

  const { data: viewedProfile, isLoading: viewedLoading, isError: viewedError } = useQuery<any>({
    queryKey: ['user-profile', paramUserId],
    queryFn: () => usersApi.getProfile(paramUserId!),
    enabled: viewingOther,
  })

  const [editingName, setEditingName] = useState(false)
  const [editingYear, setEditingYear] = useState(false)
  const [editingBio,  setEditingBio]  = useState(false)
  const [editingDept, setEditingDept] = useState(false)
  const [profileError, setProfileError] = useState('')

  const [draftName, setDraftName] = useState(currentUser?.fullName ?? '')
  const [draftYear, setDraftYear] = useState<number>(currentUser?.year ?? 4)
  const [draftBio,  setDraftBio]  = useState(currentUser?.bio ?? '')
  const [draftDept, setDraftDept] = useState(currentUser?.department ?? '')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const onMutError = (fallback: string) => (err: any) => {
    setProfileError(err?.response?.data?.error?.message || fallback)
  }

  const uploadAvatarMut = useMutation({
    mutationFn: (file: File) => usersApi.uploadAvatar(file),
    onSuccess: (res: any) => {
      setProfileError('')
      setUser({ ...currentUser!, profileImageUrl: res.profileImageUrl })
    },
    onError: onMutError('Failed to upload profile picture'),
  })

  const deptMut = useMutation({
    mutationFn: (department: string) => usersApi.updateProfile({ department }),
    onSuccess: (updated: any) => {
      setProfileError('')
      setUser({ ...currentUser!, department: updated.department ?? draftDept })
      setEditingDept(false)
    },
    onError: onMutError('Failed to update department'),
  })

  const handleAvatarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      uploadAvatarMut.mutate(file)
    }
  }

  const nameMut = useMutation({
    mutationFn: (fullName: string) => usersApi.updateProfile({ fullName }),
    onSuccess: (updated: any) => {
      setProfileError('')
      setUser({ ...currentUser!, fullName: updated.fullName ?? draftName })
      setEditingName(false)
    },
    onError: onMutError('Failed to update name'),
  })

  const yearMut = useMutation({
    mutationFn: (year: number) => usersApi.updateYear(year),
    onSuccess: (updated: any) => {
      setProfileError('')
      setUser({ ...currentUser!, year: updated.year ?? draftYear })
      // Invalidate timetable/groups/help so they refresh with new year
      queryClient.invalidateQueries({ queryKey: ['my-timetable'] })
      queryClient.invalidateQueries({ queryKey: ['class-groups'] })
      queryClient.invalidateQueries({ queryKey: ['academic-help'] })
      queryClient.invalidateQueries({ queryKey: ['help-students'] })
      setEditingYear(false)
    },
    onError: onMutError('Failed to update academic year'),
  })

  const bioMut = useMutation({
    mutationFn: (bio: string) => usersApi.updateProfile({ bio }),
    onSuccess: (updated: any) => {
      setProfileError('')
      setUser({ ...currentUser!, bio: updated.bio ?? draftBio })
      setEditingBio(false)
    },
    onError: onMutError('Failed to update bio'),
  })

  if (!currentUser) return null

  if (viewingOther) {
    const otherOrg =
      typeof viewedProfile?.organizationId === 'object'
        ? viewedProfile.organizationId?.name
        : '—'
    const otherYear = viewedProfile?.year ?? viewedProfile?.currentYear
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn-secondary btn-sm inline-flex items-center gap-1.5 mb-4"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back</span>
          </button>
          {viewedLoading ? (
            <div className="card p-6 text-center text-sm text-slate-400">
              <Loader2 size={20} className="animate-spin mx-auto mb-2" aria-hidden="true" />
              Loading profile…
            </div>
          ) : viewedError || !viewedProfile ? (
            <div className="card p-6 text-center text-sm text-red-400">
              Profile not found or unavailable.
            </div>
          ) : (
            <div className="card p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-4">
                {viewedProfile.profileImageUrl ? (
                  <img
                    src={resolveAssetUrl(viewedProfile.profileImageUrl)}
                    alt={viewedProfile.fullName}
                    className="w-16 h-16 rounded-full object-cover border border-border-default flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-cv-800 flex items-center justify-center text-xl font-bold text-cv-300 border border-border-default flex-shrink-0">
                    {(viewedProfile.fullName || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-lg font-semibold text-white break-words">{viewedProfile.fullName}</h1>
                  <p className="text-xs text-slate-400 truncate">{viewedProfile.email}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {otherOrg}{otherYear ? ` · Year ${otherYear}` : ''}
                  </p>
                </div>
              </div>
              {viewedProfile.department && (
                <p className="text-xs text-slate-300">Department: {viewedProfile.department}</p>
              )}
              {viewedProfile.bio && (
                <p className="text-sm text-slate-300 whitespace-pre-wrap break-words">{viewedProfile.bio}</p>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  const orgName =
    typeof currentUser.organization === 'object'
      ? (currentUser.organization as any)?.name
      : currentUser.organization ?? '—'

  const year = currentUser.year ?? 4

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4 sm:py-8">
        {/* Mobile top action bar (Instagram-style bottom nav mode): Academic Help (2nd right) & Settings (rightmost) */}
        {mobileNavPlacement === 'BOTTOM' && (
          <div className="md:hidden flex items-center justify-between gap-2 mb-3">
            <span className="text-base font-semibold text-white truncate">Profile</span>
            <div className="flex items-center gap-2 flex-shrink-0">
              <Link
                to="/academic-help"
                aria-label={academicHelpUnreadCount > 0 ? `Academic Help (${academicHelpUnreadCount} unread)` : 'Academic Help'}
                title="Academic Help"
                className="relative inline-flex items-center justify-center w-11 h-11 rounded-xl bg-surface-100 border border-border-subtle text-slate-300 hover:text-white hover:bg-surface-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
              >
                <GraduationCap size={20} aria-hidden="true" />
                {academicHelpUnreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 leading-none shadow-sm"
                  >
                    {academicHelpUnreadCount > 99 ? '99+' : academicHelpUnreadCount}
                  </span>
                )}
              </Link>
              <Link
                to="/settings"
                aria-label="Settings"
                title="Settings"
                className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-surface-100 border border-border-subtle text-slate-300 hover:text-white hover:bg-surface-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
              >
                <Settings size={20} aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {profileError && (
          <div role="alert" className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle size={15} className="flex-shrink-0" aria-hidden="true" />
              <span className="break-words">{profileError}</span>
            </div>
            <button type="button" onClick={() => setProfileError('')} aria-label="Dismiss error" className="text-red-400 hover:text-white flex-shrink-0">
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Profile header */}
        <div className="card p-4 sm:p-6 mb-4 sm:mb-5">
          {/* Avatar with Upload */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-4 sm:gap-5 mb-5">
            <div className="relative group flex-shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleAvatarFile}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadAvatarMut.isPending}
                className="relative block rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-400 group cursor-pointer"
                title="Tap to change profile picture"
                aria-label="Change profile picture"
              >
                {currentUser.profileImageUrl ? (
                  <img
                    src={resolveAssetUrl(currentUser.profileImageUrl)}
                    alt={currentUser.fullName}
                    className="w-20 h-20 rounded-full object-cover border-2 border-border-default group-hover:opacity-75 transition-opacity"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-cv-800 flex items-center justify-center text-2xl font-bold text-cv-300 border-2 border-border-default group-hover:opacity-75 transition-opacity">
                    {currentUser.fullName.charAt(0).toUpperCase()}
                  </div>
                )}
                {/* Always-visible camera pill on touch/mobile; hover overlay on desktop */}
                <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-cv-600 border-2 border-surface-100 flex items-center justify-center text-white sm:hidden">
                  {uploadAvatarMut.isPending ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera size={13} aria-hidden="true" />
                  )}
                </span>
                <div className="hidden sm:flex absolute inset-0 bg-black/40 items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
                  {uploadAvatarMut.isPending ? (
                    <Loader2 size={20} className="text-white animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera size={20} className="text-white drop-shadow" aria-hidden="true" />
                  )}
                </div>
              </button>
            </div>
            <div className="flex-1 min-w-0 w-full">
              {/* Full Name */}
              {editingName ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-2">
                  <input
                    className="input text-base py-2 sm:py-1 px-2.5 min-h-[42px] sm:min-h-0 flex-1"
                    value={draftName}
                    aria-label="Full name"
                    onChange={e => setDraftName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && draftName.trim()) nameMut.mutate(draftName.trim())
                      if (e.key === 'Escape') setEditingName(false)
                    }}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => draftName.trim() && nameMut.mutate(draftName.trim())}
                      aria-label="Save name"
                      className="btn-primary btn-xs flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-3"
                    >
                      <Check size={13} aria-hidden="true" />
                      <span className="sm:hidden">Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      aria-label="Cancel editing name"
                      className="btn-secondary btn-xs flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-3"
                    >
                      <X size={13} aria-hidden="true" />
                      <span className="sm:hidden">Cancel</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center sm:justify-start gap-1.5 mb-1">
                  <h1 className="text-lg sm:text-xl font-semibold text-white break-words min-w-0">{currentUser.fullName}</h1>
                  <button
                    type="button"
                    onClick={() => { setDraftName(currentUser.fullName); setEditingName(true) }}
                    aria-label="Edit name"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0"
                  >
                    <Edit2 size={13} aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Year — directly below full name, editable */}
              {editingYear ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-1">
                  <select
                    className="input text-sm py-2 sm:py-1 px-2.5 min-h-[42px] sm:min-h-0"
                    aria-label="Academic year"
                    value={draftYear}
                    onChange={e => setDraftYear(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4].map(y => (
                      <option key={y} value={y}>{YEAR_LABELS[y]}</option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => yearMut.mutate(draftYear)}
                      disabled={yearMut.isPending}
                      aria-label="Save year"
                      className="btn-primary btn-xs flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-3"
                    >
                      {yearMut.isPending ? '…' : <Check size={13} aria-hidden="true" />}
                      <span className="sm:hidden">Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingYear(false)}
                      aria-label="Cancel editing year"
                      className="btn-secondary btn-xs flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-3"
                    >
                      <X size={13} aria-hidden="true" />
                      <span className="sm:hidden">Cancel</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center sm:justify-start gap-1.5 mt-0.5">
                  <span className="text-sm text-slate-400 flex items-center gap-1">
                    <GraduationCap size={13} aria-hidden="true" /> {YEAR_LABELS[year] ?? `Year ${year}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => { setDraftYear(year); setEditingYear(true) }}
                    aria-label="Edit year"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0"
                  >
                    <Edit2 size={11} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Info rows */}
          <div className="space-y-3.5 border-t border-border-subtle pt-4">
            {/* Email */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0 mt-0.5">
                <Mail size={14} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Email</p>
                <p className="text-sm text-slate-300 break-all">{currentUser.email}</p>
              </div>
            </div>

            {/* Organization */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0 mt-0.5">
                <Building2 size={14} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Organization</p>
                <p className="text-sm text-slate-300 break-words">{orgName}</p>
              </div>
            </div>

            {/* Department */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0 mt-0.5">
                <BookOpen size={14} aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Department / Major</p>
                {editingDept ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-1">
                    <input
                      className="input text-xs py-2 sm:py-1 px-2.5 min-h-[42px] sm:min-h-0 flex-1"
                      placeholder="e.g. Computer Science, Mechanical…"
                      aria-label="Department or major"
                      value={draftDept}
                      onChange={e => setDraftDept(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') deptMut.mutate(draftDept.trim())
                        if (e.key === 'Escape') setEditingDept(false)
                      }}
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => deptMut.mutate(draftDept.trim())}
                        aria-label="Save department"
                        className="btn-primary btn-xs flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-3"
                      >
                        <Check size={13} aria-hidden="true" />
                        <span className="sm:hidden">Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDept(false)}
                        aria-label="Cancel editing department"
                        className="btn-secondary btn-xs flex-1 sm:flex-none min-h-[38px] sm:min-h-0 px-3"
                      >
                        <X size={13} aria-hidden="true" />
                        <span className="sm:hidden">Cancel</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between sm:justify-start gap-2">
                    <p className="text-sm text-slate-300 break-words min-w-0">
                      {currentUser.department || <span className="italic text-slate-600">Not set</span>}
                    </p>
                    <button
                      type="button"
                      onClick={() => { setDraftDept(currentUser.department ?? ''); setEditingDept(true) }}
                      aria-label="Edit department"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0"
                    >
                      <Edit2 size={11} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Role */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0 mt-0.5">
                <User size={14} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Role</p>
                <p className="text-sm text-slate-300">{currentUser.role}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bio */}
        <div className="card p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-300">Bio</h2>
            {!editingBio && (
              <button
                type="button"
                onClick={() => { setDraftBio(currentUser.bio ?? ''); setEditingBio(true) }}
                aria-label="Edit bio"
                className="inline-flex items-center justify-center w-8 h-8 -my-1 -mr-1 rounded-lg text-slate-500 hover:text-white hover:bg-surface-200 transition-colors"
              >
                <Edit2 size={13} aria-hidden="true" />
              </button>
            )}
          </div>
          {editingBio ? (
            <div className="space-y-2.5">
              <textarea
                className="input w-full min-h-[96px] resize-none text-sm"
                placeholder="Write something about yourself…"
                aria-label="Bio"
                value={draftBio}
                onChange={e => setDraftBio(e.target.value)}
                autoFocus
              />
              <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setEditingBio(false)}
                  className="btn-secondary btn-xs w-full sm:w-auto min-h-[42px] sm:min-h-0 px-4"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => bioMut.mutate(draftBio)}
                  disabled={bioMut.isPending}
                  className="btn-primary btn-xs w-full sm:w-auto min-h-[42px] sm:min-h-0 px-4"
                >
                  {bioMut.isPending ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400 break-words whitespace-pre-wrap">
              {currentUser.bio || <span className="italic text-slate-600">No bio yet</span>}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
