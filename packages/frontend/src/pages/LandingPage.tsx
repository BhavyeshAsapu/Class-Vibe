import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuthStore } from '@/store'

// ─── Typewriter hook ──────────────────────────────────────────────────────────
function useTypewriter(phrases: string[], speed = 60, pause = 2000) {
  const [text, setText] = useState('')
  const [phraseIdx, setPhraseIdx] = useState(0)
  const [charIdx, setCharIdx] = useState(0)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const current = phrases[phraseIdx]
    let timeout: ReturnType<typeof setTimeout>

    if (!deleting && charIdx < current.length) {
      timeout = setTimeout(() => setCharIdx((c) => c + 1), speed)
    } else if (!deleting && charIdx === current.length) {
      timeout = setTimeout(() => setDeleting(true), pause)
    } else if (deleting && charIdx > 0) {
      timeout = setTimeout(() => setCharIdx((c) => c - 1), speed / 2)
    } else if (deleting && charIdx === 0) {
      setDeleting(false)
      setPhraseIdx((i) => (i + 1) % phrases.length)
    }

    return () => clearTimeout(timeout)
  }, [charIdx, deleting, phraseIdx, phrases, speed, pause])

  useEffect(() => {
    setText(phrases[phraseIdx].slice(0, charIdx))
  }, [charIdx, phraseIdx, phrases])

  return text
}

// ─── Feature Card ─────────────────────────────────────────────────────────────
function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: string
  title: string
  description: string
}) {
  return (
    <div
      style={{
        background: 'rgba(20,20,24,0.7)',
        border: '1px solid rgba(99,102,241,0.15)',
        borderRadius: 16,
        padding: '28px 24px',
        backdropFilter: 'blur(10px)',
        transition: 'border-color 0.2s, transform 0.2s',
      }}
      onMouseEnter={(e) => {
        ;(e.currentTarget as HTMLElement).style.borderColor = 'rgba(99,102,241,0.45)'
        ;(e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)'
      }}
      onMouseLeave={(e) => {
        ;(e.currentTarget as HTMLElement).style.borderColor = 'rgba(99,102,241,0.15)'
        ;(e.currentTarget as HTMLElement).style.transform = 'translateY(0)'
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: 'rgba(79,70,229,0.15)',
          border: '1px solid rgba(99,102,241,0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 22,
          marginBottom: 16,
        }}
      >
        {icon}
      </div>
      <h3
        style={{
          fontSize: 15,
          fontWeight: 600,
          color: '#e2e8f0',
          marginBottom: 8,
          letterSpacing: '-0.01em',
        }}
      >
        {title}
      </h3>
      <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6 }}>{description}</p>
    </div>
  )
}

// ─── Chat Preview Bubble ──────────────────────────────────────────────────────
function ChatBubble({
  text,
  side,
  avatar,
  delay,
}: {
  text: string
  side: 'left' | 'right'
  avatar: string
  delay: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 10,
        justifyContent: side === 'right' ? 'flex-end' : 'flex-start',
        animation: `lp-fadeUp 0.5s ease-out ${delay} both`,
      }}
    >
      {side === 'left' && (
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: 'linear-gradient(135deg,#4f46e5,#818cf8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 700,
            color: '#fff',
            flexShrink: 0,
          }}
        >
          {avatar}
        </div>
      )}
      <div
        style={{
          background:
            side === 'right'
              ? 'linear-gradient(135deg,#4f46e5,#6366f1)'
              : 'rgba(36,36,48,0.9)',
          border:
            side === 'left' ? '1px solid rgba(255,255,255,0.06)' : 'none',
          borderRadius: side === 'right' ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
          padding: '10px 16px',
          maxWidth: 260,
          fontSize: 13,
          color: side === 'right' ? '#fff' : '#cbd5e1',
          lineHeight: 1.5,
          boxShadow: side === 'right' ? '0 4px 16px rgba(79,70,229,0.3)' : 'none',
        }}
      >
        {text}
      </div>
      {side === 'right' && (
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: 'linear-gradient(135deg,#312e81,#4f46e5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 700,
            color: '#a5b4fc',
            flexShrink: 0,
          }}
        >
          {avatar}
        </div>
      )}
    </div>
  )
}

