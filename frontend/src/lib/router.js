import { useCallback, useEffect, useState } from 'react'

export function normalizePath(pathname) {
  if (!pathname) return '/'
  const clean = pathname.replace(/\/+$/, '') || '/'
  return clean
}

export function useRouter() {
  const [pathname, setPathname] = useState(() => normalizePath(window.location.pathname))
  const [search, setSearch] = useState(() => window.location.search || '')

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname))
      setSearch(window.location.search || '')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = useCallback((to, options = {}) => {
    const target = typeof to === 'string' ? to : '/'
    const url = new URL(target, window.location.origin)
    const nextPath = normalizePath(url.pathname)
    const nextSearch = url.search || ''
    if (nextPath === window.location.pathname && nextSearch === window.location.search && !options.force) return
    if (options.replace) window.history.replaceState({}, '', `${nextPath}${nextSearch}${url.hash}`)
    else window.history.pushState({}, '', `${nextPath}${nextSearch}${url.hash}`)
    setPathname(nextPath)
    setSearch(nextSearch)
    if (!options.keepScroll) window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  return { pathname, search, navigate }
}
