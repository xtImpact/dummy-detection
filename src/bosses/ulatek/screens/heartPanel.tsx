/** Overview / Heart (spec screens.md 3.3): damage on the heart and how fast players switched. */
import { useState } from 'react'
import { ChevronDown, ChevronRight, Clock, Heart as HeartIcon, Percent, Swords } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { raidDamageLink, replayLink } from '../../../app/links'
import { abilityLabel, MomentLine, PlayerLabel, playerOf } from '../../../app/pieces'
import { Count, playerColumn } from '../../../panels'
import {
  Card,
  DataTable,
  EmptyState,
  IconButton,
  Kpi,
  KpiGrid,
  Note,
  Pill,
  Segmented,
  cx,
  formatDamage,
  formatPercent,
  toneText,
  type Column,
} from '../../../ui'
import { PHASES } from '../definition'
import type { HeartPlayer, HeartWindow } from '../engine/heart'
import {
  deathSharePct,
  delayTone,
  entryOf,
  formatDelay,
  heartEntries,
  heartRanking,
  heartShareTone,
  heartTiles,
  selectHeartWindows,
  windowHeartShare,
  type HeartEntry,
  type HeartRankRow,
  type WindowInScope,
} from './heartSelect'

const ROW_GOOD_DELAY_MS = 1000
const TILE_GOOD_DELAY_MS = 1200
const OTHER_WARN_ABOVE = 1_000_000

const phaseShort = (key: string) => PHASES.find((phase) => phase.key === key)?.short ?? key
const seconds = (ms: number, decimals = 1) => `${(ms / 1000).toFixed(decimals)} s`

function windowLabel(window: HeartWindow) {
  return `pull ${window.pull} · heart #${window.window}`
}

function DeathPill(props: { row: HeartPlayer; window: HeartWindow }) {
  if (props.row.diedAfterMs === null) return null
  return (
    <Pill size="sm" tone="bad">
      died at +{seconds(props.row.diedAfterMs)} ({deathSharePct(props.row.diedAfterMs, props.window.durationMs)}% of the
      window)
    </Pill>
  )
}

/** Switch delay with "first" and the spell, else dead / no direct cast / nothing. */
function SwitchFacts(props: { entry: HeartEntry }) {
  const { row, report } = props.entry
  if (row.switch) {
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <Pill size="sm" tone={delayTone(row.switch.delayMs, ROW_GOOD_DELAY_MS)}>
          {formatDelay(row.switch.delayMs)}
          {row.switch.delayMs === 0 && ' · first'}
        </Pill>
        <span className="text-xs text-ink-muted">
          {abilityLabel(report, row.switch.abilityId)}
          {row.switch.kind === 'aoe' && ' (area/cone)'}
        </span>
      </span>
    )
  }
  if (row.deadAtStart) return <Pill size="sm">dead</Pill>
  if (props.entry.noDirectCast) {
    return (
      <Pill size="sm" tone="bad">
        no direct cast on the heart
      </Pill>
    )
  }
  return <span className="text-ink-faint">–</span>
}

function windowLinks(entry: { report: WindowInScope['report']; window: HeartWindow }) {
  const { report, window } = entry
  return {
    eventsHref: raidDamageLink(report, window.pull, window.t, window.t + window.durationMs),
    replayHref: replayLink(report, window.pull, window.t),
  }
}

// ---------------------------------------------------------------- player ranking

function DelayCell(props: { row: HeartRankRow }) {
  const { row } = props
  if (row.averageDelayMs === null) {
    return row.noDirectCast > 0 ? (
      <Pill size="sm" tone="bad">
        {row.noDirectCast}× no direct cast
      </Pill>
    ) : (
      <span className="text-ink-faint">–</span>
    )
  }
  const extras: string[] = []
  if (row.firsts > 0) extras.push(`${row.firsts}× first`)
  if (row.maxDelayMs !== null) extras.push(`max ${formatDelay(row.maxDelayMs)}`)
  if (row.noDirectCast > 0) extras.push(`${row.noDirectCast}× no direct cast`)
  return (
    <div className="flex flex-col items-end">
      <span className={cx('font-medium', toneText[delayTone(row.averageDelayMs, ROW_GOOD_DELAY_MS)])}>
        {formatDelay(row.averageDelayMs)}
      </span>
      {extras.length > 0 && <span className="text-[11px] text-ink-muted">{extras.join(' · ')}</span>}
    </div>
  )
}

