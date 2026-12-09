/**
 * From a priority-list line to an aura condition (spec compare.md 8.4), its simplification
 * (8.5) and its evaluation at a cast (8.6, holds and blame).
 */
import type { SpecRules } from '../../rules/types'
import { COMPARISONS, constantValue, parseExpression, type Build, type Expr } from './expr'
import { token } from './token'

export type AuraKind = 'buff' | 'debuff'

/** Stacks of one aura between `min` and `max` (max may be Infinity); 0..0 = not up. */
export interface Leaf {
  k: 'leaf'
  kind: AuraKind
  token: string
  min: number
  max: number
}

export type Cond = { k: 'true' } | { k: 'false' } | Leaf | { k: 'all'; parts: Cond[] } | { k: 'any'; parts: Cond[] }

export const TRUE: Cond = { k: 'true' }
export const FALSE: Cond = { k: 'false' }

const leaf = (kind: AuraKind, auraToken: string, min: number, max: number): Leaf => ({ k: 'leaf', kind, token: auraToken, min, max })

/** A stack range as a condition: false when empty, true when it is 0..infinite. */
export function rangeCondition(kind: AuraKind, auraToken: string, min: number, max: number): Cond {
  const low = Math.max(min, 0)
  if (max < low) return FALSE
  if (low === 0 && max === Infinity) return TRUE
  return leaf(kind, auraToken, low, max)
}

/** Stacks compared with n (spec 8.4). */
export function stacksCompared(kind: AuraKind, auraToken: string, op: string, n: number): Cond {
  switch (op) {
    case '>':
      return rangeCondition(kind, auraToken, Math.floor(n) + 1, Infinity)
    case '>=':
      return rangeCondition(kind, auraToken, Math.ceil(n), Infinity)
    case '<':
      return rangeCondition(kind, auraToken, 0, Math.ceil(n) - 1)
    case '<=':
      return rangeCondition(kind, auraToken, 0, Math.floor(n))
    case '=':
      return rangeCondition(kind, auraToken, n, n)
    case '!=':
      return n === 0 ? rangeCondition(kind, auraToken, 1, Infinity) : TRUE
  }
  return TRUE
}

interface AuraValue {
  kind: AuraKind
  token: string
  property: string
}

/** `buff.T.P`, `debuff.T.P` or `dot.T.P` of a known aura; null otherwise. */
export function auraValue(expr: Expr, build: Build): AuraValue | null {
  if (expr.t !== 'id') return null
  const parts = expr.name.split('.')
  if (parts.length < 3) return null
  const [head, auraToken, ...rest] = parts
  if (head !== 'buff' && head !== 'debuff' && head !== 'dot') return null
  const kind: AuraKind = head === 'buff' ? 'buff' : 'debuff'
  if (!build.knownAura(kind, auraToken)) return null
  return { kind, token: auraToken, property: rest.join('.') }
}

const INVERSE: Record<string, string> = { '=': '!=', '!=': '=', '<': '>=', '>=': '<', '>': '<=', '<=': '>' }
const MIRROR: Record<string, string> = { '=': '=', '!=': '!=', '<': '>', '>': '<', '<=': '>=', '>=': '<=' }

const UP_PROPERTIES = new Set(['stack', 'react', 'up', 'down', 'ticking', 'remains'])

/** Depth limit of `conditionOf`; deeper parts count as true. */
export const CONDITION_DEPTH = 8

