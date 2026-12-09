/**
 * Stored logs under `<data>/logs/<code>/` (spec wcl.md 6.1-6.2, architecture 3):
 * `meta.json`, `report.json` and `wcl/` with the gzipped answers.
 */
import { access, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { StoredLog } from '../../contracts/api'
import type { Report } from '../../contracts/report'
import { readJson, removeFolder, writeAtomic } from './files'

export const EXPIRY_MS = 30 * 24 * 3_600_000

export interface LogMeta {
  code: string
  bossId: string
  pinned: boolean
  /** epoch ms; null when never opened */
  lastOpenedAt: number | null
  /** engine fingerprint of the stored report; null when unknown */
  engine: string | null
  summary: {
    title: string
    startedAt: number
    lastPullEndedAt: number
    pulls: number
    kills: number
    bestPct: number | null
    analyzedAt: string
  }
}

/** Expiry time: last opened + 30 days; null when pinned or never opened. */
export function expiresAt(meta: Pick<LogMeta, 'pinned' | 'lastOpenedAt'>): number | null {
  if (meta.pinned || meta.lastOpenedAt === null) return null
  return meta.lastOpenedAt + EXPIRY_MS
}

/** Expired when now is strictly after the expiry time. */
export function isExpired(meta: Pick<LogMeta, 'pinned' | 'lastOpenedAt'>, now: number): boolean {
  const expiry = expiresAt(meta)
  return expiry !== null && now > expiry
}

export function summaryOf(report: Report): LogMeta['summary'] {
  const pcts = report.pulls.map((pull) => pull.bossPct)
  return {
    title: report.log.title,
    startedAt: report.log.startedAt,
    lastPullEndedAt: report.log.lastPullEndedAt,
    pulls: report.pulls.length,
    kills: report.pulls.filter((pull) => pull.kill).length,
    bestPct: pcts.length > 0 ? Math.min(...pcts) : null,
    analyzedAt: report.log.analyzedAt,
  }
}

export function storedLogOf(meta: LogMeta, fingerprint: (bossId: string) => string): StoredLog {
  return {
    code: meta.code,
    title: meta.summary.title,
    bossId: meta.bossId,
    startedAt: meta.summary.startedAt,
    lastPullEndedAt: meta.summary.lastPullEndedAt,
    pulls: meta.summary.pulls,
    kills: meta.summary.kills,
    bestPct: meta.summary.bestPct,
    analyzedAt: meta.summary.analyzedAt,
    pinned: meta.pinned,
    lastOpenedAt: meta.lastOpenedAt,
    expiresAt: expiresAt(meta),
    outdated: !meta.engine || meta.engine !== fingerprint(meta.bossId),
  }
}

export class LogStore {
  readonly root: string

  constructor(dataDir: string) {
    this.root = join(dataDir, 'logs')
  }

  dir(code: string) {
    return join(this.root, code)
  }
  metaFile(code: string) {
    return join(this.dir(code), 'meta.json')
  }
  reportFile(code: string) {
    return join(this.dir(code), 'report.json')
  }
  answersDir(code: string) {
    return join(this.dir(code), 'wcl')
  }

  readMeta(code: string): Promise<LogMeta | undefined> {
    return readJson<LogMeta>(this.metaFile(code))
  }

  readReport(code: string): Promise<Report | undefined> {
    return readJson<Report>(this.reportFile(code))
  }

  async hasReport(code: string): Promise<boolean> {
    try {
      await access(this.reportFile(code))
      return true
    } catch {
      return false
    }
  }

  writeMeta(meta: LogMeta): Promise<void> {
    return writeAtomic(this.metaFile(meta.code), JSON.stringify(meta, null, 1))
  }

  /** Saves a newly analysed report: last opened = now, the previous pinned flag kept. */
  async saveReport(report: Report, bossId: string, now: number): Promise<LogMeta> {
    const code = report.log.code
    const previous = await this.readMeta(code)
    const meta: LogMeta = {
      code,
      bossId,
      pinned: previous?.pinned ?? false,
      lastOpenedAt: now,
      engine: report.engine ?? null,
      summary: summaryOf(report),
    }
    await writeAtomic(this.reportFile(code), JSON.stringify(report))
    await this.writeMeta(meta)
    return meta
  }

  async remove(code: string): Promise<void> {
    await removeFolder(this.dir(code))
  }

  /** Every stored log with a readable meta file. */
  async all(): Promise<LogMeta[]> {
    let names: string[]
    try {
      names = await readdir(this.root)
    } catch {
      return []
    }
    const metas = await Promise.all(names.map((name) => this.readMeta(name)))
    return metas.filter((meta): meta is LogMeta => !!meta && typeof meta.code === 'string')
  }

  /** Deletes expired logs; returns the rest, newest report start first. */
  async prune(now: number): Promise<LogMeta[]> {
    const kept: LogMeta[] = []
    for (const meta of await this.all()) {
      if (isExpired(meta, now)) await this.remove(meta.code).catch((error) => console.warn(`could not delete expired log ${meta.code}:`, error))
      else kept.push(meta)
    }
    return kept.sort((a, b) => b.summary.startedAt - a.summary.startedAt)
  }
}