function EntryLine(props: { entry: HeartEntry; night: boolean }) {
  const { entry } = props
  const { row, window, report } = entry
  return (
    <MomentLine report={report} moment={window} label={windowLabel(window)} night={props.night} {...windowLinks(entry)}>
      <SwitchFacts entry={entry} />
      <DeathPill row={row} window={window} />
      <Pill size="sm" tone="info">
        {formatDamage(row.effective)} total
      </Pill>
      <span className="text-ink-muted">
        heart {formatDamage(row.heart)} ({formatPercent(row.heartShare)}) · boss {formatDamage(row.boss)}
      </span>
      {row.other > 0 && <span className="text-ink-muted">other {formatDamage(row.other)}</span>}
      {row.debrisHits > 0 && (
        <Pill size="sm" tone="warn">
          {row.debrisHits}× debris
        </Pill>
      )}
    </MomentLine>
  )
}

function PlayerRanking(props: { rows: HeartRankRow[]; night: boolean }) {
  const columns: Column<HeartRankRow>[] = [
    playerColumn(),
    { key: 'windows', header: 'Windows', align: 'right', sortValue: (row) => row.windows, render: (row) => <Count value={row.windows} /> },
    { key: 'delay', header: 'Avg switch', align: 'right', sortValue: (row) => row.averageDelayMs, sortFirst: 'asc', render: (row) => <DelayCell row={row} /> },
    { key: 'heart', header: 'Heart (2×)', align: 'right', sortValue: (row) => row.heart, render: (row) => formatDamage(row.heart) },
    { key: 'raw', header: 'Raw heart', align: 'right', sortValue: (row) => row.rawHeart, render: (row) => formatDamage(row.rawHeart) },
    { key: 'boss', header: 'Boss (1×)', align: 'right', sortValue: (row) => row.boss, render: (row) => formatDamage(row.boss) },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (row) => row.total,
      render: (row) => <span className="font-semibold text-ink">{formatDamage(row.total)}</span>,
    },
    {
      key: 'perWindow',
      header: 'Per window',
      align: 'right',
      sortValue: (row) => row.averagePerWindow,
      render: (row) => <span className="text-info">{formatDamage(row.averagePerWindow)}</span>,
    },
    {
      key: 'share',
      header: 'Heart share',
      align: 'right',
      sortValue: (row) => row.heartShare,
      render: (row) => <span className={toneText[heartShareTone(row.heartShare)]}>{formatPercent(row.heartShare)}</span>,
    },
    {
      key: 'other',
      header: 'Debris / adds',
      align: 'right',
      sortValue: (row) => row.other,
      render: (row) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          {row.debrisHits > 0 && (
            <Pill size="sm" tone="warn">
              {row.debrisHits}× debris
            </Pill>
          )}
          {row.other > 0 ? (
            <span className={row.other > OTHER_WARN_ABOVE ? 'text-warn' : 'text-ink-muted'}>{formatDamage(row.other)}</span>
          ) : (
            <span className="text-ink-faint">–</span>
          )}
        </span>
      ),
    },
  ]
  return (
    <DataTable
      columns={columns}
      rows={props.rows}
      rowKey={(row) => row.key}
      dense
      renderDetail={(row) => (
        <div className="flex max-h-96 flex-col gap-1.5 overflow-auto">
          {row.entries.map((entry, index) => (
            <EntryLine key={index} entry={entry} night={props.night} />
          ))}
        </div>
      )}
    />
  )
}

// ---------------------------------------------------------------- by pull / window

function WindowPlayers(props: { item: WindowInScope }) {
  const { report, window } = props.item
  const entries = window.players.map((row) => entryOf(report, window, row))
  const columns: Column<HeartEntry>[] = [
    {
      key: 'player',
      header: 'Player',
      sortValue: (entry) => playerOf(report, entry.row.player)?.name ?? '',
      sortFirst: 'asc',
      render: (entry) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <PlayerLabel report={report} id={entry.row.player} />
          <DeathPill row={entry.row} window={window} />
        </span>
      ),
    },
    { key: 'switch', header: 'Switch and first spell', sortValue: (entry) => entry.row.switch?.delayMs, sortFirst: 'asc', render: (entry) => <SwitchFacts entry={entry} /> },
    { key: 'heart', header: 'Heart (2×)', align: 'right', sortValue: (entry) => entry.row.heart, render: (entry) => formatDamage(entry.row.heart) },
    { key: 'boss', header: 'Boss (1×)', align: 'right', sortValue: (entry) => entry.row.boss, render: (entry) => formatDamage(entry.row.boss) },
    { key: 'total', header: 'Total', align: 'right', sortValue: (entry) => entry.row.effective, render: (entry) => formatDamage(entry.row.effective) },
    { key: 'share', header: 'Heart share', align: 'right', sortValue: (entry) => entry.row.heartShare, render: (entry) => formatPercent(entry.row.heartShare) },
    {
      key: 'other',
      header: 'Other targets',
      align: 'right',
      sortValue: (entry) => entry.row.other,
      render: (entry) => (entry.row.other > 0 ? formatDamage(entry.row.other) : <span className="text-ink-faint">–</span>),
    },
  ]
  return <DataTable columns={columns} rows={entries} rowKey={(entry) => entry.row.player} dense stickyHeader={false} />
}

