import { describe, expect, it } from 'vitest'
import { abilityCondition, blame, conditionOf, holds, leafKey, leaves, simplify, type Cond, type Leaf } from './condition'
import { createBuild, parseExpression, type BuildInput } from './expr'
import { describe as describeCond, describeBroken } from './wording'

const build = (over: Partial<BuildInput> = {}) =>
  createBuild({
    talentPoints: new Map([
      ['frostfire_bolt', 1],
      ['splinterstorm', 0],
    ]),
    heroTree: null,
    variables: {},
    knownAuras: new Set(['buff:icicles', 'buff:brain_freeze', 'debuff:freezing', 'buff:fof', 'buff:bloodlust']),
    ...over,
  })

const L = (token: string, min: number, max: number, kind: 'buff' | 'debuff' = 'buff'): Leaf => ({ k: 'leaf', kind, token, min, max })
const T: Cond = { k: 'true' }
const F: Cond = { k: 'false' }

const cond = (text: string, wanted = true, b = build()) => conditionOf(parseExpression(text)!, wanted, b)
const simple = (text: string, wanted = true, b = build()) => simplify(cond(text, wanted, b))

describe('condition of an expression', () => {
  it('turns constants into true or false', () => {
    expect(cond('talent.frostfire_bolt')).toEqual(T)
    expect(cond('talent.frostfire_bolt', false)).toEqual(F)
    expect(cond('talent.splinterstorm')).toEqual(F)
    expect(cond('active_enemies>2')).toEqual(T)
  })

  it('reads aura values by property', () => {
    expect(cond('buff.icicles.up')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.react')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.down')).toEqual(L('icicles', 0, 0))
    expect(cond('buff.icicles.down', false)).toEqual(L('icicles', 1, Infinity))
    expect(cond('debuff.freezing.remains')).toEqual(L('freezing', 1, Infinity, 'debuff'))
    expect(cond('dot.freezing.ticking')).toEqual(L('freezing', 1, Infinity, 'debuff'))
    expect(cond('buff.icicles.at_max_stacks')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.at_max_stacks', false)).toEqual(T)
    expect(cond('buff.icicles.duration')).toEqual(T)
    // unknown aura, or no property: not an aura value
    expect(cond('buff.unknown.up')).toEqual(T)
    expect(cond('buff.icicles')).toEqual(T)
    expect(cond('debuff.icicles.up')).toEqual(T)
  })

  it('negates and applies De Morgan', () => {
    expect(cond('!buff.icicles.up')).toEqual(L('icicles', 0, 0))
    expect(cond('buff.icicles.up&buff.fof.up')).toEqual({ k: 'all', parts: [L('icicles', 1, Infinity), L('fof', 1, Infinity)] })
    expect(cond('buff.icicles.up&buff.fof.up', false)).toEqual({ k: 'any', parts: [L('icicles', 0, 0), L('fof', 0, 0)] })
    expect(cond('!(buff.icicles.up|buff.fof.up)')).toEqual({ k: 'all', parts: [L('icicles', 0, 0), L('fof', 0, 0)] })
    expect(cond('-buff.icicles.up')).toEqual(T)
  })

  it('compares stacks', () => {
    expect(cond('buff.icicles.stack>2')).toEqual(L('icicles', 3, Infinity))
    expect(cond('buff.icicles.stack>2.5')).toEqual(L('icicles', 3, Infinity))
    expect(cond('buff.icicles.stack>=2.5')).toEqual(L('icicles', 3, Infinity))
    expect(cond('buff.icicles.stack<3')).toEqual(L('icicles', 0, 2))
    expect(cond('buff.icicles.stack<2.5')).toEqual(L('icicles', 0, 2))
    expect(cond('buff.icicles.stack<=2.5')).toEqual(L('icicles', 0, 2))
    expect(cond('buff.icicles.stack=4')).toEqual(L('icicles', 4, 4))
    expect(cond('buff.icicles.stack!=0')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.stack!=3')).toEqual(T)
    expect(cond('buff.icicles.stack<0')).toEqual(F)
    expect(cond('buff.icicles.stack>=0')).toEqual(T)
    expect(cond('buff.icicles.stack>active_enemies')).toEqual(T)
    // inverted when not wanted, mirrored when the aura is on the right
    expect(cond('buff.icicles.stack>2', false)).toEqual(L('icicles', 0, 2))
    expect(cond('2<buff.icicles.stack')).toEqual(L('icicles', 3, Infinity))
    expect(cond('5-1<=buff.icicles.react')).toEqual(L('icicles', 4, Infinity))
    expect(cond('buff.icicles.stack=buff.fof.stack')).toEqual(T)
    expect(cond('buff.icicles.stack~2')).toEqual(T)
    expect(cond('buff.icicles.stack+1>2')).toEqual(T)
  })

  it('compares remaining time', () => {
    expect(cond('buff.icicles.remains>3')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.remains>=gcd')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.remains>=active_enemies')).toEqual(L('icicles', 1, Infinity))
    expect(cond('buff.icicles.remains>=0')).toEqual(T)
    expect(cond('buff.icicles.remains=0')).toEqual(L('icicles', 0, 0))
    expect(cond('buff.icicles.remains<=0')).toEqual(L('icicles', 0, 0))
    expect(cond('buff.icicles.remains<3')).toEqual(T)
    expect(cond('buff.icicles.remains>0', false)).toEqual(L('icicles', 0, 0))
    expect(cond('buff.icicles.up=1')).toEqual(T)
  })

  it('follows variables and stops at the depth limit', () => {
    const b = build({ variables: { ready: 'buff.icicles.up&!buff.fof.up', loop: 'variable.loop' } })
    expect(simple('variable.ready', true, b)).toEqual({ k: 'all', parts: [L('icicles', 1, Infinity), L('fof', 0, 0)] })
    expect(cond('variable.loop', true, b)).toEqual(T)
    expect(cond('variable.unknown', true, b)).toEqual(T)
  })
})

