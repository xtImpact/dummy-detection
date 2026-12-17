import type { ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureReport, sampleReport } from '../../fixtures/index'
import { PanelProviders } from '../app/context'
import type { Report } from '../contracts/report'
import { DEFAULT_SCOPE } from '../contracts/scope'
import type { InterruptRecord, InterruptSide } from '../engine/kit'
import { selectAvoidableRows, totalsOf } from './avoidable'
import { AvoidablePanel } from './AvoidablePanel'
import { DamageRanking } from './DamageRanking'
import { KickPanel } from './KickPanel'
import { selectKicks, sideLabel } from './kicks'
import { selectDamageRanking } from './ranking'
import { deathLimitText, nightsInScope, splitByGroups, type PlayerGroup } from './records'

const other: Report = { ...sampleReport, log: { ...sampleReport.log, code: 'OtherNight000002', startedAt: 0 } }

const tankSide: InterruptSide = { key: 'tank:1', instance: 1, tank: 1 }
const wardenSide: InterruptSide = { key: 'instance:2', instance: 2, tank: null }

const kick = (pull: number, t: number, player: number, side: InterruptSide): InterruptRecord => ({
  pull, t, deathsBefore: 0, kind: 'kick', side, player, kickAbilityId: 2139, castAbilityId: 1, damage: 0, ready: [], onCooldown: [],
})
const wentOff = (pull: number, t: number, side: InterruptSide, ready: number[], deathsBefore = 0): InterruptRecord => ({
  pull, t, deathsBefore, kind: 'wentOff', side, player: null, kickAbilityId: null, castAbilityId: 1, damage: 1000,
  ready: ready.map((player) => ({ player, spell: 'Kick' })), onCooldown: [],
})

describe('sideLabel', () => {
  it('names the tank, else the Warden, else the raid', () => {
    expect(sideLabel(sampleReport, tankSide)).toBe('Brakka')
    expect(sideLabel(sampleReport, wardenSide, 'Warden')).toBe('Warden 2')
    expect(sideLabel(sampleReport, wardenSide)).toBe('Add 2')
    expect(sideLabel(sampleReport, { key: 'all', instance: null, tank: null })).toBe('Raid')
  })
})

describe('selectKicks', () => {
  const records = [
    kick(2, 1000, 5, tankSide),
    wentOff(2, 5000, tankSide, [5, 6]),
    wentOff(3, 9000, tankSide, [6]),
    kick(3, 9500, 6, wardenSide),
    kick(3, 9600, 6, tankSide),
  ]
  const summary = selectKicks([{ report: sampleReport, records }], 'Warden')

  it('counts kicks and casts that went off, sides by label', () => {
    expect(summary.kicks).toBe(3)
    expect(summary.wentOff).toBe(2)
    expect(summary.sides.map((s) => s.label)).toEqual(['Brakka', 'Warden 2'])
    expect(summary.sides[0]).toMatchObject({ kicks: 2, wentOff: 2 })
    expect(summary.sides[0].tank?.player).toBe(1)
  })

  it('gives kick and ready-not-kicked chances and sorts players', () => {
    const players = summary.sides[0].players.map((p) => [p.key, p.kicked, p.readyNotKicked, p.pulls])
    // Sèverine: 2 ready-not-kicked first; Quillon: 1 ready-not-kicked
    expect(players).toEqual([
      ['Sèverine', 1, 2, [2, 3]],
      ['Quillon', 1, 1, [2]],
    ])
  })

  it('keeps the lists in default order across nights', () => {
    const two = selectKicks([
      { report: sampleReport, records: [wentOff(3, 100, tankSide, [])] },
      { report: other, records: [wentOff(1, 100, tankSide, [5])] },
    ])
    expect(two.wentOffList.map((item) => item.report.log.code)).toEqual(['FixtureLog000001', 'OtherNight000002'])
    // the same player on two nights is one row
    expect(two.sides[0].players).toHaveLength(1)
  })
})

describe('selectAvoidableRows', () => {
  const hit = (player: number, damage: number, lethal = false) => ({ pull: 1, t: 0, deathsBefore: 0, player, abilityId: 9, damage, lethal })

  it('sorts by hits, then damage, then name', () => {
    const rows = selectAvoidableRows([{ report: sampleReport, records: [hit(5, 10), hit(6, 50), hit(6, 1, true), hit(7, 10)] }])
    expect(rows.map((r) => [r.key, r.hits, r.damage, r.lethal])).toEqual([
      ['Sèverine', 2, 51, 1],
      ['Oduya', 1, 10, 0],
      ['Quillon', 1, 10, 0],
    ])
    expect(totalsOf(rows)).toEqual({ hits: 4, lethal: 1, damage: 71 })
  })
})

describe('selectDamageRanking', () => {
  it('counts pulls present, sums and rounds the average', () => {
    const rows = selectDamageRanking([
      {
        report: sampleReport,
        records: [
          { pull: 2, t: 0, deathsBefore: 0, players: [{ player: 5, damage: 100 }, { player: 6, damage: 300 }] },
          { pull: 3, t: 0, deathsBefore: 0, players: [{ player: 5, damage: 201 }] },
        ],
      },
    ])
    expect(rows.map((r) => [r.key, r.pulls, r.total, r.average])).toEqual([
      ['Quillon', 2, 301, 151],
      ['Sèverine', 1, 300, 300],
    ])
    expect(rows[0].alive).toBeNull() // these records carry no time alive
  })

  it('sums time alive over the pulls for DPS while alive and the share alive', () => {
    const rows = selectDamageRanking([
      {
        report: sampleReport,
        records: [
          { pull: 2, t: 0, deathsBefore: 0, durationMs: 100_000, players: [{ player: 5, damage: 3_000_000, aliveMs: 100_000 }] },
          { pull: 3, t: 0, deathsBefore: 0, durationMs: 100_000, players: [{ player: 5, damage: 1_000_000, aliveMs: 50_000 }] },
        ],
      },
    ])
    // 4 M over 150 s alive of 200 s
    expect(rows[0].alive).toEqual({ aliveMs: 150_000, durationMs: 200_000, dps: 26_667, share: 0.75 })
  })
})

