import { useState, useCallback, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore, useUIStore, useNotificationStore, normalizeDashboardStats } from '@/store'
import { useIsMobile } from '@/hooks/useIsMobile'
import { timetableApi, classGroupsApi } from '@/api'
import { GraduationCap, Users, Calendar, Save, Loader2, CheckCircle, AlertCircle, LayoutGrid, Smartphone, Bell, Pencil, Check, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Skeleton } from '@/components/ui/Skeleton'
import type { StudentTimetable, ClassGroup, TimetableSlot, SectionCode } from '@/types'

// ─── Constants ────────────────────────────────────────────────────────────────
// Full day names stored in DB and displayed in UI
const ALL_DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'] as const
type DayName = typeof ALL_DAYS[number]

const DAY_SHORT: Record<string, string> = {
  Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu',
  Friday: 'Fri', Saturday: 'Sat', Sunday: 'Sun',
}

const ALL_PERIODS = Array.from({ length: 12 }, (_, i) => i + 1)

function todayDayName(): DayName {
  const idx = new Date().getDay() // 0=Sun
  const order: DayName[] = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
  return order[idx]
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'morning'
  if (h < 17) return 'afternoon'
  return 'evening'
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({
  icon, label, value, href, className = '',
}: {
  icon: React.ReactNode
  label: string
  value: number | string
  href?: string
  className?: string
}) {
  const inner = (
    <div className="card p-3.5 sm:p-4 flex flex-col gap-2 sm:gap-3 hover:border-border-default transition-colors h-full">
      <div className="flex items-center gap-2 min-w-0">
        <span className="flex-shrink-0">{icon}</span>
        <span className="text-xs text-slate-500 font-medium truncate">{label}</span>
      </div>
      <span className="text-xl sm:text-2xl font-bold text-white">{value}</span>
    </div>
  )
  return href ? (
    <Link
      to={href}
      className={['block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500', className].join(' ')}
    >
      {inner}
    </Link>
  ) : (
    <div className={className}>{inner}</div>
  )
}

// ─── Dashboard Page ───────────────────────────────────────────────────────────
export function DashboardPage() {
  const { user } = useAuthStore()
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)
  const rawDashboardStats = useUIStore((s) => s.dashboardStats)
  const isMobile = useIsMobile()
  const unreadCount = useNotificationStore((s) => s.unreadCount)
  const org = typeof user?.organization === 'object' ? (user?.organization as any) : null
  const dashboardStats = normalizeDashboardStats(rawDashboardStats)
  const activeStats = isMobile ? dashboardStats.mobile : dashboardStats.desktop

  const { data: timetable, isLoading: ttLoading } = useQuery<StudentTimetable>({
    queryKey: ['my-timetable'],
    queryFn: () => timetableApi.getTimetable() as any,
  })

  const { data: groups } = useQuery<ClassGroup[]>({
    queryKey: ['class-groups'],
    queryFn: () => classGroupsApi.getMyGroups() as any,
  })

  const today = todayDayName()
  // Filter today's slots — stored as full day names
  const todaySlots = (timetable?.slots || [])
    .filter((s) => s.day === today)
    .sort((a, b) => a.period - b.period)

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-5 sm:mb-8">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-white">
              Good {greeting()}, {user?.fullName?.split(' ')[0]}!
            </h1>
            <p className="text-slate-400 mt-1 text-xs sm:text-sm break-words">
              {org?.name ?? '—'} · Year {user?.year ?? '—'}
            </p>
          </div>
          {mobileNavPlacement === 'BOTTOM' && (
            <Link
              to="/notifications"
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              title="Notifications"
              className="md:hidden relative inline-flex items-center justify-center w-11 h-11 rounded-xl bg-surface-100 border border-border-subtle text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
            >
              <Bell size={20} aria-hidden="true" />
              {unreadCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 leading-none shadow-sm"
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          )}
        </div>

        {/* Stats (controlled independently for Laptop & Mobile via Admin → Special Key) */}
        {(() => {
          const cards: Array<{ key: string; node: React.ReactNode }> = []
          if (activeStats.classGroups) {
            cards.push({
              key: 'classGroups',
              node: (
                <StatCard
                  key="classGroups"
                  icon={<Users size={18} className="text-cv-400" aria-hidden="true" />}
                  label="Class Groups"
                  value={Array.isArray(groups) ? groups.length : 0}
                  href="/class-groups"
                />
              ),
            })
          }
          if (activeStats.todaysClasses) {
            cards.push({
              key: 'todaysClasses',
              node: (
                <StatCard
                  key="todaysClasses"
                  icon={<Calendar size={18} className="text-green-400" aria-hidden="true" />}
                  label="Today's Classes"
                  value={todaySlots.length}
                />
              ),
            })
          }
          if (activeStats.myYear) {
            cards.push({
              key: 'myYear',
              node: (
                <StatCard
                  key="myYear"
                  icon={<GraduationCap size={18} className="text-purple-400" aria-hidden="true" />}
                  label="My Year"
                  value={user?.year ? `Year ${user.year}` : '—'}
                  href="/profile"
                  className={cards.length === 2 ? 'col-span-2 sm:col-span-1' : ''}
                />
              ),
            })
          }
          if (cards.length === 0) return null
          const gridCls =
            cards.length === 1
              ? 'grid grid-cols-1 gap-3 sm:gap-4 mb-5 sm:mb-8'
              : cards.length === 2
              ? 'grid grid-cols-2 gap-3 sm:gap-4 mb-5 sm:mb-8'
              : 'grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mb-5 sm:mb-8'
          return <div className={gridCls}>{cards.map((c) => c.node)}</div>
        })()}

        {/* Today's Schedule */}
        <TodayScheduleCard
          today={today}
          todaySlots={todaySlots}
          isLoading={ttLoading}
        />

        {/* Timetable Editor */}
        <TimetableEditor timetable={timetable} />
      </div>
    </div>
  )
}

