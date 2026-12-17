/** Searches in time-sorted event lists (an attempt's `events`, `lowHealthHits`, events grouped by target). */
import type { WclEvent } from '../../contracts/wcl'

/** The events of a time-sorted list with from ≤ time ≤ to, in list order. */
export function eventsBetween(sorted: readonly WclEvent[] | undefined, from: number, to: number): WclEvent[] {
  if (!sorted) return []
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid].timestamp < from) lo = mid + 1
    else hi = mid
  }
  let end = lo
  while (end < sorted.length && sorted[end].timestamp <= to) end++
  return sorted.slice(lo, end)
}
