import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { directChatsApi, resolveAssetUrl } from '@/api'
import { useAuthStore, useNotificationStore } from '@/store'
import { useSocket } from '@/hooks/useSocket'
import { useIsMobile } from '@/hooks/useIsMobile'
import type { DirectChat, DirectChatMessage } from '@/types'
import {
  MessageCircle,
  Send,
  Loader2,
  User as UserIcon,
  X,
  Check,
  CheckCheck,
  ArrowLeft,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/Skeleton'
import { format, formatDistanceToNow, parseISO } from 'date-fns'

function safeTimeAgo(iso?: string): string | null {
  if (!iso) return null
  try {
    const d = parseISO(iso)
    if (Number.isNaN(d.getTime())) return null
    return formatDistanceToNow(d, { addSuffix: false })
  } catch {
    return null
  }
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

function getOtherParticipant(participants: any[] | undefined, myId?: string): any | null {
  if (!Array.isArray(participants)) return null
  const valid = participants.filter((p) => p && typeof p === 'object')
  return valid.find((p) => String(p._id || p.id) !== String(myId)) || valid[0] || null
}

// ─── Personal Chats Page ──────────────────────────────────────────────────────
export function PersonalChatsPage() {
  const { user } = useAuthStore()
  const { setDirectUnreadCount } = useNotificationStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const isMobile = useIsMobile()
  const myId = user?._id ?? user?.id

  const urlChatId = searchParams.get('chat')
  const [desktopChatId, setDesktopChatId] = useState<string | null>(null)
  const [profileModalUser, setProfileModalUser] = useState<any | null>(null)

  const pushedHistoryRef = useRef(false)
  const lastMarkedIdRef = useRef<string | null>(null)
  const lastSelectedChatIdRef = useRef<string | null>(null)
  const prevMobileChatOpenRef = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  const backBtnRef = useRef<HTMLButtonElement>(null)

  const { data: directChats, isLoading, isError: chatsError, error: chatsErrObj, refetch: refetchChats } = useQuery<DirectChat[]>({
    queryKey: ['direct-chats'],
    queryFn: () => directChatsApi.getChats() as any,
    refetchInterval: 15_000,
  })

  const chatList = Array.isArray(directChats) ? directChats : []

  // Sync total unread count with store for sidebar badge
  useEffect(() => {
    if (Array.isArray(directChats)) {
      const total = directChats.reduce((acc, c) => acc + (c.unreadCount || 0), 0)
      setDirectUnreadCount(total)
    }
  }, [directChats, setDirectUnreadCount])

  const urlChat = urlChatId ? chatList.find((c) => c._id === urlChatId) ?? null : null
  const desktopChat =
    (desktopChatId ? chatList.find((c) => c._id === desktopChatId) : null) ??
    chatList[0] ??
    null
  const activeChat: DirectChat | null = isMobile ? urlChat : (urlChat ?? desktopChat)
  const mobileChatOpen = isMobile && Boolean(activeChat)

  const markChatAsRead = useCallback((chat: DirectChat) => {
    if (chat.unreadCount && chat.unreadCount > 0) {
      directChatsApi.markAsRead(chat._id).catch(() => { })
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) => {
        if (!old) return old
        return old.map((c) => (c._id === chat._id ? { ...c, unreadCount: 0 } : c))
      })
    }
  }, [queryClient])

  // Keep pushed-history flag in sync with OS/browser back navigation
  useEffect(() => {
    if (!urlChatId) {
      pushedHistoryRef.current = false
    }
  }, [urlChatId])

  // Clear invalid/stale ?chat= deep link once loaded so mobile BOTTOM nav never stays hidden on the list view
  useEffect(() => {
    if (isMobile && urlChatId && !isLoading && !chatsError && !urlChat) {
      setSearchParams({}, { replace: true })
    }
  }, [isMobile, urlChatId, isLoading, chatsError, urlChat, setSearchParams])

  // Mark active chat as read when opened or when new unread messages arrive while viewing it
  useEffect(() => {
    if (!activeChat) {
      lastMarkedIdRef.current = null
      return
    }
    if (!isMobile && !desktopChatId) {
      setDesktopChatId(activeChat._id)
    }
    const readKey = `${activeChat._id}:${activeChat.unreadCount || 0}`
    if (lastMarkedIdRef.current !== readKey) {
      lastMarkedIdRef.current = readKey
      markChatAsRead(activeChat)
    }
  }, [activeChat, isMobile, desktopChatId, markChatAsRead])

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
      const lastId = lastSelectedChatIdRef.current
      const id = requestAnimationFrame(() => {
        if (lastId) {
          const btn = listRef.current?.querySelector<HTMLButtonElement>(`[data-chat-id="${CSS.escape(lastId)}"]`)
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

  const handleSelectChat = (chat: DirectChat) => {
    lastSelectedChatIdRef.current = chat._id
    setDesktopChatId(chat._id)
    if (isMobile) {
      if (urlChatId !== chat._id) {
        pushedHistoryRef.current = true
        setSearchParams({ chat: chat._id }, { replace: Boolean(urlChatId) })
      }
    } else if (urlChatId) {
      setSearchParams({}, { replace: true })
    }
    markChatAsRead(chat)
  }

  const handleBackToList = () => {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false
      navigate(-1)
    } else {
      setSearchParams({}, { replace: true })
    }
  }

  return (
    <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
      {/* ── Left sidebar (full-width list on mobile when no chat is open) ── */}
      <div
        ref={listRef}
        tabIndex={-1}
        className={[
          'w-full md:w-80 flex-shrink-0 md:border-r border-border-subtle flex-col bg-surface-100 min-w-0 min-h-0 focus:outline-none',
          mobileChatOpen ? 'hidden md:flex' : 'flex',
        ].join(' ')}
      >
        <div className="px-4 py-4 border-b border-border-subtle flex-shrink-0">
          <h1 className="text-base font-semibold text-white flex items-center gap-2">
            <MessageCircle size={16} className="text-emerald-400" aria-hidden="true" />
            Personal Chats
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {chatList.length} conversation{chatList.length !== 1 ? 's' : ''}
          </p>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {isLoading ? (
            <div className="p-3 space-y-2">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
            </div>
          ) : chatsError ? (
            <div className="px-4 py-8 text-center space-y-2">
              <p className="text-xs text-red-400">
                {(chatsErrObj as any)?.response?.data?.error?.message || 'Failed to load personal chats.'}
              </p>
              <button type="button" onClick={() => refetchChats()} className="btn-secondary btn-xs">
                Retry
              </button>
            </div>
          ) : chatList.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <MessageCircle size={28} className="text-slate-700 mx-auto mb-2" aria-hidden="true" />
              <p className="text-xs text-slate-500 font-medium">No personal chats yet.</p>
              <p className="text-2xs text-slate-600 mt-1 leading-relaxed">
                Click any member's avatar in a class group to start a direct chat.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5 px-2">
              {chatList.map((chat) => {
                const other: any = getOtherParticipant(chat.participants, myId)
                const isActive = activeChat?._id === chat._id
                const timeAgo = safeTimeAgo(chat.lastMessageAt)

                return (
                  <button
                    key={chat._id}
                    type="button"
                    data-chat-id={chat._id}
                    onClick={() => handleSelectChat(chat)}
                    className={[
                      'w-full text-left px-3 py-2.5 min-h-[58px] rounded-lg border transition-colors duration-100 flex items-center gap-2.5',
                      'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                      isActive
                        ? 'bg-cv-900/60 text-white border-cv-600/40'
                        : 'border-transparent text-slate-300 hover:bg-surface-200 hover:text-white',
                    ].join(' ')}
                  >
                    <div className="relative flex-shrink-0">
                      <div className="w-9 h-9 rounded-full bg-surface-200 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden">
                        {other?.profileImageUrl ? (
                          <img src={resolveAssetUrl(other.profileImageUrl)} alt={other.fullName} className="w-full h-full object-cover" />
                        ) : (
                          (other?.fullName || 'U').charAt(0).toUpperCase()
                        )}
                      </div>
                      {other?.isOnline && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate leading-tight">
                        {other?.fullName || 'Classmate'}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {chat.lastMessage || 'No messages yet'}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      {timeAgo && (
                        <span className="text-2xs text-slate-500">{timeAgo}</span>
                      )}
                      {chat.unreadCount && chat.unreadCount > 0 ? (
                        <span className="min-w-[18px] h-[18px] rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center px-1 shadow-sm">
                          {chat.unreadCount > 99 ? '99+' : chat.unreadCount}
                        </span>
                      ) : null}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Main panel (full-width on mobile when a chat is open) ── */}
      <div
        className={[
          'flex-1 flex-col min-w-0 min-h-0 bg-surface-0',
          mobileChatOpen ? 'flex' : 'hidden md:flex',
        ].join(' ')}
      >
        {activeChat ? (
          <ChatPanel
            key={activeChat._id}
            chat={activeChat}
            onBack={handleBackToList}
            backButtonRef={backBtnRef}
            onOpenProfile={(u) => setProfileModalUser(u)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <MessageCircle size={48} className="text-slate-700 mb-4" aria-hidden="true" />
            <h2 className="text-slate-300 font-medium mb-1">No conversation selected</h2>
            <p className="text-slate-600 text-sm">
              Select a personal chat from the list, or start one from a class group.
            </p>
          </div>
        )}
      </div>

      {/* Profile modal */}
      {profileModalUser && (
        <ProfileModal
          user={profileModalUser}
          onClose={() => setProfileModalUser(null)}
        />
      )}
    </div>
  )
}

// ─── Chat Panel ───────────────────────────────────────────────────────────────
function ChatPanel({
  chat,
  onBack,
  backButtonRef,
  onOpenProfile,
}: {
  chat: DirectChat
  onBack?: () => void
  backButtonRef?: React.RefObject<HTMLButtonElement>
  onOpenProfile(user: any): void
}) {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const myId = user?._id ?? user?.id
  const other: any = getOtherParticipant(chat.participants, myId)

  const [content, setContent] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const isNearBottomRef = useRef(true)
  const didInitialScrollRef = useRef(false)
  const prevMsgCountRef = useRef(0)
  const { socket } = useSocket()
  const [isOtherTyping, setIsOtherTyping] = useState(false)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingExpireRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const otherId = String(other?._id || other?.id || '')

  useEffect(() => {
    if (!socket) return

    const handleTyping = (data: { senderId: string; isTyping: boolean }) => {
      if (String(data.senderId) === otherId) {
        if (typingExpireRef.current) clearTimeout(typingExpireRef.current)
        const typing = Boolean(data.isTyping)
        setIsOtherTyping(typing)
        if (typing) {
          typingExpireRef.current = setTimeout(() => setIsOtherTyping(false), 4000)
        }
      }
    }

    const handleRead = (data: { chatId: string }) => {
      if (data.chatId === chat._id) {
        queryClient.invalidateQueries({ queryKey: ['direct-messages', chat._id] })
      }
    }

    socket.on('direct:typing', handleTyping)
    socket.on('direct:read', handleRead)

    return () => {
      socket.off('direct:typing', handleTyping)
      socket.off('direct:read', handleRead)
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current)
        typingTimeoutRef.current = null
        if (otherId) socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
      }
      if (typingExpireRef.current) clearTimeout(typingExpireRef.current)
    }
  }, [socket, otherId, chat._id, queryClient])

  const handleInputChange = (val: string) => {
    setContent(val)
    if (socket && otherId) {
      socket.emit('direct:typing', { recipientId: otherId, isTyping: true })
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
      }, 2000)
    }
  }

  const { data: messages, isLoading, isError: msgsError, refetch: refetchMsgs } = useQuery<DirectChatMessage[]>({
    queryKey: ['direct-messages', chat._id],
    queryFn: () => directChatsApi.getMessages(chat._id) as any,
    refetchInterval: 10_000,
  })

  const sendMut = useMutation({
    mutationFn: (text: string) => directChatsApi.sendMessage(chat._id, text),
    onSuccess: (_res, sentText) => {
      isNearBottomRef.current = true
      queryClient.invalidateQueries({ queryKey: ['direct-messages', chat._id] })
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      setContent((prev) => (prev.trim() === sentText ? '' : prev))
      if (socket && otherId) {
        socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
      }
    },
  })

  const msgList = Array.isArray(messages) ? messages : []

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
    if (!text || sendMut.isPending) return
    sendMut.mutate(text)
  }

  return (
    <>
      {/* Header */}
      <div className="px-3 sm:px-5 py-3 border-b border-border-subtle flex items-center justify-between gap-2 flex-shrink-0 bg-surface-100/50">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {onBack && (
            <button
              ref={backButtonRef}
              type="button"
              onClick={onBack}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 -ml-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset"
              aria-label="Back to personal chats"
            >
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
          )}
          <div className="relative flex-shrink-0">
            <div className="w-9 h-9 rounded-full bg-surface-200 border border-border-subtle flex items-center justify-center text-sm font-bold text-slate-200 overflow-hidden">
              {other?.profileImageUrl ? (
                <img src={resolveAssetUrl(other.profileImageUrl)} alt={other.fullName} className="w-full h-full object-cover" />
              ) : (
                (other?.fullName || 'U').charAt(0).toUpperCase()
              )}
            </div>
            {other?.isOnline && (
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">{other?.fullName || 'Classmate'}</h2>
              {other?.year && (
                <span className="hidden sm:inline-flex badge badge-default text-xs flex-shrink-0">Year {other.year}</span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {other?.isOnline ? 'Online' : 'Offline'}
              {other?.year ? <span className="sm:hidden"> · Year {other.year}</span> : null}
              {other?.email ? <span className="hidden sm:inline"> · {other.email}</span> : null}
            </p>
          </div>
        </div>

        {other && (
          <button
            type="button"
            onClick={() => onOpenProfile(other)}
            className="btn-secondary btn-sm flex items-center gap-1.5 flex-shrink-0 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0"
            aria-label="View profile"
          >
            <UserIcon size={13} aria-hidden="true" />
            <span className="hidden sm:inline">View Profile</span>
          </button>
        )}
      </div>

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3"
      >
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-3/4" />)}
          </div>
        ) : msgsError ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12 gap-2">
            <p className="text-red-400 text-sm">Failed to load messages.</p>
            <button type="button" onClick={() => refetchMsgs()} className="btn-secondary btn-sm">
              Retry
            </button>
          </div>
        ) : msgList.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12">
            <MessageCircle size={32} className="text-slate-700 mb-2" />
            <p className="text-slate-400 text-sm font-medium">
              Start your conversation with {other?.fullName}.
            </p>
            <p className="text-slate-500 text-xs mt-1">
              Personal chats are permanent and never deleted.
            </p>
          </div>
        ) : (
          msgList.map((msg) => {
            const senderId =
              typeof msg.senderId === 'object'
                ? (msg.senderId as any)?._id || (msg.senderId as any)?.id
                : String(msg.senderId)
            const isMe = String(senderId) === String(myId)

            return (
              <div key={msg._id} className={['flex gap-2.5', isMe ? 'flex-row-reverse' : ''].join(' ')}>
                <div className={['flex flex-col max-w-[82%] sm:max-w-[70%]', isMe ? 'items-end' : 'items-start'].join(' ')}>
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
                  <div className="flex items-center gap-1 mt-0.5 px-0.5">
                    <span className="text-[10px] text-slate-600">
                      {safeFormatTime(msg.createdAt)}
                    </span>
                    {isMe && (
                      msg.isRead ? (
                        <span title="Read"><CheckCheck size={12} className="text-emerald-400" /></span>
                      ) : (
                        <span title="Sent"><Check size={12} className="text-slate-500" /></span>
                      )
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
        {isOtherTyping && (
          <div className="flex items-center gap-2 text-xs text-cv-400 py-1 pl-1 animate-fade-in">
            <span className="flex gap-1 items-center">
              <span className="w-1.5 h-1.5 rounded-full bg-cv-400 animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-cv-400 animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-cv-400 animate-bounce" style={{ animationDelay: '300ms' }} />
            </span>
            <span>{other?.fullName?.split(' ')[0] || 'Classmate'} is typing…</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-3 sm:px-5 pt-2.5 sm:py-3 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] border-t border-border-subtle flex-shrink-0 bg-surface-100/30">
        {sendMut.isError && (
          <p className="text-xs text-red-400 mb-2" role="alert">
            Failed to send message. Please try again.
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            value={content}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            placeholder={`Message ${other?.fullName || 'classmate'}…`}
            aria-label={`Message ${other?.fullName || 'classmate'}`}
            rows={1}
            className="flex-1 resize-none input text-base md:text-sm py-2.5 min-h-[44px] sm:min-h-[42px] max-h-28"
            style={{ scrollbarWidth: 'thin' }}
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!content.trim() || sendMut.isPending}
            className="btn btn-primary p-2.5 flex-shrink-0 min-w-[44px] h-[44px] sm:min-w-0 sm:h-10"
            aria-label="Send"
          >
            {sendMut.isPending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </div>
      </div>
    </>
  )
}

// ─── Minimal Profile Modal ────────────────────────────────────────────────────
function ProfileModal({ user, onClose }: { user: any; onClose(): void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="card w-full max-w-xs max-h-[90dvh] overflow-y-auto">
        <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Profile</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="p-5 text-center flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-cv-800 border-2 border-cv-500 flex items-center justify-center text-xl font-bold text-white overflow-hidden mb-3">
            {user?.profileImageUrl ? (
              <img src={resolveAssetUrl(user.profileImageUrl)} alt={user.fullName} className="w-full h-full object-cover" />
            ) : (
              (user?.fullName || 'U').charAt(0).toUpperCase()
            )}
          </div>
          <p className="text-white font-semibold">{user?.fullName}</p>
          <p className="text-xs text-slate-400 mt-0.5">{user?.email}</p>
          {user?.spaceStatus && (
            <p className="text-xs text-amber-300 font-medium mt-2 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full">
              ✨ {user.spaceStatus}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 justify-center mt-2.5">
            {user?.year && <span className="badge badge-primary text-xs">Year {user.year}</span>}
            {user?.department && <span className="badge badge-default text-xs">{user.department}</span>}
          </div>
          {user?.bio && (
            <p className="text-xs text-slate-300 mt-3 p-2 bg-surface-200/50 rounded-lg w-full text-left italic">
              "{user.bio}"
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

