import { Outlet } from 'react-router-dom'
import { Sidebar } from '@/components/layout/Sidebar'
import { useSocket } from '@/hooks/useSocket'

export function AdminLayout() {
  useSocket()
  return (
    <div className="h-screen flex overflow-hidden bg-surface-0">
      <Sidebar />
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Outlet />
      </main>
    </div>
  )
}
