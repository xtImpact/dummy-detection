import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../../fixtures/bundle'
import type { MechanicModule, TankHitWindow } from '../../contracts/boss'
import type { WclEvent } from '../../contracts/wcl'
import { buildEncounter } from '../encounter'
import { TB, testBoss } from '../test/testBoss'
import { healerList, runHealing } from './healing'

// healers: 10 Holy Priest "Hal", 11 Resto Druid "Dru"; victims 1-5; tank 6
const players = [
  { id: 1, name: 'Ann', class: 'Mage' },
  { id: 2, name: 'Bea', class: 'Mage' },
  { id: 3, name: 'Cal', class: 'Mage' },
  { id: 4, name: 'Dee', class: 'Mage' },
  { id: 5, name: 'Eve', class: 'Mage' },
  { id: 6, name: 'Tank', class: 'Warrior' },
  { id: 10, name: 'Hal', class: 'Priest' },
  { id: 11, name: 'Dru', class: 'Druid' },
]
const healers = { 10: 'Holy', 11: 'Restoration' }
const FLASH = 2061
const SERENITY = 2050
const SWIFTMEND = 18562
const GSPIRIT = 47788

const low = (t: number, target: number, hp = 100, f: Partial<WclEvent> = {}) =>
  ev('damage', t, 1, { sourceID: 50, targetID: target, abilityGameID: 7099, hitPoints: hp, maxHitPoints: 1000, ...f })
const cast = (t: number, healer: number, target: number, ability: number) =>
  ev('cast', t, 1, { sourceID: healer, targetID: target, abilityGameID: ability })
const begin = (t: number, healer: number, ability: number) => ev('begincast', t, 1, { sourceID: healer, abilityGameID: ability })

const tankMechanic = (windows: TankHitWindow[]): MechanicModule => ({
  id: 'tanks',
  analyze: () => null,
  tankHits: () => windows,
})

function run(input: Partial<BundleInput>, windows: TankHitWindow[] = []) {
  const boss = { ...testBoss([tankMechanic(windows)]), tankHits: 'tanks' }
  const e = buildEncounter(
    makeBundle({
      players,
      npcs: [{ id: 50, gameId: TB.bossNpc, name: TB.melee }],
      fights: [{ id: 1, start: 0, end: 1_000_000 }],
      healers,
      ...input,
      streams: {
        // make player 6 the tank
        bossRequested: [ev('applydebuff', 1, 1, { sourceID: 50, targetID: 6, abilityGameID: TB.tankOnly })],
        ...input.streams,
      },
    }),
    boss,
  )
  return { e, healing: runHealing(e) }
}

describe('healer list', () => {
  it('most frequent spec, ties to the first; by name', () => {
    const { e } = run({
      fights: [
        { id: 1, start: 0, end: 10 },
        { id: 2, start: 20, end: 30 },
        { id: 3, start: 40, end: 50 },
      ],
      healers: [
        { fightId: 1, healers: { 10: 'Discipline', 11: 'Restoration' } },
        { fightId: 2, healers: { 10: 'Holy' } },
        { fightId: 3, healers: { 10: 'Holy' } },
      ],
    })
    expect(healerList(e)).toEqual([
      { id: 11, spec: 'Restoration', pulls: 1 },
      { id: 10, spec: 'Holy', pulls: 3 },
    ])
  })
})

