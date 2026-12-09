/** Drill-down and findings per ability, top findings (spec compare.md 7.10). */
import type { SpecRules } from '../rules/types'
import { compareAura, type AuraComparison } from './auraCompare'
import { arrange, mitigatingAuras, relevantAuras, type ArrangedAura, type AuraResult } from './relevance'
import { hitVerdict, rateVerdict, type AbilityRow, type HitRow, type Verdict, type WeightedMoment } from './rows'
import { compareRule, type RuleResult } from './rules'
import type { Build } from './simc'
import type { Identity, Side } from './side'

export interface Prefs {
  pins: readonly Identity[]
  hidden: ReadonlySet<Identity>
}

export const NO_PREFS: Prefs = { pins: [], hidden: new Set() }

export interface Finding {
  /** 'cast:<name>' or 'hit:<name>' */
  ability: string
  name: string
  kind: 'cast' | 'hit'
  label: string
  level: 'strong' | 'likely'
  text: string
  source: 'rule' | 'aura' | 'own'
  identity?: Identity
}

export interface ShownAura extends ArrangedAura {
  comparison: AuraComparison
  /** added because the rule looks at it */
  condition: boolean
}

export interface Drill {
  key: string
  name: string
  kind: 'cast' | 'hit'
  rule: RuleResult | null
  auras: ShownAura[]
  more: ArrangedAura[]
  findings: Finding[]
  /** the ability's own verdict (casts per minute or damage taken) */
  own: Verdict | null
  /** moments of this ability, all weights */
  mine: WeightedMoment[]
  theirs: WeightedMoment[]
}

export interface CastContext {
  mine: Side
  theirs: Side
  myCasts: WeightedMoment[]
  theirCasts: WeightedMoment[]
  healer: boolean
  /** my class's affected-spell lists; null without rule data */
  affected: Record<string, string[]> | null
  rules: SpecRules | null
  builds: { mine: Build; theirs: Build } | null
}

export interface HitContext {
  mine: Side
  theirs: Side
  myHits: WeightedMoment[]
  theirHits: WeightedMoment[]
  /** null without rule data */
  mitigation: ReadonlySet<number> | null
}

function maxStacksOf(mine: Side, theirs: Side, identity: Identity): number {
  return Math.max(mine.meta.get(identity)?.maxStacks ?? 1, theirs.meta.get(identity)?.maxStacks ?? 1)
}

function nameOf(mine: Side, theirs: Side, identity: Identity): string {
  return mine.meta.get(identity)?.name ?? theirs.meta.get(identity)?.name ?? identity
}

/** Aura comparison of one identity at one ability (also for "more" and "all" rows). */
export function auraAt(
  mine: Side,
  theirs: Side,
  identity: Identity,
  lists: { mine: WeightedMoment[]; theirs: WeightedMoment[]; otherMine: WeightedMoment[]; otherTheirs: WeightedMoment[] },
  mode: 'casts' | 'hits',
  skipOwnCheck = false,
): AuraComparison {
  return compareAura({
    identity,
    name: nameOf(mine, theirs, identity),
    maxStacks: maxStacksOf(mine, theirs, identity),
    mode,
    present: { mine: mine.meta.has(identity), theirs: theirs.meta.has(identity) },
    ...lists,
    skipOwnCheck,
  })
}

function split(list: readonly WeightedMoment[], name: string) {
  const own: WeightedMoment[] = []
  const other: WeightedMoment[] = []
  for (const entry of list) (entry.m.ability === name ? own : other).push(entry)
  return { own, other }
}

const byLevel = (a: Finding, b: Finding) => (a.level === b.level ? 0 : a.level === 'strong' ? -1 : 1)

function asFinding(verdict: Verdict | null): verdict is Verdict & { level: 'strong' | 'likely' } {
  return !!verdict && (verdict.level === 'strong' || verdict.level === 'likely')
}

