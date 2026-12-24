import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowDown, ArrowRight, Bell, Bookmark, Check, ChevronDown, ChevronRight,
  Camera, CircleHelp, Film, Home, Image, Info, LockKeyhole, LogOut, MessageCircle, Mic, MicOff,
  MoreHorizontal, Phone, PhoneOff, Plus, Search, Send, Settings, ShieldCheck,
  Smile, Sparkles, ThumbsUp, UserPlus, UserRound, Users, Video, VideoOff, X,
} from 'lucide-react'
import { auth, apiConfigured, createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from './lib/auth'
import { db, addDoc, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, onSnapshot, Timestamp, endAt, getCountFromServer, orderBy, query, serverTimestamp, setDoc, startAfter, startAt, updateDoc, where } from './lib/documentDb'
import { uploadCloudinaryFile } from './lib/cloudinary'
import { apiRequest } from './lib/api'

const FEED_PAGE_SIZE = 20
const COMMENT_PAGE_SIZE = 15
const reactionOptions = [
  { name: 'Like', emoji: '👍' }, { name: 'Love', emoji: '❤️' }, { name: 'Care', emoji: '🥰' },
  { name: 'Haha', emoji: '😂' }, { name: 'Wow', emoji: '😮' }, { name: 'Celebrate', emoji: '🎉' },
]
const emojiFor = (name) => reactionOptions.find((reaction) => reaction.name === name)?.emoji || '👍'
const nameOf = (profile) => profile?.displayName || profile?.email?.split('@')[0] || 'SocialPulse member'
const initialsOf = (profile) => nameOf(profile).split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
const timestampDate = (value) => value?.toDate ? value.toDate() : value ? new Date(value) : null
const dateLabel = (value) => {
  const date = timestampDate(value)
  if (!date) return 'just now'
  const delta = Math.max(0, Date.now() - date.getTime())
  if (delta < 60_000) return 'just now'
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)}m ago`
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)}h ago`
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}
const friendlyError = (error) => {
  const messages = {
    'auth/invalid-credential': 'That email and password combination was not recognized.',
    'auth/email-already-in-use': 'An account already uses this email. Sign in instead.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/weak-password': 'Choose a password with at least 10 characters, including upper and lowercase letters, a number, and a symbol.',
    'auth/too-many-requests': 'Too many attempts. Wait a little and try again.',
    'permission-denied': 'You do not have permission to do that.',
  }
  return messages[error?.code] || error?.message || 'Something went wrong. Please try again.'
}
const firestoreRead = async (label, task) => {
  try { return await task() }
  catch (error) {
    console.error(`[SocialPulse] Firestore read failed: ${label}`, error)
    error.socialPulseOperation = label
    throw error
  }
}
const pairId = (first, second) => [first, second].sort().join('__')
const shapeProfile = (id, data) => ({
  id, ...data,
  headline: data.headline || '', location: data.location || '', website: data.website || '',
  usernameKey: data.usernameKey || data.username?.toLowerCase() || '',
  displayNameKey: data.displayNameKey || data.displayName?.toLowerCase() || '',
})
const asProfile = (snapshot) => snapshot.exists() ? shapeProfile(snapshot.id, snapshot.data()) : null
const normalizeDisplayName = (value) => String(value || '').normalize('NFKC').replace(/\s+/g, ' ').trim()
const isStrongPassword = (value) => value.length >= 10 && value.length <= 128 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value)
const safeWebsiteValue = (value) => {
  const trimmed = String(value || '').trim()
  if (!trimmed) return ''
  if (trimmed.length > 200) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password ? parsed.toString() : null
  } catch { return null }
}
const mediaKindForFile = (file) => file?.type === 'image/gif' ? 'gif' : file?.type?.startsWith('video/') ? 'video' : 'image'
const safeHttpsMediaUrl = (value) => {
  try {
    const parsed = new URL(String(value || '').trim())
    return parsed.protocol === 'https:' && parsed.hostname && !parsed.username && !parsed.password && parsed.href.length <= 2048 ? parsed.href : null
  } catch { return null }
}
function useObjectUrl(file) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file) { setUrl(''); return undefined }
    const nextUrl = URL.createObjectURL(file)
    setUrl(nextUrl)
    return () => URL.revokeObjectURL(nextUrl)
  }, [file])
  return url
}
const videoDurationOf = (file) => new Promise((resolve) => {
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  video.preload = 'metadata'
  video.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Number.isFinite(video.duration) ? video.duration : null) }
  video.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
  video.src = url
})

function Avatar({ profile, size = 'normal', online = false }) {
  return <span className={`avatar avatar-${size}${profile?.avatarUrl ? '' : ' avatar-placeholder'}`}>
    {profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : <span>{initialsOf(profile)}</span>}
    {online && <i className="online-dot" />}
  </span>
}

function Brand() {
  return <div className="brand"><span className="brand-mark"><Activity size={20} strokeWidth={2.8} /></span><span>social<span>pulse</span><i>.</i></span></div>
}

export default function FirebaseApp() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(apiConfigured)
  useEffect(() => {
    if (!apiConfigured) return undefined
    return onAuthStateChanged(auth, (nextUser) => { setUser(nextUser); setChecking(false) })
  }, [])
  if (!apiConfigured) return <BackendSetupScreen />
  if (checking) return <div className="auth-screen"><div className="auth-loading"><Brand /><span className="spinner" /><p>Checking your account…</p></div></div>
  return user ? <FirebaseSocialApp key={user.uid} user={user} /> : <FirebaseAuthScreen />
}

function BackendSetupScreen() {
  return <div className="auth-screen"><div className="setup-card"><Brand /><span className="auth-kicker">SOCIALPULSE CLOUD API</span><h1>Connect the new backend</h1><p>SocialPulse uses its Spring Boot API for accounts and Turso for social data. Cloudinary handles photos, GIFs, stories, and short videos.</p><ol><li>Set <code>VITE_API_BASE_URL</code> to the deployed Spring Boot API address.</li><li>Set <code>TURSO_DATABASE_URL</code> and <code>TURSO_AUTH_TOKEN</code> on the server.</li><li>Set <code>CLOUDINARY_CLOUD_NAME</code>, <code>CLOUDINARY_API_KEY</code>, and <code>CLOUDINARY_API_SECRET</code> on the server.</li><li>Rebuild and deploy the React frontend.</li></ol><div className="setup-note"><ShieldCheck size={17} /><span>Firebase is no longer used for login or new social data. Your existing Firebase project remains unchanged as a backup.</span></div></div></div>
}

function FirebaseAuthScreen() {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setFeedback(null)
    const normalizedEmail = email.trim().toLowerCase()
    const cleanedName = normalizeDisplayName(name)
    if (mode === 'register' && cleanedName.length < 2) {
      setFeedback({ type: 'error', text: 'Enter a display name with at least 2 characters.' }); setBusy(false); return
    }
    if (mode === 'register' && !isStrongPassword(password)) {
      setFeedback({ type: 'error', text: 'Use 10–128 characters with uppercase, lowercase, a number, and a symbol.' }); setBusy(false); return
    }
    try {
      if (mode === 'register') {
        const result = await createUserWithEmailAndPassword(auth, normalizedEmail, password, cleanedName)
        const username = `${normalizedEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'member'}_${result.user.uid.slice(0, 7)}`
        await setDoc(doc(db, 'profiles', result.user.uid), {
          uid: result.user.uid, displayName: cleanedName, displayNameKey: cleanedName.toLowerCase(),
          username, usernameKey: username.toLowerCase(), bio: '', headline: '', location: '', website: '', statusText: '',
          createdAt: serverTimestamp(),
        })
        setFeedback({ type: 'success', text: 'Account created. You are signed in and can start using SocialPulse.' })
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, normalizedEmail, { url: window.location.origin })
        setFeedback({ type: 'success', text: 'Password reset email sent. Follow the link to choose a new password.' })
      } else {
        await signInWithEmailAndPassword(auth, normalizedEmail, password)
      }
    } catch (error) { setFeedback({ type: 'error', text: friendlyError(error) }) }
    finally { setBusy(false) }
  }
  const heading = mode === 'register' ? 'Find your people.' : mode === 'reset' ? 'Reset your password.' : 'Your people are here.'
  return <div className="auth-screen"><div className="auth-layout"><section className="auth-story"><Brand /><div className="auth-story-copy"><span className="auth-kicker">YOUR PEOPLE, YOUR PULSE</span><h1>Good things happen when we stay connected.</h1><p>Share everyday moments, catch up with friends, and make room for the people who matter.</p><div className="auth-proof"><span className="auth-proof-icon"><Users size={18} /></span><span><b>A little closer, every day.</b><small>A social space built around real connections.</small></span></div></div><div className="auth-story-footer">A calmer corner of the internet <span>✦</span></div></section><section className="auth-form-side"><form className="auth-form" onSubmit={submit}><span className="auth-kicker">{mode === 'register' ? 'CREATE YOUR ACCOUNT' : mode === 'reset' ? 'ACCOUNT RECOVERY' : 'WELCOME BACK'}</span><h2>{heading}</h2><p className="auth-subtitle">{mode === 'register' ? 'Join your circle and start sharing.' : mode === 'reset' ? 'We’ll email a secure password reset link.' : 'Sign in to see what your friends are up to.'}</p>{mode === 'register' && <label>Full name<div className="auth-input"><Users size={16} /><input autoComplete="name" required minLength="2" maxLength="80" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" /></div></label>}<label>Email address<div className="auth-input"><span className="mail-icon">@</span><input type="email" autoComplete="email" required maxLength="254" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div></label>{mode !== 'reset' && <><label>Password<div className="auth-input"><LockKeyhole size={16} /><input type="password" required minLength={mode === 'register' ? 10 : 6} maxLength="128" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === 'register' ? 'At least 10 characters' : 'Your password'} /></div></label>{mode === 'register' && <small className="password-hint">Include uppercase and lowercase letters, a number, and a symbol.</small>}</>}{mode === 'login' && <button type="button" className="forgot-button" onClick={() => { setMode('reset'); setFeedback(null) }}>Forgot password?</button>}{feedback && <div className={`auth-feedback ${feedback.type}`}>{feedback.text}</div>}<button className="button-primary auth-submit" disabled={busy}>{busy ? <><span className="button-spinner" /> Please wait…</> : mode === 'register' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}{!busy && <ArrowRight size={16} />}</button><div className="auth-switch">{mode === 'register' ? <>Already have an account? <button type="button" onClick={() => { setMode('login'); setFeedback(null) }}>Sign in</button></> : mode === 'reset' ? <button type="button" onClick={() => { setMode('login'); setFeedback(null) }}>Back to sign in</button> : <>New to SocialPulse? <button type="button" onClick={() => { setMode('register'); setFeedback(null) }}>Create an account</button></>}</div><small className="auth-terms">Passwords are protected by the SocialPulse API. Your new social data is stored in Turso.</small></form></section></div></div>
}

