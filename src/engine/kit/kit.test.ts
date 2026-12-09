import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../../fixtures/bundle'
import type { Attempt } from '../../contracts/encounter'
import type { AskReport, TableRequest, WclEvent } from '../../contracts/wcl'
import { buildEncounter } from '../encounter'
import { TB, testBoss } from '../test/testBoss'
import {
  addDamageRequests,
  avoidableHitsMechanic,
  fetchPhaseDamage,
  findAdds,
  findAvoidableHits,
  interruptsMechanic,
  phaseDamageMechanic,
  type InterruptSide,
} from './index'

const EGG = 265644
const OTHER_EGG = 268121

// ---------------------------------------------------------------- add damage (ulatek-rest 8)

describe('add damage', () => {
  const A = 1
  const B = 2
  const C = 3
  const PET = 60
  const egg = (id: number) => ({ id, gameId: EGG, name: 'Blightscale Spawn' })
  const build = (events: WclEvent[], deaths: WclEvent[] = []) =>
    buildEncounter(
      makeBundle({
        players: [
          { id: A, name: 'Alpha', class: 'Mage' },
          { id: B, name: 'Bravo', class: 'Warlock' },
          { id: C, name: 'Charlie', class: 'Evoker' },
        ],
        pets: [{ id: PET, name: 'Felguard', owner: B }],
        npcs: [egg(100), egg(101), egg(102), egg(103), egg(104), { id: 110, gameId: OTHER_EGG, name: 'Blightscale Spawn' }],
        fights: [{ id: 1, start: 0, end: 300_000, phases: [[1, 0], [2, 200_000]] }],
        streams: { damageToNpc: [{ npcGameId: EGG, events }], deaths },
      }),
      testBoss(),
    )
  const hit = (t: number, source: number, target: number, f: Partial<WclEvent> = {}) =>
    ev('damage', t, 1, { sourceID: source, targetID: target, targetInstance: 1, ...f })
  const config = { npcGameIds: [EGG, OTHER_EGG], phase: 'one', lastPerWave: 2 }

  it('absorbed counts, overkill is not subtracted, pet credit; times', () => {
    const [rec] = findAdds(
      build([
        hit(10_000, A, 100, { amount: 100, absorbed: 900 }),
        hit(11_000, PET, 100, { amount: 2000 }),
        hit(12_000, A, 100, { amount: 500, overkill: 400 }),
      ]),
      config,
    )
    expect(rec.players).toEqual([
      { player: B, damage: 2000 },
      { player: A, damage: 1500 },
    ])
    expect(rec).toMatchObject({ pull: 1, t: 10_000, aliveMs: 2000, firstMs: 10_000, lastMs: 12_000, npcGameId: EGG, actorId: 100, instance: 1 })
  })

  it('support damage is subtracted from the supported player', () => {
    const [rec] = findAdds(
      build([
        hit(10_000, A, 100, { amount: 1000 }),
        hit(10_000, C, 100, { amount: 300, supportID: A, subtractsFromSupportedActor: true }),
      ]),
      config,
    )
    expect(rec.players).toEqual([
      { player: A, damage: 700 },
      { player: C, damage: 300 },
    ])
  })

  it('waves and the last N of each wave', () => {
    const recs = findAdds(
      build([
        hit(10_000, A, 100, { amount: 1 }),
        hit(30_000, A, 100, { amount: 1 }),
        hit(11_000, A, 101, { amount: 1 }),
        hit(15_000, A, 101, { amount: 1 }),
        hit(12_000, A, 102, { amount: 1 }),
        hit(40_000, A, 102, { amount: 1 }),
        hit(80_000, A, 103, { amount: 1 }),
        hit(90_000, A, 103, { amount: 1 }),
        hit(81_000, A, 104, { amount: 1 }),
        hit(85_000, A, 104, { amount: 1 }),
      ]),
      config,
    )
    expect(recs.map((r) => [r.t, r.wave, r.last])).toEqual([
      [10_000, 1, true],
      [11_000, 1, false],
      [12_000, 1, true],
      [80_000, 2, true],
      [81_000, 2, true],
    ])
  })

  it('phase filter: first hit in the next phase, and other kinds are not mixed in', () => {
    const recs = findAdds(
      build([hit(205_000, A, 100, { amount: 1 }), hit(20_000, A, 110, { amount: 1 }), hit(20_000, A, 101, { amount: 1 })]),
      { npcGameIds: [EGG], phase: 'one' },
    )
    expect(recs.map((r) => r.actorId)).toEqual([101])
    expect(recs[0].last).toBe(false) // N = 0 by default
  })

  it('instance 0 is a different add from instance 1; a non-player source sets times only', () => {
    const recs = findAdds(
      build([
        hit(10_000, A, 100, { amount: 5, targetInstance: undefined }),
        hit(10_000, A, 100, { amount: 7 }),
        hit(14_000, 999, 100, { amount: 50 }),
      ]),
      config,
    )
    expect(recs.map((r) => [r.instance, r.aliveMs, r.players[0].damage])).toEqual([
      [0, 0, 5],
      [1, 4000, 7],
    ])
  })

  it('every event of the stream sets the times, whatever its hit type (the request decides what comes back)', () => {
    const recs = findAdds(
      build([
        hit(9_000, A, 100, { amount: 0, hitType: 0 }),
        hit(10_000, A, 100, { amount: 20 }),
        hit(12_000, A, 100, { amount: 0, hitType: 10 }),
      ]),
      config,
    )
    expect(recs.map((r) => [r.actorId, r.firstMs, r.lastMs])).toEqual([[100, 9_000, 12_000]])
  })

  it('deathsBefore at the first hit', () => {
    const [rec] = findAdds(build([hit(10_000, A, 100, { amount: 1 })], [ev('death', 5000, 1, { targetID: C })]), config)
    expect(rec.deathsBefore).toBe(1)
  })

  it('a pull that never reached the phase gives nothing; requests', () => {
    expect(findAdds(build([hit(10_000, A, 100, { amount: 1 })]), { npcGameIds: [EGG], phase: 'three' })).toEqual([])
    expect(addDamageRequests({ npcGameIds: [EGG, OTHER_EGG], phase: 'two' })).toEqual([
      { stream: 'damageToNpc', npcGameId: EGG, reachedPhase: 'two' },
      { stream: 'damageToNpc', npcGameId: OTHER_EGG, reachedPhase: 'two' },
    ])
  })
})

