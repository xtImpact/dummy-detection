import { describe, expect, it } from 'vitest'
import type { FetchPlan, LogFight, WclTransport } from '../contracts/wcl'
import { clientOver } from './client'
import { fetchLog } from './fetchLog'
import type { Cond } from './filter'
import { describesTarget, pickBossPct } from './phaseHealth'
import type { AnswerStore, EventsQuery, FieldRequest } from './report'
import { bossRequestedFilter, planStreams, streamLists } from './streams'

// ---------------------------------------------------------------- an Ula'tek-like plan (spec wcl.md 3.4)

const A_PLAIN = [
  1286860, 1286885, 1287265, 1290779, 1290991, 1292403, 1296301, 1298367, 1298417, 1299010, 1299206, 1299526,
  1300685, 1301007, 1301268, 1301800, 1302982, 1303414, 1307612, 1307617, 1307635, 1311611, 1312150, 1313531,
]
const WITH_HEALTH = [1298418, 1298369]
const RAID = [1296301, 1287265, 1308275, 1286835, 1307367, 1317955]

function testPlan(catalog: Partial<FetchPlan['catalog']> = {}): FetchPlan {
  return {
    encounterId: 3492,
    bossNpcGameIds: [257758],
    phases: [
      { key: 'p1', wclId: 1 },
      { key: 'p2', wclId: 2 },
      { key: 'intermission', wclId: 3 },
      { key: 'p3', wclId: 4 },
    ],
    requests: [
      { stream: 'ability', ids: A_PLAIN },
      { stream: 'ability', ids: WITH_HEALTH, withTargetHealth: true },
      { stream: 'abilityNamed', contains: ['Vicious Echoes', "serpent's bite", 'volatile purge'] },
      { stream: 'meleeFrom', npcNames: ["Ula'tek", 'Gore Rattle'] },
      { stream: 'npcDeaths', npcNames: ['Doomscale Warden'] },
      { stream: 'damageToNpc', npcGameId: 264045, reachedPhase: 'p2' },
      { stream: 'damageToNpc', npcGameId: 265644, reachedPhase: 'p1' },
      { stream: 'damageToNpc', npcGameId: 271194, reachedPhase: 'p3' },
    ],
    raidDamageIds: RAID,
    catalog: {
      defensiveAuraIds: [],
      interruptIds: [],
      consumableIds: [],
      consumableNameParts: [],
      healerSpellIds: [],
      ...catalog,
    },
  }
}

const sorted = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b)

const ABILITIES = [
  { gameID: 1310763, name: 'Vicious Echoes', type: '32' },
  { gameID: 1310764, name: "Serpent's Bite Echo", type: 8 },
  { gameID: 431416, name: 'Healing Potion', type: '1' },
  { gameID: 6262, name: 'Healthstone', type: null },
  { gameID: 1766, name: 'Kick', type: '1' },
  { gameID: 33076, name: 'Prayer of Mending', type: '2' },
  ...Array.from({ length: 300 }, (_, i) => ({ gameID: 50_000 + i, name: `Guard ${i}`, type: '1' })),
]

function fight(id: number, start: number, end: number, phases: [number, number][], extra: Record<string, unknown> = {}) {
  return {
    id,
    name: "Ula'tek",
    startTime: start,
    endTime: end,
    fightPercentage: 50,
    bossPercentage: 40.25,
    kill: false,
    friendlyPlayers: [10, 11],
    phaseTransitions: phases.map(([pid, t]) => ({ id: pid, startTime: t })),
    ...extra,
  }
}

const RAW_REPORT = {
  title: 'Raid night',
  startTime: 1_796_651_785_302,
  endTime: 1_796_680_543_824,
  masterData: {
    actors: [
      { id: 10, gameID: 1, name: 'Healy', type: 'Player', subType: 'Priest', petOwner: null },
      { id: 11, gameID: 2, name: 'Tanky', type: 'Player', subType: 'Warrior' },
      { id: 12, gameID: 3, name: 'Wolf', type: 'Pet', subType: 'Pet', petOwner: 11 },
      { id: 40, gameID: 257758, name: "Ula'tek", type: 'NPC', subType: 'Boss' },
    ],
    abilities: ABILITIES,
  },
  fights: [
    // WCL order is not start order
    fight(7, 100_000, 400_000, [[3, 300_000], [1, 100_000], [2, 200_000]], { wipeCalledTime: 390_000 }),
    fight(3, 10_000, 90_000, [[1, 10_000]], { kill: true }),
    fight(9, 500_000, 900_000, [[1, 500_000], [2, 600_000], [99, 650_000], [4, 800_000]]),
  ],
}

