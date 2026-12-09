/**
 * The lowest level of the Warcraft Logs client (spec wcl.md 1.1-1.3, rulings wcl 6): sign-in,
 * one shared token per client id, at most 4 requests in flight per process, 401 → new token
 * once, 429 → back-off 2, 5, 15 s, 5xx → one retry after 2 s. Never uses the answer store.
 */
import type { WclTransport } from '../contracts/wcl'

export const TOKEN_URL = 'https://www.warcraftlogs.com/oauth/token'
export const GRAPHQL_URL = 'https://www.warcraftlogs.com/api/v2/client'
/** A fixed, generic product name; never user data. */
export const USER_AGENT = 'DummyDetector/0.1 (local raid log dashboard)'

export const MAX_IN_FLIGHT = 4
/** A token counts as expired this long before WCL's expiry. */
export const TOKEN_MARGIN_MS = 60_000
export const RATE_LIMIT_BACKOFF_MS = [2_000, 5_000, 15_000]
export const SERVER_ERROR_RETRY_MS = 2_000

export interface Credentials {
  clientId: string
  clientSecret: string
}

export interface TransportOptions {
  credentials: Credentials
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

// ---------------------------------------------------------------- process-wide state

interface CachedToken {
  token: string
  /** epoch ms */
  expiresAt: number
}

interface SharedState {
  /** client id → token (spec wcl.md 1.1: a token belongs to the client id it was made for) */
  tokens: Map<string, CachedToken>
  /** client id → token request on its way */
  pendingTokens: Map<string, Promise<string>>
  inFlight: number
  waiting: (() => void)[]
}

/** Kept on globalThis so that Vite reloading this module does not drop the token or the slots. */
const STATE_KEY = Symbol.for('dummy-detector.wcl.transport')

function shared(): SharedState {
  const holder = globalThis as unknown as Record<symbol, SharedState | undefined>
  let state = holder[STATE_KEY]
  if (!state) {
    state = { tokens: new Map(), pendingTokens: new Map(), inFlight: 0, waiting: [] }
    holder[STATE_KEY] = state
  }
  return state
}

/** Tests: forget every token and free every slot. */
export function resetWclTransport(): void {
  const holder = globalThis as unknown as Record<symbol, SharedState | undefined>
  holder[STATE_KEY] = undefined
}

async function withSlot<T>(work: () => Promise<T>): Promise<T> {
  const state = shared()
  while (state.inFlight >= MAX_IN_FLIGHT) {
    await new Promise<void>((resolve) => state.waiting.push(resolve))
  }
  state.inFlight++
  try {
    return await work()
  } finally {
    state.inFlight--
    state.waiting.shift()?.()
  }
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// ---------------------------------------------------------------- token

async function requestToken(credentials: Credentials, doFetch: typeof fetch): Promise<CachedToken> {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: credentials.clientId,
    client_secret: credentials.clientSecret,
  })
  const response = await doFetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: body.toString(),
  })
  if (!response.ok) throw new Error(`Warcraft Logs sign-in failed (HTTP ${response.status})`)
  const answer = (await response.json().catch(() => null)) as { access_token?: unknown; expires_in?: unknown } | null
  if (!answer || typeof answer.access_token !== 'string' || answer.access_token === '') {
    throw new Error('Warcraft Logs sign-in gave no access token')
  }
  const seconds = typeof answer.expires_in === 'number' && Number.isFinite(answer.expires_in) ? answer.expires_in : 3600
  return { token: answer.access_token, expiresAt: Date.now() + seconds * 1000 }
}

async function tokenFor(credentials: Credentials, doFetch: typeof fetch, renew: boolean): Promise<string> {
  const state = shared()
  const id = credentials.clientId
  if (!renew) {
    const cached = state.tokens.get(id)
    if (cached && Date.now() < cached.expiresAt - TOKEN_MARGIN_MS) return cached.token
  }
  const pending = state.pendingTokens.get(id)
  if (pending) return pending
  const asked = requestToken(credentials, doFetch)
    .then((fresh) => {
      state.tokens.set(id, fresh)
      return fresh.token
    })
    .finally(() => state.pendingTokens.delete(id))
  state.pendingTokens.set(id, asked)
  return asked
}

// ---------------------------------------------------------------- queries

interface GraphqlAnswer {
  data?: unknown
  errors?: { message?: string }[]
}

export function createTransport(options: TransportOptions): WclTransport {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init))
  const sleep = options.sleep ?? realSleep
  const { credentials } = options

  async function graphql<T>(query: string): Promise<T> {
    let renewed = false
    let rateLimited = 0
    let serverErrors = 0
    for (;;) {
      const token = await tokenFor(credentials, doFetch, false)
      const { status, text } = await withSlot(async () => {
        const response = await doFetch(GRAPHQL_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
            'User-Agent': USER_AGENT,
          },
          body: JSON.stringify({ query }),
        })
        return { status: response.status, text: await response.text() }
      })

      if (status === 401 && !renewed) {
        renewed = true
        await tokenFor(credentials, doFetch, true)
        continue
      }
      if (status === 429) {
        if (rateLimited < RATE_LIMIT_BACKOFF_MS.length) {
          await sleep(RATE_LIMIT_BACKOFF_MS[rateLimited++])
          continue
        }
        throw new Error('Warcraft Logs refused the request: the hourly API limit was reached (HTTP 429)')
      }
      if (status >= 500 && serverErrors < 1) {
        serverErrors++
        await sleep(SERVER_ERROR_RETRY_MS)
        continue
      }
      if (status < 200 || status >= 300) throw new Error(`Warcraft Logs answered HTTP ${status}`)

      let answer: GraphqlAnswer
      try {
        answer = JSON.parse(text) as GraphqlAnswer
      } catch {
        throw new Error('Warcraft Logs sent an answer that is not JSON')
      }
      if (Array.isArray(answer.errors) && answer.errors.length > 0) {
        const messages = answer.errors.map((error) => error?.message ?? 'unknown error').join('; ')
        throw new Error(`Warcraft Logs reported an error: ${messages}`)
      }
      if (answer.data === undefined || answer.data === null) throw new Error('Warcraft Logs sent an answer without data')
      return answer.data as T
    }
  }

  return { graphql }
}
