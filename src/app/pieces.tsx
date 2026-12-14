/**
 * Small report-aware pieces every panel uses (spec screens.md 1.6): a player by id, the
 * deaths badge, the moment line of a drill-down, a few shared texts. Built on `src/ui`.
 */
import type { ReactNode } from 'react'
import type { BossScreens, ScopeLimitText } from '../contracts/boss'
import type { Moment, Player, Report } from '../contracts/report'
import type { Scope } from '../contracts/scope'
import { limitsText } from './scope'
import { ExternalLink, Pill, PlayerName } from '../ui'

/** Roster entry of a player id. */
export function playerOf(report: Report, id: number | null | undefined): Player | undefined {
  return id === null || id === undefined ? undefined : report.roster.find((player) => player.id === id)
}

/** Name of a player id; '?' when the roster does not know it. */
export function playerName(report: Report, id: number | null | undefined): string {
  return playerOf(report, id)?.name ?? '?'
}

/** Name of an ability id: the log's name, else the id as text, else 'Unknown' for null. */
export function abilityLabel(report: Report, abilityId: number | null | undefined): string {
  if (abilityId === null || abilityId === undefined) return 'Unknown'
  return report.abilities[abilityId] ?? String(abilityId)
}

/** `mm:ss.mmm` of a moment inside a pull; negative values show as 00:00.000. */
export function formatMoment(t: number): string {
  const ms = Math.max(0, Math.floor(t))
  const pad = (value: number, width: number) => String(value).padStart(width, '0')
  return `${pad(Math.floor(ms / 60_000), 2)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`
}

/** The night's date of a report, `YYYY-MM-DD` (UTC). */
export function nightDate(report: Report): string {
  return new Date(report.log.startedAt || Date.parse(report.log.analyzedAt)).toISOString().slice(0, 10)
}

/**
 * "up to 3 deaths" / "no death limit", with the boss's own limit when it has one ("up to 3
 * deaths and 2 hatched Vipers"), for tiles and empty states (spec screens.md 1.6).
 */
export function deathLimitText(scope: Scope, limit?: ScopeLimitText | null): string {
  return limitsText(scope, limit)
}

/** The label of a phase key ('Phase 2'); the key itself when the boss does not know it. */
export function phaseLabel(screens: BossScreens | null, key: string, form: 'label' | 'short' = 'label'): string {
  const phase = screens?.phases.find((entry) => entry.key === key)
  return phase ? phase[form] : key
}

/** Class-coloured dot and name of a player id. */
export function PlayerLabel(props: { report: Report; id: number | null | undefined; suffix?: ReactNode; dot?: boolean }) {
  const player = playerOf(props.report, props.id)
  return <PlayerName name={player?.name ?? '?'} playerClass={player?.class} suffix={props.suffix} dot={props.dot} />
}

/** "after N deaths"; nothing when no one had died. */
export function DeathsBadge(props: { deathsBefore: number }) {
  if (props.deathsBefore <= 0) return null
  return (
    <Pill size="sm" tone="neutral">
      after {props.deathsBefore} {props.deathsBefore === 1 ? 'death' : 'deaths'}
    </Pill>
  )
}

export interface MomentLineProps {
  report: Report
  moment: Moment
  /** replaces "Pull N" (e.g. "pull 7 · heart #2") */
  label?: ReactNode
  /** false hides the time (lines that stand for a whole pull) */
  showTime?: boolean
  /** show the night tag; pass `useReports().allNights` */
  night?: boolean
  /** text of the night tag instead of the date (the Healers lists use the night's name) */
  nightLabel?: ReactNode
  /** Warcraft Logs links, right-aligned */
  eventsHref?: string
  replayHref?: string
  /** the panel's facts, as pills */
  children?: ReactNode
}

/** One line of a drill-down list. Shows the deaths badge itself. */
export function MomentLine(props: MomentLineProps) {
  const { report, moment } = props
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-sunken px-2.5 py-1.5 text-xs">
      {props.night && (
        <Pill size="sm" tone="neutral">
          {props.nightLabel ?? nightDate(report)}
        </Pill>
      )}
      <span className="font-medium text-ink">{props.label ?? `Pull ${moment.pull}`}</span>
      {props.showTime !== false && <span className="font-mono tabular-nums text-ink-muted">{formatMoment(moment.t)}</span>}
      {props.children}
      <DeathsBadge deathsBefore={moment.deathsBefore} />
      <span className="ml-auto flex items-center gap-2">
        {props.eventsHref && <ExternalLink href={props.eventsHref} title="Events on Warcraft Logs" />}
        {props.replayHref && <ExternalLink href={props.replayHref} title="Replay on Warcraft Logs" />}
      </span>
    </div>
  )
}
