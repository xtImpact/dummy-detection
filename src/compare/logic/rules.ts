/**
 * SimulationCraft judging of casts (spec compare.md 8.2, 8.6, 8.7): a player's build, the
 * rule of an ability for that build, whether each cast followed it, and the verdict.
 */
import type { TalentPick, TalentTree } from '../../contracts/api'
import type { SpecRules } from '../rules/types'
import { abilityCondition, blame, createBuild, describe, describeBroken, holds, leafKey, leaves, token, type Build, type Cond, type Leaf } from './simc'
import type { WeightedMoment, Verdict } from './rows'
import { stacksBefore, type Identity, type Moment, type Side } from './side'
import { BLOODLUST_IDS } from './specs'
import { kish, levelOf, twoShareZ } from './stats'
import { heroTreeOf, picksOf } from './talents'

/** Keys `buff:<token>` / `debuff:<token>` of auras on either side, plus Bloodlust. */
export function knownAuras(sides: readonly Side[]): Set<string> {
  const known = new Set<string>()
  for (const side of sides)
    for (const meta of side.meta.values()) {
      if (meta.kind === 'own') {
        known.add(`buff:${token(meta.name)}`)
        if (BLOODLUST_IDS.has(meta.auraId)) known.add('buff:bloodlust')
      } else if (meta.kind === 'enemy') known.add(`debuff:${token(meta.name)}`)
    }
  return known
}

/** Spec 8.2: talent points by token, hero tree, the spec's variables, known auras. */
export function playerBuild(tree: TalentTree | null, talents: readonly TalentPick[] | null, rules: SpecRules, known: Set<string>): Build {
  const picks = talents ? picksOf(talents) : new Map<number, number>()
  let talentPoints: Map<string, number> | null = null
  if (tree && picks.size) {
    talentPoints = new Map()
    for (const node of tree.nodes)
      for (const entry of node.entries) {
        const key = token(entry.name)
        talentPoints.set(key, (talentPoints.get(key) ?? 0) + (picks.get(entry.id) ?? 0))
      }
  }
  const hero = tree && picks.size ? heroTreeOf(tree, picks) : null
  return createBuild({ talentPoints, heroTree: hero ? token(hero) : null, variables: rules.variables, knownAuras: known })
}

/** Tracks of a pull that a leaf reads (own buffs by token, debuffs on the target). */
function leafStacks(side: Side, moment: Moment, leaf: Leaf, lead: number): number | null {
  const pull = side.pulls[moment.pull]
  if (leaf.kind === 'debuff' && moment.target === null) return null
  let best = 0
  for (const track of pull.tracks) {
    if (leaf.kind === 'buff') {
      if (track.kind !== 'own') continue
      const name = side.meta.get(track.identity)?.name ?? ''
      const matches = leaf.token === 'bloodlust' ? BLOODLUST_IDS.has(track.auraId) : token(name) === leaf.token
      if (!matches) continue
    } else {
      if (track.kind !== 'enemy' || track.sub !== moment.target) continue
      if (token(side.meta.get(track.identity)?.name ?? '') !== leaf.token) continue
    }
    best = Math.max(best, stacksBefore(track, moment.press, lead))
  }
  return best
}

const LEADS = [400, 200, 15, 0]

export interface CastJudgement {
  followed: boolean
  /** leaves to blame (lead 15); empty when followed */
  blame: Leaf[]
}

export function judgeCast(side: Side, rule: Cond, moment: Moment): CastJudgement {
  for (const lead of LEADS) if (holds(rule, (leaf) => leafStacks(side, moment, leaf, lead))) return { followed: true, blame: [] }
  return { followed: false, blame: blame(rule, (leaf) => leafStacks(side, moment, leaf, 15)) }
}

export interface SideRule {
  rule: Cond
  text: string
  followed: number
  n: number
  broken: Set<Moment>
  blame: Map<Moment, Leaf[]>
}

export interface RuleResult {
  mine: SideRule | null
  theirs: SideRule | null
  verdict: Verdict | null
  mainReason: Leaf | null
  /** every cast of either side that broke its rule */
  broken: Set<Moment>
  /** identity the rule looks at for each leaf token key */
  identities: Identity[]
  mainIdentities: Identity[]
}

/** Display name of a leaf: Bloodlust, the matching identity's name, else the token spaced. */
export function leafNamer(sides: readonly Side[]): (leaf: Leaf) => string {
  return (leaf) => {
    if (leaf.token === 'bloodlust') return 'Bloodlust'
    for (const side of sides)
      for (const meta of side.meta.values()) {
        if ((leaf.kind === 'buff' ? meta.kind === 'own' : meta.kind === 'enemy') && token(meta.name) === leaf.token) return meta.name
      }
    return leaf.token.replace(/_/g, ' ')
  }
}

