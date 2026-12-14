import { describe, expect, it } from 'vitest'
import { DEFAULT_SCOPE } from '../contracts/scope'
import {
  emptyMemory,
  formatRoute,
  parseHash,
  remember,
  resolveRoute,
  scopeFromQuery,
  scopeToQuery,
  type Places,
  type Route,
} from './route'

const PLACES: Places = {
  overview: ['pulls', 'egg-damage', 'heart', 'defensives', 'healers'],
  mechanics: [
    { phase: 'p1', panels: ['egg-fails', 'wave-fails', 'tank-fails', 'soaks'] },
    { phase: 'p2', panels: ['blight-vein', 'malice', 'wardens', 'avoidables'] },
    { phase: 'intermission', panels: ['soaks'] },
    { phase: 'p3', panels: ['burn', 'echoes', 'avoidables'] },
  ],
  compare: ['talents', 'similar', 'casts'],
  phases: ['p1', 'p2', 'intermission', 'p3'],
}
const CODE = 'aBcD1234EfGh5678'
const resolve = (hash: string, memory = emptyMemory(), dev = false) =>
  resolveRoute(parseHash(hash), { bosses: ['ulatek'], places: () => PLACES, memory, dev })

describe('route parse and format', () => {
  const routes: Route[] = [
    { kind: 'home' },
    { kind: 'log', log: CODE, boss: 'ulatek', view: { category: 'overview', panel: 'pulls' }, scope: DEFAULT_SCOPE },
    {
      kind: 'log',
      log: CODE,
      boss: 'ulatek',
      view: { category: 'mechanics', phase: 'p1', panel: 'egg-fails' },
      scope: { pulls: [3, 7], maxDeaths: null, maxLimit: null, stopAtCalledWipe: false, phase: null },
    },
    {
      kind: 'log',
      log: 'all',
      boss: 'ulatek',
      view: { category: 'overview', panel: 'heart' },
      scope: { pulls: null, maxDeaths: 0, maxLimit: 4, stopAtCalledWipe: true, phase: 'p2' },
    },
    { kind: 'log', log: CODE, boss: 'ulatek', view: { category: 'compare', view: 'casts' }, scope: DEFAULT_SCOPE },
  ]

  it('round-trips every kind of route', () => {
    for (const route of routes) expect(resolve(formatRoute(route))).toEqual(route)
  })

  it('writes the query inside the hash and leaves defaults out', () => {
    expect(formatRoute(routes[1])).toBe(`#/${CODE}/ulatek/overview/pulls`)
    expect(formatRoute(routes[2])).toBe(`#/${CODE}/ulatek/mechanics/p1/egg-fails?pulls=3,7&deaths=any&limit=any&wipe=off`)
    expect(formatRoute(routes[3])).toBe('#/all/ulatek/overview/heart?deaths=0&limit=4&phase=p2')
  })
})

