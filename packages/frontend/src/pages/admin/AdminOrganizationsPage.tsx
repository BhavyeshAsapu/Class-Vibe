import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Building2, Plus, Pencil, Trash2, X, Check, AlertCircle } from 'lucide-react'
import { adminApi } from '@/api'
import { useAuthStore } from '@/store'
import { Skeleton } from '@/components/ui/Skeleton'

function ConfirmDialog({
  open, title, message, onConfirm, onCancel,
}: {
  open: boolean; title: string; message: string
  onConfirm(): void; onCancel(): void
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="card p-6 w-full max-w-sm mx-4">
        <h3 className="text-base font-semibold text-white mb-2">{title}</h3>
        <p className="text-sm text-slate-400 mb-5">{message}</p>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="btn-secondary btn-sm">Cancel</button>
          <button onClick={onConfirm} className="btn-danger btn-sm">Delete</button>
        </div>
      </div>
    </div>
  )
}

export function AdminOrganizationsPage() {
  const { user: adminUser } = useAuthStore()
  const queryClient = useQueryClient()
  const [newName, setNewName]   = useState('')
  const [editId, setEditId]     = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-orgs'],
    queryFn: () => adminApi.getOrganizations() as any,
  })

  const orgs: any[] = Array.isArray(data)
    ? data
    : (data?.organizations ?? [])

  const createMut = useMutation({
    mutationFn: (name: string) => adminApi.createOrganization(name),
    onSuccess: () => {
      setActionError('')
      queryClient.invalidateQueries({ queryKey: ['admin-orgs'] })
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
      setNewName('')
    },
    onError: (err: any) => setActionError(err?.response?.data?.error?.message || 'Failed to create organization'),
  })

  const renameMut = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      adminApi.renameOrganization(id, name),
    onSuccess: () => {
      setActionError('')
      queryClient.invalidateQueries({ queryKey: ['admin-orgs'] })
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
      setEditId(null)
    },
    onError: (err: any) => setActionError(err?.response?.data?.error?.message || 'Failed to rename organization'),
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminApi.deleteOrganization(id),
    onSuccess: () => {
      setActionError('')
      queryClient.invalidateQueries({ queryKey: ['admin-orgs'] })
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] })
      setConfirmDel(null)
    },
    onError: (err: any) => {
      setConfirmDel(null)
      setActionError(err?.response?.data?.error?.message || 'Failed to delete organization')
    },
  })

  const adminOrgId =
    typeof adminUser?.organization === 'object'
      ? (adminUser.organization as any)?._id
      : adminUser?.organization ?? adminUser?.organizationId

  const delOrg = orgs.find((o: any) => o._id === confirmDel)

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <h1 className="text-lg font-semibold text-white mb-5 sm:mb-6">Organization Management</h1>

      {actionError && (
        <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <AlertCircle size={16} className="flex-shrink-0" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Create new org */}
      <div className="card p-4 mb-5 sm:mb-6">
        <p className="text-sm font-medium text-slate-300 mb-3">Create Organization</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            aria-label="Organization name"
            className="input flex-1"
            placeholder="Organization name…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && newName.trim() && createMut.mutate(newName.trim())}
          />
          <button
            type="button"
            className="btn-primary btn-sm min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1"
            disabled={!newName.trim() || createMut.isPending}
            onClick={() => createMut.mutate(newName.trim())}
          >
            <Plus size={14} aria-hidden="true" /> Create
          </button>
        </div>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
        </div>
      ) : isError ? (
        <div className="card p-8 text-center space-y-3">
          <p className="text-sm text-red-400">Failed to load organizations.</p>
          <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">Retry</button>
        </div>
      ) : !orgs.length ? (
        <div className="card p-10 text-center">
          <Building2 size={28} className="text-slate-600 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No organizations yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {orgs.map((org: any) => {
            const isAdminOrg = org._id === adminOrgId
            const isEditing  = editId === org._id
            return (
              <div key={org._id} className="card p-4 flex items-center gap-3">
                <Building2 size={16} className="text-cv-400 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  {isEditing ? (
                    <input
                      className="input text-sm py-1 px-2 w-full"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && editName.trim())
                          renameMut.mutate({ id: org._id, name: editName.trim() })
                        if (e.key === 'Escape') setEditId(null)
                      }}
                      autoFocus
                    />
                  ) : (
                    <div>
                      <span className="text-sm font-medium text-slate-200">{org.name}</span>
                      {isAdminOrg && (
                        <span className="ml-2 badge badge-warning text-xs">Your org</span>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-slate-500 mt-0.5">
                    {org.memberCount ?? 0} member{(org.memberCount ?? 0) !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        onClick={() => editName.trim() && renameMut.mutate({ id: org._id, name: editName.trim() })}
                        disabled={!editName.trim() || renameMut.isPending}
                        className="btn-primary btn-xs"
                        aria-label="Save organization name"
                      >
                        <Check size={12} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => setEditId(null)} className="btn-secondary btn-xs" aria-label="Cancel rename">
                        <X size={12} aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => { setEditId(org._id); setEditName(org.name) }}
                        className="btn-secondary btn-xs"
                        aria-label={`Rename ${org.name}`}
                        title="Rename"
                      >
                        <Pencil size={12} aria-hidden="true" />
                      </button>
                      {!isAdminOrg && (
                        <button
                          type="button"
                          onClick={() => setConfirmDel(org._id)}
                          className="btn-danger btn-xs"
                          aria-label={`Delete ${org.name}`}
                          title="Delete"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDel}
        title="Delete Organization"
        message={`This will permanently delete "${delOrg?.name}" and ALL student accounts, timetables, class groups, and data inside it. This cannot be undone.`}
        onConfirm={() => confirmDel && deleteMut.mutate(confirmDel)}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

