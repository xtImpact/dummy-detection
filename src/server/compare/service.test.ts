import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { BossModule } from '../../contracts/boss'
import type { WclEvent, WclTransport } from '../../contracts/wcl'
import { ApiFailure } from '../module'
import { createCache } from './cache'
import { reduceCastLog, type LogMeta } from './castlog'
import { longestAlive, pickByOutput, playedPulls, raidDeaths } from './deaths'
import { parseRoster, parseTalentTrees, parseTopList } from './parse'
import { filterExpression } from './queries'
import { runAction } from './routes'
import { bestPull, castLog, compareWindows, settledMeta, similarPlayers, type CompareDeps } from './service'

let dir: string
let clock: number

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dd-compare-svc-'))
  clock = 10_000_000
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function fakeDeps(answer: (query: string) => unknown, extra: Partial<CompareDeps> = {}): CompareDeps & { queries: string[] } {
  const queries: string[] = []
  const wcl: WclTransport = {
    async graphql<T>(query: string) {
      queries.push(query)
      return answer(query) as T
    },
  }
  return {
    wcl,
    fetch: (async () => new Response('[]')) as typeof fetch,
    now: () => clock,
    cache: createCache(dir, () => clock),
    personalDefensiveIds: () => [],
    ...extra,
    queries,
  }
}

const ev = (type: string, timestamp: number, fields: Partial<WclEvent> = {}): WclEvent => ({ type, timestamp, fight: 3, ...fields })

// ---------------------------------------------------------------- validation

describe('parameter validation', () => {
  const never = () => {
    throw new Error('must not reach the dependencies')
  }
  const bad = async (action: string, query: Record<string, string>) => {
    const error = await runAction(action, new URLSearchParams(query), never).catch((e) => e)
    expect(error).toBeInstanceOf(ApiFailure)
    return (error as ApiFailure).status
  }
  const code = 'AbCdEfGh1234'

  it('answers 400 for invalid parameters of each action', async () => {
    expect(await bad('roster', { code: 'short', fight: '1' })).toBe(400)
    expect(await bad('roster', { code, fight: '123456' })).toBe(400)
    expect(await bad('toplist', { boss: 'ulatek', class: 'Death Knight', spec: 'Blood' })).toBe(400)
    expect(await bad('toplist', { boss: 'nobody', class: 'Mage', spec: 'Fire' })).toBe(400)
    expect(await bad('similar', { boss: 'ulatek', code, fight: '2', name: '' })).toBe(400)
    expect(await bad('castlog', { code, fight: '2', name: 'Aya', role: 'healz' })).toBe(400)
    expect(await bad('windows', { boss: 'ulatek', code, fights: '1,,2' })).toBe(400)
    expect(await bad('deaths', { code, fights: '1,2', until: 'x' })).toBe(400)
    expect(await bad('bestpull', { code, fights: '1', until: '0', player: '1234567', spec: '0', role: 'dps' })).toBe(400)
    expect(await bad('bestpull', { code, fights: '1', until: '0', player: '12', spec: '0', role: 'x' })).toBe(400)
  })

  it('answers 404 for an unknown action', async () => {
    expect(await bad('nothing', {})).toBe(404)
  })
})

// ---------------------------------------------------------------- cast log reduction

const meta: LogMeta = {
  startTime: 1_700_000_000_000,
  fights: [
    { id: 3, startTime: 10_000, endTime: 130_000, kill: true, friendlyPlayers: [7, 8, 9], phaseTransitions: [{ id: 1, startTime: 10_000 }, { id: 2, startTime: 70_000 }] },
  ],
  masterData: {
    actors: [
      { id: 7, name: 'Aya', server: 'Blackhand', type: 'Player' },
      { id: 8, name: 'Aya', server: 'Antonidas', type: 'Player' },
      { id: 9, name: 'Bram', server: 'Antonidas', type: 'Player' },
      { id: 50, name: 'Wolf', type: 'Pet', petOwner: 7 },
    ],
    abilities: [
      { gameID: 100, name: 'Fireball', icon: 'spell_fire.jpg' },
      { gameID: 200, name: 'Hot Streak', icon: 'hot.jpg' },
      { gameID: 2825, name: 'Bloodlust', icon: 'bl.jpg' },
      { gameID: 300, name: 'Ignite', icon: 'ig.jpg' },
      { gameID: 999, name: 'Unused', icon: '' },
      { gameID: 400, name: 'Flask', icon: 'fl.jpg' },
    ],
  },
}

