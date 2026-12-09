import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createTransport,
  GRAPHQL_URL,
  MAX_IN_FLIGHT,
  resetWclTransport,
  TOKEN_MARGIN_MS,
  TOKEN_URL,
} from './transport'

interface Call {
  url: string
  init: RequestInit
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

/** A fake WCL: tokens numbered t1, t2, …; GraphQL answered by `graphql`. */
function fakeWcl(graphql: (call: Call, n: number) => Response | Promise<Response> = () => json({ data: { ok: true } })) {
  const calls: Call[] = []
  let tokens = 0
  let queries = 0
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} }
    calls.push(call)
    if (call.url === TOKEN_URL) return json({ access_token: `t${++tokens}`, expires_in: 3600 })
    if (call.url === GRAPHQL_URL) return graphql(call, ++queries)
    throw new Error(`unexpected url ${call.url}`)
  }) as typeof fetch
  const tokenCalls = () => calls.filter((c) => c.url === TOKEN_URL)
  const queryCalls = () => calls.filter((c) => c.url === GRAPHQL_URL)
  const bearer = (call: Call) => (call.init.headers as Record<string, string>).Authorization
  return { fetchFn, calls, tokenCalls, queryCalls, bearer }
}

const credentials = { clientId: 'id-1', clientSecret: 'secret-1' }

beforeEach(() => resetWclTransport())
afterEach(() => vi.restoreAllMocks())

describe('token', () => {
  it('signs in with a form body and reuses the token for the process', async () => {
    const wcl = fakeWcl()
    const a = createTransport({ credentials, fetch: wcl.fetchFn })
    const b = createTransport({ credentials, fetch: wcl.fetchFn })
    await a.graphql('{ a }')
    await b.graphql('{ b }')
    expect(wcl.tokenCalls()).toHaveLength(1)
    const body = String(wcl.tokenCalls()[0].init.body)
    expect(body).toContain('grant_type=client_credentials')
    expect(body).toContain('client_id=id-1')
    expect(wcl.queryCalls().map(wcl.bearer)).toEqual(['Bearer t1', 'Bearer t1'])
    const agent = (wcl.queryCalls()[0].init.headers as Record<string, string>)['User-Agent']
    expect(agent).toMatch(/DummyDetector/)
  })

  it('asks for a new token 60 s before the expiry', async () => {
    const wcl = fakeWcl()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const transport = createTransport({ credentials, fetch: wcl.fetchFn })
    await transport.graphql('{ a }')
    clock.mockReturnValue(1_000_000 + 3600_000 - TOKEN_MARGIN_MS - 1)
    await transport.graphql('{ a }')
    expect(wcl.tokenCalls()).toHaveLength(1)
    clock.mockReturnValue(1_000_000 + 3600_000 - TOKEN_MARGIN_MS)
    await transport.graphql('{ a }')
    expect(wcl.tokenCalls()).toHaveLength(2)
    expect(wcl.bearer(wcl.queryCalls()[2])).toBe('Bearer t2')
  })

  it('gets a new token when the client id changes', async () => {
    const wcl = fakeWcl()
    await createTransport({ credentials, fetch: wcl.fetchFn }).graphql('{ a }')
    await createTransport({ credentials: { clientId: 'id-2', clientSecret: 'x' }, fetch: wcl.fetchFn }).graphql('{ a }')
    expect(wcl.tokenCalls()).toHaveLength(2)
    expect(String(wcl.tokenCalls()[1].init.body)).toContain('client_id=id-2')
  })

  it('names the status when sign-in fails', async () => {
    const fetchFn = (async () => new Response('no', { status: 400 })) as unknown as typeof fetch
    await expect(createTransport({ credentials, fetch: fetchFn }).graphql('{ a }')).rejects.toThrow(/HTTP 400/)
  })
})

describe('retries', () => {
  it('401 → one new token and one more try', async () => {
    const wcl = fakeWcl((_call, n) => (n === 1 ? json({}, 401) : json({ data: { n } })))
    const answer = await createTransport({ credentials, fetch: wcl.fetchFn }).graphql<{ n: number }>('{ a }')
    expect(answer.n).toBe(2)
    expect(wcl.tokenCalls()).toHaveLength(2)
    expect(wcl.queryCalls().map(wcl.bearer)).toEqual(['Bearer t1', 'Bearer t2'])
  })

  it('a second 401 is an error', async () => {
    const wcl = fakeWcl(() => json({}, 401))
    await expect(createTransport({ credentials, fetch: wcl.fetchFn }).graphql('{ a }')).rejects.toThrow(/HTTP 401/)
    expect(wcl.queryCalls()).toHaveLength(2)
  })

  it('429 → waits 2, 5 and 15 s, then gives up', async () => {
    const waits: number[] = []
    const wcl = fakeWcl(() => json({}, 429))
    const transport = createTransport({ credentials, fetch: wcl.fetchFn, sleep: async (ms) => void waits.push(ms) })
    await expect(transport.graphql('{ a }')).rejects.toThrow(/hourly/)
    expect(waits).toEqual([2000, 5000, 15000])
    expect(wcl.queryCalls()).toHaveLength(4)
  })

  it('429 then success', async () => {
    const waits: number[] = []
    const wcl = fakeWcl((_c, n) => (n < 3 ? json({}, 429) : json({ data: { n } })))
    const transport = createTransport({ credentials, fetch: wcl.fetchFn, sleep: async (ms) => void waits.push(ms) })
    expect(await transport.graphql<{ n: number }>('{ a }')).toEqual({ n: 3 })
    expect(waits).toEqual([2000, 5000])
  })

  it('5xx → one retry after 2 s', async () => {
    const waits: number[] = []
    const wcl = fakeWcl(() => json({}, 503))
    const transport = createTransport({ credentials, fetch: wcl.fetchFn, sleep: async (ms) => void waits.push(ms) })
    await expect(transport.graphql('{ a }')).rejects.toThrow(/HTTP 503/)
    expect(waits).toEqual([2000])
  })

  it('GraphQL errors and missing data are errors', async () => {
    const errors = fakeWcl(() => json({ errors: [{ message: 'too complex' }] }))
    await expect(createTransport({ credentials, fetch: errors.fetchFn }).graphql('{ a }')).rejects.toThrow(/too complex/)
    resetWclTransport()
    const empty = fakeWcl(() => json({}))
    await expect(createTransport({ credentials, fetch: empty.fetchFn }).graphql('{ a }')).rejects.toThrow(/without data/)
  })
})

describe('concurrency', () => {
  it('never has more than 4 queries in flight', async () => {
    let inFlight = 0
    let most = 0
    const wcl = fakeWcl(async () => {
      inFlight++
      most = Math.max(most, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 5))
      inFlight--
      return json({ data: { ok: 1 } })
    })
    const a = createTransport({ credentials, fetch: wcl.fetchFn })
    const b = createTransport({ credentials: { clientId: 'other', clientSecret: 's' }, fetch: wcl.fetchFn })
    await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).graphql(`{ q${i} }`)))
    expect(most).toBe(MAX_IN_FLIGHT)
    expect(wcl.queryCalls()).toHaveLength(20)
  })
})
