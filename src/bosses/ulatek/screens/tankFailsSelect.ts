/** Tank Fails panel and the Tank fails pull column, pure part (screens 4.3, 3.1 column 5). */
import type { PullSummary, Report } from '../../../contracts/report'
import type { Scope } from '../../../contracts/scope'
import { inScope } from '../../../app/scope'
import { playerName } from '../../../app/pieces'
import { compareNames, type FromNight } from '../../../panels'
import { mechanicOf } from '../../mechanicOf'
import { tankDuty, type TankFail, type TankFailKind } from '../engine/tankDuty'
import { classIn, itemsInScope, tenths } from './p1Select'

export type TankFilter = 'general' | TankFailKind

/** Records whose responsible tank was already dead are dropped everywhere (rulings screens 5). */
export const isKept = (record: TankFail) => !record.tankDead

/** The general set: every kind but Unchecked Rage; Stone Venom only when lethal. */
export function isGeneral(record: TankFail): boolean {
  if (record.kind === 'uncheckedRage') return false
  if (record.kind === 'stoneVenom') return record.lethal
  return true
}

export function matchesFilter(record: TankFail, filter: TankFilter): boolean {
  return filter === 'general' ? isGeneral(record) : record.kind === filter
}

/** Blame is uncertain when the tank is known and the sign was more than 20 s away (0.1 s rounding). */
export function isUncertain(record: TankFail): boolean {
  if (record.kind !== 'uncheckedRage' && record.kind !== 'rattlerSlam') return false
  return record.tank !== null && record.signGapMs !== null && tenths(record.signGapMs) > 20
}

export interface TankRow {
  /** '' for records without a known tank */
  name: string
  playerClass: string
  items: FromNight<TankFail>[]
  rattlerSlam: number
  goreRattleKill: number
  stoneVenomDeaths: number
  /** lowest health % over the Stone Venom items; null without */
  lowestHealthPct: number | null
}

export interface TankFailsView {
  counts: Record<TankFilter, number>
  stoneVenomDeaths: number
  items: FromNight<TankFail>[]
  rows: TankRow[]
}

export function selectTankFails(reports: readonly Report[], scope: Scope, filter: TankFilter): TankFailsView {
  const kept = itemsInScope(reports, scope, (report) => mechanicOf(report, tankDuty)?.filter(isKept))
  const count = (f: TankFilter) => kept.filter((i) => matchesFilter(i.record, f)).length
  const items = kept.filter((i) => matchesFilter(i.record, filter))
  const rows = new Map<string, TankRow>()
  for (const item of items) {
    const { report, record } = item
    const name = record.tank === null ? '' : playerName(report, record.tank)
    let row = rows.get(name)
    if (!row) {
      row = {
        name,
        playerClass: record.tank === null ? '' : classIn(report, record.tank),
        items: [],
        rattlerSlam: 0,
        goreRattleKill: 0,
        stoneVenomDeaths: 0,
        lowestHealthPct: null,
      }
      rows.set(name, row)
    }
    row.items.push(item)
    if (record.kind === 'rattlerSlam') row.rattlerSlam++
    if (record.kind === 'goreRattleKill') row.goreRattleKill++
    if (record.kind === 'stoneVenom') {
      if (record.lethal) row.stoneVenomDeaths++
      row.lowestHealthPct = row.lowestHealthPct === null ? record.lowestHealthPct : Math.min(row.lowestHealthPct, record.lowestHealthPct)
    }
  }
  return {
    counts: {
      general: count('general'),
      rattlerSlam: count('rattlerSlam'),
      goreRattleKill: count('goreRattleKill'),
      stoneVenom: count('stoneVenom'),
      uncheckedRage: count('uncheckedRage'),
    },
    stoneVenomDeaths: kept.filter((i) => i.record.kind === 'stoneVenom' && i.record.lethal).length,
    items,
    rows: [...rows.values()].sort((a, b) => b.items.length - a.items.length || compareNames(a.name, b.name)),
  }
}

/** Pull table, Tank fails: the general set of the pull in scope, after dropping dead-tank records. */
export function tankFailsOfPull(report: Report, pull: PullSummary, scope: Scope): number | null {
  const records = mechanicOf(report, tankDuty)
  if (!records) return null
  return records.filter((r) => r.pull === pull.n && isKept(r) && isGeneral(r) && inScope(r, pull, scope)).length
}