// ---------------------------------------------------------------- avoidable hits

describe('avoidable hits', () => {
  const input: BundleInput = {
    players: [
      { id: 1, name: 'One', class: 'Mage' },
      { id: 2, name: 'Two', class: 'Rogue' },
    ],
    pets: [{ id: 60, name: 'Pet', owner: 1 }],
    abilities: [
      { id: 500, name: 'Swirl' },
      { id: 501, name: "Serpent's Bite" },
    ],
    fights: [{ id: 1, start: 0, end: 100_000 }],
    streams: {
      deaths: [ev('death', 3020, 1, { targetID: 2 })],
      bossRequested: [
        ev('damage', 1000, 1, { targetID: 1, abilityGameID: 500, amount: 10, absorbed: 5 }),
        ev('damage', 1000, 1, { targetID: 1, abilityGameID: 500, amount: 10 }),
        ev('damage', 2000, 1, { targetID: 1, abilityGameID: 500, amount: 3, tick: true }),
        ev('damage', 2500, 1, { targetID: 60, abilityGameID: 500, amount: 3 }),
        ev('applydebuff', 2600, 1, { targetID: 1, abilityGameID: 500 }),
        ev('damage', 3000, 1, { targetID: 2, abilityGameID: 501, amount: 99 }),
      ],
    },
  }

  it('by id and by name part; ticks, pets and non-damage left out; duplicates kept', () => {
    const e = buildEncounter(makeBundle(input), testBoss())
    expect(findAvoidableHits(e, { ids: [500], nameContains: ["serpent's bite"] })).toEqual([
      { pull: 1, t: 1000, deathsBefore: 0, player: 1, abilityId: 500, damage: 10, lethal: false },
      { pull: 1, t: 1000, deathsBefore: 0, player: 1, abilityId: 500, damage: 10, lethal: false },
      { pull: 1, t: 3000, deathsBefore: 0, player: 2, abilityId: 501, damage: 99, lethal: true },
    ])
  })

  it('declares requests and avoidable', () => {
    const m = avoidableHitsMechanic('x', { ids: [500], nameContains: ['bite'] })
    expect(m.requests).toEqual([
      { stream: 'ability', ids: [500] },
      { stream: 'abilityNamed', contains: ['bite'] },
    ])
    expect(m.avoidable).toEqual({ ids: [500], nameContains: ['bite'] })
    expect(avoidableHitsMechanic('y', { ids: [500] }).requests).toEqual([{ stream: 'ability', ids: [500] }])
  })
})

// ---------------------------------------------------------------- interrupts

