/**
 * Alignment (spec compare.md 7.4): both sides are compared at the same time since the pull
 * (or since a window started) and only while alive. Produces the weight of every moment.
 */
import type { Moment, Side } from './side'
import { clip, contains, overlap, shift, subtract, totalLength, union, type Interval } from './stats'

export interface Segment {
  myPull: number
  myStart: number
  theirPull: number
  theirStart: number
  /** Infinity for whole pulls */
  length: number
  /** window number from 1; null for whole pulls */
  window: number | null
}

/** Whole pulls: each of my pulls from 0 with its counterpart. */
export function wholePullSegments(pairs: readonly { mine: number; theirs: number }[]): Segment[] {
  return pairs.map((pair) => ({
    myPull: pair.mine,
    myStart: 0,
    theirPull: pair.theirs,
    theirStart: 0,
    length: Number.POSITIVE_INFINITY,
    window: null,
  }))
}

/** k-th window of mine with the k-th of theirs; `only` keeps one window number. */
export function windowSegments(
  pairs: readonly { mine: number; theirs: number; myWindows: readonly Interval[]; theirWindows: readonly Interval[] }[],
  only: number | null = null,
): Segment[] {
  const out: Segment[] = []
  for (const pair of pairs) {
    pair.myWindows.forEach((mine, k) => {
      const theirs = pair.theirWindows[k]
      if (!theirs || (only !== null && only !== k + 1)) return
      out.push({
        myPull: pair.mine,
        myStart: mine.start,
        theirPull: pair.theirs,
        theirStart: theirs.start,
        length: Math.min(mine.end - mine.start, theirs.end - theirs.start),
        window: k + 1,
      })
    })
  }
  return out
}

export interface Part {
  segment: Segment
  intervals: Interval[]
}

export interface Alignment {
  /** shortened segments (step 1) */
  segments: Segment[]
  parts: Part[]
  bloodlustOut: boolean
  bloodlustDiffers: boolean
  /** parts that would remain with Bloodlust left out (for the "lost to Bloodlust" note) */
  partsWithoutBloodlust: Part[]
  included: Map<number, Interval[]>
  share: number
  steps: Map<number, { t: number; w: number }[]>
  myExposure: number
  theirExposure: number
  window: number
}

function shorten(segments: readonly Segment[], mine: Side, theirs: Side): Segment[] {
  const out: Segment[] = []
  for (const segment of segments) {
    const myAlive = mine.pulls[segment.myPull]?.alive ?? 0
    const theirAlive = theirs.pulls[segment.theirPull]?.alive ?? 0
    const length = Math.min(segment.length, myAlive - segment.myStart, theirAlive - segment.theirStart)
    if (length > 0) out.push({ ...segment, length })
  }
  return out
}

function theirBloodlust(theirs: Side, segment: Segment): Interval[] {
  return shift(theirs.pulls[segment.theirPull]?.bloodlust ?? [], segment.myStart - segment.theirStart)
}

function partsOf(segments: readonly Segment[], mine: Side, theirs: Side, leaveOut: boolean): Part[] {
  const parts: Part[] = []
  for (const segment of segments) {
    const span = { start: segment.myStart, end: segment.myStart + segment.length }
    const holes = leaveOut ? [...(mine.pulls[segment.myPull]?.bloodlust ?? []), ...theirBloodlust(theirs, segment)] : []
    const intervals = subtract(span, holes)
    if (intervals.length) parts.push({ segment, intervals })
  }
  return parts
}

function bloodlustDiffers(segments: readonly Segment[], mine: Side, theirs: Side): boolean {
  let myTotal = 0
  let theirTotal = 0
  let both = 0
  for (const segment of segments) {
    const span = { start: segment.myStart, end: segment.myStart + segment.length }
    const a = clip(mine.pulls[segment.myPull]?.bloodlust ?? [], span)
    const b = clip(theirBloodlust(theirs, segment), span)
    myTotal += totalLength(a)
    theirTotal += totalLength(b)
    for (const x of a) for (const y of b) both += overlap(x, y)
  }
  const max = Math.max(myTotal, theirTotal)
  return max > 0 && both < max / 2
}

