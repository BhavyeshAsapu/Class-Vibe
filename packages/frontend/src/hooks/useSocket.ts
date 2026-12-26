/**
 * useSocket.ts — Minimal stub
 * 
 * The old Socket.IO chat system has been replaced with ClassGroup HTTP messaging.
 * This hook only handles presence (online/offline) and notification push events.
 */
import { useEffect, useCallback, useState } from 'react'
import { io, Socket } from 'socket.io-client'
import { useAuthStore, useNotificationStore } from '@/store'
import { academicHelpApi, getAccessToken, SOCKET_URL } from '@/api'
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

function setupSocketListeners(socket: Socket, queryClient: QueryClient) {
  if (listenersAttached) return
  listenersAttached = true

  socket.on('connect', () => {
    console.debug('[Socket] Connected:', socket.id)
    notifySocketChange()
  })

  socket.on('disconnect', (reason) => {
    console.debug('[Socket] Disconnected:', reason)
    notifySocketChange()
  })

  socket.on('connect_error', (err) => {
    const isRefused = err.message?.includes('ECONNREFUSED') || err.message?.includes('xhr poll error')
    if (!isRefused) console.warn('[Socket] Connection error:', err.message)
  })

  // Push notification — increment unread and invalidate notifications query
  socket.on('notification:new', () => {
    useNotificationStore.getState().incrementUnread()
    queryClient.invalidateQueries({ queryKey: ['notifications'] })
  })

  socket.on('notification', () => {
    useNotificationStore.getState().incrementUnread()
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

  // Real-time Direct / Personal Chat message
  socket.on('direct-message:new', (data: any) => {
    queryClient.invalidateQueries({ queryKey: ['direct-chats'] })
    if (data?.chatId) {
      queryClient.invalidateQueries({ queryKey: ['direct-messages', data.chatId] })
    }
  })

  // Real-time Class Group Message
  socket.on('class-group:message', (data: any) => {
    queryClient.invalidateQueries({ queryKey: ['class-groups'] })
    if (data?.groupId) {
      queryClient.invalidateQueries({ queryKey: ['group-messages', data.groupId] })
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
