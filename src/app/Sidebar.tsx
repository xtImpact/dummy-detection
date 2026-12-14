/**
 * The sidebar of a log screen (spec screens.md 2.5, architecture 8.3): brand, pull chips,
 * max deaths, called-wipe switch, logs, footer. Below 1100 px it shrinks to a rail of icons.
 */
import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Layers, Link2, ListOrdered, PanelLeftOpen, Radio, ScanEye, X } from 'lucide-react'
import type { StoredLog } from '../contracts/api'
import type { Report } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { IconButton, Pill, Stepper, Switch, ToggleChip, cx, formatDuration, formatPercent } from '../ui'
import { ArchiveLine } from './ArchiveLine'
import { useMediaQuery, useNow } from './hooks'
import { ALL_NIGHTS, openLogRoute, type LogRoute } from './route'
import { bestWipe, pullSelectionText, toggleChip } from './selection'
import { useShell } from './shellContext'
import { displayName, isoDate, pullCountText, sinceLastPullMs, timeSinceText } from './texts'
import { MAX_DEATHS_LIMIT, MAX_LIMIT_LIMIT } from '../contracts/scope'
import { screensOf } from '../bosses/screens'

export interface SidebarProps {
  route: LogRoute
  reports: readonly Report[]
  setScope: (patch: Partial<Scope>) => void
  onChipTouched: () => void
}

export function Sidebar(props: SidebarProps) {
  const narrow = useMediaQuery('(max-width: 1099px)')
  const [overlay, setOverlay] = useState(false)
  if (!narrow) {
    return (
      <aside className="sticky top-0 h-screen w-72 shrink-0 overflow-y-auto border-r border-line bg-sunken">
        <SidebarBody {...props} />
      </aside>
    )
  }
  return (
    <>
      <Rail route={props.route} onExpand={() => setOverlay(true)} />
      {overlay && (
        <div className="fixed inset-0 z-40 flex" onMouseDown={(event) => event.target === event.currentTarget && setOverlay(false)}>
          <aside className="relative h-full w-72 overflow-y-auto border-r border-line bg-sunken shadow-[var(--shadow-pop)]">
            <span className="absolute right-2 top-3">
              <IconButton icon={X} label="Close the sidebar" onClick={() => setOverlay(false)} />
            </span>
            <SidebarBody {...props} />
          </aside>
          <div className="flex-1 bg-night/50" onMouseDown={() => setOverlay(false)} />
        </div>
      )}
    </>
  )
}

function Rail({ route, onExpand }: { route: LogRoute; onExpand: () => void }) {
  const shell = useShell()
  return (
    <aside className="sticky top-0 flex h-screen w-14 shrink-0 flex-col items-center gap-2 border-r border-line bg-sunken py-3">
      <IconButton icon={ScanEye} label="Home" onClick={() => shell.goHome()} />
      <IconButton icon={PanelLeftOpen} label="Pulls, filters and logs" onClick={onExpand} />
      <IconButton icon={Link2} label="Connect a log" onClick={shell.openConnect} />
      <IconButton
        icon={Layers}
        label="All raid nights"
        active={route.log === ALL_NIGHTS}
        onClick={() => shell.go(openLogRoute(ALL_NIGHTS, shell.bossId))}
      />
      {shell.state.followed && (
        <IconButton
          icon={Radio}
          label="Followed live log"
          active={route.log === shell.state.followed.code}
          onClick={() => shell.go(openLogRoute(shell.state.followed!.code, shell.bossId))}
        />
      )}
    </aside>
  )
}

function SidebarBody({ route, reports, setScope, onChipTouched }: SidebarProps) {
  const shell = useShell()
  const compare = route.view.category === 'compare'
  const limit = screensOf(route.boss)?.scopeLimit
  return (
    <div className="flex min-h-full flex-col gap-5 p-4">
      <button type="button" onClick={() => shell.goHome()} className="flex items-center gap-2.5 text-left">
        <span className="grid size-9 place-items-center rounded-lg border border-accent/40 bg-accent/12 text-accent">
          <ScanEye size={19} />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="font-semibold text-ink">Dummy Detector</span>
          <span className="text-xs text-ink-muted">{shell.bossName} Edition</span>
        </span>
      </button>

      {!compare && (
        <section className="flex flex-col gap-3">
          <PullBlock route={route} reports={reports} setScope={setScope} onChipTouched={onChipTouched} />
          <Stepper
            label="Max deaths"
            value={route.scope.maxDeaths}
            min={0}
            max={MAX_DEATHS_LIMIT}
            allowAny
            onChange={(maxDeaths) => setScope({ maxDeaths })}
          />
          {limit && (
            <div title={limit.hint}>
              <Stepper
                label={limit.label}
                value={route.scope.maxLimit}
                min={0}
                max={MAX_LIMIT_LIMIT}
                allowAny
                onChange={(maxLimit) => setScope({ maxLimit })}
              />
            </div>
          )}
          <Switch
            label="Stop at called wipe"
            hint="Leave out what happened after the raid leader called the wipe"
            checked={route.scope.stopAtCalledWipe}
            onChange={(stopAtCalledWipe) => setScope({ stopAtCalledWipe })}
          />
        </section>
      )}

      <LogsBlock route={route} />
      <Footer route={route} reports={reports} />
    </div>
  )
}

