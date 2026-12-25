import { useState, useCallback, useRef } from 'react'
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
    <div className="card p-4 animate-pulse">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-full bg-surface-300 flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 bg-surface-300 rounded w-32" />
          <div className="h-3 bg-surface-300 rounded w-48" />
          <div className="flex gap-2 mt-2">
            <div className="h-5 bg-surface-300 rounded-full w-20" />
            <div className="h-5 bg-surface-300 rounded-full w-14" />
          </div>
        </div>
        <div className="h-8 bg-surface-300 rounded-lg w-20" />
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
    <div className="card p-4 flex items-start gap-3 hover:border-border-default transition-all group">
      <div onClick={() => onViewProfile(user)} className="cursor-pointer">
        <Avatar name={user.fullName} imageUrl={user.profileImageUrl} isOnline={user.isOnline} />
      </div>
      <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onViewProfile(user)}>
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-slate-100 group-hover:text-cv-300 transition-colors truncate">
            {user.fullName}
          </p>
          {user.helpKarma > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-0.5 font-medium">
              <Star size={9} className="fill-amber-400" /> {user.helpKarma}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 truncate">{user.email}</p>

        {user.spaceStatus && (
          <p className="text-xs text-amber-300/90 font-medium mt-1 truncate flex items-center gap-1">
            <Sparkles size={11} className="text-amber-400 flex-shrink-0" />
            <span>{user.spaceStatus}</span>
          </p>
        )}

        <div className="flex flex-wrap gap-1.5 mt-2">
          {org?.name && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-surface-300 rounded-full px-2 py-0.5">
              <Building2 size={10} />
              {org.shortName || org.name}
            </span>
          )}
          {year && (
            <span className="inline-flex items-center gap-1 text-[11px] text-cv-400 bg-cv-900/40 rounded-full px-2 py-0.5">
              <GraduationCap size={10} />
              Year {year}
            </span>
          )}
          {user.department && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-surface-300 rounded-full px-2 py-0.5">
              <BookOpen size={10} />
              {user.department}
            </span>
          )}
        </div>
      </div>
      <button
        onClick={() => onMessage(user._id)}
        className="flex items-center gap-1.5 text-xs font-medium text-cv-400 hover:text-cv-300 bg-cv-900/40 hover:bg-cv-900/60 border border-cv-700/40 hover:border-cv-600/60 px-3 py-1.5 rounded-lg transition-all flex-shrink-0"
      >
        <MessageCircle size={13} />
        Message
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="card w-full max-w-sm overflow-hidden p-6 relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors"
        >
          <X size={18} />
        </button>

        <div className="flex flex-col items-center text-center">
          <Avatar name={user.fullName} imageUrl={user.profileImageUrl} isOnline={user.isOnline} />
          <h3 className="text-base font-bold text-white mt-3">{user.fullName}</h3>
          <p className="text-xs text-cv-400 mt-0.5">{user.email}</p>

          {user.spaceStatus && (
            <div className="mt-2.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-center gap-1.5 font-medium max-w-full">
              <Sparkles size={12} className="text-amber-400 flex-shrink-0" />
              <span className="truncate">{user.spaceStatus}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5 justify-center mt-3">
            {org?.name && (
              <span className="badge badge-default text-xs flex items-center gap-1">
                <Building2 size={11} /> {org.shortName || org.name}
              </span>
            )}
            {year && (
              <span className="badge badge-primary text-xs flex items-center gap-1">
                <GraduationCap size={11} /> Year {year}
              </span>
            )}
            {user.department && (
              <span className="badge badge-default text-xs flex items-center gap-1">
                <BookOpen size={11} /> {user.department}
              </span>
            )}
            {user.helpKarma > 0 && (
              <span className="badge badge-warning text-xs flex items-center gap-1">
                <Star size={11} className="fill-amber-400" /> {user.helpKarma} Karma
              </span>
            )}
          </div>

          {user.bio && (
            <p className="text-xs text-slate-300 mt-4 px-3 py-2 bg-surface-200/50 rounded-lg w-full text-left italic">
              "{user.bio}"
            </p>
          )}

          <button
            onClick={() => { onClose(); onMessage(user._id); }}
            className="btn-primary w-full mt-5 py-2.5 flex items-center justify-center gap-2 text-sm shadow-sm"
          >
            <MessageCircle size={15} />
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

  const { data: accessData } = useQuery<any>({
    queryKey: ['space-my-access'],
    queryFn: () => spaceApi.getMyAccess(),
    refetchOnWindowFocus: true,
    staleTime: 10_000,
  })

  const hasAccess = accessData ? Boolean(accessData.hasAccess) : Boolean((user as any)?.hasSpaceAccess)
  const isGlobalDisabled = accessData ? accessData.globalEnabled === false : false
  const isBlocked = accessData ? Boolean(accessData.isSpaceBlocked) : Boolean((user as any)?.isSpaceBlocked)

  const isFiltering = debouncedQ.length >= 2 || selectedYear !== null || debouncedDept.length >= 2

  // Handle search input with debounce
  const handleSearch = useCallback((val: string) => {
    setQuery(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedQ(val.trim()), 300)
  }, [])

  // Search results
  const { data: rawData, isLoading, isFetching } = useQuery<any>({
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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      navigate('/personal-chats')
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
          <h2 className="text-lg font-semibold text-white mb-2">
            {isGlobalDisabled
              ? 'Space is Disabled'
              : isBlocked
                ? 'Space Access Blocked'
                : 'Space is Restricted'}
          </h2>
          <p className="text-sm text-slate-500">
            {isGlobalDisabled
              ? 'The administrator has temporarily disabled Space for all universities. Please check back later.'
              : isBlocked
                ? 'Your access to Space has been blocked by an administrator.'
                : 'Space lets you discover and connect with students across all universities. Ask your administrator for help.'}
          </p>
        </div>
      </div>
    )
  }

  // ── Main UI ────────────────────────────────────────────────────────────────
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cv-600 to-indigo-600 flex items-center justify-center">
            <Compass size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">Space</h1>
            <p className="text-xs text-slate-500">Discover students across all universities</p>
          </div>
        </div>

        {/* Vibe / Space Status Banner */}
        <div className="card p-3.5 mb-4 bg-gradient-to-r from-surface-200/90 via-surface-200/50 to-surface-200/90 border-border-subtle relative overflow-hidden">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center flex-shrink-0 text-amber-400">
              <Sparkles size={16} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">Your Space Vibe</span>
                {!editingStatus && (
                  <button
                    onClick={() => { setDraftStatus(user?.spaceStatus || ''); setEditingStatus(true); }}
                    className="text-slate-400 hover:text-white transition-colors"
                    title="Edit vibe status"
                  >
                    <Edit2 size={12} />
                  </button>
                )}
              </div>
              {editingStatus ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    statusMut.mutate(draftStatus);
                  }}
                  className="flex items-center gap-2 mt-1.5"
                >
                  <input
                    type="text"
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    placeholder="e.g. Looking for Hackathon teammates 🚀 or Prep for GRE 📚"
                    maxLength={100}
                    autoFocus
                    className="input text-xs py-1.5 px-2.5 flex-1"
                  />
                  <button
                    type="submit"
                    disabled={statusMut.isPending}
                    className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1"
                  >
                    {statusMut.isPending ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingStatus(false)}
                    className="btn-ghost text-xs py-1.5 px-2 text-slate-400 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                </form>
              ) : (
                <p className="text-xs text-slate-200 truncate mt-0.5">
                  {user?.spaceStatus || <span className="text-slate-500 italic">No vibe set yet — click edit to share your goal or interest with peers!</span>}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative mb-3">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search by name, email, university, or vibe…"
            className="input w-full pl-9 py-3 text-sm"
            autoFocus
          />
          {(isLoading || isFetching) && isFiltering && (
            <Loader2 size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 animate-spin" />
          )}
        </div>

        {/* Filters: Year pills and Department search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-500 mr-1">Year:</span>
            {([null, 1, 2, 3, 4] as const).map((yr) => (
              <button
                key={yr ?? 'all'}
                onClick={() => setSelectedYear(yr)}
                className={clsx(
                  'text-xs font-medium px-2.5 py-1 rounded-full border transition-all',
                  selectedYear === yr
                    ? 'bg-cv-600 border-cv-500 text-white shadow-sm'
                    : 'bg-surface-200 border-border-subtle text-slate-400 hover:text-slate-200 hover:border-border-default'
                )}
              >
                {yr === null ? 'All' : `Year ${yr}`}
              </button>
            ))}
          </div>

          <div className="relative sm:w-48">
            <BookOpen size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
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
              className="input w-full pl-8 pr-6 py-1 text-xs"
            />
            {selectedDept && (
              <button
                onClick={() => {
                  setSelectedDept('');
                  setDebouncedDept('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
              >
                <X size={12} />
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
            <p className="text-sm text-slate-400 font-medium">Start discovering</p>
            <p className="text-xs text-slate-600 mt-1">Search by name, email, university, vibe, or filter by department & year</p>
          </div>
        )}

        {/* Chat error */}
        {chatMutation.isError && (
          <div className="mt-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-xs text-red-400">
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
