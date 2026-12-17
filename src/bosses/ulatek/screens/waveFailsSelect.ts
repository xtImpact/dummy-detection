/** Wave Fails panel, pure part (screens 4.2). */
import type { Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { playerName } from '../../../app/pieces'
import { compareNames, type FromNight } from '../../../panels'
import { mechanicOf } from '../../mechanicOf'
import { waves, type WaveHit } from '../engine/waves'
import { classIn, itemsInScope, roundBuckets, roundOf, type RoundBucket } from './p1Select'

export interface WavePlayerRow {
  name: string
  playerClass: string
  items: FromNight<WaveHit>[]
  withEgg: number
  averageDamage: number
  lethal: number
}

export interface WaveFailsView {
  hits: FromNight<WaveHit>[]
  withEgg: number
  lethal: number
  playersHit: number
  rounds: RoundBucket[]
  /** the round with the most hits (ties: the earlier); null without hits */
  worstRound: RoundBucket | null
  rows: WavePlayerRow[]
}

/**
 * `round` (index into EGG_ROUNDS, or null) narrows the player table; the tiles and the round
 * bars always count every hit.
 */
export function selectWaveFails(reports: readonly Report[], scope: Scope, round: number | null = null): WaveFailsView {
  const hits = itemsInScope(reports, scope, (report) => mechanicOf(report, waves))
  const rows = new Map<string, WavePlayerRow>()
  const allRows = new Set<string>()
  for (const item of hits) {
    allRows.add(playerName(item.report, item.record.player))
    if (round !== null && roundOf(item.record.t) !== round) continue
    const name = playerName(item.report, item.record.player)
    let row = rows.get(name)
    if (!row) {
      row = { name, playerClass: classIn(item.report, item.record.player), items: [], withEgg: 0, averageDamage: 0, lethal: 0 }
      rows.set(name, row)
    }
    row.items.push(item)
    if (item.record.brokeEgg) row.withEgg++
    if (item.record.lethal) row.lethal++
  }
  for (const row of rows.values()) {
    row.averageDamage = Math.round(row.items.reduce((sum, i) => sum + i.record.damage, 0) / row.items.length)
  }
  const rounds = roundBuckets(hits.map((i) => i.record.t))
  let worstRound: RoundBucket | null = null
  for (const round of rounds) if (round.count > 0 && (!worstRound || round.count > worstRound.count)) worstRound = round
  return {
    hits,
    withEgg: hits.filter((i) => i.record.brokeEgg).length,
    lethal: hits.filter((i) => i.record.lethal).length,
    playersHit: allRows.size,
    rounds,
    worstRound,
    rows: [...rows.values()].sort((a, b) => b.items.length - a.items.length || compareNames(a.name, b.name)),
  }
}
