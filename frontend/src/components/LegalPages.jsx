import React, { useState } from 'react'
import { ArrowLeft, CheckCircle2, FileText, HelpCircle, Scale, Shield, ShieldCheck } from 'lucide-react'
import { apiRequest } from '../lib/api'
import { friendlyError } from '../lib/utils'
import { Brand } from './UI'

export function LegalLayout({ title, subtitle, eyebrow, icon, onNavigate, children }) {
  return (
    <div className="legal-shell">
      <header className="legal-header">
        <button type="button" className="brand-button" onClick={() => onNavigate('/')} aria-label="SocialPulse Home">
          <Brand />
        </button>
        <nav className="legal-nav" aria-label="Legal and support navigation">
          <button type="button" onClick={() => onNavigate('/privacy')}>Privacy</button>
          <button type="button" onClick={() => onNavigate('/terms')}>Terms</button>
          <button type="button" onClick={() => onNavigate('/guidelines')}>Guidelines</button>
          <button type="button" onClick={() => onNavigate('/support')}>Support</button>
          <button type="button" onClick={() => onNavigate('/grievance')}>Grievance</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('/')}>
            <ArrowLeft size={14} /> Back to app
          </button>
        </nav>
      </header>
      <main className="legal-main">
        <div className="legal-hero">
          <span className="eyebrow">{eyebrow}</span>
          <div className="legal-title-row">
            <span className="legal-icon">{icon}</span>
            <h1>{title}</h1>
          </div>
          <p>{subtitle}</p>
        </div>
        <article className="legal-content card">{children}</article>
        <footer className="legal-footer">
          <span>© {new Date().getFullYear()} SocialPulse · Designed with India’s DPDP Act, 2023 &amp; IT Rules, 2021 in mind</span>
          <span>Effective date: December 25, 2026</span>
        </footer>
      </main>
    </div>
  )
}

export function PrivacyPolicyPage({ onNavigate }) {
  return (
    <LegalLayout
      eyebrow="PRIVACY & DATA PROTECTION"
      title="Privacy Policy"
      subtitle="Clear, plain-language details on what SocialPulse collects, how it is protected, and how you control your data."
      icon={<Shield size={22} />}
      onNavigate={onNavigate}
    >
      <section>
        <h2>1. Information We Collect</h2>
        <p>When you create and use a SocialPulse account, we process:</p>
        <ul>
          <li><strong>Account data:</strong> email address, display name, password hash (PBKDF2-HMAC-SHA256, 600,000 iterations), consent version, and email verification status.</li>
          <li><strong>Profile &amp; social content:</strong> username, bio, headline, location, HTTPS website link, avatar photo, posts, comments, reactions, stories, and saved posts.</li>
          <li><strong>Connections &amp; communications:</strong> friend requests, follow relationships, block lists, direct messages, chat photos, and read receipts.</li>
          <li><strong>Safety &amp; operational logs:</strong> content reports, moderation actions, grievance records, and anonymized audit logs required for security and legal compliance.</li>
        </ul>
      </section>
      <section>
        <h2>2. Purpose &amp; Legal Basis (DPDP Act, 2023)</h2>
        <p>We process your personal data strictly on the basis of your explicit consent and legitimate operational uses: authenticating your session, delivering the social features you choose, enforcing Community Guidelines, preventing fraud/abuse, and complying with applicable Indian laws.</p>
      </section>
      <section>
        <h2>3. Storage &amp; Sub-processors</h2>
        <ul>
          <li><strong>Database:</strong> Turso (libSQL encrypted over HTTPS) stores account, social, moderation, and audit records.</li>
          <li><strong>Media storage:</strong> Cloudinary stores uploaded avatars, post photos/videos, stories, and chat images using server-signed uploads.</li>
          <li><strong>Hosting &amp; API:</strong> Firebase Hosting serves the web application; Spring Boot API runs on container hosting over HTTPS.</li>
        </ul>
      </section>
      <section>
        <h2>4. Your Rights &amp; Data Retention</h2>
        <p>Under the Digital Personal Data Protection Act, 2023 (India), you have the right to:</p>
        <ul>
          <li><strong>Access &amp; export:</strong> Download a JSON copy of your profile and posts anytime from Settings → Export my data.</li>
          <li><strong>Correction:</strong> Edit your display name, bio, photo, and privacy preferences anytime.</li>
          <li><strong>Erasure:</strong> Permanently delete your account and associated personal data from Settings → Delete account (requires password confirmation).</li>
          <li><strong>Grievance redressal:</strong> Submit a complaint directly to our Grievance Officer via the <button type="button" className="text-link" onClick={() => onNavigate('/grievance')}>Grievance page</button>.</li>
        </ul>
        <p>Active stories automatically expire after 24 hours. Expired sessions and reset tokens are purged regularly. Security/moderation audit logs are retained in minimized form for up to 180 days or as required by applicable law.</p>
      </section>
      <section>
        <h2>5. Security Safeguards</h2>
        <p>SocialPulse enforces HTTPS-only transport, server-side authorization checks, strict input and URL validation, per-IP and per-user rate limiting, password hashing with PBKDF2-SHA256, and role-based server-side admin verification.</p>
      </section>
    </LegalLayout>
  )
}

