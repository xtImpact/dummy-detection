/** Wave Fails panel, pure part (screens 4.2). */
import type { Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { mechanicOf } from '../../mechanicOf'
import { waves, type WaveHit } from '../engine/waves'
import { classIn, compareNames, itemsInScope, nameIn, roundBuckets, type Item, type RoundBucket } from './p1Select'

export interface WavePlayerRow {
  name: string
  playerClass: string
  items: Item<WaveHit>[]
  withEgg: number
  averageDamage: number
  lethal: number
}

export interface WaveFailsView {
  hits: Item<WaveHit>[]
  withEgg: number
  lethal: number
  playersHit: number
  rounds: RoundBucket[]
  /** the round with the most hits (ties: the earlier); null without hits */
  worstRound: RoundBucket | null
  rows: WavePlayerRow[]
}

export function selectWaveFails(reports: readonly Report[], scope: Scope): WaveFailsView {
  const hits = itemsInScope(reports, scope, (report) => mechanicOf(report, waves))
  const rows = new Map<string, WavePlayerRow>()
  for (const item of hits) {
    const name = nameIn(item.report, item.record.player)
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
    playersHit: rows.size,
    rounds,
    worstRound,
    rows: [...rows.values()].sort((a, b) => b.items.length - a.items.length || compareNames(a.name, b.name)),
  }
}
