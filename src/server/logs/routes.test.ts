import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LogStatus, LogsResponse, StoredLog } from '../../contracts/api'
import type { BossModule } from '../../contracts/boss'
import type { Report } from '../../contracts/report'
import type { FetchPlan, LogBundle, WclTransport } from '../../contracts/wcl'
import type { FieldRequest } from '../../wcl'
import { ApiFailure, type ApiRequest, type ServerContext } from '../module'
import { createLogRoutes, newLogRouteState, type LogRouteDeps } from './routes'
import { EXPIRY_MS } from './store'

const CODE = 'AbCdEfGhIjKl'
const boss = { id: 'ulatek', name: "Ula'tek", encounterId: 3492 } as unknown as BossModule

let dir: string
let now: number
let queries: string[]
let transport: WclTransport
/** what the fake fetchLog asks through the client, per analysis */
let fieldsToAsk: FieldRequest[]
let pullsToReport: number
let lastPullEnd: number
let fingerprint: string
let analyses: number
let gate: Promise<void> | null

const table = (fightId: number): FieldRequest => ({ kind: 'table', table: { fightId, startTime: 0, endTime: 1, dataType: 'DamageDone' } })

function fakeReport(bundle: LogBundle, engine: string, analyzedAt: string): Report {
  return {
    schema: 1,
    engine,
    log: { code: bundle.code, title: bundle.title, startedAt: 1_700_000_000_000, lastPullEndedAt: lastPullEnd, analyzedAt },
    boss: { id: 'ulatek', name: "Ula'tek", encounterId: 3492, difficulty: 5 },
    roster: [],
    tanks: [],
    healers: [],
    pulls: Array.from({ length: pullsToReport }, (_, i) => ({ n: i + 1, bossPct: 50 - i, kill: false })),
    survival: { checks: [], consumables: [] },
    healing: {},
    mechanics: {},
    abilities: {},
  } as unknown as Report
}

const deps: Partial<LogRouteDeps> = {
  planFetch: () => ({ encounterId: 3492 }) as FetchPlan,
  async fetchLog(client, code) {
    analyses++
    if (gate) await gate
    await client.report(code).fields(fieldsToAsk)
    return { code, title: 'Raid night' } as LogBundle
  },
  analyzeLog: async (bundle, _boss, _ask, options) => fakeReport(bundle, options.engine, options.analyzedAt),
  engineFingerprint: () => fingerprint,
  bossById: (id) => (id === 'ulatek' ? boss : undefined),
  defaultBoss: boss,
}

const context = (): ServerContext => ({ dataDir: dir, now: () => now, wcl: () => transport })

function request(method: string, segments: string[], query = '', body?: unknown): ApiRequest {
  return { method, path: `/api/logs/${segments.join('/')}`, segments, query: new URLSearchParams(query), body }
}

let state = newLogRouteState()
let routes = createLogRoutes(deps, state)
const call = (method: string, segments: string[], query = '', body?: unknown) =>
  routes.handle(request(method, segments, query, body), context())
const failure = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    return error instanceof ApiFailure ? error.status : `not an ApiFailure: ${error}`
  }
  return 'no failure'
}
const list = async () => ((await call('GET', [])).body as LogsResponse).logs
const logDir = () => join(dir, 'logs', CODE)
const answerFiles = async () => (await readdir(join(logDir(), 'wcl'))).sort()

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dd-routes-'))
  now = 1_800_000_000_000
  queries = []
  transport = {
    async graphql<T>(query: string) {
      queries.push(query)
      const report: Record<string, unknown> = {}
      for (const match of query.matchAll(/(a\d+): /g)) report[match[1]] = { data: { entries: [{ id: 1, total: queries.length }] } }
      return { reportData: { report } } as T
    },
  }
  fieldsToAsk = [table(1), table(2)]
  pullsToReport = 3
  lastPullEnd = 1_700_000_500_000
  fingerprint = 'fp1'
  analyses = 0
  gate = null
  state = newLogRouteState()
  routes = createLogRoutes(deps, state)
})
afterEach(async () => {
  // answers come before the log is stored; let that finish before the folder goes
  await Promise.all([...state.jobs.values()].map((job) => job.done.catch(() => undefined)))
  await Promise.all([...state.writes])
  await rm(dir, { recursive: true, force: true })
})

