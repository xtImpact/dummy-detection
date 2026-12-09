/**
 * Survival and cooldowns of two raid members of different specs (spec compare.md 10).
 * Uses whole pulls of the usable pairs.
 */
import type { CastLog, RaidDeaths } from '../../contracts/api'
import type { Report } from '../../contracts/report'
import { abilityName } from './side'

export interface SurvivalSide {
  meanAlive: number
  diedFirst: number
  diedEarly: number
  defensivesPerPull: number
  potionsPerPull: number
  healthstonesPerPull: number
  dangers: number
  dangersMissed: number
}

export interface SurvivalComparison {
  pulls: number
  mine: SurvivalSide
  theirs: SurvivalSide
  /** raid deaths were known for these pulls */
  deathsKnown: boolean
}

const EARLY_DEATHS = 4
const REPEAT_MS = 1000
const ALTER_TIME_MS = 10_000

/** Personal defensive presses of a cast log (spec 10, rulings compare 2: by id). */
export function defensivePresses(log: CastLog): number {
  const ids = new Set(log.personalDefensiveIds)
  const self = `${log.playerId}.0`
  const last = new Map<string, number>()
  let count = 0
  for (const cast of log.casts) {
    if (!ids.has(cast.abilityId)) continue
    const name = abilityName(log, cast.abilityId)
    if (name === 'Lay on Hands' && cast.target !== null && cast.target !== self) continue
    const gap = name === 'Alter Time' ? ALTER_TIME_MS : REPEAT_MS
    const previous = last.get(name)
    if (previous !== undefined && cast.t - previous < gap) continue
    last.set(name, cast.t)
    count++
  }
  return count
}

function earlyDeath(deaths: RaidDeaths, fightId: number, player: number): boolean {
  const list = deaths[fightId]?.deaths ?? []
  return list.slice(0, EARLY_DEATHS).some((d) => d.player === player)
}

function sideOf(
  report: Report,
  pairs: readonly { mine: CastLog; theirs: CastLog }[],
  who: 'mine' | 'theirs',
  deaths: RaidDeaths | null,
): SurvivalSide {
  const n = pairs.length || 1
  let alive = 0
  let first = 0
  let early = 0
  let defensives = 0
  let potions = 0
  let healthstones = 0
  let dangers = 0
  let missed = 0
  for (const pair of pairs) {
    const log = pair[who]
    const other = pair[who === 'mine' ? 'theirs' : 'mine']
    alive += log.aliveUntil
    if (log.aliveUntil < other.aliveUntil) first++
    if (deaths && earlyDeath(deaths, log.fightId, log.playerId)) early++
    defensives += defensivePresses(log)
    const pull = report.pulls.find((p) => p.fightId === log.fightId)
    if (!pull) continue
    for (const use of report.survival.consumables) {
      if (use.pull !== pull.n || use.player !== log.playerId) continue
      potions += use.potions
      healthstones += use.healthstones
    }
    for (const check of report.survival.checks) {
      if (check.pull !== pull.n || check.player !== log.playerId || check.deathsBefore > 4) continue
      dangers++
      const used = check.activeDefensives.length > 0 || check.potionHere || check.healthstoneHere
      const ready = check.readyDefensives.length > 0 || check.potionReady || check.healthstoneReady
      if (!used && ready) missed++
    }
  }
  return {
    meanAlive: alive / n,
    diedFirst: first,
    diedEarly: early,
    defensivesPerPull: defensives / n,
    potionsPerPull: potions / n,
    healthstonesPerPull: healthstones / n,
    dangers,
    dangersMissed: missed,
  }
}

export function compareSurvival(report: Report, pairs: readonly { mine: CastLog; theirs: CastLog }[], deaths: RaidDeaths | null): SurvivalComparison {
  return {
    pulls: pairs.length,
    mine: sideOf(report, pairs, 'mine', deaths),
    theirs: sideOf(report, pairs, 'theirs', deaths),
    deathsKnown: deaths !== null,
  }
}
