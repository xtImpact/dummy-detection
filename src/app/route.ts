/**
 * The route: everything after `#` (architecture 8.1). Pure functions, no React, no window.
 *
 *   #/                                          home
 *   #/<log>/<boss>/overview/<panel>             pulls | egg-damage | heart | defensives | healers
 *   #/<log>/<boss>/mechanics/<phase>/<panel>
 *   #/<log>/<boss>/compare/<view>
 *   …?pulls=3,7&deaths=any&wipe=off&phase=p2    (the query sits inside the hash)
 *
 * `<log>` is a report code, `all` or (dev only) `fixture`.
 * Parsing is in two steps: `parseHash` splits the text, `resolveRoute` checks every part
 * against the places that exist and falls back to the nearest valid one.
 */
import { REPORT_CODE_PATTERN } from '../contracts/api'
import { DEFAULT_MAX_DEATHS, DEFAULT_MAX_LIMIT, DEFAULT_SCOPE, MAX_DEATHS_LIMIT, MAX_LIMIT_LIMIT, type Scope } from '../contracts/scope'

export const ALL_NIGHTS = 'all'
export const FIXTURE_LOG = 'fixture'

export type Category = 'overview' | 'mechanics' | 'compare'
export const CATEGORIES: readonly Category[] = ['overview', 'mechanics', 'compare']

export type View =
  | { category: 'overview'; panel: string }
  | { category: 'mechanics'; phase: string; panel: string }
  | { category: 'compare'; view: string }

export type Route = { kind: 'home' } | { kind: 'log'; log: string; boss: string; view: View; scope: Scope }

export type LogRoute = Extract<Route, { kind: 'log' }>

/** The hash split into its parts; nothing checked yet. */
export interface RawRoute {
  parts: string[]
  query: Record<string, string>
}

/** What exists for one boss: the valid route parts. Empty lists are allowed (panels still to come). */
export interface Places {
  overview: readonly string[]
  mechanics: readonly { phase: string; panels: readonly string[] }[]
  compare: readonly string[]
  /** every phase key of the boss, for the `phase` filter */
  phases: readonly string[]
}

/** The last place of each category, for the session. */
export interface RouteMemory {
  overview?: string
  mechanics?: string
  /** phase → last panel */
  mechanicsPanel: Record<string, string>
  compare?: string
}

export function emptyMemory(): RouteMemory {
  return { mechanicsPanel: {} }
}

// ---------------------------------------------------------------- parse and format

export function parseHash(hash: string): RawRoute {
  let text = hash.startsWith('#') ? hash.slice(1) : hash
  let queryText = ''
  const q = text.indexOf('?')
  if (q >= 0) {
    queryText = text.slice(q + 1)
    text = text.slice(0, q)
  }
  const parts = text
    .split('/')
    .map((part) => safeDecode(part).trim())
    .filter((part) => part !== '')
  const query: Record<string, string> = {}
  for (const pair of queryText.split('&')) {
    if (!pair) continue
    const eq = pair.indexOf('=')
    const name = safeDecode(eq >= 0 ? pair.slice(0, eq) : pair)
    const value = safeDecode(eq >= 0 ? pair.slice(eq + 1) : '')
    if (name) query[name] = value
  }
  return { parts, query }
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '))
  } catch {
    return text
  }
}

export function formatRoute(route: Route): string {
  if (route.kind === 'home') return '#/'
  const parts = [route.log, route.boss, route.view.category]
  if (route.view.category === 'overview') parts.push(route.view.panel)
  else if (route.view.category === 'mechanics') parts.push(route.view.phase, route.view.panel)
  else parts.push(route.view.view)
  const path = parts.filter((part) => part !== '').map(encodeURIComponent).join('/')
  const query = scopeToQuery(route.scope)
  return `#/${path}${query ? `?${query}` : ''}`
}

// ---------------------------------------------------------------- scope ⇄ query

/** The query part for a scope; defaults are left out. */
export function scopeToQuery(scope: Scope): string {
  const parts: string[] = []
  if (scope.pulls !== null && scope.pulls.length > 0) parts.push(`pulls=${normalisePulls(scope.pulls).join(',')}`)
  if (scope.maxDeaths === null) parts.push('deaths=any')
  else if (scope.maxDeaths !== DEFAULT_MAX_DEATHS) parts.push(`deaths=${scope.maxDeaths}`)
  if (scope.maxLimit === null) parts.push('limit=any')
  else if (scope.maxLimit !== DEFAULT_MAX_LIMIT) parts.push(`limit=${scope.maxLimit}`)
  if (!scope.stopAtCalledWipe) parts.push('wipe=off')
  if (scope.phase !== null) parts.push(`phase=${encodeURIComponent(scope.phase)}`)
  return parts.join('&')
}

/**
 * The scope of a query. `pulls` absent = all; `deaths` absent = 3, `any` = no limit; `limit`
 * (the boss's own, Ula'tek: hatched Vipers) absent = 2, `any` = no limit;
 * `wipe=off` keeps records after the called wipe; `phase` must be a known phase key.
 * Values that make no sense fall back to the default.
 */
