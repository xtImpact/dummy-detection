import { describe, expect, it } from 'vitest'
import { fixtureReport } from '../../../../fixtures/index'
import type { Report } from '../../../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../../../contracts/scope'
import type { CarryRecord, EggFail } from '../engine/eggCarriers'
import type { SoakRecord } from '../engine/soaks'
import type { UntankedCast } from '../engine/tankDuty'
import {
  collisionIncidents,
  combatTime,
  eggFailsOfPull,
  judgeCarry,
  pickupVerdict,
  selectCarriers,
  selectEggFails,
  setCarryLimit,
} from './eggFailsSelect'
import { intPercent, oneDecimalPercent, roundBuckets, shortDuration, type Item } from './p1Select'
import { nameSpellings, noteGroupOf, parseGroupsNote, rejudgeWithNote } from './soaksNote'
import { selectP1Soaks, selectShatteringSoaks } from './soaksSelect'
import { isUncertain, selectTankFails, tankFailsOfPull } from './tankFailsSelect'
import { selectWaveFails } from './waveFailsSelect'

const scope = (over: Partial<Scope> = {}): Scope => ({ ...DEFAULT_SCOPE, ...over })
const anyScope = scope({ maxDeaths: null, stopAtCalledWipe: false })
const withMechanics = (mechanics: Record<string, unknown>): Report => ({ ...fixtureReport, mechanics: { ...fixtureReport.mechanics, ...mechanics } })

// ---------------------------------------------------------------- basics

describe('number helpers', () => {
  it('percentages and the empty whole', () => {
    expect(intPercent(1, 3)).toBe(33)
    expect(intPercent(0, 0)).toBe(0)
    expect(intPercent(0, 0, 100)).toBe(100)
    expect(oneDecimalPercent(1, 3)).toBe(33.3)
    expect(oneDecimalPercent(5, 0)).toBe(0)
  })

  it('round buckets by t', () => {
    expect(roundBuckets([0, 74_999, 75_000, 139_999, 140_000])).toEqual([
      { label: 'Round 1', count: 2, percent: 40 },
      { label: 'Round 2', count: 2, percent: 40 },
      { label: 'Round 3+', count: 1, percent: 20 },
    ])
  })

  it('short durations', () => {
    expect(shortDuration(59_940)).toBe('59.9 s')
    expect(shortDuration(125_000)).toBe('2m 05s')
    expect(shortDuration(179_600)).toBe('3m 00s')
  })
})

// ---------------------------------------------------------------- eggs

const fail = (pull: number, t: number, player: number, over: Partial<EggFail> = {}): Item<EggFail> => ({
  report: fixtureReport,
  record: {
    pull, t, deathsBefore: 0, player, kind: 'collision', damage: 1, overkill: 0, lethal: false, gapToRemovalMs: 0,
    hadPutridMembrane: false, hadRancidYolk: false, partners: [], collisionGapMs: null, regular: true, allRegularsAlive: null,
    deadRegulars: [], ...over,
  },
})

describe('collision incidents', () => {
  it('chains records within 300 ms of the previous one, per pull', () => {
    const incidents = collisionIncidents(
      [fail(1, 1000, 5), fail(1, 1300, 6), fail(1, 1600, 7), fail(1, 1901, 8), fail(2, 1000, 5)],
      ['Quillon'],
    )
    expect(incidents.map((i) => i.records.length)).toEqual([3, 1, 1])
    expect(incidents[0].gapMs).toBe(600)
  })

  it('takes the stored gap when larger, the smallest deathsBefore, and adds filtered-out partners', () => {
    const [incident] = collisionIncidents(
      [fail(1, 1000, 5, { collisionGapMs: 90, partners: [6, 7], deathsBefore: 3, lethal: true }), fail(1, 1010, 6, { deathsBefore: 2 })],
      ['Quillon'],
    )
    expect(incident.gapMs).toBe(90)
    expect(incident.deathsBefore).toBe(2)
    expect(incident.lethal).toBe(true)
    expect(incident.participants.map((p) => [p.name, p.lethal])).toEqual([
      ['Oduya', false],
      ['Quillon', true],
      ['Sèverine', false],
    ])
    expect(incident.participants.find((p) => p.name === 'Oduya')!.regular).toBe(false)
  })
})

