import { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuthStore, useNotificationStore } from '@/store'
import { authApi, notificationsApi, classGroupsApi, directChatsApi, academicHelpApi } from '@/api'

// Layouts
import { AuthLayout }  from '@/layouts/AuthLayout'
import { AppLayout }   from '@/layouts/AppLayout'
import { AdminLayout } from '@/layouts/AdminLayout'

// Auth Pages
import { LoginPage }         from '@/pages/auth/LoginPage'
import { RegisterPage }      from '@/pages/auth/RegisterPage'
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage'
import { ResetPasswordPage }  from '@/pages/auth/ResetPasswordPage'
import { ChangePasswordPage } from '@/pages/auth/ChangePasswordPage'

// Student App Pages
import { DashboardPage }     from '@/pages/app/DashboardPage'
import { ClassGroupsPage }   from '@/pages/app/ClassGroupsPage'
import { PersonalChatsPage } from '@/pages/app/PersonalChatsPage'
import { AcademicHelpPage }  from '@/pages/app/AcademicHelpPage'
import { NotificationsPage } from '@/pages/app/NotificationsPage'
import { ProfilePage }       from '@/pages/app/ProfilePage'
import { SettingsPage }      from '@/pages/app/SettingsPage'
import { BlockedUsersPage }  from '@/pages/app/BlockedUsersPage'
import { BlockedGroupsPage } from '@/pages/app/BlockedGroupsPage'
import { SpacePage }         from '@/pages/app/SpacePage'

// Admin Pages
import { AdminOverviewPage }          from '@/pages/admin/AdminOverviewPage'
import { AdminUsersPage }             from '@/pages/admin/AdminUsersPage'
import { AdminOrganizationsPage }     from '@/pages/admin/AdminOrganizationsPage'
import { AdminSectionsPage }          from '@/pages/admin/AdminSectionsPage'
import { AdminSendNotificationsPage } from '@/pages/admin/AdminSendNotificationsPage'
import { AdminSpacePage }             from '@/pages/admin/AdminSpacePage'
import { AdminSpecialKeyPage }        from '@/pages/admin/AdminSpecialKeyPage'
import { AdminSettingsPage }          from '@/pages/admin/AdminSettingsPage'

// Guards
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { UserRole }       from '@/types'

let hasAttemptedRestore = false

