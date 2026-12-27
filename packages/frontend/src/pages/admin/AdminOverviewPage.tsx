import { useQuery } from '@tanstack/react-query'
import { Users, Activity, Building2, RefreshCw, MessageSquare, GraduationCap } from 'lucide-react'
import { adminApi } from '@/api'
import { Skeleton } from '@/components/ui/Skeleton'

interface OrgUserCount {
  orgId?: string
  organizationId?: string
  orgName?: string
  organizationName?: string
  count: number
}

interface OverviewData {
  totalUsers: number
  onlineUsers: number
  usersByOrg: OrgUserCount[]
  engagement?: {
    totalMessages: number
    directMessages: number
    groupMessages: number
    totalHelpRequests: number
    resolvedHelpRequests: number
    activeClassGroupsCount: number
    topHelpSubjects: Array<{ subject: string; count: number }>
  }
}

function StatCard({
  icon: Icon,
  label,
  value,
  color = 'text-cv-400',
}: {
  icon: React.ElementType
  label: string
  value: number | string
  color?: string
}) {
  return (
    <div className="card p-5 flex items-center gap-4">
      <div className={`w-12 h-12 rounded-xl bg-surface-200 flex items-center justify-center ${color}`}>
        <Icon size={24} />
      </div>
      <div>
        <p className="text-3xl font-bold text-white tracking-tight">{value}</p>
        <p className="text-xs text-slate-400 mt-0.5 font-medium">{label}</p>
      </div>
    </div>
  )
}

export function AdminOverviewPage() {
  const { data, isLoading, isError, isFetching, refetch } = useQuery<OverviewData>({
    queryKey: ['admin-overview'],
    queryFn: () => adminApi.getOverview() as any,
    refetchInterval: 10_000,
  })

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5 sm:mb-6">
        <div>
          <h1 className="text-lg font-semibold text-white">Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">Real-time platform metrics and organization breakdown</p>
        </div>
        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="btn-secondary btn-sm flex items-center gap-1.5"
          title="Refresh metrics"
        >
          <RefreshCw size={13} className={isFetching ? 'animate-spin' : ''} />
          <span>{isFetching ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {isError && (
        <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <span>Failed to load platform metrics.</span>
          <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">Retry</button>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatCard
            icon={Users}
            label="Total Users"
            value={data?.totalUsers ?? 0}
          />
          <StatCard
            icon={Activity}
            label="Users Online"
            value={data?.onlineUsers ?? 0}
            color="text-emerald-400"
          />
          <StatCard
            icon={MessageSquare}
            label="Total Messages"
            value={data?.engagement?.totalMessages ?? 0}
            color="text-blue-400"
          />
          <StatCard
            icon={GraduationCap}
            label="Academic Help"
            value={`${data?.engagement?.totalHelpRequests ?? 0}`}
            color="text-amber-400"
          />
        </div>
      )}

      {/* Two Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Users by Organization (2 cols) */}
        <div className="lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
              Users by Organization
            </h2>
            {data?.usersByOrg && (
              <span className="text-xs text-slate-500">
                {data.usersByOrg.length} organization{data.usersByOrg.length !== 1 ? 's' : ''}
              </span>
            )}
          </div>

          <div className="card overflow-hidden">
            {isError && (
        <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <span>Failed to load platform metrics.</span>
          <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">Retry</button>
        </div>
      )}

      {isLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 rounded-lg" />)}
              </div>
            ) : !data?.usersByOrg?.length ? (
              <div className="p-10 text-center">
                <Building2 size={28} className="text-slate-600 mx-auto mb-2" />
                <p className="text-sm text-slate-500">No organizations yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-subtle bg-surface-200">
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400">Organization</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-slate-400">Members</th>
                    </tr>
                  </thead>
                <tbody className="divide-y divide-border-subtle">
                  {data.usersByOrg.map((row) => {
                    const id = row.organizationId || row.orgId || 'unassigned'
                    const name = row.organizationName || row.orgName || 'Unnamed Organization'
                    return (
                      <tr key={id} className="hover:bg-surface-200/50 transition-colors">
                        <td className="px-4 py-3 text-slate-200 font-medium">
                          <div className="flex items-center gap-2 min-w-0">
                            <Building2 size={15} className="text-slate-500 flex-shrink-0" aria-hidden="true" />
                            <span className="truncate">{name}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="badge badge-muted font-mono">{row.count}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Engagement Analytics & Top Subjects (1 col) */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
              Top Help Subjects
            </h2>
          </div>

          <div className="card p-4 space-y-4">
            {isError && (
        <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          <span>Failed to load platform metrics.</span>
          <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">Retry</button>
        </div>
      )}

      {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => <Skeleton key={i} className="h-8 rounded" />)}
              </div>
            ) : !data?.engagement?.topHelpSubjects?.length ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No academic help requests logged yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.engagement.topHelpSubjects.map((sub, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-border-subtle last:border-none">
                    <span className="text-slate-200 font-medium truncate max-w-[170px]">{sub.subject}</span>
                    <span className="badge badge-primary font-mono text-[10px]">{sub.count} reqs</span>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Metrics */}
            <div className="pt-3 border-t border-border-subtle grid grid-cols-2 gap-2 text-center">
              <div className="p-2 rounded-lg bg-surface-200/40">
                <p className="text-base font-bold text-white">{data?.engagement?.resolvedHelpRequests ?? 0}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Resolved Requests</p>
              </div>
              <div className="p-2 rounded-lg bg-surface-200/40">
                <p className="text-base font-bold text-white">{data?.engagement?.activeClassGroupsCount ?? 0}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Active Groups</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
