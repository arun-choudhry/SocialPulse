import React, { useCallback, useEffect, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, Ban, BarChart3, CheckCircle2,
  ClipboardList, FileText, Flag, LayoutDashboard, LockKeyhole, LogOut, MessageSquare,
  RotateCcw, ScrollText, Search, ShieldCheck, Trash2, Users,
} from 'lucide-react'
import { apiRequest } from '../lib/api'
import { signInWithEmailAndPassword, signOut } from '../lib/auth'
import { dateLabel, friendlyError, safeHttpsMediaUrl } from '../lib/utils'
import { Brand, ConfirmModal } from './UI'

const ADMIN_NAV = [
  { key: 'dashboard', path: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'users', path: '/admin/users', label: 'Users', icon: Users },
  { key: 'posts', path: '/admin/posts', label: 'Posts', icon: FileText },
  { key: 'comments', path: '/admin/comments', label: 'Comments', icon: MessageSquare },
  { key: 'reports', path: '/admin/reports', label: 'Reports', icon: Flag },
  { key: 'moderation', path: '/admin/moderation', label: 'Moderation', icon: ShieldCheck },
  { key: 'analytics', path: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { key: 'audit-logs', path: '/admin/audit-logs', label: 'Audit Logs', icon: ScrollText },
]

export function AdminConsole({ pathname, user, onNavigate, onFlash }) {
  const section = pathname.split('/')[2] || 'dashboard'
  const [access, setAccess] = useState({ checking: Boolean(user), allowed: false })

  useEffect(() => {
    if (!user) { setAccess({ checking: false, allowed: false }); return undefined }
    let active = true
    setAccess({ checking: true, allowed: false })
    apiRequest('/api/admin/access')
      .then((res) => { if (active) setAccess({ checking: false, allowed: Boolean(res.allowed) }) })
      .catch(() => { if (active) setAccess({ checking: false, allowed: false }) })
    return () => { active = false }
  }, [user])

  if (section === 'login' || !user) {
    return (
      <AdminLogin
        user={user}
        allowed={access.allowed}
        onNavigate={onNavigate}
        onSuccess={() => onNavigate('/admin/dashboard')}
      />
    )
  }

  if (access.checking) {
    return (
      <div className="auth-screen">
        <div className="auth-loading card">
          <Brand />
          <span className="spinner" />
          <p>Verifying administrator permissions…</p>
        </div>
      </div>
    )
  }

  if (!access.allowed) {
    return (
      <div className="auth-screen">
        <div className="setup-card card">
          <Brand />
          <div className="modal-icon danger"><LockKeyhole size={20} /></div>
          <h1>Admin access denied</h1>
          <p>Your account (<strong>{user.email}</strong>) is not on the server-side administrator allowlist (`SOCIALPULSE_ADMIN_EMAILS`). Client-side fields cannot grant admin access.</p>
          <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="btn btn-primary" onClick={() => onNavigate('/')}>Back to SocialPulse</button>
            <button type="button" className="btn btn-secondary" onClick={() => signOut()}>Sign out</button>
          </div>
        </div>
      </div>
    )
  }

  const activeKey = ADMIN_NAV.some((item) => item.key === section) ? section : 'dashboard'

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-sidebar-top">
          <button type="button" className="brand-button" onClick={() => onNavigate('/admin/dashboard')}>
            <Brand />
          </button>
          <span className="admin-badge"><ShieldCheck size={13} /> Admin Console</span>
        </div>
        <nav className="admin-nav" aria-label="Admin navigation">
          {ADMIN_NAV.map(({ key, path, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={`admin-nav-item${activeKey === key ? ' active' : ''}`}
              onClick={() => onNavigate(path)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <button type="button" className="admin-nav-item" onClick={() => onNavigate('/')}>
            <ArrowLeft size={16} /><span>Back to app</span>
          </button>
          <button type="button" className="admin-nav-item" onClick={() => signOut().then(() => onNavigate('/admin/login'))}>
            <LogOut size={16} /><span>Sign out</span>
          </button>
          <div className="admin-user-pill">
            <strong>{user.displayName || 'Admin'}</strong>
            <small>{user.email}</small>
          </div>
        </div>
      </aside>

      <main className="admin-main">
        {activeKey === 'dashboard' && <AdminDashboardView onNavigate={onNavigate} />}
        {activeKey === 'users' && <AdminUsersView onFlash={onFlash} currentUid={user.uid} />}
        {activeKey === 'posts' && <AdminPostsView onFlash={onFlash} />}
        {activeKey === 'comments' && <AdminCommentsView onFlash={onFlash} />}
        {activeKey === 'reports' && <AdminReportsView onFlash={onFlash} />}
        {activeKey === 'moderation' && <AdminModerationView />}
        {activeKey === 'analytics' && <AdminAnalyticsView />}
        {activeKey === 'audit-logs' && <AdminAuditLogsView />}
      </main>
    </div>
  )
}

function AdminLogin({ user, allowed, onNavigate, onSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (user && allowed) onSuccess()
  }, [user, allowed, onSuccess])

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      await signInWithEmailAndPassword({}, email.trim().toLowerCase(), password, { rememberMe: false })
      const access = await apiRequest('/api/admin/access')
      if (!access.allowed) {
        await signOut()
        setError('This account is not authorized for the SocialPulse Admin Console.')
        return
      }
      onSuccess()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-screen">
      <form className="admin-login-card card" onSubmit={submit}>
        <Brand />
        <span className="eyebrow">RESTRICTED OPERATIONS</span>
        <h1>Admin sign in</h1>
        <p>Authorized administrators only. Access is enforced strictly by the server-side allowlist.</p>
        <label className="field">
          <span>Admin email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@socialpulse.in" autoComplete="email" />
        </label>
        <label className="field">
          <span>Password</span>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" autoComplete="current-password" />
        </label>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? <><span className="btn-spinner" /> Verifying…</> : <>Sign in to Console <ArrowRight size={15} /></>}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => onNavigate('/')}>
          <ArrowLeft size={14} /> Return to SocialPulse
        </button>
      </form>
    </div>
  )
}

function AdminDashboardView({ onNavigate }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest('/api/admin/dashboard')
      .then(setData)
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setLoading(false))
  }, [])

  const stats = data?.stats || {}
  const cards = [
    { label: 'Total users', value: stats.users, icon: Users, tone: 'purple' },
    { label: 'Active (24h)', value: stats.activeUsers, icon: Activity, tone: 'green' },
    { label: 'New (7 days)', value: stats.newUsers7d, icon: CheckCircle2, tone: 'blue' },
    { label: 'Suspended', value: stats.suspendedUsers, icon: Ban, tone: 'red' },
    { label: 'Posts', value: stats.posts, icon: FileText, tone: 'purple' },
    { label: 'Comments', value: stats.comments, icon: MessageSquare, tone: 'blue' },
    { label: 'Open reports', value: stats.openReports, icon: Flag, tone: 'amber' },
    { label: 'Open grievances', value: stats.openGrievances, icon: ClipboardList, tone: 'red' },
  ]

  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div>
          <span className="eyebrow">OPERATIONS OVERVIEW</span>
          <h1>Dashboard</h1>
          <p>Live community metrics, moderation queue, and recent platform activity.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('/admin/reports')}>
          <Flag size={15} /> Review reports ({stats.openReports || 0})
        </button>
      </header>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="admin-kpi-grid">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <article className="admin-kpi-card card" key={label}>
            <span className={`kpi-icon tone-${tone}`}><Icon size={18} /></span>
            <div>
              <small>{label}</small>
              <strong>{loading ? '—' : Number(value || 0).toLocaleString()}</strong>
            </div>
          </article>
        ))}
      </div>
      <div className="admin-grid-2">
        <section className="card admin-panel">
          <header>
            <h2>Newest members</h2>
            <button type="button" className="text-link" onClick={() => onNavigate('/admin/users')}>View all</button>
          </header>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Joined</th></tr></thead>
              <tbody>
                {(data?.users || []).map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.displayName || 'Member'}</strong></td>
                    <td>{u.email}</td>
                    <td><span className={`status-pill ${u.suspended ? 'danger' : 'success'}`}>{u.suspended ? 'Suspended' : 'Active'}</span></td>
                    <td>{dateLabel(u.createdAt)}</td>
                  </tr>
                ))}
                {!loading && !(data?.users?.length) && <tr><td colSpan={4} className="table-empty">No accounts found.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card admin-panel">
          <header>
            <h2>Recent posts</h2>
            <button type="button" className="text-link" onClick={() => onNavigate('/admin/posts')}>Manage posts</button>
          </header>
          <div className="admin-feed-list">
            {(data?.posts || []).map((p) => (
              <article className="admin-feed-item" key={p.id}>
                <div>
                  <strong>{p.authorName || p.authorEmail || 'Member'}</strong>
                  <time>{dateLabel(p.createdAt)}</time>
                </div>
                <p>{p.body || '(Media post)'}</p>
              </article>
            ))}
            {!loading && !(data?.posts?.length) && <p className="table-empty">No posts yet.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}

function AdminUsersView({ onFlash, currentUid }) {
  const [users, setUsers] = useState([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(null)

  const load = useCallback(() => {
    setLoading(true); setError('')
    apiRequest(`/api/admin/users?search=${encodeURIComponent(search.trim())}&status=${encodeURIComponent(statusFilter)}`)
      .then((res) => setUsers(res.users || []))
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setLoading(false))
  }, [search, statusFilter])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  const executeAction = async () => {
    if (!confirm) return
    try {
      await apiRequest(`/api/admin/users/${confirm.user.id}/${confirm.action}`, {
        method: 'POST',
        body: { reason: confirm.reason || 'Admin action' },
      })
      onFlash?.(`User ${confirm.action === 'suspend' ? 'suspended' : confirm.action === 'restore' ? 'restored' : 'warned'}.`)
      setConfirm(null)
      load()
    } catch (err) {
      onFlash?.(friendlyError(err), 'error')
    }
  }

  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div>
          <span className="eyebrow">ACCOUNT MANAGEMENT</span>
          <h1>Users</h1>
          <p>Search members, issue warnings, suspend abusive accounts, or restore access.</p>
        </div>
      </header>
      <div className="admin-toolbar card">
        <label className="search-input">
          <Search size={16} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or email…" />
        </label>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      <div className="card admin-panel">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Member</th><th>Posts</th><th>Warnings</th><th>Status</th><th>Joined</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.displayName || 'Member'}</strong><small className="cell-sub">{u.email}</small></td>
                  <td>{u.postCount ?? 0}</td>
                  <td>{u.warningCount ?? 0}</td>
                  <td><span className={`status-pill ${u.suspended ? 'danger' : 'success'}`}>{u.suspended ? 'Suspended' : 'Active'}</span></td>
                  <td>{dateLabel(u.createdAt)}</td>
                  <td>
                    <div className="table-actions">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirm({ user: u, action: 'warn', reason: 'Please follow Community Guidelines.' })}>
                        <AlertTriangle size={13} /> Warn
                      </button>
                      {u.suspended ? (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => setConfirm({ user: u, action: 'restore', reason: 'Access restored' })}>
                          <RotateCcw size={13} /> Restore
                        </button>
                      ) : (
                        <button type="button" className="btn btn-danger btn-sm" disabled={u.id === currentUid} onClick={() => setConfirm({ user: u, action: 'suspend', reason: 'Violation of Community Guidelines' })}>
                          <Ban size={13} /> Suspend
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && !users.length && <tr><td colSpan={6} className="table-empty">No matching users.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <ConfirmModal
        open={Boolean(confirm)}
        title={confirm ? `${confirm.action === 'suspend' ? 'Suspend' : confirm.action === 'restore' ? 'Restore' : 'Warn'} ${confirm.user.displayName || confirm.user.email}?` : ''}
        message={confirm?.action === 'suspend' ? 'This immediately revokes all active sessions and prevents login.' : 'This action will be recorded in the immutable moderation log.'}
        confirmLabel={confirm ? confirm.action.charAt(0).toUpperCase() + confirm.action.slice(1) : 'Confirm'}
        danger={confirm?.action === 'suspend'}
        onCancel={() => setConfirm(null)}
        onConfirm={executeAction}
      />
    </div>
  )
}

