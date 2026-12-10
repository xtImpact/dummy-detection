/**
 * The assignments note against the log (screens 5.6): P2 sides, P2 egg carriers, the
 * Anguished Cry kick order, and the Shattering groups for the soak check. Pure.
 */
import type { Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import type { InterruptRecord } from '../../../engine/kit'
import { flatten, nightsInScope, type FromNight } from '../../../panels'
import { mechanicOf } from '../../mechanicOf'
import { anguishedCryInterrupts } from '../engine/anguishedCryInterrupts'
import { p2EggCarries, type P2Egg, type P2EggCarry } from '../engine/p2EggCarries'
import { wardens, type WardenPull } from '../engine/wardens'
import type { Assignments } from './assignmentsNote'
import { classIn, compareNames, nameIn } from './p1Select'
import type { ParsedNote } from './soaksNote'

// ---------------------------------------------------------------- sides

export interface SideRow {
  name: string
  playerClass: string
  /** 0 = side A, 1 = side B, null = not in the note */
  assigned: 0 | 1 | null
  /** pulls on the assigned side */
  right: number
  /** pulls on the other side */
  wrong: number
  /** pulls the player fought on a Warden at all */
  seen: number
  /** the pulls on the other side */
  incidents: { item: FromNight<WardenPull>; on: string }[]
}

export interface SideCheck {
  labels: [string, string]
  /** pulls in scope with Warden sides */
  pulls: number
  /** assigned players first (most wrong pulls first), then the rest by name */
  rows: SideRow[]
  wrong: number
}

export function selectSideCheck(reports: readonly Report[], scope: Scope, assignments: Assignments): SideCheck {
  const [a, b] = assignments.sides
  const assignedOf = (name: string): 0 | 1 | null => (a.players.includes(name) ? 0 : b.players.includes(name) ? 1 : null)
  const labels: [string, string] = [a.label, b.label]
  const rows = new Map<string, SideRow>()
  const rowOf = (report: Report, id: number) => {
    const name = nameIn(report, id)
    let row = rows.get(name)
    if (!row) rows.set(name, (row = { name, playerClass: classIn(report, id), assigned: assignedOf(name), right: 0, wrong: 0, seen: 0, incidents: [] }))
    return row
  }
  let pulls = 0
  for (const item of flatten(nightsInScope(reports, (r) => mechanicOf(r, wardens)?.pulls, scope))) {
    const sides = (item.record.sides ?? []).map((side) => side.players)
    if (sides.length === 0) continue
    pulls += 1
    const names = sides.map((ids) => ids.map((id) => nameIn(item.report, id)))
    // which of the pull's sides is note side A: the order with the most players where the note has them
    const fit = (aIndex: number) =>
      names.reduce((sum, list, i) => sum + list.filter((n) => assignedOf(n) === (i === aIndex ? 0 : 1)).length, 0)
    const aIndex = names.length < 2 ? (fit(0) >= fit(-1) ? 0 : -1) : fit(0) >= fit(1) ? 0 : 1
    sides.forEach((ids, i) => {
      const on: 0 | 1 = i === aIndex ? 0 : 1
      for (const id of ids) {
        const row = rowOf(item.report, id)
        row.seen += 1
        if (row.assigned === null) continue
        if (row.assigned === on) row.right += 1
        else {
          row.wrong += 1
          row.incidents.push({ item, on: labels[on] })
        }
      }
    })
  }
  // assigned players never seen still get a row
  for (const name of [...a.players, ...b.players]) {
    if (!rows.has(name)) rows.set(name, { name, playerClass: classOfName(reports, name), assigned: assignedOf(name), right: 0, wrong: 0, seen: 0, incidents: [] })
  }
  const sorted = [...rows.values()].sort(
    (x, y) => Number(x.assigned === null) - Number(y.assigned === null) || y.wrong - x.wrong || compareNames(x.name, y.name),
  )
  return { labels, pulls, rows: sorted, wrong: sorted.reduce((sum, r) => sum + r.wrong, 0) }
}

// ---------------------------------------------------------------- eggs

export interface EggRow {
  name: string
  playerClass: string
  assigned: boolean
  /** pulls the player carried this kind of egg */
  carried: number
  /** assigned: pulls this kind of egg was carried, but not by them */
  missed: number
  incidents: { item: FromNight<P2EggCarry>; kind: 'missed' | 'notAssigned' }[]
}

export interface EggCheck {
  egg: P2Egg
  /** pulls in scope where this kind of egg was carried */
  pulls: number
  /** assigned first (most missed first), then the others by name */
  rows: EggRow[]
  /** carries by players who are not assigned */
  byOthers: number
}

export function selectEggCheck(reports: readonly Report[], scope: Scope, assignments: Assignments, egg: P2Egg): EggCheck {
  const assigned = egg === 'big' ? assignments.bigEgg : assignments.smallEgg
  const carries = flatten(nightsInScope(reports, (r) => mechanicOf(r, p2EggCarries)?.filter((c) => c.egg === egg), scope))
  const rows = new Map<string, EggRow>()
  const rowOf = (name: string, playerClass: string) => {
    let row = rows.get(name)
    if (!row) rows.set(name, (row = { name, playerClass, assigned: assigned.includes(name), carried: 0, missed: 0, incidents: [] }))
    return row
  }
  for (const name of assigned) rowOf(name, classOfName(reports, name))

  const byPull = new Map<string, FromNight<P2EggCarry>[]>()
  for (const item of carries) {
    const key = `${item.report.log.code}:${item.record.pull}`
    byPull.set(key, [...(byPull.get(key) ?? []), item])
  }
  let byOthers = 0
  for (const items of byPull.values()) {
    const carriers = new Set<string>()
    for (const item of items) {
      const name = nameIn(item.report, item.record.player)
      const row = rowOf(name, classIn(item.report, item.record.player))
      if (carriers.has(name)) continue
      carriers.add(name)
      row.carried += 1
      if (!row.assigned) {
        byOthers += 1
        row.incidents.push({ item, kind: 'notAssigned' })
      }
    }
    for (const name of assigned) {
      if (carriers.has(name)) continue
      const row = rows.get(name)!
      row.missed += 1
      row.incidents.push({ item: items[0], kind: 'missed' })
    }
  }
  const sorted = [...rows.values()].sort(
    (x, y) => Number(!x.assigned) - Number(!y.assigned) || y.missed - x.missed || compareNames(x.name, y.name),
  )
  return { egg, pulls: byPull.size, rows: sorted, byOthers }
}

// ---------------------------------------------------------------- kick order

export type KickStatus = 'right' | 'wrongKicker' | 'wentOff' | 'notInOrder'

export interface KickCast {
  item: FromNight<InterruptRecord>
  /** from 1, per pull */
  number: number
  /** the order's line for this cast; null past the end of the order */
  expected: string[] | null
  kicker: string | null
  status: KickStatus
}

export interface KickOrderCheck {
  casts: KickCast[]
  right: number
  wrongKicker: number
  wentOff: number
  notInOrder: number
}

export function selectKickOrder(reports: readonly Report[], scope: Scope, assignments: Assignments): KickOrderCheck {
  const records = flatten(nightsInScope(reports, (r) => mechanicOf(r, anguishedCryInterrupts), scope))
  const counter = new Map<string, number>()
  const casts = [...records]
    .sort((x, y) => (x.report === y.report ? x.record.pull - y.record.pull || x.record.t - y.record.t : 0))
    .map((item): KickCast => {
      const key = `${item.report.log.code}:${item.record.pull}`
      const number = (counter.get(key) ?? 0) + 1
      counter.set(key, number)
      const expected = assignments.kicks[number - 1] ?? null
      const kicker = item.record.player === null ? null : nameIn(item.report, item.record.player)
      const status: KickStatus =
        item.record.kind === 'wentOff' ? 'wentOff' : expected === null ? 'notInOrder' : expected.includes(kicker!) ? 'right' : 'wrongKicker'
      return { item, number, expected, kicker, status }
    })
  const count = (status: KickStatus) => casts.filter((c) => c.status === status).length
  return { casts, right: count('right'), wrongKicker: count('wrongKicker'), wentOff: count('wentOff'), notInOrder: count('notInOrder') }
}

// ---------------------------------------------------------------- Shattering

/** The note's Shattering groups as a groups note for the soak check; null when none is assigned. */
export function assignedGroupsNote(assignments: Assignments): ParsedNote | null {
  const groups = assignments.shattering.map((g) => [...g]) as [string[], string[], string[]]
  const recognised = groups.reduce((sum, g) => sum + g.length, 0)
  return recognised > 0 ? { groups, unknown: [], recognised } : null
}

// ---------------------------------------------------------------- helpers

function classOfName(reports: readonly Report[], name: string): string {
  for (const report of reports) {
    const player = report.roster.find((p) => p.name === name)
    if (player) return player.class
  }
  return ''
}
