import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../../../fixtures/bundle'
import type { BossModule } from '../../../contracts/boss'
import type { AskReport, TableRequest, WclEvent } from '../../../contracts/wcl'
import { buildEncounter } from '../../../engine/encounter'
import { MECHANIC, NPC, PHASES, REST_MECHANIC_ORDER, SPELL, TANK_SIGNALS } from '../definition'
import { blightVein } from './blightVein'
import { anguishedCryInterrupts } from './anguishedCryInterrupts'
import { echoInterrupts } from './echoInterrupts'
import { eggDamage } from './eggDamage'
import { maliceInterrupts } from './maliceInterrupts'
import { p2Avoidable } from './p2Avoidable'
import { p2EggCarries } from './p2EggCarries'
import { p3Avoidable } from './p3Avoidable'
import { p3Burn } from './p3Burn'
import { heartCompareWindows, restMechanics } from './rest'
import { wardenGroups, wardenSides } from './wardenSides'
import { wardens } from './wardens'

const boss: BossModule = {
  id: 'ulatek',
  name: "Ula'tek",
  encounterId: 3492,
  phases: PHASES,
  bossNpcGameIds: [NPC.ulatek],
  tankSignals: TANK_SIGNALS,
  unavoidableRaidDamage: [],
  tankHits: null,
  compareWindows: null,
  mechanics: [],
}

const BOSS = 50
const WARDEN = 52
const players = [
  { id: 1, name: 'Arda', class: 'Warrior' },
  { id: 2, name: 'Bex', class: 'DeathKnight' },
  { id: 3, name: 'Cora', class: 'Rogue' },
  { id: 4, name: 'Dain', class: 'Hunter' },
  { id: 5, name: 'Eli', class: 'Priest' },
  { id: 6, name: 'Fenn', class: 'Mage' },
]
const npcs = [
  { id: BOSS, gameId: NPC.ulatek, name: "Ula'tek" },
  { id: WARDEN, gameId: NPC.doomscaleWarden, name: 'Doomscale Warden' },
  { id: 60, gameId: NPC.blightscaleSpawnP1, name: 'Blightscale Spawn' },
  { id: 61, gameId: NPC.blightscaleSpawnP2, name: 'Blightscale Spawn' },
  { id: 62, gameId: NPC.blightscaleClutch, name: 'Blightscale Clutch' },
  { id: 63, gameId: NPC.slitheringClutch, name: 'Slithering Clutch' },
]
const pets = [{ id: 70, name: 'Imp', owner: 4 }]

/** Stone Venom on players 1 (3×) and 2 (2×) makes them the tanks, 1 first. */
const tankSignals = (fight: number, at: number) =>
  [1, 1, 1, 2, 2].map((target, i) =>
    ev('damage', at + i, fight, { sourceID: BOSS, targetID: target, abilityGameID: SPELL.stoneVenom, amount: 1 }),
  )

const input = (over: Partial<BundleInput> = {}): BundleInput => ({
  players,
  npcs,
  pets,
  fights: [{ id: 1, start: 0, end: 300_000, phases: [[1, 0], [2, 100_000]] }],
  ...over,
})
const encounterOf = (over: Partial<BundleInput> = {}) => buildEncounter(makeBundle(input(over)), boss)

const onWarden = (time: number, source: number, instance: number | undefined, amount = 100, fight = 1) =>
  ev('damage', time, fight, { sourceID: source, targetID: WARDEN, targetInstance: instance, abilityGameID: 999, amount })

