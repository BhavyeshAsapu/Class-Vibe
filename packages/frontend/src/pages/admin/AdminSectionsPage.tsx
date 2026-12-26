import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Tag, Plus, Pencil, Trash2, X, Check, AlertTriangle, UploadCloud, CheckCircle } from 'lucide-react'
import { adminApi } from '@/api'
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
        <div className="flex items-start gap-3 mb-4">
          <AlertTriangle size={18} className="text-red-400 flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-semibold text-white mb-1">{title}</h3>
            <p className="text-sm text-slate-400">{message}</p>
          </div>
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="btn-secondary btn-sm">Cancel</button>
          <button onClick={onConfirm} className="btn-danger btn-sm">Delete</button>
        </div>
      </div>
    </div>
  )
}

export function AdminSectionsPage() {
  const queryClient = useQueryClient()
  const [selectedOrg, setSelectedOrg] = useState('')
  const [newCode, setNewCode] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [editCode, setEditCode] = useState('')
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  // Bulk Import state
  const [showBulk, setShowBulk] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const [bulkSuccess, setBulkSuccess] = useState('')

  const { data: orgsData } = useQuery({
    queryKey: ['admin-orgs'],
    queryFn: () => adminApi.getOrganizations() as any,
  })
  const orgs: any[] = Array.isArray(orgsData) ? orgsData : (orgsData?.organizations ?? [])

  const { data: sectionsData, isLoading } = useQuery({
    queryKey: ['admin-sections', selectedOrg],
    queryFn: () => adminApi.getSections(selectedOrg) as any,
    enabled: !!selectedOrg,
  })
  const sections: any[] = Array.isArray(sectionsData)
    ? sectionsData
    : (sectionsData?.sections ?? [])

  const createMut = useMutation({
    mutationFn: ({ orgId, code }: { orgId: string; code: string }) =>
      adminApi.createSection(orgId, code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-sections'] })
      setNewCode('')
    },
  })

  const bulkMut = useMutation({
    mutationFn: () => adminApi.bulkImportSections(selectedOrg, bulkText.split(/[\n,;]+/)),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['admin-sections'] })
      setBulkText('')
      setShowBulk(false)
      setBulkSuccess(res?.message || 'Sections imported successfully!')
      setTimeout(() => setBulkSuccess(''), 6000)
    },
  })

  const renameMut = useMutation({
    mutationFn: ({ id, code }: { id: string; code: string }) =>
      adminApi.renameSection(id, code),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-sections'] })
      setEditId(null)
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => adminApi.deleteSection(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-sections'] })
      setConfirmDel(null)
    },
  })

  const delSection = sections.find((s: any) => s._id === confirmDel)

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <h1 className="text-lg font-semibold text-white mb-6">Section Management</h1>

      {/* Organization selector */}
      <div className="card p-4 mb-6">
        <label className="block text-sm font-medium text-slate-300 mb-2">
          Select Organization
        </label>
        <select
          className="input w-full"
          value={selectedOrg}
          onChange={(e) => { setSelectedOrg(e.target.value); setNewCode(''); setEditId(null) }}
        >
          <option value="">— Choose an organization —</option>
          {orgs.map((o: any) => (
            <option key={o._id} value={o._id}>{o.name}</option>
          ))}
        </select>
      </div>

      {!selectedOrg ? (
        <div className="card p-10 text-center">
          <Tag size={28} className="text-slate-600 mx-auto mb-2" />
          <p className="text-sm text-slate-500">Select an organization to manage its section codes</p>
        </div>
      ) : (
        <>
          {bulkSuccess && (
            <div className="alert-success mb-4 flex items-center gap-2">
              <CheckCircle size={16} />
              <span>{bulkSuccess}</span>
            </div>
          )}

          {/* Add section & Bulk Import actions */}
          <div className="card p-4 mb-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-300">Add Section Codes</p>
              <button
                onClick={() => setShowBulk(!showBulk)}
                className="btn-secondary btn-xs flex items-center gap-1.5"
              >
                <UploadCloud size={13} />
                <span>{showBulk ? 'Single Mode' : 'Bulk Import'}</span>
              </button>
            </div>

            {showBulk ? (
              <div className="space-y-3 pt-1">
                <textarea
                  className="input w-full font-mono text-xs uppercase min-h-[90px]"
                  placeholder="Paste multiple section codes separated by commas or newlines (e.g. CS-A, CS-B, CS-C, IT-1, IT-2)…"
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value.toUpperCase())}
                />
                <div className="flex justify-between items-center">
                  <span className="text-2xs text-slate-500">
                    Separate codes by comma or newline. Duplicates are automatically skipped.
                  </span>
                  <button
                    className="btn-primary btn-sm flex items-center gap-1.5"
                    disabled={!bulkText.trim() || bulkMut.isPending}
                    onClick={() => bulkMut.mutate()}
                  >
                    <UploadCloud size={14} /> Import All
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  className="input flex-1 uppercase"
                  placeholder="e.g. C101, C102…"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && newCode.trim() && selectedOrg &&
                    createMut.mutate({ orgId: selectedOrg, code: newCode.trim() })
                  }
                />
                <button
                  className="btn-primary btn-sm flex items-center gap-1"
                  disabled={!newCode.trim() || createMut.isPending}
                  onClick={() => createMut.mutate({ orgId: selectedOrg, code: newCode.trim() })}
                >
                  <Plus size={14} /> Add
                </button>
              </div>
            )}
          </div>

          {/* Sections list */}
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 rounded-xl" />)}
            </div>
          ) : !sections.length ? (
            <div className="card p-10 text-center">
              <Tag size={28} className="text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-500">No section codes yet</p>
            </div>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-subtle bg-surface-200">
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-500">Section Code</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-slate-500">Actions</th>
                    </tr>
                  </thead>
                <tbody className="divide-y divide-border-subtle">
                  {sections.map((sec: any) => {
                    const isEditing = editId === sec._id
                    return (
                      <tr key={sec._id} className="hover:bg-surface-200 transition-colors">
                        <td className="px-4 py-3">
                          {isEditing ? (
                            <input
                              className="input text-sm py-1 px-2 uppercase w-40"
                              value={editCode}
                              onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && editCode.trim())
                                  renameMut.mutate({ id: sec._id, code: editCode.trim() })
                                if (e.key === 'Escape') setEditId(null)
                              }}
                              autoFocus
                            />
                          ) : (
                            <span className="font-mono font-medium text-slate-200">{sec.code}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            {isEditing ? (
                              <>
                                <button
                                  onClick={() => editCode.trim() && renameMut.mutate({ id: sec._id, code: editCode.trim() })}
                                  disabled={!editCode.trim() || renameMut.isPending}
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
                                  onClick={() => { setEditId(sec._id); setEditCode(sec.code) }}
                                  className="btn-secondary btn-xs"
                                  title="Rename"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  onClick={() => setConfirmDel(sec._id)}
                                  className="btn-danger btn-xs"
                                  title="Delete"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!confirmDel}
        title="Delete Section Code"
        message={`Deleting "${delSection?.code}" will remove it from all timetables and delete the associated class groups and their messages. This cannot be undone.`}
        onConfirm={() => confirmDel && deleteMut.mutate(confirmDel)}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  )
}