// ─── Main Landing Page ────────────────────────────────────────────────────────
export function LandingPage() {
  const navigate = useNavigate()
  const { isAuthenticated, user } = useAuthStore()

  // Redirect authenticated users to their dashboard
  useEffect(() => {
    if (isAuthenticated && user && !user.mustChangePassword) {
      if (user.role === 'ADMIN') navigate('/admin', { replace: true })
      else navigate('/dashboard', { replace: true })
    }
  }, [isAuthenticated, user, navigate])

  const typewriterText = useTypewriter(
    ['Chat with classmates.', 'Find your study group.', 'Connect with coursemates.', 'Belong to your campus.'],
    55,
    1800
  )

  const features = [
    {
      icon: '💬',
      title: 'Personal Chats',
      description: 'Send direct messages to friends and classmates in a clean, distraction-free interface.',
    },
    {
      icon: '🏫',
      title: 'Class & Course Rooms',
      description: 'Every class and course gets its own chat room. Never miss an announcement or discussion.',
    },
    {
      icon: '🌐',
      title: 'University Chat',
      description: 'Connect with your entire university community in one shared space.',
    },
    {
      icon: '🤝',
      title: 'Friend Network',
      description: 'Send friend requests to people from your courses or class and grow your academic circle.',
    },
    {
      icon: '📚',
      title: 'Academic Help',
      description: 'Post questions and offer help to peers. Collaborative learning made simple.',
    },
    {
      icon: '📅',
      title: 'Smart Timetable',
      description: 'Keep your class schedule organized and get quick access to your daily plan.',
    },
  ]

  return (
    <>
      <style>{`
        @keyframes lp-fadeUp {
          from { opacity: 0; transform: translateY(20px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes lp-float {
          0%, 100% { transform: translateY(0px); }
          50%       { transform: translateY(-10px); }
        }
        @keyframes lp-cursorBlink {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0; }
        }
        @keyframes lp-shimmer {
          0%   { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        @keyframes lp-orb1 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          33%       { transform: translate(40px, -30px) scale(1.08); }
          66%       { transform: translate(-20px, 20px) scale(0.95); }
        }
        @keyframes lp-orb2 {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50%       { transform: translate(-50px, 40px) scale(1.1); }
        }

        .lp-hero-title {
          animation: lp-fadeUp 0.7s ease-out 0.1s both;
        }
        .lp-hero-sub {
          animation: lp-fadeUp 0.7s ease-out 0.3s both;
        }
        .lp-hero-btns {
          animation: lp-fadeUp 0.7s ease-out 0.5s both;
        }
        .lp-hero-tags {
          animation: lp-fadeUp 0.7s ease-out 0.65s both;
        }
        .lp-chat-preview {
          animation: lp-float 5s ease-in-out infinite;
        }
        .lp-cursor {
          display: inline-block;
          width: 2px;
          height: 1.1em;
          background: #6366f1;
          margin-left: 2px;
          vertical-align: middle;
          border-radius: 1px;
          animation: lp-cursorBlink 0.8s step-end infinite;
        }
        .lp-logo-text {
          background: linear-gradient(90deg, #a5b4fc, #818cf8, #6366f1, #a5b4fc);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          animation: lp-shimmer 3s linear infinite;
        }
        .lp-btn-primary {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: linear-gradient(135deg, #4f46e5, #6366f1);
          color: #fff;
          border: none;
          border-radius: 12px;
          padding: 14px 32px;
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
          transition: transform 0.18s, box-shadow 0.18s;
          box-shadow: 0 4px 20px rgba(79,70,229,0.4);
          letter-spacing: -0.01em;
          text-decoration: none;
        }
        .lp-btn-primary:hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 32px rgba(79,70,229,0.55);
        }
        .lp-btn-primary:active { transform: translateY(0); }

        .lp-btn-ghost {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          background: transparent;
          color: #94a3b8;
          border: 1.5px solid rgba(99,102,241,0.35);
          border-radius: 12px;
          padding: 13px 32px;
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
          transition: transform 0.18s, border-color 0.18s, color 0.18s, box-shadow 0.18s;
          letter-spacing: -0.01em;
          text-decoration: none;
        }
        .lp-btn-ghost:hover {
          transform: translateY(-2px);
          border-color: rgba(99,102,241,0.7);
          color: #e2e8f0;
          box-shadow: 0 4px 20px rgba(99,102,241,0.15);
        }
        .lp-btn-ghost:active { transform: translateY(0); }
      `}</style>

      <div
        style={{
          minHeight: '100vh',
          background: '#09090b',
          color: '#e2e8f0',
          fontFamily: 'Inter, system-ui, sans-serif',
          overflowX: 'hidden',
          position: 'relative',
        }}
      >
        {/* ── Ambient background orbs ── */}
        <div
          style={{
            position: 'fixed',
            top: '-20%',
            left: '-10%',
            width: 700,
            height: 700,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(79,70,229,0.12) 0%, transparent 65%)',
            pointerEvents: 'none',
            zIndex: 0,
            animation: 'lp-orb1 12s ease-in-out infinite',
          }}
        />
        <div
          style={{
            position: 'fixed',
            bottom: '-15%',
            right: '-10%',
            width: 600,
            height: 600,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(129,140,248,0.09) 0%, transparent 65%)',
            pointerEvents: 'none',
            zIndex: 0,
            animation: 'lp-orb2 15s ease-in-out infinite',
          }}
        />
        {/* Dot grid pattern */}
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundImage: 'radial-gradient(rgba(99,102,241,0.08) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />

        {/* ── Navbar ── */}
        <nav
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 clamp(20px, 5vw, 80px)',
            height: 64,
            background: 'rgba(9,9,11,0.85)',
            backdropFilter: 'blur(12px)',
            borderBottom: '1px solid rgba(99,102,241,0.1)',
          }}
        >
          {/* Logo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #4f46e5, #818cf8)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 16px rgba(99,102,241,0.4)',
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" style={{ width: 18, height: 18 }}>
                <path
                  d="M12 2L2 7l10 5 10-5-10-5z"
                  stroke="#fff"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M2 17l10 5 10-5M2 12l10 5 10-5"
                  stroke="#fff"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span
              style={{
                fontSize: 18,
                fontWeight: 700,
                color: '#e2e8f0',
                letterSpacing: '-0.02em',
              }}
            >
              ClassVibe
            </span>
          </div>

          {/* Nav actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Link
              to="/login"
              id="nav-login-btn"
              style={{
                fontSize: 14,
                fontWeight: 500,
                color: '#94a3b8',
                textDecoration: 'none',
                padding: '7px 16px',
                borderRadius: 8,
                transition: 'color 0.15s',
              }}
              onMouseEnter={(e) => ((e.target as HTMLElement).style.color = '#e2e8f0')}
              onMouseLeave={(e) => ((e.target as HTMLElement).style.color = '#94a3b8')}
            >
              Sign in
            </Link>
            <Link
              to="/register"
              id="nav-register-btn"
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: '#fff',
                textDecoration: 'none',
                padding: '7px 18px',
                borderRadius: 9,
                background: 'linear-gradient(135deg,#4f46e5,#6366f1)',
                boxShadow: '0 2px 10px rgba(79,70,229,0.35)',
                transition: 'box-shadow 0.15s, transform 0.15s',
              }}
              onMouseEnter={(e) => {
                ;(e.target as HTMLElement).style.boxShadow = '0 4px 18px rgba(79,70,229,0.55)'
                ;(e.target as HTMLElement).style.transform = 'translateY(-1px)'
              }}
              onMouseLeave={(e) => {
                ;(e.target as HTMLElement).style.boxShadow = '0 2px 10px rgba(79,70,229,0.35)'
                ;(e.target as HTMLElement).style.transform = 'translateY(0)'
              }}
            >
              Get started
            </Link>
          </div>
        </nav>

        {/* ── Hero Section ── */}
        <section
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            padding: 'clamp(60px,10vh,120px) clamp(20px,5vw,80px) 80px',
          }}
        >
          {/* Badge */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(79,70,229,0.1)',
              border: '1px solid rgba(99,102,241,0.3)',
              borderRadius: 999,
              padding: '5px 16px',
              marginBottom: 32,
              fontSize: 12,
              fontWeight: 600,
              color: '#a5b4fc',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              animation: 'lp-fadeUp 0.6s ease-out both',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#4ade80',
                boxShadow: '0 0 6px #4ade80',
                display: 'inline-block',
              }}
            />
            For University Students
          </div>

          {/* Headline */}
          <h1
            className="lp-hero-title"
            style={{
              fontSize: 'clamp(36px,6vw,72px)',
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: '-0.04em',
              maxWidth: 860,
              marginBottom: 12,
            }}
          >
            <span
              style={{
                background:
                  'linear-gradient(135deg, #e2e8f0 0%, #a5b4fc 50%, #818cf8 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
              }}
            >
              Connect. Chat. Belong.
            </span>
          </h1>

          {/* Typewriter subtitle */}
          <p
            className="lp-hero-sub"
            style={{
              fontSize: 'clamp(16px,2.2vw,22px)',
              color: '#64748b',
              maxWidth: 560,
              lineHeight: 1.5,
              marginBottom: 48,
              minHeight: '1.6em',
            }}
          >
            {typewriterText}
            <span className="lp-cursor" />
          </p>

          {/* CTA Buttons */}
          <div
            className="lp-hero-btns"
            style={{
              display: 'flex',
              gap: 14,
              flexWrap: 'wrap',
              justifyContent: 'center',
              marginBottom: 56,
            }}
          >
            <Link
              to="/register"
              id="landing-get-started-btn"
              className="lp-btn-primary"
              aria-label="Create your ClassVibe account"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" style={{ width: 16, height: 16 }}>
                <path d="M10 3a7 7 0 100 14A7 7 0 0010 3zm0 12a5 5 0 110-10 5 5 0 010 10zm1-8H9v3H6v2h3v3h2v-3h3V9h-3V7z" />
              </svg>
              Create Account
            </Link>
            <Link
              to="/login"
              id="landing-sign-in-btn"
              className="lp-btn-ghost"
              aria-label="Sign in to ClassVibe"
            >
              Sign In →
            </Link>
          </div>

          {/* Stat tags */}
          <div
            className="lp-hero-tags"
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {[
              '🔐 University email verified',
              '💬 Real-time messaging',
              '🏫 Class & course rooms',
              '🤝 Friend network',
            ].map((tag) => (
              <span
                key={tag}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  borderRadius: 999,
                  padding: '5px 14px',
                  fontSize: 12,
                  color: '#475569',
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        </section>

        {/* ── Chat Preview Widget ── */}
        <section
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            justifyContent: 'center',
            padding: '0 clamp(20px, 5vw, 80px) 100px',
          }}
        >
          <div
            className="lp-chat-preview"
            style={{
              width: '100%',
              maxWidth: 560,
              background: 'rgba(20,20,24,0.8)',
              border: '1px solid rgba(99,102,241,0.2)',
              borderRadius: 20,
              overflow: 'hidden',
              boxShadow:
                '0 0 0 1px rgba(0,0,0,0.5), 0 24px 64px rgba(0,0,0,0.6), 0 0 80px rgba(79,70,229,0.08)',
              backdropFilter: 'blur(16px)',
            }}
          >
            {/* Chat header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '14px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.05)',
                background: 'rgba(15,15,18,0.5)',
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg,#312e81,#4f46e5)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#a5b4fc',
                  flexShrink: 0,
                }}
              >
                CS
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0', lineHeight: 1.2 }}>
                  Computer Science — Batch 2026
                </div>
                <div style={{ fontSize: 11, color: '#475569' }}>128 members · Class Chat</div>
              </div>
              <div
                style={{
                  marginLeft: 'auto',
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: '#4ade80',
                  boxShadow: '0 0 6px #4ade80',
                }}
              />
            </div>

            {/* Messages */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                padding: '20px 18px',
              }}
            >
              <ChatBubble
                side="left"
                avatar="A"
                text="Hey everyone, does anyone have notes from today's DSA lecture? I missed the last 20 mins 🙏"
                delay="0s"
              />
              <ChatBubble
                side="right"
                avatar="B"
                text="I got you! Check the Academic Help section, I just posted them there 📖"
                delay="0.15s"
              />
              <ChatBubble
                side="left"
                avatar="R"
                text="Also the prof mentioned the sorting assignment is due Friday not Thursday 🎉"
                delay="0.3s"
              />
              <ChatBubble
                side="right"
                avatar="B"
                text="WHAT. You saved me 😭 Thank you!!"
                delay="0.45s"
              />
            </div>

            {/* Composer */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '12px 18px',
                borderTop: '1px solid rgba(255,255,255,0.05)',
                background: 'rgba(15,15,18,0.5)',
              }}
            >
              <div
                style={{
                  flex: 1,
                  background: 'rgba(36,36,48,0.7)',
                  border: '1px solid rgba(99,102,241,0.2)',
                  borderRadius: 12,
                  padding: '10px 14px',
                  fontSize: 13,
                  color: '#475569',
                }}
              >
                Message Computer Science — Batch 2026…
              </div>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg,#4f46e5,#6366f1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 2px 10px rgba(79,70,229,0.4)',
                  flexShrink: 0,
                }}
              >
                <svg viewBox="0 0 20 20" fill="white" style={{ width: 15, height: 15 }}>
                  <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" />
                </svg>
              </div>
            </div>
          </div>
        </section>

        {/* ── Features Grid ── */}
        <section
          style={{
            position: 'relative',
            zIndex: 1,
            padding: '0 clamp(20px,5vw,80px) 100px',
          }}
        >
          <div style={{ maxWidth: 1100, margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: 56 }}>
              <h2
                style={{
                  fontSize: 'clamp(26px,4vw,42px)',
                  fontWeight: 700,
                  letterSpacing: '-0.03em',
                  color: '#e2e8f0',
                  marginBottom: 14,
                }}
              >
                Everything your campus needs
              </h2>
              <p style={{ fontSize: 15, color: '#64748b', maxWidth: 480, margin: '0 auto' }}>
                One place for all your university conversations — from study groups to org-wide announcements.
              </p>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                gap: 20,
              }}
            >
              {features.map((f) => (
                <FeatureCard key={f.title} {...f} />
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA Banner ── */}
        <section
          style={{
            position: 'relative',
            zIndex: 1,
            padding: '0 clamp(20px,5vw,80px) 100px',
          }}
        >
          <div
            style={{
              maxWidth: 800,
              margin: '0 auto',
              background:
                'linear-gradient(135deg, rgba(79,70,229,0.15) 0%, rgba(129,140,248,0.08) 100%)',
              border: '1px solid rgba(99,102,241,0.25)',
              borderRadius: 24,
              padding: 'clamp(40px,6vw,72px)',
              textAlign: 'center',
              boxShadow: '0 0 60px rgba(79,70,229,0.08)',
            }}
          >
            <h2
              style={{
                fontSize: 'clamp(24px,4vw,40px)',
                fontWeight: 700,
                letterSpacing: '-0.03em',
                color: '#e2e8f0',
                marginBottom: 14,
              }}
            >
              Ready to join your campus?
            </h2>
            <p style={{ fontSize: 15, color: '#64748b', marginBottom: 36 }}>
              Sign up with your university email and start connecting with your classmates today.
            </p>
            <div
              style={{
                display: 'flex',
                gap: 14,
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <Link
                to="/register"
                id="cta-register-btn"
                className="lp-btn-primary"
                aria-label="Create your free ClassVibe account"
              >
                Create Free Account
              </Link>
              <Link
                to="/login"
                id="cta-login-btn"
                className="lp-btn-ghost"
                aria-label="Sign in to your ClassVibe account"
              >
                Already a member? Sign in
              </Link>
            </div>
          </div>
        </section>

        {/* ── Footer ── */}
        <footer
          style={{
            position: 'relative',
            zIndex: 1,
            borderTop: '1px solid rgba(255,255,255,0.04)',
            padding: '28px clamp(20px,5vw,80px)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#334155' }}>ClassVibe</span>
            <span style={{ fontSize: 12, color: '#1e293b' }}>
              © {new Date().getFullYear()}
            </span>
          </div>
          <p style={{ fontSize: 12, color: '#1e293b', textAlign: 'right' }}>
            A secure platform for verified university students only.
          </p>
        </footer>
      </div>
    </>
  )
}