describe('cast log reduction', () => {
  const fight = meta.fights[0]
  const reduce = (streams: Parameters<typeof reduceCastLog>[0]['streams'], role: 'dps' | 'tank' | 'healer' = 'dps') =>
    reduceCastLog({ code: 'AbCdEfGh1234', meta, fight, player: 7, playerName: 'Aya', role, streams })

  it('pairs begincasts with casts within 10 s and clears the start either way', () => {
    const log = reduce({
      casts: [
        ev('begincast', 11_000, { abilityGameID: 100 }),
        ev('cast', 12_500, { abilityGameID: 100, targetID: 40, targetInstance: 2 }),
        ev('cast', 13_000, { abilityGameID: 100, targetID: -1 }),
        ev('empowerstart', 14_000, { abilityGameID: 100 }),
        ev('empowerend', 25_000, { abilityGameID: 100, targetID: 40 }),
        ev('damage', 25_100, { abilityGameID: 100 }),
      ],
    })
    expect(log.casts).toEqual([
      { t: 2_500, start: 1_000, abilityId: 100, target: '40.2' },
      { t: 3_000, start: null, abilityId: 100, target: null },
      { t: 15_000, start: null, abilityId: 100, target: '40.0' },
    ])
  })

  it('keeps own buffs from the player, pets and externals; debuffs and ally buffs; stable order', () => {
    const log = reduce({
      buffs: [
        ev('applybuff', 20_000, { abilityGameID: 200, sourceID: 7, targetID: 7 }),
        ev('applybuff', 20_000, { abilityGameID: 2825, sourceID: 9, targetID: 7 }),
        ev('applybuff', 20_000, { abilityGameID: 400, sourceID: 9, targetID: 7 }),
        ev('applybuffstack', 21_000, { abilityGameID: 200, sourceID: 50, targetID: 7, stack: 2 }),
        ev('absorbed', 21_000, { abilityGameID: 200, sourceID: 7, targetID: 7 }),
        ev('removebuff', 22_000, { abilityGameID: 200, sourceID: 7, targetID: 9 }),
      ],
      debuffs: [ev('applydebuff', 20_000, { abilityGameID: 300, sourceID: 7, targetID: 40, targetInstance: 1 })],
      given: [ev('applybuff', 19_000, { abilityGameID: 200, sourceID: 7, targetID: 9 })],
    })
    expect(log.auras.map((a) => [a.t, a.change, a.auraId, a.stacks, a.source, a.target, a.kind])).toEqual([
      [10_000, 'apply', 200, 0, 7, '', 'own'],
      [10_000, 'apply', 2825, 0, 9, '', 'own'],
      [10_000, 'apply', 300, 0, 7, '40.1', 'enemy'],
      [11_000, 'stackUp', 200, 2, 50, '', 'own'],
    ])
    // healers also get ally buffs, sorted in after the own and enemy lists of the same ms
    const healer = reduce(
      {
        buffs: [ev('applybuff', 19_000, { abilityGameID: 200, sourceID: 7, targetID: 7 })],
        given: [ev('applybuff', 19_000, { abilityGameID: 200, sourceID: 7, targetID: 9 }), ev('applybuff', 19_000, { abilityGameID: 200, sourceID: 7, targetID: 7 })],
      },
      'healer',
    )
    expect(healer.auras.map((a) => [a.kind, a.target])).toEqual([
      ['own', ''],
      ['ally', '9.0'],
    ])
    // tanks keep every own buff
    const tank = reduce({ buffs: [ev('applybuff', 20_000, { abilityGameID: 400, sourceID: 9, targetID: 7 })] }, 'tank')
    expect(tank.auras).toHaveLength(1)
  })

  it('reduces damage, healing and hits taken', () => {
    const log = reduce(
      {
        damage: [
          ev('damage', 30_000, { abilityGameID: 100, sourceID: 7, amount: 1000, absorbed: 50 }),
          ev('damage', 31_000, { abilityGameID: 300, sourceID: 50, amount: 10, tick: true }),
          ev('cast', 31_000, { abilityGameID: 100 }),
        ],
        healing: [
          ev('heal', 32_000, { abilityGameID: 100, sourceID: 7, amount: 500, overheal: 20, targetID: 9 }),
          ev('absorbed', 33_000, { abilityGameID: 100, sourceID: 7, amount: 5 }),
        ],
        hits: [
          ev('damage', 34_000, { abilityGameID: 1, sourceID: 60, sourceInstance: 3, amount: 900, absorbed: 100, unmitigatedAmount: 4000 }),
          ev('damage', 35_000, { abilityGameID: 1, sourceID: 60, amount: 300, tick: true }),
        ],
      },
      'tank',
    )
    expect(log.damage).toEqual([
      { t: 20_000, abilityId: 100, amount: 1050, tick: false, pet: false },
      { t: 21_000, abilityId: 300, amount: 10, tick: true, pet: true },
    ])
    expect(log.healing).toEqual([
      { t: 22_000, abilityId: 100, amount: 500, tick: false, pet: false, overheal: 20, target: '9.0' },
      { t: 23_000, abilityId: 100, amount: 5, tick: false, pet: false, overheal: 0, target: '' },
    ])
    expect(log.hitsTaken).toEqual([
      { t: 24_000, abilityId: 1, amount: 1000, tick: false, unmitigated: 4000, attacker: '60.3' },
      { t: 25_000, abilityId: 1, amount: 300, tick: true, unmitigated: 300, attacker: '60.0' },
    ])
  })

  it('reads buffs at the pull, spec, alive time, phases and the named abilities', () => {
    const log = reduce({
      info: [
        ev('combatantinfo', 10_000, {
          sourceID: 7,
          specID: 63,
          auras: [
            { source: 7, ability: 400, stacks: 3 },
            { source: 9, ability: 999 },
            { source: 9, ability: 2825 },
          ],
        }),
      ],
      deaths: [ev('death', 60_000, { targetID: 9 }), ev('death', 90_000, { targetID: 7 })],
      casts: [ev('cast', 12_000, { abilityGameID: 100 }), ev('cast', 12_000, { abilityGameID: 12345 })],
    })
    expect(log.buffsAtPull).toEqual([
      { auraId: 400, stacks: 3 },
      { auraId: 2825, stacks: 1 },
    ])
    expect(log.specId).toBe(63)
    expect(log.aliveUntil).toBe(80_000)
    expect(log.durationMs).toBe(120_000)
    expect(log.kill).toBe(true)
    expect(log.phases).toEqual([
      { id: 1, t: 0 },
      { id: 2, t: 60_000 },
    ])
    expect(Object.keys(log.abilities).map(Number).sort((a, b) => a - b)).toEqual([100, 400, 2825])
    expect(reduce({}).aliveUntil).toBe(120_000)
    expect(reduce({}).specId).toBe(0)
  })
})

