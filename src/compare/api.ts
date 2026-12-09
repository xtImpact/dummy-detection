/**
 * Compare's calls to the local server (`/api/compare/<action>`), remembered for the page
 * session. A failed request is forgotten so it can be asked again. Cast logs are asked at
 * most 3 at a time (spec compare.md 11.7).
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { API, type ApiError, type CompareAction, type CompareQueries, type CompareResponses } from '../contracts/api'

type Params<A extends CompareAction> = { [K in keyof CompareQueries[A]]: CompareQueries[A][K] | undefined }

export function compareUrl<A extends CompareAction>(action: A, params: Params<A>): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  return `${API.compare(action)}?${query.toString()}`
}

type Entry = { status: 'loading'; promise: Promise<unknown> } | { status: 'ready'; data: unknown } | { status: 'failed'; error: string }

const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
let version = 0

function notify() {
  version++
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const CASTLOG_LIMIT = 3
let running = 0
const waiting: (() => void)[] = []

async function limited<T>(url: string, task: () => Promise<T>): Promise<T> {
  if (!url.includes('/castlog?')) return task()
  if (running >= CASTLOG_LIMIT) await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  try {
    return await task()
  } finally {
    running--
    waiting.shift()?.()
  }
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } })
  const body = (await response.json().catch(() => null)) as unknown
  if (!response.ok) {
    const message = (body as ApiError | null)?.error
    throw new Error(message || `The local server answered ${response.status}`)
  }
  return body
}

/** Starts (or joins) a request; resolves with the answer. `refresh` also asks the server to skip its cache. */
export function request<T>(url: string, refresh = false): Promise<T> {
  const known = entries.get(url)
  if (known && !refresh) {
    if (known.status === 'ready') return Promise.resolve(known.data as T)
    if (known.status === 'loading') return known.promise as Promise<T>
  }
  const promise = limited(url, () => getJson(refresh ? `${url}&refresh=1` : url)).then(
    (data) => {
      entries.set(url, { status: 'ready', data })
      notify()
      return data as T
    },
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      entries.set(url, { status: 'failed', error: message })
      notify()
      throw new Error(message)
    },
  )
  entries.set(url, { status: 'loading', promise })
  notify()
  return promise
}

export interface Loaded<T> {
  data: T | undefined
  error: string | null
  loading: boolean
}

/** The state of one url without starting it. */
export function peek<T>(url: string | null): Loaded<T> {
  if (!url) return { data: undefined, error: null, loading: false }
  const entry = entries.get(url)
  if (!entry) return { data: undefined, error: null, loading: false }
  if (entry.status === 'ready') return { data: entry.data as T, error: null, loading: false }
  if (entry.status === 'failed') return { data: undefined, error: entry.error, loading: false }
  return { data: undefined, error: null, loading: true }
}

/** Re-renders when any compare request changes. */
export function useCompareVersion(): number {
  return useSyncExternalStore(subscribe, () => version, () => version)
}

/**
 * Loads one url (null = nothing). Only the answer for this url is shown. A failure stays on
 * screen for this url until `reload`; the next mount asks again.
 */
export function useCompare<A extends CompareAction>(url: string | null): Loaded<CompareResponses[A]> & { reload(refresh?: boolean): void } {
  useCompareVersion()
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!url) return
    const entry = entries.get(url)
    if (entry?.status === 'failed') entries.delete(url)
    if (!entries.has(url)) request(url).catch(() => undefined)
  }, [url])
  const reload = useCallback(
    (refresh = false) => {
      if (!url) return
      entries.delete(url)
      request(url, refresh).catch(() => undefined)
      setTick((n) => n + 1)
    },
    [url],
  )
  return { ...peek<CompareResponses[A]>(url), reload }
}

/** Starts every url (cast logs queue up) and returns their states in order. */
export function useCompareMany<A extends CompareAction>(urls: readonly string[]): Loaded<CompareResponses[A]>[] {
  useCompareVersion()
  const joined = urls.join('\n')
  useEffect(() => {
    for (const url of joined ? joined.split('\n') : []) {
      const entry = entries.get(url)
      if (entry?.status === 'failed') entries.delete(url)
      if (!entries.has(url)) request(url).catch(() => undefined)
    }
  }, [joined])
  return urls.map((url) => peek<CompareResponses[A]>(url))
}
