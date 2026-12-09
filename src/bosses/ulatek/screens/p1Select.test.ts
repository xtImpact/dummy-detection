import { describe, expect, it } from 'vitest'
import { fixtureReport } from '../../../../fixtures/index'
import type { Report } from '../../../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../../../contracts/scope'
import type { EggFail } from '../engine/eggCarriers'
import type { SoakRecord } from '../engine/soaks'
import type { UntankedCast } from '../engine/tankDuty'
import {
  collisionIncidents,
  eggFailsOfPull,
  selectEggFails,
} from './eggFailsSelect'
import { intPercent, oneDecimalPercent, roundBuckets, roundOf, shortDuration, type Item } from './p1Select'
import { nameSpellings, noteGroupOf, parseGroupsNote, rejudgeWithNote } from './soaksNote'
import { expectedGroupLabel, selectP1Soaks, selectShatteringSoaks } from './soaksSelect'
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

  it('round of a time, matching the buckets', () => {
    expect([0, 74_999, 75_000, 139_999, 140_000, 900_000].map(roundOf)).toEqual([0, 0, 1, 1, 2, 2])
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

  it('a round filter narrows the wave table and the collision list, not the round bars', () => {
    const waves = selectEggFails([fixtureReport], anyScope, 'wave', 2)
    expect(waves.items.map((i) => i.record.t).sort()).toEqual([150_100, 255_000])
    expect(waves.rows.map((r) => r.name)).toEqual(['Quillon'])
    expect(waves.waveRounds.map((b) => b.count)).toEqual([1, 1, 2])
    expect(selectEggFails([fixtureReport], anyScope, 'collision', 0).shownIncidents).toHaveLength(1)
    expect(selectEggFails([fixtureReport], anyScope, 'collision', 1).shownIncidents).toHaveLength(0)
    expect(selectEggFails([fixtureReport], anyScope, 'collision', 1).incidents).toHaveLength(1)
  })

  it('no round filter keeps everything', () => {
    expect(selectEggFails([fixtureReport], anyScope, 'wave', null).items).toHaveLength(4)
    expect(selectEggFails([fixtureReport], anyScope, 'collision').shownIncidents).toHaveLength(1)
  })

  it('treats everyone as regular when no night has regulars', () => {
    const fails = [{ ...fail(1, 1, 6).record, regular: false, allRegularsAlive: true }]
    const report = withMechanics({ eggCarriers: { fails, carries: [], regulars: [], breakCauses: {} } })
    expect(selectEggFails([report], anyScope, 'all').rows[0].regular).toBe(true)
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

  it('a round filter narrows the player table only', () => {
    const view = selectWaveFails([fixtureReport], anyScope, 0)
    expect(view.rows.map((r) => [r.name, r.items.length])).toEqual([
      ['Quillon', 1],
      ['Sèverine', 1],
    ])
    expect(view).toMatchObject({ withEgg: 4, lethal: 1, playersHit: 5 })
    expect(view.rounds.map((b) => b.count)).toEqual([2, 2, 3])
    expect(selectWaveFails([fixtureReport], anyScope, 2).rows[0]).toMatchObject({ name: 'Quillon', withEgg: 2 })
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
    expect(view.groups.map((g) => g.label)).toEqual(['First Soak', 'Second Soak'])
    expect(expectedGroupLabel(view.soaks.find((i) => i.record.expectedGroup === 2)!)).toBe('Second Soak')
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
