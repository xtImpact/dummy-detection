/**
 * Selectors of the Heart panel (spec screens.md 3.3) and the Heart dmg pull column
 * (screens 3.1 column 6, rulings ulatek-rest 1, screens 7). Pure.
 */
import { inScope, recordsInScope } from '../../../app/scope'
import type { PullSummary, Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { mechanicOf } from '../../mechanicOf'
import { compareNames, playerKey, type PlayerRef } from '../../../panels'
import type { Tone } from '../../../ui'
import { heart, type HeartPlayer, type HeartWindow } from '../engine/heart'

/** A death is shown as a share of at least this long a window. */
export const MIN_SHARE_WINDOW_MS = 20_000

export interface WindowInScope {
  report: Report
  window: HeartWindow
}

/** Windows in scope (tested at the window start) and of the chosen phase, default order. */
export function selectHeartWindows(reports: readonly Report[], scope: Scope): WindowInScope[] {
  return reports.flatMap((report) =>
    recordsInScope(report, mechanicOf(report, heart)?.windows, scope)
      .filter((window) => scope.phase === null || window.phase === scope.phase)
      .map((window) => ({ report, window })),
  )
}

export interface HeartEntry {
  report: Report
  window: HeartWindow
  row: HeartPlayer
  key: string
  /** died in the window without damage, debris hit or switch: listed, but counted as absent */
  diedBeforeDoingAnything: boolean
  /** the window had a first switcher, this player was alive at the start and never switched */
  noDirectCast: boolean
}

export function entryOf(report: Report, window: HeartWindow, row: HeartPlayer): HeartEntry {
  const diedBeforeDoingAnything =
    row.diedAfterMs !== null && row.effective + row.other + row.debrisHits === 0 && row.switch === null
  const noDirectCast =
    window.firstSwitch !== null && !diedBeforeDoingAnything && row.switch === null && !row.deadAtStart
  return { report, window, row, key: playerKey(report, row.player), diedBeforeDoingAnything, noDirectCast }
}

/** Every player row of the windows, window order then stored order. */
export function heartEntries(windows: readonly WindowInScope[]): HeartEntry[] {
  return windows.flatMap(({ report, window }) => window.players.map((row) => entryOf(report, window, row)))
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

export interface HeartTiles {
  windows: number
  debrisHits: number
  heart: number
  boss: number
  effective: number
  other: number
  /** round(effective / windows); null without windows */
  averageEffective: number | null
  /** one decimal; null when effective is 0 */
  heartShare: number | null
  /** average of all switch delays (rounded ms); null without any */
  averageDelayMs: number | null
  noDirectCast: number
  /** any switch at all (otherwise there is no cast data) */
  hasSwitches: boolean
}

export function heartTiles(windows: readonly WindowInScope[], entries: readonly HeartEntry[]): HeartTiles {
  const totals = windows.map(({ window }) => window.totals)
  const effective = sum(totals.map((t) => t.effective))
  const heartTotal = sum(totals.map((t) => t.heart))
  const delays = entries.flatMap((entry) => (entry.row.switch ? [entry.row.switch.delayMs] : []))
  return {
    windows: windows.length,
    debrisHits: sum(totals.map((t) => t.debrisHits)),
    heart: heartTotal,
    boss: sum(totals.map((t) => t.boss)),
    effective,
    other: sum(totals.map((t) => t.other)),
    averageEffective: windows.length > 0 ? Math.round(effective / windows.length) : null,
    heartShare: effective > 0 ? Math.round((heartTotal / effective) * 1000) / 10 : null,
    averageDelayMs: delays.length > 0 ? Math.round(sum(delays) / delays.length) : null,
    noDirectCast: entries.filter((entry) => entry.noDirectCast).length,
    hasSwitches: delays.length > 0,
  }
}

/** Tone of an average delay: the tile uses 1200 ms as the good limit, rows and pills 1000 ms. */
export function delayTone(ms: number | null, goodMax: number): Tone {
  if (ms === null) return 'neutral'
  if (ms <= goodMax) return 'good'
  if (ms <= 2500) return 'warn'
  return 'bad'
}

export function heartShareTone(share: number): Tone {
  if (share >= 75) return 'good'
  if (share >= 55) return 'warn'
  return 'bad'
}

/** `0.0 s`, else `+X.XX s`. */
export function formatDelay(ms: number): string {
  return ms === 0 ? '0.0 s' : `+${(ms / 1000).toFixed(2)} s`
}

export interface HeartRankRow extends PlayerRef {
  /** entries that are not "died before doing anything" */
  windows: number
  averageDelayMs: number | null
  maxDelayMs: number | null
  /** delays of exactly 0 */
  firsts: number
  noDirectCast: number
  heart: number
  rawHeart: number
  boss: number
  total: number
  /** round(total / windows); 0 without windows */
  averagePerWindow: number
  /** one decimal; 0 when total is 0 */
  heartShare: number
  debrisHits: number
  other: number
  /** window order */
  entries: HeartEntry[]
}

/** One row per player: total desc, then name. */
export function heartRanking(entries: readonly HeartEntry[]): HeartRankRow[] {
  const groups = new Map<string, HeartEntry[]>()
  for (const entry of entries) {
    const list = groups.get(entry.key)
    if (list) list.push(entry)
    else groups.set(entry.key, [entry])
  }
  const rows: HeartRankRow[] = []
  for (const [key, list] of groups) {
    const delays = list.flatMap((entry) => (entry.row.switch ? [entry.row.switch.delayMs] : []))
    const windows = list.filter((entry) => !entry.diedBeforeDoingAnything).length
    const heartSum = sum(list.map((entry) => entry.row.heart))
    const total = sum(list.map((entry) => entry.row.effective))
    rows.push({
      key,
      report: list[0].report,
      player: list[0].row.player,
      windows,
      averageDelayMs: delays.length > 0 ? Math.round(sum(delays) / delays.length) : null,
      maxDelayMs: delays.length > 0 ? Math.max(...delays) : null,
      firsts: delays.filter((delay) => delay === 0).length,
      noDirectCast: list.filter((entry) => entry.noDirectCast).length,
      heart: heartSum,
      rawHeart: heartSum / 2,
      boss: sum(list.map((entry) => entry.row.boss)),
      total,
      averagePerWindow: windows > 0 ? Math.round(total / windows) : 0,
      heartShare: total > 0 ? Math.round((heartSum / total) * 1000) / 10 : 0,
      debrisHits: sum(list.map((entry) => entry.row.debrisHits)),
      other: sum(list.map((entry) => entry.row.other)),
      entries: list,
    })
  }
  return rows.sort((a, b) => b.total - a.total || compareNames(a.key, b.key))
}

/** Heart share of one window's totals, one decimal; 0 when effective is 0. */
export function windowHeartShare(window: HeartWindow): number {
  return window.totals.effective > 0 ? Math.round((window.totals.heart / window.totals.effective) * 1000) / 10 : 0
}

/** Share of the window a death happened at: round(died after / max(duration, 20 s) × 100). */
export function deathSharePct(diedAfterMs: number, durationMs: number): number {
  return Math.round((diedAfterMs / Math.max(durationMs, MIN_SHARE_WINDOW_MS)) * 100)
}

/**
 * Heart dmg of a pull: the amplified heart damage of its windows in scope, tested at the
 * window start; null when no window passes. The phase filter does not apply.
 */
export function heartDamageOfPull(report: Report, pull: PullSummary, scope: Scope): number | null {
  const windows = (mechanicOf(report, heart)?.windows ?? []).filter(
    (window) => window.pull === pull.n && inScope(window, pull, scope),
  )
  return windows.length > 0 ? sum(windows.map((window) => window.totals.heart)) : null
}