function WindowList(props: { windows: WindowInScope[]; night: boolean }) {
  const [open, setOpen] = useState<Set<number>>(new Set())
  const toggle = (index: number) => {
    const next = new Set(open)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setOpen(next)
  }
  return (
    <div className="flex flex-col gap-1.5">
      {props.windows.map((item, index) => {
        const { report, window } = item
        return (
          <div key={index} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1">
              <IconButton
                icon={open.has(index) ? ChevronDown : ChevronRight}
                label={open.has(index) ? 'Hide the players' : 'Show the players'}
                size="sm"
                onClick={() => toggle(index)}
                aria-expanded={open.has(index)}
              />
              <div className="min-w-0 flex-1">
              <MomentLine report={report} moment={window} label={windowLabel(window)} night={props.night} {...windowLinks(item)}>
                <span className="text-ink-muted">{seconds(window.durationMs)}</span>
                <Pill size="sm" tone="info">
                  {phaseShort(window.phase)}
                </Pill>
                <Pill size="sm" tone="info">
                  {formatDamage(window.totals.effective)} total
                </Pill>
                <Pill size="sm" tone={heartShareTone(windowHeartShare(window))}>
                  {formatPercent(windowHeartShare(window))} on the heart
                </Pill>
                {window.firstSwitch && (
                  <Pill size="sm" tone="good">
                    first: <PlayerLabel report={report} id={window.firstSwitch.player} dot={false} /> (
                    {abilityLabel(report, window.firstSwitch.abilityId)})
                  </Pill>
                )}
                {window.totals.debrisHits > 0 && (
                  <Pill size="sm" tone="warn">
                    {window.totals.debrisHits}× debris
                  </Pill>
                )}
              </MomentLine>
              </div>
            </div>
            {open.has(index) && (
              <div className="ml-8 rounded-md border border-line">
                <WindowPlayers item={item} />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- the panel

type HeartView = 'players' | 'windows'

export function HeartPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const [view, setView] = useState<HeartView>('players')
  const windows = selectHeartWindows(reports, scope)

  if (windows.length === 0) {
    return (
      <Card>
        <EmptyState icon={HeartIcon} title="No heart window in scope">
          None of the chosen pulls reached a heart window within the death and Viper limits (counted at the window start). Raise a
          limit or choose more pulls.
        </EmptyState>
      </Card>
    )
  }

  const entries = heartEntries(windows)
  const tiles = heartTiles(windows, entries)
  const ranking = heartRanking(entries)

  return (
    <div className="flex flex-col gap-3">
      <KpiGrid>
        <Kpi
          label="Heart windows"
          icon={HeartIcon}
          tone={tiles.windows > 0 ? 'good' : 'neutral'}
          value={tiles.windows}
          sub={`${tiles.debrisHits}× Falling Debris hits`}
        />
        <Kpi
          label="Damage per window"
          icon={Swords}
          tone="good"
          value={formatDamage(tiles.averageEffective)}
          sub={`${formatDamage(tiles.effective)} in all, heart counted twice`}
        />
        <Kpi
          label="Heart share"
          icon={Percent}
          tone={tiles.heartShare !== null && tiles.heartShare >= 75 ? 'good' : 'warn'}
          value={formatPercent(tiles.heartShare)}
          sub={`heart ${formatDamage(tiles.heart)} · other targets ${formatDamage(tiles.other)}`}
        />
        <Kpi
          label="Average switch delay"
          icon={Clock}
          tone={delayTone(tiles.averageDelayMs, TILE_GOOD_DELAY_MS)}
          value={tiles.averageDelayMs === null ? '–' : formatDelay(tiles.averageDelayMs)}
          sub={tiles.hasSwitches ? `${tiles.noDirectCast}× no direct cast on the heart` : 'no cast data for these windows'}
        />
      </KpiGrid>

      <Note tone="info">
        Warcraft Logs already counts the +100 % damage the heart takes, so totals are heart (2×) plus boss (1×). The switch
        delay runs from the raid's first cast on the heart (the start of the cast for spells with a cast time) to a
        player's first cast aimed at the heart, or area and cone casts that hit it. Passive trinkets and procs do not
        count.
      </Note>

      <Card
        title="Heart damage"
        padded={false}
        actions={
          <Segmented<HeartView>
            size="sm"
            value={view}
            onChange={setView}
            ariaLabel="Heart view"
            options={[
              { value: 'players', label: 'Players', count: ranking.length },
              { value: 'windows', label: 'Pulls and windows', count: windows.length },
            ]}
          />
        }
      >
        {view === 'players' ? (
          <PlayerRanking rows={ranking} night={allNights} />
        ) : (
          <div className="p-3">
            <WindowList windows={windows} night={allNights} />
          </div>
        )}
      </Card>
    </div>
  )
}
