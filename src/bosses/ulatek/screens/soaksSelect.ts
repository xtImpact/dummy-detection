/** Soaks panels (P1 and Shattering), pure part (screens 4.4 and 6). */
import type { Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { mechanicOf } from '../../mechanicOf'
import { PHASE } from '../definition'
import { soaks, type ShatteringConfidence, type SoakPhase, type SoakRecord } from '../engine/soaks'
import { classIn, compareNames, intPercent, itemsInScope, nameIn, type Item } from './p1Select'
import { isNoteActive, noteGroupOf, rejudgeWithNote, type ParsedNote } from './soaksNote'

export interface SoakGroup {
  /** 1-based */
  number: number
  label: string
  /** the tank the group is named after, when there is one */
  tank: { name: string; playerClass: string } | null
  members: string[]
}

/** One player's line in a group table. */
export interface SoakPlayerRow {
  name: string
  playerClass: string
  correct: number
  missed: number
  wrong: number
  double: number
  dead: number
  exempt: number
  /** integer percent correct / (correct + missed); 100 when both are 0 */
  rate: number
  incidents: SoakIncident[]
}

export interface SoakIncident {
  item: Item<SoakRecord>
  kind: 'missed' | 'wrong' | 'dead'
  double: boolean
}

export interface SoakTotals {
  soaks: number
  clean: number
  /** integer percent; 100 without soaks */
  cleanRate: number
  missed: number
  wrong: number
  double: number
  exemptions: number
}

export type SoakConfidence = ShatteringConfidence | 'note'

export interface SoaksView {
  phase: SoakPhase
  soaks: Item<SoakRecord>[]
  groups: SoakGroup[]
  /** group tables: one per group, then the rest (group 0) */
  tables: { group: SoakGroup | null; rows: SoakPlayerRow[] }[]
  rows: SoakPlayerRow[]
  totals: SoakTotals
  /** Shattering only */
  confidence: SoakConfidence | null
  roundsObserved: number
}

// ---------------------------------------------------------------- groups

/**
 * Phase 1 group label: named after the log tank in it, if any.
 * OPEN: the specs say the P1 groups are "named after tanks" without a rule; this takes the
 * first of the log's tanks (`report.tanks`) who is a member, else "Group N".
 */
function p1GroupOf(report: Report, number: number, ids: readonly number[]): SoakGroup {
  const tankId = report.tanks.find((id) => ids.includes(id))
  const tank = tankId === undefined ? null : { name: nameIn(report, tankId), playerClass: classIn(report, tankId) }
  return {
    number,
    label: tank ? `${tank.name}’s group` : `Group ${number}`,
    tank,
    members: ids.map((id) => nameIn(report, id)).sort(compareNames),
  }
}

/** P1 groups of the newest night whose groups have players, else of the newest night. */
export function selectP1Groups(reports: readonly Report[]): SoakGroup[] {
  const withResult = reports.filter((r) => mechanicOf(r, soaks))
  const chosen = withResult.find((r) => mechanicOf(r, soaks)!.p1Groups.some((g) => g.length > 0)) ?? withResult[0]
  if (!chosen) return []
  return mechanicOf(chosen, soaks)!.p1Groups.map((ids, i) => p1GroupOf(chosen, i + 1, ids))
}

/** Label of a soak's expected group, from the soak's own night. */
export function expectedGroupLabel(item: Item<SoakRecord>): string {
  const { report, record } = item
  if (record.phase === PHASE.p1) {
    const ids = mechanicOf(report, soaks)?.p1Groups[record.expectedGroup - 1] ?? []
    return p1GroupOf(report, record.expectedGroup, ids).label
  }
  return `Group ${record.expectedGroup}`
}

function shatteringGroupsOf(reports: readonly Report[]): { groups: SoakGroup[]; confidence: ShatteringConfidence; rounds: number } | null {
  const withResult = reports.filter((r) => mechanicOf(r, soaks))
  const chosen =
    withResult.find((r) => {
      const s = mechanicOf(r, soaks)!.shattering
      return s.roundsObserved > 0 || s.groups.some((g) => g.length > 0)
    }) ?? withResult[0]
  if (!chosen) return null
  const s = mechanicOf(chosen, soaks)!.shattering
  return {
    groups: s.groups.map((ids, i) => ({
      number: i + 1,
      label: `Group ${i + 1}`,
      tank: null,
      members: ids.map((id) => nameIn(chosen, id)).sort(compareNames),
    })),
    confidence: s.confidence,
    rounds: s.roundsObserved,
  }
}

// ---------------------------------------------------------------- per player

function playerRows(items: readonly Item<SoakRecord>[]): SoakPlayerRow[] {
  const rows = new Map<string, SoakPlayerRow>()
  const rowOf = (report: Report, id: number) => {
    const name = nameIn(report, id)
    let row = rows.get(name)
    if (!row) {
      row = { name, playerClass: classIn(report, id), correct: 0, missed: 0, wrong: 0, double: 0, dead: 0, exempt: 0, rate: 100, incidents: [] }
      rows.set(name, row)
    }
    return row
  }
  for (const item of items) {
    const { report, record } = item
    for (const id of new Set(record.correct)) rowOf(report, id).correct++
    for (const id of new Set(record.missed)) {
      const row = rowOf(report, id)
      row.missed++
      row.incidents.push({ item, kind: 'missed', double: false })
    }
    const seenWrong = new Set<number>()
    for (const w of record.wrong) {
      if (seenWrong.has(w.player)) continue
      seenWrong.add(w.player)
      const row = rowOf(report, w.player)
      row.wrong++
      if (w.double) row.double++
      row.incidents.push({ item, kind: 'wrong', double: w.double })
    }
    for (const id of new Set(record.deadExpected)) {
      const row = rowOf(report, id)
      row.dead++
      row.incidents.push({ item, kind: 'dead', double: false })
    }
    if (record.exemptTank !== null) rowOf(report, record.exemptTank).exempt++
  }
  for (const row of rows.values()) row.rate = intPercent(row.correct, row.correct + row.missed, 100)
  return [...rows.values()].sort(
    (a, b) =>
      b.missed + b.wrong - (a.missed + a.wrong) || b.double - a.double || b.missed - a.missed || compareNames(a.name, b.name),
  )
}

function totalsOf(items: readonly Item<SoakRecord>[], rows: readonly SoakPlayerRow[]): SoakTotals {
  const clean = items.filter((i) => i.record.clean).length
  const sum = (pick: (row: SoakPlayerRow) => number) => rows.reduce((total, row) => total + pick(row), 0)
  return {
    soaks: items.length,
    clean,
    cleanRate: intPercent(clean, items.length, 100),
    missed: sum((r) => r.missed),
    wrong: sum((r) => r.wrong),
    double: sum((r) => r.double),
    exemptions: sum((r) => r.exempt),
  }
}

function tablesOf(groups: readonly SoakGroup[], rows: readonly SoakPlayerRow[]): SoaksView['tables'] {
  if (groups.every((g) => g.members.length === 0)) return [{ group: null, rows: [...rows] }]
  const tables: SoaksView['tables'] = groups.map((group) => ({ group, rows: rows.filter((r) => group.members.includes(r.name)) }))
  const rest = rows.filter((r) => !groups.some((g) => g.members.includes(r.name)))
  if (rest.length > 0) tables.push({ group: null, rows: rest })
  return tables
}

// ---------------------------------------------------------------- the views

export function selectP1Soaks(reports: readonly Report[], scope: Scope): SoaksView {
  const items = itemsInScope(reports, scope, (r) => mechanicOf(r, soaks)?.soaks.filter((s) => s.phase === PHASE.p1))
  const groups = selectP1Groups(reports)
  const rows = playerRows(items)
  return { phase: PHASE.p1, soaks: items, groups, tables: tablesOf(groups, rows), rows, totals: totalsOf(items, rows), confidence: null, roundsObserved: 0 }
}

/** The players of the shown nights for the note, one per name (first seen wins). */
export function noteRoster(reports: readonly Report[]): string[] {
  const names: string[] = []
  for (const report of reports) for (const player of report.roster) if (!names.includes(player.name)) names.push(player.name)
  return names
}

export function selectShatteringSoaks(reports: readonly Report[], scope: Scope, note: ParsedNote | null): SoaksView {
  let items = itemsInScope(reports, scope, (r) => mechanicOf(r, soaks)?.soaks.filter((s) => s.phase === PHASE.intermission))
  let groups: SoakGroup[]
  let confidence: SoakConfidence
  let roundsObserved = 0
  if (isNoteActive(note)) {
    items = rejudgeWithNote(items, note)
    groups = note.groups.map((members, i) => ({
      number: i + 1,
      label: `Group ${i + 1}`,
      tank: null,
      // a player in several groups belongs to the last of them
      members: members.filter((name) => noteGroupOf(note, name) === i + 1).sort(compareNames),
    }))
    confidence = 'note'
  } else {
    const detected = shatteringGroupsOf(reports)
    groups = detected?.groups ?? []
    roundsObserved = detected?.rounds ?? 0
    const hasGroups = groups.some((g) => g.members.length > 0)
    confidence = hasGroups ? detected!.confidence : items.length > 0 ? 'high' : 'none'
  }
  const rows = playerRows(items)
  return {
    phase: PHASE.intermission,
    soaks: items,
    groups,
    tables: tablesOf(groups, rows),
    rows,
    totals: totalsOf(items, rows),
    confidence,
    roundsObserved,
  }
}
