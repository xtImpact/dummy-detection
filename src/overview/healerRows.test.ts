import { describe, expect, it } from 'vitest'
import { PLAYER, sampleReport } from '../../fixtures/index'
import type { Emergency, EmergencyReaction, Report } from '../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../contracts/scope'
import {
  DEFAULT_LIMITS,
  filterEmergencyLines,
  filterTankHitLines,
  isDefaultLimits,
  selectEmergencies,
  selectTankHits,
  setLimit,
} from './healerRows'

const scope = (patch: Partial<Scope> = {}): Scope => ({ ...DEFAULT_SCOPE, ...patch })
const H = PLAYER.mirelle
const R = PLAYER.tavish

const reaction = (healer: number, patch: Partial<EmergencyReaction> = {}): EmergencyReaction => ({
  healer,
  status: 'none',
  reactionMs: null,
  spell: null,
  external: false,
  readyButtons: [],
  coveredByOther: false,
  ...patch,
})
const emergency = (t: number, patch: Partial<Emergency>, reactions: EmergencyReaction[]): Emergency => ({
  pull: 1,
  t,
  deathsBefore: 0,
  victim: PLAYER.quillon,
  abilityId: null,
  healthPct: 20,
  concurrentLow: 1,
  died: false,
  timeToDeathMs: null,
  fastestMs: null,
  fastestHealer: null,
  reactions,
  ...patch,
})

// A: instant death (hidden). B: died after 1.2 s. C: covered fast. D: two casts.
const report: Report = {
  ...sampleReport,
  healing: {
    tankHits: sampleReport.healing.tankHits,
    emergencies: [
      emergency(1000, { died: true, timeToDeathMs: 300 }, [reaction(H), reaction(R, { readyButtons: ['Riptide'] })]),
      emergency(2000, { died: true, timeToDeathMs: 1200, fastestMs: 1500 }, [
        reaction(H),
        reaction(R, { readyButtons: ['Riptide'] }),
      ]),
      emergency(3000, { fastestMs: 400, fastestHealer: H }, [
        reaction(H, { status: 'instant', reactionMs: 400, spell: 'Flash', readyButtons: ['Flash'] }),
        reaction(R, { coveredByOther: true }),
      ]),
      emergency(4000, { fastestMs: 1000, fastestHealer: R }, [
        reaction(H, { status: 'cast', reactionMs: 2000, spell: 'Heal', readyButtons: ['Flash'] }),
        reaction(R, { status: 'cast', reactionMs: 1000, spell: 'Surge' }),
      ]),
    ],
  },
}

