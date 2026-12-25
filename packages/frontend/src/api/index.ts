import axios from 'axios'
import type { ApiResponse } from '@/types'
import { useAuthStore } from '@/store'

// ─── Environment-aware Backend Routing ───────────────────────────────────────
const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')

export const API_BASE_URL = rawApiUrl
  ? (rawApiUrl.endsWith('/api') ? rawApiUrl : `${rawApiUrl}/api`)
  : '/api'

export const BACKEND_ORIGIN = rawApiUrl
  ? rawApiUrl.replace(/\/api$/, '')
  : ''

const rawSocketUrl = (import.meta.env.VITE_SOCKET_URL || '').trim().replace(/\/+$/, '')

export const SOCKET_URL = rawSocketUrl || BACKEND_ORIGIN || '/'

/**
 * Resolve a backend-served relative asset path (e.g. /uploads/avatars/...)
 * against BACKEND_ORIGIN when frontend and backend live on different origins.
 */
export function resolveAssetUrl(url?: string): string | undefined {
  if (!url) return undefined
  if (/^(https?:|data:|blob:)/i.test(url)) return url
  return `${BACKEND_ORIGIN}${url.startsWith('/') ? url : `/${url}`}`
}

// ─── Axios instance ──────────────────────────────────────────────────────────
export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
})

// Shared in-flight refresh promise (prevent concurrent refresh storms)
let refreshPromise: Promise<unknown> | null = null

function isPublicRoute(pathname: string): boolean {
  return ['/login', '/register', '/forgot-password', '/reset-password', '/'].includes(pathname)
}

// ─── Auto-refresh interceptor ────────────────────────────────────────────────
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config

    if (error?.response?.status !== 401 || !originalRequest) {
      return Promise.reject(error)
    }

    const isAuthEndpoint =
      originalRequest.url?.includes('/auth/refresh') ||
      originalRequest.url?.includes('/auth/login')   ||
      originalRequest.url?.includes('/auth/register')

    if (originalRequest._retry || isAuthEndpoint) {
      if (originalRequest.url?.includes('/auth/refresh')) {
        useAuthStore.getState().logout()
      }
      return Promise.reject(error)
    }

    if (!useAuthStore.getState().isAuthenticated && isPublicRoute(window.location.pathname)) {
      return Promise.reject(error)
    }

    originalRequest._retry = true

    if (!refreshPromise) {
      refreshPromise = api
        .post('/auth/refresh', undefined, { _retry: true } as any)
        .catch((refreshError) => {
          useAuthStore.getState().logout()
          const currentPath = window.location.pathname
          if (!isPublicRoute(currentPath) && currentPath !== '/login') {
            window.location.href = '/login'
          }
          return Promise.reject(refreshError)
        })
        .finally(() => {
          refreshPromise = null
        })
    }

    return refreshPromise
      .then(() => api(originalRequest))
      .catch((err) => Promise.reject(err))
  }
)

// ─── Helper: extract data from wrapper ───────────────────────────────────────
export function extractData<T>(response: { data: ApiResponse<T> }): T {
  if (!response.data.success || response.data.data === undefined) {
    throw new Error(response.data.error?.message || 'Request failed')
  }
  return response.data.data
}

// ─── Auth API ─────────────────────────────────────────────────────────────────
export const authApi = {
  getOrganizations: () =>
    api.get('/auth/organizations').then((r) => extractData(r)),

  register: (data: {
    fullName: string
    email:    string
    password: string
    organizationId: string
    year: number
  }) => api.post('/auth/register', data).then((r) => extractData(r)),

  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data).then((r) => extractData(r)),

  logout:    () => api.post('/auth/logout'),
  logoutAll: () => api.post('/auth/logout-all'),

  me: () => api.get('/auth/me').then((r) => extractData(r)),

  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),

  resetPassword: (data: { token: string; password: string }) =>
    api.post('/auth/reset-password', data),

  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    api.post('/auth/change-password', data).then((r) => extractData(r)),

  refresh: () => api.post('/auth/refresh'),
}