export function TermsPage({ onNavigate }) {
  return (
    <LegalLayout
      eyebrow="TERMS OF SERVICE"
      title="Terms and Conditions"
      subtitle="The rules governing your use of the SocialPulse platform."
      icon={<FileText size={22} />}
      onNavigate={onNavigate}
    >
      <section>
        <h2>1. Eligibility &amp; Accounts</h2>
        <p>You must be at least 13 years old (or the applicable age of digital consent under Indian DPDP Act, 2023 — verifiable parental consent is required for users under 18). You are responsible for keeping your password confidential and for activity under your account.</p>
      </section>
      <section>
        <h2>2. Acceptable Use</h2>
        <p>You agree not to upload or transmit unlawful, defamatory, harassing, hateful, sexually explicit, fraudulent, infringing, or harmful content; attempt unauthorized access to other accounts or platform APIs; scrape data; or circumvent blocks/suspensions.</p>
      </section>
      <section>
        <h2>3. Content Ownership &amp; License</h2>
        <p>You retain ownership of the content you post. By posting on SocialPulse, you grant us a limited, non-exclusive license to host, display, and deliver that content in accordance with your chosen visibility settings (public, friends, or private).</p>
      </section>
      <section>
        <h2>4. Moderation &amp; Enforcement</h2>
        <p>We reserve the right to review reported content, issue warnings, remove violating posts or comments, or suspend/terminate accounts that breach these Terms or our Community Guidelines. Enforcement decisions are logged in our moderation history and may be appealed through the Grievance Officer.</p>
      </section>
      <section>
        <h2>5. Availability &amp; Governing Law</h2>
        <p>SocialPulse is provided on an “as is” basis as we continue evolving the platform. These Terms are governed by the laws of India, with disputes subject to the competent courts in India.</p>
      </section>
    </LegalLayout>
  )
}

export function GuidelinesPage({ onNavigate }) {
  return (
    <LegalLayout
      eyebrow="COMMUNITY SAFETY"
      title="Community Guidelines"
      subtitle="How we keep SocialPulse welcoming, safe, and respectful for everyone."
      icon={<Scale size={22} />}
      onNavigate={onNavigate}
    >
      <section>
        <h2>Core Principles</h2>
        <ul>
          <li><strong>Be respectful:</strong> No harassment, bullying, hate speech, doxxing, or targeted abuse.</li>
          <li><strong>Keep it safe:</strong> Zero tolerance for threats of violence, self-harm encouragement, exploitation, or non-consensual intimate media.</li>
          <li><strong>Be authentic:</strong> Do not impersonate real people, organizations, or SocialPulse staff.</li>
          <li><strong>No spam or scams:</strong> No phishing links, automated flooding, or deceptive promotions.</li>
          <li><strong>Protect privacy:</strong> Never post someone else’s private phone number, address, ID documents, or financial details without permission.</li>
        </ul>
      </section>
      <section>
        <h2>Reporting &amp; Action</h2>
        <p>Use the <strong>Report</strong> option on any post, comment, or user profile to flag violations. Reports are reviewed by our moderation team with logged actions (warning, content removal, or account suspension).</p>
      </section>
    </LegalLayout>
  )
}

