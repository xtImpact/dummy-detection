import { describe, expect, it } from 'vitest'
import { ev, makeBundle } from '../../../../fixtures/bundle'
import type { Encounter } from '../../../contracts/encounter'
import type { WclEvent } from '../../../contracts/wcl'
import { buildEncounter } from '../../../engine/encounter'
import { SPELL } from '../definition'
import { ulatek } from './index'
import { analyzeTankDuty, tankHitWindows, type GoreRattleKill, type StoneVenomFail, type UntankedCast } from './tankDuty'

const A = 1 // Death Knight tank
const B = 2 // Warrior tank
const C = 3 // third tank of a later pull
const D = 4
const E = 5
const F = 6
const G = 7
const H = 8
const BOSS = 50
const RATTLE = 51
const PET = 60

const players = [
  { id: A, name: 'Aldric', class: 'DeathKnight' },
  { id: B, name: 'Brann', class: 'Warrior' },
  { id: C, name: 'Corra', class: 'Paladin' },
  { id: D, name: 'Dace', class: 'Mage' },
  { id: E, name: 'Esk', class: 'Rogue' },
  { id: F, name: 'Fen', class: 'Priest' },
  { id: G, name: 'Gale', class: 'Hunter' },
  { id: H, name: 'Hollis', class: 'Shaman' },
]

interface Streams {
  events?: WclEvent[]
  health?: WclEvent[]
  deaths?: WclEvent[]
  auras?: WclEvent[]
}

type Fight = { id: number; start: number; end: number; friendlyPlayers?: number[] | null }

/** Stone Venom removals that make A and B the tanks without being stack events or signs. */
const rank = (f: number, t: number, ...tanks: number[]) =>
  tanks.flatMap((tank) => [0, 1, 2].map((i) => ev('removedebuff', t + i, f, { sourceID: BOSS, targetID: tank, abilityGameID: SPELL.stoneVenom })))

function encounterOf(fights: Fight[], streams: Streams): Encounter {
  const byTime = (a: WclEvent, b: WclEvent) => a.timestamp - b.timestamp
  const bundle = makeBundle({
    players,
    npcs: [
      { id: BOSS, gameId: 257758, name: "Ula'tek" },
      { id: RATTLE, gameId: 2, name: 'Gore Rattle' },
    ],
    pets: [{ id: PET, name: 'Wolf', owner: G }],
    abilities: [
      { id: 1, name: 'Melee', school: 1 },
      { id: SPELL.stoneVenomDamage, name: 'Stone Venom', school: 8 },
      { id: SPELL.mothersWrathDamage, name: "Mother's Wrath", school: 1 },
      { id: 48792, name: 'Icebound Fortitude', school: 16 },
      { id: 77535, name: 'Blood Shield', school: 1 },
    ],
    fights,
    streams: {
      bossRequested: [...(streams.events ?? [])].sort(byTime),
      hitsWithHealth: [...(streams.health ?? [])].sort(byTime),
      deaths: [...(streams.deaths ?? [])].sort(byTime),
      defensiveAuras: [...(streams.auras ?? [])].sort(byTime),
    },
  })
  return buildEncounter(bundle, ulatek)
}

const venom = (f: number, t: number, tank: number, type: string, stack?: number) =>
  ev(type, t, f, { sourceID: BOSS, targetID: tank, abilityGameID: SPELL.stoneVenom, ...(stack === undefined ? {} : { stack }) })
const venomHit = (f: number, t: number, tank: number, pct: number, fields: Partial<WclEvent> = {}) =>
  ev('damage', t, f, {
    sourceID: BOSS, targetID: tank, abilityGameID: SPELL.stoneVenomDamage, amount: 100_000,
    hitPoints: pct * 10, maxHitPoints: 1000, resourceActor: 2, ...fields,
  })
const wrathHit = (f: number, t: number, tank: number, pct: number) =>
  ev('damage', t, f, { sourceID: BOSS, targetID: tank, abilityGameID: SPELL.mothersWrathDamage, amount: 1, hitPoints: pct * 10, maxHitPoints: 1000, resourceActor: 2 })
const melee = (f: number, t: number, from: number, target: number) =>
  ev('damage', t, f, { sourceID: from, targetID: target, abilityGameID: SPELL.melee, amount: 50_000 })
