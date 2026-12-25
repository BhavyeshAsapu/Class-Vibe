import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Compass,
  Search,
  CheckCircle,
  AlertCircle,
  Loader2,
  ShieldBan,
  ShieldCheck,
  Power,
  X,
  Building2,
  GraduationCap,
  ChevronRight,
} from 'lucide-react'
import { adminApi, resolveAssetUrl } from '@/api'
import { clsx } from 'clsx'

interface SpaceStudent {
  _id: string
  id: string
  fullName: string
  email: string
  profileImageUrl?: string
  year?: number | null
  organizationName?: string
  isSpaceBlocked: boolean
  spaceBlockedAt?: string | null
  hasSpaceAccess: boolean
}

interface SpaceSettings {
  spaceEnabled: boolean
  blockedCount: number
  totalStudents: number
}

function StudentAvatar({ name, imageUrl }: { name: string; imageUrl?: string }) {
  const initials = (name || 'S')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="w-9 h-9 rounded-full bg-cv-700 flex items-center justify-center text-xs font-semibold text-white flex-shrink-0 overflow-hidden">
      {imageUrl ? (
        <img src={resolveAssetUrl(imageUrl)} alt={name} className="w-full h-full object-cover" />
      ) : (
        initials
      )}
    </div>
  )
}

export function AdminSpacePage() {
  const queryClient = useQueryClient()

  // Student search state
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Blocked users modal box
  const [showBlockedBox, setShowBlockedBox] = useState(false)

  // Toast state
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!showBlockedBox) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowBlockedBox(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showBlockedBox])

  const handleSearchInput = (val: string) => {
    setSearchQuery(val)
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    searchTimerRef.current = setTimeout(() => setDebouncedSearch(val.trim()), 300)
  }

  // ── Queries ─────────────────────────────────────────────────────────────────
  const { data: settingsData, isLoading: settingsLoading } = useQuery({
    queryKey: ['admin-space-settings'],
    queryFn: () => adminApi.getSpaceSettings() as Promise<SpaceSettings>,
  })

  const spaceEnabled = settingsData ? settingsData.spaceEnabled : true
  const blockedCount = settingsData?.blockedCount ?? 0

  const { data: searchResults, isFetching: isSearching } = useQuery({
    queryKey: ['admin-space-search', debouncedSearch],
    queryFn: () => adminApi.searchSpaceStudents(debouncedSearch) as Promise<SpaceStudent[]>,
    enabled: debouncedSearch.length >= 2,
    staleTime: 5_000,
  })
  const students: SpaceStudent[] = Array.isArray(searchResults) ? searchResults : []

  const { data: blockedData, isLoading: blockedLoading } = useQuery({
    queryKey: ['admin-space-blocked'],
    queryFn: () => adminApi.getBlockedSpaceUsers() as Promise<SpaceStudent[]>,
    enabled: showBlockedBox,
    staleTime: 5_000,
  })
  const blockedUsers: SpaceStudent[] = Array.isArray(blockedData) ? blockedData : []

  // ── Mutations ────────────────────────────────────────────────────────────────
  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-space-settings'] })
    queryClient.invalidateQueries({ queryKey: ['admin-space-search'] })
    queryClient.invalidateQueries({ queryKey: ['admin-space-blocked'] })
  }

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => adminApi.toggleSpaceGlobal(enabled) as Promise<SpaceSettings>,
    onSuccess: (data) => {
      queryClient.setQueryData(['admin-space-settings'], data)
      invalidateAll()
      showToast(
        data.spaceEnabled
          ? 'Space enabled for all universities and students'
          : 'Space disabled for all universities and students'
      )
    },
    onError: () => showToast('Failed to update Space status', false),
  })

  const blockMutation = useMutation({
    mutationFn: (userId: string) => adminApi.blockSpaceUser(userId),
    onSuccess: () => {
      invalidateAll()
      showToast('Student blocked from Space access')
    },
    onError: () => showToast('Failed to block student from Space', false),
  })

  const unblockMutation = useMutation({
    mutationFn: (userId: string) => adminApi.unblockSpaceUser(userId),
    onSuccess: () => {
      invalidateAll()
      showToast('Student unblocked for Space access')
    },
    onError: () => showToast('Failed to unblock student', false),
  })

  const isMutatingUser = blockMutation.isPending || unblockMutation.isPending

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cv-600 to-indigo-600 flex items-center justify-center">
            <Compass size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white">Space Access</h1>
            <p className="text-xs text-slate-500">
              Globally enable or disable Space and block specific students from accessing it
            </p>
          </div>
        </div>

        {/* Toast */}
        {toast && (
          <div
            className={clsx(
              'flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium mb-5 border',
              toast.ok
                ? 'bg-green-500/10 border-green-500/20 text-green-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            )}
          >
            {toast.ok ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
            <span>{toast.msg}</span>
          </div>
        )}

        {/* Global Enable / Disable Space Control */}
        <div className="card p-5 mb-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={clsx(
                  'w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0',
                  spaceEnabled
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                    : 'bg-red-500/10 border-red-500/20 text-red-400'
                )}
              >
                <Power size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-semibold text-white">Global Space Status</h2>
                  {!settingsLoading && (
                    <span
                      className={clsx(
                        'text-[11px] font-medium px-2 py-0.5 rounded-full border',
                        spaceEnabled
                          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                          : 'text-red-400 bg-red-500/10 border-red-500/20'
                      )}
                    >
                      {spaceEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {spaceEnabled
                    ? 'Space is enabled by default for all universities and students (except blocked users).'
                    : 'Space is currently disabled for all universities and students.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {settingsLoading ? (
                <Loader2 size={18} className="text-slate-500 animate-spin" />
              ) : spaceEnabled ? (
                <button
                  onClick={() => toggleMutation.mutate(false)}
                  disabled={toggleMutation.isPending}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium transition-colors disabled:opacity-60"
                >
                  {toggleMutation.isPending ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Power size={14} />
                  )}
                  Disable Space
                </button>
              ) : (
                <button
                  onClick={() => toggleMutation.mutate(true)}
                  disabled={toggleMutation.isPending}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors disabled:opacity-60"
                >
                  {toggleMutation.isPending ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Power size={14} />
                  )}
                  Enable Space
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Openable Blocked Users Box */}
        <button
          type="button"
          onClick={() => setShowBlockedBox(true)}
          className="card p-4 mb-5 w-full flex items-center justify-between hover:border-border-default transition-colors text-left group"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 flex-shrink-0">
              <ShieldBan size={17} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white group-hover:text-red-300 transition-colors">
                  Blocked Users
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/25">
                  {blockedCount}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Click to view blocked students and unblock them from Space
              </p>
            </div>
          </div>
          <ChevronRight size={16} className="text-slate-500 group-hover:text-slate-300 transition-colors" />
        </button>

        {/* Search Student to Block / Unblock */}
        <div className="card p-5">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center flex-shrink-0">
              <Search size={15} className="text-amber-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Block or Unblock Student</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Search any student by name or email to block or unblock their Space access
              </p>
            </div>
          </div>

          <div className="relative mb-3">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Search student by name or email…"
              className="input w-full pl-9 pr-9 text-sm"
            />
            {isSearching && (
              <Loader2 size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 animate-spin" />
            )}
            {!isSearching && searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setDebouncedSearch('')
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {debouncedSearch.length >= 2 && (
            <div className="space-y-2">
              {students.length === 0 && !isSearching && (
                <p className="text-xs text-slate-500 text-center py-5">No students found matching "{debouncedSearch}"</p>
              )}
              {students.map((s) => (
                <div
                  key={s._id}
                  className="flex items-center gap-3 py-2.5 px-3 bg-surface-200 rounded-lg border border-border-subtle"
                >
                  <StudentAvatar name={s.fullName} imageUrl={s.profileImageUrl} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-200 truncate">{s.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">{s.email}</p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      {s.organizationName && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                          <Building2 size={10} /> {s.organizationName}
                        </span>
                      )}
                      {s.year && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                          <GraduationCap size={10} /> Year {s.year}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={clsx(
                      'text-[11px] font-medium px-2 py-0.5 rounded-full border flex-shrink-0',
                      s.isSpaceBlocked
                        ? 'text-red-400 bg-red-500/10 border-red-500/20'
                        : 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                    )}
                  >
                    {s.isSpaceBlocked ? 'Blocked' : 'Allowed'}
                  </span>

                  {s.isSpaceBlocked ? (
                    <button
                      onClick={() => unblockMutation.mutate(s._id)}
                      disabled={isMutatingUser}
                      className="flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-60 flex-shrink-0"
                    >
                      <ShieldCheck size={12} />
                      Unblock
                    </button>
                  ) : (
                    <button
                      onClick={() => blockMutation.mutate(s._id)}
                      disabled={isMutatingUser}
                      className="flex items-center gap-1 text-xs font-medium text-red-400 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-60 flex-shrink-0"
                    >
                      <ShieldBan size={12} />
                      Block
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {debouncedSearch.length < 2 && (
            <p className="text-xs text-slate-600 text-center py-4">
              Type at least 2 characters to search by name or email
            </p>
          )}
        </div>
      </div>

      {/* Blocked Users Modal Box */}
      {showBlockedBox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowBlockedBox(false)}
        >
          <div
            className="card w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldBan size={17} className="text-red-400" />
                <h3 className="text-sm font-semibold text-white">
                  Blocked Users ({blockedUsers.length || blockedCount})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBlockedBox(false)}
                className="text-slate-400 hover:text-white transition-colors"
                aria-label="Close blocked users"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {blockedLoading ? (
                <div className="py-10 flex items-center justify-center">
                  <Loader2 size={20} className="text-slate-400 animate-spin" />
                </div>
              ) : blockedUsers.length === 0 ? (
                <div className="py-12 text-center">
                  <ShieldCheck size={32} className="text-emerald-500/60 mx-auto mb-2" />
                  <p className="text-sm text-slate-300 font-medium">No blocked users</p>
                  <p className="text-xs text-slate-500 mt-1">
                    No students are currently blocked from Space access.
                  </p>
                </div>
              ) : (
                blockedUsers.map((s) => (
                  <div
                    key={s._id}
                    className="flex items-center gap-3 py-2.5 px-3 bg-surface-200 rounded-lg border border-border-subtle"
                  >
                    <StudentAvatar name={s.fullName} imageUrl={s.profileImageUrl} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-200 truncate">{s.fullName}</p>
                      <p className="text-xs text-slate-500 truncate">{s.email}</p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        {s.organizationName && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                            <Building2 size={10} /> {s.organizationName}
                          </span>
                        )}
                        {s.year && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                            <GraduationCap size={10} /> Year {s.year}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => unblockMutation.mutate(s._id)}
                      disabled={isMutatingUser}
                      className="flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-60 flex-shrink-0"
                    >
                      <ShieldCheck size={12} />
                      Unblock
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
