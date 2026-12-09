import { describe, expect, it } from 'vitest'
import { PLAYER, sampleReport } from '../../fixtures/index'
import type { Report, SurvivalCheck } from '../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../contracts/scope'
import { filterDefRecords, selectDefensives, tally, judgeCheck } from './defensiveRows'

const scope = (patch: Partial<Scope> = {}): Scope => ({ ...DEFAULT_SCOPE, ...patch })

describe('defensives on the sample report', () => {
  it('tallies the checks in scope (death limit 3, called wipe on)', () => {
    const view = selectDefensives([sampleReport], scope())
    // pull 2's death at 258.7 s is after the called wipe
    expect(view.total).toEqual({
      events: 5,
      drops: 4,
      deaths: 1,
      used: 3,
      usedPct: 60,
      defensive: 2,
      potion: 1,
      healthstone: 1,
      missed: 1,
      missedDrops: 1,
      missedDeaths: 0,
      potionReadyUnused: 1,
      healthstoneReadyUnused: 1,
    })
  })

  it('sorts players by missed, missed deaths, events, then name', () => {
    const view = selectDefensives([sampleReport], scope())
    expect(view.players.map((row) => row.name)).toEqual(['Sèverine', 'Kestrel', 'Oduya', 'Quillon', 'Ysolde'])
    const open = selectDefensives([sampleReport], scope({ maxDeaths: null, stopAtCalledWipe: false }))
    // Quillon now has the death after the wipe too, with something ready: missed on a death
    expect(open.players.map((row) => row.name)).toEqual(['Quillon', 'Sèverine', 'Kestrel', 'Oduya', 'Ysolde'])
    expect(open.players[0].tally).toMatchObject({ events: 2, missed: 1, missedDeaths: 1, used: 1, usedPct: 50 })
  })

  it('applies the phase filter by the phase of the moment', () => {
    expect(selectDefensives([sampleReport], scope({ phase: 'p2' })).records.map((entry) => entry.record.player)).toEqual([PLAYER.ysolde])
    expect(
      selectDefensives([sampleReport], scope({ phase: 'p2', stopAtCalledWipe: false, maxDeaths: null })).records.map((entry) => entry.record.player),
    ).toEqual([PLAYER.quillon, PLAYER.ysolde])
    expect(selectDefensives([sampleReport], scope({ phase: 'p3' })).records).toEqual([])
  })

  it('pools players of several nights by name', () => {
    const other: Report = { ...sampleReport, log: { ...sampleReport.log, code: 'OtherNight0001' } }
    const view = selectDefensives([sampleReport, other], scope())
    expect(view.total.events).toBe(10)
    expect(view.players.find((row) => row.name === 'Sèverine')?.tally.events).toBe(2)
  })
})

describe('judging a check', () => {
  const base: SurvivalCheck = {
    pull: 1, t: 0, deathsBefore: 0, player: 1, kind: 'drop', abilityId: null, healthPct: 20,
    activeDefensives: [], potionHere: false, healthstoneHere: false, readyDefensives: [],
    potionReady: false, healthstoneReady: false, potionUsedSoFar: false, healthstoneUsedSoFar: false,
  }
  const judge = (patch: Partial<SurvivalCheck>) => judgeCheck(sampleReport, { ...base, ...patch })

  it('missed = nothing used and something ready', () => {
    expect(judge({ readyDefensives: ['Shield Wall'] }).missed).toBe(true)
    expect(judge({ potionReady: true }).missed).toBe(true)
    expect(judge({ healthstoneReady: true, activeDefensives: ['Shield Wall'] }).missed).toBe(false)
    expect(judge({ healthstoneReady: true, potionHere: true }).missed).toBe(false)
    expect(judge({}).missed).toBe(false)
    expect(judge({}).anythingReady).toBe(false)
  })

  it('used % is 0 without records, and the sub-filters split the lines', () => {
    expect(tally([]).usedPct).toBe(0)
    const records = [judge({ readyDefensives: ['A'] }), judge({ potionHere: true }), judge({})]
    expect(filterDefRecords(records, 'missed')).toHaveLength(1)
    expect(filterDefRecords(records, 'used')).toHaveLength(1)
    expect(filterDefRecords(records, 'all')).toHaveLength(3)
  })
})
