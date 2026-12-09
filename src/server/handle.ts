/**
 * The local server core (architecture 5.5, spec wcl.md 6.5): a plain function from a request to
 * `{ status, body }`. `vite.config.ts` adapts Node requests to it; nothing here imports Vite.
 */
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ApiError } from '../contracts/api'
import { createWclClient } from '../wcl'
import { readWclCredentials } from './env'
import { ApiFailure, type ApiRequest, type ApiResponse, type RouteModule, type ServerContext } from './module'
import { routeModules } from './routes'

export interface IncomingApiRequest {
  method: string
  /** path and query, e.g. '/api/logs/AbCd1234EfGh?refresh=1' */
  url: string
  /** the Host header */
  host: string
  /** the body: raw text (JSON) or an already parsed value */
  body?: unknown
  /**
   * The hosting server checked the site password (docs/hosting.md): changes are accepted from
   * any host. Without it only this computer (localhost) may change anything.
   */
  trusted?: boolean
}

export interface HandlerOptions {
  /** repository root (where `.env` lives); default: two folders above this file */
  root?: string
  /** default `<root>/data` */
  dataDir?: string
  now?: () => number
  modules?: RouteModule[]
  /** for tests: the fetch the Warcraft Logs client uses */
  fetch?: typeof fetch
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const CHANGING = new Set(['PATCH', 'DELETE', 'POST', 'PUT'])

/** The host name of a Host header, without the port; lower case. */
export function hostName(host: string): string {
  const text = host.trim().toLowerCase()
  if (text.startsWith('[')) {
    const end = text.indexOf(']')
    return end === -1 ? text : text.slice(0, end + 1)
  }
  const colon = text.indexOf(':')
  return colon === -1 ? text : text.slice(0, colon)
}

export const isLocalHost = (host: string) => LOCAL_HOSTS.has(hostName(host))

function defaultRoot(): string {
  try {
    return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
  } catch {
    return process.cwd()
  }
}

const failure = (status: number, error: string): ApiResponse => ({ status, body: { error } satisfies ApiError })

function parseBody(body: unknown): unknown {
  if (typeof body !== 'string') return body
  if (body.trim() === '') return undefined
  try {
    return JSON.parse(body)
  } catch {
    throw new ApiFailure(400, 'the body is not valid JSON')
  }
}

export function createHandler(options: HandlerOptions = {}) {
  const root = options.root ?? defaultRoot()
  const modules = options.modules ?? routeModules
  const context: ServerContext = {
    dataDir: options.dataDir ?? join(root, 'data'),
    now: options.now ?? (() => Date.now()),
    wcl: () => createWclClient({ credentials: readWclCredentials(root), fetch: options.fetch }),
  }

  let started: Promise<void> | null = null
  const start = () =>
    (started ??= Promise.all(
      modules.map((module) =>
        Promise.resolve()
          .then(() => module.start?.(context))
          .catch((error) => console.warn(`start of ${module.prefix} failed:`, error)),
      ),
    ).then(() => undefined))

  return async function handle(incoming: IncomingApiRequest): Promise<ApiResponse> {
    try {
      await start()
      const method = (incoming.method || 'GET').toUpperCase()
      const url = new URL(incoming.url || '/', 'http://local.invalid')
      const path = url.pathname

      if (CHANGING.has(method) && !incoming.trusted && !isLocalHost(incoming.host ?? '')) {
        return failure(403, 'changes are only accepted from this computer (localhost)')
      }
      const module = modules.find((m) => path === m.prefix || path.startsWith(`${m.prefix}/`))
      if (!module) return failure(404, `no such address: ${path}`)

      let segments: string[]
      try {
        segments = path.slice(module.prefix.length).split('/').filter((part) => part !== '').map(decodeURIComponent)
      } catch {
        return failure(400, 'the address is not encoded correctly')
      }
      const request: ApiRequest = {
        method,
        path,
        segments,
        query: url.searchParams,
        body: method === 'PATCH' ? parseBody(incoming.body) : undefined,
      }
      return await module.handle(request, context)
    } catch (error) {
      // `name` as well: a reloaded module may have its own copy of the class
      if (error instanceof ApiFailure || (error instanceof Error && error.name === 'ApiFailure' && typeof (error as ApiFailure).status === 'number')) {
        return failure((error as ApiFailure).status, error.message)
      }
      const message = error instanceof Error ? error.message : String(error)
      return failure(502, message || 'the request failed')
    }
  }
}

let defaultHandler: ReturnType<typeof createHandler> | null = null

/** The server's handler for the real repository and data folder. */
export function handle(request: IncomingApiRequest): Promise<ApiResponse> {
  defaultHandler ??= createHandler()
  return defaultHandler(request)
}
