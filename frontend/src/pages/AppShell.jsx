import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, Ban, Bell, BellOff, Bluetooth, Bookmark, Camera, Check, CheckCheck, ChevronDown, ChevronRight,
  CircleHelp, Copy, Film, Flag, Globe, Grid3X3, Headphones, Heart, Home, Image, Info, List, Lock, LogOut, Maximize2, Menu,
  MessageCircle, MessageSquareWarning, Mic, MicOff, Minimize2, MonitorOff, MonitorSmartphone, MonitorUp, Moon, MoreHorizontal, Pencil, Phone, PhoneMissed, PhoneOff, Plus, Repeat2, Search,
  Send, Settings, Shield, ShieldCheck, Smartphone, Smile, Sparkles, Sun, SwitchCamera, ThumbsUp, Timer, Trash2, Type,
  UserCheck, UserPlus, UserRound, Users, Video, VideoOff, Volume2, VolumeX, Wand2, X,
} from 'lucide-react'
import {
  changePassword, deleteAccount, requestEmailVerification, signOut, updateProfile,
} from '../lib/auth'
import {
  addDoc, batchHydratePosts, collection, db, deleteDoc, doc, endAt,
  getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, startAfter, startAt, Timestamp, updateDoc, where,
} from '../lib/documentDb'
import { uploadCloudinaryFile } from '../lib/cloudinary'
import { apiRequest } from '../lib/api'
import {
  getDeviceNotificationPermission, isDeviceNotificationEnabled, isDeviceNotificationSupported,
  registerNotificationServiceWorker, requestDeviceNotificationPermission,
  sendTestDeviceNotification, setDeviceNotificationEnabled, showDeviceNotification,
} from '../lib/deviceNotifications'
import {
  asProfile, COMMENT_PAGE_SIZE, dateLabel, emojiFor, FEED_PAGE_SIZE, friendlyError,
  initialsOf, mediaKindForFile, nameOf, normalizeDisplayName, pairId, reactionOptions,
  safeHttpsMediaUrl, safeWebsiteValue, shapeProfile, timestampDate, videoDurationOf,
} from '../lib/utils'
import { Avatar, Brand, ConfirmModal, EmptyState, FeedSkeleton, useObjectUrl } from '../components/UI'
import { ReportModal } from '../components/ReportModal'

const CameraCreateModal = lazy(() => import('../components/CameraCreateModal').then((m) => ({ default: m.CameraCreateModal })))
const ImageEditorModal = lazy(() => import('../components/ImageEditorModal').then((m) => ({ default: m.ImageEditorModal })))
const AccountSwitcherModal = lazy(() => import('../components/AccountSwitcherModal').then((m) => ({ default: m.AccountSwitcherModal })))

function pageFromPath(pathname) {
  if (pathname.startsWith('/profile/')) return 'UserProfile'
  const seg = pathname.split('/')[1] || 'feed'
  const map = {
    feed: 'Feed', reels: 'Reels', friends: 'Friends', followers: 'Friends', following: 'Friends', people: 'Friends',
    messages: 'Messages', calls: 'Calls', saved: 'Saved', profile: 'Profile', notifications: 'Notifications',
    search: 'Search', settings: 'Settings', 'privacy-settings': 'Settings',
  }
  return map[seg] || 'Feed'
}