describe('GET /api/logs', () => {
  it('is an empty list on a fresh data folder', async () => {
    expect(await list()).toEqual([])
  })
})

describe('GET /api/logs/<code>', () => {
  it('analyses a new log, stores report, meta and answers, then serves the stored copy', async () => {
    const first = await call('GET', [CODE])
    expect((first.body as Report).pulls).toHaveLength(3)
    const logs = await list() // waits for the writes
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject<Partial<StoredLog>>({
      code: CODE,
      bossId: 'ulatek',
      pulls: 3,
      bestPct: 48,
      pinned: false,
      lastOpenedAt: now,
      expiresAt: now + EXPIRY_MS,
      outdated: false,
    })
    expect(await answerFiles()).toHaveLength(3) // two answers + index.json
    const index = JSON.parse(await readFile(join(logDir(), 'wcl', 'index.json'), 'utf8'))
    expect(Object.values(index).map((e) => (e as { request: { code: string } }).request.code)).toEqual([CODE, CODE])
    expect((await readdir(logDir())).filter((name) => name.endsWith('.tmp'))).toEqual([])

    await call('GET', [CODE])
    expect(analyses).toBe(1)
  })

  it('400 for a bad code', async () => {
    expect(await failure(call('GET', ['not-a-code']))).toBe(400)
    expect(await failure(call('GET', ['short']))).toBe(400)
  })

  it('reanalyze uses stored answers, downloads the rest and drops answers no longer used', async () => {
    await call('GET', [CODE])
    await list()
    expect(queries).toHaveLength(1)
    const before = await answerFiles()

    fingerprint = 'fp2'
    expect((await list())[0].outdated).toBe(true)
    fieldsToAsk = [table(2), table(3)]
    await call('GET', [CODE], 'reanalyze=1')
    const logs = await list()
    expect(queries).toHaveLength(2) // only table 3 was downloaded
    expect((queries[1].match(/a\d+: /g) ?? []).length).toBe(1)
    expect(logs[0].outdated).toBe(false)
    const after = await answerFiles()
    expect(after).toHaveLength(3)
    expect(after.filter((name) => before.includes(name))).toHaveLength(2) // index + table 2 kept, table 1 removed
  })

  it('a damaged stored answer is downloaded again', async () => {
    await call('GET', [CODE])
    await list()
    for (const name of await answerFiles()) if (name !== 'index.json') await writeFile(join(logDir(), 'wcl', name), 'broken')
    await call('GET', [CODE], 'reanalyze=1')
    await list()
    expect(queries).toHaveLength(2)
    expect((queries[1].match(/a\d+: /g) ?? []).length).toBe(2)
  })

  it('a re-analysis from stored answers with fewer pulls is thrown away and run again with downloads', async () => {
    await call('GET', [CODE])
    await list()
    pullsToReport = 2
    await call('GET', [CODE], 'reanalyze=1')
    await list()
    expect(analyses).toBe(3)
    expect(queries).toHaveLength(2) // the second run downloaded everything
  })

  it('an earlier last pull end also counts as worse', async () => {
    await call('GET', [CODE])
    await list()
    lastPullEnd -= 1
    await call('GET', [CODE], 'reanalyze=1')
    await list()
    expect(analyses).toBe(3)
  })

  it('refresh asks Warcraft Logs for everything', async () => {
    await call('GET', [CODE])
    await list()
    await call('GET', [CODE], 'refresh=1')
    await list()
    expect(queries).toHaveLength(2)
    expect((queries[1].match(/a\d+: /g) ?? []).length).toBe(2)
  })

  it('runs one analysis per log at a time', async () => {
    let open!: () => void
    gate = new Promise((resolve) => (open = resolve))
    const a = call('GET', [CODE], 'refresh=1')
    const b = call('GET', [CODE], 'refresh=1')
    open()
    await Promise.all([a, b])
    expect(analyses).toBe(1)
  })

  it('a report without pulls is not stored', async () => {
    pullsToReport = 0
    await call('GET', [CODE])
    expect(await list()).toEqual([])
  })

  it('503 from the transport comes through', async () => {
    const noKeys = createLogRoutes(deps, newLogRouteState())
    const ctx: ServerContext = {
      ...context(),
      wcl: () => {
        throw new ApiFailure(503, 'keys missing')
      },
    }
    expect(await failure(noKeys.handle(request('GET', [CODE]), ctx))).toBe(503)
  })
})

