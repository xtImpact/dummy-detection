import { describe, expect, it } from 'vitest'
import type { PullSummary } from '../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../contracts/scope'
import { inScope, phaseAt, pullInScope } from './scope'

const pull: PullSummary = {
  n: 2,
  fightId: 7,
  kill: false,
  bossPct: 71.5,
  startMs: 100_000,
  endMs: 320_000,
  deaths: 9,
  wipeCalledT: 200_000,
  playerIds: [1, 2],
  tankIds: [1],
  phases: [
    { key: 'p1', startMs: 100_000, bossPct: null },
    { key: 'p2', startMs: 250_000, bossPct: 70 },
  ],
}
const scope = (patch: Partial<Scope> = {}): Scope => ({ ...DEFAULT_SCOPE, ...patch })

describe('inScope', () => {
  it('keeps a record at or below the death limit and drops one above it', () => {
    expect(inScope({ pull: 2, t: 1000, deathsBefore: 3 }, pull, scope())).toBe(true)
    expect(inScope({ pull: 2, t: 1000, deathsBefore: 4 }, pull, scope())).toBe(false)
    expect(inScope({ pull: 2, t: 1000, deathsBefore: 40 }, pull, scope({ maxDeaths: null }))).toBe(true)
  })

  it('drops a record once more than the boss limit of hatched Vipers came strictly before it (default 2)', () => {
    const vipers = { ...pull, limitTs: [10_000, 20_000, 30_000] }
    expect(inScope({ pull: 2, t: 30_000, deathsBefore: 0 }, vipers, scope())).toBe(true) // the third is not before it
    expect(inScope({ pull: 2, t: 30_001, deathsBefore: 0 }, vipers, scope())).toBe(false)
    expect(inScope({ pull: 2, t: 30_001, deathsBefore: 0 }, vipers, scope({ maxLimit: 3 }))).toBe(true)
    expect(inScope({ pull: 2, t: 30_001, deathsBefore: 0 }, vipers, scope({ maxLimit: null }))).toBe(true)
    expect(inScope({ pull: 2, t: 90_000, deathsBefore: 0 }, pull, scope({ maxLimit: 0 }))).toBe(true) // a boss without one
  })

  it('keeps a record exactly at the called wipe and drops later ones while the switch is on', () => {
    expect(inScope({ pull: 2, t: 200_000, deathsBefore: 0 }, pull, scope())).toBe(true)
    expect(inScope({ pull: 2, t: 200_001, deathsBefore: 0 }, pull, scope())).toBe(false)
    expect(inScope({ pull: 2, t: 200_001, deathsBefore: 0 }, pull, scope({ stopAtCalledWipe: false }))).toBe(true)
    expect(inScope({ pull: 2, t: 900_000, deathsBefore: 0 }, { ...pull, wipeCalledT: null }, scope())).toBe(true)
  })

  it('honours the pull selection', () => {
    expect(inScope({ pull: 2, t: 0, deathsBefore: 0 }, pull, scope({ pulls: [1, 3] }))).toBe(false)
    expect(inScope({ pull: 2, t: 0, deathsBefore: 0 }, pull, scope({ pulls: [2] }))).toBe(true)
    expect(pullInScope(pull, scope({ pulls: [1, 3] }))).toBe(false)
    expect(pullInScope(pull, scope())).toBe(true)
  })

  it('ignores the phase filter', () => {
    expect(inScope({ pull: 2, t: 0, deathsBefore: 0 }, pull, scope({ phase: 'p3' }))).toBe(true)
  })
})

describe('phaseAt', () => {
  it('is the phase with the latest start at or before the moment', () => {
    expect(phaseAt(pull, 0)).toBe('p1')
    expect(phaseAt(pull, 149_999)).toBe('p1')
    expect(phaseAt(pull, 150_000)).toBe('p2')
  })
})
