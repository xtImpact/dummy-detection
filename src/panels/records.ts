/**
 * Shared helpers of the generic panels: records per night, players across nights, groups.
 * Pure, no React.
 */
import { recordsInScope } from '../app/scope'
import { playerOf } from '../app/pieces'
import type { Moment, Report } from '../contracts/report'
import type { Scope } from '../contracts/scope'

/** The records of one night (report), already filtered by the caller. */
export interface NightRecords<R> {
  report: Report
  records: readonly R[]
}

/** A record and the night it came from. */
export interface FromNight<R> {
  report: Report
  record: R
}

/** Per report (in the given order, newest night first), the records in scope. */
export function nightsInScope<R extends Moment>(
  reports: readonly Report[],
  pick: (report: Report) => readonly R[] | undefined,
  scope: Scope,
): NightRecords<R>[] {
  return reports.map((report) => ({ report, records: recordsInScope(report, pick(report), scope) }))
}

/** Every record of the nights in default order (night, then stored order). */
export function flatten<R>(nights: readonly NightRecords<R>[]): FromNight<R>[] {
  return nights.flatMap(({ report, records }) => records.map((record) => ({ report, record })))
}

export function countRecords(nights: readonly NightRecords<unknown>[]): number {
  return nights.reduce((sum, night) => sum + night.records.length, 0)
}

/**
 * How a player is told apart across nights: by name (ids differ between logs). A player the
 * roster does not know keeps its id.
 */
export function playerKey(report: Report, id: number): string {
  return playerOf(report, id)?.name ?? `#${id}`
}

export function compareNames(a: string, b: string): number {
  return a.localeCompare(b)
}

/** A player row's identity: the key, and the first night and id it was seen with (for the label). */
export interface PlayerRef {
  key: string
  report: Report
  player: number
}

// ---------------------------------------------------------------- groups

/** A group of players shown as its own table (spec screens.md 1.6). */
export interface PlayerGroup {
  key: string
  /** used when the group has no tank */
  label: string
  /** the tank the group is named after */
  tank: PlayerRef | null
  /** player keys (see `playerKey`) */
  members: ReadonlySet<string>
}

export interface GroupedRows<Row> {
  /** null = the rows of players in no group, or everyone when there are no groups */
  group: PlayerGroup | null
  rows: Row[]
}

/**
 * Rows split into one list per group (empty lists kept), plus one for players in no group
 * when there are any. Without groups, one list for everyone. Row order is kept.
 */
export function splitByGroups<Row extends { key: string }>(
  rows: readonly Row[],
  groups: readonly PlayerGroup[] | null | undefined,
): GroupedRows<Row>[] {
  if (!groups || groups.length === 0) return [{ group: null, rows: [...rows] }]
  const lists: GroupedRows<Row>[] = groups.map((group) => ({ group, rows: [] }))
  const rest: Row[] = []
  for (const row of rows) {
    const index = groups.findIndex((group) => group.members.has(row.key))
    if (index >= 0) lists[index].rows.push(row)
    else rest.push(row)
  }
  if (rest.length > 0) lists.push({ group: null, rows: rest })
  return lists
}

// ---------------------------------------------------------------- scope texts

/** "up to 3 deaths" / "no death limit". */
export function deathLimitText(scope: Scope): string {
  if (scope.maxDeaths === null) return 'no death limit'
  return `up to ${scope.maxDeaths} ${scope.maxDeaths === 1 ? 'death' : 'deaths'}`
}

/** "1 pull" / "3 pulls". */
export function pullsText(count: number): string {
  return `${count} ${count === 1 ? 'pull' : 'pulls'}`
}

/** Distinct (night, pull) pairs of some records. */
export function distinctPulls(items: readonly FromNight<Moment>[]): number {
  return new Set(items.map(({ report, record }) => `${report.log.code}:${record.pull}`)).size
}
