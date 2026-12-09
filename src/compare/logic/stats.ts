/** Statistics and interval helpers (spec compare.md 7.1, 7.3). */

export function mean(values: readonly number[]): number {
  if (!values.length) return 0
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

/** Sample variance (n − 1); 0 for n ≤ 1. */
export function variance(values: readonly number[]): number {
  if (values.length <= 1) return 0
  const m = mean(values)
  let sum = 0
  for (const v of values) sum += (v - m) ** 2
  return sum / (values.length - 1)
}

/** z of two shares with a pooled error; 0 when the error is 0. */
export function twoShareZ(p1: number, n1: number, p0: number, n0: number): number {
  if (n1 + n0 <= 0 || n1 <= 0 || n0 <= 0) return 0
  const pooled = (p1 * n1 + p0 * n0) / (n1 + n0)
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n0))
  return error === 0 ? 0 : (p1 - p0) / error
}

/** Welch t of two means from their variances and counts. */
export function welchFrom(m1: number, v1: number, n1: number, m0: number, v0: number, n0: number): number {
  if (m1 === m0) return 0
  const error = Math.sqrt((n1 > 0 ? v1 / n1 : 0) + (n0 > 0 ? v0 / n0 : 0))
  const difference = m1 - m0
  if (error === 0 || !Number.isFinite(error)) return difference > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY
  return difference / error
}

export function welch(a: readonly number[], b: readonly number[]): number {
  return welchFrom(mean(a), variance(a), a.length, mean(b), variance(b), b.length)
}

/** Kish effective sample size of weights. */
export function kish(weights: readonly number[]): number {
  let sum = 0
  let squares = 0
  for (const w of weights) {
    sum += w
    squares += w * w
  }
  return squares === 0 ? 0 : (sum * sum) / squares
}

export type Level = 'strong' | 'likely'

export function levelOf(distance: number): Level {
  return Math.abs(distance) >= 3 ? 'strong' : 'likely'
}

// ---------------------------------------------------------------- intervals

export interface Interval {
  start: number
  end: number
}

/** Sorted, merged (touching ones too), empty ones dropped. */
export function union(intervals: readonly Interval[]): Interval[] {
  const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start)
  const out: Interval[] = []
  for (const i of sorted) {
    const last = out[out.length - 1]
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end)
    else out.push({ start: i.start, end: i.end })
  }
  return out
}

/** `interval` minus the holes. */
export function subtract(interval: Interval, holes: readonly Interval[]): Interval[] {
  let pieces: Interval[] = interval.end > interval.start ? [{ ...interval }] : []
  for (const hole of union(holes)) {
    const next: Interval[] = []
    for (const piece of pieces) {
      if (hole.end <= piece.start || hole.start >= piece.end) {
        next.push(piece)
        continue
      }
      if (hole.start > piece.start) next.push({ start: piece.start, end: hole.start })
      if (hole.end < piece.end) next.push({ start: hole.end, end: piece.end })
    }
    pieces = next
  }
  return pieces
}

export function overlap(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start))
}

export function totalLength(intervals: readonly Interval[]): number {
  let sum = 0
  for (const i of intervals) sum += Math.max(0, i.end - i.start)
  return sum
}

export function contains(i: Interval, t: number): boolean {
  return i.start <= t && t < i.end
}

export function clip(intervals: readonly Interval[], to: Interval): Interval[] {
  const out: Interval[] = []
  for (const i of intervals) {
    const start = Math.max(i.start, to.start)
    const end = Math.min(i.end, to.end)
    if (end > start) out.push({ start, end })
  }
  return out
}

export function shift(intervals: readonly Interval[], by: number): Interval[] {
  return intervals.map((i) => ({ start: i.start + by, end: i.end + by }))
}
