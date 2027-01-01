import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { apiConfigured, auth, onAuthStateChanged } from './lib/auth'
import { useRouter } from './lib/router'
import { Brand, ErrorBoundary, Toast } from './components/UI'
import { PullToRefresh } from './components/PullToRefresh'
import { AuthPage, LandingPage } from './pages/LandingAuth'
import { AppShell } from './pages/AppShell'
import { hideNativeSplashScreen, registerNativeBackButton, syncNativeStatusBar } from './lib/native'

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

function getSystemTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const { pathname, search, navigate } = useRouter()
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(apiConfigured)
  const [toast, setToast] = useState(null)
  const [themeMode, setThemeMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem('socialpulse.themeMode')
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
      return 'system'
    } catch {
      return 'system'
    }
  })
  const [systemTheme, setSystemTheme] = useState(getSystemTheme)
  const [accentTheme, setAccentTheme] = useState(() => {
    try { return window.localStorage.getItem('socialpulse.accent') || 'violet' } catch { return 'violet' }
  })

  const theme = themeMode === 'system' ? systemTheme : themeMode

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event) => setSystemTheme(event.matches ? 'dark' : 'light')
    setSystemTheme(media.matches ? 'dark' : 'light')
    if (media.addEventListener) {
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    }
    media.addListener(onChange)
    return () => media.removeListener(onChange)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem('socialpulse.themeMode', themeMode)
      window.localStorage.setItem('socialpulse.theme', theme)
    } catch { /* ignore */ }
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#000000' : '#6d4aff')
    syncNativeStatusBar(theme)
  }, [theme, themeMode])

  useEffect(() => {
    if (!checking) hideNativeSplashScreen()
  }, [checking])

  useEffect(() => {
    return registerNativeBackButton(() => {
      if (pathname !== '/' && pathname !== '/feed') {
        navigate(user ? '/feed' : '/', { replace: true })
        return true
      }
      return false
    })
  }, [navigate, pathname, user])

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
      themeMode,
      setThemeMode,
      setTheme: (next) => setThemeMode(next === 'light' || next === 'dark' || next === 'system' ? next : 'system'),
      toggleTheme: () => setThemeMode(theme === 'dark' ? 'light' : 'dark'),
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
      <PullToRefresh />
      <Suspense fallback={<PageFallback />}>{content}</Suspense>
      <Toast message={toast?.message} type={toast?.type} onClose={() => setToast(null)} />
    </ErrorBoundary>
  )
}