describe('egg fails view', () => {
  it('counts fails as waves + collision records; incidents in the collision tile', () => {
    const view = selectEggFails([fixtureReport], anyScope, 'all')
    expect(view.waves).toHaveLength(4)
    expect(view.collisions).toHaveLength(2)
    expect(view.splashes).toHaveLength(1)
    expect(view.incidents).toHaveLength(1)
    expect(view.fails).toBe(6)
    expect(view.regulars).toEqual(['Quillon', 'Oduya'])
    expect(view.rows[0]).toMatchObject({ name: 'Quillon', wave: 3 })
  })

  it('the default scope drops the record after the called wipe and the one above 3 deaths', () => {
    expect(selectEggFails([fixtureReport], scope(), 'wave').items).toHaveLength(2)
  })

  it('treats everyone as regular when no night has regulars', () => {
    const fails = [{ ...fail(1, 1, 6).record, regular: false, allRegularsAlive: true }]
    const report = withMechanics({ eggCarriers: { fails, carries: [], regulars: [], breakCauses: {} } })
    expect(selectEggFails([report], anyScope, 'all').rows[0].regular).toBe(true)
  })
})

const carry = (over: Partial<CarryRecord>): CarryRecord => ({
  pull: 1, t: 0, deathsBefore: 0, player: 5, round: 1, status: 'clean', reason: 'spectralCoils', regular: true,
  allRegularsAlive: null, deadRegulars: [], pickupT: 0, endT: 15_000, breakT: 15_000, durationMs: 15_000,
  heldBeforeBreakMs: 15_000, afterBreakMs: 0, shellDamage: 0, perSecondDamage: [], damageAfterBreak: 0,
  endedWithPull: false, wasDead: false, ...over,
})

describe('carry tolerance maths', () => {
  const window = { min: 5, max: 12 }

  it('held too long: ms beyond the upper limit and the per-second damage from index U on', () => {
    const judged = judgeCarry(carry({ heldBeforeBreakMs: 15_000, perSecondDamage: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5, 5, 5] }), window)
    expect(judged).toMatchObject({ hasBreak: true, earlyMs: 3000, earlyDamage: 15, unnecessaryMs: 3000, unnecessaryDamage: 15 })
  })

  it('adds the time and damage after a missed break', () => {
    const judged = judgeCarry(carry({ status: 'missedBreak', heldBeforeBreakMs: 10_000, afterBreakMs: 4000, damageAfterBreak: 70 }), window)
    expect(judged).toMatchObject({ earlyMs: 0, unnecessaryMs: 4000, unnecessaryDamage: 70 })
  })

  it('a late hit is a hit held for more than 0 and less than L seconds', () => {
    expect(judgeCarry(carry({ status: 'hit', heldBeforeBreakMs: 4999 }), window).lateHit).toBe(true)
    expect(judgeCarry(carry({ status: 'hit', heldBeforeBreakMs: 5000 }), window).lateHit).toBe(false)
    expect(judgeCarry(carry({ status: 'hit', heldBeforeBreakMs: 0 }), window).lateHit).toBe(false)
  })

  it('"pull ended first" and missed pickups have no break', () => {
    expect(judgeCarry(carry({ status: 'pullEndedFirst' }), window).hasBreak).toBe(false)
    expect(judgeCarry(carry({ status: 'missedAlive', afterBreakMs: 9 }), window)).toMatchObject({ pickup: false, unnecessaryMs: 0 })
  })

  it('picks the first status pill that applies', () => {
    expect(pickupVerdict(carry({ status: 'missedBreak', afterBreakMs: 900 }), window)).toEqual({ kind: 'notDroppedOff', afterBreakMs: 900 })
    expect(pickupVerdict(carry({ status: 'hit', reason: 'wave', heldBeforeBreakMs: 2000 }), window).kind).toBe('lateHit')
    expect(pickupVerdict(carry({ status: 'hit', reason: 'collision', heldBeforeBreakMs: 8000 }), window)).toEqual({ kind: 'hit', by: 'collision' })
    expect(pickupVerdict(carry({}), window)).toEqual({ kind: 'heldTooLong', earlyMs: 3000 })
    expect(pickupVerdict(carry({ heldBeforeBreakMs: 8000 }), window)).toEqual({ kind: 'clean' })
  })

  it('links the two limits and clamps them', () => {
    expect(setCarryLimit({ min: 5, max: 12 }, 'min', 20.4)).toEqual({ min: 20, max: 20 })
    expect(setCarryLimit({ min: 5, max: 12 }, 'max', 3)).toEqual({ min: 3, max: 3 })
    expect(setCarryLimit({ min: 5, max: 12 }, 'max', 99)).toEqual({ min: 5, max: 45 })
    expect(setCarryLimit({ min: 5, max: 12 }, 'min', -4)).toEqual({ min: 0, max: 12 })
  })

  it('combat time follows the pull selection and stops at the called wipe', () => {
    expect(combatTime([fixtureReport], scope({ stopAtCalledWipe: false }))).toBe(72_000 + 266_000 + 300_000)
    expect(combatTime([fixtureReport], scope())).toBe(72_000 + 250_000 + 300_000)
    expect(combatTime([fixtureReport], scope({ pulls: [1] }))).toBe(72_000)
  })

  it('carrier rows: uptime, averages, regulars first', () => {
    const view = selectCarriers([fixtureReport], anyScope, window, false)
    const quillon = view.rows.find((r) => r.name === 'Quillon')!
    expect(quillon).toMatchObject({ pickups: 3, notDroppedOff: 1, regular: true })
    expect(quillon.holdMs).toBe(9000 + 26_000 + 9000)
    expect(quillon.uptimePct).toBe(oneDecimalPercent(44_000, 638_000))
    expect(quillon.averageHold).toBe(14.7)
    expect(view.rows.map((r) => r.regular)).toEqual([true, true, false])
    expect(selectCarriers([fixtureReport], anyScope, window, true).rows).toHaveLength(2)
  })
})