// ─── Today's Schedule (with personal editable subject labels) ────────────────
function TodayScheduleCard({
  today,
  todaySlots,
  isLoading,
}: {
  today: DayName
  todaySlots: TimetableSlot[]
  isLoading: boolean
}) {
  const queryClient = useQueryClient()
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [draftSubject, setDraftSubject] = useState('')
  const [saveError, setSaveError] = useState('')

  const subjectMut = useMutation({
    mutationFn: (vars: { day: string; period: number; subjectName: string }) =>
      timetableApi.updateSlotSubject(vars) as Promise<StudentTimetable>,
    onSuccess: (updated) => {
      setSaveError('')
      setEditingKey(null)
      if (updated && typeof updated === 'object') {
        queryClient.setQueryData(['my-timetable'], updated)
      } else {
        queryClient.invalidateQueries({ queryKey: ['my-timetable'] })
      }
    },
    onError: (err: any) => {
      setSaveError(err?.response?.data?.error?.message || 'Failed to save subject name')
    },
  })

  const startEdit = (slot: TimetableSlot) => {
    setSaveError('')
    setEditingKey(`${slot.day}-${slot.period}`)
    setDraftSubject(slot.subjectName ?? '')
  }

  const cancelEdit = () => {
    setSaveError('')
    setEditingKey(null)
    setDraftSubject('')
  }

  const commitEdit = (slot: TimetableSlot) => {
    if (subjectMut.isPending) return
    subjectMut.mutate({
      day: slot.day,
      period: slot.period,
      subjectName: draftSubject.trim(),
    })
  }

  return (
    <div className="card mb-5 sm:mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:p-5 border-b border-border-subtle">
        <h2 className="text-sm font-semibold text-white">
          Today's Schedule — {today}
        </h2>
        {todaySlots.length > 0 && (
          <span className="text-2xs text-slate-500">
            Personal subject names are only visible to you
          </span>
        )}
      </div>

      {saveError && (
        <div role="alert" className="mx-4 sm:mx-5 mt-3 flex items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <span>{saveError}</span>
          <button type="button" onClick={() => setSaveError('')} aria-label="Dismiss error" className="text-red-400 hover:text-white flex-shrink-0">
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="p-4 sm:p-5 space-y-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : todaySlots.length === 0 ? (
        <div className="p-6 sm:p-8 text-center">
          <Calendar size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
          <p className="text-slate-500 text-sm">No classes today.</p>
        </div>
      ) : (
        <div className="divide-y divide-border-subtle">
          {todaySlots.map((slot) => {
            const key = `${slot.day}-${slot.period}`
            const isEditing = editingKey === key
            return (
              <div
                key={key}
                className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-3.5 sm:px-5 py-2.5 sm:py-3"
              >
                {/* Row header: Period + Section + Subject inline on mobile when viewing */}
                <div className="flex items-center justify-between gap-2 sm:gap-3 flex-1 min-w-0">
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <div className="w-16 sm:w-20 flex-shrink-0 text-[11px] sm:text-xs text-slate-500 font-mono whitespace-nowrap">
                      Period {slot.period}
                    </div>
                    <span className="badge badge-default flex-shrink-0">{slot.sectionCode}</span>
                    {!isEditing && (
                      slot.subjectName ? (
                        <span
                          className="text-sm text-slate-200 font-medium truncate sm:whitespace-normal sm:break-words min-w-0"
                          title={slot.subjectName}
                        >
                          {slot.subjectName}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500 italic truncate min-w-0">
                          <span className="sm:hidden">No subject</span>
                          <span className="hidden sm:inline">No subject name</span>
                        </span>
                      )
                    )}
                  </div>

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => startEdit(slot)}
                      aria-label={
                        slot.subjectName
                          ? `Edit subject name for Period ${slot.period}`
                          : `Add subject name for Period ${slot.period}`
                      }
                      title={slot.subjectName ? 'Edit subject' : 'Add subject'}
                      className={[
                        'inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500',
                        slot.subjectName
                          ? 'w-9 h-9 sm:w-auto sm:h-auto sm:px-2.5 sm:py-1.5 text-slate-400 hover:text-white bg-surface-200/60 sm:bg-transparent hover:bg-surface-200 border border-border-subtle sm:border-transparent sm:hover:border-border-subtle'
                          : 'px-2.5 min-h-[38px] sm:min-h-0 sm:py-1.5 text-slate-300 sm:text-slate-400 hover:text-white bg-surface-200/70 sm:bg-transparent hover:bg-surface-200 border border-border-subtle sm:border-transparent sm:hover:border-border-subtle',
                      ].join(' ')}
                    >
                      <Pencil size={12} aria-hidden="true" />
                      {slot.subjectName ? (
                        <span className="hidden sm:inline">Edit</span>
                      ) : (
                        <>
                          <span className="sm:hidden">Add</span>
                          <span className="hidden sm:inline">Add subject</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {isEditing && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      commitEdit(slot)
                    }}
                    className="flex-1 flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 scroll-my-6"
                  >
                    <div className="relative flex-1 min-w-0">
                      <input
                        type="text"
                        value={draftSubject}
                        onChange={(e) => setDraftSubject(e.target.value.slice(0, 60))}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault()
                            cancelEdit()
                          }
                        }}
                        placeholder="Subject name (e.g. C, Java, Math)…"
                        aria-label={`Subject name for Period ${slot.period}`}
                        enterKeyHint="done"
                        autoComplete="off"
                        maxLength={60}
                        autoFocus
                        className="input w-full py-2.5 sm:py-1.5 pl-3 pr-9 text-base md:text-xs min-h-[44px] sm:min-h-[34px]"
                      />
                      {draftSubject && (
                        <button
                          type="button"
                          onClick={() => setDraftSubject('')}
                          aria-label="Clear subject name"
                          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-white"
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 sm:flex-shrink-0">
                      <button
                        type="submit"
                        disabled={subjectMut.isPending}
                        aria-label="Save subject name"
                        className="btn-primary btn-xs flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center gap-1.5"
                      >
                        {subjectMut.isPending ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Check size={14} aria-hidden="true" />
                        )}
                        <span className="sm:hidden">{subjectMut.isPending ? 'Saving…' : 'Save'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        disabled={subjectMut.isPending}
                        aria-label="Cancel editing subject name"
                        className="btn-secondary btn-xs flex-1 sm:flex-none min-h-[44px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center gap-1.5"
                      >
                        <X size={14} aria-hidden="true" />
                        <span className="sm:hidden">Cancel</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const TIMETABLE_VIEW_KEY = 'cv-timetable-view'
type TimetableView = 'grid' | 'day'

function getInitialTimetableView(): TimetableView {
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(TIMETABLE_VIEW_KEY) === 'day') {
      return 'day'
    }
  } catch {}
  return 'grid'
}

// ─── Timetable Editor ─────────────────────────────────────────────────────────
function TimetableEditor({ timetable }: { timetable?: StudentTimetable }) {
  const queryClient = useQueryClient()
  const today = todayDayName()

  // slots mirrors the SAVED timetable; local edits stay in `draft`
  const [draft, setDraft] = useState<TimetableSlot[]>([])
  const [sections, setSections] = useState<SectionCode[]>([])
  const [sectionsLoaded, setSectionsLoaded] = useState(false)
  const [sectionsError, setSectionsError] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [selectedDay, setSelectedDay] = useState<DayName>(today)
  const [timetableView, setTimetableView] = useState<TimetableView>(getInitialTimetableView)
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isDirtyRef = useRef(false)

  const toggleTimetableView = () => {
    setTimetableView((prev) => {
      const next: TimetableView = prev === 'grid' ? 'day' : 'grid'
      try {
        window.localStorage.setItem(TIMETABLE_VIEW_KEY, next)
      } catch {}
      return next
    })
  }

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current)
    }
  }, [])

  // Sync draft whenever server data arrives (never clobber unsaved edits)
  useEffect(() => {
    if (timetable?.slots && !isDirtyRef.current) {
      setDraft(timetable.slots)
    }
  }, [timetable])

  const loadSections = useCallback(async () => {
    if (sectionsLoaded) return
    try {
      setSectionsError(false)
      const data = await timetableApi.getSections() as any
      setSections(Array.isArray(data) ? data : [])
      setSectionsLoaded(true)
    } catch {
      setSectionsError(true)
    }
  }, [sectionsLoaded])

  // Pre-load sections on mount so dropdowns always show values
  useEffect(() => { loadSections() }, [loadSections])

  const saveMutation = useMutation({
    mutationFn: () =>
      timetableApi.saveTimetable(draft.filter((s) => !!s.sectionCode)),
    onSuccess: (saved: any) => {
      isDirtyRef.current = false
      // Update local draft with what the server returned
      if (saved?.slots) setDraft(saved.slots)
      queryClient.invalidateQueries({ queryKey: ['my-timetable'] })
      queryClient.invalidateQueries({ queryKey: ['class-groups'] })
      setSaveSuccess(true)
      if (successTimerRef.current) clearTimeout(successTimerRef.current)
      successTimerRef.current = setTimeout(() => setSaveSuccess(false), 3000)
    },
  })

  const getSlot = (day: string, period: number) =>
    draft.find((s) => s.day === day && s.period === period)

  const getSection = (day: string, period: number) =>
    getSlot(day, period)?.sectionCode ?? ''

  const getDayCount = (day: string) =>
    draft.filter((s) => s.day === day && !!s.sectionCode).length

  const setCell = (day: string, period: number, code: string) => {
    isDirtyRef.current = true
    setDraft((prev) => {
      const existing = prev.find((s) => s.day === day && s.period === period)
      const without = prev.filter((s) => !(s.day === day && s.period === period))
      if (!code) return without
      const subjectName = existing?.sectionCode === code ? existing.subjectName : undefined
      return [...without, { day: day as any, period, sectionCode: code, ...(subjectName ? { subjectName } : {}) }]
    })
  }

  const setSubject = (day: string, period: number, subjectName: string) => {
    isDirtyRef.current = true
    setDraft((prev) =>
      prev.map((s) =>
        s.day === day && s.period === period
          ? { ...s, subjectName: subjectName.slice(0, 60) }
          : s
      )
    )
  }

  // Count filled cells
  const filledCount = draft.filter((s) => !!s.sectionCode).length

  return (
    <div className="card">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 border-b border-border-subtle">
        <div className="min-w-0">
          <h2 id="timetable-editor-heading" className="text-sm font-semibold text-white">
            My Weekly Timetable
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {filledCount > 0 ? `${filledCount} slot${filledCount !== 1 ? 's' : ''} set` : 'No slots set yet'} · Set a section per period then Save
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 flex-shrink-0">
          {saveSuccess && (
            <span className="text-xs text-green-400 flex items-center gap-1 w-full sm:w-auto" role="status">
              <CheckCircle size={12} aria-hidden="true" /> Saved & groups updated!
            </span>
          )}
          {saveMutation.isError && (
            <span className="text-xs text-red-400 flex items-center gap-1 w-full sm:w-auto" role="alert">
              <AlertCircle size={12} aria-hidden="true" /> Failed to save timetable
            </span>
          )}
          <button
            type="button"
            onClick={toggleTimetableView}
            aria-pressed={timetableView === 'day'}
            title={timetableView === 'grid' ? 'Switch to Day View (phone-friendly)' : 'Switch to Grid View (laptop version)'}
            className="btn btn-secondary text-xs py-2 sm:py-1.5 px-3 min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1.5 flex-1 sm:flex-none"
          >
            {timetableView === 'grid' ? (
              <>
                <Smartphone size={14} aria-hidden="true" />
                <span>Day View</span>
              </>
            ) : (
              <>
                <LayoutGrid size={14} aria-hidden="true" />
                <span>Grid View</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="btn btn-primary text-xs py-2 sm:py-1.5 px-3 min-h-[40px] sm:min-h-0 flex items-center justify-center gap-1.5 flex-1 sm:flex-none"
          >
            {saveMutation.isPending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}
            Save Timetable
          </button>
        </div>
      </div>

      {sectionsError && (
        <div role="alert" className="mx-3 sm:mx-5 mt-3 flex items-center justify-between gap-2 rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          <span>Failed to load section codes for your organization.</span>
          <button type="button" onClick={() => loadSections()} className="btn-secondary btn-xs">
            Retry
          </button>
        </div>
      )}

      {timetableView === 'day' ? (
        /* ── Day-by-Day View (optional toggle) ── */
        <div>
          <div
            className="flex items-center gap-1.5 px-3 py-3 border-b border-border-subtle overflow-x-auto scrollbar-none"
            role="tablist"
            aria-label="Select day of week"
          >
            {ALL_DAYS.map((day) => {
              const isSelected = selectedDay === day
              const isToday = day === today
              const count = getDayCount(day)
              return (
                <button
                  key={day}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedDay(day)}
                  className={[
                    'relative flex-shrink-0 px-3 py-2 min-h-[40px] rounded-lg border text-xs font-medium transition-colors flex items-center gap-1.5',
                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                    isSelected
                      ? 'bg-cv-600 border-cv-500 text-white'
                      : isToday
                      ? 'bg-cv-950/60 border-cv-700/50 text-cv-300'
                      : 'bg-surface-200 border-border-subtle text-slate-400 hover:text-slate-200',
                  ].join(' ')}
                >
                  <span>{DAY_SHORT[day]}</span>
                  {count > 0 && (
                    <span
                      className={[
                        'min-w-[16px] h-4 px-1 rounded-full text-[10px] font-bold flex items-center justify-center',
                        isSelected ? 'bg-white/20 text-white' : 'bg-cv-900/70 text-cv-300',
                      ].join(' ')}
                    >
                      {count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          <div className="divide-y divide-border-subtle/50" role="tabpanel" aria-label={`${selectedDay} periods`}>
            {ALL_PERIODS.map((period) => {
              const slot = getSlot(selectedDay, period)
              const val = slot?.sectionCode ?? ''
              return (
                <div key={period} className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <label
                      htmlFor={`day-slot-${selectedDay}-${period}`}
                      className="w-16 flex-shrink-0 text-xs font-mono font-medium text-slate-400"
                    >
                      Period {period}
                    </label>
                    <select
                      id={`day-slot-${selectedDay}-${period}`}
                      value={val}
                      onFocus={loadSections}
                      onChange={(e) => setCell(selectedDay, period, e.target.value)}
                      aria-label={`${selectedDay} Period ${period} section`}
                      className={[
                        'flex-1 min-w-0 min-h-[44px] rounded-lg text-sm px-3 py-2 focus:outline-none focus:ring-2 focus:ring-cv-500 transition-colors',
                        val
                          ? 'bg-cv-900/40 border border-cv-700/50 text-cv-200 font-medium'
                          : 'bg-surface-200 border border-border-subtle text-slate-400 hover:border-border-default',
                      ].join(' ')}
                    >
                      <option value="">No class</option>
                      {sections.map((s) => (
                        <option key={s._id} value={s.code}>{s.code}</option>
                      ))}
                      {val && !sections.find((s) => s.code === val) && (
                        <option value={val}>{val}</option>
                      )}
                    </select>
                  </div>
                  {val && (
                    <input
                      type="text"
                      value={slot?.subjectName ?? ''}
                      onChange={(e) => setSubject(selectedDay, period, e.target.value)}
                      placeholder="Subject (e.g. C, Java, Math)"
                      aria-label={`${selectedDay} Period ${period} subject name`}
                      enterKeyHint="done"
                      autoComplete="off"
                      maxLength={60}
                      className="input w-full sm:w-52 min-h-[44px] py-2 px-3 text-base md:text-xs sm:flex-shrink-0"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        /* ── Weekly Grid View (default / laptop version) ── */
        <div
          className="overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-labelledby="timetable-editor-heading"
        >
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border-subtle bg-surface-200/50">
                <th className="sticky left-0 z-10 bg-surface-200 px-3 py-2.5 text-left text-slate-500 w-14 font-medium">P</th>
                {ALL_DAYS.map((d) => (
                  <th key={d} className={[
                    'px-2 py-2.5 text-center font-medium min-w-[90px]',
                    d === today ? 'text-cv-400' : 'text-slate-500',
                  ].join(' ')}>
                    {DAY_SHORT[d]}
                    {d === today && <span className="block text-[9px] text-cv-500 font-normal">today</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ALL_PERIODS.map((period) => (
                <tr key={period} className="border-b border-border-subtle/40 hover:bg-surface-200/20">
                  <td className="sticky left-0 z-10 bg-surface-100 px-3 py-1 text-slate-500 font-mono font-medium">{period}</td>
                  {ALL_DAYS.map((day) => {
                    const slot = getSlot(day, period)
                    const val = slot?.sectionCode ?? ''
                    return (
                      <td key={day} className="px-1 py-1">
                        <select
                          value={val}
                          title={slot?.subjectName ? `${val} — ${slot.subjectName}` : val || undefined}
                          onFocus={loadSections}
                          onChange={(e) => setCell(day, period, e.target.value)}
                          aria-label={`${day} Period ${period} section`}
                          className={[
                            'w-full rounded text-xs px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-cv-500 transition-colors',
                            val
                              ? 'bg-cv-900/40 border border-cv-700/50 text-cv-300 font-medium'
                              : 'bg-surface-200 border border-border-subtle text-slate-500 hover:border-border-default',
                          ].join(' ')}
                        >
                          <option value="">—</option>
                          {sections.map((s) => (
                            <option key={s._id} value={s.code}>{s.code}</option>
                          ))}
                          {/* Always show saved value even if sections list hasn't loaded */}
                          {val && !sections.find((s) => s.code === val) && (
                            <option value={val}>{val}</option>
                          )}
                        </select>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Legend */}
      <div className="px-4 sm:px-5 py-3 border-t border-border-subtle/50 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-cv-900/40 border border-cv-700/50 inline-block" aria-hidden="true" />
          Section assigned
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-surface-200 border border-border-subtle inline-block" aria-hidden="true" />
          Empty (no group)
        </span>
        <span className="w-full sm:w-auto sm:ml-auto text-slate-600">
          Saving creates/updates class groups automatically
        </span>
      </div>
    </div>
  )
}
