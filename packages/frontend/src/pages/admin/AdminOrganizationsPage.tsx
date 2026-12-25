import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Building2, Plus, Pencil, Trash2, X, Check } from 'lucide-react'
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

  const { data, isLoading } = useQuery({
    queryKey: ['admin-orgs-detail'],
    queryFn: () => adminApi.getOrganizations() as any,
  })

  const orgs: any[] = Array.isArray(data)
    ? data
    : (data?.organizations ?? [])

  const createMut = useMutation({
    mutationFn: (name: string) => adminApi.createOrganization(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orgs-detail'] })
      setNewName('')
    },
  })

  const renameMut = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      adminApi.renameOrganization(id, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orgs-detail'] })
      setEditId(null)
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminApi.deleteOrganization(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-orgs-detail'] })
      setConfirmDel(null)
    },
  })

  const adminOrgId =
    typeof adminUser?.organization === 'object'
      ? (adminUser.organization as any)?._id
      : adminUser?.organization ?? adminUser?.organizationId

  const delOrg = orgs.find((o: any) => o._id === confirmDel)

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <h1 className="text-lg font-semibold text-white mb-6">Organization Management</h1>

      {/* Create new org */}
      <div className="card p-4 mb-6">
        <p className="text-sm font-medium text-slate-300 mb-3">Create Organization</p>
        <div className="flex gap-2">
          <input
            className="input flex-1"
            placeholder="Organization name…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && newName.trim() && createMut.mutate(newName.trim())}
          />
          <button
            className="btn-primary btn-sm flex items-center gap-1"
            disabled={!newName.trim() || createMut.isPending}
            onClick={() => createMut.mutate(newName.trim())}
          >
            <Plus size={14} /> Create
          </button>
        </div>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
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
                        onClick={() => editName.trim() && renameMut.mutate({ id: org._id, name: editName.trim() })}
                        disabled={!editName.trim() || renameMut.isPending}
                        className="btn-primary btn-xs"
                      >
                        <Check size={12} />
                      </button>
                      <button onClick={() => setEditId(null)} className="btn-secondary btn-xs">
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => { setEditId(org._id); setEditName(org.name) }}
                        className="btn-secondary btn-xs"
                        title="Rename"
                      >
                        <Pencil size={12} />
                      </button>
                      {!isAdminOrg && (
                        <button
                          onClick={() => setConfirmDel(org._id)}
                          className="btn-danger btn-xs"
                          title="Delete"
                        >
                          <Trash2 size={12} />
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

