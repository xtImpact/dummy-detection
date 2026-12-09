/**
 * The SimulationCraft expression language as far as Compare needs it (spec compare.md 8.3):
 * tokenizer, parser and constant folding against a player's build.
 */

export type Expr =
  | { t: 'num'; v: number }
  | { t: 'id'; name: string }
  | { t: 'un'; op: '!' | '-' | '+' | '@'; a: Expr }
  | { t: 'fn'; name: string; a: Expr }
  | { t: 'bin'; op: string; a: Expr; b: Expr }

type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string }

const TWO_CHAR = ['<=', '>=', '!=', '!~', '<?', '>?', '%%']
const ONE_CHAR = '|^&=<>~+-*%!@()'

/** Tokens of an expression text; null when it holds a character the language does not know. */
export function tokenize(text: string): Tok[] | null {
  const out: Tok[] = []
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[0-9]/.test(ch)) {
      const match = /^\d+(?:\.\d+)?/.exec(text.slice(i))!
      const next = text[i + match[0].length]
      if (next !== undefined && /[A-Za-z0-9_.]/.test(next)) return null
      out.push({ k: 'num', v: Number(match[0]) })
      i += match[0].length
      continue
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_.:]*/.exec(text.slice(i))!
      out.push({ k: 'id', v: match[0] })
      i += match[0].length
      continue
    }
    const two = text.slice(i, i + 2)
    if (TWO_CHAR.includes(two)) {
      out.push({ k: 'op', v: two })
      i += 2
      continue
    }
    if (ONE_CHAR.includes(ch)) {
      out.push({ k: 'op', v: ch })
      i++
      continue
    }
    return null
  }
  return out
}

/** Binary operator levels, loosest first. */
const LEVELS: string[][] = [['|'], ['^'], ['&'], ['=', '!=', '<', '<=', '>', '>=', '~', '!~'], ['+', '-'], ['*', '%', '%%'], ['<?', '>?']]

export const COMPARISONS = LEVELS[3]

/** Parse an expression; null when it is not one (unknown characters, leftovers, bad syntax). */
export function parseExpression(text: string): Expr | null {
  const toks = tokenize(text)
  if (!toks || toks.length === 0) return null
  let at = 0
  const peekOp = (): string | null => {
    const tok = toks[at]
    return tok && tok.k === 'op' ? tok.v : null
  }

  const primary = (): Expr | null => {
    const tok = toks[at]
    if (!tok) return null
    if (tok.k === 'num') {
      at++
      return { t: 'num', v: tok.v }
    }
    if (tok.k === 'id') {
      at++
      const next = toks[at]
      if (next && next.k === 'op' && next.v === '(') {
        const arg = primary()
        return arg ? { t: 'fn', name: tok.v, a: arg } : null
      }
      return { t: 'id', name: tok.v }
    }
    if (tok.v === '(') {
      at++
      const inner = level(0)
      if (!inner || peekOp() !== ')') return null
      at++
      return inner
    }
    if (tok.v === '!' || tok.v === '-' || tok.v === '+' || tok.v === '@') {
      at++
      const operand = primary()
      return operand ? { t: 'un', op: tok.v, a: operand } : null
    }
    return null
  }

  const level = (n: number): Expr | null => {
    if (n === LEVELS.length) return primary()
    let left = level(n + 1)
    if (!left) return null
    for (;;) {
      const op = peekOp()
      if (op === null || !LEVELS[n].includes(op)) return left
      at++
      const right = level(n + 1)
      if (!right) return null
      left = { t: 'bin', op, a: left, b: right }
    }
  }

  const result = level(0)
  return result && at === toks.length ? result : null
}

// ---------------------------------------------------------------- build and constants

export interface BuildInput {
  /** token → points; null = talents unknown */
  talentPoints: Map<string, number> | null
  /** token of the player's hero tree; null = unknown */
  heroTree: string | null
  variables: Record<string, string>
  /** keys `${'buff'|'debuff'}:${token}` of auras that occur on either side */
  knownAuras: Set<string>
}

