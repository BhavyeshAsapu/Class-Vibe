import { useRef } from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileTopBar } from '@/components/layout/MobileTopBar'
import { useSocket } from '@/hooks/useSocket'
import { useUIStore } from '@/store'
import { useIsMobile } from '@/hooks/useIsMobile'

export function AdminLayout() {
  useSocket()
  const mobileMenuOpen = useUIStore((s) => s.mobileMenuOpen)
  const isMobile = useIsMobile()
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  return (
    <div className="h-dvh flex flex-col md:flex-row overflow-hidden bg-surface-0">
      <MobileTopBar isAdmin menuButtonRef={menuButtonRef} />
      <Sidebar menuButtonRef={menuButtonRef} />
      <main
        className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
        {...(isMobile && mobileMenuOpen ? ({ inert: '' } as any) : {})}
      >
        <Outlet />
      </main>
    </div>
  )
}
