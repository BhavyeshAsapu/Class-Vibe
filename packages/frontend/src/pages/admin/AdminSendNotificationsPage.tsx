import { useState, useEffect, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Send, Users, Building2, User, Search, CheckCircle,
  AlertCircle, Clock, Shield, Bell, X, RefreshCw,
} from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { adminApi } from '@/api'
import { Skeleton } from '@/components/ui/Skeleton'
import { clsx } from 'clsx'

type TargetMode = 'ORGANIZATIONS' | 'STUDENT'

export function AdminSendNotificationsPage() {
  const queryClient = useQueryClient()

  // Mode: Organization broadcast vs Specific Student
  const [targetMode, setTargetMode] = useState<TargetMode>('ORGANIZATIONS')
  const [orgScope, setOrgScope] = useState<'ALL' | 'SPECIFIC'>('ALL')
  const [selectedOrgId, setSelectedOrgId] = useState('')

  // Student search
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [selectedStudent, setSelectedStudent] = useState<any | null>(null)

  // Notification form
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [isSecurity, setIsSecurity] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (successTimerRef.current) clearTimeout(successTimerRef.current)
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
  }, [])

  // Fetch organizations (shared key with AdminOrganizationsPage / AdminUsersPage)
  const { data: orgsData } = useQuery({
    queryKey: ['admin-orgs'],
    queryFn: () => adminApi.getOrganizations() as any,
  })
  const orgs: any[] = Array.isArray(orgsData) ? orgsData : (orgsData?.organizations ?? [])

  // Student live search (debounced)
  const { data: searchResults, isFetching: isSearching } = useQuery({
    queryKey: ['admin-search-students', debouncedQuery],
    queryFn: () => adminApi.searchStudents(debouncedQuery) as any,
    enabled: targetMode === 'STUDENT' && debouncedQuery.trim().length >= 2 && !selectedStudent,
  })
  const students: any[] = Array.isArray(searchResults) ? searchResults : []

  // Recipient count preview
  const targetType =
    targetMode === 'STUDENT'
      ? 'USER'
      : orgScope === 'ALL'
        ? 'ALL_ORGANIZATIONS'
        : 'ORGANIZATION'

  const canCount =
    targetType === 'ALL_ORGANIZATIONS' ||
    (targetType === 'ORGANIZATION' && Boolean(selectedOrgId)) ||
    (targetType === 'USER' && Boolean(selectedStudent?._id))

  const { data: countData, isLoading: countLoading } = useQuery({
    queryKey: ['admin-recipient-count', targetType, selectedOrgId, selectedStudent?._id],
    queryFn: () =>
      adminApi.getRecipientCount({
        targetType,
        organizationId: targetType === 'ORGANIZATION' ? selectedOrgId : undefined,
        userId: targetType === 'USER' ? selectedStudent?._id : undefined,
      }) as any,
    enabled: canCount,
  })
  const estimatedCount = canCount && typeof countData?.count === 'number' ? countData.count : null

  // History query
  const { data: historyData, isLoading: historyLoading, refetch: refetchHistory, isFetching: historyFetching } = useQuery({
    queryKey: ['admin-notifications-history'],
    queryFn: () => adminApi.getNotificationHistory() as any,
  })
  const historyLogs: any[] = Array.isArray(historyData) ? historyData : []

  // Send Mutation
  const sendMutation = useMutation({
    mutationFn: () =>
      adminApi.sendNotification({
        targetType,
        organizationId: targetType === 'ORGANIZATION' ? selectedOrgId : undefined,
        userId: targetType === 'USER' ? selectedStudent?._id : undefined,
        title: title.trim(),
        body: body.trim(),
        isSecurity,
      }),
    onSuccess: (res: any) => {
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['admin-notifications-history'] })
      queryClient.invalidateQueries({ queryKey: ['admin-recipient-count'] })
      setTitle('')
      setBody('')
      setIsSecurity(false)
      setSelectedStudent(null)
      setSearchQuery('')
      setDebouncedQuery('')
      setSuccessMsg(res?.message || 'Notification sent successfully!')
      if (successTimerRef.current) clearTimeout(successTimerRef.current)
      successTimerRef.current = setTimeout(() => setSuccessMsg(''), 6000)
    },
    onError: (err: any) => {
      setSuccessMsg('')
      setErrorMsg(err?.response?.data?.error?.message || 'Failed to send notification')
    },
  })

  // Validation
  const canSend =
    Boolean(title.trim()) &&
    Boolean(body.trim()) &&
    (targetMode === 'ORGANIZATIONS'
      ? (orgScope === 'ALL' || Boolean(selectedOrgId))
      : Boolean(selectedStudent)) &&
    !sendMutation.isPending

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-6xl mx-auto w-full space-y-6 sm:space-y-8">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
            <Send size={20} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span>Send Notifications</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Broadcast official announcements to entire organizations or deliver direct notices to specific students
          </p>
        </div>
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div role="alert" className="p-3.5 sm:p-4 bg-red-500/15 border border-red-500/30 rounded-xl text-red-300 text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertCircle size={18} className="text-red-400 flex-shrink-0" aria-hidden="true" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error" className="text-red-400 hover:text-white flex-shrink-0">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Success Notification Banner */}
      {successMsg && (
        <div role="status" className="p-3.5 sm:p-4 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-emerald-300 text-sm flex items-center justify-between gap-3 shadow-sm animate-fade-in">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle size={18} className="text-emerald-400 flex-shrink-0" aria-hidden="true" />
            <span className="break-words">{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            aria-label="Dismiss notification"
            className="text-emerald-400 hover:text-white transition-colors flex-shrink-0"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Grid: Composer & History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left Column: Composer Form (7 cols) */}
        <div className="lg:col-span-7 card p-4 sm:p-6 space-y-5 sm:space-y-6">
          <div className="border-b border-border-subtle pb-4">
            <h2 className="text-sm font-semibold text-white">Compose Notification</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose your audience, enter the message, and dispatch immediately
            </p>
          </div>

          {/* 1. Target Audience Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
              1. Target Audience
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setTargetMode('ORGANIZATIONS')
                  setSelectedStudent(null)
                  setSearchQuery('')
                }}
                className={clsx(
                  'p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors',
                  targetMode === 'ORGANIZATIONS'
                    ? 'border-cv-500 bg-cv-950/40 text-white shadow-sm ring-1 ring-cv-500/50'
                    : 'border-border-subtle bg-surface-200/50 text-slate-400 hover:text-slate-200 hover:bg-surface-200'
                )}
              >
                <div className={clsx(
                  'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
                  targetMode === 'ORGANIZATIONS' ? 'bg-cv-500 text-white' : 'bg-surface-300 text-slate-400'
                )}>
                  <Building2 size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold">Organizations</p>
                  <p className="text-2xs text-slate-400 mt-0.5">All or specific organization</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTargetMode('STUDENT')}
                className={clsx(
                  'p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors',
                  targetMode === 'STUDENT'
                    ? 'border-cv-500 bg-cv-950/40 text-white shadow-sm ring-1 ring-cv-500/50'
                    : 'border-border-subtle bg-surface-200/50 text-slate-400 hover:text-slate-200 hover:bg-surface-200'
                )}
              >
                <div className={clsx(
                  'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
                  targetMode === 'STUDENT' ? 'bg-cv-500 text-white' : 'bg-surface-300 text-slate-400'
                )}>
                  <User size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold">Particular Student</p>
                  <p className="text-2xs text-slate-400 mt-0.5">Search student by name or email</p>
                </div>
              </button>
            </div>
          </div>

          {/* Target Audience Controls */}
          {targetMode === 'ORGANIZATIONS' ? (
            <div className="p-3.5 sm:p-4 bg-surface-200/60 rounded-xl border border-border-subtle space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:gap-4">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                  <input
                    type="radio"
                    name="orgScope"
                    checked={orgScope === 'ALL'}
                    onChange={() => {
                      setOrgScope('ALL')
                      setSelectedOrgId('')
                    }}
                    className="text-cv-500 focus:ring-cv-500"
                  />
                  <span>All Organizations (Global Broadcast)</span>
                </label>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
                  <input
                    type="radio"
                    name="orgScope"
                    checked={orgScope === 'SPECIFIC'}
                    onChange={() => {
                      setOrgScope('SPECIFIC')
                      if (orgs.length > 0 && !selectedOrgId) {
                        setSelectedOrgId(orgs[0]._id || orgs[0].id)
                      }
                    }}
                    className="text-cv-500 focus:ring-cv-500"
                  />
                  <span>Select Particular Organization</span>
                </label>
              </div>

              {orgScope === 'SPECIFIC' && (
                <div>
                  <label className="block text-2xs font-medium text-slate-400 mb-1">Select Organization</label>
                  <select
                    value={selectedOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                    className="input w-full text-xs py-2"
                  >
                    <option value="">Choose an organization…</option>
                    {orgs.map((o: any) => (
                      <option key={o._id || o.id} value={o._id || o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            /* Student Search Mode */
            <div className="p-4 bg-surface-200/60 rounded-xl border border-border-subtle space-y-3">
              <label className="block text-2xs font-medium text-slate-400">
                Search Student by Name or Email
              </label>

              {!selectedStudent ? (
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    aria-label="Search student by name or email"
                    value={searchQuery}
                    onChange={(e) => {
                      const val = e.target.value
                      setSearchQuery(val)
                      if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
                      searchTimerRef.current = setTimeout(() => setDebouncedQuery(val.trim()), 300)
                    }}
                    placeholder="e.g. John Doe, student@campus.edu…"
                    className="input w-full pl-9 text-xs"
                    autoFocus
                  />

                  {/* Autocomplete Results Dropdown */}
                  {searchQuery.trim().length >= 2 && (
                    <div className="mt-2 max-h-56 overflow-y-auto divide-y divide-border-subtle bg-surface-300 rounded-xl border border-border-default shadow-xl">
                      {isSearching ? (
                        <div className="p-3 text-center text-xs text-slate-400">Searching students…</div>
                      ) : students.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-500">
                          No active students found matching "{searchQuery}"
                        </div>
                      ) : (
                        students.map((st) => (
                          <button
                            key={st._id}
                            type="button"
                            onClick={() => {
                              setSelectedStudent(st)
                              setSearchQuery('')
                            }}
                            className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 text-left hover:bg-surface-200 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-surface-100 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 flex-shrink-0">
                                {(st.fullName || 'S').charAt(0).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-white truncate">{st.fullName}</p>
                                <p className="text-2xs text-slate-400 truncate">{st.email}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap sm:flex-shrink-0 pl-10 sm:pl-0">
                              <span className="badge badge-default text-2xs max-w-full truncate">{st.organizationName}</span>
                              <span className="badge badge-primary text-2xs">Year {st.year}</span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Selected Student Card */
                <div className="p-3 bg-cv-950/40 border border-cv-500/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-cv-500/20 border border-cv-500/40 flex items-center justify-center text-sm font-bold text-cv-300 flex-shrink-0">
                      {(selectedStudent.fullName || 'S').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{selectedStudent.fullName}</p>
                      <p className="text-2xs text-cv-300 truncate">{selectedStudent.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap">
                    <span className="badge badge-default text-2xs max-w-full truncate">{selectedStudent.organizationName}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedStudent(null)}
                      className="p-1.5 hover:bg-surface-300 rounded-lg text-slate-400 hover:text-white transition-colors"
                      aria-label="Select different student"
                      title="Select different student"
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Audience Summary Pill */}
          <div className="flex items-center justify-between text-xs px-3.5 py-2.5 bg-surface-200 rounded-lg text-slate-300">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Users size={14} className="text-cv-400" />
              <span>Audience Reach:</span>
            </span>
            <span className="font-semibold text-white">
              {countLoading ? (
                'Estimating…'
              ) : typeof estimatedCount === 'number' ? (
                `${estimatedCount} student${estimatedCount !== 1 ? 's' : ''}`
              ) : (
                '—'
              )}
            </span>
          </div>

          {/* 2. Notification Content */}
          <div className="space-y-4 pt-2">
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
              2. Notification Content
            </label>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label htmlFor="admin-notif-title" className="text-xs font-medium text-slate-300">Title</label>
                <span className="text-2xs text-slate-500">{title.length}/120</span>
              </div>
              <input
                id="admin-notif-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                placeholder="e.g. Campus Holiday Schedule, Exam Registration Reminder…"
                className="input w-full text-xs"
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label htmlFor="admin-notif-body" className="text-xs font-medium text-slate-300">Message / Body</label>
                <span className="text-2xs text-slate-500">{body.length}/500</span>
              </div>
              <textarea
                id="admin-notif-body"
                value={body}
                onChange={(e) => setBody(e.target.value.slice(0, 500))}
                placeholder="Write the notification message displayed to students…"
                rows={4}
                className="input w-full text-xs resize-none"
              />
            </div>

            {/* Notification Type / Priority */}
            <div className="flex items-center justify-between p-3 bg-surface-200/50 rounded-xl border border-border-subtle">
              <div className="flex items-center gap-2.5">
                <Shield size={16} className={isSecurity ? 'text-amber-400' : 'text-slate-400'} />
                <div>
                  <p className="text-xs font-semibold text-white">Security / Urgent Notice</p>
                  <p className="text-2xs text-slate-400">Highlights with priority indicator in student notifications</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={isSecurity}
                onChange={(e) => setIsSecurity(e.target.checked)}
                className="rounded border-slate-600 text-cv-500 focus:ring-cv-500 w-4 h-4 cursor-pointer"
              />
            </div>
          </div>

          {/* Dispatch Button */}
          <div className="pt-3 border-t border-border-subtle flex justify-end items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setTitle('')
                setBody('')
                setSelectedStudent(null)
                setSearchQuery('')
              }}
              className="btn-secondary btn-sm"
              disabled={sendMutation.isPending}
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => sendMutation.mutate()}
              disabled={!canSend}
              className="btn-primary btn-sm flex items-center gap-2 shadow-sm px-5"
            >
              <Send size={14} />
              <span>{sendMutation.isPending ? 'Sending Notification…' : 'Send Notification'}</span>
            </button>
          </div>
        </div>

        {/* Right Column: Live Preview & Sent History (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Live Preview Card */}
          <div className="card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
              <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Bell size={13} className="text-cv-400" />
                <span>Student Preview</span>
              </h3>
              <span className="text-2xs text-slate-500">Live preview</span>
            </div>

            <div className={clsx(
              'p-3.5 rounded-xl border transition-colors text-left',
              isSecurity
                ? 'bg-amber-950/20 border-amber-500/30'
                : 'bg-surface-200 border-border-subtle'
            )}>
              <div className="flex items-start gap-3">
                <div className={clsx(
                  'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                  isSecurity ? 'bg-amber-950 text-amber-400' : 'bg-cv-950 text-cv-400'
                )}>
                  {isSecurity ? <Shield size={15} /> : <Bell size={15} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-bold text-white truncate">
                      {title.trim() || 'Notification Title'}
                    </p>
                    <span className="badge badge-default text-[10px] py-0 px-1">Official</span>
                  </div>
                  <p className="text-2xs text-slate-300 mt-1 whitespace-pre-wrap line-clamp-3">
                    {body.trim() || 'Notification content will appear here exactly as the student sees it in their notification center…'}
                  </p>
                  <p className="text-2xs text-slate-500 mt-2">Just now</p>
                </div>
                <div className="w-2 h-2 rounded-full bg-cv-500 flex-shrink-0 mt-1" />
              </div>
            </div>
          </div>

          {/* Recent Sent History Log */}
          <div className="card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
              <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Clock size={13} className="text-cv-400" />
                <span>Sent Announcements Log</span>
              </h3>
              <button
                onClick={() => refetchHistory()}
                className="text-slate-400 hover:text-white transition-colors"
                title="Refresh log"
              >
                <RefreshCw size={13} className={historyFetching ? 'animate-spin' : ''} />
              </button>
            </div>

            {historyLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
              </div>
            ) : historyLogs.length === 0 ? (
              <div className="py-8 text-center text-slate-500">
                <Send size={24} className="mx-auto mb-2 text-slate-600" />
                <p className="text-xs">No sent announcements yet</p>
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1 divide-y divide-border-subtle/50">
                {historyLogs.map((log: any) => (
                  <div key={log._id} className="pt-2.5 first:pt-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-semibold text-white truncate">{log.title}</p>
                          {log.isSecurity && (
                            <span className="badge badge-warning text-[9px] py-0 px-1">Urgent</span>
                          )}
                        </div>
                        <p className="text-2xs text-slate-400 mt-0.5 line-clamp-2">{log.body}</p>
                        <div className="flex items-center gap-2 mt-1.5 text-2xs text-slate-500 flex-wrap">
                          <span className="text-cv-300 font-medium">To: {log.targetSummary}</span>
                          <span>·</span>
                          <span>{log.recipientCount} recipient{log.recipientCount !== 1 ? 's' : ''}</span>
                          <span>·</span>
                          <span>{formatDistanceToNow(parseISO(log.createdAt), { addSuffix: true })}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

