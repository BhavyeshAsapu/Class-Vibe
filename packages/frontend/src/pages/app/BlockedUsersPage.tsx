import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, ShieldCheck, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { usersApi, resolveAssetUrl } from '@/api'
import { Skeleton } from '@/components/ui/Skeleton'

export function BlockedUsersPage() {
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
    data: blockedUsersData,
    isLoading,
    isError,
    refetch,
  } = useQuery<any[]>({
    queryKey: ['blocked-users'],
    queryFn: () => usersApi.getBlockedUsers() as any,
  })
  const blockedUsers = Array.isArray(blockedUsersData) ? blockedUsersData : []

  const unblockMutation = useMutation({
    mutationFn: (targetUserId: string) => usersApi.unblockUser(targetUserId),
    onMutate: (targetUserId) => setUnblockingId(targetUserId),
    onSuccess: (_res, _targetUserId) => {
      queryClient.invalidateQueries({ queryKey: ['blocked-users'] })
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      setSuccess('User unblocked')
      setError('')
      clearTimer()
      timerRef.current = setTimeout(() => setSuccess(''), 3000)
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error?.message || 'Failed to unblock user')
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
          <h1 className="text-lg sm:text-xl font-semibold text-white">Blocked Users</h1>
          {blockedUsers.length > 0 && (
            <span className="badge badge-danger text-xs">{blockedUsers.length}</span>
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
              <p className="text-xs sm:text-sm text-red-300">Failed to load blocked users.</p>
              <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">
                Retry
              </button>
            </div>
          ) : blockedUsers.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <Ban size={28} className="text-slate-700 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-300">You haven't blocked anyone.</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Blocked users cannot send you personal messages until you unblock them here.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {blockedUsers.map((bu: any) => {
                const bid = String(bu._id || bu.id || '')
                const yr = bu.year ?? bu.currentYear
                const isPending = unblockMutation.isPending && unblockingId === bid
                return (
                  <li
                    key={bid}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-200/40 px-3.5 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-surface-300 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden flex-shrink-0">
                        {bu.profileImageUrl ? (
                          <img src={resolveAssetUrl(bu.profileImageUrl)} alt={bu.fullName} className="w-full h-full object-cover" />
                        ) : (
                          (bu.fullName || 'U').charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-medium text-white truncate">{bu.fullName || 'Student'}</p>
                          {yr && <span className="badge badge-default text-[10px] flex-shrink-0">Year {yr}</span>}
                        </div>
                        <p className="text-xs text-slate-400 truncate">{bu.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isPending || !bid}
                      onClick={() => unblockMutation.mutate(bid)}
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
