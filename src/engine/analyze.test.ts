import { describe, expect, it } from 'vitest'
import { ev, makeBundle, type BundleInput } from '../../fixtures/bundle'
import type { MechanicModule } from '../contracts/boss'
import type { AskReport, WindowEventsRequest } from '../contracts/wcl'
import { analyze, analyzeLog, fetchExtras, planFetch } from './analyze'
import { buildEncounter } from './encounter'
import { avoidableHitsMechanic } from './kit'
import { TB, testBoss } from './test/testBoss'

const players = [
  { id: 1, name: 'Zoë', class: 'Warrior' },
  { id: 2, name: 'Élan', class: 'Priest' },
  { id: 3, name: 'Bo', class: 'Mage' },
  { id: 4, name: 'Never', class: 'Rogue' },
]

const counter: MechanicModule<{ pulls: number; extra: unknown }, string> = {
  id: 'counter',
  requests: [{ stream: 'npcDeaths', npcNames: ['Guard'] }],
  fetchExtra: async (_e, ask) => {
    const [events] = await ask.events([{ fightId: 1, startTime: 0, endTime: 10, dataType: 'Casts' }])
    return `got ${events.length}`
  },
  analyze: (e, extra) => ({ pulls: e.attempts.length, extra }),
}
const floor = avoidableHitsMechanic('floor', { ids: [TB.avoidable] })

const input = (over: Partial<BundleInput> = {}): BundleInput => ({
  players,
  npcs: [{ id: 50, gameId: TB.bossNpc, name: TB.melee }],
  abilities: [
    { id: TB.avoidable, name: 'Floor' },
    { id: TB.tankOnly, name: 'Tank Only' },
    { id: 9100, name: 'Asked Spell' },
    { id: TB.raidHit, name: 'Raid Hit' },
  ],
  startTime: 1_000_000,
  fights: [
    { id: 1, start: 1000, end: 50_000, phases: [[1, 1000], [2, 20_000]], friendlyPlayers: [1, 2, 3] },
    { id: 2, start: 60_000, end: 90_000, kill: true, friendlyPlayers: [1, 3] },
  ],
  healers: [
    { fightId: 1, healers: { 2: 'Holy' } },
    { fightId: 2, healers: {} },
  ],
  phaseHealth: [{ fightId: 1, wclPhaseId: 2, startTime: 20_000, bossPct: 64.25 }],
  streams: {
    bossRequested: [
      ev('applydebuff', 2000, 1, { sourceID: 50, targetID: 1, abilityGameID: TB.tankOnly }),
      ev('damage', 3000, 1, { sourceID: 50, targetID: 3, abilityGameID: TB.avoidable, amount: 5 }),
    ],
  },
  ...over,
})

const fakeAsk = (seen: WindowEventsRequest[] = []): AskReport => ({
  tables: async (r) => r.map(() => []),
  events: async (r) => {
    seen.push(...r)
    return r.map(() => [ev('cast', 5, 1, { sourceID: 3, abilityGameID: 9100 })])
  },
})
const OPTIONS = { engine: 'abc', analyzedAt: '2026-12-09T10:00:00.000Z' }

describe('planFetch', () => {
  it('mechanic requests in order, then the tank signals; ids and phases from the boss; catalog', () => {
    const plan = planFetch(testBoss([counter, floor]))
    expect(plan.encounterId).toBe(9999)
    expect(plan.bossNpcGameIds).toEqual([TB.bossNpc])
    expect(plan.phases).toEqual([
      { key: 'one', wclId: 1 },
      { key: 'two', wclId: 2 },
      { key: 'three', wclId: 3 },
    ])
    expect(plan.requests).toEqual([
      { stream: 'npcDeaths', npcNames: ['Guard'] },
      { stream: 'ability', ids: [TB.avoidable] },
      { stream: 'meleeFrom', npcNames: [TB.melee, TB.adds] },
      { stream: 'ability', ids: [TB.tankOnly] },
    ])
    expect(plan.raidDamageIds).toEqual([TB.raidHit])
    expect(plan.catalog.defensiveAuraIds).toContain(48792)
    expect(plan.catalog.interruptIds).toContain(1766)
    expect(plan.catalog.consumableIds).toEqual(expect.arrayContaining([1234768, 6262, 452930, 6201]))
    expect(plan.catalog.consumableNameParts).toContain('healthstone')
    expect(plan.catalog.healerSpellIds).toEqual(expect.arrayContaining([2061, 47788, 132158, 116680]))
    const sorted = [...plan.catalog.healerSpellIds].sort((a, b) => a - b)
    expect(plan.catalog.healerSpellIds).toEqual(sorted)
  })
})