function FirebaseSocialApp({ user }) {
  const [page, setPage] = useState('Feed')
  const [isAdmin, setIsAdmin] = useState(false)
  const [profile, setProfile] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [searchMatches, setSearchMatches] = useState([])
  const [posts, setPosts] = useState([])
  const [myPosts, setMyPosts] = useState([])
  const [reels, setReels] = useState([])
  const [stories, setStories] = useState([])
  const [feedHasMore, setFeedHasMore] = useState(false)
  const [loadingMorePosts, setLoadingMorePosts] = useState(false)
  const [commentLoading, setCommentLoading] = useState({})
  const [friendRequests, setFriendRequests] = useState([])
  const [conversations, setConversations] = useState([])
  const [savedIds, setSavedIds] = useState([])
  const [activeConversation, setActiveConversation] = useState(null)
  const [messages, setMessages] = useState([])
  const [viewOncePhoto, setViewOncePhoto] = useState(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState('')
  const [messagesHasMore, setMessagesHasMore] = useState(false)
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false)
  const [composer, setComposer] = useState('')
  const [postMediaFile, setPostMediaFile] = useState(null)
  const [postGifUrl, setPostGifUrl] = useState('')
  const [commentDrafts, setCommentDrafts] = useState({})
  const [expanded, setExpanded] = useState({})
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')
  const [call, setCall] = useState(null)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileEditor, setProfileEditor] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [profileBio, setProfileBio] = useState('')
  const [profileHeadline, setProfileHeadline] = useState('')
  const [profileLocation, setProfileLocation] = useState('')
  const [profileWebsite, setProfileWebsite] = useState('')
  const [profileStatus, setProfileStatus] = useState('')
  const [profilePhotoBusy, setProfilePhotoBusy] = useState(false)
  const [profilePhotoFile, setProfilePhotoFile] = useState(null)
  const [suggestionOffset, setSuggestionOffset] = useState(0)
  const [callVersion, setCallVersion] = useState(0)
  const feedCursorRef = useRef(null)
  const commentCursorsRef = useRef(new Map())
  const messageCursorsRef = useRef(new Map())
  const activeMessageConversationRef = useRef(null)
  const profileMap = useMemo(() => new Map([...profiles, ...searchMatches].map((item) => [item.id, item])), [profiles, searchMatches])
  const acceptedFriends = useMemo(() => friendRequests.filter((row) => row.status === 'accepted').map((row) => row.requesterId === user.uid ? row.addresseeId : row.requesterId), [friendRequests, user.uid])
  const inboundRequests = useMemo(() => friendRequests.filter((row) => row.status === 'pending' && row.addresseeId === user.uid), [friendRequests, user.uid])
  const outboundRequests = useMemo(() => friendRequests.filter((row) => row.status === 'pending' && row.requesterId === user.uid), [friendRequests, user.uid])
  const suggestedPeople = useMemo(() => profiles.filter((item) => item.id !== user.uid && !acceptedFriends.includes(item.id) && !inboundRequests.some((row) => row.requesterId === item.id) && !outboundRequests.some((row) => row.addresseeId === item.id)), [profiles, user.uid, acceptedFriends, inboundRequests, outboundRequests])
  const profileMapRef = useRef(profileMap)
  const callRef = useRef(null)
  const peerRef = useRef(null)
  const localStreamRef = useRef(null)
  const remoteStreamRef = useRef(null)
  const pendingIceRef = useRef(new Map())
  const processedSignalsRef = useRef(new Set())
  profileMapRef.current = profileMap
  callRef.current = call

  const flash = useCallback((message) => setToast(message), [])
  useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(''), 3200); return () => clearTimeout(timer) }, [toast])
  useEffect(() => { if (!viewOncePhoto) return undefined; const timer = setTimeout(() => setViewOncePhoto(null), 15000); return () => clearTimeout(timer) }, [viewOncePhoto])
  useEffect(() => {
    let active = true
    apiRequest('/api/admin/access').then((result) => { if (active) setIsAdmin(Boolean(result.allowed)) }).catch(() => { if (active) setIsAdmin(false) })
    return () => { active = false }
  }, [user.uid])

  const uploadUserFile = (file, folder) => uploadCloudinaryFile(file, folder)

  const ensureProfile = useCallback(async () => {
    const profileRef = doc(db, 'profiles', user.uid)
    const readOrCreateProfile = async () => {
      const existing = await getDoc(profileRef)
      if (existing.exists()) {
        const data = existing.data()
        const migratedName = normalizeDisplayName(data.displayName || user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 80) || 'Member'
        const usernameSeed = String(data.username || user.email?.split('@')[0] || 'member').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 21)
        const migratedUsername = usernameSeed.length >= 3 ? usernameSeed : `member_${user.uid.slice(0, 7)}`
        const migrated = {
          uid: data.uid || user.uid,
          displayName: migratedName,
          displayNameKey: migratedName.toLowerCase(),
          username: migratedUsername,
          usernameKey: migratedUsername.toLowerCase(),
          bio: data.bio || '',
          headline: data.headline || '', location: data.location || '', website: data.website || '',
          statusText: data.statusText || '',
          createdAt: data.createdAt || serverTimestamp(),
        }
        const avatarIsSafe = typeof data.avatarUrl === 'string' && data.avatarUrl.length <= 500 && (!data.avatarUrl || data.avatarUrl.startsWith('https://'))
        const removeUnsafeAvatar = Object.hasOwn(data, 'avatarUrl') && !avatarIsSafe
        const needsUpdate = Object.entries(migrated).some(([key, value]) => data[key] !== value) || Object.hasOwn(data, 'email') || removeUnsafeAvatar
        if (Object.hasOwn(data, 'email')) migrated.email = deleteField()
        if (removeUnsafeAvatar) migrated.avatarUrl = deleteField()
        if (needsUpdate) await updateDoc(profileRef, migrated)
        const cleanedData = { ...data, ...migrated }
        delete cleanedData.email
        if (removeUnsafeAvatar) delete cleanedData.avatarUrl
        return shapeProfile(existing.id, cleanedData)
      }
      const rawName = user.displayName || user.email?.split('@')[0] || 'Member'
      const safeName = normalizeDisplayName(rawName).slice(0, 80) || 'Member'
      const username = `${(user.email?.split('@')[0] || 'member').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'member'}_${user.uid.slice(0, 7)}`
      const created = { uid: user.uid, displayName: safeName, displayNameKey: safeName.toLowerCase(), username, usernameKey: username.toLowerCase(), bio: '', headline: '', location: '', website: '', statusText: '', createdAt: serverTimestamp() }
      await setDoc(profileRef, created)
      return shapeProfile(user.uid, created)
    }

    return readOrCreateProfile()
  }, [user.uid, user.displayName, user.email])

  const hydratePosts = useCallback(async (postsRaw, profileRows, myProfile) => {
    const missingProfiles = [...new Set(postsRaw.map((post) => post.userId))].filter((id) => !profileRows.has(id))
    const fetchedProfiles = await Promise.all(missingProfiles.map(async (id) => asProfile(await getDoc(doc(db, 'profiles', id)))))
    fetchedProfiles.filter(Boolean).forEach((item) => profileRows.set(item.id, item))
    return Promise.all(postsRaw.map(async (post) => {
      const reactionsPath = collection(db, 'posts', post.id, 'reactions')
      const commentsPath = collection(db, 'posts', post.id, 'comments')
      const [reactionCountSnapshot, reactionPreviewSnapshot, myReactionSnapshot, commentCountSnapshot] = await Promise.all([
        getCountFromServer(reactionsPath),
        getDocs(query(reactionsPath, orderBy('createdAt', 'desc'), limit(3))),
        getDoc(doc(db, 'posts', post.id, 'reactions', user.uid)),
        getCountFromServer(commentsPath),
      ])
      return {
        ...post,
        author: profileRows.get(post.userId),
        myProfile,
        reactions: reactionPreviewSnapshot.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() })),
        reactionCount: reactionCountSnapshot.data().count,
        mine: myReactionSnapshot.exists() ? myReactionSnapshot.data().kind : null,
        comments: [],
        commentsLoaded: false,
        commentCount: commentCountSnapshot.data().count,
      }
    }))
  }, [user.uid])

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setLoadingData(true)
    try {
      const [myProfile, postSnapshot, ownPostSnapshot, sentSnapshot, receivedSnapshot, conversationSnapshot, savedSnapshot, peopleSnapshot, storySnapshot, reelSnapshot] = await Promise.all([
        firestoreRead('your profile', ensureProfile),
        firestoreRead('feed posts', () => getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(FEED_PAGE_SIZE)))),
        firestoreRead('your posts', () => getDocs(query(collection(db, 'posts'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(100)))),
        firestoreRead('sent friend requests', () => getDocs(query(collection(db, 'friendRequests'), where('requesterId', '==', user.uid), limit(200)))),
        firestoreRead('received friend requests', () => getDocs(query(collection(db, 'friendRequests'), where('addresseeId', '==', user.uid), limit(200)))),
        firestoreRead('conversations', () => getDocs(query(collection(db, 'conversations'), where('userIds', 'array-contains', user.uid), limit(100)))),
        firestoreRead('saved posts', () => getDocs(query(collection(db, 'profiles', user.uid, 'savedPosts'), orderBy('savedAt', 'desc'), limit(200)))),
        firestoreRead('member profiles', () => getDocs(query(collection(db, 'profiles'), orderBy('createdAt', 'desc'), limit(50)))),
        getDocs(query(collection(db, 'stories'), where('expiresAt', '>', Timestamp.now()), orderBy('expiresAt', 'asc'), limit(100))).catch((error) => { console.warn('[SocialPulse] Stories are unavailable until Firestore story rules are published.', error); return null }),
        getDocs(query(collection(db, 'posts'), where('mediaType', '==', 'video'), limit(50))),
      ])
      const allRequests = [...sentSnapshot.docs, ...receivedSnapshot.docs].map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }))
      const profileRows = new Map(peopleSnapshot.docs.map((snapshot) => [snapshot.id, shapeProfile(snapshot.id, snapshot.data())]))
      profileRows.set(myProfile.id, myProfile)
      const postsRaw = postSnapshot.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }))
      const ownPostsRaw = ownPostSnapshot.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data(), author: myProfile }))
      const conversationsRaw = conversationSnapshot.docs.map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }))
      const linkedPersonIds = [...new Set([
        ...allRequests.flatMap((row) => [row.requesterId, row.addresseeId]),
        ...conversationsRaw.flatMap((row) => row.userIds || []),
      ])].filter((id) => id !== user.uid && !profileRows.has(id))
      const linkedProfiles = await Promise.all(linkedPersonIds.map(async (id) => asProfile(await getDoc(doc(db, 'profiles', id)))))
      linkedProfiles.filter(Boolean).forEach((item) => profileRows.set(item.id, item))
      const shapedPosts = await firestoreRead('post reactions or comment counts', () => hydratePosts(postsRaw, profileRows, myProfile))
      const reelsRaw = (reelSnapshot?.docs || []).map((snapshot) => ({ id: snapshot.id, ...snapshot.data() }))
      const shapedReels = await firestoreRead('reel reactions or comment counts', () => hydratePosts(reelsRaw, profileRows, myProfile))
      const requestsById = new Map(allRequests.map((item) => [item.id, item]))
      const normalizedRequests = [...requestsById.values()]
      const mappedConversations = conversationsRaw.map((conversation) => ({ ...conversation, person: profileRows.get((conversation.userIds || []).find((id) => id !== user.uid)) })).sort((a, b) => (timestampDate(b.createdAt)?.getTime() || 0) - (timestampDate(a.createdAt)?.getTime() || 0))
      setProfile(myProfile)
      setProfileName(myProfile.displayName || '')
      setProfileBio(myProfile.bio || '')
      setProfileHeadline(myProfile.headline || '')
      setProfileLocation(myProfile.location || '')
      setProfileWebsite(myProfile.website || '')
      setProfileStatus(myProfile.statusText || '')
      setProfiles([...profileRows.values()])
      setMyPosts(ownPostsRaw)
      setReels(shapedReels.sort((a, b) => (timestampDate(b.createdAt)?.getTime() || 0) - (timestampDate(a.createdAt)?.getTime() || 0)))
      setStories((storySnapshot?.docs || []).map((snapshot) => ({ id: snapshot.id, ...snapshot.data(), author: profileRows.get(snapshot.data().userId) || null })))
      if (showLoading) {
        feedCursorRef.current = postSnapshot.docs.at(-1) || null
        setFeedHasMore(postSnapshot.docs.length === FEED_PAGE_SIZE)
        setPosts(shapedPosts)
      } else {
        setPosts((current) => {
          const refreshedIds = new Set(shapedPosts.map((post) => post.id))
          const currentById = new Map(current.map((post) => [post.id, post]))
          const refreshed = shapedPosts.map((post) => {
            const old = currentById.get(post.id)
            return old?.commentsLoaded ? { ...post, comments: old.comments, commentsLoaded: true, commentsHasMore: old.commentsHasMore } : post
          })
          return [...refreshed, ...current.filter((post) => !refreshedIds.has(post.id))]
        })
        if (!feedCursorRef.current && postSnapshot.docs.length) feedCursorRef.current = postSnapshot.docs.at(-1)
      }
      setFriendRequests(normalizedRequests)
      setConversations(mappedConversations)
      setSavedIds(savedSnapshot.docs.map((snapshot) => snapshot.id))
    } catch (error) {
      if (error?.code === 'permission-denied' && error.socialPulseOperation) flash(`We couldn't load ${error.socialPulseOperation}. Please sign out and sign in again.`)
      else flash(friendlyError(error))
    }
    finally { if (showLoading) setLoadingData(false) }
  }, [user.uid, ensureProfile, flash, hydratePosts])

  const loadMorePosts = useCallback(async () => {
    if (loadingMorePosts || !feedHasMore || !feedCursorRef.current) return
    setLoadingMorePosts(true)
    try {
      const snapshot = await getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), startAfter(feedCursorRef.current), limit(FEED_PAGE_SIZE)))
      const profileRows = new Map(profiles.map((item) => [item.id, item]))
      if (profile) profileRows.set(profile.id, profile)
      const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
      const hydrated = await hydratePosts(rows, profileRows, profile)
      setPosts((current) => [...current, ...hydrated.filter((post) => !current.some((item) => item.id === post.id))])
      if (snapshot.docs.length) feedCursorRef.current = snapshot.docs.at(-1)
      setFeedHasMore(snapshot.docs.length === FEED_PAGE_SIZE)
    } catch (error) { flash(friendlyError(error)) }
    finally { setLoadingMorePosts(false) }
  }, [feedHasMore, loadingMorePosts, profiles, profile, hydratePosts, flash])

  const loadComments = useCallback(async (postId, append = false) => {
    setCommentLoading((current) => ({ ...current, [postId]: true }))
    try {
      const commentsPath = collection(db, 'posts', postId, 'comments')
      const cursor = append ? commentCursorsRef.current.get(postId) : null
      const commentQuery = cursor
        ? query(commentsPath, orderBy('createdAt', 'desc'), startAfter(cursor), limit(COMMENT_PAGE_SIZE + 1))
        : query(commentsPath, orderBy('createdAt', 'desc'), limit(COMMENT_PAGE_SIZE + 1))
      const [snapshot, countSnapshot] = await Promise.all([getDocs(commentQuery), getCountFromServer(commentsPath)])
      const visibleDocs = snapshot.docs.slice(0, COMMENT_PAGE_SIZE)
      if (visibleDocs.length) commentCursorsRef.current.set(postId, visibleDocs.at(-1))
      const comments = await Promise.all(visibleDocs.map(async (item) => {
        const row = { id: item.id, ...item.data() }
        const reactionsPath = collection(db, 'posts', postId, 'comments', row.id, 'reactions')
        const [reactionCountSnapshot, myReactionSnapshot] = await Promise.all([
          getCountFromServer(reactionsPath),
          getDoc(doc(db, 'posts', postId, 'comments', row.id, 'reactions', user.uid)),
        ])
        return {
          ...row,
          author: profileMapRef.current.get(row.userId),
          reactions: [],
          reactionCount: reactionCountSnapshot.data().count,
          mine: myReactionSnapshot.exists() ? myReactionSnapshot.data().kind : null,
        }
      }))
      comments.reverse()
      setPosts((current) => current.map((post) => post.id !== postId ? post : {
        ...post,
        comments: append ? [...post.comments, ...comments].sort((a, b) => (timestampDate(a.createdAt)?.getTime() || 0) - (timestampDate(b.createdAt)?.getTime() || 0)) : comments,
        commentsLoaded: true,
        commentsHasMore: (append ? post.comments.length + comments.length : comments.length) < countSnapshot.data().count,
        commentCount: countSnapshot.data().count,
      }))
    } catch (error) { flash(friendlyError(error)) }
    finally { setCommentLoading((current) => ({ ...current, [postId]: false })) }
  }, [user.uid, flash])

  useEffect(() => { loadData() }, [loadData])
  useEffect(() => {
    const watchChanges = (source, label) => {
      let initialSnapshot = true
      return onSnapshot(source, () => {
        if (initialSnapshot) { initialSnapshot = false; return }
        loadData(false)
      }, (error) => {
        console.error(`[SocialPulse] Firestore listener failed: ${label}`, error)
        flash(error?.code === 'permission-denied' ? `Firestore denied live updates for ${label}.` : friendlyError(error))
      })
    }
    const unsubs = [
      watchChanges(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(FEED_PAGE_SIZE)), 'feed posts'),
      watchChanges(query(collection(db, 'profiles'), orderBy('createdAt', 'desc'), limit(50)), 'member profiles'),
      watchChanges(query(collection(db, 'friendRequests'), where('requesterId', '==', user.uid), limit(200)), 'sent friend requests'),
      watchChanges(query(collection(db, 'friendRequests'), where('addresseeId', '==', user.uid), limit(200)), 'received friend requests'),
      watchChanges(query(collection(db, 'conversations'), where('userIds', 'array-contains', user.uid), limit(100)), 'conversations'),
    ]
    return () => unsubs.forEach((unsubscribe) => unsubscribe())
  }, [loadData, user.uid, flash])

  useEffect(() => {
    const term = search.trim().toLowerCase()
    if (term.length < 2) { setSearchMatches([]); return undefined }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const [byUsername, byName] = await Promise.all([
          getDocs(query(collection(db, 'profiles'), orderBy('usernameKey'), startAt(term), endAt(`${term}\uf8ff`), limit(12))),
          getDocs(query(collection(db, 'profiles'), orderBy('displayNameKey'), startAt(term), endAt(`${term}\uf8ff`), limit(12))),
        ])
        if (cancelled) return
        const matches = new Map([...byUsername.docs, ...byName.docs].map((item) => [item.id, shapeProfile(item.id, item.data())]))
        setSearchMatches([...matches.values()])
      } catch (error) { if (!cancelled) flash(friendlyError(error)) }
    }, 220)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [search, flash])

  const postSignature = posts.slice(0, FEED_PAGE_SIZE).map((post) => `${post.id}:${expanded[post.id] ? post.comments.map((comment) => comment.id).join(',') : ''}`).join('|')
  useEffect(() => {
    const unsubscribers = []
    const watchChanges = (source, onChange) => {
      let initialSnapshot = true
      return onSnapshot(source, () => {
        if (initialSnapshot) { initialSnapshot = false; return }
        onChange()
      })
    }
    posts.slice(0, FEED_PAGE_SIZE).forEach((post) => {
      if (!expanded[post.id]) return
      unsubscribers.push(watchChanges(query(collection(db, 'posts', post.id, 'comments'), orderBy('createdAt', 'desc'), limit(COMMENT_PAGE_SIZE)), () => loadComments(post.id)))
    })
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [postSignature, expanded, loadData, loadComments])

  const loadMessages = useCallback(async (conversationId) => {
    if (activeMessageConversationRef.current !== conversationId) {
      activeMessageConversationRef.current = conversationId
      messageCursorsRef.current.delete(conversationId)
      setMessages([])
      setMessagesHasMore(false)
    }
    try {
      const snapshot = await getDocs(query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'desc'), limit(100)))
      messageCursorsRef.current.set(conversationId, snapshot.docs.at(-1) || null)
      setMessagesHasMore(snapshot.docs.length === 100)
      setMessages(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).reverse())
    } catch (error) { flash(friendlyError(error)) }
  }, [flash])
  const loadOlderMessages = async () => {
    if (!activeConversation || loadingOlderMessages || !messagesHasMore) return
    const conversationId = activeConversation.id
    const cursor = messageCursorsRef.current.get(conversationId)
    if (!cursor) return
    setLoadingOlderMessages(true)
    try {
      const snapshot = await getDocs(query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(100)))
      if (activeMessageConversationRef.current !== conversationId) return
      if (snapshot.docs.length) messageCursorsRef.current.set(conversationId, snapshot.docs.at(-1))
      setMessagesHasMore(snapshot.docs.length === 100)
      const older = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).reverse()
      setMessages((current) => [...older, ...current.filter((item) => !older.some((row) => row.id === item.id))].sort((a, b) => (timestampDate(a.createdAt)?.getTime() || 0) - (timestampDate(b.createdAt)?.getTime() || 0)))
    } catch (error) { flash(friendlyError(error)) }
    finally { setLoadingOlderMessages(false) }
  }
  useEffect(() => {
    if (page !== 'Messages' || !activeConversation) return undefined
    const unsubscribe = onSnapshot(query(collection(db, 'conversations', activeConversation.id, 'messages'), orderBy('createdAt', 'desc'), limit(100)), (snapshot) => {
      const latest = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).reverse()
      if (activeMessageConversationRef.current !== activeConversation.id) {
        activeMessageConversationRef.current = activeConversation.id
        messageCursorsRef.current.set(activeConversation.id, snapshot.docs.at(-1) || null)
        setMessagesHasMore(snapshot.docs.length === 100)
        setMessages(latest)
        return
      }
      setMessages((current) => {
        const combined = new Map([...current, ...latest].map((item) => [item.id, item]))
        return [...combined.values()].sort((a, b) => (timestampDate(a.createdAt)?.getTime() || 0) - (timestampDate(b.createdAt)?.getTime() || 0))
      })
    }, (error) => flash(friendlyError(error)))
    return unsubscribe
  }, [activeConversation?.id, page, flash])

  const sendSignal = useCallback(async (conversationId, payload) => {
    await addDoc(collection(db, 'conversations', conversationId, 'signals'), { ...payload, createdAt: serverTimestamp() })
  }, [])
  const makePeer = useCallback((conversationId, otherUserId, callId, mode) => {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] })
    const remoteStream = new MediaStream()
    remoteStreamRef.current = remoteStream
    pc.ontrack = (event) => { event.streams[0]?.getTracks().forEach((track) => remoteStream.addTrack(track)); setCall((current) => current ? { ...current, remoteStream } : current) }
    pc.onicecandidate = (event) => { if (event.candidate) sendSignal(conversationId, { type: 'ice', callId, from: user.uid, to: otherUserId, candidate: event.candidate.toJSON() }).catch((error) => flash(friendlyError(error))) }
    pc.onconnectionstatechange = () => setCall((current) => current ? { ...current, connectionState: pc.connectionState } : current)
    peerRef.current = pc
    setCall((current) => current ? { ...current, mode, conversationId, otherUserId, localStream: localStreamRef.current, remoteStream } : current)
    return pc
  }, [sendSignal, user.uid, flash])

  const finishCall = useCallback((sendEnd = true) => {
    const current = callRef.current
    if (sendEnd && current?.conversationId && current?.otherUserId && current?.callId) sendSignal(current.conversationId, { type: 'end', callId: current.callId, from: user.uid, to: current.otherUserId }).catch(() => {})
    peerRef.current?.close(); peerRef.current = null
    localStreamRef.current?.getTracks().forEach((track) => track.stop()); localStreamRef.current = null
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop()); remoteStreamRef.current = null
    callRef.current = null; setCall(null)
  }, [sendSignal, user.uid])

  useEffect(() => {
    const listeners = []
    conversations.forEach((conversation) => {
      const signals = query(collection(db, 'conversations', conversation.id, 'signals'), where('to', '==', user.uid))
      listeners.push(onSnapshot(signals, (snapshot) => {
        const changes = snapshot.docChanges().filter((change) => change.type === 'added').sort((a, b) => (timestampDate(a.doc.data().createdAt)?.getTime() || 0) - (timestampDate(b.doc.data().createdAt)?.getTime() || 0))
        changes.forEach((change) => {
          const payload = { id: change.doc.id, ...change.doc.data() }
          if (processedSignalsRef.current.has(payload.id)) return
          processedSignalsRef.current.add(payload.id)
          const current = callRef.current
          if (payload.type === 'offer') {
            const created = timestampDate(payload.createdAt)
            if (current || (created && Date.now() - created.getTime() > 90_000)) return
            const person = profileMapRef.current.get(payload.from)
            setCall({ incoming: true, callId: payload.callId, mode: payload.mode, conversationId: conversation.id, otherUserId: payload.from, person, offer: payload.description, pendingIce: pendingIceRef.current.get(payload.callId) || [], connectionState: 'ringing' })
            pendingIceRef.current.delete(payload.callId)
            return
          }
          if (payload.type === 'ice' && payload.candidate && (!current || current.callId !== payload.callId || !peerRef.current)) {
            const queued = pendingIceRef.current.get(payload.callId) || []
            pendingIceRef.current.set(payload.callId, [...queued, payload.candidate])
            return
          }
          if (!current || current.callId !== payload.callId || current.conversationId !== conversation.id) return
          if (payload.type === 'end') { finishCall(false); return }
          if (payload.type === 'answer' && peerRef.current) {
            peerRef.current.setRemoteDescription(payload.description).then(async () => {
              const queued = [...(current.pendingIce || []), ...(pendingIceRef.current.get(payload.callId) || [])]
              for (const candidate of queued) await peerRef.current.addIceCandidate(candidate)
              pendingIceRef.current.delete(payload.callId)
            }).catch((error) => flash(friendlyError(error)))
          } else if (payload.type === 'ice' && peerRef.current) {
            if (peerRef.current.remoteDescription) peerRef.current.addIceCandidate(payload.candidate).catch((error) => flash(friendlyError(error)))
            else current.pendingIce = [...(current.pendingIce || []), payload.candidate]
          }
        })
      }, (error) => flash(friendlyError(error))))
    })
    return () => listeners.forEach((unsubscribe) => unsubscribe())
  }, [conversations.map((row) => row.id).sort().join('|'), user.uid, finishCall, flash])

  useEffect(() => () => {
    peerRef.current?.close()
    localStreamRef.current?.getTracks().forEach((track) => track.stop())
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  const toggleReaction = async (parentPath, reactionId, mine, kind) => {
    try {
      const reactionRef = doc(db, ...parentPath, 'reactions', user.uid)
      const removing = mine === kind
      if (removing) await deleteDoc(reactionRef)
      else await setDoc(reactionRef, { userId: user.uid, kind, createdAt: serverTimestamp() })
      const isPost = parentPath.length === 2
      const updateReactionState = (current) => current.map((post) => {
        if (post.id !== parentPath[1]) return post
        if (isPost) {
          const reactions = post.reactions.filter((item) => item.id !== user.uid)
          if (!removing) reactions.unshift({ id: user.uid, userId: user.uid, kind })
          return { ...post, mine: removing ? null : kind, reactionCount: Math.max(0, (post.reactionCount || 0) + (mine ? (removing ? -1 : 0) : 1)), reactions: reactions.slice(0, 3) }
        }
        return { ...post, comments: post.comments.map((comment) => comment.id !== parentPath[3] ? comment : { ...comment, mine: removing ? null : kind, reactionCount: Math.max(0, (comment.reactionCount || 0) + (mine ? (removing ? -1 : 0) : 1)) }) }
      })
      setPosts(updateReactionState)
      setReels(updateReactionState)
    } catch (error) { flash(friendlyError(error)) }
  }
  const addComment = async (postId) => {
    const body = (commentDrafts[postId] || '').trim()
    if (!body) return
    if (body.length > 2000) { flash('Comments can be up to 2,000 characters.'); return }
    try {
      await addDoc(collection(db, 'posts', postId, 'comments'), { userId: user.uid, body, createdAt: serverTimestamp() })
      setCommentDrafts((current) => ({ ...current, [postId]: '' })); setExpanded((current) => ({ ...current, [postId]: true })); await loadComments(postId)
    } catch (error) { flash(friendlyError(error)) }
  }
  const publishPost = async (event) => {
    event.preventDefault()
    const body = composer.trim()
    if (!body && !postMediaFile && !postGifUrl.trim()) { flash('Write something, add a photo or video, or paste a GIF link.'); return }
    if (body.length > 5000) { flash('Posts can be up to 5,000 characters.'); return }
    if (postMediaFile && postGifUrl.trim()) { flash('Choose a photo/video or a GIF link for one post.'); return }
    setBusy(true)
    try {
      let mediaUrl = ''
      let mediaType = ''
      if (postMediaFile) {
        if (postMediaFile.type.startsWith('video/')) {
          const duration = await videoDurationOf(postMediaFile)
          if (duration && duration > 90) throw new Error('Reels must be 90 seconds or shorter.')
        }
        mediaType = mediaKindForFile(postMediaFile)
        mediaUrl = await uploadUserFile(postMediaFile, 'posts')
      } else if (postGifUrl.trim()) {
        mediaUrl = safeHttpsMediaUrl(postGifUrl)
        if (!mediaUrl) throw new Error('Enter a valid HTTPS GIF link.')
        mediaType = 'gif'
      }
      await addDoc(collection(db, 'posts'), { userId: user.uid, body, ...(mediaUrl ? { mediaUrl, mediaType } : {}), createdAt: serverTimestamp() })
      setComposer(''); setPostMediaFile(null); setPostGifUrl('')
      await loadData(false); flash(mediaType === 'video' ? 'Your reel is live.' : 'Your post is live.')
    } catch (error) { flash(friendlyError(error)) }
    finally { setBusy(false) }
  }

  const editPost = async (postId, bodyInput) => {
    const body = String(bodyInput || '').trim()
    if (body.length > 5000) { flash('Posts can be up to 5,000 characters.'); return false }
    if (!body && !myPosts.find((post) => post.id === postId)?.mediaUrl) { flash('A post needs text or a photo/video.'); return false }
    try {
      await updateDoc(doc(db, 'posts', postId), { body, editedAt: serverTimestamp() })
      const applyEdit = (rows) => rows.map((post) => post.id === postId ? { ...post, body, editedAt: new Date() } : post)
      setPosts(applyEdit); setReels(applyEdit)
      setMyPosts(applyEdit)
      flash('Post updated.')
      return true
    } catch (error) { flash(friendlyError(error)); return false }
  }
  const deletePost = async (postId) => {
    if (!window.confirm('Delete this post for everyone?')) return
    try {
      await deleteDoc(doc(db, 'posts', postId))
      setPosts((rows) => rows.filter((post) => post.id !== postId))
      setReels((rows) => rows.filter((post) => post.id !== postId))
      setMyPosts((rows) => rows.filter((post) => post.id !== postId))
      setSavedIds((rows) => rows.filter((id) => id !== postId))
      flash('Post deleted.')
    } catch (error) { flash(friendlyError(error)) }
  }

  const createStory = async (file, caption) => {
    try {
      if (!file) return false
      if (file.type.startsWith('video/')) {
        const duration = await videoDurationOf(file)
        if (duration && duration > 60) throw new Error('Story videos must be 60 seconds or shorter.')
      }
      const mediaUrl = await uploadUserFile(file, 'stories')
      const mediaType = file.type.startsWith('video/') ? 'video' : 'image'
      const safeCaption = String(caption || '').trim().slice(0, 180)
      await addDoc(collection(db, 'stories'), {
        userId: user.uid, mediaUrl, mediaType, caption: safeCaption,
        createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
      })
      await loadData(false)
      flash('Your story is live for 24 hours.')
      return true
    } catch (error) { flash(friendlyError(error)); return false }
  }

  const chooseProfilePhoto = (file) => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { flash('Choose a JPEG, PNG, WebP, or GIF profile photo.'); return }
    if (file.size > 8 * 1024 * 1024) { flash('Profile photos can be up to 8 MB.'); return }
    setProfilePhotoFile(file)
  }
  const uploadProfilePhoto = async () => {
    if (!profilePhotoFile) return
    setProfilePhotoBusy(true)
    try {
      const avatarUrl = await uploadUserFile(profilePhotoFile, 'avatars')
      await updateDoc(doc(db, 'profiles', user.uid), { avatarUrl })
      setProfilePhotoFile(null)
      await loadData(false)
      flash('Profile photo updated.')
    } catch (error) { flash(friendlyError(error)) }
    finally { setProfilePhotoBusy(false) }
  }
  const savePost = async (postId) => {
    try {
      const savedRef = doc(db, 'profiles', user.uid, 'savedPosts', postId)
      if (savedIds.includes(postId)) { await deleteDoc(savedRef); setSavedIds((current) => current.filter((id) => id !== postId)) }
      else { await setDoc(savedRef, { postId, savedAt: serverTimestamp() }); setSavedIds((current) => [...current, postId]) }
    } catch (error) { flash(friendlyError(error)) }
  }

  const requestFriend = async (personId) => {
    const requestId = pairId(user.uid, personId)
    const requestRef = doc(db, 'friendRequests', requestId)
    try {
      const existing = await getDoc(requestRef)
      if (existing.exists()) {
        const request = existing.data()
        if (request.status === 'accepted') { flash('You are already friends.'); return }
        if (request.addresseeId === user.uid) { await updateDoc(requestRef, { status: 'accepted' }); flash('You’re friends now.'); await loadData(false); return }
        flash('Friend request already sent.'); return
      }
      await setDoc(requestRef, { requesterId: user.uid, addresseeId: personId, status: 'pending', createdAt: serverTimestamp() })
      flash(`Friend request sent to ${nameOf(profileMap.get(personId))}.`); await loadData(false)
    } catch (error) { flash(friendlyError(error)) }
  }
  const acceptFriend = async (request) => {
    try { await updateDoc(doc(db, 'friendRequests', request.id), { status: 'accepted' }); flash('You’re friends now.'); await loadData(false) }
    catch (error) { flash(friendlyError(error)) }
  }
  const declineFriend = async (request) => {
    try { await deleteDoc(doc(db, 'friendRequests', request.id)); await loadData(false) }
    catch (error) { flash(friendlyError(error)) }
  }
  const ensureConversation = async (person) => {
    const conversationId = pairId(user.uid, person.id)
    const conversationRef = doc(db, 'conversations', conversationId)
    try {
      const existing = await getDoc(conversationRef)
      if (!existing.exists()) {
        await setDoc(conversationRef, { userIds: [user.uid, person.id].sort(), friendRequestId: conversationId, createdAt: serverTimestamp() })
      }
      return { id: conversationId, userIds: [user.uid, person.id].sort(), friendRequestId: conversationId, person }
    } catch (error) { flash(friendlyError(error)); return null }
  }
  const openChat = async (person) => {
    if (!acceptedFriends.includes(person.id)) { flash('Send and accept a friend request before messaging.'); return }
    const conversation = await ensureConversation(person)
    if (!conversation) return
    setConversations((current) => [conversation, ...current.filter((row) => row.id !== conversation.id)])
    setActiveConversation(conversation); setPage('Messages'); await loadMessages(conversation.id)
  }
  const sendMessage = async (event, attachment = {}) => {
    event.preventDefault()
    const form = event.currentTarget
    const body = form.elements.message.value.trim()
    const file = attachment.file || null
    if ((!body && !file) || !activeConversation) return false
    if (body.length > 5000) { flash('Messages can be up to 5,000 characters.'); return false }
    if (file && (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) || file.size > 8 * 1024 * 1024)) { flash('Choose a JPEG, PNG, WebP, or GIF photo up to 8 MB.'); return false }
    try {
      const mediaUrl = file ? await uploadUserFile(file, 'messages') : ''
      await addDoc(collection(db, 'conversations', activeConversation.id, 'messages'), {
        senderId: user.uid, body, ...(mediaUrl ? { mediaUrl, mediaType: 'image', viewOnce: Boolean(attachment.viewOnce) } : {}), createdAt: serverTimestamp(),
      })
      form.reset()
      return true
    } catch (error) { flash(friendlyError(error)); return false }
  }
  const deleteMessageForEveryone = async (message) => {
    if (!activeConversation || message.senderId !== user.uid || message.deletedForEveryone) return
    if (!window.confirm('Delete this message and its photo for everyone in this conversation?')) return
    try {
      await updateDoc(doc(db, 'conversations', activeConversation.id, 'messages', message.id), {
        body: '', mediaUrl: null, mediaType: null, viewOnce: false, deletedForEveryone: true,
      })
      flash('Message deleted for everyone.')
    } catch (error) { flash(friendlyError(error)) }
  }
  const openViewOncePhoto = async (message) => {
    if (!activeConversation || !message.viewOnce || message.senderId === user.uid || message.deletedForEveryone) return
    try {
      const viewRef = doc(db, 'conversations', activeConversation.id, 'messages', message.id, 'views', user.uid)
      const existingView = await getDoc(viewRef)
      if (existingView.exists()) { flash('This view-once photo has already been opened.'); return }
      await setDoc(viewRef, { viewerId: user.uid, openedAt: serverTimestamp() })
      setViewOncePhoto({ url: message.mediaUrl, messageId: message.id })
    } catch (error) { flash(friendlyError(error)) }
  }

  const startCall = async (person, mode) => {
    if (!acceptedFriends.includes(person.id)) { flash('Add this person as a friend before calling.'); return }
    if (!navigator.mediaDevices?.getUserMedia) { flash('Calls need a modern browser and a secure connection (localhost or HTTPS).'); return }
    try {
      const conversation = await ensureConversation(person)
      if (!conversation) return
      if (callRef.current) finishCall()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: mode === 'video' })
      const callId = crypto.randomUUID()
      localStreamRef.current = stream
      setCall({ callId, mode, conversationId: conversation.id, otherUserId: person.id, person, localStream: stream, connectionState: 'calling', outgoing: true })
      const pc = makePeer(conversation.id, person.id, callId, mode)
      stream.getTracks().forEach((track) => pc.addTrack(track, stream))
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await sendSignal(conversation.id, { type: 'offer', callId, mode, from: user.uid, to: person.id, description: pc.localDescription.toJSON() })
      setPage('Messages'); setActiveConversation(conversation)
    } catch (error) { finishCall(false); flash(error.name === 'NotAllowedError' ? 'Allow microphone and camera access to start a call.' : friendlyError(error)) }
  }
  const acceptCall = async () => {
    const incoming = callRef.current
    if (!incoming?.incoming) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: incoming.mode === 'video' })
      localStreamRef.current = stream
      setCall((current) => ({ ...current, incoming: false, localStream: stream, connectionState: 'connecting' }))
      const pc = makePeer(incoming.conversationId, incoming.otherUserId, incoming.callId, incoming.mode)
      stream.getTracks().forEach((track) => pc.addTrack(track, stream))
      await pc.setRemoteDescription(incoming.offer)
      for (const candidate of [...(incoming.pendingIce || []), ...(pendingIceRef.current.get(incoming.callId) || [])]) await pc.addIceCandidate(candidate)
      pendingIceRef.current.delete(incoming.callId)
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      await sendSignal(incoming.conversationId, { type: 'answer', callId: incoming.callId, from: user.uid, to: incoming.otherUserId, description: pc.localDescription.toJSON() })
    } catch (error) { finishCall(); flash(friendlyError(error)) }
  }
  const toggleCallTrack = (kind) => {
    localStreamRef.current?.getTracks().filter((track) => kind === 'audio' ? track.kind === 'audio' : track.kind === 'video').forEach((track) => { track.enabled = !track.enabled })
    setCallVersion((value) => value + 1)
  }

  const updateAccount = async (event) => {
    event.preventDefault()
    const nextName = normalizeDisplayName(profileName)
    const nextBio = String(profileBio || '').trim()
    const nextHeadline = String(profileHeadline || '').trim()
    const nextLocation = String(profileLocation || '').trim()
    const nextWebsite = safeWebsiteValue(profileWebsite)
    const nextStatus = String(profileStatus || '').trim()
    if (nextName.length < 2 || nextName.length > 80) { flash('Display name must be between 2 and 80 characters.'); return }
    if (nextBio.length > 180 || nextHeadline.length > 120 || nextLocation.length > 80 || nextStatus.length > 80) { flash('Please shorten your status, bio, headline, or location to fit the limits.'); return }
    if (nextWebsite === null) { flash('Website must be a valid HTTPS link.'); return }
    try {
      await updateProfile(user, { displayName: nextName })
      await updateDoc(doc(db, 'profiles', user.uid), { displayName: nextName, displayNameKey: nextName.toLowerCase(), bio: nextBio, headline: nextHeadline, location: nextLocation, website: nextWebsite, statusText: nextStatus })
      await loadData(false); setProfileEditor(false); flash('Profile updated.')
    } catch (error) { flash(friendlyError(error)) }
  }

  const exportMyData = async () => {
    try {
      const [ownPosts, savedPosts] = await Promise.all([
        getDocs(query(collection(db, 'posts'), where('userId', '==', user.uid), limit(1000))),
        getDocs(query(collection(db, 'profiles', user.uid, 'savedPosts'), limit(1000))),
      ])
      const exportData = {
        exportedAt: new Date().toISOString(),
        profile: { ...profile, email: user.email || null },
        posts: ownPosts.docs.map((item) => ({ id: item.id, ...item.data() })),
        savedPostIds: savedPosts.docs.map((item) => item.id),
      }
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = 'socialpulse-my-data.json'; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      flash('Your data export is ready.')
    } catch (error) { flash(friendlyError(error)) }
  }

  const signOutNow = async () => { try { finishCall(); await signOut(auth) } catch (error) { flash(friendlyError(error)) } }
  const friends = acceptedFriends.map((id) => profileMap.get(id)).filter(Boolean)
  const profileForRequest = (row) => profileMap.get(row.requesterId === user.uid ? row.addresseeId : row.requesterId)
  const searchedPeople = search ? searchMatches.filter((person) => person.id !== user.uid).slice(0, 6) : []
  const menuItems = [
    { label: 'Feed', icon: Home }, { label: 'Reels', icon: Film }, { label: 'Friends', icon: Users, badge: inboundRequests.length || null },
    { label: 'Messages', icon: MessageCircle }, { label: 'Calls', icon: Phone }, { label: 'Saved', icon: Bookmark }, { label: 'Profile', icon: UserRound },
    ...(isAdmin ? [{ label: 'Admin', icon: ShieldCheck }] : []),
  ]

  return <div className="app-shell">
    <header className="topbar"><button className="brand brand-button" onClick={() => setPage('Feed')}><span className="brand-mark"><Activity size={20} strokeWidth={2.8} /></span><span>social<span>pulse</span><i>.</i></span></button><div className={`search-wrap${searchOpen ? ' search-active' : ''}`}><Search size={17} /><input value={search} onFocus={() => setSearchOpen(true)} onChange={(event) => setSearch(event.target.value)} onBlur={() => setTimeout(() => setSearchOpen(false), 180)} placeholder="Find people by name or username" />{search && <button className="icon-button clear-search" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}{searchOpen && search && <div className="search-results">{searchedPeople.length ? searchedPeople.map((person) => <button key={person.id} onMouseDown={() => setPage('Friends')}><Avatar profile={person} size="small" /><span><strong>{nameOf(person)}</strong><small>@{person.username}</small></span><UserPlus size={15} /></button>) : <p>No people found</p>}</div>}</div><div className="top-actions"><button className="top-action" onClick={() => { setPage('Feed'); document.getElementById('firebase-post-composer')?.focus() }}><Plus size={18} /><span>Create post</span></button><div className="notification-anchor"><button className={`icon-button notification-button${notificationsOpen ? ' selected' : ''}`} onClick={() => setNotificationsOpen((open) => !open)} aria-label="Friend requests"><Bell size={19} />{inboundRequests.length > 0 && <i />}</button>{notificationsOpen && <div className="notification-popover"><div><strong>Friend requests</strong><button onClick={() => setNotificationsOpen(false)}><X size={15} /></button></div>{inboundRequests.length ? inboundRequests.map((request) => <p key={request.id}><Avatar profile={profileForRequest(request)} size="tiny" /><span><b>{nameOf(profileForRequest(request))}</b> wants to connect.<small>{dateLabel(request.createdAt)}</small><button className="notice-accept" onClick={() => acceptFriend(request)}>Accept</button></span></p>) : <p className="notice-empty">You’re all caught up.</p>}</div>}</div><button className="profile-chip" onClick={() => { setProfileEditor(true); setPage('Profile') }}><Avatar profile={profile} size="small" /><span>{nameOf(profile)}</span><ChevronDown size={14} /></button></div></header>
    <div className="page-layout"><aside className="left-rail"><div className="rail-section-label">MENU</div><nav className="main-nav">{menuItems.map(({ label, icon: Icon, badge }) => <button key={label} className={page === label ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(label); setNotificationsOpen(false) }}><Icon size={19} /><span>{label}</span>{badge && <b className="nav-badge nav-badge-purple">{badge}</b>}</button>)}</nav><div className="rail-divider" /><div className="rail-section-heading"><span>YOUR PEOPLE</span><button className="icon-button tiny" title="Find friends" onClick={() => setPage('Friends')}><Plus size={16} /></button></div>{friends.slice(0, 5).map((person) => <button key={person.id} className="circle-item friend-nav-item" onClick={() => openChat(person)}><Avatar profile={person} size="tiny" /><span>{nameOf(person)}</span></button>)}{!friends.length && <p className="rail-empty">Add friends to start a circle.</p>}<button className="new-circle" onClick={() => setPage('Friends')}><UserPlus size={15} /> Find more people</button><div className="rail-bottom"><button onClick={() => { setPage('Profile'); setProfileEditor(true) }}><Settings size={17} /> Account settings</button><button onClick={() => flash('Need help? Contact the SocialPulse administrator.')}><CircleHelp size={17} /> Help & support</button><button onClick={signOutNow}><LogOut size={17} /> Log out</button></div></aside>
      <main className="main-content">{loadingData ? <div className="cloud-loading"><span className="spinner" /><p>Loading your circle…</p></div> : <>
        {page === 'Feed' && <FirebaseFeed posts={posts} profile={profile} stories={stories} userId={user.uid} savedIds={savedIds} composer={composer} setComposer={setComposer} mediaFile={postMediaFile} setMediaFile={setPostMediaFile} gifUrl={postGifUrl} setGifUrl={setPostGifUrl} busy={busy} onPublish={publishPost} onCreateStory={createStory} onSave={savePost} onEditPost={editPost} onDeletePost={deletePost} onReact={(post, kind) => toggleReaction(['posts', post.id], user.uid, post.mine, kind)} onCommentReact={(post, comment, kind) => toggleReaction(['posts', post.id, 'comments', comment.id], user.uid, comment.mine, kind)} commentDrafts={commentDrafts} setCommentDrafts={setCommentDrafts} expanded={expanded} setExpanded={setExpanded} onComment={addComment} onLoadComments={loadComments} onLoadOlderComments={(postId) => loadComments(postId, true)} commentLoading={commentLoading} hasMore={feedHasMore} loadingMore={loadingMorePosts} onLoadMore={loadMorePosts} onMessage={openChat} setPage={setPage} flash={flash} />}
        {page === 'Reels' && <FirebaseReels reels={reels} onReact={(post) => toggleReaction(['posts', post.id], user.uid, post.mine, post.mine || 'Like')} />}
        {page === 'Friends' && <FirebaseFriends userId={user.uid} profiles={profiles} searchResults={searchMatches} accepted={acceptedFriends} incoming={inboundRequests} outgoing={outboundRequests} onRequest={requestFriend} onAccept={acceptFriend} onDecline={declineFriend} onMessage={openChat} search={search} setSearch={setSearch} />}
        {page === 'Messages' && <FirebaseMessages conversations={conversations} active={activeConversation} setActive={(conversation) => { setActiveConversation(conversation); if (conversation) loadMessages(conversation.id) }} messages={messages} messagesHasMore={messagesHasMore} loadingOlder={loadingOlderMessages} onLoadOlder={loadOlderMessages} userId={user.uid} profileMap={profileMap} onSend={sendMessage} onDeleteForEveryone={deleteMessageForEveryone} onViewOnce={openViewOncePhoto} onPreviewImage={setImagePreviewUrl} onCall={(person, mode) => startCall(person, mode)} />}
        {page === 'Calls' && <FirebaseCalls friends={friends} onCall={startCall} />}
        {page === 'Saved' && <FirebaseSaved posts={posts.filter((post) => savedIds.includes(post.id))} onSave={savePost} />}
        {page === 'Profile' && <FirebaseProfile profile={profile} user={user} profilePosts={myPosts} editOpen={profileEditor} setEditOpen={setProfileEditor} name={profileName} setName={setProfileName} bio={profileBio} setBio={setProfileBio} headline={profileHeadline} setHeadline={setProfileHeadline} location={profileLocation} setLocation={setProfileLocation} website={profileWebsite} setWebsite={setProfileWebsite} status={profileStatus} setStatus={setProfileStatus} photoBusy={profilePhotoBusy} photoFile={profilePhotoFile} onPhotoSelected={chooseProfilePhoto} onCancelPhoto={() => setProfilePhotoFile(null)} onSavePhoto={uploadProfilePhoto} onPreviewPhoto={setImagePreviewUrl} onSave={updateAccount} onExport={exportMyData} onLogout={signOutNow} />}
        {page === 'Admin' && isAdmin && <FirebaseAdminDashboard />}
        {page === 'Admin' && !isAdmin && <FirebaseEmpty icon={<ShieldCheck size={22} />} title="Admin access required" text="Your account is not configured for the admin dashboard." action="Back to feed" onAction={() => setPage('Feed')} />}
      </>}</main>
      <aside className="right-rail"><section className="side-section"><div className="section-title"><h3>People you may know</h3><button onClick={() => setPage('Friends')}>See all</button></div>{suggestedPeople.slice(suggestionOffset, suggestionOffset + 3).map((person) => <div className="suggested-person" key={person.id}><Avatar profile={person} /><div className="person-meta"><b>{nameOf(person)}</b><small>@{person.username}</small><span><Users size={12} /> SocialPulse member</span></div><button className="add-friend" title="Send friend request" onClick={() => requestFriend(person.id)}><UserPlus size={15} /></button></div>)}{!suggestedPeople.length && <p className="side-empty">Invite your people to see them here.</p>}<button className="view-more" onClick={() => { setSuggestionOffset((offset) => offset + 3 >= suggestedPeople.length ? 0 : offset + 3); setPage('Friends') }}>Discover people <ArrowRight size={14} /></button></section><section className="side-section online-section"><div className="section-title"><h3>Your friends</h3><span className="online-count">{friends.length} connected</span></div>{friends.slice(0, 4).map((person) => <button className="online-person" key={person.id} onClick={() => openChat(person)}><Avatar profile={person} size="small" /><span>{nameOf(person)}</span><MessageCircle size={15} /></button>)}{!friends.length && <p className="side-empty">Friend requests are the first step to your circle.</p>}</section><footer className="right-footer"><span>SocialPulse</span></footer></aside>
    </div>{toast && <div className="toast"><span className="toast-check"><Check size={14} /></span>{toast}<button onClick={() => setToast('')} aria-label="Dismiss"><X size={14} /></button></div>}{imagePreviewUrl && <div className="media-preview-backdrop" onClick={() => setImagePreviewUrl('')}><div className="media-preview-dialog" onClick={(event) => event.stopPropagation()}><button className="media-preview-close" onClick={() => setImagePreviewUrl('')} aria-label="Close photo preview"><X size={18} /></button><img src={imagePreviewUrl} alt="Full size photo preview" /></div></div>}{viewOncePhoto && <div className="media-preview-backdrop view-once-backdrop"><div className="media-preview-dialog view-once-dialog"><div className="view-once-heading"><span>View-once photo</span><button className="media-preview-close" onClick={() => setViewOncePhoto(null)} aria-label="Close view-once photo"><X size={18} /></button></div><img src={viewOncePhoto.url} alt="View-once photo" /><small>This photo is now marked as opened for your account.</small></div></div>}{call && <FirebaseCallModal key={call.callId} call={call} onAccept={acceptCall} onEnd={() => finishCall()} onToggleTrack={toggleCallTrack} version={callVersion} />}
  </div>
}

