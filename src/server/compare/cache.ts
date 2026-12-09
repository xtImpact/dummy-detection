/**
 * Compare's own download cache (spec compare.md 2.4): one gzip-compressed JSON file per key
 * under `data/compare/`, holding `{ data, fetchedAt }`. Loads for the same key join.
 */
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

export const KEY_PATTERN = /^[\w-]+$/
export const DAY = 86_400_000
export const PRUNE_AFTER = 30 * DAY

export interface Cached<T> {
  data: T
  /** epoch ms */
  fetchedAt: number
}

export interface CompareCache {
  /** Join a running load, else a fresh enough file, else fetch and write. A failed fetch writes nothing. */
  load<T>(key: string, maxAgeMs: number, fetch: () => Promise<T>, refresh?: boolean): Promise<Cached<T>>
  /** The stored entry if it is younger than `maxAgeMs`; never fetches. */
  peek<T>(key: string, maxAgeMs: number): Promise<Cached<T> | undefined>
  write<T>(key: string, data: T): Promise<Cached<T>>
}

function checkKey(key: string): void {
  if (!KEY_PATTERN.test(key)) throw new Error(`bad cache key "${key}"`)
}

let tempCounter = 0

export function createCache(dir: string, now: () => number): CompareCache {
  const running = new Map<string, Promise<Cached<unknown>>>()
  const fileOf = (key: string) => join(dir, `${key}.json.gz`)

  async function read<T>(key: string): Promise<Cached<T> | undefined> {
    try {
      const raw = await readFile(fileOf(key))
      const parsed = JSON.parse(gunzipSync(raw).toString('utf8')) as Cached<T>
      if (!parsed || typeof parsed.fetchedAt !== 'number' || !('data' in parsed)) return undefined
      return parsed
    } catch {
      return undefined
    }
  }

  async function write<T>(key: string, data: T): Promise<Cached<T>> {
    checkKey(key)
    const entry: Cached<T> = { data, fetchedAt: now() }
    await mkdir(dir, { recursive: true })
    const file = fileOf(key)
    const temp = `${file}.${process.pid}.${++tempCounter}.tmp`
    await writeFile(temp, gzipSync(JSON.stringify(entry)))
    await rename(temp, file)
    return entry
  }

  return {
    async peek<T>(key: string, maxAgeMs: number) {
      checkKey(key)
      const entry = await read<T>(key)
      return entry && now() - entry.fetchedAt < maxAgeMs ? entry : undefined
    },
    write,
    load<T>(key: string, maxAgeMs: number, fetch: () => Promise<T>, refresh = false): Promise<Cached<T>> {
      if (!KEY_PATTERN.test(key)) return Promise.reject(new Error(`bad cache key "${key}"`))
      const pending = running.get(key)
      if (pending) return pending as Promise<Cached<T>>
      const task = (async () => {
        if (!refresh) {
          const entry = await read<T>(key)
          if (entry && now() - entry.fetchedAt < maxAgeMs) return entry
        }
        const data = await fetch()
        return write(key, data)
      })()
      running.set(key, task)
      const clear = () => {
        if (running.get(key) === task) running.delete(key)
      }
      task.then(clear, clear)
      return task
    },
  }
}

/** Delete every cache file whose modification time is older than 30 days. */
export async function pruneCache(dir: string, now: number): Promise<number> {
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return 0
  }
  let removed = 0
  for (const name of names) {
    const file = join(dir, name)
    try {
      const info = await stat(file)
      if (info.isFile() && now - info.mtimeMs > PRUNE_AFTER) {
        await rm(file, { force: true })
        removed++
      }
    } catch {
      /* gone meanwhile */
    }
  }
  return removed
}
