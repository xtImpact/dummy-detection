/**
 * Sidebar pull selection and the max-deaths stepper (architecture 8.3, rulings screens 3 and 4).
 * Pure functions.
 */
import { MAX_DEATHS_LIMIT } from '../contracts/scope'
import type { PullSummary } from '../contracts/report'
import { normalisePulls } from './route'

export interface ChipClick {
  /** the clicked pull number */
  n: number
  shift: boolean
  /** the chip clicked before this one (start of a shift range) */
  anchor: number | null
}

/**
 * The selection after a chip click. A plain click toggles the chip. A shift-click turns on
 * every pull from the anchor chip to this one. No chip on = null (every pull).
 */
export function toggleChip(
  selected: readonly number[] | null,
  click: ChipClick,
  allPulls: readonly number[],
): { pulls: number[] | null; anchor: number } {
  const current = new Set(selected ?? [])
  if (click.shift && click.anchor !== null && click.anchor !== click.n) {
    const low = Math.min(click.anchor, click.n)
    const high = Math.max(click.anchor, click.n)
    for (const n of allPulls) if (n >= low && n <= high) current.add(n)
  } else if (current.has(click.n)) current.delete(click.n)
  else current.add(click.n)
  const pulls = normalisePulls([...current])
  return { pulls: pulls.length > 0 ? pulls : null, anchor: click.n }
}

/** The non-kill pull with the lowest end-of-pull boss %; the earlier pull on a tie. */
export function bestWipe(pulls: readonly PullSummary[]): number | null {
  let best: PullSummary | null = null
  for (const pull of pulls) {
    if (pull.kill) continue
    if (best === null || pull.bossPct < best.bossPct || (pull.bossPct === best.bossPct && pull.n < best.n)) best = pull
  }
  return best?.n ?? null
}

/** One step of the max-deaths stepper: 0…10, `+` at 10 gives any (null), `−` at any gives 10. */
export function stepMaxDeaths(value: number | null, direction: 1 | -1): number | null {
  if (value === null) return direction < 0 ? MAX_DEATHS_LIMIT : null
  if (direction > 0) return value >= MAX_DEATHS_LIMIT ? null : value + 1
  return Math.max(0, value - 1)
}

/** "All 33 pulls" or "3 of 33 pulls" (folded pull block, top-bar pill). */
export function pullSelectionText(selected: readonly number[] | null, total: number): string {
  if (selected === null || selected.length === 0) return total === 1 ? '1 pull' : `All ${total} pulls`
  return `${selected.length} of ${total} pulls`
}

