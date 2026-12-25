import React, { Component, ErrorInfo, ReactNode } from 'react'
import { AlertCircle, RefreshCw } from 'lucide-react'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught rendering error:', error, errorInfo)
  }

  private handleReload = () => {
    window.location.reload()
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback
      }

      return (
        <div className="min-h-screen bg-surface-0 flex flex-col items-center justify-center p-6 text-slate-100">
          <div className="max-w-md w-full bg-surface-100 border border-border-default rounded-2xl p-8 text-center shadow-xl">
            <div className="w-14 h-14 bg-red-950/60 border border-red-800/80 rounded-2xl flex items-center justify-center mx-auto mb-5 text-red-400">
              <AlertCircle size={28} />
            </div>
            <h1 className="text-xl font-semibold text-white mb-2">Something went wrong</h1>
            <p className="text-sm text-slate-400 mb-6">
              {this.state.error?.message || 'An unexpected rendering error occurred while loading this view.'}
            </p>
            <button
              onClick={this.handleReload}
              className="btn btn-primary w-full flex items-center justify-center gap-2"
            >
              <RefreshCw size={16} />
              Reload ClassVibe
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
