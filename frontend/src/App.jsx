import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { apiConfigured, auth, onAuthStateChanged } from './lib/auth'
import { useRouter } from './lib/router'
import { Brand, ErrorBoundary, Toast } from './components/UI'
import { AuthPage, LandingPage } from './pages/LandingAuth'
import { AppShell } from './pages/AppShell'

const AdminConsole = lazy(() => import('./components/AdminConsole').then((m) => ({ default: m.AdminConsole })))
const LegalPrivacy = lazy(() => import('./components/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage })))
const LegalTerms = lazy(() => import('./components/LegalPages').then((m) => ({ default: m.TermsPage })))
const LegalGuidelines = lazy(() => import('./components/LegalPages').then((m) => ({ default: m.GuidelinesPage })))
const LegalSupport = lazy(() => import('./components/LegalPages').then((m) => ({ default: m.SupportPage })))
const LegalGrievance = lazy(() => import('./components/LegalPages').then((m) => ({ default: m.GrievancePage })))

function PageFallback() {
  return (
    <div className="auth-screen">
      <div className="auth-loading card">
        <Brand />
        <span className="spinner" />
        <p>Loading…</p>
      </div>
    </div>
  )
}

function BackendSetupScreen() {
  return (
    <div className="auth-screen">
      <div className="setup-card card">
        <Brand />
        <span className="eyebrow">SOCIALPULSE CLOUD API</span>
        <h1>Connect the backend</h1>
        <p>SocialPulse uses its Spring Boot API, Turso database, and Cloudinary signed uploads.</p>
        <ol>
          <li>Set <code>VITE_API_BASE_URL</code> in <code>frontend/.env.local</code>.</li>
          <li>Configure <code>TURSO_DATABASE_URL</code>, <code>TURSO_AUTH_TOKEN</code>, and Cloudinary keys on the server.</li>
          <li>Rebuild and start the frontend.</li>
        </ol>
        <div className="alert alert-success">
          <ShieldCheck size={17} /><span>Your existing Firebase project remains untouched as a backup.</span>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const { pathname, search, navigate } = useRouter()
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(apiConfigured)
  const [toast, setToast] = useState(null)
  const [theme, setTheme] = useState(() => {
    try { return window.localStorage.getItem('socialpulse.theme') || 'light' } catch { return 'light' }
  })
  const [accentTheme, setAccentTheme] = useState(() => {
    try { return window.localStorage.getItem('socialpulse.accent') || 'violet' } catch { return 'violet' }
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { window.localStorage.setItem('socialpulse.theme', theme) } catch { /* ignore */ }
  }, [theme])

  useEffect(() => {
    document.documentElement.dataset.accent = accentTheme
    try { window.localStorage.setItem('socialpulse.accent', accentTheme) } catch { /* ignore */ }
  }, [accentTheme])

  const flash = useCallback((message, type = 'success') => {
    setToast({ message, type })
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!apiConfigured) return undefined
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setChecking(false)
    })
  }, [])

  const lower = pathname.toLowerCase()

  const content = (() => {
    if (lower === '/privacy') return <LegalPrivacy onNavigate={navigate} />
    if (lower === '/terms') return <LegalTerms onNavigate={navigate} />
    if (lower === '/guidelines') return <LegalGuidelines onNavigate={navigate} />
    if (lower === '/support') return <LegalSupport onNavigate={navigate} />
    if (lower === '/grievance') return <LegalGrievance onNavigate={navigate} />

    if (!apiConfigured) return <BackendSetupScreen />
    if (checking) return <PageFallback />

    if (lower === '/admin' || lower.startsWith('/admin/')) {
      return <AdminConsole pathname={lower} user={user} onNavigate={navigate} onFlash={flash} />
    }

    const shellProps = {
      user,
      onNavigate: navigate,
      onFlash: flash,
      theme,
      setTheme,
      toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
      accentTheme,
      setAccentTheme,
    }

    if (lower === '/login') return user ? <AppShell {...shellProps} pathname="/feed" /> : <AuthPage mode="login" search={search} onNavigate={navigate} />
    if (lower === '/register' || lower === '/signup') return user ? <AppShell {...shellProps} pathname="/feed" /> : <AuthPage mode="register" search={search} onNavigate={navigate} />
    if (lower === '/forgot-password') return <AuthPage mode="forgot" search={search} onNavigate={navigate} />
    if (lower === '/reset-password') return <AuthPage mode="reset" search={search} onNavigate={navigate} />
    if (lower === '/verify-email') return <AuthPage mode="verify" search={search} onNavigate={navigate} />

    if (!user) return <LandingPage onNavigate={navigate} />

    return <AppShell key={user.uid} {...shellProps} pathname={pathname} />
  })()

  return (
    <ErrorBoundary>
      <Suspense fallback={<PageFallback />}>{content}</Suspense>
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
    </ErrorBoundary>
  )
}