/** Boss damage with health samples, per fight (answers the phase-health windows). */
const BOSS_HITS = [
  { timestamp: 197_000, fight: 7, hitPoints: 600, maxHitPoints: 1000, resourceActor: 2, sourceID: 10, targetID: 40 },
  { timestamp: 199_500, fight: 7, hitPoints: 550, maxHitPoints: 1000, resourceActor: 2, sourceID: 10, targetID: 40 },
  { timestamp: 199_500, fight: 7, hitPoints: 541, maxHitPoints: 1000, resourceActor: 2, sourceID: 11, targetID: 40 },
  // the source's health, not the boss's
  { timestamp: 199_900, fight: 7, hitPoints: 10, maxHitPoints: 1000, resourceActor: 1, sourceID: 10, targetID: 40 },
  { timestamp: 280_000, fight: 7, hitPoints: 300, maxHitPoints: 1000, resourceActor: 2, sourceID: 10, targetID: 40 },
  { timestamp: 550_000, fight: 9, hitPoints: 777, maxHitPoints: 1000, resourceActor: 2, sourceID: 10, targetID: 40 },
].map((e) => ({ type: 'damage', ...e }))

const isAny = (cond: Cond | undefined): cond is { any: Cond[] } => !!cond && 'any' in cond
const has = (cond: Cond | undefined, key: string): boolean =>
  !!cond && (key in cond || ('all' in cond && cond.all.some((c) => key in c)))

interface Fake {
  store: AnswerStore
  asked: FieldRequest[]
}

/** Answers every structured request from canned data; the transport must never be used. */
function fakeWcl(healers: 'everywhere' | 'some'): Fake {
  const asked: FieldRequest[] = []
  const events = (q: EventsQuery): { data: unknown[]; nextPageTimestamp: number | null } => {
    if (q.dataType === 'Deaths') return { data: [{ timestamp: 20_000, type: 'death', fight: 3, targetID: 10 }, { timestamp: 1, type: 'death' }], nextPageTimestamp: null }
    if (q.dataType === 'DamageTaken' && has(q.filter, 'healthBelowPct')) {
      return { data: [{ timestamp: 30_000, type: 'damage', fight: 3, abilityGameID: 1296301, hitPoints: 1, maxHitPoints: 9 }], nextPageTimestamp: null }
    }
    if (q.dataType === 'DamageTaken') return { data: [{ timestamp: 31_000, type: 'damage', fight: 3, abilityGameID: 1298418 }], nextPageTimestamp: null }
    if (q.dataType === 'All' && isAny(q.filter)) {
      return q.startTime === 10_000
        ? { data: [{ timestamp: 40_000, type: 'cast', fight: 3 }], nextPageTimestamp: 150_000 }
        : { data: [{ timestamp: 150_000, type: 'interrupt', fight: 7 }], nextPageTimestamp: null }
    }
    if (q.dataType === 'All') {
      const ids = (q.filter as { all: Cond[] }).all.find((c) => 'abilityIn' in c) as { abilityIn: number[] }
      return { data: [{ timestamp: 50_000, type: 'applybuff', fight: 3, abilityGameID: ids.abilityIn[0] }], nextPageTimestamp: null }
    }
    if (q.dataType === 'DamageDone' && q.includeResources) {
      const data = BOSS_HITS.filter((e) => q.fightIds.includes(e.fight) && e.timestamp >= q.startTime && e.timestamp <= q.endTime)
      return { data, nextPageTimestamp: null }
    }
    if (q.dataType === 'DamageDone') {
      const npc = ((q.filter as { all: Cond[] }).all.find((c) => 'targetGameIdIn' in c) as { targetGameIdIn: number[] }).targetGameIdIn[0]
      return { data: [{ timestamp: q.startTime, type: 'damage', fight: q.fightIds[0], targetID: npc }], nextPageTimestamp: null }
    }
    if (q.dataType === 'Casts') return { data: [{ timestamp: 60_000, type: 'begincast', fight: 3, sourceID: 10 }], nextPageTimestamp: null }
    throw new Error(`unexpected events question ${JSON.stringify(q)}`)
  }
  const answer = (field: FieldRequest): unknown => {
    if (field.kind === 'report') return RAW_REPORT
    if (field.kind === 'events') return events(field.query)
    if (field.kind === 'playerDetails') {
      if (field.fightIds.length > 1) {
        const count = healers === 'everywhere' ? 3 : 2
        return {
          data: {
            playerDetails: {
              healers: [
                { id: 10, name: 'Healy', specs: [{ spec: 'Holy', count }] },
                { id: 13, name: 'Aid', specs: [{ spec: 'Restoration', count: 3 }] },
              ],
            },
          },
        }
      }
      const id = field.fightIds[0]
      return { data: { playerDetails: { healers: id === 9 ? [] : [{ id: 10, name: 'Healy', specs: [{ spec: id === 3 ? 'Discipline' : 'Holy', count: 1 }] }] } } }
    }
    throw new Error(`unexpected field ${field.kind}`)
  }
  return {
    asked,
    store: {
      async get(_key, request) {
        asked.push(request.field)
        return answer(request.field)
      },
      put() {},
    },
  }
}

