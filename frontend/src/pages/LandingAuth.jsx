import React, { useEffect, useState } from 'react'
import {
  AlertCircle, ArrowLeft, ArrowRight, AtSign, Check, CheckCircle2, Eye, EyeOff, Film, LockKeyhole, Mail,
  MessageCircle, ShieldCheck, Sparkles, User, Users,
} from 'lucide-react'
import {
  checkUsernameAvailability, confirmPasswordReset, createUserWithEmailAndPassword, sendPasswordResetEmail,
  signInWithEmailAndPassword, verifyEmailToken,
} from '../lib/auth'
import { apiRequest } from '../lib/api'
import { db, doc, serverTimestamp, setDoc } from '../lib/documentDb'
import { friendlyError, isStrongPassword, normalizeDisplayName } from '../lib/utils'
import { Brand, BrandLogoMark } from '../components/UI'
import { isNativeAndroid } from '../lib/native'

export function LandingPage({ onNavigate }) {
  // Pre-warm the API server while the user reads or prepares to sign in.
  useEffect(() => { apiRequest('/api/auth/health').catch(() => {}) }, [])

  // In the native Android APK, show a clean minimal welcome screen: only logo + Login / Sign up.
  if (isNativeAndroid()) {
    return (
      <div className="app-welcome-shell">
        <div className="app-welcome-card">
          <BrandLogoMark size={92} className="hero-logo-mark" />
          <div className="app-welcome-wordmark">social<span>pulse</span><i>.</i></div>
          <div className="app-welcome-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onNavigate('/login')}>
              Log in
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => onNavigate('/register')}>
              Sign up
            </button>
          </div>
        </div>
      </div>
    )
  }
  const features = [
    { icon: Users, title: 'Real-circle feeds', text: 'Share photos, GIFs, stories, and short reels with visibility controls for Public, Friends, or Private.' },
    { icon: MessageCircle, title: 'Private messaging & calls', text: 'Instant friend-only chat with read receipts, unread badges, view-once photos, and direct WebRTC voice/video calls.' },
    { icon: ShieldCheck, title: 'Safety & privacy built in', text: 'Block lists, granular message privacy, one-click reporting, DPDP Act data export, and instant account deletion.' },
    { icon: Film, title: '24-hour stories & reels', text: 'Share fleeting everyday moments or vertical clips up to 90 seconds without algorithmic noise.' },
  ]
  return (
    <div className="landing-shell">
      <header className="landing-header">
        <Brand />
        <nav className="landing-nav">
          <button type="button" className="btn btn-ghost" onClick={() => onNavigate('/guidelines')}>Safety</button>
          <button type="button" className="btn btn-ghost" onClick={() => onNavigate('/support')}>Support</button>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('/login')}>Sign in</button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('/register')}>Create account</button>
        </nav>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="hero-logo-wrap">
            <BrandLogoMark size={78} className="hero-logo-mark" />
          </div>
          <span className="hero-pill"><Sparkles size={14} /> A calmer, safer corner of the internet</span>
          <h1>Your people,<br /><span>your pulse.</span></h1>
          <p>Stay close to the friends who matter with private-first feeds, 24-hour stories, real-time messaging, and transparent community safety controls.</p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onNavigate('/register')}>
              Join SocialPulse free <ArrowRight size={17} />
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => onNavigate('/login')}>
              Sign in to your circle
            </button>
          </div>
          <div className="hero-trust">
            <span><Check size={14} /> PBKDF2-SHA256 secured</span>
            <span><Check size={14} /> Zero ad tracking</span>
            <span><Check size={14} /> Export or delete anytime</span>
          </div>
        </section>

        <section className="landing-features" aria-label="Platform highlights">
          {features.map(({ icon: Icon, title, text }) => (
            <article className="feature-card card" key={title}>
              <span className="feature-icon"><Icon size={20} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </section>
      </main>

      <footer className="landing-footer">
        <Brand />
        <div className="footer-links">
          <button type="button" onClick={() => onNavigate('/privacy')}>Privacy Policy</button>
          <button type="button" onClick={() => onNavigate('/terms')}>Terms</button>
          <button type="button" onClick={() => onNavigate('/guidelines')}>Community Guidelines</button>
          <button type="button" onClick={() => onNavigate('/support')}>Help &amp; Support</button>
          <button type="button" onClick={() => onNavigate('/grievance')}>Grievance Officer</button>
          <button type="button" onClick={() => onNavigate('/admin/login')}>Admin</button>
        </div>
        <small>© {new Date().getFullYear()} SocialPulse</small>
      </footer>
    </div>
  )
}

export function AuthPage({ mode = 'login', search = '', onNavigate }) {
  const params = new URLSearchParams(search)
  const urlToken = params.get('token') || ''

  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [usernameStatus, setUsernameStatus] = useState({ state: 'idle', message: '' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [consent, setConsent] = useState(false)
  const [token, setToken] = useState(urlToken)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => { apiRequest('/api/auth/health').catch(() => {}) }, [])

  // Live DB username availability check while registering.
  useEffect(() => {
    if (mode !== 'register') return undefined
    const cleaned = username.trim().toLowerCase().replace(/^@+/, '')
    if (!cleaned) {
      setUsernameStatus({ state: 'idle', message: '' })
      return undefined
    }
    if (!/^[a-z0-9_]{3,28}$/.test(cleaned)) {
      setUsernameStatus({ state: 'invalid', message: 'Use 3–28 lowercase letters, numbers, or underscores.' })
      return undefined
    }
    let cancelled = false
    setUsernameStatus({ state: 'checking', message: `Checking @${cleaned}…` })
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(cleaned)
        if (cancelled) return
        if (res?.available) {
          setUsernameStatus({ state: 'available', message: res.reason || `@${cleaned} is available.` })
        } else {
          setUsernameStatus({ state: 'taken', message: res?.reason || `@${cleaned} is already taken.` })
        }
      } catch {
        if (!cancelled) setUsernameStatus({ state: 'idle', message: '' })
      }
    }, 280)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [mode, username])

  const strength = (() => {
    let score = 0
    if (password.length >= 10) score++
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
    if (/\d/.test(password)) score++
    if (/[^A-Za-z0-9]/.test(password)) score++
    return score
  })()

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true); setFeedback(null)
    const normalizedEmail = email.trim().toLowerCase()
    const cleanedName = normalizeDisplayName(name)
    try {
      if (mode === 'register') {
        if (cleanedName.length < 2) throw new Error('Enter a display name with at least 2 characters.')
        const cleanedUsername = username.trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '')
        if (!/^[a-z0-9_]{3,28}$/.test(cleanedUsername)) {
          throw new Error('Username must be 3–28 characters using lowercase letters, numbers, or underscores.')
        }
        const avail = await checkUsernameAvailability(cleanedUsername)
        if (!avail?.available) {
          const msg = avail?.reason || `@${cleanedUsername} is already taken. Choose another one.`
          setUsernameStatus({ state: 'taken', message: msg })
          throw new Error(msg)
        }
        if (!isStrongPassword(password)) throw new Error('Use 10–128 characters with uppercase, lowercase, a number, and a symbol.')
        if (!consent) throw new Error('Please agree to the Terms and Privacy Policy to create your account.')
        const result = await createUserWithEmailAndPassword({}, normalizedEmail, password, cleanedName, {
          username: cleanedUsername,
          rememberMe,
          consentVersion: '2026-12',
        })
        await setDoc(doc(db, 'profiles', result.user.uid), {
          uid: result.user.uid, displayName: cleanedName, displayNameKey: cleanedName.toLowerCase(),
          username: cleanedUsername, usernameKey: cleanedUsername, bio: '', headline: '', location: '', website: '', statusText: '',
          isPrivate: false, messagePrivacy: 'friends', showActivity: true,
          createdAt: serverTimestamp(),
        })
        onNavigate('/feed', { replace: true })
      } else if (mode === 'forgot') {
        const res = await sendPasswordResetEmail({}, normalizedEmail)
        setFeedback({ type: 'success', text: res.message || 'If an account uses that email, a reset link has been sent.' })
      } else if (mode === 'reset') {
        if (!isStrongPassword(password)) throw new Error('Choose a stronger password (10+ chars, upper, lower, number, symbol).')
        await confirmPasswordReset(token.trim(), password)
        setFeedback({ type: 'success', text: 'Your password has been updated. You can now sign in.' })
        setTimeout(() => onNavigate('/login'), 1200)
      } else if (mode === 'verify') {
        await verifyEmailToken(token.trim())
        setFeedback({ type: 'success', text: 'Your email address is verified! Welcome to SocialPulse.' })
      } else {
        await signInWithEmailAndPassword({}, normalizedEmail, password, { rememberMe })
        onNavigate('/feed', { replace: true })
      }
    } catch (error) {
      setFeedback({ type: 'error', text: friendlyError(error) })
    } finally {
      setBusy(false)
    }
  }

  const copy = {
    login: { kicker: 'WELCOME BACK', title: 'Sign in to SocialPulse', sub: 'Pick up where you left off with your circle.', cta: 'Sign in' },
    register: { kicker: 'CREATE YOUR ACCOUNT', title: 'Find your people.', sub: 'Join a calmer social space built around real connections.', cta: 'Create account' },
    forgot: { kicker: 'ACCOUNT RECOVERY', title: 'Reset your password', sub: 'Enter your account email to request a secure recovery token.', cta: 'Request reset link' },
    reset: { kicker: 'CHOOSE NEW PASSWORD', title: 'Set a new password', sub: 'Enter your recovery token and a strong new password.', cta: 'Update password' },
    verify: { kicker: 'EMAIL VERIFICATION', title: 'Verify your email', sub: 'Paste your verification token to confirm your account email.', cta: 'Verify email' },
  }[mode] || { kicker: 'WELCOME BACK', title: 'Sign in', sub: '', cta: 'Sign in' }

  return (
    <div className="auth-screen">
      <div className="auth-layout card">
        <section className="auth-story">
          <button type="button" className="brand-button" onClick={() => onNavigate('/')}><Brand /></button>
          <div className="auth-story-copy">
            <span className="eyebrow">YOUR PEOPLE, YOUR PULSE</span>
            <h1>Good things happen when we stay connected.</h1>
            <p>Share everyday moments, catch up with friends, and stay in control of your privacy.</p>
            <div className="auth-proof">
              <span className="auth-proof-icon"><ShieldCheck size={18} /></span>
              <div>
                <strong>Private by design</strong>
                <small>Server-enforced authorization &amp; transparent controls.</small>
              </div>
            </div>
          </div>
          <button type="button" className="auth-back-link" onClick={() => onNavigate('/')}>
            <ArrowLeft size={14} /> Back to homepage
          </button>
        </section>

        <section className="auth-form-side">
          <form className="auth-form" onSubmit={submit}>
            <span className="eyebrow">{copy.kicker}</span>
            <h2>{copy.title}</h2>
            <p className="auth-subtitle">{copy.sub}</p>

            {mode === 'register' && (
              <>
                <label className="field">
                  <span>Full name</span>
                  <div className="input-wrap">
                    <User size={16} />
                    <input autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Aarav Mehta" />
                  </div>
                </label>
                <label className="field">
                  <span>Username</span>
                  <div className={`input-wrap${usernameStatus.state === 'available' ? ' is-valid' : usernameStatus.state === 'taken' || usernameStatus.state === 'invalid' ? ' is-invalid' : ''}`}>
                    <AtSign size={16} />
                    <input
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      minLength={3}
                      maxLength={28}
                      pattern="[a-z0-9_]{3,28}"
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 28))}
                      placeholder="aarav_mehta"
                      aria-invalid={usernameStatus.state === 'taken' || usernameStatus.state === 'invalid'}
                    />
                    {usernameStatus.state === 'checking' && <span className="field-spinner" aria-label="Checking username" />}
                    {usernameStatus.state === 'available' && <CheckCircle2 size={16} className="field-status-icon ok" aria-hidden="true" />}
                    {(usernameStatus.state === 'taken' || usernameStatus.state === 'invalid') && <AlertCircle size={16} className="field-status-icon err" aria-hidden="true" />}
                  </div>
                  {usernameStatus.state === 'idle' ? (
                    <small className="field-hint">3–28 characters · lowercase letters, numbers, underscores</small>
                  ) : (
                    <small className={`field-status field-status-${usernameStatus.state}`} role="status" aria-live="polite">
                      {usernameStatus.message}
                    </small>
                  )}
                </label>
              </>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
              <label className="field">
                <span>Email address</span>
                <div className="input-wrap">
                  <Mail size={16} />
                  <input type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                </div>
              </label>
            )}

            {(mode === 'reset' || mode === 'verify') && (
              <label className="field">
                <span>Verification / reset token</span>
                <input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste your token" />
              </label>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <label className="field">
                <span>{mode === 'reset' ? 'New password' : 'Password'}</span>
                <div className="input-wrap">
                  <LockKeyhole size={16} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'login' ? 6 : 10}
                    maxLength={128}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Your password' : 'At least 10 characters'}
                  />
                  <button type="button" className="icon-btn tiny" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {(mode === 'register' || mode === 'reset') && password && (
                  <div className="strength-meter" aria-label={`Password strength ${strength} of 4`}>
                    {[1, 2, 3, 4].map((i) => <i key={i} className={strength >= i ? `lvl-${strength}` : ''} />)}
                  </div>
                )}
              </label>
            )}

            {mode === 'login' && (
              <div className="auth-row-between">
                <label className="checkbox-inline">
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                  <span>Keep me signed in</span>
                </label>
                <button type="button" className="text-link" onClick={() => onNavigate('/forgot-password')}>Forgot password?</button>
              </div>
            )}

            {mode === 'register' && (
              <label className="checkbox-inline consent-check">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
                <span>
                  I agree to the{' '}
                  <button type="button" className="text-link" onClick={() => onNavigate('/terms')}>Terms</button>,{' '}
                  <button type="button" className="text-link" onClick={() => onNavigate('/privacy')}>Privacy Policy</button>, and{' '}
                  <button type="button" className="text-link" onClick={() => onNavigate('/guidelines')}>Community Guidelines</button>.
                </span>
              </label>
            )}

            {feedback && <div className={`alert alert-${feedback.type}`} role="alert">{feedback.text}</div>}

            <button
              type="submit"
              className="btn btn-primary btn-block btn-lg"
              disabled={busy || (mode === 'register' && (usernameStatus.state === 'taken' || usernameStatus.state === 'invalid' || usernameStatus.state === 'checking'))}
            >
              {busy ? <><span className="btn-spinner" /> Please wait…</> : <>{copy.cta} <ArrowRight size={16} /></>}
            </button>

            <div className="auth-switch">
              {mode === 'login' && <>New to SocialPulse? <button type="button" className="text-link" onClick={() => onNavigate('/register')}>Create an account</button></>}
              {mode === 'register' && <>Already have an account? <button type="button" className="text-link" onClick={() => onNavigate('/login')}>Sign in</button></>}
              {(mode === 'forgot' || mode === 'reset' || mode === 'verify') && <button type="button" className="text-link" onClick={() => onNavigate('/login')}>Back to sign in</button>}
            </div>
          </form>
        </section>
      </div>
    </div>
  )
}
