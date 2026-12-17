import type { ComponentType } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureReport } from '../../../../fixtures/index'
import { PanelProviders } from '../../../app/context'
import type { Report } from '../../../contracts/report'
import { DEFAULT_SCOPE, type Scope } from '../../../contracts/scope'
import {
  eggPhaseSummary,
  eggPlayerRows,
  eggsInView,
  eggTiles,
  eggViewsOf,
  selectEggs,
} from './eggDamageSelect'
import {
  deathSharePct,
  delayTone,
  formatDelay,
  heartDamageOfPull,
  heartEntries,
  heartRanking,
  heartTiles,
  selectHeartWindows,
  windowHeartShare,
} from './heartSelect'
import { blightInScope, blightRows, maliceInScope, p2Strip, p3Strip, selectP2Groups, wentOffBeyondLimit } from './restSelect'
import { P2Summary, P3Summary, overviewPanels, p2Panels, p3Panels, restPullColumns } from './rest'
import { intermissionPanels } from './p1'
import { unsortedHeaders } from '../../../../fixtures/unsortedHeaders'

const scope = (patch: Partial<Scope> = {}): Scope => ({ ...DEFAULT_SCOPE, ...patch })
const reports = [fixtureReport]
const otherNight: Report = { ...fixtureReport, log: { ...fixtureReport.log, code: 'OtherNight000002', startedAt: 0 } }

describe('Heart selectors', () => {
  it('keeps windows by the scope at their start and by phase', () => {
    const keys = (s: Scope) => selectHeartWindows(reports, s).map(({ window }) => `${window.pull}#${window.window}`)
    expect(keys(scope())).toEqual(['2#1', '3#1'])
    expect(keys(scope({ stopAtCalledWipe: false }))).toEqual(['2#1', '2#2', '3#1'])
    expect(keys(scope({ maxDeaths: null, stopAtCalledWipe: false }))).toEqual(['2#1', '2#2', '3#1', '3#2'])
    expect(keys(scope({ phase: 'p1' }))).toEqual([])
    expect(keys(scope({ phase: 'p2', pulls: [3] }))).toEqual(['3#1'])
  })

  it('flags players who died before doing anything and missing direct casts', () => {
    const entries = heartEntries(selectHeartWindows(reports, scope()))
    const flags = (pull: number, player: number) => {
      const entry = entries.find((e) => e.window.pull === pull && e.row.player === player)!
      return [entry.diedBeforeDoingAnything, entry.noDirectCast]
    }
    expect(flags(3, 4)).toEqual([true, false])
    expect(flags(3, 6)).toEqual([false, true])
    expect(flags(2, 8)).toEqual([false, true])
    expect(flags(2, 3)).toEqual([false, false]) // dead at the start
    expect(flags(2, 5)).toEqual([false, false])
  })

  it('computes the tiles', () => {
    const windows = selectHeartWindows(reports, scope())
    const tiles = heartTiles(windows, heartEntries(windows))
    expect(tiles.windows).toBe(2)
    expect(tiles.heart).toBe(24_400_000 + 22_200_000)
    expect(tiles.effective).toBe(24_400_000 + 10_500_000 + 22_200_000 + 4_900_000)
    expect(tiles.averageEffective).toBe(Math.round(62_000_000 / 2))
    expect(tiles.heartShare).toBe(Math.round((46_600_000 / 62_000_000) * 1000) / 10)
    expect(tiles.debrisHits).toBe(4)
    // delays 0, 850, 2500, 3700, 0, 400
    expect(tiles.averageDelayMs).toBe(Math.round(7450 / 6))
    expect(tiles.noDirectCast).toBe(2)
    expect(heartTiles([], []).averageEffective).toBeNull()
  })

  it('ranks players by total effective damage', () => {
    const rows = heartRanking(heartEntries(selectHeartWindows(reports, scope())))
    expect(rows[0]).toMatchObject({ key: 'Quillon', windows: 2, total: 11_000_000 + 10_100_000, firsts: 1, maxDelayMs: 400 })
    expect(rows[0].averageDelayMs).toBe(200)
    expect(rows[0].rawHeart).toBe(18_800_000 / 2)
    const tavish = rows.find((r) => r.key === 'Tavish')!
    expect(tavish.windows).toBe(0)
    expect(tavish.averagePerWindow).toBe(0)
    const kestrel = rows.find((r) => r.key === 'Kestrel')!
    expect(kestrel).toMatchObject({ averageDelayMs: null, noDirectCast: 1, heartShare: 0 })
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].total).toBeGreaterThanOrEqual(rows[i].total)
  })

  it('formats and tones delays', () => {
    expect(formatDelay(0)).toBe('0.0 s')
    expect(formatDelay(1234)).toBe('+1.23 s')
    expect(delayTone(1200, 1200)).toBe('good')
    expect(delayTone(1200, 1000)).toBe('warn')
    expect(delayTone(2501, 1000)).toBe('bad')
    expect(delayTone(null, 1000)).toBe('neutral')
    expect(deathSharePct(1200, 19_500)).toBe(6)
    expect(deathSharePct(15_000, 30_000)).toBe(50)
  })

  it('computes the heart share of a window', () => {
    const windows = selectHeartWindows(reports, scope({ maxDeaths: null, stopAtCalledWipe: false }))
    expect(windowHeartShare(windows[3].window)).toBe(0)
    expect(windowHeartShare(windows[0].window)).toBe(Math.round((24_400_000 / 34_900_000) * 1000) / 10)
  })
})

