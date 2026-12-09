/**
 * The seam between the server core (task T1) and the route modules. Frozen: T1 owns
 * `handle.ts` and everything else in `src/server` except `compare/`; T6 owns `compare/`.
 * Neither edits this file or `routes.ts`.
 *
 * `handle.ts` (T1) turns a Node request into an `ApiRequest`, refuses changing requests from
 * non-local hosts (403), picks the module whose `prefix` starts the path, and turns the
 * result or a thrown error into the HTTP answer: `ApiFailure` → its status, anything
 * else → 502, both with an `ApiError` body.
 */
import type { WclTransport } from '../contracts/wcl'

export interface ApiRequest {
  /** upper case */
  method: string
  /** the full path without the query, e.g. '/api/logs/AbCd1234EfGh/status' */
  path: string
  /** path parts after the module's prefix, URL-decoded: ['AbCd1234EfGh', 'status'] */
  segments: string[]
  query: URLSearchParams
  /** parsed JSON body of a PATCH; undefined otherwise */
  body: unknown
}

export interface ApiResponse {
  status: number
  /** sent as JSON */
  body: unknown
}

export interface ServerContext {
  /** absolute path of the data folder (`<repo>/data`) */
  dataDir: string
  /** epoch ms */
  now(): number
  /**
   * The Warcraft Logs transport for this request. Reads `.env` when called; throws
   * `ApiFailure(503, ...)` when a key is missing. The token is shared per process.
   */
  wcl(): WclTransport
}

export interface RouteModule {
  /** e.g. '/api/compare' */
  prefix: string
  handle(request: ApiRequest, context: ServerContext): Promise<ApiResponse>
  /** called once when the server starts (prune caches, delete expired logs) */
  start?(context: ServerContext): Promise<void>
}

/** Throw this from a route to answer with a status and a message. */
export class ApiFailure extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiFailure'
    this.status = status
  }
}
