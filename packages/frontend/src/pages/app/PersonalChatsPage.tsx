import { useOutbox } from '@/hooks/useOutbox'
import { mergeRows, type Row } from '@/hooks/messageMerge'
import { useState, useRef, useEffect, useCallback, useMemo, useId } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { directChatsApi, usersApi, resolveAssetUrl } from '@/api'
import { useAuthStore, useNotificationStore } from '@/store'
import { useSocket } from '@/hooks/useSocket'
import { useIsMobile } from '@/hooks/useIsMobile'
import type { DirectChat, DirectChatMessage } from '@/types'
import {
  MessageCircle,
  Send,
  Loader2,
  X,
  Check,
  CheckCheck,
  ArrowLeft,
  Search,
  MoreVertical,
  Users,
  UserPlus,
  Bell,
  BellOff,
  Trash2,
  Ban,
  ShieldCheck,
  ChevronUp,
  ChevronDown,
  LogOut,
  Lock,
  Unlock,
  Crown,
  Shield,
  ShieldOff,
  Settings,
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

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function renderHighlightedText(text: string, query: string, isActiveMatch: boolean) {
  const q = query.trim()
  if (!q) return text
  const parts = text.split(new RegExp(`(${escapeRegExp(q)})`, 'ig'))
  const lowerQ = q.toLowerCase()
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerQ ? (
      <mark
        key={idx}
        className={
          isActiveMatch
            ? 'rounded px-0.5 bg-amber-400 text-slate-950 font-semibold'
            : 'rounded px-0.5 bg-amber-400/35 text-amber-100'
        }
      >
        {part}
      </mark>
    ) : (
      part
    )
  )
}

function getChatTitle(chat: DirectChat, myId?: string): string {
  if (chat.isGroup) return chat.name?.trim() || 'Friend Group'
  const other = getOtherParticipant(chat.participants, myId)
  return other?.fullName || 'Classmate'
}

function getParticipantIdLocal(p: any): string {
  if (!p) return ''
  if (typeof p === 'object') return String(p._id || p.id || '')
  return String(p)
}

function deriveGroupMeta(chat: DirectChat) {
  const firstPid =
    Array.isArray(chat.participants) && chat.participants.length > 0
      ? getParticipantIdLocal(chat.participants[0])
      : ''
  const creatorId = chat.createdBy ? String(chat.createdBy) : firstPid
  const adminSet = new Set<string>(
    Array.isArray(chat.admins) ? chat.admins.map((id) => String(id)).filter(Boolean) : []
  )
  if (creatorId) adminSet.add(creatorId)
  const blockedSet = new Set<string>(
    Array.isArray(chat.blockedMembers)
      ? chat.blockedMembers.map((id) => String(id)).filter((id) => id && id !== creatorId)
      : []
  )
  return {
    creatorId,
    adminSet,
    blockedSet,
    isChatClosed: Boolean(chat.isChatClosed),
  }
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
  const [searchQuery, setSearchQuery] = useState('')
  const [profileModalUser, setProfileModalUser] = useState<any | null>(null)
  const [membersModalChatId, setMembersModalChatId] = useState<string | null>(null)
  const [showListNewGroupModal, setShowListNewGroupModal] = useState(false)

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
  const membersModalChat = membersModalChatId
    ? chatList.find((c) => c._id === membersModalChatId) ?? null
    : null
  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredChats = normalizedQuery
    ? chatList.filter((chat) => {
        const lastMsg = String(chat.lastMessage || '').toLowerCase()
        if (chat.isGroup) {
          const groupName = String(chat.name || '').toLowerCase()
          const memberHit = (chat.participants || []).some((p: any) => {
            if (!p || typeof p !== 'object') return false
            return (
              String(p.fullName || '').toLowerCase().includes(normalizedQuery) ||
              String(p.email || '').toLowerCase().includes(normalizedQuery)
            )
          })
          return groupName.includes(normalizedQuery) || memberHit || lastMsg.includes(normalizedQuery)
        }
        const other: any = getOtherParticipant(chat.participants, myId)
        const name = String(other?.fullName || '').toLowerCase()
        const email = String(other?.email || '').toLowerCase()
        return name.includes(normalizedQuery) || email.includes(normalizedQuery) || lastMsg.includes(normalizedQuery)
      })
    : chatList

  // Sync total unread count with store for sidebar badge (exclude muted chats)
  useEffect(() => {
    if (Array.isArray(directChats)) {
      const total = directChats.reduce((acc, c) => acc + (c.isMuted ? 0 : (c.unreadCount || 0)), 0)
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

  const handleGroupCreated = (newChat: DirectChat) => {
    queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) => {
      const list = Array.isArray(old) ? old : []
      if (list.some((c) => c._id === newChat._id)) return list
      return [newChat, ...list]
    })
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
    lastSelectedChatIdRef.current = newChat._id
    setDesktopChatId(newChat._id)
    if (isMobile) {
      pushedHistoryRef.current = true
      setSearchParams({ chat: newChat._id }, { replace: Boolean(urlChatId) })
    } else if (urlChatId) {
      setSearchParams({}, { replace: true })
    }
  }

  const handleLeftOrBlockedGroup = (removedChatId: string, keepVisibleAsBlocked = false) => {
    if (keepVisibleAsBlocked) {
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
        Array.isArray(old)
          ? old.map((c) =>
              c._id === removedChatId
                ? {
                    ...c,
                    isBlockedGroup: true,
                    participants: [],
                    memberCount: Math.max(0, (c.participants?.length || c.memberCount || 1) - 1),
                    lastMessage: undefined,
                    unreadCount: 0,
                  }
                : c
            )
          : old
      )
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      queryClient.invalidateQueries({ queryKey: ['blocked-groups'] })
      return
    }
    queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
      Array.isArray(old) ? old.filter((c) => c._id !== removedChatId) : old
    )
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
    queryClient.invalidateQueries({ queryKey: ['blocked-groups'] })
    setDesktopChatId((prev) => (prev === removedChatId ? null : prev))
    if (urlChatId === removedChatId) {
      pushedHistoryRef.current = false
      setSearchParams({}, { replace: true })
    }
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
        <div className="px-4 pt-4 pb-3 border-b border-border-subtle flex-shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-white flex items-center gap-2">
                <MessageCircle size={16} className="text-emerald-400 flex-shrink-0" aria-hidden="true" />
                <span className="truncate">Personal Chats</span>
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {normalizedQuery
                  ? `${filteredChats.length} of ${chatList.length} conversation${chatList.length !== 1 ? 's' : ''}`
                  : `${chatList.length} conversation${chatList.length !== 1 ? 's' : ''}`}
              </p>
            </div>
            <PersonalChatsListMenu
              onNewGroup={() => setShowListNewGroupModal(true)}
              onNavigate={(path) => navigate(path)}
            />
          </div>

          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault()
                  setSearchQuery('')
                }
              }}
              placeholder="Search chats by name or email…"
              aria-label="Search personal chats"
              autoComplete="off"
              className="input w-full pl-9 pr-9 py-2 text-base md:text-xs min-h-[42px] sm:min-h-[38px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear chat search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-white"
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>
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
          ) : filteredChats.length === 0 ? (
            <div className="px-4 py-8 text-center space-y-2.5">
              <Search size={24} className="text-slate-700 mx-auto" aria-hidden="true" />
              <p className="text-xs text-slate-400 break-words">
                No chats matching "{searchQuery.trim()}"
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="btn-secondary btn-xs"
              >
                Clear search
              </button>
            </div>
          ) : (
            <div className="space-y-0.5 px-2">
              {filteredChats.map((chat) => {
                const isGroup = Boolean(chat.isGroup)
                const other: any = isGroup ? null : getOtherParticipant(chat.participants, myId)
                const title = getChatTitle(chat, myId)
                const isActive = activeChat?._id === chat._id
                const timeAgo = safeTimeAgo(chat.lastMessageAt)
                const memberCount = chat.isBlockedGroup
                  ? Number(chat.memberCount || 0)
                  : Array.isArray(chat.participants) ? chat.participants.length : 0
                const isBlockedEntry = Boolean(chat.isBlockedGroup || (!isGroup && chat.blockedByMe))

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
                      {isGroup ? (
                        <div
                          className={
                            chat.isBlockedGroup
                              ? 'w-9 h-9 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400'
                              : 'w-9 h-9 rounded-full bg-cv-900/80 border border-cv-500/40 flex items-center justify-center text-cv-300'
                          }
                        >
                          <Users size={16} aria-hidden="true" />
                        </div>
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-surface-200 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden">
                          {other?.profileImageUrl ? (
                            <img src={resolveAssetUrl(other.profileImageUrl)} alt={other.fullName} className="w-full h-full object-cover" />
                          ) : (
                            (other?.fullName || 'U').charAt(0).toUpperCase()
                          )}
                        </div>
                      )}
                      {!isGroup && other?.isOnline && !chat.blockedByMe && !chat.blockedMe && (
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-semibold truncate leading-tight">
                          {title}
                        </p>
                        {isBlockedEntry && (
                          <span title="Blocked" className="text-red-400 flex-shrink-0">
                            <Ban size={12} aria-label="Blocked" />
                          </span>
                        )}
                        {chat.isMuted && !isBlockedEntry && (
                          <span title="Notifications muted" className="text-slate-500 flex-shrink-0">
                            <BellOff size={12} aria-label="Muted" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {chat.isBlockedGroup
                          ? 'You blocked this group'
                          : chat.lastMessage || (isGroup ? `${memberCount} members · No messages yet` : 'No messages yet')}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 flex-shrink-0">
                      {timeAgo && (
                        <span className="text-2xs text-slate-500">{timeAgo}</span>
                      )}
                      {chat.unreadCount && chat.unreadCount > 0 ? (
                        <span
                          className={
                            chat.isMuted
                              ? 'min-w-[18px] h-[18px] rounded-full bg-surface-300 border border-border-default text-slate-300 text-[10px] font-bold flex items-center justify-center px-1'
                              : 'min-w-[18px] h-[18px] rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center px-1 shadow-sm'
                          }
                        >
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
            allChats={chatList}
            onBack={handleBackToList}
            backButtonRef={backBtnRef}
            onOpenProfile={(u) => setProfileModalUser(u)}
            onOpenMembers={(c) => setMembersModalChatId(c._id)}
            onGroupCreated={handleGroupCreated}
            onLeftOrBlockedGroup={handleLeftOrBlockedGroup}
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

      {/* Profile modal (1-on-1) */}
      {profileModalUser && (
        <ProfileModal
          user={profileModalUser}
          onClose={() => setProfileModalUser(null)}
        />
      )}

      {/* Group members modal */}
      {membersModalChat && (
        <GroupMembersModal
          chat={membersModalChat}
          myId={myId}
          onClose={() => setMembersModalChatId(null)}
        />
      )}

      {/* New group modal from list header 3-dots */}
      {showListNewGroupModal && (
        <NewGroupModal
          allChats={chatList}
          myId={myId}
          onClose={() => setShowListNewGroupModal(false)}
          onCreated={(created) => {
            setShowListNewGroupModal(false)
            handleGroupCreated(created)
          }}
        />
      )}
    </div>
  )
}

// ─── Personal Chats List Header 3-Dots Menu ───────────────────────────────────
function PersonalChatsListMenu({
  onNewGroup,
  onNavigate,
}: {
  onNewGroup(): void
  onNavigate(path: string): void
}) {
  const [open, setOpen] = useState(false)
  const triggerId = useId()
  const menuId = useId()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const focusFirstRef = useRef(false)

  useEffect(() => {
    if (!open) return
    if (focusFirstRef.current) {
      focusFirstRef.current = false
      requestAnimationFrame(() => {
        menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true })
      })
    }
    const handlePointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      } else if (e.key === 'Tab') {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
    )
    if (items.length === 0) return
    e.preventDefault()
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement)
    let nextIdx = 0
    if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = items.length - 1
    else if (e.key === 'ArrowDown') nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length
    else if (e.key === 'ArrowUp') nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1
    items[nextIdx]?.focus({ preventScroll: true })
  }

  return (
    <div ref={wrapperRef} className="relative flex-shrink-0 z-30">
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-label="Personal chats options"
        title="More options"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          focusFirstRef.current = false
          setOpen((prev) => !prev)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault()
            focusFirstRef.current = true
            setOpen(true)
          }
        }}
        className={[
          'inline-flex items-center justify-center w-10 h-10 -mr-2 -mt-1 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
          open ? 'bg-surface-200 text-white' : 'text-slate-400 hover:text-white hover:bg-surface-200',
        ].join(' ')}
      >
        <MoreVertical size={18} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-labelledby={triggerId}
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 top-full mt-1 w-52 rounded-xl bg-surface-100 border border-border-default shadow-2xl py-1.5 z-40"
        >
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false)
              onNewGroup()
            }}
            className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
          >
            <UserPlus size={16} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span>New group</span>
          </button>

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false)
              onNavigate('/settings/blocked-users')
            }}
            className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
          >
            <Ban size={16} className="text-red-400 flex-shrink-0" aria-hidden="true" />
            <span>Blocked users</span>
          </button>

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false)
              onNavigate('/settings/blocked-groups')
            }}
            className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
          >
            <Users size={16} className="text-red-400 flex-shrink-0" aria-hidden="true" />
            <span>Blocked groups</span>
          </button>

          <hr aria-hidden="true" className="my-1 border-border-subtle" />

          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              setOpen(false)
              onNavigate('/settings')
            }}
            className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
          >
            <Settings size={16} className="text-slate-400 flex-shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Chat Panel ───────────────────────────────────────────────────────────────
