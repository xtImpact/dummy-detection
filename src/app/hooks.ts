/**
 * Browser hooks of the shell: the location hash, a ticking clock, a media query.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'

const HASH_EVENT = 'dd:hash'

function readHash(): string {
  return typeof window === 'undefined' ? '' : window.location.hash
}

function subscribeHash(listener: () => void): () => void {
  window.addEventListener('hashchange', listener)
  window.addEventListener(HASH_EVENT, listener)
  return () => {
    window.removeEventListener('hashchange', listener)
    window.removeEventListener(HASH_EVENT, listener)
  }
}

/** The current location hash ('#/…'). */
export function useHash(): string {
  return useSyncExternalStore(subscribeHash, readHash, () => '')
}

/** Go to a hash. `replace` changes the current history entry instead of adding one. */
export function setHash(hash: string, replace = false) {
  if (typeof window === 'undefined' || hash === window.location.hash) return
  if (replace) {
    window.history.replaceState(window.history.state, '', hash)
    window.dispatchEvent(new Event(HASH_EVENT))
  } else {
    window.location.hash = hash
  }
}

/** `Date.now()`, refreshed every `everyMs`. */
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
  return now
}

export function useMediaQuery(query: string): boolean {
  const subscribe = (listener: () => void) => {
    const list = window.matchMedia(query)
    list.addEventListener('change', listener)
    return () => list.removeEventListener('change', listener)
  }
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