describe('PATCH and DELETE', () => {
  it('PATCH pins, marks opened, and checks the body', async () => {
    await call('GET', [CODE])
    await list()
    now += 1000
    const pinned = (await call('PATCH', [CODE], '', { pinned: true })).body as StoredLog
    expect(pinned).toMatchObject({ pinned: true, lastOpenedAt: now, expiresAt: null })
    now += 1000
    const opened = (await call('PATCH', [CODE], '', undefined)).body as StoredLog
    expect(opened).toMatchObject({ pinned: true, lastOpenedAt: now })
    const unpinned = (await call('PATCH', [CODE], '', { pinned: false })).body as StoredLog
    expect(unpinned.expiresAt).toBe(now + EXPIRY_MS)
    expect(await failure(call('PATCH', [CODE], '', { pinned: 'yes' }))).toBe(400)
    expect(await failure(call('PATCH', [CODE], '', [1]))).toBe(400)
    expect(await failure(call('PATCH', ['ZzZzZzZzZzZz'], '', {}))).toBe(404)
  })

  it('expired logs are deleted when the list is read; pinned ones are kept', async () => {
    await call('GET', [CODE])
    await list()
    now += EXPIRY_MS
    expect(await list()).toHaveLength(1) // exactly at the expiry time: kept
    now += 1
    expect(await list()).toEqual([])
    expect(existsSync(logDir())).toBe(false)

    await call('GET', [CODE])
    await list()
    await call('PATCH', [CODE], '', { pinned: true })
    now += 10 * EXPIRY_MS
    expect(await list()).toHaveLength(1)
  })

  it('start deletes expired logs', async () => {
    await call('GET', [CODE])
    await list()
    now += EXPIRY_MS + 1
    await routes.start!(context())
    expect(existsSync(logDir())).toBe(false)
  })

  it('DELETE removes report and answers; 404 when nothing is stored', async () => {
    expect(await failure(call('DELETE', [CODE]))).toBe(404)
    await call('GET', [CODE])
    await list()
    expect((await call('DELETE', [CODE])).body).toEqual({ deleted: true })
    expect(existsSync(logDir())).toBe(false)
    expect(await list()).toEqual([])
  })

  it('a log deleted while it is analysed is not written back', async () => {
    await call('GET', [CODE])
    await list()
    let open!: () => void
    gate = new Promise((resolve) => (open = resolve))
    now += 1000
    const running = call('GET', [CODE], 'refresh=1')
    await new Promise((resolve) => setTimeout(resolve, 10))
    now += 1000
    await call('DELETE', [CODE])
    open()
    expect(((await running).body as Report).pulls).toHaveLength(3) // the client still gets its answer
    expect(await list()).toEqual([])
    expect(existsSync(logDir())).toBe(false)
  })

  it('other methods are 405, unknown paths 404', async () => {
    expect(await failure(call('POST', []))).toBe(405)
    expect(await failure(call('PUT', [CODE]))).toBe(405)
    expect(await failure(call('PATCH', [CODE, 'status']))).toBe(405)
    expect(await failure(call('GET', [CODE, 'other']))).toBe(404)
  })
})

describe('GET /api/logs/<code>/status', () => {
  it('asks Warcraft Logs directly and answers a LogStatus', async () => {
    transport = {
      async graphql<T>(query: string) {
        queries.push(query)
        return {
          reportData: {
            report: {
              title: 'Raid night',
              startTime: now - 3_600_000,
              endTime: now,
              fights: [{ id: 5, startTime: 0, endTime: 3_000_000, bossPercentage: 12.34, kill: false }],
            },
          },
        } as T
      },
    }
    const status = (await call('GET', [CODE, 'status'])).body as LogStatus
    expect(status).toMatchObject({ pulls: 1, lastPull: { fightId: 5, n: 1, bossPct: 12.3 }, version: '1:5:3000000', minutesSince: 10, live: true })
    expect(queries[0]).toContain('encounterID: 3492')
    expect(existsSync(join(dir, 'logs'))).toBe(false) // nothing stored
  })
})
