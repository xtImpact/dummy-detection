import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../../fixtures/bundle'
import { TB, testBoss } from '../test/testBoss'
import { buildEncounter } from './index'

const players = [
  { id: 1, name: 'Zed', class: 'Warrior' },
  { id: 2, name: 'Ána', class: 'Mage' },
  { id: 3, name: 'Bob', class: 'Priest' },
  { id: 4, name: 'Cid', class: 'Rogue' },
]
const npcs = [
  { id: 50, gameId: TB.bossNpc, name: TB.melee },
  { id: 51, gameId: 900002, name: TB.adds },
  { id: 49, gameId: 900002, name: TB.adds },
]
const base = (over: Partial<BundleInput> = {}): BundleInput => ({
  players,
  npcs,
  pets: [{ id: 60, name: 'Pet', owner: 2 }],
  abilities: [
    { id: 1, name: 'Melee', school: 1 },
    { id: TB.raidHit, name: 'Raid Hit', school: 32 },
    { id: 7010, name: 'Mixed Strike', school: 33 },
    { id: 7011, name: 'No School' },
    { id: 7012, name: 'Vicious Thing' },
  ],
  fights: [{ id: 1, start: 0, end: 100_000 }],
  ...over,
})
const enc = (over: Partial<BundleInput> = {}) => buildEncounter(makeBundle(base(over)), testBoss())

describe('timeline', () => {
  it('merges streams in stream order at equal times, keeps duplicates', () => {
    const hit = ev('damage', 5000, 1, { sourceID: 50, targetID: 1, abilityGameID: TB.raidHit, amount: 10 })
    const e = enc({
      streams: {
        defensiveAuras: [ev('applybuff', 5000, 1, { sourceID: 1, targetID: 1, abilityGameID: 871 })],
        bossRequested: [hit, ev('cast', 4000, 1, { sourceID: 50, abilityGameID: 7012 })],
        lowHealthHits: [
          { ...hit, hitPoints: 10, maxHitPoints: 100 },
          ev('damage', 5000, 1, { sourceID: 51, targetID: 2, abilityGameID: 9999, hitPoints: 1, maxHitPoints: 100 }),
        ],
        deaths: [ev('death', 5000, 1, { targetID: 3 })],
        hitsWithHealth: [ev('damage', 5000, 1, { sourceID: 50, targetID: 1, abilityGameID: TB.tankOnly })],
        damageToNpc: [{ npcGameId: 900002, events: [ev('damage', 5000, 1, { sourceID: 2, targetID: 51 })] }],
      },
    })
    const a = e.attempt(1)!
    expect(a.events.map((x) => `${x.timestamp}:${x.type}:${x.abilityGameID ?? ''}`)).toEqual([
      '4000:cast:7012',
      '5000:death:',
      `5000:damage:${TB.tankOnly}`,
      `5000:damage:${TB.raidHit}`,
      `5000:damage:${TB.raidHit}`, // low-health copy (boss hit), kept
      '5000:damage:',
      '5000:applybuff:871',
    ])
    expect(a.events[4].hitPoints).toBe(10)
    // the unfiltered low-health stream keeps the non-boss hit
    expect(a.lowHealthHits).toHaveLength(2)
  })

  it('splits by fight and orders fights by start', () => {
    const e = enc({
      fights: [
        { id: 7, start: 200_000, end: 300_000 },
        { id: 3, start: 0, end: 100_000 },
      ],
      streams: { bossRequested: [ev('cast', 250_000, 7, { sourceID: 1 }), ev('cast', 10, 3, { sourceID: 2 })] },
    })
    expect(e.attempts.map((a) => [a.n, a.fightId, a.events.length])).toEqual([
      [1, 3, 1],
      [2, 7, 1],
    ])
    expect(e.attempt(2)!.moment(250_000)).toEqual({ pull: 2, t: 50_000, deathsBefore: 0 })
  })

  it('low-health melee from a tank NPC is a boss hit, from others not', () => {
    const e = enc({
      streams: {
        lowHealthHits: [
          ev('damage', 1, 1, { sourceID: 50, targetID: 1, abilityGameID: 1 }),
          ev('damage', 2, 1, { sourceID: 2, targetID: 1, abilityGameID: 1 }),
        ],
      },
    })
    expect(e.attempt(1)!.events.map((x) => x.timestamp)).toEqual([1])
  })
})