const noNetwork: WclTransport = {
  graphql: async () => {
    throw new Error('the network must not be used')
  },
}

// ---------------------------------------------------------------- lists and filters

describe('stream lists (spec wcl.md 3.4)', () => {
  const abilities = ABILITIES.map((a) => ({ gameId: a.gameID, name: a.name, school: null }))
  const lists = streamLists(testPlan(), abilities)

  it('derives wanted, R only and plain hits', () => {
    expect(lists.raidOnlyIds).toEqual([1286835, 1307367, 1308275, 1317955])
    expect(lists.namedIds).toEqual([1310763, 1310764])
    expect(lists.wantedIds).toEqual(sorted([...A_PLAIN, ...WITH_HEALTH, ...RAID, 1310763, 1310764]))
    const notPlain = new Set([1286835, 1307367, 1308275, 1317955, ...WITH_HEALTH])
    expect(lists.plainHitIds).toEqual(lists.wantedIds.filter((id) => !notPlain.has(id)))
    expect(lists.plainHitIds).toContain(1296301)
    expect(lists.plainHitIds).not.toContain(1298418)
    expect(lists.withHealthIds).toEqual([1298369, 1298418])
  })

  it('keeps catalog ids that are in the log, consumables also by name part', () => {
    const withCatalog = streamLists(
      testPlan({ consumableIds: [6262, 999], consumableNameParts: ['potion'], interruptIds: [1766, 2139], healerSpellIds: [33076, 1] }),
      abilities,
    )
    expect(withCatalog.consumableIds).toEqual([6262, 431416])
    expect(withCatalog.interruptIds).toEqual([1766])
    expect(withCatalog.healerSpellIds).toEqual([33076])
  })

  it('bossRequested: the seven clauses, empty ones left out', () => {
    const full = bossRequestedFilter({ ...lists, consumableIds: [6262], interruptIds: [1766] }) as { any: Cond[] }
    expect(full.any).toEqual([
      { all: [{ typeNotIn: ['damage', 'death'] }, { abilityIn: lists.wantedIds }] },
      { all: [{ typeIn: ['damage'] }, { abilityIn: [1] }, { sourceNameIn: ["Ula'tek", 'Gore Rattle'] }] },
      { typeIn: ['interrupt'] },
      { all: [{ typeIn: ['death'] }, { targetNameIn: ['Doomscale Warden'] }] },
      { all: [{ typeIn: ['damage'] }, { abilityIn: lists.plainHitIds }] },
      { all: [{ typeIn: ['cast'] }, { abilityIn: [6262] }] },
      { all: [{ typeIn: ['cast'] }, { abilityIn: [1766] }] },
    ])
    const bare = bossRequestedFilter({ ...lists, wantedIds: [], plainHitIds: [], meleeSources: [], npcDeathNames: [] })
    expect(bare).toEqual({ typeIn: ['interrupt'] })
  })

  it('splits the defensive list into 250-id queries, and skips health hits when none are asked', () => {
    const fights = [{ id: 1, startTime: 5, endTime: 50, phaseTransitions: [] }] as unknown as LogFight[]
    const ids = Array.from({ length: 300 }, (_, i) => 50_000 + i)
    const plan = testPlan({ defensiveAuraIds: ids })
    plan.requests = plan.requests.filter((r) => !(r.stream === 'ability' && r.withTargetHealth))
    const planned = planStreams(plan, streamLists(plan, abilities), fights)
    expect(planned.hitsWithHealth).toBeNull()
    expect(planned.defensiveAuras.map((q) => ((q.filter as { all: Cond[] }).all[1] as { abilityIn: number[] }).abilityIn.length)).toEqual([250, 50])
    expect(planned.defensiveAuras[0].filter).toEqual({
      all: [{ typeIn: ['applybuff', 'removebuff', 'refreshbuff', 'applybuffstack'] }, { abilityIn: ids.slice(0, 250) }],
    })
    expect(planned.lowHealthHits).toMatchObject({ dataType: 'DamageTaken', includeResources: true, fightIds: [1], startTime: 5, endTime: 50 })
    expect(planned.deaths).toEqual({ fightIds: [1], startTime: 5, endTime: 50, dataType: 'Deaths' })
  })

  it('damage on an NPC: type damage and the target game id, only fights that reached the phase', () => {
    const fights = [
      { id: 1, startTime: 5, endTime: 50, phaseTransitions: [{ id: 1, startTime: 5 }] },
      { id: 2, startTime: 60, endTime: 90, phaseTransitions: [{ id: 1, startTime: 60 }, { id: 2, startTime: 70 }] },
    ] as unknown as LogFight[]
    const plan = testPlan()
    const planned = planStreams(plan, streamLists(plan, abilities), fights)
    const warden = planned.damageToNpc.find((d) => d.npcGameId === 264045)!
    expect(warden.query).toMatchObject({ dataType: 'DamageDone', fightIds: [2], filter: { all: [{ typeIn: ['damage'] }, { targetGameIdIn: [264045] }] } })
    expect(planned.damageToNpc.find((d) => d.npcGameId === 271194)!.query).toBeNull()
  })
})

