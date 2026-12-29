import { useState, useRef, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  KeyRound,
  Monitor,
  Smartphone,
  Users,
  Calendar,
  GraduationCap,
  CheckCircle,
  AlertCircle,
  Loader2,
  EyeOff,
  Eye,
} from 'lucide-react'
import { clsx } from 'clsx'
import { adminApi } from '@/api'
import {
  useUIStore,
  normalizeDashboardStats,
  type DashboardStatsConfig,
  type DashboardStatToggles,
} from '@/store'

interface AdminSettingsResponse {
  logoutPlacement?: 'SETTINGS' | 'SIDEBAR'
  mobileNavPlacement?: 'BOTTOM' | 'SIDEBAR'
  dashboardStats?: DashboardStatsConfig
}

const STAT_ITEMS: Array<{
  key: keyof DashboardStatToggles
  label: string
  description: string
  icon: React.ElementType
  iconColor: string
}> = [
  {
    key: 'classGroups',
    label: 'Class Groups',
    description: 'Group count shortcut card',
    icon: Users,
    iconColor: 'text-cv-400',
  },
  {
    key: 'todaysClasses',
    label: "Today's Classes",
    description: 'Number of classes scheduled today',
    icon: Calendar,
    iconColor: 'text-emerald-400',
  },
  {
    key: 'myYear',
    label: 'My Year',
    description: 'Current academic year card',
    icon: GraduationCap,
    iconColor: 'text-purple-400',
  },
]

