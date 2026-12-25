import { useRef } from 'react'

export function LoadingScreen() {
  return (
    <div className="min-h-screen bg-surface-0 flex flex-col items-center justify-center gap-4">
      <div className="w-12 h-12 rounded-2xl bg-cv-600 flex items-center justify-center shadow-glow animate-pulse">
        <svg viewBox="0 0 24 24" fill="none" className="w-7 h-7 text-white">
          <path d="M12 2L2 7l10 5 10-5-10-5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M2 17l10 5 10-5M2 12l10 5 10-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </div>
      <p className="text-sm text-slate-500 animate-pulse">Loading ClassVibe...</p>
    </div>
  )
}