describe('Heart dmg pull column', () => {
  const pull = (n: number) => fixtureReport.pulls.find((p) => p.n === n)!
  const column = restPullColumns[0]

  it('sums the amplified heart damage of windows in scope', () => {
    expect(column.value(fixtureReport, pull(2), scope())).toBe(24_400_000)
    expect(column.value(fixtureReport, pull(2), scope({ stopAtCalledWipe: false }))).toBe(24_400_000 + 9_500_000)
    expect(column.value(fixtureReport, pull(3), scope({ maxDeaths: null }))).toBe(22_200_000)
  })

  it('is null when no window passes', () => {
    expect(column.value(fixtureReport, pull(1), scope())).toBeNull()
    expect(column.value(fixtureReport, pull(2), scope({ maxDeaths: 0 }))).toBeNull()
    expect(heartDamageOfPull(fixtureReport, pull(3), scope({ maxDeaths: 0, phase: 'p1' }))).toBe(22_200_000)
  })

  it('is a damage column', () => {
    expect(column.format).toBe('damage')
  })
})

describe('Egg Damage selectors', () => {
  it('picks the eggs of the chosen phase group in scope', () => {
    expect(selectEggs(reports, scope())).toHaveLength(8)
    expect(selectEggs(reports, scope({ phase: 'p1' }))).toHaveLength(4)
    expect(selectEggs(reports, scope({ phase: 'p2' }))).toHaveLength(3)
    expect(selectEggs(reports, scope({ phase: 'p2', stopAtCalledWipe: false }))).toHaveLength(4)
    expect(selectEggs(reports, scope({ phase: 'intermission' }))).toEqual([])
  })

  it('computes the tiles, with "last" only for P1 and all phases', () => {
    const p1 = eggTiles(selectEggs(reports, scope({ phase: 'p1' })), 'p1')
    expect(p1).toMatchObject({ eggs: 4, pulls: 2, damage: 12_400_000 })
    expect(p1.averageAliveMs).toBe((6_200 + 7_400 + 8_100 + 5_600) / 4)
    expect(p1.last?.eggs).toBe(3)
    expect(p1.last?.averageAliveMs).toBeCloseTo((7_400 + 8_100 + 5_600) / 3)
    expect(eggTiles(selectEggs(reports, scope({ phase: 'p2' })), 'p2').last).toBeNull()
    expect(eggTiles([], null).averageAliveMs).toBeNull()
  })

  it('offers the views of each phase', () => {
    expect(eggViewsOf('p1').map((v) => v.value)).toEqual(['all', 'last'])
    expect(eggViewsOf('p2').map((v) => v.value)).toEqual(['all', 'spawn', 'clutch'])
    expect(eggViewsOf('p3').map((v) => v.value)).toEqual(['all'])
    const p2 = selectEggs(reports, scope({ phase: 'p2' }))
    expect(eggsInView(p2, 'spawn')).toHaveLength(1)
    expect(eggsInView(p2, 'clutch')).toHaveLength(2)
  })

  it('summarises each phase group for all phases', () => {
    const lines = eggPhaseSummary(selectEggs(reports, scope()))
    expect(lines.map((l) => [l.phase, l.eggs, l.pulls])).toEqual([
      ['p1', 4, 2],
      ['p2', 3, 2],
      ['p3', 1, 1],
    ])
  })

  it('builds the player table from the pulls each player was in', () => {
    const rows = eggPlayerRows(selectEggs(reports, scope({ phase: 'p1' })))
    expect(rows.map((r) => r.key)).toEqual([
      'Sèverine', 'Oduya', 'Quillon', 'Kestrel', 'Brakka', 'Mirelle', 'Tavish', 'Ysolde',
    ])
    expect(rows[2]).toMatchObject({ eggsHit: 2, eggsInPulls: 4, ofEggs: 50, damage: 2_800_000, averagePerPull: 1_400_000 })
    expect(rows[2].entries.map((e) => [e.pull, e.eggs, e.hit])).toEqual([
      [1, 3, 2],
      [2, 1, 0],
    ])
    expect(rows[5]).toMatchObject({ eggsHit: 0, ofEggs: 0, damage: 0 })
  })
})

