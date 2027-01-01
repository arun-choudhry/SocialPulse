import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'

export function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
  } catch {
    return false
  }
}

export async function syncNativeStatusBar(theme) {
  if (!isNativeAndroid()) return
  try {
    const isDark = theme === 'dark'
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light })
    await StatusBar.setBackgroundColor({ color: isDark ? '#000000' : '#f7f7fb' })
  } catch {
    // Ignore on platforms where StatusBar API is unavailable.
  }
}

export async function hideNativeSplashScreen() {
  if (!isNativeAndroid()) return
  try {
    await SplashScreen.hide({ fadeOutDuration: 220 })
  } catch {
    // Ignore if splash screen is already dismissed.
  }
}

export function registerNativeBackButton(onFallbackBack) {
  if (!isNativeAndroid()) return () => {}
  let listenerHandle = null
  let disposed = false

  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack || window.history.length > 1) {
      window.history.back()
      return
    }
    if (onFallbackBack && onFallbackBack()) return
    CapApp.exitApp()
  }).then((handle) => {
    if (disposed) {
      handle.remove().catch(() => {})
    } else {
      listenerHandle = handle
    }
  }).catch(() => {})

  return () => {
    disposed = true
    if (listenerHandle) listenerHandle.remove().catch(() => {})
  }
}
