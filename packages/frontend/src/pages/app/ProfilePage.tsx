import { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { User, Mail, Building2, GraduationCap, Edit2, Check, X, Camera, Loader2, BookOpen } from 'lucide-react'
import { useAuthStore } from '@/store'
import { usersApi, resolveAssetUrl } from '@/api'
import { Skeleton } from '@/components/ui/Skeleton'

const YEAR_LABELS: Record<number, string> = { 1: '1st Year', 2: '2nd Year', 3: '3rd Year', 4: '4th Year' }

export function ProfilePage() {
  const { user: currentUser, setUser } = useAuthStore()
  const queryClient = useQueryClient()

  const [editingName, setEditingName] = useState(false)
  const [editingYear, setEditingYear] = useState(false)
  const [editingBio,  setEditingBio]  = useState(false)
  const [editingDept, setEditingDept] = useState(false)

  const [draftName, setDraftName] = useState(currentUser?.fullName ?? '')
  const [draftYear, setDraftYear] = useState<number>(currentUser?.year ?? 4)
  const [draftBio,  setDraftBio]  = useState(currentUser?.bio ?? '')
  const [draftDept, setDraftDept] = useState(currentUser?.department ?? '')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const uploadAvatarMut = useMutation({
    mutationFn: (file: File) => usersApi.uploadAvatar(file),
    onSuccess: (res: any) => {
      setUser({ ...currentUser!, profileImageUrl: res.profileImageUrl })
      queryClient.invalidateQueries({ queryKey: ['me'] })
    },
  })

  const deptMut = useMutation({
    mutationFn: (department: string) => usersApi.updateProfile({ department }),
    onSuccess: (updated: any) => {
      setUser({ ...currentUser!, department: updated.department ?? draftDept })
      queryClient.invalidateQueries({ queryKey: ['me'] })
      setEditingDept(false)
    },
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
      setUser({ ...currentUser!, fullName: updated.fullName ?? draftName })
      queryClient.invalidateQueries({ queryKey: ['me'] })
      setEditingName(false)
    },
  })

  const yearMut = useMutation({
    mutationFn: (year: number) => usersApi.updateYear(year),
    onSuccess: (updated: any) => {
      setUser({ ...currentUser!, year: updated.year ?? draftYear })
      // Invalidate timetable/groups so they refresh with new year
      queryClient.invalidateQueries({ queryKey: ['my-timetable'] })
      queryClient.invalidateQueries({ queryKey: ['class-groups'] })
      queryClient.invalidateQueries({ queryKey: ['me'] })
      setEditingYear(false)
    },
  })

  const bioMut = useMutation({
    mutationFn: (bio: string) => usersApi.updateProfile({ bio }),
    onSuccess: (updated: any) => {
      setUser({ ...currentUser!, bio: updated.bio ?? draftBio })
      queryClient.invalidateQueries({ queryKey: ['me'] })
      setEditingBio(false)
    },
  })

  if (!currentUser) return null

  const orgName =
    typeof currentUser.organization === 'object'
      ? (currentUser.organization as any)?.name
      : currentUser.organization ?? '—'

  const year = currentUser.year ?? 4

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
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
