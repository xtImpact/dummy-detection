/**
 * `/api/logs` routes (contracts/api.ts; spec wcl.md 5, 6): list, report, status, pin, delete.
 * One analysis per log at a time; results are written after the answer is sent.
 */
import type { LogDeleteResponse, LogPatch, LogsResponse, StoredLog } from '../../contracts/api'
import type { BossModule } from '../../contracts/boss'
import type { Report } from '../../contracts/report'
import type { FetchPlan, LogBundle, WclTransport } from '../../contracts/wcl'
import { analyzeLog, planFetch, type AnalyzeOptions } from '../../engine/analyze'
import { engineFingerprint } from '../../engine/fingerprint'
import { bossById, defaultBoss } from '../../bosses/registry'
import { clientOver, fetchLog, fetchStatus, parseReportCode, type WclClient } from '../../wcl'
import type { AskReport } from '../../contracts/wcl'
import { ApiFailure, type ApiRequest, type ApiResponse, type RouteModule, type ServerContext } from '../module'
import { DiskAnswers } from './answers'
import { LogStore, storedLogOf, type LogMeta } from './store'

export interface LogRouteDeps {
  planFetch(boss: BossModule): FetchPlan
  fetchLog(client: WclClient, code: string, plan: FetchPlan): Promise<LogBundle>
  analyzeLog(bundle: LogBundle, boss: BossModule, ask: AskReport, options: AnalyzeOptions): Promise<Report>
  engineFingerprint(bossId: string): string
  bossById(id: string): BossModule | undefined
  defaultBoss: BossModule
}

const realDeps: LogRouteDeps = { planFetch, fetchLog, analyzeLog, engineFingerprint, bossById, defaultBoss }

type Mode = 'download' | 'stored'

interface Job {
  mode: Mode
  /** the analysed report */
  result: Promise<Report>
  /** analysis and writes */
  done: Promise<void>
}

/** Per-server memory: delete times, running analyses, pending writes. */
export interface LogRouteState {
  deletedAt: Map<string, number>
  jobs: Map<string, Job>
  writes: Set<Promise<void>>
}

export const newLogRouteState = (): LogRouteState => ({ deletedAt: new Map(), jobs: new Map(), writes: new Set() })

const STATE_KEY = Symbol.for('dummy-detector.server.logs')
function processState(): LogRouteState {
  const holder = globalThis as unknown as Record<symbol, LogRouteState | undefined>
  return (holder[STATE_KEY] ??= newLogRouteState())
}

function codeOf(segment: string): string {
  const code = parseReportCode(segment)
  if (code === null || code !== segment) throw new ApiFailure(400, `"${segment}" is not a Warcraft Logs report code`)
  return code
}

const ok = (body: unknown, status = 200): ApiResponse => ({ status, body })
const methodNotAllowed = (method: string): never => {
  throw new ApiFailure(405, `${method} is not allowed here`)
}

/** Fewer pulls or an earlier last pull end than the stored report (spec wcl.md 6.3). */
export function shrank(fresh: Report, stored: Report | undefined): boolean {
  if (!stored) return false
  return fresh.pulls.length < stored.pulls.length || fresh.log.lastPullEndedAt < stored.log.lastPullEndedAt
}