function FirebaseFeed({ posts, profile, stories, userId, savedIds, composer, setComposer, mediaFile, setMediaFile, gifUrl, setGifUrl, busy, onPublish, onCreateStory, onSave, onEditPost, onDeletePost, onReact, onCommentReact, commentDrafts, setCommentDrafts, expanded, setExpanded, onComment, onLoadComments, onLoadOlderComments, commentLoading, hasMore, loadingMore, onLoadMore, onMessage, setPage }) {
  const [showGifInput, setShowGifInput] = useState(false)
  const mediaPreviewUrl = useObjectUrl(mediaFile)
  return <>
    <div className="welcome-row"><div><span className="eyebrow">{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase()}</span><h1>Your people, your pulse <span>✦</span></h1><p>Real updates from your SocialPulse circle.</p></div><span className="feed-filter"><Sparkles size={15} /> Latest <ChevronDown size={15} /></span></div>
    <FirebaseStories stories={stories} profile={profile} onCreate={onCreateStory} />
    <form className="composer card cloud-composer" onSubmit={onPublish}><div className="composer-top"><Avatar profile={profile} /><textarea id="firebase-post-composer" value={composer} onChange={(event) => setComposer(event.target.value)} placeholder="What’s on your mind?" rows="2" maxLength="5000" /></div>{mediaFile && <div className="upload-preview"><span>{mediaFile.type.startsWith('video/') ? <Film size={15} /> : <Image size={15} />}</span><span>{mediaFile.name}</span><button type="button" onClick={() => setMediaFile(null)} aria-label="Remove attachment"><X size={14} /></button><div className="composer-media-preview">{mediaFile.type.startsWith('video/') ? <video src={mediaPreviewUrl} controls playsInline /> : <img src={mediaPreviewUrl} alt="Post attachment preview" />}</div></div>}{showGifInput && <label className="gif-url-field"><span>GIF link</span><input type="url" value={gifUrl} onChange={(event) => setGifUrl(event.target.value)} maxLength="2048" placeholder="Paste a GIF link that starts with https://" /></label>}{showGifInput && safeHttpsMediaUrl(gifUrl) && <img className="gif-link-preview" src={safeHttpsMediaUrl(gifUrl)} alt="GIF preview" /> }<div className="composer-bottom"><div className="composer-tools"><label className="composer-tool"><Image size={16} /> Photo or video<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={(event) => { const file = event.target.files?.[0]; if (file) { setMediaFile(file); setGifUrl('') }; event.target.value = '' }} /></label><button type="button" className={`composer-tool${showGifInput ? ' active' : ''}`} onClick={() => { setShowGifInput((value) => !value); setMediaFile(null); if (showGifInput) setGifUrl('') }}><Smile size={16} /> GIF</button><span className="text-post-note">Photos, GIFs, and short videos</span></div><button className="button-primary post-button" disabled={busy || (!composer.trim() && !mediaFile && !gifUrl.trim())}>{busy ? <><span className="button-spinner" /> Posting…</> : <><Send size={15} /> Post</>}</button></div></form>
    <div className="feed-heading"><h2>Community feed</h2><span>{posts.length} loaded</span></div>
    {posts.length ? <div className="post-list">{posts.map((post) => <FirebasePost key={post.id} post={post} owned={post.userId === userId} saved={savedIds.includes(post.id)} onSave={() => onSave(post.id)} onEditPost={onEditPost} onDeletePost={onDeletePost} onReact={(kind) => onReact(post, kind)} onCommentReact={(comment, kind) => onCommentReact(post, comment, kind)} commentDraft={commentDrafts[post.id] || ''} setCommentDraft={(value) => setCommentDrafts((current) => ({ ...current, [post.id]: value }))} expanded={expanded[post.id]} toggleExpanded={() => { const opening = !expanded[post.id]; setExpanded((current) => ({ ...current, [post.id]: opening })); if (opening && !post.commentsLoaded) onLoadComments(post.id) }} onComment={() => onComment(post.id)} onLoadComments={() => onLoadComments(post.id)} onLoadOlderComments={() => onLoadOlderComments(post.id)} commentsLoading={commentLoading[post.id]} onMessage={() => onMessage(post.author)} />)}</div> : <FirebaseEmpty icon={<MessageCircle size={22} />} title="Your feed is ready for a first post" text="Share a thought, or find friends to see their updates here." action="Find people" onAction={() => setPage('Friends')} />}
    {posts.length > 0 && hasMore && <button className="load-more-button" onClick={onLoadMore} disabled={loadingMore}>{loadingMore ? <><span className="button-spinner" /> Loading more…</> : 'Load older posts'}</button>}
  </>
}