describe('presence and roster', () => {
  it('friendly players plus event sources and targets; healer casts and pets do not count', () => {
    const e = enc({
      fights: [{ id: 1, start: 0, end: 100, friendlyPlayers: [1, 50, 60] }],
      streams: {
        bossRequested: [ev('cast', 1, 1, { sourceID: 60, targetID: 2 })],
        healerCasts: [ev('cast', 1, 1, { sourceID: 3, targetID: 4 })],
      },
    })
    const a = e.attempt(1)!
    expect(a.players).toEqual([1, 2])
    expect(a.friendlyPlayers).toEqual([1])
    expect(a.isPresent(3)).toBe(false)
  })

  it('null friendly list stays null', () => {
    expect(enc({ fights: [{ id: 1, start: 0, end: 100, friendlyPlayers: null }] }).attempt(1)!.friendlyPlayers).toBeNull()
  })

  it('roster lookups', () => {
    const r = enc().roster
    expect(r.playerIds).toEqual([1, 2, 3, 4])
    expect(r.isPlayer(60)).toBe(false)
    expect(r.isPlayer(undefined)).toBe(false)
    expect(r.ownerOf(60)).toBe(2)
    expect(r.ownerOf(2)).toBe(2)
    expect(r.ownerOf(50)).toBeNull()
    expect(r.npcByGameId(900002)?.id).toBe(49)
    expect(r.npcByGameId(1)).toBeUndefined()
    expect(r.gameIdOf(51)).toBe(900002)
    expect(r.classOf(1)).toBe('Warrior')
    expect(r.classOf(50)).toBe('')
    expect(r.name(999)).toBe('')
    expect(r.isNamed(50, [TB.melee])).toBe(true)
    // locale-aware: Ána sorts before Bob
    expect(r.sortedByName([1, 3, 2, 4])).toEqual([2, 3, 4, 1])
  })
})