describe('rest mechanics list', () => {
  it('is in the fixed order and declares the Compare rule', () => {
    expect(restMechanics.map((m) => m.id)).toEqual(REST_MECHANIC_ORDER)
    expect(heartCompareWindows?.label).toBeTruthy()
  })

  it('declares requests and avoidable abilities', () => {
    expect(wardens.requests).toEqual([
      { stream: 'damageToNpc', npcGameId: NPC.doomscaleWarden, reachedPhase: 'p2' },
      { stream: 'npcDeaths', npcNames: ['Doomscale Warden'] },
    ])
    expect(eggDamage.requests?.map((r) => (r.stream === 'damageToNpc' ? [r.npcGameId, r.reachedPhase] : null))).toEqual([
      [NPC.blightscaleSpawnP1, 'p1'],
      [NPC.blightscaleSpawnP2, 'p2'],
      [NPC.blightscaleClutch, 'p2'],
      [NPC.slitheringClutch, 'p3'],
    ])
    expect(p2Avoidable.avoidable?.ids).toEqual([SPELL.acidicBurst, SPELL.acidicExpulsion, SPELL.petrifyingSting, SPELL.virulentSpit])
    expect(p3Avoidable.avoidable?.nameContains).toEqual(["serpent's bite", 'volatile purge'])
    expect(blightVein.requests).toEqual([{ stream: 'ability', ids: [SPELL.graspingFangs] }])
    expect(maliceInterrupts.id).toBe(MECHANIC.maliceInterrupts)
  })
})

// ---------------------------------------------------------------- Blight Vein

describe('blightVein', () => {
  const fang = (time: number, target: number) => ev('removedebuff', time, 1, { sourceID: BOSS, targetID: target, abilityGameID: SPELL.graspingFangs })

  it('gives two records for three breaks within 2.5 s', () => {
    const encounter = encounterOf({ streams: { bossRequested: [fang(10_000, 3), fang(11_000, 4), fang(13_500, 5), fang(16_001, 6)] } })
    expect(blightVein.analyze(encounter, undefined)).toEqual([
      { pull: 1, t: 11_000, deathsBefore: 0, player: 4, previous: 3, gapMs: 1000 },
      { pull: 1, t: 13_500, deathsBefore: 0, player: 5, previous: 4, gapMs: 2500 },
    ])
  })

  it('leaves out fangs whose carrier died around the removal, and non-players', () => {
    const encounter = encounterOf({
      streams: {
        bossRequested: [fang(10_000, 3), fang(11_000, 4), fang(12_000, 5), fang(12_400, 6), fang(12_500, 60)],
        deaths: [ev('death', 10_900, 1, { targetID: 4 }), ev('death', 12_150, 1, { targetID: 5 })],
      },
    })
    // 4 died 100 ms before its removal, 5 died 150 ms after: neither is a break
    expect(blightVein.analyze(encounter, undefined)).toEqual([
      { pull: 1, t: 12_400, deathsBefore: 2, player: 6, previous: 3, gapMs: 2400 },
    ])
  })
})

// ---------------------------------------------------------------- Warden sides and groups

describe('wardenSides', () => {
  it('scores damage and interrupts per instance, ties go to the first instance hit', () => {
    const encounter = encounterOf({
      streams: {
        hitsWithHealth: tankSignals(1, 1000),
        damageToNpc: [
          {
            npcGameId: NPC.doomscaleWarden,
            events: [
              onWarden(101_000, 3, 2, 500),
              onWarden(101_100, 3, 1, 500),
              onWarden(101_200, 4, undefined, 0), // counts 1, instance 1
              onWarden(101_300, 70, 2, 99_999), // pet: ignored
              onWarden(101_400, 1, 1, 50),
              onWarden(101_500, 2, 2, 50),
              onWarden(101_600, 5, 1, 900),
            ],
          },
        ],
        bossRequested: [
          ev('interrupt', 101_700, 1, { sourceID: 5, targetID: WARDEN, targetInstance: 2, abilityGameID: 2139, extraAbilityGameID: SPELL.malice }),
        ],
      },
    })
    const sides = wardenSides(encounter.attempt(1)!, encounter)
    expect([...sides.instanceOf]).toEqual([
      [3, 2],
      [4, 1],
      [1, 1],
      [2, 2],
      [5, 2],
    ])
    expect(sides.sides).toEqual([
      { instance: 2, tank: 2, players: [2, 3, 5] },
      { instance: 1, tank: 1, players: [1, 4] },
    ])
    expect(sides.side(3)).toEqual({ instance: 3, tank: null, players: [] })
  })

  it('names a side after the first pull tank on it, in the pull tank order', () => {
    const encounter = encounterOf({
      streams: {
        hitsWithHealth: tankSignals(1, 1000),
        damageToNpc: [{ npcGameId: NPC.doomscaleWarden, events: [onWarden(101_000, 2, 1), onWarden(101_100, 1, 1), onWarden(101_200, 3, 2)] }],
      },
    })
    const sides = wardenSides(encounter.attempt(1)!, encounter)
    expect(sides.sides.map((s) => [s.instance, s.tank])).toEqual([
      [1, 1],
      [2, null],
    ])
  })
})

