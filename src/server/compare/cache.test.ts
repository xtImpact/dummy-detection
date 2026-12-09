import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCache, DAY, pruneCache } from './cache'

let dir: string
let clock = 1_000_000

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dd-compare-'))
  clock = 1_000_000
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('compare cache', () => {
  it('returns a fresh entry without fetching, fetches again when too old', async () => {
    const cache = createCache(dir, () => clock)
    let calls = 0
    const fetch = async () => ++calls
    expect((await cache.load('a', 1000, fetch)).data).toBe(1)
    clock += 999
    expect((await cache.load('a', 1000, fetch)).data).toBe(1)
    clock += 1
    const entry = await cache.load('a', 1000, fetch)
    expect(entry.data).toBe(2)
    expect(entry.fetchedAt).toBe(clock)
  })

  it('refresh bypasses the read', async () => {
    const cache = createCache(dir, () => clock)
    let calls = 0
    await cache.load('a', DAY, async () => ++calls)
    expect((await cache.load('a', DAY, async () => ++calls, true)).data).toBe(2)
  })

  it('joins a running load for the same key', async () => {
    const cache = createCache(dir, () => clock)
    let calls = 0
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const fetch = async () => {
      calls++
      await gate
      return 'x'
    }
    const a = cache.load('k', DAY, fetch)
    const b = cache.load('k', DAY, fetch, true)
    release()
    expect((await a).data).toBe('x')
    expect((await b).data).toBe('x')
    expect(calls).toBe(1)
  })

  it('refuses bad keys', async () => {
    const cache = createCache(dir, () => clock)
    await expect(cache.load('../x', DAY, async () => 1)).rejects.toThrow(/bad cache key/)
    await expect(cache.load('a b', DAY, async () => 1)).rejects.toThrow(/bad cache key/)
  })

  it('writes nothing when the fetch fails, and treats a damaged file as absent', async () => {
    const cache = createCache(dir, () => clock)
    await expect(cache.load('f', DAY, async () => Promise.reject(new Error('down')))).rejects.toThrow('down')
    expect(await readdir(dir).catch(() => [])).toEqual([])
    await writeFile(join(dir, 'g.json.gz'), 'not gzip')
    expect((await cache.load('g', DAY, async () => 7)).data).toBe(7)
  })

  it('prunes files older than 30 days', async () => {
    const cache = createCache(dir, () => clock)
    await cache.write('old', 1)
    await cache.write('new', 2)
    const now = Date.now()
    const old = (now - 31 * DAY) / 1000
    await utimes(join(dir, 'old.json.gz'), old, old)
    expect(await pruneCache(dir, now)).toBe(1)
    expect(await readdir(dir)).toEqual(['new.json.gz'])
    expect(await pruneCache(join(dir, 'missing'), now)).toBe(0)
  })
})