export function AppShell({ user, pathname, onNavigate, onFlash, theme, themeMode = 'system', setThemeMode, setTheme, toggleTheme, accentTheme, setAccentTheme }) {
  const page = pageFromPath(pathname)
  const viewingUserId = page === 'UserProfile' ? pathname.split('/')[2] : null

  const [isAdmin, setIsAdmin] = useState(false)
  const [profile, setProfile] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [searchMatches, setSearchMatches] = useState([])
  const [posts, setPosts] = useState([])
  const [myPosts, setMyPosts] = useState([])
  const [savedPosts, setSavedPosts] = useState([])
  const [reels, setReels] = useState([])
  const [stories, setStories] = useState([])
  const [feedHasMore, setFeedHasMore] = useState(false)
  const [loadingMorePosts, setLoadingMorePosts] = useState(false)
  const [commentLoading, setCommentLoading] = useState({})
  const [friendRequests, setFriendRequests] = useState([])
  const [follows, setFollows] = useState([])
  const [followVersion, setFollowVersion] = useState(0)
  const [blocks, setBlocks] = useState([])
  const [conversations, setConversations] = useState([])
  const [savedIds, setSavedIds] = useState([])
  const [notifications, setNotifications] = useState([])
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [activeConversation, setActiveConversation] = useState(null)
  const [messages, setMessages] = useState([])
  const [unreadByConv, setUnreadByConv] = useState({})
  const [viewOncePhoto, setViewOncePhoto] = useState(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState('')
  const [messagesHasMore, setMessagesHasMore] = useState(false)
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false)
  const [composer, setComposer] = useState('')
  const [postVisibility, setPostVisibility] = useState('public')
  const [postMediaFile, setPostMediaFile] = useState(null)
  const [postGifUrl, setPostGifUrl] = useState('')
  const [commentDrafts, setCommentDrafts] = useState({})
  const [expanded, setExpanded] = useState({})
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [loadingData, setLoadingData] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [call, setCall] = useState(null)
  const [callVersion, setCallVersion] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [deviceNotifPermission, setDeviceNotifPermission] = useState(getDeviceNotificationPermission)
  const [deviceNotifEnabled, setDeviceNotifEnabled] = useState(isDeviceNotificationEnabled)
  const seenNotifIdsRef = useRef(new Set())
  const notifsSeededRef = useRef(false)
  const openNotificationRef = useRef(null)
  const [highlightedPostId, setHighlightedPostId] = useState(null)
  const [friendsTab, setFriendsTab] = useState('Discover')
  const [reportTarget, setReportTarget] = useState(null)
  const [confirmState, setConfirmState] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [pillSliding, setPillSliding] = useState(false)
  const pillIndex = Math.max(0, ['Feed', 'Reels', 'Messages', 'Search', 'Profile'].indexOf(page))

  useEffect(() => {
    setPillSliding(true)
    const timer = window.setTimeout(() => setPillSliding(false), 520)
    return () => window.clearTimeout(timer)
  }, [pillIndex])

  const feedCursorRef = useRef(null)
  const commentCursorsRef = useRef(new Map())
  const messageCursorsRef = useRef(new Map())
  const messagesCacheRef = useRef(new Map())
  const [hiddenConvIds, setHiddenConvIds] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem(`socialpulse.hiddenConvs.${user.uid}`) || '[]') } catch { return [] }
  })
  const activeMessageConversationRef = useRef(null)
  const profileMap = useMemo(() => new Map([...profiles, ...searchMatches].map((item) => [item.id, item])), [profiles, searchMatches])
  const blockedIds = useMemo(() => new Set(blocks.map((b) => b.blockedId)), [blocks])
  const acceptedFriends = useMemo(() => friendRequests.filter((row) => row.status === 'accepted').map((row) => row.requesterId === user.uid ? row.addresseeId : row.requesterId), [friendRequests, user.uid])
  const myFollows = useMemo(() => follows.filter((f) => f.followerId === user.uid), [follows, user.uid])
  const myFollowingIds = useMemo(() => follows.filter((f) => f.followerId === user.uid && f.status === 'accepted').map((f) => f.followingId), [follows, user.uid])
  const myFollowerIds = useMemo(() => follows.filter((f) => f.followingId === user.uid && f.status === 'accepted').map((f) => f.followerId), [follows, user.uid])
  const inboundFollowRequests = useMemo(() => follows.filter((f) => f.followingId === user.uid && f.status === 'pending'), [follows, user.uid])
  const incomingFollowUserIds = useMemo(() => new Set(follows.filter((f) => f.followingId === user.uid).map((f) => f.followerId)), [follows, user.uid])
  const inboundRequests = useMemo(() => friendRequests.filter((row) => row.status === 'pending' && row.addresseeId === user.uid && !incomingFollowUserIds.has(row.requesterId)), [friendRequests, user.uid, incomingFollowUserIds])
  const mutualIds = useMemo(() => {
    const followerSet = new Set(myFollowerIds)
    const fromFollows = myFollowingIds.filter((id) => followerSet.has(id))
    return [...new Set([...acceptedFriends, ...fromFollows])]
  }, [acceptedFriends, myFollowerIds, myFollowingIds])
  const suggestedPeople = useMemo(() => profiles.filter((item) => item.id !== user.uid && !blockedIds.has(item.id) && !myFollows.some((f) => f.followingId === item.id)), [profiles, user.uid, blockedIds, myFollows])
  const totalUnreadMessages = useMemo(() => Object.values(unreadByConv).reduce((sum, n) => sum + n, 0), [unreadByConv])

  const profileRef = useRef(profile)
  const profileMapRef = useRef(profileMap)
  const callRef = useRef(null)
  const peerRef = useRef(null)
  const extraPeersRef = useRef(new Map())
  const localStreamRef = useRef(null)
  const screenStreamRef = useRef(null)
  const remoteStreamRef = useRef(null)
  const pendingIceRef = useRef(new Map())
  const processedSignalsRef = useRef(new Set())
  profileRef.current = profile
  profileMapRef.current = profileMap
  callRef.current = call

  const pushNotification = useCallback((recipientId, type, title, body, targetType, targetId) => {
    if (!recipientId || recipientId === user.uid) return
    apiRequest('/api/notifications', {
      method: 'POST',
      body: { recipientId, type, title, body, targetType, targetId },
    }).catch(() => {})
  }, [user.uid])

  const enableDeviceNotifications = useCallback(async () => {
    const result = await requestDeviceNotificationPermission()
    setDeviceNotifPermission(result.permission)
    if (result.granted) {
      setDeviceNotifEnabled(true)
      onFlash('Device notifications enabled for all alerts.')
      sendTestDeviceNotification().catch(() => {})
    } else if (result.permission === 'denied') {
      onFlash('Notifications are blocked in your browser settings. Allow them for this site to receive alerts.', 'error')
    } else if (result.permission === 'unsupported') {
      onFlash('This browser does not support device notifications.', 'error')
    }
    return result
  }, [onFlash])

  const toggleDeviceNotifications = useCallback(async (nextEnabled) => {
    if (nextEnabled) {
      if (getDeviceNotificationPermission() !== 'granted') {
        await enableDeviceNotifications()
        return
      }
      setDeviceNotificationEnabled(true)
      setDeviceNotifEnabled(true)
      onFlash('Device notifications turned on.')
    } else {
      setDeviceNotificationEnabled(false)
      setDeviceNotifEnabled(false)
      onFlash('Device notifications paused.')
    }
  }, [enableDeviceNotifications, onFlash])

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined
    if (getDeviceNotificationPermission() === 'granted') {
      registerNotificationServiceWorker()
    }
    const onMessage = (event) => {
      if (event.data?.type !== 'socialpulse:open-notification') return
      if (event.data.notification) {
        openNotificationRef.current?.(event.data.notification)
      } else if (event.data.url) {
        onNavigate(event.data.url)
      }
    }
    navigator.serviceWorker.addEventListener?.('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener?.('message', onMessage)
  }, [onNavigate])

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiRequest('/api/notifications?limit=40')
      const list = res.notifications || []
      if (!notifsSeededRef.current) {
        list.forEach((item) => { if (item?.id) seenNotifIdsRef.current.add(item.id) })
        notifsSeededRef.current = true
      } else {
        const fresh = list.filter((item) => item?.id && !item.read && !seenNotifIdsRef.current.has(item.id))
        list.forEach((item) => { if (item?.id) seenNotifIdsRef.current.add(item.id) })
        fresh.slice(0, 5).forEach((item) => {
          showDeviceNotification({
            id: item.id,
            title: item.title || 'SocialPulse',
            body: item.body || '',
            tag: `notif-${item.id}`,
            notification: item,
            onClick: (clicked) => { if (clicked) openNotificationRef.current?.(clicked) },
          }).catch(() => {})
        })
      }
      setNotifications(list)
      setUnreadNotifications(Number(res.unreadCount) || 0)
    } catch { /* silent background poll */ }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest('/api/admin/access')
      .then((res) => { if (active) setIsAdmin(Boolean(res.allowed)) })
      .catch(() => { if (active) setIsAdmin(false) })
    return () => { active = false }
  }, [user.uid])

  useEffect(() => {
    if (!viewOncePhoto) return undefined
    const timer = setTimeout(() => setViewOncePhoto(null), 15000)
    return () => clearTimeout(timer)
  }, [viewOncePhoto])

  const ensureProfile = useCallback(async () => {
    const profileRef = doc(db, 'profiles', user.uid)
    const existing = await getDoc(profileRef)
    if (existing.exists()) {
      const data = existing.data()
      return shapeProfile(existing.id, data)
    }
    const rawName = user.displayName || user.email?.split('@')[0] || 'Member'
    const safeName = normalizeDisplayName(rawName).slice(0, 80) || 'Member'
    const username = `${(user.email?.split('@')[0] || 'member').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'member'}_${user.uid.slice(0, 7)}`
    const created = {
      uid: user.uid, displayName: safeName, displayNameKey: safeName.toLowerCase(),
      username, usernameKey: username.toLowerCase(), bio: '', headline: '', location: '', website: '', statusText: '',
      isPrivate: false, messagePrivacy: 'friends', showActivity: true, createdAt: serverTimestamp(),
    }
    await setDoc(profileRef, created)
    return shapeProfile(user.uid, created)
  }, [user.uid, user.displayName, user.email])

  /** Uses single /api/data/batch-hydrate call instead of 80+ N+1 queries! */
  const hydratePosts = useCallback(async (postsRaw, profileRows, myProfile) => {
    const missingProfiles = [...new Set(postsRaw.map((post) => post.userId))].filter((id) => !profileRows.has(id))
    const fetchedProfiles = await Promise.all(missingProfiles.map((id) => getDoc(doc(db, 'profiles', id)).then(asProfile).catch(() => null)))
    fetchedProfiles.filter(Boolean).forEach((item) => profileRows.set(item.id, item))

    const engagementMap = await batchHydratePosts(postsRaw.map((p) => p.id)).catch(() => ({}))
    return postsRaw.map((post) => {
      const eng = engagementMap[post.id] || { reactionCount: 0, mine: null, reactions: [], commentCount: 0 }
      return {
        ...post,
        author: profileRows.get(post.userId),
        myProfile,
        reactions: eng.reactions || [],
        reactionCount: Number(eng.reactionCount) || 0,
        mine: eng.mine || null,
        comments: [],
        commentsLoaded: false,
        commentCount: Number(eng.commentCount) || 0,
      }
    })
  }, [])

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) { setLoadingData(true); setLoadError('') }
    try {
      // Phase 1 — critical path queries so the Feed renders immediately after login.
      const [myProfile, postSnapshot, peopleSnapshot, storySnapshot, sentSnapshot, receivedSnapshot, conversationSnapshot] = await Promise.all([
        ensureProfile(),
        getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(FEED_PAGE_SIZE))),
        getDocs(query(collection(db, 'profiles'), orderBy('createdAt', 'desc'), limit(60))),
        getDocs(query(collection(db, 'stories'), where('expiresAt', '>', Timestamp.now()), orderBy('expiresAt', 'asc'), limit(100))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'friendRequests'), where('requesterId', '==', user.uid), limit(200))),
        getDocs(query(collection(db, 'friendRequests'), where('addresseeId', '==', user.uid), limit(200))),
        getDocs(query(collection(db, 'conversations'), where('userIds', 'array-contains', user.uid), limit(100))),
      ])

      const allRequests = [...sentSnapshot.docs, ...receivedSnapshot.docs].map((s) => ({ id: s.id, ...s.data() }))
      const profileRows = new Map(peopleSnapshot.docs.map((s) => [s.id, shapeProfile(s.id, s.data())]))
      profileRows.set(myProfile.id, myProfile)

      const postsRaw = postSnapshot.docs.map((s) => ({ id: s.id, ...s.data() }))
      const conversationsRaw = conversationSnapshot.docs.map((s) => ({ id: s.id, ...s.data() }))

      const linkedIds = [...new Set([
        ...allRequests.flatMap((r) => [r.requesterId, r.addresseeId]),
        ...conversationsRaw.flatMap((r) => r.userIds || []),
      ])].filter((id) => id !== user.uid && !profileRows.has(id))
      if (linkedIds.length) {
        const linkedProfiles = await Promise.all(linkedIds.slice(0, 20).map((id) => getDoc(doc(db, 'profiles', id)).then(asProfile).catch(() => null)))
        linkedProfiles.filter(Boolean).forEach((item) => profileRows.set(item.id, item))
      }

      const shapedPosts = await hydratePosts(postsRaw, profileRows, myProfile)
      const requestsById = new Map(allRequests.map((item) => [item.id, item]))
      const mappedConversations = conversationsRaw
        .map((c) => ({ ...c, person: profileRows.get((c.userIds || []).find((id) => id !== user.uid)) }))
        .sort((a, b) => (timestampDate(b.createdAt)?.getTime() || 0) - (timestampDate(a.createdAt)?.getTime() || 0))

      setProfile(myProfile)
      setProfiles([...profileRows.values()])
      setStories(storySnapshot.docs.map((s) => ({ id: s.id, ...s.data(), author: profileRows.get(s.data().userId) || null })))

      if (showLoading) {
        feedCursorRef.current = postSnapshot.docs.at(-1) || null
        setFeedHasMore(postSnapshot.docs.length === FEED_PAGE_SIZE)
        setPosts(shapedPosts)
      } else {
        setPosts((current) => {
          const refreshedIds = new Set(shapedPosts.map((p) => p.id))
          const byId = new Map(current.map((p) => [p.id, p]))
          const refreshed = shapedPosts.map((p) => {
            const old = byId.get(p.id)
            return old?.commentsLoaded ? { ...p, comments: old.comments, commentsLoaded: true, commentsHasMore: old.commentsHasMore } : p
          })
          return [...refreshed, ...current.filter((p) => !refreshedIds.has(p.id))]
        })
      }
      setFriendRequests([...requestsById.values()])
      setConversations(mappedConversations)
      // Unblock UI right after Phase 1 so login feels instant.
      if (showLoading) setLoadingData(false)

      // Phase 2 — hydrate secondary views & notifications in the background (non-blocking).
      Promise.all([
        getDocs(query(collection(db, 'posts'), where('userId', '==', user.uid), orderBy('createdAt', 'desc'), limit(100))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'follows'), limit(500))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'blocks'), limit(200))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'profiles', user.uid, 'savedPosts'), orderBy('savedAt', 'desc'), limit(200))).catch(() => ({ docs: [] })),
        getDocs(query(collection(db, 'posts'), where('mediaType', '==', 'video'), limit(50))).catch(() => ({ docs: [] })),
        loadNotifications(),
      ]).then(async ([ownPostSnapshot, followSnap, blockSnap, savedSnapshot, reelSnapshot]) => {
        setMyPosts(ownPostSnapshot.docs.map((s) => ({ id: s.id, ...s.data(), author: myProfile })))
        setFollows(followSnap.docs.map((s) => ({ id: s.id, ...s.data() })))
        setBlocks(blockSnap.docs.map((s) => ({ id: s.id, ...s.data() })))
        setSavedIds(savedSnapshot.docs.map((s) => s.id))
        const reelDocs = reelSnapshot.docs.map((s) => ({ id: s.id, ...s.data() }))
        if (reelDocs.length) {
          const shapedReels = await hydratePosts(reelDocs, profileRows, myProfile)
          setReels(shapedReels.sort((a, b) => (timestampDate(b.createdAt)?.getTime() || 0) - (timestampDate(a.createdAt)?.getTime() || 0)))
        } else {
          setReels([])
        }
      }).catch(() => {})

      // Defer unread badge checks slightly and cap to top 8 recent chats to avoid request storms.
      if (mappedConversations.length) {
        window.setTimeout(() => {
          Promise.all(
            mappedConversations.slice(0, 8).map(async (conv) => {
              try {
                const snap = await getDocs(query(collection(db, 'conversations', conv.id, 'messages'), orderBy('createdAt', 'desc'), limit(20)))
                const unread = snap.docs.filter((d) => {
                  const data = d.data()
                  return data.senderId !== user.uid && !data.deletedForEveryone && !(Array.isArray(data.readBy) && data.readBy.includes(user.uid))
                }).length
                return [conv.id, unread]
              } catch {
                return [conv.id, 0]
              }
            }),
          ).then((entries) => {
            setUnreadByConv((prev) => ({ ...prev, ...Object.fromEntries(entries) }))
          })
        }, 400)
      }
    } catch (error) {
      const msg = friendlyError(error)
      if (showLoading) setLoadError(msg)
      else onFlash(msg, 'error')
      if (showLoading) setLoadingData(false)
    }
  }, [user.uid, ensureProfile, hydratePosts, loadNotifications, onFlash])

  // Load saved posts reliably by ID (fixes bug F4 where older saved posts vanished!)
  useEffect(() => {
    if (page !== 'Saved' || !savedIds.length) { if (page === 'Saved') setSavedPosts([]); return }
    let active = true
    Promise.all(savedIds.map((id) => getDoc(doc(db, 'posts', id)).catch(() => null)))
      .then((snaps) => {
        if (!active) return
        const found = snaps.filter((s) => s?.exists?.()).map((s) => ({
          id: s.id, ...s.data(), author: profileMapRef.current.get(s.data().userId),
        }))
        setSavedPosts(found)
      })
    return () => { active = false }
  }, [page, savedIds])

  useEffect(() => { loadData(true) }, [loadData])

  // Global swipe-down pull-to-refresh: reload all live data smoothly without losing route/state.
  useEffect(() => {
    const onPullRefresh = (event) => {
      event.preventDefault()
      setFollowVersion((v) => v + 1)
      Promise.resolve(loadData(false))
        .then(() => onFlash('Refreshed.'))
        .catch(() => {})
        .finally(() => {
          event.detail?.done?.()
        })
    }
    window.addEventListener('socialpulse:ptr-refresh', onPullRefresh)
    return () => window.removeEventListener('socialpulse:ptr-refresh', onPullRefresh)
  }, [loadData, onFlash])

  // Ask for notification permission automatically on first start (web/PWA & fallback on first tap).
  useEffect(() => {
    if (!isDeviceNotificationSupported()) return undefined
    const promptKey = 'socialpulse.notifPrompted'
    const alreadyPrompted = (() => {
      try { return window.localStorage.getItem(promptKey) === '1' } catch { return false }
    })()
    if (alreadyPrompted) return undefined
    if (getDeviceNotificationPermission() !== 'default') {
      try { window.localStorage.setItem(promptKey, '1') } catch { /* ignore */ }
      return undefined
    }

    let cancelled = false
    const markPrompted = () => {
      try { window.localStorage.setItem(promptKey, '1') } catch { /* ignore */ }
    }
    const removeGestureListeners = () => {
      window.removeEventListener('pointerdown', onFirstGesture)
      window.removeEventListener('keydown', onFirstGesture)
    }
    const onFirstGesture = () => {
      removeGestureListeners()
      if (cancelled || getDeviceNotificationPermission() !== 'default') return
      markPrompted()
      requestDeviceNotificationPermission().catch(() => {})
    }

    // Wait briefly after initial load so the prompt doesn't block auth/feed rendering.
    const timer = window.setTimeout(() => {
      if (cancelled || getDeviceNotificationPermission() !== 'default') return
      requestDeviceNotificationPermission()
        .then((res) => {
          if (res?.permission && res.permission !== 'default') {
            markPrompted()
            removeGestureListeners()
          }
        })
        .catch(() => {})
    }, 900)

    // Some mobile browsers require a user gesture before showing the permission prompt.
    window.addEventListener('pointerdown', onFirstGesture, { passive: true, once: true })
    window.addEventListener('keydown', onFirstGesture, { once: true })

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      removeGestureListeners()
    }
  }, [])

  // Periodic background refresh for notifications & unread message counts (visibility-aware)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (window.__socialPulseCallActive) return
      const allowHidden = getDeviceNotificationPermission() === 'granted' && isDeviceNotificationEnabled()
      if (!document.hidden || allowHidden) loadNotifications()
    }, 15000)
    return () => window.clearInterval(timer)
  }, [loadNotifications])

  useEffect(() => {
    const watch = (source) => {
      let initial = true
      return onSnapshot(source, () => {
        if (initial) { initial = false; return }
        loadData(false)
      }, () => {})
    }
    const unsubs = [
      watch(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(FEED_PAGE_SIZE))),
      watch(query(collection(db, 'friendRequests'), where('addresseeId', '==', user.uid), limit(100))),
      watch(query(collection(db, 'conversations'), where('userIds', 'array-contains', user.uid), limit(100))),
    ]
    return () => unsubs.forEach((u) => u())
  }, [loadData, user.uid])

  // Search members with debounce
  useEffect(() => {
    const term = search.trim().toLowerCase()
    if (term.length < 2) { setSearchMatches([]); return undefined }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const [byUsername, byName] = await Promise.all([
          getDocs(query(collection(db, 'profiles'), orderBy('usernameKey'), startAt(term), endAt(`${term}\uf8ff`), limit(15))),
          getDocs(query(collection(db, 'profiles'), orderBy('displayNameKey'), startAt(term), endAt(`${term}\uf8ff`), limit(15))),
        ])
        if (cancelled) return
        const matches = new Map([...byUsername.docs, ...byName.docs].map((item) => [item.id, shapeProfile(item.id, item.data())]))
        setSearchMatches([...matches.values()])
      } catch { /* ignore transient search errors */ }
    }, 220)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [search])

  const loadMorePosts = async () => {
    if (loadingMorePosts || !feedHasMore || !feedCursorRef.current) return
    setLoadingMorePosts(true)
    try {
      const snapshot = await getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), startAfter(feedCursorRef.current), limit(FEED_PAGE_SIZE)))
      const profileRows = new Map(profiles.map((i) => [i.id, i]))
      if (profile) profileRows.set(profile.id, profile)
      const hydrated = await hydratePosts(snapshot.docs.map((i) => ({ id: i.id, ...i.data() })), profileRows, profile)
      setPosts((current) => [...current, ...hydrated.filter((p) => !current.some((i) => i.id === p.id))])
      if (snapshot.docs.length) feedCursorRef.current = snapshot.docs.at(-1)
      setFeedHasMore(snapshot.docs.length === FEED_PAGE_SIZE)
    } catch (error) { onFlash(friendlyError(error), 'error') }
    finally { setLoadingMorePosts(false) }
  }

  const loadComments = useCallback(async (postId, append = false) => {
    setCommentLoading((c) => ({ ...c, [postId]: true }))
    try {
      const commentsPath = collection(db, 'posts', postId, 'comments')
      const cursor = append ? commentCursorsRef.current.get(postId) : null
      const q = cursor
        ? query(commentsPath, orderBy('createdAt', 'desc'), startAfter(cursor), limit(COMMENT_PAGE_SIZE + 1))
        : query(commentsPath, orderBy('createdAt', 'desc'), limit(COMMENT_PAGE_SIZE + 1))
      const [snapshot, countSnapshot] = await Promise.all([getDocs(q), getCountFromServer(commentsPath)])
      const visible = snapshot.docs.slice(0, COMMENT_PAGE_SIZE)
      if (visible.length) commentCursorsRef.current.set(postId, visible.at(-1))
      const comments = await Promise.all(visible.map(async (item) => {
        const row = { id: item.id, ...item.data() }
        const reactionsPath = collection(db, 'posts', postId, 'comments', row.id, 'reactions')
        const [rc, mine] = await Promise.all([
          getCountFromServer(reactionsPath),
          getDoc(doc(db, 'posts', postId, 'comments', row.id, 'reactions', user.uid)),
        ])
        return {
          ...row,
          author: profileMapRef.current.get(row.userId),
          reactionCount: rc.data().count,
          mine: mine.exists() ? mine.data().kind : null,
        }
      }))
      comments.reverse()
      setPosts((current) => current.map((post) => post.id !== postId ? post : {
        ...post,
        comments: append ? [...comments, ...post.comments].filter((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i) : comments,
        commentsLoaded: true,
        commentsHasMore: (append ? post.comments.length + comments.length : comments.length) < countSnapshot.data().count,
        commentCount: countSnapshot.data().count,
      }))
    } catch (error) { onFlash(friendlyError(error), 'error') }
    finally { setCommentLoading((c) => ({ ...c, [postId]: false })) }
  }, [user.uid, onFlash])

  // Messages loading, instant cache & read receipts
  const markMessagesRead = useCallback(async (convId, msgs) => {
    const unread = msgs.filter((m) => m.senderId !== user.uid && !(Array.isArray(m.readBy) && m.readBy.includes(user.uid)))
    if (!unread.length) return
    setUnreadByConv((prev) => ({ ...prev, [convId]: 0 }))
    // Optimistically reflect readBy in local state immediately
    const unreadIds = new Set(unread.map((m) => m.id))
    setMessages((curr) => curr.map((m) => unreadIds.has(m.id) ? { ...m, readBy: [...new Set([...(Array.isArray(m.readBy) ? m.readBy : []), user.uid])] } : m))
    await Promise.all(unread.slice(-15).map((m) =>
      updateDoc(doc(db, 'conversations', convId, 'messages', m.id), {
        readBy: [...new Set([...(Array.isArray(m.readBy) ? m.readBy : []), user.uid])],
        seenAt: serverTimestamp(),
      }).catch(() => {}),
    ))
  }, [user.uid])

  const loadMessages = useCallback(async (conversationId) => {
    if (activeMessageConversationRef.current !== conversationId) {
      activeMessageConversationRef.current = conversationId
      messageCursorsRef.current.delete(conversationId)
      // Render cached messages instantaneously (0ms) while fresh messages load in the background.
      setMessages(messagesCacheRef.current.get(conversationId) || [])
      setMessagesHasMore(false)
    }
    try {
      const snapshot = await getDocs(query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'desc'), limit(100)))
      messageCursorsRef.current.set(conversationId, snapshot.docs.at(-1) || null)
      setMessagesHasMore(snapshot.docs.length === 100)
      const list = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).reverse()
      messagesCacheRef.current.set(conversationId, list)
      if (activeMessageConversationRef.current === conversationId) {
        setMessages(list)
        markMessagesRead(conversationId, list)
      }
    } catch (error) { onFlash(friendlyError(error), 'error') }
  }, [onFlash, markMessagesRead])

  const loadOlderMessages = async () => {
    if (!activeConversation || loadingOlderMessages || !messagesHasMore) return
    const cursor = messageCursorsRef.current.get(activeConversation.id)
    if (!cursor) return
    setLoadingOlderMessages(true)
    try {
      const snapshot = await getDocs(query(collection(db, 'conversations', activeConversation.id, 'messages'), orderBy('createdAt', 'desc'), startAfter(cursor), limit(100)))
      if (snapshot.docs.length) messageCursorsRef.current.set(activeConversation.id, snapshot.docs.at(-1))
      setMessagesHasMore(snapshot.docs.length === 100)
      const older = snapshot.docs.map((i) => ({ id: i.id, ...i.data() })).reverse()
      setMessages((current) => [...older, ...current.filter((i) => !older.some((o) => o.id === i.id))])
    } catch (error) { onFlash(friendlyError(error), 'error') }
    finally { setLoadingOlderMessages(false) }
  }

  useEffect(() => {
    if (page !== 'Messages' || !activeConversation) return undefined
    const unsub = onSnapshot(query(collection(db, 'conversations', activeConversation.id, 'messages'), orderBy('createdAt', 'desc'), limit(100)), (snapshot) => {
      const latest = snapshot.docs.map((i) => ({ id: i.id, ...i.data() })).reverse()
      setMessages((current) => {
        const combined = new Map([...current, ...latest].map((i) => [i.id, i]))
        return [...combined.values()].sort((a, b) => (timestampDate(a.createdAt)?.getTime() || 0) - (timestampDate(b.createdAt)?.getTime() || 0))
      })
      markMessagesRead(activeConversation.id, latest)
    }, () => {})
    return unsub
  }, [activeConversation?.id, page, markMessagesRead])

  // WebRTC Calls — fast parallel setup, focused signaling polling, smart ICE bundling
  const buildRtcConfig = () => {
    const iceServers = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ]
    const turnUrl = import.meta.env.VITE_TURN_URL
    if (turnUrl) {
      iceServers.push({
        urls: turnUrl,
        ...(import.meta.env.VITE_TURN_USERNAME ? { username: import.meta.env.VITE_TURN_USERNAME } : {}),
        ...(import.meta.env.VITE_TURN_CREDENTIAL ? { credential: import.meta.env.VITE_TURN_CREDENTIAL } : {}),
      })
    }
    return { iceServers, iceCandidatePoolSize: 6 }
  }

  const getCallMediaConstraints = (mode) => ({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: mode === 'video'
      ? { width: { ideal: 640, max: 960 }, height: { ideal: 480, max: 720 }, frameRate: { ideal: 24, max: 30 } }
      : false,
  })

  const waitForIceGathering = (pc, maxMs = 350) => new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') { resolve(); return }
    let settled = false
    let srflxTimer = null
    const done = () => {
      if (settled) return
      settled = true
      pc.removeEventListener('icegatheringstatechange', onState)
      pc.removeEventListener('icecandidate', onCandidate)
      window.clearTimeout(timer)
      if (srflxTimer) window.clearTimeout(srflxTimer)
      resolve()
    }
    const onState = () => { if (pc.iceGatheringState === 'complete') done() }
    const onCandidate = (event) => {
      if (!event.candidate) { done(); return }
      // Resolve shortly after the first public STUN candidate arrives instead of waiting for all servers.
      if (!srflxTimer && (event.candidate.type === 'srflx' || event.candidate.type === 'relay')) {
        srflxTimer = window.setTimeout(done, 110)
      }
    }
    const timer = window.setTimeout(done, maxMs)
    pc.addEventListener('icegatheringstatechange', onState)
    pc.addEventListener('icecandidate', onCandidate)
  })

  const sendSignal = useCallback(async (conversationId, payload) => {
    await addDoc(collection(db, 'conversations', conversationId, 'signals'), { ...payload, createdAt: serverTimestamp() })
  }, [])
  const makePeer = useCallback((conversationId, otherUserId, callId, mode) => {
    const pc = new RTCPeerConnection(buildRtcConfig())
    const remoteStream = new MediaStream()
    let trickleSent = 0
    let restartTimer = null
    remoteStreamRef.current = remoteStream
    pc.ontrack = (event) => {
      const incomingTracks = event.streams?.[0]?.getTracks?.() || []
      const allTracks = incomingTracks.length ? incomingTracks : (event.track ? [event.track] : [])
      let added = false
      allTracks.forEach((track) => {
        track.enabled = true
        if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
          remoteStream.addTrack(track)
          added = true
        }
      })
      if (added) {
        setCall((c) => c ? { ...c, remoteStream, answeredAt: c.answeredAt || Date.now() } : c)
        setCallVersion((v) => v + 1)
      }
    }
    pc.onicecandidate = (event) => {
      // Bundle primary candidates inside SDP; trickle extra candidates (e.g. mobile NATs/relay).
      if (event.candidate && pc.localDescription && trickleSent < 16) {
        trickleSent += 1
        sendSignal(conversationId, { type: 'ice', callId, from: user.uid, to: otherUserId, candidate: event.candidate.toJSON() }).catch(() => {})
      }
    }
    pc.oniceconnectionstatechange = () => {
      const ice = pc.iceConnectionState
      if (ice === 'connected' || ice === 'completed') {
        if (restartTimer) { window.clearTimeout(restartTimer); restartTimer = null }
        window.__socialPulseCallConnected = true
        setCall((c) => c ? { ...c, connectionState: 'connected', answeredAt: c.answeredAt || Date.now() } : c)
      } else if (ice === 'disconnected') {
        window.__socialPulseCallConnected = false
        if (!restartTimer) {
          restartTimer = window.setTimeout(() => {
            restartTimer = null
            if (pc.iceConnectionState === 'disconnected') pc.restartIce?.()
          }, 2500)
        }
      } else if (ice === 'failed') {
        if (restartTimer) { window.clearTimeout(restartTimer); restartTimer = null }
        window.__socialPulseCallConnected = false
        setCall((c) => c ? { ...c, connectionState: 'failed' } : c)
      }
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        window.__socialPulseCallConnected = true
      } else if (pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        if (restartTimer) { window.clearTimeout(restartTimer); restartTimer = null }
        window.__socialPulseCallConnected = false
      }
      setCall((c) => c ? {
        ...c,
        connectionState: pc.connectionState,
        ...(pc.connectionState === 'connected' ? { answeredAt: c.answeredAt || Date.now() } : {}),
      } : c)
    }
    peerRef.current = pc
    setCall((c) => c ? { ...c, mode, conversationId, otherUserId, localStream: localStreamRef.current, remoteStream } : c)
    return pc
  }, [sendSignal, user.uid])

  useEffect(() => {
    window.__socialPulseCallActive = Boolean(call)
    return () => { window.__socialPulseCallActive = false }
  }, [call])

  const finishCall = useCallback((sendEnd = true) => {
    const current = callRef.current
    if (sendEnd && current?.conversationId && current?.otherUserId && current?.callId) {
      sendSignal(current.conversationId, { type: 'end', callId: current.callId, from: user.uid, to: current.otherUserId }).catch(() => {})
      const mode = current.mode === 'video' ? 'video' : 'voice'
      let status
      let durationSec = 0
      if (current.incoming) {
        status = 'declined'
      } else if (current.answeredAt) {
        status = 'ended'
        durationSec = Math.max(1, Math.round((Date.now() - current.answeredAt) / 1000))
      } else {
        status = 'missed'
      }
      addDoc(collection(db, 'conversations', current.conversationId, 'messages'), {
        senderId: user.uid,
        body: `[[call:${status}:${mode}:${durationSec}]]`,
        mediaUrl: '',
        viewOnce: false,
        readBy: [user.uid],
        createdAt: serverTimestamp(),
      }).catch(() => {})
      if (status === 'missed') {
        const label = mode === 'video' ? 'video' : 'voice'
        pushNotification(
          current.otherUserId,
          'missed_call',
          `Missed ${label} call from ${nameOf(profileRef.current)}`,
          'Tap to open chat and call back',
          'conversation',
          current.conversationId,
        )
      }
    }
    if (sendEnd && current?.callId) {
      extraPeersRef.current.forEach(({ conversationId, uid }) => {
        sendSignal(conversationId, { type: 'end', callId: current.callId, from: user.uid, to: uid }).catch(() => {})
      })
    }
    if (current?.callId) pendingIceRef.current.delete(current.callId)
    peerRef.current?.close(); peerRef.current = null
    extraPeersRef.current.forEach(({ pc }) => pc.close())
    extraPeersRef.current.clear()
    screenStreamRef.current?.getTracks().forEach((t) => t.stop()); screenStreamRef.current = null
    localStreamRef.current?.getTracks().forEach((t) => t.stop()); localStreamRef.current = null
    remoteStreamRef.current?.getTracks().forEach((t) => t.stop()); remoteStreamRef.current = null
    window.__socialPulseCallActive = false
    window.__socialPulseActiveCallConvId = ''
    window.__socialPulseCallConnected = false
    callRef.current = null; setCall(null)
  }, [sendSignal, user.uid, pushNotification])

  useEffect(() => {
    const listeners = conversations.map((conversation) =>
      onSnapshot(
        query(
          collection(db, 'conversations', conversation.id, 'signals'),
          where('to', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(40),
        ),
        (snapshot) => {
          // Process newest signals in chronological order (offers before answers/ice).
          const changes = snapshot.docChanges().filter((c) => c.type === 'added').reverse()
          changes.forEach((change) => {
          const payload = { id: change.doc.id, ...change.doc.data() }
          if (processedSignalsRef.current.has(payload.id)) return
          processedSignalsRef.current.add(payload.id)
          const current = callRef.current
          if (payload.type === 'offer') {
            const created = timestampDate(payload.createdAt)
            if (current || (created && Date.now() - created.getTime() > 90_000)) return
            const caller = profileMapRef.current.get(payload.from)
            window.__socialPulseActiveCallConvId = conversation.id
            window.__socialPulseCallConnected = false
            setCall({ incoming: true, callId: payload.callId, mode: payload.mode, conversationId: conversation.id, otherUserId: payload.from, person: caller, offer: payload.description, pendingIce: pendingIceRef.current.get(payload.callId) || [], connectionState: 'ringing' })
            pendingIceRef.current.delete(payload.callId)
            showDeviceNotification({
              id: `call-${payload.callId}`,
              title: `Incoming ${payload.mode === 'video' ? 'video' : 'voice'} call`,
              body: `${nameOf(caller)} is calling you on SocialPulse`,
              tag: `call-${payload.callId}`,
              url: '/messages',
              requireInteraction: true,
              onClick: () => { try { window.focus() } catch { /* ignore */ } },
            }).catch(() => {})
          } else if (payload.type === 'end' && current?.callId === payload.callId) {
            finishCall(false)
          } else if (payload.type === 'answer' && current?.callId === payload.callId) {
            const extra = extraPeersRef.current.get(payload.from)
            const targetPc = extra?.pc || peerRef.current
            if (targetPc) {
              targetPc.setRemoteDescription(payload.description).then(async () => {
                for (const cand of [...(current.pendingIce || []), ...(pendingIceRef.current.get(payload.callId) || [])]) await targetPc.addIceCandidate(cand)
                pendingIceRef.current.delete(payload.callId)
                setCall((c) => c ? { ...c, answeredAt: c.answeredAt || Date.now(), connectionState: c.connectionState === 'calling' ? 'connecting' : c.connectionState } : c)
              }).catch(() => {})
            }
          } else if (payload.type === 'ice' && payload.candidate) {
            const extra = extraPeersRef.current.get(payload.from)
            const targetPc = extra?.pc || peerRef.current
            if (targetPc?.remoteDescription && current?.callId === payload.callId) targetPc.addIceCandidate(payload.candidate).catch(() => {})
            else pendingIceRef.current.set(payload.callId, [...(pendingIceRef.current.get(payload.callId) || []), payload.candidate])
          }
        })
      }, () => {}),
    )
    return () => listeners.forEach((u) => u())
  }, [conversations.map((r) => r.id).sort().join('|'), user.uid, finishCall])

  useEffect(() => () => { finishCall(false) }, [finishCall])

  // Actions — optimistic instant UI updates for snappy feel across the whole app
  const toggleReaction = async (parentPath, postOwnerId, mine, kind) => {
    const removing = mine === kind
    const isPost = parentPath.length === 2
    const applyUpdate = (nextMine, delta) => (rows) => rows.map((post) => {
      if (post.id !== parentPath[1]) return post
      if (isPost) {
        const reactions = (post.reactions || []).filter((i) => i.id !== user.uid)
        if (nextMine) reactions.unshift({ id: user.uid, userId: user.uid, kind: nextMine })
        return { ...post, mine: nextMine, reactionCount: Math.max(0, (post.reactionCount || 0) + delta), reactions: reactions.slice(0, 3) }
      }
      return {
        ...post,
        comments: (post.comments || []).map((c) => c.id !== parentPath[3] ? c : {
          ...c, mine: nextMine, reactionCount: Math.max(0, (c.reactionCount || 0) + delta),
        }),
      }
    })
    const forwardDelta = mine ? (removing ? -1 : 0) : 1
    const forwardUpdater = applyUpdate(removing ? null : kind, forwardDelta)
    setPosts(forwardUpdater); setReels(forwardUpdater)
    try {
      const reactionRef = doc(db, ...parentPath, 'reactions', user.uid)
      if (removing) await deleteDoc(reactionRef)
      else {
        await setDoc(reactionRef, { userId: user.uid, kind, createdAt: serverTimestamp() })
        if (isPost) pushNotification(postOwnerId, 'like', `${nameOf(profile)} reacted ${emojiFor(kind)} to your post`, '', 'post', parentPath[1])
      }
    } catch (error) {
      const revertUpdater = applyUpdate(mine || null, -forwardDelta)
      setPosts(revertUpdater); setReels(revertUpdater)
      onFlash(friendlyError(error), 'error')
    }
  }

  const addComment = async (postId, postOwnerId) => {
    const body = (commentDrafts[postId] || '').trim()
    if (!body) return
    if (body.length > 2000) { onFlash('Comments can be up to 2,000 characters.', 'error'); return }
    try {
      await addDoc(collection(db, 'posts', postId, 'comments'), { userId: user.uid, body, createdAt: serverTimestamp() })
      pushNotification(postOwnerId, 'comment', `${nameOf(profile)} commented on your post`, body.slice(0, 120), 'post', postId)
      setCommentDrafts((c) => ({ ...c, [postId]: '' }))
      setExpanded((c) => ({ ...c, [postId]: true }))
      await loadComments(postId)
    } catch (error) { onFlash(friendlyError(error), 'error') }
  }

  const editComment = async (postId, commentId, bodyInput) => {
    const body = String(bodyInput || '').trim()
    if (!body || body.length > 2000) { onFlash('Comments must be 1–2,000 characters.', 'error'); return false }
    try {
      await updateDoc(doc(db, 'posts', postId, 'comments', commentId), { body, editedAt: serverTimestamp() })
      setPosts((rows) => rows.map((p) => p.id !== postId ? p : {
        ...p,
        comments: (p.comments || []).map((c) => c.id === commentId ? { ...c, body, editedAt: Date.now() } : c),
      }))
      onFlash('Comment updated.')
      return true
    } catch (error) { onFlash(friendlyError(error), 'error'); return false }
  }

  const deleteComment = async (postId, commentId) => {
    try {
      await deleteDoc(doc(db, 'posts', postId, 'comments', commentId))
      setPosts((rows) => rows.map((p) => p.id !== postId ? p : {
        ...p, comments: p.comments.filter((c) => c.id !== commentId), commentCount: Math.max(0, (p.commentCount || 1) - 1),
      }))
      onFlash('Comment deleted.')
    } catch (error) { onFlash(friendlyError(error), 'error') }
  }

  const publishPost = async (event) => {
    event.preventDefault()
    const body = composer.trim()
    if (!body && !postMediaFile && !postGifUrl.trim()) { onFlash('Write something or attach media first.', 'error'); return }
    if (body.length > 5000) { onFlash('Posts can be up to 5,000 characters.', 'error'); return }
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
        mediaUrl = await uploadCloudinaryFile(postMediaFile, 'posts')
      } else if (postGifUrl.trim()) {
        mediaUrl = safeHttpsMediaUrl(postGifUrl)
        if (!mediaUrl) throw new Error('Enter a valid HTTPS GIF link.')
        mediaType = 'gif'
      }
      await addDoc(collection(db, 'posts'), {
        userId: user.uid, body, visibility: postVisibility,
        ...(mediaUrl ? { mediaUrl, mediaType } : {}),
        createdAt: serverTimestamp(),
      })
      setComposer(''); setPostMediaFile(null); setPostGifUrl('')
      await loadData(false)
      onFlash(mediaType === 'video' ? 'Your reel is live!' : 'Your post is live!')
    } catch (error) { onFlash(friendlyError(error), 'error') }
    finally { setBusy(false) }
  }

  const editPost = async (postId, bodyInput) => {
    const body = String(bodyInput || '').trim()
    if (body.length > 5000) { onFlash('Posts can be up to 5,000 characters.', 'error'); return false }
    try {
      await updateDoc(doc(db, 'posts', postId), { body, editedAt: serverTimestamp() })
      const applyEdit = (rows) => rows.map((p) => p.id === postId ? { ...p, body, editedAt: Date.now() } : p)
      setPosts(applyEdit); setReels(applyEdit); setMyPosts(applyEdit)
      onFlash('Post updated.')
      return true
    } catch (error) { onFlash(friendlyError(error), 'error'); return false }
  }

  const requestDeletePost = (postId) => {
    setConfirmState({
      title: 'Delete this post?',
      message: 'This removes the post, its reactions, and all comments for everyone.',
      confirmLabel: 'Delete post',
      danger: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'posts', postId))
          setPosts((r) => r.filter((p) => p.id !== postId))
          setReels((r) => r.filter((p) => p.id !== postId))
          setMyPosts((r) => r.filter((p) => p.id !== postId))
          setSavedIds((r) => r.filter((id) => id !== postId))
          setSavedPosts((r) => r.filter((p) => p.id !== postId))
          onFlash('Post deleted.')
        } catch (error) { onFlash(friendlyError(error), 'error') }
        finally { setConfirmState(null) }
      },
    })
  }

  const createStory = async (file, caption) => {
    try {
      if (file.type.startsWith('video/')) {
        const dur = await videoDurationOf(file)
        if (dur && dur > 60) throw new Error('Story videos must be 60 seconds or shorter.')
      }
      const mediaUrl = await uploadCloudinaryFile(file, 'stories')
      await addDoc(collection(db, 'stories'), {
        userId: user.uid, mediaUrl, mediaType: file.type.startsWith('video/') ? 'video' : 'image',
        caption: String(caption || '').trim().slice(0, 180),
        createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
      })
      await loadData(false)
      onFlash('Your story is live for 24 hours.')
      return true
    } catch (error) { onFlash(friendlyError(error), 'error'); return false }
  }

  const requestDeleteStory = (storyId, onDeleted) => {
    setConfirmState({
      title: 'Delete this story?',
      message: 'Your story will be permanently removed for everyone.',
      confirmLabel: 'Delete story',
      danger: true,
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'stories', storyId))
          setStories((rows) => rows.filter((s) => s.id !== storyId))
          onDeleted?.()
          onFlash('Story deleted.')
        } catch (error) {
          onFlash(friendlyError(error), 'error')
        } finally {
          setConfirmState(null)
        }
      },
    })
  }

  const savePost = async (postId) => {
    const ref = doc(db, 'profiles', user.uid, 'savedPosts', postId)
    const wasSaved = savedIds.includes(postId)
    if (wasSaved) {
      setSavedIds((c) => c.filter((id) => id !== postId))
      setSavedPosts((c) => c.filter((p) => p.id !== postId))
      onFlash('Removed from saved.')
    } else {
      setSavedIds((c) => [...c, postId])
      onFlash('Post saved.')
    }
    try {
      if (wasSaved) await deleteDoc(ref)
      else await setDoc(ref, { postId, savedAt: serverTimestamp() })
    } catch (error) {
      if (wasSaved) setSavedIds((c) => [...c, postId])
      else setSavedIds((c) => c.filter((id) => id !== postId))
      onFlash(friendlyError(error), 'error')
    }
  }

  const acceptFriend = async (request) => {
    const prev = friendRequests
    setFriendRequests((rows) => rows.map((r) => r.id === request.id ? { ...r, status: 'accepted' } : r))
    onFlash('Now following each other!')
    try {
      await updateDoc(doc(db, 'friendRequests', request.id), { status: 'accepted' })
      const otherId = request.requesterId === user.uid ? request.addresseeId : request.requesterId
      setDoc(doc(db, 'follows', `${user.uid}__${otherId}`), {
        followerId: user.uid, followingId: otherId, status: 'accepted', createdAt: serverTimestamp(),
      }).catch(() => {})
      pushNotification(request.requesterId, 'follow', `${nameOf(profile)} accepted your follow request`, '', 'user', user.uid)
    } catch (error) {
      setFriendRequests(prev)
      onFlash(friendlyError(error), 'error')
    }
  }

  const toggleFollow = async (targetProfile) => {
    if (!targetProfile?.id || targetProfile.id === user.uid) return
    const id = `${user.uid}__${targetProfile.id}`
    const existing = myFollows.find((f) => f.followingId === targetProfile.id)
    const prev = follows
    if (existing) {
      setFollows((rows) => rows.filter((f) => f.id !== id))
      setFollowVersion((v) => v + 1)
      onFlash(existing.status === 'pending' ? 'Follow request cancelled.' : `Unfollowed ${nameOf(targetProfile)}.`)
      try {
        await deleteDoc(doc(db, 'follows', id))
      } catch (error) {
        setFollows(prev)
        setFollowVersion((v) => v + 1)
        onFlash(friendlyError(error), 'error')
      }
      return
    }
    const status = targetProfile.isPrivate ? 'pending' : 'accepted'
    const optimistic = { id, followerId: user.uid, followingId: targetProfile.id, status, createdAt: Timestamp.now() }
    setFollows((rows) => [...rows.filter((f) => f.id !== id), optimistic])
    setFollowVersion((v) => v + 1)
    onFlash(status === 'pending' ? `Follow request sent to ${nameOf(targetProfile)}.` : `You are now following ${nameOf(targetProfile)}.`)
    try {
      await setDoc(doc(db, 'follows', id), {
        followerId: user.uid, followingId: targetProfile.id, status, createdAt: serverTimestamp(),
      })
      pushNotification(
        targetProfile.id,
        status === 'pending' ? 'follow_request' : 'follow',
        status === 'pending' ? `${nameOf(profile)} requested to follow you` : `${nameOf(profile)} started following you`,
        '',
        'user',
        user.uid,
      )
    } catch (error) {
      setFollows(prev)
      setFollowVersion((v) => v + 1)
      onFlash(friendlyError(error), 'error')
    }
  }

  const approveFollow = async (followRow) => {
    const prev = follows
    setFollows((rows) => rows.map((f) => f.id === followRow.id ? { ...f, status: 'accepted' } : f))
    setFollowVersion((v) => v + 1)
    onFlash('Follow request approved.')
    try {
      await updateDoc(doc(db, 'follows', followRow.id), { status: 'accepted' })
      pushNotification(followRow.followerId, 'follow', `${nameOf(profile)} accepted your follow request`, '', 'user', user.uid)
    } catch (error) {
      setFollows(prev)
      setFollowVersion((v) => v + 1)
      onFlash(friendlyError(error), 'error')
    }
  }

  const declineFollow = async (followRow) => {
    const prev = follows
    setFollows((rows) => rows.filter((f) => f.id !== followRow.id))
    setFollowVersion((v) => v + 1)
    try {
      await deleteDoc(doc(db, 'follows', followRow.id))
    } catch (error) {
      setFollows(prev)
      setFollowVersion((v) => v + 1)
      onFlash(friendlyError(error), 'error')
    }
  }

  const removeFollower = async (followerId) => {
    const id = `${followerId}__${user.uid}`
    const prev = follows
    setFollows((rows) => rows.filter((f) => f.id !== id))
    setFollowVersion((v) => v + 1)
    onFlash('Follower removed.')
    try {
      await deleteDoc(doc(db, 'follows', id))
    } catch (error) {
      setFollows(prev)
      setFollowVersion((v) => v + 1)
      onFlash(friendlyError(error), 'error')
    }
  }

  const declineFriend = async (request) => {
    const prev = friendRequests
    setFriendRequests((rows) => rows.filter((r) => r.id !== request.id))
    try {
      await deleteDoc(doc(db, 'friendRequests', request.id))
    } catch (error) {
      setFriendRequests(prev)
      onFlash(friendlyError(error), 'error')
    }
  }

  const blockUser = (person) => {
    setConfirmState({
      title: `Block ${nameOf(person)}?`,
      message: 'They will no longer be able to see your posts, follow you, or message you.',
      confirmLabel: 'Block user',
      danger: true,
      onConfirm: async () => {
        try {
          await setDoc(doc(db, 'blocks', `${user.uid}__${person.id}`), { blockerId: user.uid, blockedId: person.id, createdAt: serverTimestamp() })
          onFlash(`${nameOf(person)} has been blocked.`)
          await loadData(false)
        } catch (error) { onFlash(friendlyError(error), 'error') }
        finally { setConfirmState(null) }
      },
    })
  }

  const unblockUser = async (blockedId) => {
    try {
      await deleteDoc(doc(db, 'blocks', `${user.uid}__${blockedId}`))
      setBlocks((rows) => rows.filter((b) => b.blockedId !== blockedId))
      onFlash('User unblocked.')
      await loadData(false)
    } catch (error) { onFlash(friendlyError(error), 'error') }
  }

  const ensureConversation = async (person) => {
    const id = pairId(user.uid, person.id)
    try {
      const existing = await getDoc(doc(db, 'conversations', id))
      if (!existing.exists()) {
        await setDoc(doc(db, 'conversations', id), { userIds: [user.uid, person.id].sort(), friendRequestId: id, createdAt: serverTimestamp() })
      }
      return { id, userIds: [user.uid, person.id].sort(), friendRequestId: id, person }
    } catch (error) { onFlash(friendlyError(error), 'error'); return null }
  }

  const openChat = async (person) => {
    if (!person) return
    if (!mutualIds.includes(person.id)) { onFlash('Follow each other before starting a private chat.', 'error'); return }
    const conv = await ensureConversation(person)
    if (!conv) return
    if (hiddenConvIds.includes(conv.id)) {
      const nextHidden = hiddenConvIds.filter((id) => id !== conv.id)
      setHiddenConvIds(nextHidden)
      try { window.localStorage.setItem(`socialpulse.hiddenConvs.${user.uid}`, JSON.stringify(nextHidden)) } catch { /* ignore */ }
    }
    setConversations((c) => [conv, ...c.filter((r) => r.id !== conv.id)])
    setActiveConversation(conv)
    onNavigate('/messages')
    await loadMessages(conv.id)
  }

  const sendMessage = async (event, attachment = {}) => {
    event.preventDefault()
    const form = event.currentTarget
    const body = form.elements.message.value.trim()
    const file = attachment.file || null
    if ((!body && !file) || !activeConversation) return false
    try {
      const mediaUrl = file ? await uploadCloudinaryFile(file, 'messages') : ''
      const payload = {
        senderId: user.uid, body, readBy: [user.uid],
        ...(mediaUrl ? { mediaUrl, mediaType: 'image', viewOnce: Boolean(attachment.viewOnce) } : {}),
        createdAt: serverTimestamp(),
      }
      const created = await addDoc(collection(db, 'conversations', activeConversation.id, 'messages'), payload)
      if (created?.id) {
        setMessages((prev) => prev.some((m) => m.id === created.id) ? prev : [...prev, {
          id: created.id, ...payload, createdAt: Timestamp.now(),
        }])
      }
      const recipientId = activeConversation.person?.id
      if (recipientId) pushNotification(recipientId, 'message', `New message from ${nameOf(profile)}`, body.slice(0, 80) || 'Sent a photo', 'conversation', activeConversation.id)
      form.reset()
      return true
    } catch (error) { onFlash(friendlyError(error), 'error'); return false }
  }

  const deleteMessageForEveryone = (message) => {
    const convId = activeConversation?.id
    if (!convId || message.senderId !== user.uid || message.deletedForEveryone) return
    setConfirmState({
      title: 'Delete message for everyone?',
      message: 'This message and any attached photo will be cleared for both participants.',
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: async () => {
        try {
          const patch = { body: '', mediaUrl: null, mediaType: null, viewOnce: false, deletedForEveryone: true }
          await updateDoc(doc(db, 'conversations', convId, 'messages', message.id), patch)
          setMessages((prev) => prev.map((m) => m.id === message.id ? { ...m, ...patch } : m))
          onFlash('Message deleted.')
        } catch (error) {
          // Fallback: if update fails (e.g. legacy document format), hard-delete own message
          try {
            await deleteDoc(doc(db, 'conversations', convId, 'messages', message.id))
            setMessages((prev) => prev.filter((m) => m.id !== message.id))
            onFlash('Message deleted.')
          } catch {
            onFlash(friendlyError(error), 'error')
          }
        } finally { setConfirmState(null) }
      },
    })
  }

  const openViewOncePhoto = async (message) => {
    if (!activeConversation || !message.viewOnce || message.senderId === user.uid || message.deletedForEveryone) return
    try {
      const viewRef = doc(db, 'conversations', activeConversation.id, 'messages', message.id, 'views', user.uid)
      if ((await getDoc(viewRef)).exists()) { onFlash('This view-once photo was already opened.'); return }
      await setDoc(viewRef, { viewerId: user.uid, openedAt: serverTimestamp() })
      setViewOncePhoto({ url: message.mediaUrl, messageId: message.id })
    } catch (error) { onFlash(friendlyError(error), 'error') }
  }

  const startCall = async (person, mode) => {
    if (!mutualIds.includes(person.id)) { onFlash('Follow each other before starting a call.', 'error'); return }
    if (!navigator.mediaDevices?.getUserMedia) { onFlash('Calls require a modern browser over HTTPS or localhost.', 'error'); return }
    if (callRef.current) finishCall()
    const callId = crypto.randomUUID()
    const optimisticConvId = pairId(user.uid, person.id)
    window.__socialPulseCallActive = true
    window.__socialPulseActiveCallConvId = optimisticConvId
    window.__socialPulseCallConnected = false
    // Show CallModal instantly before waiting for conversation lookup & camera/mic startup.
    setCall({ callId, mode, conversationId: optimisticConvId, otherUserId: person.id, person, localStream: null, connectionState: 'calling', outgoing: true, speakerOff: false })
    try {
      // Run conversation check and camera/mic permission in parallel to cut call setup lag dramatically.
      const [conv, stream] = await Promise.all([
        ensureConversation(person),
        navigator.mediaDevices.getUserMedia(getCallMediaConstraints(mode)),
      ])
      if (!conv || callRef.current?.callId !== callId) { stream.getTracks().forEach((t) => t.stop()); if (!conv) finishCall(false); return }
      stream.getVideoTracks().forEach((t) => { try { t.contentHint = 'motion' } catch { /* ignore */ } })
      localStreamRef.current = stream
      window.__socialPulseActiveCallConvId = conv.id
      window.dispatchEvent(new Event('socialpulse:call-wake'))
      setCall((c) => c && c.callId === callId ? { ...c, conversationId: conv.id, localStream: stream } : c)
      const pc = makePeer(conv.id, person.id, callId, mode)
      stream.getTracks().forEach((t) => pc.addTrack(t, stream))
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await waitForIceGathering(pc, 350)
      await sendSignal(conv.id, { type: 'offer', callId, mode, from: user.uid, to: person.id, description: pc.localDescription.toJSON() })
      window.dispatchEvent(new Event('socialpulse:call-wake'))
      setActiveConversation(conv); onNavigate('/messages')
    } catch (error) { finishCall(false); onFlash(friendlyError(error), 'error') }
  }

  const acceptCall = async () => {
    const incoming = callRef.current
    if (!incoming?.incoming) return
    try {
      window.__socialPulseCallActive = true
      window.__socialPulseActiveCallConvId = incoming.conversationId
      window.__socialPulseCallConnected = false
      setCall((c) => ({ ...c, incoming: false, connectionState: 'connecting', answeredAt: c.answeredAt || Date.now(), speakerOff: false }))
      const stream = await navigator.mediaDevices.getUserMedia(getCallMediaConstraints(incoming.mode))
      if (callRef.current?.callId !== incoming.callId) { stream.getTracks().forEach((t) => t.stop()); return }
      stream.getVideoTracks().forEach((t) => { try { t.contentHint = 'motion' } catch { /* ignore */ } })
      localStreamRef.current = stream
      window.dispatchEvent(new Event('socialpulse:call-wake'))
      setCall((c) => c ? { ...c, localStream: stream } : c)
      const pc = makePeer(incoming.conversationId, incoming.otherUserId, incoming.callId, incoming.mode)
      stream.getTracks().forEach((t) => pc.addTrack(t, stream))
      await pc.setRemoteDescription(incoming.offer)
      for (const cand of [...(incoming.pendingIce || []), ...(pendingIceRef.current.get(incoming.callId) || [])]) {
        await pc.addIceCandidate(cand).catch(() => {})
      }
      pendingIceRef.current.delete(incoming.callId)
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      await waitForIceGathering(pc, 350)
      await sendSignal(incoming.conversationId, { type: 'answer', callId: incoming.callId, from: user.uid, to: incoming.otherUserId, description: pc.localDescription.toJSON() })
      window.dispatchEvent(new Event('socialpulse:call-wake'))
    } catch (error) { finishCall(); onFlash(friendlyError(error), 'error') }
  }

  const allActivePeers = () => {
    const list = []
    if (peerRef.current && callRef.current?.conversationId && callRef.current?.otherUserId) {
      list.push({ pc: peerRef.current, conversationId: callRef.current.conversationId, uid: callRef.current.otherUserId })
    }
    extraPeersRef.current.forEach((entry) => list.push(entry))
    return list
  }

  const toggleSpeaker = () => {
    setCall((c) => c ? { ...c, speakerOff: !c.speakerOff } : c)
    setCallVersion((v) => v + 1)
  }

  const toggleCallTrack = async (kind) => {
    if (kind === 'audio') {
      const tracks = localStreamRef.current?.getAudioTracks() || []
      const nextEnabled = !(tracks[0]?.enabled ?? true)
      tracks.forEach((t) => { t.enabled = nextEnabled })
      setCall((c) => c ? { ...c, muted: !nextEnabled } : c)
      setCallVersion((v) => v + 1)
      return
    }
    // Switching audio call → video call, or toggling camera on/off.
    const existingVideo = localStreamRef.current?.getVideoTracks() || []
    if (!existingVideo.length) {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({ video: true })
        const [videoTrack] = videoStream.getVideoTracks()
        if (!videoTrack) return
        if (!localStreamRef.current) localStreamRef.current = new MediaStream()
        localStreamRef.current.addTrack(videoTrack)
        for (const { pc, conversationId, uid } of allActivePeers()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
          if (sender) await sender.replaceTrack(videoTrack)
          else pc.addTrack(videoTrack, localStreamRef.current)
          if (callRef.current?.callId) {
            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            await sendSignal(conversationId, {
              type: 'offer', callId: callRef.current.callId, mode: 'video',
              from: user.uid, to: uid, description: pc.localDescription.toJSON(),
            })
          }
        }
        setCall((c) => c ? { ...c, mode: 'video', cameraOff: false, localStream: localStreamRef.current } : c)
        setCallVersion((v) => v + 1)
        onFlash('Switched to video call.')
      } catch (error) {
        onFlash(error?.name === 'NotAllowedError' ? 'Allow camera permission to switch to video.' : friendlyError(error), 'error')
      }
      return
    }
    const nextEnabled = !existingVideo[0].enabled
    existingVideo.forEach((t) => { t.enabled = nextEnabled })
    setCall((c) => c ? { ...c, cameraOff: !nextEnabled } : c)
    setCallVersion((v) => v + 1)
  }

  const toggleScreenShare = async () => {
    const active = screenStreamRef.current
    if (active) {
      active.getTracks().forEach((t) => t.stop())
      screenStreamRef.current = null
      const camTrack = localStreamRef.current?.getVideoTracks()?.[0] || null
      for (const { pc } of allActivePeers()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
        if (sender && camTrack) await sender.replaceTrack(camTrack).catch(() => {})
      }
      setCall((c) => c ? { ...c, sharingScreen: false, localStream: localStreamRef.current } : c)
      setCallVersion((v) => v + 1)
      return
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onFlash('Screen sharing is not supported on this browser or device.', 'error')
      return
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      const [screenTrack] = displayStream.getVideoTracks()
      if (!screenTrack) return
      screenStreamRef.current = displayStream
      for (const { pc, conversationId, uid } of allActivePeers()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
        if (sender) await sender.replaceTrack(screenTrack)
        else pc.addTrack(screenTrack, displayStream)
        if (!callRef.current?.mode || callRef.current.mode === 'voice') {
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          await sendSignal(conversationId, {
            type: 'offer', callId: callRef.current.callId, mode: 'video',
            from: user.uid, to: uid, description: pc.localDescription.toJSON(),
          })
        }
      }
      screenTrack.onended = () => {
        screenStreamRef.current = null
        const camTrack = localStreamRef.current?.getVideoTracks()?.[0] || null
        allActivePeers().forEach(({ pc }) => {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
          if (sender && camTrack) sender.replaceTrack(camTrack).catch(() => {})
        })
        setCall((c) => c ? { ...c, sharingScreen: false, localStream: localStreamRef.current } : c)
        setCallVersion((v) => v + 1)
      }
      setCall((c) => c ? { ...c, mode: 'video', sharingScreen: true, screenStream: displayStream } : c)
      setCallVersion((v) => v + 1)
      onFlash('Screen sharing started.')
    } catch (error) {
      if (error?.name !== 'NotAllowedError') onFlash(friendlyError(error), 'error')
    }
  }

  const switchCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return
    if (callRef.current?.sharingScreen) {
      onFlash('Stop screen sharing to switch camera.', 'error')
      return
    }
    const currentVideo = localStreamRef.current?.getVideoTracks()?.[0] || null
    const currentDeviceId = currentVideo?.getSettings?.().deviceId
    const nextFacing = callRef.current?.facingMode === 'environment' ? 'user' : 'environment'
    let newStream
    try {
      newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: nextFacing } }, audio: false })
    } catch {
      try {
        const devices = (await navigator.mediaDevices.enumerateDevices?.() || []).filter((d) => d.kind === 'videoinput')
        const other = devices.find((d) => d.deviceId && d.deviceId !== currentDeviceId)
        if (other) {
          newStream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: other.deviceId } }, audio: false })
        } else {
          newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacing }, audio: false })
        }
      } catch (error) {
        onFlash(error?.name === 'NotAllowedError' ? 'Allow camera permission to switch camera.' : 'No secondary camera found on this device.', 'error')
        return
      }
    }
    const [newTrack] = newStream.getVideoTracks()
    if (!newTrack) return
    newTrack.enabled = !callRef.current?.cameraOff
    if (!localStreamRef.current) localStreamRef.current = new MediaStream()
    localStreamRef.current.getVideoTracks().forEach((t) => {
      localStreamRef.current.removeTrack(t)
      t.stop()
    })
    localStreamRef.current.addTrack(newTrack)
    for (const { pc } of allActivePeers()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
      if (sender) await sender.replaceTrack(newTrack).catch(() => {})
    }
    setCall((c) => c ? { ...c, facingMode: nextFacing, localStream: localStreamRef.current } : c)
    setCallVersion((v) => v + 1)
  }

  const inviteFriendToCall = async (person) => {
    const current = callRef.current
    if (!current?.callId || !person?.id || extraPeersRef.current.has(person.id) || current.otherUserId === person.id) return
    try {
      const conv = await ensureConversation(person)
      if (!conv) return
      const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] })
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal(conv.id, { type: 'ice', callId: current.callId, from: user.uid, to: person.id, candidate: event.candidate.toJSON() }).catch(() => {})
        }
      }
      localStreamRef.current?.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current))
      extraPeersRef.current.set(person.id, { pc, conversationId: conv.id, uid: person.id, person })
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await sendSignal(conv.id, {
        type: 'offer', callId: current.callId, mode: current.mode || 'voice',
        from: user.uid, to: person.id, description: pc.localDescription.toJSON(),
      })
      setCall((c) => c ? { ...c, participants: [...(c.participants || []), person] } : c)
      onFlash(`Invited ${nameOf(person)} to the call.`)
    } catch (error) {
      onFlash(friendlyError(error), 'error')
    }
  }

  const deleteConversation = (conv) => {
    if (!conv?.id) return
    setConfirmState({
      title: `Delete chat with ${nameOf(conv.person)}?`,
      message: 'This clears the conversation from your Messages list and deletes your sent messages from this chat.',
      confirmLabel: 'Delete chat',
      danger: true,
      onConfirm: async () => {
        try {
          // Hide locally immediately so it vanishes cleanly in 0ms
          const nextHidden = [...new Set([...hiddenConvIds, conv.id])]
          setHiddenConvIds(nextHidden)
          try {
            window.localStorage.setItem(`socialpulse.hiddenConvs.${user.uid}`, JSON.stringify(nextHidden))
            window.localStorage.removeItem(`socialpulse.chatPrefs.${conv.id}`)
          } catch { /* ignore */ }
          messagesCacheRef.current.delete(conv.id)
          if (activeConversation?.id === conv.id) {
            setActiveConversation(null)
            setMessages([])
            activeMessageConversationRef.current = null
          }
          setUnreadByConv((prev) => ({ ...prev, [conv.id]: 0 }))
          // Best-effort cleanup of own sent messages on backend
          getDocs(query(collection(db, 'conversations', conv.id, 'messages'), where('senderId', '==', user.uid), limit(100)))
            .then((snap) => Promise.all(snap.docs.map((d) => deleteDoc(doc(db, 'conversations', conv.id, 'messages', d.id)).catch(() => {}))))
            .catch(() => {})
          onFlash('Conversation deleted.')
        } catch (error) { onFlash(friendlyError(error), 'error') }
        finally { setConfirmState(null) }
      },
    })
  }

  const markAllNotificationsRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' })
      setNotifications((n) => n.map((i) => ({ ...i, read: true })))
      setUnreadNotifications(0)
    } catch { /* ignore */ }
  }

  const markNotificationRead = async (id) => {
    const target = notifications.find((i) => i.id === id)
    if (!target || target.read) return
    setNotifications((list) => list.map((i) => i.id === id ? { ...i, read: true } : i))
    setUnreadNotifications((c) => Math.max(0, c - 1))
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' }).catch(() => {})
  }

  const openNotification = async (n) => {
    if (!n) return
    setNotificationsOpen(false)
    if (!n.read) markNotificationRead(n.id)
    const type = String(n.type || '').toLowerCase()
    const targetType = String(n.targetType || '').toLowerCase()
    const targetId = n.targetId || ''

    if (targetType === 'conversation' || type === 'message' || type === 'dm' || type === 'call' || type === 'missed_call') {
      const match = conversations.find((c) => (targetId && c.id === targetId) || (n.actorId && c.person?.id === n.actorId))
      if (match) {
        setActiveConversation(match)
        onNavigate('/messages')
        await loadMessages(match.id)
        return
      }
      const person = n.actorId ? profileMap.get(n.actorId) : null
      if (person && mutualIds.includes(person.id)) {
        await openChat(person)
        return
      }
      onNavigate('/messages')
      return
    }

    if (targetType === 'post' || type === 'like' || type === 'reaction' || type === 'comment' || type === 'reply' || type === 'post') {
      if (targetId) {
        setHighlightedPostId(targetId)
        if (type === 'comment' || type === 'reply') {
          setExpanded((prev) => ({ ...prev, [targetId]: true }))
          const post = posts.find((p) => p.id === targetId)
          if (!post?.commentsLoaded) loadComments(targetId)
        }
      }
      onNavigate('/feed')
      return
    }

    if (type === 'friend_request' || type === 'follow_request') {
      setFriendsTab('Requests')
      onNavigate('/friends')
      return
    }

    if (targetType === 'user' || type === 'friend_accepted' || type === 'follow') {
      const uid = targetId || n.actorId
      if (uid) { onNavigate(`/profile/${uid}`); return }
      onNavigate('/friends')
      return
    }

    if (type.includes('report') || type.includes('moderation') || type.includes('admin')) {
      onNavigate(isAdmin ? '/admin/reports' : '/settings')
      return
    }

    if (n.actorId) { onNavigate(`/profile/${n.actorId}`); return }
    onNavigate('/feed')
  }
  openNotificationRef.current = openNotification

  useEffect(() => {
    if (page !== 'Feed' || !highlightedPostId) return undefined
    const scrollTimer = window.setTimeout(() => {
      const el = document.querySelector(`[data-post-id="${CSS.escape(highlightedPostId)}"]`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 120)
    const clearTimer = window.setTimeout(() => setHighlightedPostId(null), 3200)
    return () => {
      window.clearTimeout(scrollTimer)
      window.clearTimeout(clearTimer)
    }
  }, [page, highlightedPostId, posts.length])

  const signOutNow = async () => {
    finishCall()
    await signOut()
    onNavigate('/')
  }

  const friends = mutualIds.map((id) => profileMap.get(id)).filter(Boolean)
  const navItems = [
    { path: '/feed', key: 'Feed', label: 'Feed', icon: Home },
    { path: '/reels', key: 'Reels', label: 'Reels', icon: Film },
    { path: '/followers', key: 'Friends', label: 'Followers', icon: Users, badge: (inboundFollowRequests.length + inboundRequests.length) || null },
    { path: '/messages', key: 'Messages', label: 'Messages', icon: MessageCircle, badge: totalUnreadMessages || null },
    { path: '/calls', key: 'Calls', label: 'Calls', icon: Phone },
    { path: '/saved', key: 'Saved', label: 'Saved', icon: Bookmark },
    { path: '/notifications', key: 'Notifications', label: 'Alerts', icon: Bell, badge: unreadNotifications || null },
    { path: '/profile', key: 'Profile', label: 'Profile', icon: UserRound },
    { path: '/settings', key: 'Settings', label: 'Settings', icon: Settings },
    ...(isAdmin ? [{ path: '/admin/dashboard', key: 'Admin', label: 'Admin', icon: ShieldCheck }] : []),
  ]

  return (
    <div className="app-shell">
      <header className={`topbar${page === 'Feed' ? ' has-mobile-feed-bar' : ''}${page === 'Profile' ? ' has-mobile-profile-bar' : ''}`}>
        {/* Mobile Feed Top Bar (matches Image 1 reference) */}
        {page === 'Feed' && (
          <div className="mobile-feed-topbar" aria-label="Feed header">
            <button
              type="button"
              className="mobile-circle-btn"
              aria-label="Open camera to post or add story"
              onClick={() => setCameraOpen(true)}
            >
              <Plus size={22} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              className="mobile-feed-brand"
              aria-label="Switch account"
              onClick={() => setSwitcherOpen(true)}
            >
              <span>socialpulse<i>.</i></span>
              <ChevronDown size={17} strokeWidth={2.3} />
            </button>
            <button
              type="button"
              className="mobile-circle-btn"
              aria-label="Notifications"
              onClick={() => onNavigate('/notifications')}
            >
              <Heart size={21} strokeWidth={2.1} />
              {(unreadNotifications + inboundRequests.length) > 0 && (
                <i className="mobile-pill-dot" />
              )}
            </button>
          </div>
        )}

        <div className="topbar-left">
          <button type="button" className="icon-btn mobile-menu-btn" onClick={() => setMobileMenuOpen((v) => !v)} aria-label="Toggle menu">
            <Menu size={20} />
          </button>
          <button type="button" className="brand-button" onClick={() => onNavigate('/feed')} aria-label="SocialPulse Home">
            <Brand />
          </button>
        </div>

        <form className={`search-wrap${searchOpen ? ' search-active' : ''}`} onSubmit={(e) => { e.preventDefault(); setSearchOpen(false); onNavigate('/search') }}>
          <Search size={17} />
          <input
            value={search}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => setSearch(e.target.value)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
            placeholder="Search people by name or @username"
            aria-label="Search people"
          />
          {search && <button type="button" className="icon-btn tiny" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}
          {searchOpen && search && (
            <div className="search-results">
              {searchMatches.filter((p) => p.id !== user.uid).slice(0, 6).map((person) => (
                <button type="button" key={person.id} onMouseDown={() => onNavigate(`/profile/${person.id}`)}>
                  <Avatar profile={person} size="small" />
                  <span><strong>{nameOf(person)}</strong><small>@{person.username}</small></span>
                  <ChevronRight size={15} />
                </button>
              ))}
              {!searchMatches.length && <p className="search-empty">No members found for “{search}”.</p>}
            </div>
          )}
        </form>

        <div className="top-actions">
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title="Toggle theme">
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button type="button" className="btn btn-primary btn-sm top-create-btn" onClick={() => { onNavigate('/feed'); setTimeout(() => document.getElementById('post-composer')?.focus(), 50) }}>
            <Plus size={16} /> <span>Create</span>
          </button>
          <div className="notification-anchor">
            <button type="button" className={`icon-btn${notificationsOpen ? ' selected' : ''}`} onClick={() => { setNotificationsOpen((o) => !o); loadNotifications() }} aria-label="Notifications">
              <Bell size={19} />
              {(unreadNotifications + inboundRequests.length) > 0 && <span className="dot-badge">{unreadNotifications + inboundRequests.length}</span>}
            </button>
            {notificationsOpen && (
              <div className="notification-popover card">
                <div className="popover-header">
                  <strong>Notifications</strong>
                  <button type="button" className="text-link" onClick={() => { setNotificationsOpen(false); onNavigate('/notifications') }}>See all</button>
                </div>
                {deviceNotifPermission === 'default' && (
                  <button type="button" className="device-notif-cta" onClick={enableDeviceNotifications}>
                    <Bell size={14} />
                    <span>Turn on device alerts</span>
                  </button>
                )}
                {notifications.slice(0, 5).map((n) => {
                  const meta = notificationMeta(n)
                  const Icon = meta.icon
                  return (
                    <button
                      type="button"
                      key={n.id}
                      className={`popover-item popover-item-btn${n.read ? '' : ' unread'}`}
                      onClick={() => openNotification(n)}
                    >
                      <span className={`notif-mini-icon ${meta.tone}`}><Icon size={14} /></span>
                      <span className="popover-item-copy">
                        <strong>{n.title}</strong>
                        {n.body && <p>{n.body}</p>}
                        <small>{dateLabel(n.createdAt)} · {meta.label}</small>
                      </span>
                      <ChevronRight size={14} className="notif-chevron" />
                    </button>
                  )
                })}
                {!notifications.length && <p className="popover-empty">You’re all caught up.</p>}
              </div>
            )}
          </div>
          <button type="button" className="profile-chip" onClick={() => onNavigate('/profile')}>
            <Avatar profile={profile} size="small" />
            <span>{nameOf(profile)}</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </header>

      <div className="page-layout">
        <aside className={`left-rail${mobileMenuOpen ? ' open' : ''}`}>
          <div className="rail-label">MENU</div>
          <nav className="main-nav" aria-label="Primary navigation">
            {navItems.map(({ path, key, label, icon: Icon, badge }) => (
              <button
                key={key}
                type="button"
                className={`nav-item${page === key ? ' active' : ''}`}
                onClick={() => { onNavigate(path); setMobileMenuOpen(false); setNotificationsOpen(false) }}
              >
                <Icon size={18} />
                <span>{label}</span>
                {badge ? <b className="nav-badge">{badge > 99 ? '99+' : badge}</b> : null}
              </button>
            ))}
          </nav>

          <div className="rail-divider" />
          <div className="rail-label">YOUR CIRCLE</div>
          {friends.slice(0, 5).map((person) => (
            <button type="button" key={person.id} className="circle-item" onClick={() => { openChat(person); setMobileMenuOpen(false) }}>
              <Avatar profile={person} size="tiny" />
              <span>{nameOf(person)}</span>
            </button>
          ))}
          {!friends.length && <p className="rail-empty">Follow people to start chatting.</p>}

          <div className="rail-bottom">
            <button type="button" onClick={() => onNavigate('/support')}><CircleHelp size={16} /> Help &amp; Support</button>
            <button type="button" onClick={signOutNow}><LogOut size={16} /> Log out</button>
          </div>
        </aside>

        <main className="main-content">
          {(page === 'Reels' || page === 'Messages' || page === 'Search') && (
            <div className="mobile-section-topbar">
              <button
                type="button"
                className="profile-handle-btn"
                aria-label="Switch account"
                onClick={() => setSwitcherOpen(true)}
              >
                {profile?.isPrivate && <Lock size={15} strokeWidth={2.4} />}
                <span>{profile?.username || nameOf(profile)}</span>
                <ChevronDown size={15} />
              </button>
            </div>
          )}

          {!user.emailVerified && (
            <div className="verify-banner" role="status">
              <Shield size={16} />
              <span>Verify your email address (<strong>{user.email}</strong>) for better account recovery.</span>
              <button type="button" className="text-link" onClick={() => requestEmailVerification().then((r) => onFlash(r.message)).catch((e) => onFlash(friendlyError(e), 'error'))}>
                Send link
              </button>
            </div>
          )}

          {loadError ? (
            <EmptyState icon={<ShieldCheck size={24} />} title="Could not load SocialPulse" text={loadError} action="Retry" onAction={() => loadData(true)} />
          ) : loadingData ? (
            <FeedSkeleton count={3} />
          ) : (
            <>
              {page === 'Feed' && (
                <FeedView
                  posts={posts.filter((p) => !blockedIds.has(p.userId))}
                  profile={profile}
                  stories={stories.filter((s) => !blockedIds.has(s.userId))}
                  userId={user.uid}
                  savedIds={savedIds}
                  composer={composer}
                  setComposer={setComposer}
                  visibility={postVisibility}
                  setVisibility={setPostVisibility}
                  mediaFile={postMediaFile}
                  setMediaFile={setPostMediaFile}
                  gifUrl={postGifUrl}
                  setGifUrl={setPostGifUrl}
                  busy={busy}
                  onPublish={publishPost}
                  onCreateStory={createStory}
                  onDeleteStory={requestDeleteStory}
                  onSave={savePost}
                  onEditPost={editPost}
                  onDeletePost={requestDeletePost}
                  onReact={(post, kind) => toggleReaction(['posts', post.id], post.userId, post.mine, kind)}
                  onCommentReact={(post, comment, kind) => toggleReaction(['posts', post.id, 'comments', comment.id], comment.userId, comment.mine, kind)}
                  commentDrafts={commentDrafts}
                  setCommentDrafts={setCommentDrafts}
                  expanded={expanded}
                  setExpanded={setExpanded}
                  onComment={(post) => addComment(post.id, post.userId)}
                  onEditComment={editComment}
                  onDeleteComment={deleteComment}
                  onLoadComments={loadComments}
                  commentLoading={commentLoading}
                  hasMore={feedHasMore}
                  loadingMore={loadingMorePosts}
                  onLoadMore={loadMorePosts}
                  onMessage={openChat}
                  onNavigate={onNavigate}
                  onReport={setReportTarget}
                  highlightedPostId={highlightedPostId}
                />
              )}

              {page === 'Reels' && (
                <ReelsView reels={reels.filter((r) => !blockedIds.has(r.userId))} onReact={(p) => toggleReaction(['posts', p.id], p.userId, p.mine, p.mine || 'Like')} onNavigate={onNavigate} />
              )}

              {page === 'Friends' && (
                <FollowersView
                  userId={user.uid}
                  profiles={profiles.filter((p) => !blockedIds.has(p.id))}
                  searchResults={searchMatches.filter((p) => !blockedIds.has(p.id))}
                  myFollows={myFollows}
                  followerIds={myFollowerIds}
                  followingIds={myFollowingIds}
                  mutualIds={mutualIds}
                  followRequests={inboundFollowRequests}
                  legacyRequests={inboundRequests}
                  onToggleFollow={toggleFollow}
                  onApproveFollow={approveFollow}
                  onDeclineFollow={declineFollow}
                  onRemoveFollower={removeFollower}
                  onAcceptLegacy={acceptFriend}
                  onDeclineLegacy={declineFriend}
                  onBlock={blockUser}
                  onMessage={openChat}
                  onNavigate={onNavigate}
                  search={search}
                  setSearch={setSearch}
                  tab={friendsTab}
                  setTab={setFriendsTab}
                />
              )}

              {page === 'Search' && (
                <SearchView
                  search={search}
                  setSearch={setSearch}
                  profiles={searchMatches.filter((p) => p.id !== user.uid && !blockedIds.has(p.id))}
                  posts={posts.filter((p) => !blockedIds.has(p.userId) && (p.body || '').toLowerCase().includes(search.trim().toLowerCase()))}
                  onNavigate={onNavigate}
                  onToggleFollow={toggleFollow}
                  myFollows={myFollows}
                  myFollowerIds={myFollowerIds}
                />
              )}

              {page === 'Messages' && (
                <MessagesView
                  conversations={conversations.filter((c) => c.person && !blockedIds.has(c.person.id) && !hiddenConvIds.includes(c.id))}
                  unreadByConv={unreadByConv}
                  active={activeConversation}
                  setActive={(conv) => { setActiveConversation(conv); if (conv) loadMessages(conv.id) }}
                  messages={messages}
                  messagesHasMore={messagesHasMore}
                  loadingOlder={loadingOlderMessages}
                  onLoadOlder={loadOlderMessages}
                  userId={user.uid}
                  profileMap={profileMap}
                  onSend={sendMessage}
                  onDeleteForEveryone={deleteMessageForEveryone}
                  onDeleteConversation={deleteConversation}
                  onViewOnce={openViewOncePhoto}
                  onPreviewImage={setImagePreviewUrl}
                  onCall={startCall}
                  onNavigate={onNavigate}
                  onBlock={blockUser}
                  onReport={setReportTarget}
                  onFlash={onFlash}
                />
              )}

              {page === 'Calls' && <CallsView friends={friends} onCall={startCall} onNavigate={onNavigate} />}

              {page === 'Saved' && (
                <div className="stack-page">
                  <div className="page-heading"><div><span className="eyebrow">BOOKMARKS</span><h1>Saved posts</h1><p>Private to your account.</p></div></div>
                  {savedPosts.length ? savedPosts.map((post) => (
                    <article className="card saved-post-card" key={post.id}>
                      <div className="saved-meta">
                        <Avatar profile={post.author} size="small" />
                        <div><strong>{nameOf(post.author)}</strong><small>{dateLabel(post.createdAt)}</small></div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => savePost(post.id)}>Remove</button>
                      </div>
                      {post.body && <p>{post.body}</p>}
                      {post.mediaUrl && post.mediaType !== 'video' && <img className="saved-thumb" src={post.mediaUrl} alt="Saved post" loading="lazy" />}
                    </article>
                  )) : <EmptyState icon={<Bookmark size={22} />} title="Nothing saved yet" text="Bookmark posts from the feed to revisit them here." action="Explore feed" onAction={() => onNavigate('/feed')} />}
                </div>
              )}

              {page === 'Notifications' && (
                <NotificationsView
                  notifications={notifications}
                  unreadCount={unreadNotifications}
                  onMarkAllRead={markAllNotificationsRead}
                  onOpen={openNotification}
                  onMarkRead={markNotificationRead}
                  deviceNotifPermission={deviceNotifPermission}
                  deviceNotifEnabled={deviceNotifEnabled}
                  onEnableDeviceNotifications={enableDeviceNotifications}
                  onDelete={async (id) => {
                    await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' }).catch(() => {})
                    const target = notifications.find((i) => i.id === id)
                    setNotifications((list) => list.filter((i) => i.id !== id))
                    if (target && !target.read) setUnreadNotifications((c) => Math.max(0, c - 1))
                  }}
                />
              )}

              {page === 'Profile' && (
                <OwnProfileView
                  profile={profile}
                  user={user}
                  posts={myPosts}
                  followersCount={myFollowerIds.length}
                  followingCount={myFollowingIds.length}
                  friendsCount={mutualIds.length}
                  hasAlerts={(unreadNotifications + inboundFollowRequests.length + inboundRequests.length) > 0}
                  onOpenSwitcher={() => setSwitcherOpen(true)}
                  onReload={() => loadData(false)}
                  onEditPost={editPost}
                  onDeletePost={requestDeletePost}
                  onPreviewPhoto={setImagePreviewUrl}
                  onOpenFollowers={() => { setFriendsTab('Followers'); onNavigate('/followers') }}
                  onOpenFollowing={() => { setFriendsTab('Following'); onNavigate('/following') }}
                  onNavigate={onNavigate}
                  onFlash={onFlash}
                />
              )}

              {page === 'UserProfile' && (
                <MemberProfileView
                  targetId={viewingUserId}
                  currentUserId={user.uid}
                  profileMap={profileMap}
                  myFollows={myFollows}
                  myFollowerIds={myFollowerIds}
                  mutualIds={mutualIds}
                  followVersion={followVersion}
                  blocked={blockedIds.has(viewingUserId)}
                  onToggleFollow={toggleFollow}
                  onBlock={blockUser}
                  onUnblock={unblockUser}
                  onMessage={openChat}
                  onReport={setReportTarget}
                  onNavigate={onNavigate}
                />
              )}

              {page === 'Settings' && (
                <SettingsView
                  user={user}
                  profile={profile}
                  blocks={blocks}
                  profileMap={profileMap}
                  theme={theme}
                  themeMode={themeMode}
                  setThemeMode={setThemeMode}
                  setTheme={setTheme}
                  toggleTheme={toggleTheme}
                  accentTheme={accentTheme}
                  setAccentTheme={setAccentTheme}
                  deviceNotifPermission={deviceNotifPermission}
                  deviceNotifEnabled={deviceNotifEnabled}
                  onEnableDeviceNotifications={enableDeviceNotifications}
                  onToggleDeviceNotifications={toggleDeviceNotifications}
                  onUnblock={unblockUser}
                  onReload={() => loadData(false)}
                  onNavigate={onNavigate}
                  onFlash={onFlash}
                />
              )}
            </>
          )}
        </main>

        <aside className="right-rail">
          <section className="card side-card">
            <div className="section-title">
              <h3>People you may know</h3>
              <button type="button" className="text-link" onClick={() => onNavigate('/friends')}>See all</button>
            </div>
            {suggestedPeople.slice(0, 4).map((person) => (
              <div className="suggested-person" key={person.id}>
                <button type="button" className="avatar-link" onClick={() => onNavigate(`/profile/${person.id}`)}>
                  <Avatar profile={person} size="small" />
                </button>
                <div className="person-meta" onClick={() => onNavigate(`/profile/${person.id}`)}>
                  <strong>{nameOf(person)}</strong>
                  <small>@{person.username}</small>
                </div>
                <button type="button" className="icon-btn tiny add-btn" title="Follow" aria-label={`Follow ${nameOf(person)}`} onClick={() => toggleFollow(person)}>
                  <UserPlus size={15} />
                </button>
              </div>
            ))}
            {!suggestedPeople.length && <p className="side-empty">You’re connected with everyone here!</p>}
          </section>

          <footer className="right-footer">
            <button type="button" onClick={() => onNavigate('/privacy')}>Privacy</button>
            <button type="button" onClick={() => onNavigate('/terms')}>Terms</button>
            <button type="button" onClick={() => onNavigate('/guidelines')}>Guidelines</button>
            <button type="button" onClick={() => onNavigate('/grievance')}>Grievance</button>
            <span>© {new Date().getFullYear()} SocialPulse</span>
          </footer>
        </aside>
      </div>

      {/* Modals & Overlays */}
      {imagePreviewUrl && (
        <div className="modal-backdrop" onClick={() => setImagePreviewUrl('')}>
          <div className="media-lightbox" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="icon-btn modal-close dark" onClick={() => setImagePreviewUrl('')} aria-label="Close"><X size={18} /></button>
            <img src={imagePreviewUrl} alt="Full size preview" />
          </div>
        </div>
      )}
      {viewOncePhoto && (
        <div className="modal-backdrop">
          <div className="media-lightbox">
            <div className="lightbox-bar"><span>View-once photo</span><button type="button" className="icon-btn" onClick={() => setViewOncePhoto(null)}><X size={18} /></button></div>
            <img src={viewOncePhoto.url} alt="View-once photo" />
            <small>This photo is marked as opened for your account.</small>
          </div>
        </div>
      )}
      {call && (
        <CallModal
          key={call.callId}
          call={call.person?.avatarUrl ? call : { ...call, person: profileMap.get(call.otherUserId) || call.person }}
          friends={friends}
          onAccept={acceptCall}
          onEnd={() => finishCall()}
          onToggleTrack={toggleCallTrack}
          onToggleSpeaker={toggleSpeaker}
          onToggleScreenShare={toggleScreenShare}
          onSwitchCamera={switchCamera}
          onInvite={inviteFriendToCall}
          version={callVersion}
        />
      )}
      <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} onSubmitted={(msg) => onFlash(msg)} />
      <Suspense fallback={null}>
        {switcherOpen && (
          <AccountSwitcherModal
            open={switcherOpen}
            currentUser={user}
            onClose={() => setSwitcherOpen(false)}
            onLogout={signOutNow}
            onRegister={() => onNavigate('/register')}
            onFlash={onFlash}
          />
        )}
        {cameraOpen && (
          <CameraCreateModal
            open={cameraOpen}
            onClose={() => setCameraOpen(false)}
            onError={(msg) => onFlash(msg, 'error')}
            onAddStory={(file, caption) => createStory(file, caption)}
            onPostPhoto={async (file, caption) => {
              try {
                if (file.type.startsWith('video/')) {
                  const duration = await videoDurationOf(file)
                  if (duration && duration > 90) throw new Error('Reels must be 90 seconds or shorter.')
                }
                const mediaType = mediaKindForFile(file)
                const mediaUrl = await uploadCloudinaryFile(file, 'posts')
                await addDoc(collection(db, 'posts'), {
                  userId: user.uid,
                  body: String(caption || '').trim(),
                  visibility: postVisibility,
                  mediaUrl,
                  mediaType,
                  createdAt: serverTimestamp(),
                })
                await loadData(false)
                onFlash(mediaType === 'video' ? 'Your reel is live!' : 'Photo posted!')
                return true
              } catch (error) {
                onFlash(friendlyError(error), 'error')
                return false
              }
            }}
          />
        )}
      </Suspense>
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        danger={Boolean(confirmState?.danger)}
        onCancel={() => setConfirmState(null)}
        onConfirm={() => confirmState?.onConfirm?.()}
      />

      {/* Floating glassmorphic mobile bottom navigation bar */}
      <nav
        className="mobile-pill-nav"
        aria-label="Mobile navigation"
        style={{ '--active-index': pillIndex }}
      >
        <span className={`mobile-pill-thumb${pillSliding ? ' is-sliding' : ''}`} aria-hidden="true">
          <span className="mobile-pill-thumb-inner" />
        </span>
        <button
          type="button"
          className={`mobile-pill-item${page === 'Feed' ? ' active' : ''}`}
          aria-label="Home"
          aria-current={page === 'Feed' ? 'page' : undefined}
          onClick={() => onNavigate('/feed')}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill={page === 'Feed' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            {page === 'Feed' ? (
              <path d="M12.71 2.29a1 1 0 0 0-1.42 0l-8.5 8.5A1 1 0 0 0 3.5 12.5H4v7a2.5 2.5 0 0 0 2.5 2.5H9a1 1 0 0 0 1-1v-4.5a2 2 0 0 1 4 0V21a1 1 0 0 0 1 1h2.5a2.5 2.5 0 0 0 2.5-2.5v-7h.5a1 1 0 0 0 .71-1.71l-8.5-8.5Z" />
            ) : (
              <>
                <path d="M3.5 10.75 12 3l8.5 7.75" />
                <path d="M5.5 9.5V19a2 2 0 0 0 2 2H10v-5a2 2 0 0 1 4 0v5h2.5a2 2 0 0 0 2-2V9.5" />
              </>
            )}
          </svg>
        </button>

        <button
          type="button"
          className={`mobile-pill-item${page === 'Reels' ? ' active' : ''}`}
          aria-label="Reels"
          aria-current={page === 'Reels' ? 'page' : undefined}
          onClick={() => onNavigate('/reels')}
        >
          <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="5.5" />
            <path d="M10 8.9v6.2a.5.5 0 0 0 .76.43l5.1-3.1a.5.5 0 0 0 0-.86l-5.1-3.1a.5.5 0 0 0-.76.43Z" fill={page === 'Reels' ? 'currentColor' : 'none'} />
          </svg>
        </button>

        <button
          type="button"
          className={`mobile-pill-item${page === 'Messages' ? ' active' : ''}`}
          aria-label="Messages"
          aria-current={page === 'Messages' ? 'page' : undefined}
          onClick={() => onNavigate('/messages')}
        >
          <span className="mobile-pill-icon-wrap">
            <Send size={22} strokeWidth={2.1} fill={page === 'Messages' ? 'currentColor' : 'none'} />
            {totalUnreadMessages > 0 && <i className="mobile-pill-dot" aria-label={`${totalUnreadMessages} unread messages`} />}
          </span>
        </button>

        <button
          type="button"
          className={`mobile-pill-item${page === 'Search' ? ' active' : ''}`}
          aria-label="Search"
          aria-current={page === 'Search' ? 'page' : undefined}
          onClick={() => onNavigate('/search')}
        >
          <Search size={23} strokeWidth={page === 'Search' ? 2.6 : 2.1} />
        </button>

        <button
          type="button"
          className={`mobile-pill-item mobile-pill-avatar-btn${page === 'Profile' ? ' active' : ''}`}
          aria-label="Profile"
          aria-current={page === 'Profile' ? 'page' : undefined}
          onClick={() => onNavigate('/profile')}
        >
          <span className="mobile-pill-icon-wrap">
            <Avatar profile={profile} size="small" />
            {(unreadNotifications + inboundRequests.length) > 0 && (
              <i className="mobile-pill-dot" aria-label="New notifications" />
            )}
          </span>
        </button>
      </nav>
    </div>
  )
}