describe('emergencies', () => {
  it('reactions: hard cast pairing 150–3500 ms, instants, none; fastest; by healer name', () => {
    const at = (offset: number) =>
      run({
        streams: {
          lowHealthHits: [low(10_000, 1)],
          healerCasts: [begin(10_000, 10, FLASH), cast(10_000 + offset, 10, 1, FLASH)],
        },
      }).healing.emergencies[0].reactions.find((r) => r.healer === 10)!
    expect(at(149)).toMatchObject({ status: 'instant', reactionMs: 149 })
    expect(at(150)).toMatchObject({ status: 'cast', reactionMs: 0, spell: 'Flash Heal' })
    expect(at(3500)).toMatchObject({ status: 'cast', reactionMs: 0 })
    expect(at(3501)).toMatchObject({ status: 'instant', reactionMs: 3501 })
  })

  it('window: cast ≥ hit, start ≥ hit − 500, start ≤ hit + 4000', () => {
    const { healing } = run({
      streams: {
        lowHealthHits: [low(10_000, 1), low(30_000, 2), low(50_000, 3)],
        healerCasts: [
          begin(9_400, 10, FLASH),
          cast(10_600, 10, 1, FLASH), // start 9400 < 9500: not a reaction
          cast(12_000, 10, 1, SERENITY),
          begin(29_500, 11, 8936),
          cast(31_000, 11, 2, 8936), // start 29500 = hit − 500: reaction 0
          cast(54_001, 10, 3, FLASH), // too late
        ],
      },
    })
    const [e1, e2, e3] = healing.emergencies
    expect(e1.reactions.map((r) => [r.healer, r.status, r.reactionMs, r.spell])).toEqual([
      [11, 'none', null, null],
      [10, 'instant', 2000, 'Holy Word: Serenity'],
    ])
    expect(e1).toMatchObject({ fastestMs: 2000, fastestHealer: 10, victim: 1, abilityId: 7099, healthPct: 10, concurrentLow: 1 })
    expect(e2.reactions.find((r) => r.healer === 11)).toMatchObject({ status: 'cast', reactionMs: 0 })
    expect(e3.fastestMs).toBeNull()
  })

  it('skips tanks; more than 3 concurrent; 4 s gap set even when no healer is alive', () => {
    const { healing } = run({
      streams: {
        deaths: [ev('death', 5000, 1, { targetID: 10 }), ev('death', 5000, 1, { targetID: 11 })],
        lowHealthHits: [
          low(10_000, 1), // no living healer: no record, but the gap starts
          low(13_000, 1), // inside the gap
          low(20_000, 6), // tank
          // four players within 2 s: skipped (the tank counts)
          low(40_000, 2),
          low(41_000, 3),
          low(42_000, 4),
          low(41_500, 6),
          low(30_000, 5, 0), // 0 % is left out
          low(31_000, 5, 350), // 35 % is left out
        ].sort((a, b) => a.timestamp - b.timestamp),
      },
    })
    expect(healing.emergencies).toEqual([])
  })

  it('three concurrent are fine; time to death and died; covered by another', () => {
    const { healing } = run({
      streams: {
        deaths: [ev('death', 14_500, 1, { targetID: 2 }), ev('death', 60_000, 1, { targetID: 3 })],
        lowHealthHits: [low(10_000, 1), low(10_000, 2), low(12_000, 3), low(50_000, 3)],
        healerCasts: [cast(11_200, 10, 1, FLASH), cast(51_201, 10, 3, FLASH)],
      },
    })
    const byVictim = (v: number, t: number) => healing.emergencies.find((x) => x.victim === v && x.t === t)!
    expect(byVictim(1, 10_000)).toMatchObject({ concurrentLow: 3, died: false, timeToDeathMs: null, fastestMs: 1200 })
    expect(byVictim(1, 10_000).reactions.find((r) => r.healer === 11)!.coveredByOther).toBe(true)
    expect(byVictim(2, 10_000)).toMatchObject({ died: true, timeToDeathMs: 4500 })
    expect(byVictim(3, 50_000)).toMatchObject({ died: false, timeToDeathMs: 10_000, fastestMs: 1201 })
    expect(byVictim(3, 50_000).reactions.find((r) => r.healer === 11)!.coveredByOther).toBe(false)
  })

  it('a healer who is the victim gets no reaction', () => {
    const { healing } = run({ streams: { lowHealthHits: [low(10_000, 10)] } })
    expect(healing.emergencies[0].reactions.map((r) => r.healer)).toEqual([11])
  })

  it('ready buttons: baseline vs known spells, charge replay', () => {
    const serenity = (t: number) => cast(t, 10, 2, SERENITY)
    const ready = (casts: WclEvent[], t = 100_000) =>
      run({ streams: { lowHealthHits: [low(t, 1)], healerCasts: casts } }).healing.emergencies[0].reactions.find(
        (r) => r.healer === 10,
      )!.readyButtons
    // Holy: Serenity (2 charges, 60 s, baseline), Guardian Spirit (known only if cast)
    expect(ready([])).toEqual(['Holy Word: Serenity'])
    // known once cast anywhere; on its 180 s cooldown until 181 s
    expect(ready([cast(1000, 10, 2, GSPIRIT)], 180_999)).toEqual(['Holy Word: Serenity'])
    expect(ready([cast(1000, 10, 2, GSPIRIT)], 181_000)).toEqual(['Holy Word: Serenity', 'Guardian Spirit'])
    // two casts at 50 s and 55 s: recharges end at 110 s and 170 s → none ready at 100 s
    expect(ready([serenity(50_000), serenity(55_000)])).toEqual([])
    // ready again when the first charge is back
    expect(ready([serenity(50_000), serenity(55_000)], 110_000)).toEqual(['Holy Word: Serenity'])
    // one cast: one charge left
    expect(ready([serenity(50_000)])).toEqual(['Holy Word: Serenity'])
    // casts at or after the hit are not replayed
    expect(ready([serenity(99_000), serenity(100_000)])).toEqual(['Holy Word: Serenity'])
    const druid = run({ streams: { lowHealthHits: [low(10_000, 1)], healerCasts: [cast(5000, 11, 2, SWIFTMEND)] } })
    expect(druid.healing.emergencies[0].reactions.find((r) => r.healer === 11)!.readyButtons).toEqual([])
  })

  it('pulls without healers produce nothing', () => {
    const { healing } = run({ healers: [], streams: { lowHealthHits: [low(10_000, 1)] } })
    expect(healing).toEqual({ emergencies: [], tankHits: [] })
  })
})

