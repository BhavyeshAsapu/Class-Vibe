import { acceptMessage } from './useOutbox'
import { sender, type Row } from './messageMerge'
import { useEffect, useCallback, useState } from 'react'
import { io, Socket } from 'socket.io-client'
import { useAuthStore, useNotificationStore, useUIStore, normalizeDashboardStats } from '@/store'
import { academicHelpApi, directChatsApi, notificationsApi, getAccessToken, SOCKET_URL } from '@/api'
import { useQueryClient, QueryClient } from '@tanstack/react-query'

let globalSocket: Socket | null = null
let connectedUserId: string | null = null
let listenersAttached = false
const socketSubscribers = new Set<() => void>()

function notifySocketChange() {
  socketSubscribers.forEach((fn) => fn())
}

function syncHelpUnreadCount() {
  const user = useAuthStore.getState().user
  academicHelpApi.getRequests()
    .then((reqs: any) => {
      if (Array.isArray(reqs)) {
        const myId = String(user?.id || (user as any)?._id || '')
        const pendingIncoming = reqs.filter((r) => {
          if (r.status !== 'PENDING') return false
          const rid = String((r.requesterId as any)?._id ?? (r.requesterId as any)?.id ?? r.requesterId ?? '')
          return Boolean(rid && myId && rid !== myId)
        }).length

        const unseenAcceptedSent = reqs.filter((r) => {
          if (r.status !== 'ACCEPTED') return false
          const rid = String((r.requesterId as any)?._id ?? (r.requesterId as any)?.id ?? r.requesterId ?? '')
          const isRequester = Boolean(rid && myId && rid === myId)
          if (!isRequester) return false
          if (!r.requesterSeenAt) return true
          if (r.respondedAt && new Date(r.requesterSeenAt) < new Date(r.respondedAt)) return true
          return false
        }).length

        useNotificationStore.getState().setAcademicHelpUnreadCount(pendingIncoming + unseenAcceptedSent)
      }
    })
    .catch(() => { })
}

function syncBellUnreadCount() {
  notificationsApi.getUnreadCount()
    .then((r: any) => {
      if (typeof r?.count === 'number') {
        useNotificationStore.getState().setUnreadCount(r.count)
      }
    })
    .catch(() => { })
}