describe('P2 and P3 selectors', () => {
  it('takes the Warden groups of the newest night that has them', () => {
    const groups = selectP2Groups(reports)!
    expect(groups.map((g) => [g.label, g.tank?.key, [...g.members]])).toEqual([
      ['Group 1', 'Brakka', ['Brakka', 'Mirelle', 'Oduya', 'Quillon']],
      ['Group 2', 'Ysolde', ['Kestrel', 'Sèverine', 'Tavish', 'Ysolde']],
    ])
    const bare: Report = { ...fixtureReport, mechanics: {} }
    expect(selectP2Groups([bare])).toBeNull()
    expect(selectP2Groups([bare, otherNight])?.[0].tank?.report).toBe(otherNight)
  })

  it('builds Blight Vein rows', () => {
    const rows = blightRows(blightInScope(reports, scope()))
    expect(rows.map((r) => [r.key, r.overlaps, r.shortestGapMs])).toEqual([
      ['Sèverine', 2, 1350],
      ['Brakka', 1, 1300],
    ])
  })

  it('fills the summary strips', () => {
    expect(p2Strip(reports, scope())).toEqual({
      overlaps: 3, maliceKicks: 4, maliceWentOff: 1, avoidableHits: 4, wardenPulls: 2,
    })
    expect(p3Strip(reports, scope())).toEqual({
      burnPulls: 1, echoKicks: 1, echoWentOff: 1, avoidableHits: 2, bossDamage: 32_000_000,
    })
  })

  it('counts casts that only the death limit leaves out', () => {
    expect(wentOffBeyondLimit(maliceInScope, reports, scope())).toBe(1)
    expect(wentOffBeyondLimit(maliceInScope, reports, scope({ stopAtCalledWipe: false }))).toBe(1)
    expect(wentOffBeyondLimit(maliceInScope, reports, scope({ maxDeaths: null }))).toBe(0)
  })
})