describe('interrupts', () => {
  const CAST = 800
  const DMG = 801
  const players = [
    { id: 1, name: 'Ann', class: 'Rogue' }, // Kick 15 s
    { id: 2, name: 'Ben', class: 'Shaman' }, // Wind Shear 12 s
    { id: 3, name: 'Cat', class: 'Priest' }, // none
    { id: 4, name: 'Dan', class: 'Warrior' }, // Pummel 15 s
  ]
  const sides = () => (instance: number) => {
    const side: InterruptSide = { key: `instance:${instance}`, instance, tank: null }
    return { side, players: instance === 1 ? [1, 2, 3] : [4] }
  }
  const run = (events: WclEvent[], over: Partial<BundleInput> = {}) => {
    const m = interruptsMechanic('kicks', { cast: { id: CAST }, damageId: DMG, sides })
    const e = buildEncounter(
      makeBundle({
        players,
        npcs: [{ id: 70, gameId: 5, name: 'Caster' }],
        abilities: [{ id: CAST, name: 'Dark Words' }],
        fights: [{ id: 1, start: 0, end: 200_000 }],
        streams: { bossRequested: events },
        ...over,
      }),
      testBoss([m]),
    )
    return m.analyze(e, undefined)
  }
  const kick = (t: number, who: number, inst = 1) =>
    ev('interrupt', t, 1, { sourceID: who, targetID: 70, targetInstance: inst, abilityGameID: 1766, extraAbilityGameID: CAST })
  const cast = (t: number, inst = 1) => ev('cast', t, 1, { sourceID: 70, sourceInstance: inst, abilityGameID: CAST })

  it('a kick: the side of the target instance, the others split by readiness', () => {
    const recs = run([ev('cast', 1000, 1, { sourceID: 2, abilityGameID: 57994 }), kick(5000, 1)])
    expect(recs).toEqual([
      {
        pull: 1,
        t: 5000,
        deathsBefore: 0,
        kind: 'kick',
        side: { key: 'instance:1', instance: 1, tank: null },
        player: 1,
        kickAbilityId: 1766,
        castAbilityId: CAST,
        damage: 0,
        ready: [],
        onCooldown: [{ player: 2, spell: 'Wind Shear' }],
      },
    ])
  })

  it('a cast that went off: damage in [cast, cast + 5 s] on players, ticks left out', () => {
    const [rec] = run([
      cast(10_000),
      ev('damage', 10_000, 1, { sourceID: 70, targetID: 1, abilityGameID: DMG, amount: 100 }),
      ev('damage', 15_000, 1, { sourceID: 70, targetID: 2, abilityGameID: DMG, amount: 50 }),
      ev('damage', 15_001, 1, { sourceID: 70, targetID: 2, abilityGameID: DMG, amount: 7 }),
      ev('damage', 12_000, 1, { sourceID: 70, targetID: 2, abilityGameID: DMG, amount: 7, tick: true }),
      ev('damage', 12_000, 1, { sourceID: 70, targetID: 70, abilityGameID: DMG, amount: 7 }),
    ])
    expect(rec).toMatchObject({ kind: 'wentOff', player: null, kickAbilityId: null, damage: 150, t: 10_000 })
    expect(rec.ready).toEqual([
      { player: 1, spell: 'Kick' },
      { player: 2, spell: 'Wind Shear' },
    ])
  })

  it('2500 ms rule per side, measured from the last counted cast', () => {
    const recs = run([cast(10_000), cast(12_499), cast(12_000, 2), cast(12_500), cast(14_000)])
    expect(recs.map((r) => [r.t, r.side.instance])).toEqual([
      [10_000, 1],
      [12_000, 2],
      [12_500, 1],
    ])
  })

  it('ready vs on cooldown at exactly the cooldown; a kick earlier in the same ms counts', () => {
    const recs = run([kick(10_000, 1), cast(25_000), kick(30_000, 2), cast(30_000)])
    // at 25 000 Ann's Kick (15 s) is ready again exactly
    expect(recs[1].ready.map((k) => k.player)).toEqual([1, 2])
    // the kick at 30 000 is before the cast in event order
    expect(recs[3].onCooldown.map((k) => k.player)).toEqual([2])
    expect(recs[3].ready.map((k) => k.player)).toEqual([1])
  })

  it('pet interrupts and casts of other abilities are not counted; cast by name part', () => {
    const recs = run([
      ev('interrupt', 1000, 1, { sourceID: 70, targetInstance: 1, extraAbilityGameID: CAST }),
      ev('cast', 2000, 1, { sourceID: 70, abilityGameID: 9 }),
    ])
    expect(recs).toEqual([])
    const m = interruptsMechanic('k', { cast: { nameContains: 'dark words' }, sides })
    expect(m.requests).toEqual([{ stream: 'abilityNamed', contains: ['dark words'] }])
    const e = buildEncounter(
      makeBundle({
        players,
        npcs: [{ id: 70, gameId: 5, name: 'Caster' }],
        abilities: [{ id: CAST, name: 'Dark Words' }],
        fights: [{ id: 1, start: 0, end: 200_000 }],
        streams: { bossRequested: [cast(1000)] },
      }),
      testBoss([m]),
    )
    expect(m.analyze(e, undefined)).toHaveLength(1)
    expect(interruptsMechanic('k', { cast: { id: CAST }, damageId: DMG, sides }).requests).toEqual([
      { stream: 'ability', ids: [CAST, DMG] },
    ])
  })

  it('sides are asked once per attempt with the attempt', () => {
    const seen: number[] = []
    const m = interruptsMechanic('k', {
      cast: { id: CAST },
      sides: (attempt: Attempt) => {
        seen.push(attempt.n)
        return sides()
      },
    })
    const e = buildEncounter(
      makeBundle({ players, fights: [{ id: 1, start: 0, end: 10 }, { id: 2, start: 20, end: 30 }] }),
      testBoss([m]),
    )
    m.analyze(e, undefined)
    expect(seen).toEqual([1, 2])
  })
})