/**
 * `bloodlust`: the user's choice (true = leave it out), or null for automatic. A forced
 * decision (from the casts alignment) is passed the same way.
 */
export function align(segments: readonly Segment[], mine: Side, theirs: Side, bloodlust: boolean | null): Alignment {
  const shortened = shorten(segments, mine, theirs)
  const withOut = partsOf(shortened, mine, theirs, true)
  const differs = bloodlustDiffers(shortened, mine, theirs)
  const leaveOut = bloodlust ?? (differs && withOut.length > 0)
  const parts = leaveOut ? withOut : partsOf(shortened, mine, theirs, false)

  const included = new Map<number, Interval[]>()
  for (const part of parts) {
    included.set(part.segment.myPull, [...(included.get(part.segment.myPull) ?? []), ...part.intervals])
  }
  for (const [pull, list] of included) included.set(pull, union(list))
  const share = parts.length ? 1 / parts.length : 1

  const byTheirPull = new Map<number, Interval[][]>()
  for (const part of parts) {
    const moved = shift(part.intervals, part.segment.theirStart - part.segment.myStart)
    byTheirPull.set(part.segment.theirPull, [...(byTheirPull.get(part.segment.theirPull) ?? []), moved])
  }
  const steps = new Map<number, { t: number; w: number }[]>()
  for (const [pull, groups] of byTheirPull) {
    const edges = new Set<number>([0])
    for (const group of groups) for (const i of group) edges.add(i.start).add(i.end)
    const sorted = [...edges].sort((a, b) => a - b)
    steps.set(
      pull,
      sorted.map((t) => ({ t, w: groups.filter((group) => group.some((i) => contains(i, t))).length * share })),
    )
  }

  let myExposure = 0
  for (const list of included.values()) myExposure += totalLength(list)
  let window = 0
  for (const part of parts) for (const i of part.intervals) window = Math.max(window, i.end - part.segment.myStart)

  return {
    segments: shortened,
    parts,
    bloodlustOut: leaveOut,
    bloodlustDiffers: differs,
    partsWithoutBloodlust: withOut,
    included,
    share,
    steps,
    myExposure,
    theirExposure: myExposure * share,
    window,
  }
}

export function myWeight(alignment: Alignment, pull: number, t: number): number {
  return (alignment.included.get(pull) ?? []).some((i) => contains(i, t)) ? 1 : 0
}

export function theirWeight(alignment: Alignment, pull: number, t: number): number {
  const steps = alignment.steps.get(pull)
  if (!steps) return 0
  let w = 0
  for (const step of steps) {
    if (step.t <= t) w = step.w
    else break
  }
  return w
}

export type Who = 'mine' | 'theirs'

export function weightOf(alignment: Alignment, who: Who, pull: number, t: number): number {
  return who === 'mine' ? myWeight(alignment, pull, t) : theirWeight(alignment, pull, t)
}

/** Is the moment inside a segment of that side and pull (lists)? Whole pulls: always. */
export function inSegments(alignment: Alignment, who: Who, moment: Pick<Moment, 'pull' | 't'>): boolean {
  return alignment.segments.some((segment) => {
    const pull = who === 'mine' ? segment.myPull : segment.theirPull
    if (pull !== moment.pull) return false
    if (segment.window === null) return true
    const start = who === 'mine' ? segment.myStart : segment.theirStart
    return start <= moment.t && moment.t < start + segment.length
  })
}

/** Compared ranges of a side and pull with their weight (for uptimes). */
export function weightedRanges(alignment: Alignment, who: Who, pull: number): { start: number; end: number; w: number }[] {
  if (who === 'mine') return (alignment.included.get(pull) ?? []).map((i) => ({ ...i, w: 1 }))
  const steps = alignment.steps.get(pull) ?? []
  const out: { start: number; end: number; w: number }[] = []
  for (let i = 0; i + 1 < steps.length; i++) if (steps[i].w > 0) out.push({ start: steps[i].t, end: steps[i + 1].t, w: steps[i].w })
  return out
}
