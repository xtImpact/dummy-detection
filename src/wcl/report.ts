/**
 * Questions about one report (spec wcl.md 1.2, 2.1, 2.2): structured field requests, written as
 * aliased GraphQL fields (32 per request), answered from the answer store when it has them,
 * events paged to the end.
 */
import type {
  AskReport,
  TableAnswer,
  TableRequest,
  WclDataType,
  WclEvent,
  WclTransport,
  WindowEventsRequest,
} from '../contracts/wcl'
import { type Cond, filterText, fromEventFilter } from './filter'
import { requestKey } from './hash'
import { chunk } from './round'

/** WCL refuses queries with too many fields (spec wcl.md 2.1). */
export const MAX_FIELDS_PER_REQUEST = 32
export const EVENTS_PAGE_LIMIT = 10_000
/** Past this many pages of one stream a warning is logged (rulings wcl 1); paging goes on. */
export const PAGE_WARNING = 100

/** One `events(...)` question. Times are log time. Friendlies, as every question of the app. */
export interface EventsQuery {
  fightIds: number[]
  startTime: number
  endTime: number
  dataType: WclDataType
  includeResources?: boolean
  /** report actor ids (arguments `targetID` / `sourceID`) */
  targetActorId?: number
  sourceActorId?: number
  filter?: Cond
  /** default 10 000 */
  limit?: number
}

/** One field of `reportData.report`; one unit of the answer store. */
export type FieldRequest =
  /** title, start, end, master data and the boss's Mythic fights (spec wcl.md 3.1) */
  | { kind: 'report'; encounterId: number }
  /** one page: `startTime` is where the page starts */
  | { kind: 'events'; query: EventsQuery }
  | { kind: 'table'; table: TableRequest }
  | { kind: 'playerDetails'; fightIds: number[]; combatantInfo: boolean }

/** What the store keeps next to an answer, in readable form. */
export interface StoredRequest {
  code: string
  field: FieldRequest
}

/**
 * Where answers are kept between analyses. The key is a hash of the `StoredRequest`.
 * `get` gives undefined when it has no usable answer (or the run may not use stored answers).
 * Only successful answers are offered to `put`.
 */
export interface AnswerStore {
  get(key: string, request: StoredRequest): Promise<unknown | undefined>
  put(key: string, request: StoredRequest, answer: unknown): void | Promise<void>
}

export interface FieldOptions {
  /** aliased fields per request; default 32 */
  batch?: number
}

export interface ReportClient {
  code: string
  /** one answer per request, in request order; `null` when WCL gave none */
  fields(requests: FieldRequest[], options?: FieldOptions): Promise<unknown[]>
  /** one events question, paged to the end; events without `fight` dropped */
  events(query: EventsQuery, options?: FieldOptions): Promise<WclEvent[]>
  /** several events questions, paged side by side; answers in request order */
  eventsMany(queries: EventsQuery[], options?: FieldOptions): Promise<WclEvent[][]>
  ask: AskReport
}

// ---------------------------------------------------------------- GraphQL text

const REPORT_SELECTION = (encounterId: number) =>
  `title startTime endTime ` +
  `masterData { actors { id gameID name type subType petOwner } abilities { gameID name type } } ` +
  `fights(encounterID: ${encounterId}, difficulty: 5) { id name startTime endTime fightPercentage bossPercentage kill ` +
  `friendlyPlayers phaseTransitions { id startTime } wipeCalledTime }`

const num = (value: number) => (Number.isFinite(value) ? String(value) : '0')
const ids = (list: number[]) => `[${list.map(num).join(', ')}]`

function normalize(field: FieldRequest): FieldRequest {
  if (field.kind !== 'events') return field
  return { kind: 'events', query: { ...field.query, limit: field.query.limit ?? EVENTS_PAGE_LIMIT } }
}

/** The GraphQL text of one field (without alias). */
export function fieldText(field: FieldRequest): string {
  switch (field.kind) {
    case 'report':
      return REPORT_SELECTION(field.encounterId)
    case 'events': {
      const q = field.query
      const args = [
        `fightIDs: ${ids(q.fightIds)}`,
        `startTime: ${num(q.startTime)}`,
        `endTime: ${num(q.endTime)}`,
        `dataType: ${q.dataType}`,
        'hostilityType: Friendlies',
      ]
      if (q.includeResources) args.push('includeResources: true')
      if (q.targetActorId !== undefined) args.push(`targetID: ${num(q.targetActorId)}`)
      if (q.sourceActorId !== undefined) args.push(`sourceID: ${num(q.sourceActorId)}`)
      args.push(`limit: ${num(q.limit ?? EVENTS_PAGE_LIMIT)}`)
      if (q.filter) args.push(`filterExpression: ${JSON.stringify(filterText(q.filter))}`)
      return `events(${args.join(', ')}) { data nextPageTimestamp }`
    }
    case 'table': {
      const t = field.table
      const args = [
        `fightIDs: [${num(t.fightId)}]`,
        `startTime: ${num(t.startTime)}`,
        `endTime: ${num(t.endTime)}`,
        `dataType: ${t.dataType}`,
        'hostilityType: Friendlies',
      ]
      if (t.targetActorId !== undefined) args.push(`targetID: ${num(t.targetActorId)}`)
      if (t.sourceActorId !== undefined) args.push(`sourceID: ${num(t.sourceActorId)}`)
      return `table(${args.join(', ')})`
    }
    case 'playerDetails':
      return `playerDetails(fightIDs: ${ids(field.fightIds)}, includeCombatantInfo: ${field.combatantInfo ? 'true' : 'false'})`
  }
}