// ---------------------------------------------------------------- meta re-check and cast log route

describe('finding a pull and a player (re-check rule)', () => {
  const answerMeta = (m: LogMeta) => (query: string) => {
    if (query.includes('masterData')) return { reportData: { report: m } }
    return { reportData: { report: { casts: { data: [ev('cast', 12_000, { abilityGameID: 100 })] } } } }
  }

  it('uses a meta younger than 60 s even when the pull is missing, re-reads an older one once', async () => {
    const deps = fakeDeps(answerMeta(meta))
    const notFinal = () => false
    await settledMeta(deps, 'AbCdEfGh1234', notFinal)
    clock += 30_000
    await settledMeta(deps, 'AbCdEfGh1234', notFinal)
    expect(deps.queries).toHaveLength(1)
    clock += 31_000
    await settledMeta(deps, 'AbCdEfGh1234', notFinal)
    expect(deps.queries).toHaveLength(2)
  })

  it('a final answer is used however old the meta is', async () => {
    clock = meta.startTime + 130_000 + 300_001
    const deps = fakeDeps(answerMeta(meta))
    const first = await castLog(deps, 'AbCdEfGh1234', 3, 'Aya', 'Antonidas', 'dps')
    expect(first.playerId).toBe(8)
    clock += 10 * 60_000
    const again = await castLog(deps, 'AbCdEfGh1234', 3, 'Aya', undefined, 'dps')
    expect(again.playerId).toBe(7)
    // one meta, two cast logs (different players), no re-read of the meta
    expect(deps.queries.filter((q) => q.includes('masterData'))).toHaveLength(1)
  })

  it('404 when the player is not in the pull, and fills personal defensive ids', async () => {
    const deps = fakeDeps(answerMeta(meta), { personalDefensiveIds: () => [100, 5] })
    await expect(castLog(deps, 'AbCdEfGh1234', 3, 'Nobody', undefined, 'dps')).rejects.toMatchObject({ status: 404 })
    await expect(castLog(deps, 'AbCdEfGh1234', 4, 'Aya', undefined, 'dps')).rejects.toMatchObject({ status: 404 })
    const log = await castLog(deps, 'AbCdEfGh1234', 3, 'Bram', undefined, 'dps')
    expect(log.personalDefensiveIds).toEqual([100])
  })

  it('pages each stream from its next page timestamp, at most 12 rounds', async () => {
    let round = 0
    const deps = fakeDeps((query) => {
      if (query.includes('masterData')) return { reportData: { report: meta } }
      round++
      const casts = query.includes('casts:') ? { data: [ev('cast', 10_000 + round, { abilityGameID: 100 })], nextPageTimestamp: 10_000 + round } : undefined
      return { reportData: { report: { casts, damage: { data: [] } } } }
    })
    const log = await castLog(deps, 'AbCdEfGh1234', 3, 'Bram', undefined, 'dps')
    expect(log.casts).toHaveLength(12)
    expect(deps.queries[2]).toContain('casts: events(')
    expect(deps.queries[2]).not.toContain('damage: events(')
    expect(deps.queries[2]).toContain('startTime: 10001')
  })
})

