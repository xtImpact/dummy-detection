import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FailureLimiter, clientAddress, configFromEnv, createAppServer, passwordOk, staticPath } from './serve'

const basic = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`

describe('configFromEnv', () => {
  it('defaults to this computer only, port 8080, data under the working folder', () => {
    expect(configFromEnv({}, '/app')).toEqual({
      host: '127.0.0.1',
      port: 8080,
      root: '/app',
      dataDir: join('/app', 'data'),
      distDir: join('/app', 'dist'),
      password: null,
      trustProxy: false,
    })
  })

  it('reads the settings', () => {
    const config = configFromEnv({ HOST: '0.0.0.0', PORT: '9000', DATA_DIR: '/data', SITE_PASSWORD: ' secret ', TRUST_PROXY: '1' }, '/app')
    expect(config).toMatchObject({ host: '0.0.0.0', port: 9000, dataDir: '/data', password: 'secret', trustProxy: true })
  })

  it('refuses to listen beyond this computer without a password', () => {
    expect(() => configFromEnv({ HOST: '0.0.0.0' }, '/app')).toThrow(/SITE_PASSWORD/)
    expect(() => configFromEnv({ HOST: '0.0.0.0', ALLOW_OPEN: '1' }, '/app')).not.toThrow()
    expect(() => configFromEnv({ HOST: 'localhost' }, '/app')).not.toThrow()
  })

  it('rejects a bad port', () => {
    expect(() => configFromEnv({ PORT: 'abc' }, '/app')).toThrow(/PORT/)
  })
})

describe('passwordOk', () => {
  it('accepts any user name with the right password', () => {
    expect(passwordOk(basic('guild', 'hunter2'), 'hunter2')).toBe(true)
    expect(passwordOk(basic('', 'hunter2'), 'hunter2')).toBe(true)
    expect(passwordOk(basic('x', 'pass:with:colons'), 'pass:with:colons')).toBe(true)
  })

  it('rejects a wrong or missing password and other schemes', () => {
    expect(passwordOk(basic('guild', 'hunter3'), 'hunter2')).toBe(false)
    expect(passwordOk(undefined, 'hunter2')).toBe(false)
    expect(passwordOk('Bearer hunter2', 'hunter2')).toBe(false)
    expect(passwordOk('Basic !!!', 'hunter2')).toBe(false)
  })
})

describe('staticPath', () => {
  const dist = resolve('/dist')
  const inside = (file: string | null) => file === null || file.startsWith(dist + sep)

  it('maps addresses into the build folder, index.html for the root', () => {
    expect(staticPath('/dist', '/')).toBe(join(dist, 'index.html'))
    expect(staticPath('/dist', '/assets/app-1.js?v=2')).toBe(join(dist, 'assets', 'app-1.js'))
  })

  it('never leaves the build folder', () => {
    for (const url of ['/../.env', '/%2e%2e/.env', '/assets/%2e%2e/%2e%2e/secret']) expect(inside(staticPath('/dist', url))).toBe(true)
    expect(staticPath('/dist', '/assets/..%2f..%2fsecret')).toBeNull()
    expect(inside(staticPath('/dist', '/..%5c..%5csecret'))).toBe(true)
    expect(staticPath('/dist', '/%zz')).toBeNull()
  })
})

describe('FailureLimiter', () => {
  it('blocks an address after too many wrong passwords, for a while', () => {
    let now = 0
    const limiter = new FailureLimiter(3, 60_000, () => now)
    for (let i = 0; i < 3; i++) limiter.fail('a')
    expect(limiter.blocked('a')).toBe(true)
    expect(limiter.blocked('b')).toBe(false)
    now = 60_001
    expect(limiter.blocked('a')).toBe(false)
  })
})

describe('clientAddress', () => {
  it('uses the last forwarded address only behind a trusted proxy', () => {
    expect(clientAddress('10.0.0.2', '1.1.1.1, 2.2.2.2', true)).toBe('2.2.2.2')
    expect(clientAddress('10.0.0.2', '1.1.1.1', false)).toBe('10.0.0.2')
    expect(clientAddress('10.0.0.2', undefined, true)).toBe('10.0.0.2')
  })
})

describe('createAppServer', () => {
  let root: string
  let base: string
  let close: () => Promise<void>
  const seen: { host: string; trusted?: boolean; method: string }[] = []

  async function start(password: string | null) {
    root = await mkdtemp(join(tmpdir(), 'dd-serve-'))
    await mkdir(join(root, 'dist', 'assets'), { recursive: true })
    await writeFile(join(root, 'dist', 'index.html'), '<!doctype html><title>app</title>')
    await writeFile(join(root, 'dist', 'assets', 'app.js'), 'console.log(1)')
    seen.length = 0
    const server = createAppServer(
      { host: '127.0.0.1', port: 0, root, dataDir: join(root, 'data'), distDir: join(root, 'dist'), password, trustProxy: false },
      async (request) => {
        seen.push({ host: request.host, trusted: request.trusted, method: request.method })
        return { status: 200, body: { ok: true, body: request.body ?? null } }
      },
    )
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    close = () => new Promise((resolve) => server.close(() => resolve()))
  }

  afterEach(async () => {
    await close?.()
    await rm(root, { recursive: true, force: true })
  })

  describe('with a password', () => {
    beforeEach(() => start('hunter2'))

    it('asks for the password on every address except the health check', async () => {
      const page = await fetch(`${base}/`)
      expect(page.status).toBe(401)
      expect(page.headers.get('www-authenticate')).toMatch(/^Basic realm=/)
      expect((await fetch(`${base}/api/logs`)).status).toBe(401)
      expect((await fetch(`${base}/healthz`)).status).toBe(200)
      expect(seen).toHaveLength(0)
    })

    it('serves the app and the API with it, and trusts changes', async () => {
      const auth = { authorization: basic('me', 'hunter2') }
      const page = await fetch(`${base}/`, { headers: auth })
      expect(page.status).toBe(200)
      expect(page.headers.get('content-type')).toMatch(/text\/html/)
      expect(page.headers.get('cache-control')).toBe('no-cache')
      const script = await fetch(`${base}/assets/app.js`, { headers: auth })
      expect(script.headers.get('content-type')).toMatch(/javascript/)
      expect(script.headers.get('cache-control')).toMatch(/immutable/)
      expect((await fetch(`${base}/assets/missing.js`, { headers: auth })).status).toBe(404)
      const api = await fetch(`${base}/api/logs/x`, { method: 'PATCH', headers: auth, body: '{"pinned":true}' })
      expect(await api.json()).toEqual({ ok: true, body: '{"pinned":true}' })
      expect(seen.at(-1)).toMatchObject({ method: 'PATCH', trusted: true })
    })

    it('blocks after repeated wrong passwords', async () => {
      const wrong = { authorization: basic('me', 'nope') }
      for (let i = 0; i < 10; i++) expect((await fetch(`${base}/`, { headers: wrong })).status).toBe(401)
      expect((await fetch(`${base}/`, { headers: { authorization: basic('me', 'hunter2') } })).status).toBe(429)
    })
  })

  describe('without a password (this computer only)', () => {
    beforeEach(() => start(null))

    it('serves without asking and leaves the change check to the API', async () => {
      expect((await fetch(`${base}/`)).status).toBe(200)
      await fetch(`${base}/api/logs/x`, { method: 'DELETE' })
      expect(seen.at(-1)).toMatchObject({ method: 'DELETE', trusted: false })
    })
  })
})
