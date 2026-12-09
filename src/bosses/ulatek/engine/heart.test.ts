import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../../../fixtures/bundle'
import type { BossModule } from '../../../contracts/boss'
import type { AskReport, TableRequest, WclEvent, WindowEventsRequest } from '../../../contracts/wcl'
import { buildEncounter } from '../../../engine/encounter'
import { NPC, PHASES, SPELL, TANK_SIGNALS } from '../definition'
import { buffWindows, detectHeartSwitches, findHeartWindows, heart, heartCompareWindows, type SwitchInput } from './heart'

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

const BOSS_ACTOR = 50
const HEART_ACTOR = 51
const players = [
  { id: 1, name: 'Arda', class: 'Warrior' },
  { id: 2, name: 'Bex', class: 'Mage' },
  { id: 3, name: 'Cora', class: 'Rogue' },
  { id: 4, name: 'Dain', class: 'Hunter' },
  { id: 5, name: 'Eli', class: 'Priest' },
]
const npcs = [
  { id: BOSS_ACTOR, gameId: NPC.ulatek, name: "Ula'tek" },
  { id: HEART_ACTOR, gameId: NPC.venomousHeart, name: 'Venomous Heart' },
]
const buff = (type: string, time: number, abilityGameID: number = SPELL.venomousHeart, fight = 1) =>
  ev(type, time, fight, { sourceID: BOSS_ACTOR, targetID: BOSS_ACTOR, abilityGameID })

// ---------------------------------------------------------------- windows

describe('heart windows', () => {
  it('opens on applybuff, closes on removebuff, ignores a second apply and a lone remove', () => {
    const events = [
      buff('removebuff', 1000),
      buff('applybuff', 2000),
      buff('applybuff', 3000),
      buff('removebuff', 9000),
      buff('applybuff', 30_000),
      buff('removebuff', 41_000),
    ]
    expect(buffWindows(events, SPELL.venomousHeart, 100_000)).toEqual([
      { start: 2000, end: 9000 },
      { start: 30_000, end: 41_000 },
    ])
  })

  it('ends a window still open at the earlier of pull end and 21 s', () => {
    expect(buffWindows([buff('applybuff', 10_000)], SPELL.venomousHeart, 100_000)).toEqual([{ start: 10_000, end: 31_000 }])
    expect(buffWindows([buff('applybuff', 90_000)], SPELL.venomousHeart, 100_000)).toEqual([{ start: 90_000, end: 100_000 }])
  })

  it('uses Rage of the Shackled only when Venomous Heart gives no window', () => {
    const rage = [buff('applybuff', 5000, SPELL.rageOfTheShackled), buff('removebuff', 8000, SPELL.rageOfTheShackled)]
    const fight = { startTime: 1000, endTime: 100_000 }
    expect(findHeartWindows(rage, fight)).toEqual([{ start: 4000, end: 7000 }])
    expect(findHeartWindows([...rage, buff('applybuff', 20_000), buff('removebuff', 25_000)], fight)).toEqual([
      { start: 19_000, end: 24_000 },
    ])
    expect(heartCompareWindows.filter).toEqual({
      abilityIds: [SPELL.venomousHeart, SPELL.rageOfTheShackled],
      types: ['applybuff', 'removebuff'],
    })
  })
})

// ---------------------------------------------------------------- switches