// ---------------------------------------------------------------- windows

describe('compare windows', () => {
  const boss = {
    id: 'testboss',
    compareWindows: {
      label: 'Heart',
      filter: { abilityIds: [1, 2], types: ['applybuff', 'removebuff'] },
      find: (events: WclEvent[], fight: { startTime: number }) => events.map((e) => ({ start: e.timestamp - fight.startTime, end: e.timestamp - fight.startTime + 1 })),
    },
  } as unknown as BossModule

  it('asks each fight with the boss filter, unknown fights give no windows, answers are cached', async () => {
    clock = meta.startTime + 10_000_000
    const deps = fakeDeps((query) => {
      if (query.includes('masterData')) return { reportData: { report: meta } }
      return { reportData: { report: { w3: { data: [ev('applybuff', 15_000)] } } } }
    })
    const answer = await compareWindows(deps, boss, 'AbCdEfGh1234', [3, 99])
    expect(answer).toEqual({ label: 'Heart', byFight: { 3: [{ start: 5_000, end: 5_001 }], 99: [] } })
    expect(deps.queries[1]).toContain(`filterExpression: "ability.id in (1, 2) and type in ('applybuff', 'removebuff')"`)
    await compareWindows(deps, boss, 'AbCdEfGh1234', [3])
    expect(deps.queries).toHaveLength(2)
    expect(await compareWindows(deps, { compareWindows: null } as unknown as BossModule, 'AbCdEfGh1234', [3])).toEqual({ label: null, byFight: {} })
  })

  it('writes filter expressions', () => {
    expect(filterExpression({ abilityIdAbove: 5, noTicks: true, targetGameIds: [7] })).toBe('ability.id > 5 and isTick = false and target.id in (7)')
  })
})

