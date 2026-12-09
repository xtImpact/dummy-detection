/**
 * Texts of the shell computed from numbers: archive line, time since, best result, dates and
 * display names (spec screens.md 1.3, 2.1, 2.6). Pure functions.
 */
import type { LogStatus, StoredLog } from '../contracts/api'
import type { Report } from '../contracts/report'

export const DAY_MS = 24 * 3_600_000

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Tue 8 Dec 2026" (UTC, as the night dates elsewhere). */
export function longNightDate(epochMs: number): string {
  const date = new Date(epochMs)
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}

/** `YYYY-MM-DD` (UTC). */
export function isoDate(epochMs: number): string {
  return new Date(epochMs).toISOString().slice(0, 10)
}

/** The log's title, else its code. */
export function displayName(log: { title?: string; code: string }): string {
  return log.title?.trim() || log.code
}

export function pullCountText(n: number): string {
  return n === 1 ? '1 pull' : `${n} pulls`
}

/** Home card result: "Kill" when any pull is a kill, else "best 68.3%", else nothing. */
export function bestResultText(log: Pick<StoredLog, 'pulls' | 'kills' | 'bestPct'>): string | null {
  if (log.pulls <= 0) return null
  if (log.kills > 0) return 'Kill'
  if (log.bestPct === null) return null
  return `best ${log.bestPct.toFixed(1)}%`
}

export interface ArchiveLine {
  text: string
  kept: boolean
}

/**
 * Left part of the archive line. Pinned or no expiry: kept. Otherwise the days left,
 * `ceil((expiry − now) / 24 h)`; one day or less reads "within a day".
 */
export function archiveLine(log: Pick<StoredLog, 'pinned' | 'expiresAt'>, now: number): ArchiveLine {
  if (log.pinned || log.expiresAt === null) return { text: 'Kept', kept: true }
  const days = Math.ceil((log.expiresAt - now) / DAY_MS)
  if (days <= 1) return { text: 'Removed within a day', kept: false }
  return { text: `Removed in ${days} days`, kept: false }
}

/**
 * Time since a moment: dash when unknown or in the future; "just now" under a minute;
 * "12 min ago"; "3 h 5 min ago" (minutes left out when 0); "2 days ago".
 */
export function timeSinceText(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '–'
  const minutes = ms / 60_000
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${Math.round(minutes)} min ago`
  if (minutes < 24 * 60) {
    let hours = Math.floor(minutes / 60)
    let rest = Math.round(minutes - hours * 60)
    if (rest === 60) {
      hours += 1
      rest = 0
    }
    return rest === 0 ? `${hours} h ago` : `${hours} h ${rest} min ago`
  }
  const days = Math.floor(minutes / (24 * 60))
  return days === 1 ? '1 day ago' : `${days} days ago`
}

/** ms since the last pull of a status, at `now`. */
export function sinceLastPullMs(status: Pick<LogStatus, 'lastPullEndedAt' | 'startedAt'>, now: number): number {
  const reference = status.lastPullEndedAt > 0 ? status.lastPullEndedAt : status.startedAt
  return reference > 0 ? now - reference : Number.NaN
}

/** "Pull 12 · kill" / "Pull 12 · 43.1%" for the live strip. */
export function lastPullText(status: Pick<LogStatus, 'lastPull'>): string {
  const last = status.lastPull
  if (!last) return 'No pull yet'
  if (last.kill) return `Pull ${last.n} · kill`
  return Number.isFinite(last.bossPct) ? `Pull ${last.n} · ${last.bossPct.toFixed(1)}%` : `Pull ${last.n}`
}

/** Sum of the pull counts of reports. */
export function totalPulls(reports: readonly Report[]): number {
  return reports.reduce((sum, report) => sum + report.pulls.length, 0)
}
