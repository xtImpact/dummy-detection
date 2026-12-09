/**
 * The top bar of a log screen, left-aligned (spec screens.md 2.7, architecture 8.2):
 * row 1 names and state pills, row 2 the category switch, row 3 the panels of the category.
 */
import { BarChart3, GitCompareArrows, LayoutDashboard, RefreshCw, Swords } from 'lucide-react'
import type { BossScreens } from '../contracts/boss'
import type { Report } from '../contracts/report'
import { pullInScope } from './scope'
import { Button, Pill, Segmented, Spinner } from '../ui'
import { overviewPanelsOf } from '../overview'
import { compareViews, mechanicsEntry, placesOf } from './places'
import { ALL_NIGHTS, resolveView, type Category, type LogRoute, type RouteMemory, type View } from './route'
import { pullSelectionText } from './selection'
import type { LogView } from './session'
import { useShell } from './shellContext'
import { displayName, totalPulls } from './texts'

export interface TopBarProps {
  route: LogRoute
  screens: BossScreens | null
  reports: readonly Report[]
  view: LogView | undefined
  memory: RouteMemory
  goView: (view: View) => void
  setPhase: (phase: string | null) => void
}

const CATEGORY_ICON = { overview: LayoutDashboard, mechanics: Swords, compare: GitCompareArrows }

export function TopBar({ route, screens, reports, view, memory, goView, setPhase }: TopBarProps) {
  const shell = useShell()
  const { state, session } = shell
  const allNights = route.log === ALL_NIGHTS
  const followed = state.followed
  const liveOnScreen = followed?.code === route.log && followed.status.live
  const fixture = session.isFixture(route.log)
  const storedNights = state.list?.length ?? 0
  const name = allNights
    ? `All raid nights (${storedNights})`
    : view?.connecting && !view.report
      ? 'Connecting…'
      : displayName(reports[0]?.log ?? session.storedLog(route.log) ?? { code: route.log })
  const total = totalPulls(reports)
  const showCheck = !allNights && !fixture && !liveOnScreen && view?.report && !view.checking && !view.connecting
  const bossLabel = screens?.name ?? reports[0]?.boss.name ?? route.boss

  return (
    <header className="flex flex-col items-start gap-3 border-b border-line px-6 pb-3 pt-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="text-base">
          <span className="text-ink-muted">{bossLabel} Mythic</span>
          <span className="mx-1.5 text-ink-faint">/</span>
          <span className="font-semibold text-ink">{name}</span>
        </h1>
        {reports.length > 0 && <Pill tone="accent">{total === 1 ? '1 pull' : `${total} pulls`}</Pill>}
        {liveOnScreen && (
          <Pill tone="good" dot>
            Live
          </Pill>
        )}
        {view?.checking && (
          <Pill tone="info" icon={RefreshCw}>
            Checking for new pulls
          </Pill>
        )}
        {view?.updating && (
          <Pill tone="info">
            <Spinner size={11} /> Updating the analysis
          </Pill>
        )}
        {route.view.category !== 'compare' && route.scope.pulls && reports[0] && (
          <Pill tone="warn">{pullSelectionText(route.scope.pulls, reports[0].pulls.length)}</Pill>
        )}
        {showCheck && (
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => void session.check(route.log)}>
            Check for new pulls
          </Button>
        )}
      </div>

      <Segmented<Category>
        size="lg"
        ariaLabel="Category"
        value={route.view.category}
        onChange={(category) => goView(resolveView(category, [], placesOf(route.boss), memory))}
        options={(['overview', 'mechanics', 'compare'] as const).map((category) => ({
          value: category,
          label: category === 'overview' ? 'Overview' : category === 'mechanics' ? 'Mechanics' : 'Compare',
          icon: CATEGORY_ICON[category],
        }))}
      />

      <PanelRow route={route} screens={screens} reports={reports} memory={memory} goView={goView} setPhase={setPhase} />
    </header>
  )
}

function PanelRow({ route, screens, reports, memory, goView, setPhase }: Omit<TopBarProps, 'view'>) {
  const current = route.view
  if (current.category === 'overview') {
    const panels = overviewPanelsOf(screens)
    const panel = panels.find((entry) => entry.slug === current.panel)
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Segmented
          variant="tabs"
          ariaLabel="Overview panel"
          value={current.panel}
          onChange={(slug) => goView({ category: 'overview', panel: slug })}
          options={panels.map((entry) => ({ value: entry.slug, label: entry.label }))}
        />
        {panel?.phaseFilter && screens && (
          <span className="flex items-center gap-2">
            <span className="dd-caps">Phase</span>
            <Segmented
              size="sm"
              ariaLabel="Phase filter"
              value={route.scope.phase ?? 'all'}
              onChange={(value) => setPhase(value === 'all' ? null : value)}
              options={[{ value: 'all', label: 'All' }, ...screens.phases.map((phase) => ({ value: phase.key, label: phase.short }))]}
            />
          </span>
        )}
      </div>
    )
  }
  if (current.category === 'mechanics') {
    const phases = screens?.mechanics ?? []
    const reached = new Set<string>()
    for (const report of reports) {
      for (const pull of report.pulls) {
        if (pullInScope(pull, route.scope)) for (const phase of pull.phases) reached.add(phase.key)
      }
    }
    const entry = mechanicsEntry(screens, current.phase)
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {phases.length > 0 && (
          <Segmented
            size="sm"
            ariaLabel="Phase"
            value={current.phase}
            onChange={(phase) => goView(resolveView('mechanics', [phase], placesOf(route.boss), memory))}
            options={phases.map((item) => {
              const def = screens?.phases.find((phase) => phase.key === item.phase)
              return {
                value: item.phase,
                label: def?.short ?? item.phase,
                dimmed: reports.length > 0 && !reached.has(item.phase),
                title: reports.length > 0 && !reached.has(item.phase) ? 'No shown pull reached this phase' : def?.label,
              }
            })}
          />
        )}
        {entry && entry.panels.length > 0 && (
          <Segmented
            variant="tabs"
            ariaLabel="Mechanics panel"
            value={current.panel}
            onChange={(slug) => goView({ category: 'mechanics', phase: current.phase, panel: slug })}
            options={entry.panels.map((panel) => ({ value: panel.slug, label: panel.label }))}
          />
        )}
      </div>
    )
  }
  if (compareViews.length === 0) return null
  return (
    <Segmented
      variant="tabs"
      ariaLabel="Compare view"
      value={current.view}
      onChange={(slug) => goView({ category: 'compare', view: slug })}
      options={compareViews.map((entry) => ({ value: entry.slug, label: entry.label, icon: BarChart3 }))}
    />
  )
}