/** Condition under which `expr` evaluates to `wanted` (spec 8.4). Not simplified. */
export function conditionOf(expr: Expr, wanted: boolean, build: Build, depth = 0): Cond {
  if (depth > CONDITION_DEPTH) return TRUE
  const constant = constantValue(expr, build)
  if (constant !== null) return (constant !== 0) === wanted ? TRUE : FALSE

  const aura = auraValue(expr, build)
  if (aura) {
    const up = aura.property === 'down' ? !wanted : wanted
    if (UP_PROPERTIES.has(aura.property)) {
      return up ? leaf(aura.kind, aura.token, 1, Infinity) : leaf(aura.kind, aura.token, 0, 0)
    }
    if (aura.property === 'at_max_stacks' && wanted) return leaf(aura.kind, aura.token, 1, Infinity)
    return TRUE
  }

  switch (expr.t) {
    case 'id': {
      if (!expr.name.startsWith('variable.')) return TRUE
      const parsed = build.variable(expr.name.slice('variable.'.length))
      return parsed ? conditionOf(parsed, wanted, build, depth + 1) : TRUE
    }
    case 'un':
      return expr.op === '!' ? conditionOf(expr.a, !wanted, build, depth + 1) : TRUE
    case 'fn':
    case 'num':
      return TRUE
    case 'bin': {
      if (expr.op === '&' || expr.op === '|') {
        const parts = [conditionOf(expr.a, wanted, build, depth + 1), conditionOf(expr.b, wanted, build, depth + 1)]
        return (expr.op === '&') === wanted ? { k: 'all', parts } : { k: 'any', parts }
      }
      if (!COMPARISONS.includes(expr.op) || expr.op === '~' || expr.op === '!~') return TRUE
      let op = wanted ? expr.op : INVERSE[expr.op]
      const left = auraValue(expr.a, build)
      const right = auraValue(expr.b, build)
      if ((left === null) === (right === null)) return TRUE
      const side = (left ?? right)!
      if (!left) op = MIRROR[op]
      const n = constantValue(left ? expr.b : expr.a, build)
      if (side.property === 'stack' || side.property === 'react') {
        return n === null ? TRUE : stacksCompared(side.kind, side.token, op, n)
      }
      if (side.property === 'remains') {
        if (op === '>' || (op === '>=' && n !== 0)) return leaf(side.kind, side.token, 1, Infinity)
        if (n === 0 && (op === '=' || op === '<=')) return leaf(side.kind, side.token, 0, 0)
        return TRUE
      }
      return TRUE
    }
  }
}

// ---------------------------------------------------------------- simplification (8.5)

const sameAura = (a: Leaf, b: Leaf) => a.kind === b.kind && a.token === b.token
const contains = (outer: Leaf, inner: Leaf) => sameAura(outer, inner) && outer.min <= inner.min && inner.max <= outer.max

/** Is `part` implied by the leaf `by` (spec 8.5)? */
function impliedBy(part: Cond, by: Leaf): boolean {
  if (part.k === 'leaf') return contains(by, part)
  if (part.k === 'all') return part.parts.some((p) => impliedBy(p, by))
  if (part.k === 'any') return part.parts.length > 0 && part.parts.every((p) => impliedBy(p, by))
  return false
}

function simplifyAny(rawParts: Cond[]): Cond {
  const parts: Cond[] = []
  const flat: Cond[] = []
  const flatten = (list: Cond[]) => {
    for (const part of list) {
      if (part.k === 'any') flatten(part.parts)
      else flat.push(part)
    }
  }
  flatten(rawParts.map(simplify))
  for (const part of flat) {
    if (part.k === 'true') return TRUE
    if (part.k === 'false') continue
    if (part.k === 'leaf') {
      const at = parts.findIndex(
        (other) => other.k === 'leaf' && sameAura(other, part) && other.min <= part.max + 1 && part.min <= other.max + 1,
      )
      if (at >= 0) {
        const other = parts[at] as Leaf
        const joined = leaf(part.kind, part.token, Math.min(other.min, part.min), Math.max(other.max, part.max))
        if (joined.min <= 0 && joined.max === Infinity) return TRUE
        parts[at] = joined
        continue
      }
    }
    parts.push(part)
  }
  const kept = parts.filter(
    (part) => !parts.some((other) => other !== part && other.k === 'leaf' && impliedBy(part, other)),
  )
  if (kept.length === 0) return FALSE
  if (kept.length === 1) return kept[0]
  return { k: 'any', parts: kept }
}

