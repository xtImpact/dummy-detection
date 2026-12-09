/**
 * Home screen: the stored raid nights and the connect button (spec screens.md 2.1).
 */
import { ChevronRight, FlaskConical, Layers, Link2, ScanEye, X } from 'lucide-react'
import type { StoredLog } from '../contracts/api'
import { Button, EmptyState, IconButton, Note, Pill, Spinner } from '../ui'
import { ArchiveLine } from './ArchiveLine'
import { ALL_NIGHTS, FIXTURE_LOG, openLogRoute } from './route'
import { useShell } from './shellContext'
import { bestResultText, displayName, longNightDate, pullCountText } from './texts'
import { useNow } from './hooks'

export function Home() {
  const shell = useShell()
  const { state, session } = shell
  const now = useNow(60_000)
  const followed = state.followed
  const logs = orderForHome(state.list ?? [], followed?.code ?? null)
  const errors = [
    { text: state.homeError, clear: () => session.clearHomeError() },
    { text: state.listError, clear: null },
    { text: state.archiveError, clear: () => session.clearArchiveError() },
  ].filter((entry) => entry.text)

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-2xl flex-col px-5 py-14">
      <header className="mb-8 flex flex-col items-center gap-3 text-center">
        <span className="grid size-12 place-items-center rounded-xl border border-accent/40 bg-accent/12 text-accent">
          <ScanEye size={26} />
        </span>
        <h1 className="text-4xl font-bold tracking-tight text-ink">Dummy Detector</h1>
        <p className="text-sm text-ink-muted">{shell.bossName} Edition · who stood in what, and who could have done more</p>
        <Button variant="primary" icon={Link2} onClick={shell.openConnect} className="mt-2">
          Connect a log
        </Button>
      </header>

      {errors.length > 0 && (
        <div className="mb-5 flex flex-col gap-2">
          {errors.map((entry, index) => (
            <div key={index} className="relative">
              <Note tone="bad">{entry.text}</Note>
              {entry.clear && (
                <span className="absolute right-1.5 top-1.5">
                  <IconButton icon={X} size="sm" label="Dismiss" onClick={entry.clear} />
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {state.list === null && state.listLoading ? (
        <div className="flex justify-center py-6">
          <Spinner label="Loading the stored logs…" />
        </div>
      ) : (
        <>
          {logs.length === 0 && state.list !== null && (
            <EmptyState icon={Layers} title="No logs yet">
              Connect a Warcraft Logs report with Mythic {shell.bossName} pulls to get started.
            </EmptyState>
          )}
          {logs.length > 0 && <h2 className="dd-caps mb-2 px-1">Raid nights</h2>}
          <div className="flex flex-col gap-2.5">
            {logs.map((log) => (
              <NightCard
                key={log.code}
                log={log}
                now={now}
                live={followed?.code === log.code && followed.status.live}
              />
            ))}
            {logs.length > 1 && (
              <button
                type="button"
                onClick={() => shell.go(openLogRoute(ALL_NIGHTS, shell.bossId))}
                className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-left transition-colors hover:border-line-strong hover:bg-raised"
              >
                <Layers size={18} className="text-accent" />
                <span className="font-semibold text-ink">All raid nights</span>
                <span className="ml-auto text-sm text-ink-muted tabular-nums">
                  {pullCountText(logs.reduce((sum, log) => sum + log.pulls, 0))}
                </span>
                <ChevronRight size={16} className="text-ink-faint" />
              </button>
            )}
            {shell.dev && logs.length === 0 && (
              <button
                type="button"
                onClick={() => shell.go(openLogRoute(FIXTURE_LOG, shell.bossId))}
                className="flex items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 text-left text-sm text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
              >
                <FlaskConical size={16} className="text-info" />
                <span>Sample log (development only, no server needed)</span>
                <ChevronRight size={16} className="ml-auto text-ink-faint" />
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** The followed live log first, then newest log start first. */
export function orderForHome(logs: readonly StoredLog[], followedCode: string | null): StoredLog[] {
  return [...logs].sort((a, b) => {
    if (a.code === followedCode) return -1
    if (b.code === followedCode) return 1
    return b.startedAt - a.startedAt
  })
}

function NightCard({ log, now, live }: { log: StoredLog; now: number; live: boolean }) {
  const shell = useShell()
  const best = bestResultText(log)
  return (
    <div className="rounded-lg border border-line bg-panel shadow-[var(--shadow-panel)] transition-colors hover:border-line-strong">
      <button
        type="button"
        onClick={() => shell.go(openLogRoute(log.code, log.bossId || shell.bossId))}
        className="flex w-full items-center gap-3 px-4 pb-2.5 pt-3 text-left"
      >
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-2 font-semibold text-ink">
            {longNightDate(log.startedAt)}
            {live && (
              <Pill tone="good" size="sm" dot>
                Live
              </Pill>
            )}
          </span>
          <span className="truncate text-sm text-ink-muted">{displayName(log)}</span>
        </span>
        <span className="ml-auto flex flex-col items-end text-sm tabular-nums">
          <span className="font-medium text-ink">{pullCountText(log.pulls)}</span>
          {best && <span className={best === 'Kill' ? 'text-good' : 'text-ink-muted'}>{best}</span>}
        </span>
        <ChevronRight size={16} className="text-ink-faint" />
      </button>
      <ArchiveLine
        log={log}
        now={now}
        className="border-t border-line px-4 py-1.5"
        onPin={(pinned) => void shell.session.pin(log.code, pinned)}
        onDelete={() => void shell.session.remove(log.code)}
      />
    </div>
  )
}