const death = (f: number, t: number, who: number, killer: number, ability: number) =>
  ev('death', t, f, { targetID: who, killerID: killer, killingAbilityGameID: ability })
const aura = (f: number, t: number, type: string, who: number, id: number) => ev(type, t, f, { sourceID: who, targetID: who, abilityGameID: id })

const fight1: Fight[] = [{ id: 1, start: 0, end: 120_000 }]
const ofKind = <K extends string>(fails: { kind: string }[], kind: K) => fails.filter((f) => f.kind === kind)

// ---------------------------------------------------------------- 6.1

describe('Stone Venom without a defensive', () => {
  it('opens a burst on the first stack and records the first unprotected hit below 30 %', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), venom(1, 10_000, A, 'applydebuff', 1), venom(1, 11_000, A, 'applydebuffstack', 2), venom(1, 13_000, A, 'applydebuffstack')],
      health: [venomHit(1, 11_500, A, 25), venomHit(1, 12_000, A, 20), venomHit(1, 12_500, A, 35)],
    })
    const fails = ofKind(analyzeTankDuty(enc), 'stoneVenom') as StoneVenomFail[]
    expect(fails).toHaveLength(1)
    expect(fails[0]).toMatchObject({ t: 11_500, tank: A, otherTank: B, lowestHealthPct: 20, stacks: 3, lethal: false, deathT: null })
  })

  it('closes a burst after 3000 ms without a stack, and skips hits 5000 ms after the last stack', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), venom(1, 10_000, A, 'applydebuff', 1), venom(1, 13_001, A, 'applydebuff', 1), venom(1, 30_000, A, 'applydebuff', 1)],
      health: [venomHit(1, 11_000, A, 10), venomHit(1, 14_000, A, 15), venomHit(1, 35_001, A, 5)],
    })
    const fails = ofKind(analyzeTankDuty(enc), 'stoneVenom') as StoneVenomFail[]
    expect(fails.map((f) => f.t)).toEqual([11_000, 14_000])
  })

  it('counts only hits that carry health', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), venom(1, 10_000, A, 'applydebuff', 1), ev('damage', 10_500, 1, { sourceID: BOSS, targetID: A, abilityGameID: 1, amount: 9 })],
    })
    expect(analyzeTankDuty(enc)).toHaveLength(0)
  })

  it('a defensive up protects, but Blood Shield does not', () => {
    const run = (auraId: number) =>
      analyzeTankDuty(
        encounterOf(fight1, {
          events: [...rank(1, 100, A, B), venom(1, 10_000, A, 'applydebuff', 1)],
          health: [venomHit(1, 11_000, A, 10)],
          auras: [aura(1, 9000, 'applybuff', A, auraId)],
        }),
      )
    expect(run(48792)).toHaveLength(0)
    expect(run(77535)).toHaveLength(1)
  })

  it('a Mother’s Wrath hit is a stack event and is judged itself', () => {
    const enc = encounterOf(fight1, { events: rank(1, 100, A, B), health: [wrathHit(1, 20_000, B, 12)] })
    const fails = ofKind(analyzeTankDuty(enc), 'stoneVenom') as StoneVenomFail[]
    expect(fails[0]).toMatchObject({ tank: B, stacks: 1, lowestHealthPct: 12 })
  })

  it('is lethal when the tank dies before the last stack + 5000 ms', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), venom(1, 10_000, A, 'applydebuff', 1)],
      health: [venomHit(1, 11_000, A, 4)],
      deaths: [death(1, 15_000, A, BOSS, SPELL.stoneVenomDamage)],
    })
    const fail = analyzeTankDuty(enc)[0] as StoneVenomFail
    expect(fail).toMatchObject({ lethal: true, deathT: 15_000, killingAbilityId: SPELL.stoneVenomDamage })
    const later = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), venom(1, 10_000, A, 'applydebuff', 1)],
      health: [venomHit(1, 11_000, A, 4)],
      deaths: [death(1, 15_001, A, BOSS, 1)],
    })
    expect((analyzeTankDuty(later)[0] as StoneVenomFail).lethal).toBe(false)
  })
})

// ---------------------------------------------------------------- 6.2

