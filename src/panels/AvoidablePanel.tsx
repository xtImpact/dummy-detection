/**
 * The avoidable-hit panel (spec screens.md 8.2): hits per player, optionally split into group
 * tables, with each player's hits as a drill-down.
 */
import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { abilityLabel, MomentLine } from '../app/pieces'
import { playerHitsLink, replayLink } from '../app/links'
import { useReports } from '../app/context'
import { Card, DataTable, EmptyState, Pill, formatDamage, type Column } from '../ui'
import { selectAvoidableRows, totalsOf, type AvoidableLike, type AvoidableRow } from './avoidable'
import { CardColumns, Count, EmptyGroupNote, GroupTitle, playerColumn } from './common'
import { splitByGroups, type NightRecords, type PlayerGroup } from './records'

export interface AvoidablePanelProps<R extends AvoidableLike> {
  /** records in scope, newest night first */
  nights: readonly NightRecords<R>[]
  /** group tables; null or empty = one table for everyone */
  groups?: readonly PlayerGroup[] | null
  /** title of the single table (without groups) */
  title: ReactNode
  /** the panel's empty state */
  emptyTitle: ReactNode
  emptyText: ReactNode
}

function HitsTable<R extends AvoidableLike>(props: { rows: AvoidableRow<R>[]; title: ReactNode; allNights: boolean }) {
  const totals = totalsOf(props.rows)
  const columns: Column<AvoidableRow<R>>[] = [
    playerColumn(),
    { key: 'hits', header: 'Hits', align: 'right', sortValue: (row) => row.hits, render: (row) => <Count value={row.hits} tone="warn" /> },
    { key: 'lethal', header: 'Lethal', align: 'right', sortValue: (row) => row.lethal, render: (row) => <Count value={row.lethal} tone="bad" /> },
    { key: 'damage', header: 'Damage', align: 'right', sortValue: (row) => row.damage, render: (row) => formatDamage(row.damage) },
  ]
  return (
    <Card
      title={props.title}
      padded={false}
      actions={
        <>
          <Pill size="sm" tone={props.rows.length > 0 ? 'warn' : 'good'}>
            {totals.hits}× hits
          </Pill>
          {totals.lethal > 0 && (
            <Pill size="sm" tone="bad">
              {totals.lethal}× lethal
            </Pill>
          )}
        </>
      }
    >
      {props.rows.length === 0 ? (
        <div className="p-3">
          <EmptyGroupNote>Nobody in this group took one of these hits.</EmptyGroupNote>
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
                  night={props.allNights}
                  eventsHref={playerHitsLink(report, record.pull, record.t, record.player)}
                  replayHref={replayLink(report, record.pull, record.t)}
                >
                  <Pill size="sm" tone={record.lethal ? 'bad' : 'warn'}>
                    {abilityLabel(report, record.abilityId)} · {formatDamage(record.damage)}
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

export function AvoidablePanel<R extends AvoidableLike>(props: AvoidablePanelProps<R>) {
  const { allNights } = useReports()
  const rows = selectAvoidableRows(props.nights)
  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={ShieldAlert} title={props.emptyTitle}>
          {props.emptyText}
        </EmptyState>
      </Card>
    )
  }
  const lists = splitByGroups(rows, props.groups)
  const grouped = lists.length > 1 || lists[0].group !== null
  return (
    <CardColumns count={lists.length}>
      {lists.map((list, index) => (
        <HitsTable
          key={list.group?.key ?? `rest-${index}`}
          rows={list.rows}
          allNights={allNights}
          title={grouped ? <GroupTitle group={list.group} /> : props.title}
        />
      ))}
    </CardColumns>
  )
}
