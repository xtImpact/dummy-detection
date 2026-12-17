/** Mechanics / P1 / Egg Fails (screens 4.1): every fail, wave fails and collisions as tabs. */
import { useState, type ReactNode } from 'react'
import { ArrowRight, Egg, Info, Skull, Users, Waves } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { playerHitsLink, replayLink } from '../../../app/links'
import { MomentLine, playerName } from '../../../app/pieces'
import { Card, DataTable, EmptyState, Kpi, KpiGrid, Pill, Segmented, Tooltip, formatDamage, type Column } from '../../../ui'
import { type FromNight } from '../../../panels'
import type { EggFail } from '../engine/eggCarriers'
import { selectEggFails, type CollisionIncident, type FailFilter, type FailPlayerRow } from './eggFailsSelect'
import { Count, Drill, NameChip, RoundBars, RoundFilterCard, goodWhenZero } from './p1Pieces'
import { EGG_ROUNDS, classIn, classOfName, deathLimitText, itemKey } from './p1Select'

const WAVE_RULE = 'A wave fail is Noxious Shell removed up to 50 ms around a Caustic Waves hit.'
const COLLISION_RULE =
  'A collision is two or more players losing the shell within 250 ms with Noxious Splash; breaks by Spectral Coils never count.'

export function EggFailsPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const [filter, setFilter] = useState<FailFilter>('all')
  /** index into EGG_ROUNDS; only on the wave and collision tabs */
  const [round, setRound] = useState<number | null>(null)
  const view = selectEggFails(reports, scope, filter, filter === 'all' ? null : round)
  const roundLabel = round === null || filter === 'all' ? null : EGG_ROUNDS[round].label

  const chooseTab = (next: FailFilter) => {
    setFilter(next)
    setRound(null)
  }
  /** A round of the wave or collision bars: opens that tab filtered to it; again clears it. */
  const pickRound = (kind: 'wave' | 'collision', index: number) => {
    if (filter === kind && round === index) setRound(null)
    else {
      setFilter(kind)
      setRound(index)
    }
  }

  return (
    <div className="space-y-4">
      {view.regulars.length > 0 && (
        <Card padded>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="dd-caps text-ink-faint">Regular carriers</span>
            {view.regulars.map((name) => (
              <Pill key={name} size="sm">
                <NameChip name={name} playerClass={classOfName(reports, name)} />
              </Pill>
            ))}
            <span className="text-xs text-ink-muted">Anyone else carrying while every regular is alive gets flagged.</span>
          </div>
        </Card>
      )}

      <KpiGrid>
        <Kpi
          label="Egg fails"
          icon={Egg}
          value={view.fails}
          tone={goodWhenZero(view.fails, 'warn')}
          sub={`${view.waves.length} wave + ${view.incidents.length} collisions · ${deathLimitText(scope)}`}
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
        variant="tabs"
        ariaLabel="Fail kind"
        value={filter}
        onChange={chooseTab}
        options={[
          { value: 'all', label: 'All', count: view.fails },
          { value: 'wave', label: 'Wave', count: view.waves.length },
          { value: 'collision', label: 'Collision', count: view.incidents.length },
        ]}
      />

      <WhenCard view={view} filter={filter} round={filter === 'all' ? null : round} onPick={pickRound} onClear={() => setRound(null)} />

      {filter === 'collision' ? (
        <CollisionList incidents={view.shownIncidents} night={allNights} roundLabel={roundLabel} />
      ) : (
        <PlayerTable rows={view.rows} wavesOnly={filter === 'wave'} night={allNights} roundLabel={roundLabel} />
      )}
    </div>
  )
}

/** A right-aligned info marker that explains a card on hover or focus. */
function InfoMarker(props: { label: string; children: ReactNode }) {
  return (
    <Tooltip content={props.children} side="bottom">
      <span tabIndex={0} role="img" aria-label={props.label} className="cursor-help rounded text-ink-faint outline-none hover:text-ink focus-visible:text-ink">
        <Info size={15} />
      </span>
    </Tooltip>
  )
}

/**
 * The same wide card on every tab. Its rounds filter the wave or collision tab; on the all tab a
 * round opens the matching tab with that round picked.
 */
function WhenCard(props: {
  view: ReturnType<typeof selectEggFails>
  filter: FailFilter
  round: number | null
  onPick: (kind: 'wave' | 'collision', index: number) => void
  onClear: () => void
}) {
  const { view, filter, round } = props
  return (
    <RoundFilterCard
      hint={filter === 'all' ? 'Pick a round to see only its wave fails or collisions.' : 'Pick a round to filter the list below; pick it again to clear it.'}
      picked={round === null ? null : EGG_ROUNDS[round].label}
      onClear={props.onClear}
    >
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        <RoundBars
          title="Wave hits by round"
          buckets={view.waveRounds}
          tone="warn"
          total={view.waves.length}
          selected={filter === 'wave' ? round : null}
          muted={filter === 'collision'}
          onPick={(index) => props.onPick('wave', index)}
        />
        <div className="space-y-2">
          <RoundBars
            title="Collisions by round"
            buckets={view.collisionRounds}
            tone="bad"
            total={view.incidents.length}
            selected={filter === 'collision' ? round : null}
            muted={filter === 'wave'}
            onPick={(index) => props.onPick('collision', index)}
          />
          <p className="px-1.5 text-xs text-ink-muted">
            Single bumps: <span className="tabular-nums">{view.splashes.length}×</span>. One carrier bumping an egg alone is the right play; two carriers
            splashing within 250 ms is a collision.
          </p>
        </div>
      </div>
    </RoundFilterCard>
  )
}

