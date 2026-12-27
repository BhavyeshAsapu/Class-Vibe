import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Compass, Power, CheckCircle, AlertCircle, Loader2 } from 'lucide-react'
import { adminApi } from '@/api'
import { clsx } from 'clsx'

interface SpaceSettings {
  spaceEnabled: boolean
}

export function AdminSpacePage() {
  const queryClient = useQueryClient()
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const { data: settingsData, isLoading, isError, refetch } = useQuery<SpaceSettings>({
    queryKey: ['admin-space-settings'],
    queryFn: () => adminApi.getSpaceSettings() as Promise<SpaceSettings>,
  })

  const spaceEnabled = settingsData ? settingsData.spaceEnabled : true

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => adminApi.toggleSpaceGlobal(enabled) as Promise<SpaceSettings>,
    onSuccess: (data) => {
      queryClient.setQueryData(['admin-space-settings'], data)
      showToast(
        data.spaceEnabled
          ? 'Space access enabled for everyone'
          : 'Space access disabled for everyone'
      )
    },
    onError: () => showToast('Failed to update Space access setting', false),
  })

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cv-600 to-indigo-600 flex items-center justify-center">
            <Compass size={18} className="text-white" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white">Space Access</h1>
            <p className="text-xs text-slate-500">
              Enable or disable Space access for everyone across all universities
            </p>
          </div>
        </div>

        {/* Toast */}
        {toast && (
          <div
            className={clsx(
              'flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium mb-5 border',
              toast.ok
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            )}
          >
            {toast.ok ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
            <span>{toast.msg}</span>
          </div>
        )}

        {/* Global Enable / Disable Card */}
        <div className="card p-4 sm:p-6">
          {isError && (
            <div role="alert" className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              <span>Failed to load current Space setting.</span>
              <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">Retry</button>
            </div>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div
                className={clsx(
                  'w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0 transition-colors',
                  spaceEnabled
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                    : 'bg-red-500/10 border-red-500/25 text-red-400'
                )}
              >
                <Power size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-semibold text-white">Space Access for Everyone</h2>
                  {!isLoading && (
                    <span
                      className={clsx(
                        'inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border',
                        spaceEnabled
                          ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                          : 'text-red-400 bg-red-500/10 border-red-500/25'
                      )}
                    >
                      <span
                        className={clsx(
                          'w-1.5 h-1.5 rounded-full',
                          spaceEnabled ? 'bg-emerald-400' : 'bg-red-400'
                        )}
                      />
                      {spaceEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                  {spaceEnabled
                    ? 'Space is currently enabled by default for all students across all universities.'
                    : 'Space is currently disabled for all students across all universities.'}
                </p>
              </div>
            </div>

            <div className="flex-shrink-0">
              {isLoading ? (
                <Loader2 size={20} className="text-slate-500 animate-spin" />
              ) : (
                <button
                  type="button"
                  onClick={() => toggleMutation.mutate(!spaceEnabled)}
                  disabled={toggleMutation.isPending}
                  className={clsx(
                    'flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-60 min-w-[150px]',
                    spaceEnabled
                      ? 'bg-red-600 hover:bg-red-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  )}
                >
                  {toggleMutation.isPending ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Power size={15} />
                  )}
                  <span>{spaceEnabled ? 'Disable Space' : 'Enable Space'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