export function scopeFromQuery(
  query: Record<string, string>,
  options: { allNights?: boolean; phases?: readonly string[] } = {},
): Scope {
  let pulls: number[] | null = null
  if (!options.allNights && query.pulls) {
    const list = normalisePulls(query.pulls.split(',').map((part) => Number(part.trim())))
    pulls = list.length > 0 ? list : null
  }
  let maxDeaths: number | null = DEFAULT_MAX_DEATHS
  const deaths = query.deaths?.trim().toLowerCase()
  if (deaths === 'any') maxDeaths = null
  else if (deaths !== undefined && /^\d+$/.test(deaths)) maxDeaths = Math.min(MAX_DEATHS_LIMIT, Number(deaths))
  let maxLimit: number | null = DEFAULT_MAX_LIMIT
  const limit = query.limit?.trim().toLowerCase()
  if (limit === 'any') maxLimit = null
  else if (limit !== undefined && /^\d+$/.test(limit)) maxLimit = Math.min(MAX_LIMIT_LIMIT, Number(limit))
  const phase = query.phase && (options.phases ?? []).includes(query.phase) ? query.phase : null
  return {
    ...DEFAULT_SCOPE,
    pulls,
    maxDeaths,
    maxLimit,
    stopAtCalledWipe: query.wipe?.toLowerCase() !== 'off',
    phase,
  }
}

/** Positive whole pull numbers, ascending, each once. */
export function normalisePulls(pulls: readonly number[]): number[] {
  return [...new Set(pulls.filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
}

// ---------------------------------------------------------------- resolve

export function isLogCode(log: string, options: { dev?: boolean } = {}): boolean {
  if (log === ALL_NIGHTS) return true
  if (log === FIXTURE_LOG) return options.dev === true
  return REPORT_CODE_PATTERN.test(log)
}

export interface ResolveOptions {
  /** the boss ids that exist; the first is used when the route names none or an unknown one */
  bosses: readonly string[]
  places: (boss: string) => Places
  memory?: RouteMemory
  dev?: boolean
}

/** A checked route. Unknown parts fall back to the nearest valid place. */
export function resolveRoute(raw: RawRoute, options: ResolveOptions): Route {
  const [log, bossPart, categoryPart, first, second] = raw.parts
  if (!log || !isLogCode(log, { dev: options.dev })) return { kind: 'home' }
  const boss = bossPart && options.bosses.includes(bossPart) ? bossPart : options.bosses[0] ?? bossPart ?? ''
  const places = options.places(boss)
  const memory = options.memory ?? emptyMemory()
  const scope = scopeFromQuery(raw.query, { allNights: log === ALL_NIGHTS, phases: places.phases })
  // a boss part that is not a boss: the rest cannot be trusted either
  const trusted = bossPart === boss
  const category = trusted && CATEGORIES.includes(categoryPart as Category) ? (categoryPart as Category) : 'overview'
  const view = resolveView(category, trusted && categoryPart === category ? [first, second] : [], places, memory)
  return { kind: 'log', log, boss, view, scope }
}

/** The view of a category from its route parts, else the remembered one, else the first. */
export function resolveView(
  category: Category,
  parts: readonly (string | undefined)[],
  places: Places,
  memory: RouteMemory = emptyMemory(),
): View {
  const [first, second] = parts
  if (category === 'overview') {
    const panel = pick(places.overview, first, memory.overview)
    return { category, panel }
  }
  if (category === 'compare') return { category, view: pick(places.compare, first, memory.compare) }
  const phases = places.mechanics.map((entry) => entry.phase)
  const phase = pick(phases, first, memory.mechanics)
  const panels = places.mechanics.find((entry) => entry.phase === phase)?.panels ?? []
  const panel = pick(panels, phase === first ? second : undefined, memory.mechanicsPanel[phase])
  return { category, phase, panel }
}

function pick(valid: readonly string[], wanted: string | undefined, remembered: string | undefined): string {
  if (wanted !== undefined && valid.includes(wanted)) return wanted
  if (remembered !== undefined && valid.includes(remembered)) return remembered
  return valid[0] ?? ''
}

/** Remember a view as the last place of its category. Returns a new memory. */
export function remember(memory: RouteMemory, view: View): RouteMemory {
  if (view.category === 'overview') return { ...memory, overview: view.panel }
  if (view.category === 'compare') return { ...memory, compare: view.view }
  return { ...memory, mechanics: view.phase, mechanicsPanel: { ...memory.mechanicsPanel, [view.phase]: view.panel } }
}

/** The route a log opens on: Overview / Pulls with the default scope. */
export function openLogRoute(log: string, boss: string): LogRoute {
  return { kind: 'log', log, boss, view: { category: 'overview', panel: 'pulls' }, scope: { ...DEFAULT_SCOPE } }
}
