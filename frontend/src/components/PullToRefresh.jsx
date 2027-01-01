import React, { useEffect, useRef, useState } from 'react'
import { ArrowDown, RefreshCw } from 'lucide-react'

const PULL_THRESHOLD = 62
const MAX_PULL = 96
const EXCLUDED_SELECTOR = [
  'input',
  'textarea',
  'select',
  'canvas',
  '[contenteditable="true"]',
  '.modal-backdrop',
  '.image-editor-overlay',
  '.call-overlay',
  '.story-viewer-backdrop',
  '.reels-feed',
  '[data-no-ptr="true"]',
].join(', ')

function hasScrolledAncestor(target) {
  let node = target instanceof Element ? target : target?.parentElement || null
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.scrollTop > 2) {
      const style = window.getComputedStyle(node)
      if (/(auto|scroll)/.test(style.overflowY)) return true
    }
    node = node.parentElement
  }
  return false
}

function getWindowScrollY() {
  return window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0
}

export function PullToRefresh() {
  const [pull, setPull] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const startYRef = useRef(0)
  const startXRef = useRef(0)
  const trackingRef = useRef(false)
  const pullingRef = useRef(false)
  const pullValueRef = useRef(0)
  const refreshingRef = useRef(false)

  useEffect(() => {
    refreshingRef.current = refreshing
  }, [refreshing])

  useEffect(() => {
    let safetyTimer = null
    let settleTimer = null

    const finishRefresh = () => {
      if (safetyTimer) { window.clearTimeout(safetyTimer); safetyTimer = null }
      if (settleTimer) { window.clearTimeout(settleTimer); settleTimer = null }
      setRefreshing(false)
      setPull(0)
      pullValueRef.current = 0
    }

    const triggerRefresh = () => {
      if (refreshingRef.current) return
      refreshingRef.current = true
      setRefreshing(true)
      setPull(PULL_THRESHOLD)
      pullValueRef.current = PULL_THRESHOLD

      const startedAt = Date.now()
      let doneCalled = false
      const done = () => {
        if (doneCalled) return
        doneCalled = true
        const remaining = Math.max(0, 480 - (Date.now() - startedAt))
        settleTimer = window.setTimeout(finishRefresh, remaining)
      }

      const evt = new CustomEvent('socialpulse:ptr-refresh', {
        cancelable: true,
        detail: { done },
      })
      const notCancelled = window.dispatchEvent(evt)

      if (notCancelled) {
        // No in-app refresh handler intercepted (e.g. landing, auth, legal pages) -> full reload.
        settleTimer = window.setTimeout(() => {
          window.location.reload()
        }, 180)
        return
      }

      safetyTimer = window.setTimeout(finishRefresh, 6000)
    }

    const onTouchStart = (event) => {
      if (refreshingRef.current) return
      if (event.touches.length !== 1) return
      if (getWindowScrollY() > 2) return
      const target = event.target
      if (target instanceof Element && target.closest(EXCLUDED_SELECTOR)) return
      if (hasScrolledAncestor(target)) return

      trackingRef.current = true
      pullingRef.current = false
      startYRef.current = event.touches[0].clientY
      startXRef.current = event.touches[0].clientX
    }

    const onTouchMove = (event) => {
      if (!trackingRef.current || refreshingRef.current) return
      if (event.touches.length !== 1) {
        trackingRef.current = false
        pullingRef.current = false
        setPull(0)
        pullValueRef.current = 0
        return
      }

      const dy = event.touches[0].clientY - startYRef.current
      const dx = event.touches[0].clientX - startXRef.current

      if (!pullingRef.current) {
        if (dy < 0 || getWindowScrollY() > 2) {
          trackingRef.current = false
          return
        }
        if (Math.abs(dx) > 10 && Math.abs(dx) >= dy) {
          trackingRef.current = false
          return
        }
        if (dy > 10 && dy > Math.abs(dx) * 1.25) {
          pullingRef.current = true
        } else {
          return
        }
      }

      if (dy <= 0) {
        pullingRef.current = false
        setPull(0)
        pullValueRef.current = 0
        return
      }

      if (event.cancelable) event.preventDefault()
      const damped = Math.min(MAX_PULL, dy * 0.48)
      pullValueRef.current = damped
      setPull(damped)
    }

    const onTouchEnd = () => {
      if (!trackingRef.current && !pullingRef.current) return
      trackingRef.current = false
      const wasPulling = pullingRef.current
      pullingRef.current = false
      if (!wasPulling || refreshingRef.current) return

      if (pullValueRef.current >= PULL_THRESHOLD) {
        triggerRefresh()
      } else {
        pullValueRef.current = 0
        setPull(0)
      }
    }

    const onTouchCancel = () => {
      trackingRef.current = false
      pullingRef.current = false
      if (!refreshingRef.current) {
        pullValueRef.current = 0
        setPull(0)
      }
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchCancel, { passive: true })

    return () => {
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchCancel)
      if (safetyTimer) window.clearTimeout(safetyTimer)
      if (settleTimer) window.clearTimeout(settleTimer)
    }
  }, [])

  const visible = refreshing || pull > 4
  const ready = pull >= PULL_THRESHOLD
  const progress = Math.min(1, pull / PULL_THRESHOLD)
  const translateY = refreshing ? 14 : Math.max(-56, pull - 48)

  return (
    <div
      className={`ptr-indicator${visible ? ' is-visible' : ''}${ready ? ' is-ready' : ''}${refreshing ? ' is-refreshing' : ''}`}
      style={{ transform: `translate3d(-50%, ${translateY}px, 0) scale(${refreshing ? 1 : 0.8 + progress * 0.2})` }}
      aria-hidden={!visible}
      aria-live="polite"
    >
      <span className="ptr-pill">
        {refreshing ? (
          <RefreshCw size={18} className="ptr-spin" />
        ) : (
          <ArrowDown
            size={18}
            style={{ transform: `rotate(${ready ? 180 : Math.round(progress * 150)}deg)` }}
          />
        )}
      </span>
    </div>
  )
}
