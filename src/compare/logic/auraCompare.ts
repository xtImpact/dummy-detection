/** One aura at one ability, both sides (spec compare.md 7.8). */
import type { WeightedMoment, Verdict } from './rows'
import type { Identity } from './side'
import { kish, levelOf, twoShareZ, welchFrom } from './stats'

export interface AuraSideStats {
  /** the side has this aura at all */
  present: boolean
  n: number
  nEff: number
  upShare: number
  /** stack bin → weighted share */
  histogram: Map<number, number>
  /** stack bin → mean attributed amount (unweighted) and count, casts with hits only */
  amountByBin: Map<number, { mean: number; count: number }>
  stackMean: number | null
  stackN: number
  stackVariance: number
  lowShare: number | null
}

export interface AuraComparison {
  identity: Identity
  maxStacks: number
  lowMark: number | null
  bins: number[]
  mine: AuraSideStats
  theirs: AuraSideStats
  verdict: Verdict
}

/** Stack bin of s (spec 7.8). */
export function stackBin(s: number, maxStacks: number): number {
  if (s <= 0) return 0
  if (maxStacks <= 7) return s
  const width = Math.max(2, Math.ceil(maxStacks / 6))
  if (s >= maxStacks) return maxStacks
  return Math.max(1, Math.floor(s / width) * width)
}

/** The reference's weighted lower quartile of stacks while up; only above 1. */
export function lowMarkOf(list: readonly WeightedMoment[], identity: Identity, maxStacks: number): number | null {
  if (maxStacks <= 1) return null
  const values = list
    .map(({ m, w }) => ({ s: m.before[identity] ?? 0, w }))
    .filter((x) => x.s > 0 && x.w > 0)
    .sort((a, b) => a.s - b.s)
  const total = values.reduce((sum, x) => sum + x.w, 0)
  let running = 0
  for (const x of values) {
    running += x.w
    if (running > total / 4) return x.s > 1 ? x.s : null
  }
  return null
}

function stackStats(list: readonly WeightedMoment[], identity: Identity) {
  const up = list.filter(({ m }) => (m.before[identity] ?? 0) > 0)
  let sw = 0
  let s = 0
  for (const { m, w } of up) {
    sw += w
    s += w * (m.before[identity] ?? 0)
  }
  const mean = sw > 0 ? s / sw : 0
  const n = kish(up.map((x) => x.w))
  let v = 0
  for (const { m, w } of up) v += w * ((m.before[identity] ?? 0) - mean) ** 2
  return { mean, n, variance: sw > 0 && n > 1 ? (v / sw) * (n / (n - 1)) : 0 }
}

function upShareOf(list: readonly WeightedMoment[], identity: Identity): number {
  let sw = 0
  let up = 0
  for (const { m, w } of list) {
    sw += w
    if ((m.before[identity] ?? 0) > 0) up += w
  }
  return sw > 0 ? up / sw : 0
}

function sideStats(list: readonly WeightedMoment[], identity: Identity, maxStacks: number, lowMark: number | null, present: boolean): AuraSideStats {
  const counted = list.filter((x) => x.w > 0)
  const sw = counted.reduce((sum, x) => sum + x.w, 0)
  const histogram = new Map<number, number>()
  const sums = new Map<number, { sum: number; count: number }>()
  let low = 0
  for (const { m, w } of counted) {
    const s = m.before[identity] ?? 0
    const bin = stackBin(s, maxStacks)
    histogram.set(bin, (histogram.get(bin) ?? 0) + (sw > 0 ? w / sw : 0))
    if (m.hits > 0) {
      const entry = sums.get(bin) ?? { sum: 0, count: 0 }
      entry.sum += m.amount
      entry.count++
      sums.set(bin, entry)
    }
    if (lowMark !== null && s < lowMark) low += w
  }
  const stack = stackStats(counted, identity)
  return {
    present,
    n: counted.length,
    nEff: kish(counted.map((x) => x.w)),
    upShare: upShareOf(counted, identity),
    histogram,
    amountByBin: new Map([...sums].map(([bin, { sum, count }]) => [bin, { mean: sum / count, count }])),
    stackMean: maxStacks > 1 && stack.n > 0 ? stack.mean : null,
    stackN: stack.n,
    stackVariance: stack.variance,
    lowShare: lowMark !== null && sw > 0 ? low / sw : null,
  }
}

const pct = (x: number) => `${Math.round(x * 100)}%`

