/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // ClassVibe brand palette
        cv: {
          50:  '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          300: '#a5b4fc',
          400: '#818cf8',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
          950: '#1e1b4b',
        },
        // Surface tokens
        surface: {
          0:   '#09090b',
          50:  '#0f0f12',
          100: '#141418',
          200: '#1c1c22',
          300: '#242430',
          400: '#2e2e3d',
          500: '#3a3a4d',
        },
        // Border tokens
        border: {
          subtle:  '#1f1f2e',
          default: '#2a2a3d',
          strong:  '#3d3d55',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '1rem' }],
      },
      animation: {
        'fade-in':    'fadeIn 150ms ease-out',
        'slide-up':   'slideUp 200ms ease-out',
        'slide-in':   'slideIn 200ms ease-out',
        'pulse-dot':  'pulseDot 2s ease-in-out infinite',
        'spin-slow':  'spin 2s linear infinite',
      },
      keyframes: {
        fadeIn:   { '0%': { opacity: '0' },                  '100%': { opacity: '1' } },
        slideUp:  { '0%': { transform: 'translateY(8px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
        slideIn:  { '0%': { transform: 'translateX(-8px)', opacity: '0' }, '100%': { transform: 'translateX(0)', opacity: '1' } },
        pulseDot: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.6', transform: 'scale(0.85)' },
        },
      },
      boxShadow: {
        'cv-sm': '0 1px 2px 0 rgba(0,0,0,0.4)',
        'cv-md': '0 4px 6px -1px rgba(0,0,0,0.5)',
        'cv-lg': '0 10px 15px -3px rgba(0,0,0,0.5)',
        'glow':  '0 0 20px rgba(99,102,241,0.25)',
      },
      spacing: {
        'sidebar': '260px',
        'panel':   '320px',
      },
    },
  },
  plugins: [],
}
