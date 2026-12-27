import { Outlet } from 'react-router-dom'
import { clsx } from 'clsx'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileBottomNav } from '@/components/layout/MobileBottomNav'
import { useSocket } from '@/hooks/useSocket'
import { useUIStore } from '@/store'
import { useIsMobile } from '@/hooks/useIsMobile'

export function AppLayout() {
  // Initialize WebSocket connection for the entire app session
  useSocket()
  const mobileMenuOpen = useUIStore((s) => s.mobileMenuOpen)
  const mobileNavPlacement = useUIStore((s) => s.mobileNavPlacement)
  const isMobile = useIsMobile()
  const useBottomNav = mobileNavPlacement === 'BOTTOM'

  return (
    <div
      className={clsx(
        'h-dvh flex overflow-hidden bg-surface-0',
        useBottomNav ? 'flex-col md:flex-row' : 'flex-row'
      )}
    >
      <Sidebar />
      <main
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
        {...(isMobile && mobileMenuOpen ? ({ inert: '' } as any) : {})}
      >
        <Outlet />
      </main>
      <MobileBottomNav inert={isMobile && mobileMenuOpen} />
    </div>
  )
}