describe('wardenGroups', () => {
  const roster = { sortedByName: (ids: Iterable<number>) => [...ids].sort((a, b) => a - b) }

  it('votes per pull, ties go to A, the tanks are forced in', () => {
    const groups = wardenGroups(
      [
        // pull 1: tank 1 (A) with 3, tank 2 with 4
        [{ players: [1, 3] }, { players: [2, 4] }],
        // pull 2: no tank on either side; the first side seen gets A
        [{ players: [4, 5] }, { players: [3, 6] }],
        // pull 3: both tanks on one side → A, so tank 2 votes A once
        [{ players: [1, 2, 6] }],
      ],
      [2, 1],
      roster,
    )
    // 4: B, A → tie → A. 3: A, B → A. 5: A. 6: B, A → A. 2: B, A → A, then forced into B.
    expect(groups).toEqual([
      { key: 'A', tank: 1, members: [1, 3, 4, 5, 6] },
      { key: 'B', tank: 2, members: [2] },
    ])
  })

  it('gives B to an untanked side when a side already has A', () => {
    const groups = wardenGroups([[{ players: [7] }, { players: [1, 8] }]], [1], roster)
    expect(groups).toEqual([
      { key: 'A', tank: 1, members: [1, 8] },
      { key: 'B', tank: null, members: [7] },
    ])
  })

  it('stays empty without any Warden activity', () => {
    expect(wardenGroups([[]], [1, 2], roster).map((g) => g.members)).toEqual([[], []])
  })
})

// ---------------------------------------------------------------- wardens

function tableAsk(answer: (request: TableRequest) => { actorId: number; total: number }[]): AskReport {
  return {
    tables: async (requests) => requests.map(answer),
    events: async (requests) => requests.map(() => [] as WclEvent[]),
  }
}

describe('wardens', () => {
  it('records kills, kill sync and damage per pull that reached P2', async () => {
    const encounter = encounterOf({
      fights: [
        { id: 1, start: 0, end: 300_000, phases: [[1, 0], [2, 100_000]] },
        { id: 2, start: 400_000, end: 500_000 },
        { id: 3, start: 600_000, end: 900_000, phases: [[1, 600_000], [2, 700_000]] },
      ],
      streams: {
        hitsWithHealth: tankSignals(1, 1000),
        // player 3 dies halfway through P2 (100–300 s) and stays dead
        deaths: [ev('death', 50_000, 1, { targetID: 6 }), ev('death', 200_000, 1, { targetID: 3 })],
        bossRequested: [
          ev('death', 150_000, 1, { targetID: WARDEN, targetInstance: 1 }),
          ev('death', 153_400, 1, { targetID: WARDEN, targetInstance: 2 }),
          ev('death', 750_000, 3, { targetID: WARDEN, targetInstance: 1 }),
        ],
        damageToNpc: [{ npcGameId: NPC.doomscaleWarden, events: [onWarden(101_000, 1, 1), onWarden(101_000, 3, 2)] }],
      },
    })
    const ask = tableAsk((request) =>
      request.fightId === 1 ? [{ actorId: 3, total: 400 }, { actorId: 1, total: 600 }, { actorId: WARDEN, total: 5 }] : [],
    )
    const extra = await wardens.fetchExtra!(encounter, ask)
    const result = wardens.analyze(encounter, extra)
    expect(result.pulls).toEqual([
      {
        pull: 1, t: 100_000, deathsBefore: 1, kills: 2, killSyncMs: 3400, durationMs: 200_000,
        players: [{ player: 1, damage: 600, aliveMs: 200_000 }, { player: 3, damage: 400, aliveMs: 100_000 }], total: 1000,
        sides: [{ instance: 1, players: [1] }, { instance: 2, players: [3] }],
      },
      { pull: 3, t: 100_000, deathsBefore: 0, kills: 1, killSyncMs: null, durationMs: 200_000, players: [], total: 0, sides: [] },
    ])
    expect(result.groups).toEqual([
      { key: 'A', tank: 1, members: [1] },
      { key: 'B', tank: 2, members: [2, 3] },
    ])
  })
})

