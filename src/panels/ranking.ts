/** Selector of the damage ranking (spec screens.md 8.3). Pure. */
import type { Moment } from '../contracts/report'
import type { DamageByPlayer } from '../engine/kit'
import { compareNames, flatten, playerKey, type NightRecords, type PlayerRef } from './records'

/** A per-pull summary with damage per player (Warden and burn records). */
export interface RankedPull extends Moment {
  players: readonly DamageByPlayer[]
}

export interface RankingRow extends PlayerRef {
  /** summaries that list the player */
  pulls: number
  total: number
  /** round(total / pulls) */
  average: number
}

/** One row per player: total desc, then name. */
export function selectDamageRanking(nights: readonly NightRecords<RankedPull>[]): RankingRow[] {
  const rows = new Map<string, RankingRow>()
  for (const { report, record } of flatten(nights)) {
    for (const entry of record.players) {
      const key = playerKey(report, entry.player)
      let row = rows.get(key)
      if (!row) {
        row = { key, report, player: entry.player, pulls: 0, total: 0, average: 0 }
        rows.set(key, row)
      }
      row.pulls += 1
      row.total += entry.damage
    }
  }
  return [...rows.values()]
    .map((row) => ({ ...row, average: row.pulls > 0 ? Math.round(row.total / row.pulls) : 0 }))
    .sort((a, b) => b.total - a.total || compareNames(a.key, b.key))
}
