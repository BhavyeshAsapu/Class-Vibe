import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Compass, Users, Building2, User as UserIcon,
  Search, CheckCircle, Loader2, RefreshCw,
  ShieldCheck, ShieldOff, Sparkles,
} from 'lucide-react'
import { adminApi } from '@/api'
import { clsx } from 'clsx'

export function AdminSpacePage() {
  const queryClient = useQueryClient()

  // Org grant
  const [selectedOrgId, setSelectedOrgId] = useState('')

  // Student search
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const searchTimer = { current: null as ReturnType<typeof setTimeout> | null }

  const handleSearchInput = (val: string) => {
    setSearchQuery(val)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => setDebouncedSearch(val.trim()), 300)
  }

  // Toast state
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 3500)
  }

  // ── Queries ─────────────────────────────────────────────────────────────────
  const { data: statsData, refetch: refetchStats } = useQuery({
    queryKey: ['admin-space-stats'],
    queryFn: () => adminApi.getSpaceStats() as any,
  })
  const stats = statsData as { totalWithAccess: number; totalStudents: number } | undefined

  const { data: orgsData } = useQuery({
    queryKey: ['admin-organizations-list'],
    queryFn: () => adminApi.getOrganizations() as any,
  })
  const orgs: any[] = Array.isArray(orgsData) ? orgsData : (orgsData?.organizations ?? [])

  const { data: searchResults, isFetching: isSearching } = useQuery({
    queryKey: ['admin-space-search', debouncedSearch],
    queryFn: () => adminApi.searchStudents(debouncedSearch) as any,
    enabled: debouncedSearch.length >= 2,
    staleTime: 10_000,
  })
  const students: any[] = Array.isArray(searchResults) ? searchResults : []

  // ── Mutations ────────────────────────────────────────────────────────────────
  const afterMutate = (msg: string) => {
    queryClient.invalidateQueries({ queryKey: ['admin-space-stats'] })
    queryClient.invalidateQueries({ queryKey: ['admin-space-search'] })
    showToast(msg)
  }

  const grantAllMutation = useMutation({
    mutationFn: () => adminApi.grantSpaceAll() as any,
    onSuccess: (data: any) => afterMutate(`Space granted to ${data?.updated ?? 'all'} students`),
    onError: () => showToast('Failed to grant space access', false),
  })

  const grantOrgMutation = useMutation({
    mutationFn: (orgId: string) => adminApi.grantSpaceOrg(orgId) as any,
    onSuccess: (data: any) => afterMutate(`Space granted to ${data?.updated ?? 0} students in this organization`),
    onError: () => showToast('Failed to grant org access', false),
  })

  const grantUserMutation = useMutation({
    mutationFn: (userId: string) => adminApi.grantSpaceUser(userId) as any,
    onSuccess: () => afterMutate('Space access granted'),
    onError: () => showToast('Failed to grant access', false),
  })

  const revokeUserMutation = useMutation({
    mutationFn: (userId: string) => adminApi.revokeSpaceUser(userId) as any,
    onSuccess: () => afterMutate('Space access revoked'),
    onError: () => showToast('Failed to revoke access', false),
  })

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
            <p className="text-xs text-slate-500">Manage which students can access the global discovery feature</p>
          </div>
        </div>

        {/* Toast */}
        {toast && (
          <div className={clsx(
            'flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium mb-5 border',
            toast.ok
              ? 'bg-green-500/10 border-green-500/20 text-green-400'
              : 'bg-red-500/10 border-red-500/20 text-red-400'
          )}>
            {toast.ok ? <CheckCircle size={15} /> : null}
            {toast.msg}
          </div>
        )}

        {/* Stats */}
        <div className="card p-5 mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 mb-1">Students with Space access</p>
            {stats ? (
              <p className="text-2xl font-bold text-white">
                {stats.totalWithAccess}
                <span className="text-base font-normal text-slate-500 ml-1">/ {stats.totalStudents}</span>
              </p>
            ) : (
              <div className="h-7 w-24 bg-surface-300 rounded animate-pulse" />
            )}
          </div>
          <button
            onClick={() => refetchStats()}
            className="btn-icon text-slate-500 hover:text-slate-300"
            title="Refresh stats"
          >
            <RefreshCw size={16} />
          </button>
        </div>

        {/* Grant to All */}
        <div className="card p-5 mb-4">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center flex-shrink-0">
              <Sparkles size={15} className="text-indigo-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Grant to All Students</h2>
              <p className="text-xs text-slate-500 mt-0.5">Give every student across all universities access to Space</p>
            </div>
          </div>
          <button
            onClick={() => grantAllMutation.mutate()}
            disabled={grantAllMutation.isPending}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {grantAllMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Users size={14} />}
            Grant Space to All Students
          </button>
        </div>

        {/* Grant by Organization */}
        <div className="card p-5 mb-4">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-cv-500/10 border border-cv-500/20 flex items-center justify-center flex-shrink-0">
              <Building2 size={15} className="text-cv-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Grant by Organization</h2>
              <p className="text-xs text-slate-500 mt-0.5">Grant Space access to all students in a specific university</p>
            </div>
          </div>
          <div className="flex gap-2">
            <select
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
              className="input flex-1 text-sm"
            >
              <option value="">Select organization…</option>
              {orgs.map((org: any) => (
                <option key={org._id} value={org._id}>{org.name}</option>
              ))}
            </select>
            <button
              onClick={() => selectedOrgId && grantOrgMutation.mutate(selectedOrgId)}
              disabled={!selectedOrgId || grantOrgMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cv-600 hover:bg-cv-500 text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              {grantOrgMutation.isPending ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
              Grant
            </button>
          </div>
        </div>

        {/* Specific Student */}
        <div className="card p-5">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center flex-shrink-0">
              <UserIcon size={15} className="text-amber-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Specific Student</h2>
              <p className="text-xs text-slate-500 mt-0.5">Search a student by name or email and manage their access</p>
            </div>
          </div>
          <div className="relative mb-3">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchInput(e.target.value)}
              placeholder="Search by name or email…"
              className="input w-full pl-9 text-sm"
            />
            {isSearching && (
              <Loader2 size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 animate-spin" />
            )}
          </div>

          {debouncedSearch.length >= 2 && (
            <div className="space-y-2">
              {students.length === 0 && !isSearching && (
                <p className="text-xs text-slate-500 text-center py-4">No students found</p>
              )}
              {students.map((s: any) => (
                <div key={s._id} className="flex items-center gap-3 py-2.5 px-3 bg-surface-200 rounded-lg">
                  <div className="w-8 h-8 rounded-full bg-cv-700 flex items-center justify-center text-xs font-semibold text-white flex-shrink-0">
                    {s.fullName?.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-200 truncate">{s.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">{s.email}</p>
                  </div>
                  {/* Space badge */}
                  <span className={clsx(
                    'text-[11px] font-medium px-2 py-0.5 rounded-full border',
                    s.hasSpaceAccess
                      ? 'text-green-400 bg-green-400/10 border-green-400/20'
                      : 'text-slate-500 bg-surface-300 border-border-subtle'
                  )}>
                    {s.hasSpaceAccess ? 'Access' : 'No access'}
                  </span>
                  {/* Grant / Revoke */}
                  {s.hasSpaceAccess ? (
                    <button
                      onClick={() => revokeUserMutation.mutate(s._id)}
                      disabled={revokeUserMutation.isPending}
                      className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300 bg-red-500/10 hover:bg-red-500/15 border border-red-500/20 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-60"
                    >
                      <ShieldOff size={12} />
                      Revoke
                    </button>
                  ) : (
                    <button
                      onClick={() => grantUserMutation.mutate(s._id)}
                      disabled={grantUserMutation.isPending}
                      className="flex items-center gap-1 text-xs text-cv-400 hover:text-cv-300 bg-cv-900/40 hover:bg-cv-900/60 border border-cv-700/40 px-2.5 py-1 rounded-lg transition-colors disabled:opacity-60"
                    >
                      <ShieldCheck size={12} />
                      Grant
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
