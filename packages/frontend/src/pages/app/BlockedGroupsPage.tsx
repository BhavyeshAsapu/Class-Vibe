import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Users, ShieldCheck, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { usersApi } from '@/api'
import { Skeleton } from '@/components/ui/Skeleton'

export function BlockedGroupsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [unblockingId, setUnblockingId] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => () => clearTimer(), [])

  const {
    data: blockedGroupsData,
    isLoading,
    isError,
    refetch,
  } = useQuery<any[]>({
    queryKey: ['blocked-groups'],
    queryFn: () => usersApi.getBlockedGroups() as any,
  })
  const blockedGroups = Array.isArray(blockedGroupsData) ? blockedGroupsData : []

  const unblockMutation = useMutation({
    mutationFn: (chatId: string) => usersApi.unblockGroup(chatId),
    onMutate: (chatId) => setUnblockingId(chatId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['blocked-groups'] })
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      setSuccess('Group unblocked. It is back in your Personal Chats.')
      setError('')
      clearTimer()
      timerRef.current = setTimeout(() => setSuccess(''), 3500)
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error?.message || 'Failed to unblock group')
      clearTimer()
      timerRef.current = setTimeout(() => setError(''), 4000)
    },
    onSettled: () => setUnblockingId(null),
  })

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        <div className="flex items-center gap-2 mb-5 sm:mb-6">
          <button
            type="button"
            onClick={() => navigate('/settings')}
            aria-label="Back to Settings"
            className="inline-flex items-center justify-center w-10 h-10 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <Ban size={20} className="text-red-400 flex-shrink-0" aria-hidden="true" />
          <h1 className="text-lg sm:text-xl font-semibold text-white">Blocked Groups</h1>
          {blockedGroups.length > 0 && (
            <span className="badge badge-danger text-xs">{blockedGroups.length}</span>
          )}
        </div>

        {success && (
          <div className="alert-success mb-4 flex items-center gap-2 text-sm break-words" role="status">
            <CheckCircle size={16} className="flex-shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        {error && (
          <div className="alert-error mb-4 flex items-center gap-2 text-sm break-words" role="alert">
            <AlertCircle size={16} className="flex-shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="card p-4 sm:p-5">
          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          ) : isError ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-red-900/50 bg-red-950/30 px-3.5 py-3">
              <p className="text-xs sm:text-sm text-red-300">Failed to load blocked groups.</p>
              <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">
                Retry
              </button>
            </div>
          ) : blockedGroups.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <Users size={28} className="text-slate-700 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-300">You haven't blocked any groups.</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Unblocking a group brings it back to your Personal Chats.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {blockedGroups.map((bg: any) => {
                const gid = String(bg._id || bg.id || '')
                const memberCount = Number(bg.memberCount || 0)
                const isPending = unblockMutation.isPending && unblockingId === gid
                return (
                  <li
                    key={gid}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-200/40 px-3.5 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-cv-900/80 border border-cv-500/40 flex items-center justify-center text-cv-300 flex-shrink-0">
                        <Users size={16} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-white truncate">{bg.name || 'Friend Group'}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {memberCount} member{memberCount !== 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isPending || !gid}
                      onClick={() => unblockMutation.mutate(gid)}
                      className="btn-secondary btn-xs min-h-[40px] sm:min-h-0 px-3 inline-flex items-center gap-1.5 flex-shrink-0"
                    >
                      {isPending ? (
                        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <ShieldCheck size={13} className="text-emerald-400" aria-hidden="true" />
                      )}
                      <span>Unblock</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
