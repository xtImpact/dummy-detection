/** Selectors of the Egg Damage panel (spec screens.md 3.2, rulings screens 8). Pure. */
import { recordsInScope } from '../../../app/scope'
import type { Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { mechanicOf } from '../../mechanicOf'
import { compareNames, distinctPulls, playerKey, type FromNight, type PlayerRef } from '../../../panels'
import { NPC, PHASE } from '../definition'
import { eggDamage, type EggRecord } from '../engine/eggDamage'

export type EggItem = FromNight<EggRecord>

/** Eggs in scope of the phase group chosen by the Overview phase filter; none for the intermission. */
export function selectEggs(reports: readonly Report[], scope: Scope): EggItem[] {
  if (scope.phase === PHASE.intermission) return []
  return reports.flatMap((report) =>
    recordsInScope(report, mechanicOf(report, eggDamage), scope)
      .filter((egg) => scope.phase === null || egg.phase === scope.phase)
      .map((record) => ({ report, record })),
  )
}

export type EggView = 'all' | 'last' | 'spawn' | 'clutch'

/** Views of a phase choice, the first is the default. */
export function eggViewsOf(phase: string | null): { value: EggView; label: string }[] {
  if (phase === PHASE.p1) {
    return [
      { value: 'all', label: 'All eggs' },
      { value: 'last', label: 'Last 3 of each wave' },
    ]
  }
  if (phase === PHASE.p2) {
    return [
      { value: 'all', label: 'All eggs' },
      { value: 'spawn', label: 'Blightscale Spawn' },
      { value: 'clutch', label: 'Blightscale Clutch' },
    ]
  }
  return [{ value: 'all', label: 'All eggs' }]
}

export function eggsInView(eggs: readonly EggItem[], view: EggView): EggItem[] {
  switch (view) {
    case 'last':
      return eggs.filter(({ record }) => record.last)
    case 'spawn':
      return eggs.filter(({ record }) => record.npcGameId === NPC.blightscaleSpawnP2)
    case 'clutch':
      return eggs.filter(({ record }) => record.npcGameId === NPC.blightscaleClutch)
    default:
      return [...eggs]
  }
}

const eggDamageSum = (egg: EggRecord) => egg.players.reduce((sum, entry) => sum + entry.damage, 0)

export interface EggStats {
  eggs: number
  /** distinct night + pull */
  pulls: number
  /** mean alive time; null without eggs */
  averageAliveMs: number | null
  damage: number
}

export function eggStats(eggs: readonly EggItem[]): EggStats {
  return {
    eggs: eggs.length,
    pulls: distinctPulls(eggs),
    averageAliveMs: eggs.length > 0 ? eggs.reduce((sum, { record }) => sum + record.aliveMs, 0) / eggs.length : null,
    damage: eggs.reduce((sum, { record }) => sum + eggDamageSum(record), 0),
  }
}

export interface EggTiles extends EggStats {
  /** the same over eggs among the last of their wave; null when the phase has no such tile */
  last: EggStats | null
}

/** Tiles of a phase choice; P2 and P3 have no "last" tile (rulings screens 8). */
export function eggTiles(eggs: readonly EggItem[], phase: string | null): EggTiles {
  const showLast = phase === null || phase === PHASE.p1
  return { ...eggStats(eggs), last: showLast ? eggStats(eggs.filter(({ record }) => record.last)) : null }
}

/** "All" view: one line per phase group that has eggs, in phase order. */
export function eggPhaseSummary(eggs: readonly EggItem[]): ({ phase: string } & EggStats)[] {
  return [PHASE.p1, PHASE.p2, PHASE.p3]
    .map((phase) => ({ phase, ...eggStats(eggs.filter(({ record }) => record.phase === phase)) }))
    .filter((line) => line.eggs > 0)
}

export interface EggPullEntry {
  report: Report
  pull: number
  /** eggs of the pull in the view */
  eggs: number
  /** eggs the player did damage to */
  hit: number
  damage: number
  /** the pull's first egg in the view (for the links) */
  firstEgg: EggRecord
}

export interface EggPlayerRow extends PlayerRef {
  eggsHit: number
  /** eggs of the pulls the player was in */
  eggsInPulls: number
  /** round(hit / eggs in pulls × 100); 0 when none */
  ofEggs: number
  damage: number
  /** damage / pulls the player was in that had eggs */
  averagePerPull: number
  /** newest night first, then pull */
  entries: EggPullEntry[]
}

/** Player table: damage desc, eggs hit desc, name. Present players who hit nothing get 0. */
export function eggPlayerRows(eggs: readonly EggItem[]): EggPlayerRow[] {
  // group eggs by night + pull, in default order
  const pulls = new Map<string, { report: Report; pull: number; eggs: EggRecord[] }>()
  for (const { report, record } of eggs) {
    const key = `${report.log.code}:${record.pull}`
    const group = pulls.get(key)
    if (group) group.eggs.push(record)
    else pulls.set(key, { report, pull: record.pull, eggs: [record] })
  }

  const rows = new Map<string, EggPlayerRow>()
  for (const { report, pull, eggs: pullEggs } of pulls.values()) {
    const summary = report.pulls.find((p) => p.n === pull)
    let present = summary?.playerIds ?? []
    if (present.length === 0) present = [...new Set(pullEggs.flatMap((egg) => egg.players.map((entry) => entry.player)))]
    for (const player of present) {
      let hit = 0
      let damage = 0
      for (const egg of pullEggs) {
        const dealt = egg.players.find((entry) => entry.player === player)?.damage ?? 0
        if (dealt > 0) hit += 1
        damage += dealt
      }
      const key = playerKey(report, player)
      let row = rows.get(key)
      if (!row) {
        row = { key, report, player, eggsHit: 0, eggsInPulls: 0, ofEggs: 0, damage: 0, averagePerPull: 0, entries: [] }
        rows.set(key, row)
      }
      row.eggsHit += hit
      row.eggsInPulls += pullEggs.length
      row.damage += damage
      row.entries.push({ report, pull, eggs: pullEggs.length, hit, damage, firstEgg: pullEggs[0] })
    }
  }

  return [...rows.values()]
    .map((row) => ({
      ...row,
      ofEggs: row.eggsInPulls > 0 ? Math.round((row.eggsHit / row.eggsInPulls) * 100) : 0,
      averagePerPull: row.entries.length > 0 ? row.damage / row.entries.length : 0,
    }))
    .sort((a, b) => b.damage - a.damage || b.eggsHit - a.eggsHit || compareNames(a.key, b.key))
}
