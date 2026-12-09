import { describe, expect, it } from 'vitest'
import { ev, makeBundle } from '../../../../fixtures/bundle'
import type { Encounter } from '../../../contracts/encounter'
import type { WclEvent } from '../../../contracts/wcl'
import { buildEncounter } from '../../../engine/encounter'
import { SPELL } from '../definition'
import { ulatek } from './index'
import { analyzeSoaks, bestOrder, bossTankAt, type SoakRecord } from './soaks'

const BOSS = 50
const names = ['Aric', 'Bex', 'Cato', 'Dara', 'Eld', 'Fia', 'Gus', 'Hale', 'Ivo', 'Juno', 'Kai']
const players = names.map((name, i) => ({ id: i + 1, name, class: 'Mage' }))
const [a, b, c, d, e, f, g, h, i] = players.map((p) => p.id)

type Fight = { id: number; start: number; end: number; phases?: [number, number][]; friendlyPlayers?: number[] | null }

function encounterOf(fights: Fight[], events: WclEvent[], deaths: WclEvent[] = [], roster = players): Encounter {
  const byTime = (x: WclEvent, y: WclEvent) => x.timestamp - y.timestamp
  return buildEncounter(
    makeBundle({
      players: roster,
      npcs: [{ id: BOSS, gameId: 257758, name: "Ula'tek" }],
      abilities: [{ id: 1, name: 'Melee', school: 1 }],
      fights,
      streams: { bossRequested: [...events].sort(byTime), deaths: [...deaths].sort(byTime) },
    }),
    ulatek,
  )
}

/** A soak at `t`: one Soul Constrictor per player, 100 ms apart. */
const soak = (fight: number, t: number, who: number[]) =>
  who.map((p, k) => ev(k === 0 ? 'applydebuff' : 'applydebuffstack', t + k * 100, fight, { sourceID: BOSS, targetID: p, abilityGameID: SPELL.soulConstrictor }))
const death = (fight: number, t: number, who: number) => ev('death', t, fight, { targetID: who, killerID: BOSS, killingAbilityGameID: 1 })
const melee = (fight: number, t: number, target: number) => ev('damage', t, fight, { sourceID: BOSS, targetID: target, abilityGameID: 1, amount: 1 })
const venom = (fight: number, t: number, target: number, type = 'applydebuff') =>
  ev(type, t, fight, { sourceID: BOSS, targetID: target, abilityGameID: SPELL.stoneVenom })
/** Makes players tanks (tank-only ability events) without being soak or boss-tank signs. */
const rank = (fight: number, t: number, ...tanks: number[]) => tanks.flatMap((tank) => [venom(fight, t, tank, 'removedebuff'), venom(fight, t + 1, tank, 'removedebuff')])

const ids = (records: SoakRecord[]) => records.map((r) => r.soak)

describe('finding soaks', () => {
  it('chains debuffs at 1200 ms from the latest one and drops one-player soaks', () => {
    const events = [
      ...soak(1, 10_000, [c]), ...soak(1, 11_200, [d]), ...soak(1, 12_400, [e]), // one soak of three (chained)
      ...soak(1, 30_000, [c]), ...soak(1, 31_201, [d]), // two lone debuffs: both dropped
      ...soak(1, 50_000, [f, f]), // one player twice: dropped
    ]
    const result = analyzeSoaks(encounterOf([{ id: 1, start: 0, end: 100_000 }], events))
    expect(result.soaks).toHaveLength(1)
    expect(result.soaks[0]).toMatchObject({ phase: 'p1', t: 10_000, soakers: [c, d, e] })
  })
})

describe('phase 1 soaks', () => {
  // a and b tank. Group 1: a, c, d (and g by a tie); group 2: b, e, f.
  const events = [
    ...rank(1, 100, a, b),
    ...soak(1, 20_000, [a, c, d, g]),
    ...soak(1, 50_000, [b, e, f, g]),
    ...soak(1, 80_000, [c, d]), melee(1, 81_100, a), ev('damage', 79_000, 1, { sourceID: BOSS, targetID: b, abilityGameID: SPELL.stoneVenomDamage, amount: 5 }),
    ...soak(1, 110_000, [b, e, c]),
  ]
  const result = analyzeSoaks(encounterOf([{ id: 1, start: 0, end: 200_000 }], events, [death(1, 60_000, g)]))
  const bySoak = (n: number) => result.soaks.find((s) => s.soak === n)!

  it('votes the two groups; a tie goes to group 1', () => {
    expect(result.p1Groups).toEqual([[a, c, d, g], [b, e, f]])
  })

  it('numbers soaks and rounds, alternating from the starting group', () => {
    expect(result.soaks.map((s) => [s.soak, s.round, s.expectedGroup])).toEqual([
      [1, 1, 1],
      [2, 1, 2],
      [3, 2, 1],
      [4, 2, 2],
    ])
  })

  it('flags a wrong group with the 35 s double-soak rule', () => {
    expect(bySoak(2).wrong).toEqual([{ player: g, double: true }])
    expect(bySoak(4)).toMatchObject({ wrong: [{ player: c, double: true }], missed: [f], clean: false, correct: [b, e] })
  })

  it('exempts the boss tank who did not soak (spec 5.8); a dead expected player keeps the soak clean', () => {
    expect(bySoak(3)).toMatchObject({ exemptTank: a, missed: [], deadExpected: [g], clean: true })
  })
})