// ---------------------------------------------------------------- waves and tanks

describe('wave fails view', () => {
  it('counts hits, eggs, lethal and the worst round (ties go to the earlier)', () => {
    const view = selectWaveFails([fixtureReport], anyScope)
    expect(view).toMatchObject({ withEgg: 4, lethal: 1, playersHit: 5 })
    expect(view.worstRound).toMatchObject({ label: 'Round 3+', count: 3, percent: 43 })
    const tie = [1000, 100_000].map((t) => ({ ...view.hits[0].record, t }))
    expect(selectWaveFails([withMechanics({ waves: tie })], anyScope).worstRound).toMatchObject({ label: 'Round 1', count: 1 })
    expect(selectWaveFails([withMechanics({ waves: [] })], anyScope).worstRound).toBeNull()
  })
})

describe('tank fails view', () => {
  it('drops dead-tank records and counts the general set', () => {
    const view = selectTankFails([fixtureReport], anyScope, 'general')
    expect(view.counts).toEqual({ general: 3, rattlerSlam: 1, goreRattleKill: 1, stoneVenom: 2, uncheckedRage: 2 })
    expect(view.stoneVenomDeaths).toBe(1)
    expect(view.rows.map((r) => [r.name, r.items.length])).toEqual([['Brakka', 3]])
  })

  it('flags the blame as uncertain past 20.0 s', () => {
    const view = selectTankFails([fixtureReport], anyScope, 'rattlerSlam')
    const slam = view.items[0].record as UntankedCast
    expect(isUncertain(slam)).toBe(true)
    expect(isUncertain({ ...slam, signGapMs: 20_049 })).toBe(false)
    expect(isUncertain({ ...slam, signGapMs: 20_050 })).toBe(true)
  })
})

describe('pull columns', () => {
  const pull = (n: number) => fixtureReport.pulls.find((p) => p.n === n)!

  it('Egg fails counts wave fails of the pull in scope', () => {
    expect(eggFailsOfPull(fixtureReport, pull(1), scope())).toBe(1)
    expect(eggFailsOfPull(fixtureReport, pull(2), scope())).toBe(0)
    expect(eggFailsOfPull(fixtureReport, pull(2), anyScope)).toBe(2)
    expect(eggFailsOfPull(fixtureReport, pull(2), scope({ maxDeaths: 4 }))).toBe(1)
    expect(eggFailsOfPull({ ...fixtureReport, mechanics: {} }, pull(1), scope())).toBeNull()
  })

  it('Tank fails counts the general set without dead-tank records', () => {
    expect(tankFailsOfPull(fixtureReport, pull(1), scope())).toBe(1)
    expect(tankFailsOfPull(fixtureReport, pull(2), scope())).toBe(1)
    expect(tankFailsOfPull(fixtureReport, pull(2), anyScope)).toBe(2)
    expect(tankFailsOfPull(fixtureReport, pull(3), anyScope)).toBe(0)
  })
})

// ---------------------------------------------------------------- soaks

