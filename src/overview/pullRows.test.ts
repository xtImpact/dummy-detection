import { describe, expect, it } from 'vitest'
import { sampleReport } from '../../fixtures/index'
import type { BossScreens, PullColumn } from '../contracts/boss'
import type { Report } from '../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../contracts/scope'
import { recordsInScope } from '../app/scope'
import { selectPullTable } from './pullRows'

const PHASES = [
  { key: 'p1', wclId: 1, label: 'Phase 1', short: 'P1' },
  { key: 'p2', wclId: 2, label: 'Phase 2', short: 'P2' },
  { key: 'intermission', wclId: 3, label: 'Intermission', short: 'Intermission' },
  { key: 'p3', wclId: 4, label: 'Phase 3', short: 'P3' },
]
// a count column over the survival checks in scope, to see that columns get the scope
const deathsColumn: PullColumn = {
  id: 'deaths',
  label: 'Deaths',
  format: 'count',
  tone: 'bad',
  value: (report, pull, scope) =>
    recordsInScope(report, report.survival.checks, scope).filter((check) => check.pull === pull.n && check.kind === 'death').length,
}
const brokenColumn: PullColumn = {
  id: 'broken',
  label: 'Broken',
  format: 'damage',
  value: () => {
    throw new Error('no data')
  },
}
const screens: BossScreens = {
  bossId: 'ulatek',
  name: "Ula'tek",
  phases: PHASES,
  overview: { pullColumns: [deathsColumn, brokenColumn], panels: [] },
  survival: { raidDamageLabel: '', tankHitLabel: null },
  mechanics: [],
}
const scope = (patch: Partial<Scope> = {}): Scope => ({ ...DEFAULT_SCOPE, ...patch })

describe('pull table', () => {
  it('lists every pull with boss %, duration and the boss columns', () => {
    const table = selectPullTable([sampleReport], scope(), screens)
    expect(table.rows.map((row) => row.pull.n)).toEqual([1, 2, 3])
    expect(table.rows.map((row) => row.durationMs)).toEqual([72_000, 266_000, 300_000])
    expect(table.rows.map((row) => row.bossPct)).toEqual([94.2, 68.3, 52.4])
    // pull 1: one death with 2 before; pull 2: its death is after the called wipe
    expect(table.rows.map((row) => row.values[0])).toEqual([1, 0, 0])
    // a column that throws shows a dash
    expect(table.rows.map((row) => row.values[1])).toEqual([null, null, null])
  })

  it('the death limit and the called wipe change the counts, not the rows', () => {
    expect(selectPullTable([sampleReport], scope({ maxDeaths: 1 }), screens).rows.map((row) => row.values[0])).toEqual([0, 0, 0])
    const open = selectPullTable([sampleReport], scope({ maxDeaths: null, stopAtCalledWipe: false }), screens)
    expect(open.rows.map((row) => row.values[0])).toEqual([1, 1, 0])
    expect(open.rows).toHaveLength(3)
  })

  it('the pull selection keeps only the chosen rows', () => {
    expect(selectPullTable([sampleReport], scope({ pulls: [3, 1] }), screens).rows.map((row) => row.pull.n)).toEqual([1, 3])
  })

  it('adds one column per later phase that a shown row reached', () => {
    const table = selectPullTable([sampleReport], scope(), screens)
    expect(table.phaseColumns.map((phase) => phase.key)).toEqual(['p2'])
    expect(table.rows.map((row) => row.phasePct)).toEqual([[null], [70], [70.1]])
    expect(selectPullTable([sampleReport], scope({ pulls: [1] }), screens).phaseColumns).toEqual([])
  })

  it('kills show 0 % and an unknown phase health a dash', () => {
    const report: Report = {
      ...sampleReport,
      pulls: [
        {
          ...sampleReport.pulls[2],
          kill: true,
          bossPct: 0.4,
          phases: [...sampleReport.pulls[2].phases, { key: 'p3', startMs: 880_000, bossPct: null }],
        },
      ],
    }
    const table = selectPullTable([report], scope(), screens)
    expect(table.rows[0].bossPct).toBe(0)
    expect(table.phaseColumns.map((phase) => phase.key)).toEqual(['p2', 'p3'])
    expect(table.rows[0].phasePct).toEqual([70.1, null])
  })

  it('in All raid nights: newest night first, then pull number', () => {
    const older: Report = { ...sampleReport, log: { ...sampleReport.log, code: 'OlderNight0001', startedAt: sampleReport.log.startedAt - 86_400_000 } }
    const table = selectPullTable([sampleReport, older], scope(), screens)
    expect(table.rows.map((row) => row.key)).toEqual([
      'FixtureLog000001:1',
      'FixtureLog000001:2',
      'FixtureLog000001:3',
      'OlderNight0001:1',
      'OlderNight0001:2',
      'OlderNight0001:3',
    ])
  })

  it('without boss screens: no boss columns, phases from the pulls', () => {
    const table = selectPullTable([sampleReport], scope(), null)
    expect(table.columns).toEqual([])
    expect(table.phaseColumns.map((phase) => phase.key)).toEqual(['p2'])
  })
})
