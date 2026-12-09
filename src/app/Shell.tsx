/**
 * The app shell: route ⇄ screen, the providers panels read, and the log screen layout
 * (architecture 8, spec screens.md 2).
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Layers, Link2, Swords, X } from 'lucide-react'
import type { Report } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { Button, EmptyState, IconButton, Note, Spinner } from '../ui'
import { ConnectDialog } from './ConnectDialog'
import { AppLinksProvider, ReportsProvider, ScopeProvider, type AppLinks } from './context'
import { ErrorBoundary } from './ErrorBoundary'
import { Home } from './Home'
import { setHash, useHash } from './hooks'
import { LiveStrip } from './LiveStrip'
import { BOSS_IDS, compareView, mechanicsEntry, overviewPanel, placesOf, screensFor } from './places'
import {
  ALL_NIGHTS,
  emptyMemory,
  formatRoute,
  parseHash,
  remember,
  resolveRoute,
  type LogRoute,
  type Route,
  type RouteMemory,
  type View,
} from './route'
import type { Session } from './session'
import { ShellContext, useShell, type ShellApi } from './shellContext'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

const Showcase = lazy(() => import('../ui/Showcase').then((module) => ({ default: module.Showcase })))
const SHOWCASE_HASH = '#/ui'

export function App({ session, dev }: { session: Session; dev: boolean }) {
  const state = useSyncExternalStore(session.subscribe, session.getState)
  const hash = useHash()
  const memory = useRef<RouteMemory>(emptyMemory())
  const [connectOpen, setConnectOpen] = useState(false)
  const showcase = dev && hash === SHOWCASE_HASH

  const route = useMemo(
    () => resolveRoute(parseHash(hash), { bosses: BOSS_IDS, places: placesOf, memory: memory.current, dev }),
    [hash, dev],
  )
  const canonical = formatRoute(route)
  const bossId = route.kind === 'log' ? route.boss : (BOSS_IDS[0] ?? '')
  const bossName = screensFor(bossId)?.name ?? 'the boss'

  const shell: ShellApi = useMemo(
    () => ({
      session,
      state,
      dev,
      bossId,
      bossName,
      go: (next: Route, options?: { replace?: boolean }) => setHash(formatRoute(next), options?.replace),
      goHome: (options?: { replace?: boolean }) => setHash('#/', options?.replace),
      openConnect: () => setConnectOpen(true),
    }),
    [session, state, dev, bossId, bossName],
  )

  // the address always shows the place on screen
  useEffect(() => {
    if (!showcase && canonical !== hash) setHash(canonical, true)
  }, [canonical, hash, showcase])

  useEffect(() => {
    if (route.kind === 'log') memory.current = remember(memory.current, route.view)
  }, [route])

  useEffect(() => {
    void session.loadList()
  }, [session])

  const logCode = route.kind === 'log' ? route.log : null
  useEffect(() => {
    if (!logCode) return
    if (logCode === ALL_NIGHTS) void session.loadAllNights()
    else void session.open(logCode)
  }, [logCode, session])

  useEffect(() => {
    document.title = route.kind === 'log' ? `Dummy Detector – ${bossName} Edition` : 'Dummy Detector'
  }, [route.kind, bossName])

  // "Follow latest pull": the selection is the newest pull of the followed log on screen
  const followed = state.followed
  const followedReport = followed ? state.views[followed.code]?.report : undefined
  useEffect(() => {
    if (route.kind !== 'log' || !followed?.followLatest || followed.code !== route.log || !followedReport?.pulls.length) return
    const latest = Math.max(...followedReport.pulls.map((pull) => pull.n))
    const pulls = route.scope.pulls
    if (pulls?.length === 1 && pulls[0] === latest) return
    shell.go({ ...route, scope: { ...route.scope, pulls: [latest] } }, { replace: true })
  }, [route, followed, followedReport, shell])

  if (showcase) {
    return (
      <Suspense fallback={<Spinner label="Loading the UI showcase…" />}>
        <Showcase />
      </Suspense>
    )
  }

  return (
    <ShellContext.Provider value={shell}>
      {route.kind === 'home' ? <Home /> : <LogScreen route={route} memory={memory.current} />}
      {connectOpen && (
        <ConnectDialog
          initialCode={route.kind === 'log' && route.log !== ALL_NIGHTS && !session.isFixture(route.log) ? route.log : ''}
          onClose={() => setConnectOpen(false)}
        />
      )}
    </ShellContext.Provider>
  )
}

function LogScreen({ route, memory }: { route: LogRoute; memory: RouteMemory }) {
  const shell = useShell()
  const { state, session } = shell
  const screens = screensFor(route.boss)
  const allNights = route.log === ALL_NIGHTS
  const view = allNights ? undefined : state.views[route.log]
  const reports: Report[] = useMemo(
    () => (allNights ? session.allNightReports() : view?.report ? [view.report] : []),
    // `state.views` changes whenever a report arrives
    [allNights, view?.report, state.views, state.list],
  )
  const followed = state.followed
  const followedOnScreen = followed && followed.code === route.log ? followed : null

  const setScope = (patch: Partial<Scope>) => shell.go({ ...route, scope: { ...route.scope, ...patch } }, { replace: true })
  const goView = (next: View) => shell.go({ ...route, view: next })
  const phaseFilter = route.view.category === 'overview' && overviewPanel(screens, route.view.panel)?.phaseFilter === true
  const scope: Scope = useMemo(
    () => ({ ...route.scope, pulls: allNights ? null : route.scope.pulls, phase: phaseFilter ? route.scope.phase : null }),
    [route.scope, allNights, phaseFilter],
  )
  const links: AppLinks = useMemo(
    () => ({
      panelHref: (target, options) =>
        formatRoute({
          ...route,
          log: options.log ?? route.log,
          view: target,
          scope: { ...route.scope, pulls: options.pulls ? [...options.pulls] : null },
        }),
    }),
    [route],
  )
  const open = useMemo(() => ({ reports, allNights, screens }), [reports, allNights, screens])

  return (
    <div className="flex min-h-screen">
      <Sidebar
        route={route}
        reports={reports}
        setScope={setScope}
        onChipTouched={() => followedOnScreen && session.setFollowLatest(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          route={route}
          screens={screens}
          reports={reports}
          view={view}
          memory={memory}
          goView={goView}
          setPhase={(phase) => setScope({ phase })}
        />
        {followedOnScreen && <LiveStrip followed={followedOnScreen} />}
        <main className="flex flex-1 flex-col gap-4 px-6 py-5">
          {view?.error && <Note tone="bad">{view.error}</Note>}
          {allNights && state.allNights.error && <Note tone="bad">{state.allNights.error}</Note>}
          {state.archiveError && (
            <div className="relative">
              <Note tone="bad">{state.archiveError}</Note>
              <span className="absolute right-1.5 top-1.5">
                <IconButton icon={X} size="sm" label="Dismiss" onClick={() => session.clearArchiveError()} />
              </span>
            </div>
          )}
          <ReportsProvider value={open}>
            <ScopeProvider value={scope}>
              <AppLinksProvider value={links}>
                {reports.length === 0 ? <Waiting route={route} /> : <Content route={route} />}
              </AppLinksProvider>
            </ScopeProvider>
          </ReportsProvider>
        </main>
      </div>
    </div>
  )
}

function Waiting({ route }: { route: LogRoute }) {
  const shell = useShell()
  const { state } = shell
  const view = state.views[route.log]
  if (route.log === ALL_NIGHTS) {
    if (state.allNights.loading || (state.list === null && state.listLoading)) return <Centered text="Loading every stored night…" />
    if (state.list === null && state.listError) return <Note tone="bad">{state.listError}</Note>
    return (
      <EmptyState
        icon={Layers}
        title="No stored nights"
        action={
          <Button variant="primary" icon={Link2} onClick={shell.openConnect}>
            Connect a log
          </Button>
        }
      >
        Connect a Warcraft Logs report to see its pulls here.
      </EmptyState>
    )
  }
  if (view?.connecting) return <Centered text="Connecting to the report and analysing its pulls…" />
  if (state.list === null && state.listError) return <Note tone="bad">{state.listError}</Note>
  return <Centered text="Loading the log…" />
}

function Centered({ text }: { text: string }) {
  return (
    <div className="flex justify-center py-16">
      <Spinner label={text} />
    </div>
  )
}

function Content({ route }: { route: LogRoute }) {
  const screens = screensFor(route.boss)
  const current = route.view
  if (current.category === 'overview') {
    const panel = overviewPanel(screens, current.panel)
    if (!panel) return <EmptyState title="Nothing here">This Overview panel does not exist.</EmptyState>
    return (
      <ErrorBoundary key={panel.slug} what={panel.label}>
        <panel.Panel />
      </ErrorBoundary>
    )
  }
  if (current.category === 'mechanics') {
    const entry = mechanicsEntry(screens, current.phase)
    const panel = entry?.panels.find((item) => item.slug === current.panel)
    const Summary = entry?.Summary
    return (
      <>
        {Summary && (
          <ErrorBoundary key={`summary:${current.phase}`} what="The phase summary">
            <Summary />
          </ErrorBoundary>
        )}
        {panel ? (
          <ErrorBoundary key={`${current.phase}/${panel.slug}`} what={panel.label}>
            <panel.Panel />
          </ErrorBoundary>
        ) : (
          <EmptyState icon={Swords} title="No panels for this phase yet">
            The mechanics of this phase have no screen so far.
          </EmptyState>
        )}
      </>
    )
  }
  const compare = compareView(current.view)
  if (!compare) {
    return (
      <EmptyState title="Compare is not ready yet">
        The comparison views have not been added to this build so far.
      </EmptyState>
    )
  }
  return (
    <ErrorBoundary key={compare.slug} what={compare.label}>
      <compare.View />
    </ErrorBoundary>
  )
}
