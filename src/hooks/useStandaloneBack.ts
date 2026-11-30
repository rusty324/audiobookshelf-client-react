'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Back navigation for the app when it runs from the iPhone/iPad Home Screen.
 *
 * Added to the Home Screen, the site opens full screen (appleWebApp, manifest
 * display: standalone) with no Safari toolbar, so there is no back button and
 * no swipe-back gesture. The app bar shows its own back button in that mode
 * only, and only when there is somewhere to go back to.
 *
 * "Somewhere to go back to" is counted rather than read: browsers do not
 * expose a history index. Every history.pushState is a step forward, a
 * popstate is a step back (with no forward button in standalone mode, it
 * cannot be a step forward), and replaceState is neither.
 */

let depth = 0
let installed = false
const listeners = new Set<() => void>()

function notify() {
  // Deferred: Next's router calls pushState from an insertion effect, where React allows no updates
  queueMicrotask(() => {
    for (const listener of listeners) listener()
  })
}

function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  const originalPushState = window.history.pushState
  window.history.pushState = function (...args: Parameters<History['pushState']>) {
    const result = originalPushState.apply(this, args)
    depth++
    notify()
    return result
  }
  window.addEventListener('popstate', () => {
    depth = Math.max(0, depth - 1)
    notify()
  })
}

// Installed at module load, before the first in-app navigation, so none is missed
install()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function isStandaloneTouch() {
  const nav = window.navigator as Navigator & { standalone?: boolean }
  const standalone = nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches
  // A desktop browser can install the site as a standalone app too; it has its own navigation
  const touch = window.matchMedia('(pointer: coarse)').matches
  return standalone && touch
}

const subscribeNever = () => () => {}

export function useStandaloneBack() {
  const canGoBack = useSyncExternalStore(
    subscribe,
    () => depth > 0,
    () => false
  )
  // Fixed for the life of the page; false on the server
  const isStandalone = useSyncExternalStore(subscribeNever, isStandaloneTouch, () => false)

  const goBack = useCallback(() => {
    window.history.back()
  }, [])

  return { showBackButton: isStandalone && canGoBack, goBack }
}
