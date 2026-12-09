/**
 * Talent comparison (spec compare.md 4): rows of a tree, pick rates, differences, node
 * verdicts, hero tree and build signature.
 */
import type { TalentNode, TalentPick, TalentTree } from '../../contracts/api'

export type Picks = ReadonlyMap<number, number>

/** entry id → points */
export function picksOf(talents: readonly TalentPick[]): Map<number, number> {
  const picks = new Map<number, number>()
  for (const pick of talents) picks.set(pick.entry, (picks.get(pick.entry) ?? 0) + pick.points)
  return picks
}

export interface TalentRow {
  /** unique row key */
  key: string
  node: TalentNode
  /** the row's first entry */
  entry: TalentNode['entries'][number]
  entryIds: number[]
  maxPoints: number
  mine: number
  /** share of list players with points > 0 */
  pickRate: number
  /** mean points over the list, non-takers as 0 */
  average: number
}

function pointsOf(picks: Picks, entryIds: readonly number[]): number {
  let sum = 0
  for (const id of entryIds) sum += picks.get(id) ?? 0
  return sum
}

/** One row per choice option, one per other node; nodes without entries give nothing. */
export function talentRows(tree: TalentTree, mine: Picks, others: readonly Picks[]): TalentRow[] {
  const list = others.filter((picks) => picks.size > 0)
  const rows: TalentRow[] = []
  const add = (node: TalentNode, entries: TalentNode['entries'], key: string) => {
    const entryIds = entries.map((entry) => entry.id)
    let takers = 0
    let total = 0
    for (const picks of list) {
      const points = pointsOf(picks, entryIds)
      if (points > 0) takers++
      total += points
    }
    rows.push({
      key,
      node,
      entry: entries[0],
      entryIds,
      maxPoints: node.maxPoints,
      mine: pointsOf(mine, entryIds),
      pickRate: list.length ? takers / list.length : 0,
      average: list.length ? total / list.length : 0,
    })
  }
  for (const node of tree.nodes) {
    if (!node.entries.length) continue
    if (node.choice) for (const entry of node.entries) add(node, [entry], `${node.id}:${entry.id}`)
    else add(node, node.entries, `${node.id}`)
  }
  return rows
}

export type DifferenceKind = 'missing' | 'unusual' | 'points'

export interface TalentDifference {
  kind: DifferenceKind
  row: TalentRow
}

/** Missing, unusual and other-points groups, each sorted, in that order. */
export function talentDifferences(rows: readonly TalentRow[]): TalentDifference[] {
  const missing = rows.filter((row) => row.mine === 0 && row.pickRate >= 0.5).sort((a, b) => b.pickRate - a.pickRate)
  const unusual = rows.filter((row) => row.mine > 0 && row.pickRate < 0.5).sort((a, b) => a.pickRate - b.pickRate)
  const points = rows
    .filter((row) => row.mine > 0 && row.pickRate >= 0.5 && Math.abs(row.mine - row.average) >= 0.5)
    .sort((a, b) => Math.abs(b.mine - b.average) - Math.abs(a.mine - a.average))
  return [
    ...missing.map((row) => ({ kind: 'missing' as const, row })),
    ...unusual.map((row) => ({ kind: 'unusual' as const, row })),
    ...points.map((row) => ({ kind: 'points' as const, row })),
  ]
}

export type NodeVerdict = 'missing' | 'neither' | 'unusual' | 'points' | 'match'

export function rowVerdict(row: Pick<TalentRow, 'mine' | 'pickRate' | 'average'>): NodeVerdict {
  if (row.mine === 0) return row.pickRate >= 0.5 ? 'missing' : 'neither'
  if (row.pickRate < 0.5) return 'unusual'
  if (Math.abs(row.mine - row.average) >= 0.5) return 'points'
  return 'match'
}

/** Hero tree of a pick set: a hero choice entry first, else the first hero node with a pick. */
export function heroTreeOf(tree: TalentTree, picks: Picks): string | null {
  for (const [entry, points] of picks) {
    if (points > 0 && tree.heroEntries[entry] !== undefined) return tree.heroEntries[entry]
  }
  for (const node of tree.nodes) {
    if (node.heroTree && node.entries.some((entry) => (picks.get(entry.id) ?? 0) > 0)) return node.heroTree
  }
  return null
}

/** Entry ids that count as build talents: hero and spec nodes, or every entry without nodes. */
export function buildEntryFilter(tree: TalentTree | null): (entry: number) => boolean {
  if (!tree || !tree.nodes.length) return () => true
  const ids = new Set<number>()
  for (const node of tree.nodes) {
    if (node.tree === 'class') continue
    for (const entry of node.entries) ids.add(entry.id)
  }
  return (entry) => ids.has(entry)
}

/** Sorted `entry:points` over build talents (hero and spec nodes only). */
export function buildSignature(tree: TalentTree, picks: Picks): string {
  const counts = buildEntryFilter(tree)
  const parts: string[] = []
  for (const [entry, points] of picks) if (points > 0 && counts(entry)) parts.push(`${entry}:${points}`)
  return parts.sort().join(',')
}

/** How many of the list have exactly my build signature. */
export function sameBuildCount(tree: TalentTree, mine: Picks, others: readonly Picks[]): number {
  const signature = buildSignature(tree, mine)
  return others.filter((picks) => picks.size > 0 && buildSignature(tree, picks) === signature).length
}

/** Hero trees of the list with counts, most common first (first seen on ties). */
export function heroTreeCounts(tree: TalentTree, others: readonly Picks[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const picks of others) {
    if (!picks.size) continue
    const name = heroTreeOf(tree, picks)
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
}
