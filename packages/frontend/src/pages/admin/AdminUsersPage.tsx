import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, Shield, Trash2, UserCheck, UserX, Filter } from 'lucide-react'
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
  const [orgFilter, setOrgFilter] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const { data: orgs } = useQuery({
    queryKey: ['admin-orgs'],
    queryFn: () => adminApi.getOrganizations() as any,
  })

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', search, orgFilter],
    queryFn: () => adminApi.getUsers({ search, orgId: orgFilter || undefined }) as any,
    placeholderData: (prev: any) => prev,
  })

  const users: any[] = Array.isArray(data) ? data : (data?.users || [])
  const orgsList: any[] = Array.isArray(orgs) ? orgs : (orgs?.organizations || [])

  const blockMut = useMutation({
    mutationFn: (userId: string) => adminApi.blockUser(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  })

  const unblockMut = useMutation({
    mutationFn: (userId: string) => adminApi.unblockUser(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  })

  const deleteMut = useMutation({
    mutationFn: (userId: string) => adminApi.deleteUser(userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      setConfirmDelete(null)
    },
  })

  const statusBadge = (status: string) => {
    const map: Record<string, string> = {
      ACTIVE: 'badge-success', SUSPENDED: 'badge-danger', BLOCKED: 'badge-danger',
    }
    return <span className={`badge ${map[status] ?? 'badge-muted'}`}>{status}</span>
  }

  const orgName = (u: any) => {
    if (typeof u.organization === 'object') return u.organization?.name ?? '—'
    const found = orgsList.find((o: any) => o._id === u.organization || o._id === u.organizationId)
    return found?.name ?? '—'
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <h1 className="text-lg font-semibold text-white mb-6">User Management</h1>

      {/* Filters */}
      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="search" className="input pl-9 w-full"
            placeholder="Search by name or email…"
            value={search} onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="relative min-w-40">
          <Filter size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <select
            className="input pl-9 pr-4 w-full appearance-none"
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
                const isSelf = u._id === adminUser?._id || u.id === adminUser?._id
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
                            onClick={() => setConfirmDelete(u._id || u.id)}
                            className="btn-danger btn-xs"
                            title="Delete"
                          >
                            <Trash2 size={12} />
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