describe('boss tank at a soak start', () => {
  const at = (events: WclEvent[]) => {
    const enc = encounterOf([{ id: 1, start: 0, end: 200_000 }], [...rank(1, 100, a, b), ...events])
    return bossTankAt(enc, enc.attempts[0], 100_000)
  }

  it('takes the nearest Ula’tek melee on a tank in [S − 12 s, S + 5 s], the later one on a tie', () => {
    expect(at([melee(1, 89_000, a), melee(1, 104_000, b)])).toBe(b)
    expect(at([melee(1, 98_000, a), melee(1, 102_000, b)])).toBe(b)
    // c is not a tank; b at S + 5001 is only found by the wider window
    expect(at([melee(1, 99_000, c), melee(1, 105_001, b)])).toBe(b)
  })

  it('falls back to [S − 25 s, S + 10 s], then to the last Stone Venom on a tank in [S − 10 s, S]', () => {
    expect(at([melee(1, 80_000, a)])).toBe(a)
    expect(at([melee(1, 74_999, a), venom(1, 89_000, a), venom(1, 91_000, b, 'applydebuffstack')])).toBe(b)
    expect(at([venom(1, 89_999, b)])).toBe(null)
    expect(at([ev('damage', 95_000, 1, { sourceID: BOSS, targetID: a, abilityGameID: SPELL.stoneVenomDamage, amount: 1 })])).toBe(null)
  })
})

describe('Shattering soaks', () => {
  const intermission: Fight = { id: 1, start: 0, end: 300_000, phases: [[1, 0], [3, 100_000]] }
  const roster = players.slice(0, 9)

  it('spec 5.8: groups from two rounds, a wrong double soak, a missed and a dead expected player', () => {
    const events = [
      ...soak(1, 50_000, [a, b]), // phase 1: not a Shattering soak
      ...soak(1, 110_000, [a, c, d]), ...soak(1, 120_000, [b, e, f]), ...soak(1, 130_000, [g, h, i]),
      ...soak(1, 150_000, [a, c, d]), ...soak(1, 160_000, [b, e, c]), ...soak(1, 170_000, [h, i]),
    ]
    const result = analyzeSoaks(encounterOf([intermission], events, [death(1, 140_000, g)], roster))
    expect(result.shattering).toEqual({ groups: [[a, c, d], [b, e, f], [g, h, i]], confidence: 'high', roundsObserved: 2 })
    const shattering = result.soaks.filter((s) => s.phase === 'intermission')
    expect(ids(shattering)).toEqual([1, 2, 3, 4, 5, 6])
    expect(shattering.map((s) => s.round)).toEqual([1, 1, 1, 2, 2, 2])
    expect(shattering[4]).toMatchObject({ expectedGroup: 2, wrong: [{ player: c, double: true }], missed: [f], clean: false })
    expect(shattering[5]).toMatchObject({ expectedGroup: 3, deadExpected: [g], missed: [], clean: true, absentDead: [g] })
    expect(shattering[5].absentAlive).toEqual([a, b, c, d, e, f])
  })

  it('with one round the groups are provisional: only double soaks and never-soaked players count', () => {
    const events = [...soak(1, 110_000, [a, b, c]), ...soak(1, 120_000, [a, d, e]), ...soak(1, 130_000, [f, g, h])]
    const result = analyzeSoaks(encounterOf([intermission], events, [], roster))
    expect(result.shattering).toMatchObject({ confidence: 'provisional', roundsObserved: 1 })
    const [first, second, third] = result.soaks
    expect(first).toMatchObject({ confidence: 'provisional', clean: true, wrong: [] })
    expect(second.wrong).toEqual([{ player: a, double: true }])
    expect(third.missed).toEqual([i])
  })

  it('has confidence none without a Shattering soak', () => {
    const result = analyzeSoaks(encounterOf([intermission], soak(1, 50_000, [a, b])))
    expect(result.shattering).toEqual({ groups: [[], [], []], confidence: 'none', roundsObserved: 0 })
  })

  it('fits each pull’s group order to its first three soaks', () => {
    const second: Fight = { id: 2, start: 400_000, end: 700_000, phases: [[1, 400_000], [3, 500_000]] }
    const events = [
      ...soak(1, 110_000, [a, b, c]), ...soak(1, 120_000, [d, e, f]), ...soak(1, 130_000, [g, h, i]),
      ...soak(1, 140_000, [a, b, c]), ...soak(1, 150_000, [d, e, f]), ...soak(1, 160_000, [g, h, i]),
      ...soak(2, 510_000, [d, e, f]), ...soak(2, 520_000, [a, b, c]), ...soak(2, 530_000, [g, h, i]),
    ]
    const result = analyzeSoaks(encounterOf([intermission, second], events, [], roster))
    expect(result.soaks.filter((s) => s.pull === 2).map((s) => s.expectedGroup)).toEqual([2, 1, 3])
    expect(result.soaks.every((s) => s.clean)).toBe(true)
    expect(result.shattering.roundsObserved).toBe(3)
  })

  it('tries the six orders in sequence and keeps the first best', () => {
    expect(bestOrder(() => 0)).toEqual([1, 2, 3])
    expect(bestOrder((o) => (o[0] === 3 ? 1 : 0))).toEqual([3, 1, 2])
  })
})
