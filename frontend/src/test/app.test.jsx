import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { isStrongPassword, safeHttpsMediaUrl, safeWebsiteValue } from '../lib/utils'
import { LandingPage, AuthPage } from '../pages/LandingAuth'
import { ConfirmModal } from '../components/UI'
import { PrivacyPolicyPage, GrievancePage } from '../components/LegalPages'
import { ReportModal } from '../components/ReportModal'
import { PullToRefresh } from '../components/PullToRefresh'

describe('Security & Validation Utilities', () => {
  it('enforces strong passwords', () => {
    expect(isStrongPassword('weak')).toBe(false)
    expect(isStrongPassword('NoDigitsHere!')).toBe(false)
    expect(isStrongPassword('nosymbols1234A')).toBe(false)
    expect(isStrongPassword('StrongPass#2026')).toBe(true)
  })

  it('allows only safe HTTPS website and media URLs', () => {
    expect(safeWebsiteValue('javascript:alert(1)')).toBeNull()
    expect(safeWebsiteValue('http://insecure.example.com')).toBeNull()
    expect(safeWebsiteValue('https://user:pass@evil.com')).toBeNull()
    expect(safeWebsiteValue('https://mysocialpulse.web.app')).toBe('https://mysocialpulse.web.app/')
    expect(safeHttpsMediaUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
    expect(safeHttpsMediaUrl('https://res.cloudinary.com/demo/image/upload/a.jpg')).toContain('res.cloudinary.com')
  })
})

describe('Landing & Legal Pages', () => {
  it('renders the landing page with primary CTAs and legal links', () => {
    const onNavigate = vi.fn()
    render(<LandingPage onNavigate={onNavigate} />)
    expect(screen.getByText(/Your people,/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Join SocialPulse free/i }))
    expect(onNavigate).toHaveBeenCalledWith('/register')
    fireEvent.click(screen.getByRole('button', { name: /Privacy Policy/i }))
    expect(onNavigate).toHaveBeenCalledWith('/privacy')
  })

  it('renders DPDP Act Privacy Policy and Grievance Officer page', () => {
    render(<PrivacyPolicyPage onNavigate={vi.fn()} />)
    expect(screen.getByRole('heading', { name: /DPDP Act, 2023/i })).toBeInTheDocument()

    render(<GrievancePage onNavigate={vi.fn()} />)
    expect(screen.getByRole('heading', { name: /Grievance Redressal/i })).toBeInTheDocument()
  })
})

describe('Authentication & Modals', () => {
  it('renders registration consent checkbox and password strength meter', () => {
    render(<AuthPage mode="register" onNavigate={vi.fn()} />)
    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/I agree to the/i)).toBeInTheDocument()
    const pwd = screen.getByPlaceholderText(/At least 10 characters/i)
    fireEvent.change(pwd, { target: { value: 'StrongPass#2026' } })
    expect(screen.getByLabelText(/Password strength 4 of 4/i)).toBeInTheDocument()
  })

  it('handles ConfirmModal confirm and cancel actions', () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(
      <ConfirmModal
        open
        title="Delete post?"
        message="This cannot be undone."
        confirmLabel="Delete"
        danger
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('renders ReportModal with reason categories', () => {
    render(<ReportModal target={{ type: 'post', id: 'p1', label: 'Test post' }} onClose={vi.fn()} />)
    expect(screen.getByText(/Report post/i)).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(screen.getByText(/Harassment or bullying/i)).toBeInTheDocument()
  })

  it('triggers socialpulse:ptr-refresh when swiping down at top of page', () => {
    let fired = 0
    const handler = (event) => {
      fired += 1
      event.preventDefault()
      event.detail.done()
    }
    window.addEventListener('socialpulse:ptr-refresh', handler)
    const { container } = render(<PullToRefresh />)

    fireEvent.touchStart(document.body, { touches: [{ clientX: 120, clientY: 100 }] })
    fireEvent.touchMove(document.body, { touches: [{ clientX: 120, clientY: 200 }] })
    expect(container.querySelector('.ptr-indicator')).toHaveClass('is-visible', 'is-ready')

    fireEvent.touchEnd(document.body)
    expect(fired).toBe(1)
    expect(container.querySelector('.ptr-indicator')).toHaveClass('is-refreshing')
    window.removeEventListener('socialpulse:ptr-refresh', handler)
  })
})