describe('Gore Rattle kills (spec 6.2 scenarios)', () => {
  const kill = (t: number) => death(1, t, D, RATTLE, SPELL.melee)

  it('blames the tank who is not on the boss', () => {
    const enc = encounterOf(fight1, { events: [...rank(1, 100, A, B), melee(1, 58_000, BOSS, A)], deaths: [kill(60_000)] })
    const [record] = ofKind(analyzeTankDuty(enc), 'goreRattleKill') as GoreRattleKill[]
    expect(record).toMatchObject({ t: 60_000, tank: B, otherTank: A, victim: D, lethal: true, deathAbilityId: 1 })
  })

  it('without a recent sign the first pull tank is responsible', () => {
    // an extra tank-only event keeps A ranked first despite the melee point B gets
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), ...rank(1, 200, A), melee(1, 51_999, BOSS, B)],
      deaths: [kill(60_000)],
    })
    const [record] = ofKind(analyzeTankDuty(enc), 'goreRattleKill') as GoreRattleKill[]
    expect(record.tank).toBe(A)
    expect(record.otherTank).toBe(B)
  })

  it('skips a rattle tank who died long before; a sign of life in between counts again', () => {
    const deadTank = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), melee(1, 69_000, BOSS, A)],
      deaths: [death(1, 10_000, B, BOSS, 1), kill(70_000)],
    })
    expect(ofKind(analyzeTankDuty(deadTank), 'goreRattleKill')).toHaveLength(0)
    const revived = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), melee(1, 69_000, BOSS, A), ev('cast', 30_000, 1, { sourceID: B, abilityGameID: 6552 })],
      deaths: [death(1, 10_000, B, BOSS, 1), kill(70_000)],
    })
    expect(ofKind(analyzeTankDuty(revived), 'goreRattleKill')).toHaveLength(1)
  })

  it('a hit 200 ms after the death or own lingering damage does not revive', () => {
    const enc = encounterOf(fight1, {
      events: [
        ...rank(1, 100, A, B), melee(1, 69_000, BOSS, A),
        melee(1, 10_200, BOSS, B),
        ev('damage', 40_000, 1, { sourceID: B, targetID: BOSS, abilityGameID: 12345, amount: 5 }),
      ],
      deaths: [death(1, 10_000, B, BOSS, 1), kill(70_000)],
    })
    expect(ofKind(analyzeTankDuty(enc), 'goreRattleKill')).toHaveLength(0)
  })

  it('uses each pull’s own tanks after a swap', () => {
    const fights: Fight[] = [
      { id: 1, start: 0, end: 100_000, friendlyPlayers: [A, B, D, E] },
      { id: 2, start: 200_000, end: 300_000, friendlyPlayers: [A, C, D, E] },
    ]
    const enc = encounterOf(fights, {
      events: [...rank(1, 100, A, B), ...rank(2, 200_100, A, C), melee(2, 259_000, BOSS, A)],
      deaths: [death(2, 260_000, D, RATTLE, SPELL.melee)],
    })
    const [record] = ofKind(analyzeTankDuty(enc), 'goreRattleKill') as GoreRattleKill[]
    expect(record).toMatchObject({ pull: 2, tank: C, otherTank: A })
  })

  it('ignores other killers, other abilities and dead tanks as victims', () => {
    const enc = encounterOf(fight1, {
      events: rank(1, 100, A, B),
      deaths: [death(1, 60_000, D, BOSS, SPELL.melee), death(1, 61_000, E, RATTLE, SPELL.rattlerSlam), death(1, 62_000, A, RATTLE, 1)],
    })
    expect(ofKind(analyzeTankDuty(enc), 'goreRattleKill')).toHaveLength(0)
  })
})

// ---------------------------------------------------------------- 6.3