function FirebaseStories({ stories, profile, onCreate }) {
  const [createOpen, setCreateOpen] = useState(false)
  const [draftFile, setDraftFile] = useState(null)
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [viewer, setViewer] = useState(null)
  const groups = [...stories.reduce((map, story) => {
    const group = map.get(story.userId) || { userId: story.userId, author: story.author, items: [] }
    group.items.push(story); map.set(story.userId, group); return map
  }, new Map()).values()].map((group) => ({ ...group, items: group.items.sort((a, b) => (timestampDate(a.createdAt)?.getTime() || 0) - (timestampDate(b.createdAt)?.getTime() || 0)) }))
  const ownGroup = groups.find((group) => group.userId === profile?.id)
  const openGroup = (group) => group?.items?.length && setViewer({ ...group, index: 0 })
  const submitStory = async (event) => {
    event.preventDefault()
    if (!draftFile) return
    setBusy(true)
    const created = await onCreate(draftFile, caption)
    setBusy(false)
    if (created) { setCreateOpen(false); setDraftFile(null); setCaption('') }
  }
  const story = viewer?.items?.[viewer.index]
  return <>
    <section className="stories-card card"><div className="stories-heading"><strong>Stories</strong><span>Photos and clips disappear after 24 hours</span></div><div className="stories-list"><div className="story-add-tile"><button className="story-person-button" onClick={() => ownGroup ? openGroup(ownGroup) : setCreateOpen(true)}><Avatar profile={profile} size="large" /><span>Your story</span></button><button className="story-add-button" onClick={() => setCreateOpen(true)} aria-label="Add a story"><Plus size={15} /></button></div>{groups.filter((group) => group.userId !== profile?.id).map((group) => <button className="story-person-button" key={group.userId} onClick={() => openGroup(group)}><span className="story-avatar-ring"><Avatar profile={group.author} size="large" /></span><span>{nameOf(group.author).split(' ')[0]}</span></button>)}</div></section>
    {createOpen && <div className="story-dialog-backdrop" role="presentation"><form className="story-dialog card" onSubmit={submitStory}><button type="button" className="icon-button story-dialog-close" aria-label="Close" onClick={() => { setCreateOpen(false); setDraftFile(null); setCaption('') }}><X size={16} /></button><span className="eyebrow">A MOMENT WITH YOUR PEOPLE</span><h2>Add to your story</h2><p>Your photo or short video will be visible for 24 hours.</p><label className="story-file-picker"><Camera size={18} />{draftFile ? draftFile.name : 'Choose a photo or video'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={(event) => { setDraftFile(event.target.files?.[0] || null); event.target.value = '' }} /></label><label className="story-caption-field"><span>Caption (optional)</span><input value={caption} onChange={(event) => setCaption(event.target.value)} maxLength="180" placeholder="Add a little context" /></label><button className="button-primary" disabled={busy || !draftFile}>{busy ? 'Uploading…' : 'Share story'}</button></form></div>}
    {story && <div className="story-viewer-backdrop" role="presentation" onClick={() => setViewer(null)}><section className="story-viewer" role="dialog" aria-label="Story" onClick={(event) => event.stopPropagation()}><div className="story-viewer-progress">{viewer.items.map((item, index) => <i key={item.id} className={index <= viewer.index ? 'active' : ''} />)}</div><header><Avatar profile={viewer.author} size="small" /><b>{nameOf(viewer.author)}</b><span>{dateLabel(story.createdAt)}</span><button onClick={() => setViewer(null)} aria-label="Close story"><X size={18} /></button></header>{story.mediaType === 'video' ? <video src={story.mediaUrl} controls autoPlay playsInline /> : <img src={story.mediaUrl} alt={story.caption || 'Story'} />}{story.caption && <p className="story-viewer-caption">{story.caption}</p>}<div className="story-viewer-nav"><button disabled={viewer.index === 0} onClick={() => setViewer((current) => ({ ...current, index: current.index - 1 }))}>Previous</button><button disabled={viewer.index >= viewer.items.length - 1} onClick={() => setViewer((current) => ({ ...current, index: current.index + 1 }))}>Next</button></div></section></div>}
  </>
}

function FirebaseReels({ reels, onReact }) {
  const playableReels = reels.filter((post) => post.mediaType === 'video' && post.mediaUrl)
  return <div className="reels-page"><div className="page-heading"><div><span className="eyebrow">SHORT VIDEOS FROM YOUR CIRCLE</span><h1>Reels</h1><p>Watch short clips shared by SocialPulse members.</p></div></div>{playableReels.length ? <div className="reels-list">{playableReels.map((post) => <article className="reel-card card" key={post.id}><video src={post.mediaUrl} controls playsInline preload="metadata" /><div className="reel-details"><Avatar profile={post.author} size="small" /><div><b>{nameOf(post.author)}</b><small>{post.body || 'A moment from your circle'}</small></div><button className={`reel-like${post.mine ? ' active' : ''}`} onClick={() => onReact(post)}><span>{post.mine ? '♥' : '♡'}</span>{post.reactionCount || 0}</button></div></article>)}</div> : <FirebaseEmpty icon={<Film size={22} />} title="No reels yet" text="Share a short video from the feed and it will appear here." />}</div>
}

function FirebasePost({ post, owned, saved, onSave, onEditPost, onDeletePost, onReact, onCommentReact, commentDraft, setCommentDraft, expanded, toggleExpanded, onComment, onLoadComments, onLoadOlderComments, commentsLoading, onMessage }) {
  const [picker, setPicker] = useState(false)
  const [commentPicker, setCommentPicker] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState(post.body || '')
  const [savingEdit, setSavingEdit] = useState(false)
  useEffect(() => { if (!editing) setEditBody(post.body || '') }, [post.body, editing])
  const saveEdit = async (event) => {
    event.preventDefault()
    setSavingEdit(true)
    const savedSuccessfully = await onEditPost(post.id, editBody)
    setSavingEdit(false)
    if (savedSuccessfully) setEditing(false)
  }
  const counts = new Map()
  post.reactions.forEach((reaction) => counts.set(reaction.kind, (counts.get(reaction.kind) || 0) + 1))
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  const totalReactions = post.reactionCount ?? post.reactions.length
  return <article className="post-card card">
    <header className="post-header"><div className="post-author"><Avatar profile={post.author} /><div><b>{nameOf(post.author)}</b><span>@{post.author?.username} <i>·</i> {dateLabel(post.createdAt)}{post.editedAt && ' · edited'}</span></div></div><div className="post-menu-wrap"><button className="icon-button post-menu" title="Post options" aria-label="Post options" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><MoreHorizontal size={19} /></button>{menuOpen && <div className="post-options-menu">{owned && <><button onClick={() => { setEditing(true); setMenuOpen(false) }}>Edit post</button><button className="danger-action" onClick={() => { setMenuOpen(false); onDeletePost(post.id) }}>Delete post</button></>}<button onClick={() => { setMenuOpen(false); onSave() }}><Bookmark size={14} />{saved ? 'Remove saved post' : 'Save post'}</button></div>}</div></header>
    {editing ? <form className="post-edit-form" onSubmit={saveEdit}><textarea value={editBody} onChange={(event) => setEditBody(event.target.value)} maxLength="5000" rows="4" aria-label="Edit post text" /><div><small>{editBody.length}/5000</small><button type="button" className="pending-button" onClick={() => { setEditing(false); setEditBody(post.body || '') }}>Cancel</button><button className="button-primary" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save changes'}</button></div></form> : post.body && <p className="post-text">{post.body}</p>}
    {post.mediaUrl && <div className={`post-media${post.mediaType === 'video' ? ' post-media-video' : ''}`}>{post.mediaType === 'video' ? <video src={post.mediaUrl} controls playsInline preload="metadata" /> : <img src={post.mediaUrl} alt={post.mediaType === 'gif' ? 'Shared GIF' : 'Shared photo'} loading="lazy" />}</div>}
    <div className="post-reaction-row"><span className="reaction-count">{top.map(([kind]) => <span key={kind}>{emojiFor(kind)}</span>)}<small>{totalReactions} {totalReactions === 1 ? 'reaction' : 'reactions'}</small></span><button className="comment-count" onClick={toggleExpanded}>{post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}</button></div>
    <div className="post-actions"><div className="reaction-action-wrap"><button className={`post-action${post.mine ? ' reacted' : ''}`} onClick={() => onReact(post.mine || 'Like')} onMouseEnter={() => setPicker(true)}><span className="action-emoji">{post.mine ? emojiFor(post.mine) : <ThumbsUp size={17} />}</span>{post.mine || 'Like'}</button>{picker && <div className="cloud-picker-wrap" onMouseEnter={() => setPicker(true)} onMouseLeave={() => setPicker(false)}><FirebaseReactionPicker onChoose={(kind) => { onReact(kind); setPicker(false) }} /></div>}</div><button className="post-action" onClick={toggleExpanded}><MessageCircle size={17} /> Comment</button><button className="post-action" onClick={onMessage}><Send size={16} /> Message</button></div>
    {expanded && <div className="comments-area"><div className="comments-summary">{post.commentsLoaded ? `Latest ${post.comments.length} of ${post.commentCount} comments` : 'Comments load when you open them'}</div>
      {commentsLoading && !post.comments.length && <p className="comments-loading">Loading comments…</p>}
      {post.comments.map((comment) => <div className="comment-row" key={comment.id}><Avatar profile={comment.author} size="small" /><div className="comment-content"><div className="comment-bubble"><b>{nameOf(comment.author)}</b><p>{comment.body}</p></div><div className="comment-tools"><div className="comment-reaction-wrap"><button className={comment.mine ? 'comment-reacted' : ''} onClick={() => onCommentReact(comment.mine || 'Like')} onMouseEnter={() => setCommentPicker(comment.id)}>{comment.mine ? emojiFor(comment.mine) : 'Like'}</button>{commentPicker === comment.id && <div className="cloud-picker-wrap" onMouseEnter={() => setCommentPicker(comment.id)} onMouseLeave={() => setCommentPicker(null)}><FirebaseReactionPicker small onChoose={(kind) => { onCommentReact(comment, kind); setCommentPicker(null) }} /></div>}</div><span>{dateLabel(comment.createdAt)}</span></div>{comment.reactionCount > 0 && <span className="comment-reaction-count">{comment.mine ? emojiFor(comment.mine) : '👍'} {comment.reactionCount}</span>}</div></div>)}
      {post.commentsLoaded && post.commentsHasMore && <button className="load-more-comments" disabled={commentsLoading} onClick={onLoadOlderComments}>{commentsLoading ? 'Loading…' : 'Load older comments'}</button>}
      <div className="comment-input-row"><Avatar profile={post.myProfile} size="small" /><form onSubmit={(event) => { event.preventDefault(); onComment() }}><input value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} placeholder="Write a comment…" maxLength="2000" /><button disabled={!commentDraft.trim()} aria-label="Send comment"><Send size={14} /></button></form></div>
    </div>}
  </article>
}

function FirebaseReactionPicker({ onChoose, small = false }) {
  return <div className={`reaction-picker${small ? ' reaction-picker-small' : ''}`}>{reactionOptions.map((reaction) => <button key={reaction.name} title={reaction.name} aria-label={reaction.name} onClick={() => onChoose(reaction.name)}>{reaction.emoji}</button>)}</div>
}

function FirebaseFriends({ userId, profiles, searchResults, accepted, incoming, outgoing, onRequest, onAccept, onDecline, onMessage, search, setSearch }) {
  const [tab, setTab] = useState('Discover')
  const friends = profiles.filter((person) => accepted.includes(person.id))
  const discoverSource = search.trim().length >= 2 ? searchResults : profiles
  const discover = discoverSource.filter((person) => person.id !== userId && !accepted.includes(person.id) && !incoming.some((row) => row.requesterId === person.id) && !outgoing.some((row) => row.addresseeId === person.id) && `${nameOf(person)} ${person.username}`.toLowerCase().includes(search.toLowerCase()))
  const cards = tab === 'Your friends' ? friends : discover
  return <div className="friends-page"><div className="page-heading"><div><span className="eyebrow">REAL PEOPLE, REAL CONNECTIONS</span><h1>Friends <span className="count-pill">{friends.length}</span></h1><p>Connect with people and share your everyday moments.</p></div></div><div className="friends-tabs"><button className={tab === 'Discover' ? 'active' : ''} onClick={() => setTab('Discover')}>Discover</button><button className={tab === 'Your friends' ? 'active' : ''} onClick={() => setTab('Your friends')}>Your friends</button><button className={tab === 'Requests' ? 'active' : ''} onClick={() => setTab('Requests')}>Requests {incoming.length ? <i>{incoming.length}</i> : null}</button></div>{tab === 'Discover' && <div className="friend-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search SocialPulse members" /></div>}{tab === 'Requests' ? incoming.length ? <div className="friend-grid">{incoming.map((request) => { const person = profiles.find((item) => item.id === request.requesterId); return <article className="friend-card card" key={request.id}><div className="friend-cover friend-cover-request" /><Avatar profile={person} size="large" /><div className="friend-info"><h3>{nameOf(person)}</h3><p>@{person?.username}</p><span>Friend request · {dateLabel(request.createdAt)}</span><div className="friend-actions"><button className="button-primary" onClick={() => onAccept(request)}><Check size={15} /> Accept</button><button className="pending-button" onClick={() => onDecline(request)}>Decline</button></div></div></article> })}</div> : <FirebaseEmpty icon={<Users size={22} />} title="No friend requests" text="New requests will show up here." /> : cards.length ? <div className="friend-grid">{cards.map((person) => { const pending = outgoing.some((row) => row.addresseeId === person.id); return <article className="friend-card card" key={person.id}><div className="friend-cover" /><Avatar profile={person} size="large" /><div className="friend-info"><h3>{nameOf(person)}</h3><p>@{person.username}</p><span>{person.statusText || person.bio || 'A SocialPulse member'}</span><div className="friend-actions">{tab === 'Your friends' ? <button className="button-primary" onClick={() => onMessage(person)}><MessageCircle size={15} /> Message</button> : <button className={pending ? 'pending-button' : 'button-primary'} onClick={() => !pending && onRequest(person.id)}>{pending ? <><Check size={15} /> Request sent</> : <><UserPlus size={15} /> Add friend</>}</button>}</div></div></article> })}</div> : <FirebaseEmpty icon={tab === 'Your friends' ? <Users size={22} /> : <Search size={22} />} title={tab === 'Your friends' ? 'Your circle is just getting started' : 'No members found'} text={tab === 'Your friends' ? 'Find people on SocialPulse and send them a friend request.' : 'Try another name or invite a friend to join.'} />}</div>
}

function FirebaseMessages({ conversations, active, setActive, messages, messagesHasMore, loadingOlder, onLoadOlder, userId, profileMap, onSend, onDeleteForEveryone, onViewOnce, onPreviewImage, onCall }) {
  const [attachment, setAttachment] = useState(null)
  const [viewOnce, setViewOnce] = useState(false)
  const [sending, setSending] = useState(false)
  const attachmentUrl = useObjectUrl(attachment)
  useEffect(() => { setAttachment(null); setViewOnce(false) }, [active?.id])
  const submit = async (event) => {
    setSending(true)
    const sent = await onSend(event, { file: attachment, viewOnce })
    setSending(false)
    if (sent) { setAttachment(null); setViewOnce(false) }
  }
  return <div className="messages-page"><div className="page-heading messages-heading"><div><span className="eyebrow">PRIVATE CONVERSATIONS</span><h1>Messages</h1><p>Messages update in real time between friends.</p></div></div><div className="messages-layout card"><div className="conversation-list">{conversations.map((conversation) => <button key={conversation.id} className={`conversation-item${active?.id === conversation.id ? ' active' : ''}`} onClick={() => setActive(conversation)}><Avatar profile={conversation.person} /><span className="conversation-copy"><b>{nameOf(conversation.person)}</b><small>Open conversation</small></span><ChevronRight size={15} /></button>)}{!conversations.length && <p className="conversation-empty">Your conversations will appear here after you message a friend.</p>}</div><section className="chat-panel">{active ? <><header className="chat-header"><Avatar profile={active.person} /><div><b>{nameOf(active.person)}</b><span>@{active.person?.username}</span></div><div className="chat-controls"><button className="icon-button" title="Voice call" onClick={() => onCall(active.person, 'voice')}><Phone size={18} /></button><button className="icon-button" title="Video call" onClick={() => onCall(active.person, 'video')}><Video size={19} /></button></div></header><div className="chat-history"><div className="chat-date">MESSAGES ARE CLOUD-SAVED</div>{messagesHasMore && <button className="load-older-messages" onClick={onLoadOlder} disabled={loadingOlder}>{loadingOlder ? 'Loading older messages…' : 'Load older messages'}</button>}{messages.map((message) => <div className={`message-line ${message.senderId === userId ? 'mine' : 'theirs'}`} key={message.id}>{message.senderId !== userId && <Avatar profile={profileMap.get(message.senderId)} size="tiny" />}<div className="message-bubble">{message.deletedForEveryone ? <p className="message-deleted">This message was deleted.</p> : <>{message.body && <p>{message.body}</p>}{message.mediaUrl && (message.viewOnce ? message.senderId === userId ? <span className="view-once-sent">◉ View-once photo sent</span> : <button className="view-once-open" onClick={() => onViewOnce(message)}>◉ Open view-once photo</button> : <button className="chat-photo-preview" onClick={() => onPreviewImage(message.mediaUrl)}><img src={message.mediaUrl} alt="Photo shared in chat" loading="lazy" /></button>)}</>}<div className="message-meta"><small>{timestampDate(message.createdAt)?.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) || 'Sending…'}</small>{message.senderId === userId && !message.deletedForEveryone && <button className="delete-message-button" onClick={() => onDeleteForEveryone(message)}>Delete for everyone</button>}</div></div></div>)}{!messages.length && <div className="empty-chat">Say hello to {nameOf(active.person)}.</div>}</div><form className="chat-compose" onSubmit={(event) => { event.preventDefault(); void submit(event) }}>{attachment && <div className="chat-attachment-preview"><img src={attachmentUrl} alt="Message photo preview" /><span>{viewOnce ? 'View once' : 'Photo preview'}</span><button type="button" onClick={() => { setAttachment(null); setViewOnce(false) }} aria-label="Remove photo"><X size={14} /></button></div>}<div className="chat-compose-row"><input name="message" placeholder={`Message ${nameOf(active.person)}…`} autoComplete="off" maxLength="5000" /><label className="chat-attach-button" title="Attach a photo"><Image size={17} /><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => { const file = event.target.files?.[0]; if (file) { setAttachment(file); setViewOnce(false) }; event.target.value = '' }} /></label><label className="view-once-toggle"><input type="checkbox" checked={viewOnce} disabled={!attachment} onChange={(event) => setViewOnce(event.target.checked)} />View once</label><button className="send-message" aria-label="Send message" disabled={sending}>{sending ? <span className="button-spinner" /> : <Send size={17} />}</button></div></form></> : <div className="empty-chat"><span className="empty-chat-icon"><MessageCircle size={24} /></span><b>Your messages</b><p>Choose a conversation or add a friend to get started.</p></div>}</section></div></div>
}