function judgeSide(side: Side, rule: Cond | null, list: readonly WeightedMoment[], nameOf: (leaf: Leaf) => string): SideRule | null {
  if (!rule) return null
  const broken = new Set<Moment>()
  const blames = new Map<Moment, Leaf[]>()
  let sumW = 0
  let brokenW = 0
  const weights: number[] = []
  for (const { m, w } of list) {
    const judgement = judgeCast(side, rule, m)
    if (!judgement.followed) {
      broken.add(m)
      blames.set(m, judgement.blame)
    }
    if (w > 0) {
      sumW += w
      weights.push(w)
      if (!judgement.followed) brokenW += w
    }
  }
  return {
    rule,
    text: describe(rule, nameOf),
    followed: sumW > 0 ? 1 - brokenW / sumW : 1,
    n: kish(weights),
    broken,
    blame: blames,
  }
}

/**
 * Judges every cast of an ability on both sides (all weights; the counted ones decide).
 * Both use my spec's list, each with their own build.
 */
export function compareRule(
  ability: string,
  rules: SpecRules,
  builds: { mine: Build; theirs: Build },
  sides: { mine: Side; theirs: Side },
  casts: { mine: readonly WeightedMoment[]; theirs: readonly WeightedMoment[] },
): RuleResult {
  const nameOf = leafNamer([sides.mine, sides.theirs])
  const mine = judgeSide(sides.mine, abilityCondition(ability, rules, builds.mine), casts.mine, nameOf)
  const theirs = judgeSide(sides.theirs, abilityCondition(ability, rules, builds.theirs), casts.theirs, nameOf)

  // main reason: most blamed leaf over my counted broken casts
  const counts = new Map<string, { leaf: Leaf; count: number }>()
  let myBrokenCounted = 0
  if (mine)
    for (const { m, w } of casts.mine) {
      if (w <= 0 || !mine.broken.has(m)) continue
      myBrokenCounted++
      const seen = new Set<string>()
      for (const leaf of mine.blame.get(m) ?? []) {
        const key = leafKey(leaf)
        if (seen.has(key)) continue
        seen.add(key)
        const entry = counts.get(key) ?? { leaf, count: 0 }
        entry.count++
        counts.set(key, entry)
      }
    }
  let main: { leaf: Leaf; count: number } | null = null
  for (const entry of counts.values()) if (!main || entry.count > main.count) main = entry

  let verdict: Verdict | null = null
  if (mine && theirs && main && mine.n >= 5 && theirs.n >= 5 && theirs.followed >= 0.5) {
    const p = 1 - mine.followed
    const q = 1 - theirs.followed
    const z = twoShareZ(p, mine.n, q, theirs.n)
    if (p - q >= 0.1 && z >= 2) {
      const how = describeBroken(main.leaf, nameOf)
      const mostly = main.count < 0.9 * myBrokenCounted ? `at the wrong time, mostly ${how}` : how
      verdict = {
        level: levelOf(z),
        distance: z,
        text: `${Math.round(p * 100)}% of your casts went out ${mostly}; the reference: ${Math.round(q * 100)}%. The list casts it when: ${mine.text}.`,
      }
    }
  }

  // which identity each leaf reads: of the matching ones, the one up at the most casts
  const all = [...casts.mine.map((c) => c.m), ...casts.theirs.map((c) => c.m)]
  const identityFor = (leaf: Leaf): Identity | null => {
    let best: Identity | null = null
    let bestCount = -1
    const candidates = new Set<Identity>()
    for (const side of [sides.mine, sides.theirs])
      for (const meta of side.meta.values()) {
        const kindOk = leaf.kind === 'buff' ? meta.kind === 'own' : meta.kind === 'enemy'
        const nameOk = leaf.token === 'bloodlust' ? BLOODLUST_IDS.has(meta.auraId) && meta.kind === 'own' : token(meta.name) === leaf.token
        if (kindOk && nameOk) candidates.add(meta.identity)
      }
    for (const identity of candidates) {
      const count = all.filter((m) => (m.before[identity] ?? 0) > 0).length
      if (count > bestCount) {
        best = identity
        bestCount = count
      }
    }
    return best
  }
  const ids = new Set<Identity>()
  for (const side of [mine, theirs]) if (side) for (const leaf of leaves(side.rule)) {
    const id = identityFor(leaf)
    if (id) ids.add(id)
  }
  const mainIdentity = main ? identityFor(main.leaf) : null

  return {
    mine,
    theirs,
    verdict,
    mainReason: main?.leaf ?? null,
    broken: new Set([...(mine?.broken ?? []), ...(theirs?.broken ?? [])]),
    identities: [...ids],
    mainIdentities: mainIdentity ? [mainIdentity] : [],
  }
}