// ---------------------------------------------------------------- deaths and best pull

describe('raid deaths and best pull', () => {
  const fights = [
    { id: 1, startTime: 0, endTime: 100_000, friendlyPlayers: [7, 9] },
    { id: 2, startTime: 200_000, endTime: 260_500, friendlyPlayers: [7, 9] },
    { id: 3, startTime: 300_000, endTime: 360_900, friendlyPlayers: [7] },
  ]
  const deathEvents = [
    { ...ev('death', 50_000, { targetID: 7 }), fight: 1 },
    { ...ev('death', 40_000, { targetID: 9 }), fight: 1 },
    { ...ev('death', 45_000, { targetID: 50 }), fight: 1 },
    { ...ev('death', 210_000, { targetID: 9 }), fight: 2 },
  ]

  it('lists player deaths per fight by t, pets left out', () => {
    expect(raidDeaths(fights, deathEvents)).toEqual({
      1: { durationMs: 100_000, deaths: [{ player: 9, t: 40_000 }, { player: 7, t: 50_000 }] },
      2: { durationMs: 60_500, deaths: [{ player: 9, t: 10_000 }] },
      3: { durationMs: 60_900, deaths: [] },
    })
  })

  it('picks the longest whole-second alive pull, then output per ms, then the earlier pull', () => {
    const died = raidDeaths(fights, deathEvents)
    const infos = [
      { ...ev('combatantinfo', 0, { sourceID: 7, specID: 63 }), fight: 1 },
      { ...ev('combatantinfo', 0, { sourceID: 7, specID: 0 }), fight: 2 },
      { ...ev('combatantinfo', 0, { sourceID: 7, specID: 63 }), fight: 3 },
      { ...ev('combatantinfo', 0, { sourceID: 7, specID: 64 }), fight: 1 },
    ]
    const played = playedPulls([1, 2, 3], died, infos, 7, 63)
    expect(played).toEqual([
      { fightId: 1, aliveMs: 50_000 },
      { fightId: 2, aliveMs: 60_500 },
      { fightId: 3, aliveMs: 60_900 },
    ])
    expect(playedPulls([1, 2, 3], died, infos, 7, 62).map((p) => p.fightId)).toEqual([2])
    const tied = longestAlive(played)
    expect(tied.map((p) => p.fightId)).toEqual([2, 3])
    expect(pickByOutput(tied, [605_000, 609_000]).fightId).toBe(2)
    expect(pickByOutput(tied, [605_000, 700_000]).fightId).toBe(3)
    expect(longestAlive([])).toEqual([])
  })

  it('asks tables only for tied pulls, by healing for healers', async () => {
    const deps = fakeDeps((query) => {
      if (query.includes('dataType: Deaths')) return { reportData: { report: { fights, deaths: { data: deathEvents } } } }
      if (query.includes('CombatantInfo'))
        return { reportData: { report: { info: { data: [{ ...ev('combatantinfo', 0, { sourceID: 7 }), fight: 2 }, { ...ev('combatantinfo', 0, { sourceID: 7 }), fight: 3 }] } } } }
      return { reportData: { report: { t0: { data: { entries: [{ total: 100 }] } }, t1: { data: { entries: [{ total: 60 }, { total: 60 }] } } } } }
    })
    const best = await bestPull(deps, 'AbCdEfGh1234', [1, 2, 3], 0, 7, 0, 'healer')
    expect(best).toEqual({ fightId: 3, aliveMs: 60_900 })
    expect(deps.queries[2]).toContain('dataType: Healing')
  })
})

// ---------------------------------------------------------------- roster, top list, talents, similar