function setupSocketListeners(socket: Socket, queryClient: QueryClient) {
  if (listenersAttached) return
  listenersAttached = true

  socket.on('connect', () => {
    notifySocketChange()
  })

  socket.on('disconnect', () => {
    notifySocketChange()
  })

  socket.on('connect_error', (err) => {
    const isRefused = err.message?.includes('ECONNREFUSED') || err.message?.includes('xhr poll error')
    if (!isRefused && import.meta.env.DEV) {
      console.warn('[Socket] Connection error:', err.message)
    }
  })

  // Push notification — single authoritative event + server unread count sync (avoids +2 double counting & phantom badges)
  socket.on('notification:new', () => {
    syncBellUnreadCount()
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
  })

  // Real-time Academic Help events
  socket.on('academic-help:updated', () => {
    queryClient.invalidateQueries({ queryKey: ['academic-help'] })
    syncHelpUnreadCount()
  })

  socket.on('academic-help:accepted', () => {
    queryClient.invalidateQueries({ queryKey: ['academic-help'] })
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
    syncHelpUnreadCount()
  })

  socket.on('direct:delivered', ({ chatId, messageId, deliveredAt }) => {
    queryClient.setQueryData<Row[]>(['direct-messages', chatId], old =>
      old?.map(m => m._id === messageId ? { ...m, deliveredAt } : m))
  })

  // Real-time Direct / Personal Chat message
  socket.on('direct-message:new', (data: any) => {
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
    if (data?.chatId) {
      if (data.message?._id) acceptMessage(queryClient, ['direct-messages', data.chatId], data.message)
      else queryClient.invalidateQueries({ queryKey: ['direct-messages', data.chatId] })
      if (data.message?._id && data.message.recipientId && sender(data.message) !== connectedUserId) {
        socket.emit('direct:received', data.message._id)
      }
    }
    directChatsApi.getChats()
      .then((chats: any) => {
        if (Array.isArray(chats)) {
          useNotificationStore.getState().setDirectUnreadCount(
            chats.reduce((acc, c) => acc + (c.isMuted ? 0 : (c.unreadCount || 0)), 0)
          )
        }
      })
      .catch(() => { })
  })

  // Real-time Personal Friend Group created / updated / removed
  socket.on('direct-chat:created', () => {
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
  })

  socket.on('direct-chat:updated', () => {
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
  })

  socket.on('direct-chat:removed', () => {
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
    directChatsApi.getChats()
      .then((chats: any) => {
        if (Array.isArray(chats)) {
          useNotificationStore.getState().setDirectUnreadCount(
            chats.reduce((acc, c) => acc + (c.isMuted ? 0 : (c.unreadCount || 0)), 0)
          )
        }
      })
      .catch(() => { })
  })

  // Real-time Block / Unblock sync
  socket.on('direct:block-updated', () => {
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
    queryClient.invalidateQueries({ queryKey: ['blocked-users'] })
  })

  socket.on('direct:blocked-groups-updated', () => {
    queryClient.invalidateQueries({ queryKey: ['blocked-groups'] })
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
  })

  // Real-time Class Group Message
  socket.on('class-group:message', (data: any) => {
    queryClient.invalidateQueries({ queryKey: ['class-groups'] })
    if (data?.groupId) {
      if (data.message?._id) acceptMessage(queryClient, ['group-messages', data.groupId], data.message)
      else queryClient.invalidateQueries({ queryKey: ['group-messages', data.groupId] })
    }
  })

  // Real-time global Space access updates
  socket.on('space:access-updated', (data: { hasAccess?: boolean }) => {
    const currentUser = useAuthStore.getState().user
    if (currentUser && typeof data?.hasAccess === 'boolean') {
      useAuthStore.getState().setUser({
        ...currentUser,
        hasSpaceAccess: data.hasAccess,
      })
    }
    queryClient.invalidateQueries({ queryKey: ['space-my-access'] })
    queryClient.invalidateQueries({ queryKey: ['space-search'] })
    queryClient.invalidateQueries({ queryKey: ['admin-space-settings'] })
  })

  // Real-time global UI settings updates (patch both UIStore AND user object so later profile updates never revert)
  socket.on('ui:settings-updated', (data: {
    logoutPlacement?: 'SETTINGS' | 'SIDEBAR'
    mobileNavPlacement?: 'BOTTOM' | 'SIDEBAR'
    dashboardStats?: any
  }) => {
    const currentUser = useAuthStore.getState().user
    const patch: Record<string, any> = {}
    if (data?.logoutPlacement === 'SETTINGS' || data?.logoutPlacement === 'SIDEBAR') {
      useUIStore.getState().setLogoutPlacement(data.logoutPlacement)
      patch.logoutPlacement = data.logoutPlacement
    }
    if (data?.mobileNavPlacement === 'BOTTOM' || data?.mobileNavPlacement === 'SIDEBAR') {
      useUIStore.getState().setMobileNavPlacement(data.mobileNavPlacement)
      patch.mobileNavPlacement = data.mobileNavPlacement
    }
    if (data?.dashboardStats && typeof data.dashboardStats === 'object') {
      const normalized = normalizeDashboardStats(data.dashboardStats)
      useUIStore.getState().setDashboardStats(normalized)
      patch.dashboardStats = normalized
    }
    if (currentUser && Object.keys(patch).length > 0) {
      useAuthStore.setState({ user: { ...currentUser, ...patch } as any })
    }
    queryClient.invalidateQueries({ queryKey: ['admin-settings'] })
  })
}

export function useSocket() {
  const { isAuthenticated, user } = useAuthStore()
  const queryClient = useQueryClient()
  const userId = user?.id || user?._id
  const [socket, setSocket] = useState<Socket | null>(() => globalSocket)
  const [isConnected, setIsConnected] = useState<boolean>(() => globalSocket?.connected ?? false)

  useEffect(() => {
    const sync = () => {
      setSocket(globalSocket)
      setIsConnected(globalSocket?.connected ?? false)
    }
    socketSubscribers.add(sync)
    sync()
    return () => {
      socketSubscribers.delete(sync)
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      if (globalSocket) {
        globalSocket.disconnect()
        globalSocket = null
        connectedUserId = null
        listenersAttached = false
        notifySocketChange()
      }
      return
    }

    if (!globalSocket || connectedUserId !== userId) {
      if (globalSocket) {
        globalSocket.disconnect()
        globalSocket = null
        listenersAttached = false
      }

      const isProxiedProd = import.meta.env.PROD && SOCKET_URL === '/'
      globalSocket = io(SOCKET_URL, {
        withCredentials: true,
        auth: (cb) => cb({ token: getAccessToken() || undefined }),
        transports: isProxiedProd ? ['polling', 'websocket'] : ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
        reconnectionAttempts: 8,
        timeout: 20000,
      })
      connectedUserId = userId
      setupSocketListeners(globalSocket, queryClient)
      notifySocketChange()
    }
  }, [isAuthenticated, userId, queryClient])

  const disconnect = useCallback(() => {
    globalSocket?.disconnect()
    globalSocket = null
    connectedUserId = null
    listenersAttached = false
    notifySocketChange()
  }, [])

  return {
    socket,
    isConnected,
    disconnect,
  }
}