describe('simplification', () => {
  it('joins touching leaves in any-of and drops false parts', () => {
    expect(simple('buff.icicles.stack<2|buff.icicles.stack=2|talent.splinterstorm')).toEqual(L('icicles', 0, 2))
    expect(simple('buff.icicles.stack=1|buff.icicles.stack=4')).toEqual({ k: 'any', parts: [L('icicles', 1, 1), L('icicles', 4, 4)] })
    expect(simple('buff.icicles.down|buff.icicles.up')).toEqual(T)
    expect(simple('buff.icicles.up|talent.frostfire_bolt')).toEqual(T)
    expect(simple('talent.splinterstorm|talent.splinterstorm')).toEqual(F)
  })

  it('intersects leaves in all-of', () => {
    expect(simple('buff.icicles.stack>1&buff.icicles.stack<4')).toEqual(L('icicles', 2, 3))
    expect(simple('buff.icicles.up&buff.icicles.down')).toEqual(F)
    expect(simple('buff.icicles.up&talent.frostfire_bolt')).toEqual(L('icicles', 1, Infinity))
    expect(simple('talent.frostfire_bolt&talent.frostfire_bolt')).toEqual(T)
  })

  it('flattens nested groups', () => {
    expect(simple('(buff.icicles.up&buff.fof.up)&buff.brain_freeze.up')).toEqual({
      k: 'all',
      parts: [L('icicles', 1, Infinity), L('fof', 1, Infinity), L('brain_freeze', 1, Infinity)],
    })
    expect(simple('buff.icicles.up|(buff.fof.up|buff.brain_freeze.up)')).toEqual({
      k: 'any',
      parts: [L('icicles', 1, Infinity), L('fof', 1, Infinity), L('brain_freeze', 1, Infinity)],
    })
  })

  it('drops parts implied by a top-level leaf', () => {
    expect(simple('buff.icicles.up|buff.icicles.stack>2&buff.fof.up')).toEqual(L('icicles', 1, Infinity))
    expect(simple('buff.icicles.up|buff.fof.up&buff.brain_freeze.up')).toEqual({
      k: 'any',
      parts: [L('icicles', 1, Infinity), { k: 'all', parts: [L('fof', 1, Infinity), L('brain_freeze', 1, Infinity)] }],
    })
  })
})

describe('ability rules', () => {
  const rules = {
    actions: {
      ice_lance: ['buff.fof.react', 'buff.icicles.stack>=4&!buff.brain_freeze.up'],
      frostbolt: [''],
      flurry: ['talent.splinterstorm'],
      blink: ['$$$'],
      comet_storm: ['buff.unknown.up'],
    },
    variables: {},
  }

  it('makes one condition from all lines', () => {
    expect(abilityCondition('Ice Lance', rules, build())).toEqual({
      k: 'any',
      parts: [L('fof', 1, Infinity), { k: 'all', parts: [L('icicles', 4, Infinity), L('brain_freeze', 0, 0)] }],
    })
  })

  it('has no rule when missing, always true or never true', () => {
    expect(abilityCondition('Frostbolt', rules, build())).toBeNull()
    expect(abilityCondition('Flurry', rules, build())).toBeNull()
    expect(abilityCondition('Blink', rules, build())).toBeNull()
    expect(abilityCondition('Comet Storm', rules, build())).toBeNull()
    expect(abilityCondition('Fireball', rules, build())).toBeNull()
    expect(abilityCondition('Constructor', rules, build())).toBeNull()
  })
})

