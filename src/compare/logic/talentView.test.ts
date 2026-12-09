import { describe, expect, it } from 'vitest'
import type { RosterPlayer, TalentTree } from '../../contracts/api'
import { openableEntries, statRows, statsFromRoster } from './similarView'
import { nodeViews, partNodes, talentSummary, treeLabel, treeLayout } from './talentView'
import { picksOf } from './talents'

const tree: TalentTree = {
  heroEntries: { 900: 'Rider' },
  nodes: [
    { id: 1, tree: 'class', heroTree: null, x: 1200, y: 600, maxPoints: 1, choice: false, entries: [{ id: 10, name: 'Grip', spellId: 1, icon: 'a' }], next: [2] },
    { id: 2, tree: 'class', heroTree: null, x: 1800, y: 1800, maxPoints: 1, choice: false, entries: [{ id: 20, name: 'Tough', spellId: 2, icon: 'b' }], next: [] },
    { id: 3, tree: 'spec', heroTree: null, x: 0, y: 0, maxPoints: 1, choice: true, entries: [{ id: 30, name: 'Left', spellId: 4, icon: 'd' }, { id: 31, name: 'Right', spellId: 5, icon: 'e' }], next: [] },
    { id: 4, tree: 'hero', heroTree: 'Rider', x: 0, y: 0, maxPoints: 1, choice: false, entries: [{ id: 40, name: 'Mount', spellId: 6, icon: 'f' }], next: [] },
    { id: 5, tree: 'hero', heroTree: 'Walker', x: 0, y: 0, maxPoints: 1, choice: false, entries: [{ id: 50, name: 'Walk', spellId: 7, icon: 'g' }], next: [] },
  ],
}

describe('talent view', () => {
  const mine = picksOf([{ entry: 10, points: 1 }, { entry: 31, points: 1 }, { entry: 40, points: 1 }])
  const list = [
    picksOf([{ entry: 30, points: 1 }, { entry: 20, points: 1 }, { entry: 40, points: 1 }]),
    picksOf([{ entry: 30, points: 1 }, { entry: 20, points: 1 }, { entry: 50, points: 1 }]),
    picksOf([{ entry: 31, points: 1 }, { entry: 10, points: 1 }, { entry: 40, points: 1 }]),
    new Map(),
  ]

  it('summarises hero trees, same builds and differences', () => {
    const s = talentSummary(tree, mine, list)
    expect(s.listSize).toBe(3)
    expect(s.myHero).toBe('Rider')
    expect(s.heroShared).toBe(2)
    expect(s.otherHeroes).toEqual([{ name: 'Walker', count: 1 }])
    expect(s.sameBuild).toBe(1)
    expect(s.differences.map((d) => [d.kind, d.row.key])).toEqual([
      ['missing', '2'],
      ['missing', '3:30'],
      ['unusual', '1'],
      ['unusual', '3:31'],
    ])
    expect([s.specHeroDifferences, s.classDifferences]).toEqual([2, 2])
  })

  it('shows the option I took, else the most picked one', () => {
    const views = nodeViews(talentSummary(tree, picksOf([{ entry: 10, points: 1 }]), list).rows)
    const choice = views.get(3)!
    expect(choice.taken).toBe(false)
    expect(choice.shown.entry.id).toBe(30)
    expect(choice.verdict).toBe('missing')
    expect(choice.others.map((r) => r.entry.id)).toEqual([31])
    expect(views.get(1)!.verdict).toBe('unusual')
  })

  it('lays out nodes at 46 px per column and 56 px per row; the hero part only shows my hero tree', () => {
    const layout = treeLayout(partNodes(tree, 'class', null))
    expect(layout.at.get(1)).toEqual({ x: 0, y: 0 })
    expect(layout.at.get(2)).toEqual({ x: 46, y: 112 })
    expect(partNodes(tree, 'hero', 'Rider').map((n) => n.id)).toEqual([4])
    expect(treeLabel(tree.nodes[3])).toBe('Rider')
    expect(treeLabel(tree.nodes[0])).toBe('Class')
  })
})

describe('similar view', () => {
  it('reads stats rows and stats from a roster', () => {
    const roster = [{ name: 'Zed', spec: 'Fire', stats: { Crit: 1, Haste: 2, Mastery: 3 } }] as unknown as RosterPlayer[]
    expect(statsFromRoster(roster, 'Zed', 'Fire')).toEqual({ Crit: 1, Haste: 2, Mastery: 3 })
    expect(statsFromRoster(roster, 'Zed', 'Frost')).toBeNull()
    const rows = statRows({ itemLevel: 280, stats: { Crit: 10, Haste: 5, Mastery: 1 } }, { itemLevel: 282, stats: { Crit: 7, Haste: 5, Mastery: 2 } })
    expect(rows?.map((r) => [r.label, r.diff])).toEqual([
      ['Item level', -2],
      ['Crit', 3],
      ['Haste', 0],
      ['Mastery', -1],
    ])
    expect(statRows({ itemLevel: 1, stats: {} }, { itemLevel: 1, stats: { Crit: 1, Haste: 1, Mastery: 1 } })).toBeNull()
    expect(openableEntries([{ code: 'a:x' }, { code: 'Abc' }] as never).length).toBe(1)
  })
})
