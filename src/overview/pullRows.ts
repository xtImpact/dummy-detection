/**
 * Rows and columns of the Overview / Pulls table (spec screens.md 3.1, architecture 8.4). Pure.
 */
import type { BossScreens, PhaseDef, PullColumn } from '../contracts/boss'
import type { PullSummary, Report } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { pullInScope } from '../app/scope'

export interface PullRow {
  key: string
  report: Report
  pull: PullSummary
  durationMs: number
  /** end-of-pull boss %; 0 on kills */
  bossPct: number
  /** one value per boss column, in column order; null = a dash */
  values: (number | null)[]
  /** boss % when each phase column's phase began; null = not reached or unknown */
  phasePct: (number | null)[]
}

export interface PullTable {
  rows: PullRow[]
  columns: readonly PullColumn[]
  /** phases after the first that a shown row reached, in the boss's phase order */
  phaseColumns: PhaseDef[]
}

/** The phases to consider, in order: the boss's, else in order of first appearance in the pulls. */
function phaseOrder(reports: readonly Report[], screens: BossScreens | null): PhaseDef[] {
  if (screens) return screens.phases
  const seen: PhaseDef[] = []
  for (const report of reports) {
    for (const pull of report.pulls) {
      for (const phase of pull.phases) {
        if (!seen.some((entry) => entry.key === phase.key)) seen.push({ key: phase.key, wclId: 0, label: phase.key, short: phase.key })
      }
    }
  }
  return seen
}

/**
 * Rows: every pull of the shown reports that the pull selection keeps (newest night first,
 * then pull number). The death limit and the called wipe do not hide rows; the boss columns
 * apply them to their counts themselves.
 */
export function selectPullTable(reports: readonly Report[], scope: Scope, screens: BossScreens | null): PullTable {
  const columns = screens?.overview.pullColumns ?? []
  const rows: PullRow[] = []
  for (const report of reports) {
    const pulls = report.pulls.filter((pull) => pullInScope(pull, scope)).sort((a, b) => a.n - b.n)
    for (const pull of pulls) {
      rows.push({
        key: `${report.log.code}:${pull.n}`,
        report,
        pull,
        durationMs: pull.endMs - pull.startMs,
        bossPct: pull.kill ? 0 : pull.bossPct,
        values: columns.map((column) => columnValue(column, report, pull, scope)),
        phasePct: [],
      })
    }
  }
  const phases = phaseOrder(reports, screens)
  const phaseColumns = phases
    .slice(1)
    .filter((phase) => rows.some((row) => row.pull.phases.some((entry) => entry.key === phase.key)))
  for (const row of rows) {
    row.phasePct = phaseColumns.map((phase) => row.pull.phases.find((entry) => entry.key === phase.key)?.bossPct ?? null)
  }
  return { rows, columns, phaseColumns }
}

function columnValue(column: PullColumn, report: Report, pull: PullSummary, scope: Scope): number | null {
  try {
    const value = column.value(report, pull, scope)
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  } catch {
    // a boss column without data for this report (e.g. a mechanic missing from an old report)
    return null
  }
}
