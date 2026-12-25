import { useState, useRef, useEffect, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { directChatsApi, resolveAssetUrl } from '@/api'
import { useAuthStore, useNotificationStore } from '@/store'
import { useSocket } from '@/hooks/useSocket'
import type { DirectChat, DirectChatMessage } from '@/types'
import {
  MessageCircle,
  Send,
  Loader2,
  User as UserIcon,
  X,
  Check,
  CheckCheck,
} from 'lucide-react'
import { Skeleton } from '@/components/ui/Skeleton'
import { format, formatDistanceToNow, parseISO } from 'date-fns'

// ─── Personal Chats Page ──────────────────────────────────────────────────────
export function PersonalChatsPage() {
  const { user } = useAuthStore()
  const { setDirectUnreadCount } = useNotificationStore()
  const queryClient = useQueryClient()
  const myId = user?._id ?? user?.id

  const [activeChat, setActiveChat] = useState<DirectChat | null>(null)
  const [profileModalUser, setProfileModalUser] = useState<any | null>(null)

  const { data: directChats, isLoading } = useQuery<DirectChat[]>({
    queryKey: ['direct-chats'],
    queryFn: () => directChatsApi.getChats() as any,
    refetchInterval: 5_000,
  })

  const chatList = Array.isArray(directChats) ? directChats : []

  // Sync total unread count with store for sidebar badge
  useEffect(() => {
    if (Array.isArray(directChats)) {
      const total = directChats.reduce((acc, c) => acc + (c.unreadCount || 0), 0)
      setDirectUnreadCount(total)
    }
  }, [directChats, setDirectUnreadCount])

  // Auto-select first chat
  useEffect(() => {
    if (!activeChat && chatList.length > 0) {
      handleSelectChat(chatList[0])
    }
  }, [chatList.length, activeChat])

  const handleSelectChat = (chat: DirectChat) => {
    setActiveChat(chat)
    if (chat.unreadCount && chat.unreadCount > 0) {
      directChatsApi.markAsRead(chat._id).catch(() => {})
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) => {
        if (!old) return old
        return old.map((c) => (c._id === chat._id ? { ...c, unreadCount: 0 } : c))
      })
    }
  }

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* ── Left sidebar ── */}
      <div className="w-80 flex-shrink-0 border-r border-border-subtle flex flex-col bg-surface-100">
        <div className="px-4 py-4 border-b border-border-subtle">
          <h1 className="text-base font-semibold text-white flex items-center gap-2">
            <MessageCircle size={16} className="text-emerald-400" />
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
          ) : chatList.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <MessageCircle size={28} className="text-slate-700 mx-auto mb-2" />
              <p className="text-xs text-slate-500 font-medium">No personal chats yet.</p>
              <p className="text-2xs text-slate-600 mt-1 leading-relaxed">
                Click any member's avatar in a class group to start a direct chat.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5 px-2">
              {chatList.map((chat) => {
                const other: any =
                  chat.participants.find((p: any) => String(p._id || p.id) !== String(myId)) ||
                  chat.participants[0]
                const isActive = activeChat?._id === chat._id

                return (
                  <button
                    key={chat._id}
                    onClick={() => handleSelectChat(chat)}
                    className={[
                      'w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-center gap-2.5',
                      isActive
                        ? 'bg-cv-900/60 text-white border border-cv-600/40'
                        : 'text-slate-300 hover:bg-surface-200 hover:text-white',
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
                      {chat.lastMessageAt && (
                        <span className="text-2xs text-slate-500">
                          {formatDistanceToNow(parseISO(chat.lastMessageAt), { addSuffix: false })}
                        </span>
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

      {/* ── Main panel ── */}
      <div className="flex-1 flex flex-col min-w-0 bg-surface-0">
        {activeChat ? (
          <ChatPanel
            chat={activeChat}
            onOpenProfile={(u) => setProfileModalUser(u)}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <MessageCircle size={48} className="text-slate-700 mb-4" />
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
  onOpenProfile,
}: {
  chat: DirectChat
  onOpenProfile(user: any): void
}) {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const myId = user?._id ?? user?.id
  const other: any =
    chat.participants.find((p: any) => String(p._id || p.id) !== String(myId)) ||
    chat.participants[0]

  const [content, setContent] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const { socket } = useSocket()
  const [isOtherTyping, setIsOtherTyping] = useState(false)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const otherId = String(other?._id || other?.id || '')

  useEffect(() => {
    if (!socket) return

    const handleTyping = (data: { senderId: string; isTyping: boolean }) => {
      if (String(data.senderId) === otherId) {
        setIsOtherTyping(Boolean(data.isTyping))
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

  const { data: messages, isLoading } = useQuery<DirectChatMessage[]>({
    queryKey: ['direct-messages', chat._id],
    queryFn: () => directChatsApi.getMessages(chat._id) as any,
    refetchInterval: 4_000,
  })

  const sendMut = useMutation({
    mutationFn: () => directChatsApi.sendMessage(chat._id, content.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['direct-messages', chat._id] })
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      setContent('')
      if (socket && otherId) {
        socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
      }
    },
  })

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = () => {
    if (!content.trim() || sendMut.isPending) return
    sendMut.mutate()
  }

  const msgList = Array.isArray(messages) ? messages : []

  return (
    <>
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-border-subtle flex items-center justify-between flex-shrink-0 bg-surface-100/50">
        <div className="flex items-center gap-3">
          <div className="relative">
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
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-white">{other?.fullName || 'Classmate'}</h2>
              {other?.year && (
                <span className="badge badge-default text-xs">Year {other.year}</span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {other?.isOnline ? 'Online' : 'Offline'} · {other?.email}
            </p>
          </div>
        </div>

        <button
          onClick={() => onOpenProfile(other)}
          className="btn-secondary btn-sm flex items-center gap-1.5"
        >
          <UserIcon size={13} />
          <span>View Profile</span>
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-3/4" />)}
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
                <div className={['flex flex-col max-w-[70%]', isMe ? 'items-end' : 'items-start'].join(' ')}>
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
                      {format(new Date(msg.createdAt), 'h:mm a')}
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
          <div className="flex items-center gap-2 text-xs text-cv-400 py-1 pl-1 animate-fadeIn">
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
      <div className="px-5 py-3 border-t border-border-subtle flex-shrink-0 bg-surface-100/30">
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
            placeholder={`Message ${other?.fullName || 'classmate'}… (Enter to send)`}
            rows={1}
            className="flex-1 resize-none input text-sm py-2.5 min-h-[42px] max-h-28"
            style={{ scrollbarWidth: 'thin' }}
          />
          <button
            onClick={handleSend}
            disabled={!content.trim() || sendMut.isPending}
            className="btn btn-primary p-2.5 flex-shrink-0 h-10"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="card w-full max-w-xs overflow-hidden">
        <div className="p-4 border-b border-border-subtle flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Profile</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X size={16} />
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