// ---------------------------------------------------------------- the download

describe('fetchLog on canned answers', () => {
  const plan = testPlan({ defensiveAuraIds: Array.from({ length: 300 }, (_, i) => 50_000 + i), healerSpellIds: [33076] })

  it('builds the bundle: fights sorted, master data, streams in order', async () => {
    const fake = fakeWcl('everywhere')
    const bundle = await fetchLog(clientOver(noNetwork, fake.store), 'AbCdEfGhIjKl', plan)

    expect(bundle.title).toBe('Raid night')
    expect(bundle.startTime).toBe(1_796_651_785_302)
    expect(bundle.fights.map((f) => f.id)).toEqual([3, 7, 9])
    const f7 = bundle.fights[1]
    expect(f7.wipeCalledTime).toBe(390_000)
    expect(bundle.fights[0].wipeCalledTime).toBeNull()
    expect(bundle.fights[0].kill).toBe(true)
    expect(f7.phaseTransitions).toEqual([{ id: 1, startTime: 100_000 }, { id: 2, startTime: 200_000 }, { id: 3, startTime: 300_000 }])
    expect(f7.bossPercentage).toBe(40.25)

    expect(bundle.actors[1]).toEqual({ id: 11, gameId: 2, name: 'Tanky', type: 'Player', subType: 'Warrior', petOwner: null })
    expect(bundle.actors[2]).toMatchObject({ type: 'Pet', subType: '', petOwner: 11 })
    expect(bundle.abilities.slice(0, 4).map((a) => a.school)).toEqual([32, 8, 1, null])

    const s = bundle.streams
    expect(s.deaths.map((e) => e.timestamp)).toEqual([20_000]) // the event without a fight is dropped
    expect(s.lowHealthHits).toHaveLength(1)
    expect(s.hitsWithHealth.map((e) => e.abilityGameID)).toEqual([1298418])
    expect(s.bossRequested.map((e) => e.timestamp)).toEqual([40_000, 150_000]) // two pages
    expect(s.defensiveAuras.map((e) => e.abilityGameID)).toEqual([50_000, 50_250]) // chunk order
    expect(s.damageToNpc.map((d) => d.npcGameId)).toEqual([264045, 265644, 271194])
    expect(s.healerCasts).toHaveLength(1)

    // windows of the NPC streams: only the fights that reached the phase
    const npcQueries = fake.asked.flatMap((f) => (f.kind === 'events' && f.query.dataType === 'DamageDone' && !f.query.includeResources ? [f.query] : []))
    expect(npcQueries.map((q) => [q.fightIds, q.startTime, q.endTime])).toEqual([
      [[7, 9], 100_000, 900_000],
      [[3, 7, 9], 10_000, 900_000],
      [[9], 500_000, 900_000],
    ])
    const healerQuery = fake.asked.find((f) => f.kind === 'events' && f.query.dataType === 'Casts')
    expect(healerQuery).toMatchObject({
      query: { filter: { all: [{ typeIn: ['cast', 'begincast'] }, { sourceNameIn: ['Aid', 'Healy'] }, { abilityIn: [33076] }] } },
    })
  })

  it('healers: one map for every pull when each healer covers all fights', async () => {
    const fake = fakeWcl('everywhere')
    const bundle = await fetchLog(clientOver(noNetwork, fake.store), 'AbCdEfGhIjKl', plan)
    expect(bundle.healers).toEqual(
      [3, 7, 9].map((fightId) => ({
        fightId,
        healers: [
          { id: 10, name: 'Healy', spec: 'Holy' },
          { id: 13, name: 'Aid', spec: 'Restoration' },
        ],
      })),
    )
    expect(fake.asked.filter((f) => f.kind === 'playerDetails')).toHaveLength(1)
  })

  it('healers: asked per fight otherwise', async () => {
    const fake = fakeWcl('some')
    const bundle = await fetchLog(clientOver(noNetwork, fake.store), 'AbCdEfGhIjKl', plan)
    expect(bundle.healers).toEqual([
      { fightId: 3, healers: [{ id: 10, name: 'Healy', spec: 'Discipline' }] },
      { fightId: 7, healers: [{ id: 10, name: 'Healy', spec: 'Holy' }] },
      { fightId: 9, healers: [] },
    ])
    expect(fake.asked.filter((f) => f.kind === 'playerDetails')).toHaveLength(4)
  })

  it('phase health: sample choice and the three widening rounds', async () => {
    const fake = fakeWcl('everywhere')
    const bundle = await fetchLog(clientOver(noNetwork, fake.store), 'AbCdEfGhIjKl', plan)
    expect(bundle.phaseHealth).toEqual([
      { fightId: 7, wclPhaseId: 2, startTime: 200_000, bossPct: 54.1 },
      { fightId: 7, wclPhaseId: 3, startTime: 300_000, bossPct: 30 },
      { fightId: 9, wclPhaseId: 2, startTime: 600_000, bossPct: 77.7 },
      { fightId: 9, wclPhaseId: 4, startTime: 800_000, bossPct: null },
    ])
    const windows = fake.asked.flatMap((f) =>
      f.kind === 'events' && f.query.includeResources && f.query.dataType === 'DamageDone'
        ? [`${f.query.fightIds[0]}:${f.query.startTime}-${f.query.endTime}`]
        : [],
    )
    expect(windows).toEqual([
      // round 1: 5 s
      '7:195000-200000', '7:295000-300000', '9:595000-600000', '9:795000-800000',
      // round 2: 30 s, only those still without a sample
      '7:270000-300000', '9:570000-600000', '9:770000-800000',
      // round 3: back to the previous phase's start (phase 99 is not the boss's and is skipped)
      '9:500000-600000', '9:600000-800000',
    ])
    const filters = fake.asked.flatMap((f) => (f.kind === 'events' && f.query.includeResources && f.query.dataType === 'DamageDone' ? [f.query.filter] : []))
    expect(new Set(filters.map((f) => JSON.stringify(f)))).toEqual(new Set([JSON.stringify({ targetGameIdIn: [257758] })]))
  })

  it('a log without pulls of the boss is an error', async () => {
    const store: AnswerStore = { get: async () => ({ ...RAW_REPORT, fights: [] }), put() {} }
    await expect(fetchLog(clientOver(noNetwork, store), 'AbCdEfGhIjKl', plan)).rejects.toThrow(/no Mythic pulls/)
  })
})