function FeedView({
  posts, profile, stories, userId, savedIds, composer, setComposer, visibility, setVisibility,
  mediaFile, setMediaFile, gifUrl, setGifUrl, busy, onPublish, onCreateStory, onDeleteStory, onSave, onEditPost,
  onDeletePost, onReact, onCommentReact, commentDrafts, setCommentDrafts, expanded, setExpanded,
  onComment, onEditComment, onDeleteComment, onLoadComments, commentLoading, hasMore, loadingMore, onLoadMore,
  onMessage, onNavigate, onReport, highlightedPostId,
}) {
  const [showGifInput, setShowGifInput] = useState(false)
  const [studioOpen, setStudioOpen] = useState(false)
  const [studioBlank, setStudioBlank] = useState(false)
  const previewUrl = useObjectUrl(mediaFile)
  return (
    <div className="stack-page">
      <div className="welcome-row">
        <div>
          <span className="eyebrow">{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase()}</span>
          <h1>Your people, your pulse</h1>
        </div>
        <span className="pill-badge"><Sparkles size={14} /> Latest</span>
      </div>

      <StoriesStrip stories={stories} profile={profile} onCreate={onCreateStory} onDelete={onDeleteStory} />

      <form className="card composer" onSubmit={onPublish}>
        <div className="composer-top">
          <Avatar profile={profile} />
          <textarea id="post-composer" value={composer} onChange={(e) => setComposer(e.target.value)} placeholder="Share a thought, moment, or update…" rows={2} maxLength={5000} />
        </div>
        {mediaFile && (
          <div className="composer-preview">
            <button type="button" className="icon-btn tiny preview-remove" onClick={() => setMediaFile(null)} aria-label="Remove media"><X size={14} /></button>
            {!mediaFile.type.startsWith('video/') && (
              <button
                type="button"
                className="btn btn-secondary btn-sm preview-edit-btn"
                onClick={() => { setStudioBlank(false); setStudioOpen(true) }}
              >
                <Wand2 size={14} /> Edit photo
              </button>
            )}
            {previewUrl && (mediaFile.type.startsWith('video/') ? <video src={previewUrl} controls playsInline /> : <img src={previewUrl} alt="Upload preview" />)}
          </div>
        )}
        {showGifInput && (
          <label className="field" style={{ marginTop: 8 }}>
            <span>HTTPS GIF link</span>
            <input type="url" value={gifUrl} onChange={(e) => setGifUrl(e.target.value)} placeholder="https://..." />
          </label>
        )}
        <div className="composer-bottom">
          <div className="composer-tools">
            <label className="tool-btn"><Image size={16} /> Photo/Video<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={(e) => { const f = e.target.files?.[0]; if (f) { setMediaFile(f); setGifUrl('') } e.target.value = '' }} /></label>
            <button
              type="button"
              className="tool-btn"
              onClick={() => {
                setStudioBlank(!mediaFile || mediaFile.type.startsWith('video/'))
                setStudioOpen(true)
              }}
            >
              <Wand2 size={16} /> Studio
            </button>
            <button type="button" className={`tool-btn${showGifInput ? ' active' : ''}`} onClick={() => { setShowGifInput((v) => !v); setMediaFile(null) }}><Smile size={16} /> GIF</button>
            <select className="visibility-select" value={visibility} onChange={(e) => setVisibility(e.target.value)} aria-label="Post visibility">
              <option value="public">Public</option>
              <option value="friends">Followers</option>
              <option value="private">Only me</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || (!composer.trim() && !mediaFile && !gifUrl.trim())}>
            {busy ? <><span className="btn-spinner" /> Posting…</> : <><Send size={14} /> Post</>}
          </button>
        </div>
      </form>
      {studioOpen && (
        <Suspense fallback={null}>
          <ImageEditorModal
            open={studioOpen}
            file={studioBlank ? null : mediaFile}
            mode="post"
            title={studioBlank ? 'Create Post Image' : 'Edit Post Photo'}
            onClose={() => { setStudioOpen(false); setStudioBlank(false) }}
            onDone={(editedFile) => {
              setMediaFile(editedFile)
              setGifUrl('')
              setShowGifInput(false)
              setStudioOpen(false)
              setStudioBlank(false)
            }}
          />
        </Suspense>
      )}

      {posts.length ? posts.map((post) => (
        <PostCard
          key={post.id}
          post={post}
          highlighted={highlightedPostId === post.id}
          owned={post.userId === userId}
          userId={userId}
          saved={savedIds.includes(post.id)}
          onSave={() => onSave(post.id)}
          onEditPost={onEditPost}
          onDeletePost={onDeletePost}
          onReact={(kind) => onReact(post, kind)}
          onCommentReact={(comment, kind) => onCommentReact(post, comment, kind)}
          commentDraft={commentDrafts[post.id] || ''}
          setCommentDraft={(val) => setCommentDrafts((c) => ({ ...c, [post.id]: val }))}
          expanded={Boolean(expanded[post.id])}
          toggleExpanded={() => {
            const opening = !expanded[post.id]
            setExpanded((c) => ({ ...c, [post.id]: opening }))
            if (opening && !post.commentsLoaded) onLoadComments(post.id)
          }}
          onComment={() => onComment(post)}
          onEditComment={(cid, body) => onEditComment(post.id, cid, body)}
          onDeleteComment={(cid) => onDeleteComment(post.id, cid)}
          onLoadOlderComments={() => onLoadComments(post.id, true)}
          commentsLoading={Boolean(commentLoading[post.id])}
          onMessage={() => onMessage(post.author)}
          onNavigate={onNavigate}
          onReport={onReport}
        />
      )) : (
        <EmptyState icon={<MessageCircle size={22} />} title="Your feed is ready" text="Share the first post or discover people to fill your circle." action="Find people" onAction={() => onNavigate('/friends')} />
      )}

      {posts.length > 0 && hasMore && (
        <button type="button" className="btn btn-secondary load-more" onClick={onLoadMore} disabled={loadingMore}>
          {loadingMore ? 'Loading more…' : 'Load older posts'}
        </button>
      )}
    </div>
  )
}

