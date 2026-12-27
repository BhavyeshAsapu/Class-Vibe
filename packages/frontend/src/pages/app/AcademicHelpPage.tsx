import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  GraduationCap, Plus, Clock, CheckCircle, XCircle, Send,
  User, Users, X, Eye, MessageSquare, Check, Star, ArrowLeft,
} from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { academicHelpApi, timetableApi, directChatsApi, resolveAssetUrl } from '@/api'
import { useAuthStore, useNotificationStore, useUIStore } from '@/store'
import type { AcademicHelpRequest, TimetableSlot, SectionCode } from '@/types'
import { Skeleton } from '@/components/ui/Skeleton'
import { clsx } from 'clsx'

const STATUS_CFG = {
  PENDING: { label: 'Pending', color: 'badge-warning', Icon: Clock },
  OPEN: { label: 'Open', color: 'badge-success', Icon: Clock },
  ACCEPTED: { label: 'Accepted', color: 'badge-primary', Icon: CheckCircle },
  REJECTED: { label: 'Rejected', color: 'badge-danger', Icon: XCircle },
  CANCELLED: { label: 'Cancelled', color: 'badge-muted', Icon: XCircle },
  COMPLETED: { label: 'Completed', color: 'badge-muted', Icon: CheckCircle },
} as const

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CFG[status as keyof typeof STATUS_CFG] ?? { label: status, color: 'badge-muted', Icon: Clock }
  return (
    <span className={`badge ${cfg.color} flex items-center gap-1`}>
      <cfg.Icon size={10} /> {cfg.label}
    </span>
  )
}