export interface Build {
  /** value of a plain identifier; null = unknown */
  constant(name: string): number | null
  /** parsed constant variables (null = text does not parse) */
  variable(name: string): Expr | null | undefined
  knownAura(kind: 'buff' | 'debuff', auraToken: string): boolean
}

const FIXED: Record<string, number> = {
  fight_remains: 1000,
  'target.time_to_die': 1000,
  gcd: 1.5,
  'gcd.max': 1.5,
}

/** The constants a player's build fixes (spec compare.md 8.2). */
export function createBuild(input: BuildInput): Build {
  const parsed = new Map<string, Expr | null>()
  return {
    constant(name) {
      if (Object.hasOwn(FIXED, name)) return FIXED[name]
      if (name.startsWith('talent.')) {
        const rest = name.slice('talent.'.length)
        const [talent, property, extra] = rest.split('.')
        if (extra !== undefined || !talent || !input.talentPoints || !input.talentPoints.has(talent)) return null
        const points = input.talentPoints.get(talent)!
        if (property === undefined || property === 'enabled') return points > 0 ? 1 : 0
        if (property === 'rank') return points
        return null
      }
      if (name.startsWith('hero_tree.')) {
        if (input.heroTree === null) return null
        return name.slice('hero_tree.'.length) === input.heroTree ? 1 : 0
      }
      return null
    },
    variable(name) {
      if (!Object.hasOwn(input.variables, name)) return undefined
      if (!parsed.has(name)) parsed.set(name, parseExpression(input.variables[name]))
      return parsed.get(name)
    },
    knownAura(kind, auraToken) {
      return input.knownAuras.has(`${kind}:${auraToken}`)
    },
  }
}

/** Nesting budget of constant folding; a variable costs `VARIABLE_COST`. */
export const CONSTANT_DEPTH = 32
export const VARIABLE_COST = 8

/** Constant value of an expression for a build; null = unknown. */
export function constantValue(expr: Expr, build: Build, depth = 0): number | null {
  if (depth > CONSTANT_DEPTH) return null
  const sub = (e: Expr, cost = 1) => constantValue(e, build, depth + cost)
  switch (expr.t) {
    case 'num':
      return expr.v
    case 'id': {
      const value = build.constant(expr.name)
      if (value !== null) return value
      if (expr.name.startsWith('variable.')) {
        const parsed = build.variable(expr.name.slice('variable.'.length))
        return parsed ? sub(parsed, VARIABLE_COST) : null
      }
      return null
    }
    case 'un': {
      const a = sub(expr.a)
      if (a === null) return null
      if (expr.op === '!') return a === 0 ? 1 : 0
      if (expr.op === '-') return -a
      if (expr.op === '@') return Math.abs(a)
      return a
    }
    case 'fn': {
      const a = sub(expr.a)
      if (a === null) return null
      if (expr.name === 'floor') return Math.floor(a)
      if (expr.name === 'ceil') return Math.ceil(a)
      return null
    }
    case 'bin': {
      const a = sub(expr.a)
      const b = sub(expr.b)
      switch (expr.op) {
        case '&':
          if (a === 0 || b === 0) return 0
          return a === null || b === null ? null : 1
        case '|':
          if ((a !== null && a !== 0) || (b !== null && b !== 0)) return 1
          return a === null || b === null ? null : 0
        case '^':
        case '~':
        case '!~':
          return null
      }
      if (a === null || b === null) return null
      switch (expr.op) {
        case '+':
          return a + b
        case '-':
          return a - b
        case '*':
          return a * b
        case '%':
          // OPEN: division by zero is not specified; SimulationCraft gives 0.
          return b === 0 ? 0 : a / b
        case '%%':
          return b === 0 ? 0 : a % b
        case '<?':
          return Math.max(a, b)
        case '>?':
          return Math.min(a, b)
        case '=':
          return a === b ? 1 : 0
        case '!=':
          return a !== b ? 1 : 0
        case '<':
          return a < b ? 1 : 0
        case '<=':
          return a <= b ? 1 : 0
        case '>':
          return a > b ? 1 : 0
        case '>=':
          return a >= b ? 1 : 0
      }
      return null
    }
  }
}
