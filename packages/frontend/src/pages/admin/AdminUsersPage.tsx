import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, Shield, Trash2, UserCheck, UserX, Filter, AlertCircle } from 'lucide-react'
import { adminApi } from '@/api'
import { useAuthStore } from '@/store'
import { Skeleton } from '@/components/ui/Skeleton'

const YEAR_LABELS: Record<number, string> = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' }

function ConfirmDialog({
  open, title, message, onConfirm, onCancel, danger,
}: {
  open: boolean; title: string; message: string
  onConfirm(): void; onCancel(): void; danger?: boolean
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="card p-6 w-full max-w-sm mx-4">
        <h3 className="text-base font-semibold text-white mb-2">{title}</h3>
        <p className="text-sm text-slate-400 mb-5">{message}</p>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="btn-secondary btn-sm">Cancel</button>
          <button onClick={onConfirm} className={`btn-sm ${danger ? 'btn-danger' : 'btn-primary'}`}>
            Confirm
          </button>
        </div>
      </div>
    </div>
  )
}

export function AdminUsersPage() {
  const { user: adminUser } = useAuthStore()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [orgFilter, setOrgFilter] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (searchTimerRef.current) clearTimeout(searchTimerRef.current) }, [])

  const { data: orgs } = useQuery({
    queryKey: ['admin-orgs'],
    queryFn: () => adminApi.getOrganizations() as any,
  })

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-users', debouncedSearch, orgFilter],
    queryFn: () => adminApi.getUsers({ search: debouncedSearch, orgId: orgFilter || undefined }) as any,
    placeholderData: (prev: any) => prev,
  })

  const users: any[] = Array.isArray(data) ? data : (data?.users || [])
  const orgsList: any[] = Array.isArray(orgs) ? orgs : (orgs?.organizations || [])

  const blockMut = useMutation({
    mutationFn: (userId: string) => adminApi.blockUser(userId),
    onSuccess: () => {
      setActionError('')
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
    },
    onError: (err: any) => setActionError(err?.response?.data?.error?.message || 'Failed to block user'),
  })

  const unblockMut = useMutation({
    mutationFn: (userId: string) => adminApi.unblockUser(userId),
    onSuccess: () => {
      setActionError('')
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
    },
    onError: (err: any) => setActionError(err?.response?.data?.error?.message || 'Failed to unblock user'),
  })

  const deleteMut = useMutation({
    mutationFn: (userId: string) => adminApi.deleteUser(userId),
    onSuccess: () => {
      setActionError('')
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
      setConfirmDelete(null)
    },
    onError: (err: any) => {
      setConfirmDelete(null)
      setActionError(err?.response?.data?.error?.message || 'Failed to delete user')
    },
  })

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      ACTIVE: 'badge-success', SUSPENDED: 'badge-danger', BLOCKED: 'badge-danger',
    }
    return <span className={`badge ${map[status] ?? 'badge-muted'}`}>{status}</span>
  }

  const orgName = (u: any) => {
    if (typeof u.organization === 'object' && u.organization?.name) return u.organization.name
    if (typeof u.organizationId === 'object' && u.organizationId?.name) return u.organizationId.name
    const rawId = u.organizationId?._id ?? u.organizationId ?? u.organization
    const found = orgsList.find((o: any) => o._id === rawId || o.id === rawId)
    return found?.name ?? '—'
  }

  const myAdminId = adminUser?.id || adminUser?._id

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <h1 className="text-lg font-semibold text-white mb-5 sm:mb-6">User Management</h1>

      {actionError && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <AlertCircle size={16} className="flex-shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search users by name or email"
            className="input pl-9 w-full"
            placeholder="Search by name or email…"
            value={search}
            onChange={(e) => {
              const val = e.target.value
              setSearch(val)
              if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
              searchTimerRef.current = setTimeout(() => setDebouncedSearch(val.trim()), 300)
            }}
          />
        </div>
        <div className="relative w-full sm:w-auto sm:min-w-44">
          <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
          <select
            aria-label="Filter users by organization"
            className="input pl-9 pr-4 w-full"
            value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}
          >
            <option value="">All Organizations</option>
            {orgsList.map((o: any) => (
              <option key={o._id} value={o._id}>{o.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card overflow-hidden">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
          </div>
        ) : isError ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-red-400">Failed to load users.</p>
            <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
          </div>
        ) : !users.length ? (
          <div className="p-10 text-center text-sm text-slate-500">No users found</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-200">
                  {['Name', 'Email', 'Organization', 'Year', 'Role', 'Status', 'Actions'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium text-slate-500">{h}</th>
                  ))}
                </tr>
              </thead>
            <tbody className="divide-y divide-border-subtle">
              {users.map((u: any) => {
                const isAdmin = u.role === 'ADMIN'
                const isSelf = u._id === myAdminId || u.id === myAdminId
                const blocked = u.accountStatus === 'SUSPENDED' || u.accountStatus === 'BLOCKED'
                return (
                  <tr key={u._id || u.id} className="hover:bg-surface-200 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-200 whitespace-nowrap">
                      {u.fullName}
                    </td>
                    <td className="px-4 py-3 text-slate-400">{u.email}</td>
                    <td className="px-4 py-3 text-slate-400">{orgName(u)}</td>
                    <td className="px-4 py-3 text-slate-400">
                      {u.year ? `${YEAR_LABELS[u.year] ?? u.year} Year` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin
                        ? <span className="badge badge-warning"><Shield size={10} className="mr-1" />Admin</span>
                        : <span className="badge badge-muted">Student</span>}
                    </td>
                    <td className="px-4 py-3">{statusBadge(u.accountStatus)}</td>
                    <td className="px-4 py-3">
                      {!isAdmin && !isSelf && (
                        <div className="flex items-center gap-2">
                          {blocked ? (
                            <button
                              onClick={() => unblockMut.mutate(u._id || u.id)}
                              disabled={unblockMut.isPending}
                              className="btn-secondary btn-xs flex items-center gap-1"
                              title="Unblock"
                            >
                              <UserCheck size={12} /> Unblock
                            </button>
                          ) : (
                            <button
                              onClick={() => blockMut.mutate(u._id || u.id)}
                              disabled={blockMut.isPending}
                              className="btn-secondary btn-xs flex items-center gap-1"
                              title="Block"
                            >
                              <UserX size={12} /> Block
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(u._id || u.id)}
                            className="btn-danger btn-xs"
                            aria-label={`Delete ${u.fullName}`}
                            title="Delete"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      {(isAdmin || isSelf) && (
                        <span className="text-xs text-slate-600">Protected</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Delete Account"
        message="This will permanently delete the user account and all their data. This action cannot be undone."
        danger
        onConfirm={() => confirmDelete && deleteMut.mutate(confirmDelete)}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