// ── Preview Modal: Classmates in Timetable Slot ────────────────────────────────
function ClassmatesPreviewModal({
  students,
  onClose,
}: {
  students: any[]
  onClose(): void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="card w-full max-w-md max-h-[85dvh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Users size={16} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">Available Classmates</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {students.length} classmate{students.length !== 1 ? 's' : ''} in this timetable slot
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border-subtle p-2">
          {students.map((st: any) => (
            <div
              key={st._id || st.id}
              className="flex items-center gap-3 p-3 hover:bg-surface-200/50 rounded-lg transition-colors"
            >
              <div className="relative flex-shrink-0">
                <div className="w-9 h-9 rounded-full bg-surface-200 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden">
                  {st.profileImageUrl ? (
                    <img src={resolveAssetUrl(st.profileImageUrl)} alt={st.fullName} className="w-full h-full object-cover" />
                  ) : (
                    (st.fullName || 'U').charAt(0).toUpperCase()
                  )}
                </div>
                {st.isOnline && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-white truncate">
                  {st.fullName}
                </p>
                <p className="text-xs text-slate-400 truncate">{st.email}</p>
              </div>
              {st.year && (
                <span className="badge badge-default text-xs flex-shrink-0">Year {st.year}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── User Profile Modal for Academic Help ──────────────────────────────────────
function HelpUserProfileModal({
  user,
  onClose,
  onMessage,
}: {
  user: any
  onClose(): void
  onMessage(userId: string): void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="card w-full max-w-sm overflow-hidden p-5 sm:p-6 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-2.5 right-2.5 inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="relative mb-3">
            <div className="w-16 h-16 rounded-full bg-cv-800 border-2 border-cv-600 flex items-center justify-center text-xl font-bold text-cv-200 overflow-hidden">
              {user?.profileImageUrl ? (
                <img src={resolveAssetUrl(user.profileImageUrl)} alt={user.fullName} className="w-full h-full object-cover" />
              ) : (
                (user?.fullName || 'U').charAt(0).toUpperCase()
              )}
            </div>
            {user?.isOnline && (
              <span className="absolute bottom-1 right-1 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
            )}
          </div>

          <h3 className="text-base font-bold text-white">{user?.fullName || 'Classmate'}</h3>
          <p className="text-xs text-cv-400 mt-0.5">{user?.email}</p>

          <div className="flex items-center gap-2 mt-2">
            {user?.year && (
              <span className="badge badge-primary text-xs flex items-center gap-1">
                <GraduationCap size={12} /> Year {user.year}
              </span>
            )}
            <span
              className={clsx(
                'badge text-xs',
                user?.isOnline ? 'badge-success' : 'badge-muted'
              )}
            >
              {user?.isOnline ? 'Online' : 'Offline'}
            </span>
          </div>

          {user?.bio && (
            <p className="text-xs text-slate-300 mt-3 px-3 py-2 bg-surface-200 rounded-lg w-full text-left">
              {user.bio}
            </p>
          )}

          <div className="w-full mt-5">
            <button
              type="button"
              onClick={() => onMessage(user._id || user.id)}
              className="btn btn-primary w-full py-2.5 min-h-[44px] flex items-center justify-center gap-2 text-sm shadow-sm"
            >
              <MessageSquare size={15} aria-hidden="true" />
              <span>Send Direct Message</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── New Request Modal ─────────────────────────────────────────────────────────
function NewRequestModal({ onClose }: { onClose(): void }) {
  const queryClient = useQueryClient()
  const [subject, setSubject] = useState('')
  const [topic, setTopic] = useState('')
  const [message, setMessage] = useState('')
  const [mode, setMode] = useState<'timetable' | 'direct'>('timetable')
  const [day, setDay] = useState('')
  const [period, setPeriod] = useState('')
  const [sectionCode, setSectionCode] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [showMembersPreview, setShowMembersPreview] = useState(false)

  // Sections from user's timetable and org section codes
  const { data: timetableData } = useQuery({
    queryKey: ['my-timetable'],
    queryFn: () => timetableApi.getTimetable() as any,
  })
  const slots: TimetableSlot[] = timetableData?.slots ?? []

  const { data: sectionsData } = useQuery({
    queryKey: ['timetable-sections'],
    queryFn: () => timetableApi.getSections() as any,
  })
  const sections: SectionCode[] = Array.isArray(sectionsData) ? sectionsData : []

  // Unique sorted section codes
  const sectionOptions = Array.from(
    new Set([
      ...slots.map((s) => s.sectionCode),
      ...sections.map((s: any) => s.code),
    ])
  ).filter(Boolean).sort()

  // Classmates matching timetable filters
  const { data: students, isLoading: studentsLoading } = useQuery<any[]>({
    queryKey: ['help-students', day, period, sectionCode],
    queryFn: () => academicHelpApi.findStudents({
      day: day || undefined,
      period: period ? Number(period) : undefined,
      sectionCode: sectionCode || undefined,
    }) as any,
  })

  const studentList = Array.isArray(students) ? students : []

  const createMut = useMutation({
    mutationFn: () => academicHelpApi.createRequest({
      subject: subject.trim(),
      topic: topic.trim(),
      message: message.trim(),
      ...(mode === 'direct' ? { targetUserId: selectedStudentId } : {
        day: day || undefined,
        period: period ? Number(period) : undefined,
        sectionCode: sectionCode || undefined,
      }),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['academic-help'] })
      onClose()
    },
  })

  // Validation:
  // Timetable broadcast mode: subject, topic, message
  // Specific person mode: subject, topic, message AND selectedStudentId
  const canSubmit =
    Boolean(subject.trim()) &&
    Boolean(topic.trim()) &&
    Boolean(message.trim()) &&
    (mode === 'timetable' || Boolean(selectedStudentId))

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
        <div className="card w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:p-5 border-b border-border-subtle flex-shrink-0">
            <h2 className="text-base font-semibold text-white flex items-center gap-2 min-w-0">
              <GraduationCap size={16} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">New Help Request</span>
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Subject / Course</label>
              <input
                className="input w-full min-h-[42px] sm:min-h-0"
                placeholder="e.g. Mathematics, Physics, Data Structures…"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Topic</label>
              <input
                className="input w-full min-h-[42px] sm:min-h-0"
                placeholder="e.g. Integration, Dynamic Programming, Thermodynamics…"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Message</label>
              <textarea
                className="input w-full min-h-[88px] resize-none"
                placeholder="Describe what concepts or problems you need help with…"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            {/* Mode toggle */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-2">Send to</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode('timetable')
                    setSelectedStudentId('')
                  }}
                  className={clsx(
                    'w-full btn-sm min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 transition-colors',
                    mode === 'timetable' ? 'btn-primary shadow-sm' : 'btn-secondary'
                  )}
                >
                  <Users size={13} aria-hidden="true" />
                  <span>Classmates (timetable)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('direct')}
                  className={clsx(
                    'w-full btn-sm min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 transition-colors',
                    mode === 'direct' ? 'btn-primary shadow-sm' : 'btn-secondary'
                  )}
                >
                  <User size={13} aria-hidden="true" />
                  <span>Specific person</span>
                </button>
              </div>
            </div>

            {/* Timetable filter dropdowns (available for both modes) */}
            <div className="space-y-3 p-3.5 bg-surface-200 rounded-xl border border-border-subtle">
              <p className="text-xs font-medium text-slate-300">
                Filter timetable slot:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Day</label>
                  <select
                    className="input text-xs w-full py-2 sm:py-1.5 min-h-[42px] sm:min-h-0"
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  >
                    <option value="">Any day</option>
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Period</label>
                  <select
                    className="input text-xs w-full py-2 sm:py-1.5 min-h-[42px] sm:min-h-0"
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                  >
                    <option value="">Any period</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((p) => (
                      <option key={p} value={p}>Period {p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Section</label>
                  <select
                    className="input text-xs w-full py-2 sm:py-1.5 min-h-[42px] sm:min-h-0"
                    value={sectionCode}
                    onChange={(e) => setSectionCode(e.target.value)}
                  >
                    <option value="">Any section</option>
                    {sectionOptions.map((code) => (
                      <option key={code} value={code}>{code}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Mode A: Classmates preview with count and Eye symbol */}
              {mode === 'timetable' && (
                <div className="pt-1">
                  {studentsLoading ? (
                    <p className="text-xs text-slate-500">Checking available classmates…</p>
                  ) : studentList.length === 0 ? (
                    <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg text-center">
                      <p className="text-xs text-amber-400 font-medium">No classmates available in this slot</p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-surface-300/60 rounded-lg border border-border-subtle">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 flex-shrink-0" />
                        <span className="text-xs text-emerald-400 font-medium">
                          {studentList.length} matching classmate{studentList.length !== 1 ? 's' : ''} found
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowMembersPreview(true)}
                        className="btn-secondary btn-xs min-h-[36px] sm:min-h-0 flex items-center gap-1.5 text-cv-300 hover:text-white flex-shrink-0"
                        title="View matching classmates"
                      >
                        <Eye size={13} aria-hidden="true" />
                        <span>View members</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Mode B: Specific person selection list */}
              {mode === 'direct' && (
                <div className="pt-2 border-t border-border-subtle/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-300">
                      Select a student:
                    </label>
                    {selectedStudentId && (
                      <span className="text-2xs text-cv-400 font-medium flex items-center gap-1 flex-shrink-0">
                        <Check size={11} aria-hidden="true" /> 1 selected
                      </span>
                    )}
                  </div>

                  {studentsLoading ? (
                    <div className="space-y-2">
                      {[1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full rounded-lg" />)}
                    </div>
                  ) : studentList.length === 0 ? (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-center">
                      <p className="text-xs text-amber-400 font-medium">No classmates available in this slot</p>
                    </div>
                  ) : (
                    <div className="max-h-52 overflow-y-auto space-y-1 pr-1 divide-y divide-border-subtle/40">
                      {studentList.map((st: any) => {
                        const isSelected = selectedStudentId === String(st._id || st.id)
                        return (
                          <button
                            key={st._id || st.id}
                            type="button"
                            onClick={() => setSelectedStudentId(String(st._id || st.id))}
                            className={clsx(
                              'w-full flex items-center justify-between gap-2 p-2.5 min-h-[52px] rounded-lg border text-left transition-colors',
                              isSelected
                                ? 'bg-cv-900/60 border-cv-500 text-white shadow-sm'
                                : 'border-transparent hover:bg-surface-300/60 text-slate-300'
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-surface-300 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 flex-shrink-0 overflow-hidden">
                                {st.profileImageUrl ? (
                                  <img src={resolveAssetUrl(st.profileImageUrl)} alt={st.fullName} className="w-full h-full object-cover" />
                                ) : (
                                  (st.fullName || 'U').charAt(0).toUpperCase()
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold truncate text-white">
                                  {st.fullName}
                                </p>
                                <p className="text-2xs text-slate-400 truncate">
                                  {st.email}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              {st.year && (
                                <span className="hidden sm:inline-flex badge badge-default text-2xs">Year {st.year}</span>
                              )}
                              <div className={clsx(
                                'w-4 h-4 rounded-full border flex items-center justify-center transition-colors',
                                isSelected ? 'border-cv-400 bg-cv-500 text-white' : 'border-slate-500'
                              )}>
                                {isSelected && <Check size={10} strokeWidth={3} />}
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="px-4 py-3.5 sm:p-5 border-t border-border-subtle flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 sm:justify-end sm:items-center flex-shrink-0 bg-surface-100">
            {mode === 'direct' && !selectedStudentId && (
              <span className="text-2xs text-slate-500 text-center sm:text-left sm:mr-auto">
                Please select a student above
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary btn-sm w-full sm:w-auto min-h-[42px] sm:min-h-0"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => createMut.mutate()}
              disabled={!canSubmit || createMut.isPending}
              className="btn-primary btn-sm w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Send size={13} aria-hidden="true" />
              <span>{createMut.isPending ? 'Sending…' : 'Send Request'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Classmates preview modal */}
      {showMembersPreview && (
        <ClassmatesPreviewModal
          students={studentList}
          onClose={() => setShowMembersPreview(false)}
        />
      )}
    </>
  )
}

// ── Request Card ──────────────────────────────────────────────────────────────
function RequestCard({
  req,
  userId,
  onAccept,
  onReject,
  onCancel,
  onResolve,
  onViewProfile,
  onStartDirectChat,
}: {
  req: AcademicHelpRequest
  userId?: string
  onAccept(id: string): void
  onReject(id: string): void
  onCancel(id: string): void
  onResolve?(id: string): void
  onViewProfile(user: any): void
  onStartDirectChat(targetUserId: string): void
}) {
  const isRequester =
    (req.requesterId as any)?._id === userId ||
    (req.requesterId as any)?.id === userId ||
    req.requesterId === userId

  const other: any = isRequester
    ? (typeof req.targetUserId === 'object' ? req.targetUserId : null)
    : (typeof req.requesterId === 'object' ? req.requesterId : null)

  const isAccepted = req.status === 'ACCEPTED'

  return (
    <div className="card p-3.5 sm:p-4 space-y-3 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-sm font-semibold text-white break-words">{req.subject}</span>
            <span className="text-xs text-slate-500">·</span>
            <span className="text-xs text-slate-300 font-medium break-words">{req.topic}</span>
            <StatusBadge status={req.status} />
          </div>
          <p className="text-xs text-slate-400 mb-2 whitespace-pre-wrap break-words">{req.message}</p>

          {/* Slot reference badge if timetable constrained */}
          {(req.day || req.period || req.sectionCode) && (
            <div className="flex items-center gap-1.5 text-2xs text-cv-400 mb-1.5 flex-wrap">
              <span className="font-medium text-slate-400">Timetable slot:</span>
              {req.day && <span>{req.day}</span>}
              {req.period && <span>· Period {req.period}</span>}
              {req.sectionCode && <span>· Sec {req.sectionCode}</span>}
            </div>
          )}

          <p className="text-2xs text-slate-500">
            {isRequester ? '→ Sent ' : '← Received '}
            {formatDistanceToNow(parseISO(req.createdAt), { addSuffix: true })}
          </p>
        </div>

        {/* Actions for Pending */}
        {((!isRequester && req.status === 'PENDING') || (isRequester && (['PENDING', 'OPEN'] as string[]).includes(req.status))) && (
          <div className="flex flex-row sm:flex-col gap-2 sm:gap-1.5 flex-shrink-0 w-full sm:w-auto">
            {!isRequester && req.status === 'PENDING' && (
              <>
                <button
                  type="button"
                  onClick={() => onAccept(req._id)}
                  className="btn-primary btn-xs px-3 min-h-[40px] sm:min-h-0 flex-1 sm:flex-none shadow-sm"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => onReject(req._id)}
                  className="btn-danger btn-xs px-3 min-h-[40px] sm:min-h-0 flex-1 sm:flex-none"
                >
                  Reject
                </button>
              </>
            )}
            {isRequester && (['PENDING', 'OPEN'] as string[]).includes(req.status) && (
              <button
                type="button"
                onClick={() => onCancel(req._id)}
                className="btn-secondary btn-xs px-3 min-h-[40px] sm:min-h-0 flex-1 sm:flex-none"
              >
                Cancel
              </button>
            )}
          </div>
        )}
      </div>

      {/* Accepted Status: Both users see each other's profile, karma badge, and actions */}
      {isAccepted && other && (
        <div className="pt-3 border-t border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-200/40 -mx-3.5 sm:-mx-4 -mb-3.5 sm:-mb-4 p-3 rounded-b-xl">
          <button
            type="button"
            onClick={() => onViewProfile(other)}
            className="flex items-center gap-2.5 text-left group min-w-0"
            title="Click to view profile"
          >
            <div className="relative flex-shrink-0">
              <div className="w-8 h-8 rounded-full bg-surface-300 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 group-hover:ring-2 group-hover:ring-cv-400 transition-shadow overflow-hidden">
                {other.profileImageUrl ? (
                  <img src={resolveAssetUrl(other.profileImageUrl)} alt={other.fullName} className="w-full h-full object-cover" />
                ) : (
                  (other.fullName || 'U').charAt(0).toUpperCase()
                )}
              </div>
              {other.isOnline && (
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border border-surface-100" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-xs font-semibold text-white group-hover:text-cv-300 truncate transition-colors">
                  {other.fullName || 'Classmate'}
                </p>
                {other.helpKarma !== undefined && other.helpKarma > 0 && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center gap-0.5 font-medium">
                    <Star size={9} className="fill-amber-400" /> {other.helpKarma} Karma
                  </span>
                )}
              </div>
              <p className="text-2xs text-slate-400 truncate">{other.email}</p>
            </div>
          </button>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto sm:ml-auto">
            {isRequester && (
              req.isResolved ? (
                <span className="badge badge-success text-[10px] flex items-center gap-1">
                  <CheckCircle size={11} aria-hidden="true" /> Resolved
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onResolve && onResolve(req._id)}
                  className="btn-secondary btn-xs min-h-[40px] sm:min-h-0 flex-1 sm:flex-none flex items-center justify-center gap-1 text-amber-300 border-amber-500/30 hover:bg-amber-500/10"
                  title="Mark as resolved and award +10 Karma points to your peer helper"
                >
                  <Star size={11} className="text-amber-400 fill-amber-400 flex-shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">Resolve (+10)</span>
                  <span className="hidden sm:inline">Mark Resolved (+10 Karma)</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => onStartDirectChat(other._id || other.id)}
              className="btn-primary btn-xs min-h-[40px] sm:min-h-0 flex-1 sm:flex-none flex items-center justify-center gap-1.5 flex-shrink-0 shadow-sm"
              title="Message in personal chats"
            >
              <MessageSquare size={12} aria-hidden="true" />
              <span>Message</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Main Academic Help Page ───────────────────────────────────────────────────
export function AcademicHelpPage() {
  const { user } = useAuthStore()
  const { setAcademicHelpUnreadCount } = useNotificationStore()
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const myId = user?._id ?? user?.id

  const [tab, setTab] = useState<'incoming' | 'sent'>('incoming')
  const [showNew, setShowNew] = useState(false)
  const [profileModalUser, setProfileModalUser] = useState<any | null>(null)

  const { data, isLoading, isError: helpError, refetch: refetchHelp } = useQuery<AcademicHelpRequest[]>({
    queryKey: ['academic-help'],
    queryFn: () => academicHelpApi.getRequests() as any,
    refetchInterval: 60_000,
  })

  const requests: AcademicHelpRequest[] = Array.isArray(data) ? data : []

  const incoming = requests.filter((r) => {
    const rid = (r.requesterId as any)?._id ?? (r.requesterId as any)?.id ?? r.requesterId
    return String(rid) !== String(myId)
  })

  const sent = requests.filter((r) => {
    const rid = (r.requesterId as any)?._id ?? (r.requesterId as any)?.id ?? r.requesterId
    return String(rid) === String(myId)
  })

  // 1. Pending incoming requests count
  const pendingIncomingCount = incoming.filter((r) => r.status === 'PENDING').length

  // 2. Unseen accepted sent requests count (requests I sent that a classmate accepted)
  const unseenAcceptedSent = sent.filter((r) => {
    if (r.status !== 'ACCEPTED') return false
    if (!r.requesterSeenAt) return true
    if (r.respondedAt && new Date(r.requesterSeenAt) < new Date(r.respondedAt)) return true
    return false
  })
  const unseenAcceptedSentCount = unseenAcceptedSent.length

  // Total Academic Help unread notifications (incoming requests + accepted sent requests)
  const totalHelpUnread = pendingIncomingCount + unseenAcceptedSentCount

  // Sync with global store so sidebar badge reflects both pending incoming & accepted sent requests
  useEffect(() => {
    setAcademicHelpUnreadCount(totalHelpUnread)
  }, [totalHelpUnread, setAcademicHelpUnreadCount])

  const markSentSeenMut = useMutation({
    mutationFn: () => academicHelpApi.markSentAsSeen(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['academic-help'] })
    },
  })

  // When viewing Sent tab with unseen accepted requests, automatically mark them as seen
  useEffect(() => {
    if (tab === 'sent' && unseenAcceptedSentCount > 0) {
      markSentSeenMut.mutate()
    }
  }, [tab, unseenAcceptedSentCount])

  const respondMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'ACCEPT' | 'REJECT' }) =>
      academicHelpApi.respond(id, action),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['academic-help'] }),
  })

  const cancelMut = useMutation({
    mutationFn: (id: string) => academicHelpApi.cancel(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['academic-help'] }),
  })

  const resolveMut = useMutation({
    mutationFn: (id: string) => academicHelpApi.resolveRequest(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['academic-help'] })
      queryClient.invalidateQueries({ queryKey: ['me'] })
    },
  })

  // Start or open personal chat with classmate
  const startDirectChatMut = useMutation({
    mutationFn: (targetUserId: string) => directChatsApi.getOrCreateChat(targetUserId) as Promise<any>,
    onSuccess: (chat: any) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      setProfileModalUser(null)
      const chatId = chat?._id ?? chat?.id
      navigate(chatId ? `/personal-chats?chat=${encodeURIComponent(String(chatId))}` : '/personal-chats')
    },
  })

  const handleStartDirectChat = (targetUserId: string) => {
    if (String(targetUserId) === String(myId)) return
    startDirectChatMut.mutate(targetUserId)
  }

  const displayed = tab === 'incoming' ? incoming : sent

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 sm:mb-6">
          <div className="flex items-start gap-1.5 min-w-0">
            {mobileNavPlacement === 'BOTTOM' && (
              <button
                type="button"
                onClick={() => navigate('/profile')}
                aria-label="Back to Profile"
                className="md:hidden inline-flex items-center justify-center w-10 h-10 -ml-2 -mt-1 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
              >
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2">
                <GraduationCap size={20} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
                <span>Academic Help</span>
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Request peer tutoring or help classmates with subjects
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="btn-primary btn-sm w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 shadow-sm flex-shrink-0"
          >
            <Plus size={14} aria-hidden="true" />
            <span>New Request</span>
          </button>
        </div>

        {/* Tabs with notification badge on Incoming */}
        <div className="flex gap-1 mb-5 bg-surface-200 p-1 rounded-xl" role="tablist" aria-label="Help request tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'incoming'}
            onClick={() => setTab('incoming')}
            className={clsx(
              'flex-1 py-2 min-h-[42px] sm:min-h-0 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2',
              tab === 'incoming' ? 'bg-surface-100 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <span>Incoming</span>
            {pendingIncomingCount > 0 ? (
              <span className="min-w-[18px] h-[18px] rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 shadow-sm">
                {pendingIncomingCount > 99 ? '99+' : pendingIncomingCount}
              </span>
            ) : (
              <span className="text-xs text-slate-500">({incoming.length})</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sent'}
            onClick={() => setTab('sent')}
            className={clsx(
              'flex-1 py-2 min-h-[42px] sm:min-h-0 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2',
              tab === 'sent' ? 'bg-surface-100 text-white shadow' : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <span>Sent</span>
            {unseenAcceptedSentCount > 0 ? (
              <span className="min-w-[18px] h-[18px] rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center px-1.5 shadow-sm">
                {unseenAcceptedSentCount} accepted
              </span>
            ) : (
              <span className="text-xs text-slate-500">({sent.length})</span>
            )}
          </button>
        </div>

        {/* Requests List */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
          </div>
        ) : helpError ? (
          <div className="card p-8 text-center space-y-3">
            <p className="text-sm text-red-400">Failed to load academic help requests.</p>
            <button type="button" onClick={() => refetchHelp()} className="btn-secondary btn-sm">
              Retry
            </button>
          </div>
        ) : displayed.length === 0 ? (
          <div className="card p-12 text-center">
            <GraduationCap size={36} className="text-slate-700 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-400">
              {tab === 'incoming' ? 'No incoming help requests' : 'You haven’t sent any requests yet'}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {tab === 'incoming'
                ? 'When classmates request help matching your timetable, they will appear here.'
                : 'Click "New Request" above to ask classmates for academic support.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayed.map((req) => (
              <RequestCard
                key={req._id}
                req={req}
                userId={myId}
                onAccept={(id) => respondMut.mutate({ id, action: 'ACCEPT' })}
                onReject={(id) => respondMut.mutate({ id, action: 'REJECT' })}
                onCancel={(id) => cancelMut.mutate(id)}
                onResolve={(id) => resolveMut.mutate(id)}
                onViewProfile={(u) => setProfileModalUser(u)}
                onStartDirectChat={(targetId) => handleStartDirectChat(targetId)}
              />
            ))}
          </div>
        )}
      </div>

      {/* New Request Modal */}
      {showNew && <NewRequestModal onClose={() => setShowNew(false)} />}

      {/* Profile Modal */}
      {profileModalUser && (
        <HelpUserProfileModal
          user={profileModalUser}
          onClose={() => setProfileModalUser(null)}
          onMessage={(targetId) => handleStartDirectChat(targetId)}
        />
      )}
    </div>
  )
}