function FirebaseCalls({ friends, onCall }) {
  return <div className="calls-page"><div className="page-heading"><div><span className="eyebrow">A LITTLE CLOSER</span><h1>Calls</h1><p>Start a browser-to-browser call with an accepted friend.</p></div></div><div className="call-feature"><div className="call-feature-copy"><span className="feature-pill"><Video size={13} /> LIVE WEBRTC CALLS</span><h2>Some things are<br /><em>better said live.</em></h2><p>Voice and video connect directly between friends using your browser.</p>{friends.length ? <button className="button-primary" onClick={() => onCall(friends[0], 'video')}><Video size={16} /> Call {nameOf(friends[0]).split(' ')[0]}</button> : <span className="call-no-friends">Add a friend to start calling.</span>}</div><div className="call-illustration"><div className="call-orb call-orb-one" /><div className="call-orb call-orb-two" /><div className="call-people-icons"><span>✦</span><Video size={19} /></div><span className="call-wave wave-1">∿</span><span className="call-wave wave-2">∿</span></div></div><div className="calls-section-title"><h2>Available to call</h2></div><div className="recent-calls card">{friends.map((person) => <div className="recent-call" key={person.id}><Avatar profile={person} /><span className="recent-call-name"><b>{nameOf(person)}</b><small>@{person.username}</small></span><span className="call-direction"><ShieldCheck size={14} /> Friend</span><button className="icon-button" title={`Voice call ${nameOf(person)}`} onClick={() => onCall(person, 'voice')}><Phone size={17} /></button><button className="icon-button" title={`Video call ${nameOf(person)}`} onClick={() => onCall(person, 'video')}><Video size={18} /></button></div>)}{!friends.length && <div className="calls-empty">No friends to call yet. Accept or send a friend request first.</div>}</div><div className="call-security"><Info size={16} /> Some networks may need a TURN relay for calls to connect.</div></div>
}

