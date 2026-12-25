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
      <div className="max-w-2xl mx-auto px-6 py-8">
        {/* Profile header */}
        <div className="card p-6 mb-5">
          {/* Avatar with Upload */}
          <div className="flex items-start gap-5 mb-5">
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
                className="relative block rounded-full overflow-hidden focus:outline-none focus:ring-2 focus:ring-cv-400 group cursor-pointer"
                title="Click to change profile picture"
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
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-full">
                  {uploadAvatarMut.isPending ? (
                    <Loader2 size={20} className="text-white animate-spin" />
                  ) : (
                    <Camera size={20} className="text-white drop-shadow" />
                  )}
                </div>
              </button>
            </div>
            <div className="flex-1 min-w-0">
              {/* Full Name */}
              {editingName ? (
                <div className="flex items-center gap-2 mb-1">
                  <input
                    className="input text-base py-1 px-2 flex-1"
                    value={draftName}
                    onChange={e => setDraftName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && draftName.trim()) nameMut.mutate(draftName.trim())
                      if (e.key === 'Escape') setEditingName(false)
                    }}
                    autoFocus
                  />
                  <button onClick={() => draftName.trim() && nameMut.mutate(draftName.trim())} className="btn-primary btn-xs"><Check size={12} /></button>
                  <button onClick={() => setEditingName(false)} className="btn-secondary btn-xs"><X size={12} /></button>
                </div>
              ) : (
                <div className="flex items-center gap-2 mb-1">
                  <h1 className="text-xl font-semibold text-white">{currentUser.fullName}</h1>
                  <button onClick={() => { setDraftName(currentUser.fullName); setEditingName(true) }} className="text-slate-500 hover:text-white">
                    <Edit2 size={13} />
                  </button>
                </div>
              )}

              {/* Year — directly below full name, editable */}
              {editingYear ? (
                <div className="flex items-center gap-2 mt-1">
                  <select
                    className="input text-sm py-1 px-2"
                    value={draftYear}
                    onChange={e => setDraftYear(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4].map(y => (
                      <option key={y} value={y}>{YEAR_LABELS[y]}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => yearMut.mutate(draftYear)}
                    disabled={yearMut.isPending}
                    className="btn-primary btn-xs"
                  >
                    {yearMut.isPending ? '…' : <Check size={12} />}
                  </button>
                  <button onClick={() => setEditingYear(false)} className="btn-secondary btn-xs"><X size={12} /></button>
                </div>
              ) : (
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-sm text-slate-400 flex items-center gap-1">
                    <GraduationCap size={13} /> {YEAR_LABELS[year] ?? `Year ${year}`}
                  </span>
                  <button onClick={() => { setDraftYear(year); setEditingYear(true) }} className="text-slate-500 hover:text-white">
                    <Edit2 size={11} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Info rows */}
          <div className="space-y-3 border-t border-border-subtle pt-4">
            {/* Email */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0">
                <Mail size={14} />
              </div>
              <div>
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Email</p>
                <p className="text-sm text-slate-300">{currentUser.email}</p>
              </div>
            </div>

            {/* Organization */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0">
                <Building2 size={14} />
              </div>
              <div>
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Organization</p>
                <p className="text-sm text-slate-300">{orgName}</p>
              </div>
            </div>

            {/* Department */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0">
                <BookOpen size={14} />
              </div>
              <div className="flex-1">
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Department / Major</p>
                {editingDept ? (
                  <div className="flex items-center gap-2 mt-0.5">
                    <input
                      className="input text-xs py-1 px-2 flex-1"
                      placeholder="e.g. Computer Science, Mechanical…"
                      value={draftDept}
                      onChange={e => setDraftDept(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') deptMut.mutate(draftDept.trim())
                        if (e.key === 'Escape') setEditingDept(false)
                      }}
                      autoFocus
                    />
                    <button onClick={() => deptMut.mutate(draftDept.trim())} className="btn-primary btn-xs"><Check size={12} /></button>
                    <button onClick={() => setEditingDept(false)} className="btn-secondary btn-xs"><X size={12} /></button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <p className="text-sm text-slate-300">
                      {currentUser.department || <span className="italic text-slate-600">Not set</span>}
                    </p>
                    <button onClick={() => { setDraftDept(currentUser.department ?? ''); setEditingDept(true) }} className="text-slate-500 hover:text-white">
                      <Edit2 size={11} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Role */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-surface-200 flex items-center justify-center text-slate-500 flex-shrink-0">
                <User size={14} />
              </div>
              <div>
                <p className="text-2xs text-slate-500 uppercase tracking-wide">Role</p>
                <p className="text-sm text-slate-300">{currentUser.role}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bio */}
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-300">Bio</h2>
            {!editingBio && (
              <button onClick={() => { setDraftBio(currentUser.bio ?? ''); setEditingBio(true) }} className="text-slate-500 hover:text-white">
                <Edit2 size={13} />
              </button>
            )}
          </div>
          {editingBio ? (
            <div className="space-y-2">
              <textarea
                className="input w-full min-h-[80px] resize-none text-sm"
                placeholder="Write something about yourself…"
                value={draftBio}
                onChange={e => setDraftBio(e.target.value)}
                autoFocus
              />
              <div className="flex gap-2 justify-end">
                <button onClick={() => setEditingBio(false)} className="btn-secondary btn-xs">Cancel</button>
                <button
                  onClick={() => bioMut.mutate(draftBio)}
                  disabled={bioMut.isPending}
                  className="btn-primary btn-xs"
                >
                  {bioMut.isPending ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              {currentUser.bio || <span className="italic text-slate-600">No bio yet</span>}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