export interface AuraCompareInput {
  identity: Identity
  name: string
  /** the higher of the two sides' metas (default 1) */
  maxStacks: number
  mode: 'casts' | 'hits'
  /** the side has this identity in its aura meta */
  present: { mine: boolean; theirs: boolean }
  /** moments of this ability */
  mine: readonly WeightedMoment[]
  theirs: readonly WeightedMoment[]
  /** moments of all other abilities (for the "own" check) */
  otherMine: readonly WeightedMoment[]
  otherTheirs: readonly WeightedMoment[]
  /** in the hits view, consumed or pinned auras skip the "own" check */
  skipOwnCheck?: boolean
}

interface Finding {
  distance: number
  text: string
}

export function compareAura(input: AuraCompareInput): AuraComparison {
  const { identity, maxStacks } = input
  const counted = (list: readonly WeightedMoment[]) => list.filter((x) => x.w > 0)
  const mineList = counted(input.mine)
  const theirList = counted(input.theirs)
  const lowMark = lowMarkOf(theirList, identity, maxStacks)
  const mine = sideStats(mineList, identity, maxStacks, lowMark, input.present.mine)
  const theirs = sideStats(theirList, identity, maxStacks, lowMark, input.present.theirs)
  const bins = [...new Set([...mine.histogram.keys(), ...theirs.histogram.keys()])].sort((a, b) => a - b)
  const result = (verdict: Verdict): AuraComparison => ({ identity, maxStacks, lowMark, bins, mine, theirs, verdict })

  if (!input.present.mine) return result({ level: 'same', distance: 0, text: `You never had ${input.name}.` })
  if (!input.present.theirs) return result({ level: 'same', distance: 0, text: `The reference never had ${input.name}.` })
  if (mine.n < 5 || theirs.nEff < 5) {
    return result({
      level: 'few',
      distance: 0,
      text: `Too few moments to judge: ${mine.n} of yours, ${Math.round(theirs.nEff)} of the reference.`,
    })
  }

  const findings: Finding[] = []
  const d = mine.upShare - theirs.upShare
  const z = twoShareZ(mine.upShare, mine.n, theirs.upShare, theirs.nEff)
  const otherD = upShareOf(counted(input.otherMine), identity) - upShareOf(counted(input.otherTheirs), identity)
  const ownUp = (input.mode === 'hits' && input.skipOwnCheck) || Math.sign(d) * (d - otherD) >= 0.15
  if (Math.abs(d) >= 0.15 && Math.abs(z) >= 2 && ownUp) {
    let text: string
    if (input.mode === 'hits') text = `${input.name} was up for ${pct(mine.upShare)} of your hits, ${pct(theirs.upShare)} of the reference's.`
    else if (d < 0)
      text = `${pct(1 - mine.upShare)} of your casts went out without ${input.name}; the reference: ${pct(1 - theirs.upShare)}.`
    else text = `${pct(mine.upShare)} of your casts went out with ${input.name}; the reference: ${pct(theirs.upShare)}.`
    findings.push({ distance: z, text })
  }

  if (input.mode === 'casts' && maxStacks > 1 && mine.stackN >= 5 && theirs.stackN >= 5 && mine.stackMean !== null && theirs.stackMean !== null) {
    const t = welchFrom(mine.stackMean, mine.stackVariance, mine.stackN, theirs.stackMean, theirs.stackVariance, theirs.stackN)
    const diff = mine.stackMean - theirs.stackMean
    const minimum = Math.max(1, 0.08 * maxStacks)
    const otherMine = stackStats(counted(input.otherMine), identity)
    const otherTheirs = stackStats(counted(input.otherTheirs), identity)
    const otherDiff = otherMine.n > 0 && otherTheirs.n > 0 ? otherMine.mean - otherTheirs.mean : 0
    const own = Math.sign(diff) * (diff - otherDiff) >= minimum
    if (Math.abs(diff) >= minimum && Math.abs(t) >= 2 && own) {
      let text = `On average ${mine.stackMean.toFixed(1)} stacks of ${input.name} for you, ${theirs.stackMean.toFixed(1)} for the reference.`
      if (diff < 0 && lowMark !== null && mine.lowShare !== null && theirs.lowShare !== null)
        text += ` Below ${lowMark} stacks: ${pct(mine.lowShare)} of yours, ${pct(theirs.lowShare)} of theirs.`
      findings.push({ distance: t, text })
    }
  }

  if (!findings.length) return result({ level: 'same', distance: 0, text: `No clear difference in ${input.name}.` })
  findings.sort((a, b) => Math.abs(b.distance) - Math.abs(a.distance))
  return result({ level: levelOf(findings[0].distance), distance: findings[0].distance, text: findings.map((f) => f.text).join(' ') })
}
