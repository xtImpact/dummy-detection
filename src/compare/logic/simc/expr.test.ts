import { describe, expect, it } from 'vitest'
import { constantValue, createBuild, parseExpression, tokenize, type BuildInput, type Expr } from './expr'
import { token } from './token'

const build = (over: Partial<BuildInput> = {}) =>
  createBuild({
    talentPoints: new Map([
      ['frostfire_bolt', 1],
      ['splinterstorm', 0],
      ['icy_veins', 2],
    ]),
    heroTree: 'spellslinger',
    variables: {},
    knownAuras: new Set(),
    ...over,
  })

const value = (text: string, b = build()) => {
  const expr = parseExpression(text)
  if (!expr) throw new Error(`does not parse: ${text}`)
  return constantValue(expr, b)
}

/** Compact text of a tree, to check precedence. */
function show(e: Expr): string {
  switch (e.t) {
    case 'num':
      return String(e.v)
    case 'id':
      return e.name
    case 'un':
      return `${e.op}${show(e.a)}`
    case 'fn':
      return `${e.name}(${show(e.a)})`
    case 'bin':
      return `(${show(e.a)}${e.op}${show(e.b)})`
  }
}

describe('token', () => {
  it('makes SimulationCraft tokens', () => {
    expect(token('Arcane Missiles')).toBe('arcane_missiles')
    expect(token("Rollin' Hot")).toBe('rollin_hot')
    expect(token('Mastery: Ignite')).toBe('mastery_ignite')
    expect(token('  Fists of - Fury ')).toBe('fists_of_fury')
    expect(token('Glacial Spike!')).toBe('glacial_spike')
    expect(token('Ice_Lance')).toBe('ice_lance')
  })
})

describe('tokenizer', () => {
  it('reads numbers, identifiers and operators', () => {
    expect(tokenize('buff.x.stack>=2.5&!a')).toEqual([
      { k: 'id', v: 'buff.x.stack' },
      { k: 'op', v: '>=' },
      { k: 'num', v: 2.5 },
      { k: 'op', v: '&' },
      { k: 'op', v: '!' },
      { k: 'id', v: 'a' },
    ])
    expect(tokenize('a <? b %% c !~ d')!.map((t) => t.v)).toEqual(['a', '<?', 'b', '%%', 'c', '!~', 'd'])
    expect(tokenize('prev_gcd.1.frozen_orb')).toEqual([{ k: 'id', v: 'prev_gcd.1.frozen_orb' }])
    expect(tokenize('target_if=min:x')!.map((t) => t.v)).toEqual(['target_if', '=', 'min:x'])
  })

  it('refuses unknown characters and numbers glued to letters', () => {
    expect(tokenize('a$b')).toBeNull()
    expect(tokenize('2a')).toBeNull()
    expect(tokenize('1.2.3')).toBeNull()
    expect(tokenize('3_')).toBeNull()
    expect(tokenize('a,b')).toBeNull()
  })
})

describe('parser', () => {
  it('follows the precedence levels', () => {
    expect(show(parseExpression('a|b&c')!)).toBe('(a|(b&c))')
    expect(show(parseExpression('a^b|c')!)).toBe('((a^b)|c)')
    expect(show(parseExpression('a&b^c')!)).toBe('((a&b)^c)')
    expect(show(parseExpression('a<b+c*d')!)).toBe('(a<(b+(c*d)))')
    expect(show(parseExpression('a*b<?c')!)).toBe('(a*(b<?c))')
    expect(show(parseExpression('a-b-c')!)).toBe('((a-b)-c)')
    expect(show(parseExpression('!a&b')!)).toBe('(!a&b)')
    expect(show(parseExpression('-a*b')!)).toBe('(-a*b)')
    expect(show(parseExpression('!(a&b)')!)).toBe('!(a&b)')
    expect(show(parseExpression('floor(a%2)+1')!)).toBe('(floor((a%2))+1)')
    expect(show(parseExpression('@-3')!)).toBe('@-3')
  })

  it('refuses incomplete text', () => {
    expect(parseExpression('')).toBeNull()
    expect(parseExpression('a&')).toBeNull()
    expect(parseExpression('(a')).toBeNull()
    expect(parseExpression('a)')).toBeNull()
    expect(parseExpression('a b')).toBeNull()
    expect(parseExpression('a&&b')).toBeNull()
  })
})

describe('constant values', () => {
  it('knows the fixed constants', () => {
    expect(value('fight_remains')).toBe(1000)
    expect(value('target.time_to_die<15')).toBe(0)
    expect(value('gcd.max*2')).toBe(3)
    expect(value('gcd')).toBe(1.5)
    expect(value('active_enemies')).toBeNull()
  })

  it('reads talents and the hero tree', () => {
    expect(value('talent.frostfire_bolt')).toBe(1)
    expect(value('talent.splinterstorm.enabled')).toBe(0)
    expect(value('talent.icy_veins.rank')).toBe(2)
    expect(value('talent.unknown_one')).toBeNull()
    expect(value('talent.icy_veins.other')).toBeNull()
    expect(value('hero_tree.spellslinger')).toBe(1)
    expect(value('hero_tree.frostfire')).toBe(0)
    expect(value('hero_tree.frostfire', build({ heroTree: null }))).toBeNull()
    expect(value('talent.frostfire_bolt', build({ talentPoints: null }))).toBeNull()
  })

  it('folds operators', () => {
    expect(value('1+2*3')).toBe(7)
    expect(value('7%2')).toBe(3.5)
    expect(value('7%%2')).toBe(1)
    expect(value('3<?5')).toBe(5)
    expect(value('3>?5')).toBe(3)
    expect(value('!0')).toBe(1)
    expect(value('!4')).toBe(0)
    expect(value('-2+@-3')).toBe(1)
    expect(value('floor(2.7)+ceil(2.1)')).toBe(5)
    expect(value('round(2.7)')).toBeNull()
    expect(value('2=2')).toBe(1)
    expect(value('2!=2')).toBe(0)
    expect(value('1<=1')).toBe(1)
    expect(value('1^1')).toBeNull()
    expect(value('1~1')).toBeNull()
  })

  it('folds & and | with unknown sides', () => {
    expect(value('active_enemies&0')).toBe(0)
    expect(value('0&active_enemies')).toBe(0)
    expect(value('active_enemies&1')).toBeNull()
    expect(value('2&3')).toBe(1)
    expect(value('active_enemies|2')).toBe(1)
    expect(value('active_enemies|0')).toBeNull()
    expect(value('0|0')).toBe(0)
    expect(value('active_enemies+1')).toBeNull()
  })

  it('resolves variables up to the nesting limit', () => {
    const b = build({ variables: { a: 'variable.b+1', b: 'talent.icy_veins.rank', bad: 'a$', loop: 'variable.loop' } })
    expect(value('variable.a', b)).toBe(3)
    expect(value('variable.bad', b)).toBeNull()
    expect(value('variable.none', b)).toBeNull()
    expect(value('variable.loop', b)).toBeNull()
    // four variables cost 32: the fourth level is still read, a fifth is not
    const chain = (n: number) => {
      const variables: Record<string, string> = {}
      for (let i = 0; i < n; i++) variables[`v${i}`] = i === n - 1 ? '5' : `variable.v${i + 1}`
      return build({ variables })
    }
    expect(value('variable.v0', chain(4))).toBe(5)
    expect(value('variable.v0', chain(5))).toBeNull()
  })
})