/** The whole query for a group of fields: `a0: …, a1: …` under `reportData.report`. */
export function groupQuery(code: string, fields: FieldRequest[]): string {
  const body =
    fields.length === 1 && fields[0].kind === 'report'
      ? fieldText(fields[0])
      : fields.map((field, i) => `a${i}: ${fieldText(field)}`).join(' ')
  return `query { reportData { report(code: ${JSON.stringify(code)}) { ${body} } } }`
}

export function notFoundError(code: string): Error {
  return new Error(`Warcraft Logs report ${code} was not found or is private`)
}

// ---------------------------------------------------------------- answers

/** `table` answer → entries with an id and total > 0, totals rounded (spec wcl.md 3.6). */
export function tableAnswer(answer: unknown): TableAnswer {
  const entries = (answer as { data?: { entries?: unknown } } | null)?.data?.entries
  if (!Array.isArray(entries)) return []
  const rows: TableAnswer = []
  for (const entry of entries as { id?: unknown; total?: unknown }[]) {
    if (typeof entry?.id !== 'number' || typeof entry.total !== 'number' || !(entry.total > 0)) continue
    rows.push({ actorId: entry.id, total: Math.round(entry.total) })
  }
  return rows
}

function windowQuery(request: WindowEventsRequest): EventsQuery {
  return {
    fightIds: [request.fightId],
    startTime: request.startTime,
    endTime: request.endTime,
    dataType: request.dataType,
    includeResources: request.includeResources || undefined,
    targetActorId: request.targetActorId,
    sourceActorId: request.sourceActorId,
    filter: fromEventFilter(request.filter),
  }
}

const hasFight = (event: unknown): event is WclEvent =>
  typeof event === 'object' && event !== null && typeof (event as WclEvent).fight === 'number'

// ---------------------------------------------------------------- the client

export function createReportClient(transport: WclTransport, code: string, store?: AnswerStore): ReportClient {
  async function fields(requests: FieldRequest[], options: FieldOptions = {}): Promise<unknown[]> {
    const batch = Math.max(1, Math.min(options.batch ?? MAX_FIELDS_PER_REQUEST, MAX_FIELDS_PER_REQUEST))
    const normalized = requests.map(normalize)
    const stored = normalized.map((field): StoredRequest => ({ code, field }))
    const keys = await Promise.all(stored.map((request) => requestKey(request)))

    const answers = new Map<string, unknown>()
    const toAsk: { key: string; request: StoredRequest }[] = []
    // the first request of each key; stored answers are read in parallel, then taken in request order
    const firstOf = new Map<string, number>()
    keys.forEach((key, i) => firstOf.has(key) || firstOf.set(key, i))
    const unique = [...firstOf.values()]
    const kept = await Promise.all(unique.map((i) => (store ? store.get(keys[i], stored[i]) : undefined)))
    unique.forEach((i, n) => {
      if (kept[n] !== undefined) answers.set(keys[i], kept[n])
      else toAsk.push({ key: keys[i], request: stored[i] })
    })

    const groups = [
      ...toAsk.filter((item) => item.request.field.kind === 'report').map((item) => [item]),
      ...chunk(toAsk.filter((item) => item.request.field.kind !== 'report'), batch),
    ]
    await Promise.all(
      groups.map(async (group) => {
        const data = await transport.graphql<{ reportData?: { report?: Record<string, unknown> | null } }>(
          groupQuery(code, group.map((item) => item.request.field)),
        )
        const report = data?.reportData?.report
        if (!report) throw notFoundError(code)
        for (let i = 0; i < group.length; i++) {
          const item = group[i]
          const answer = item.request.field.kind === 'report' && group.length === 1 ? report : report[`a${i}`]
          const value = answer === undefined ? null : answer
          answers.set(item.key, value)
          if (store) await store.put(item.key, item.request, value)
        }
      }),
    )
    return keys.map((key) => answers.get(key) ?? null)
  }

  async function eventsMany(queries: EventsQuery[], options: FieldOptions = {}): Promise<WclEvent[][]> {
    const streams = queries.map((query) => ({ query, start: query.startTime, pages: 0, events: [] as WclEvent[], done: false }))
    for (;;) {
      const open = streams.filter((stream) => !stream.done)
      if (open.length === 0) break
      const answers = await fields(
        open.map((stream) => ({ kind: 'events', query: { ...stream.query, startTime: stream.start } })),
        options,
      )
      open.forEach((stream, i) => {
        const page = answers[i] as { data?: unknown; nextPageTimestamp?: unknown } | null
        if (Array.isArray(page?.data)) for (const event of page.data) if (hasFight(event)) stream.events.push(event)
        stream.pages++
        if (stream.pages === PAGE_WARNING + 1) {
          console.warn(`Warcraft Logs: more than ${PAGE_WARNING} pages for one stream of report ${code}`)
        }
        const next = page?.nextPageTimestamp
        if (typeof next !== 'number' || !Number.isFinite(next)) {
          stream.done = true
        } else if (next <= stream.start) {
          throw new Error(`Warcraft Logs paging of report ${code} did not move forward (page at ${next})`)
        } else {
          stream.start = next
        }
      })
    }
    return streams.map((stream) => stream.events)
  }

  const ask: AskReport = {
    async tables(requests: TableRequest[]) {
      const answers = await fields(requests.map((table) => ({ kind: 'table', table })))
      return answers.map(tableAnswer)
    },
    async events(requests: WindowEventsRequest[]) {
      return eventsMany(requests.map(windowQuery))
    },
  }

  return {
    code,
    fields,
    events: async (query, options) => (await eventsMany([query], options))[0],
    eventsMany,
    ask,
  }
}