function FirebaseSaved({ posts, onSave }) {
  return <div className="saved-page"><div className="page-heading"><div><span className="eyebrow">KEEP THE GOOD STUFF</span><h1>Saved posts</h1><p>Only you can see the posts you save.</p></div></div>{posts.length ? <div className="post-list">{posts.map((post) => <article className="saved-post card" key={post.id}><span className="saved-bookmark"><Bookmark size={17} fill="currentColor" /></span><div><b>{nameOf(post.author)}</b><span>{dateLabel(post.createdAt)}</span><p>{post.body}</p><button onClick={() => onSave(post.id)}>Remove from saved <X size={13} /></button></div></article>)}</div> : <FirebaseEmpty icon={<Bookmark size={22} />} title="Nothing saved yet" text="Save a post to find it here later." />}</div>
}

function FirebaseAdminDashboard() {
  const [dashboard, setDashboard] = useState(null)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      setLoading(true)
      setError('')
      apiRequest(`/api/admin/dashboard?search=${encodeURIComponent(search.trim())}`)
        .then((result) => { if (active) setDashboard(result) })
        .catch((requestError) => { if (active) setError(requestError.message || 'Could not load the admin dashboard.') })
        .finally(() => { if (active) setLoading(false) })
    }, 180)
    return () => { active = false; clearTimeout(timer) }
  }, [search])

  const stats = dashboard?.stats || {}
  const cards = [
    { label: 'Registered users', value: stats.users, icon: Users },
    { label: 'Posts', value: stats.posts, icon: Activity },
    { label: 'Active stories', value: stats.activeStories, icon: Film },
    { label: 'Messages', value: stats.messages, icon: MessageCircle },
  ]
  return <div className="admin-page"><div className="page-heading admin-heading"><div><span className="eyebrow">SOCIALPULSE OPERATIONS</span><h1>Admin dashboard</h1><p>Account and community activity at a glance.</p></div><span className="admin-readonly-pill"><ShieldCheck size={14} /> Admin access</span></div>{error && <div className="admin-error" role="alert">{error}</div>}<div className="admin-stat-grid">{cards.map(({ label, value, icon: Icon }) => <article className="admin-stat-card card" key={label}><span className="admin-stat-icon"><Icon size={17} /></span><div><small>{label}</small><strong>{Number(value || 0).toLocaleString()}</strong></div></article>)}</div><div className="admin-content-grid"><section className="admin-panel card"><header><div><h2>Members</h2><p>Newest accounts</p></div><label className="admin-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email" /></label></header>{loading && !dashboard ? <p className="admin-loading">Loading dashboard…</p> : dashboard?.users?.length ? <div className="admin-user-list">{dashboard.users.map((member) => <article className="admin-user-row" key={member.id}><span className="admin-user-avatar">{String(member.displayName || 'M').trim().slice(0, 1).toUpperCase()}</span><span className="admin-user-copy"><b>{member.displayName || 'SocialPulse member'}</b><small>{member.email}</small></span><time>{dateLabel(member.createdAt)}</time></article>)}</div> : <p className="admin-empty">No matching accounts.</p>}{loading && dashboard && <small className="admin-refreshing">Updating…</small>}</section><section className="admin-panel card"><header><div><h2>Recent posts</h2><p>Latest community posts</p></div><span className="admin-post-count">{dashboard?.posts?.length || 0} shown</span></header>{dashboard?.posts?.length ? <div className="admin-post-list">{dashboard.posts.map((post) => <article className="admin-post-row" key={post.id}><div className="admin-post-meta"><b>{post.authorName || post.authorEmail || 'SocialPulse member'}</b><time>{dateLabel(post.createdAt)}</time></div>{post.body && <p>{post.body}</p>}{post.mediaUrl && <a href={safeHttpsMediaUrl(post.mediaUrl) || undefined} target="_blank" rel="noreferrer">{post.mediaType === 'video' ? 'Open shared video' : 'Open shared image'} <ArrowRight size={13} /></a>}</article>)}</div> : <p className="admin-empty">No posts to show.</p>}</section></div></div>
}