describe('rest panels render', () => {
  const render = (Panel: ComponentType, patch: Partial<Scope> = {}, list: readonly Report[] = reports) =>
    renderToString(
      <PanelProviders reports={list} scope={patch}>
        <Panel />
      </PanelProviders>,
    )
  const panels = [...overviewPanels, ...p2Panels, ...p3Panels]

  it('lists the panels in order', () => {
    expect(overviewPanels.map((p) => [p.slug, p.phaseFilter])).toEqual([
      ['egg-damage', true],
      ['heart', true],
    ])
    expect(p2Panels.map((p) => p.slug)).toEqual(['blight-vein', 'malice', 'wardens', 'avoidables', 'assignments'])
    expect(p3Panels.map((p) => p.slug)).toEqual(['burn', 'echoes', 'avoidables'])
  })

  it('renders every panel from the fixture', () => {
    for (const panel of panels) {
      const html = render(panel.Panel)
      expect(html.length).toBeGreaterThan(100)
    }
    expect(render(P2Summary!)).toContain('Blight Vein overlaps')
  })

  it('lets every named column sort', () => {
    for (const panel of panels) expect(unsortedHeaders(render(panel.Panel))).toEqual([])
    expect(render(P3Summary!)).toContain('P3 boss damage')
  })

  it('renders in All raid nights', () => {
    for (const panel of panels) expect(render(panel.Panel, {}, [fixtureReport, otherNight]).length).toBeGreaterThan(100)
    expect(render(p2Panels[1].Panel, {}, [fixtureReport, otherNight])).toContain('2026-12-08')
  })

  it('shows the empty states', () => {
    const empty = { pulls: [1] }
    const byLabel = (label: string, list = panels) => list.find((p) => p.label === label)!.Panel
    expect(render(byLabel('Heart'), empty)).toContain('No heart window in scope')
    expect(render(byLabel('Egg Damage'), { phase: 'intermission' })).toContain('not tracked in the intermission')
    expect(render(byLabel('Egg Damage'), { pulls: [1], phase: 'p3' })).toContain('No egg damage in scope')
    expect(render(byLabel('Blight Vein'), empty)).toContain('No Blight Vein overlap')
    expect(render(byLabel('Malice Kicks'), empty)).toContain('No Malice in scope')
    expect(render(byLabel('Wardens'), empty)).toContain('No Warden pull in scope')
    expect(render(byLabel('Avoidables', p2Panels), empty)).toContain('No avoidable Phase 2 hit')
    expect(render(byLabel('Burn'), empty)).toContain('No pull in scope reached Phase 3')
    expect(render(byLabel('Echo Kicks'), empty)).toContain('No Vicious Echoes in scope')
    expect(render(byLabel('Avoidables', p3Panels), empty)).toContain('No avoidable Phase 3 hit')
    expect(render(byLabel('Assignments'))).toContain('No assignments yet')
  })

  it('checks a saved assignments note, and gives its Shattering groups to the soak check', () => {
    const note = [
      'Sides',
      'Left: Brakka Mirelle Oduya Quillon',
      'Right: Ysolde Sèverine Tavish Kestrel',
      'Doomscale egg: Quillon',
      'intstart',
      'Oduya',
      'intend',
      'Intermission',
      '{star} Brakka Quillon',
      '{circle} Mirelle Sèverine Ysolde',
      '{diamond} Tavish',
    ].join('\n')
    const store = new Map([['dd:assignments.note', JSON.stringify({ text: note, uses: {} })]])
    const previous = globalThis.localStorage
    globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: () => {}, removeItem: () => {} } as unknown as Storage
    try {
      const html = render(p2Panels.find((p) => p.label === 'Assignments')!.Panel)
      expect(html).toContain('1 on the other side')
      expect(html).toContain('Doomscale eggs')
      // pull 2's kick came after its called wipe, so only pull 3's casts count by default
      expect(html).toContain('kicked by someone else')
      expect(render(intermissionPanels[0].Panel)).toContain('Groups from the P2 assignments note')
    } finally {
      globalThis.localStorage = previous
    }
  })
})
