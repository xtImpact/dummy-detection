/** `GET /api/compare/<action>` (contracts/api.ts, spec compare.md 2.3). */
import { join } from 'node:path'
import type { CompareAction } from '../../contracts/api'
import type { BossModule } from '../../contracts/boss'
import type { Role } from '../../contracts/report'
import { bossById } from '../../bosses/registry'
import { trackablePersonalDefensiveIds } from '../../engine/catalog'
import { ApiFailure, type ApiRequest, type ApiResponse, type RouteModule, type ServerContext } from '../module'
import { createCache, pruneCache, type CompareCache } from './cache'
import {
  bestPull,
  castLog,
  compareWindows,
  deaths,
  roster,
  similarPlayers,
  topList,
  type CompareDeps,
} from './service'

const CODE = /^[A-Za-z0-9]{10,24}$/
const FIGHT = /^\d{1,5}$/
const NAME_PART = /^[A-Za-z]{3,20}$/
const FIGHTS = /^\d{1,5}(,\d{1,5})*$/
const UNTIL = /^\d{1,15}$/
const ACTOR = /^\d{1,6}$/
const ROLES: Role[] = ['tank', 'healer', 'dps']

const ACTIONS: CompareAction[] = ['roster', 'toplist', 'similar', 'castlog', 'windows', 'deaths', 'bestpull']

/** Reads and checks query parameters; a bad one answers 400. */
export class Params {
  constructor(private readonly query: URLSearchParams) {}

  private raw(name: string): string {
    return (this.query.get(name) ?? '').trim()
  }

  match(name: string, pattern: RegExp): string {
    const value = this.raw(name)
    if (!pattern.test(value)) throw new ApiFailure(400, `invalid parameter "${name}"`)
    return value
  }

  number(name: string, pattern: RegExp): number {
    return Number(this.match(name, pattern))
  }

  numbers(name: string): number[] {
    return this.match(name, FIGHTS).split(',').map(Number)
  }

  name(name: string): string {
    const value = this.raw(name)
    if (!value || value.length > 64) throw new ApiFailure(400, `invalid parameter "${name}"`)
    return value
  }

  optional(name: string): string | undefined {
    const value = this.raw(name)
    if (value.length > 64) throw new ApiFailure(400, `invalid parameter "${name}"`)
    return value || undefined
  }

  role(): Role {
    const value = this.raw('role') as Role
    if (!ROLES.includes(value)) throw new ApiFailure(400, 'invalid parameter "role"')
    return value
  }

  boss(): BossModule {
    const boss = bossById(this.raw('boss'))
    if (!boss) throw new ApiFailure(400, 'unknown boss')
    return boss
  }

  flag(name: string): boolean {
    return this.raw(name) === '1'
  }
}

/** Validates every parameter of the action first, then runs it with the dependencies. */
export async function runAction(action: string, query: URLSearchParams, deps: () => CompareDeps): Promise<unknown> {
  const p = new Params(query)
  switch (action as CompareAction) {
    case 'roster': {
      const code = p.match('code', CODE)
      const fight = p.number('fight', FIGHT)
      return roster(deps(), code, fight)
    }
    case 'toplist': {
      const boss = p.boss()
      const className = p.match('class', NAME_PART)
      const spec = p.match('spec', NAME_PART)
      return topList(deps(), boss, className, spec, p.flag('refresh'))
    }
    case 'similar': {
      const boss = p.boss()
      const code = p.match('code', CODE)
      const fight = p.number('fight', FIGHT)
      const name = p.name('name')
      return similarPlayers(deps(), boss, code, fight, name)
    }
    case 'castlog': {
      const code = p.match('code', CODE)
      const fight = p.number('fight', FIGHT)
      const name = p.name('name')
      const server = p.optional('server')
      const role = p.role()
      return castLog(deps(), code, fight, name, server, role)
    }
    case 'windows': {
      const boss = p.boss()
      const code = p.match('code', CODE)
      const fights = p.numbers('fights')
      return compareWindows(deps(), boss, code, fights)
    }
    case 'deaths': {
      const code = p.match('code', CODE)
      const fights = p.numbers('fights')
      const until = p.number('until', UNTIL)
      return deaths(deps(), code, fights, until)
    }
    case 'bestpull': {
      const code = p.match('code', CODE)
      const fights = p.numbers('fights')
      const until = p.number('until', UNTIL)
      const player = p.number('player', ACTOR)
      const spec = p.number('spec', ACTOR)
      const role = p.role()
      return bestPull(deps(), code, fights, until, player, spec, role)
    }
    default:
      throw new ApiFailure(404, `unknown compare action "${action}"`)
  }
}

const caches = new Map<string, CompareCache>()

function cacheFor(context: ServerContext): CompareCache {
  const dir = join(context.dataDir, 'compare')
  let cache = caches.get(dir)
  if (!cache) {
    cache = createCache(dir, () => context.now())
    caches.set(dir, cache)
  }
  return cache
}

export function depsFor(context: ServerContext): CompareDeps {
  return {
    // throws ApiFailure(503) when a key is missing from .env
    wcl: context.wcl(),
    fetch: (input, init) => globalThis.fetch(input, init),
    now: () => context.now(),
    cache: cacheFor(context),
    personalDefensiveIds: trackablePersonalDefensiveIds,
  }
}

export const compareRoutes: RouteModule = {
  prefix: '/api/compare',
  async handle(request: ApiRequest, context: ServerContext): Promise<ApiResponse> {
    const [action, ...rest] = request.segments
    if (!action || rest.length || !ACTIONS.includes(action as CompareAction)) {
      throw new ApiFailure(404, `unknown compare action "${request.segments.join('/')}"`)
    }
    if (request.method !== 'GET') throw new ApiFailure(405, 'only GET is supported here')
    const body = await runAction(action, request.query, () => depsFor(context))
    return { status: 200, body }
  },
  async start(context: ServerContext) {
    await pruneCache(join(context.dataDir, 'compare'), context.now())
  },
}
