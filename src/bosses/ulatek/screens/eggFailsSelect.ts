/**
 * Egg Fails panel, pure part (screens 4.1): fails, collision incidents, the player table and the
 * round buckets.
 */
import type { PullSummary, Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { inScope } from '../../../app/scope'
import { playerName } from '../../../app/pieces'
import { compareNames, type FromNight } from '../../../panels'
import { mechanicOf } from '../../mechanicOf'
import { eggCarriers, type EggFail } from '../engine/eggCarriers'
import { classIn, itemsInScope, roundBuckets, roundOf, type RoundBucket } from './p1Select'

// ---------------------------------------------------------------- regulars across nights

/** The union of the shown nights' regular carriers, by name, in order of first appearance. */
export function selectRegulars(reports: readonly Report[]): string[] {
  const names: string[] = []
  for (const report of reports) {
    for (const id of mechanicOf(report, eggCarriers)?.regulars ?? []) {
      const name = playerName(report, id)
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
  first: FromNight<EggFail>
  records: FromNight<EggFail>[]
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
  items: FromNight<EggFail>[]
  wave: number
  collision: number
  averageDamage: number
  lethal: number
}

export interface EggFailsView {
  regulars: string[]
  waves: FromNight<EggFail>[]
  collisions: FromNight<EggFail>[]
  splashes: FromNight<EggFail>[]
  incidents: CollisionIncident[]
  /** incidents of the round filter (all incidents without one) */
  shownIncidents: CollisionIncident[]
  /** wave + collision records */
  fails: number
  items: FromNight<EggFail>[]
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
export function collisionIncidents(collisions: readonly FromNight<EggFail>[], regulars: readonly string[]): CollisionIncident[] {
  const groups = new Map<string, FromNight<EggFail>[]>()
  for (const item of collisions) {
    const key = `${item.report.log.code}:${item.record.pull}`
    let list = groups.get(key)
    if (!list) groups.set(key, (list = []))
    list.push(item)
  }
  const incidents: CollisionIncident[] = []
  for (const list of groups.values()) {
    const sorted = [...list].sort(
      (a, b) => a.record.t - b.record.t || compareNames(playerName(a.report, a.record.player), playerName(b.report, b.record.player)),
    )
    let current: FromNight<EggFail>[] = []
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

function incidentOf(records: FromNight<EggFail>[], regulars: readonly string[]): CollisionIncident {
  const first = records[0]
  const last = records[records.length - 1]
  const report = first.report
  const byName = new Map<string, Participant>()
  for (const { record } of records) {
    const name = playerName(report, record.player)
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
      deadRegulars: record.deadRegulars.map((id) => playerName(report, id)),
      lethal: record.lethal,
    })
  }
  for (const { record } of records) {
    for (const partner of record.partners) {
      const name = playerName(report, partner)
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

/**
 * `round` (index into EGG_ROUNDS, or null) narrows the table items and the shown incidents;
 * the round bars always count everything.
 */
export function selectEggFails(reports: readonly Report[], scope: Scope, filter: FailFilter, round: number | null = null): EggFailsView {
  const regulars = selectRegulars(reports)
  const all = itemsInScope(reports, scope, (report) => mechanicOf(report, eggCarriers)?.fails)
  const waves = all.filter((i) => i.record.kind === 'wave')
  const collisions = all.filter((i) => i.record.kind === 'collision')
  const splashes = all.filter((i) => i.record.kind === 'bump')
  const incidents = collisionIncidents(collisions, regulars)
  const inRound = (t: number) => round === null || roundOf(t) === round
  const shownIncidents = incidents.filter((i) => inRound(i.first.record.t))
  const kindItems = filter === 'wave' ? waves : filter === 'collision' ? collisions : all.filter((i) => i.record.kind !== 'bump')
  const items = kindItems.filter((i) => inRound(i.record.t))

  const rows = new Map<string, FailPlayerRow>()
  for (const item of items) {
    const { report, record } = item
    const name = playerName(report, record.player)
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
    shownIncidents,
    fails: waves.length + collisions.length,
    items,
    lethalItems: items.filter((i) => i.record.lethal).length,
    rows: [...rows.values()].sort((a, b) => b.items.length - a.items.length || compareNames(a.name, b.name)),
    waveRounds: roundBuckets(waves.map((i) => i.record.t)),
    collisionRounds: roundBuckets(incidents.map((i) => i.first.record.t)),
  }
}

/** Pull table, Egg fails: wave-kind egg fails of the pull in scope (screens 3.1 column 4). */
export function eggFailsOfPull(report: Report, pull: PullSummary, scope: Scope): number | null {
  const result = mechanicOf(report, eggCarriers)
  if (!result) return null
  return result.fails.filter((f) => f.pull === pull.n && f.kind === 'wave' && inScope(f, pull, scope)).length
}
