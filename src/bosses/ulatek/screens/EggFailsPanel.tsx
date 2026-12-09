/** Mechanics / P1 / Egg Fails (screens 4.1): fails view and carrier uptime view. */
import { useState, type ReactNode } from 'react'
import { ArrowRight, Egg, Hourglass, RotateCcw, Skull, Timer, TriangleAlert, Users, Waves } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { playerHitsLink, replayLink } from '../../../app/links'
import { MomentLine } from '../../../app/pieces'
import { useStoredSetting } from '../../../app/settings'
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  Kpi,
  KpiGrid,
  Note,
  Pill,
  Segmented,
  Stepper,
  Switch,
  formatDamage,
  type Column,
} from '../../../ui'
import type { CarryRecord, EggFail } from '../engine/eggCarriers'
import {
  DEFAULT_CARRY_WINDOW,
  pickupVerdict,
  selectCarriers,
  selectEggFails,
  setCarryLimit,
  judgeCarry,
  type CarrierRow,
  type CarryWindow,
  type CollisionIncident,
  type FailFilter,
  type FailPlayerRow,
} from './eggFailsSelect'
import { Count, Drill, NameChip, RoundBars, SideCard, WithSide, goodWhenZero } from './p1Pieces'
import { classIn, classOfName, deathLimitText, itemKey, nameIn, shortDuration, tenths, type Item } from './p1Select'

type View = 'fails' | 'carriers'