function FirebaseProfile({ profile, user, profilePosts, editOpen, setEditOpen, name, setName, bio, setBio, headline, setHeadline, location, setLocation, website, setWebsite, status, setStatus, photoBusy, photoFile, onPhotoSelected, onCancelPhoto, onSavePhoto, onPreviewPhoto, onSave, onExport, onLogout }) {
  const photoDraftUrl = useObjectUrl(photoFile)
  return <div className="profile-page"><div className="page-heading"><div><span className="eyebrow">YOUR SOCIALPULSE ACCOUNT</span><h1>Profile</h1><p>Manage how you show up in your circle.</p></div><button className="pending-button" onClick={onLogout}><LogOut size={15} /> Log out</button></div><div className="profile-card card"><div className="profile-cover" /><button className="profile-avatar-preview" onClick={() => profile?.avatarUrl && onPreviewPhoto(profile.avatarUrl)} title={profile?.avatarUrl ? 'Preview profile photo' : undefined}>{photoDraftUrl ? <img src={photoDraftUrl} alt="New profile photo preview" /> : <Avatar profile={profile} size="profile" />}</button><div className="profile-content"><h2>{nameOf(profile)}</h2><span>@{profile?.username}</span>{profile?.statusText && <span className="profile-status">✦ {profile.statusText}</span>}{profile?.headline && <b className="profile-headline">{profile.headline}</b>}<p>{profile?.bio || 'Add a short bio so friends can get to know you.'}</p>{profile?.location && <span className="profile-detail">📍 {profile.location}</span>}{profile?.website && <a className="profile-detail profile-website" href={profile.website} target="_blank" rel="noreferrer">{profile.website}</a>}<div className="profile-buttons"><label className={`profile-photo-button${photoBusy ? ' busy' : ''}`}><Camera size={15} />{photoBusy ? 'Uploading…' : 'Choose photo'}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={photoBusy} onChange={(event) => { const file = event.target.files?.[0]; if (file) onPhotoSelected(file); event.target.value = '' }} /></label><button className="button-primary" onClick={() => setEditOpen((value) => !value)}>{editOpen ? 'Cancel' : 'Edit profile'}</button><button className="pending-button" type="button" onClick={onExport}>Export profile &amp; posts</button></div>{photoFile && <div className="profile-photo-review"><img src={photoDraftUrl} alt="Selected profile photo preview" /><div><b>Preview your new profile photo</b><small>{photoFile.name}</small></div><button type="button" className="pending-button" onClick={onCancelPhoto}>Cancel</button><button type="button" className="button-primary" disabled={photoBusy} onClick={onSavePhoto}>{photoBusy ? 'Uploading…' : 'Save photo'}</button></div>}</div>{editOpen && <form className="profile-edit-form" onSubmit={onSave}><label>Display name<input value={name} onChange={(event) => setName(event.target.value)} required minLength="2" maxLength="80" /></label><label>Status<input value={status} onChange={(event) => setStatus(event.target.value)} maxLength="80" placeholder="What are you up to?" /></label><label>Headline<input value={headline} onChange={(event) => setHeadline(event.target.value)} maxLength="120" placeholder="What do you do or love?" /></label><label>Bio<textarea value={bio} onChange={(event) => setBio(event.target.value)} rows="3" maxLength="180" /></label><label>Location<input value={location} onChange={(event) => setLocation(event.target.value)} maxLength="80" placeholder="City or region" /></label><label>Website<input type="url" value={website} onChange={(event) => setWebsite(event.target.value)} maxLength="200" placeholder="https://example.com" /></label><small className="profile-validation-hint">Use an HTTPS website link. Your email stays in your account and is not shown on your public profile.</small><button className="button-primary">Save profile</button></form>}<div className="profile-account-row"><span><b>Sign-in email</b><small>{user.email}</small></span></div></div><section className="profile-posts card"><h2>Your posts <small>{profilePosts.length}</small></h2>{profilePosts.length ? profilePosts.map((post) => <article key={post.id} className="profile-post-row"><span>{dateLabel(post.createdAt)}</span>{post.body && <p>{post.body}</p>}{post.mediaUrl && (post.mediaType === 'video' ? <video src={post.mediaUrl} controls playsInline preload="metadata" /> : <img src={post.mediaUrl} alt="Your post" loading="lazy" />)}</article>) : <p>You haven’t shared a post yet.</p>}</section></div>
}