describe('evaluation', () => {
  const rule: Cond = { k: 'any', parts: [L('fof', 1, Infinity), { k: 'all', parts: [L('icicles', 4, Infinity), L('brain_freeze', 0, 0)] }] }
  const stacksFrom = (values: Record<string, number | null>) => (leaf: Leaf) => values[leaf.token] ?? null

  it('holds with the benefit of the doubt', () => {
    expect(holds(rule, stacksFrom({ fof: 1, icicles: 0, brain_freeze: 0 }))).toBe(true)
    expect(holds(rule, stacksFrom({ fof: 0, icicles: 5, brain_freeze: 0 }))).toBe(true)
    expect(holds(rule, stacksFrom({ fof: 0, icicles: 5, brain_freeze: 1 }))).toBe(false)
    expect(holds(rule, stacksFrom({ fof: null, icicles: 0, brain_freeze: 1 }))).toBe(true)
    expect(holds(T, () => 0)).toBe(true)
    expect(holds(F, () => 0)).toBe(false)
  })

  it('blames the leaves whose fix alone makes the rule hold', () => {
    const b = blame(rule, stacksFrom({ fof: 0, icicles: 5, brain_freeze: 1 }))
    // fixing fof alone helps; fixing brain freeze alone helps too
    expect(b.map((l) => l.token)).toEqual(['fof', 'brain_freeze'])
    const both: Cond = { k: 'all', parts: [L('icicles', 4, Infinity), L('brain_freeze', 0, 0)] }
    const all = blame(both, stacksFrom({ icicles: 1, brain_freeze: 1 }))
    // no single fix is enough: every failing leaf
    expect(all.map((l) => l.token)).toEqual(['icicles', 'brain_freeze'])
    // a leaf with unknown stacks is never blamed
    expect(blame(both, stacksFrom({ icicles: null, brain_freeze: 1 })).map((l) => l.token)).toEqual(['brain_freeze'])
    expect(blame(rule, stacksFrom({ fof: 1, icicles: 0, brain_freeze: 0 }))).toEqual([])
  })

  it('lists leaves and keys them', () => {
    expect(leaves(rule).map((l) => l.token)).toEqual(['fof', 'icicles', 'brain_freeze'])
    expect(leafKey(L('icicles', 4, Infinity))).toBe('buff:icicles:4:inf')
    expect(leafKey(L('freezing', 0, 0, 'debuff'))).toBe('debuff:freezing:0:0')
  })
})

describe('wording', () => {
  const nameOf = (leaf: Leaf) => (leaf.token === 'fof' ? 'Fingers of Frost' : leaf.token.replace(/_/g, ' '))

  it('describes conditions', () => {
    const rule: Cond = { k: 'any', parts: [L('fof', 1, Infinity), { k: 'all', parts: [L('icicles', 4, Infinity), L('brain_freeze', 0, 0)] }] }
    expect(describeCond(rule, nameOf)).toBe('Fingers of Frost up or (icicles at 4+ stacks and no brain freeze)')
    expect(describeCond(L('icicles', 0, 2), nameOf)).toBe('icicles at 2 stacks or fewer')
    expect(describeCond(L('icicles', 3, 3), nameOf)).toBe('icicles at exactly 3 stacks')
    expect(describeCond(L('icicles', 2, 3), nameOf)).toBe('icicles at 2 to 3 stacks')
  })

  it('describes how a cast broke a leaf', () => {
    expect(describeBroken(L('fof', 1, Infinity), nameOf)).toBe('without Fingers of Frost')
    expect(describeBroken(L('icicles', 4, Infinity), nameOf)).toBe('with under 4 stacks of icicles')
    expect(describeBroken(L('brain_freeze', 0, 0), nameOf)).toBe('with brain freeze up')
    expect(describeBroken(L('icicles', 0, 1), nameOf)).toBe('with over 1 stack of icicles')
    expect(describeBroken(L('icicles', 3, 3), nameOf)).toBe('not at exactly 3 stacks of icicles')
    expect(describeBroken(L('icicles', 2, 3), nameOf)).toBe('outside 2 to 3 stacks of icicles')
  })
})
