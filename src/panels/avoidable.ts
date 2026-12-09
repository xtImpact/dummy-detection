/** Selector of the avoidable-hit panel (spec screens.md 8.2). Pure. */
import type { Moment } from '../contracts/report'
import { compareNames, flatten, playerKey, type FromNight, type NightRecords, type PlayerRef } from './records'

/** What the panel needs of a hit (the kit's `AvoidableHit` has it). */
export interface AvoidableLike extends Moment {
  player: number
  abilityId: number
  damage: number
  lethal: boolean
}

export interface AvoidableRow<R extends AvoidableLike = AvoidableLike> extends PlayerRef {
  hits: number
  damage: number
  lethal: number
  /** stored order */
  records: FromNight<R>[]
}

/** One row per player: hits desc, damage desc, name. */
export function selectAvoidableRows<R extends AvoidableLike>(nights: readonly NightRecords<R>[]): AvoidableRow<R>[] {
  const rows = new Map<string, AvoidableRow<R>>()
  for (const item of flatten(nights)) {
    const key = playerKey(item.report, item.record.player)
    let row = rows.get(key)
    if (!row) {
      row = { key, report: item.report, player: item.record.player, hits: 0, damage: 0, lethal: 0, records: [] }
      rows.set(key, row)
    }
    row.hits += 1
    row.damage += item.record.damage
    if (item.record.lethal) row.lethal += 1
    row.records.push(item)
  }
  return [...rows.values()].sort((a, b) => b.hits - a.hits || b.damage - a.damage || compareNames(a.key, b.key))
}

export function totalsOf(rows: readonly AvoidableRow<AvoidableLike>[]): { hits: number; lethal: number; damage: number } {
  return rows.reduce(
    (sum, row) => ({ hits: sum.hits + row.hits, lethal: sum.lethal + row.lethal, damage: sum.damage + row.damage }),
    { hits: 0, lethal: 0, damage: 0 },
  )
}