export function createLogRoutes(overrides: Partial<LogRouteDeps> = {}, state: LogRouteState = newLogRouteState()): RouteModule {
  const deps: LogRouteDeps = { ...realDeps, ...overrides }

  const bossOf = (meta: LogMeta | undefined): BossModule =>
    (meta && deps.bossById(meta.bossId)) || deps.defaultBoss

  async function analyseOnce(
    code: string,
    mode: Mode,
    boss: BossModule,
    transport: WclTransport,
    store: LogStore,
    now: number,
  ): Promise<{ report: Report; answers: DiskAnswers }> {
    const answers = new DiskAnswers(store.answersDir(code), mode === 'stored')
    const client = clientOver(transport, answers)
    const plan = deps.planFetch(boss)
    const bundle = await deps.fetchLog(client, code, plan)
    const report = await deps.analyzeLog(bundle, boss, client.report(code).ask, {
      engine: deps.engineFingerprint(boss.id),
      analyzedAt: new Date(now).toISOString(),
    })
    return { report, answers }
  }

  async function write(code: string, boss: BossModule, report: Report, answers: DiskAnswers, requestTime: number, store: LogStore, context: ServerContext) {
    if (report.pulls.length === 0) return
    const deleted = state.deletedAt.get(code)
    if (deleted !== undefined && deleted >= requestTime) return
    await store.saveReport(report, boss.id, context.now())
    if (await store.hasReport(code)) await answers.commit()
  }

  /** Runs (or joins) the analysis of a log. The answer does not wait for the writes. */
  function analyse(code: string, mode: Mode, context: ServerContext): Promise<Report> {
    const running = state.jobs.get(code)
    if (running && running.mode === mode) return running.result
    const transport = context.wcl() // 503 before anything else when the keys are missing
    const store = new LogStore(context.dataDir)

    let resolveResult!: (report: Report) => void
    let rejectResult!: (error: unknown) => void
    const result = new Promise<Report>((resolve, reject) => {
      resolveResult = resolve
      rejectResult = reject
    })
    const done = (async () => {
      if (running) await running.done.catch(() => undefined)
      const requestTime = context.now()
      try {
        const meta = await store.readMeta(code)
        const boss = bossOf(meta)
        let run = await analyseOnce(code, mode, boss, transport, store, requestTime)
        if (mode === 'stored') {
          const stored = await store.readReport(code)
          if (shrank(run.report, stored)) run = await analyseOnce(code, 'download', boss, transport, store, context.now())
        }
        resolveResult(run.report)
        const writing = write(code, boss, run.report, run.answers, requestTime, store, context).catch((error) =>
          console.warn(`could not store log ${code}:`, error),
        )
        state.writes.add(writing)
        await writing
        state.writes.delete(writing)
      } catch (error) {
        rejectResult(error)
      }
    })()
    const job: Job = { mode, result, done }
    state.jobs.set(code, job)
    void done.finally(() => {
      if (state.jobs.get(code) === job) state.jobs.delete(code)
    })
    return result
  }

  async function settleWrites() {
    await Promise.all([...state.writes])
  }

  async function list(context: ServerContext): Promise<LogsResponse> {
    await settleWrites()
    const metas = await new LogStore(context.dataDir).prune(context.now())
    return { logs: metas.map((meta) => storedLogOf(meta, deps.engineFingerprint)) }
  }

  async function report(code: string, request: ApiRequest, context: ServerContext): Promise<Report> {
    const reanalyze = request.query.get('reanalyze') === '1'
    const refresh = request.query.get('refresh') === '1'
    if (!reanalyze && !refresh) {
      const stored = await new LogStore(context.dataDir).readReport(code)
      if (stored) return stored
    }
    return analyse(code, refresh || !reanalyze ? 'download' : 'stored', context)
  }

  async function status(code: string, context: ServerContext) {
    const transport = context.wcl()
    const meta = await new LogStore(context.dataDir).readMeta(code)
    return fetchStatus(clientOver(transport), code, bossOf(meta).encounterId, context.now())
  }

  async function patch(code: string, body: unknown, context: ServerContext): Promise<StoredLog> {
    const change = (body ?? {}) as LogPatch
    if (typeof change !== 'object' || Array.isArray(change)) throw new ApiFailure(400, 'the body must be a JSON object')
    if (change.pinned !== undefined && typeof change.pinned !== 'boolean') {
      throw new ApiFailure(400, '"pinned" must be true or false')
    }
    await settleWrites()
    const store = new LogStore(context.dataDir)
    const meta = await store.readMeta(code)
    if (!meta || !(await store.hasReport(code))) throw new ApiFailure(404, `log ${code} is not stored`)
    const next: LogMeta = { ...meta, pinned: change.pinned ?? meta.pinned, lastOpenedAt: context.now() }
    await store.writeMeta(next)
    return storedLogOf(next, deps.engineFingerprint)
  }

  async function remove(code: string, context: ServerContext): Promise<LogDeleteResponse> {
    const store = new LogStore(context.dataDir)
    await settleWrites()
    if (!(await store.hasReport(code))) throw new ApiFailure(404, `log ${code} is not stored`)
    state.deletedAt.set(code, context.now())
    await store.remove(code)
    return { deleted: true }
  }

  return {
    prefix: '/api/logs',
    async start(context) {
      await new LogStore(context.dataDir).prune(context.now())
    },
    async handle(request, context) {
      const { method, segments } = request
      if (segments.length === 0) {
        if (method !== 'GET') methodNotAllowed(method)
        return ok(await list(context))
      }
      if (segments.length === 1) {
        const code = codeOf(segments[0])
        if (method === 'GET') return ok(await report(code, request, context))
        if (method === 'PATCH') return ok(await patch(code, request.body, context))
        if (method === 'DELETE') return ok(await remove(code, context))
        return methodNotAllowed(method)
      }
      if (segments.length === 2 && segments[1] === 'status') {
        const code = codeOf(segments[0])
        if (method !== 'GET') methodNotAllowed(method)
        return ok(await status(code, context))
      }
      throw new ApiFailure(404, `no such address: ${request.path}`)
    },
  }
}

export const logRoutes: RouteModule = createLogRoutes({}, processState())
