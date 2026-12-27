import { NavLink, useLocation } from 'react-router-dom'
import { LayoutDashboard, Users, MessageCircle, Compass, User, Lock } from 'lucide-react'
import { clsx } from 'clsx'
import { useAuthStore, useUIStore, useNotificationStore } from '@/store'
import { resolveAssetUrl } from '@/api'
import { UserRole } from '@/types'

function formatBadge(count: number): string {
  return count > 99 ? '99+' : String(count)
}

export function MobileBottomNav({ inert = false }: { inert?: boolean } = {}) {
  const { user } = useAuthStore()
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)
  const { groupUnreadCount, directUnreadCount, academicHelpUnreadCount } = useNotificationStore()
  const location = useLocation()

  // Only render for students on mobile when Instagram-style bottom bar is enabled
  if (user?.role === UserRole.ADMIN || mobileNavPlacement !== 'BOTTOM') {
    return null
  }

  // Hide inside an open chat thread on mobile (Instagram-style full-screen conversation)
  const params = new URLSearchParams(location.search)
  const inActiveChat =
    (location.pathname === '/class-groups' && Boolean(params.get('group'))) ||
    (location.pathname === '/personal-chats' && Boolean(params.get('chat')))

  if (inActiveChat) {
    return null
  }

  const hasSpaceAccess = Boolean(user?.hasSpaceAccess)
  const avatarUrl = resolveAssetUrl(user?.profileImageUrl)
  const initial = user?.fullName?.trim()?.charAt(0).toUpperCase() || ''

  const tabs: Array<{
    to: string
    label: string
    icon: React.ElementType
    end: boolean
    badgeCount?: number
    isSpace?: boolean
  }> = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/class-groups', label: 'Group Chats', icon: Users, end: true, badgeCount: groupUnreadCount },
    { to: '/personal-chats', label: 'Personal Chats', icon: MessageCircle, end: true, badgeCount: directUnreadCount },
    { to: '/space', label: 'Space', icon: Compass, end: true, isSpace: true },
  ]

  return (
    <nav
      aria-label="Mobile navigation"
      {...(inert ? ({ inert: '' } as any) : {})}
      className="md:hidden flex-shrink-0 w-full bg-surface-100/95 backdrop-blur-md border-t border-border-subtle z-30 pb-[max(0.25rem,env(safe-area-inset-bottom,0px))] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
    >
      <div className="flex items-stretch justify-around h-14 max-w-lg mx-auto">
        {tabs.map(({ to, label, icon: Icon, end, badgeCount, isSpace }) => {
          const hasUnread = typeof badgeCount === 'number' && badgeCount > 0

          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={hasUnread ? `${label} (${badgeCount} unread)` : isSpace && !hasSpaceAccess ? 'Space (disabled)' : label}
              title={label}
              className={({ isActive }) =>
                clsx(
                  'relative flex-1 min-w-0 min-h-[48px] flex items-center justify-center select-none transition-colors duration-100',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
                  isActive
                    ? 'text-white'
                    : isSpace && !hasSpaceAccess
                      ? 'text-slate-600 hover:text-slate-400'
                      : 'text-slate-400 hover:text-slate-200'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-cv-400"
                    />
                  )}
                  <span className="relative inline-flex items-center justify-center">
                    <Icon size={23} strokeWidth={isActive ? 2.35 : 1.85} aria-hidden="true" />
                    {hasUnread && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 leading-none shadow-sm"
                      >
                        {formatBadge(badgeCount)}
                      </span>
                    )}
                    {isSpace && !hasSpaceAccess && (
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-surface-100 flex items-center justify-center text-slate-500"
                      >
                        <Lock size={9} strokeWidth={2.5} />
                      </span>
                    )}
                  </span>
                </>
              )}
            </NavLink>
          )
        })}

        {/* 5th tab: Profile (Instagram-style avatar button + Academic Help badge) */}
        <NavLink
          to="/profile"
          end={false}
          aria-label={
            academicHelpUnreadCount > 0
              ? `Profile (${academicHelpUnreadCount} academic help unread)`
              : 'Profile'
          }
          title={
            academicHelpUnreadCount > 0
              ? `Profile (${academicHelpUnreadCount} academic help unread)`
              : 'Profile'
          }
          className={({ isActive }) =>
            clsx(
              'relative flex-1 min-w-0 min-h-[48px] flex items-center justify-center select-none transition-colors duration-100',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset',
              isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-cv-400"
                />
              )}
              <span className="relative inline-flex items-center justify-center">
                <span
                  className={clsx(
                    'w-7 h-7 rounded-full flex items-center justify-center overflow-hidden border transition-colors duration-100',
                    isActive
                      ? 'border-2 border-white ring-1 ring-cv-400/70'
                      : 'border-border-default bg-cv-800'
                  )}
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt=""
                      aria-hidden="true"
                      className="w-full h-full object-cover"
                    />
                  ) : initial ? (
                    <span aria-hidden="true" className="text-[11px] font-semibold text-white">
                      {initial}
                    </span>
                  ) : (
                    <User size={15} aria-hidden="true" />
                  )}
                </span>
                {academicHelpUnreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1.5 -right-2 min-w-[16px] h-4 rounded-full bg-cv-500 text-white text-[10px] font-bold flex items-center justify-center px-1 leading-none shadow-sm"
                  >
                    {formatBadge(academicHelpUnreadCount)}
                  </span>
                )}
              </span>
            </>
          )}
        </NavLink>
      </div>
    </nav>
  )
}
