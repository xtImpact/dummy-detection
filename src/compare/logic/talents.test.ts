import { describe, expect, it } from 'vitest'
import type { GearItem, TalentTree } from '../../contracts/api'
import { gearRows, similarity, slotGroup, statsPart } from './similarity'
import { roleOf, specIdOf, spaced } from './specs'
import {
  buildEntryFilter,
  heroTreeOf,
  picksOf,
  rowVerdict,
  sameBuildCount,
  talentDifferences,
  talentRows,
} from './talents'
import { compactAmount, daysKept, minSec, ordinal } from './format'

const tree: TalentTree = {
  heroEntries: { 900: 'Rider', 901: 'Deathbringer' },
  nodes: [
    { id: 1, tree: 'class', heroTree: null, x: 0, y: 0, maxPoints: 1, choice: false, entries: [{ id: 10, name: 'Grip', spellId: 1, icon: 'a' }], next: [2] },
    { id: 2, tree: 'class', heroTree: null, x: 0, y: 600, maxPoints: 2, choice: false, entries: [{ id: 20, name: 'Tough', spellId: 2, icon: 'b' }, { id: 21, name: 'Tougher', spellId: 3, icon: 'c' }], next: [] },
    { id: 3, tree: 'spec', heroTree: null, x: 0, y: 0, maxPoints: 1, choice: true, entries: [{ id: 30, name: 'Left', spellId: 4, icon: 'd' }, { id: 31, name: 'Right', spellId: 5, icon: 'e' }], next: [] },
    { id: 4, tree: 'hero', heroTree: 'Rider', x: 0, y: 0, maxPoints: 1, choice: false, entries: [{ id: 40, name: 'Mount', spellId: 6, icon: 'f' }], next: [] },
    { id: 5, tree: 'spec', heroTree: null, x: 0, y: 0, maxPoints: 1, choice: false, entries: [], next: [] },
  ],
}

describe('talent comparison', () => {
  const mine = picksOf([{ entry: 10, points: 1 }, { entry: 31, points: 1 }, { entry: 20, points: 1 }])
  const list = [
    picksOf([{ entry: 30, points: 1 }, { entry: 20, points: 1 }, { entry: 21, points: 1 }, { entry: 40, points: 1 }]),
    picksOf([{ entry: 30, points: 1 }, { entry: 20, points: 2 }, { entry: 10, points: 1 }]),
    picksOf([{ entry: 31, points: 1 }, { entry: 20, points: 2 }]),
    new Map(),
  ]

  it('makes one row per choice option and one per other node, none for empty nodes', () => {
    const rows = talentRows(tree, mine, list)
    expect(rows.map((r) => r.key)).toEqual(['1', '2', '3:30', '3:31', '4'])
    const tough = rows[1]
    expect(tough.mine).toBe(1)
    expect(tough.pickRate).toBe(1) // players without talents are dropped
    expect(tough.average).toBe(2)
    expect(rows[0].pickRate).toBeCloseTo(1 / 3)
  })

  it('groups differences: missing, unusual, other points', () => {
    const diffs = talentDifferences(talentRows(tree, mine, list))
    expect(diffs.map((d) => [d.kind, d.row.key])).toEqual([
      ['missing', '3:30'],
      ['unusual', '1'],
      ['unusual', '3:31'],
      ['points', '2'],
    ])
  })

  it('node verdicts', () => {
    expect(rowVerdict({ mine: 0, pickRate: 0.5, average: 1 })).toBe('missing')
    expect(rowVerdict({ mine: 0, pickRate: 0.4, average: 1 })).toBe('neither')
    expect(rowVerdict({ mine: 1, pickRate: 0.4, average: 1 })).toBe('unusual')
    expect(rowVerdict({ mine: 1, pickRate: 0.9, average: 1.6 })).toBe('points')
    expect(rowVerdict({ mine: 1, pickRate: 0.9, average: 1.4 })).toBe('match')
  })

  it('hero tree: a hero choice entry first, else the first hero node with a pick', () => {
    expect(heroTreeOf(tree, picksOf([{ entry: 901, points: 1 }, { entry: 40, points: 1 }]))).toBe('Deathbringer')
    expect(heroTreeOf(tree, picksOf([{ entry: 40, points: 1 }]))).toBe('Rider')
    expect(heroTreeOf(tree, mine)).toBeNull()
  })

  it('same build counts only hero and spec talents', () => {
    const same = picksOf([{ entry: 31, points: 1 }, { entry: 20, points: 2 }])
    expect(sameBuildCount(tree, mine, [same, ...list])).toBe(2)
    expect(buildEntryFilter(null)(10)).toBe(true)
    expect(buildEntryFilter(tree)(10)).toBe(false)
    expect(buildEntryFilter(tree)(40)).toBe(true)
  })
})

