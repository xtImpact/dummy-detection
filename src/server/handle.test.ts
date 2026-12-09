import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetWclTransport } from '../wcl/transport'
import { parseEnv, readWclCredentials } from './env'
import { createHandler, hostName } from './handle'
import { createLogRoutes, newLogRouteState } from './logs/routes'
import { ApiFailure, type ApiRequest, type RouteModule } from './module'

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dd-handle-'))
  resetWclTransport()
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const local = 'localhost:5190'

function echo(prefix: string, seen: ApiRequest[] = []): RouteModule {
  return {
    prefix,
    async handle(request) {
      seen.push(request)
      return { status: 200, body: { segments: request.segments, body: request.body ?? null } }
    },
  }
}

describe('handle', () => {
  it('dispatches by prefix with decoded segments, query and the PATCH body', async () => {
    const seen: ApiRequest[] = []
    const handle = createHandler({ root, modules: [echo('/api/logs', seen), echo('/api/compare')] })
    const answer = await handle({ method: 'patch', url: '/api/logs/Ab%20cd/x?pin=1', host: local, body: '{"pinned":true}' })
    expect(answer).toEqual({ status: 200, body: { segments: ['Ab cd', 'x'], body: { pinned: true } } })
    expect(seen[0].method).toBe('PATCH')
    expect(seen[0].path).toBe('/api/logs/Ab%20cd/x')
    expect(seen[0].query.get('pin')).toBe('1')
    const get = await handle({ method: 'GET', url: '/api/logs', host: local, body: '{"ignored":1}' })
    expect(get.body).toEqual({ segments: [], body: null })
  })

  it('404 for an unknown prefix', async () => {
    const handle = createHandler({ root, modules: [echo('/api/logs')] })
    expect((await handle({ method: 'GET', url: '/api/nothing', host: local })).status).toBe(404)
    expect((await handle({ method: 'GET', url: '/api/logsx', host: local })).status).toBe(404)
  })

  it('403 for changing requests from a non-local host', async () => {
    const handle = createHandler({ root, modules: [echo('/api/logs')] })
    for (const method of ['PATCH', 'DELETE']) {
      const answer = await handle({ method, url: '/api/logs/AbCdEfGhIjKl', host: 'evil.example:5190' })
      expect(answer.status).toBe(403)
      expect(answer.body).toHaveProperty('error')
    }
    for (const host of ['localhost:5190', '127.0.0.1:5190', '[::1]:5190', 'LOCALHOST']) {
      expect((await handle({ method: 'DELETE', url: '/api/logs/AbCdEfGhIjKl', host })).status).toBe(200)
    }
    expect((await handle({ method: 'GET', url: '/api/logs', host: 'evil.example' })).status).toBe(200)
  })

  it('accepts changes from any host when the server vouches for the request (hosted, password checked)', async () => {
    const handle = createHandler({ root, modules: [echo('/api/logs')] })
    expect((await handle({ method: 'DELETE', url: '/api/logs/AbCdEfGhIjKl', host: 'dd.example.com', trusted: true })).status).toBe(200)
    expect((await handle({ method: 'DELETE', url: '/api/logs/AbCdEfGhIjKl', host: 'dd.example.com', trusted: false })).status).toBe(403)
  })

  it('ApiFailure keeps its status; any other error is 502; bad JSON is 400', async () => {
    const throwing: RouteModule = {
      prefix: '/api/x',
      async handle(request) {
        if (request.segments[0] === 'teapot') throw new ApiFailure(418, 'short and stout')
        throw new Error('Warcraft Logs answered HTTP 500')
      },
    }
    const handle = createHandler({ root, modules: [throwing] })
    expect(await handle({ method: 'GET', url: '/api/x/teapot', host: local })).toEqual({ status: 418, body: { error: 'short and stout' } })
    expect(await handle({ method: 'GET', url: '/api/x/y', host: local })).toEqual({
      status: 502,
      body: { error: 'Warcraft Logs answered HTTP 500' },
    })
    expect((await handle({ method: 'PATCH', url: '/api/x/y', host: local, body: '{nope' })).status).toBe(400)
  })

  it('calls every module start once', async () => {
    let starts = 0
    const module: RouteModule = { ...echo('/api/logs'), start: async () => void starts++ }
    const handle = createHandler({ root, modules: [module] })
    await Promise.all([handle({ method: 'GET', url: '/api/logs', host: local }), handle({ method: 'GET', url: '/api/logs', host: local })])
    await handle({ method: 'GET', url: '/api/logs', host: local })
    expect(starts).toBe(1)
  })

  it('400 bad code, 405, 503 without keys through the real log routes', async () => {
    const handle = createHandler({ root, modules: [createLogRoutes({}, newLogRouteState())] })
    expect((await handle({ method: 'GET', url: '/api/logs/bad!code', host: local })).status).toBe(400)
    expect((await handle({ method: 'POST', url: '/api/logs', host: local })).status).toBe(405)
    const noKeys = await handle({ method: 'GET', url: '/api/logs/AbCdEfGhIjKl/status', host: local })
    expect(noKeys.status).toBe(503)
    expect((noKeys.body as { error: string }).error).toMatch(/WCL_CLIENT_ID.*WCL_CLIENT_SECRET/)
    await writeFile(join(root, '.env'), 'WCL_CLIENT_ID=abc\nWCL_CLIENT_SECRET=   \n')
    expect((await handle({ method: 'GET', url: '/api/logs/AbCdEfGhIjKl/status', host: local })).status).toBe(503)
    expect(await handle({ method: 'GET', url: '/api/logs', host: local })).toEqual({ status: 200, body: { logs: [] } })
  })

  it('reads .env on every call and signs in with the trimmed keys', async () => {
    const bodies: string[] = []
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      if (String(url).includes('oauth')) {
        bodies.push(String(init?.body))
        return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }))
      }
      return new Response(JSON.stringify({ data: { reportData: { report: { title: 'T', startTime: 0, endTime: 0, fights: [] } } } }))
    }) as unknown as typeof fetch
    const handle = createHandler({ root, fetch: fakeFetch, modules: [createLogRoutes({}, newLogRouteState())] })
    await writeFile(join(root, '.env'), '# keys\nWCL_CLIENT_ID =  first  \nWCL_CLIENT_SECRET="s1"\n')
    expect((await handle({ method: 'GET', url: '/api/logs/AbCdEfGhIjKl/status', host: local })).status).toBe(200)
    await writeFile(join(root, '.env'), 'WCL_CLIENT_ID=second\r\nWCL_CLIENT_SECRET=s2\r\n')
    const status = await handle({ method: 'GET', url: '/api/logs/AbCdEfGhIjKl/status', host: local })
    expect(status.body).toMatchObject({ code: 'AbCdEfGhIjKl', pulls: 0, minutesSince: 9999 })
    expect(bodies).toHaveLength(2)
    expect(bodies[0]).toContain('client_id=first&client_secret=s1')
    expect(bodies[1]).toContain('client_id=second')
    expect(JSON.stringify(status.body)).not.toContain('s2')
  })
})