/** `rate`: the row's casts-per-minute verdict (castRate). */
export function drillCast(ctx: CastContext, name: string, prefs: Prefs = NO_PREFS, rate: Verdict | null = null): Drill {
  const key = `cast:${name}`
  const a = split(ctx.myCasts, name)
  const b = split(ctx.theirCasts, name)
  const lists = { mine: a.own, theirs: b.own, otherMine: a.other, otherTheirs: b.other }
  const relevant = relevantAuras(ctx.mine, ctx.theirs, name, ctx.affected)
  const exists = (identity: Identity) => ctx.mine.meta.has(identity) || ctx.theirs.meta.has(identity)
  const arranged = arrange({
    kept: relevant.kept,
    all: relevant.all,
    pins: prefs.pins,
    hidden: prefs.hidden,
    exists,
    mine: { moments: ctx.myCasts.map((x) => x.m), has: (id) => ctx.mine.meta.has(id) },
    theirs: { moments: ctx.theirCasts.map((x) => x.m), has: (id) => ctx.theirs.meta.has(id) },
  })
  const rule =
    ctx.rules && ctx.builds
      ? compareRule(name, ctx.rules, ctx.builds, { mine: ctx.mine, theirs: ctx.theirs }, { mine: a.own, theirs: b.own })
      : null
  const usable = rule && (rule.mine || rule.theirs) ? rule : null
  const shownIds = new Set(arranged.shown.map((x) => x.identity))
  const auras: ShownAura[] = arranged.shown.map((x) => ({ ...x, comparison: auraAt(ctx.mine, ctx.theirs, x.identity, lists, 'casts'), condition: false }))
  for (const identity of usable?.identities ?? []) {
    if (prefs.hidden.has(identity) || shownIds.has(identity)) continue
    shownIds.add(identity)
    auras.push({
      identity,
      role: 'condition',
      score: 0,
      pinned: false,
      folded: [],
      comparison: auraAt(ctx.mine, ctx.theirs, identity, lists, 'casts'),
      condition: true,
    })
  }
  const ruleIds = new Set(usable?.identities ?? [])
  const findings: Finding[] = []
  if (usable?.verdict && asFinding(usable.verdict))
    findings.push({ ability: key, name, kind: 'cast', label: 'timing', level: usable.verdict.level, text: usable.verdict.text, source: 'rule' })
  const mainIds = new Set(usable?.verdict ? usable.mainIdentities : [])
  for (const aura of auras) {
    if (aura.condition || mainIds.has(aura.identity)) continue
    const v = aura.comparison.verdict
    if (asFinding(v))
      findings.push({ ability: key, name, kind: 'cast', label: nameOf(ctx.mine, ctx.theirs, aura.identity), level: v.level, text: v.text, source: 'aura', identity: aura.identity })
  }
  const own = ctx.healer ? null : rate
  if (asFinding(own)) findings.push({ ability: key, name, kind: 'cast', label: 'casts', level: own.level, text: own.text, source: 'own' })
  findings.sort(byLevel)
  return {
    key,
    name,
    kind: 'cast',
    rule: usable,
    auras,
    more: arranged.more.filter((x) => !ruleIds.has(x.identity)),
    findings,
    own,
    mine: a.own,
    theirs: b.own,
  }
}

export function drillHit(ctx: HitContext, row: HitRow, prefs: Prefs = NO_PREFS): Drill {
  const name = row.name
  const key = `hit:${name}`
  const a = split(ctx.myHits, name)
  const b = split(ctx.theirHits, name)
  const lists = { mine: a.own, theirs: b.own, otherMine: a.other, otherTheirs: b.other }
  const relevant = mitigatingAuras(ctx.mine, ctx.theirs, name, ctx.mitigation)
  const arranged = arrange({
    kept: relevant.kept,
    all: relevant.all as Map<Identity, AuraResult>,
    pins: prefs.pins,
    hidden: prefs.hidden,
    exists: (identity) => ctx.mine.meta.has(identity) || ctx.theirs.meta.has(identity),
    mine: { moments: ctx.myHits.map((x) => x.m), has: (id) => ctx.mine.meta.has(id) },
    theirs: { moments: ctx.theirHits.map((x) => x.m), has: (id) => ctx.theirs.meta.has(id) },
  })
  const auras: ShownAura[] = arranged.shown.map((x) => ({
    ...x,
    comparison: auraAt(ctx.mine, ctx.theirs, x.identity, lists, 'hits', x.pinned || x.role === 'consumed'),
    condition: false,
  }))
  const findings: Finding[] = []
  for (const aura of auras) {
    const v = aura.comparison.verdict
    if (asFinding(v))
      findings.push({ ability: key, name, kind: 'hit', label: nameOf(ctx.mine, ctx.theirs, aura.identity), level: v.level, text: v.text, source: 'aura', identity: aura.identity })
  }
  const own = hitVerdict(row)
  if (asFinding(own)) findings.push({ ability: key, name, kind: 'hit', label: 'damage taken', level: own.level, text: own.text, source: 'own' })
  findings.sort(byLevel)
  return { key, name, kind: 'hit', rule: null, auras, more: arranged.more, findings, own, mine: a.own, theirs: b.own }
}

/** Rate verdict of a row, or null for healers. */
export function castRate(row: AbilityRow, healer: boolean, alignment: Parameters<typeof rateVerdict>[1]): Verdict | null {
  return healer || row.kind !== 'cast' ? null : rateVerdict(row, alignment)
}

export const TOP_FINDINGS = 6

/** Up to 6: hit abilities and major cast abilities first (strong first), then minor ones. */
export function topFindings(drills: readonly Drill[], rows: readonly AbilityRow[]): Finding[] {
  const share = new Map(rows.map((row) => [`cast:${row.name}`, Math.max(row.mine.share, row.theirs.share)]))
  const major: Finding[] = []
  const minor: Finding[] = []
  for (const drill of drills) {
    const big = drill.kind === 'hit' || (share.get(drill.key) ?? 0) >= 0.01
    ;(big ? major : minor).push(...drill.findings)
  }
  return [...major.sort(byLevel).slice(0, TOP_FINDINGS), ...minor].slice(0, TOP_FINDINGS)
}
