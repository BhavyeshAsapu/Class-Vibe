import { useState, useCallback, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Compass, Search, MessageCircle, Lock,
  Building2, GraduationCap, Loader2, Users,
  User as UserIcon, BookOpen, Sparkles, Check, Edit2, X, Star,
} from 'lucide-react'
import clsx from 'clsx'
import { useAuthStore } from '@/store'
import { spaceApi, directChatsApi, resolveAssetUrl } from '@/api'

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function CardSkeleton() {
  return (
    <div className="card p-3.5 sm:p-4 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-start gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="w-11 h-11 rounded-full bg-surface-300 flex-shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="h-3.5 bg-surface-300 rounded w-32 max-w-full" />
            <div className="h-3 bg-surface-300 rounded w-48 max-w-full" />
            <div className="flex gap-2 mt-2">
              <div className="h-5 bg-surface-300 rounded-full w-20" />
              <div className="h-5 bg-surface-300 rounded-full w-14" />
            </div>
          </div>
        </div>
        <div className="h-10 sm:h-8 bg-surface-300 rounded-lg w-full sm:w-24 flex-shrink-0" />
      </div>
    </div>
  )
}

// ─── Avatar ───────────────────────────────────────────────────────────────────
function Avatar({ name, imageUrl, isOnline }: { name: string; imageUrl?: string; isOnline?: boolean }) {
  const initials = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div className="relative flex-shrink-0">
      <div className="w-11 h-11 rounded-full bg-cv-700 flex items-center justify-center text-white text-sm font-semibold overflow-hidden">
        {imageUrl
          ? <img src={resolveAssetUrl(imageUrl)} alt={name} className="w-full h-full object-cover" />
          : initials
        }
      </div>
      {isOnline && (
        <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 rounded-full border-2 border-surface-100" />
      )}
    </div>
  )
}

// ─── User Card ────────────────────────────────────────────────────────────────
function UserCard({
  user,
  onMessage,
  onViewProfile,
}: {
  user: any
  onMessage: (userId: string) => void
  onViewProfile: (user: any) => void
}) {
  const org = typeof user.organizationId === 'object' && user.organizationId !== null
    ? user.organizationId
    : null
  const year = user.year ?? user.currentYear

  return (
    <div className="card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start gap-3 hover:border-border-default transition-colors group">
      <button
        type="button"
        onClick={() => onViewProfile(user)}
        className="flex items-start gap-3 flex-1 min-w-0 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 rounded-lg"
      >
        <Avatar name={user.fullName} imageUrl={user.profileImageUrl} isOnline={user.isOnline} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-slate-100 group-hover:text-cv-300 transition-colors truncate">
              {user.fullName}
            </p>
            {user.helpKarma > 0 && (
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-0.5 font-medium flex-shrink-0">
                <Star size={9} className="fill-amber-400" aria-hidden="true" /> {user.helpKarma}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 truncate">{user.email}</p>

          {user.spaceStatus && (
            <p className="text-xs text-amber-300/90 font-medium mt-1 flex items-center gap-1 min-w-0">
              <Sparkles size={11} className="text-amber-400 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{user.spaceStatus}</span>
            </p>
          )}

          <div className="flex flex-wrap gap-1.5 mt-2">
            {org?.name && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-surface-300 rounded-full px-2 py-0.5 max-w-full">
                <Building2 size={10} className="flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{org.shortName || org.name}</span>
              </span>
            )}
            {year && (
              <span className="inline-flex items-center gap-1 text-[11px] text-cv-400 bg-cv-900/40 rounded-full px-2 py-0.5 flex-shrink-0">
                <GraduationCap size={10} aria-hidden="true" />
                Year {year}
              </span>
            )}
            {user.department && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-surface-300 rounded-full px-2 py-0.5 max-w-full">
                <BookOpen size={10} className="flex-shrink-0" aria-hidden="true" />
                <span className="truncate">{user.department}</span>
              </span>
            )}
          </div>
        </div>
      </button>
      <button
        type="button"
        onClick={() => onMessage(user._id)}
        className="w-full sm:w-auto min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 text-xs font-medium text-cv-400 hover:text-cv-300 bg-cv-900/40 hover:bg-cv-900/60 border border-cv-700/40 hover:border-cv-600/60 px-3 py-2 sm:py-1.5 rounded-lg transition-colors flex-shrink-0"
      >
        <MessageCircle size={14} aria-hidden="true" />
        <span>Message</span>
      </button>
    </div>
  )
}

