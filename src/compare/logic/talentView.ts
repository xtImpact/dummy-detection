/**
 * Selectors of the Talents view (spec compare.md 11.2): the tiles, the node views of the
 * tree drawing and its layout. Pure.
 */
import type { TalentNode, TalentTree } from '../../contracts/api'
import {
  heroTreeCounts,
  heroTreeOf,
  rowVerdict,
  sameBuildCount,
  talentDifferences,
  talentRows,
  type NodeVerdict,
  type Picks,
  type TalentDifference,
  type TalentRow,
} from './talents'

export interface TalentSummary {
  rows: TalentRow[]
  differences: TalentDifference[]
  myHero: string | null
  /** list players (with talents) sharing my hero tree, and the list size */
  heroShared: number
  listSize: number
  /** the other hero trees of the list with counts */
  otherHeroes: { name: string; count: number }[]
  sameBuild: number
  /** differences in spec and hero trees / in the class tree */
  specHeroDifferences: number
  classDifferences: number
}

export function talentSummary(tree: TalentTree, mine: Picks, others: readonly Picks[]): TalentSummary {
  const list = others.filter((picks) => picks.size > 0)
  const rows = talentRows(tree, mine, list)
  const differences = talentDifferences(rows)
  const myHero = heroTreeOf(tree, mine)
  const counts = heroTreeCounts(tree, list)
  const heroShared = myHero ? (counts.find((c) => c.name === myHero)?.count ?? 0) : 0
  const classDifferences = differences.filter((d) => d.row.node.tree === 'class').length
  return {
    rows,
    differences,
    myHero,
    heroShared,
    listSize: list.length,
    otherHeroes: counts.filter((c) => c.name !== myHero),
    sameBuild: sameBuildCount(tree, mine, list),
    specHeroDifferences: differences.length - classDifferences,
    classDifferences,
  }
}

/** Where a talent lives: its hero tree's name, else "Class" or "Spec". */
export function treeLabel(node: TalentNode): string {
  if (node.heroTree) return node.heroTree
  return node.tree === 'class' ? 'Class' : node.tree === 'spec' ? 'Spec' : 'Hero'
}

export interface NodeView {
  node: TalentNode
  /** the option I took, else the most picked one (first on ties) */
  shown: TalentRow
  others: TalentRow[]
  taken: boolean
  verdict: NodeVerdict
}

/** One view per node that has rows. */
export function nodeViews(rows: readonly TalentRow[]): Map<number, NodeView> {
  const byNode = new Map<number, TalentRow[]>()
  for (const row of rows) byNode.set(row.node.id, [...(byNode.get(row.node.id) ?? []), row])
  const out = new Map<number, NodeView>()
  for (const [id, list] of byNode) {
    const taken = list.find((row) => row.mine > 0)
    let shown = taken ?? list[0]
    if (!taken) for (const row of list) if (row.pickRate > shown.pickRate) shown = row
    out.set(id, {
      node: list[0].node,
      shown,
      others: list.filter((row) => row !== shown),
      taken: !!taken,
      verdict: rowVerdict(shown),
    })
  }
  return out
}

export type TreePart = 'class' | 'hero' | 'spec'

/** Nodes of one part of the tree; the hero part shows only my hero tree. */
export function partNodes(tree: TalentTree, part: TreePart, heroTree: string | null): TalentNode[] {
  return tree.nodes.filter((node) => node.tree === part && (part !== 'hero' || node.heroTree === heroTree))
}

export const COLUMN_PX = 46
export const ROW_PX = 56
const UNIT = 600

/** Pixel positions from Raidbots coordinates (600 units between neighbours). */
export function treeLayout(nodes: readonly TalentNode[]): { at: Map<number, { x: number; y: number }>; width: number; height: number } {
  const at = new Map<number, { x: number; y: number }>()
  if (!nodes.length) return { at, width: 0, height: 0 }
  const minX = Math.min(...nodes.map((n) => n.x))
  const minY = Math.min(...nodes.map((n) => n.y))
  let width = 0
  let height = 0
  for (const node of nodes) {
    const x = ((node.x - minX) / UNIT) * COLUMN_PX
    const y = ((node.y - minY) / UNIT) * ROW_PX
    at.set(node.id, { x, y })
    width = Math.max(width, x)
    height = Math.max(height, y)
  }
  return { at, width, height }
}
