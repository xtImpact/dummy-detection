/**
 * Which auras matter for an ability (spec compare.md 7.7), which buffs mitigate a hit (7.9),
 * and the shared arrangement with pins, hides and folding of look-alike auras.
 */
import type { Identity, Moment, Side } from './side'
import { mean, twoShareZ, welch, welchFrom, variance } from './stats'

export type AuraRole =
  | 'consumed'
  | 'castWith'
  | 'highStacks'
  | 'lowStacks'
  | 'builds'
  | 'castWithout'
  | 'lessDamage'
  | 'condition'
  | 'none'

export interface AuraResult {
  identity: Identity
  role: AuraRole
  score: number
}

const has = (m: Moment, identity: Identity) => (m.before[identity] ?? 0) > 0

/** Results of one side for one ability, from all its casts. */
export function sideRelevance(side: Side, ability: string): Map<Identity, AuraResult> {
  const out = new Map<Identity, AuraResult>()
  const all = side.pulls.flatMap((pull) => pull.casts)
  const own = all.filter((m) => m.ability === ability)
  const other = all.filter((m) => m.ability !== ability)
  if (own.length < 5 || other.length < 5) return out
  for (const [identity, meta] of side.meta) {
    if (side.outputRole === 'healer' && meta.kind === 'enemy') continue
    const up1 = own.map((m) => m.before[identity] ?? 0).filter((v) => v > 0)
    const up0 = other.map((m) => m.before[identity] ?? 0).filter((v) => v > 0)
    const p1 = up1.length / own.length
    const p0 = up0.length / other.length
    const lift = p1 - p0
    const z = twoShareZ(p1, own.length, p0, other.length)
    const many = own.length >= 20
    const alwaysUp = meta.maxStacks === 1 && (up1.length + up0.length) / (own.length + other.length) >= 0.95
    const consumed = own.filter((m) => m.dropped.includes(identity)).length / own.length
    const otherDropped = other.filter((m) => m.dropped.includes(identity)).length / other.length
    const usesUp = consumed * own.length >= 2.99 && consumed >= 0.25 * p1 && consumed >= 2 * Math.max(otherDropped, 0.05)
    const waits = many
      ? z >= 3.5 && (lift >= 0.2 || (lift >= 0.1 && p1 >= 3 * p0))
      : z >= 2.5 && lift >= 0.4 && up1.length >= 3
    const avoids = many && z <= -3.5 && lift <= -0.2
    const shift = (mean(up1) - mean(up0)) / meta.maxStacks
    const t = meta.maxStacks > 1 && up1.length >= 3 && up0.length >= 3 ? welch(up1, up0) : 0

    const candidates: AuraResult[] = []
    if (usesUp) candidates.push({ identity, role: 'consumed', score: consumed })
    if (waits && !alwaysUp) candidates.push({ identity, role: 'castWith', score: lift })
    if (avoids && !alwaysUp) candidates.push({ identity, role: 'castWithout', score: -0.7 * lift })
    if (Math.abs(t) >= 3.5 && Math.abs(shift) >= 0.1)
      candidates.push({ identity, role: shift > 0 ? 'highStacks' : 'lowStacks', score: Math.abs(shift) * p1 })
    let best: AuraResult | null = null
    for (const candidate of candidates) if (!best || candidate.score > best.score) best = candidate
    if (!best) continue
    if ((best.role === 'castWithout' || best.role === 'lowStacks') && own.filter((m) => m.gained.includes(identity)).length >= own.length / 2) {
      best = { ...best, role: 'builds' }
    }
    out.set(identity, best)
  }
  return out
}

/** The ability's own proc: it uses the aura up, and is the main thing that does. */
function isOwnProc(side: Side, ability: string, identity: Identity): boolean {
  const all = side.pulls.flatMap((pull) => pull.casts)
  const droppers = all.filter((m) => m.dropped.includes(identity))
  const own = droppers.filter((m) => m.ability === ability).length
  const up = all.filter((m) => m.ability === ability && has(m, identity)).length
  return own >= 3 && own >= 0.6 * droppers.length && up > 0 && own >= 0.5 * up
}

/**
 * Spec 7.7 steps 1 and 2. `affected`: aura id → spell names from the rule data (null
 * without rule data: everything counts). Returns all results (for pins) and the kept ones.
 */
export function relevantAuras(
  mine: Side,
  theirs: Side,
  ability: string,
  affected: Record<string, string[]> | null,
): { all: Map<Identity, AuraResult>; kept: AuraResult[] } {
  const results = new Map(sideRelevance(theirs, ability))
  for (const [identity, result] of sideRelevance(mine, ability)) {
    const scaled = result.score * 0.6
    const known = results.get(identity)
    if (!known || scaled > known.score) results.set(identity, { ...result, score: scaled })
  }
  const kept: AuraResult[] = []
  for (const result of results.values()) {
    if (result.score < 0.15) continue
    if (affected) {
      const auraId = result.identity.split(':')[1]
      const list = affected[auraId]
      if (list ? !list.includes(ability) : !(isOwnProc(theirs, ability, result.identity) || isOwnProc(mine, ability, result.identity))) continue
    }
    kept.push(result)
  }
  return { all: results, kept }
}

// ---------------------------------------------------------------- mitigation (7.9)

/**
 * Buffs that make the hits of an ability hurt less. `mitigation`: aura ids from the rule data
 * (null = consider every aura). Moments are the hits of each side (all, unweighted).
 */
