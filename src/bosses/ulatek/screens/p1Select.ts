/**
 * Pure helpers shared by the P1 and Shattering panels: records in scope across the open
 * reports, players by name across nights, round buckets, percentages. No React.
 */
import type { Moment, Player, Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { recordsInScope } from '../../../app/scope'

/** A record with the report it came from. */
export interface Item<R> {
  report: Report
  record: R
}

/**
 * The records in scope of every open report, in the default order (screens 1.2): newest night
 * first (the order of `reports`), then pull, then `t`. `keepOrder` keeps the engine's order
 * inside a report instead (carrier records are ordered by round first).
 */
export function itemsInScope<R extends Moment>(
  reports: readonly Report[],
  scope: Scope,
  pick: (report: Report) => readonly R[] | undefined,
  keepOrder = false,
): Item<R>[] {
  const items: Item<R>[] = []
  for (const report of reports) {
    const records = recordsInScope(report, pick(report), scope)
    if (!keepOrder) records.sort((a, b) => a.pull - b.pull || a.t - b.t)
    for (const record of records) items.push({ report, record })
  }
  return items
}

export function playerIn(report: Report, id: number | null | undefined): Player | undefined {
  return id === null || id === undefined ? undefined : report.roster.find((p) => p.id === id)
}

/** Players are matched across nights by name (rulings ulatek-p1 6). */
export function nameIn(report: Report, id: number | null | undefined): string {
  return playerIn(report, id)?.name ?? '?'
}

export function classIn(report: Report, id: number | null | undefined): string {
  return playerIn(report, id)?.class ?? ''
}

export const compareNames = (a: string, b: string) => a.localeCompare(b)

/** `round(part / whole × 100)`; `whenEmpty` when the whole is 0. */
export function intPercent(part: number, whole: number, whenEmpty = 0): number {
  return whole > 0 ? Math.round((part / whole) * 100) : whenEmpty
}

/** `round(part / whole × 1000) / 10`; 0 when the whole is 0. */
export function oneDecimalPercent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0
}

/** ms → seconds with one decimal, as `round(ms / 100) / 10`. */
export const tenths = (ms: number) => Math.round(ms / 100) / 10

/** The three P1 egg rounds by `t` (screens 4.1 side card). */
export const EGG_ROUNDS = [
  { label: 'Round 1', from: 0, to: 75_000 },
  { label: 'Round 2', from: 75_000, to: 140_000 },
  { label: 'Round 3+', from: 140_000, to: Infinity },
] as const

export interface RoundBucket {
  label: string
  count: number
  /** integer percent of all */
  percent: number
}

/** Index into EGG_ROUNDS of a time in the pull, ms. */
export function roundOf(t: number): number {
  const index = EGG_ROUNDS.findIndex((round) => t >= round.from && t < round.to)
  return index < 0 ? 0 : index
}

export function roundBuckets(ts: readonly number[]): RoundBucket[] {
  return EGG_ROUNDS.map((round) => {
    const count = ts.filter((t) => t >= round.from && t < round.to).length
    return { label: round.label, count, percent: intPercent(count, ts.length) }
  })
}

/** The death limit as words for muted lines. */
export function deathLimitText(scope: Scope): string {
  if (scope.maxDeaths === null) return 'no death limit'
  return `up to ${scope.maxDeaths} ${scope.maxDeaths === 1 ? 'death' : 'deaths'}`
}

/** A stable key for a record of one report (drill-down rows, list keys). */
export function itemKey(item: Item<Moment>, index: number): string {
  return `${item.report.log.code}:${item.record.pull}:${item.record.t}:${index}`
}

/** Class of a player name in the open reports ('' when unknown). */
export function classOfName(reports: readonly Report[], name: string): string {
  for (const report of reports) {
    const player = report.roster.find((p) => p.name === name)
    if (player) return player.class
  }
  return ''
}

/** Short duration (screens 1.3): below 60 s seconds with one decimal, else `2m 05s`. */
export function shortDuration(ms: number): string {
  if (ms < 60_000) return `${(Math.round(ms / 100) / 10).toFixed(1)} s`
  let minutes = Math.floor(ms / 60_000)
  let seconds = Math.round((ms - minutes * 60_000) / 1000)
  if (seconds === 60) {
    minutes += 1
    seconds = 0
  }
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`
}
