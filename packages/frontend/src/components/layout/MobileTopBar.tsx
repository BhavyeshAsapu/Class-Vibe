import { Menu } from 'lucide-react'
import { useUIStore, useNotificationStore } from '@/store'

interface MobileTopBarProps {
  isAdmin?: boolean
  menuButtonRef?: React.RefObject<HTMLButtonElement>
}

export function MobileTopBar({ isAdmin = false, menuButtonRef }: MobileTopBarProps) {
  const { mobileMenuOpen, toggleMobileMenu } = useUIStore()
  const { unreadCount, groupUnreadCount, directUnreadCount, academicHelpUnreadCount } =
    useNotificationStore()

  const hasUnread =
    !isAdmin &&
    unreadCount + groupUnreadCount + directUnreadCount + academicHelpUnreadCount > 0

  return (
    <header className="md:hidden h-14 px-3 border-b border-border-subtle bg-surface-100 flex items-center gap-2.5 flex-shrink-0">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={toggleMobileMenu}
        className="relative inline-flex items-center justify-center w-11 h-11 -ml-1 rounded-lg text-slate-300 hover:text-white hover:bg-surface-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cv-500 focus-visible:ring-inset"
        aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={mobileMenuOpen}
        aria-controls="app-sidebar"
      >
        <Menu size={20} aria-hidden="true" />
        {hasUnread && (
          <span
            className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-cv-500"
            aria-hidden="true"
          />
        )}
      </button>

      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-cv-600 flex-shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 text-white" aria-hidden="true">
            <path d="M12 2L2 7l10 5 10-5-10-5z" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M2 17l10 5 10-5M2 12l10 5 10-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <span className="text-sm font-semibold text-white truncate">ClassVibe</span>
        {isAdmin && (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/25 flex-shrink-0">
            Admin
          </span>
        )}
      </div>
    </header>
  )
}

