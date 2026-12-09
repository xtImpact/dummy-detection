/**
 * Egg Fails panel, pure part (screens 4.1): fails, collision incidents, the player table, the
 * round buckets, and the carrier-uptime view with its tolerance maths.
 */
import type { PullSummary, Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { inScope } from '../../../app/scope'
import { mechanicOf } from '../../mechanicOf'
import { eggCarriers, type CarryRecord, type EggFail } from '../engine/eggCarriers'
import {
  classIn,
  compareNames,
  itemsInScope,
  nameIn,
  oneDecimalPercent,
  roundBuckets,
  tenths,
  type Item,
  type RoundBucket,
} from './p1Select'

// ---------------------------------------------------------------- regulars across nights

/** The union of the shown nights' regular carriers, by name, in order of first appearance. */
export function selectRegulars(reports: readonly Report[]): string[] {
  const names: string[] = []
  for (const report of reports) {
    for (const id of mechanicOf(report, eggCarriers)?.regulars ?? []) {
      const name = nameIn(report, id)
      if (!names.includes(name)) names.push(name)
    }
  }
  return names
}

// ---------------------------------------------------------------- fails view

export type FailFilter = 'all' | 'wave' | 'collision'

export interface Participant {
  name: string
  playerClass: string
  regular: boolean
  /** non-regulars: every regular was alive at pickup; null when unknown */
  allRegularsAlive: boolean | null
  deadRegulars: string[]
  lethal: boolean
}

export interface CollisionIncident {
  /** the first record: its moment and links */
  first: Item<EggFail>
  records: Item<EggFail>[]
  deathsBefore: number
  gapMs: number
  lethal: boolean
  participants: Participant[]
}

export interface FailPlayerRow {
  name: string
  playerClass: string
  regular: boolean
  /** non-regular items with all regulars alive / with a regular dead */
  whileAllAlive: number
  asBackup: number
  items: Item<EggFail>[]
  wave: number
  collision: number
  averageDamage: number
  lethal: number
}

export interface EggFailsView {
  regulars: string[]
  waves: Item<EggFail>[]
  collisions: Item<EggFail>[]
  splashes: Item<EggFail>[]
  incidents: CollisionIncident[]
  /** wave + collision records */
  fails: number
  items: Item<EggFail>[]
  lethalItems: number
  rows: FailPlayerRow[]
  waveRounds: RoundBucket[]
  collisionRounds: RoundBucket[]
}

/** A fail counts as by a regular when its flag says so, or when no night knows any regular. */
export function isByRegular(fail: EggFail, regulars: readonly string[]): boolean {
  return regulars.length === 0 || fail.regular
}

/** Collision records of one pull grouped into incidents: chained within 300 ms (screens 4.1). */
export function collisionIncidents(collisions: readonly Item<EggFail>[], regulars: readonly string[]): CollisionIncident[] {
  const groups = new Map<string, Item<EggFail>[]>()
  for (const item of collisions) {
    const key = `${item.report.log.code}:${item.record.pull}`
    let list = groups.get(key)
    if (!list) groups.set(key, (list = []))
    list.push(item)
  }
  const incidents: CollisionIncident[] = []
  for (const list of groups.values()) {
    const sorted = [...list].sort(
      (a, b) => a.record.t - b.record.t || compareNames(nameIn(a.report, a.record.player), nameIn(b.report, b.record.player)),
    )
    let current: Item<EggFail>[] = []
    const flush = () => {
      if (current.length > 0) incidents.push(incidentOf(current, regulars))
      current = []
    }
    for (const item of sorted) {
      const previous = current[current.length - 1]
      if (previous && item.record.t - previous.record.t > 300) flush()
      current.push(item)
    }
    flush()
  }
  // default order: night (input order), pull, t
  const nightOrder = new Map<string, number>()
  collisions.forEach((item, i) => {
    if (!nightOrder.has(item.report.log.code)) nightOrder.set(item.report.log.code, i)
  })
  return incidents.sort(
    (a, b) =>
      nightOrder.get(a.first.report.log.code)! - nightOrder.get(b.first.report.log.code)! ||
      a.first.record.pull - b.first.record.pull ||
      a.first.record.t - b.first.record.t,
  )
}

function incidentOf(records: Item<EggFail>[], regulars: readonly string[]): CollisionIncident {
  const first = records[0]
  const last = records[records.length - 1]
  const report = first.report
  const byName = new Map<string, Participant>()
  for (const { record } of records) {
    const name = nameIn(report, record.player)
    const known = byName.get(name)
    if (known) {
      known.lethal ||= record.lethal
      continue
    }
    byName.set(name, {
      name,
      playerClass: classIn(report, record.player),
      regular: isByRegular(record, regulars),
      allRegularsAlive: record.regular ? null : record.allRegularsAlive,
      deadRegulars: record.deadRegulars.map((id) => nameIn(report, id)),
      lethal: record.lethal,
    })
  }
  for (const { record } of records) {
    for (const partner of record.partners) {
      const name = nameIn(report, partner)
      if (byName.has(name)) continue
      byName.set(name, {
        name,
        playerClass: classIn(report, partner),
        regular: regulars.length === 0 || regulars.includes(name),
        allRegularsAlive: null,
        deadRegulars: [],
        lethal: false,
      })
    }
  }
  return {
    first,
    records,
    deathsBefore: Math.min(...records.map((r) => r.record.deathsBefore)),
    gapMs: Math.max(first.record.collisionGapMs ?? 0, last.record.t - first.record.t),
    lethal: records.some((r) => r.record.lethal),
    participants: [...byName.values()].sort((a, b) => compareNames(a.name, b.name)),
  }
}

export function selectEggFails(reports: readonly Report[], scope: Scope, filter: FailFilter): EggFailsView {
  const regulars = selectRegulars(reports)
  const all = itemsInScope(reports, scope, (report) => mechanicOf(report, eggCarriers)?.fails)
  const waves = all.filter((i) => i.record.kind === 'wave')
  const collisions = all.filter((i) => i.record.kind === 'collision')
  const splashes = all.filter((i) => i.record.kind === 'bump')
  const incidents = collisionIncidents(collisions, regulars)
  const items = filter === 'wave' ? waves : filter === 'collision' ? collisions : all.filter((i) => i.record.kind !== 'bump')

  const rows = new Map<string, FailPlayerRow>()
  for (const item of items) {
    const { report, record } = item
    const name = nameIn(report, record.player)
    let row = rows.get(name)
    if (!row) {
      row = {
        name,
        playerClass: classIn(report, record.player),
        regular: isByRegular(record, regulars),
        whileAllAlive: 0,
        asBackup: 0,
        items: [],
        wave: 0,
        collision: 0,
        averageDamage: 0,
        lethal: 0,
      }
      rows.set(name, row)
    }
    row.items.push(item)
    if (record.kind === 'wave') row.wave++
    else row.collision++
    if (record.lethal) row.lethal++
    if (!isByRegular(record, regulars)) {
      if (record.allRegularsAlive === true) row.whileAllAlive++
      if (record.allRegularsAlive === false) row.asBackup++
    }
  }
  for (const row of rows.values()) {
    row.averageDamage = Math.round(row.items.reduce((sum, i) => sum + i.record.damage, 0) / row.items.length)
  }

  return {
    regulars,
    waves,
    collisions,
    splashes,
    incidents,
    fails: waves.length + collisions.length,
    items,
    lethalItems: items.filter((i) => i.record.lethal).length,
    rows: [...rows.values()].sort((a, b) => b.items.length - a.items.length || compareNames(a.name, b.name)),
    waveRounds: roundBuckets(waves.map((i) => i.record.t)),
    collisionRounds: roundBuckets(incidents.map((i) => i.first.record.t)),
  }
}

// ---------------------------------------------------------------- carrier uptime view

export interface CarryWindow {
  /** whole seconds */
  min: number
  max: number
}

export const DEFAULT_CARRY_WINDOW: CarryWindow = { min: 5, max: 12 }
export const CARRY_MIN_RANGE = [0, 30] as const
export const CARRY_MAX_RANGE = [1, 45] as const

/** Rounds and clamps a change of one limit and drags the other along (screens 1.7). */
export function setCarryLimit(window: CarryWindow, which: 'min' | 'max', value: number): CarryWindow {
  const range = which === 'min' ? CARRY_MIN_RANGE : CARRY_MAX_RANGE
  const v = Math.min(range[1], Math.max(range[0], Math.round(Number.isFinite(value) ? value : 0)))
  if (which === 'min') return { min: v, max: Math.max(window.max, v) }
  return { max: v, min: Math.min(window.min, v) }
}

export const isPickup = (record: CarryRecord) => record.status !== 'missedAlive' && record.status !== 'missedDead'

export interface CarryJudgement {
  pickup: boolean
  hasBreak: boolean
  earlyMs: number
  earlyDamage: number
  lateHit: boolean
  unnecessaryMs: number
  unnecessaryDamage: number
}

/** The tolerance maths of one carrier record (screens 4.1, carrier uptime view). */
export function judgeCarry(record: CarryRecord, window: CarryWindow): CarryJudgement {
  const pickup = isPickup(record)
  const held = record.heldBeforeBreakMs
  const hasBreak = pickup && record.status !== 'pullEndedFirst' && held > 0
  const earlyMs = hasBreak ? Math.max(0, held - window.max * 1000) : 0
  const earlyDamage = hasBreak ? record.perSecondDamage.slice(window.max).reduce((sum, v) => sum + v, 0) : 0
  const lateHit = record.status === 'hit' && held > 0 && held < window.min * 1000
  return {
    pickup,
    hasBreak,
    earlyMs,
    earlyDamage,
    lateHit,
    unnecessaryMs: earlyMs + (pickup ? Math.max(0, record.afterBreakMs) : 0),
    unnecessaryDamage: earlyDamage + (pickup ? Math.max(0, record.damageAfterBreak) : 0),
  }
}

export interface CarrierRow {
  name: string
  playerClass: string
  regular: boolean
  items: Item<CarryRecord>[]
  pickups: number
  holdMs: number
  uptimePct: number
  /** seconds, one decimal */
  averageHold: number
  maxHold: number
  unnecessaryMs: number
  averageUnnecessary: number
  shellDamage: number
  unnecessaryDamage: number
  unnecessaryPct: number
  notDroppedOff: number
  lateHits: number
  missedAlive: number
  missedDead: number
  /** non-regular pickups with all regulars alive / as a backup */
  whileAllAlive: number
  asBackup: number
}

export interface CarrierTotals {
  pickups: number
  averageHold: number
  unnecessarySeconds: number
  unnecessaryMs: number
  shellDamage: number
  unnecessaryDamage: number
  unnecessaryPct: number
  notDroppedOff: number
  lateHits: number
  missedAlive: number
  missedDead: number
}

export interface CarrierView {
  hasData: boolean
  regulars: string[]
  combatMs: number
  /** rows of regular carriers (for the toggle count) */
  regularRows: number
  allRows: number
  rows: CarrierRow[]
  totals: CarrierTotals
}

/**
 * Combat time = the pulls of the pull selection of the shown nights, each up to its called
 * wipe when the switch is on (rulings screens 10). Not reduced by max deaths.
 */
export function combatTime(reports: readonly Report[], scope: Scope): number {
  let total = 0
  for (const report of reports) {
    for (const pull of report.pulls) {
      if (scope.pulls !== null && !scope.pulls.includes(pull.n)) continue
      const full = pull.endMs - pull.startMs
      total += scope.stopAtCalledWipe && pull.wipeCalledT !== null ? Math.min(full, pull.wipeCalledT) : full
    }
  }
  return total
}

export function selectCarriers(
  reports: readonly Report[],
  scope: Scope,
  window: CarryWindow,
  regularsOnly: boolean,
): CarrierView {
  const regulars = selectRegulars(reports)
  const hasData = reports.some((report) => (mechanicOf(report, eggCarriers)?.carries.length ?? 0) > 0)
  const items = itemsInScope(reports, scope, (report) => mechanicOf(report, eggCarriers)?.carries, true)
  const combatMs = combatTime(reports, scope)

  const byName = new Map<string, { row: CarrierRow; maxMs: number }>()
  for (const item of items) {
    const { report, record } = item
    const name = nameIn(report, record.player)
    let entry = byName.get(name)
    if (!entry) {
      entry = {
        maxMs: 0,
        row: {
          name,
          playerClass: classIn(report, record.player),
          regular: regulars.length === 0 || regulars.includes(name),
          items: [],
          pickups: 0,
          holdMs: 0,
          uptimePct: 0,
          averageHold: 0,
          maxHold: 0,
          unnecessaryMs: 0,
          averageUnnecessary: 0,
          shellDamage: 0,
          unnecessaryDamage: 0,
          unnecessaryPct: 0,
          notDroppedOff: 0,
          lateHits: 0,
          missedAlive: 0,
          missedDead: 0,
          whileAllAlive: 0,
          asBackup: 0,
        },
      }
      byName.set(name, entry)
    }
    const { row } = entry
    row.items.push(item)
    const judged = judgeCarry(record, window)
    if (record.status === 'missedAlive') row.missedAlive++
    if (record.status === 'missedDead') row.missedDead++
    if (!judged.pickup) continue
    row.pickups++
    row.holdMs += record.durationMs
    entry.maxMs = Math.max(entry.maxMs, record.durationMs)
    row.unnecessaryMs += judged.unnecessaryMs
    row.shellDamage += record.shellDamage
    row.unnecessaryDamage += judged.unnecessaryDamage
    if (record.status === 'missedBreak') row.notDroppedOff++
    if (judged.lateHit) row.lateHits++
    if (!record.regular) {
      if (record.allRegularsAlive === true) row.whileAllAlive++
      if (record.allRegularsAlive === false) row.asBackup++
    }
  }

  const rows: CarrierRow[] = []
  for (const { row, maxMs } of byName.values()) {
    row.uptimePct = oneDecimalPercent(row.holdMs, combatMs)
    row.averageHold = row.pickups > 0 ? tenths(row.holdMs / row.pickups) : 0
    row.maxHold = tenths(maxMs)
    row.averageUnnecessary = row.pickups > 0 ? tenths(row.unnecessaryMs / row.pickups) : 0
    row.unnecessaryPct = oneDecimalPercent(row.unnecessaryDamage, row.shellDamage)
    rows.push(row)
  }
  rows.sort(
    (a, b) =>
      Number(b.regular) - Number(a.regular) ||
      b.unnecessaryDamage - a.unnecessaryDamage ||
      b.shellDamage - a.shellDamage ||
      compareNames(a.name, b.name),
  )
  const regularRows = rows.filter((r) => r.regular).length
  const shown = regularsOnly && regularRows > 0 ? rows.filter((r) => r.regular) : rows

  const sum = (pick: (row: CarrierRow) => number) => shown.reduce((total, row) => total + pick(row), 0)
  const pickups = sum((r) => r.pickups)
  const unnecessaryMs = sum((r) => r.unnecessaryMs)
  const shellDamage = sum((r) => r.shellDamage)
  const unnecessaryDamage = sum((r) => r.unnecessaryDamage)
  return {
    hasData,
    regulars,
    combatMs,
    regularRows,
    allRows: rows.length,
    rows: shown,
    totals: {
      pickups,
      averageHold: pickups > 0 ? tenths(sum((r) => r.holdMs) / pickups) : 0,
      unnecessarySeconds: Math.round(unnecessaryMs / 1000),
      unnecessaryMs,
      shellDamage,
      unnecessaryDamage,
      unnecessaryPct: oneDecimalPercent(unnecessaryDamage, shellDamage),
      notDroppedOff: sum((r) => r.notDroppedOff),
      lateHits: sum((r) => r.lateHits),
      missedAlive: sum((r) => r.missedAlive),
      missedDead: sum((r) => r.missedDead),
    },
  }
}

/** The status pill of a pickup: the first that applies (screens 4.1 drill-down). */
export type PickupVerdict =
  | { kind: 'notDroppedOff'; afterBreakMs: number }
  | { kind: 'lateHit' }
  | { kind: 'hit'; by: 'wave' | 'collision' | null }
  | { kind: 'wipedFirst' }
  | { kind: 'heldTooLong'; earlyMs: number }
  | { kind: 'clean' }

export function pickupVerdict(record: CarryRecord, window: CarryWindow): PickupVerdict {
  const judged = judgeCarry(record, window)
  if (record.status === 'missedBreak') return { kind: 'notDroppedOff', afterBreakMs: record.afterBreakMs }
  if (judged.lateHit) return { kind: 'lateHit' }
  if (record.status === 'hit') return { kind: 'hit', by: record.reason === 'wave' || record.reason === 'collision' ? record.reason : null }
  if (record.status === 'pullEndedFirst') return { kind: 'wipedFirst' }
  if (judged.earlyMs > 0) return { kind: 'heldTooLong', earlyMs: judged.earlyMs }
  return { kind: 'clean' }
}

/** Pull table, Egg fails: wave-kind egg fails of the pull in scope (screens 3.1 column 4). */
export function eggFailsOfPull(report: Report, pull: PullSummary, scope: Scope): number | null {
  const result = mechanicOf(report, eggCarriers)
  if (!result) return null
  return result.fails.filter((f) => f.pull === pull.n && f.kind === 'wave' && inScope(f, pull, scope)).length
}