describe('soak tables', () => {
  it('per-player counts, rates with the 100 % edge, and totals', () => {
    const view = selectP1Soaks([fixtureReport], anyScope)
    expect(view.totals).toMatchObject({ soaks: 5, clean: 4, cleanRate: 80, missed: 1, wrong: 1, exemptions: 2 })
    const oduya = view.rows.find((r) => r.name === 'Oduya')!
    expect(oduya).toMatchObject({ correct: 2, missed: 1, rate: 67 })
    const kestrel = view.rows.find((r) => r.name === 'Kestrel')!
    expect(kestrel).toMatchObject({ correct: 1, dead: 1, rate: 100 })
    expect(view.rows.find((r) => r.name === 'Ysolde')).toMatchObject({ exempt: 2, correct: 0, missed: 0, rate: 100 })
    expect(view.groups.map((g) => g.label)).toEqual(['Brakka’s group', 'Ysolde’s group'])
    expect(selectP1Soaks([fixtureReport], scope({ pulls: [3] })).totals.cleanRate).toBe(100)
  })

  it('Shattering confidence and groups from the log without a note', () => {
    const view = selectShatteringSoaks([fixtureReport], anyScope, null)
    expect(view.confidence).toBe('high')
    expect(view.groups.map((g) => g.members)).toEqual([['Brakka', 'Quillon'], ['Mirelle', 'Sèverine', 'Ysolde'], ['Tavish']])
  })
})

describe('groups note', () => {
  const roster = ['Sèverine', 'Øyvind', 'Straße', 'Quillon', 'Mirelle', 'Tavish', 'Brakka', 'Ysolde', 'Oduya']

  it('spells names without accents and reads ß three ways', () => {
    expect(nameSpellings(' Sèverine ')).toEqual(['severine'])
    expect(nameSpellings('Øyvind')).toEqual(['oyvind'])
    expect(nameSpellings('Straße')).toEqual(['straße', 'strabe', 'strasse'])
  })

  it('parses numbered and unnumbered lines, colour codes, icons and unknown names', () => {
    const text = [
      '|cff00ff00Group 2:|r severine, {rt1} OYVIND',
      'brakka - quillon',
      '',
      'g3) strasse • nobody',
      'mirelle tavish',
      'soak-grp 1. Nobody x',
      'ysolde; oduya / brakka',
    ].join('\n')
    const parsed = parseGroupsNote(text, roster)
    expect(parsed.groups).toEqual([
      ['Brakka', 'Quillon'],
      ['Sèverine', 'Øyvind', 'Mirelle', 'Tavish'],
      ['Straße', 'Ysolde', 'Oduya', 'Brakka'],
    ])
    expect(parsed.unknown).toEqual(['nobody'])
    expect(parsed.recognised).toBe(10)
    expect(noteGroupOf(parsed, 'Brakka')).toBe(3)
  })

  it('judges the Shattering soaks again: order fit, doubles, missed and dead of the expected group', () => {
    const base = (soak: number, t: number, correct: number[], absentAlive: number[], absentDead: number[] = []): Item<SoakRecord> => ({
      report: fixtureReport,
      record: {
        pull: 3, t, deathsBefore: 0, phase: 'intermission', soak, round: 1, expectedGroup: 1, confidence: 'provisional',
        soakers: correct, correct, missed: [], wrong: [], deadExpected: [], exemptTank: null, absentAlive, absentDead, clean: true,
      },
    })
    // note: G1 Quillon Oduya, G2 Mirelle Tavish, G3 Brakka Ysolde
    const note = parseGroupsNote('Quillon Oduya\nMirelle Tavish\nBrakka Ysolde', fixtureReport.roster.map((p) => p.name))
    const items = [
      base(1, 1000, [3, 4], [1, 2, 5, 7]), // G2 soaks first
      base(2, 2000, [5, 7], [1, 2, 3, 4]),
      base(3, 3000, [1, 3], [4, 5, 7], [2]), // Mirelle again (double); Ysolde dead
    ]
    const judged = rejudgeWithNote(items, note).map((i) => i.record)
    expect(judged.map((r) => r.expectedGroup)).toEqual([2, 1, 3])
    expect(judged[0].clean).toBe(true)
    expect(judged[2]).toMatchObject({ correct: [1], wrong: [{ player: 3, double: true }], missed: [], deadExpected: [2], clean: false })
  })

  it('an active note replaces the groups and the confidence', () => {
    const note = parseGroupsNote('Quillon Brakka\nMirelle\nTavish Ysolde', fixtureReport.roster.map((p) => p.name))
    const view = selectShatteringSoaks([fixtureReport], anyScope, note)
    expect(view.confidence).toBe('note')
    expect(view.groups[0].members).toEqual(['Brakka', 'Quillon'])
  })
})