export function mitigatingAuras(
  mine: Side,
  theirs: Side,
  ability: string,
  mitigation: ReadonlySet<number> | null,
): { all: Map<Identity, AuraResult>; kept: AuraResult[] } {
  const hitsOf = (side: Side) => side.pulls.flatMap((pull) => pull.hits)
  const sides = [hitsOf(mine), hitsOf(theirs)]
  const ratio = (m: Moment) => m.amount / m.unmitigated
  // mean ratio per ability per side, for the relative through
  const means = sides.map((hits) => {
    const groups = new Map<string, number[]>()
    for (const m of hits) groups.set(m.ability, [...(groups.get(m.ability) ?? []), ratio(m)])
    return new Map([...groups].map(([name, values]) => [name, mean(values)]))
  })
  const identities = new Map<Identity, string>()
  for (const side of [mine, theirs]) for (const meta of side.meta.values()) identities.set(meta.identity, meta.name)

  const best = new Map<string, AuraResult>() // by aura name
  for (const [identity, name] of identities) {
    const auraId = Number(identity.split(':')[1])
    if (mitigation && !mitigation.has(auraId)) continue
    const upShare = Math.max(
      ...sides.map((hits) => {
        const own = hits.filter((m) => m.ability === ability)
        return own.length ? own.filter((m) => has(m, identity)).length / own.length : 0
      }),
    )
    if (upShare < 0.05) continue
    let reduction = Number.NEGATIVE_INFINITY
    sides.forEach((hits, index) => {
      const up: number[] = []
      const down: number[] = []
      for (const m of hits) {
        const relative = ratio(m) - (means[index].get(m.ability) ?? 0)
        ;(has(m, identity) ? up : down).push(relative)
      }
      if (up.length < 3 || down.length < 3) return
      const r = mean(down) - mean(up)
      const t = welchFrom(mean(down), variance(down), down.length, mean(up), variance(up), up.length)
      if (r >= 0.04 && t >= 3) reduction = Math.max(reduction, r)
    })
    if (reduction === Number.NEGATIVE_INFINITY) continue
    const pooled = sides.flat().filter((m) => m.ability === ability)
    const upHere = pooled.filter((m) => has(m, identity)).map(ratio)
    const downHere = pooled.filter((m) => !has(m, identity)).map(ratio)
    if (upHere.length >= 5 && downHere.length >= 5 && mean(downHere) - mean(upHere) < 0.02) continue
    const result: AuraResult = { identity, role: 'lessDamage', score: reduction * upShare }
    const known = best.get(name)
    if (!known || result.score > known.score) best.set(name, result)
  }
  const all = new Map([...best.values()].map((r) => [r.identity, r]))
  return { all, kept: [...best.values()] }
}

// ---------------------------------------------------------------- arrangement

export interface ArrangedAura extends AuraResult {
  pinned: boolean
  /** look-alike auras folded into this one */
  folded: Identity[]
}

const ROLE_ORDER: AuraRole[] = ['consumed', 'castWith', 'highStacks', 'lowStacks', 'builds', 'castWithout']

function roleRank(role: AuraRole): number {
  const index = ROLE_ORDER.indexOf(role)
  return index === -1 ? -1 : index
}

/** phi of two auras over a list of moments. */
export function phi(moments: readonly Moment[], a: Identity, b: Identity): number {
  const n = moments.length
  if (!n) return 0
  let ua = 0
  let ub = 0
  let both = 0
  for (const m of moments) {
    const x = has(m, a)
    const y = has(m, b)
    if (x) ua++
    if (y) ub++
    if (x && y) both++
  }
  const pa = ua / n
  const pb = ub / n
  const root = Math.sqrt(pa * (1 - pa) * pb * (1 - pb))
  return root === 0 ? 0 : (both / n - pa * pb) / root
}

export interface ArrangeInput {
  kept: readonly AuraResult[]
  all: ReadonlyMap<Identity, AuraResult>
  pins: readonly Identity[]
  hidden: ReadonlySet<Identity>
  /** identities present on either side */
  exists: (identity: Identity) => boolean
  /** moments per side for phi (casts, or hits) */
  mine: { moments: readonly Moment[]; has: (identity: Identity) => boolean }
  theirs: { moments: readonly Moment[]; has: (identity: Identity) => boolean }
}

export const SHOWN_AURAS = 6

/** Spec 7.7 step 3: pinned first, then the first 6 kept; the rest are "more". */
export function arrange(input: ArrangeInput): { shown: ArrangedAura[]; more: ArrangedAura[] } {
  const pinned: ArrangedAura[] = input.pins
    .filter((identity) => input.exists(identity) && !input.hidden.has(identity))
    .map((identity) => {
      const found = input.all.get(identity)
      return { identity, role: found?.role ?? 'none', score: found?.score ?? 0, pinned: true, folded: [] }
    })
  const pinnedSet = new Set(pinned.map((p) => p.identity))
  const sorted = input.kept
    .filter((r) => !input.hidden.has(r.identity) && !pinnedSet.has(r.identity))
    .sort(
      (a, b) =>
        Math.round(b.score * 100) - Math.round(a.score * 100) ||
        roleRank(a.role) - roleRank(b.role) ||
        Number(a.identity.split(':')[1]) - Number(b.identity.split(':')[1]),
    )
  const kept: ArrangedAura[] = []
  for (const result of sorted) {
    const correlated = kept.find((k) => {
      const side = input.theirs.has(k.identity) && input.theirs.has(result.identity) ? input.theirs : input.mine
      return Math.abs(phi(side.moments, k.identity, result.identity)) >= 0.8
    })
    if (correlated) correlated.folded.push(result.identity)
    else kept.push({ ...result, pinned: false, folded: [] })
  }
  return { shown: [...pinned, ...kept.slice(0, SHOWN_AURAS)], more: kept.slice(SHOWN_AURAS) }
}