// ---------------------------------------------------------------- interrupts

describe('Malice and Vicious Echoes', () => {
  it('credits a Malice kick to the side of the interrupted Warden', () => {
    const encounter = encounterOf({
      streams: {
        hitsWithHealth: tankSignals(1, 1000),
        damageToNpc: [{ npcGameId: NPC.doomscaleWarden, events: [onWarden(101_000, 1, 1), onWarden(101_000, 3, 1), onWarden(101_000, 2, 2)] }],
        bossRequested: [
          ev('interrupt', 110_000, 1, { sourceID: 3, targetID: WARDEN, targetInstance: 1, abilityGameID: 1766, extraAbilityGameID: SPELL.malice }),
        ],
      },
    })
    const records = maliceInterrupts.analyze(encounter, undefined)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ kind: 'kick', player: 3, side: { key: 'tank:1', instance: 1, tank: 1 }, kickAbilityId: 1766 })
  })

  it('puts every Vicious Echoes on the one raid side', () => {
    const encounter = encounterOf({
      abilities: [{ id: 1_400_010, name: 'Vicious Echoes' }],
      streams: {
        bossRequested: [
          ev('cast', 120_000, 1, { sourceID: BOSS, sourceInstance: 3, abilityGameID: 1_400_010 }),
          ev('cast', 121_000, 1, { sourceID: BOSS, sourceInstance: 4, abilityGameID: 1_400_010 }),
        ],
      },
    })
    const records = echoInterrupts.analyze(encounter, undefined)
    expect(records.map((r) => [r.kind, r.side.key, r.t])).toEqual([['wentOff', 'all', 120_000]])
  })
})

describe('Anguished Cry', () => {
  it('puts every kick on the one raid side, matched by name', () => {
    const encounter = encounterOf({
      abilities: [{ id: 1_400_020, name: 'Anguished Cry' }],
      streams: {
        bossRequested: [
          ev('interrupt', 130_000, 1, { sourceID: 4, targetID: BOSS, targetInstance: 2, abilityGameID: 147362, extraAbilityGameID: 1_400_020 }),
          ev('cast', 145_000, 1, { sourceID: BOSS, sourceInstance: 3, abilityGameID: 1_400_020 }),
        ],
      },
    })
    const records = anguishedCryInterrupts.analyze(encounter, undefined)
    expect(anguishedCryInterrupts.requests).toEqual([{ stream: 'abilityNamed', contains: ['anguished cry'] }])
    expect(records.map((r) => [r.kind, r.side.key, r.player, r.t])).toEqual([
      ['kick', 'all', 4, 130_000],
      ['wentOff', 'all', null, 145_000],
    ])
  })
})

// ---------------------------------------------------------------- P2 egg carries

describe('p2EggCarries', () => {
  it('records each Doomscale and Noxious Shell pickup from the P2 start, with how long it was held', () => {
    const shell = (type: 'applydebuff' | 'removedebuff', time: number, target: number, id: number) =>
      ev(type, time, 1, { sourceID: BOSS, targetID: target, abilityGameID: id })
    const encounter = encounterOf({
      streams: {
        bossRequested: [
          shell('applydebuff', 90_000, 3, SPELL.noxiousShell),
          shell('removedebuff', 95_000, 3, SPELL.noxiousShell),
          shell('applydebuff', 150_000, 3, SPELL.noxiousShell),
          shell('applydebuff', 160_000, 4, SPELL.doomscaleShell),
          shell('removedebuff', 165_500, 4, SPELL.doomscaleShell),
          shell('applydebuff', 170_000, 60, SPELL.doomscaleShell),
          shell('removedebuff', 171_000, 3, SPELL.noxiousShell),
        ],
      },
    })
    expect(p2EggCarries.requests).toEqual([{ stream: 'ability', ids: [SPELL.doomscaleShell, SPELL.noxiousShell] }])
    expect(p2EggCarries.analyze(encounter, undefined)).toEqual([
      { pull: 1, t: 150_000, deathsBefore: 0, player: 3, egg: 'small', heldMs: 21_000 },
      { pull: 1, t: 160_000, deathsBefore: 0, player: 4, egg: 'big', heldMs: 5_500 },
    ])
  })
})

