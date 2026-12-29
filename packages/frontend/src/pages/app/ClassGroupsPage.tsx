import { useOutbox } from '@/hooks/useOutbox'
import { mergeRows, type Row } from '@/hooks/messageMerge'
import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { classGroupsApi, directChatsApi, resolveAssetUrl } from '@/api'
import { useAuthStore, useNotificationStore } from '@/store'
import { useSocket } from '@/hooks/useSocket'
import { useIsMobile } from '@/hooks/useIsMobile'
import type { ClassGroup, ClassGroupMessage, GroupMember } from '@/types'
import {
  Users,
  MessageSquare,
  Send,
  Hash,
  GraduationCap,
  X,
  ArrowLeft,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/Skeleton'
import { format } from 'date-fns'

/** Format a day string — handles both "Monday" and "MON" */
function formatDay(day: string): string {
  const abbrev: Record<string, string> = {
    MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday',
    FRI: 'Friday', SAT: 'Saturday', SUN: 'Sunday',
  }
  return abbrev[day?.toUpperCase?.()] ?? day ?? '—'
}

/** Short label for the sidebar list */
function shortDay(day: string): string {
  const short: Record<string, string> = {
    Monday: 'Mon', Tuesday: 'Tue', Wednesday: 'Wed', Thursday: 'Thu',
    Friday: 'Fri', Saturday: 'Sat', Sunday: 'Sun',
    MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu',
    FRI: 'Fri', SAT: 'Sat', SUN: 'Sun',
  }
  return short[day] ?? day
}

function groupTitle(group: ClassGroup): string {
  return `${formatDay(group.day)} · Period ${group.period} · ${group.sectionCode}`
}

function safeFormatTime(value?: string): string {
  if (!value) return ''
  try {
    const d = new Date(value)
    if (Number.isNaN(d.getTime())) return ''
    return format(d, 'h:mm a')
  } catch {
    return ''
  }
}

type ActiveGroup = ClassGroup | null

// ─── Main Class Groups Page ───────────────────────────────────────────────────
export function ClassGroupsPage() {
  const { user } = useAuthStore()
  const { setGroupUnreadCount } = useNotificationStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const isMobile = useIsMobile()
  const myId = user?._id ?? user?.id

  const urlGroupId = searchParams.get('group')
  const [desktopGroupId, setDesktopGroupId] = useState<string | null>(null)
  const [profileModalUser, setProfileModalUser] = useState<any | null>(null)
  const [showMembersGroup, setShowMembersGroup] = useState<ClassGroup | null>(null)

  const pushedHistoryRef = useRef(false)
  const lastMarkedIdRef = useRef<string | null>(null)
  const lastSelectedGroupIdRef = useRef<string | null>(null)
  const prevMobileChatOpenRef = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  const backBtnRef = useRef<HTMLButtonElement>(null)

  // Fetch Class Groups (timetable-based; Socket.IO pushes live updates)
  const { data: groups, isLoading: groupsLoading, isError: groupsError, refetch: refetchGroups } = useQuery<ClassGroup[]>({
    queryKey: ['class-groups'],
    queryFn: () => classGroupsApi.getMyGroups() as any,
    refetchInterval: 20_000,
    staleTime: 5_000,
  })

  const groupList = Array.isArray(groups) ? groups : []

  // Sync total unread count with store for sidebar badge
  useEffect(() => {
    if (Array.isArray(groups)) {
      const total = groups.reduce((acc, g) => acc + (g.unreadCount || 0), 0)
      setGroupUnreadCount(total)
    }
  }, [groups, setGroupUnreadCount])

  // Sort groups by day of week then period
  const DAY_ORDER: Record<string, number> = {
    Monday: 0, Tuesday: 1, Wednesday: 2, Thursday: 3,
    Friday: 4, Saturday: 5, Sunday: 6,
    MON: 0, TUE: 1, WED: 2, THU: 3, FRI: 4, SAT: 5, SUN: 6,
  }
  const sortedGroups = [...groupList].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.day] ?? 0) - (DAY_ORDER[b.day] ?? 0)
    if (dayDiff !== 0) return dayDiff
    return a.period - b.period
  })

  const urlGroup = urlGroupId ? sortedGroups.find((g) => g._id === urlGroupId) ?? null : null
  const desktopGroup =
    (desktopGroupId ? sortedGroups.find((g) => g._id === desktopGroupId) : null) ??
    sortedGroups[0] ??
    null
  const activeGroup: ActiveGroup = isMobile ? urlGroup : (urlGroup ?? desktopGroup)
  const mobileChatOpen = isMobile && Boolean(activeGroup)

  const markGroupAsRead = useCallback((group: ClassGroup) => {
    if (group.unreadCount && group.unreadCount > 0) {
      classGroupsApi.markAsRead(group._id).catch(() => { })
      queryClient.setQueryData(['class-groups'], (old: ClassGroup[] | undefined) => {
        if (!old) return old
        return old.map((g) => (g._id === group._id ? { ...g, unreadCount: 0 } : g))
      })
    }
  }, [queryClient])

  // Keep pushed-history flag in sync with OS/browser back navigation
  useEffect(() => {
    if (!urlGroupId) {
      pushedHistoryRef.current = false
    }
  }, [urlGroupId])

  // Clear invalid/stale ?group= deep link once loaded so mobile BOTTOM nav never stays hidden on the list view
  useEffect(() => {
    if (isMobile && urlGroupId && !groupsLoading && !groupsError && !urlGroup) {
      setSearchParams({}, { replace: true })
    }
  }, [isMobile, urlGroupId, groupsLoading, groupsError, urlGroup, setSearchParams])

  // Mark active group as read when opened or when new unread messages arrive while viewing it
  useEffect(() => {
    if (!activeGroup) {
      lastMarkedIdRef.current = null
      return
    }
    if (!isMobile && !desktopGroupId) {
      setDesktopGroupId(activeGroup._id)
    }
    const readKey = `${activeGroup._id}:${activeGroup.unreadCount || 0}`
    if (lastMarkedIdRef.current !== readKey) {
      lastMarkedIdRef.current = readKey
      markGroupAsRead(activeGroup)
    }
  }, [activeGroup, isMobile, desktopGroupId, markGroupAsRead])

  // Move focus between back button and previously selected list item on mobile transitions
  useEffect(() => {
    const wasOpen = prevMobileChatOpenRef.current
    prevMobileChatOpenRef.current = mobileChatOpen
    if (!isMobile) return

    if (!wasOpen && mobileChatOpen) {
      const id = requestAnimationFrame(() => {
        backBtnRef.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }

    if (wasOpen && !mobileChatOpen) {
      const lastId = lastSelectedGroupIdRef.current
      const id = requestAnimationFrame(() => {
        if (lastId) {
          const btn = listRef.current?.querySelector<HTMLButtonElement>(`[data-group-id="${CSS.escape(lastId)}"]`)
          if (btn) {
            btn.focus({ preventScroll: true })
            return
          }
        }
        listRef.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }
  }, [mobileChatOpen, isMobile])

  const handleSelectGroup = (group: ClassGroup) => {
    lastSelectedGroupIdRef.current = group._id
    setDesktopGroupId(group._id)
    if (isMobile) {
      if (urlGroupId !== group._id) {
        pushedHistoryRef.current = true
        setSearchParams({ group: group._id }, { replace: Boolean(urlGroupId) })
      }
    } else if (urlGroupId) {
      setSearchParams({}, { replace: true })
    }
    markGroupAsRead(group)
  }

  const handleBackToList = () => {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false
      navigate(-1)
    } else {
      setSearchParams({}, { replace: true })
    }
  }

  // Start a personal direct chat (opens Personal Chats page directly to that chat)
  const startDirectChatMut = useMutation({
    mutationFn: (targetUserId: string) => directChatsApi.getOrCreateChat(targetUserId) as Promise<any>,
    onSuccess: (chat: any) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      setProfileModalUser(null)
      setShowMembersGroup(null)
      const chatId = chat?._id ?? chat?.id
      navigate(chatId ? `/personal-chats?chat=${encodeURIComponent(String(chatId))}` : '/personal-chats')
    },
  })

  const handleStartDirectChat = (targetUserId: string) => {
    if (String(targetUserId) === String(myId)) return
    startDirectChatMut.mutate(targetUserId)
  }

  return (
    <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
      {/* ── Left Sidebar: Class Groups (full-width list on mobile when no chat is open) ── */}
      <div
        ref={listRef}
        tabIndex={-1}
        className={[
          'w-full md:w-80 flex-shrink-0 md:border-r border-border-subtle flex-col bg-surface-100 min-w-0 min-h-0 focus:outline-none',
          mobileChatOpen ? 'hidden md:flex' : 'flex',
        ].join(' ')}
      >
        <div className="px-4 py-4 border-b border-border-subtle flex items-center justify-between flex-shrink-0">
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-white">Class Groups</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {groupList.length} group{groupList.length !== 1 ? 's' : ''} from your timetable
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          <div className="px-4 py-1.5 flex items-center justify-between text-2xs font-semibold uppercase tracking-wider text-slate-400">
            <span className="flex items-center gap-1.5">
              <Hash size={12} className="text-cv-400" aria-hidden="true" /> Groups
            </span>
            <span className="badge badge-muted text-2xs">{sortedGroups.length}</span>
          </div>

          {groupsLoading ? (
            <div className="p-3 space-y-2">
              {[1, 2].map((i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
            </div>
          ) : groupsError ? (
            <div className="px-4 py-6 text-center space-y-2">
              <p className="text-xs text-red-400">Failed to load class groups.</p>
              <button type="button" onClick={() => refetchGroups()} className="btn-secondary btn-xs">
                Retry
              </button>
            </div>
          ) : sortedGroups.length === 0 ? (
            <div className="px-4 py-6 text-center">
              <Hash size={24} className="text-slate-700 mx-auto mb-2" aria-hidden="true" />
              <p className="text-xs text-slate-500">No timetable groups yet.</p>
              <p className="text-2xs text-slate-600 mt-1">Add sections to your timetable on the Dashboard.</p>
            </div>
          ) : (
            <div className="space-y-0.5 px-2 mt-1">
              {sortedGroups.map((group) => {
                const isActive = activeGroup?._id === group._id
                return (
                  <button
                    key={group._id}
                    type="button"
                    data-group-id={group._id}
                    onClick={() => handleSelectGroup(group)}
                    className={[
                      'w-full text-left px-3 py-2.5 min-h-[56px] rounded-lg border transition-colors duration-100 flex items-center justify-between gap-2.5',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                      isActive
                        ? 'bg-cv-900/60 text-white border-cv-600/40'
                        : 'border-transparent text-slate-300 hover:bg-surface-200 hover:text-white',
                    ].join(' ')}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={[
                          'w-9 h-9 md:w-8 md:h-8 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-semibold',
                          isActive ? 'bg-cv-700 text-white' : 'bg-surface-200 text-cv-400',
                        ].join(' ')}
                      >
                        {group.sectionCode.slice(0, 3)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate leading-tight">
                          {shortDay(group.day)} · P{group.period}
                        </p>
                        <p className="text-xs text-cv-400 truncate mt-0.5 font-medium">
                          {group.sectionCode} · Year {group.year}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {group.unreadCount && group.unreadCount > 0 ? (
                        <span className="min-w-[18px] h-[18px] rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 shadow-sm">
                          {group.unreadCount > 99 ? '99+' : group.unreadCount}
                        </span>
                      ) : null}
                      <div className="flex items-center gap-1 text-2xs text-slate-500">
                        <Users size={11} aria-hidden="true" />
                        <span>{group.memberCount}</span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Main Message Panel (full-width on mobile when a group is open) ── */}
      <div
        className={[
          'flex-1 flex-col min-w-0 min-h-0 bg-surface-0',
          mobileChatOpen ? 'flex' : 'hidden md:flex',
        ].join(' ')}
      >
        {activeGroup ? (
          <GroupChatPanel
            key={activeGroup._id}
            group={activeGroup}
            onBack={handleBackToList}
            backButtonRef={backBtnRef}
            onOpenProfile={(u) => setProfileModalUser(u)}
            onOpenMembers={() => setShowMembersGroup(activeGroup)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <MessageSquare size={48} className="text-slate-700 mb-4" aria-hidden="true" />
            <h2 className="text-slate-300 font-medium mb-1">Select a class group</h2>
            <p className="text-slate-600 text-sm">
              Choose a group from your timetable on the left.
            </p>
          </div>
        )}
      </div>

      {/* ── User Profile Modal ── */}
      {profileModalUser && (
        <UserProfileModal
          user={profileModalUser}
          currentUserId={myId}
          onClose={() => setProfileModalUser(null)}
          onStartChat={(targetId) => handleStartDirectChat(targetId)}
        />
      )}

      {/* ── Group Members Modal ── */}
      {showMembersGroup && (
        <GroupMembersModal
          group={showMembersGroup}
          currentUserId={myId}
          onClose={() => setShowMembersGroup(null)}
          onStartChat={(targetId) => handleStartDirectChat(targetId)}
          onViewProfile={(member) => {
            setShowMembersGroup(null)
            setProfileModalUser(member)
          }}
        />
      )}
    </div>
  )
}

// ─── Group Chat Panel ─────────────────────────────────────────────────────────
function GroupChatPanel({
  group,
  onBack,
  backButtonRef,
  onOpenProfile,
  onOpenMembers,
}: {
  group: ClassGroup
  onBack?: () => void
  backButtonRef?: React.RefObject<HTMLButtonElement>
  onOpenProfile(user: any): void
  onOpenMembers(): void
}) {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [content, setContent] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const isNearBottomRef = useRef(true)
  const didInitialScrollRef = useRef(false)
  const prevMsgCountRef = useRef(0)
  const { socket } = useSocket()

  // Join real-time group socket room (and rejoin after reconnect)
  useEffect(() => {
    if (!socket || !group?._id) return
    const joinGroup = () => {
      socket.emit('group:join', { groupId: group._id })
    }
    joinGroup()
    socket.on('connect', joinGroup)
    return () => {
      socket.off('connect', joinGroup)
      socket.emit('group:leave', { groupId: group._id })
    }
  }, [socket, group?._id])

  const { data: messages, isLoading, isError: msgsError, refetch: refetchMsgs } = useQuery<ClassGroupMessage[]>({
    refetchOnMount: "always",
    queryKey: ['group-messages', group._id],
    queryFn: async () => {
      const rows = await classGroupsApi.getMessages(group._id) as Row[]
      const current = queryClient.getQueryData<Row[]>(['group-messages', group._id])
      return mergeRows(current ?? [], rows, 50) as ClassGroupMessage[]
    },
    refetchInterval: 10_000,
  })

  const myId = user?._id ?? user?.id
  const { msgList, send } = useOutbox('group-messages', group._id, String(myId), messages, classGroupsApi.sendMessage)

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current
    if (!el) return
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }

  useEffect(() => {
    const len = msgList.length
    if (len === 0) return

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (!didInitialScrollRef.current) {
      didInitialScrollRef.current = true
      prevMsgCountRef.current = len
      bottomRef.current?.scrollIntoView({ behavior: 'auto' })
      return
    }

    if (len > prevMsgCountRef.current && isNearBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    }
    prevMsgCountRef.current = len
  }, [msgList.length])

  const handleSend = () => {
    const text = content.trim()
    if (!text) return
    isNearBottomRef.current = true
    setContent('')
    void send(text)
  }



  return (
    <>
      {/* Header */}
      <div className="px-3 sm:px-5 py-3 border-b border-border-subtle flex items-center justify-between gap-2 flex-shrink-0 bg-surface-100/50">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {onBack && (
            <button
              ref={backButtonRef}
              type="button"
              onClick={onBack}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 -ml-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset"
              aria-label="Back to class groups"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                <span className="sm:hidden">{shortDay(group.day)} · P{group.period} · {group.sectionCode}</span>
                <span className="hidden sm:inline">{groupTitle(group)}</span>
              </h2>
              <span className="hidden sm:inline-flex badge badge-default text-xs flex-shrink-0">Year {group.year}</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 sm:hidden truncate">
              Year {group.year} · {group.memberCount} member{group.memberCount !== 1 ? 's' : ''}
            </p>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              Click any member's avatar below to view their profile and start a personal chat.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenMembers}
          className="btn-secondary btn-sm flex items-center gap-1.5 flex-shrink-0 min-h-[40px] sm:min-h-0"
          title="View all group members"
          aria-label={`View ${group.memberCount} group members`}
        >
          <Users size={14} className="text-cv-400" aria-hidden="true" />
          <span>{group.memberCount}</span>
          <span className="hidden sm:inline">Members</span>
        </button>
      </div>

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3"
      >
        {isLoading && !msgList.length ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-3/4" />)}
          </div>
        ) : msgsError && !msgList.length ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12 gap-2">
            <p className="text-red-400 text-sm">Failed to load messages.</p>
            <button type="button" onClick={() => refetchMsgs()} className="btn-secondary btn-sm">
              Retry
            </button>
          </div>
        ) : msgList.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <MessageSquare size={32} className="text-slate-700 mb-2" />
            <p className="text-slate-500 text-sm font-medium">No messages in this class group yet.</p>
            <p className="text-slate-600 text-xs mt-1">Start the conversation with your classmates!</p>
          </div>
        ) : (
          msgList.map((msg) => {
            const sender = typeof msg.senderId === 'object' ? (msg.senderId as any) : null
            const senderId = sender?._id ?? sender?.id ?? String(msg.senderId)
            const isMe = String(senderId) === String(myId)

            return (
              <div key={msg._id} className={['flex gap-2.5', isMe ? 'flex-row-reverse' : ''].join(' ')}>
                {!isMe && (
                  <button
                    type="button"
                    onClick={() => sender && onOpenProfile(sender)}
                    title={`View profile of ${sender?.fullName || 'student'}`}
                    className="w-8 h-8 rounded-full bg-cv-800 flex items-center justify-center flex-shrink-0 text-xs font-bold text-cv-300 mt-0.5 hover:ring-2 hover:ring-cv-400 transition-shadow cursor-pointer relative overflow-hidden"
                  >
                    {sender?.profileImageUrl ? (
                      <img src={resolveAssetUrl(sender.profileImageUrl)} alt={sender.fullName} className="w-full h-full object-cover" />
                    ) : (
                      (sender?.fullName || 'U').charAt(0).toUpperCase()
                    )}
                    {sender?.isOnline && (
                      <span className="absolute bottom-0 right-0 w-2 h-2 bg-emerald-500 rounded-full border border-surface-100" />
                    )}
                  </button>
                )}

                <div className={['flex flex-col max-w-[82%] sm:max-w-[70%]', isMe ? 'items-end' : 'items-start'].join(' ')}>
                  {!isMe && (
                    <button
                      type="button"
                      onClick={() => sender && onOpenProfile(sender)}
                      className="text-xs text-slate-400 hover:text-cv-300 font-medium mb-0.5 ml-0.5 text-left cursor-pointer transition-colors"
                    >
                      {sender?.fullName || 'Unknown'}
                    </button>
                  )}
                  <div
                    className={[
                      'px-3.5 py-2 rounded-xl text-sm break-words',
                      isMe
                        ? 'bg-cv-600 text-white rounded-tr-sm'
                        : 'bg-surface-200 text-slate-200 rounded-tl-sm',
                    ].join(' ')}
                  >
                    {msg.content}
                  </div>
                  <span className="text-[10px] text-slate-600 mt-0.5 px-0.5">
                    {safeFormatTime(msg.createdAt)}
                    {isMe && msg.state === 'pending' && <span role="status" className="text-xs text-slate-400"> Sending…</span>}
                    {isMe && msg.state === 'failed' && (
                      <button type="button" className="text-xs text-red-400 underline p-1"
                        onClick={() => void send(msg.content, msg.clientMessageId)}>Failed · Retry</button>
                    )}
                    {isMe && !msg.state && <span title="Sent"> ✓</span>}
                  </span>
                </div>
              </div>
            )
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-3 sm:px-5 pt-2.5 sm:py-3 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] border-t border-border-subtle flex-shrink-0 bg-surface-100/30">
        <div className="flex items-end gap-2">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            placeholder={`Message ${group.sectionCode}…`}
            aria-label={`Message ${group.sectionCode}`}
            rows={1}
            className="flex-1 resize-none input text-base md:text-sm py-2.5 min-h-[44px] sm:min-h-[42px] max-h-28"
            style={{ scrollbarWidth: 'thin' }}
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!content.trim()}
            className="btn btn-primary p-2.5 flex-shrink-0 min-w-[44px] h-[44px] sm:min-w-0 sm:h-10"
            aria-label="Send"
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </>
  )
}

// ─── User Profile Modal ───────────────────────────────────────────────────────
function UserProfileModal({
  user,
  currentUserId,
  onClose,
  onStartChat,
}: {
  user: any
  currentUserId?: string
  onClose(): void
  onStartChat(userId: string): void
}) {
  const isMe = String(user?._id || user?.id) === String(currentUserId)

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="card w-full max-w-sm max-h-[90dvh] overflow-y-auto p-5 sm:p-6 relative">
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
            <div className="w-20 h-20 rounded-full bg-cv-800 border-2 border-cv-600 flex items-center justify-center text-2xl font-bold text-cv-200 overflow-hidden">
              {user?.profileImageUrl ? (
                <img src={resolveAssetUrl(user.profileImageUrl)} alt={user.fullName} className="w-full h-full object-cover" />
              ) : (
                (user?.fullName || 'U').charAt(0).toUpperCase()
              )}
            </div>
            {user?.isOnline && (
              <span className="absolute bottom-1 right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-surface-100" />
            )}
          </div>

          <h3 className="text-lg font-bold text-white">{user?.fullName || 'Student'}</h3>
          <p className="text-xs text-cv-400 mt-0.5">{user?.email}</p>

          <div className="flex items-center gap-2 mt-2">
            {user?.year && (
              <span className="badge badge-primary text-xs flex items-center gap-1">
                <GraduationCap size={12} /> Year {user.year}
              </span>
            )}
            <span
              className={[
                'badge text-xs',
                user?.isOnline ? 'badge-success' : 'badge-muted',
              ].join(' ')}
            >
              {user?.isOnline ? 'Online now' : 'Offline'}
            </span>
          </div>

          {user?.bio && (
            <p className="text-xs text-slate-300 mt-4 px-2 py-2 bg-surface-200 rounded-lg w-full text-left">
              {user.bio}
            </p>
          )}

          {!isMe && (
            <div className="w-full mt-6">
              <button
                onClick={() => onStartChat(user?._id || user?.id)}
                className="btn btn-primary w-full py-2 flex items-center justify-center gap-2 text-sm"
              >
                <MessageSquare size={16} />
                <span>Send Direct Message</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Group Members Modal ──────────────────────────────────────────────────────
function GroupMembersModal({
  group,
  currentUserId,
  onClose,
  onStartChat,
  onViewProfile,
}: {
  group: ClassGroup
  currentUserId?: string
  onClose(): void
  onStartChat(userId: string): void
  onViewProfile(member: any): void
}) {
  const { data: members, isLoading, isError, error, refetch } = useQuery<GroupMember[]>({
    queryKey: ['group-members', group._id],
    queryFn: () => classGroupsApi.getMembers(group._id) as any,
    staleTime: 10_000,
    retry: 1,
  })

  const memberList = Array.isArray(members) ? members : []

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="card w-full max-w-md max-h-[85dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Users size={16} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
              <span>Group Members</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {groupTitle(group)} · {isError ? 'Error loading' : `${memberList.length} student${memberList.length !== 1 ? 's' : ''}`}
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

        {/* Members list */}
        <div className="flex-1 overflow-y-auto divide-y divide-border-subtle p-2">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full rounded-lg" />)}
            </div>
          ) : isError ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-xs text-red-400">
                {(error as any)?.response?.data?.error?.message || 'Failed to load group members.'}
              </p>
              <button type="button" onClick={() => refetch()} className="btn-secondary btn-xs">
                Retry
              </button>
            </div>
          ) : memberList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No active members found in this group slot.
            </div>
          ) : (
            memberList.map((m) => {
              const isMe = String(m._id || m.id) === String(currentUserId)

              return (
                <div
                  key={m._id || m.id}
                  className="flex items-center justify-between p-3 hover:bg-surface-200/50 rounded-lg transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(m)}
                    className="flex items-center gap-3 text-left min-w-0 flex-1 group"
                  >
                    <div className="relative flex-shrink-0">
                      <div className="w-9 h-9 rounded-full bg-surface-200 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 group-hover:ring-2 group-hover:ring-cv-400 transition-shadow overflow-hidden">
                        {m.profileImageUrl ? (
                          <img src={resolveAssetUrl(m.profileImageUrl)} alt={m.fullName} className="w-full h-full object-cover" />
                        ) : (
                          (m.fullName || 'U').charAt(0).toUpperCase()
                        )}
                      </div>
                      {m.isOnline && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate group-hover:text-cv-300 transition-colors">
                        {m.fullName} {isMe && <span className="text-2xs text-slate-500 font-normal">(You)</span>}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{m.email}</p>
                    </div>
                  </button>

                  {!isMe && (
                    <button
                      onClick={() => onStartChat(m._id || m.id)}
                      className="btn-primary btn-xs flex items-center gap-1.5 ml-2 flex-shrink-0"
                      title="Send personal direct message"
                    >
                      <MessageSquare size={12} />
                      <span>Message</span>
                    </button>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