// ─── Student Profile Preview Modal ────────────────────────────────────────────
function SpaceProfileModal({
  user,
  onClose,
  onMessage,
}: {
  user: any
  onClose(): void
  onMessage(userId: string): void
}) {
  const org = typeof user.organizationId === 'object' && user.organizationId !== null
    ? user.organizationId
    : null
  const year = user.year ?? user.currentYear

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="card w-full max-w-sm max-h-[90dvh] overflow-y-auto p-5 sm:p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-2.5 right-2.5 inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="flex flex-col items-center text-center">
          <Avatar name={user.fullName} imageUrl={user.profileImageUrl} isOnline={user.isOnline} />
          <h3 className="text-base font-bold text-white mt-3 break-words max-w-full">{user.fullName}</h3>
          <p className="text-xs text-cv-400 mt-0.5 break-all max-w-full">{user.email}</p>

          {user.spaceStatus && (
            <div className="mt-2.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-center gap-1.5 font-medium max-w-full">
              <Sparkles size={12} className="text-amber-400 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{user.spaceStatus}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 justify-center mt-3">
            {org?.name && (
              <span className="badge badge-default text-xs flex items-center gap-1">
                <Building2 size={11} aria-hidden="true" /> {org.shortName || org.name}
              </span>
            )}
            {year && (
              <span className="badge badge-primary text-xs flex items-center gap-1">
                <GraduationCap size={11} aria-hidden="true" /> Year {year}
              </span>
            )}
            {user.department && (
              <span className="badge badge-default text-xs flex items-center gap-1">
                <BookOpen size={11} aria-hidden="true" /> {user.department}
              </span>
            )}
            {user.helpKarma > 0 && (
              <span className="badge badge-warning text-xs flex items-center gap-1">
                <Star size={11} className="fill-amber-400" aria-hidden="true" /> {user.helpKarma} Karma
              </span>
            )}
          </div>

          {user.bio && (
            <p className="text-xs text-slate-300 mt-4 px-3 py-2 bg-surface-200/50 rounded-lg w-full text-left italic break-words">
              "{user.bio}"
            </p>
          )}

          <button
            type="button"
            onClick={() => { onClose(); onMessage(user._id); }}
            className="btn-primary w-full mt-5 py-2.5 min-h-[44px] flex items-center justify-center gap-2 text-sm shadow-sm"
          >
            <MessageCircle size={15} aria-hidden="true" />
            <span>Send Direct Message</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export function SpacePage() {
  const { user, setUser } = useAuthStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [query, setQuery] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [selectedYear, setSelectedYear] = useState<number | null>(null)
  const [selectedDept, setSelectedDept] = useState<string>('')
  const [debouncedDept, setDebouncedDept] = useState<string>('')
  const [previewUser, setPreviewUser] = useState<any | null>(null)
  const [editingStatus, setEditingStatus] = useState(false)
  const [draftStatus, setDraftStatus] = useState(user?.spaceStatus || '')

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const deptDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      if (deptDebounceRef.current) clearTimeout(deptDebounceRef.current)
    }
  }, [])

  const { data: accessData } = useQuery<any>({
    queryKey: ['space-my-access'],
    queryFn: () => spaceApi.getMyAccess(),
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  })

  const hasAccess = accessData ? Boolean(accessData.hasAccess) : Boolean((user as any)?.hasSpaceAccess)

  const isFiltering = debouncedQ.length >= 2 || selectedYear !== null || debouncedDept.length >= 2

  // Handle search input with debounce
  const handleSearch = useCallback((val: string) => {
    setQuery(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedQ(val.trim()), 300)
  }, [])

  // Search results
  const { data: rawData, isLoading, isFetching, isError: searchError, refetch: refetchSearch } = useQuery<any>({
    queryKey: ['space-search', debouncedQ, selectedYear, debouncedDept],
    queryFn: () => spaceApi.search(debouncedQ, 1, 20, selectedYear ?? undefined, debouncedDept || undefined),
    enabled: hasAccess && isFiltering,
    staleTime: 10_000,
  })
  const data = rawData as any

  const users: any[] = data?.users ?? []
  const total: number = data?.total ?? 0

  // Update space vibe status
  const statusMut = useMutation({
    mutationFn: (newStatus: string) => spaceApi.updateMyStatus(newStatus),
    onSuccess: (res: any) => {
      if (user) {
        setUser({ ...user, spaceStatus: res.spaceStatus })
      }
      setEditingStatus(false)
    },
  })

  // Start chat mutation
  const chatMutation = useMutation<any, Error, string>({
    mutationFn: (recipientId: string) => directChatsApi.getOrCreateChat(recipientId) as Promise<any>,
    onSuccess: (chat: any) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      const chatId = chat?._id ?? chat?.id
      navigate(chatId ? `/personal-chats?chat=${encodeURIComponent(String(chatId))}` : '/personal-chats')
    },
  })

  // ── Access denied ──────────────────────────────────────────────────────────
  if (!hasAccess) {
    return (
      <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-surface-200 border border-border-subtle flex items-center justify-center mx-auto mb-4">
            <Lock size={28} className="text-slate-500" />
          </div>
          <h2 className="text-lg font-semibold text-white mb-2">Space is Disabled</h2>
          <p className="text-sm text-slate-500">
            The administrator has temporarily disabled Space access for everyone.
            Please check back later.
          </p>
        </div>
      </div>
    )
  }

  // ── Main UI ────────────────────────────────────────────────────────────────
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cv-600 to-indigo-600 flex items-center justify-center flex-shrink-0">
            <Compass size={18} className="text-white" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-white">Space</h1>
            <p className="text-xs text-slate-500">Discover students across all universities</p>
          </div>
        </div>

        {/* Vibe / Space Status Banner */}
        <div className="card p-3.5 mb-4 bg-gradient-to-r from-surface-200/90 via-surface-200/50 to-surface-200/90 border-border-subtle relative overflow-hidden">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center flex-shrink-0 text-amber-400">
              <Sparkles size={16} aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">Your Space Vibe</span>
                {!editingStatus && (
                  <button
                    type="button"
                    onClick={() => { setDraftStatus(user?.spaceStatus || ''); setEditingStatus(true); }}
                    className="inline-flex items-center justify-center w-8 h-8 -my-1.5 -mr-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-surface-300/60 transition-colors flex-shrink-0"
                    title="Edit vibe status"
                    aria-label="Edit Space vibe status"
                  >
                    <Edit2 size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
              {editingStatus ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    statusMut.mutate(draftStatus);
                  }}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 mt-2"
                >
                  <input
                    type="text"
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    placeholder="e.g. Looking for Hackathon teammates 🚀"
                    maxLength={120}
                    autoFocus
                    className="input text-xs py-2 sm:py-1.5 px-2.5 w-full min-h-[42px] sm:min-h-0 flex-1"
                  />
                  <div className="flex items-center gap-2 sm:flex-shrink-0">
                    <button
                      type="submit"
                      disabled={statusMut.isPending}
                      className="btn-primary text-xs py-2 sm:py-1.5 px-3 min-h-[40px] sm:min-h-0 flex-1 sm:flex-none flex items-center justify-center gap-1"
                    >
                      {statusMut.isPending ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingStatus(false)}
                      aria-label="Cancel editing vibe"
                      className="btn-ghost text-xs p-2 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 sm:py-1.5 sm:px-2 text-slate-400 hover:text-white flex items-center justify-center"
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-slate-200 line-clamp-2 sm:truncate mt-0.5 break-words">
                  {user?.spaceStatus || <span className="text-slate-500 italic">No vibe set yet — tap edit to share your goal or interest with peers!</span>}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative mb-3">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search by name, email, university, or vibe…"
            aria-label="Search students"
            className="input w-full pl-9 pr-10 py-3 min-h-[46px] text-sm"
          />
          {(isLoading || isFetching) && isFiltering ? (
            <Loader2 size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 animate-spin" aria-hidden="true" />
          ) : query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setDebouncedQ('')
              }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-white"
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {/* Filters: Year pills and Department search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5 sm:pb-0 sm:flex-wrap" role="group" aria-label="Filter by year">
            <span className="text-xs text-slate-500 mr-1 flex-shrink-0">Year:</span>
            {([null, 1, 2, 3, 4] as const).map((yr) => (
              <button
                key={yr ?? 'all'}
                type="button"
                aria-pressed={selectedYear === yr}
                onClick={() => setSelectedYear(yr)}
                className={clsx(
                  'text-xs font-medium px-3 sm:px-2.5 py-2 sm:py-1 min-h-[38px] sm:min-h-0 rounded-full border transition-colors flex-shrink-0',
                  selectedYear === yr
                    ? 'bg-cv-600 border-cv-500 text-white shadow-sm'
                    : 'bg-surface-200 border-border-subtle text-slate-400 hover:text-slate-200 hover:border-border-default'
                )}
              >
                {yr === null ? 'All' : `Year ${yr}`}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-48 flex-shrink-0">
            <BookOpen size={13} className="absolute left-3 sm:left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              value={selectedDept}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedDept(val);
                if (deptDebounceRef.current) clearTimeout(deptDebounceRef.current);
                deptDebounceRef.current = setTimeout(() => setDebouncedDept(val.trim()), 300);
              }}
              placeholder="Filter by dept…"
              aria-label="Filter by department"
              className="input w-full pl-8 pr-9 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 text-xs"
            />
            {selectedDept && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDept('');
                  setDebouncedDept('');
                }}
                aria-label="Clear department filter"
                className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-white"
              >
                <X size={12} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Result count */}
        {isFiltering && !isLoading && data && (
          <p className="text-xs text-slate-500 mb-3 flex items-center gap-1.5">
            <Users size={12} />
            {total === 0 ? 'No students found' : `${total} student${total !== 1 ? 's' : ''} found`}
          </p>
        )}

        {/* Results */}
        {isFiltering ? (
          isLoading ? (
            <div className="space-y-3">
              {[...Array(4)].map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : searchError ? (
            <div className="card p-8 text-center space-y-3">
              <p className="text-sm text-red-400">Failed to search students.</p>
              <button type="button" onClick={() => refetchSearch()} className="btn-secondary btn-sm">
                Retry
              </button>
            </div>
          ) : users.length > 0 ? (
            <div className="space-y-2.5">
              {users.map((u: any) => (
                <UserCard
                  key={u._id}
                  user={u}
                  onMessage={(uid) => chatMutation.mutate(uid)}
                  onViewProfile={(u) => setPreviewUser(u)}
                />
              ))}
            </div>
          ) : (
            <div className="text-center py-16">
              <UserIcon size={32} className="text-slate-600 mx-auto mb-3" />
              <p className="text-sm text-slate-500">
                {debouncedQ
                  ? `No students found matching "${debouncedQ}"`
                  : 'No students found'}
                {selectedYear !== null ? ` in Year ${selectedYear}` : ''}
                {debouncedDept ? ` (${debouncedDept})` : ''}
              </p>
              <p className="text-xs text-slate-600 mt-1">Try a different name, email, university, department, or year</p>
            </div>
          )
        ) : (
          <div className="text-center py-16">
            <Compass size={36} className="text-slate-600 mx-auto mb-3" />
            <p className="text-sm text-slate-400 font-medium">
              {query.trim().length === 1 ? 'Keep typing…' : 'Start discovering'}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {query.trim().length === 1
                ? 'Enter at least 2 characters to search by name, email, university, or vibe'
                : 'Search by name, email, university, vibe, or filter by department & year'}
            </p>
          </div>
        )}

        {/* Errors */}
        {statusMut.isError && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400" role="alert">
            Failed to update Space vibe status. Please try again.
          </div>
        )}
        {chatMutation.isError && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400" role="alert">
            Failed to open chat. Please try again.
          </div>
        )}

        {/* Profile preview modal */}
        {previewUser && (
          <SpaceProfileModal
            user={previewUser}
            onClose={() => setPreviewUser(null)}
            onMessage={(uid) => chatMutation.mutate(uid)}
          />
        )}
      </div>
    </div>
  )
}