export function SupportPage({ onNavigate }) {
  return (
    <LegalLayout
      eyebrow="HELP & SUPPORT"
      title="How can we help?"
      subtitle="Quick answers for common SocialPulse questions and account help."
      icon={<HelpCircle size={22} />}
      onNavigate={onNavigate}
    >
      <section>
        <h2>Frequently Asked Questions</h2>
        <div className="faq-list">
          <div>
            <h3>How do I control who can see my posts or message me?</h3>
            <p>Go to <strong>Settings → Privacy</strong> to switch your profile to Private, choose who can message you, and manage blocked users. You can also set post visibility (Public, Friends, or Private) when creating a post.</p>
          </div>
          <div>
            <h3>How do I download or delete my account?</h3>
            <p>Open <strong>Settings → Data &amp; Account</strong> to export a JSON copy of your data or permanently delete your account after confirming your password.</p>
          </div>
          <div>
            <h3>Why didn’t my password reset email arrive?</h3>
            <p>Outbound SMTP email must be configured on the server before automated emails are delivered. If you’re locked out during beta, please submit a request via the Grievance &amp; Support form below.</p>
          </div>
          <div>
            <h3>How do I report harmful content?</h3>
            <p>Click the menu icon (<code>⋯</code>) on any post or profile and select <strong>Report</strong>, or file a formal complaint via the Grievance Officer form.</p>
          </div>
        </div>
      </section>
      <section>
        <h2>Need formal assistance?</h2>
        <p>Under India’s Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021, you can contact our Grievance Officer directly.</p>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('/grievance')}>
          Contact Grievance Officer
        </button>
      </section>
    </LegalLayout>
  )
}

export function GrievancePage({ onNavigate }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [category, setCategory] = useState('content_removal')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reference, setReference] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await apiRequest('/api/grievances', {
        method: 'POST',
        body: { name: name.trim(), email: email.trim(), category, message: message.trim() },
      })
      setReference(res.referenceId || 'LOGGED')
      setName(''); setEmail(''); setMessage('')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <LegalLayout
      eyebrow="IT RULES, 2021 COMPLIANCE"
      title="Grievance Redressal"
      subtitle="Submit a formal privacy, safety, content removal, or account suspension grievance. Acknowledgements are issued within 24 hours; resolution target is 15 days."
      icon={<ShieldCheck size={22} />}
      onNavigate={onNavigate}
    >
      <section>
        <h2>Grievance Officer Contact</h2>
        <p><strong>Role:</strong> SocialPulse Grievance Officer (India)<br />
          <strong>SLA:</strong> Acknowledgement within 24 hours · Resolution within 15 days (24 hours for urgent safety/impersonation complaints)<br />
          <strong>Configure before launch:</strong> Publish the designated officer’s real name, postal address, and official email in production.</p>
      </section>

      {reference ? (
        <div className="alert alert-success grievance-success">
          <CheckCircle2 size={20} />
          <div>
            <strong>Grievance submitted — Reference: {reference}</strong>
            <p>Please save this tracking ID. Our moderation &amp; compliance team will review your complaint and follow up at your email address.</p>
          </div>
        </div>
      ) : (
        <form className="stacked-form" onSubmit={submit}>
          <div className="form-grid-2">
            <label className="field">
              <span>Full name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={100} placeholder="Your full name" />
            </label>
            <label className="field">
              <span>Contact email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} placeholder="you@example.com" />
            </label>
          </div>
          <label className="field">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="content_removal">Content removal / unlawful content</option>
              <option value="privacy_data">Privacy or personal data request</option>
              <option value="account_suspension">Account suspension appeal</option>
              <option value="impersonation">Impersonation</option>
              <option value="safety">User safety concern</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="field">
            <span>Describe your grievance</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={10} maxLength={2000} rows={5} placeholder="Include relevant URLs, post IDs, or usernames so we can act promptly." />
          </label>
          {error && <div className="alert alert-error" role="alert">{error}</div>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? <><span className="btn-spinner" /> Submitting…</> : 'Submit formal grievance'}
          </button>
        </form>
      )}
    </LegalLayout>
  )
}
