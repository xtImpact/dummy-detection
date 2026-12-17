/**
 * Overview / Defensives: did players use a defensive, a healing potion or a Healthstone when
 * unavoidable damage dropped them low, or when they died (spec screens.md 3.4).
 */
import { useState } from 'react'
import { AlertTriangle, FlaskConical, ShieldCheck, ShieldHalf, ShieldOff } from 'lucide-react'
import { useReports, useScope } from '../app/context'
import { playerHitsLink, replayLink } from '../app/links'
import { MomentLine, abilityLabel, deathLimitText } from '../app/pieces'
import { Card, DataTable, EmptyState, Kpi, KpiGrid, Note, Pill, PlayerName, Segmented, cx, formatPercent, toneText, type Column, type Tone } from '../ui'
import { countText } from './common'
import { filterDefRecords, selectDefensives, type DefFilter, type DefPlayerRow, type DefRecord } from './defensiveRows'
import { PhaseTag } from './PhaseTag'

export function Defensives() {
  const { reports, allNights, screens } = useReports()
  const scope = useScope()
  const [filter, setFilter] = useState<DefFilter>('missed')
  const view = selectDefensives(reports, scope)
  const total = view.total
  const raidDamage = screens?.survival.raidDamageLabel

  const columns: Column<DefPlayerRow>[] = [
    {
      key: 'player',
      header: 'Player',
      render: (row) => <PlayerName name={row.name} playerClass={row.playerClass} />,
      sortValue: (row) => row.name,
      sortFirst: 'asc',
    },
    {
      key: 'events',
      header: 'Drops and deaths',
      align: 'right',
      render: (row) => (
        <TwoLines first={`${row.tally.events}×`} second={`${row.tally.drops} drops · ${row.tally.deaths} deaths`} />
      ),
      sortValue: (row) => row.tally.events,
    },
    {
      key: 'used',
      header: 'Used something',
      align: 'right',
      render: (row) => (
        <TwoLines
          first={`${row.tally.used}× (${row.tally.usedPct}%)`}
          firstTone={row.tally.usedPct >= 65 ? 'good' : row.tally.usedPct >= 35 ? 'warn' : 'bad'}
          second={`def ${row.tally.defensive} · pot ${row.tally.potion} · stone ${row.tally.healthstone}`}
        />
      ),
      sortValue: (row) => row.tally.usedPct,
    },
    {
      key: 'missed',
      header: 'Unused while ready',
      align: 'right',
      render: (row) =>
        row.tally.missed > 0 ? (
          <TwoLines
            first={`${row.tally.missed}×`}
            firstTone="bad"
            second={`${row.tally.missedDrops} drops · ${row.tally.missedDeaths} deaths`}
          />
        ) : (
          <span className="text-good">0</span>
        ),
      sortValue: (row) => row.tally.missed,
    },
    {
      key: 'potion',
      header: 'Healing potion',
      align: 'right',
      render: (row) => <ConsumableCell used={row.tally.potion} unused={row.tally.potionReadyUnused} />,
      sortValue: (row) => row.tally.potion,
    },
    {
      key: 'healthstone',
      header: 'Healthstone',
      align: 'right',
      render: (row) => <ConsumableCell used={row.tally.healthstone} unused={row.tally.healthstoneReadyUnused} />,
      sortValue: (row) => row.tally.healthstone,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <KpiGrid>
        <Kpi
          label="Drops and deaths"
          icon={AlertTriangle}
          value={total.events}
          tone={total.events > 0 ? 'warn' : 'good'}
          sub={`${total.drops} drops · ${total.deaths} deaths · ${deathLimitText(scope, screens?.scopeLimit)}`}
        />
        <Kpi
          label="Used something"
          icon={ShieldCheck}
          value={`${total.usedPct}%`}
          tone={total.usedPct >= 60 ? 'good' : 'warn'}
          sub={`${total.used} of ${total.events} · def ${total.defensive} · pot ${total.potion} · stone ${total.healthstone}`}
        />
        <Kpi
          label="Unused while ready"
          icon={ShieldOff}
          value={total.missed}
          tone={total.missed > 0 ? 'bad' : 'good'}
          sub={`${total.missedDrops} on drops · ${total.missedDeaths} on deaths`}
        />
        <Kpi
          label="Potion / Healthstone used"
          icon={FlaskConical}
          value={`${total.potion} / ${total.healthstone}`}
          tone={total.potion + total.healthstone > 0 ? 'good' : 'warn'}
          sub={`ready but left: ${total.potionReadyUnused} potion · ${total.healthstoneReadyUnused} stone`}
        />
      </KpiGrid>
      <Card
        title="Defensives"
        icon={ShieldHalf}
        subtitle={`Counts only unavoidable hits that left a player below 35 %${
          raidDamage ? ` (${raidDamage})` : ''
        }, and deaths. Pulls without such a moment do not appear.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PhaseTag />
            <Segmented
              size="sm"
              value={filter}
              onChange={setFilter}
              ariaLabel="Which moments to list"
              options={[
                { value: 'missed', label: 'Unused while ready', count: total.missed },
                { value: 'used', label: 'Used something', count: total.used },
                { value: 'all', label: 'All', count: total.events },
              ]}
            />
          </div>
        }
        padded={false}
      >
        <DataTable
          columns={columns}
          rows={view.players}
          rowKey={(row) => row.key}
          canExpand={(row) => row.records.length > 0}
          renderDetail={(row) => <Lines records={filterDefRecords(row.records, filter)} night={allNights} />}
          empty={
            <EmptyState compact icon={ShieldHalf} title="No low moment in scope">
              No unavoidable drop below 35 % and no death for this selection ({deathLimitText(scope, screens?.scopeLimit)}).
            </EmptyState>
          }
        />
      </Card>
    </div>
  )
}

function TwoLines(props: { first: string; firstTone?: Tone; second?: string }) {
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className={cx('font-medium', props.firstTone && toneText[props.firstTone])}>{props.first}</span>
      {props.second && <span className="text-xs text-ink-faint">{props.second}</span>}
    </span>
  )
}

function ConsumableCell({ used, unused }: { used: number; unused: number }) {
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <span className={used > 0 ? 'font-medium text-good' : 'text-ink-faint'}>{countText(used)}</span>
      {unused > 0 && <span className="text-xs text-warn">{unused}× ready, unused</span>}
    </span>
  )
}

function Lines({ records, night }: { records: DefRecord[]; night: boolean }) {
  if (records.length === 0) {
    return (
      <div className="p-3">
        <Note tone="neutral">Nothing of this player matches the chosen filter.</Note>
      </div>
    )
  }
  return (
    <div className="flex max-h-96 flex-col gap-1.5 overflow-y-auto p-3">
      {records.map((entry, index) => (
        <DefLine key={index} entry={entry} night={night} />
      ))}
    </div>
  )
}

function DefLine({ entry, night }: { entry: DefRecord; night: boolean }) {
  const { report, record } = entry
  const ability = abilityLabel(report, record.abilityId)
  const ready = [...record.readyDefensives, ...(record.potionReady ? ['healing potion'] : []), ...(record.healthstoneReady ? ['Healthstone'] : [])]
  return (
    <MomentLine
      report={report}
      moment={record}
      night={night}
      eventsHref={playerHitsLink(report, record.pull, record.t, record.player)}
      replayHref={replayLink(report, record.pull, record.t)}
    >
      {record.kind === 'death' ? (
        <Pill size="sm" tone="bad">
          Died · {ability}
        </Pill>
      ) : (
        <Pill size="sm" tone="warn">
          {ability} · {formatPercent(record.healthPct)}
        </Pill>
      )}
      {entry.usedSomething ? (
        <>
          {record.activeDefensives.map((name) => (
            <Pill key={name} size="sm" tone="good">
              {name}
            </Pill>
          ))}
          {record.potionHere && (
            <Pill size="sm" tone="good">
              Healing potion
            </Pill>
          )}
          {record.healthstoneHere && (
            <Pill size="sm" tone="good">
              Healthstone
            </Pill>
          )}
        </>
      ) : entry.anythingReady ? (
        <Pill size="sm" tone="bad">
          Nothing used · ready: {ready.join(', ')}
        </Pill>
      ) : (
        <Pill size="sm" tone="neutral">
          Everything on cooldown
        </Pill>
      )}
    </MomentLine>
  )
}
