/**
 * A user setting kept in localStorage, one key per setting (rulings screens 2).
 * Keys are namespaced 'dd:<key>'. Falls back to memory when storage is unavailable.
 */
import { useCallback, useState } from 'react'

const PREFIX = 'dd:'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key)
    return raw === null || raw === undefined ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

/** `[value, set, reset]`; `reset` removes the stored value and returns to `fallback`. */
export function useStoredSetting<T>(key: string, fallback: T): [T, (value: T) => void, () => void] {
  const [value, setValue] = useState<T>(() => read(key, fallback))
  const set = useCallback(
    (next: T) => {
      setValue(next)
      try {
        globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(next))
      } catch {
        /* storage full or blocked: the value lasts until the page closes */
      }
    },
    [key],
  )
  const reset = useCallback(() => {
    setValue(fallback)
    try {
      globalThis.localStorage?.removeItem(PREFIX + key)
    } catch {
      /* ignore */
    }
  }, [key, fallback])
  return [value, set, reset]
}
