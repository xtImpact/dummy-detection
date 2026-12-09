/** Selectors of the Similar player view (spec compare.md 11.3). Pure. */
import type { RosterPlayer, TopListEntry } from '../../contracts/api'
import { COMPARED_STATS } from './specs'

/** List entries that can be opened (not anonymous). */
export function openableEntries(entries: readonly TopListEntry[]): TopListEntry[] {
  return entries.filter((entry) => !entry.code.startsWith('a:'))
}

export const sameEntry = (a: Pick<TopListEntry, 'code' | 'fightId' | 'name'>, b: Pick<TopListEntry, 'code' | 'fightId' | 'name'>) =>
  a.code === b.code && a.fightId === b.fightId && a.name === b.name

/** Stats of a top player from the roster of their kill: their name and my spec. */
export function statsFromRoster(roster: readonly RosterPlayer[] | undefined, name: string, spec: string): Record<string, number> | null {
  const found = roster?.find((player) => player.name === name && player.spec === spec)
  return found && Object.keys(found.stats).length ? found.stats : null
}

export interface StatRow {
  label: string
  mine: number
  theirs: number
  /** mine − theirs */
  diff: number
}

const hasAll = (stats: Record<string, number> | null | undefined) =>
  !!stats && COMPARED_STATS.every((stat) => typeof stats[stat] === 'number')

/** Item level, Crit, Haste, Mastery; null when either side lacks stats. */
export function statRows(
  mine: { itemLevel: number; stats: Record<string, number> | null },
  theirs: { itemLevel: number; stats: Record<string, number> | null },
): StatRow[] | null {
  if (!hasAll(mine.stats) || !hasAll(theirs.stats)) return null
  const rows: StatRow[] = [{ label: 'Item level', mine: mine.itemLevel, theirs: theirs.itemLevel, diff: mine.itemLevel - theirs.itemLevel }]
  for (const stat of COMPARED_STATS) {
    const a = mine.stats![stat]
    const b = theirs.stats![stat]
    rows.push({ label: stat, mine: a, theirs: b, diff: a - b })
  }
  return rows
}
