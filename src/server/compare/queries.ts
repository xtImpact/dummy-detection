/**
 * GraphQL texts of Compare's Warcraft Logs requests (spec compare.md 2.1, R1-R8) and the
 * paging helper. Codes, names and ids are validated before they get here.
 */
import type { EventFilter, WclEvent, WclTransport } from '../../contracts/wcl'

/** A JSON string literal for GraphQL. */
export function str(value: string): string {
  return JSON.stringify(value)
}

export const rosterQuery = (code: string, fight: number) =>
  `{ reportData { report(code: ${str(code)}) { playerDetails(fightIDs: [${fight}], includeCombatantInfo: true) } } }`

export const topListQuery = (encounterId: number, className: string, specName: string, metric: 'dps' | 'hps') =>
  `{ worldData { encounter(id: ${encounterId}) { characterRankings(className: ${str(className)}, specName: ${str(specName)}, difficulty: 5, metric: ${metric}, includeCombatantInfo: true) } } }`

/** R3 fields of `report(code)` */
export const META_FIELDS =
  'startTime fights { id startTime endTime kill friendlyPlayers phaseTransitions { id startTime } } masterData { actors { id name server type petOwner } abilities { gameID name icon } }'

/** One aliased `events(...)` field. `args` are extra arguments such as `dataType: Casts`. */
export interface EventsField {
  alias: string
  fights: number[]
  startTime: number
  endTime: number
  args: string
}

export function eventsFieldText(field: EventsField): string {
  const extra = field.args ? `, ${field.args}` : ''
  return `${field.alias}: events(fightIDs: [${field.fights.join(', ')}], startTime: ${field.startTime}, endTime: ${field.endTime}, limit: 10000${extra}) { data nextPageTimestamp }`
}

export const reportQuery = (code: string, fields: string[]) =>
  `{ reportData { report(code: ${str(code)}) { ${fields.join(' ')} } } }`

interface EventsAnswer {
  data?: WclEvent[] | null
  nextPageTimestamp?: number | null
}

/**
 * Page several event streams of one report together: each round sends one request with every
 * stream that still has pages. `maxRounds` caps the rounds (cast logs: 12).
 */
export async function pageEvents(
  wcl: WclTransport,
  code: string,
  fields: EventsField[],
  maxRounds = Number.POSITIVE_INFINITY,
  extraFirst = '',
): Promise<{ events: Record<string, WclEvent[]>; first: Record<string, unknown> }> {
  const events: Record<string, WclEvent[]> = {}
  for (const field of fields) events[field.alias] = []
  let open = fields.map((field) => ({ ...field }))
  let first: Record<string, unknown> = {}
  for (let round = 0; open.length && round < maxRounds; round++) {
    const parts = open.map(eventsFieldText)
    if (round === 0 && extraFirst) parts.unshift(extraFirst)
    const data = await wcl.graphql<{ reportData?: { report?: Record<string, unknown> | null } }>(reportQuery(code, parts))
    const report = data?.reportData?.report
    if (!report) throw new Error('no access to this log')
    if (round === 0) first = report
    const next: EventsField[] = []
    for (const field of open) {
      const answer = report[field.alias] as EventsAnswer | undefined
      events[field.alias].push(...(answer?.data ?? []))
      const cursor = answer?.nextPageTimestamp
      // a cursor that does not move on would page forever
      if (typeof cursor === 'number' && cursor > field.startTime) next.push({ ...field, startTime: cursor })
    }
    if (round === 99) console.warn(`compare: more than 100 pages of events in ${code}`)
    open = next
  }
  return { events, first }
}

/** WCL filter expression of a structured filter (all parts AND-ed). */
export function filterExpression(filter: EventFilter): string {
  const parts: string[] = []
  if (filter.abilityIds?.length) parts.push(`ability.id in (${filter.abilityIds.join(', ')})`)
  if (filter.abilityIdAbove !== undefined) parts.push(`ability.id > ${filter.abilityIdAbove}`)
  if (filter.types?.length) parts.push(`type in (${filter.types.map((type) => `'${type.replace(/'/g, '')}'`).join(', ')})`)
  if (filter.noTicks) parts.push('isTick = false')
  if (filter.targetGameIds?.length) parts.push(`target.id in (${filter.targetGameIds.join(', ')})`)
  return parts.join(' and ')
}
