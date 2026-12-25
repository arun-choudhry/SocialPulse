import React, { useEffect, useState } from 'react'
import { Check, LogOut, Plus, UserPlus, X } from 'lucide-react'
import {
  getSavedAccounts, removeSavedAccount, signInWithEmailAndPassword,
  switchToSavedAccount,
} from '../lib/auth'
import { friendlyError } from '../lib/utils'
import { Avatar } from './UI'

export function AccountSwitcherModal({ open, currentUser, onClose, onLogout, onRegister, onFlash }) {
  const [accounts, setAccounts] = useState([])
  const [adding, setAdding] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busyUid, setBusyUid] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) {
      setAdding(false)
      setEmail('')
      setPassword('')
      setError('')
      return
    }
    setAccounts(getSavedAccounts())
  }, [open, currentUser?.uid])

  if (!open) return null

  const handleSwitch = async (account) => {
    if (account.uid === currentUser?.uid) {
      onClose()
      return
    }
    setBusyUid(account.uid)
    setError('')
    try {
      await switchToSavedAccount(account)
      onFlash?.(`Switched to ${account.displayName || account.email}.`)
      onClose()
    } catch (err) {
      setAccounts(getSavedAccounts())
      setError(friendlyError(err) || 'Session expired — please sign in to this account again.')
    } finally {
      setBusyUid('')
    }
  }

  const handleRemove = (event, uid) => {
    event.stopPropagation()
    const next = removeSavedAccount(uid)
    setAccounts(next)
  }

  const handleAddLogin = async (event) => {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      await signInWithEmailAndPassword({}, email.trim().toLowerCase(), password, { rememberMe: true })
      onFlash?.('Account added and switched!')
      onClose()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Switch account" onClick={onClose}>
      <div className="account-sheet card" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grabber" aria-hidden="true" />
        <header className="sheet-header">
          <h3>{adding ? 'Add account' : 'Switch account'}</h3>
          <button type="button" className="icon-btn tiny" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </header>

        {adding ? (
          <form className="stacked-form" onSubmit={handleAddLogin}>
            <label className="field">
              <span>Email address</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="other@example.com"
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Account password"
              />
            </label>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <div className="sheet-actions-row">
              <button type="button" className="btn btn-secondary" onClick={() => { setAdding(false); setError('') }}>Back</button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? <><span className="btn-spinner" /> Signing in…</> : 'Sign in & switch'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="account-list">
              {accounts.map((acc) => {
                const active = acc.uid === currentUser?.uid
                return (
                  <div
                    key={acc.uid}
                    role="button"
                    tabIndex={0}
                    className={`account-row${active ? ' active' : ''}`}
                    onClick={() => handleSwitch(acc)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleSwitch(acc) }}
                  >
                    <Avatar profile={acc} size="small" />
                    <div className="account-row-copy">
                      <strong>{acc.displayName || 'SocialPulse member'}</strong>
                      <small>{acc.email}</small>
                    </div>
                    {busyUid === acc.uid ? (
                      <span className="spinner" style={{ width: 18, height: 18 }} />
                    ) : active ? (
                      <span className="account-check" aria-label="Current account"><Check size={15} strokeWidth={3} /></span>
                    ) : (
                      <button
                        type="button"
                        className="icon-btn tiny"
                        aria-label={`Remove ${acc.email}`}
                        title="Remove saved account"
                        onClick={(e) => handleRemove(e, acc.uid)}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            {error && <div className="alert alert-error" role="alert">{error}</div>}

            <div className="sheet-menu">
              <button type="button" className="sheet-menu-btn" onClick={() => { setAdding(true); setError('') }}>
                <span className="sheet-menu-icon"><Plus size={18} /></span>
                <span>Add existing account</span>
              </button>
              <button type="button" className="sheet-menu-btn" onClick={() => { onClose(); onRegister() }}>
                <span className="sheet-menu-icon"><UserPlus size={18} /></span>
                <span>Create new account</span>
              </button>
              <button type="button" className="sheet-menu-btn danger" onClick={() => { onClose(); onLogout() }}>
                <span className="sheet-menu-icon"><LogOut size={17} /></span>
                <span>Log out current account</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