// ---------------------------------------------------------------- P3 burn

describe('p3Burn', () => {
  const burnOf = async (phases: [number, number][]) => {
    const encounter = encounterOf({ fights: [{ id: 1, start: 100_000, end: 600_000, phases }] })
    const ask = tableAsk(() => [{ actorId: 2, total: 700 }, { actorId: 1, total: 900 }])
    return p3Burn.analyze(encounter, await p3Burn.fetchExtra!(encounter, ask))
  }

  it('gives one record at the P3 start (WCL phase 4)', async () => {
    const records = await burnOf([[1, 100_000], [2, 200_000], [3, 300_000], [4, 400_000]])
    expect(records).toEqual([
      { pull: 1, t: 300_000, deathsBefore: 0, players: [{ player: 1, damage: 900 }, { player: 2, damage: 700 }], total: 1600 },
    ])
  })

  it('gives none when the pull stops at the intermission', async () => {
    expect(await burnOf([[1, 100_000], [2, 200_000], [3, 300_000]])).toEqual([])
  })
})

// ---------------------------------------------------------------- eggs

describe('eggDamage', () => {
  const onEgg = (time: number, actor: number, instance: number, source: number, amount: number) =>
    ev('damage', time, 1, { sourceID: source, targetID: actor, targetInstance: instance, abilityGameID: 999, amount })

  it('tags eggs with their phase group and leaves out a P1 Spawn first hit after P2 start', () => {
    const encounter = encounterOf({
      fights: [{ id: 1, start: 0, end: 500_000, phases: [[1, 0], [2, 100_000], [3, 200_000], [4, 300_000]] }],
      streams: {
        deaths: [ev('death', 5_000, 1, { targetID: 6 })],
        damageToNpc: [
          { npcGameId: NPC.blightscaleSpawnP1, events: [onEgg(10_000, 60, 1, 1, 100), onEgg(12_000, 60, 1, 70, 50), onEgg(210_000, 60, 2, 1, 100)] },
          { npcGameId: NPC.blightscaleSpawnP2, events: [onEgg(150_000, 61, 1, 2, 300)] },
          { npcGameId: NPC.blightscaleClutch, events: [onEgg(140_000, 62, 1, 3, 400), onEgg(149_000, 62, 1, 3, 400)] },
          { npcGameId: NPC.slitheringClutch, events: [onEgg(310_000, 63, 1, 5, 600)] },
        ],
      },
    })
    const eggs = eggDamage.analyze(encounter, undefined)
    expect(eggs.map((e) => [e.phase, e.npcGameId, e.t, e.wave, e.aliveMs, e.deathsBefore])).toEqual([
      ['p1', NPC.blightscaleSpawnP1, 10_000, 1, 2000, 1],
      ['p2', NPC.blightscaleClutch, 140_000, 1, 9000, 1],
      ['p2', NPC.blightscaleSpawnP2, 150_000, 1, 0, 1],
      ['p3', NPC.slitheringClutch, 310_000, 1, 0, 1],
    ])
    // the imp's damage is credited to its owner (Dain, 4); the one P1 egg of its wave is "last"
    expect(eggs[0].players).toEqual([{ player: 1, damage: 100 }, { player: 4, damage: 50 }])
    expect(eggs[0].last).toBe(true)
    expect(eggs[1].last).toBe(false)
  })
})