describe('similarity', () => {
  const item = (slot: number, id: number): GearItem => ({ slot, id, name: '', icon: '', itemLevel: 0 })
  const me = {
    gear: [item(0, 1), item(12, 7), item(13, 8), item(15, 9), item(3, 99)],
    itemLevel: 280,
    talents: [{ entry: 30, points: 1 }, { entry: 10, points: 1 }, { entry: 40, points: 2 }],
    stats: { Crit: 100, Haste: 200, Mastery: 100 },
  }

  it('weighs trinkets and weapons double, takes rings and trinkets in either slot', () => {
    const other = { gear: [item(0, 1), item(12, 8), item(15, 5), item(3, 99)], itemLevel: 284, talents: [{ entry: 30, points: 1 }, { entry: 40, points: 1 }], stats: { Crit: 120, Haste: 180, Mastery: 100 } }
    const s = similarity(me, other, buildEntryFilter(tree))
    expect(s.comparableItems).toBe(4)
    expect(s.sharedItems).toBe(2)
    expect(s.sharedTrinkets).toBe(1)
    expect(s.gear).toBeCloseTo(3 / 7)
    expect(s.itemLevel).toBeCloseTo(0.5)
    expect(s.itemLevelDiff).toBe(4)
    expect(s.talents).toBeCloseTo(2 / 3)
    expect(s.stats).toBeCloseTo(1 - (2 * 40) / 400)
    expect(s.score).toBeCloseTo((3 / 7) * 0.3 + 0.5 * 0.15 + (2 / 3) * 0.25 + 0.8 * 0.3)
    const noStats = similarity(me, { ...other, stats: null }, buildEntryFilter(tree))
    expect(noStats.stats).toBeNull()
    expect(noStats.score).toBeCloseTo(((3 / 7) * 0.3 + 0.5 * 0.15 + (2 / 3) * 0.25) / 0.7)
    expect(similarity(me, other, buildEntryFilter(tree), false).stats).toBeNull()
  })

  it('stats need all three on both sides', () => {
    expect(statsPart({ Crit: 1, Haste: 1 }, { Crit: 1, Haste: 1, Mastery: 1 })).toBeNull()
    expect(statsPart({ Crit: 0, Haste: 0, Mastery: 0 }, { Crit: 1, Haste: 1, Mastery: 1 })).toBeNull()
    expect(statsPart({ Crit: 100, Haste: 0, Mastery: 0 }, { Crit: 0, Haste: 0, Mastery: 0 })).toBe(0)
    expect(slotGroup(11)).toBe(10)
  })

  it('gear rows swap the reference ring or trinket when worn in the other slot', () => {
    const rows = gearRows([item(12, 7), item(13, 8)], [item(12, 8), item(13, 6), item(0, 3)])
    expect(rows.map((r) => [r.slot, r.mine?.id ?? null, r.theirs?.id ?? null, r.same])).toEqual([
      [0, null, 3, false],
      [12, 7, 6, false],
      [13, 8, 8, true],
    ])
  })
})

describe('tables and formats', () => {
  it('roles and spec ids', () => {
    expect(roleOf('DeathKnight', 'Blood')).toBe('tank')
    expect(roleOf('Death Knight', 'Frost')).toBe('dps')
    expect(roleOf('Evoker', 'Preservation')).toBe('healer')
    expect(specIdOf('Hunter', 'Beast Mastery')).toBe(253)
    expect(specIdOf('Hunter', 'Nope')).toBe(0)
    expect(spaced('BeastMastery')).toBe('Beast Mastery')
  })

  it('ordinals, including 21st to 23rd', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th',
    ])
  })

  it('compact amounts, m:ss and days kept', () => {
    expect([950.4, 1234, 12_345, 4_560_000, 1_230_000_000].map(compactAmount)).toEqual(['950', '1.2k', '12k', '4.56m', '1.23b'])
    expect(minSec(61_999)).toBe('1:01')
    expect(daysKept(1000 + 86_400_000 * 2.1, 1000)).toBe(3)
    expect(daysKept(0, 1000)).toBe(1)
  })
})