describe('heart switches', () => {
  const names: Record<number, string> = { 100: 'Fireball', 101: 'Fireball', 200: 'Blizzard', 300: 'Power Infusion', 400: 'Pyroblast' }
  const base = (over: Partial<SwitchInput>): SwitchInput => ({
    casts: [],
    heartHits: [],
    start: 10_000,
    heartActorId: HEART_ACTOR,
    isPlayer: (id) => id !== undefined && id !== null && id < 50,
    abilityName: (id) => names[id],
    ...over,
  })
  const cast = (time: number, player: number, ability: number, target?: number, type = 'cast') =>
    ev(type, time, 1, { sourceID: player, abilityGameID: ability, targetID: target })
  const hit = (time: number, player: number, ability: number) =>
    ev('damage', time, 1, { sourceID: player, targetID: HEART_ACTOR, abilityGameID: ability, amount: 10 })

  it('counts a direct cast, even just before the window, raised to the start', () => {
    const found = detectHeartSwitches(base({ casts: [cast(9_400, 1, 100, HEART_ACTOR)] }))
    expect(found.get(1)).toEqual({ time: 10_000, abilityId: 100, kind: 'direct' })
  })

  it('counts an area cast whose damage hit the heart within -50 / +3500 ms', () => {
    const found = detectHeartSwitches(
      base({
        casts: [cast(11_000, 1, 200), cast(11_000, 2, 200), cast(11_000, 3, 200)],
        heartHits: [hit(10_950, 1, 200), hit(14_501, 2, 200), hit(14_500, 3, 200)],
      }),
    )
    expect(found.get(1)?.kind).toBe('aoe')
    expect(found.has(2)).toBe(false)
    expect(found.get(3)?.time).toBe(11_000)
  })

  it('falls back to the name only when the ability id has no hit at all', () => {
    const byName = detectHeartSwitches(base({ casts: [cast(11_000, 1, 101)], heartHits: [hit(11_200, 1, 100)] }))
    expect(byName.get(1)).toEqual({ time: 11_000, abilityId: 101, kind: 'aoe' })
    const idWins = detectHeartSwitches(
      base({ casts: [cast(11_000, 1, 101)], heartHits: [hit(20_000, 1, 101), hit(11_200, 1, 100)] }),
    )
    expect(idWins.has(1)).toBe(false)
  })

  it('ignores passives, casts before the start that are not direct, pets and melee', () => {
    const found = detectHeartSwitches(
      base({
        casts: [cast(11_000, 1, 300), cast(9_000, 2, 200), cast(11_000, 60, 200), cast(11_000, 3, 1, HEART_ACTOR)],
        heartHits: [hit(11_100, 1, 300), hit(9_100, 2, 200), hit(11_100, 60, 200)],
      }),
    )
    expect([...found.keys()]).toEqual([])
  })

  it('uses a begincast up to 4000 ms before and not before start − 200 ms', () => {
    const found = detectHeartSwitches(
      base({
        casts: [
          cast(9_850, 1, 400, HEART_ACTOR, 'begincast'),
          cast(12_000, 1, 400, HEART_ACTOR),
          cast(9_700, 2, 400, HEART_ACTOR, 'begincast'),
          cast(12_000, 2, 400, HEART_ACTOR),
          cast(11_000, 3, 400, HEART_ACTOR, 'begincast'),
          cast(15_001, 3, 400, HEART_ACTOR),
          cast(11_500, 4, 400, HEART_ACTOR, 'begincast'),
          cast(13_000, 4, 400, HEART_ACTOR),
        ],
      }),
    )
    expect(found.get(1)?.time).toBe(10_000) // begincast 9 850 raised to the start
    expect(found.get(2)?.time).toBe(12_000) // begincast too early
    expect(found.get(3)?.time).toBe(15_001) // more than 4000 ms
    expect(found.get(4)?.time).toBe(11_500)
  })

  it('keeps the earliest switch of a player', () => {
    const found = detectHeartSwitches(
      base({
        casts: [cast(13_000, 1, 100, HEART_ACTOR), cast(11_000, 1, 200), cast(12_000, 1, 400, HEART_ACTOR)],
        heartHits: [hit(11_100, 1, 200)],
      }),
    )
    expect(found.get(1)).toEqual({ time: 11_000, abilityId: 200, kind: 'aoe' })
  })
})

// ---------------------------------------------------------------- the mechanic on an encounter

/** A fake AskReport that answers heart tables from a map and records the questions. */
function fakeAsk(answer: (request: TableRequest) => { actorId: number; total: number }[], events: WclEvent[][] = []) {
  const asked = { tables: [] as TableRequest[], events: [] as WindowEventsRequest[] }
  const ask: AskReport = {
    async tables(requests) {
      asked.tables.push(...requests)
      return requests.map(answer)
    },
    async events(requests) {
      asked.events.push(...requests)
      return requests.map((_, i) => events[i] ?? [])
    },
  }
  return { ask, asked }
}

const bundleInput = (over: Partial<BundleInput> = {}): BundleInput => ({
  players,
  npcs,
  abilities: [{ id: SPELL.fallingDebris, name: 'Falling Debris' }],
  fights: [{ id: 1, start: 100_000, end: 400_000, phases: [[1, 100_000], [2, 200_000]] }],
  ...over,
})

