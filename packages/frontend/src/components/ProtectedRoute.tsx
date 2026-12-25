import { Navigate } from 'react-router-dom'
import { useAuthStore } from '@/store'
import { LoadingScreen } from '@/components/ui/LoadingScreen'
import { UserRole } from '@/types'

interface ProtectedRouteProps {
  children:  React.ReactNode
  roles?:    UserRole[]
}

export function ProtectedRoute({ children, roles }: ProtectedRouteProps) {
  const { isAuthenticated, user, isLoading } = useAuthStore()

  if (isLoading) return <LoadingScreen />

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />
  }

  // Force password change before any other page
  if (user.mustChangePassword && !window.location.pathname.includes('/change-password')) {
    return <Navigate to="/change-password" replace />
  }

  // Role check
  if (roles && roles.length > 0) {
    const userRole = (user.role || '').toUpperCase() as UserRole
    const allowed  = roles.some((r) => r.toUpperCase() === userRole)
    if (!allowed) {
      if (userRole === UserRole.ADMIN) return <Navigate to="/admin" replace />
      return <Navigate to="/dashboard" replace />
    }
  }

  return <>{children}</>
}
