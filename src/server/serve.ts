/**
 * The hosting server (docs/hosting.md): serves the built app from `dist/` and the API under
 * `/api`, behind one shared site password. The dev server (vite.config.ts) stays the way to run
 * it on your own computer; this one is for `npm start` and the Docker image.
 */
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import type { IncomingApiRequest } from './handle'
import { readBody } from './http'
import type { ApiResponse } from './module'

export interface ServeConfig {
  host: string
  port: number
  /** where `.env` is looked for */
  root: string
  dataDir: string
  /** the built app (`npm run build`) */
  distDir: string
  /** the shared site password; null = no login (only allowed on this computer) */
  password: string | null
  /** behind a reverse proxy (Caddy): the client address is the last X-Forwarded-For entry */
  trustProxy: boolean
}

export type ApiHandler = (request: IncomingApiRequest) => Promise<ApiResponse>

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** Settings from environment variables; throws with a readable message when they do not fit. */
export function configFromEnv(env: Record<string, string | undefined>, cwd: string): ServeConfig {
  const host = env.HOST?.trim() || '127.0.0.1'
  const portText = env.PORT?.trim() || '8080'
  const port = Number(portText)
  if (!/^\d+$/.test(portText) || port < 1 || port > 65_535) throw new Error(`PORT must be a number from 1 to 65535, not "${portText}"`)
  const password = env.SITE_PASSWORD?.trim() || null
  if (!LOOPBACK.has(host) && password === null && env.ALLOW_OPEN !== '1') {
    throw new Error(
      `HOST=${host} makes the site reachable from other computers: set SITE_PASSWORD (or ALLOW_OPEN=1 to run it without a password on purpose).`,
    )
  }
  return {
    host,
    port,
    root: cwd,
    dataDir: env.DATA_DIR?.trim() || join(cwd, 'data'),
    distDir: env.DIST_DIR?.trim() || join(cwd, 'dist'),
    password,
    trustProxy: env.TRUST_PROXY === '1',
  }
}

const digest = (text: string) => createHash('sha256').update(text, 'utf8').digest()

/** HTTP Basic credentials with the site password; the user name does not matter. */
export function passwordOk(header: string | undefined, password: string): boolean {
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header ?? '')
  if (!match) return false
  const decoded = Buffer.from(match[1], 'base64').toString('utf8')
  const colon = decoded.indexOf(':')
  if (colon === -1) return false
  return timingSafeEqual(digest(decoded.slice(colon + 1)), digest(password))
}

/** Counts wrong passwords per client address and blocks one that keeps guessing. */
export class FailureLimiter {
  private readonly failures = new Map<string, { count: number; since: number }>()

  constructor(
    private readonly max = 10,
    private readonly windowMs = 15 * 60_000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  blocked(address: string): boolean {
    const entry = this.failures.get(address)
    if (!entry) return false
    if (this.now() - entry.since > this.windowMs) {
      this.failures.delete(address)
      return false
    }
    return entry.count >= this.max
  }

  fail(address: string): void {
    const time = this.now()
    const entry = this.failures.get(address)
    if (!entry || time - entry.since > this.windowMs) {
      if (this.failures.size > 10_000) this.failures.clear()
      this.failures.set(address, { count: 1, since: time })
    } else entry.count++
  }
}

/** The client's address; behind a trusted proxy the one the proxy added last. */
export function clientAddress(remote: string | undefined, forwardedFor: string | undefined, trustProxy: boolean): string {
  if (trustProxy && forwardedFor) {
    const last = forwardedFor.split(',').map((part) => part.trim()).filter(Boolean).at(-1)
    if (last) return last
  }
  return remote ?? 'unknown'
}

/** The file for an address inside the build folder, or null when it would leave it. */
export function staticPath(distDir: string, url: string): string | null {
  let path: string
  try {
    path = decodeURIComponent(new URL(url, 'http://local.invalid').pathname)
  } catch {
    return null
  }
  if (path.includes('\0')) return null
  const base = resolve(distDir)
  const file = resolve(base, `.${path.endsWith('/') ? `${path}index.html` : path}`)
  return file === base || file.startsWith(base + sep) ? file : null
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}) {
  response.writeHead(status, {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...extra,
  })
  response.end(body)
}

async function serveStatic(config: ServeConfig, request: IncomingMessage, response: ServerResponse) {
  const file = staticPath(config.distDir, request.url ?? '/')
  if (!file) return send(response, 400, 'text/plain; charset=utf-8', 'bad address')
  try {
    const body = await readFile(file)
    const immutable = file.includes(`${sep}assets${sep}`)
    send(response, 200, TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', request.method === 'HEAD' ? '' : body, {
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
  } catch {
    send(response, 404, 'text/plain; charset=utf-8', 'not found')
  }
}

async function serveApi(config: ServeConfig, handler: ApiHandler, request: IncomingMessage, response: ServerResponse) {
  let status = 500
  let body: unknown
  try {
    const method = (request.method ?? 'GET').toUpperCase()
    const text = method === 'GET' || method === 'HEAD' ? undefined : await readBody(request)
    const result = await handler({
      method,
      url: request.url ?? '/',
      host: request.headers.host ?? '',
      body: text,
      trusted: config.password !== null,
    })
    status = result.status
    body = result.body
  } catch (error) {
    body = { error: error instanceof Error ? error.message : String(error) }
  }
  send(response, status, 'application/json; charset=utf-8', JSON.stringify(body ?? null), { 'Cache-Control': 'no-store' })
}

/** The HTTP server (not yet listening). */
export function createAppServer(config: ServeConfig, handler: ApiHandler, limiter = new FailureLimiter()): Server {
  return createServer((request, response) => {
    const url = request.url ?? '/'
    if (url === '/healthz') return send(response, 200, 'text/plain; charset=utf-8', 'ok', { 'Cache-Control': 'no-store' })

    if (config.password !== null) {
      const address = clientAddress(request.socket.remoteAddress, request.headers['x-forwarded-for'] as string | undefined, config.trustProxy)
      if (limiter.blocked(address)) {
        return send(response, 429, 'text/plain; charset=utf-8', 'Too many wrong passwords. Try again in a few minutes.', { 'Retry-After': '900' })
      }
      const header = request.headers.authorization
      if (!passwordOk(header, config.password)) {
        if (header) limiter.fail(address)
        return send(response, 401, 'text/plain; charset=utf-8', 'The site password is needed.', {
          'WWW-Authenticate': 'Basic realm="Dummy Detector", charset="UTF-8"',
        })
      }
    }

    const work = /^\/api(\/|\?|$)/.test(url) ? serveApi(config, handler, request, response) : serveStatic(config, request, response)
    work.catch((error) => {
      console.error('request failed:', error)
      if (!response.headersSent) send(response, 500, 'text/plain; charset=utf-8', 'internal error')
      else response.end()
    })
  })
}