describe('helpers', () => {
  it('host names without ports', () => {
    expect(hostName('localhost:5190')).toBe('localhost')
    expect(hostName('[::1]:5190')).toBe('[::1]')
    expect(hostName('127.0.0.1')).toBe('127.0.0.1')
  })

  it('parses .env lines', () => {
    expect(parseEnv('A=1\n  B = two words \nexport C="q"\n#D=x\nnoequals\n')).toEqual({ A: '1', B: 'two words', C: 'q' })
  })
})

describe('readWclCredentials', () => {
  it('takes the keys from .env, else from the environment (hosted)', async () => {
    expect(readWclCredentials(root, { WCL_CLIENT_ID: 'env-id', WCL_CLIENT_SECRET: 'env-secret' })).toEqual({ clientId: 'env-id', clientSecret: 'env-secret' })
    await writeFile(join(root, '.env'), 'WCL_CLIENT_ID=file-id\nWCL_CLIENT_SECRET=file-secret\n')
    expect(readWclCredentials(root, { WCL_CLIENT_ID: 'env-id', WCL_CLIENT_SECRET: 'env-secret' })).toEqual({ clientId: 'file-id', clientSecret: 'file-secret' })
  })

  it('503 when neither has them', () => {
    expect(() => readWclCredentials(root, {})).toThrow(/WCL_CLIENT_ID/)
  })
})