describe('emergencies', () => {
  it('hides instant deaths and judges every reaction', () => {
    const view = selectEmergencies([report], scope(), DEFAULT_LIMITS)
    expect(view.shown.map((entry) => entry.record.t)).toEqual([2000, 3000, 4000])
    expect(view.hidden).toBe(1)
    expect(view.died).toBe(1)
    expect(view.fastestAverageMs).toBe(967)
    expect(view.fastestMedianMs).toBe(1000)
    expect(view.readyChances).toBe(3)
    expect(view.readyInstant).toBe(1)
    expect(view.readyInstantPct).toBe(33)
    expect(view.missedWhileReady).toBe(1)
  })

  it('per healer, sorted by average reaction', () => {
    const view = selectEmergencies([report], scope(), DEFAULT_LIMITS)
    expect(view.healers.map((row) => row.name)).toEqual(['Tavish', 'Mirelle'])
    const [tavish, mirelle] = view.healers
    expect(tavish).toMatchObject({ chances: 3, instant: 0, cast: 1, coveredFast: 1, tooShort: 0, missedWhileReady: 1, missedDied: 1, averageMs: 1000, medianMs: 1000, spec: 'Restoration' })
    expect(mirelle).toMatchObject({ chances: 3, instant: 1, cast: 1, castWithInstantReady: 1, tooShort: 1, missedWhileReady: 0, missedDied: 0, averageMs: 1200, medianMs: 1200 })
  })

  it('a no-heal is excused only by a fast cover or a death too quick for a cast', () => {
    // cast limit down to the instant limit: B's 1.2 s is long enough, Mirelle missed it
    const view = selectEmergencies([report], scope(), { instant: 0.5, cast: 0.5 })
    const mirelle = view.healers.find((row) => row.name === 'Mirelle')!
    expect(mirelle.tooShort).toBe(0)
    expect(mirelle.missedDied).toBe(1)
    expect(mirelle.missedWhileReady).toBe(0)
    // a higher instant limit hides B too
    expect(selectEmergencies([report], scope(), { instant: 1.5, cast: 1.7 }).hidden).toBe(2)
  })

  it('sub-filters pick drill-down lines', () => {
    const tavish = selectEmergencies([report], scope(), DEFAULT_LIMITS).healers[0]
    expect(filterEmergencyLines(tavish.lines, 'missedReady').map((line) => line.entry.record.t)).toEqual([2000])
    expect(filterEmergencyLines(tavish.lines, 'died').map((line) => line.entry.record.t)).toEqual([2000])
    expect(filterEmergencyLines(tavish.lines, 'all')).toHaveLength(3)
  })

  it('healers without an average are ordered by name', () => {
    const quiet: Report = {
      ...report,
      healing: { ...report.healing, emergencies: [emergency(5000, {}, [reaction(R), reaction(H)])] },
    }
    expect(selectEmergencies([quiet], scope(), DEFAULT_LIMITS).healers.map((row) => row.name)).toEqual(['Mirelle', 'Tavish'])
  })

  it('the scope and the phase filter apply', () => {
    expect(selectEmergencies([sampleReport], scope({ pulls: [2] }), DEFAULT_LIMITS).shown).toHaveLength(1)
    expect(selectEmergencies([sampleReport], scope({ maxDeaths: 0 }), DEFAULT_LIMITS).shown).toHaveLength(1)
    expect(selectEmergencies([sampleReport], scope({ phase: 'p2' }), DEFAULT_LIMITS).shown).toHaveLength(0)
  })
})

describe('tank hits', () => {
  it('per healer and in total', () => {
    const view = selectTankHits([sampleReport], scope())
    expect(view.windows).toHaveLength(2)
    expect(view).toMatchObject({ healedAny: 2, healedAnyPct: 100, fastestAverageMs: 750, low: 1, died: 1 })
    expect(view.healers.map((row) => row.name)).toEqual(['Mirelle', 'Tavish'])
    expect(view.healers[0]).toMatchObject({ windows: 2, healed: 2, notHealed: 0, healedPct: 100, averageHeals: 1.5, externals: 1, averageMs: 1050, medianMs: 1050 })
    expect(view.healers[1]).toMatchObject({ windows: 2, healed: 1, notHealed: 1, healedPct: 50, averageHeals: 1, externals: 0, averageMs: 300 })
    expect(filterTankHitLines(view.healers[1].lines, 'notHealed')).toHaveLength(1)
    expect(filterTankHitLines(view.healers[1].lines, 'healed')).toHaveLength(1)
  })

  it('honours the death limit', () => {
    expect(selectTankHits([sampleReport], scope({ maxDeaths: 1 })).windows).toHaveLength(1)
  })
})

describe('healer limits', () => {
  it('round to tenths, clamp and stay linked', () => {
    expect(setLimit(DEFAULT_LIMITS, 'instant', 2.04)).toEqual({ instant: 2, cast: 2 })
    expect(setLimit(DEFAULT_LIMITS, 'instant', 0.96)).toEqual({ instant: 1, cast: 1.7 })
    expect(setLimit(DEFAULT_LIMITS, 'cast', 0.3)).toEqual({ instant: 0.3, cast: 0.3 })
    expect(setLimit(DEFAULT_LIMITS, 'instant', 9)).toEqual({ instant: 5, cast: 5 })
    expect(setLimit(DEFAULT_LIMITS, 'cast', 0)).toEqual({ instant: 0.1, cast: 0.1 })
    expect(setLimit(DEFAULT_LIMITS, 'instant', -1)).toEqual({ instant: 0, cast: 1.7 })
    expect(setLimit(DEFAULT_LIMITS, 'cast', Number.NaN)).toBe(DEFAULT_LIMITS)
    expect(isDefaultLimits(DEFAULT_LIMITS)).toBe(true)
    expect(isDefaultLimits({ instant: 0.5, cast: 2 })).toBe(false)
  })
})
