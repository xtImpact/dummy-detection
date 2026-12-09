/**
 * The cheap live check (spec wcl.md 5.1, 5.2). Never stored, never answered from the store.
 */
import type { LogStatus } from '../contracts/api'
import type { WclClient } from './client'
import { sortFights } from './info'
import { notFoundError } from './report'
import { endBossPct, numberOrNull } from './round'

/** A log is live up to this many minutes after its last pull ended. */
export const LIVE_MINUTES = 45
export const NO_REFERENCE_MINUTES = 9999

const utcDate = (epochMs: number) => new Date(epochMs).toISOString().slice(0, 10)
const berlinFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const berlinDate = (epochMs: number) => berlinFormat.format(new Date(epochMs))

/** ISO, whole seconds, UTC: `2026-12-09T20:15:03Z`. */
export function isoSeconds(epochMs: number): string {
  return new Date(Math.floor(epochMs / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** Minutes since the reference, and whether that counts as live (spec wcl.md 5.2). */
export function liveness(reference: number, now: number): { live: boolean; minutesSince: number } {
  if (!(reference > 0)) return { live: false, minutesSince: NO_REFERENCE_MINUTES }
  const minutesSince = Math.floor((Math.max(0, now - reference) / 60_000) * 10 + 0.5) / 10
  const sameDay = utcDate(reference) === utcDate(now) || berlinDate(reference) === berlinDate(now)
  return { live: sameDay && minutesSince <= LIVE_MINUTES, minutesSince }
}

export const statusQuery = (code: string, encounterId: number) =>
  `query { reportData { report(code: ${JSON.stringify(code)}) { title startTime endTime ` +
  `fights(encounterID: ${encounterId}, difficulty: 5) { id startTime endTime fightPercentage bossPercentage kill } } } }`

interface RawStatus {
  title?: unknown
  startTime?: unknown
  endTime?: unknown
  fights?: unknown
}

export async function fetchStatus(client: WclClient, code: string, encounterId: number, now: number): Promise<LogStatus> {
  const data = await client.graphql<{ reportData?: { report?: RawStatus | null } }>(statusQuery(code, encounterId))
  const report = data?.reportData?.report
  if (!report) throw notFoundError(code)
  return statusOf(code, report, now)
}

/** The status of a report answer (exported for tests). */
export function statusOf(code: string, report: RawStatus, now: number): LogStatus {
  const startedAt = numberOrNull(report.startTime) ?? 0
  const endedAt = numberOrNull(report.endTime)
  const fights = sortFights(
    (Array.isArray(report.fights) ? (report.fights as Record<string, unknown>[]) : [])
      .map((raw) => ({
        id: numberOrNull(raw?.id),
        startTime: numberOrNull(raw?.startTime),
        endTime: numberOrNull(raw?.endTime),
        bossPercentage: numberOrNull(raw?.bossPercentage),
        fightPercentage: numberOrNull(raw?.fightPercentage),
        kill: raw?.kill === true,
      }))
      .filter((f): f is typeof f & { id: number; startTime: number; endTime: number } =>
        f.id !== null && f.startTime !== null && f.endTime !== null,
      ),
  )
  const last = fights.at(-1) ?? null
  const lastPullEndedAt = startedAt > 0 && last ? startedAt + last.endTime : (endedAt ?? startedAt)
  const reference = lastPullEndedAt > 0 ? lastPullEndedAt : startedAt
  return {
    code,
    title: (typeof report.title === 'string' && report.title) || code,
    startedAt,
    pulls: fights.length,
    lastPull: last ? { fightId: last.id, n: fights.length, bossPct: endBossPct(last), kill: last.kill } : null,
    lastPullEndedAt,
    version: `${fights.length}:${last?.id ?? ''}:${last?.endTime ?? ''}`,
    checkedAt: isoSeconds(now),
    ...liveness(reference, now),
  }
}
