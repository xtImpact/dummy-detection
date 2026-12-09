/**
 * Small helpers shared by the generic Overview panels. Pure.
 */
import type { Moment, Report } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { playerOf } from '../app/pieces'
import { phaseOfMoment, recordsInScope } from '../app/scope'

/** A record together with the report (night) it came from. */
export interface InReport<R> {
  report: Report
  record: R
}

/**
 * Records of every shown report that are in scope and, with a phase chosen, whose moment lies
 * in that phase. Order: report order (newest night first), then the report's own order.
 */
export function scopedRecords<R extends Moment>(
  reports: readonly Report[],
  pick: (report: Report) => readonly R[] | undefined,
  scope: Scope,
): InReport<R>[] {
  const out: InReport<R>[] = []
  for (const report of reports) {
    for (const record of recordsInScope(report, pick(report), scope)) {
      if (scope.phase !== null && phaseOfMoment(report, record) !== scope.phase) continue
      out.push({ report, record })
    }
  }
  return out
}

/** Integer percent; 0 when the whole is 0. */
export function intPct(part: number, whole: number): number {
  return whole === 0 ? 0 : Math.round((part / whole) * 100)
}

/** Rounded mean; null without values. */
export function average(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

/** Middle value; for an even count the rounded mean of the two middle ones; null when empty. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

/** Seconds with two decimals ("1.25 s"); a dash for none. */
export function formatSeconds(ms: number | null | undefined): string {
  return ms === null || ms === undefined || !Number.isFinite(ms) ? '–' : `${(ms / 1000).toFixed(2)} s`
}

/** "3×" for counts above 0, "0" otherwise (the caller dims it). */
export function countText(n: number): string {
  return n > 0 ? `${n}×` : '0'
}

/**
 * Who a player is across nights: their name (players have other ids in another log).
 * Name and class of the first record seen are shown.
 */
export function playerKey(report: Report, id: number): { key: string; name: string; playerClass: string } {
  const player = playerOf(report, id)
  const name = player?.name ?? `#${id}`
  return { key: player ? `name:${player.name}` : `id:${report.log.code}:${id}`, name, playerClass: player?.class ?? '' }
}

/** Locale-aware name order (spec screens.md 1.2). */
export function byName(a: string, b: string): number {
  return a.localeCompare(b)
}
