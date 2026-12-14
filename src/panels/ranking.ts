/** Selector of the damage ranking (spec screens.md 8.3). Pure. */
import type { Moment } from '../contracts/report'
import type { DamageByPlayer } from '../engine/kit'
import { compareNames, flatten, playerKey, type NightRecords, type PlayerRef } from './records'

/**
 * A per-pull summary with damage per player (Warden and burn records). With `durationMs` and
 * each entry's `aliveMs` (Warden records), the ranking also gets DPS while alive.
 */
export interface RankedPull extends Moment {
  players: readonly (DamageByPlayer & { aliveMs?: number })[]
  /** length of the summary's window, ms */
  durationMs?: number
}

/** Time alive over the pulls a player is listed in. */
export interface RankingAlive {
  aliveMs: number
  /** the windows of those pulls together */
  durationMs: number
  /** round(total / alive seconds); 0 when never alive */
  dps: number
  /** aliveMs / durationMs, 0 to 1 */
  share: number
}

export interface RankingRow extends PlayerRef {
  /** summaries that list the player */
  pulls: number
  total: number
  /** round(total / pulls) */
  average: number
  /** null unless every summary listing the player carries time alive */
  alive: RankingAlive | null
}

/** One row per player: total desc, then name. */
export function selectDamageRanking(nights: readonly NightRecords<RankedPull>[]): RankingRow[] {
  const rows = new Map<string, RankingRow & { aliveMs: number; durationMs: number; timed: boolean }>()
  for (const { report, record } of flatten(nights)) {
    for (const entry of record.players) {
      const key = playerKey(report, entry.player)
      let row = rows.get(key)
      if (!row) {
        row = { key, report, player: entry.player, pulls: 0, total: 0, average: 0, alive: null, aliveMs: 0, durationMs: 0, timed: true }
        rows.set(key, row)
      }
      row.pulls += 1
      row.total += entry.damage
      if (entry.aliveMs === undefined || record.durationMs === undefined) row.timed = false
      else {
        row.aliveMs += entry.aliveMs
        row.durationMs += record.durationMs
      }
    }
  }
  return [...rows.values()]
    .map(({ aliveMs, durationMs, timed, ...row }) => ({
      ...row,
      average: row.pulls > 0 ? Math.round(row.total / row.pulls) : 0,
      alive: timed
        ? {
            aliveMs,
            durationMs,
            dps: aliveMs > 0 ? Math.round(row.total / (aliveMs / 1000)) : 0,
            share: durationMs > 0 ? aliveMs / durationMs : 0,
          }
        : null,
    }))
    .sort((a, b) => b.total - a.total || compareNames(a.key, b.key))
}