describe('deaths and life', () => {
  const deaths = [
    ev('death', 10_000, 1, { targetID: 2, killerID: 50, killingAbilityGameID: TB.raidHit }),
    ev('death', 10_000, 1, { targetID: 2, killerID: 50, killingAbilityGameID: TB.raidHit }),
    ev('death', 10_000, 1, { targetID: 3, killingAbilityGameID: 0 }),
    ev('death', 20_000, 1, { targetID: 2 }),
    ev('death', 30_000, 1, { targetID: 51 }),
  ]

  it('one death per player and time, players only', () => {
    const a = enc({ streams: { deaths } }).attempt(1)!
    expect(a.deaths).toEqual([
      { player: 2, time: 10_000, killerId: 50, killingAbilityId: TB.raidHit },
      { player: 3, time: 10_000, killerId: null, killingAbilityId: null },
      { player: 2, time: 20_000, killerId: null, killingAbilityId: null },
    ])
  })

  it('deathsBefore is strict', () => {
    const a = enc({ streams: { deaths } }).attempt(1)!
    expect(a.deathsBefore(10_000)).toBe(0)
    expect(a.deathsBefore(10_001)).toBe(2)
    expect(a.deathsBefore(20_000)).toBe(2)
    expect(a.deathsBefore(20_001)).toBe(3)
    expect(a.moment(10_000).deathsBefore).toBe(0)
  })

  it('died between is inclusive', () => {
    const a = enc({ streams: { deaths } }).attempt(1)!
    expect(a.diedBetween(2, 10_000, 10_000)).toBe(true)
    expect(a.diedBetween(2, 10_001, 19_999)).toBe(false)
    expect(a.firstDeathBetween(2, 10_001, 20_000)?.time).toBe(20_000)
  })

  it('isDeadAt: a sign of life at +1000 is ignored, at +1001 counts', () => {
    const at = (offset: number) =>
      enc({
        streams: {
          deaths: [ev('death', 10_000, 1, { targetID: 4 })],
          bossRequested: [ev('cast', 10_000 + offset, 1, { sourceID: 4 })],
        },
      }).attempt(1)!
    expect(at(1000).isDeadAt(4, 50_000)).toBe(true)
    expect(at(1001).isDeadAt(4, 50_000)).toBe(false)
    expect(at(1001).isDeadAt(4, 11_000)).toBe(true) // the sign is after T
    expect(at(1001).isDeadAt(4, 11_001)).toBe(false)
    expect(at(1001).isDeadAt(4, 10_000)).toBe(false) // death not strictly before
    expect(at(1001).isDeadAt(1, 50_000)).toBe(false)
  })

  it('aliveMs: time in a window minus death to the next sign of life after the first second', () => {
    const a = enc({
      streams: {
        deaths: [ev('death', 10_000, 1, { targetID: 4 }), ev('death', 30_000, 1, { targetID: 4 })],
        // battle res after the first death; the cast 500 ms after the second is ignored
        bossRequested: [ev('cast', 15_000, 1, { sourceID: 4 }), ev('cast', 30_500, 1, { sourceID: 4 })],
      },
    }).attempt(1)!
    expect(a.aliveMs(4, 0, 40_000)).toBe(10_000 + 15_000) // dead 10–15 s and from 30 s
    expect(a.aliveMs(4, 12_000, 20_000)).toBe(5000) // the window starts while dead
    expect(a.aliveMs(4, 31_000, 40_000)).toBe(0)
    expect(a.aliveMs(1, 0, 40_000)).toBe(40_000) // never died
    expect(a.aliveMs(4, 20_000, 20_000)).toBe(0)
    // back at the battle res; never back after the second death
    expect(a.aliveAgainAt(4, 10_000)).toBe(15_000)
    expect(a.aliveAgainAt(4, 30_000)).toBeNull()
  })

  it('signs of life: casts in the healer stream and damage taken count, damage done does not', () => {
    const dead = (sign: object) =>
      enc({
        streams: { deaths: [ev('death', 10_000, 1, { targetID: 4 })], ...sign },
      }).attempt(1)!.isDeadAt(4, 50_000)
    expect(dead({ healerCasts: [ev('begincast', 12_000, 1, { sourceID: 4 })] })).toBe(false)
    expect(dead({ bossRequested: [ev('damage', 12_000, 1, { sourceID: 50, targetID: 4 })] })).toBe(false)
    expect(dead({ bossRequested: [ev('applydebuff', 12_000, 1, { sourceID: 50, targetID: 4 })] })).toBe(false)
    expect(dead({ bossRequested: [ev('damage', 12_000, 1, { sourceID: 4, targetID: 50 })] })).toBe(true)
  })

  it('lethal by overkill and by a death within 50 ms either side', () => {
    const a = enc({ streams: { deaths: [ev('death', 10_000, 1, { targetID: 2 })] } }).attempt(1)!
    const hit = (t: number, f: object = {}) => ev('damage', t, 1, { targetID: 2, ...f })
    expect(a.isLethal(hit(9950))).toBe(true)
    expect(a.isLethal(hit(10_050))).toBe(true)
    expect(a.isLethal(hit(9949))).toBe(false)
    expect(a.isLethal(hit(10_051))).toBe(false)
    expect(a.isLethal(hit(1, { overkill: 1 }))).toBe(true)
    expect(a.isLethal(hit(1, { overkill: 0 }))).toBe(false)
  })

  it('healthPct rounds half up to one decimal; unknown without health', () => {
    const a = enc().attempt(1)!
    const h = (hp?: number, max?: number) => a.healthPct(ev('damage', 1, 1, { hitPoints: hp, maxHitPoints: max }))
    expect(h(3445, 10_000)).toBe(34.5)
    expect(h(3444, 10_000)).toBe(34.4)
    expect(h(1, 3)).toBe(33.3)
    expect(h(0, 100)).toBe(0)
    expect(h(5, 0)).toBeNull()
    expect(h(undefined, 100)).toBeNull()
    expect(h(5, undefined)).toBeNull()
  })
})