describe('records helpers', () => {
  it('splits rows into groups and a rest list', () => {
    const groups: PlayerGroup[] = [
      { key: 'a', label: 'Group 1', tank: null, members: new Set(['A']) },
      { key: 'b', label: 'Group 2', tank: null, members: new Set(['B']) },
    ]
    const rows = [{ key: 'B' }, { key: 'C' }, { key: 'B2' }]
    const lists = splitByGroups(rows, groups)
    expect(lists.map((l) => [l.group?.key ?? null, l.rows.map((r) => r.key)])).toEqual([
      ['a', []],
      ['b', ['B']],
      [null, ['C', 'B2']],
    ])
    expect(splitByGroups(rows, null)).toEqual([{ group: null, rows }])
  })

  it('filters records by scope per night', () => {
    const records = [wentOff(2, 240_000, tankSide, []), wentOff(2, 260_000, tankSide, []), wentOff(3, 1000, tankSide, [], 5)]
    const nights = nightsInScope([sampleReport], () => records, DEFAULT_SCOPE)
    expect(nights[0].records).toEqual([records[0]])
    expect(deathLimitText(DEFAULT_SCOPE)).toBe('up to 3 deaths')
    expect(deathLimitText({ ...DEFAULT_SCOPE, maxDeaths: null })).toBe('no death limit')
    // with the boss's own limit
    const vipers = { label: 'Max hatched Vipers', hint: '', one: 'hatched Viper', many: 'hatched Vipers' }
    expect(deathLimitText(DEFAULT_SCOPE, vipers)).toBe('up to 3 deaths and 2 hatched Vipers')
    expect(deathLimitText({ ...DEFAULT_SCOPE, maxDeaths: 1, maxLimit: 1 }, vipers)).toBe('up to 1 death and 1 hatched Viper')
    expect(deathLimitText({ ...DEFAULT_SCOPE, maxDeaths: null }, vipers)).toBe('no death limit, up to 2 hatched Vipers')
    expect(deathLimitText({ ...DEFAULT_SCOPE, maxLimit: null }, vipers)).toBe('up to 3 deaths, any hatched Vipers')
    expect(deathLimitText({ ...DEFAULT_SCOPE, maxDeaths: null, maxLimit: null }, vipers)).toBe('no death limit, any hatched Vipers')
  })
})

describe('generic panels render', () => {
  const malice = fixtureReport.mechanics.maliceInterrupts as InterruptRecord[]
  const render = (node: ReactNode) =>
    renderToString(<PanelProviders reports={[fixtureReport]}>{node}</PanelProviders>)
  /** the columns that can be sorted, from their header buttons, once each */
  const sortKeys = (html: string) => [...new Set([...html.matchAll(/data-sort-key="([^"]+)"/g)].map((m) => m[1]))]

  it('KickPanel', () => {
    const html = render(
      <KickPanel abilityName="Malice" nights={[{ report: fixtureReport, records: malice }]} wentOffBeyondLimit={0} damageAbilityId={1} />,
    )
    expect(html).toContain('Brakka')
    expect(html).toContain('went off')
    expect(sortKeys(html)).toEqual(['player', 'kicked', 'ready', 'pulls'])
    expect(render(<KickPanel abilityName="Malice" nights={[]} wentOffBeyondLimit={0} damageAbilityId={null} />)).toContain(
      'No Malice in scope',
    )
  })

  it('AvoidablePanel', () => {
    const hits = fixtureReport.mechanics.p2Avoidable as never[]
    const html = render(<AvoidablePanel nights={[{ report: fixtureReport, records: hits }]} title="Raid" emptyTitle="Nothing" emptyText="none" />)
    expect(html).toContain('Oduya')
    expect(sortKeys(html)).toEqual(['player', 'hits', 'lethal', 'damage'])
    expect(render(<AvoidablePanel nights={[]} title="Raid" emptyTitle="Nothing here" emptyText="none" />)).toContain('Nothing here')
  })

  it('DamageRanking', () => {
    const burn = fixtureReport.mechanics.p3Burn as never[]
    const html = render(<DamageRanking nights={[{ report: fixtureReport, records: burn }]} title="Burn" />)
    expect(html).toContain('Burn')
    expect(html).toContain('Quillon')
    expect(html).not.toContain('DPS alive')
    expect(sortKeys(html)).toEqual(['player', 'pulls', 'total', 'average'])
  })

  it('DamageRanking with time alive shows DPS while alive and the share alive', () => {
    const nights = [
      {
        report: sampleReport,
        records: [{ pull: 2, t: 0, deathsBefore: 0, durationMs: 200_000, players: [{ player: 5, damage: 4_000_000, aliveMs: 150_000 }] }],
      },
    ]
    const html = render(<DamageRanking nights={nights} title="Wardens" />)
    expect(html).toContain('DPS alive')
    expect(html).toContain('>27k<')
    expect(html).toContain('75%')
    expect(sortKeys(html)).toEqual(['player', 'pulls', 'total', 'average', 'dps', 'share'])
  })
})