// ---------------------------------------------------------------- phase damage

describe('phase damage', () => {
  const input = (npc = true): BundleInput => ({
    players: [
      { id: 1, name: 'Bea', class: 'Mage' },
      { id: 2, name: 'Al', class: 'Rogue' },
      { id: 3, name: 'Cy', class: 'Rogue' },
    ],
    npcs: npc ? [{ id: 80, gameId: TB.bossNpc, name: TB.melee }] : [],
    fights: [
      { id: 4, start: 0, end: 100_000, phases: [[1, 0], [3, 60_000]] },
      { id: 5, start: 200_000, end: 300_000 },
      { id: 6, start: 400_000, end: 500_000, phases: [[3, 450_000]] },
    ],
  })
  const fakeAsk = (answers: { actorId: number; total: number }[][], seen: TableRequest[] = []): AskReport => ({
    tables: async (requests) => {
      seen.push(...requests)
      return requests.map((_, i) => answers[i] ?? [])
    },
    events: async () => [],
  })

  it('one table per pull that reached the phase, phase start to pull end; ordering, totals', async () => {
    const e = buildEncounter(makeBundle(input()), testBoss())
    const seen: TableRequest[] = []
    const got = await fetchPhaseDamage(
      e,
      fakeAsk(
        [
          [
            { actorId: 3, total: 50 },
            { actorId: 1, total: 100 },
            { actorId: 2, total: 100 },
            { actorId: 80, total: 999 },
          ],
        ],
        seen,
      ),
      { npcGameId: TB.bossNpc, phase: 'three' },
    )
    expect(seen).toEqual([
      { fightId: 4, startTime: 60_000, endTime: 100_000, dataType: 'DamageDone', targetActorId: 80 },
      { fightId: 6, startTime: 450_000, endTime: 500_000, dataType: 'DamageDone', targetActorId: 80 },
    ])
    expect(got).toEqual([
      {
        pull: 1,
        players: [
          { player: 2, damage: 100 },
          { player: 1, damage: 100 },
          { player: 3, damage: 50 },
        ],
        total: 250,
      },
      { pull: 3, players: [], total: 0 },
    ])
  })

  it('the NPC is not in the log: nothing asked, every entry empty', async () => {
    const e = buildEncounter(makeBundle(input(false)), testBoss())
    const seen: TableRequest[] = []
    const got = await fetchPhaseDamage(e, fakeAsk([], seen), { npcGameId: TB.bossNpc, phase: 'three' })
    expect(seen).toEqual([])
    expect(got).toEqual([
      { pull: 1, players: [], total: 0 },
      { pull: 3, players: [], total: 0 },
    ])
  })

  it('the mechanic adds the moment of the phase start', async () => {
    const e = buildEncounter(
      makeBundle({ ...input(), streams: { deaths: [ev('death', 450_000, 6, { targetID: 1 }), ev('death', 449_999, 6, { targetID: 2 })] } }),
      testBoss(),
    )
    const m = phaseDamageMechanic('burn', { npcGameId: TB.bossNpc, phase: 'three' })
    const extra = await m.fetchExtra!(e, fakeAsk([[{ actorId: 1, total: 10 }]]))
    expect(m.analyze(e, extra)).toEqual([
      { pull: 1, t: 60_000, deathsBefore: 0, players: [{ player: 1, damage: 10 }], total: 10 },
      { pull: 3, t: 50_000, deathsBefore: 1, players: [], total: 0 },
    ])
  })
})