describe('tank hits', () => {
  const window: TankHitWindow = { tank: 6, start: 100_000, end: 105_000, stacks: 3 }
  it('a record from a supplied window', () => {
    const { healing } = run(
      {
        streams: {
          deaths: [ev('death', 105_000, 1, { targetID: 6 })],
          bossRequested: [
            ev('applydebuff', 1, 1, { sourceID: 50, targetID: 6, abilityGameID: TB.tankOnly }),
            ev('damage', 101_000, 1, { sourceID: 50, targetID: 6, abilityGameID: 1, hitPoints: 500, maxHitPoints: 1000 }),
            ev('damage', 106_000, 1, { sourceID: 50, targetID: 6, abilityGameID: 1, hitPoints: 1, maxHitPoints: 1000 }),
          ],
          lowHealthHits: [low(104_000, 6, 0)],
          healerCasts: [
            cast(99_000, 10, 6, FLASH),
            cast(102_000, 10, 6, GSPIRIT),
            cast(103_000, 10, 6, FLASH),
            cast(105_001, 11, 6, SWIFTMEND),
          ],
        },
      },
      [window],
    )
    expect(healing.tankHits).toEqual([
      {
        pull: 1,
        t: 100_000,
        deathsBefore: 0,
        tank: 6,
        stacks: 3,
        durationMs: 5000,
        lowestHealthPct: 0,
        tankDied: true,
        fastestMs: 0,
        fastestHealer: 10,
        reactions: [
          { healer: 11, healed: false, reactionMs: null, heals: 0, external: false, spells: [] },
          { healer: 10, healed: true, reactionMs: 0, heals: 3, external: true, spells: ['Flash Heal', 'Guardian Spirit'] },
        ],
      },
    ])
  })

  it('no living healer at the start: no record', () => {
    const { healing } = run(
      { streams: { deaths: [ev('death', 1000, 1, { targetID: 10 }), ev('death', 1000, 1, { targetID: 11 })] } },
      [window],
    )
    expect(healing.tankHits).toEqual([])
  })
})