function PostCard({
  post, highlighted = false, owned, userId, saved, onSave, onEditPost, onDeletePost, onReact, onCommentReact,
  commentDraft, setCommentDraft, expanded, toggleExpanded, onComment, onEditComment, onDeleteComment,
  onLoadOlderComments, commentsLoading, onMessage, onNavigate, onReport,
}) {
  const [picker, setPicker] = useState(false)
  const [commentPicker, setCommentPicker] = useState(null)
  const [editingCommentId, setEditingCommentId] = useState(null)
  const [editingCommentBody, setEditingCommentBody] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState(post.body || '')
  const [savingEdit, setSavingEdit] = useState(false)

  useEffect(() => { if (!editing) setEditBody(post.body || '') }, [post.body, editing])

  const saveEdit = async (e) => {
    e.preventDefault(); setSavingEdit(true)
    const ok = await onEditPost(post.id, editBody)
    setSavingEdit(false)
    if (ok) setEditing(false)
  }

  const totalReactions = post.reactionCount ?? (post.reactions || []).length
  const VisIcon = post.visibility === 'private' ? Lock : post.visibility === 'friends' ? Users : Globe

  return (
    <article className={`card post-card${highlighted ? ' is-highlighted' : ''}`} data-post-id={post.id}>
      <header className="post-header">
        <button type="button" className="post-author" onClick={() => onNavigate(`/profile/${post.userId}`)}>
          <Avatar profile={post.author} />
          <div>
            <strong>{nameOf(post.author)}</strong>
            <span>@{post.author?.username} · {dateLabel(post.createdAt)}{post.editedAt ? ' · edited' : ''} · <VisIcon size={12} /></span>
          </div>
        </button>
        <div className="menu-wrap">
          <button type="button" className="icon-btn" aria-label="Post options" onClick={() => setMenuOpen((v) => !v)}><MoreHorizontal size={19} /></button>
          {menuOpen && (
            <div className="dropdown-menu card">
              <button type="button" onClick={() => { setMenuOpen(false); onSave() }}><Bookmark size={15} /> {saved ? 'Remove saved' : 'Save post'}</button>
              {owned ? (
                <>
                  <button type="button" onClick={() => { setEditing(true); setMenuOpen(false) }}><Pencil size={15} /> Edit post</button>
                  <button type="button" className="danger-item" onClick={() => { setMenuOpen(false); onDeletePost(post.id) }}><Trash2 size={15} /> Delete post</button>
                </>
              ) : (
                <button type="button" className="danger-item" onClick={() => { setMenuOpen(false); onReport({ type: 'post', id: post.id, ownerId: post.userId, label: `Post by ${nameOf(post.author)}` }) }}>
                  <Flag size={15} /> Report post
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {editing ? (
        <form className="post-edit-form" onSubmit={saveEdit}>
          <textarea value={editBody} onChange={(e) => setEditBody(e.target.value)} maxLength={5000} rows={3} />
          <div className="edit-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      ) : (
        post.body && <p className="post-text">{post.body}</p>
      )}

      {post.mediaUrl && safeHttpsMediaUrl(post.mediaUrl) && (
        <div className="post-media">
          {post.mediaType === 'video' ? <video src={post.mediaUrl} controls playsInline preload="metadata" /> : <img src={post.mediaUrl} alt="Shared media" loading="lazy" />}
        </div>
      )}

      <div className="post-stats">
        <span>{totalReactions} {totalReactions === 1 ? 'reaction' : 'reactions'}</span>
        <button type="button" className="text-link" onClick={toggleExpanded}>{post.commentCount || 0} {post.commentCount === 1 ? 'comment' : 'comments'}</button>
      </div>

      <div className="post-actions">
        <div className="reaction-wrap" onMouseLeave={() => setPicker(false)}>
          <button type="button" className={`post-action${post.mine ? ' reacted' : ''}`} onClick={() => onReact(post.mine || 'Like')} onMouseEnter={() => setPicker(true)}>
            {post.mine ? emojiFor(post.mine) : <ThumbsUp size={17} />} {post.mine || 'Like'}
          </button>
          {picker && (
            <div className="reaction-picker card">
              {reactionOptions.map((r) => (
                <button type="button" key={r.name} title={r.name} aria-label={r.name} onClick={() => { onReact(r.name); setPicker(false) }}>{r.emoji}</button>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="post-action" onClick={toggleExpanded}><MessageCircle size={17} /> Comment</button>
        {!owned && <button type="button" className="post-action" onClick={onMessage}><Send size={16} /> Message</button>}
      </div>

      {expanded && (
        <div className="comments-area">
          {commentsLoading && !(post.comments || []).length && <p className="muted-note">Loading comments…</p>}
          {(post.comments || []).map((comment) => (
            <div className="comment-row" key={comment.id}>
              <Avatar profile={comment.author} size="small" />
              <div className="comment-content">
                <div className="comment-bubble">
                  <strong>{nameOf(comment.author)}</strong>
                  {editingCommentId === comment.id ? (
                    <form
                      className="comment-edit-form"
                      onSubmit={async (e) => {
                        e.preventDefault()
                        const ok = await onEditComment(comment.id, editingCommentBody)
                        if (ok) { setEditingCommentId(null); setEditingCommentBody('') }
                      }}
                    >
                      <input value={editingCommentBody} onChange={(e) => setEditingCommentBody(e.target.value)} maxLength={2000} autoFocus aria-label="Edit comment" />
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingCommentId(null)}>Cancel</button>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={!editingCommentBody.trim()}>Save</button>
                    </form>
                  ) : (
                    <p>{comment.body}</p>
                  )}
                </div>
                <div className="comment-tools">
                  {/* FIXED BUG F1: Passes (comment, kind) properly! */}
                  <div className="reaction-wrap" onMouseLeave={() => setCommentPicker(null)}>
                    <button type="button" className={comment.mine ? 'comment-reacted' : ''} onClick={() => onCommentReact(comment, comment.mine || 'Like')} onMouseEnter={() => setCommentPicker(comment.id)}>
                      {comment.mine ? `${emojiFor(comment.mine)} ${comment.mine}` : 'Like'}
                    </button>
                    {commentPicker === comment.id && (
                      <div className="reaction-picker small card">
                        {reactionOptions.map((r) => (
                          <button type="button" key={r.name} onClick={() => { onCommentReact(comment, r.name); setCommentPicker(null) }}>{r.emoji}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  {comment.reactionCount > 0 && <span>{comment.reactionCount}</span>}
                  <span>{dateLabel(comment.createdAt)}{comment.editedAt ? ' · edited' : ''}</span>
                  {comment.userId === userId ? (
                    <>
                      <button type="button" onClick={() => { setEditingCommentId(comment.id); setEditingCommentBody(comment.body || '') }}>Edit</button>
                      <button type="button" className="danger-link" onClick={() => onDeleteComment(comment.id)}>Delete</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => onReport({ type: 'comment', id: `${post.id}/${comment.id}`, ownerId: comment.userId, label: `Comment by ${nameOf(comment.author)}` })}>Report</button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {post.commentsHasMore && <button type="button" className="text-link" onClick={onLoadOlderComments}>Load older comments</button>}
          <form className="comment-form" onSubmit={(e) => { e.preventDefault(); onComment() }}>
            <Avatar profile={post.myProfile} size="small" />
            <input value={commentDraft} onChange={(e) => setCommentDraft(e.target.value)} placeholder="Write a comment…" maxLength={2000} />
            <button type="submit" className="icon-btn send-btn" disabled={!commentDraft.trim()} aria-label="Post comment"><Send size={15} /></button>
          </form>
        </div>
      )}
    </article>
  )
}

function StoriesStrip({ stories, profile, onCreate, onDelete }) {
  const [createOpen, setCreateOpen] = useState(false)
  const [file, setFile] = useState(null)
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [viewer, setViewer] = useState(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorBlank, setEditorBlank] = useState(false)
  const storyPreviewUrl = useObjectUrl(file)

  const groups = [...stories.reduce((map, s) => {
    const g = map.get(s.userId) || { userId: s.userId, author: s.author, items: [] }
    g.items.push(s); map.set(s.userId, g); return map
  }, new Map()).values()]
  const ownGroup = groups.find((g) => g.userId === profile?.id)
  const active = viewer?.items?.[viewer.index]

  const submit = async (e) => {
    e.preventDefault(); if (!file) return
    setBusy(true); const ok = await onCreate(file, caption); setBusy(false)
    if (ok) { setCreateOpen(false); setFile(null); setCaption('') }
  }

  return (
    <>
      <section className="card stories-card">
        <div className="stories-list">
          <div className="story-add">
            <button type="button" className="story-btn" onClick={() => ownGroup ? setViewer({ ...ownGroup, index: 0 }) : setCreateOpen(true)}>
              <span className={ownGroup ? 'story-ring' : 'story-own-wrap'}>
                <Avatar profile={profile} size="large" />
              </span>
              <span className="story-name">Your story</span>
            </button>
            <button type="button" className="story-plus" aria-label="Add story" onClick={() => setCreateOpen(true)}><Plus size={15} strokeWidth={2.8} /></button>
          </div>
          {groups.filter((g) => g.userId !== profile?.id).map((g) => (
            <button type="button" key={g.userId} className="story-btn" onClick={() => setViewer({ ...g, index: 0 })}>
              <span className="story-ring"><Avatar profile={g.author} size="large" /></span>
              <span className="story-name">{g.author?.username || nameOf(g.author).split(' ')[0]}</span>
            </button>
          ))}
        </div>
      </section>

      {createOpen && (
        <div className="modal-backdrop" onClick={() => setCreateOpen(false)}>
          <form className="modal-dialog card" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="icon-btn modal-close" onClick={() => setCreateOpen(false)}><X size={17} /></button>
            <h3>Add to your story</h3>
            <p>Photos and short clips disappear automatically after 24 hours.</p>
            <label className="file-drop"><Camera size={18} /> {file ? file.name : 'Choose a photo or video'}<input type="file" hidden accept="image/*,video/mp4,video/webm" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
            {file && !file.type.startsWith('video/') && (
              <div className="story-editor-preview">
                {storyPreviewUrl && <img src={storyPreviewUrl} alt="Story preview" />}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm story-edit-trigger"
                  onClick={() => { setEditorBlank(false); setEditorOpen(true) }}
                >
                  <Wand2 size={14} /> Edit: Filters, Fonts &amp; Stickers
                </button>
              </div>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-block"
              onClick={() => { setEditorBlank(true); setEditorOpen(true) }}
            >
              <Type size={16} /> Create styled text story
            </button>
            <label className="field"><span>Caption (optional)</span><input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={180} placeholder="Add context…" /></label>
            <button type="submit" className="btn btn-primary btn-block" disabled={busy || !file}>{busy ? 'Uploading…' : 'Share story'}</button>
          </form>
        </div>
      )}
      {editorOpen && (
        <Suspense fallback={null}>
          <ImageEditorModal
            open={editorOpen}
            file={editorBlank ? null : file}
            mode="story"
            title={editorBlank ? 'Create Text Story' : 'Edit Story'}
            onClose={() => { setEditorOpen(false); setEditorBlank(false) }}
            onDone={(editedFile) => {
              setFile(editedFile)
              setEditorOpen(false)
              setEditorBlank(false)
            }}
          />
        </Suspense>
      )}

      {active && (
        <div className="modal-backdrop" onClick={() => setViewer(null)}>
          <div className="story-viewer" onClick={(e) => e.stopPropagation()}>
            <div className="story-progress-bars">
              {viewer.items.map((item, idx) => (
                <i key={item.id} className={idx <= viewer.index ? 'active' : ''} />
              ))}
            </div>
            <header>
              <Avatar profile={viewer.author} size="small" />
              <strong>{nameOf(viewer.author)}</strong>
              <span>{dateLabel(active.createdAt)}</span>
              {viewer.userId === profile?.id && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete story"
                  title="Delete story"
                  onClick={() => onDelete(active.id, () => {
                    const remaining = viewer.items.filter((item) => item.id !== active.id)
                    if (!remaining.length) setViewer(null)
                    else setViewer({ ...viewer, items: remaining, index: Math.max(0, Math.min(viewer.index, remaining.length - 1)) })
                  })}
                >
                  <Trash2 size={18} />
                </button>
              )}
              <button type="button" className="icon-btn" aria-label="Close story" onClick={() => setViewer(null)}><X size={18} /></button>
            </header>
            {active.mediaType === 'video' ? <video src={active.mediaUrl} controls autoPlay playsInline /> : <img src={active.mediaUrl} alt={active.caption || 'Story'} />}
            {viewer.items.length > 1 && (
              <div className="story-tap-nav">
                <button type="button" aria-label="Previous story" disabled={viewer.index === 0} onClick={() => setViewer((v) => v ? { ...v, index: Math.max(0, v.index - 1) } : null)} />
                <button type="button" aria-label="Next story" disabled={viewer.index >= viewer.items.length - 1} onClick={() => setViewer((v) => v ? { ...v, index: Math.min(v.items.length - 1, v.index + 1) } : null)} />
              </div>
            )}
            {active.caption && <p className="story-caption">{active.caption}</p>}
          </div>
        </div>
      )}
    </>
  )
}

function ReelsView({ reels, onReact, onNavigate }) {
  return (
    <div className="stack-page">
      <div className="page-heading"><div><span className="eyebrow">SHORT VIDEOS</span><h1>Reels</h1><p>Watch vertical clips shared by the community.</p></div></div>
      {reels.length ? (
        <div className="reels-grid">
          {reels.map((p) => (
            <article className="card reel-card" key={p.id}>
              <video src={p.mediaUrl} controls playsInline preload="metadata" />
              <div className="reel-meta">
                <button type="button" className="avatar-link" onClick={() => onNavigate(`/profile/${p.userId}`)}><Avatar profile={p.author} size="small" /></button>
                <div><strong>{nameOf(p.author)}</strong><small>{p.body || 'Shared reel'}</small></div>
                <button type="button" className={`icon-btn${p.mine ? ' reacted' : ''}`} onClick={() => onReact(p)}>{p.mine ? '❤️' : '🤍'} {p.reactionCount || 0}</button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState icon={<Film size={22} />} title="No reels yet" text="Upload a short video from the Feed to appear here." action="Go to Feed" onAction={() => onNavigate('/feed')} />
      )}
    </div>
  )
}

function FollowersView({
  userId, profiles, searchResults, myFollows = [], followerIds = [], followingIds = [], mutualIds = [],
  followRequests = [], legacyRequests = [],
  onToggleFollow, onApproveFollow, onDeclineFollow, onRemoveFollower, onAcceptLegacy, onDeclineLegacy,
  onBlock, onMessage, onNavigate, search, setSearch, tab: controlledTab, setTab: setControlledTab,
}) {
  const [localTab, setLocalTab] = useState('Discover')
  const tab = (controlledTab === 'Friends' ? 'Followers' : controlledTab) || localTab
  const setTab = setControlledTab || setLocalTab

  const followerSet = new Set(followerIds)
  const followingSet = new Set(followingIds)
  const mutualSet = new Set(mutualIds)

  const followers = followerIds.map((id) => profiles.find((p) => p.id === id)).filter(Boolean)
  const following = followingIds.map((id) => profiles.find((p) => p.id === id)).filter(Boolean)
  const source = search.trim().length >= 2 ? searchResults : profiles
  const discover = source.filter((p) => p.id !== userId)
  const requestTotal = followRequests.length + legacyRequests.length

  const followButtonFor = (person) => {
    const row = myFollows.find((f) => f.followingId === person.id)
    if (row?.status === 'accepted') {
      return (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow(person)}>
          <Check size={14} /> Following
        </button>
      )
    }
    if (row?.status === 'pending') {
      return (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow(person)}>
          <Check size={14} /> Requested
        </button>
      )
    }
    const followsYou = followerSet.has(person.id)
    return (
      <button type="button" className="btn btn-primary btn-sm" onClick={() => onToggleFollow(person)}>
        <UserPlus size={14} /> {followsYou ? 'Follow back' : 'Follow'}
      </button>
    )
  }

  return (
    <div className="stack-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PEOPLE &amp; CONNECTIONS</span>
          <h1>Followers &amp; Following</h1>
          <p>{followers.length} followers · {following.length} following</p>
        </div>
      </div>
      <div className="tabs-bar">
        <button type="button" className={tab === 'Discover' ? 'active' : ''} onClick={() => setTab('Discover')}>Discover</button>
        <button type="button" className={tab === 'Followers' ? 'active' : ''} onClick={() => setTab('Followers')}>Followers ({followers.length})</button>
        <button type="button" className={tab === 'Following' ? 'active' : ''} onClick={() => setTab('Following')}>Following ({following.length})</button>
        <button type="button" className={tab === 'Requests' ? 'active' : ''} onClick={() => setTab('Requests')}>Requests ({requestTotal})</button>
      </div>

      {tab === 'Discover' && (
        <>
          <label className="search-input card" style={{ padding: '10px 14px' }}>
            <Search size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search SocialPulse members…" />
          </label>
          <div className="people-grid">
            {discover.map((person) => (
              <article className="card person-card" key={person.id}>
                <button type="button" className="avatar-link" onClick={() => onNavigate(`/profile/${person.id}`)}><Avatar profile={person} size="large" /></button>
                <button type="button" className="person-name-btn" onClick={() => onNavigate(`/profile/${person.id}`)}>{nameOf(person)}</button>
                <small>@{person.username}{person.isPrivate ? ' · 🔒 Private' : ''}</small>
                <p>{person.bio || person.headline || 'SocialPulse member'}</p>
                <div className="person-actions">
                  {followButtonFor(person)}
                  <button type="button" className="icon-btn tiny" title="Block user" onClick={() => onBlock(person)}><Ban size={14} /></button>
                </div>
              </article>
            ))}
          </div>
          {!discover.length && <EmptyState icon={<Users size={22} />} title="No members found" text="Try another search term." />}
        </>
      )}

      {tab === 'Followers' && (
        followers.length ? (
          <div className="people-grid">
            {followers.map((person) => (
              <article className="card person-card" key={person.id}>
                <button type="button" className="avatar-link" onClick={() => onNavigate(`/profile/${person.id}`)}><Avatar profile={person} size="large" /></button>
                <button type="button" className="person-name-btn" onClick={() => onNavigate(`/profile/${person.id}`)}>{nameOf(person)}</button>
                <small>@{person.username} · {followingSet.has(person.id) ? 'Mutual' : 'Follows you'}</small>
                <div className="person-actions">
                  {mutualSet.has(person.id)
                    ? <button type="button" className="btn btn-primary btn-sm" onClick={() => onMessage(person)}><MessageCircle size={14} /> Message</button>
                    : followButtonFor(person)}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRemoveFollower?.(person.id)}>Remove</button>
                </div>
              </article>
            ))}
          </div>
        ) : <EmptyState icon={<Users size={22} />} title="No followers yet" text="Share moments or follow people to grow your audience." />
      )}

      {tab === 'Following' && (
        following.length ? (
          <div className="people-grid">
            {following.map((person) => (
              <article className="card person-card" key={person.id}>
                <button type="button" className="avatar-link" onClick={() => onNavigate(`/profile/${person.id}`)}><Avatar profile={person} size="large" /></button>
                <button type="button" className="person-name-btn" onClick={() => onNavigate(`/profile/${person.id}`)}>{nameOf(person)}</button>
                <small>@{person.username}{followerSet.has(person.id) ? ' · Follows you' : ' · Following'}</small>
                <div className="person-actions">
                  {mutualSet.has(person.id) && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onMessage(person)}><MessageCircle size={14} /> Message</button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow(person)}>Unfollow</button>
                </div>
              </article>
            ))}
          </div>
        ) : <EmptyState icon={<Users size={22} />} title="Not following anyone yet" text="Tap Follow on people in Discover to start following." />
      )}

      {tab === 'Requests' && (
        <div className="stack-page">
          {followRequests.map((req) => {
            const person = profiles.find((p) => p.id === req.followerId)
            return (
              <div className="card list-row" key={req.id}>
                <button type="button" className="avatar-link" onClick={() => person && onNavigate(`/profile/${person.id}`)}><Avatar profile={person} /></button>
                <div className="row-copy">
                  <button type="button" className="row-name-link" onClick={() => person && onNavigate(`/profile/${person.id}`)}>{nameOf(person)}</button>
                  <small>Follow request · {dateLabel(req.createdAt)}</small>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onApproveFollow(req)}>Approve</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDeclineFollow(req)}>Decline</button>
              </div>
            )
          })}
          {legacyRequests.map((req) => {
            const person = profiles.find((p) => p.id === req.requesterId)
            return (
              <div className="card list-row" key={req.id}>
                <button type="button" className="avatar-link" onClick={() => person && onNavigate(`/profile/${person.id}`)}><Avatar profile={person} /></button>
                <div className="row-copy">
                  <button type="button" className="row-name-link" onClick={() => person && onNavigate(`/profile/${person.id}`)}>{nameOf(person)}</button>
                  <small>Follow request · {dateLabel(req.createdAt)}</small>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onAcceptLegacy(req)}>Approve</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDeclineLegacy(req)}>Decline</button>
              </div>
            )
          })}
          {!requestTotal && <EmptyState icon={<UserCheck size={22} />} title="No pending requests" text="You’re all caught up." />}
        </div>
      )}
    </div>
  )
}

function SearchView({ search, setSearch, profiles, posts, onNavigate, onToggleFollow, myFollows = [], myFollowerIds = [] }) {
  const followByTarget = new Map(myFollows.map((f) => [f.followingId, f.status]))
  const followerSet = new Set(myFollowerIds)
  return (
    <div className="stack-page search-view-page">
      <div className="page-heading search-desktop-heading"><div><span className="eyebrow">DISCOVER</span><h1>Search</h1></div></div>
      <label className="search-input card search-only-bar">
        <Search size={18} />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people or posts…" autoFocus />
        {search && (
          <button type="button" className="icon-btn tiny" onClick={() => setSearch('')} aria-label="Clear search">
            <X size={15} />
          </button>
        )}
      </label>
      <h3>People ({profiles.length})</h3>
      <div className="people-grid">
        {profiles.map((p) => {
          const status = followByTarget.get(p.id)
          const followsYou = followerSet.has(p.id)
          return (
            <div className="card list-row" key={p.id}>
              <button type="button" className="avatar-btn" onClick={() => onNavigate(`/profile/${p.id}`)}>
                <Avatar profile={p} />
              </button>
              <div className="row-copy click" onClick={() => onNavigate(`/profile/${p.id}`)}>
                <strong>{nameOf(p)}</strong>
                <small>@{p.username}{p.isPrivate ? ' · 🔒 Private' : ''}</small>
              </div>
              {status === 'accepted' ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow?.(p)}>Following</button>
              ) : status === 'pending' ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow?.(p)}>Requested</button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onToggleFollow?.(p)}>{followsYou ? 'Follow back' : 'Follow'}</button>
              )}
            </div>
          )
        })}
      </div>
      {search.trim() && (
        <>
          <h3>Matching posts ({posts.length})</h3>
          {posts.map((p) => (
            <article className="card saved-post-card" key={p.id}>
              <strong>{nameOf(p.author)}</strong>
              <p>{p.body}</p>
            </article>
          ))}
        </>
      )}
    </div>
  )
}

const CHAT_THEMES = [
  { id: 'violet', label: 'Violet', color: '#6d4aff', gradient: 'linear-gradient(135deg, #6d4aff, #a855f7)' },
  { id: 'ocean', label: 'Ocean', color: '#0284c7', gradient: 'linear-gradient(135deg, #0284c7, #22d3ee)' },
  { id: 'rose', label: 'Sunset', color: '#e11d48', gradient: 'linear-gradient(135deg, #e11d48, #fb923c)' },
  { id: 'emerald', label: 'Emerald', color: '#059669', gradient: 'linear-gradient(135deg, #059669, #34d399)' },
  { id: 'slate', label: 'Classic', color: '#334155', gradient: 'linear-gradient(135deg, #334155, #64748b)' },
]

function readChatPrefs(convId) {
  if (!convId) return {}
  try { return JSON.parse(window.localStorage.getItem(`socialpulse.chatPrefs.${convId}`) || '{}') } catch { return {} }
}

function saveChatPrefs(convId, next) {
  if (!convId) return
  try { window.localStorage.setItem(`socialpulse.chatPrefs.${convId}`, JSON.stringify(next)) } catch { /* ignore */ }
}

function parseCallEvent(body) {
  if (typeof body !== 'string') return null
  const m = body.match(/^\[\[call:(missed|declined|ended):(voice|video):(\d+)\]\]$/)
  if (!m) return null
  return { status: m[1], mode: m[2], durationSec: Number(m[3]) || 0 }
}

function formatCallDuration(sec) {
  const s = Math.max(0, Number(sec) || 0)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m < 60) return rem ? `${m}m ${rem}s` : `${m}m`
  const h = Math.floor(m / 60)
  return `${h}h ${m % 60}m`
}

function MessagesView({
  conversations, unreadByConv = {}, active, setActive, messages, messagesHasMore, loadingOlder, onLoadOlder,
  userId, profileMap, onSend, onDeleteForEveryone, onDeleteConversation, onViewOnce, onPreviewImage, onCall,
  onNavigate, onBlock, onReport, onFlash,
}) {
  const [filter, setFilter] = useState('')
  const [attachment, setAttachment] = useState(null)
  const [viewOnce, setViewOnce] = useState(false)
  const [sending, setSending] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [chatSearchOpen, setChatSearchOpen] = useState(false)
  const [chatSearch, setChatSearch] = useState('')
  const [activeSection, setActiveSection] = useState(null) // 'theme' | 'nickname' | 'privacy' | 'options' | null
  const [mediaTab, setMediaTab] = useState('shared') // 'shared' | 'media'
  const [prefs, setPrefs] = useState({})
  const [nicknameDraft, setNicknameDraft] = useState('')
  const [ctxMenu, setCtxMenu] = useState(null) // { kind: 'msg'|'conv', x, y, target, isCall? }
  const longPressRef = useRef(null)
  const attachUrl = useObjectUrl(attachment)
  const visibleConversations = conversations.filter((c) => nameOf(c.person).toLowerCase().includes(filter.toLowerCase()))

  useEffect(() => {
    setDetailsOpen(false)
    setChatSearchOpen(false)
    setChatSearch('')
    setActiveSection(null)
    setCtxMenu(null)
    const loaded = readChatPrefs(active?.id)
    setPrefs(loaded)
    setNicknameDraft(loaded.nickname || '')
  }, [active?.id])

  useEffect(() => {
    if (!ctxMenu) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setCtxMenu(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ctxMenu])

  const openCtxMenu = (kind, x, y, target, extra = {}) => {
    const clampedX = Math.max(8, Math.min(x, window.innerWidth - 204))
    const clampedY = Math.max(8, Math.min(y, window.innerHeight - 210))
    setCtxMenu({ kind, x: clampedX, y: clampedY, target, ...extra })
  }

  const startLongPress = (kind, target, extra = {}) => (e) => {
    const touch = e.touches?.[0]
    if (!touch) return
    const x = touch.clientX
    const y = touch.clientY
    window.clearTimeout(longPressRef.current)
    longPressRef.current = window.setTimeout(() => openCtxMenu(kind, x, y, target, extra), 450)
  }

  const cancelLongPress = () => { window.clearTimeout(longPressRef.current) }

  const updatePrefs = (patch) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    saveChatPrefs(active?.id, next)
  }

  const hideMessageForMe = (msgId) => {
    const current = Array.isArray(prefs.hiddenMsgIds) ? prefs.hiddenMsgIds : []
    if (!current.includes(msgId)) updatePrefs({ hiddenMsgIds: [...current, msgId] })
    setCtxMenu(null)
    onFlash?.('Message deleted for you.')
  }

  const hiddenSet = new Set(Array.isArray(prefs.hiddenMsgIds) ? prefs.hiddenMsgIds : [])
  const visibleMessages = messages.filter((m) => !hiddenSet.has(m.id))
  const currentTheme = CHAT_THEMES.find((t) => t.id === prefs.theme) || CHAT_THEMES[0]
  const displayFriendName = prefs.nickname?.trim() || nameOf(active?.person)
  const disappearingLabel = prefs.disappearing === '24h' ? '24 hours' : prefs.disappearing === '7d' ? '7 days' : 'Off'
  const filteredMessages = chatSearch.trim()
    ? visibleMessages.filter((m) => {
      const ev = parseCallEvent(m.body)
      if (ev) return `${ev.status} ${ev.mode} call`.includes(chatSearch.trim().toLowerCase())
      return (m.body || '').toLowerCase().includes(chatSearch.trim().toLowerCase())
    })
    : visibleMessages
  const sharedMedia = visibleMessages.filter((m) => m.mediaUrl && !m.viewOnce && !m.deletedForEveryone)
  const sharedLinks = visibleMessages.filter((m) => !m.deletedForEveryone && !parseCallEvent(m.body) && /https?:\/\/\S+/i.test(m.body || ''))
  const lastSeenMineId = [...filteredMessages].reverse().find(
    (m) => m.senderId === userId && !m.deletedForEveryone && !parseCallEvent(m.body) && Array.isArray(m.readBy) && m.readBy.some((id) => id !== userId),
  )?.id || null

  const cycleDisappearing = () => {
    const order = ['off', '24h', '7d']
    const next = order[(order.indexOf(prefs.disappearing || 'off') + 1) % order.length]
    updatePrefs({ disappearing: next })
    onFlash?.(`Disappearing messages set to ${next === '24h' ? '24 hours' : next === '7d' ? '7 days' : 'Off'}.`)
  }

  const submit = async (e) => {
    e.preventDefault(); setSending(true)
    const ok = await onSend(e, { file: attachment, viewOnce })
    setSending(false)
    if (ok) { setAttachment(null); setViewOnce(false) }
  }

  return (
    <div className="stack-page">
      <div className="page-heading"><div><span className="eyebrow">PRIVATE CHAT</span><h1>Messages</h1><p>Real-time conversations with read receipts.</p></div></div>
      <div className={`messages-layout card${active ? ' has-active-chat' : ''}`} style={{ '--chat-accent': currentTheme.color, '--chat-gradient': currentTheme.gradient }}>
        <div className="conversation-list">
          <div className="conv-search"><Search size={14} /><input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter chats…" /></div>
          {visibleConversations.map((conv) => {
            const unread = unreadByConv[conv.id] || 0
            const cPrefs = readChatPrefs(conv.id)
            return (
              <button
                type="button"
                key={conv.id}
                className={`conversation-item${active?.id === conv.id ? ' active' : ''}`}
                onClick={() => setActive(conv)}
                onContextMenu={(e) => { e.preventDefault(); openCtxMenu('conv', e.clientX, e.clientY, conv) }}
                onTouchStart={startLongPress('conv', conv)}
                onTouchEnd={cancelLongPress}
                onTouchMove={cancelLongPress}
                title="Right-click for options"
              >
                <Avatar profile={conv.person} size="small" />
                <div className="conv-copy">
                  <strong>{cPrefs.nickname?.trim() || nameOf(conv.person)}</strong>
                  <small>{cPrefs.muted ? 'Muted · ' : ''}@{conv.person?.username}</small>
                </div>
                {unread > 0 && <b className="nav-badge">{unread > 99 ? '99+' : unread}</b>}
              </button>
            )
          })}
          {!visibleConversations.length && <p className="muted-note" style={{ padding: 12 }}>No conversations yet.</p>}
        </div>

        <section className="chat-panel">
          {active && detailsOpen ? (
            <div className="chat-details-page">
              <div className="chat-details-top">
                <button type="button" className="icon-btn chat-details-back" aria-label="Back to chat" onClick={() => setDetailsOpen(false)}>
                  <ArrowLeft size={20} />
                </button>
              </div>
              <div className="chat-details-scroll">
                <div className="chat-details-hero">
                  <button type="button" className="avatar-link" onClick={() => onNavigate?.(`/profile/${active.person?.id}`)}>
                    <Avatar profile={active.person} size="profile" />
                  </button>
                  <h2>{displayFriendName}</h2>
                  <small>@{active.person?.username}{prefs.nickname?.trim() ? ` · ${nameOf(active.person)}` : ''}</small>
                </div>

                <div className="chat-details-actions">
                  <button type="button" onClick={() => onNavigate?.(`/profile/${active.person?.id}`)}>
                    <span className="cd-action-icon"><UserRound size={20} /></span>
                    <small>Profile</small>
                  </button>
                  <button type="button" onClick={() => { setDetailsOpen(false); setChatSearchOpen(true) }}>
                    <span className="cd-action-icon"><Search size={20} /></span>
                    <small>Search</small>
                  </button>
                  <button type="button" className={prefs.muted ? 'is-active' : ''} onClick={() => {
                    const nextMuted = !prefs.muted
                    updatePrefs({ muted: nextMuted })
                    onFlash?.(nextMuted ? 'Chat notifications muted.' : 'Chat notifications unmuted.')
                  }}>
                    <span className="cd-action-icon">{prefs.muted ? <BellOff size={20} /> : <Bell size={20} />}</span>
                    <small>{prefs.muted ? 'Muted' : 'Mute'}</small>
                  </button>
                  <button type="button" onClick={() => setActiveSection((s) => s === 'options' ? null : 'options')}>
                    <span className="cd-action-icon"><MoreHorizontal size={20} /></span>
                    <small>Options</small>
                  </button>
                </div>

                {activeSection === 'options' && (
                  <div className="cd-inline-panel">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCall(active.person, 'voice')}><Phone size={14} /> Voice call</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onCall(active.person, 'video')}><Video size={14} /> Video call</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => onBlock?.(active.person)}><Ban size={14} /> Block</button>
                  </div>
                )}

                <div className="cd-menu-list">
                  <button type="button" className="cd-menu-row" onClick={() => setActiveSection((s) => s === 'theme' ? null : 'theme')}>
                    <span className="cd-theme-dot" style={{ background: currentTheme.gradient }} />
                    <span className="cd-menu-copy">
                      <strong>Customise</strong>
                      <small>Theme: {currentTheme.label}</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                  {activeSection === 'theme' && (
                    <div className="cd-inline-panel cd-theme-swatches">
                      {CHAT_THEMES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`cd-swatch${currentTheme.id === t.id ? ' is-selected' : ''}`}
                          style={{ background: t.gradient }}
                          title={t.label}
                          aria-label={t.label}
                          onClick={() => updatePrefs({ theme: t.id })}
                        >
                          {currentTheme.id === t.id && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  )}

                  <button type="button" className="cd-menu-row" onClick={() => setActiveSection((s) => s === 'nickname' ? null : 'nickname')}>
                    <span className="cd-menu-icon"><UserCheck size={19} /></span>
                    <span className="cd-menu-copy">
                      <strong>Nicknames</strong>
                      {prefs.nickname?.trim() && <small>{prefs.nickname.trim()}</small>}
                    </span>
                    <ChevronRight size={17} />
                  </button>
                  {activeSection === 'nickname' && (
                    <form className="cd-inline-panel cd-nickname-form" onSubmit={(e) => {
                      e.preventDefault()
                      updatePrefs({ nickname: nicknameDraft.trim() })
                      setActiveSection(null)
                      onFlash?.(nicknameDraft.trim() ? 'Nickname updated.' : 'Nickname cleared.')
                    }}>
                      <input value={nicknameDraft} onChange={(e) => setNicknameDraft(e.target.value)} placeholder={`Nickname for ${nameOf(active.person)}`} maxLength={40} />
                      <button type="submit" className="btn btn-primary btn-sm">Save</button>
                    </form>
                  )}

                  <button type="button" className="cd-menu-row" onClick={cycleDisappearing}>
                    <span className="cd-menu-icon"><Timer size={19} /></span>
                    <span className="cd-menu-copy">
                      <strong>Disappearing messages</strong>
                      <small>{disappearingLabel}</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>

                  <button type="button" className="cd-menu-row" onClick={() => setActiveSection((s) => s === 'privacy' ? null : 'privacy')}>
                    <span className="cd-menu-icon"><Lock size={19} /></span>
                    <span className="cd-menu-copy"><strong>Privacy and safety</strong></span>
                    <ChevronRight size={17} />
                  </button>
                  {activeSection === 'privacy' && (
                    <div className="cd-inline-panel">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => onReport?.({ type: 'user', id: active.person?.id, ownerId: active.person?.id, label: nameOf(active.person) })}><Flag size={14} /> Report user</button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => onBlock?.(active.person)}><Ban size={14} /> Block {nameOf(active.person).split(' ')[0]}</button>
                    </div>
                  )}

                  <button type="button" className="cd-menu-row" onClick={() => { setDetailsOpen(false); onCall(active.person, 'video') }}>
                    <span className="cd-menu-icon"><Users size={19} /></span>
                    <span className="cd-menu-copy"><strong>Create a group call</strong></span>
                    <ChevronRight size={17} />
                  </button>

                  <button type="button" className="cd-menu-row" onClick={() => onReport?.({ type: 'conversation', id: active.id, ownerId: active.person?.id, label: `Chat with ${nameOf(active.person)}` })}>
                    <span className="cd-menu-icon"><MessageSquareWarning size={19} /></span>
                    <span className="cd-menu-copy"><strong>Something isn&apos;t working</strong></span>
                    <ChevronRight size={17} />
                  </button>

                  <button type="button" className="cd-menu-row is-danger" onClick={() => onDeleteConversation?.(active)}>
                    <span className="cd-menu-icon"><Trash2 size={19} /></span>
                    <span className="cd-menu-copy"><strong>Delete chat</strong><small>Remove this conversation from your inbox</small></span>
                    <ChevronRight size={17} />
                  </button>
                </div>

                <div className="cd-media-tabs">
                  <button type="button" className={mediaTab === 'shared' ? 'active' : ''} aria-label="Shared links" onClick={() => setMediaTab('shared')}>
                    <Repeat2 size={19} />
                  </button>
                  <button type="button" className={mediaTab === 'media' ? 'active' : ''} aria-label="Shared media" onClick={() => setMediaTab('media')}>
                    <Image size={19} />
                  </button>
                </div>

                {mediaTab === 'media' ? (
                  sharedMedia.length ? (
                    <div className="cd-media-grid">
                      {sharedMedia.map((m) => (
                        <button key={m.id} type="button" className="cd-media-tile" onClick={() => onPreviewImage(m.mediaUrl)}>
                          <img src={m.mediaUrl} alt="Shared media" loading="lazy" />
                        </button>
                      ))}
                    </div>
                  ) : <p className="muted-note center cd-media-empty">No photos shared in this chat yet.</p>
                ) : (
                  sharedLinks.length ? (
                    <div className="cd-links-list">
                      {sharedLinks.map((m) => (
                        <div key={m.id} className="cd-link-row">
                          <small>{timestampDate(m.createdAt)?.toLocaleDateString() || ''}</small>
                          <p>{m.body}</p>
                        </div>
                      ))}
                    </div>
                  ) : <p className="muted-note center cd-media-empty">Shared posts and links appear here.</p>
                )}
              </div>
            </div>
          ) : active ? (
            <>
              <header className="chat-header">
                <button type="button" className="icon-btn chat-back-btn" aria-label="Back to conversations" onClick={() => setActive(null)}>
                  <ArrowLeft size={20} />
                </button>
                <button type="button" className="chat-header-person" onClick={() => setDetailsOpen(true)} title="View chat details">
                  <Avatar profile={active.person} size="small" />
                  <div>
                    <strong>{displayFriendName}</strong>
                    <small>{prefs.muted ? 'Muted · ' : ''}@{active.person?.username}</small>
                  </div>
                </button>
                <div className="chat-controls">
                  <button type="button" className="icon-btn" title="Voice call" onClick={() => onCall(active.person, 'voice')}><Phone size={18} /></button>
                  <button type="button" className="icon-btn" title="Video call" onClick={() => onCall(active.person, 'video')}><Video size={18} /></button>
                  <button type="button" className="icon-btn" title="Chat details" aria-label="Chat details" onClick={() => setDetailsOpen(true)}><Info size={18} /></button>
                </div>
              </header>
              {chatSearchOpen && (
                <div className="chat-inline-search">
                  <Search size={14} />
                  <input
                    value={chatSearch}
                    onChange={(e) => setChatSearch(e.target.value)}
                    placeholder="Search in conversation…"
                    autoFocus
                  />
                  <button type="button" className="icon-btn tiny" aria-label="Close search" onClick={() => { setChatSearchOpen(false); setChatSearch('') }}><X size={14} /></button>
                </div>
              )}
              <div className="chat-history">
                {messagesHasMore && !chatSearch && <button type="button" className="btn btn-secondary btn-sm" onClick={onLoadOlder} disabled={loadingOlder}>{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}
                {filteredMessages.map((m) => {
                  const mine = m.senderId === userId
                  const seen = mine && Array.isArray(m.readBy) && m.readBy.some((id) => id !== userId)
                  const callEv = !m.deletedForEveryone ? parseCallEvent(m.body) : null
                  const timeStr = timestampDate(m.createdAt)?.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) || 'Sending…'

                  if (callEv) {
                    const isMissed = callEv.status === 'missed'
                    const isDeclined = callEv.status === 'declined'
                    const CallIcon = isMissed ? PhoneMissed : isDeclined ? PhoneOff : callEv.mode === 'video' ? Video : Phone
                    const modeLabel = callEv.mode === 'video' ? 'video call' : 'voice call'
                    const title = isMissed
                      ? `Missed ${modeLabel}`
                      : isDeclined
                        ? `Declined ${modeLabel}`
                        : `${mine ? 'Outgoing' : 'Incoming'} ${modeLabel}`
                    const subtitle = callEv.status === 'ended' && callEv.durationSec > 0
                      ? `${formatCallDuration(callEv.durationSec)} · ${timeStr}`
                      : timeStr
                    return (
                      <div key={m.id} className={`msg-row call-event-row ${mine ? 'mine' : 'theirs'}`}>
                        <div
                          className={`call-log-card${isMissed ? ' is-missed' : ''}${isDeclined ? ' is-declined' : ''}`}
                          onContextMenu={(e) => { e.preventDefault(); openCtxMenu('msg', e.clientX, e.clientY, m, { isCall: true }) }}
                          onTouchStart={startLongPress('msg', m, { isCall: true })}
                          onTouchEnd={cancelLongPress}
                          onTouchMove={cancelLongPress}
                        >
                          <span className="call-log-icon"><CallIcon size={17} /></span>
                          <div className="call-log-copy">
                            <strong>{title}</strong>
                            <small>{subtitle}</small>
                          </div>
                          {isMissed && active?.person && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm call-back-btn"
                              onClick={() => onCall(active.person, callEv.mode)}
                            >
                              Call back
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  }

                  return (
                    <div key={m.id} className={`msg-row ${mine ? 'mine' : 'theirs'}`}>
                      {!mine && <button type="button" className="avatar-link" onClick={() => onNavigate?.(`/profile/${m.senderId}`)}><Avatar profile={profileMap.get(m.senderId)} size="tiny" /></button>}
                      <div className="msg-bubble-wrap">
                        <div
                          className="msg-bubble"
                          onContextMenu={(e) => { e.preventDefault(); openCtxMenu('msg', e.clientX, e.clientY, m) }}
                          onTouchStart={startLongPress('msg', m)}
                          onTouchEnd={cancelLongPress}
                          onTouchMove={cancelLongPress}
                          title="Right-click for options"
                        >
                          {m.deletedForEveryone ? <p className="msg-deleted">Message deleted.</p> : (
                            <>
                              {m.body && <p>{m.body}</p>}
                              {m.mediaUrl && (m.viewOnce
                                ? (mine ? <span className="view-once-tag">View-once photo sent</span> : <button type="button" className="view-once-tag" onClick={() => onViewOnce(m)}>Open view-once photo</button>)
                                : <button type="button" className="chat-img-btn" onClick={() => onPreviewImage(m.mediaUrl)}><img src={m.mediaUrl} alt="Chat photo" loading="lazy" /></button>)}
                            </>
                          )}
                          <div className="msg-meta">
                            <small>{timeStr}</small>
                            {mine && (seen
                              ? <span className="msg-seen-badge" title="Read"><CheckCheck size={14} aria-label="Seen" /></span>
                              : <span className="msg-sent-icon" title="Sent"><Check size={13} aria-label="Sent" /></span>)}
                          </div>
                        </div>
                        {mine && m.id === lastSeenMineId && (
                          <span className="msg-seen-receipt">
                            <CheckCheck size={12} /> Seen{m.seenAt ? ` · ${timestampDate(m.seenAt)?.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
                {!filteredMessages.length && <p className="muted-note center">{chatSearch ? 'No matching messages.' : `Say hello to ${displayFriendName}!`}</p>}
              </div>
              <form className="chat-compose" onSubmit={submit}>
                {attachment && (
                  <div className="attach-preview">
                    <img src={attachUrl} alt="Attachment preview" />
                    <label className="checkbox-inline"><input type="checkbox" checked={viewOnce} onChange={(e) => setViewOnce(e.target.checked)} /> View once</label>
                    <button type="button" className="icon-btn tiny" onClick={() => setAttachment(null)}><X size={14} /></button>
                  </div>
                )}
                <div className="compose-row">
                  <label className="icon-btn" title="Attach image"><Image size={18} /><input type="file" hidden accept="image/*" onChange={(e) => setAttachment(e.target.files?.[0] || null)} /></label>
                  <input name="message" placeholder={`Message ${displayFriendName}…`} maxLength={5000} autoComplete="off" />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={sending}>{sending ? '…' : <Send size={15} />}</button>
                </div>
              </form>
            </>
          ) : (
            <EmptyState icon={<MessageCircle size={24} />} title="Your messages" text="Select a conversation on the left to start chatting." />
          )}
        </section>
      </div>

      {ctxMenu && (
        <div className="ctx-menu-backdrop" onClick={() => setCtxMenu(null)} onContextMenu={(e) => { e.preventDefault(); setCtxMenu(null) }}>
          <div
            className="ctx-menu"
            role="menu"
            style={{ left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` }}
            onClick={(e) => e.stopPropagation()}
          >
            {ctxMenu.kind === 'msg' ? (
              <>
                {!ctxMenu.isCall && !ctxMenu.target.deletedForEveryone && ctxMenu.target.body && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      navigator.clipboard?.writeText(ctxMenu.target.body).catch(() => {})
                      setCtxMenu(null)
                      onFlash?.('Message copied.')
                    }}
                  >
                    <Copy size={15} /> Copy text
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => hideMessageForMe(ctxMenu.target.id)}
                >
                  <Trash2 size={15} /> Delete for me
                </button>
                {!ctxMenu.isCall && ctxMenu.target.senderId === userId && !ctxMenu.target.deletedForEveryone && (
                  <>
                    <div className="ctx-menu-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => { const msg = ctxMenu.target; setCtxMenu(null); onDeleteForEveryone(msg) }}
                    >
                      <Trash2 size={15} /> Delete for everyone
                    </button>
                  </>
                )}
              </>
            ) : (
              (() => {
                const c = ctxMenu.target
                const cPrefs = readChatPrefs(c.id)
                return (
                  <>
                    <button type="button" role="menuitem" onClick={() => { setCtxMenu(null); setActive(c) }}>
                      <MessageCircle size={15} /> Open chat
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setCtxMenu(null); onNavigate?.(`/profile/${c.person?.id}`) }}>
                      <UserRound size={15} /> View profile
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const next = { ...cPrefs, muted: !cPrefs.muted }
                        saveChatPrefs(c.id, next)
                        if (active?.id === c.id) setPrefs(next)
                        setCtxMenu(null)
                        onFlash?.(next.muted ? 'Chat notifications muted.' : 'Chat notifications unmuted.')
                      }}
                    >
                      {cPrefs.muted ? <Bell size={15} /> : <BellOff size={15} />}
                      {cPrefs.muted ? 'Unmute chat' : 'Mute chat'}
                    </button>
                    <div className="ctx-menu-divider" />
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => { setCtxMenu(null); onDeleteConversation?.(c) }}
                    >
                      <Trash2 size={15} /> Delete chat
                    </button>
                  </>
                )
              })()
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function CallsView({ friends, onCall, onNavigate }) {
  return (
    <div className="stack-page">
      <div className="page-heading"><div><span className="eyebrow">WEBRTC VOICE &amp; VIDEO</span><h1>Calls</h1><p>Direct browser-to-browser calls with your mutual followers.</p></div></div>
      <div className="card call-banner">
        <div>
          <h2>Better said live.</h2>
          <p>Start a voice or video call straight from your browser — no downloads required.</p>
          {friends[0] && <button type="button" className="btn btn-primary" onClick={() => onCall(friends[0], 'video')}><Video size={16} /> Call {nameOf(friends[0]).split(' ')[0]}</button>}
        </div>
      </div>
      <div className="card" style={{ padding: 12 }}>
        {friends.map((p) => (
          <div className="list-row" key={p.id}>
            <button type="button" className="avatar-link" onClick={() => onNavigate?.(`/profile/${p.id}`)}><Avatar profile={p} /></button>
            <div className="row-copy">
              <button type="button" className="row-name-link" onClick={() => onNavigate?.(`/profile/${p.id}`)}>{nameOf(p)}</button>
              <small>@{p.username}</small>
            </div>
            <button type="button" className="icon-btn" onClick={() => onCall(p, 'voice')}><Phone size={17} /></button>
            <button type="button" className="icon-btn" onClick={() => onCall(p, 'video')}><Video size={17} /></button>
          </div>
        ))}
        {!friends.length && <p className="muted-note center">Follow people to start calling.</p>}
      </div>
      <p className="muted-note"><Info size={14} style={{ verticalAlign: 'middle' }} /> Some restrictive networks may require a TURN relay server for peer-to-peer calls.</p>
    </div>
  )
}

function notificationMeta(n) {
  const type = String(n?.type || '').toLowerCase()
  const targetType = String(n?.targetType || '').toLowerCase()
  if (targetType === 'conversation' || type === 'message' || type === 'dm' || type === 'call' || type === 'missed_call') {
    return { icon: Send, tone: 'tone-message', label: 'Open chat' }
  }
  if (type === 'comment' || type === 'reply') {
    return { icon: MessageCircle, tone: 'tone-comment', label: 'View comments' }
  }
  if (type === 'like' || type === 'reaction') {
    return { icon: Heart, tone: 'tone-like', label: 'View post' }
  }
  if (targetType === 'post' || type === 'post') {
    return { icon: Sparkles, tone: 'tone-post', label: 'View post' }
  }
  if (type === 'friend_request' || type === 'follow_request') {
    return { icon: UserPlus, tone: 'tone-friend', label: 'View requests' }
  }
  if (type === 'friend_accepted' || type === 'follow' || targetType === 'user') {
    return { icon: UserCheck, tone: 'tone-friend', label: 'View profile' }
  }
  if (type.includes('report') || type.includes('moderation') || type.includes('admin')) {
    return { icon: Shield, tone: 'tone-mod', label: 'Open review' }
  }
  return { icon: Bell, tone: 'tone-default', label: 'Open' }
}

function NotificationsView({
  notifications, unreadCount, onMarkAllRead, onOpen, onMarkRead, onDelete,
  deviceNotifPermission, deviceNotifEnabled, onEnableDeviceNotifications,
}) {
  const alertsActive = deviceNotifPermission === 'granted' && deviceNotifEnabled
  return (
    <div className="stack-page">
      <div className="page-heading">
        <div><span className="eyebrow">ACTIVITY</span><h1>Notifications</h1><p>{unreadCount} unread</p></div>
        <div className="notif-heading-actions">
          {deviceNotifPermission !== 'unsupported' && !alertsActive && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onEnableDeviceNotifications}>
              <Bell size={15} /> Enable device alerts
            </button>
          )}
          {alertsActive && (
            <span className="notif-active-pill"><Check size={13} /> Device alerts on</span>
          )}
          {unreadCount > 0 && <button type="button" className="btn btn-secondary btn-sm" onClick={onMarkAllRead}><CheckCheck size={15} /> Mark all read</button>}
        </div>
      </div>
      {deviceNotifPermission === 'default' && (
        <div className="card device-notif-banner">
          <div>
            <strong>Get real-time device alerts</strong>
            <small>Receive instant notifications for likes, comments, messages, follow requests, and calls.</small>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onEnableDeviceNotifications}>
            <Bell size={14} /> Allow notifications
          </button>
        </div>
      )}
      {deviceNotifPermission === 'denied' && (
        <div className="alert alert-error">
          <BellOff size={16} />
          <span>Device notifications are blocked in your browser settings. Enable them for this site to get alerts.</span>
        </div>
      )}
      <div className="card notif-list">
        {notifications.map((n) => {
          const meta = notificationMeta(n)
          const Icon = meta.icon
          return (
            <div
              key={n.id}
              className={`notif-row is-clickable${n.read ? '' : ' unread'}`}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(n) }
              }}
            >
              <div className={`notif-icon ${meta.tone}`}><Icon size={16} /></div>
              <div className="notif-copy">
                <strong>{n.title}</strong>
                {n.body && <p>{n.body}</p>}
                <div className="notif-meta-line">
                  <small>{dateLabel(n.createdAt)}</small>
                  <span className="notif-action-hint">{meta.label} <ChevronRight size={12} /></span>
                </div>
              </div>
              <div className="table-actions" onClick={(e) => e.stopPropagation()}>
                {!n.read && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onMarkRead(n.id)}>Read</button>}
                <button type="button" className="icon-btn tiny" onClick={() => onDelete(n.id)} aria-label="Delete notification"><Trash2 size={14} /></button>
              </div>
            </div>
          )
        })}
        {!notifications.length && <EmptyState icon={<Bell size={22} />} title="All caught up" text="Likes, comments, follows, messages, and moderation notices appear here." />}
      </div>
    </div>
  )
}

function OwnProfileView({ profile, user, posts, followersCount, followingCount, friendsCount: _friendsCount, hasAlerts = false, onOpenSwitcher, onOpenFollowers, onOpenFollowing, onReload, onEditPost, onDeletePost, onPreviewPhoto, onNavigate, onFlash }) {
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState('grid')
  const [editingPostId, setEditingPostId] = useState(null)
  const [editingPostBody, setEditingPostBody] = useState('')
  const [name, setName] = useState(profile?.displayName || '')
  const [username, setUsername] = useState(profile?.username || '')
  const [usernameState, setUsernameState] = useState({ status: 'idle', message: '' })
  const [bio, setBio] = useState(profile?.bio || '')
  const [headline, setHeadline] = useState(profile?.headline || '')
  const [location, setLocation] = useState(profile?.location || '')
  const [website, setWebsite] = useState(profile?.website || '')
  const [status, setStatus] = useState(profile?.statusText || '')
  const [photoBusy, setPhotoBusy] = useState(false)

  useEffect(() => {
    setName(profile?.displayName || ''); setUsername(profile?.username || ''); setBio(profile?.bio || ''); setHeadline(profile?.headline || '')
    setLocation(profile?.location || ''); setWebsite(profile?.website || ''); setStatus(profile?.statusText || '')
    setUsernameState({ status: 'idle', message: '' })
  }, [profile])

  useEffect(() => {
    if (!editing) return undefined
    const cleaned = username.trim().toLowerCase()
    const current = (profile?.username || '').trim().toLowerCase()
    if (!cleaned || cleaned === current) {
      setUsernameState({ status: 'idle', message: '' })
      return undefined
    }
    if (!/^[a-z0-9_]{3,28}$/.test(cleaned)) {
      setUsernameState({ status: 'error', message: 'Use 3–28 lowercase letters, numbers, or underscores.' })
      return undefined
    }
    let active = true
    setUsernameState({ status: 'checking', message: 'Checking availability…' })
    const timer = setTimeout(() => {
      apiRequest(`/api/data/username-available?username=${encodeURIComponent(cleaned)}`)
        .then((res) => {
          if (!active) return
          setUsernameState({
            status: res.available ? 'available' : 'error',
            message: res.reason || (res.available ? 'Username is available.' : 'That username is already taken.'),
          })
        })
        .catch(() => { if (active) setUsernameState({ status: 'idle', message: '' }) })
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [username, editing, profile?.username])

  const save = async (e) => {
    e.preventDefault()
    const cleanWeb = safeWebsiteValue(website)
    if (cleanWeb === null) { onFlash('Website must be a valid HTTPS link.', 'error'); return }
    const cleanUsername = username.trim().toLowerCase()
    if (!/^[a-z0-9_]{3,28}$/.test(cleanUsername)) {
      onFlash('Username must be 3–28 lowercase letters, numbers, or underscores.', 'error')
      return
    }
    if (usernameState.status === 'error') {
      onFlash(usernameState.message || 'Choose a different username.', 'error')
      return
    }
    const cleanName = normalizeDisplayName(name)
    try {
      await updateProfile(user, { displayName: cleanName })
      await updateDoc(doc(db, 'profiles', user.uid), {
        displayName: cleanName, displayNameKey: cleanName.toLowerCase(),
        username: cleanUsername, usernameKey: cleanUsername,
        bio: bio.trim(), headline: headline.trim(), location: location.trim(), website: cleanWeb, statusText: status.trim(),
        updatedAt: serverTimestamp(),
      })
      setEditing(false); onFlash('Profile updated.'); onReload()
    } catch (err) { onFlash(friendlyError(err), 'error') }
  }

  const uploadPhoto = async (file) => {
    if (!file) return
    setPhotoBusy(true)
    try {
      const avatarUrl = await uploadCloudinaryFile(file, 'avatars')
      await updateDoc(doc(db, 'profiles', user.uid), { avatarUrl, updatedAt: serverTimestamp() })
      onFlash('Profile photo updated.'); onReload()
    } catch (err) { onFlash(friendlyError(err), 'error') }
    finally { setPhotoBusy(false) }
  }

  const shareProfile = async () => {
    const shareUrl = `${window.location.origin}/profile/${user.uid}`
    try {
      if (navigator.share) await navigator.share({ title: `${nameOf(profile)} on SocialPulse`, url: shareUrl })
      else if (navigator.clipboard) { await navigator.clipboard.writeText(shareUrl); onFlash('Profile link copied!') }
      else onFlash(shareUrl)
    } catch { /* user cancelled share */ }
  }

  const videoPosts = posts.filter((p) => p.mediaType === 'video' && p.mediaUrl)
  const visiblePosts = tab === 'reels' ? videoPosts : posts

  return (
    <div className="stack-page profile-modern-page">
      {/* Mobile Profile Top Bar (matches Image 2 reference) */}
      <div className="profile-mobile-topbar">
        <button type="button" className="icon-btn" aria-label="Create post" onClick={() => onNavigate('/feed')}>
          <Plus size={24} strokeWidth={2.1} />
        </button>
        <button type="button" className="profile-handle-btn" aria-label="Switch account" onClick={onOpenSwitcher}>
          {profile?.isPrivate && <Lock size={15} strokeWidth={2.4} />}
          <span>{profile?.username || nameOf(profile)}</span>
          <ChevronDown size={15} />
          {hasAlerts && <i className="handle-alert-dot" />}
        </button>
        <button type="button" className="icon-btn" aria-label="Settings and menu" onClick={() => onNavigate('/settings')}>
          <Menu size={23} strokeWidth={2.1} />
        </button>
      </div>

      <section className="card profile-modern-card">
        <div className="profile-modern-top">
          <div className="profile-avatar-stack">
            <button type="button" className="profile-note-bubble" onClick={() => setEditing(true)} title="Update your note">
              {profile?.statusText ? profile.statusText : 'Note…'}
            </button>
            <button type="button" className="avatar-link" onClick={() => profile?.avatarUrl && onPreviewPhoto(profile.avatarUrl)}>
              <Avatar profile={profile} size="profile" />
            </button>
            <label className="profile-avatar-plus" title={photoBusy ? 'Uploading…' : 'Change profile photo'}>
              <Plus size={15} strokeWidth={2.8} />
              <input type="file" hidden accept="image/*" disabled={photoBusy} onChange={(e) => uploadPhoto(e.target.files?.[0])} />
            </label>
          </div>

          <div className="profile-identity-stats">
            <h2 className="profile-display-name">{nameOf(profile)}</h2>
            <div className="profile-triple-stats">
              <button type="button" onClick={() => setTab('grid')}><strong>{posts.length}</strong><span>posts</span></button>
              <button type="button" onClick={() => (onOpenFollowers ? onOpenFollowers() : onNavigate('/followers'))}><strong>{followersCount}</strong><span>followers</span></button>
              <button type="button" onClick={() => (onOpenFollowing ? onOpenFollowing() : onNavigate('/following'))}><strong>{followingCount}</strong><span>following</span></button>
            </div>
          </div>
        </div>

        {(profile?.headline || profile?.bio || profile?.location || profile?.website) && (
          <div className="profile-modern-bio">
            {profile?.headline && <strong>{profile.headline}</strong>}
            {profile?.bio && <p>{profile.bio}</p>}
            {profile?.location && <small>{profile.location}</small>}
            {profile?.website && safeHttpsMediaUrl(profile.website) && (
              <a className="text-link" href={profile.website} target="_blank" rel="noreferrer">{profile.website}</a>
            )}
          </div>
        )}

        <div className="profile-action-row">
          <button type="button" className="profile-pill-btn" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Cancel' : 'Edit profile'}
          </button>
          <button type="button" className="profile-pill-btn" onClick={shareProfile}>
            Share profile
          </button>
          <button type="button" className="profile-pill-btn icon-only" aria-label="Discover people" onClick={() => onNavigate('/friends')}>
            <UserPlus size={17} />
          </button>
        </div>

        {editing && (
          <form className="stacked-form edit-profile-box" onSubmit={save}>
            <div className="form-grid-2">
              <label className="field"><span>Display name</span><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} /></label>
              <label className="field">
                <span>Username</span>
                <div className="input-wrap">
                  <span style={{ fontWeight: 700, color: 'var(--muted)' }}>@</span>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 28))}
                    required
                    minLength={3}
                    maxLength={28}
                    pattern="[a-z0-9_]{3,28}"
                    placeholder="your_username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </div>
                {usernameState.message && (
                  <small className={`username-hint ${usernameState.status}`}>{usernameState.message}</small>
                )}
              </label>
              <label className="field"><span>Note / Status</span><input value={status} onChange={(e) => setStatus(e.target.value)} maxLength={80} placeholder="What are you up to?" /></label>
              <label className="field"><span>Headline</span><input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={120} /></label>
              <label className="field"><span>Location</span><input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} /></label>
              <label className="field"><span>Website (HTTPS)</span><input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" /></label>
            </div>
            <label className="field"><span>Bio</span><textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={180} rows={3} /></label>
            <button type="submit" className="btn btn-primary" disabled={usernameState.status === 'error' || usernameState.status === 'checking'}>Save profile</button>
          </form>
        )}
      </section>

      {/* 4-Icon Profile Content Tabs (Grid / Reels / Saved / List) */}
      <div className="profile-icon-tabs" role="tablist" aria-label="Profile content">
        <button type="button" role="tab" aria-selected={tab === 'grid'} aria-label="Posts grid" className={tab === 'grid' ? 'active' : ''} onClick={() => setTab('grid')}>
          <Grid3X3 size={22} />
        </button>
        <button type="button" role="tab" aria-selected={tab === 'reels'} aria-label="Reels" className={tab === 'reels' ? 'active' : ''} onClick={() => setTab('reels')}>
          <Film size={22} />
        </button>
        <button type="button" role="tab" aria-selected={false} aria-label="Saved posts" onClick={() => onNavigate('/saved')}>
          <Bookmark size={22} />
        </button>
        <button type="button" role="tab" aria-selected={tab === 'list'} aria-label="Manage posts" className={tab === 'list' ? 'active' : ''} onClick={() => setTab('list')}>
          <List size={22} />
        </button>
      </div>

      {tab === 'list' ? (
        posts.length ? posts.map((post) => (
          <article className="card saved-post-card" key={post.id}>
            <div className="saved-meta">
              <small>{dateLabel(post.createdAt)}{post.editedAt ? ' · edited' : ''}</small>
              <div className="table-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditingPostId(post.id); setEditingPostBody(post.body || '') }}>Edit</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => onDeletePost(post.id)}>Delete</button>
              </div>
            </div>
            {editingPostId === post.id ? (
              <form
                className="post-edit-form"
                onSubmit={async (e) => {
                  e.preventDefault()
                  const ok = await onEditPost(post.id, editingPostBody)
                  if (ok) { setEditingPostId(null); setEditingPostBody('') }
                }}
              >
                <textarea value={editingPostBody} onChange={(e) => setEditingPostBody(e.target.value)} maxLength={5000} rows={3} autoFocus aria-label="Edit post text" />
                <div className="edit-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingPostId(null)}>Cancel</button>
                  <button type="submit" className="btn btn-primary btn-sm">Save changes</button>
                </div>
              </form>
            ) : (
              post.body && <p>{post.body}</p>
            )}
            {post.mediaUrl && (post.mediaType === 'video' ? <video src={post.mediaUrl} controls className="saved-thumb" /> : <img src={post.mediaUrl} alt="Your post" className="saved-thumb" loading="lazy" />)}
          </article>
        )) : <EmptyState icon={<Camera size={22} />} title="No posts yet" text="Share a photo, reel, or update from your Feed." action="Create post" onAction={() => onNavigate('/feed')} />
      ) : visiblePosts.length ? (
        <div className="profile-media-grid">
          {visiblePosts.map((post) => (
            <button
              type="button"
              key={post.id}
              className="profile-grid-tile"
              onClick={() => post.mediaUrl && post.mediaType !== 'video' ? onPreviewPhoto(post.mediaUrl) : setTab('list')}
            >
              {post.mediaUrl ? (
                post.mediaType === 'video' ? (
                  <>
                    <video src={post.mediaUrl} muted playsInline preload="metadata" />
                    <span className="tile-badge"><Film size={13} /></span>
                  </>
                ) : (
                  <img src={post.mediaUrl} alt={post.body || 'Post'} loading="lazy" />
                )
              ) : (
                <span className="tile-text">{(post.body || '').slice(0, 90)}</span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <EmptyState icon={tab === 'reels' ? <Film size={22} /> : <Grid3X3 size={22} />} title={tab === 'reels' ? 'No reels yet' : 'No posts yet'} text="Share moments from your Feed to fill your profile grid." action="Create post" onAction={() => onNavigate('/feed')} />
      )}
    </div>
  )
}

function FollowListModal({ open, title, target, userIds = [], canViewLists = true, currentUserId, profileMap, myFollows = [], myFollowerIds = [], onToggleFollow, onClose, onNavigate }) {
  const [loadedProfiles, setLoadedProfiles] = useState(new Map())
  useEffect(() => {
    if (!open || !canViewLists || !userIds.length) return
    const missing = userIds.filter((id) => !profileMap?.has(id) && !loadedProfiles.has(id))
    if (!missing.length) return
    Promise.all(missing.map((id) => getDoc(doc(db, 'profiles', id)).then(asProfile).catch(() => null)))
      .then((items) => {
        const next = new Map(loadedProfiles)
        items.filter(Boolean).forEach((p) => next.set(p.id, p))
        setLoadedProfiles(next)
      })
  }, [open, canViewLists, userIds, profileMap, loadedProfiles])

  if (!open) return null
  const followerSet = new Set(myFollowerIds)
  const members = userIds.map((id) => profileMap?.get(id) || loadedProfiles.get(id)).filter(Boolean)

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal-dialog card follow-list-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="follow-list-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn tiny" onClick={onClose} aria-label="Close"><X size={17} /></button>
        </div>
        {!canViewLists ? (
          <div className="follow-lock-card">
            <span className="follow-lock-icon"><Lock size={26} /></span>
            <h4>This account is private</h4>
            <p>Follow @{target?.username || 'this user'} and wait for them to accept your request to see who they follow and their followers.</p>
          </div>
        ) : members.length ? (
          <div className="follow-list-scroll">
            {members.map((person) => {
              const isSelf = person.id === currentUserId
              const row = myFollows.find((f) => f.followingId === person.id)
              const followsYou = followerSet.has(person.id)
              return (
                <div className="follow-list-row" key={person.id}>
                  <button type="button" className="avatar-link" onClick={() => { onClose(); onNavigate(`/profile/${person.id}`) }}>
                    <Avatar profile={person} size="small" />
                  </button>
                  <button type="button" className="follow-list-copy" onClick={() => { onClose(); onNavigate(`/profile/${person.id}`) }}>
                    <strong>{nameOf(person)}</strong>
                    <small>@{person.username}</small>
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      className={`btn btn-sm ${row ? 'btn-secondary' : 'btn-primary'}`}
                      onClick={() => onToggleFollow?.(person)}
                    >
                      {row?.status === 'accepted' ? 'Following' : row?.status === 'pending' ? 'Requested' : followsYou ? 'Follow back' : 'Follow'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="muted-note center">No accounts to show yet.</p>
        )}
      </div>
    </div>
  )
}

function MemberProfileView({ targetId, currentUserId, profileMap, myFollows = [], myFollowerIds = [], mutualIds = [], followVersion = 0, blocked, onToggleFollow, onBlock, onUnblock, onMessage, onReport, onNavigate }) {
  const [target, setTarget] = useState(null)
  const [targetPosts, setTargetPosts] = useState([])
  const [followStats, setFollowStats] = useState(null)
  const [listModal, setListModal] = useState(null) // 'followers' | 'following' | null
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!targetId) return
    if (targetId === currentUserId) { onNavigate('/profile', { replace: true }); return }
    setLoading(true)
    Promise.all([
      getDoc(doc(db, 'profiles', targetId)).then(asProfile),
      getDocs(query(collection(db, 'posts'), where('userId', '==', targetId), orderBy('createdAt', 'desc'), limit(30))).catch(() => ({ docs: [] })),
      apiRequest(`/api/data/follow-stats?userId=${encodeURIComponent(targetId)}`).catch(() => null),
    ]).then(([prof, postSnap, stats]) => {
      setTarget(prof)
      setTargetPosts(postSnap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setFollowStats(stats)
    }).finally(() => setLoading(false))
  }, [targetId, currentUserId, onNavigate])

  useEffect(() => {
    if (!targetId || targetId === currentUserId || followVersion === 0) return
    apiRequest(`/api/data/follow-stats?userId=${encodeURIComponent(targetId)}`)
      .then((stats) => { if (stats) setFollowStats(stats) })
      .catch(() => {})
  }, [targetId, currentUserId, followVersion])

  if (loading) return <FeedSkeleton count={2} />
  if (!target) return <EmptyState icon={<UserRound size={24} />} title="Profile not found" text="This account may have been removed." action="Back to Feed" onAction={() => onNavigate('/feed')} />

  const localFollow = myFollows.find((f) => f.followingId === target.id)
  const viewerStatus = localFollow?.status || followStats?.viewerStatus || 'none'
  const isFollowing = viewerStatus === 'accepted'
  const isPending = viewerStatus === 'pending'
  const followsYou = Boolean(followStats?.followsViewer) || myFollowerIds.includes(target.id)
  const isMutual = mutualIds.includes(target.id) || (isFollowing && followsYou)
  const followersCount = Number(followStats?.followersCount ?? 0)
  const followingCount = Number(followStats?.followingCount ?? 0)
  const canViewLists = !blocked && (followStats ? Boolean(followStats.canViewLists) : (!target.isPrivate || isFollowing))
  const canViewPosts = !blocked && (!target.isPrivate || isFollowing)

  return (
    <div className="stack-page">
      <div className="card profile-hero-card">
        <div className="profile-cover" />
        <div className="profile-body">
          <div className="profile-top-row">
            <Avatar profile={target} size="profile" />
            <div className="profile-cta-row">
              {blocked ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUnblock(target.id)}>Unblock</button>
              ) : (
                <>
                  {isFollowing ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow?.(target)}>
                      <Check size={14} /> Following
                    </button>
                  ) : isPending ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleFollow?.(target)}>
                      <Check size={14} /> Requested
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onToggleFollow?.(target)}>
                      <UserPlus size={15} /> {followsYou ? 'Follow back' : 'Follow'}
                    </button>
                  )}
                  {isMutual && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onMessage(target)}>
                      <MessageCircle size={15} /> Message
                    </button>
                  )}
                  <button type="button" className="icon-btn" title="Report user" onClick={() => onReport({ type: 'user', id: target.id, ownerId: target.id, label: nameOf(target) })}><Flag size={16} /></button>
                  <button type="button" className="icon-btn" title="Block user" onClick={() => onBlock(target)}><Ban size={16} /></button>
                </>
              )}
            </div>
          </div>
          <h2>{nameOf(target)}</h2>
          <small className="handle">@{target.username}{target.isPrivate ? ' · 🔒 Private' : ''}</small>
          <div className="profile-triple-stats member-stats">
            <div><strong>{targetPosts.length}</strong><span>posts</span></div>
            <button type="button" onClick={() => setListModal('followers')}>
              <strong>{followersCount}</strong><span>followers</span>
            </button>
            <button type="button" onClick={() => setListModal('following')}>
              <strong>{followingCount}</strong><span>following</span>
            </button>
          </div>
          <p className="bio">{target.bio || 'No bio added yet.'}</p>
        </div>
      </div>

      <h3>Posts</h3>
      {blocked ? <EmptyState icon={<Ban size={22} />} title="User blocked" text="Unblock this member to see their posts." />
        : !canViewPosts ? (
          <div className="card follow-lock-card">
            <span className="follow-lock-icon"><Lock size={26} /></span>
            <h4>This account is private</h4>
            <p>Follow @{target.username} and wait for approval to view their posts, followers, and following lists.</p>
          </div>
        )
        : targetPosts.length ? targetPosts.map((p) => (
          <article className="card saved-post-card" key={p.id}>
            <small>{dateLabel(p.createdAt)}</small>
            {p.body && <p>{p.body}</p>}
            {p.mediaUrl && p.mediaType !== 'video' && <img src={p.mediaUrl} alt="Post media" className="saved-thumb" loading="lazy" />}
          </article>
        )) : <EmptyState icon={<MessageCircle size={22} />} title="No visible posts" text="No posts shared yet." />}

      <FollowListModal
        open={Boolean(listModal)}
        title={listModal === 'followers' ? `Followers · ${followersCount}` : `Following · ${followingCount}`}
        target={target}
        userIds={listModal === 'followers' ? (followStats?.followers || []) : (followStats?.following || [])}
        canViewLists={canViewLists}
        currentUserId={currentUserId}
        profileMap={profileMap}
        myFollows={myFollows}
        myFollowerIds={myFollowerIds}
        onToggleFollow={onToggleFollow}
        onClose={() => setListModal(null)}
        onNavigate={onNavigate}
      />
    </div>
  )
}