export function EggFailsPanel() {
  const { reports } = useReports()
  const scope = useScope()
  const [view, setView] = useState<View>('fails')
  const [filter, setFilter] = useState<FailFilter>('all')
  const [min, setMin] = useStoredSetting('eggCarry.min', DEFAULT_CARRY_WINDOW.min)
  const [max, setMax] = useStoredSetting('eggCarry.max', DEFAULT_CARRY_WINDOW.max)
  const [regularsOnly, setRegularsOnly] = useState(true)
  const window: CarryWindow = { min, max }
  const setWindow = (next: CarryWindow) => {
    setMin(next.min)
    setMax(next.max)
  }

  const fails = selectEggFails(reports, scope, filter)
  const carriers = selectCarriers(reports, scope, window, regularsOnly)

  return (
    <div className="space-y-4">
      {fails.regulars.length > 0 && (
        <Card padded>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="dd-caps text-ink-faint">Regular carriers</span>
            {fails.regulars.map((name) => (
              <Pill key={name} size="sm">
                <NameChip name={name} playerClass={classOfName(reports, name)} />
              </Pill>
            ))}
            <span className="text-xs text-ink-muted">Anyone else carrying while every regular is alive gets flagged.</span>
          </div>
        </Card>
      )}

      <Segmented<View>
        size="sm"
        ariaLabel="Egg view"
        value={view}
        onChange={setView}
        options={[
          { value: 'fails', label: 'Fails', count: fails.waves.length + fails.collisions.length },
          {
            value: 'carriers',
            label: 'Carrier uptime',
            count: carriers.hasData ? formatDamage(carriers.totals.unnecessaryDamage) : undefined,
          },
        ]}
      />

      {view === 'fails' ? (
        <FailsView view={fails} filter={filter} onFilter={setFilter} limit={deathLimitText(scope)} />
      ) : (
        <CarriersView
          view={carriers}
          window={window}
          onWindow={setWindow}
          regularsOnly={regularsOnly}
          onRegularsOnly={setRegularsOnly}
          limit={deathLimitText(scope)}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------- fails view

function FailsView(props: {
  view: ReturnType<typeof selectEggFails>
  filter: FailFilter
  onFilter: (f: FailFilter) => void
  limit: string
}) {
  const { view, filter } = props
  const { allNights } = useReports()

  const columns: Column<FailPlayerRow>[] = [
    {
      key: 'player',
      header: 'Player',
      sortValue: (r) => r.name,
      sortFirst: 'asc',
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <NameChip name={r.name} playerClass={r.playerClass} />
          {!r.regular &&
            (r.whileAllAlive > 0 ? (
              <Pill size="sm" tone="bad">
                not a regular · {r.whileAllAlive}× with every regular alive
              </Pill>
            ) : r.asBackup > 0 ? (
              <Pill size="sm" tone="info">
                backup · a regular was dead
              </Pill>
            ) : (
              <Pill size="sm">not a regular</Pill>
            ))}
        </span>
      ),
    },
    { key: 'total', header: 'Total', align: 'right', sortValue: (r) => r.items.length, render: (r) => `${r.items.length}×` },
    { key: 'wave', header: 'Wave', align: 'right', sortValue: (r) => r.wave, render: (r) => <Count value={r.wave} tone="warn" /> },
    { key: 'collision', header: 'Collision', align: 'right', sortValue: (r) => r.collision, render: (r) => <Count value={r.collision} tone="bad" /> },
    { key: 'damage', header: 'Avg damage', align: 'right', sortValue: (r) => r.averageDamage, render: (r) => formatDamage(r.averageDamage) },
    { key: 'lethal', header: 'Lethal', align: 'right', sortValue: (r) => r.lethal, render: (r) => <Count value={r.lethal} tone="bad" /> },
  ]

  const collisionList =
    filter === 'wave' ? null : <CollisionList incidents={view.incidents} night={allNights} />

  return (
    <WithSide
      main={
        <>
          <KpiGrid>
            <Kpi
              label="Egg fails"
              icon={Egg}
              value={view.fails}
              tone={goodWhenZero(view.fails, 'warn')}
              sub={`${view.waves.length} wave + ${view.incidents.length} collisions · ${props.limit}`}
            />
            <Kpi label="Waves through an egg" icon={Waves} value={view.waves.length} tone={goodWhenZero(view.waves.length, 'warn')} sub="a wave popped the shell" />
            <Kpi
              label="Collisions"
              icon={Users}
              value={view.incidents.length}
              tone={goodWhenZero(view.incidents.length, 'bad')}
              sub={`${view.collisions.length} players involved · shells lost within 250 ms`}
            />
            <Kpi label="Lethal" icon={Skull} value={view.lethalItems} tone={goodWhenZero(view.lethalItems, 'bad')} sub="died as the egg broke" />
          </KpiGrid>

          <Segmented<FailFilter>
            size="sm"
            ariaLabel="Fail kind"
            value={filter}
            onChange={props.onFilter}
            options={[
              { value: 'all', label: 'All', count: view.fails },
              { value: 'wave', label: 'Wave', count: view.waves.length },
              { value: 'collision', label: 'Collision', count: view.incidents.length },
            ]}
          />

          {filter === 'collision' && collisionList}

          <Card
            title="Egg fails by player"
            subtitle="Caustic Waves hitting a carrier, and two carriers losing Noxious Shell to Noxious Splash within 250 ms of each other"
            padded={false}
          >
            <DataTable
              columns={columns}
              rows={view.rows}
              rowKey={(r) => r.name}
              renderDetail={(r) => (
                <Drill>
                  {r.items.map((item, i) => (
                    <FailLine key={itemKey(item, i)} item={item} night={allNights} />
                  ))}
                </Drill>
              )}
              empty={<EmptyState icon={Egg} compact title="No egg fails in scope" />}
            />
          </Card>

          {filter !== 'collision' && collisionList}
        </>
      }
      side={
        <SideCard title="When it happens">
          <RoundBars title="Wave hits by round" buckets={view.waveRounds} tone="warn" total={view.waves.length} />
          <RoundBars title="Collisions by round" buckets={view.collisionRounds} tone="bad" total={view.incidents.length} />
          <div className="flex items-center justify-between text-xs">
            <span className="dd-caps text-ink-faint">Single bumps</span>
            <span className="tabular-nums text-ink-muted">{view.splashes.length}×</span>
          </div>
          <p className="text-xs text-ink-muted">
            One carrier bumping an egg alone is the right play. Two carriers splashing within 250 ms is a collision.
          </p>
          <Note tone="neutral" title="How fails are found">
            A wave fail is Noxious Shell removed up to 50 ms around a Caustic Waves hit. A collision is two or more players
            losing the shell within 250 ms with Noxious Splash; breaks by Spectral Coils never count.
          </Note>
        </SideCard>
      }
    />
  )
}

function FailLine(props: { item: Item<EggFail>; night: boolean }) {
  const { report, record } = props.item
  return (
    <MomentLine
      report={report}
      moment={record}
      night={props.night}
      eventsHref={playerHitsLink(report, record.pull, record.t, record.player)}
      replayHref={replayLink(report, record.pull, record.t)}
    >
      {record.kind === 'collision' ? (
        <Pill size="sm" tone="bad" icon={Users}>
          with{' '}
          {record.partners.map((p) => (
            <NameChip key={p} name={nameIn(report, p)} playerClass={classIn(report, p)} />
          ))}
          {record.collisionGapMs !== null && <span className="text-ink-muted"> · {record.collisionGapMs} ms</span>}
        </Pill>
      ) : (
        <Pill size="sm" tone="warn" icon={Waves}>
          Caustic Waves
        </Pill>
      )}
      <span className="tabular-nums text-ink-muted">{formatDamage(record.damage)}</span>
      <StandingPills report={report} regular={record.regular} allAlive={record.allRegularsAlive} dead={record.deadRegulars} />
      {record.lethal && (
        <Pill size="sm" tone="bad" icon={Skull}>
          died
        </Pill>
      )}
    </MomentLine>
  )
}

function StandingPills(props: { report: Item<unknown>['report']; regular: boolean; allAlive: boolean | null; dead: number[] }) {
  if (props.regular || props.allAlive === null) return null
  if (props.allAlive) return <Pill size="sm" tone="bad">every regular was alive</Pill>
  const names = props.dead.map((id) => nameIn(props.report, id))
  return (
    <Pill size="sm" tone="info">
      backup for {names.length > 0 ? names.join(', ') : 'a regular'}
    </Pill>
  )
}

function CollisionList(props: { incidents: CollisionIncident[]; night: boolean }) {
  const columns: Column<CollisionIncident>[] = [
    {
      key: 'when',
      header: 'Pull and time',
      render: (i) => (
        <MomentLine
          report={i.first.report}
          moment={{ ...i.first.record, deathsBefore: i.deathsBefore }}
          night={props.night}
          eventsHref={playerHitsLink(i.first.report, i.first.record.pull, i.first.record.t, i.first.record.player)}
          replayHref={replayLink(i.first.report, i.first.record.pull, i.first.record.t)}
        />
      ),
    },
    {
      key: 'players',
      header: 'Players',
      render: (i) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {i.participants.map((p, k) => (
            <span key={p.name} className="inline-flex items-center gap-1.5">
              {k > 0 && <ArrowRight size={12} className="text-ink-faint" aria-label="collided with" />}
              <NameChip name={p.name} playerClass={p.playerClass} />
              {p.lethal && <Skull size={12} className="text-bad" aria-label="died" />}
              {!p.regular && p.allRegularsAlive === true && (
                <Pill size="sm" tone="bad">
                  every regular alive
                </Pill>
              )}
              {!p.regular && p.allRegularsAlive === false && (
                <Pill size="sm" tone="info">
                  backup{p.deadRegulars.length > 0 ? `, ${p.deadRegulars.join(', ')} dead` : ''}
                </Pill>
              )}
            </span>
          ))}
        </span>
      ),
    },
    { key: 'gap', header: 'Gap', align: 'right', sortValue: (i) => i.gapMs, render: (i) => `${i.gapMs} ms` },
    {
      key: 'status',
      header: 'Status',
      render: (i) => (i.lethal ? <Pill size="sm" tone="bad">lethal</Pill> : <Pill size="sm" tone="warn">survived</Pill>),
    },
  ]
  return (
    <Card
      title="Collisions"
      padded={false}
      actions={<Pill tone={goodWhenZero(props.incidents.length, 'bad')}>{props.incidents.length}</Pill>}
    >
      <DataTable
        columns={columns}
        rows={props.incidents}
        rowKey={(i, k) => itemKey(i.first, k)}
        empty={<EmptyState icon={Users} compact title="No collisions in scope" />}
      />
    </Card>
  )
}

// ---------------------------------------------------------------- carrier uptime view

function CarriersView(props: {
  view: ReturnType<typeof selectCarriers>
  window: CarryWindow
  onWindow: (w: CarryWindow) => void
  regularsOnly: boolean
  onRegularsOnly: (v: boolean) => void
  limit: string
}) {
  const { view, window } = props
  const { allNights } = useReports()
  if (!view.hasData) {
    return (
      <EmptyState icon={Egg} title="No carrier data">
        None of the shown nights has Noxious Shell data. Analyse the report again to load it.
      </EmptyState>
    )
  }
  const { totals } = view
  const changed = window.min !== DEFAULT_CARRY_WINDOW.min || window.max !== DEFAULT_CARRY_WINDOW.max
  const max = window.max

  const columns: Column<CarrierRow>[] = [
    {
      key: 'player',
      header: 'Player',
      sortValue: (r) => r.name,
      sortFirst: 'asc',
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <NameChip name={r.name} playerClass={r.playerClass} />
          <Pill size="sm" tone={r.regular ? 'accent' : 'neutral'}>
            {r.regular ? 'regular' : 'backup'}
          </Pill>
          {!r.regular && r.whileAllAlive > 0 && <Pill size="sm" tone="bad">{r.whileAllAlive}× every regular alive</Pill>}
          {!r.regular && r.asBackup > 0 && <Pill size="sm" tone="info">{r.asBackup}× backup, regular dead</Pill>}
        </span>
      ),
    },
    { key: 'pickups', header: 'Pickups', align: 'right', sortValue: (r) => r.pickups, render: (r) => `${r.pickups}×` },
    {
      key: 'uptime',
      header: 'Uptime',
      align: 'right',
      sortValue: (r) => r.uptimePct,
      render: (r) => (
        <TwoLines first={`${r.uptimePct.toFixed(1)}%`} second={shortDuration(r.holdMs)} />
      ),
    },
    {
      key: 'hold',
      header: 'Avg / max',
      align: 'right',
      sortValue: (r) => r.averageHold,
      render: (r) => (
        <TwoLines
          first={<span className={r.averageHold > max + 6 ? 'text-bad' : r.averageHold > max ? 'text-warn' : 'text-good'}>{r.averageHold.toFixed(1)} s</span>}
          second={`max ${r.maxHold.toFixed(1)} s`}
        />
      ),
    },
    {
      key: 'extraTime',
      header: 'Extra time',
      align: 'right',
      sortValue: (r) => r.unnecessaryMs,
      render: (r) =>
        r.unnecessaryMs > 0 ? (
          <TwoLines first={<span className="text-warn">{shortDuration(r.unnecessaryMs)}</span>} second={`+${r.averageUnnecessary.toFixed(1)} s avg`} />
        ) : (
          <span className="text-good">0 s</span>
        ),
    },
    {
      key: 'extraDamage',
      header: 'Extra damage',
      align: 'right',
      sortValue: (r) => r.unnecessaryDamage,
      render: (r) =>
        r.unnecessaryDamage > 0 ? (
          <TwoLines first={<span className="text-bad">{formatDamage(r.unnecessaryDamage)}</span>} second={`${r.unnecessaryPct.toFixed(1)}%`} />
        ) : (
          <span className="text-good">0</span>
        ),
    },
    { key: 'shell', header: 'Shell damage', align: 'right', sortValue: (r) => r.shellDamage, render: (r) => formatDamage(r.shellDamage) },
    {
      key: 'missed',
      header: 'Kept / late',
      render: (r) => (
        <span className="inline-flex flex-wrap gap-1">
          {r.notDroppedOff > 0 ? <Pill size="sm" tone="bad">{r.notDroppedOff}× kept past the break</Pill> : <span className="text-ink-faint">0</span>}
          {r.lateHits > 0 && <Pill size="sm" tone="warn">{r.lateHits}× late and hit</Pill>}
        </span>
      ),
    },
    {
      key: 'skipped',
      header: 'No pickup',
      render: (r) =>
        r.missedAlive === 0 && r.missedDead === 0 ? (
          <span className="text-good">0</span>
        ) : (
          <TwoLines
            first={r.missedAlive > 0 ? <Pill size="sm" tone="bad">{r.missedAlive}× alive</Pill> : <span className="text-good">0</span>}
            second={r.missedDead > 0 ? `${r.missedDead}× dead, excused` : undefined}
          />
        ),
    },
  ]

  const missedTone = totals.missedAlive > 0 || totals.notDroppedOff > 0 ? 'bad' : 'good'
  return (
    <div className="space-y-4">
      <KpiGrid>
        <Kpi label="Shell damage" icon={Egg} value={formatDamage(totals.shellDamage)} tone="warn" sub={`${totals.pickups} pickups · ${props.limit}`} />
        <Kpi
          label={`Extra damage (past ${max} s)`}
          icon={TriangleAlert}
          value={formatDamage(totals.unnecessaryDamage)}
          tone={goodWhenZero(totals.unnecessaryDamage, 'bad')}
          sub={`${totals.unnecessaryPct.toFixed(1)}% of shell damage, eggs kept past the break included`}
        />
        <Kpi
          label="Average carry"
          icon={Timer}
          value={`${totals.averageHold.toFixed(1)} s`}
          tone={totals.averageHold > max ? 'warn' : 'good'}
          sub={`${shortDuration(totals.unnecessarySeconds * 1000)} beyond ${max} s`}
        />
        <Kpi
          label="Skipped / kept"
          icon={Hourglass}
          value={`${totals.missedAlive} / ${totals.notDroppedOff + totals.lateHits}`}
          tone={missedTone}
          sub={`${totals.missedAlive} no pickup alive · ${totals.notDroppedOff} kept · ${totals.lateHits} late · ${totals.missedDead} dead, excused`}
        />
      </KpiGrid>

      <Card
        title="Carrier uptime"
        subtitle={`Ideal: pick up ${window.min}–${max} s before the Spectral Coils break. Longer counts as extra time and real Noxious Shell damage; shorter only counts when the carrier was hit or kept the egg.`}
        padded={false}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <Stepper
              label="Min"
              value={window.min}
              min={0}
              max={30}
              onChange={(v) => props.onWindow(setCarryLimit(window, 'min', v ?? 0))}
            />
            <Stepper
              label="Max"
              value={window.max}
              min={1}
              max={45}
              onChange={(v) => props.onWindow(setCarryLimit(window, 'max', v ?? 1))}
            />
            {changed && (
              <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => props.onWindow(DEFAULT_CARRY_WINDOW)}>
                Reset
              </Button>
            )}
            {view.regularRows > 0 && (
              <Switch
                size="sm"
                checked={props.regularsOnly}
                onChange={props.onRegularsOnly}
                label={props.regularsOnly ? `Regular carriers only (${view.regularRows})` : `All carriers (${view.allRows})`}
              />
            )}
            <Pill size="sm">{view.rows.length} rows</Pill>
          </div>
        }
      >
        <DataTable
          columns={columns}
          rows={view.rows}
          rowKey={(r) => r.name}
          canExpand={(r) => r.items.length > 0}
          renderDetail={(r) => (
            <Drill>
              {r.items.map((item, i) => (
                <CarryLine key={itemKey(item, i)} item={item} window={window} night={allNights} />
              ))}
            </Drill>
          )}
          empty={<EmptyState icon={Egg} compact title="No carrier rows after the filters" />}
        />
      </Card>
    </div>
  )
}

