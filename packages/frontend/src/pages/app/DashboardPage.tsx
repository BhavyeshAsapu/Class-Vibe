import { useState, useCallback, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store'
import { timetableApi, classGroupsApi } from '@/api'
import { GraduationCap, Users, Calendar, Save, Loader2, CheckCircle } from 'lucide-react'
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
  icon, label, value, href,
}: { icon: React.ReactNode; label: string; value: number | string; href?: string }) {
  const inner = (
    <div className="card p-4 flex flex-col gap-3 hover:border-border-default transition-colors">
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-xs text-slate-500 font-medium">{label}</span>
      </div>
      <span className="text-2xl font-bold text-white">{value}</span>
    </div>
  )
  return href ? <Link to={href}>{inner}</Link> : <div>{inner}</div>
}

// ─── Dashboard Page ───────────────────────────────────────────────────────────
export function DashboardPage() {
  const { user } = useAuthStore()
  const org = typeof user?.organization === 'object' ? (user?.organization as any) : null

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
      <div className="max-w-5xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-white">
            Good {greeting()}, {user?.fullName?.split(' ')[0]}!
          </h1>
          <p className="text-slate-400 mt-1 text-sm">
            {org?.name ?? '—'} · Year {user?.year ?? '—'}
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <StatCard icon={<Users size={18} className="text-cv-400" />}        label="Class Groups"     value={Array.isArray(groups) ? groups.length : 0} href="/class-groups" />
          <StatCard icon={<Calendar size={18} className="text-green-400" />}  label="Today's Classes"  value={todaySlots.length} />
          <StatCard icon={<GraduationCap size={18} className="text-purple-400" />} label="My Year"    value={user?.year ? `Year ${user.year}` : '—'}       href="/profile" />
        </div>

        {/* Today's Schedule */}
        <div className="card mb-6">
          <div className="flex items-center justify-between p-5 border-b border-border-subtle">
            <h2 className="text-sm font-semibold text-white">
              Today's Schedule — {today}
            </h2>
          </div>
          {ttLoading ? (
            <div className="p-5 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : todaySlots.length === 0 ? (
            <div className="p-8 text-center">
              <Calendar size={32} className="text-slate-600 mx-auto mb-2" />
              <p className="text-slate-500 text-sm">No classes today.</p>
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {todaySlots.map((slot) => (
                <div key={`${slot.day}-${slot.period}`} className="flex items-center gap-4 px-5 py-3">
                  <div className="w-20 text-xs text-slate-500 font-mono">Period {slot.period}</div>
                  <span className="badge badge-default">{slot.sectionCode}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Timetable Editor */}
        <TimetableEditor timetable={timetable} />
      </div>
    </div>
  )
}

// ─── Timetable Editor ─────────────────────────────────────────────────────────
function TimetableEditor({ timetable }: { timetable?: StudentTimetable }) {
  const queryClient = useQueryClient()

  // slots mirrors the SAVED timetable; local edits stay in `draft`
  const [draft, setDraft] = useState<TimetableSlot[]>([])
  const [sections, setSections] = useState<SectionCode[]>([])
  const [sectionsLoaded, setSectionsLoaded] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)

  // Sync draft whenever server data arrives (or changes)
  useEffect(() => {
    if (timetable?.slots) {
      setDraft(timetable.slots)
    }
  }, [timetable])

  const loadSections = useCallback(async () => {
    if (sectionsLoaded) return
    try {
      const data = await timetableApi.getSections() as any
      setSections(Array.isArray(data) ? data : [])
      setSectionsLoaded(true)
    } catch {}
  }, [sectionsLoaded])

  // Pre-load sections on mount so dropdowns always show values
  useEffect(() => { loadSections() }, [loadSections])

  const saveMutation = useMutation({
    mutationFn: () =>
      timetableApi.saveTimetable(draft.filter((s) => !!s.sectionCode)),
    onSuccess: (saved: any) => {
      // Update local draft with what the server returned
      if (saved?.slots) setDraft(saved.slots)
      queryClient.invalidateQueries({ queryKey: ['my-timetable'] })
      queryClient.invalidateQueries({ queryKey: ['class-groups'] })
      setSaveSuccess(true)
      setTimeout(() => setSaveSuccess(false), 3000)
    },
  })

  const getSection = (day: string, period: number) =>
    draft.find((s) => s.day === day && s.period === period)?.sectionCode ?? ''

  const setCell = (day: string, period: number, code: string) => {
    setDraft((prev) => {
      const without = prev.filter((s) => !(s.day === day && s.period === period))
      if (!code) return without
      return [...without, { day: day as any, period, sectionCode: code }]
    })
  }

  // Count filled cells
  const filledCount = draft.filter((s) => !!s.sectionCode).length

  return (
    <div className="card">
      <div className="flex items-center justify-between p-5 border-b border-border-subtle">
        <div>
          <h2 className="text-sm font-semibold text-white">My Weekly Timetable</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {filledCount > 0 ? `${filledCount} slot${filledCount !== 1 ? 's' : ''} set` : 'No slots set yet'} · Set a section per period then Save
          </p>
        </div>
        <div className="flex items-center gap-3">
          {saveSuccess && (
            <span className="text-xs text-green-400 flex items-center gap-1">
              <CheckCircle size={12} /> Saved & groups updated!
            </span>
          )}
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="btn btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
          >
            {saveMutation.isPending ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            Save Timetable
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border-subtle bg-surface-200/50">
              <th className="px-3 py-2.5 text-left text-slate-500 w-14 font-medium">P</th>
              {ALL_DAYS.map((d) => (
                <th key={d} className={[
                  'px-2 py-2.5 text-center font-medium min-w-[90px]',
                  d === todayDayName() ? 'text-cv-400' : 'text-slate-500',
                ].join(' ')}>
                  {DAY_SHORT[d]}
                  {d === todayDayName() && <span className="block text-[9px] text-cv-500 font-normal">today</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ALL_PERIODS.map((period) => (
              <tr key={period} className="border-b border-border-subtle/40 hover:bg-surface-200/20">
                <td className="px-3 py-1 text-slate-500 font-mono font-medium">{period}</td>
                {ALL_DAYS.map((day) => {
                  const val = getSection(day, period)
                  return (
                    <td key={day} className="px-1 py-1">
                      <select
                        value={val}
                        onFocus={loadSections}
                        onChange={(e) => setCell(day, period, e.target.value)}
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

      {/* Legend */}
      <div className="px-5 py-3 border-t border-border-subtle/50 flex items-center gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-cv-900/40 border border-cv-700/50 inline-block" />
          Section assigned
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-surface-200 border border-border-subtle inline-block" />
          Empty (no group)
        </span>
        <span className="ml-auto text-slate-700">Saving creates/updates class groups automatically</span>
      </div>
    </div>
  )
}
