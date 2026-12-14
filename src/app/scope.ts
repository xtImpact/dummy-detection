/**
 * The scope test (contracts/scope.ts, spec screens.md 1.1). Final; shared by every panel.
 * Pure functions, no React.
 */
import type { Moment, PullSummary, Report } from '../contracts/report'
import type { ScopeLimitText } from '../contracts/boss'
import type { InScope, PhaseAt, PullInScope, Scope } from '../contracts/scope'

export const inScope: InScope = (moment, pull, scope) => {
  if (scope.pulls !== null && !scope.pulls.includes(moment.pull)) return false
  if (scope.maxDeaths !== null && moment.deathsBefore > scope.maxDeaths) return false
  if (scope.maxLimit !== null && pull.limitTs && limitBefore(pull.limitTs, moment.t) > scope.maxLimit) return false
  if (scope.stopAtCalledWipe && pull.wipeCalledT !== null && moment.t > pull.wipeCalledT) return false
  return true
}

/** how many of the ascending times are strictly before t */
function limitBefore(times: readonly number[], t: number): number {
  let n = 0
  while (n < times.length && times[n] < t) n += 1
  return n
}

/**
 * The limits as words for muted lines: "up to 3 deaths", "no death limit"; with the boss's own
 * limit "up to 3 deaths and 2 hatched Vipers", "no death limit, up to 2 hatched Vipers",
 * "up to 3 deaths, any hatched Vipers".
 */
export function limitsText(scope: Scope, limit?: ScopeLimitText | null): string {
  const deaths = scope.maxDeaths === null ? 'no death limit' : `up to ${scope.maxDeaths} ${scope.maxDeaths === 1 ? 'death' : 'deaths'}`
  if (!limit) return deaths
  if (scope.maxLimit === null) return `${deaths}, any ${limit.many}`
  const own = `${scope.maxLimit} ${scope.maxLimit === 1 ? limit.one : limit.many}`
  return scope.maxDeaths === null ? `${deaths}, up to ${own}` : `${deaths} and ${own}`
}

export const pullInScope: PullInScope = (pull, scope) => scope.pulls === null || scope.pulls.includes(pull.n)

export const phaseAt: PhaseAt = (pull, t) => {
  const time = pull.startMs + t
  let key = pull.phases[0]?.key ?? ''
  for (const phase of pull.phases) if (phase.startMs <= time) key = phase.key
  return key
}

/** The records of one report that are in scope. Records of unknown pulls are dropped. */
export function recordsInScope<R extends Moment>(report: Report, records: readonly R[] | undefined, scope: Scope): R[] {
  if (!records) return []
  const pulls = new Map<number, PullSummary>(report.pulls.map((pull) => [pull.n, pull]))
  return records.filter((record) => {
    const pull = pulls.get(record.pull)
    return pull !== undefined && inScope(record, pull, scope)
  })
}

/** Phase key in effect at `t` of a pull, or undefined when the pull is unknown. */
export function phaseOfMoment(report: Report, moment: Moment): string | undefined {
  const pull = report.pulls.find((p) => p.n === moment.pull)
  return pull ? phaseAt(pull, moment.t) : undefined
}