function CarryLine(props: { item: Item<CarryRecord>; window: CarryWindow; night: boolean }) {
  const { report, record } = props.item
  const missed = record.status === 'missedAlive' || record.status === 'missedDead'
  const events = missed
    ? playerHitsLink(report, record.pull, record.t, record.player, { beforeMs: 8000, afterMs: 8000 })
    : playerHitsLink(report, record.pull, record.pickupT, record.player, {
        beforeMs: Math.max(3000, record.durationMs),
        afterMs: Math.max(3000, record.durationMs),
      })
  const replay = replayLink(report, record.pull, missed ? record.t : record.pickupT, missed ? 11_000 : 3000)
  const roundPill = <Pill size="sm">round {record.round}</Pill>
  if (missed) {
    return (
      <MomentLine report={report} moment={record} night={props.night} eventsHref={events} replayHref={replay}>
        {roundPill}
        {record.status === 'missedAlive' ? (
          <Pill size="sm" tone="bad">
            alive, no egg picked up
          </Pill>
        ) : (
          <Pill size="sm">dead before the round, excused</Pill>
        )}
      </MomentLine>
    )
  }
  const verdict = pickupVerdict(record, props.window)
  const judged = judgeCarry(record, props.window)
  return (
    <MomentLine report={report} moment={record} night={props.night} eventsHref={events} replayHref={replay}>
      {roundPill}
      <span className="font-mono tabular-nums text-ink-muted">
        {formatClock(record.pickupT)} → {formatClock(record.endT)} ({tenths(record.durationMs).toFixed(1)} s)
      </span>
      {verdict.kind === 'notDroppedOff' && <Pill size="sm" tone="bad">kept past the break +{tenths(verdict.afterBreakMs).toFixed(1)} s</Pill>}
      {verdict.kind === 'lateHit' && <Pill size="sm" tone="bad">picked up late and hit</Pill>}
      {verdict.kind === 'hit' && (
        <Pill size="sm" tone="warn">
          hit{verdict.by ? ` by ${verdict.by === 'wave' ? 'a wave' : 'a collision'}` : ''}
        </Pill>
      )}
      {verdict.kind === 'wipedFirst' && <Pill size="sm">wipe before the break</Pill>}
      {verdict.kind === 'heldTooLong' && <Pill size="sm" tone="warn">too early +{tenths(verdict.earlyMs).toFixed(1)} s over {props.window.max} s</Pill>}
      {verdict.kind === 'clean' && <Pill size="sm" tone="good">clean, inside the window</Pill>}
      <span className="tabular-nums text-ink-muted">{formatDamage(record.shellDamage)}</span>
      {judged.unnecessaryDamage > 0 && <Pill size="sm" tone="bad">+{formatDamage(judged.unnecessaryDamage)} extra</Pill>}
      <StandingPills report={report} regular={record.regular} allAlive={record.allRegularsAlive} dead={record.deadRegulars} />
    </MomentLine>
  )
}

function TwoLines(props: { first: ReactNode; second?: ReactNode }) {
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span>{props.first}</span>
      {props.second !== undefined && <span className="text-xs text-ink-faint">{props.second}</span>}
    </span>
  )
}

function formatClock(t: number): string {
  const s = Math.max(0, Math.floor(t / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