function ChatPanel({
  chat,
  allChats,
  onBack,
  backButtonRef,
  onOpenProfile,
  onOpenMembers,
  onGroupCreated,
  onLeftOrBlockedGroup,
}: {
  chat: DirectChat
  allChats: DirectChat[]
  onBack?: () => void
  backButtonRef?: React.RefObject<HTMLButtonElement>
  onOpenProfile(user: any): void
  onOpenMembers(chat: DirectChat): void
  onGroupCreated(chat: DirectChat): void
  onLeftOrBlockedGroup(chatId: string, keepVisibleAsBlocked?: boolean): void
}) {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const myId = user?._id ?? user?.id
  const isGroup = Boolean(chat.isGroup)
  const isBlockedGroup = isGroup && Boolean(chat.isBlockedGroup)
  const groupMeta = useMemo(() => deriveGroupMeta(chat), [chat])
  const isGroupAdmin = isGroup && !isBlockedGroup && groupMeta.adminSet.has(String(myId))
  const isBlockedInGroup = isGroup && !isBlockedGroup && groupMeta.blockedSet.has(String(myId))
  const isChatClosed = isGroup && !isBlockedGroup && groupMeta.isChatClosed
  const cannotSendInGroup = isGroup && (isBlockedInGroup || (isChatClosed && !isGroupAdmin))
  const other: any = isGroup ? null : getOtherParticipant(chat.participants, myId)
  const otherId = String(other?._id || other?.id || '')
  const chatTitle = getChatTitle(chat, myId)
  const isBlocked = isBlockedGroup || (!isGroup && Boolean(chat.blockedByMe || chat.blockedMe))
  const memberCount = isBlockedGroup
    ? Number(chat.memberCount || 0)
    : Array.isArray(chat.participants) ? chat.participants.length : 0

  const [content, setContent] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [chatSearchQuery, setChatSearchQuery] = useState('')
  const [activeMatchIdx, setActiveMatchIdx] = useState(0)
  const [showNewGroupModal, setShowNewGroupModal] = useState(false)
  const [showAddMembersModal, setShowAddMembersModal] = useState(false)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false)
  const [confirmBlockOpen, setConfirmBlockOpen] = useState(false)
  const [confirmBlockGroupOpen, setConfirmBlockGroupOpen] = useState(false)
  const [actionNotice, setActionNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [isOtherTyping, setIsOtherTyping] = useState(false)

  const menuTriggerId = useId()
  const menuId = useId()
  const menuWrapperRef = useRef<HTMLDivElement>(null)
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const menuContainerRef = useRef<HTMLDivElement>(null)
  const focusFirstMenuItemRef = useRef(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const bottomRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const messageNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const isNearBottomRef = useRef(true)
  const didInitialScrollRef = useRef(false)
  const prevMsgCountRef = useRef(0)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingExpireRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { socket } = useSocket()

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setActionNotice({ type, text })
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = setTimeout(() => setActionNotice(null), 3200)
  }, [])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current)
    }
  }, [])

  // Dropdown outside-click and Escape closing
  useEffect(() => {
    if (!menuOpen) return
    if (focusFirstMenuItemRef.current) {
      focusFirstMenuItemRef.current = false
      requestAnimationFrame(() => {
        const first = menuContainerRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')
        first?.focus({ preventScroll: true })
      })
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (!menuWrapperRef.current?.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setMenuOpen(false)
        menuTriggerRef.current?.focus({ preventScroll: true })
      } else if (e.key === 'Tab') {
        setMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const items = Array.from(
      menuContainerRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []
    )
    if (items.length === 0) return
    e.preventDefault()
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement)
    let nextIdx = 0
    if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = items.length - 1
    else if (e.key === 'ArrowDown') nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length
    else if (e.key === 'ArrowUp') nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1
    items[nextIdx]?.focus({ preventScroll: true })
  }

  // Focus in-chat search input when opened
  useEffect(() => {
    if (isSearchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }))
    }
  }, [isSearchOpen])

  // Socket typing & read listeners (1-on-1 only)
  useEffect(() => {
    if (!socket || isGroup) return

    const handleTyping = (data: { senderId: string; isTyping: boolean }) => {
      if (String(data.senderId) === otherId && !isBlocked) {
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
        if (otherId && !isBlocked) socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
      }
      if (typingExpireRef.current) clearTimeout(typingExpireRef.current)
    }
  }, [socket, otherId, chat._id, isGroup, isBlocked, queryClient])

  const handleInputChange = (val: string) => {
    setContent(val)
    if (socket && otherId && !isGroup && !isBlocked) {
      socket.emit('direct:typing', { recipientId: otherId, isTyping: true })
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
      }, 2000)
    }
  }

  const { data: messages, isLoading, isError: msgsError, refetch: refetchMsgs } = useQuery<DirectChatMessage[]>({
    queryKey: ['direct-messages', chat._id],
    refetchOnMount: 'always',
    queryFn: async () => {
      const key = ['direct-messages', chat._id]
      const before = new Set(queryClient.getQueryData<Row[]>(key)?.map(m => m._id))
      const rows = await directChatsApi.getMessages(chat._id) as Row[]
      const serverIds = new Set(rows.map(m => m._id))
      const current = queryClient.getQueryData<Row[]>(key) ?? []
      // Keep pushes received during this fetch, but respect server-side clears.
      return mergeRows(current.filter(m => !before.has(m._id) || serverIds.has(m._id)), rows, 200) as DirectChatMessage[]
    },
    enabled: !isBlockedGroup,
    refetchInterval: isBlockedGroup ? false : 10_000,
  })

  const { msgList, send } = useOutbox('direct-messages', chat._id, String(myId), messages, directChatsApi.sendMessage)

  const muteMut = useMutation({
    mutationFn: (muted: boolean) => directChatsApi.toggleMute(chat._id, muted),
    onMutate: async (muted) => {
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
        Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, isMuted: muted } : c)) : old
      )
    },
    onSuccess: (_res, muted) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      showNotice('ok', muted ? 'Notifications muted' : 'Notifications unmuted')
    },
    onError: (err: any) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      showNotice('err', err?.response?.data?.error?.message || 'Failed to update mute setting')
    },
  })

  const clearMut = useMutation({
    mutationFn: () => directChatsApi.clearChat(chat._id),
    onSuccess: () => {
      setConfirmClearOpen(false)
      setChatSearchQuery('')
      setIsSearchOpen(false)
      queryClient.setQueryData(['outbox', 'direct-messages', chat._id, String(myId)], [])
      queryClient.setQueryData(['direct-messages', chat._id], [])
      queryClient.invalidateQueries({ queryKey: ['direct-messages', chat._id] })
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      showNotice('ok', 'Chat cleared for you')
    },
    onError: (err: any) => {
      showNotice('err', err?.response?.data?.error?.message || 'Failed to clear chat')
    },
  })

  const blockMut = useMutation({
    mutationFn: () => usersApi.blockUser(otherId),
    onSuccess: () => {
      setConfirmBlockOpen(false)
      setIsOtherTyping(false)
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
        Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, blockedByMe: true } : c)) : old
      )
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      queryClient.invalidateQueries({ queryKey: ['blocked-users'] })
      showNotice('ok', `${other?.fullName || 'User'} blocked`)
    },
    onError: (err: any) => {
      showNotice('err', err?.response?.data?.error?.message || 'Failed to block user')
    },
  })

  const unblockMut = useMutation({
    mutationFn: () => usersApi.unblockUser(otherId),
    onSuccess: () => {
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
        Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, blockedByMe: false } : c)) : old
      )
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      queryClient.invalidateQueries({ queryKey: ['blocked-users'] })
      showNotice('ok', `${other?.fullName || 'User'} unblocked`)
    },
    onError: (err: any) => {
      showNotice('err', err?.response?.data?.error?.message || 'Failed to unblock user')
    },
  })

  const leaveMut = useMutation({
    mutationFn: () => directChatsApi.leaveGroup(chat._id),
    onSuccess: () => {
      setConfirmLeaveOpen(false)
      onLeftOrBlockedGroup(chat._id)
    },
    onError: (err: any) => {
      showNotice('err', err?.response?.data?.error?.message || 'Failed to leave group')
    },
  })

  const blockGroupMut = useMutation({
    mutationFn: () => directChatsApi.blockGroup(chat._id),
    onSuccess: () => {
      setConfirmBlockGroupOpen(false)
      onLeftOrBlockedGroup(chat._id, true)
      showNotice('ok', `${chatTitle} blocked`)
    },
    onError: (err: any) => {
      showNotice('err', err?.response?.data?.error?.message || 'Failed to block group')
    },
  })

  const unblockGroupMut = useMutation({
    mutationFn: () => usersApi.unblockGroup(chat._id),
    onSuccess: (res: any) => {
      if (res?.chat) {
        queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
          Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, ...res.chat, isBlockedGroup: false } : c)) : old
        )
      } else {
        queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
          Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, isBlockedGroup: false } : c)) : old
        )
      }
      queryClient.invalidateQueries({ queryKey: ['blocked-groups'] })
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      queryClient.invalidateQueries({ queryKey: ['direct-messages', chat._id] })
      showNotice('ok', `${chatTitle} unblocked`)
    },
    onError: (err: any) => {
      showNotice('err', err?.response?.data?.error?.message || 'Failed to unblock group')
    },
  })

  const chatLockMut = useMutation({
    mutationFn: (closed: boolean) => directChatsApi.setGroupChatLock(chat._id, closed),
    onMutate: (closed) => {
      queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
        Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, isChatClosed: closed } : c)) : old
      )
    },
    onSuccess: (_res, closed) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      showNotice(
        'ok',
        closed
          ? 'Chat closed — only admins can send messages'
          : 'Chat opened — everyone can send messages'
      )
    },
    onError: (err: any) => {
      queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
      showNotice('err', err?.response?.data?.error?.message || 'Failed to update chat lock')
    },
  })



  // In-chat search match calculation
  const normalizedChatSearch = chatSearchQuery.trim().toLowerCase()
  const matchIds = useMemo(() => {
    if (!isSearchOpen || !normalizedChatSearch) return []
    return msgList
      .filter((m) => String(m.content || '').toLowerCase().includes(normalizedChatSearch))
      .map((m) => m._id)
  }, [isSearchOpen, normalizedChatSearch, msgList])

  useEffect(() => {
    setActiveMatchIdx(matchIds.length > 0 ? matchIds.length - 1 : 0)
  }, [normalizedChatSearch, matchIds.length])

  const activeMatchId = matchIds.length > 0 ? matchIds[activeMatchIdx] : null

  useEffect(() => {
    if (!activeMatchId) return
    const node = messageNodeRefs.current.get(activeMatchId)
    if (!node) return
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView({ block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  }, [activeMatchId])

  const jumpMatch = (delta: number) => {
    if (matchIds.length === 0) return
    setActiveMatchIdx((prev) => (prev + delta + matchIds.length) % matchIds.length)
  }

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

    if (len > prevMsgCountRef.current && isNearBottomRef.current && !isSearchOpen) {
      bottomRef.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' })
    }
    prevMsgCountRef.current = len
  }, [msgList.length, isSearchOpen])

  const handleSend = () => {
    const text = content.trim()
    if (!text || isBlocked || cannotSendInGroup) return
    isNearBottomRef.current = true
    setContent('')
    void send(text)
    if (socket && otherId && !isGroup) socket.emit('direct:typing', { recipientId: otherId, isTyping: false })
  }

  return (
    <>
      {/* Header */}
      <div className="px-3 sm:px-5 py-3 border-b border-border-subtle flex items-center justify-between gap-2 flex-shrink-0 bg-surface-100/50 relative z-20">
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
          <button
            type="button"
            onClick={() => (isGroup ? !isBlockedGroup && onOpenMembers(chat) : other && onOpenProfile(other))}
            disabled={isBlockedGroup || (!isGroup && !other)}
            aria-label={isGroup ? (isBlockedGroup ? chatTitle : `View ${chatTitle} members`) : other ? `View ${other.fullName}'s profile` : 'Classmate profile unavailable'}
            title={isGroup ? (isBlockedGroup ? undefined : 'View members') : other ? 'View profile' : undefined}
            className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 text-left rounded-lg py-0.5 pr-1 -my-0.5 hover:bg-surface-200/50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset disabled:cursor-default disabled:hover:bg-transparent"
          >
            <div className="relative flex-shrink-0">
              {isGroup ? (
                <div
                  className={
                    isBlockedGroup
                      ? 'w-9 h-9 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400'
                      : 'w-9 h-9 rounded-full bg-cv-900/80 border border-cv-500/40 flex items-center justify-center text-cv-300'
                  }
                >
                  <Users size={16} aria-hidden="true" />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-full bg-surface-200 border border-border-subtle flex items-center justify-center text-sm font-bold text-slate-200 overflow-hidden">
                  {other?.profileImageUrl ? (
                    <img src={resolveAssetUrl(other.profileImageUrl)} alt={other.fullName} className="w-full h-full object-cover" />
                  ) : (
                    (other?.fullName || 'U').charAt(0).toUpperCase()
                  )}
                </div>
              )}
              {!isGroup && other?.isOnline && !isBlocked && (
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-sm font-semibold text-white truncate">{chatTitle}</h2>
                {isChatClosed && (
                  <Lock size={12} className="text-amber-400 flex-shrink-0" aria-label="Chat closed to members" />
                )}
                {chat.isMuted && !isBlockedGroup && (
                  <BellOff size={12} className="text-slate-500 flex-shrink-0" aria-label="Notifications muted" />
                )}
                {!isGroup && other?.year && (
                  <span className="hidden sm:inline-flex badge badge-default text-xs flex-shrink-0">Year {other.year}</span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                {isBlockedGroup ? (
                  'Blocked'
                ) : isGroup ? (
                  <>
                    {memberCount} member{memberCount !== 1 ? 's' : ''}
                    {isChatClosed ? ' · Only admins' : ''}
                  </>
                ) : chat.blockedByMe ? (
                  'Blocked'
                ) : (
                  <>
                    {other?.isOnline && !chat.blockedMe ? 'Online' : 'Offline'}
                    {other?.year ? <span className="sm:hidden"> · Year {other.year}</span> : null}
                    {other?.email ? <span className="hidden sm:inline"> · {other.email}</span> : null}
                  </>
                )}
              </p>
            </div>
          </button>
        </div>

        {/* 3-dots overflow menu */}
        <div ref={menuWrapperRef} className="relative flex-shrink-0">
          <button
            ref={menuTriggerRef}
            id={menuTriggerId}
            type="button"
            aria-label="Chat options"
            title="More options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            onClick={() => {
              focusFirstMenuItemRef.current = false
              setMenuOpen((prev) => !prev)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && !menuOpen) {
                e.preventDefault()
                focusFirstMenuItemRef.current = true
                setMenuOpen(true)
              }
            }}
            className={[
              'inline-flex items-center justify-center w-10 h-10 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
              menuOpen ? 'bg-surface-200 text-white' : 'text-slate-400 hover:text-white hover:bg-surface-200',
            ].join(' ')}
          >
            <MoreVertical size={18} aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              ref={menuContainerRef}
              id={menuId}
              role="menu"
              aria-labelledby={menuTriggerId}
              onKeyDown={handleMenuKeyDown}
              className="absolute right-0 top-full mt-1.5 w-56 rounded-xl bg-surface-100 border border-border-default shadow-2xl py-1.5 z-40"
            >
              {isBlockedGroup ? (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={unblockGroupMut.isPending}
                  onClick={() => {
                    setMenuOpen(false)
                    unblockGroupMut.mutate()
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-emerald-400 hover:bg-emerald-500/10 focus:bg-emerald-500/10 focus:outline-none transition-colors disabled:opacity-50"
                >
                  <ShieldCheck size={16} className="flex-shrink-0" aria-hidden="true" />
                  <span>Unblock group</span>
                </button>
              ) : (
              <>
              {(!isGroup || !isBlockedInGroup) && (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    setMenuOpen(false)
                    if (isGroup) setShowAddMembersModal(true)
                    else setShowNewGroupModal(true)
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
                >
                  <UserPlus size={16} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
                  <span>{isGroup ? 'Add members' : 'New group'}</span>
                </button>
              )}

              {isGroup && isGroupAdmin && (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={chatLockMut.isPending}
                  onClick={() => {
                    setMenuOpen(false)
                    chatLockMut.mutate(!isChatClosed)
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors disabled:opacity-50"
                >
                  {isChatClosed ? (
                    <>
                      <Unlock size={16} className="text-emerald-400 flex-shrink-0" aria-hidden="true" />
                      <span>Open chat</span>
                    </>
                  ) : (
                    <>
                      <Lock size={16} className="text-amber-400 flex-shrink-0" aria-hidden="true" />
                      <span>Close chat</span>
                    </>
                  )}
                </button>
              )}

              {isGroup && (
                <button
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenMembers(chat)
                  }}
                  className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
                >
                  <Users size={16} className="text-slate-400 flex-shrink-0" aria-hidden="true" />
                  <span>{isGroupAdmin ? 'Members & admins' : 'View members'}</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  setMenuOpen(false)
                  setIsSearchOpen(true)
                }}
                className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
              >
                <Search size={16} className="text-slate-400 flex-shrink-0" aria-hidden="true" />
                <span>Search</span>
              </button>

              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={muteMut.isPending}
                onClick={() => {
                  setMenuOpen(false)
                  muteMut.mutate(!chat.isMuted)
                }}
                className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors disabled:opacity-50"
              >
                {chat.isMuted ? (
                  <>
                    <Bell size={16} className="text-emerald-400 flex-shrink-0" aria-hidden="true" />
                    <span>Unmute notifications</span>
                  </>
                ) : (
                  <>
                    <BellOff size={16} className="text-slate-400 flex-shrink-0" aria-hidden="true" />
                    <span>Mute notifications</span>
                  </>
                )}
              </button>

              <hr aria-hidden="true" className="my-1 border-border-subtle" />

              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  setMenuOpen(false)
                  setConfirmClearOpen(true)
                }}
                className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
              >
                <Trash2 size={16} className="text-amber-400 flex-shrink-0" aria-hidden="true" />
                <span>Clear chat</span>
              </button>

              {isGroup ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      setMenuOpen(false)
                      setConfirmLeaveOpen(true)
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-slate-200 hover:bg-surface-200 focus:bg-surface-200 focus:outline-none transition-colors"
                  >
                    <LogOut size={16} className="text-slate-400 flex-shrink-0" aria-hidden="true" />
                    <span>Leave group</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      setMenuOpen(false)
                      setConfirmBlockGroupOpen(true)
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-red-400 hover:bg-red-500/10 focus:bg-red-500/10 focus:outline-none transition-colors"
                  >
                    <Ban size={16} className="flex-shrink-0" aria-hidden="true" />
                    <span>Block group</span>
                  </button>
                </>
              ) : otherId ? (
                chat.blockedByMe ? (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    disabled={unblockMut.isPending}
                    onClick={() => {
                      setMenuOpen(false)
                      unblockMut.mutate()
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-emerald-400 hover:bg-emerald-500/10 focus:bg-emerald-500/10 focus:outline-none transition-colors disabled:opacity-50"
                  >
                    <ShieldCheck size={16} className="flex-shrink-0" aria-hidden="true" />
                    <span>Unblock user</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      setMenuOpen(false)
                      setConfirmBlockOpen(true)
                    }}
                    className="w-full px-3.5 py-2.5 min-h-[42px] flex items-center gap-3 text-left text-sm text-red-400 hover:bg-red-500/10 focus:bg-red-500/10 focus:outline-none transition-colors"
                  >
                    <Ban size={16} className="flex-shrink-0" aria-hidden="true" />
                    <span>Block user</span>
                  </button>
                )
              ) : null}
              </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* In-chat Search bar */}
      {isSearchOpen && (
        <div className="px-3 sm:px-5 py-2 border-b border-border-subtle bg-surface-100/90 flex items-center gap-2 flex-shrink-0">
          <div className="relative flex-1 min-w-0">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={chatSearchQuery}
              onChange={(e) => setChatSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  if (chatSearchQuery) {
                    setChatSearchQuery('')
                  } else {
                    setIsSearchOpen(false)
                    menuTriggerRef.current?.focus({ preventScroll: true })
                  }
                } else if (e.key === 'Enter' && matchIds.length > 0) {
                  e.preventDefault()
                  jumpMatch(e.shiftKey ? -1 : 1)
                }
              }}
              placeholder="Search in chat…"
              aria-label="Search messages in this chat"
              autoComplete="off"
              className="input w-full pl-9 pr-3 py-1.5 text-base md:text-xs min-h-[38px] sm:min-h-[34px]"
            />
          </div>

          {normalizedChatSearch && (
            <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap flex-shrink-0">
              {matchIds.length > 0 ? `${activeMatchIdx + 1} / ${matchIds.length}` : '0 results'}
            </span>
          )}

          <div className="flex items-center gap-0.5 flex-shrink-0">
            <button
              type="button"
              disabled={matchIds.length === 0}
              onClick={() => jumpMatch(-1)}
              aria-label="Previous match"
              className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronUp size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={matchIds.length === 0}
              onClick={() => jumpMatch(1)}
              aria-label="Next match"
              className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setChatSearchQuery('')
                setIsSearchOpen(false)
                menuTriggerRef.current?.focus({ preventScroll: true })
              }}
              aria-label="Close in-chat search"
              className="inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Action status notice */}
      {actionNotice && (
        <div
          role={actionNotice.type === 'err' ? 'alert' : 'status'}
          className={[
            'px-4 py-2 text-xs flex items-center justify-between gap-2 border-b flex-shrink-0',
            actionNotice.type === 'ok'
              ? 'bg-emerald-950/60 border-emerald-900/60 text-emerald-300'
              : 'bg-red-950/60 border-red-900/60 text-red-300',
          ].join(' ')}
        >
          <span>{actionNotice.text}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="Dismiss message"
            className="opacity-70 hover:opacity-100"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3"
      >
        {isBlockedGroup ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-12 px-4">
            <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-400 mb-3">
              <Ban size={22} aria-hidden="true" />
            </div>
            <p className="text-slate-200 text-sm font-medium">
              You blocked {chatTitle}
            </p>
            <p className="text-slate-500 text-xs mt-1 max-w-xs leading-relaxed">
              Messages aren't delivered while this group is blocked, and nobody can add you back until you unblock it.
            </p>
          </div>
        ) : isLoading && !msgList.length ? (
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
            <MessageCircle size={32} className="text-slate-700 mb-2" aria-hidden="true" />
            <p className="text-slate-400 text-sm font-medium">
              {isGroup
                ? `No messages in ${chatTitle} yet.`
                : `Start your conversation with ${other?.fullName || 'your classmate'}.`}
            </p>
            <p className="text-slate-500 text-xs mt-1">
              {isGroup
                ? 'Send a message to get the group chat going.'
                : 'Personal chats stay here unless you choose Clear chat.'}
            </p>
          </div>
        ) : (
          msgList.map((msg) => {
            const senderObj = typeof msg.senderId === 'object' ? (msg.senderId as any) : null
            const senderId = senderObj ? senderObj._id || senderObj.id : String(msg.senderId)
            const isMe = String(senderId) === String(myId)
            const isActiveMatch = activeMatchId === msg._id
            const isGroupRead =
              isGroup &&
              Array.isArray(msg.readBy) &&
              msg.readBy.some((id) => String(id) !== String(myId))

            return (
              <div
                key={msg._id}
                ref={(el) => {
                  if (el) messageNodeRefs.current.set(msg._id, el)
                  else messageNodeRefs.current.delete(msg._id)
                }}
                className={['flex gap-2.5', isMe ? 'flex-row-reverse' : ''].join(' ')}
              >
                <div className={['flex flex-col max-w-[82%] sm:max-w-[70%]', isMe ? 'items-end' : 'items-start'].join(' ')}>
                  {isGroup && !isMe && senderObj?.fullName && (
                    <span className="text-[11px] font-medium text-cv-300/90 px-1 mb-0.5">
                      {senderObj.fullName}
                    </span>
                  )}
                  <div
                    className={[
                      'px-3.5 py-2 rounded-xl text-sm break-words whitespace-pre-wrap transition-shadow',
                      isMe
                        ? 'bg-cv-600 text-white rounded-tr-sm'
                        : 'bg-surface-200 text-slate-200 rounded-tl-sm',
                      isActiveMatch ? 'ring-2 ring-amber-400' : '',
                    ].join(' ')}
                  >
                    {isSearchOpen && normalizedChatSearch
                      ? renderHighlightedText(msg.content, chatSearchQuery, isActiveMatch)
                      : msg.content}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5 px-0.5">
                    <span className="text-[10px] text-slate-600">
                      {safeFormatTime(msg.createdAt)}
                    </span>
                    {isMe && msg.state === 'pending' && <span role="status" className="text-xs text-slate-400">Sending…</span>}
                    {isMe && msg.state === 'failed' && (
                      <span className="text-xs text-red-400" role="alert">
                        {msg.errorText}
                        {!isBlocked && !cannotSendInGroup && (
                          <button type="button" className="underline p-1"
                            onClick={() => void send(msg.content, msg.clientMessageId)}>Retry</button>
                        )}
                      </span>
                    )}
                    {isMe && !msg.state && (
                      (isGroup ? isGroupRead : msg.isRead) ? (
                        <span title="Read"><CheckCheck size={12} className="text-emerald-400" /></span>
                      ) : !isGroup && msg.deliveredAt ? (
                        <span title="Delivered"><CheckCheck size={12} className="text-slate-400" /></span>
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
        {!isGroup && !isBlocked && isOtherTyping && (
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

      {/* Input / Block banner */}
      <div className="px-3 sm:px-5 pt-2.5 sm:py-3 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] border-t border-border-subtle flex-shrink-0 bg-surface-100/30">
        {isBlockedGroup ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg bg-surface-200/80 border border-border-default px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300 min-w-0">
              <Ban size={15} className="text-red-400 flex-shrink-0" aria-hidden="true" />
              <span>You blocked this group. Unblock to rejoin and send messages.</span>
            </div>
            <button
              type="button"
              onClick={() => unblockGroupMut.mutate()}
              disabled={unblockGroupMut.isPending}
              className="btn-secondary btn-sm min-h-[38px] sm:min-h-0 flex-shrink-0"
            >
              {unblockGroupMut.isPending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
              <span>Unblock</span>
            </button>
          </div>
        ) : isBlockedInGroup ? (
          <div className="flex items-center justify-center gap-2 rounded-lg bg-red-950/35 border border-red-900/50 px-3.5 py-3 text-xs sm:text-sm text-red-300">
            <Ban size={15} className="text-red-400 flex-shrink-0" aria-hidden="true" />
            <span>You were blocked from sending messages in this group by an admin.</span>
          </div>
        ) : isChatClosed && !isGroupAdmin ? (
          <div className="flex items-center justify-center gap-2 rounded-lg bg-surface-200/70 border border-border-default px-3.5 py-3 text-xs sm:text-sm text-slate-300">
            <Lock size={15} className="text-amber-400 flex-shrink-0" aria-hidden="true" />
            <span>Only admins can send messages in this group.</span>
          </div>
        ) : !isGroup && chat.blockedByMe ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg bg-surface-200/80 border border-border-default px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300 min-w-0">
              <Ban size={15} className="text-red-400 flex-shrink-0" aria-hidden="true" />
              <span>You blocked this user. Unblock to send messages.</span>
            </div>
            <button
              type="button"
              onClick={() => unblockMut.mutate()}
              disabled={unblockMut.isPending}
              className="btn-secondary btn-sm min-h-[38px] sm:min-h-0 flex-shrink-0"
            >
              {unblockMut.isPending ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
              <span>Unblock</span>
            </button>
          </div>
        ) : !isGroup && chat.blockedMe ? (
          <div className="flex items-center justify-center gap-2 rounded-lg bg-surface-200/60 border border-border-subtle px-3.5 py-3 text-xs sm:text-sm text-slate-400">
            <Ban size={15} className="text-slate-500 flex-shrink-0" aria-hidden="true" />
            <span>You can't send messages to this user.</span>
          </div>
        ) : (
          <>
            {isGroup && isChatClosed && isGroupAdmin && (
              <p className="text-2xs text-amber-300/90 mb-1.5 flex items-center gap-1.5">
                <Lock size={11} aria-hidden="true" />
                <span>Chat is closed — only admins can send messages.</span>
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
                disabled={cannotSendInGroup}
                placeholder={isGroup ? `Message ${chatTitle}…` : `Message ${other?.fullName || 'classmate'}…`}
                aria-label={isGroup ? `Message ${chatTitle}` : `Message ${other?.fullName || 'classmate'}`}
                rows={1}
                className="flex-1 resize-none input text-base md:text-sm py-2.5 min-h-[44px] sm:min-h-[42px] max-h-28"
                style={{ scrollbarWidth: 'thin' }}
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={!content.trim() || cannotSendInGroup}
                className="btn btn-primary p-2.5 flex-shrink-0 min-w-[44px] h-[44px] sm:min-w-0 sm:h-10"
                aria-label="Send"
              >
                <Send size={16} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Modals */}
      {showNewGroupModal && (
        <NewGroupModal
          allChats={allChats}
          myId={myId}
          onClose={() => setShowNewGroupModal(false)}
          onCreated={(created) => {
            setShowNewGroupModal(false)
            onGroupCreated(created)
          }}
        />
      )}

      {showAddMembersModal && isGroup && (
        <AddMembersModal
          group={chat}
          allChats={allChats}
          myId={myId}
          onClose={() => setShowAddMembersModal(false)}
          onAdded={(res) => {
            setShowAddMembersModal(false)
            if (res?.chat) {
              queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
                Array.isArray(old) ? old.map((c) => (c._id === chat._id ? { ...c, participants: res.chat.participants } : c)) : old
              )
            }
            queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
            const added = Number(res?.addedCount || 0)
            const skipped = Number(res?.skippedCount || 0)
            if (skipped > 0) {
              showNotice('ok', `Added ${added} member${added !== 1 ? 's' : ''}. ${skipped} couldn't be added (blocked this group or unavailable).`)
            } else {
              showNotice('ok', `Added ${added} member${added !== 1 ? 's' : ''}.`)
            }
          }}
        />
      )}

      {confirmClearOpen && (
        <ConfirmDialog
          title="Clear chat?"
          description="All messages in this chat will be cleared only for you. Other participants will still see their copy."
          confirmLabel="Clear chat"
          confirmVariant="danger"
          pending={clearMut.isPending}
          onCancel={() => setConfirmClearOpen(false)}
          onConfirm={() => clearMut.mutate()}
        />
      )}

      {confirmLeaveOpen && isGroup && (
        <ConfirmDialog
          title={`Leave ${chatTitle}?`}
          description="You will be removed from this group. Any remaining member can add you back later."
          confirmLabel="Leave group"
          confirmVariant="danger"
          pending={leaveMut.isPending}
          onCancel={() => setConfirmLeaveOpen(false)}
          onConfirm={() => leaveMut.mutate()}
        />
      )}

      {confirmBlockGroupOpen && isGroup && (
        <ConfirmDialog
          title={`Block ${chatTitle}?`}
          description="You will leave this group and nobody can add you back until you unblock it in Settings → Blocked Groups."
          confirmLabel="Block group"
          confirmVariant="danger"
          pending={blockGroupMut.isPending}
          onCancel={() => setConfirmBlockGroupOpen(false)}
          onConfirm={() => blockGroupMut.mutate()}
        />
      )}

      {confirmBlockOpen && other && (
        <ConfirmDialog
          title={`Block ${other.fullName || 'this user'}?`}
          description="They won't be able to send you personal messages until you unblock them from Settings → Blocked Users."
          confirmLabel="Block user"
          confirmVariant="danger"
          pending={blockMut.isPending}
          onCancel={() => setConfirmBlockOpen(false)}
          onConfirm={() => blockMut.mutate()}
        />
      )}
    </>
  )
}

// ─── Accessible Native Modal Dialog Wrapper ───────────────────────────────────
function ModalDialog({
  titleId,
  maxWidthClass = 'max-w-sm',
  onClose,
  children,
}: {
  titleId: string
  maxWidthClass?: string
  onClose(): void
  children: React.ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const pressedOutsideRef = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (typeof dialog.showModal === 'function' && !dialog.open) {
      dialog.showModal()
    }
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  const isOutsideCard = (e: React.PointerEvent<HTMLDialogElement>) => {
    const card = cardRef.current
    if (!card) return false
    const r = card.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = ''
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutsideCard(e)
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutsideCard(e)) {
          onClose()
        }
        pressedOutsideRef.current = false
      }}
      className="m-auto w-full max-w-none bg-transparent border-0 p-3 sm:p-4 text-inherit backdrop:bg-black/65 open:flex items-center justify-center focus:outline-none"
      {...({ closedby: 'any' } as any)}
    >
      <div
        ref={cardRef}
        className={`card w-full ${maxWidthClass} max-h-[85dvh] overflow-y-auto shadow-2xl border-border-default`}
      >
        {children}
      </div>
    </dialog>
  )
}

// ─── Confirm Dialog ───────────────────────────────────────────────────────────
function ConfirmDialog({
  title,
  description,
  confirmLabel,
  confirmVariant = 'danger',
  pending,
  onCancel,
  onConfirm,
}: {
  title: string
  description: string
  confirmLabel: string
  confirmVariant?: 'danger' | 'primary'
  pending?: boolean
  onCancel(): void
  onConfirm(): void
}) {
  const titleId = useId()
  return (
    <ModalDialog titleId={titleId} maxWidthClass="max-w-sm" onClose={onCancel}>
      <div className="p-5 space-y-4">
        <div className="space-y-1.5">
          <h1 id={titleId} className="text-base font-semibold text-white">
            {title}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            {description}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            disabled={pending}
            className="btn-secondary btn-sm min-h-[40px] sm:min-h-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className={
              confirmVariant === 'danger'
                ? 'btn-danger btn-sm min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5'
                : 'btn-primary btn-sm min-h-[40px] sm:min-h-0 inline-flex items-center gap-1.5'
            }
          >
            {pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </ModalDialog>
  )
}

// ─── New Personal Friend Group Modal ──────────────────────────────────────────
function NewGroupModal({
  allChats,
  myId,
  onClose,
  onCreated,
}: {
  allChats: DirectChat[]
  myId?: string
  onClose(): void
  onCreated(chat: DirectChat): void
}) {
  const titleId = useId()
  const [groupName, setGroupName] = useState('')
  const [friendFilter, setFriendFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [errMsg, setErrMsg] = useState('')

  // Build unique non-blocked friends list from existing 1-on-1 personal chats
  const friends = useMemo(() => {
    const map = new Map<string, any>()
    for (const c of allChats) {
      if (c.isGroup || c.blockedByMe || c.blockedMe) continue
      const p = getOtherParticipant(c.participants, myId)
      if (!p) continue
      const pid = String(p._id || p.id || '')
      if (!pid || pid === String(myId)) continue
      if (!map.has(pid)) map.set(pid, p)
    }
    return Array.from(map.values())
  }, [allChats, myId])

  const filteredFriends = useMemo(() => {
    const q = friendFilter.trim().toLowerCase()
    if (!q) return friends
    return friends.filter(
      (f) =>
        String(f.fullName || '').toLowerCase().includes(q) ||
        String(f.email || '').toLowerCase().includes(q)
    )
  }, [friends, friendFilter])

  const toggleFriend = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= 50) return prev
      return [...prev, id]
    })
  }

  const createMut = useMutation({
    mutationFn: () => directChatsApi.createGroup(groupName.trim(), selectedIds),
    onSuccess: (created: any) => {
      onCreated(created as DirectChat)
    },
    onError: (err: any) => {
      setErrMsg(err?.response?.data?.error?.message || 'Failed to create group.')
    },
  })

  const canSubmit = groupName.trim().length > 0 && selectedIds.length > 0 && !createMut.isPending

  return (
    <ModalDialog titleId={titleId} maxWidthClass="max-w-md" onClose={onClose}>
      <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2 sticky top-0 bg-surface-100 z-10">
        <div>
          <h1 id={titleId} className="text-base font-semibold text-white flex items-center gap-2">
            <UserPlus size={16} className="text-cv-400" aria-hidden="true" />
            <span>New Group</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {selectedIds.length} member{selectedIds.length !== 1 ? 's' : ''} selected
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (canSubmit) {
            setErrMsg('')
            createMut.mutate()
          }
        }}
        className="p-4 space-y-4"
      >
        <div>
          <label htmlFor="new-group-name" className="label">Group name</label>
          <input
            id="new-group-name"
            type="text"
            autoFocus
            maxLength={60}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="e.g. Weekend Study Squad"
            className="input w-full text-base md:text-sm min-h-[42px]"
          />
          <p className="text-[11px] text-slate-500 mt-1 text-right">{groupName.length} / 60</p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="label mb-0">Select friends</span>
            <span className="text-[11px] text-slate-500">Max 50</span>
          </div>

          {friends.length > 0 && (
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={friendFilter}
                onChange={(e) => setFriendFilter(e.target.value)}
                placeholder="Filter friends by name or email…"
                aria-label="Filter friends"
                autoComplete="off"
                className="input w-full pl-8 pr-3 py-1.5 text-base md:text-xs min-h-[38px]"
              />
            </div>
          )}

          {friends.length === 0 ? (
            <div className="rounded-lg border border-border-subtle bg-surface-200/40 p-4 text-center">
              <p className="text-xs text-slate-300 font-medium">No friends available yet.</p>
              <p className="text-2xs text-slate-500 mt-1 leading-relaxed">
                Start a 1-on-1 chat from Class Groups or Space first, then come back to create a group.
              </p>
            </div>
          ) : filteredFriends.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No friends matching "{friendFilter.trim()}".
            </p>
          ) : (
            <ul className="max-h-56 overflow-y-auto space-y-1 pr-0.5" role="group" aria-label="Friends list">
              {filteredFriends.map((friend) => {
                const fid = String(friend._id || friend.id)
                const checked = selectedIds.includes(fid)
                return (
                  <li key={fid}>
                    <button
                      type="button"
                      onClick={() => toggleFriend(fid)}
                      aria-pressed={checked}
                      className={[
                        'w-full px-3 py-2 min-h-[50px] rounded-lg border flex items-center gap-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500',
                        checked
                          ? 'bg-cv-900/50 border-cv-500/50 text-white'
                          : 'bg-surface-200/30 border-transparent hover:bg-surface-200 text-slate-200',
                      ].join(' ')}
                    >
                      <div className="w-8 h-8 rounded-full bg-surface-300 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden flex-shrink-0">
                        {friend.profileImageUrl ? (
                          <img src={resolveAssetUrl(friend.profileImageUrl)} alt={friend.fullName} className="w-full h-full object-cover" />
                        ) : (
                          (friend.fullName || 'U').charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{friend.fullName}</p>
                        <p className="text-xs text-slate-400 truncate">{friend.email}</p>
                      </div>
                      <span
                        aria-hidden="true"
                        className={[
                          'w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 border transition-colors',
                          checked
                            ? 'bg-cv-500 border-cv-400 text-white'
                            : 'border-slate-600 bg-transparent',
                        ].join(' ')}
                      >
                        {checked && <Check size={12} strokeWidth={3} />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {errMsg && (
          <p className="text-xs text-red-400" role="alert">
            {errMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary btn-sm min-h-[42px] sm:min-h-0"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-primary btn-sm min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5"
          >
            {createMut.isPending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            <span>Create Group</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}

// ─── Add Members Modal (any member adds from their own contacts) ──────────────
function AddMembersModal({
  group,
  allChats,
  myId,
  onClose,
  onAdded,
}: {
  group: DirectChat
  allChats: DirectChat[]
  myId?: string
  onClose(): void
  onAdded(res: { chat: DirectChat; addedCount: number; skippedCount: number }): void
}) {
  const titleId = useId()
  const [filter, setFilter] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [errMsg, setErrMsg] = useState('')

  const existingIds = useMemo(() => {
    const s = new Set<string>()
    for (const p of group.participants || []) {
      const pid = String((p as any)?._id || (p as any)?.id || p || '')
      if (pid) s.add(pid)
    }
    return s
  }, [group.participants])

  const remainingSlots = Math.max(0, 51 - existingIds.size)

  // Only show non-blocked 1-on-1 contacts not already in this group
  const candidates = useMemo(() => {
    const map = new Map<string, any>()
    for (const c of allChats) {
      if (c.isGroup || c.blockedByMe || c.blockedMe) continue
      const p = getOtherParticipant(c.participants, myId)
      if (!p) continue
      const pid = String(p._id || p.id || '')
      if (!pid || pid === String(myId) || existingIds.has(pid)) continue
      if (!map.has(pid)) map.set(pid, p)
    }
    return Array.from(map.values())
  }, [allChats, myId, existingIds])

  const filteredCandidates = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return candidates
    return candidates.filter(
      (f) =>
        String(f.fullName || '').toLowerCase().includes(q) ||
        String(f.email || '').toLowerCase().includes(q)
    )
  }, [candidates, filter])

  const toggleContact = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length >= remainingSlots) return prev
      return [...prev, id]
    })
  }

  const addMut = useMutation({
    mutationFn: () => directChatsApi.addGroupMembers(group._id, selectedIds),
    onSuccess: (res: any) => {
      onAdded(res)
    },
    onError: (err: any) => {
      setErrMsg(err?.response?.data?.error?.message || 'Failed to add members.')
    },
  })

  const canSubmit = selectedIds.length > 0 && remainingSlots > 0 && !addMut.isPending

  return (
    <ModalDialog titleId={titleId} maxWidthClass="max-w-md" onClose={onClose}>
      <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2 sticky top-0 bg-surface-100 z-10">
        <div className="min-w-0">
          <h1 id={titleId} className="text-base font-semibold text-white flex items-center gap-2">
            <UserPlus size={16} className="text-cv-400 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">Add Members</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5 truncate">
            {selectedIds.length} selected · {remainingSlots} spot{remainingSlots !== 1 ? 's' : ''} left in {group.name || 'group'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (canSubmit) {
            setErrMsg('')
            addMut.mutate()
          }
        }}
        className="p-4 space-y-4"
      >
        {candidates.length > 0 && (
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search your contacts…"
              aria-label="Search contacts to add"
              autoComplete="off"
              className="input w-full pl-8 pr-3 py-2 text-base md:text-sm min-h-[40px]"
            />
          </div>
        )}

        {remainingSlots === 0 ? (
          <div className="rounded-lg border border-border-subtle bg-surface-200/40 p-4 text-center">
            <p className="text-xs text-slate-300 font-medium">This group is full (51 members max).</p>
          </div>
        ) : candidates.length === 0 ? (
          <div className="rounded-lg border border-border-subtle bg-surface-200/40 p-4 text-center">
            <p className="text-xs text-slate-300 font-medium">No new contacts available to add.</p>
            <p className="text-2xs text-slate-500 mt-1 leading-relaxed">
              Everyone from your personal chats is already here. Other members can add their own contacts too.
            </p>
          </div>
        ) : filteredCandidates.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No contacts matching "{filter.trim()}".
          </p>
        ) : (
          <ul className="max-h-64 overflow-y-auto space-y-1 pr-0.5" role="group" aria-label="Contacts to add">
            {filteredCandidates.map((friend) => {
              const fid = String(friend._id || friend.id)
              const checked = selectedIds.includes(fid)
              return (
                <li key={fid}>
                  <button
                    type="button"
                    onClick={() => toggleContact(fid)}
                    aria-pressed={checked}
                    className={[
                      'w-full px-3 py-2 min-h-[50px] rounded-lg border flex items-center gap-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500',
                      checked
                        ? 'bg-cv-900/50 border-cv-500/50 text-white'
                        : 'bg-surface-200/30 border-transparent hover:bg-surface-200 text-slate-200',
                    ].join(' ')}
                  >
                    <div className="w-8 h-8 rounded-full bg-surface-300 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden flex-shrink-0">
                      {friend.profileImageUrl ? (
                        <img src={resolveAssetUrl(friend.profileImageUrl)} alt={friend.fullName} className="w-full h-full object-cover" />
                      ) : (
                        (friend.fullName || 'U').charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{friend.fullName}</p>
                      <p className="text-xs text-slate-400 truncate">{friend.email}</p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={[
                        'w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 border transition-colors',
                        checked
                          ? 'bg-cv-500 border-cv-400 text-white'
                          : 'border-slate-600 bg-transparent',
                      ].join(' ')}
                    >
                      {checked && <Check size={12} strokeWidth={3} />}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {errMsg && (
          <p className="text-xs text-red-400" role="alert">
            {errMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary btn-sm min-h-[42px] sm:min-h-0"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="btn-primary btn-sm min-h-[42px] sm:min-h-0 inline-flex items-center gap-1.5"
          >
            {addMut.isPending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
            <span>Add</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}

// ─── Group Members & Admin Controls Modal ────────────────────────────────────
function GroupMembersModal({
  chat,
  myId,
  onClose,
}: {
  chat: DirectChat
  myId?: string
  onClose(): void
}) {
  const titleId = useId()
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current)
  }, [])

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text })
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setNotice(null), 3200)
  }

  const meta = deriveGroupMeta(chat)
  const isViewerAdmin = meta.adminSet.has(String(myId))
  const isChatClosed = meta.isChatClosed

  const members = useMemo(() => {
    const raw = Array.isArray(chat.participants) ? chat.participants.filter((p) => p && typeof p === 'object') : []
    return [...raw].sort((a: any, b: any) => {
      const aid = getParticipantIdLocal(a)
      const bid = getParticipantIdLocal(b)
      const rank = (id: string) => {
        if (id === meta.creatorId) return 0
        if (meta.adminSet.has(id)) return 1
        if (meta.blockedSet.has(id)) return 3
        return 2
      }
      const rDiff = rank(aid) - rank(bid)
      if (rDiff !== 0) return rDiff
      return String(a.fullName || '').localeCompare(String(b.fullName || ''))
    })
  }, [chat.participants, meta.creatorId, meta.adminSet, meta.blockedSet])

  const patchChatCache = (updater: (c: DirectChat) => DirectChat) => {
    queryClient.setQueryData(['direct-chats'], (old: DirectChat[] | undefined) =>
      Array.isArray(old) ? old.map((c) => (c._id === chat._id ? updater(c) : c)) : old
    )
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
  }

  const lockMut = useMutation({
    mutationFn: (closed: boolean) => directChatsApi.setGroupChatLock(chat._id, closed),
    onMutate: () => setBusyKey('lock'),
    onSuccess: (_res, closed) => {
      patchChatCache((c) => ({ ...c, isChatClosed: closed }))
      showMsg('ok', closed ? 'Chat closed — only admins can send messages.' : 'Chat opened — all members can send messages.')
    },
    onError: (err: any) => showMsg('err', err?.response?.data?.error?.message || 'Failed to update chat lock.'),
    onSettled: () => setBusyKey(null),
  })

  const adminMut = useMutation({
    mutationFn: ({ targetId, makeAdmin }: { targetId: string; makeAdmin: boolean }) =>
      directChatsApi.setMemberAdmin(chat._id, targetId, makeAdmin),
    onMutate: ({ targetId }) => setBusyKey(`admin:${targetId}`),
    onSuccess: (res: any, { makeAdmin }) => {
      patchChatCache((c) => ({
        ...c,
        admins: Array.isArray(res?.admins) ? res.admins : c.admins,
      }))
      showMsg('ok', makeAdmin ? 'Promoted to group admin.' : 'Admin access removed.')
    },
    onError: (err: any) => showMsg('err', err?.response?.data?.error?.message || 'Failed to update admin status.'),
    onSettled: () => setBusyKey(null),
  })

  const blockMut = useMutation({
    mutationFn: (targetId: string) => directChatsApi.blockGroupMember(chat._id, targetId),
    onMutate: (targetId) => setBusyKey(`block:${targetId}`),
    onSuccess: (res: any) => {
      patchChatCache((c) => ({
        ...c,
        admins: Array.isArray(res?.admins) ? res.admins : c.admins,
        blockedMembers: Array.isArray(res?.blockedMembers) ? res.blockedMembers : c.blockedMembers,
      }))
      showMsg('ok', 'Member blocked inside this group only.')
    },
    onError: (err: any) => showMsg('err', err?.response?.data?.error?.message || 'Failed to block member.'),
    onSettled: () => setBusyKey(null),
  })

  const unblockMut = useMutation({
    mutationFn: (targetId: string) => directChatsApi.unblockGroupMember(chat._id, targetId),
    onMutate: (targetId) => setBusyKey(`unblock:${targetId}`),
    onSuccess: (res: any) => {
      patchChatCache((c) => ({
        ...c,
        blockedMembers: Array.isArray(res?.blockedMembers) ? res.blockedMembers : c.blockedMembers,
      }))
      showMsg('ok', 'Member unblocked in this group.')
    },
    onError: (err: any) => showMsg('err', err?.response?.data?.error?.message || 'Failed to unblock member.'),
    onSettled: () => setBusyKey(null),
  })

  const blockedCount = members.filter((m: any) => meta.blockedSet.has(getParticipantIdLocal(m))).length

  return (
    <ModalDialog titleId={titleId} maxWidthClass="max-w-md" onClose={onClose}>
      <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2 sticky top-0 bg-surface-100 z-10">
        <div className="min-w-0">
          <h1 id={titleId} className="text-base font-semibold text-white truncate">
            {chat.name || 'Friend Group'}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {members.length} member{members.length !== 1 ? 's' : ''}
            {blockedCount > 0 ? ` · ${blockedCount} blocked in group` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-slate-400 hover:text-white hover:bg-surface-200 transition-colors"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="p-3.5 space-y-3">
        {notice && (
          <div
            role={notice.type === 'err' ? 'alert' : 'status'}
            className={
              notice.type === 'ok'
                ? 'rounded-lg bg-emerald-950/60 border border-emerald-900/60 px-3 py-2 text-xs text-emerald-300'
                : 'rounded-lg bg-red-950/60 border border-red-900/60 px-3 py-2 text-xs text-red-300'
            }
          >
            {notice.text}
          </div>
        )}

        {/* Admin control: Close / Open group chat box */}
        {isViewerAdmin && (
          <div className="rounded-lg border border-border-default bg-surface-200/50 p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={
                  isChatClosed
                    ? 'w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0'
                    : 'w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 flex-shrink-0'
                }
              >
                {isChatClosed ? <Lock size={15} aria-hidden="true" /> : <Unlock size={15} aria-hidden="true" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Group chat box</p>
                <p className="text-[11px] text-slate-400 truncate">
                  {isChatClosed ? 'Closed — only admins can send' : 'Open — everyone can send'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey === 'lock'}
              onClick={() => lockMut.mutate(!isChatClosed)}
              className={
                isChatClosed
                  ? 'btn-secondary btn-xs min-h-[34px] px-3 flex-shrink-0 inline-flex items-center gap-1.5 text-emerald-300 border-emerald-500/30'
                  : 'btn-secondary btn-xs min-h-[34px] px-3 flex-shrink-0 inline-flex items-center gap-1.5 text-amber-300 border-amber-500/30'
              }
            >
              {busyKey === 'lock' ? (
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              ) : isChatClosed ? (
                <Unlock size={12} aria-hidden="true" />
              ) : (
                <Lock size={12} aria-hidden="true" />
              )}
              <span>{isChatClosed ? 'Open chat' : 'Close chat'}</span>
            </button>
          </div>
        )}

        {isViewerAdmin && (
          <p className="text-[11px] text-slate-500 leading-relaxed px-0.5">
            Blocking a member here only stops them in this group — normal 1-on-1 chats stay open. Any admin can unblock them.
          </p>
        )}

        <ul className="space-y-2">
          {members.map((m: any) => {
            const mid = getParticipantIdLocal(m)
            const isMe = mid === String(myId)
            const isCreator = mid === meta.creatorId
            const isAdmin = meta.adminSet.has(mid)
            const isMemberBlocked = meta.blockedSet.has(mid)
            const yr = m.year ?? m.currentYear
            const canManage = isViewerAdmin && !isCreator && !isMe
            const isRowBusy =
              busyKey === `admin:${mid}` || busyKey === `block:${mid}` || busyKey === `unblock:${mid}`

            return (
              <li
                key={mid}
                className={[
                  'rounded-lg border px-3 py-2.5 space-y-2',
                  isMemberBlocked
                    ? 'bg-red-950/20 border-red-900/40'
                    : 'bg-surface-200/40 border-border-subtle',
                ].join(' ')}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative flex-shrink-0">
                    <div className="w-9 h-9 rounded-full bg-surface-300 border border-border-subtle flex items-center justify-center text-xs font-bold text-slate-200 overflow-hidden">
                      {m.profileImageUrl ? (
                        <img src={resolveAssetUrl(m.profileImageUrl)} alt={m.fullName} className="w-full h-full object-cover" />
                      ) : (
                        (m.fullName || 'U').charAt(0).toUpperCase()
                      )}
                    </div>
                    {m.isOnline && !isMemberBlocked && (
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-surface-100" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-1.5">
                      <p className="text-sm font-medium text-white truncate">
                        {m.fullName}
                        {isMe && <span className="text-xs text-slate-400 font-normal"> (You)</span>}
                      </p>
                      {isCreator ? (
                        <span className="inline-flex items-center gap-1 badge bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">
                          <Crown size={10} aria-hidden="true" />
                          Creator
                        </span>
                      ) : isAdmin ? (
                        <span className="inline-flex items-center gap-1 badge badge-primary text-[10px]">
                          <Shield size={10} aria-hidden="true" />
                          Admin
                        </span>
                      ) : null}
                      {isMemberBlocked && (
                        <span className="inline-flex items-center gap-1 badge badge-danger text-[10px]">
                          <Ban size={10} aria-hidden="true" />
                          Blocked in group
                        </span>
                      )}
                      {yr && <span className="badge badge-default text-[10px]">Year {yr}</span>}
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-0.5">{m.email}</p>
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center flex-wrap gap-1.5 pl-12">
                    {isMemberBlocked ? (
                      <button
                        type="button"
                        disabled={isRowBusy}
                        onClick={() => unblockMut.mutate(mid)}
                        className="btn-secondary btn-xs min-h-[32px] px-2.5 inline-flex items-center gap-1 text-emerald-300 border-emerald-500/30"
                      >
                        {busyKey === `unblock:${mid}` ? (
                          <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <ShieldCheck size={12} aria-hidden="true" />
                        )}
                        <span>Unblock in group</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => adminMut.mutate({ targetId: mid, makeAdmin: !isAdmin })}
                          className="btn-secondary btn-xs min-h-[32px] px-2.5 inline-flex items-center gap-1"
                        >
                          {busyKey === `admin:${mid}` ? (
                            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                          ) : isAdmin ? (
                            <ShieldOff size={12} className="text-amber-400" aria-hidden="true" />
                          ) : (
                            <Shield size={12} className="text-cv-400" aria-hidden="true" />
                          )}
                          <span>{isAdmin ? 'Remove admin' : 'Make admin'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => blockMut.mutate(mid)}
                          title={`Block ${m.fullName} in this group only (normal chats unaffected)`}
                          className="btn-danger btn-xs min-h-[32px] px-2.5 inline-flex items-center gap-1"
                        >
                          {busyKey === `block:${mid}` ? (
                            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                          ) : (
                            <Ban size={12} aria-hidden="true" />
                          )}
                          <span>Block in group</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </ModalDialog>
  )
}

// ─── Minimal Profile Modal ────────────────────────────────────────────────────
function ProfileModal({ user, onClose }: { user: any; onClose(): void }) {
  const titleId = useId()
  return (
    <ModalDialog titleId={titleId} maxWidthClass="max-w-xs" onClose={onClose}>
      <div className="p-4 border-b border-border-subtle flex items-center justify-between gap-2">
        <h1 id={titleId} className="text-sm font-semibold text-white">Profile</h1>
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
    </ModalDialog>
  )
}