describe('heart mechanic', () => {
  it('works through the "heart deaths" example', async () => {
    const encounter = buildEncounter(
      makeBundle(
        bundleInput({
          streams: {
            bossRequested: [buff('applybuff', 245_000), buff('removebuff', 265_000)],
            deaths: [
              ev('death', 240_000, 1, { targetID: 3 }),
              ev('death', 255_000, 1, { targetID: 4 }),
              ev('death', 257_500, 1, { targetID: 5 }),
              ev('death', 260_000, 1, { targetID: 4 }),
              ev('death', 266_000, 1, { targetID: 2 }),
            ],
          },
        }),
      ),
      boss,
    )
    const heartTable = [
      { actorId: 2, total: 3000 },
      { actorId: 3, total: 2000 },
      { actorId: 4, total: 1000 },
    ]
    const { ask, asked } = fakeAsk((request) => (request.targetActorId === HEART_ACTOR ? heartTable : []))
    const extra = await heart.fetchExtra!(encounter, ask)
    const result = heart.analyze(encounter, extra)

    expect(asked.tables).toHaveLength(3)
    expect(asked.tables.map((t) => t.targetActorId)).toEqual([undefined, BOSS_ACTOR, HEART_ACTOR])
    expect(asked.events.map((e) => [e.dataType, e.startTime, e.endTime])).toEqual([
      ['Casts', 244_000, 265_000],
      ['DamageDone', 245_000, 265_000],
    ])
    expect(asked.events[1]).toMatchObject({ targetActorId: HEART_ACTOR, filter: { noTicks: true, abilityIdAbove: 1 } })

    expect(result.windows).toHaveLength(1)
    const window = result.windows[0]
    expect(window).toMatchObject({ pull: 1, t: 145_000, deathsBefore: 1, window: 1, phase: 'p2', durationMs: 20_000 })
    const died = Object.fromEntries(window.players.map((p) => [p.player, p.diedAfterMs]))
    expect(died).toEqual({ 2: null, 3: null, 4: 10_000, 5: 12_500 })
    expect(window.players.map((p) => p.player)).toEqual([2, 3, 4, 5])
    expect(window.players.find((p) => p.player === 3)?.deadAtStart).toBe(true)
    expect(window.totals).toEqual({ heart: 6000, boss: 0, effective: 6000, other: 0, debrisHits: 0 })
    expect(window.firstSwitch).toBeNull()
  })

  it('counts debris within ±500 ms, splits damage and finds the first switcher', async () => {
    const debris = (time: number, target: number, tick = false) =>
      ev('damage', time, 1, { sourceID: BOSS_ACTOR, targetID: target, abilityGameID: SPELL.fallingDebris, amount: 100, tick })
    const encounter = buildEncounter(
      makeBundle(
        bundleInput({
          streams: {
            bossRequested: [
              debris(209_499, 1),
              debris(209_500, 2),
              buff('applybuff', 210_000),
              debris(215_000, 2, true),
              buff('removebuff', 230_000),
              debris(230_500, 3),
              debris(230_501, 4),
            ],
          },
        }),
      ),
      boss,
    )
    const tables: Record<string, { actorId: number; total: number }[]> = {
      all: [
        { actorId: 1, total: 5000 },
        { actorId: 2, total: 9000 },
        { actorId: BOSS_ACTOR, total: 1 },
      ],
      boss: [{ actorId: 1, total: 1000 }],
      heart: [
        { actorId: 1, total: 2000 },
        { actorId: 2, total: 9500 },
      ],
    }
    const casts = [
      ev('cast', 211_000, 1, { sourceID: 2, abilityGameID: 400, targetID: HEART_ACTOR }),
      ev('cast', 211_000, 1, { sourceID: 1, abilityGameID: 401, targetID: HEART_ACTOR }),
    ]
    const { ask } = fakeAsk(
      (request) => tables[request.targetActorId === undefined ? 'all' : request.targetActorId === BOSS_ACTOR ? 'boss' : 'heart'],
      [casts, []],
    )
    const result = heart.analyze(encounter, await heart.fetchExtra!(encounter, ask))
    const window = result.windows[0]
    const row = (id: number) => window.players.find((p) => p.player === id)!

    expect(window.players.map((p) => p.player)).toEqual([2, 1, 3])
    expect(row(2)).toMatchObject({ heart: 9500, boss: 0, effective: 9500, other: 0, heartShare: 100, debrisHits: 1 })
    expect(row(1)).toMatchObject({ heart: 2000, boss: 1000, effective: 3000, other: 2000, heartShare: 66.7, debrisHits: 0 })
    expect(row(3).debrisHits).toBe(1)
    // tie at 211 000: Arda comes first by name
    expect(window.firstSwitch).toEqual({ player: 1, abilityId: 401, t: 111_000 })
    expect(row(2).switch).toEqual({ t: 111_000, delayMs: 0, abilityId: 400, kind: 'direct' })
    expect(window.totals).toEqual({ heart: 11_500, boss: 1000, effective: 12_500, other: 2000, debrisHits: 2 })
    expect(result.debrisHits.map((h) => [h.player, h.t])).toEqual([
      [1, 109_499],
      [2, 109_500],
      [3, 130_500],
      [4, 130_501],
    ])
  })

  it('still lists windows without the heart in the log, with no switches and no heart questions', async () => {
    const encounter = buildEncounter(
      makeBundle(
        bundleInput({
          npcs: [npcs[0]],
          streams: { bossRequested: [buff('applybuff', 250_000), buff('removebuff', 260_000), buff('applybuff', 300_000)] },
        }),
      ),
      boss,
    )
    const { ask, asked } = fakeAsk(() => [{ actorId: 2, total: 700 }])
    const result = heart.analyze(encounter, await heart.fetchExtra!(encounter, ask))
    expect(asked.events).toEqual([])
    expect(asked.tables).toHaveLength(4)
    expect(result.windows.map((w) => [w.window, w.t, w.durationMs])).toEqual([
      [1, 150_000, 10_000],
      [2, 200_000, 21_000],
    ])
    expect(result.windows[0].players[0]).toMatchObject({ player: 2, heart: 0, boss: 700, other: 0, switch: null })
  })
})
