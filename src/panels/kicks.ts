/**
 * Selector of the kick panel (spec screens.md 8.1): sides, per-player chances, the lists of
 * casts that went off and of kicks. Pure.
 */
import { playerName } from '../app/pieces'
import type { Report } from '../contracts/report'
import type { InterruptRecord, InterruptSide } from '../engine/kit'
import { compareNames, flatten, playerKey, type FromNight, type NightRecords, type PlayerRef } from './records'

/** The tank's name, else the enemy the side is around ("Warden 2", the boss's word), else the whole raid. */
export function sideLabel(report: Report, side: InterruptSide, sideNoun = 'Add'): string {
  if (side.tank !== null) return playerName(report, side.tank)
  if (side.instance !== null) return `${sideNoun} ${side.instance}`
  return 'Raid'
}

export interface KickChances extends PlayerRef {
  kicked: number
  /** casts that went off while this player had a kick ready */
  readyNotKicked: number
  /** distinct pull numbers of the chances, ascending */
  pulls: number[]
}

export interface KickSideSummary {
  label: string
  /** the tank the side is named after (first one seen) */
  tank: PlayerRef | null
  kicks: number
  wentOff: number
  /** ready-not-kicked desc, kicked desc, name */
  players: KickChances[]
}

export interface KickSummary {
  kicks: number
  wentOff: number
  /** by label */
  sides: KickSideSummary[]
  /** default order */
  wentOffList: FromNight<InterruptRecord>[]
  kickList: FromNight<InterruptRecord>[]
}

export function selectKicks(nights: readonly NightRecords<InterruptRecord>[], sideNoun?: string): KickSummary {
  const all = flatten(nights)
  const sides = new Map<string, KickSideSummary & { chances: Map<string, KickChances & { pullSet: Set<number> }> }>()

  const sideOf = (report: Report, record: InterruptRecord) => {
    const label = sideLabel(report, record.side, sideNoun)
    let side = sides.get(label)
    if (!side) {
      side = { label, tank: null, kicks: 0, wentOff: 0, players: [], chances: new Map() }
      sides.set(label, side)
    }
    if (!side.tank && record.side.tank !== null) side.tank = { key: playerKey(report, record.side.tank), report, player: record.side.tank }
    return side
  }
  const chance = (side: ReturnType<typeof sideOf>, report: Report, player: number, pull: number) => {
    const key = playerKey(report, player)
    let entry = side.chances.get(key)
    if (!entry) {
      entry = { key, report, player, kicked: 0, readyNotKicked: 0, pulls: [], pullSet: new Set() }
      side.chances.set(key, entry)
    }
    entry.pullSet.add(pull)
    return entry
  }

  for (const { report, record } of all) {
    const side = sideOf(report, record)
    if (record.kind === 'kick') {
      side.kicks += 1
      if (record.player !== null) chance(side, report, record.player, record.pull).kicked += 1
    } else {
      side.wentOff += 1
      for (const ready of record.ready) chance(side, report, ready.player, record.pull).readyNotKicked += 1
    }
  }

  const summaries: KickSideSummary[] = [...sides.values()]
    .map(({ chances, ...side }) => ({
      ...side,
      players: [...chances.values()]
        .map(({ pullSet, ...entry }) => ({ ...entry, pulls: [...pullSet].sort((a, b) => a - b) }))
        .sort((a, b) => b.readyNotKicked - a.readyNotKicked || b.kicked - a.kicked || compareNames(a.key, b.key)),
    }))
    .sort((a, b) => compareNames(a.label, b.label))

  const wentOffList = all.filter(({ record }) => record.kind === 'wentOff')
  const kickList = all.filter(({ record }) => record.kind === 'kick')
  return { kicks: kickList.length, wentOff: wentOffList.length, sides: summaries, wentOffList, kickList }
}
