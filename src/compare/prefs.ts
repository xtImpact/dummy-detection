/**
 * Pinned and hidden auras per class-spec and ability (spec compare.md 11.6), in local storage.
 * Pinning removes the aura from hidden and the other way round; doing it again removes it.
 * When storage fails the preferences last until the page closes.
 */
import { useSyncExternalStore } from 'react'
import type { Prefs } from './logic/drill'

type Stored = Record<string, { pins: string[]; hidden: string[] }>

const KEY = 'dd:compare-auras'
let memory: Record<string, Stored> | null = null
let version = 0
const listeners = new Set<() => void>()

function load(): Record<string, Stored> {
  if (memory) return memory
  try {
    memory = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Record<string, Stored>
  } catch {
    memory = {}
  }
  return memory ?? {}
}

function save() {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(memory))
  } catch {
    /* kept in memory */
  }
  version++
  for (const listener of listeners) listener()
}

/** Prefs of an ability key ('cast:Fireball' or 'hit:Melee') for a class-spec. */
export function prefsOf(specKey: string, ability: string): Prefs {
  const entry = load()[specKey]?.[ability]
  return { pins: entry?.pins ?? [], hidden: new Set(entry?.hidden ?? []) }
}

export function togglePref(specKey: string, ability: string, identity: string, which: 'pin' | 'hide'): void {
  const all = load()
  const spec = (all[specKey] ??= {})
  const entry = (spec[ability] ??= { pins: [], hidden: [] })
  const [mine, other] = which === 'pin' ? [entry.pins, entry.hidden] : [entry.hidden, entry.pins]
  const at = mine.indexOf(identity)
  if (at >= 0) mine.splice(at, 1)
  else {
    mine.push(identity)
    const there = other.indexOf(identity)
    if (there >= 0) other.splice(there, 1)
  }
  save()
}

export function usePrefsVersion(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => version,
    () => version,
  )
}
