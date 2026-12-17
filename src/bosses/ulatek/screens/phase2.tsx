/** Mechanics / P2 (spec screens.md 5): summary strip, Blight Vein, Malice Kicks, Wardens, Avoidables. */
import type { ReactNode } from 'react'
import { ShieldAlert, Swords, Unlink, Zap } from 'lucide-react'
import { useReports, useScope } from '../../../app/context'
import { playerHitsLink, raidDamageLink, replayLink } from '../../../app/links'
import { MomentLine, PlayerLabel, formatMoment } from '../../../app/pieces'
import {
  AvoidablePanel,
  CardColumns,
  Count,
  DamageRanking,
  EmptyGroupNote,
  GroupTitle,
  KickPanel,
  playerColumn,
  deathLimitText,
  flatten,
  splitByGroups,
} from '../../../panels'
import { Card, DataTable, EmptyState, Kpi, KpiGrid, Pill, formatDamage, formatSeconds, type Column } from '../../../ui'
import { SPELL } from '../definition'
import { VIPER_LIMIT } from './vipers'
import {
  blightInScope,
  blightRows,
  maliceInScope,
  p2AvoidableInScope,
  p2Strip,
  selectP2Groups,
  wardenPullsInScope,
  wentOffBeyondLimit,
  type BlightRow,
} from './restSelect'

const WARDEN_SYNC_GOOD_MS = 5000

export function P2Summary() {
  const { reports } = useReports()
  const scope = useScope()
  const strip = p2Strip(reports, scope)
  return (
    <KpiGrid>
      <Kpi
        label="Blight Vein overlaps"
        icon={Unlink}
        tone={strip.overlaps > 0 ? 'bad' : 'good'}
        value={strip.overlaps}
        sub="Grasping Fangs broken less than 2.5 s apart"
      />
      <Kpi
        label="Malice"
        icon={Zap}
        tone={strip.maliceWentOff > 0 ? 'bad' : 'good'}
        value={`${strip.maliceKicks} / ${strip.maliceWentOff}`}
        sub="kicked / went off"
      />
      <Kpi
        label="P2 avoidable hits"
        icon={ShieldAlert}
        tone={strip.avoidableHits > 0 ? 'warn' : 'good'}
        value={strip.avoidableHits}
        sub="Acidic Burst and Expulsion, Petrifying Sting, Virulent Spit"
      />
      <Kpi label="Warden pulls" icon={Swords} value={strip.wardenPulls} sub={`${deathLimitText(scope, VIPER_LIMIT)} at P2 start`} />
    </KpiGrid>
  )
}

// ---------------------------------------------------------------- Blight Vein

function BlightTable(props: { rows: BlightRow[]; title: ReactNode; night: boolean }) {
  const total = props.rows.reduce((sum, row) => sum + row.overlaps, 0)
  const columns: Column<BlightRow>[] = [
    playerColumn('Broke too early'),
    { key: 'overlaps', header: 'Overlaps', align: 'right', sortValue: (row) => row.overlaps, render: (row) => <Count value={row.overlaps} tone="bad" /> },
    {
      key: 'gap',
      header: 'Shortest gap',
      align: 'right',
      sortValue: (row) => row.shortestGapMs,
      sortFirst: 'asc',
      render: (row) => formatSeconds(row.shortestGapMs, 2),
    },
  ]
  return (
    <Card
      title={props.title}
      padded={false}
      actions={
        <Pill size="sm" tone={total > 0 ? 'bad' : 'good'}>
          {total}× overlaps
        </Pill>
      }
    >
      {props.rows.length === 0 ? (
        <div className="p-3">
          <EmptyGroupNote>Every fang in this group was broken on its own.</EmptyGroupNote>
        </div>
      ) : (
        <DataTable
          columns={columns}
          rows={props.rows}
          rowKey={(row) => row.key}
          dense
          renderDetail={(row) => (
            <div className="flex max-h-80 flex-col gap-1.5 overflow-auto">
              {row.records.map(({ report, record }, index) => (
                <MomentLine
                  key={index}
                  report={report}
                  moment={record}
                  night={props.night}
                  eventsHref={playerHitsLink(report, record.pull, record.t, record.player)}
                  replayHref={replayLink(report, record.pull, record.t)}
                >
                  <Pill size="sm" tone="bad">
                    +{formatSeconds(record.gapMs, 2)} after <PlayerLabel report={report} id={record.previous} dot={false} />
                  </Pill>
                </MomentLine>
              ))}
            </div>
          )}
        />
      )}
    </Card>
  )
}