function AdminPostsView({ onFlash }) {
  const [posts, setPosts] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(null)

  const load = useCallback(() => {
    setLoading(true)
    apiRequest(`/api/admin/posts?search=${encodeURIComponent(search.trim())}`)
      .then((res) => setPosts(res.posts || []))
      .catch((err) => onFlash?.(friendlyError(err), 'error'))
      .finally(() => setLoading(false))
  }, [search, onFlash])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  const remove = async () => {
    if (!confirmDelete) return
    try {
      await apiRequest(`/api/admin/posts/${confirmDelete.id}?reason=${encodeURIComponent('Removed by moderation')}`, { method: 'DELETE' })
      onFlash?.('Post removed and author notified.')
      setConfirmDelete(null)
      load()
    } catch (err) {
      onFlash?.(friendlyError(err), 'error')
    }
  }

  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div><span className="eyebrow">CONTENT MODERATION</span><h1>Posts</h1><p>Review and remove posts violating Community Guidelines.</p></div>
      </header>
      <div className="admin-toolbar card">
        <label className="search-input"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search post text or author…" /></label>
      </div>
      <div className="card admin-panel">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Author</th><th>Content</th><th>Media</th><th>Visibility</th><th>Created</th><th>Action</th></tr></thead>
            <tbody>
              {posts.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.authorName || 'Member'}</strong><small className="cell-sub">{p.authorEmail}</small></td>
                  <td className="cell-body">{p.body || '—'}</td>
                  <td>{p.mediaUrl && safeHttpsMediaUrl(p.mediaUrl) ? <a className="text-link" href={safeHttpsMediaUrl(p.mediaUrl)} target="_blank" rel="noreferrer">{p.mediaType || 'Media'}</a> : '—'}</td>
                  <td><span className="status-pill neutral">{p.visibility || 'public'}</span></td>
                  <td>{dateLabel(p.createdAt)}</td>
                  <td>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(p)}>
                      <Trash2 size={13} /> Remove
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && !posts.length && <tr><td colSpan={6} className="table-empty">No posts found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Remove this post?"
        message="This deletes the post and all associated comments/reactions, notifies the author, and logs the action."
        confirmLabel="Remove post"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={remove}
      />
    </div>
  )
}

