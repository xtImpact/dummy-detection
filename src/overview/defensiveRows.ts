/**
 * Overview / Defensives: tallies, tiles and the player table from the survival checks
 * (spec screens.md 3.4; encounter.md 8). Pure.
 */
import type { Report, SurvivalCheck } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { byName, intPct, playerKey, scopedRecords, type InReport } from './common'

export interface DefRecord extends InReport<SurvivalCheck> {
  hadDefensive: boolean
  usedSomething: boolean
  anythingReady: boolean
  /** nothing used although something was ready */
  missed: boolean
}

export interface DefTally {
  events: number
  drops: number
  deaths: number
  used: number
  usedPct: number
  defensive: number
  potion: number
  healthstone: number
  missed: number
  missedDrops: number
  missedDeaths: number
  potionReadyUnused: number
  healthstoneReadyUnused: number
}

export interface DefPlayerRow {
  key: string
  name: string
  playerClass: string
  tally: DefTally
  /** default record order */
  records: DefRecord[]
}

export type DefFilter = 'missed' | 'used' | 'all'

export interface DefensivesView {
  records: DefRecord[]
  total: DefTally
  players: DefPlayerRow[]
}

export function judgeCheck(report: Report, check: SurvivalCheck): DefRecord {
  const hadDefensive = check.activeDefensives.length > 0
  const usedSomething = hadDefensive || check.potionHere || check.healthstoneHere
  const anythingReady = check.readyDefensives.length > 0 || check.potionReady || check.healthstoneReady
  return { report, record: check, hadDefensive, usedSomething, anythingReady, missed: !usedSomething && anythingReady }
}

export function tally(records: readonly DefRecord[]): DefTally {
  const t: DefTally = {
    events: records.length,
    drops: 0,
    deaths: 0,
    used: 0,
    usedPct: 0,
    defensive: 0,
    potion: 0,
    healthstone: 0,
    missed: 0,
    missedDrops: 0,
    missedDeaths: 0,
    potionReadyUnused: 0,
    healthstoneReadyUnused: 0,
  }
  for (const entry of records) {
    const check = entry.record
    if (check.kind === 'drop') t.drops++
    else t.deaths++
    if (entry.usedSomething) t.used++
    if (entry.hadDefensive) t.defensive++
    if (check.potionHere) t.potion++
    if (check.healthstoneHere) t.healthstone++
    if (entry.missed) {
      t.missed++
      if (check.kind === 'drop') t.missedDrops++
      else t.missedDeaths++
      if (check.potionReady) t.potionReadyUnused++
      if (check.healthstoneReady) t.healthstoneReadyUnused++
    }
  }
  t.usedPct = intPct(t.used, t.events)
  return t
}

/** Checks in scope (with the phase filter), the totals and one row per player. */
export function selectDefensives(reports: readonly Report[], scope: Scope): DefensivesView {
  const records = scopedRecords(reports, (report) => report.survival?.checks, scope).map(({ report, record }) =>
    judgeCheck(report, record),
  )
  const groups = new Map<string, { name: string; playerClass: string; records: DefRecord[] }>()
  for (const entry of records) {
    const who = playerKey(entry.report, entry.record.player)
    let group = groups.get(who.key)
    if (!group) {
      group = { name: who.name, playerClass: who.playerClass, records: [] }
      groups.set(who.key, group)
    }
    group.records.push(entry)
  }
  const players: DefPlayerRow[] = [...groups].map(([key, group]) => ({ key, ...group, tally: tally(group.records) }))
  players.sort(
    (a, b) =>
      b.tally.missed - a.tally.missed ||
      b.tally.missedDeaths - a.tally.missedDeaths ||
      b.tally.events - a.tally.events ||
      byName(a.name, b.name),
  )
  return { records, total: tally(records), players }
}

export function filterDefRecords(records: readonly DefRecord[], filter: DefFilter): DefRecord[] {
  if (filter === 'missed') return records.filter((entry) => entry.missed)
  if (filter === 'used') return records.filter((entry) => entry.usedSomething)
  return [...records]
}