export function BlightVeinPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const rows = blightRows(blightInScope(reports, scope))
  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={Unlink} title="No Blight Vein overlap in scope">
          Every Grasping Fangs was broken more than 2.5 s after the one before, or no chosen pull reached Phase 2.
        </EmptyState>
      </Card>
    )
  }
  const lists = splitByGroups(rows, selectP2Groups(reports))
  const grouped = lists.length > 1 || lists[0].group !== null
  return (
    <CardColumns count={lists.length}>
      {lists.map((list, index) => (
        <BlightTable
          key={list.group?.key ?? `rest-${index}`}
          rows={list.rows}
          night={allNights}
          title={grouped ? <GroupTitle group={list.group} /> : 'Whole raid'}
        />
      ))}
    </CardColumns>
  )
}

// ---------------------------------------------------------------- Malice Kicks

export function MaliceKicksPanel() {
  const { reports } = useReports()
  const scope = useScope()
  return (
    <KickPanel
      abilityName="Malice"
      sideNoun="Warden"
      nights={maliceInScope(reports, scope)}
      wentOffBeyondLimit={wentOffBeyondLimit(maliceInScope, reports, scope)}
      damageAbilityId={SPELL.maliceDamage}
      note="Sides are worked out per pull from who damaged which Doomscale Warden, and named after the tank on that side. Only kicks that were used, and kicks that were ready while a Malice went off, are listed."
    />
  )
}

// ---------------------------------------------------------------- Wardens

export function WardensPanel() {
  const { reports, allNights } = useReports()
  const scope = useScope()
  const nights = wardenPullsInScope(reports, scope)
  const pulls = flatten(nights)
  if (pulls.length === 0) {
    return (
      <Card>
        <EmptyState icon={Swords} title="No Warden pull in scope">
          No chosen pull reached Phase 2 within the death and Viper limits (counted at the start of Phase 2).
        </EmptyState>
      </Card>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <Card title="Pulls" padded={false} actions={<Pill size="sm">{pulls.length}</Pill>}>
        <div className="flex flex-col gap-1.5 p-3">
          {pulls.map(({ report, record }, index) => {
            const pull = report.pulls.find((p) => p.n === record.pull)
            const endT = pull ? pull.endMs - pull.startMs : record.t
            return (
              <MomentLine
                key={index}
                report={report}
                moment={record}
                showTime={false}
                label={`Pull ${record.pull} · P2 from ${formatMoment(record.t)}`}
                night={allNights}
                eventsHref={raidDamageLink(report, record.pull, record.t, endT)}
                replayHref={replayLink(report, record.pull, record.t)}
              >
                {record.killSyncMs !== null ? (
                  <Pill size="sm" tone={record.killSyncMs <= WARDEN_SYNC_GOOD_MS ? 'good' : 'warn'}>
                    died {formatSeconds(record.killSyncMs)} apart
                  </Pill>
                ) : (
                  <Pill size="sm">{Math.min(record.kills, 2)}/2 Wardens dead</Pill>
                )}
                <span className="text-ink-muted">{formatDamage(record.total)} to the Wardens</span>
              </MomentLine>
            )
          })}
        </div>
      </Card>
      <DamageRanking nights={nights} groups={selectP2Groups(reports)} title="Damage to the Wardens" />
    </div>
  )
}

// ---------------------------------------------------------------- Avoidables

export function P2AvoidablesPanel() {
  const { reports } = useReports()
  const scope = useScope()
  return (
    <AvoidablePanel
      nights={p2AvoidableInScope(reports, scope)}
      groups={selectP2Groups(reports)}
      title="Whole raid · Phase 2"
      emptyTitle="No avoidable Phase 2 hit in scope"
      emptyText="Nobody was hit by Acidic Burst, Acidic Expulsion, Petrifying Sting or Virulent Spit in the chosen pulls within the death and Viper limits."
    />
  )
}