describe('phases', () => {
  it('first phase at the pull start whether listed or not; unknown ids dropped', () => {
    const listed = enc({ fights: [{ id: 1, start: 1000, end: 100_000, phases: [[1, 1000], [2, 40_000], [3, 60_000]] }] })
    const unlisted = enc({ fights: [{ id: 1, start: 1000, end: 100_000, phases: [[9, 2000], [2, 40_000], [3, 60_000]] }] })
    for (const e of [listed, unlisted]) {
      expect(e.attempt(1)!.phases).toEqual([
        { key: 'one', wclId: 1, start: 1000 },
        { key: 'two', wclId: 2, start: 40_000 },
        { key: 'three', wclId: 3, start: 60_000 },
      ])
    }
  })

  it('sorts transitions by start, then id', () => {
    const e = enc({ fights: [{ id: 1, start: 0, end: 100_000, phases: [[3, 50_000], [2, 50_000], [2, 10_000]] }] })
    expect(e.attempt(1)!.phases.map((p) => `${p.key}@${p.start}`)).toEqual(['one@0', 'two@10000', 'two@50000', 'three@50000'])
  })

  it('phaseAt, phaseStart and phaseWindow edges', () => {
    const a = enc({ fights: [{ id: 1, start: 1000, end: 100_000, phases: [[2, 40_000], [3, 60_000]] }] }).attempt(1)!
    expect(a.phaseAt(0)).toBe('one')
    expect(a.phaseAt(39_999)).toBe('one')
    expect(a.phaseAt(40_000)).toBe('two')
    expect(a.phaseAt(99_999)).toBe('three')
    expect(a.phaseStart('one')).toBe(1000)
    expect(a.phaseStart('two')).toBe(40_000)
    expect(a.phaseStart('nope')).toBeNull()
    expect(a.phaseWindow('one')).toEqual({ start: 1000, end: 40_000 })
    expect(a.phaseWindow('two')).toEqual({ start: 40_000, end: 60_000 })
    expect(a.phaseWindow('three')).toEqual({ start: 60_000, end: 100_000 })
    const short = enc({ fights: [{ id: 1, start: 0, end: 100 }] }).attempt(1)!
    expect(short.phaseWindow('two')).toBeNull()
    expect(short.phases).toHaveLength(1)
  })
})

describe('tanks', () => {
  const melee = (t: number, fight: number, target: number) => ev('damage', t, fight, { sourceID: 50, targetID: target, abilityGameID: 1 })
  const venom = (t: number, fight: number, target: number) =>
    ev('applydebuff', t, fight, { sourceID: 50, targetID: target, abilityGameID: TB.tankOnly })

  it('ranks by score, ties by first scored, per pull among present players', () => {
    const e = enc({
      fights: [
        { id: 1, start: 0, end: 100_000, friendlyPlayers: [] },
        { id: 2, start: 200_000, end: 300_000, friendlyPlayers: [] },
      ],
      streams: {
        bossRequested: [
          // pull 1: 4 scores first (1), then 1 (1) → tie, 4 first; 3 gets 10
          melee(10, 1, 4),
          melee(20, 1, 1),
          venom(30, 1, 3),
          // pull 2: 2 tanks alone with 3 absent
          venom(200_010, 2, 2),
          venom(200_020, 2, 2),
          melee(200_030, 2, 4),
          // melee from a non-tank NPC and abilities without id do not score
          ev('damage', 200_040, 2, { sourceID: 60, targetID: 1, abilityGameID: 1 }),
          ev('damage', 200_050, 2, { sourceID: 50, targetID: 1 }),
        ],
      },
    })
    // scores: 2 → 20, 3 → 10, 4 → 2, 1 → 1
    expect(e.logTanks).toEqual([2, 3])
    expect(e.attempt(1)!.tanks).toEqual([3, 4])
    expect(e.attempt(2)!.tanks).toEqual([2, 4])
    expect(e.allTanks).toEqual([2, 3, 4])
    expect(e.attempt(2)!.isTank(4)).toBe(true)
    expect(e.attempt(2)!.isTank(1)).toBe(false)
    expect(e.attempt(2)!.otherTank(2)).toBe(4)
    expect(e.attempt(2)!.otherTank(1)).toBe(2)
  })

  it('ties keep first-scored order; duplicate copies each score', () => {
    const hit = melee(10, 1, 4)
    const e = enc({
      streams: {
        bossRequested: [melee(5, 1, 1), hit],
        lowHealthHits: [{ ...hit, hitPoints: 1, maxHitPoints: 100 }],
      },
    })
    expect(e.logTanks).toEqual([4, 1])
    const tie = enc({ streams: { bossRequested: [melee(5, 1, 1), melee(10, 1, 4)] } })
    expect(tie.logTanks).toEqual([1, 4])
  })

  it('one pull tank: other tank of a non-tank is that tank, a tank has none', () => {
    const a = enc({ streams: { bossRequested: [melee(5, 1, 1)] } }).attempt(1)!
    expect(a.tanks).toEqual([1])
    expect(a.otherTank(2)).toBe(1)
    expect(a.otherTank(1)).toBeNull()
  })
})

