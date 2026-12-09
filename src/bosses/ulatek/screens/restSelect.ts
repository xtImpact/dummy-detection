/**
 * Selectors of the P2 and P3 panels and summary strips (spec screens.md 5, 7). Pure.
 */
import type { Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import type { InterruptRecord } from '../../../engine/kit'
import { mechanicOf } from '../../mechanicOf'
import {
  compareNames,
  countRecords,
  flatten,
  nightsInScope,
  playerKey,
  type FromNight,
  type NightRecords,
  type PlayerGroup,
  type PlayerRef,
} from '../../../panels'
import { blightVein, type BlightOverlap } from '../engine/blightVein'
import { echoInterrupts } from '../engine/echoInterrupts'
import { maliceInterrupts } from '../engine/maliceInterrupts'
import { p2Avoidable } from '../engine/p2Avoidable'
import { p3Avoidable } from '../engine/p3Avoidable'
import { p3Burn } from '../engine/p3Burn'
import { wardens } from '../engine/wardens'

// ---------------------------------------------------------------- P2 groups (5.1)

/**
 * The two Warden groups of the newest shown night whose groups have any player; null when
 * no night has them (one table for everyone). Other nights' players match by name.
 */
export function selectP2Groups(reports: readonly Report[]): PlayerGroup[] | null {
  for (const report of reports) {
    const groups = mechanicOf(report, wardens)?.groups ?? []
    if (!groups.some((group) => group.members.length > 0)) continue
    return groups.map((group, index) => ({
      key: `p2-${group.key}`,
      label: `Group ${index + 1}`,
      tank: group.tank !== null ? { key: playerKey(report, group.tank), report, player: group.tank } : null,
      members: new Set(group.members.map((id) => playerKey(report, id))),
    }))
  }
  return null
}

// ---------------------------------------------------------------- records in scope

export const maliceInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, maliceInterrupts), scope)
export const echoesInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, echoInterrupts), scope)
export const p2AvoidableInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, p2Avoidable), scope)
export const p3AvoidableInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, p3Avoidable), scope)
export const blightInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, blightVein), scope)
export const wardenPullsInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, wardens)?.pulls, scope)
export const burnInScope = (reports: readonly Report[], scope: Scope) =>
  nightsInScope(reports, (report) => mechanicOf(report, p3Burn), scope)

/** Kicks and casts that went off. */
export function kickCounts(nights: readonly NightRecords<InterruptRecord>[]): { kicks: number; wentOff: number } {
  const all = flatten(nights)
  return {
    kicks: all.filter(({ record }) => record.kind === 'kick').length,
    wentOff: all.filter(({ record }) => record.kind === 'wentOff').length,
  }
}

/**
 * Casts that went off in the pull selection (and called-wipe rule) that only the death limit
 * leaves out (spec screens.md 8.1).
 */
export function wentOffBeyondLimit(
  pick: (reports: readonly Report[], scope: Scope) => NightRecords<InterruptRecord>[],
  reports: readonly Report[],
  scope: Scope,
): number {
  const limited = kickCounts(pick(reports, scope)).wentOff
  const unlimited = kickCounts(pick(reports, { ...scope, maxDeaths: null })).wentOff
  return Math.max(0, unlimited - limited)
}

// ---------------------------------------------------------------- summary strips (5.1, 7.1)

export interface P2Strip {
  overlaps: number
  maliceKicks: number
  maliceWentOff: number
  avoidableHits: number
  wardenPulls: number
}

export function p2Strip(reports: readonly Report[], scope: Scope): P2Strip {
  const malice = kickCounts(maliceInScope(reports, scope))
  return {
    overlaps: countRecords(blightInScope(reports, scope)),
    maliceKicks: malice.kicks,
    maliceWentOff: malice.wentOff,
    avoidableHits: countRecords(p2AvoidableInScope(reports, scope)),
    wardenPulls: countRecords(wardenPullsInScope(reports, scope)),
  }
}

export interface P3Strip {
  burnPulls: number
  echoKicks: number
  echoWentOff: number
  avoidableHits: number
  bossDamage: number
}

export function p3Strip(reports: readonly Report[], scope: Scope): P3Strip {
  const echoes = kickCounts(echoesInScope(reports, scope))
  const burn = burnInScope(reports, scope)
  return {
    burnPulls: countRecords(burn),
    echoKicks: echoes.kicks,
    echoWentOff: echoes.wentOff,
    avoidableHits: countRecords(p3AvoidableInScope(reports, scope)),
    bossDamage: flatten(burn).reduce((sum, { record }) => sum + record.total, 0),
  }
}

// ---------------------------------------------------------------- Blight Vein (5.2)

/** A record without a gap counts as this long when looking for the shortest. */
export const NO_GAP_MS = 9999

export interface BlightRow extends PlayerRef {
  overlaps: number
  /** overlaps do no damage and are never lethal; kept for the shared sort */
  damage: number
  lethal: number
  shortestGapMs: number
  /** stored order */
  records: FromNight<BlightOverlap>[]
}

/** One row per player who broke a fang too early: count desc, damage desc, name. */
export function blightRows(nights: readonly NightRecords<BlightOverlap>[]): BlightRow[] {
  const rows = new Map<string, BlightRow>()
  for (const item of flatten(nights)) {
    const key = playerKey(item.report, item.record.player)
    let row = rows.get(key)
    if (!row) {
      row = { key, report: item.report, player: item.record.player, overlaps: 0, damage: 0, lethal: 0, shortestGapMs: NO_GAP_MS, records: [] }
      rows.set(key, row)
    }
    row.overlaps += 1
    row.shortestGapMs = Math.min(row.shortestGapMs, Number.isFinite(item.record.gapMs) ? item.record.gapMs : NO_GAP_MS)
    row.records.push(item)
  }
  return [...rows.values()].sort(
    (a, b) => b.overlaps - a.overlaps || b.damage - a.damage || compareNames(a.key, b.key),
  )
}