function simplifyAll(rawParts: Cond[]): Cond {
  const parts: Cond[] = []
  const flat: Cond[] = []
  const flatten = (list: Cond[]) => {
    for (const part of list) {
      if (part.k === 'all') flatten(part.parts)
      else flat.push(part)
    }
  }
  flatten(rawParts.map(simplify))
  for (const part of flat) {
    if (part.k === 'false') return FALSE
    if (part.k === 'true') continue
    if (part.k === 'leaf') {
      const at = parts.findIndex((other) => other.k === 'leaf' && sameAura(other, part))
      if (at >= 0) {
        const other = parts[at] as Leaf
        const min = Math.max(other.min, part.min)
        const max = Math.min(other.max, part.max)
        if (min > max) return FALSE
        parts[at] = leaf(part.kind, part.token, min, max)
        continue
      }
    }
    parts.push(part)
  }
  if (parts.length === 0) return TRUE
  if (parts.length === 1) return parts[0]
  return { k: 'all', parts }
}

export function simplify(c: Cond): Cond {
  if (c.k === 'any') return simplifyAny(c.parts)
  if (c.k === 'all') return simplifyAll(c.parts)
  return c
}

/** The rule of an ability for a build; null = no rule (not in the list, or always/never true). */
export function abilityCondition(abilityName: string, rules: SpecRules, build: Build): Cond | null {
  const key = token(abilityName)
  if (!Object.hasOwn(rules.actions, key)) return null
  const lines = rules.actions[key]
  const parts = lines.map((line): Cond => {
    if (line.trim() === '') return TRUE
    const expr = parseExpression(line)
    return expr ? conditionOf(expr, true, build) : TRUE
  })
  const result = simplify({ k: 'any', parts })
  return result.k === 'true' || result.k === 'false' ? null : result
}

// ---------------------------------------------------------------- evaluation (8.6)

export type StacksOf = (leaf: Leaf) => number | null

function leafHolds(l: Leaf, stacks: StacksOf, replaced?: Leaf): boolean {
  if (l === replaced) return true
  const value = stacks(l)
  return value === null || (l.min <= value && value <= l.max)
}

function holdsWith(c: Cond, stacks: StacksOf, replaced?: Leaf): boolean {
  switch (c.k) {
    case 'true':
      return true
    case 'false':
      return false
    case 'leaf':
      return leafHolds(c, stacks, replaced)
    case 'all':
      return c.parts.every((part) => holdsWith(part, stacks, replaced))
    case 'any':
      return c.parts.some((part) => holdsWith(part, stacks, replaced))
  }
}

/** Does the condition hold? An unknown stack count gives the benefit of the doubt. */
export function holds(c: Cond, stacks: StacksOf): boolean {
  return holdsWith(c, stacks)
}

/** Every leaf of a condition, in order (repeats kept). */
export function leaves(c: Cond): Leaf[] {
  if (c.k === 'leaf') return [c]
  if (c.k === 'all' || c.k === 'any') return c.parts.flatMap(leaves)
  return []
}

/**
 * Why a cast broke the rule: the failing leaves whose replacement by true alone makes the
 * rule hold; when there are none, every failing leaf.
 */
export function blame(c: Cond, stacks: StacksOf): Leaf[] {
  if (holdsWith(c, stacks)) return []
  const failing = [...new Set(leaves(c))].filter((l) => !leafHolds(l, stacks))
  const decisive = failing.filter((l) => holdsWith(c, stacks, l))
  return decisive.length > 0 ? decisive : failing
}

/** A stable id of a leaf, for counting how often it is to blame. */
export function leafKey(l: Leaf): string {
  return `${l.kind}:${l.token}:${l.min}:${l.max === Infinity ? 'inf' : l.max}`
}
