import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Report } from '../../contracts/report'
import { writeAtomic } from './files'
import { EXPIRY_MS, expiresAt, isExpired, LogStore, storedLogOf, summaryOf } from './store'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dd-store-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const report = (code: string, startedAt: number, pcts: number[], engine = 'fp1') =>
  ({
    schema: 1,
    engine,
    log: { code, title: `Log ${code}`, startedAt, lastPullEndedAt: startedAt + 5000, analyzedAt: '2026-12-09T20:00:00.000Z' },
    pulls: pcts.map((bossPct, i) => ({ n: i + 1, bossPct, kill: bossPct === 0 })),
  }) as unknown as Report

describe('expiry (spec wcl.md 6.2)', () => {
  it('is last opened + 30 days, none when pinned or never opened', () => {
    expect(EXPIRY_MS).toBe(30 * 24 * 3_600_000)
    expect(expiresAt({ pinned: false, lastOpenedAt: 1000 })).toBe(1000 + EXPIRY_MS)
    expect(expiresAt({ pinned: true, lastOpenedAt: 1000 })).toBeNull()
    expect(expiresAt({ pinned: false, lastOpenedAt: null })).toBeNull()
  })

  it('expires strictly after the expiry time', () => {
    const meta = { pinned: false, lastOpenedAt: 1000 }
    expect(isExpired(meta, 1000 + EXPIRY_MS)).toBe(false)
    expect(isExpired(meta, 1001 + EXPIRY_MS)).toBe(true)
    expect(isExpired({ pinned: true, lastOpenedAt: 1000 }, 1e15)).toBe(false)
  })
})

describe('summary and list entry', () => {
  it('counts pulls and kills, best = lowest end %', () => {
    expect(summaryOf(report('AbCdEfGhIjKl', 5, [40.5, 0, 12]))).toMatchObject({ pulls: 3, kills: 1, bestPct: 0 })
    expect(summaryOf(report('AbCdEfGhIjKl', 5, [])).bestPct).toBeNull()
  })

  it('outdated when the fingerprint differs or is missing', async () => {
    const store = new LogStore(dir)
    const meta = await store.saveReport(report('AbCdEfGhIjKl', 5, [50]), 'ulatek', 1000)
    expect(storedLogOf(meta, () => 'fp1').outdated).toBe(false)
    expect(storedLogOf(meta, () => 'fp2').outdated).toBe(true)
    expect(storedLogOf({ ...meta, engine: null }, () => 'fp1').outdated).toBe(true)
    expect(storedLogOf(meta, () => 'fp1')).toMatchObject({ pinned: false, lastOpenedAt: 1000, expiresAt: 1000 + EXPIRY_MS })
  })

  it('saving keeps the pinned flag and sets last opened', async () => {
    const store = new LogStore(dir)
    const first = await store.saveReport(report('AbCdEfGhIjKl', 5, [50]), 'ulatek', 1000)
    await store.writeMeta({ ...first, pinned: true })
    const second = await store.saveReport(report('AbCdEfGhIjKl', 5, [40]), 'ulatek', 2000)
    expect(second).toMatchObject({ pinned: true, lastOpenedAt: 2000 })
  })

  it('prune deletes expired logs and sorts the rest newest first', async () => {
    const store = new LogStore(dir)
    await store.saveReport(report('OldOldOldOld', 100, [50]), 'ulatek', 0)
    await store.saveReport(report('NewNewNewNew', 300, [50]), 'ulatek', EXPIRY_MS)
    await store.saveReport(report('MidMidMidMid', 200, [50]), 'ulatek', EXPIRY_MS)
    const kept = await store.prune(EXPIRY_MS + 1)
    expect(kept.map((m) => m.code)).toEqual(['NewNewNewNew', 'MidMidMidMid'])
    expect(await readdir(store.root)).not.toContain('OldOldOldOld')
  })
})

describe('temp-file writes', () => {
  it('writes through <file>.tmp and replaces the target', async () => {
    const file = join(dir, 'a', 'b.json')
    await writeAtomic(file, 'one')
    await writeFile(`${file}.tmp`, 'left over from a crash')
    await writeAtomic(file, 'two')
    expect(await readFile(file, 'utf8')).toBe('two')
    expect(await readdir(join(dir, 'a'))).toEqual(['b.json'])
  })
})
