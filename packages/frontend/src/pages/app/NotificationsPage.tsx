import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Bell, CheckCheck, Shield, MessageSquare, UserPlus, BookOpen,
  CheckCircle, XCircle, GraduationCap, Users, Megaphone, ArrowLeft,
} from 'lucide-react'
import { formatDistanceToNow, parseISO } from 'date-fns'
import { notificationsApi } from '@/api'
import { useNotificationStore, useUIStore } from '@/store'
import type { Notification } from '@/types'
import { Skeleton } from '@/components/ui/Skeleton'

const NOTIF_ICONS: Record<string, any> = {
  ADMIN_ANNOUNCEMENT: Megaphone,
  SYSTEM: Bell,
  SECURITY_ALERT: Shield,
  ACADEMIC_HELP_ACCEPTED: CheckCircle,
  ACADEMIC_HELP_REJECTED: XCircle,
  ACADEMIC_HELP_REQUEST: GraduationCap,
  NEW_CLASS_GROUP_MESSAGE: Users,
  ACCOUNT_STATUS_CHANGE: Shield,
  message: MessageSquare,
  friend_request: UserPlus,
  academic_help: BookOpen,
  security: Shield,
}

export function NotificationsPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { setUnreadCount } = useNotificationStore()
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.getAll() as any,
  })

  const notifications: Notification[] = Array.isArray(data) ? data : (data as any)?.data ?? []

  const markAllMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      setUnreadCount(0)
    },
  })

  const markOneMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      notificationsApi.getUnreadCount().then((r: any) => setUnreadCount(r?.count ?? 0)).catch(() => { })
    },
  })

  const handleNotificationClick = (notif: Notification) => {
    if (!notif.isRead) {
      markOneMutation.mutate(notif._id)
    }
    if (
      notif.type === 'ACADEMIC_HELP_ACCEPTED' ||
      notif.type === 'ACADEMIC_HELP_REJECTED' ||
      notif.resourceType === 'AcademicHelpRequest'
    ) {
      navigate('/academic-help')
    } else if (notif.type === 'NEW_CLASS_GROUP_MESSAGE') {
      navigate('/class-groups')
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 sm:mb-6">
          <h1 className="text-lg sm:text-xl font-semibold text-white flex items-center gap-2 min-w-0">
            {mobileNavPlacement === 'BOTTOM' && (
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                aria-label="Back to Dashboard"
                className="md:hidden inline-flex items-center justify-center w-10 h-10 -ml-2 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500"
              >
                <ArrowLeft size={20} aria-hidden="true" />
              </button>
            )}
            <Bell size={20} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">Notifications</span>
          </h1>
          {notifications.some((n) => !n.isRead) && (
            <button
              type="button"
              onClick={() => markAllMutation.mutate()}
              className="btn-secondary btn-sm w-full sm:w-auto min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 flex-shrink-0"
              disabled={markAllMutation.isPending}
            >
              <CheckCheck size={14} aria-hidden="true" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-2.5 sm:space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-16 rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <div className="card p-8 sm:p-10 text-center space-y-3">
            <Bell size={32} className="text-red-400/70 mx-auto" aria-hidden="true" />
            <p className="text-sm text-red-400">Failed to load notifications.</p>
            <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">
              Retry
            </button>
          </div>
        ) : notifications.length === 0 ? (
          <div className="card p-8 sm:p-10 text-center">
            <Bell size={32} className="text-slate-600 mx-auto mb-3" aria-hidden="true" />
            <p className="text-sm text-slate-500">You're all caught up!</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((notif) => {
              const Icon = NOTIF_ICONS[notif.type] || Bell
              const isAdminNotice =
                notif.type === 'ADMIN_ANNOUNCEMENT' ||
                notif.resourceType === 'AdminAnnouncement' ||
                notif.type === 'SYSTEM'
              const isHelpAccepted = notif.type === 'ACADEMIC_HELP_ACCEPTED'
              const isHelpRejected = notif.type === 'ACADEMIC_HELP_REJECTED'

              return (
                <button
                  key={notif._id}
                  type="button"
                  onClick={() => handleNotificationClick(notif)}
                  className={`w-full flex items-start gap-3 sm:gap-3.5 p-3.5 sm:p-4 min-h-[68px] rounded-xl text-left transition-colors hover:bg-surface-200 border focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset ${
                    notif.isRead
                      ? 'border-transparent bg-surface-100/50'
                      : notif.isSecurity
                      ? 'border-amber-500/30 bg-amber-950/20 shadow-sm'
                      : isAdminNotice
                        ? 'border-cv-500/30 bg-cv-950/20 shadow-sm'
                        : isHelpAccepted
                          ? 'border-emerald-500/30 bg-emerald-950/20 shadow-sm'
                          : 'border-border-subtle bg-surface-100'
                    }`}
                >
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${notif.isSecurity
                      ? 'bg-amber-950 text-amber-400 border border-amber-500/30'
                      : isAdminNotice
                        ? 'bg-cv-950 text-cv-400 border border-cv-500/30'
                        : isHelpAccepted
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-500/30'
                          : isHelpRejected
                            ? 'bg-rose-950 text-rose-400 border border-rose-500/30'
                            : 'bg-cv-950 text-cv-400'
                      }`}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p
                        className={`text-sm break-words ${
                          notif.isRead ? 'text-slate-400' : 'text-slate-100 font-semibold'
                        }`}
                      >
                        {notif.title}
                      </p>
                      {isAdminNotice && (
                        <span className="badge badge-primary text-[10px] py-0 px-1.5 flex-shrink-0">
                          Admin Announcement
                        </span>
                      )}
                      {notif.isSecurity && (
                        <span className="badge badge-warning text-[10px] py-0 px-1.5 flex-shrink-0">
                          Urgent Notice
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1 whitespace-pre-wrap break-words">{notif.body}</p>
                    <p className="text-2xs text-slate-500 mt-1.5">
                      {(() => {
                        try {
                          const d = parseISO(notif.createdAt)
                          return Number.isNaN(d.getTime()) ? '' : formatDistanceToNow(d, { addSuffix: true })
                        } catch {
                          return ''
                        }
                      })()}
                    </p>
                  </div>
                  {!notif.isRead && (
                    <div
                      className={`w-2 h-2 rounded-full flex-shrink-0 mt-1.5 ${notif.isSecurity
                        ? 'bg-amber-400 shadow-sm shadow-amber-400/50'
                        : isHelpAccepted
                          ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50'
                          : 'bg-cv-500'
                        }`}
                    >
                      <span className="sr-only">Unread</span>
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
