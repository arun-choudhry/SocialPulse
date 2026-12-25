export const FEED_PAGE_SIZE = 20
export const COMMENT_PAGE_SIZE = 15

export const reactionOptions = [
  { name: 'Like', emoji: '👍' },
  { name: 'Love', emoji: '❤️' },
  { name: 'Care', emoji: '🥰' },
  { name: 'Haha', emoji: '😂' },
  { name: 'Wow', emoji: '😮' },
  { name: 'Celebrate', emoji: '🎉' },
]

export const REPORT_REASONS = [
  { value: 'spam', label: 'Spam or misleading' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'hate_speech', label: 'Hate speech or slurs' },
  { value: 'nudity', label: 'Nudity or sexual content' },
  { value: 'misinformation', label: 'False information' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'violence', label: 'Violence or dangerous content' },
  { value: 'self_harm', label: 'Self-harm or suicide' },
  { value: 'other', label: 'Other safety concern' },
]

export const emojiFor = (name) => reactionOptions.find((r) => r.name === name)?.emoji || '👍'
export const nameOf = (profile) => profile?.displayName || profile?.email?.split('@')[0] || 'SocialPulse member'
export const initialsOf = (profile) =>
  nameOf(profile)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'SP'

export const timestampDate = (value) => {
  if (!value) return null
  if (typeof value?.toDate === 'function') return value.toDate()
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export const dateLabel = (value) => {
  const date = timestampDate(value)
  if (!date) return 'just now'
  const delta = Math.max(0, Date.now() - date.getTime())
  if (delta < 60_000) return 'just now'
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`
  if (delta < 7 * 86_400_000) return `${Math.floor(delta / 86_400_000)}d ago`
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })
}

export const friendlyError = (error) => {
  const messages = {
    'auth/invalid-credential': 'That email and password combination was not recognized.',
    'auth/email-already-in-use': 'An account already uses this email. Sign in instead.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/weak-password': 'Use 10–128 characters with uppercase, lowercase, a number, and a symbol.',
    'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
    'permission-denied': error?.message || 'You do not have permission to do that.',
  }
  return messages[error?.code] || error?.message || 'Something went wrong. Please try again.'
}

export const pairId = (first, second) => [first, second].sort().join('__')

export const shapeProfile = (id, data = {}) => ({
  id,
  ...data,
  headline: data.headline || '',
  location: data.location || '',
  website: data.website || '',
  bio: data.bio || '',
  statusText: data.statusText || '',
  isPrivate: Boolean(data.isPrivate),
  messagePrivacy: data.messagePrivacy || 'friends',
  showActivity: data.showActivity !== false,
  usernameKey: data.usernameKey || data.username?.toLowerCase() || '',
  displayNameKey: data.displayNameKey || data.displayName?.toLowerCase() || '',
})

export const asProfile = (snapshot) => (snapshot?.exists?.() ? shapeProfile(snapshot.id, snapshot.data()) : null)
export const normalizeDisplayName = (value) => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim()
export const isStrongPassword = (value) =>
  typeof value === 'string' &&
  value.length >= 10 &&
  value.length <= 128 &&
  /[a-z]/.test(value) &&
  /[A-Z]/.test(value) &&
  /\d/.test(value) &&
  /[^A-Za-z0-9]/.test(value)

export const safeWebsiteValue = (value) => {
  const trimmed = String(value || '').trim()
  if (!trimmed) return ''
  if (trimmed.length > 200) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password ? parsed.toString() : null
  } catch {
    return null
  }
}

export const safeHttpsMediaUrl = (value) => {
  try {
    const parsed = new URL(String(value || '').trim())
    return parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password && parsed.href.length <= 2048
      ? parsed.href
      : null
  } catch {
    return null
  }
}

export const mediaKindForFile = (file) =>
  file?.type === 'image/gif' ? 'gif' : file?.type?.startsWith('video/') ? 'video' : 'image'

export const videoDurationOf = (file) =>
  new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(video.duration) ? video.duration : null)
    }
    video.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(null)
    }
    video.src = url
  })
