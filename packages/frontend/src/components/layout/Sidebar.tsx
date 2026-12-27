import { useEffect, useRef } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  LayoutDashboard, Users, GraduationCap,
  Bell, User, Settings, LogOut,
  BookOpen, MessageCircle, Send, Compass, Menu,
} from 'lucide-react'
import { useAuthStore, useUIStore, useNotificationStore } from '@/store'
import { useIsMobile } from '@/hooks/useIsMobile'
import { authApi, resolveAssetUrl } from '@/api'
import { UserRole } from '@/types'
import { clsx } from 'clsx'

// ─── Student navigation (required order) ─────────────────────────────────────
const studentNav: Array<{
  to: string
  icon: React.ElementType
  label: string
  badge?: boolean
  badgeKey?: 'notifications' | 'classGroups' | 'personalChats' | 'academicHelp'
  spaceGated?: boolean
}> = [
    { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
    { to: '/class-groups', icon: Users, label: 'Class Groups', badge: true, badgeKey: 'classGroups' },
    { to: '/personal-chats', icon: MessageCircle, label: 'Personal Chats', badge: true, badgeKey: 'personalChats' },
    { to: '/academic-help', icon: GraduationCap, label: 'Academic Help', badge: true, badgeKey: 'academicHelp' },
    { to: '/space', icon: Compass, label: 'Space', spaceGated: true },
    { to: '/notifications', icon: Bell, label: 'Notifications', badge: true, badgeKey: 'notifications' },
    { to: '/profile', icon: User, label: 'Profile' },
    { to: '/settings', icon: Settings, label: 'Settings' },
  ]

// ─── Admin navigation ─────────────────────────────────────────────────────────
const adminNav: Array<{
  to: string
  icon: React.ElementType
  label: string
  badge?: boolean
  badgeKey?: 'notifications' | 'classGroups' | 'personalChats' | 'academicHelp'
}> = [
    { to: '/admin', icon: LayoutDashboard, label: 'Overview' },
    { to: '/admin/users', icon: Users, label: 'Users' },
    { to: '/admin/organizations', icon: BookOpen, label: 'Organizations' },
    { to: '/admin/sections', icon: GraduationCap, label: 'Sections' },
    { to: '/admin/notifications', icon: Send, label: 'Send Notifications' },
    { to: '/admin/space', icon: Compass, label: 'Space Access' },
    { to: '/admin/settings', icon: Settings, label: 'Settings' },
  ]

interface NavItemProps {
  to: string
  icon: React.ElementType
  label: string
  badge?: boolean
  collapsed: boolean
  unreadCount?: number
  onNavigate?: () => void
}

function NavItem({ to, icon: Icon, label, badge, collapsed, unreadCount, onNavigate }: NavItemProps) {
  const hasUnread = badge && typeof unreadCount === 'number' && unreadCount > 0

  return (
    <NavLink
      to={to}
      end={to !== '/profile'}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'flex items-center rounded-lg px-2.5 py-2.5 text-sm font-medium border select-none group relative',
          'transition-colors duration-100 ease-out',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
          collapsed ? 'justify-center' : 'gap-3',
          isActive
            ? 'bg-surface-300 text-slate-100 border-border-default'
            : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-surface-200'
        )
      }
      aria-label={label}
    >
      <div className="relative flex-shrink-0">
        <Icon size={18} />
        {collapsed && hasUnread ? (
          <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-0.5">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </div>
      {!collapsed && (
        <div className="flex-1 flex items-center justify-between min-w-0">
          <span className="truncate">{label}</span>
          {hasUnread && (
            <span className="min-w-[18px] h-[18px] rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 ml-auto">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </div>
      )}

      {/* Tooltip when collapsed (desktop hover & keyboard focus) */}
      {collapsed && (
        <div className="hidden md:block absolute left-full ml-2 px-2 py-1 bg-surface-400 text-slate-100 text-xs rounded-md whitespace-nowrap opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-events-none transition-opacity z-50">
          {label} {hasUnread ? `(${unreadCount})` : ''}
        </div>
      )}
    </NavLink>
  )
}

export function Sidebar() {
  const { user, logout } = useAuthStore()
  const {
    sidebarCollapsed,
    toggleSidebar,
    mobileMenuOpen,
    setMobileMenuOpen,
    toggleMobileMenu,
    logoutPlacement,
    mobileNavPlacement,
  } = useUIStore()
  const { unreadCount, groupUnreadCount, directUnreadCount, academicHelpUnreadCount, resetAllCounts } = useNotificationStore()
  const isMobile = useIsMobile()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const menuBtnRef = useRef<HTMLButtonElement>(null)

  const isAdmin = user?.role === UserRole.ADMIN
  const isBottomNavMode = !isAdmin && mobileNavPlacement === 'BOTTOM'
  const effectiveCollapsed = isMobile ? !mobileMenuOpen : sidebarCollapsed
  const isDrawerOpen = isMobile && mobileMenuOpen

  useEffect(() => {
    if (!isMobile && mobileMenuOpen) {
      setMobileMenuOpen(false)
    }
  }, [isMobile, mobileMenuOpen, setMobileMenuOpen])

  useEffect(() => {
    if (!isDrawerOpen) return
    if (isBottomNavMode) {
      requestAnimationFrame(() => menuBtnRef.current?.focus({ preventScroll: true }))
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false)
        requestAnimationFrame(() => {
          const trigger = document.querySelector<HTMLButtonElement>('[data-mobile-menu-trigger="true"]')
          ;(trigger ?? menuBtnRef.current)?.focus({ preventScroll: true })
        })
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isDrawerOpen, isBottomNavMode, setMobileMenuOpen])

  const closeMobileMenu = () => {
    if (isMobile) setMobileMenuOpen(false)
  }

  const hasSpaceAccess = Boolean((user as any)?.hasSpaceAccess)
  const rawNavItems = isAdmin ? adminNav : studentNav
  // Filter space-gated items for students
  const navItems = isAdmin
    ? rawNavItems
    : rawNavItems.filter((item: any) => !item.spaceGated || hasSpaceAccess)

  const getUnreadCount = (key?: 'notifications' | 'classGroups' | 'personalChats' | 'academicHelp') => {
    if (key === 'classGroups') return groupUnreadCount
    if (key === 'personalChats') return directUnreadCount
    if (key === 'academicHelp') return academicHelpUnreadCount
    if (key === 'notifications') return unreadCount
    return 0
  }

  const org = typeof user?.organization === 'object' ? user?.organization : null

  const handleLogout = async () => {
    setMobileMenuOpen(false)
    try { await authApi.logout() } finally {
      queryClient.clear()
      resetAllCounts()
      logout()
      navigate('/login', { replace: true })
    }
  }

  return (
    <>
      {/* Reserve slim rail width on mobile only when classic left sidebar mode is active */}
      {!isBottomNavMode && (
        <div className="w-[58px] flex-shrink-0 md:hidden" aria-hidden="true" />
      )}

      {/* Backdrop only when mobile menu is expanded over content */}
      {isDrawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        role={isDrawerOpen ? 'dialog' : undefined}
        aria-modal={isDrawerOpen ? true : undefined}
        aria-label={isDrawerOpen ? 'Navigation menu' : 'Primary sidebar'}
        className={clsx(
          isBottomNavMode && !isDrawerOpen ? 'hidden md:flex' : 'flex',
          'flex-col bg-surface-100 border-r border-border-subtle flex-shrink-0',
          'fixed inset-y-0 left-0 z-50 h-dvh transition-[width] duration-200 ease-out overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)]',
          isDrawerOpen ? 'w-[min(17.5rem,82dvw)] shadow-2xl' : 'w-[58px]',
          'md:static md:z-auto md:h-auto md:shadow-none md:overflow-visible md:pt-0 md:pb-0 md:pl-0',
          effectiveCollapsed ? 'md:w-[64px]' : 'md:w-[260px]'
        )}
      >
        {/* ── Header ── */}
        <div
          className={clsx(
            'flex items-center border-b border-border-subtle min-h-[60px] flex-shrink-0',
            effectiveCollapsed ? 'justify-center px-2 py-3' : 'justify-between px-4 py-4'
          )}
        >
          {!effectiveCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-cv-600 flex-shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 text-white" aria-hidden="true">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M2 17l10 5 10-5M2 12l10 5 10-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <span className="text-sm font-semibold text-white truncate">ClassVibe</span>
            </div>
          )}

          {/* Unified 3-lines Menu toggle for both laptop and mobile */}
          <button
            ref={menuBtnRef}
            type="button"
            onClick={isMobile ? toggleMobileMenu : toggleSidebar}
            className={clsx(
              'inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset flex-shrink-0',
              !effectiveCollapsed && 'ml-auto -mr-1.5'
            )}
            aria-label={
              isMobile
                ? (effectiveCollapsed ? 'Open navigation menu' : 'Close navigation menu')
                : (effectiveCollapsed ? 'Expand sidebar' : 'Collapse sidebar')
            }
            aria-expanded={!effectiveCollapsed}
            aria-controls="app-sidebar"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        </div>

        {/* ── Org / Admin badge ── */}
        {!effectiveCollapsed && (
          <div className="px-4 py-2.5 border-b border-border-subtle">
            {isAdmin ? (
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
                <span className="text-xs font-medium text-amber-400 truncate">Administrator</span>
              </div>
            ) : org ? (
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-400 flex-shrink-0" />
                <span className="text-xs font-medium text-slate-400 truncate">{org.name}</span>
              </div>
            ) : null}
          </div>
        )}

        {/* ── Navigation ── */}
        <nav
          className={clsx(
            'flex-1 py-3 overflow-y-auto scrollbar-none',
            effectiveCollapsed ? 'px-1.5 md:px-2' : 'px-2'
          )}
          role="navigation"
          aria-label="Main navigation"
        >
          <div className="space-y-0.5">
            {navItems.map(({ to, icon, label, badge, badgeKey }) => (
              <NavItem
                key={to}
                to={to}
                icon={icon}
                label={label}
                badge={badge}
                collapsed={effectiveCollapsed}
                unreadCount={getUnreadCount(badgeKey)}
                onNavigate={closeMobileMenu}
              />
            ))}
          </div>
        </nav>

        {/* ── User footer ── */}
        <div
          className={clsx(
            'pb-3 pt-2 border-t border-border-subtle space-y-1',
            effectiveCollapsed ? 'px-1.5 md:px-2' : 'px-2'
          )}
        >
          {user && (
            isAdmin ? (
              <div
                className={clsx(
                  'flex items-center rounded-lg p-1.5 border border-transparent',
                  effectiveCollapsed ? 'justify-center' : 'gap-2.5'
                )}
                title={user.fullName}
              >
                <div className="relative flex-shrink-0">
                  <div className="w-8 h-8 rounded-full bg-cv-800 flex items-center justify-center text-xs font-semibold text-white overflow-hidden border border-border-default">
                    {user.profileImageUrl ? (
                      <img src={resolveAssetUrl(user.profileImageUrl)} alt={user.fullName} className="w-full h-full object-cover" />
                    ) : (
                      user.fullName?.charAt(0).toUpperCase() || 'U'
                    )}
                  </div>
                </div>
                {!effectiveCollapsed && (
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-xs font-medium text-slate-200 truncate">
                      {user.fullName}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      Administrator
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <NavLink
                to="/profile"
                onClick={closeMobileMenu}
                className={clsx(
                  'flex items-center rounded-lg p-1.5 border border-transparent transition-colors duration-100 hover:bg-surface-200/60 group',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                  effectiveCollapsed ? 'justify-center' : 'gap-2.5'
                )}
                title={user.fullName}
              >
                <div className="relative flex-shrink-0">
                  <div className="w-8 h-8 rounded-full bg-cv-800 flex items-center justify-center text-xs font-semibold text-white overflow-hidden border border-border-default">
                    {user.profileImageUrl ? (
                      <img src={resolveAssetUrl(user.profileImageUrl)} alt={user.fullName} className="w-full h-full object-cover" />
                    ) : (
                      user.fullName?.charAt(0).toUpperCase() || 'U'
                    )}
                  </div>
                </div>
                {!effectiveCollapsed && (
                  <div className="flex-1 min-w-0 text-left">
                    <p className="text-xs font-medium text-slate-200 group-hover:text-cv-300 truncate">
                      {user.fullName}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">
                      {user.year ? `Year ${user.year}` : user.email}
                    </p>
                  </div>
                )}
              </NavLink>
            )
          )}

          {logoutPlacement === 'SIDEBAR' && (
            <button
              type="button"
              onClick={handleLogout}
              className={clsx(
                'flex items-center w-full rounded-lg px-2.5 py-2.5 text-sm font-medium text-slate-400 border border-transparent select-none',
                'hover:text-red-400 hover:bg-red-500/10 transition-colors duration-100',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-inset',
                effectiveCollapsed ? 'justify-center' : 'gap-3'
              )}
              aria-label="Sign out"
            >
              <LogOut size={18} aria-hidden="true" />
              {!effectiveCollapsed && <span>Sign Out</span>}
            </button>
          )}
        </div>
      </aside>
    </>
  )
}