export default function App() {
  const { setUser, isAuthenticated, user } = useAuthStore()
  const { setUnreadCount, setGroupUnreadCount, setDirectUnreadCount, setAcademicHelpUnreadCount } = useNotificationStore()
  const authUserId = user?.id || user?._id

  // Restore session on mount
  useEffect(() => {
    if (hasAttemptedRestore) return
    hasAttemptedRestore = true

    const publicAuthRoutes = ['/login', '/register', '/forgot-password', '/reset-password']
    const isPublicAuthPage = publicAuthRoutes.includes(window.location.pathname)
    if (!useAuthStore.getState().isAuthenticated && isPublicAuthPage) {
      setUser(null)
      return
    }

    authApi.me()
      .then((user) => setUser(user as any))
      .catch(() => setUser(null))
  }, [setUser])

  // Poll unread notification and message counts every 60s when visible & authenticated
  // (Socket.IO pushes live updates; polling is a lightweight fallback)
  useEffect(() => {
    const poll = () => {
      if (typeof document !== 'undefined' && document.hidden) return
      const { isAuthenticated, user } = useAuthStore.getState()
      if (!isAuthenticated || user?.role !== 'STUDENT') return

      notificationsApi.getUnreadCount()
        .then((r: any) => setUnreadCount(r?.count ?? 0))
        .catch(() => {})

      classGroupsApi.getMyGroups()
        .then((groups: any) => {
          if (Array.isArray(groups)) {
            const total = groups.reduce((acc, g) => acc + (g.unreadCount || 0), 0)
            setGroupUnreadCount(total)
          }
        })
        .catch(() => {})

      directChatsApi.getChats()
        .then((chats: any) => {
          if (Array.isArray(chats)) {
            const total = chats.reduce((acc, c) => acc + (c.isMuted ? 0 : (c.unreadCount || 0)), 0)
            setDirectUnreadCount(total)
          }
        })
        .catch(() => {})

      academicHelpApi.getRequests()
        .then((reqs: any) => {
          if (Array.isArray(reqs)) {
            const myId = String(user?.id || (user as any)?._id || '')
            // 1. Pending incoming requests (classmates requested my help)
            const pendingIncoming = reqs.filter((r) => {
              if (r.status !== 'PENDING') return false
              const rid = String((r.requesterId as any)?._id ?? (r.requesterId as any)?.id ?? r.requesterId ?? '')
              return Boolean(rid && myId && rid !== myId)
            }).length

            // 2. Unseen accepted sent requests (someone accepted a request I sent)
            const unseenAcceptedSent = reqs.filter((r) => {
              if (r.status !== 'ACCEPTED') return false
              const rid = String((r.requesterId as any)?._id ?? (r.requesterId as any)?.id ?? r.requesterId ?? '')
              const isRequester = Boolean(rid && myId && rid === myId)
              if (!isRequester) return false
              if (!r.requesterSeenAt) return true
              if (r.respondedAt && new Date(r.requesterSeenAt) < new Date(r.respondedAt)) return true
              return false
            }).length

            setAcademicHelpUnreadCount(pendingIncoming + unseenAcceptedSent)
          }
        })
        .catch(() => {})
    }
    poll()
    const id = setInterval(poll, 60_000)
    return () => clearInterval(id)
  }, [isAuthenticated, authUserId, setUnreadCount, setGroupUnreadCount, setDirectUnreadCount, setAcademicHelpUnreadCount])

  return (
    <BrowserRouter>
      <Routes>
        {/* Public landing */}
        <Route path="/" element={<Navigate to="/login" replace />} />

        {/* Auth routes */}
        <Route element={<AuthLayout />}>
          <Route path="/login"           element={<LoginPage />} />
          <Route path="/register"        element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password"  element={<ResetPasswordPage />} />
        </Route>

        {/* Force password change */}
        <Route
          path="/change-password"
          element={
            <ProtectedRoute>
              <ChangePasswordPage />
            </ProtectedRoute>
          }
        />

        {/* ── Student routes ── */}
        <Route
          element={
            <ProtectedRoute roles={[UserRole.STUDENT]}>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard"      element={<DashboardPage />} />
          <Route path="/class-groups"   element={<ClassGroupsPage />} />
          <Route path="/personal-chats" element={<PersonalChatsPage />} />
          <Route path="/academic-help"  element={<AcademicHelpPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile"       element={<ProfilePage />} />
          <Route path="/profile/:userId" element={<ProfilePage />} />
          <Route path="/settings"      element={<SettingsPage />} />
          <Route path="/settings/blocked-users" element={<BlockedUsersPage />} />
          <Route path="/settings/blocked-groups" element={<BlockedGroupsPage />} />
          <Route path="/space"         element={<SpacePage />} />
        </Route>

        {/* ── Admin routes ── */}
        <Route
          element={
            <ProtectedRoute roles={[UserRole.ADMIN]}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/admin"               element={<AdminOverviewPage />} />
          <Route path="/admin/users"         element={<AdminUsersPage />} />
          <Route path="/admin/organizations" element={<AdminOrganizationsPage />} />
          <Route path="/admin/sections"      element={<AdminSectionsPage />} />
          <Route path="/admin/notifications" element={<AdminSendNotificationsPage />} />
          <Route path="/admin/space"         element={<AdminSpacePage />} />
          <Route path="/admin/special-key"   element={<AdminSpecialKeyPage />} />
          <Route path="/admin/settings"      element={<AdminSettingsPage />} />
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