// ---------------------------------------------------------------- pulls

function PullBlock({ route, reports, setScope, onChipTouched }: SidebarProps) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<number | null>(null)
  if (route.log === ALL_NIGHTS) {
    return (
      <div>
        <h3 className="dd-caps mb-1.5">Pulls</h3>
        <div className="flex items-center gap-2 rounded-md border border-line bg-raised px-3 py-2 text-sm text-ink-muted">
          <ListOrdered size={15} />
          All pulls of {reports.length} {reports.length === 1 ? 'night' : 'nights'}
        </div>
      </div>
    )
  }
  const pulls = reports[0]?.pulls ?? []
  const numbers = pulls.map((pull) => pull.n)
  const selected = route.scope.pulls
  const best = bestWipe(pulls)
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <div>
      <h3 className="dd-caps mb-1.5">Pulls</h3>
      <div className="rounded-md border border-line bg-raised">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink"
        >
          <ListOrdered size={15} className="text-ink-muted" />
          <span className={selected ? 'font-medium text-accent' : undefined}>{pullSelectionText(selected, pulls.length)}</span>
          <Chevron size={15} className="ml-auto text-ink-faint" />
        </button>
        {open && (
          <div className="border-t border-line p-2.5">
            {pulls.length === 0 ? (
              <p className="text-xs text-ink-faint">No pulls yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1">
                {pulls.map((pull) => (
                  <ToggleChip
                    key={pull.n}
                    on={selected?.includes(pull.n) ?? false}
                    mark={pull.kill ? 'kill' : pull.n === best ? 'best' : pull.wipeCalledT !== null ? 'flag' : undefined}
                    title={`Pull ${pull.n} · ${pull.kill ? 'kill' : formatPercent(pull.bossPct, 1)} · ${formatDuration(pull.endMs - pull.startMs)}${
                      pull.n === best ? ' · best wipe' : ''
                    }${pull.wipeCalledT !== null ? ' · wipe called' : ''}`}
                    onToggle={(event) => {
                      const next = toggleChip(selected, { n: pull.n, shift: event.shiftKey, anchor: anchor.current }, numbers)
                      anchor.current = next.anchor
                      onChipTouched()
                      setScope({ pulls: next.pulls })
                    }}
                  >
                    {pull.n}
                  </ToggleChip>
                ))}
              </div>
            )}
            <div className="mt-2 flex items-center justify-between text-xs text-ink-faint">
              <span>Shift-click picks a run</span>
              {selected && (
                <button
                  type="button"
                  className="text-accent hover:underline"
                  onClick={() => {
                    anchor.current = null
                    onChipTouched()
                    setScope({ pulls: null })
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- logs

function LogsBlock({ route }: { route: LogRoute }) {
  const shell = useShell()
  const { state, session } = shell
  const now = useNow(30_000)
  const logs = state.list ?? []
  const followed = state.followed
  const followedLog = followed ? logs.find((log) => log.code === followed.code) : undefined
  const remove = (code: string) =>
    void session.remove(code).then((deleted) => {
      if (deleted && route.log === code) shell.goHome({ replace: true })
    })

  return (
    <section className="flex flex-col gap-2">
      <h3 className="dd-caps">Logs</h3>
      <button
        type="button"
        onClick={shell.openConnect}
        className="flex items-center justify-center gap-2 rounded-md border border-accent/45 bg-accent/14 px-3 py-2 text-sm font-medium text-ink transition-colors hover:bg-accent/22"
      >
        <Link2 size={15} className="text-accent" />
        Connect a log
      </button>

      {followed && (
        <div
          className={cx(
            'rounded-md border px-3 py-2',
            route.log === followed.code ? 'border-accent/50 bg-accent/10' : 'border-line bg-raised',
          )}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shell.go(openLogRoute(followed.code, shell.bossId))}
              className="flex min-w-0 flex-1 flex-col text-left"
            >
              <span className="flex items-center gap-2 text-sm">
                {followed.status.live ? (
                  <Pill tone="good" size="sm" dot>
                    Live
                  </Pill>
                ) : (
                  <Pill tone="warn" size="sm">
                    Ended
                  </Pill>
                )}
                <span className="tabular-nums text-ink">{pullCountText(followed.status.pulls)}</span>
              </span>
              <span className="truncate text-xs text-ink-muted">{displayName(followedLog ?? followed.status)}</span>
              <span className="text-xs text-ink-faint">
                {followed.status.live ? 'last pull ' : 'ended '}
                {timeSinceText(sinceLastPullMs(followed.status, now))}
              </span>
            </button>
            <IconButton
              icon={X}
              size="sm"
              label="Stop following this log"
              onClick={() => {
                session.stopFollowing()
                if (route.log === followed.code) shell.goHome()
              }}
            />
          </div>
        </div>
      )}

      {logs.length > 0 && (
        <button
          type="button"
          onClick={() => shell.go(openLogRoute(ALL_NIGHTS, shell.bossId))}
          className={cx(
            'flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors',
            route.log === ALL_NIGHTS ? 'border-accent/50 bg-accent/10 text-ink' : 'border-transparent text-ink-muted hover:bg-raised hover:text-ink',
          )}
        >
          <Layers size={15} />
          All raid nights
          <span className="ml-auto tabular-nums text-ink-faint">{logs.reduce((sum, log) => sum + log.pulls, 0)}</span>
        </button>
      )}

      {state.list === null && state.listLoading && <p className="px-1 text-xs text-ink-faint">Loading the stored logs…</p>}
      {state.listError && <p className="px-1 text-xs text-bad">{state.listError}</p>}

      {logs.map((log) => (
        <LogRow
          key={log.code}
          log={log}
          now={now}
          current={route.log === log.code}
          onOpen={() => shell.go(openLogRoute(log.code, log.bossId || shell.bossId))}
          onPin={(pinned) => void session.pin(log.code, pinned)}
          onDelete={() => remove(log.code)}
        />
      ))}
    </section>
  )
}

function LogRow(props: {
  log: StoredLog
  now: number
  current: boolean
  onOpen: () => void
  onPin: (pinned: boolean) => void
  onDelete: () => void
}) {
  const { log } = props
  return (
    <div className={cx('rounded-md border px-3 pb-1 pt-2', props.current ? 'border-accent/50 bg-accent/10' : 'border-line bg-panel')}>
      <button type="button" onClick={props.onOpen} className="flex w-full flex-col text-left">
        <span className="flex items-center justify-between text-sm">
          <span className="font-medium tabular-nums text-ink">{isoDate(log.startedAt)}</span>
          <span className="tabular-nums text-ink-muted">{pullCountText(log.pulls)}</span>
        </span>
        <span className="truncate text-xs text-ink-muted">{displayName(log)}</span>
      </button>
      <ArchiveLine log={log} now={props.now} onPin={props.onPin} onDelete={props.onDelete} className="mt-0.5" />
    </div>
  )
}

// ---------------------------------------------------------------- footer

function Footer({ route, reports }: { route: LogRoute; reports: readonly Report[] }) {
  const { state } = useShell()
  const followed = state.followed
  const liveOnScreen = followed && followed.code === route.log ? reports[0] : undefined
  const times = (state.list ?? []).map((log) => Date.parse(log.analyzedAt)).filter(Number.isFinite)
  const analysed = liveOnScreen
    ? Date.parse(liveOnScreen.log.analyzedAt)
    : times.length > 0
      ? Math.max(...times)
      : Number.NaN
  const sync = followed?.status.live === true
  return (
    <footer className="mt-auto flex items-center justify-between border-t border-line pt-3 text-xs text-ink-faint">
      <span className="flex items-center gap-1.5">
        <span className={cx('size-1.5 rounded-full', sync ? 'bg-good' : 'bg-ink-faint')} />
        {sync ? 'Live sync on' : 'Live sync off'}
      </span>
      {Number.isFinite(analysed) && <span title="Newest analysis">analysed {isoDate(analysed)}</span>}
    </footer>
  )
}