function PlayerTable(props: { rows: FailPlayerRow[]; wavesOnly: boolean; night: boolean; roundLabel: string | null }) {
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
    ...(props.wavesOnly
      ? []
      : [
          { key: 'wave', header: 'Wave', align: 'right', sortValue: (r) => r.wave, render: (r) => <Count value={r.wave} tone="warn" /> },
          { key: 'collision', header: 'Collision', align: 'right', sortValue: (r) => r.collision, render: (r) => <Count value={r.collision} tone="bad" /> },
        ] satisfies Column<FailPlayerRow>[]),
    { key: 'damage', header: 'Avg damage', align: 'right', sortValue: (r) => r.averageDamage, render: (r) => formatDamage(r.averageDamage) },
    { key: 'lethal', header: 'Lethal', align: 'right', sortValue: (r) => r.lethal, render: (r) => <Count value={r.lethal} tone="bad" /> },
  ]
  return (
    <Card
      title="Egg fails by player"
      subtitle={`${props.wavesOnly ? 'Caustic Waves hitting a carrier' : 'Waves through an egg and collisions'}${props.roundLabel ? ` · ${props.roundLabel} only` : ''}`}
      padded={false}
      actions={
        <InfoMarker label="How fails are found">
          <p className="font-medium">How fails are found</p>
          <p className="mt-1">{WAVE_RULE}</p>
          {!props.wavesOnly && <p className="mt-1">{COLLISION_RULE}</p>}
        </InfoMarker>
      }
    >
      <DataTable
        className="overflow-x-auto"
        columns={columns}
        rows={props.rows}
        rowKey={(r) => r.name}
        renderDetail={(r) => (
          <Drill>
            {r.items.map((item, i) => (
              <FailLine key={itemKey(item, i)} item={item} night={props.night} />
            ))}
          </Drill>
        )}
        empty={<EmptyState icon={Egg} compact title={props.roundLabel ? `No wave fails in ${props.roundLabel.toLowerCase()}` : props.wavesOnly ? 'No wave fails in scope' : 'No egg fails in scope'} />}
      />
    </Card>
  )
}

function FailLine(props: { item: FromNight<EggFail>; night: boolean }) {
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
            <NameChip key={p} name={playerName(report, p)} playerClass={classIn(report, p)} />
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

function StandingPills(props: { report: FromNight<unknown>['report']; regular: boolean; allAlive: boolean | null; dead: number[] }) {
  if (props.regular || props.allAlive === null) return null
  if (props.allAlive) return <Pill size="sm" tone="bad">every regular was alive</Pill>
  const names = props.dead.map((id) => playerName(props.report, id))
  return (
    <Pill size="sm" tone="info">
      backup for {names.length > 0 ? names.join(', ') : 'a regular'}
    </Pill>
  )
}

function CollisionList(props: { incidents: CollisionIncident[]; night: boolean; roundLabel: string | null }) {
  // the incidents come in the default order (night, pull, time), which "Pull and time" sorts by
  const order = new Map(props.incidents.map((incident, index) => [incident, index]))
  const columns: Column<CollisionIncident>[] = [
    {
      key: 'when',
      header: 'Pull and time',
      sortValue: (i) => order.get(i),
      sortFirst: 'asc',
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
      sortValue: (i) => i.participants.map((p) => p.name).join(', '),
      sortFirst: 'asc',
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
      sortValue: (i) => (i.lethal ? 1 : 0),
      render: (i) => (i.lethal ? <Pill size="sm" tone="bad">lethal</Pill> : <Pill size="sm" tone="warn">survived</Pill>),
    },
  ]
  return (
    <Card
      title="Collisions"
      subtitle={props.roundLabel ? `${props.roundLabel} only` : undefined}
      padded={false}
      actions={
        <>
          <Pill tone={goodWhenZero(props.incidents.length, 'bad')}>{props.incidents.length}</Pill>
          <InfoMarker label="How collisions are found">{COLLISION_RULE}</InfoMarker>
        </>
      }
    >
      <DataTable
        className="overflow-x-auto"
        columns={columns}
        rows={props.incidents}
        rowKey={(i, k) => itemKey(i.first, k)}
        empty={<EmptyState icon={Users} compact title={props.roundLabel ? `No collisions in ${props.roundLabel.toLowerCase()}` : 'No collisions in scope'} />}
      />
    </Card>
  )
}