function AdminCommentsView({ onFlash }) {
  const [comments, setComments] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(() => {
    setLoading(true)
    apiRequest(`/api/admin/comments?search=${encodeURIComponent(search.trim())}`)
      .then((res) => setComments(res.comments || []))
      .catch((err) => onFlash?.(friendlyError(err), 'error'))
      .finally(() => setLoading(false))
  }, [search, onFlash])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  const remove = async (comment) => {
    try {
      await apiRequest(`/api/admin/comments/${comment.postId}/${comment.id}?reason=${encodeURIComponent('Removed by moderation')}`, { method: 'DELETE' })
      onFlash?.('Comment removed.')
      load()
    } catch (err) {
      onFlash?.(friendlyError(err), 'error')
    }
  }

  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div><span className="eyebrow">CONTENT MODERATION</span><h1>Comments</h1><p>Inspect and remove inappropriate comments across posts.</p></div>
      </header>
      <div className="admin-toolbar card">
        <label className="search-input"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search comment text…" /></label>
      </div>
      <div className="card admin-panel">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Author</th><th>Comment</th><th>Post ID</th><th>Created</th><th>Action</th></tr></thead>
            <tbody>
              {comments.map((c) => (
                <tr key={`${c.postId}-${c.id}`}>
                  <td><strong>{c.authorName || 'Member'}</strong><small className="cell-sub">{c.authorEmail}</small></td>
                  <td className="cell-body">{c.body}</td>
                  <td><code>{String(c.postId).slice(0, 8)}</code></td>
                  <td>{dateLabel(c.createdAt)}</td>
                  <td><button type="button" className="btn btn-danger btn-sm" onClick={() => remove(c)}><Trash2 size={13} /> Remove</button></td>
                </tr>
              ))}
              {!loading && !comments.length && <tr><td colSpan={5} className="table-empty">No comments found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function AdminReportsView({ onFlash }) {
  const [reports, setReports] = useState([])
  const [grievances, setGrievances] = useState([])
  const [statusFilter, setStatusFilter] = useState('open')
  const [tab, setTab] = useState('reports')

  const load = useCallback(() => {
    apiRequest(`/api/admin/reports?status=${encodeURIComponent(statusFilter)}`)
      .then((res) => setReports(res.reports || []))
      .catch((err) => onFlash?.(friendlyError(err), 'error'))
    apiRequest('/api/admin/grievances')
      .then((res) => setGrievances(res.grievances || []))
      .catch(() => {})
  }, [statusFilter, onFlash])

  useEffect(() => { load() }, [load])

  const updateReport = async (id, status) => {
    try {
      await apiRequest(`/api/admin/reports/${id}`, {
        method: 'PATCH',
        body: { status, resolutionNote: status === 'resolved' ? 'Action taken by admin.' : 'Reviewed — no violation found.' },
      })
      onFlash?.(`Report marked ${status}.`)
      load()
    } catch (err) {
      onFlash?.(friendlyError(err), 'error')
    }
  }

  const updateGrievance = async (id, status) => {
    try {
      await apiRequest(`/api/admin/grievances/${id}`, { method: 'PATCH', body: { status, resolutionNote: 'Resolved by Grievance Officer.' } })
      onFlash?.('Grievance updated.')
      load()
    } catch (err) {
      onFlash?.(friendlyError(err), 'error')
    }
  }

  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div><span className="eyebrow">TRUST & SAFETY</span><h1>Reports &amp; Grievances</h1><p>Review flagged users, posts, comments, and formal IT Rules, 2021 grievances.</p></div>
      </header>
      <div className="tabs-bar">
        <button type="button" className={tab === 'reports' ? 'active' : ''} onClick={() => setTab('reports')}>Reports ({reports.length})</button>
        <button type="button" className={tab === 'grievances' ? 'active' : ''} onClick={() => setTab('grievances')}>Grievances ({grievances.length})</button>
      </div>

      {tab === 'reports' ? (
        <>
          <div className="admin-toolbar card">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="open">Open</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
              <option value="">All</option>
            </select>
          </div>
          <div className="card admin-panel">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Target</th><th>Reason</th><th>Reporter</th><th>Status</th><th>Reported</th><th>Actions</th></tr></thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <td><span className="status-pill neutral">{r.targetType}</span> <small className="cell-sub">{String(r.targetId).slice(0, 12)}</small></td>
                      <td><strong>{r.reason}</strong><small className="cell-sub">{r.details || 'No details'}</small></td>
                      <td>{r.reporterName || r.reporterEmail || 'User'}</td>
                      <td><span className={`status-pill ${r.status === 'open' ? 'amber' : r.status === 'resolved' ? 'success' : 'neutral'}`}>{r.status}</span></td>
                      <td>{dateLabel(r.createdAt)}</td>
                      <td>
                        <div className="table-actions">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => updateReport(r.id, 'resolved')}>Resolve</button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateReport(r.id, 'dismissed')}>Dismiss</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!reports.length && <tr><td colSpan={6} className="table-empty">Queue is clear — no reports in this filter.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="card admin-panel">
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Ref ID</th><th>From</th><th>Category</th><th>Message</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {grievances.map((g) => (
                  <tr key={g.id}>
                    <td><code>{g.id}</code></td>
                    <td><strong>{g.name}</strong><small className="cell-sub">{g.email}</small></td>
                    <td>{g.category}</td>
                    <td className="cell-body">{g.message}</td>
                    <td><span className={`status-pill ${g.status === 'open' ? 'amber' : 'success'}`}>{g.status}</span></td>
                    <td>{g.status === 'open' && <button type="button" className="btn btn-primary btn-sm" onClick={() => updateGrievance(g.id, 'resolved')}>Mark resolved</button>}</td>
                  </tr>
                ))}
                {!grievances.length && <tr><td colSpan={6} className="table-empty">No grievances submitted yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

function AdminModerationView() {
  const [actions, setActions] = useState([])
  useEffect(() => {
    apiRequest('/api/admin/moderation').then((res) => setActions(res.actions || [])).catch(() => {})
  }, [])
  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div><span className="eyebrow">ENFORCEMENT HISTORY</span><h1>Moderation Log</h1><p>Chronological record of all warnings, suspensions, restorations, and content removals.</p></div>
      </header>
      <div className="card admin-panel">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Action</th><th>Target</th><th>Reason</th><th>Admin</th><th>When</th></tr></thead>
            <tbody>
              {actions.map((a) => (
                <tr key={a.id}>
                  <td><span className="status-pill neutral">{a.action}</span></td>
                  <td>{a.target_type} <code>{String(a.target_id).slice(0, 12)}</code></td>
                  <td className="cell-body">{a.reason || '—'}</td>
                  <td>{a.admin_email}</td>
                  <td>{dateLabel(a.created_at)}</td>
                </tr>
              ))}
              {!actions.length && <tr><td colSpan={5} className="table-empty">No moderation actions recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function AdminAnalyticsView() {
  const [analytics, setAnalytics] = useState(null)
  useEffect(() => {
    apiRequest('/api/admin/analytics').then(setAnalytics).catch(() => {})
  }, [])
  const daily = analytics?.daily || []
  const maxVal = Math.max(1, ...daily.map((d) => Math.max(d.users || 0, d.posts || 0)))
  const reasons = analytics?.reportsByReason || []

  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div><span className="eyebrow">GROWTH & SAFETY TRENDS</span><h1>Analytics</h1><p>14-day registrations, posts created, and safety report distribution.</p></div>
      </header>
      <div className="card admin-panel">
        <header><h2>14-Day Activity</h2><div className="chart-legend"><span className="dot-purple">Users</span><span className="dot-teal">Posts</span></div></header>
        <div className="bar-chart" role="img" aria-label="14-day users and posts bar chart">
          {daily.map((d) => (
            <div className="bar-group" key={d.date} title={`${d.date}: ${d.users} users, ${d.posts} posts`}>
              <div className="bars">
                <i className="bar bar-purple" style={{ height: `${Math.max(4, Math.round(((d.users || 0) / maxVal) * 100))}%` }} />
                <i className="bar bar-teal" style={{ height: `${Math.max(4, Math.round(((d.posts || 0) / maxVal) * 100))}%` }} />
              </div>
              <small>{d.date.slice(5)}</small>
            </div>
          ))}
        </div>
      </div>
      <div className="card admin-panel" style={{ marginTop: 16 }}>
        <header><h2>Reports by reason</h2></header>
        {reasons.length ? (
          <div className="reason-bars">
            {reasons.map((r) => (
              <div key={r.reason} className="reason-row">
                <span>{r.reason}</span>
                <strong>{r.total}</strong>
              </div>
            ))}
          </div>
        ) : (
          <p className="table-empty">No report data yet.</p>
        )}
      </div>
    </div>
  )
}

function AdminAuditLogsView() {
  const [logs, setLogs] = useState([])
  useEffect(() => {
    apiRequest('/api/admin/audit-logs').then((res) => setLogs(res.logs || [])).catch(() => {})
  }, [])
  return (
    <div className="admin-view">
      <header className="admin-view-header">
        <div><span className="eyebrow">SECURITY & COMPLIANCE</span><h1>Audit Logs</h1><p>Immutable security trail of authentication, privacy consent, reporting, and admin events.</p></div>
      </header>
      <div className="card admin-panel">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Event</th><th>Actor</th><th>Target</th><th>Metadata</th><th>Time</th></tr></thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td><code>{l.action}</code></td>
                  <td>{l.actor_email || l.actor_id || 'System'}</td>
                  <td>{l.target_type || '—'} {l.target_id ? <code>{String(l.target_id).slice(0, 8)}</code> : ''}</td>
                  <td className="cell-body"><code>{l.metadata || '{}'}</code></td>
                  <td>{dateLabel(l.created_at)}</td>
                </tr>
              ))}
              {!logs.length && <tr><td colSpan={5} className="table-empty">No audit log events yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