describe('pull facts', () => {
  it('wipeCalledT only inside the pull and never on kills', () => {
    const w = (wipeCalledTime: number, kill = false) =>
      enc({ fights: [{ id: 1, start: 1000, end: 100_000, wipeCalledTime, kill }] }).attempt(1)!.wipeCalledT
    expect(w(51_000)).toBe(50_000)
    expect(w(1000)).toBe(0)
    expect(w(100_000)).toBe(99_000)
    expect(w(999)).toBeNull()
    expect(w(100_001)).toBeNull()
    expect(w(51_000, true)).toBeNull()
    expect(enc().attempt(1)!.wipeCalledT).toBeNull()
  })

  it('boss % falls back and rounds to one decimal', () => {
    const b = makeBundle(base())
    b.fights[0] = { ...b.fights[0], bossPercentage: null, fightPercentage: 71.45 }
    expect(buildEncounter(b, testBoss()).attempt(1)!.bossPct).toBe(71.5)
    b.fights[0] = { ...b.fights[0], bossPercentage: null, fightPercentage: null }
    expect(buildEncounter(b, testBoss()).attempt(1)!.bossPct).toBe(0)
  })

  it('healers per pull by name, players only', () => {
    const e = enc({
      fights: [
        { id: 1, start: 0, end: 100 },
        { id: 2, start: 200, end: 300 },
      ],
      healers: [
        { fightId: 1, healers: { 3: 'Holy', 2: 'Discipline', 60: 'Holy' } },
        { fightId: 2, healers: {} },
      ],
    })
    expect(e.attempt(1)!.healers).toEqual([
      { id: 2, spec: 'Discipline' },
      { id: 3, spec: 'Holy' },
    ])
    expect(e.attempt(2)!.healers).toEqual([])
  })

  it('log facts', () => {
    const e = enc({ title: '', code: 'Abc' })
    expect(e.title).toBe('Abc')
    expect(e.code).toBe('Abc')
    expect(e.attempt(2)).toBeUndefined()
  })
})

describe('abilities', () => {
  it('names, name parts, matches and schools', () => {
    const e = enc()
    expect(e.abilityName(TB.raidHit)).toBe('Raid Hit')
    expect(e.abilityName(123)).toBeUndefined()
    expect(e.abilityName(null)).toBeUndefined()
    expect(e.abilityIdsNamed(['vicious', 'raid'])).toEqual([TB.raidHit, 7012])
    expect(e.abilityMatches(7012, { nameContains: ['vicious'] })).toBe(true)
    expect(e.abilityMatches(7012, { ids: [7012] })).toBe(true)
    expect(e.abilityMatches(7011, { ids: [7012], nameContains: ['vicious'] })).toBe(false)
    expect(e.abilityMatches(undefined, { ids: [7012] })).toBe(false)
    expect(e.schoolOf(1)).toBe('physical')
    expect(e.schoolOf(TB.raidHit)).toBe('magic')
    expect(e.schoolOf(7010)).toBe('any')
    expect(e.schoolOf(7011)).toBe('any')
    expect(e.schoolOf(null)).toBe('any')
  })

  it('melee without a school in the table is physical', () => {
    expect(enc({ abilities: [] }).schoolOf(1)).toBe('physical')
  })
})
