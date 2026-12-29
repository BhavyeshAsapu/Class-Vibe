import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/types'

// ─── Auth Store ───────────────────────────────────────────────────────────────

interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  setUser: (user: User | null) => void
  setLoading: (loading: boolean) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      isLoading: true,

      setUser: (user) => {
        if (user) {
          const normalizedUser = {
            ...user,
            id: user.id || user._id,
            _id: user._id || user.id,
          }
          const lp = (user as any).logoutPlacement
          if (lp === 'SETTINGS' || lp === 'SIDEBAR') {
            useUIStore.getState().setLogoutPlacement(lp)
          }
          const mnp = (user as any).mobileNavPlacement
          if (mnp === 'BOTTOM' || mnp === 'SIDEBAR') {
            useUIStore.getState().setMobileNavPlacement(mnp)
          }
          const ds = (user as any).dashboardStats
          if (ds && typeof ds === 'object') {
            useUIStore.getState().setDashboardStats(normalizeDashboardStats(ds))
          }
          set({ user: normalizedUser as User, isAuthenticated: true, isLoading: false })
        } else {
          set({ user: null, isAuthenticated: false, isLoading: false })
        }
      },

      setLoading: (isLoading) => set({ isLoading }),

      logout: () =>
        set({ user: null, isAuthenticated: false, isLoading: false }),
    }),
    {
      name: 'cv-auth',
      partialize: (state) => ({ user: state.user, isAuthenticated: state.isAuthenticated }),
    }
  )
)

// ─── UI Store ─────────────────────────────────────────────────────────────────

export type LogoutPlacement = 'SETTINGS' | 'SIDEBAR'
export type MobileNavPlacement = 'BOTTOM' | 'SIDEBAR'

export interface DashboardStatToggles {
  classGroups: boolean
  todaysClasses: boolean
  myYear: boolean
}

export interface DashboardStatsConfig {
  desktop: DashboardStatToggles
  mobile: DashboardStatToggles
}

export const DEFAULT_DASHBOARD_STATS: DashboardStatsConfig = {
  desktop: { classGroups: true, todaysClasses: true, myYear: true },
  mobile: { classGroups: true, todaysClasses: true, myYear: true },
}

export function normalizeDashboardStats(value: any): DashboardStatsConfig {
  return {
    desktop: {
      classGroups: value?.desktop?.classGroups !== false,
      todaysClasses: value?.desktop?.todaysClasses !== false,
      myYear: value?.desktop?.myYear !== false,
    },
    mobile: {
      classGroups: value?.mobile?.classGroups !== false,
      todaysClasses: value?.mobile?.todaysClasses !== false,
      myYear: value?.mobile?.myYear !== false,
    },
  }
}

interface UIState {
  theme: 'dark' | 'light' | 'system'
  sidebarCollapsed: boolean
  mobileMenuOpen: boolean
  logoutPlacement: LogoutPlacement
  mobileNavPlacement: MobileNavPlacement
  dashboardStats: DashboardStatsConfig
  setTheme: (theme: 'dark' | 'light' | 'system') => void
  toggleSidebar: () => void
  setMobileMenuOpen: (open: boolean) => void
  toggleMobileMenu: () => void
  setLogoutPlacement: (placement: LogoutPlacement) => void
  setMobileNavPlacement: (placement: MobileNavPlacement) => void
  setDashboardStats: (stats: DashboardStatsConfig) => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: 'dark',
      sidebarCollapsed: false,
      mobileMenuOpen: false,
      logoutPlacement: 'SETTINGS',
      mobileNavPlacement: 'BOTTOM',
      dashboardStats: DEFAULT_DASHBOARD_STATS,

      setTheme: (theme) => {
        set({ theme })
        const isDark =
          theme === 'dark' ||
          (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
        document.documentElement.classList.toggle('dark', isDark)
        localStorage.setItem('cv-theme', isDark ? 'dark' : 'light')
      },

      toggleSidebar: () =>
        set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

      setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),

      toggleMobileMenu: () =>
        set((s) => ({ mobileMenuOpen: !s.mobileMenuOpen })),

      setLogoutPlacement: (logoutPlacement) => set({ logoutPlacement }),

      setMobileNavPlacement: (mobileNavPlacement) => set({ mobileNavPlacement }),

      setDashboardStats: (dashboardStats) => set({ dashboardStats: normalizeDashboardStats(dashboardStats) }),
    }),
    {
      name: 'cv-ui',
      partialize: (s) => ({
        theme: s.theme,
        sidebarCollapsed: s.sidebarCollapsed,
        logoutPlacement: s.logoutPlacement,
        mobileNavPlacement: s.mobileNavPlacement,
        dashboardStats: s.dashboardStats,
      }),
    }
  )
)

// ─── Notification Store ───────────────────────────────────────────────────────

interface NotificationState {
  unreadCount: number
  groupUnreadCount: number
  directUnreadCount: number
  academicHelpUnreadCount: number
  setUnreadCount: (count: number) => void
  setGroupUnreadCount: (count: number) => void
  setDirectUnreadCount: (count: number) => void
  setAcademicHelpUnreadCount: (count: number) => void
  incrementUnread: () => void
  decrementUnread: () => void
  resetAllCounts: () => void
}

export const useNotificationStore = create<NotificationState>((set) => ({
  unreadCount: 0,
  groupUnreadCount: 0,
  directUnreadCount: 0,
  academicHelpUnreadCount: 0,
  setUnreadCount: (unreadCount) => set({ unreadCount }),
  setGroupUnreadCount: (groupUnreadCount) => set({ groupUnreadCount }),
  setDirectUnreadCount: (directUnreadCount) => set({ directUnreadCount }),
  setAcademicHelpUnreadCount: (academicHelpUnreadCount) => set({ academicHelpUnreadCount }),
  incrementUnread: () => set((s) => ({ unreadCount: s.unreadCount + 1 })),
  decrementUnread: () => set((s) => ({ unreadCount: Math.max(0, s.unreadCount - 1) })),
  resetAllCounts: () => set({ unreadCount: 0, groupUnreadCount: 0, directUnreadCount: 0, academicHelpUnreadCount: 0 }),
}))

// ─── Online Users Store ───────────────────────────────────────────────────────

interface OnlineState {
  onlineUsers: Set<string>
  setUserOnline: (userId: string) => void
  setUserOffline: (userId: string) => void
  setOnlineUsers: (users: Set<string>) => void
}

export const useOnlineStore = create<OnlineState>((set) => ({
  onlineUsers: new Set(),

  setUserOnline: (userId) =>
    set((state) => {
      const next = new Set(state.onlineUsers)
      next.add(userId)
      return { onlineUsers: next }
    }),

  setUserOffline: (userId) =>
    set((state) => {
      const next = new Set(state.onlineUsers)
      next.delete(userId)
      return { onlineUsers: next }
    }),

  setOnlineUsers: (users) => set({ onlineUsers: users }),
}))