describe('health samples', () => {
  it('takes the target’s sample; resourceActor 1 only on self-damage', () => {
    expect(describesTarget({ timestamp: 0, type: 'damage', fight: 1, resourceActor: 2 })).toBe(true)
    expect(describesTarget({ timestamp: 0, type: 'damage', fight: 1 })).toBe(true)
    expect(describesTarget({ timestamp: 0, type: 'damage', fight: 1, resourceActor: 1, sourceID: 4, targetID: 5 })).toBe(false)
    expect(describesTarget({ timestamp: 0, type: 'damage', fight: 1, resourceActor: 1, sourceID: 4, targetID: 4 })).toBe(true)
  })

  it('rounds half up, clamps below 0, ignores later and unusable samples', () => {
    const e = (timestamp: number, hitPoints: unknown, maxHitPoints: unknown, type = 'damage') =>
      ({ timestamp, type, fight: 1, hitPoints, maxHitPoints }) as never
    expect(pickBossPct([e(1, 7125, 10_000)], 5)).toBe(71.3)
    expect(pickBossPct([e(1, -50, 1000)], 5)).toBe(0)
    expect(pickBossPct([e(1, 500, 1000), e(9, 100, 1000)], 5)).toBe(50)
    expect(pickBossPct([e(1, 500, 0), e(2, 'x', 1000), e(3, 400, 1000, 'heal')], 5)).toBeNull()
  })
})
