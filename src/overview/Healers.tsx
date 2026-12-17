/**
 * Overview / Healers: how fast each healer answered isolated low-health moments, and the
 * boss tank's heavy hits (spec screens.md 3.5).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Activity, HeartPulse, RotateCcw, Shield, Skull, Timer, Zap } from 'lucide-react'
import { useReports, useScope } from '../app/context'
import { playerHitsLink, replayLink } from '../app/links'
import { MomentLine, PlayerLabel, abilityLabel, deathLimitText } from '../app/pieces'
import { useStoredSetting } from '../app/settings'
import { Button, Card, DataTable, EmptyState, Kpi, KpiGrid, Note, Pill, PlayerName, Segmented, cx, formatPercent, formatSeconds, toneText, type Column, type Tone } from '../ui'
import { countText } from './common'
import {
  CAST_RANGE,
  DEFAULT_LIMITS,
  INSTANT_RANGE,
  TANK_LOW_PCT,
  filterEmergencyLines,
  filterTankHitLines,
  isDefaultLimits,
  selectEmergencies,
  selectTankHits,
  setLimit,
  type EmergencyFilter,
  type EmergencyHealer,
  type EmergencyLine,
  type HealerLimits,
  type TankHitFilter,
  type TankHitHealer,
  type TankHitLine,
} from './healerRows'
import { PhaseTag } from './PhaseTag'

const LINE_CAP = 60

type SubView = 'emergencies' | 'tankHits'

export function Healers() {
  const { reports, screens } = useReports()
  const scope = useScope()
  const tankHitLabel = screens?.survival.tankHitLabel ?? null
  const [subView, setSubView] = useState<SubView>('emergencies')
  const [instant, setInstant] = useStoredSetting('healers.instantLimit', DEFAULT_LIMITS.instant)
  const [cast, setCast] = useStoredSetting('healers.castLimit', DEFAULT_LIMITS.cast)
  const limits: HealerLimits = { instant, cast }
  const applyLimits = (next: HealerLimits) => {
    if (next.instant !== instant) setInstant(next.instant)
    if (next.cast !== cast) setCast(next.cast)
  }

  const emergencies = selectEmergencies(reports, scope, limits)
  const tankHits = tankHitLabel ? selectTankHits(reports, scope) : null
  const view: SubView = tankHits ? subView : 'emergencies'

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          size="sm"
          value={view}
          onChange={setSubView}
          ariaLabel="Healer view"
          options={[
            { value: 'emergencies', label: 'Low-health moments', count: emergencies.shown.length, icon: HeartPulse },
            ...(tankHits ? [{ value: 'tankHits' as const, label: 'Tank hits', count: tankHits.windows.length, icon: Shield }] : []),
          ]}
        />
        {view === 'emergencies' && <LimitControls limits={limits} onChange={applyLimits} />}
        <PhaseTag />
      </div>
      {view === 'emergencies' || !tankHits ? (
        <EmergencyPart view={emergencies} limits={limits} limitText={deathLimitText(scope, screens?.scopeLimit)} />
      ) : (
        <TankHitPart view={tankHits} label={tankHitLabel ?? ''} limitText={deathLimitText(scope, screens?.scopeLimit)} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- limits

function LimitControls({ limits, onChange }: { limits: HealerLimits; onChange: (next: HealerLimits) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
      <LimitInput
        label="Hide deaths faster than"
        value={limits.instant}
        range={INSTANT_RANGE}
        onCommit={(value) => onChange(setLimit(limits, 'instant', value))}
      />
      <LimitInput
        label="Time for a cast"
        value={limits.cast}
        range={CAST_RANGE}
        onCommit={(value) => onChange(setLimit(limits, 'cast', value))}
      />
      {!isDefaultLimits(limits) && (
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => onChange(DEFAULT_LIMITS)}>
          Defaults
        </Button>
      )}
    </div>
  )
}

function LimitInput(props: { label: string; value: number; range: { min: number; max: number }; onCommit: (value: number) => void }) {
  const [text, setText] = useState(props.value.toFixed(1))
  useEffect(() => setText(props.value.toFixed(1)), [props.value])
  const commit = () => {
    const value = Number(text.replace(',', '.'))
    if (text.trim() !== '' && Number.isFinite(value)) props.onCommit(value)
    else setText(props.value.toFixed(1))
  }
  return (
    <label className="inline-flex items-center gap-1.5">
      <span>{props.label}</span>
      <input
        type="number"
        inputMode="decimal"
        step={0.1}
        min={props.range.min}
        max={props.range.max}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && commit()}
        className="h-7 w-16 rounded-md border border-line bg-raised px-2 text-right text-xs tabular-nums text-ink outline-none focus:border-accent/60"
      />
      <span>s</span>
    </label>
  )
}

// ---------------------------------------------------------------- shared cells

function reactionTone(ms: number | null): Tone | undefined {
  if (ms === null) return undefined
  return ms <= 1000 ? 'good' : ms <= 1800 ? 'warn' : 'bad'
}

function Cell(props: { first: ReactNode; tone?: Tone; dim?: boolean; second?: ReactNode; secondTone?: Tone }) {
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className={cx('font-medium', props.tone && toneText[props.tone], props.dim && 'text-ink-faint font-normal')}>{props.first}</span>
      {props.second && <span className={cx('text-xs', props.secondTone ? toneText[props.secondTone] : 'text-ink-faint')}>{props.second}</span>}
    </span>
  )
}

function HealerCell({ name, playerClass, spec }: { name: string; playerClass: string; spec: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <PlayerName name={name} playerClass={playerClass} />
      {spec && (
        <Pill size="sm" tone="neutral">
          {spec}
        </Pill>
      )}
    </span>
  )
}

function CappedLines<L>({ lines, render, empty }: { lines: L[]; render: (line: L, index: number) => ReactNode; empty: string }) {
  if (lines.length === 0) {
    return (
      <div className="p-3">
        <Note tone="neutral">{empty}</Note>
      </div>
    )
  }
  return (
    <div className="flex max-h-96 flex-col gap-1.5 overflow-y-auto p-3">
      {lines.slice(0, LINE_CAP).map(render)}
      {lines.length > LINE_CAP && (
        <p className="px-1 text-xs text-ink-faint">And {lines.length - LINE_CAP} more. Choose fewer pulls to see them.</p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- emergencies

function EmergencyPart({ view, limits, limitText }: { view: ReturnType<typeof selectEmergencies>; limits: HealerLimits; limitText: string }) {
  const { allNights } = useReports()
  const [filter, setFilter] = useState<EmergencyFilter>('missedReady')
  const columns: Column<EmergencyHealer>[] = [
    { key: 'healer', header: 'Healer', render: (row) => <HealerCell name={row.name} playerClass={row.playerClass} spec={row.spec} />, sortValue: (row) => row.name, sortFirst: 'asc' },
    { key: 'chances', header: 'Moments', align: 'right', render: (row) => row.chances, sortValue: (row) => row.chances },
    {
      key: 'reaction',
      header: 'Average reaction',
      align: 'right',
      render: (row) =>
        row.averageMs === null ? (
          <Cell first="–" dim />
        ) : (
          <Cell first={formatSeconds(row.averageMs, 2)} tone={reactionTone(row.averageMs)} second={`median ${formatSeconds(row.medianMs, 2)}`} />
        ),
      sortValue: (row) => row.averageMs,
      sortFirst: 'asc',
    },
    {
      key: 'instant',
      header: 'Instant used',
      align: 'right',
      render: (row) => <Cell first={countText(row.instant)} tone={row.instant > 0 ? 'good' : undefined} dim={row.instant === 0} />,
      sortValue: (row) => row.instant,
    },
    {
      key: 'cast',
      header: 'Cast started',
      align: 'right',
      render: (row) => (
        <Cell
          first={countText(row.cast)}
          tone={row.cast > 0 ? 'info' : undefined}
          dim={row.cast === 0}
          second={row.castWithInstantReady > 0 ? `${row.castWithInstantReady}× with an instant ready` : undefined}
          secondTone="warn"
        />
      ),
      sortValue: (row) => row.cast,
    },
    {
      key: 'none',
      header: 'No heal',
      align: 'right',
      render: (row) => (
        <Cell
          first={row.missedWhileReady > 0 ? `${row.missedWhileReady}× with an instant ready` : '0× while ready'}
          tone={row.missedWhileReady > 0 ? 'bad' : undefined}
          dim={row.missedWhileReady === 0}
          second={
            <>
              covered by others {row.coveredFast}
              {row.missedDied > 0 && <span className="text-bad"> · {row.missedDied} died</span>}
            </>
          }
        />
      ),
      sortValue: (row) => row.missedWhileReady,
    },
  ]

  return (
    <>
      <KpiGrid>
        <Kpi
          label="Single-target drops"
          icon={HeartPulse}
          value={view.shown.length}
          tone={view.died > 0 ? 'bad' : 'neutral'}
          sub={`${view.died} died · ${view.hidden} faster than ${limits.instant.toFixed(1)} s hidden`}
        />
        <Kpi
          label="Time to first heal"
          icon={Timer}
          value={formatSeconds(view.fastestAverageMs, 2)}
          tone={view.fastestAverageMs === null ? 'neutral' : view.fastestAverageMs <= 1200 ? 'good' : 'warn'}
          sub={`median ${formatSeconds(view.fastestMedianMs, 2)}`}
        />
        <Kpi
          label="Instant used when ready"
          icon={Zap}
          value={`${view.readyInstantPct}%`}
          tone={view.readyInstantPct >= 35 ? 'good' : 'warn'}
          sub={`${view.readyInstant} of ${view.readyChances} chances with an instant ready`}
        />
        <Kpi
          label="No heal, instant ready"
          icon={Activity}
          value={view.missedWhileReady}
          tone={view.missedWhileReady > 0 ? 'bad' : 'good'}
          sub="a fast save by another healer (within 1.2 s) is not counted"
        />
      </KpiGrid>
      <Card
        title="Low-health moments"
        icon={HeartPulse}
        subtitle={`A non-tank alone below 35 % (at most 3 players within 2 s, avoidable hits too). For each living healer: time to the start of a heal, whether an instant of their spec was ready, and whether they healed at all. ${capitalise(limitText)}.`}
        actions={
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            ariaLabel="Which reactions to list"
            options={[
              { value: 'missedReady', label: 'No heal, instant ready', count: view.missedWhileReady },
              { value: 'died', label: 'Victim died', count: view.died },
              { value: 'all', label: 'All', count: view.shown.length },
            ]}
          />
        }
        padded={false}
      >
        <DataTable
          columns={columns}
          rows={view.healers}
          rowKey={(row) => row.key}
          canExpand={(row) => row.lines.length > 0}
          renderDetail={(row) => (
            <CappedLines
              lines={filterEmergencyLines(row.lines, filter)}
              empty="No reaction of this healer matches the chosen filter."
              render={(line, index) => <EmergencyLineView key={index} line={line} night={allNights} />}
            />
          )}
          empty={
            <EmptyState compact icon={HeartPulse} title="No low-health moment in scope">
              No player outside the tanks dropped below 35 % on their own in this selection.
            </EmptyState>
          }
        />
      </Card>
    </>
  )
}

function EmergencyLineView({ line, night }: { line: EmergencyLine; night: boolean }) {
  const { report, record } = line.entry
  const { judged } = line
  const { reaction } = judged
  const fastestName = record.fastestHealer !== null ? report.roster.find((player) => player.id === record.fastestHealer)?.name : undefined
  return (
    <MomentLine
      report={report}
      moment={record}
      night={night}
      nightLabel={report.log.title || report.log.code}
      eventsHref={playerHitsLink(report, record.pull, record.t, record.victim)}
      replayHref={replayLink(report, record.pull, record.t)}
    >
      <PlayerLabel report={report} id={record.victim} />
      <Pill size="sm" tone="warn">
        {formatPercent(record.healthPct)} · {abilityLabel(report, record.abilityId)}
      </Pill>
      {record.died && (
        <Pill size="sm" tone="bad" icon={Skull}>
          Died{record.timeToDeathMs !== null ? ` after ${formatSeconds(record.timeToDeathMs, 2)}` : ''}
        </Pill>
      )}
      {reaction.status === 'instant' ? (
        <Pill size="sm" tone="good">
          Instant {formatSeconds(reaction.reactionMs, 2)} · {reaction.spell}
        </Pill>
      ) : reaction.status === 'cast' ? (
        <>
          <Pill size="sm" tone="info">
            Cast {formatSeconds(reaction.reactionMs, 2)} · {reaction.spell}
          </Pill>
          {judged.instantReady && (
            <Pill size="sm" tone="warn">
              Ready: {reaction.readyButtons.join(', ')}
            </Pill>
          )}
        </>
      ) : reaction.coveredByOther ? (
        <Pill size="sm" tone="neutral">
          Covered by {fastestName ?? 'another healer'} in {formatSeconds(record.fastestMs, 2)}
        </Pill>
      ) : judged.tooShort ? (
        <Pill size="sm" tone="neutral">
          Too short for a cast, instants on cooldown
        </Pill>
      ) : judged.instantReady ? (
        <Pill size="sm" tone="bad">
          No heal · ready: {reaction.readyButtons.join(', ')}
        </Pill>
      ) : (
        <Pill size="sm" tone="neutral">
          No heal, instants on cooldown
        </Pill>
      )}
    </MomentLine>
  )
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// ---------------------------------------------------------------- tank hits

function TankHitPart({ view, label, limitText }: { view: ReturnType<typeof selectTankHits>; label: string; limitText: string }) {
  const { allNights } = useReports()
  const [filter, setFilter] = useState<TankHitFilter>('notHealed')
  const notHealed = view.healers.reduce((sum, row) => sum + row.notHealed, 0)
  const healed = view.healers.reduce((sum, row) => sum + row.healed, 0)
  const columns: Column<TankHitHealer>[] = [
    { key: 'healer', header: 'Healer', render: (row) => <HealerCell name={row.name} playerClass={row.playerClass} spec={row.spec} />, sortValue: (row) => row.name, sortFirst: 'asc' },
    { key: 'windows', header: 'Windows', align: 'right', render: (row) => row.windows, sortValue: (row) => row.windows },
    {
      key: 'healed',
      header: 'Healed',
      align: 'right',
      render: (row) => (
        <Cell first={`${row.healed}× (${row.healedPct}%)`} tone={row.healedPct >= 65 ? 'good' : row.healedPct >= 35 ? 'warn' : 'bad'} />
      ),
      sortValue: (row) => row.healedPct,
    },
    {
      key: 'reaction',
      header: 'Average reaction',
      align: 'right',
      render: (row) =>
        row.averageMs === null ? (
          <Cell first="–" dim />
        ) : (
          <Cell first={formatSeconds(row.averageMs, 2)} tone={reactionTone(row.averageMs)} second={`median ${formatSeconds(row.medianMs, 2)}`} />
        ),
      sortValue: (row) => row.averageMs,
      sortFirst: 'asc',
    },
    {
      key: 'heals',
      header: 'Heals per window',
      align: 'right',
      render: (row) => row.averageHeals.toFixed(1),
      sortValue: (row) => row.averageHeals,
    },
    {
      key: 'externals',
      header: 'Externals',
      align: 'right',
      render: (row) => <Cell first={countText(row.externals)} tone={row.externals > 0 ? 'info' : undefined} dim={row.externals === 0} />,
      sortValue: (row) => row.externals,
    },
    {
      key: 'notHealed',
      header: 'Not healed',
      align: 'right',
      render: (row) => <Cell first={countText(row.notHealed)} tone={row.notHealed > 0 ? 'warn' : 'good'} />,
      sortValue: (row) => row.notHealed,
    },
  ]
  return (
    <>
      <KpiGrid>
        <Kpi label="Tank-hit windows" icon={Shield} value={view.windows.length} sub={`${label} · ${limitText}`} />
        <Kpi
          label="Actively healed"
          icon={HeartPulse}
          value={`${view.healedAnyPct}%`}
          tone={view.healedAnyPct >= 80 ? 'good' : 'warn'}
          sub={`${view.healedAny} of ${view.windows.length} windows`}
        />
        <Kpi
          label="Time to first tank heal"
          icon={Timer}
          value={formatSeconds(view.fastestAverageMs, 2)}
          tone={view.fastestAverageMs === null ? 'neutral' : view.fastestAverageMs <= 1200 ? 'good' : 'warn'}
          sub="average of the fastest healer per window"
        />
        <Kpi
          label="Tank low / tank died"
          icon={Skull}
          value={`${view.low} / ${view.died}`}
          tone={view.died > 0 ? 'bad' : 'warn'}
          sub={`windows below ${TANK_LOW_PCT} % / windows the tank died in`}
        />
      </KpiGrid>
      <Card
        title="Tank hits"
        icon={Shield}
        subtitle={`For each window of ${label} (from 1 s before the first stack to 5 s after the last), which living healers healed the boss tank or gave an external. Reaction is the time to the start of the cast, not healing done.`}
        actions={
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            ariaLabel="Which windows to list"
            options={[
              { value: 'notHealed', label: 'Not healed', count: notHealed },
              { value: 'healed', label: 'Healed', count: healed },
              { value: 'all', label: 'All', count: view.windows.length },
            ]}
          />
        }
        padded={false}
      >
        <DataTable
          columns={columns}
          rows={view.healers}
          rowKey={(row) => row.key}
          canExpand={(row) => row.lines.length > 0}
          renderDetail={(row) => (
            <CappedLines
              lines={filterTankHitLines(row.lines, filter)}
              empty="No window of this healer matches the chosen filter."
              render={(line, index) => <TankHitLineView key={index} line={line} night={allNights} />}
            />
          )}
          empty={
            <EmptyState compact icon={Shield} title="No tank-hit window in scope">
              Nothing of {label} in this selection.
            </EmptyState>
          }
        />
      </Card>
    </>
  )
}

function TankHitLineView({ line, night }: { line: TankHitLine; night: boolean }) {
  const { report, record } = line.entry
  const { reaction } = line
  const low = record.lowestHealthPct !== null && record.lowestHealthPct < TANK_LOW_PCT
  return (
    <MomentLine
      report={report}
      moment={record}
      night={night}
      nightLabel={report.log.title || report.log.code}
      eventsHref={playerHitsLink(report, record.pull, record.t, record.tank)}
      replayHref={replayLink(report, record.pull, record.t)}
    >
      <PlayerLabel report={report} id={record.tank} />
      <Pill size="sm" tone="neutral">
        {record.stacks} {record.stacks === 1 ? 'stack' : 'stacks'}
      </Pill>
      {record.lowestHealthPct !== null && (
        <Pill size="sm" tone={low ? 'bad' : 'warn'}>
          lowest {formatPercent(record.lowestHealthPct)}
        </Pill>
      )}
      {record.tankDied && (
        <Pill size="sm" tone="bad" icon={Skull}>
          Tank died
        </Pill>
      )}
      {reaction.healed ? (
        <Pill size="sm" tone={reaction.external ? 'info' : 'good'}>
          {formatSeconds(reaction.reactionMs, 2)} · {reaction.heals} {reaction.heals === 1 ? 'heal' : 'heals'}
          {reaction.spells.length > 0 ? ` · ${reaction.spells.join(', ')}` : ''}
        </Pill>
      ) : (
        <Pill size="sm" tone={record.tankDied || low ? 'bad' : 'warn'}>
          Boss tank not healed
        </Pill>
      )}
    </MomentLine>
  )
}