const GLOBAL_THEMES = [
  { id: 'violet', lightName: 'Violet', darkName: 'Midnight', lightColor: '#6d4aff', darkColor: '#9575ff' },
  { id: 'ocean', lightName: 'Ocean', darkName: 'Cyber Cyan', lightColor: '#0284c7', darkColor: '#38bdf8' },
  { id: 'emerald', lightName: 'Emerald', darkName: 'Aurora', lightColor: '#059669', darkColor: '#34d399' },
  { id: 'rose', lightName: 'Rose', darkName: 'Crimson', lightColor: '#e11d48', darkColor: '#fb7185' },
  { id: 'amber', lightName: 'Amber', darkName: 'Solar', lightColor: '#d97706', darkColor: '#fbbf24' },
]

function SettingsView({
  user, profile, blocks, profileMap, theme, themeMode = 'system', setThemeMode, setTheme,
  accentTheme = 'violet', setAccentTheme,
  deviceNotifPermission = 'default', deviceNotifEnabled = true,
  onEnableDeviceNotifications, onToggleDeviceNotifications,
  onUnblock, onReload, onNavigate, onFlash,
}) {
  const [isPrivate, setIsPrivate] = useState(Boolean(profile?.isPrivate))
  const [messagePrivacy, setMessagePrivacy] = useState(profile?.messagePrivacy || 'friends')
  const [showActivity, setShowActivity] = useState(profile?.showActivity !== false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const savePrivacy = async (e) => {
    e.preventDefault()
    try {
      await updateDoc(doc(db, 'profiles', user.uid), {
        uid: user.uid, displayName: profile.displayName, displayNameKey: profile.displayNameKey,
        username: profile.username, usernameKey: profile.usernameKey, bio: profile.bio || '',
        headline: profile.headline || '', location: profile.location || '', website: profile.website || '',
        isPrivate, messagePrivacy, showActivity, updatedAt: serverTimestamp(),
      })
      onFlash('Privacy settings saved.')
      onReload()
    } catch (err) { onFlash(friendlyError(err), 'error') }
  }

  const updatePwd = async (e) => {
    e.preventDefault()
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword(''); setNewPassword('')
      onFlash('Password updated. Other sessions have been signed out.')
    } catch (err) { onFlash(friendlyError(err), 'error') }
  }

  const performDelete = async () => {
    try {
      await deleteAccount(deletePassword)
      onNavigate('/')
    } catch (err) { onFlash(friendlyError(err), 'error') }
    finally { setConfirmDeleteOpen(false) }
  }

  return (
    <div className="stack-page">
      <div className="page-heading"><div><span className="eyebrow">PREFERENCES &amp; COMPLIANCE</span><h1>Settings &amp; Privacy</h1></div></div>

      <section className="card settings-card">
        <h2>Appearance &amp; Themes</h2>
        <div className="theme-mode-grid theme-mode-grid-3">
          <button
            type="button"
            className={`theme-mode-card${themeMode === 'system' ? ' is-active' : ''}`}
            onClick={() => (setThemeMode || setTheme)?.('system')}
          >
            <span className="theme-mode-preview auto"><MonitorSmartphone size={16} /></span>
            <div><strong>Auto</strong><small>Device ({theme === 'dark' ? 'Dark' : 'Light'})</small></div>
          </button>
          <button
            type="button"
            className={`theme-mode-card${themeMode === 'light' ? ' is-active' : ''}`}
            onClick={() => (setThemeMode || setTheme)?.('light')}
          >
            <span className="theme-mode-preview light"><Sun size={16} /></span>
            <div><strong>Light Mode</strong><small>Bright and crisp for daytime</small></div>
          </button>
          <button
            type="button"
            className={`theme-mode-card${themeMode === 'dark' ? ' is-active' : ''}`}
            onClick={() => (setThemeMode || setTheme)?.('dark')}
          >
            <span className="theme-mode-preview dark"><Moon size={16} /></span>
            <div><strong>Dark Mode</strong><small>Sleek true-black look for low light</small></div>
          </button>
        </div>
        <span className="theme-gallery-label">{theme === 'dark' ? 'Dark Mode Themes' : 'Light Mode Themes'}</span>
        <div className="theme-swatch-grid">
          {GLOBAL_THEMES.map((t) => {
            const swatch = theme === 'dark' ? t.darkColor : t.lightColor
            const label = theme === 'dark' ? t.darkName : t.lightName
            const active = accentTheme === t.id
            return (
              <button
                key={t.id}
                type="button"
                className={`theme-swatch-card${active ? ' is-active' : ''}`}
                onClick={() => setAccentTheme?.(t.id)}
              >
                <span className="theme-swatch-dot" style={{ background: swatch }}>
                  {active && <Check size={13} />}
                </span>
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="card settings-card stacked-form">
        <div className="setting-card-head">
          <h2>Device Notifications</h2>
          <span className={`notif-state-badge${deviceNotifPermission === 'granted' && deviceNotifEnabled ? ' is-on' : deviceNotifPermission === 'denied' ? ' is-blocked' : ''}`}>
            {deviceNotifPermission === 'unsupported'
              ? 'Unsupported'
              : deviceNotifPermission === 'denied'
                ? 'Blocked'
                : deviceNotifPermission === 'granted' && deviceNotifEnabled
                  ? 'Active'
                  : 'Off'}
          </span>
        </div>
        <label className="setting-row">
          <div>
            <strong>All device alerts</strong>
            <small>Likes, comments, messages, follow requests, and incoming or missed calls.</small>
          </div>
          <input
            type="checkbox"
            checked={deviceNotifPermission === 'granted' && deviceNotifEnabled}
            disabled={deviceNotifPermission === 'unsupported' || deviceNotifPermission === 'denied'}
            onChange={(e) => onToggleDeviceNotifications?.(e.target.checked)}
          />
        </label>
        <div className="notif-settings-actions">
          {deviceNotifPermission !== 'granted' && deviceNotifPermission !== 'unsupported' && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onEnableDeviceNotifications}>
              <Bell size={15} /> Allow device notifications
            </button>
          )}
          {deviceNotifPermission === 'granted' && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                const ok = await sendTestDeviceNotification()
                onFlash(ok ? 'Test notification sent!' : 'Could not display notification. Check system Do Not Disturb.', ok ? 'success' : 'error')
              }}
            >
              <Bell size={15} /> Send test notification
            </button>
          )}
          {deviceNotifPermission === 'denied' && (
            <small className="muted-note">Blocked by browser — click the lock/settings icon in your address bar to allow notifications.</small>
          )}
        </div>
      </section>

      <form className="card settings-card stacked-form" onSubmit={savePrivacy}>
        <h2>Privacy Settings</h2>
        <label className="setting-row">
          <div><strong>Private profile</strong><small>Require approval before new people can follow you.</small></div>
          <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
        </label>
        <label className="setting-row">
          <div><strong>Show active status</strong><small>Allow friends to see when you were recently active.</small></div>
          <input type="checkbox" checked={showActivity} onChange={(e) => setShowActivity(e.target.checked)} />
        </label>
        <label className="field">
          <span>Who can message you</span>
          <select value={messagePrivacy} onChange={(e) => setMessagePrivacy(e.target.value)}>
            <option value="friends">Mutual followers</option>
            <option value="everyone">Everyone</option>
            <option value="nobody">Nobody</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>Save privacy settings</button>
      </form>

      <section className="card settings-card">
        <h2>Blocked Users ({blocks.length})</h2>
        {blocks.length ? blocks.map((b) => (
          <div className="list-row" key={b.id}>
            <Avatar profile={profileMap.get(b.blockedId)} size="small" />
            <div className="row-copy"><strong>{nameOf(profileMap.get(b.blockedId))}</strong></div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUnblock(b.blockedId)}>Unblock</button>
          </div>
        )) : <p className="muted-note">You have not blocked anyone.</p>}
      </section>

      <form className="card settings-card stacked-form" onSubmit={updatePwd}>
        <h2>Change Password</h2>
        <div className="form-grid-2">
          <label className="field"><span>Current password</span><input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} /></label>
          <label className="field"><span>New password</span><input type="password" required minLength={10} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></label>
        </div>
        <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>Update password</button>
      </form>

      <section className="card settings-card">
        <h2>Data &amp; Legal (DPDP Act, 2023)</h2>
        <div className="legal-links-inline">
          <button type="button" className="text-link" onClick={() => onNavigate('/privacy')}>Privacy Policy</button>
          <button type="button" className="text-link" onClick={() => onNavigate('/terms')}>Terms</button>
          <button type="button" className="text-link" onClick={() => onNavigate('/guidelines')}>Community Guidelines</button>
          <button type="button" className="text-link" onClick={() => onNavigate('/grievance')}>Grievance Officer</button>
        </div>
      </section>

      <section className="card settings-card danger-zone">
        <h2>Delete Account</h2>
        <p>Permanently erase your account, profile, posts, comments, stories, and notifications. This cannot be undone.</p>
        <label className="field">
          <span>Confirm your password</span>
          <input type="password" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} placeholder="Enter password to confirm" />
        </label>
        <button type="button" className="btn btn-danger" disabled={!deletePassword} onClick={() => setConfirmDeleteOpen(true)}>
          Delete my account permanently
        </button>
      </section>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Permanently delete your account?"
        message="All your SocialPulse data will be erased immediately. This action cannot be reversed."
        confirmLabel="Yes, delete permanently"
        danger
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={performDelete}
      />
    </div>
  )
}