describe('untanked casts (spec 6.3 scenarios)', () => {
  const rage = (t: number, target: number, fields: Partial<WclEvent> = {}) =>
    ev('damage', t, 1, { sourceID: BOSS, targetID: target, abilityGameID: SPELL.uncheckedRage, amount: 100_000, absorbed: 20_000, ...fields })
  const slam = (t: number, target: number) =>
    ev('damage', t, 1, { sourceID: RATTLE, targetID: target, abilityGameID: SPELL.rattlerSlam, amount: 1, absorbed: 0 })

  it('two Unchecked Rage casts 2.4 s apart; pets ignored; only deaths to Rage are listed', () => {
    const enc = encounterOf(fight1, {
      events: [
        ...rank(1, 100, A, B), melee(1, 49_000, BOSS, A),
        ...[A, B, D, E, F].map((p) => rage(50_000, p)), rage(50_010, PET),
        rage(52_400, D),
      ],
      deaths: [death(1, 50_500, F, BOSS, SPELL.uncheckedRage), death(1, 50_600, E, BOSS, 999)],
    })
    const casts = ofKind(analyzeTankDuty(enc), 'uncheckedRage') as UntankedCast[]
    expect(casts).toHaveLength(2)
    expect(casts[0]).toMatchObject({ tank: A, otherTank: B, signGapMs: 1000, damage: 5 * 120_000, killed: [F], lethal: true })
    expect(casts[0].playersHit).toHaveLength(5)
    expect(casts[1].lethal).toBe(false)
  })

  it('groups hits within 1000 ms of the cast’s first hit; fully absorbed hits count, zero hits do not', () => {
    const enc = encounterOf(fight1, {
      events: [
        ...rank(1, 100, A, B),
        rage(50_000, D, { amount: 0, absorbed: 30 }), rage(50_900, E), rage(51_001, F), rage(51_002, G, { amount: 0, absorbed: 0 }),
      ],
    })
    const casts = ofKind(analyzeTankDuty(enc), 'uncheckedRage') as UntankedCast[]
    expect(casts.map((c) => c.playersHit)).toEqual([[D, E], [F]])
    expect(casts[0]).toMatchObject({ tank: null, signGapMs: null, damage: 30 + 120_000 })
  })

  it('the nearest sign wins: 12 s after beats 26 s before', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), melee(1, 34_000, RATTLE, A), melee(1, 72_000, RATTLE, B), slam(60_000, D)],
    })
    const [cast] = ofKind(analyzeTankDuty(enc), 'rattlerSlam') as UntankedCast[]
    expect(cast).toMatchObject({ tank: B, otherTank: A, signGapMs: 12_000 })
  })

  it('ignores signs after the next tank death, and drops a dead blamed tank', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), melee(1, 40_000, BOSS, A), melee(1, 60_500, BOSS, B), rage(60_000, D)],
      deaths: [death(1, 60_200, A, BOSS, 1)],
    })
    const [cast] = ofKind(analyzeTankDuty(enc), 'uncheckedRage') as UntankedCast[]
    expect(cast).toMatchObject({ tank: A, signGapMs: 20_000, otherTankDead: false })

    const dead = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), melee(1, 20_000, BOSS, A), rage(60_000, D)],
      deaths: [death(1, 30_000, A, BOSS, 1)],
    })
    expect(ofKind(analyzeTankDuty(dead), 'uncheckedRage')).toHaveLength(0)
  })

  it('orders a pull’s records by moment, Stone Venom before kills before casts', () => {
    const enc = encounterOf(fight1, {
      events: [...rank(1, 100, A, B), venom(1, 49_000, A, 'applydebuff', 1), melee(1, 49_500, BOSS, A), rage(50_000, D), rage(50_000, E)],
      health: [venomHit(1, 50_000, A, 9)],
      deaths: [death(1, 50_000, F, RATTLE, 1)],
    })
    expect(analyzeTankDuty(enc).map((r) => r.kind)).toEqual(['stoneVenom', 'goreRattleKill', 'uncheckedRage'])
  })
})

// ---------------------------------------------------------------- 6.5

describe('tank hits for core/healing', () => {
  it('opens windows 3000 ms apart, counts stacks and ends 5000 ms after the last stack event', () => {
    const enc = encounterOf(fight1, {
      events: [
        ...rank(1, 100, A, B),
        venom(1, 10_000, A, 'applydebuff'), venom(1, 11_000, A, 'applydebuffstack'), venom(1, 11_500, A, 'applydebuffstack', 5),
        venom(1, 15_001, A, 'applydebuff', 1),
        venom(1, 12_000, D, 'applydebuff', 1),
      ],
      health: [wrathHit(1, 12_000, A, 80)],
    })
    expect(tankHitWindows(enc.attempts[0])).toEqual([
      { tank: A, start: 10_000, end: 17_000, stacks: 5 },
      { tank: A, start: 15_001, end: 20_001, stacks: 1 },
    ])
  })
})