function FirebaseCallModal({ call, onAccept, onEnd, onToggleTrack, version }) {
  const remoteRef = useRef(null)
  const localRef = useRef(null)
  useEffect(() => { if (remoteRef.current && call.remoteStream) remoteRef.current.srcObject = call.remoteStream }, [call.remoteStream])
  useEffect(() => { if (localRef.current && call.localStream) localRef.current.srcObject = call.localStream }, [call.localStream, version])
  const connected = call.connectionState === 'connected'
  return <div className={`call-overlay${call.mode === 'video' ? ' call-overlay-video' : ''}`}><div className={`call-modal${call.mode === 'video' && call.remoteStream ? ' active-video-call' : ''}`}><button className="call-close" onClick={onEnd} aria-label="End call"><X size={19} /></button>{call.mode === 'video' && call.remoteStream ? <video className="remote-call-video" ref={remoteRef} autoPlay playsInline /> : <div className="call-person-photo"><Avatar profile={call.person} size="call" /></div>}{call.mode === 'video' && call.localStream && <div className="self-preview"><video ref={localRef} autoPlay playsInline muted /><span>You</span></div>}<span className="call-status"><i className={connected ? 'call-connected' : ''} />{call.incoming ? 'Incoming' : connected ? 'Connected' : 'Connecting'} · {call.mode === 'video' ? 'video call' : 'voice call'}</span><h2>{nameOf(call.person)}</h2><p>{call.incoming ? 'Your friend is calling you.' : connected ? 'You’re connected.' : call.connectionState === 'failed' ? 'This network could not establish a direct call.' : 'Waiting for your friend to connect…'}</p>{call.incoming ? <div className="incoming-call-actions"><button className="end-call" onClick={onEnd}><PhoneOff size={19} /><small>Decline</small></button><button className="accept-call" onClick={onAccept}><Phone size={19} /><small>Accept</small></button></div> : <div className="call-controls"><button onClick={() => onToggleTrack('audio')}><Mic size={20} /><small>Mute</small></button>{call.mode === 'video' && <button onClick={() => onToggleTrack('video')}><Video size={20} /><small>Camera</small></button>}<button className="end-call" onClick={onEnd}><PhoneOff size={20} /><small>End call</small></button></div>}<div className="call-encryption"><ShieldCheck size={14} /> Direct WebRTC connection</div></div></div>
}

function FirebaseEmpty({ icon, title, text, action, onAction }) {
  return <div className="empty-saved card"><span>{icon}</span><h2>{title}</h2><p>{text}</p>{action && <button className="button-primary" onClick={onAction}>{action} <ArrowRight size={15} /></button>}</div>
}