function hasLiveVideo(stream) {
  return Boolean(stream?.getVideoTracks?.().some((t) => t.readyState === 'live' && t.enabled !== false))
}

function classifyAudioDevice(label = '', deviceId = '') {
  const lower = String(label || '').toLowerCase()
  const idLower = String(deviceId || '').toLowerCase()
  if (/bluetooth|airpod|buds|headset|wireless|hands-free|handsfree|bose|sony|jbl|boat|noise|oneplus|galaxy/.test(lower)) {
    return { kind: 'bluetooth', short: 'Bluetooth', Icon: Bluetooth }
  }
  if (/headphone|earphone|usb audio|wired|aux/.test(lower)) {
    return { kind: 'headphones', short: 'Headset', Icon: Headphones }
  }
  if (/earpiece|handset|receiver|communications|built-in receiver/.test(lower) || idLower === 'communications') {
    return { kind: 'earpiece', short: 'Earpiece', Icon: Smartphone }
  }
  if (/speaker|loudspeaker|external/.test(lower)) {
    return { kind: 'speaker', short: 'Speaker', Icon: Volume2 }
  }
  if (idLower === 'default') {
    return { kind: 'speaker', short: 'Speaker', Icon: Volume2 }
  }
  return { kind: 'speaker', short: 'Speaker', Icon: Volume2 }
}