// ─── Users API ────────────────────────────────────────────────────────────────
export const usersApi = {
  getProfile: (userId: string) =>
    api.get(`/users/${userId}`).then((r) => extractData(r)),

  updateProfile: (data: { fullName?: string; bio?: string; department?: string; spaceStatus?: string }) =>
    api.patch('/users/me', data).then((r) => extractData(r)),

  uploadAvatar: (file: File) => {
    const formData = new FormData()
    formData.append('avatar', file)
    return api.post('/users/me/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => extractData(r))
  },

  updateYear: (year: number) =>
    api.patch('/users/me/year', { year }).then((r) => extractData(r)),

  updatePrivacy: (settings: Partial<import('@/types').PrivacySettings>) =>
    api.patch('/users/me/privacy', settings).then((r) => extractData(r)),

  updateNotifications: (settings: Partial<import('@/types').NotificationSettings>) =>
    api.patch('/users/me/notifications', settings).then((r) => extractData(r)),
}

// ─── Timetable API ────────────────────────────────────────────────────────────
export const timetableApi = {
  getTimetable: () =>
    api.get('/timetable').then((r) => extractData(r)),

  saveTimetable: (slots: import('@/types').TimetableSlot[]) =>
    api.post('/timetable', { slots }).then((r) => extractData(r)),

  getSections: () =>
    api.get('/timetable/sections').then((r) => extractData(r)),
}

// ─── Class Groups API ─────────────────────────────────────────────────────────
export const classGroupsApi = {
  getMyGroups: () =>
    api.get('/class-groups').then((r) => extractData(r)),

  getMessages: (groupId: string, cursor?: string) =>
    api.get(`/class-groups/${groupId}/messages`, { params: { cursor } })
       .then((r) => extractData(r)),

  sendMessage: (groupId: string, content: string) =>
    api.post(`/class-groups/${groupId}/messages`, { content })
       .then((r) => extractData(r)),

  getMembers: (groupId: string) =>
    api.get(`/class-groups/${groupId}/members`).then((r) => extractData(r)),

  markAsRead: (groupId: string) =>
    api.patch(`/class-groups/${groupId}/read`).then((r) => extractData(r)),
}

// ─── Direct / Personal Chats API ──────────────────────────────────────────────
export const directChatsApi = {
  getChats: () =>
    api.get('/direct-chats').then((r) => extractData(r)),

  getOrCreateChat: (recipientId: string) =>
    api.post('/direct-chats', { recipientId }).then((r) => extractData(r)),

  getMessages: (chatId: string) =>
    api.get(`/direct-chats/${chatId}/messages`).then((r) => extractData(r)),

  sendMessage: (chatId: string, content: string) =>
    api.post(`/direct-chats/${chatId}/messages`, { content }).then((r) => extractData(r)),

  markAsRead: (chatId: string) =>
    api.patch(`/direct-chats/${chatId}/read`).then((r) => extractData(r)),
}

// ─── Academic Help API ────────────────────────────────────────────────────────
export const academicHelpApi = {
  getRequests: () =>
    api.get('/academic-help').then((r) => extractData(r)),

  createRequest: (data: {
    subject:     string
    topic:       string
    message:     string
    targetUserId?: string
    day?:         string
    period?:      number
    sectionCode?: string
  }) => api.post('/academic-help', data).then((r) => extractData(r)),

  respond: (requestId: string, action: 'ACCEPT' | 'REJECT') =>
    api.patch(`/academic-help/${requestId}`, { action }).then((r) => extractData(r)),

  cancel: (requestId: string) =>
    api.delete(`/academic-help/${requestId}`).then((r) => extractData(r)),

  markSentAsSeen: (id?: string) =>
    api.patch('/academic-help/seen-sent', { id }).then((r) => extractData(r)),

  resolveRequest: (requestId: string, rating: 'HELPFUL' | 'VERY_HELPFUL' = 'HELPFUL') =>
    api.patch(`/academic-help/${requestId}/resolve`, { rating }).then((r) => extractData(r)),

  findStudents: (params: { day?: string; period?: number; sectionCode?: string }) =>
    api.get('/academic-help/students', { params }).then((r) => extractData(r)),
}

// ─── Notifications API ────────────────────────────────────────────────────────
export const notificationsApi = {
  getAll: (page = 1) =>
    api.get('/notifications', { params: { page } }).then((r) => extractData(r)),

  markRead: (notificationId: string) =>
    api.patch(`/notifications/${notificationId}/read`).then((r) => extractData(r)),

  markAllRead: () =>
    api.patch('/notifications/read-all').then((r) => extractData(r)),

  getUnreadCount: () =>
    api.get('/notifications/unread-count').then((r) => extractData(r)),
}

// ─── Admin API ────────────────────────────────────────────────────────────────
export const adminApi = {
  // Overview
  getOverview: () =>
    api.get('/admin/overview').then((r) => extractData(r)),

  // Users
  getUsers: (params?: { orgId?: string; search?: string; page?: number }) =>
    api.get('/admin/users', { params }).then((r) => extractData(r)),

  blockUser: (userId: string) =>
    api.post(`/admin/users/${userId}/block`).then((r) => extractData(r)),

  unblockUser: (userId: string) =>
    api.post(`/admin/users/${userId}/unblock`).then((r) => extractData(r)),

  deleteUser: (userId: string) =>
    api.delete(`/admin/users/${userId}`).then((r) => extractData(r)),

  updateUserYear: (userId: string, year: number) =>
    api.patch(`/admin/users/${userId}/year`, { year }).then((r) => extractData(r)),

  // Organizations
  getOrganizations: () =>
    api.get('/admin/organizations').then((r) => extractData(r)),

  createOrganization: (name: string) =>
    api.post('/admin/organizations', { name }).then((r) => extractData(r)),

  renameOrganization: (orgId: string, name: string) =>
    api.patch(`/admin/organizations/${orgId}`, { name }).then((r) => extractData(r)),

  deleteOrganization: (orgId: string) =>
    api.delete(`/admin/organizations/${orgId}`).then((r) => extractData(r)),

  // Sections
  getSections: (orgId: string) =>
    api.get('/admin/sections', { params: { orgId } }).then((r) => extractData(r)),

  createSection: (orgId: string, code: string) =>
    api.post('/admin/sections', { orgId, code }).then((r) => extractData(r)),

  bulkImportSections: (orgId: string, codes: string[]) =>
    api.post('/admin/sections/bulk-import', { orgId, codes }).then((r) => extractData(r)),

  renameSection: (sectionId: string, code: string) =>
    api.patch(`/admin/sections/${sectionId}`, { code }).then((r) => extractData(r)),

  deleteSection: (sectionId: string) =>
    api.delete(`/admin/sections/${sectionId}`).then((r) => extractData(r)),

  // Send Notifications
  searchStudents: (q: string) =>
    api.get('/admin/notifications/search-students', { params: { q } }).then((r) => extractData(r)),

  getRecipientCount: (params: { targetType: string; organizationId?: string; userId?: string }) =>
    api.get('/admin/notifications/recipient-count', { params }).then((r) => extractData(r)),

  sendNotification: (data: {
    targetType: 'ALL_ORGANIZATIONS' | 'ORGANIZATION' | 'USER'
    organizationId?: string
    userId?: string
    title: string
    body: string
    isSecurity?: boolean
  }) => api.post('/admin/notifications/send', data).then((r) => extractData(r)),

  getNotificationHistory: () =>
    api.get('/admin/notifications/history').then((r) => extractData(r)),

  // Space access management
  getSpaceStats: () =>
    api.get('/admin/space/stats').then((r) => extractData(r)),

  grantSpaceAll: () =>
    api.post('/admin/space/grant-all').then((r) => extractData(r)),

  grantSpaceOrg: (organizationId: string) =>
    api.post('/admin/space/grant-org', { organizationId }).then((r) => extractData(r)),

  grantSpaceUser: (userId: string) =>
    api.post('/admin/space/grant-user', { userId }).then((r) => extractData(r)),

  revokeSpaceUser: (userId: string) =>
    api.post('/admin/space/revoke-user', { userId }).then((r) => extractData(r)),
}

// ─── Space API ────────────────────────────────────────────────────────────────
export const spaceApi = {
  getMyAccess: () =>
    api.get('/space/my-access').then((r) => extractData(r)),

  updateMyStatus: (spaceStatus: string) =>
    api.patch('/space/my-status', { spaceStatus }).then((r) => extractData(r)),

  search: (q: string, page = 1, limit = 20, year?: number, department?: string) =>
    api.get('/space/search', { params: { q, page, limit, ...(year ? { year } : {}), ...(department ? { department } : {}) } }).then((r) => extractData(r)),
}
