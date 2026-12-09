/**
 * Similarity of another player to me, 0..1 (spec compare.md 5), and the gear rows of the
 * Similar player view (spec 11.3).
 */
import type { GearItem, Similarity, TalentPick } from '../../contracts/api'
import { COMPARED_SLOTS, COMPARED_STATS } from './specs'

export interface SimilarityInput {
  gear: readonly GearItem[]
  itemLevel: number
  talents: readonly TalentPick[]
  /** null or empty = no stats */
  stats: Record<string, number> | null
}

const WEIGHTS = { gear: 0.3, itemLevel: 0.15, talents: 0.25, stats: 0.3 }

/** Rings and trinkets may sit in either slot. */
export function slotGroup(slot: number): number {
  if (slot === 11) return 10
  if (slot === 13) return 12
  return slot
}

function itemWeight(slot: number): number {
  return slot === 12 || slot === 13 || slot === 15 || slot === 16 ? 2 : 1
}

function comparable(gear: readonly GearItem[]): GearItem[] {
  return gear.filter((item) => item.id > 0 && COMPARED_SLOTS.has(item.slot))
}

/** Crit/Haste/Mastery part, null unless both have all three and mine add up to more than 0. */
export function statsPart(mine: Record<string, number> | null, other: Record<string, number> | null): number | null {
  if (!mine || !other) return null
  if (!COMPARED_STATS.every((stat) => typeof mine[stat] === 'number' && typeof other[stat] === 'number')) return null
  const total = COMPARED_STATS.reduce((sum, stat) => sum + mine[stat], 0)
  if (total === 0) return null
  const diff = COMPARED_STATS.reduce((sum, stat) => sum + Math.abs(mine[stat] - other[stat]), 0)
  return 1 - Math.min((2 * diff) / total, 1)
}

/** `counts`: entry ids that count as build talents (spec 2.10 step 3). */
export function similarity(
  me: SimilarityInput,
  other: SimilarityInput,
  counts: (entry: number) => boolean,
  withStats = true,
): Similarity {
  const mine = comparable(me.gear)
  const theirs = new Set(comparable(other.gear).map((item) => `${slotGroup(item.slot)}:${item.id}`))
  let sharedWeight = 0
  let allWeight = 0
  let sharedItems = 0
  let sharedTrinkets = 0
  for (const item of mine) {
    const weight = itemWeight(item.slot)
    allWeight += weight
    if (theirs.has(`${slotGroup(item.slot)}:${item.id}`)) {
      sharedWeight += weight
      sharedItems++
      if (item.slot === 12 || item.slot === 13) sharedTrinkets++
    }
  }
  const gear = allWeight > 0 ? sharedWeight / allWeight : 0
  const itemLevel = 1 - Math.min(Math.abs(other.itemLevel - me.itemLevel) / 8, 1)

  const myPoints = new Map<number, number>()
  const theirPoints = new Map<number, number>()
  for (const pick of me.talents) if (counts(pick.entry)) myPoints.set(pick.entry, (myPoints.get(pick.entry) ?? 0) + pick.points)
  for (const pick of other.talents) if (counts(pick.entry)) theirPoints.set(pick.entry, (theirPoints.get(pick.entry) ?? 0) + pick.points)
  let common = 0
  let all = 0
  for (const entry of new Set([...myPoints.keys(), ...theirPoints.keys()])) {
    const a = myPoints.get(entry) ?? 0
    const b = theirPoints.get(entry) ?? 0
    common += Math.min(a, b)
    all += Math.max(a, b)
  }
  const talents = all > 0 ? common / all : 0
  const stats = withStats ? statsPart(me.stats, other.stats) : null

  let numerator = gear * WEIGHTS.gear + itemLevel * WEIGHTS.itemLevel + talents * WEIGHTS.talents
  let denominator = WEIGHTS.gear + WEIGHTS.itemLevel + WEIGHTS.talents
  if (stats !== null) {
    numerator += stats * WEIGHTS.stats
    denominator += WEIGHTS.stats
  }
  return {
    score: numerator / denominator,
    gear,
    itemLevel,
    talents,
    stats,
    sharedItems,
    comparableItems: mine.length,
    sharedTrinkets,
    itemLevelDiff: other.itemLevel - me.itemLevel,
  }
}

export interface GearRow {
  slot: number
  mine: GearItem | null
  theirs: GearItem | null
  same: boolean
}

/**
 * One row per compared slot that either side fills, in slot order. When the reference wears
 * my ring or trinket in the other slot, their two are swapped for display.
 */
export function gearRows(mine: readonly GearItem[], theirs: readonly GearItem[]): GearRow[] {
  const bySlot = (gear: readonly GearItem[]) => {
    const map = new Map<number, GearItem>()
    for (const item of gear) if (item.id > 0 && COMPARED_SLOTS.has(item.slot) && !map.has(item.slot)) map.set(item.slot, item)
    return map
  }
  const my = bySlot(mine)
  const their = bySlot(theirs)
  for (const [a, b] of [
    [10, 11],
    [12, 13],
  ]) {
    const myA = my.get(a)
    const myB = my.get(b)
    const theirA = their.get(a)
    const theirB = their.get(b)
    if (!theirA || !theirB || theirA.id === theirB.id) continue
    if ((myA && myA.id === theirB.id) || (myB && myB.id === theirA.id)) {
      their.set(a, theirB)
      their.set(b, theirA)
    }
  }
  const rows: GearRow[] = []
  for (const slot of [...COMPARED_SLOTS].sort((x, y) => x - y)) {
    const m = my.get(slot) ?? null
    const t = their.get(slot) ?? null
    if (!m && !t) continue
    rows.push({ slot, mine: m, theirs: t, same: !!m && !!t && m.id === t.id })
  }
  return rows
}