const rosterAnswer = {
  data: {
    playerDetails: {
      dps: [
        {
          id: 9,
          name: 'Bram',
          type: 'Mage',
          server: 'Antonidas',
          specs: [{ spec: 'Fire' }],
          minItemLevel: 280,
          combatantInfo: {
            stats: { Crit: { min: 100, max: 120 }, Haste: { min: 200 }, Mastery: { min: 50 }, 'Item Level': { min: 280 } },
            gear: [{ id: 11, slot: 0, name: 'Hat', icon: 'hat', itemLevel: 285 }, { id: 0, slot: 1 }],
            talentTree: [{ id: 1, rank: 2 }, { id: 2 }],
          },
        },
      ],
      tanks: [{ id: 3, name: 'Tess', type: 'Paladin', specs: [{ spec: 'Protection' }], combatantInfo: [] }],
      healers: [],
    },
  },
}

describe('parsing', () => {
  it('reads the roster in the order tanks, healers, dps with roles from class and spec', () => {
    const players = parseRoster(rosterAnswer)
    expect(players.map((p) => [p.name, p.role])).toEqual([
      ['Tess', 'tank'],
      ['Bram', 'dps'],
    ])
    expect(players[0]).toMatchObject({ server: '', itemLevel: 0, stats: {}, gear: [], talents: [] })
    expect(players[1].stats).toEqual({ Crit: 100, Haste: 200, Mastery: 50 })
    expect(players[1].talents).toEqual([{ entry: 1, points: 2 }, { entry: 2, points: 1 }])
    expect(() => parseRoster({ data: { playerDetails: [] } })).toThrow('no players for this pull')
  })

  it('reads top list entries', () => {
    const entries = parseTopList({
      rankings: [
        {
          name: 'Zed',
          amount: 123456.6,
          duration: 300000,
          bracketData: 289,
          server: { name: 'Kazzak', region: 'EU' },
          report: { code: 'a:xyz', fightID: 4 },
          gear: [{ id: 5, itemLevel: '290' }],
          talents: [{ talentID: 9 }],
        },
      ],
    })
    expect(entries[0]).toMatchObject({ rank: 1, amount: 123457, region: 'EU', code: 'a:xyz', itemLevel: 289 })
    expect(entries[0].gear[0]).toMatchObject({ slot: 0, id: 5, itemLevel: 290 })
    expect(entries[0].talents).toEqual([{ entry: 9, points: 1 }])
    expect(() => parseTopList({ error: 'Invalid spec' })).toThrow(/Invalid spec/)
  })

  it('reads Raidbots talent trees', () => {
    const trees = parseTalentTrees([
      {
        className: 'Death Knight',
        specName: 'Blood',
        classNodes: [{ id: 1, posX: 600, posY: 1200, type: 'choice', entries: [{ id: 11, name: 'A', spellId: 5, icon: 'a' }, { id: 12 }], next: [2] }],
        heroNodes: [{ id: 2, subTreeId: 31, entries: [{ id: 21, name: 'B' }] }],
        specNodes: [{ id: 3, maxRanks: 2, entries: [] }],
        subTreeNodes: [{ id: 9, entries: [{ id: 91, name: 'San', traitSubTreeId: 31 }] }],
      },
    ])
    const tree = trees['DeathKnight-Blood']
    expect(tree.heroEntries).toEqual({ 91: 'San' })
    expect(tree.nodes.map((n) => [n.id, n.tree, n.heroTree, n.maxPoints, n.choice, n.entries.length])).toEqual([
      [1, 'class', null, 1, true, 1],
      [2, 'hero', 'San', 1, false, 1],
      [3, 'spec', null, 2, false, 0],
    ])
    expect(tree.nodes[1].entries[0]).toEqual({ id: 21, name: 'B', spellId: null, icon: '' })
  })

  it('similar players: 404 without me in the pull', async () => {
    const deps = fakeDeps(() => ({ reportData: { report: { playerDetails: rosterAnswer } } }))
    const boss = { encounterId: 3492 } as BossModule
    await expect(similarPlayers(deps, boss, 'AbCdEfGh1234', 3, 'Nobody')).rejects.toMatchObject({ status: 404 })
  })
})