describe('analyze', () => {
  it('fetchExtras keys by mechanic id, only mechanics with fetchExtra', async () => {
    const e = buildEncounter(makeBundle(input()), testBoss([counter, floor]))
    const seen: WindowEventsRequest[] = []
    expect(await fetchExtras(e, fakeAsk(seen))).toEqual({ counter: 'got 1' })
    expect(seen).toHaveLength(1)
  })

  it('one key per mechanic, never merged; report facts', async () => {
    const report = await analyzeLog(makeBundle(input()), testBoss([counter, floor]), fakeAsk(), OPTIONS)
    expect(Object.keys(report.mechanics)).toEqual(['counter', 'floor'])
    expect(report.mechanics.counter).toEqual({ pulls: 2, extra: 'got 1' })
    expect(report.mechanics.floor).toEqual([
      { pull: 1, t: 2000, deathsBefore: 0, player: 3, abilityId: TB.avoidable, damage: 5, lethal: false },
    ])
    expect(report.schema).toBe(1)
    expect(report.engine).toBe('abc')
    expect(report.log).toEqual({
      code: 'HandMadeLog00001',
      title: 'Hand-made log',
      startedAt: 1_000_000,
      lastPullEndedAt: 1_090_000,
      analyzedAt: OPTIONS.analyzedAt,
    })
    expect(report.boss).toEqual({ id: 'testboss', name: "Ula'tek", encounterId: 9999, difficulty: 5 })
    expect(report.tanks).toEqual([1])
    expect(report.healers).toEqual([{ id: 2, spec: 'Holy', pulls: 1 }])
  })

  it('roster: present players by name, roles, pulls', async () => {
    const report = await analyzeLog(makeBundle(input()), testBoss(), fakeAsk(), OPTIONS)
    expect(report.roster).toEqual([
      { id: 3, name: 'Bo', class: 'Mage', role: 'dps', healerSpec: null, pulls: 2 },
      { id: 2, name: 'Élan', class: 'Priest', role: 'healer', healerSpec: 'Holy', pulls: 1 },
      { id: 1, name: 'Zoë', class: 'Warrior', role: 'tank', healerSpec: null, pulls: 2 },
    ])
  })

  it('pull summaries: phases with boss health, first phase null', async () => {
    const report = await analyzeLog(makeBundle(input()), testBoss(), fakeAsk(), OPTIONS)
    expect(report.pulls).toEqual([
      {
        n: 1,
        fightId: 1,
        kill: false,
        bossPct: 50,
        startMs: 1000,
        endMs: 50_000,
        deaths: 0,
        wipeCalledT: null,
        playerIds: [1, 2, 3],
        tankIds: [1],
        phases: [
          { key: 'one', startMs: 1000, bossPct: null },
          { key: 'two', startMs: 20_000, bossPct: 64.3 },
        ],
      },
      {
        n: 2,
        fightId: 2,
        kill: true,
        bossPct: 0,
        startMs: 60_000,
        endMs: 90_000,
        deaths: 0,
        wipeCalledT: null,
        playerIds: [1, 3],
        tankIds: [1],
        phases: [{ key: 'one', startMs: 60_000, bossPct: null }],
      },
    ])
  })

  it('abilities name every id a record or a read event refers to', async () => {
    const report = await analyzeLog(makeBundle(input()), testBoss([counter, floor]), fakeAsk(), OPTIONS)
    expect(report.abilities[TB.avoidable]).toBe('Floor')
    expect(report.abilities[TB.tankOnly]).toBe('Tank Only')
    expect(report.abilities[9100]).toBe('Asked Spell') // only seen through ask
    expect(report.abilities[TB.raidHit]).toBeUndefined() // nothing refers to it
  })

  it('analyze is usable on its own and the report is plain JSON', () => {
    const e = buildEncounter(makeBundle(input({ startTime: 0 })), testBoss([floor]))
    const report = analyze(e, {}, OPTIONS)
    expect(report.log.lastPullEndedAt).toBe(0)
    expect(report.pulls[0].phases[1].bossPct).toBe(64.3)
    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
  })
})
