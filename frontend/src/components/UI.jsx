import React, { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, Check, X } from 'lucide-react'
import { initialsOf } from '../lib/utils'

export function useObjectUrl(file) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!file) { setUrl(null); return undefined }
    const nextUrl = URL.createObjectURL(file)
    setUrl(nextUrl)
    return () => URL.revokeObjectURL(nextUrl)
  }, [file])
  return url
}

export function BrandLogoMark({ size = 34, className = '' }) {
  return (
    <span className={`brand-mark${className ? ` ${className}` : ''}`} style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }} aria-hidden="true">
      <svg viewBox="0 0 64 64" fill="none" width={Math.round(size * 0.72)} height={Math.round(size * 0.72)}>
        <path d="M10 34h11l6-15 9 27 6-12h12" stroke="currentColor" strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  )
}

export function Brand({ compact = false }) {
  return (
    <div className={`brand${compact ? ' brand-compact' : ''}`}>
      <BrandLogoMark size={34} />
      {!compact && <span className="brand-wordmark">social<span>pulse</span><i>.</i></span>}
    </div>
  )
}

export function Avatar({ profile, size = 'normal', online = false }) {
  return (
    <span className={`avatar avatar-${size}${profile?.avatarUrl ? '' : ' avatar-placeholder'}`}>
      {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" loading="lazy" /> : <span>{initialsOf(profile)}</span>}
      {online && <i className="online-dot" aria-label="Online" />}
    </span>
  )
}

export function EmptyState({ icon, title, text, action, onAction }) {
  return (
    <div className="empty-state card">
      <span className="empty-icon">{icon}</span>
      <h2>{title}</h2>
      <p>{text}</p>
      {action && onAction && (
        <button type="button" className="btn btn-primary" onClick={onAction}>
          {action} <ArrowRight size={15} />
        </button>
      )}
    </div>
  )
}

export function FeedSkeleton({ count = 3 }) {
  return (
    <div className="skeleton-list" aria-busy="true" aria-label="Loading posts">
      {Array.from({ length: count }).map((_, index) => (
        <div className="card skeleton-card" key={index}>
          <div className="skeleton-row">
            <span className="skeleton skeleton-avatar" />
            <div className="skeleton-lines">
              <span className="skeleton skeleton-line short" />
              <span className="skeleton skeleton-line tiny" />
            </div>
          </div>
          <span className="skeleton skeleton-line full" />
          <span className="skeleton skeleton-line medium" />
          <span className="skeleton skeleton-block" />
        </div>
      ))}
    </div>
  )
}

export function ConfirmModal({ open, title, message, confirmLabel = 'Confirm', danger = false, busy = false, onCancel, onConfirm }) {
  if (!open) return null
  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div className="modal-dialog card" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn modal-close" onClick={onCancel} aria-label="Close dialog"><X size={17} /></button>
        <div className={`modal-icon${danger ? ' danger' : ''}`}><AlertTriangle size={20} /></div>
        <h3 id="confirm-title">{title}</h3>
        <p>{message}</p>
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy ? <><span className="btn-spinner" /> Working…</> : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function Toast({ message, type = 'success', onClose }) {
  if (!message) return null
  return (
    <div className={`toast toast-${type}`} role="status" aria-live="polite">
      <span className="toast-icon">{type === 'error' ? <AlertTriangle size={14} /> : <Check size={14} />}</span>
      <span>{message}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss notification"><X size={14} /></button>
    </div>
  )
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, message: '' }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected application error.' }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="auth-screen">
          <div className="setup-card card">
            <Brand />
            <h1>Something went wrong</h1>
            <p>{this.state.message}</p>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload SocialPulse
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
