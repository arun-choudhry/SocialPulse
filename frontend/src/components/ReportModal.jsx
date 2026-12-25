import React, { useState } from 'react'
import { Flag, X } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { REPORT_REASONS, friendlyError } from '../lib/utils'

export function ReportModal({ target, onClose, onSubmitted }) {
  const [reason, setReason] = useState('spam')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!target) return null

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: {
          targetType: target.type,
          targetId: target.id,
          targetOwnerId: target.ownerId || '',
          reason,
          details: details.trim(),
        },
      })
      onSubmitted?.('Report submitted for moderation review. Thank you for keeping SocialPulse safe.')
      onClose()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form className="modal-dialog card" role="dialog" aria-modal="true" aria-labelledby="report-title" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close"><X size={17} /></button>
        <div className="modal-icon danger"><Flag size={18} /></div>
        <h3 id="report-title">Report {target.type}</h3>
        <p>{target.label ? `You are reporting: ${target.label}` : 'Help us keep SocialPulse respectful and safe.'}</p>

        <label className="field">
          <span>Reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)} required>
            {REPORT_REASONS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Additional details (optional)</span>
          <textarea
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="Share any context that helps our moderation team review this report."
          />
        </label>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-danger" disabled={busy}>
            {busy ? <><span className="btn-spinner" /> Submitting…</> : 'Submit report'}
          </button>
        </div>
      </form>
    </div>
  )
}