describe('route fallbacks', () => {
  it('goes home for no or an invalid log', () => {
    expect(resolve('')).toEqual({ kind: 'home' })
    expect(resolve('#/')).toEqual({ kind: 'home' })
    expect(resolve('#/not-a-code!/ulatek')).toEqual({ kind: 'home' })
    expect(resolve('#/short/ulatek')).toEqual({ kind: 'home' })
  })

  it('accepts the fixture log only in dev', () => {
    expect(resolve('#/fixture/ulatek/overview/pulls').kind).toBe('home')
    expect(resolve('#/fixture/ulatek/overview/pulls', emptyMemory(), true).kind).toBe('log')
  })

  it('opens a bare log on Overview / Pulls', () => {
    const route = resolve(`#/${CODE}`)
    expect(route).toMatchObject({ kind: 'log', boss: 'ulatek', view: { category: 'overview', panel: 'pulls' } })
  })

  it('falls back to the nearest valid place', () => {
    expect(resolve(`#/${CODE}/ulatek/overview/nonsense`)).toMatchObject({ view: { category: 'overview', panel: 'pulls' } })
    expect(resolve(`#/${CODE}/ulatek/elsewhere/x`)).toMatchObject({ view: { category: 'overview', panel: 'pulls' } })
    expect(resolve(`#/${CODE}/ulatek/mechanics`)).toMatchObject({ view: { category: 'mechanics', phase: 'p1', panel: 'egg-fails' } })
    expect(resolve(`#/${CODE}/ulatek/mechanics/p9/burn`)).toMatchObject({ view: { phase: 'p1', panel: 'egg-fails' } })
    expect(resolve(`#/${CODE}/ulatek/mechanics/p3/nonsense`)).toMatchObject({ view: { phase: 'p3', panel: 'burn' } })
    expect(resolve(`#/${CODE}/ulatek/compare/x`)).toMatchObject({ view: { category: 'compare', view: 'talents' } })
    // an unknown boss: the default boss, and the rest of the path is not trusted
    expect(resolve(`#/${CODE}/nobody/mechanics/p2`)).toMatchObject({ boss: 'ulatek', view: { category: 'overview', panel: 'pulls' } })
  })

  it('uses the remembered panel of a category when the route names none', () => {
    let memory = remember(emptyMemory(), { category: 'mechanics', phase: 'p2', panel: 'wardens' })
    memory = remember(memory, { category: 'overview', panel: 'heart' })
    memory = remember(memory, { category: 'compare', view: 'similar' })
    expect(resolve(`#/${CODE}/ulatek/mechanics`, memory)).toMatchObject({ view: { phase: 'p2', panel: 'wardens' } })
    expect(resolve(`#/${CODE}/ulatek/mechanics/p3`, memory)).toMatchObject({ view: { phase: 'p3', panel: 'burn' } })
    expect(resolve(`#/${CODE}/ulatek/overview`, memory)).toMatchObject({ view: { panel: 'heart' } })
    expect(resolve(`#/${CODE}/ulatek/compare`, memory)).toMatchObject({ view: { view: 'similar' } })
    // a named panel wins over the memory
    expect(resolve(`#/${CODE}/ulatek/mechanics/p2/malice`, memory)).toMatchObject({ view: { panel: 'malice' } })
  })

  it('handles a phase without panels and no Compare views', () => {
    const places: Places = { ...PLACES, mechanics: [{ phase: 'p1', panels: [] }], compare: [] }
    const route = resolveRoute(parseHash(`#/${CODE}/ulatek/mechanics/p1/egg-fails`), { bosses: ['ulatek'], places: () => places })
    expect(route).toMatchObject({ view: { category: 'mechanics', phase: 'p1', panel: '' } })
    expect(formatRoute(route)).toBe(`#/${CODE}/ulatek/mechanics/p1`)
    const compare = resolveRoute(parseHash(`#/${CODE}/ulatek/compare/talents`), { bosses: ['ulatek'], places: () => places })
    expect(formatRoute(compare)).toBe(`#/${CODE}/ulatek/compare`)
  })
})

describe('scope ⇄ query', () => {
  const phases = PLACES.phases

  it('defaults: all pulls, 3 deaths, stop at the called wipe, all phases', () => {
    expect(scopeFromQuery({}, { phases })).toEqual(DEFAULT_SCOPE)
    expect(scopeToQuery(DEFAULT_SCOPE)).toBe('')
  })

  it('reads every parameter', () => {
    expect(scopeFromQuery({ pulls: '7,3,3,x,-1,0', deaths: 'any', limit: 'any', wipe: 'off', phase: 'p2' }, { phases })).toEqual({
      pulls: [3, 7],
      maxDeaths: null,
      maxLimit: null,
      stopAtCalledWipe: false,
      phase: 'p2',
    })
    expect(scopeFromQuery({ deaths: '0' }).maxDeaths).toBe(0)
    expect(scopeFromQuery({ deaths: '25' }).maxDeaths).toBe(10)
    expect(scopeFromQuery({ deaths: 'lots' }).maxDeaths).toBe(3)
    expect(scopeFromQuery({}).maxLimit).toBe(2)
    expect(scopeFromQuery({ limit: '0' }).maxLimit).toBe(0)
    expect(scopeFromQuery({ limit: '25' }).maxLimit).toBe(10)
    expect(scopeFromQuery({ limit: 'lots' }).maxLimit).toBe(2)
    expect(scopeFromQuery({ pulls: 'x' }).pulls).toBeNull()
    expect(scopeFromQuery({ wipe: 'on' }).stopAtCalledWipe).toBe(true)
  })

  it('drops an unknown phase and the pull selection in All raid nights', () => {
    expect(scopeFromQuery({ phase: 'p9' }, { phases }).phase).toBeNull()
    expect(scopeFromQuery({ pulls: '3' }, { allNights: true }).pulls).toBeNull()
  })

  it('writes pulls sorted and once each', () => {
    expect(scopeToQuery({ ...DEFAULT_SCOPE, pulls: [12, 3, 7, 3] })).toBe('pulls=3,7,12')
    expect(scopeToQuery({ ...DEFAULT_SCOPE, maxDeaths: 5 })).toBe('deaths=5')
    expect(scopeToQuery({ ...DEFAULT_SCOPE, pulls: [] })).toBe('')
  })

  it('reads a query with encoded commas', () => {
    expect(parseHash('#/x/y?pulls=3%2C7&deaths=any').query).toEqual({ pulls: '3,7', deaths: 'any' })
  })
})