function DeviceControlCard({
  device,
  title,
  subtitle,
  icon: DeviceIcon,
  values,
  disabled,
  onToggleOne,
  onToggleAll,
}: {
  device: 'desktop' | 'mobile'
  title: string
  subtitle: string
  icon: React.ElementType
  values: DashboardStatToggles
  disabled: boolean
  onToggleOne: (key: keyof DashboardStatToggles, next: boolean) => void
  onToggleAll: (showAll: boolean) => void
}) {
  const visibleCount = [values.classGroups, values.todaysClasses, values.myYear].filter(Boolean).length
  const anyVisible = visibleCount > 0

  return (
    <div className="card p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-surface-200 border border-border-subtle flex items-center justify-center flex-shrink-0">
            <DeviceIcon size={17} className="text-cv-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-white">{title}</h3>
              <span
                className={clsx(
                  'inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-full border',
                  visibleCount === 3
                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                    : visibleCount === 0
                    ? 'text-red-400 bg-red-500/10 border-red-500/25'
                    : 'text-amber-400 bg-amber-500/10 border-amber-500/25'
                )}
              >
                {visibleCount === 0 ? 'All hidden' : `${visibleCount}/3 shown`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
          </div>
        </div>
      </div>

      {/* Individual card switches */}
      <div className="space-y-1.5">
        {STAT_ITEMS.map(({ key, label, description, icon: Icon, iconColor }) => {
          const isOn = values[key]
          return (
            <div
              key={`${device}-${key}`}
              className="flex items-center justify-between gap-3 min-h-[52px] px-3 py-2 rounded-xl bg-surface-200/40 border border-border-subtle/70"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon size={16} className={clsx('flex-shrink-0', iconColor)} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100 truncate">{label}</p>
                  <p className="text-[11px] text-slate-500 truncate">{description}</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isOn}
                aria-label={`${label} on ${title}`}
                disabled={disabled}
                onClick={() => onToggleOne(key, !isOn)}
                className={clsx(
                  'relative w-11 h-6 rounded-full transition-colors flex-shrink-0 disabled:opacity-50',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-100',
                  isOn ? 'bg-cv-600' : 'bg-surface-400'
                )}
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    'block absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform',
                    isOn ? 'translate-x-6' : 'translate-x-1'
                  )}
                />
              </button>
            </div>
          )
        })}
      </div>

      {/* Master quick toggle for all 3 cards on this device */}
      <div className="pt-2 border-t border-border-subtle flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleAll(!anyVisible)}
          className={clsx(
            'btn w-full min-h-[42px] sm:min-h-[38px] text-xs font-medium flex items-center justify-center gap-1.5',
            anyVisible ? 'btn-danger' : 'btn-primary'
          )}
        >
          {anyVisible ? (
            <>
              <EyeOff size={14} aria-hidden="true" />
              <span>Hide All 3 on {device === 'desktop' ? 'Laptop' : 'Mobile'}</span>
            </>
          ) : (
            <>
              <Eye size={14} aria-hidden="true" />
              <span>Show All 3 on {device === 'desktop' ? 'Laptop' : 'Mobile'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}

export function AdminSpecialKeyPage() {
  const queryClient = useQueryClient()
  const { dashboardStats: storeStats, setDashboardStats } = useUIStore()
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
  }, [])

  const { data: settingsData, isLoading, isError, refetch } = useQuery<AdminSettingsResponse>({
    queryKey: ['admin-settings'],
    queryFn: () => adminApi.getSettings() as Promise<AdminSettingsResponse>,
  })

  useEffect(() => {
    if (settingsData?.dashboardStats) {
      setDashboardStats(normalizeDashboardStats(settingsData.dashboardStats))
    }
  }, [settingsData?.dashboardStats, setDashboardStats])

  const stats = normalizeDashboardStats(settingsData?.dashboardStats ?? storeStats)

  const updateMutation = useMutation({
    mutationFn: ({
      patch,
    }: {
      patch: { desktop?: Partial<DashboardStatToggles>; mobile?: Partial<DashboardStatToggles> }
      toastText: string
    }) => adminApi.updateDashboardStats(patch) as Promise<AdminSettingsResponse>,
    onSuccess: (data, vars) => {
      queryClient.setQueryData(['admin-settings'], data)
      if (data?.dashboardStats) {
        setDashboardStats(normalizeDashboardStats(data.dashboardStats))
      }
      showToast(vars.toastText)
    },
    onError: () => showToast('Failed to update dashboard card visibility', false),
  })

  const handleToggleOne = (device: 'desktop' | 'mobile', key: keyof DashboardStatToggles, next: boolean) => {
    const label = STAT_ITEMS.find((i) => i.key === key)?.label ?? key
    const deviceLabel = device === 'desktop' ? 'Laptop' : 'Mobile'
    updateMutation.mutate({
      patch: { [device]: { [key]: next } },
      toastText: `${label} ${next ? 'enabled' : 'hidden'} on ${deviceLabel} view`,
    })
  }

  const handleToggleAll = (device: 'desktop' | 'mobile', showAll: boolean) => {
    const deviceLabel = device === 'desktop' ? 'Laptop' : 'Mobile'
    updateMutation.mutate({
      patch: {
        [device]: {
          classGroups: showAll,
          todaysClasses: showAll,
          myYear: showAll,
        },
      },
      toastText: showAll
        ? `All 3 dashboard cards enabled on ${deviceLabel} view`
        : `All 3 dashboard cards hidden on ${deviceLabel} view`,
    })
  }

  const controlsDisabled = isLoading || updateMutation.isPending

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-5 sm:mb-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center flex-shrink-0">
              <KeyRound size={18} className="text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-semibold text-white">Special Key</h1>
              <p className="text-xs text-slate-500">
                Show or hide student Dashboard cards separately for Laptop and Mobile views
              </p>
            </div>
          </div>
          {(isLoading || updateMutation.isPending) && (
            <Loader2 size={18} className="text-slate-500 animate-spin flex-shrink-0 mt-2" aria-hidden="true" />
          )}
        </div>

        {/* Toast */}
        {toast && (
          <div
            role={toast.ok ? 'status' : 'alert'}
            className={clsx(
              'flex items-center gap-2 px-4 py-3 rounded-lg text-sm font-medium mb-5 border break-words',
              toast.ok
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            )}
          >
            {toast.ok ? (
              <CheckCircle size={15} className="flex-shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle size={15} className="flex-shrink-0" aria-hidden="true" />
            )}
            <span>{toast.msg}</span>
          </div>
        )}

        {/* Load error */}
        {isError && (
          <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-400">
            <span>Failed to load current Special Key settings.</span>
            <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">
              Retry
            </button>
          </div>
        )}

        {/* Section info */}
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-200">Dashboard Stat Cards</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Changes apply immediately for all students. Laptop toggles never affect Mobile, and Mobile toggles never affect Laptop.
          </p>
        </div>

        {/* Separate Laptop & Mobile cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <DeviceControlCard
            device="desktop"
            title="Laptop View"
            subtitle="Applies on screens ≥ 768px"
            icon={Monitor}
            values={stats.desktop}
            disabled={controlsDisabled}
            onToggleOne={(k, next) => handleToggleOne('desktop', k, next)}
            onToggleAll={(showAll) => handleToggleAll('desktop', showAll)}
          />
          <DeviceControlCard
            device="mobile"
            title="Mobile View"
            subtitle="Applies on phones < 768px"
            icon={Smartphone}
            values={stats.mobile}
            disabled={controlsDisabled}
            onToggleOne={(k, next) => handleToggleOne('mobile', k, next)}
            onToggleAll={(showAll) => handleToggleAll('mobile', showAll)}
          />
        </div>
      </div>
    </div>
  )
}