function CallModal({ call, friends = [], onAccept, onEnd, onToggleTrack, onToggleSpeaker, onToggleScreenShare, onSwitchCamera, onInvite, version }) {
  const remoteRef = useRef(null)
  const remoteAudioRef = useRef(null)
  const localRef = useRef(null)
  const stageRef = useRef(null)
  const dragRef = useRef(null)
  const miniDragRef = useRef(null)
  const hideTimerRef = useRef(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteQuery, setInviteQuery] = useState('')
  const [audioMenuOpen, setAudioMenuOpen] = useState(false)
  const [audioOutputs, setAudioOutputs] = useState([])
  const [selectedSinkId, setSelectedSinkId] = useState('default')
  const [audioNotice, setAudioNotice] = useState('')
  const [hudVisible, setHudVisible] = useState(true)
  const [elapsed, setElapsed] = useState(0)
  const [viewMode, setViewMode] = useState('full') // 'full' | 'bar' | 'mini-video'
  const [pipPos, setPipPos] = useState(() => (
    typeof window !== 'undefined' && window.innerWidth >= 821
      ? { x: Math.max(16, window.innerWidth - 204), y: 84 }
      : { x: 16, y: 84 }
  ))
  const [miniPos, setMiniPos] = useState(null)

  const sinkSupported = typeof HTMLMediaElement !== 'undefined' && typeof HTMLMediaElement.prototype?.setSinkId === 'function'
  const minimized = viewMode !== 'full'
  const activeLocalStream = call.sharingScreen && call.screenStream ? call.screenStream : call.localStream
  const isFrontCam = !call.sharingScreen && call.facingMode !== 'environment'
  const remoteHasVideo = call.mode === 'video' && hasLiveVideo(call.remoteStream)
  const localHasVideo = call.mode === 'video' && (call.sharingScreen ? Boolean(call.screenStream) : hasLiveVideo(call.localStream))
  const isMiniVideo = viewMode === 'mini-video'
  const isMiniPill = viewMode === 'bar'
  const isAnswered = !call.incoming && (Boolean(call.answeredAt) || call.connectionState === 'connected')

  // Enumerate connected audio output devices (earpiece, speaker, Bluetooth headset) and track hot-plug changes.
  useEffect(() => {
    let active = true
    const refreshDevices = async () => {
      if (!navigator.mediaDevices?.enumerateDevices) return
      try {
        const list = await navigator.mediaDevices.enumerateDevices()
        if (!active) return
        const outputs = list.filter((d) => d.kind === 'audiooutput')
        setAudioOutputs(outputs)
      } catch { /* ignore */ }
    }
    refreshDevices()
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices)
    return () => {
      active = false
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices)
    }
  }, [call.mode, version, audioMenuOpen])

  // Apply selected audio output device (sinkId) and mute state cleanly.
  useEffect(() => {
    const audioEl = remoteAudioRef.current
    const stream = call.remoteStream
    if (!audioEl || !stream) return undefined
    const syncAudio = () => {
      if (audioEl.srcObject !== stream) audioEl.srcObject = stream
      audioEl.volume = 1
      audioEl.muted = Boolean(call.speakerOff)
      if (sinkSupported && selectedSinkId) {
        audioEl.setSinkId(selectedSinkId).catch(() => {})
      }
      if (!call.speakerOff) audioEl.play?.().catch(() => {})
    }
    syncAudio()
    stream.addEventListener('addtrack', syncAudio)
    return () => stream.removeEventListener('addtrack', syncAudio)
  }, [call.remoteStream, call.speakerOff, selectedSinkId, sinkSupported, version])

  useEffect(() => {
    const el = remoteRef.current
    if (!el || !call.remoteStream) return
    if (el.srcObject !== call.remoteStream) el.srcObject = call.remoteStream
    el.play?.().catch(() => {})
  }, [call.remoteStream, call.mode, version, isMiniVideo])

  useEffect(() => {
    const el = localRef.current
    if (!el || !activeLocalStream) return
    if (el.srcObject !== activeLocalStream) el.srcObject = activeLocalStream
    el.play?.().catch(() => {})
  }, [activeLocalStream, call.mode, version, isMiniVideo])

  // Auto-hide video call HUD controls after 10 seconds of inactivity.
  const canAutoHideHud = call.mode === 'video' && !call.incoming && !minimized && !inviteOpen && !audioMenuOpen && isAnswered
  const resetHudTimer = useCallback(() => {
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    if (!canAutoHideHud) {
      setHudVisible(true)
      return
    }
    hideTimerRef.current = window.setTimeout(() => {
      setHudVisible(false)
    }, 10_000)
  }, [canAutoHideHud])

  useEffect(() => {
    if (!canAutoHideHud) {
      setHudVisible(true)
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current)
        hideTimerRef.current = null
      }
      return undefined
    }
    if (hudVisible) resetHudTimer()
    return () => {
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current)
        hideTimerRef.current = null
      }
    }
  }, [canAutoHideHud, hudVisible, resetHudTimer])

  const handleStageTap = (event) => {
    if (minimized || call.mode !== 'video' || call.incoming) return
    if (event.target.closest('button, input, .call-local-pip, .call-invite-drawer, .call-audio-menu, .call-hud-top, .call-hud-bottom')) return
    if (audioMenuOpen) { setAudioMenuOpen(false); return }
    if (inviteOpen) { setInviteOpen(false); return }
    setHudVisible((prev) => !prev)
  }

  useEffect(() => {
    if (!isAnswered) {
      setElapsed(0)
      return undefined
    }
    const startedAt = call.answeredAt || Date.now()
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)))
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => window.clearInterval(timer)
  }, [isAnswered, call.answeredAt])

  useEffect(() => {
    document.body.classList.toggle('has-call-banner', isMiniPill)
    return () => document.body.classList.remove('has-call-banner')
  }, [isMiniPill])

  const formatDuration = (sec) => {
    const h = Math.floor(sec / 3600)
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0')
    const s = String(sec % 60).padStart(2, '0')
    return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`
  }

  const expandCall = () => {
    setViewMode('full')
    setHudVisible(true)
  }

  const handleMinimize = () => {
    setAudioMenuOpen(false)
    setInviteOpen(false)
    setHudVisible(true)
    if (call.mode === 'video') {
      setViewMode('mini-video')
    } else {
      setViewMode('bar')
    }
  }

  const selectAudioChannel = async (sinkId, fallbackLabel) => {
    setAudioNotice('')
    if (sinkId === '__mute__') {
      if (!call.speakerOff) onToggleSpeaker?.()
      setAudioMenuOpen(false)
      return
    }
    if (call.speakerOff) onToggleSpeaker?.()
    const audioEl = remoteAudioRef.current
    if (sinkSupported && audioEl) {
      try {
        await audioEl.setSinkId(sinkId)
        setSelectedSinkId(sinkId)
        audioEl.play?.().catch(() => {})
        setAudioMenuOpen(false)
      } catch {
        setAudioNotice('Could not switch output device in this browser.')
      }
      return
    }
    setSelectedSinkId(sinkId)
    setAudioNotice(`Use your device audio menu to switch to ${fallbackLabel}.`)
  }

  const audioChannels = useMemo(() => {
    const seen = new Set()
    const mapped = []
    for (const dev of audioOutputs) {
      const id = dev.deviceId || 'default'
      if (seen.has(id)) continue
      seen.add(id)
      const meta = classifyAudioDevice(dev.label, dev.deviceId)
      const friendly = dev.label?.trim() || (meta.kind === 'earpiece' ? 'Earpiece' : meta.kind === 'bluetooth' ? 'Bluetooth headset' : 'Speaker')
      mapped.push({ id, label: friendly, short: meta.short, kind: meta.kind, Icon: meta.Icon })
    }
    if (!mapped.length) {
      return [
        { id: 'default', label: 'Speaker', short: 'Speaker', kind: 'speaker', Icon: Volume2 },
        { id: 'earpiece', label: 'Earpiece / Handset', short: 'Earpiece', kind: 'earpiece', Icon: Smartphone },
        { id: 'bluetooth', label: 'Bluetooth headset', short: 'Bluetooth', kind: 'bluetooth', Icon: Bluetooth },
      ]
    }
    // Ensure Earpiece / Speaker / Bluetooth quick options stay discoverable on mobile browsers with generic labels.
    if (!mapped.some((c) => c.kind === 'earpiece')) {
      mapped.push({ id: 'earpiece-hint', label: 'Earpiece (device)', short: 'Earpiece', kind: 'earpiece', Icon: Smartphone, hintOnly: true })
    }
    return mapped
  }, [audioOutputs])

  const activeChannel = audioChannels.find((c) => c.id === selectedSinkId) || audioChannels[0]
  const SpeakerIcon = call.speakerOff ? VolumeX : (activeChannel?.Icon || Volume2)
  const speakerLabel = call.speakerOff ? 'Muted' : (activeChannel?.short || 'Speaker')

  const startDrag = (event) => {
    if (minimized) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: pipPos.x,
      originY: pipPos.y,
    }
  }

  const moveDrag = (event) => {
    if (!dragRef.current) return
    const rect = stageRef.current?.getBoundingClientRect()
    const isDesktop = window.innerWidth >= 821
    const pipW = isDesktop ? 180 : 112
    const pipH = isDesktop ? 124 : 150
    const maxW = (rect?.width || window.innerWidth) - pipW
    const maxH = (rect?.height || window.innerHeight) - pipH
    const nextX = dragRef.current.originX + (event.clientX - dragRef.current.startX)
    const nextY = dragRef.current.originY + (event.clientY - dragRef.current.startY)
    setPipPos({
      x: Math.max(8, Math.min(nextX, Math.max(8, maxW))),
      y: Math.max(68, Math.min(nextY, Math.max(68, maxH))),
    })
  }

  const endDrag = () => { dragRef.current = null }

  const startMiniDrag = (event) => {
    if (!isMiniVideo || event.target.closest('button')) return
    const rect = event.currentTarget.getBoundingClientRect()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    miniDragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
    }
  }

  const moveMiniDrag = (event) => {
    if (!miniDragRef.current) return
    const isDesktop = window.innerWidth >= 821
    const maxX = window.innerWidth - (isDesktop ? 312 : 164)
    const maxY = window.innerHeight - (isDesktop ? 216 : 220)
    const nextX = miniDragRef.current.originX + (event.clientX - miniDragRef.current.startX)
    const nextY = miniDragRef.current.originY + (event.clientY - miniDragRef.current.startY)
    setMiniPos({
      x: Math.max(8, Math.min(nextX, Math.max(8, maxX))),
      y: Math.max(12, Math.min(nextY, Math.max(12, maxY))),
    })
  }

  const endMiniDrag = () => { miniDragRef.current = null }

  const statusText = call.incoming
    ? 'Incoming'
    : isAnswered
      ? formatDuration(elapsed)
      : call.connectionState === 'failed'
        ? 'Connection failed'
        : 'Calling…'

  const invitedIds = new Set([call.otherUserId, ...(call.participants || []).map((p) => p.id)])
  const invitableFriends = friends.filter((f) => nameOf(f).toLowerCase().includes(inviteQuery.toLowerCase()))

  const miniInlineStyle = isMiniVideo && miniPos
    ? { left: `${miniPos.x}px`, top: `${miniPos.y}px`, right: 'auto', bottom: 'auto' }
    : undefined

  const posterMode = !remoteHasVideo && !(isMiniVideo && localHasVideo)
  const callerPhoto = call.person?.avatarUrl || ''
  const callerFirst = nameOf(call.person) || 'Caller'
  const controlsHidden = canAutoHideHud && !hudVisible

  const rootClass = [
    'call-fullscreen-overlay',
    posterMode ? 'is-poster' : '',
    isMiniVideo ? 'is-mini-video' : '',
    isMiniPill ? 'is-media-hidden' : '',
    controlsHidden ? 'is-hud-hidden' : '',
  ].filter(Boolean).join(' ')

  return (
    <>
      {isMiniPill && (
        <div className="call-top-banner" role="region" aria-label="Ongoing call bar">
          <button
            type="button"
            className={`call-banner-circle${call.muted ? ' is-muted' : ''}`}
            aria-label={call.muted ? 'Unmute microphone' : 'Mute microphone'}
            onClick={() => onToggleTrack('audio')}
          >
            {call.muted ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
          <button
            type="button"
            className={`call-banner-center${isAnswered ? ' is-live' : ''}`}
            aria-label="Return to call"
            onClick={expandCall}
          >
            <Phone size={15} className="call-banner-phone" />
            <span>{isAnswered ? formatDuration(elapsed) : call.incoming ? 'Incoming' : 'Calling'}</span>
          </button>
          <button
            type="button"
            className="call-banner-circle is-end"
            aria-label="End call"
            onClick={onEnd}
          >
            <PhoneOff size={18} />
          </button>
        </div>
      )}

      <div
        className={rootClass}
        ref={stageRef}
        style={miniInlineStyle}
        role={minimized ? 'region' : 'dialog'}
        aria-modal={!minimized}
        aria-label={`${call.mode} call`}
        onClick={handleStageTap}
        onPointerDown={startMiniDrag}
        onPointerMove={moveMiniDrag}
        onPointerUp={endMiniDrag}
        onPointerCancel={endMiniDrag}
      >
        {/* Persistent media stage — never unmounted during minimize */}
        <div className="call-fullscreen-stage">
          {/* Dedicated persistent audio element for both voice & video calls */}
          <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />
          {call.mode === 'video' && (
            <video
              className={`call-remote-full${!remoteHasVideo ? ' is-hidden' : ''}`}
              ref={remoteRef}
              autoPlay
              playsInline
              muted
            />
          )}
          {posterMode && (
            <div className="call-poster-bg" aria-hidden="true">
              {callerPhoto && <img className="call-poster-ambient" src={callerPhoto} alt="" />}
              <div className="call-poster-card">
                {callerPhoto ? (
                  <img className="call-poster-img" src={callerPhoto} alt="" />
                ) : (
                  <div className="call-poster-fallback">
                    <span>{initialsOf(call.person)}</span>
                  </div>
                )}
                <div className="call-poster-scrim" />
              </div>
            </div>
          )}
        </div>

        {/* Persistent self-camera preview (draggable in full-screen; becomes main tile in mini-video if remote has no video) */}
        {call.mode === 'video' && (
          <div
            className={[
              'call-local-pip',
              call.cameraOff && !call.sharingScreen ? 'is-off' : '',
              isFrontCam ? 'is-front' : '',
              isMiniVideo && !remoteHasVideo && localHasVideo ? 'is-mini-hero' : '',
              isMiniVideo && (remoteHasVideo || !localHasVideo) ? 'is-mini-hidden' : '',
              !activeLocalStream ? 'is-mini-hidden' : '',
              controlsHidden ? 'is-hud-hidden' : '',
            ].filter(Boolean).join(' ')}
            style={isMiniVideo ? undefined : { left: `${pipPos.x}px`, top: `${pipPos.y}px` }}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            title="Drag to move your camera"
          >
            <video ref={localRef} autoPlay playsInline muted />
            {!isMiniVideo && <span>{call.sharingScreen ? 'Screen' : call.cameraOff ? 'Cam off' : 'You'}</span>}
          </div>
        )}

        {/* Compact draggable floating call window (PC & mobile) */}
        {isMiniVideo && (
          <>
            <div className="call-mini-video-top">
              <span className={isAnswered ? 'is-live' : ''}><i />{statusText}</span>
              <button type="button" className="call-mini-icon-btn" aria-label="Expand call" title="Expand call" onClick={expandCall}>
                <Maximize2 size={14} />
              </button>
            </div>
            <div className="call-mini-video-bottom">
              <strong>{nameOf(call.person).split(' ')[0]}</strong>
              <div className="call-mini-actions">
                <button
                  type="button"
                  className={`call-mini-icon-btn${call.muted ? ' is-muted' : ''}`}
                  aria-label={call.muted ? 'Unmute microphone' : 'Mute microphone'}
                  onClick={() => onToggleTrack('audio')}
                >
                  {call.muted ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
                <button type="button" className="call-mini-end" aria-label="End call" onClick={onEnd}>
                  <PhoneOff size={13} />
                </button>
              </div>
            </div>
          </>
        )}

        {/* Top HUD Bar — minimal icons on poster mode, full identity bar on live video */}
        {!minimized && (
          <header className={`call-hud-top${posterMode ? ' is-poster' : ''}`}>
            {!posterMode ? (
              <div className="call-hud-identity">
                <Avatar profile={call.person} size="small" />
                <div>
                  <strong>{callerFirst}</strong>
                  <small>
                    <i className={isAnswered ? 'live' : ''} />
                    {call.mode === 'video' ? 'Video call' : 'Audio call'} · {statusText}
                    {call.sharingScreen ? ' · Sharing screen' : ''}
                  </small>
                </div>
              </div>
            ) : <span />}
            <div className="call-hud-actions">
              {call.mode === 'video' && !call.incoming && !call.sharingScreen && (
                <button
                  type="button"
                  className="call-hud-btn"
                  aria-label="Switch camera"
                  title="Switch camera"
                  onClick={() => { resetHudTimer(); onSwitchCamera?.() }}
                >
                  <SwitchCamera size={18} />
                </button>
              )}
              <button
                type="button"
                className="call-hud-btn"
                aria-label="Minimize call"
                title="Minimize call"
                onClick={handleMinimize}
              >
                <Minimize2 size={18} />
              </button>
            </div>
          </header>
        )}

        {/* Contact Poster bold name & status over caller photo */}
        {!minimized && posterMode && (
          <div className="call-poster-header">
            <span className={`call-poster-status${isAnswered ? ' is-live' : ''}`}>
              <i />
              {call.incoming
                ? `SocialPulse ${call.mode === 'video' ? 'video' : 'audio'}…`
                : isAnswered
                  ? statusText
                  : call.connectionState === 'failed'
                    ? 'Connection failed'
                    : `calling ${call.mode === 'video' ? 'video' : 'audio'}…`}
            </span>
            <h1 className="call-poster-name">{callerFirst}</h1>
          </div>
        )}

        {!minimized && (call.participants || []).length > 0 && (
          <div className="call-participants-bar floating">
            {call.participants.map((p) => (
              <span key={p.id} className="call-participant-chip">
                <Avatar profile={p} size="tiny" /> {nameOf(p).split(' ')[0]}
              </span>
            ))}
          </div>
        )}

        {/* Audio Output Channel Switcher (Earpiece / Speaker / Bluetooth / Mute) */}
        {!minimized && audioMenuOpen && !call.incoming && (
          <div className="call-audio-menu" role="menu" aria-label="Audio output channel">
            <div className="call-invite-head">
              <strong>Audio output</strong>
              <button type="button" className="icon-btn tiny" onClick={() => setAudioMenuOpen(false)} aria-label="Close audio menu"><X size={15} /></button>
            </div>
            <div className="call-audio-list">
              {audioChannels.map((ch) => {
                const Icon = ch.Icon
                const active = !call.speakerOff && selectedSinkId === ch.id
                return (
                  <button
                    key={ch.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    className={`call-audio-item${active ? ' is-active' : ''}`}
                    onClick={() => {
                      if (ch.hintOnly) {
                        setAudioNotice('Switch to Earpiece in your phone audio/Bluetooth control.')
                        return
                      }
                      selectAudioChannel(ch.id, ch.label)
                    }}
                  >
                    <Icon size={16} />
                    <span>{ch.label}</span>
                    {active && <Check size={15} className="call-audio-check" />}
                  </button>
                )
              })}
              <button
                type="button"
                role="menuitemradio"
                aria-checked={Boolean(call.speakerOff)}
                className={`call-audio-item is-danger${call.speakerOff ? ' is-active' : ''}`}
                onClick={() => selectAudioChannel('__mute__', 'Muted')}
              >
                <VolumeX size={16} />
                <span>Mute output</span>
                {call.speakerOff && <Check size={15} className="call-audio-check" />}
              </button>
            </div>
            {audioNotice && <small className="call-audio-note">{audioNotice}</small>}
          </div>
        )}

        {!minimized && inviteOpen && !call.incoming && (
          <div className="call-invite-drawer floating">
            <div className="call-invite-head">
              <strong>Add people to call</strong>
              <button type="button" className="icon-btn tiny" onClick={() => setInviteOpen(false)}><X size={15} /></button>
            </div>
            <input
              className="call-invite-search"
              value={inviteQuery}
              onChange={(e) => setInviteQuery(e.target.value)}
              placeholder="Search followers…"
            />
            <div className="call-invite-list">
              {invitableFriends.map((f) => {
                const already = invitedIds.has(f.id)
                return (
                  <div className="call-invite-row" key={f.id}>
                    <Avatar profile={f} size="tiny" />
                    <span>{nameOf(f)}</span>
                    <button type="button" className="btn btn-primary btn-sm" disabled={already} onClick={() => onInvite(f)}>
                      {already ? 'Invited' : 'Invite'}
                    </button>
                  </div>
                )
              })}
              {!invitableFriends.length && <p className="muted-note center">No mutual followers available to invite.</p>}
            </div>
          </div>
        )}

        {/* Floating bottom controls — poster circular buttons or live-video dock */}
        {!minimized && (
          <footer className={`call-hud-bottom${posterMode ? ' is-poster' : ''}`}>
            <div className={`call-controls-dock${posterMode ? ' is-poster' : ''}${call.incoming ? ' is-incoming' : ''}`}>
              {call.incoming ? (
                <>
                  <button type="button" className="call-ctrl-btn danger" onClick={onEnd}>
                    <span className="call-ctrl-circle"><PhoneOff size={22} /></span>
                    <small>Decline</small>
                  </button>
                  <button type="button" className="call-ctrl-btn accept" onClick={() => { remoteAudioRef.current?.play?.().catch(() => {}); onAccept() }}>
                    <span className="call-ctrl-circle"><Phone size={22} /></span>
                    <small>Accept</small>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={`call-ctrl-btn${audioMenuOpen ? ' sharing' : !call.speakerOff ? ' is-speaker-on' : ' active'}`}
                    aria-label="Audio output channel"
                    aria-expanded={audioMenuOpen}
                    onClick={() => {
                      resetHudTimer()
                      setInviteOpen(false)
                      setAudioNotice('')
                      setAudioMenuOpen((v) => !v)
                    }}
                  >
                    <span className="call-ctrl-circle"><SpeakerIcon size={20} /></span>
                    <small>{speakerLabel}</small>
                  </button>
                  <button type="button" className={`call-ctrl-btn${call.cameraOff ? ' active' : ''}`} onClick={() => { resetHudTimer(); onToggleTrack('video') }}>
                    <span className="call-ctrl-circle">{call.cameraOff ? <VideoOff size={20} /> : <Video size={20} />}</span>
                    <small>{call.mode === 'voice' ? 'Video' : call.cameraOff ? 'Cam off' : 'Cam on'}</small>
                  </button>
                  <button type="button" className={`call-ctrl-btn${call.muted ? ' active' : ''}`} onClick={() => { resetHudTimer(); onToggleTrack('audio') }}>
                    <span className="call-ctrl-circle">{call.muted ? <MicOff size={20} /> : <Mic size={20} />}</span>
                    <small>{call.muted ? 'Unmute' : 'Mute'}</small>
                  </button>
                  <button type="button" className={`call-ctrl-btn${call.sharingScreen ? ' sharing' : ''}`} onClick={() => { resetHudTimer(); onToggleScreenShare() }}>
                    <span className="call-ctrl-circle">{call.sharingScreen ? <MonitorOff size={20} /> : <MonitorUp size={20} />}</span>
                    <small>{call.sharingScreen ? 'Stop' : 'Share'}</small>
                  </button>
                  <button type="button" className={`call-ctrl-btn${inviteOpen ? ' sharing' : ''}`} onClick={() => { resetHudTimer(); setAudioMenuOpen(false); setInviteOpen((v) => !v) }}>
                    <span className="call-ctrl-circle"><UserPlus size={20} /></span>
                    <small>Add</small>
                  </button>
                  <button type="button" className="call-ctrl-btn danger" onClick={onEnd}>
                    <span className="call-ctrl-circle"><PhoneOff size={20} /></span>
                    <small>End</small>
                  </button>
                </>
              )}
            </div>
          </footer>
        )}
      </div>
    </>
  )
}
