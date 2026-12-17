/**
 * The damage ranking (spec screens.md 8.3): damage per player over per-pull summaries,
 * optionally split into group tables.
 */
import type { ReactNode } from 'react'
import { Card, DataTable, Pill, formatDamage, formatDuration, formatPercent, type Column } from '../ui'
import { CardColumns, Count, EmptyGroupNote, GroupTitle, playerColumn } from './common'
import { selectDamageRanking, type RankedPull, type RankingRow } from './ranking'
import { countRecords, pullsText, splitByGroups, type NightRecords, type PlayerGroup } from './records'

export interface DamageRankingProps {
  /** summaries in scope, newest night first */
  nights: readonly NightRecords<RankedPull>[]
  /** group tables (each titled with its total damage); null or empty = one table */
  groups?: readonly PlayerGroup[] | null
  /** title of the single table */
  title: ReactNode
  /** header of the pulls column */
  pullsHeader?: string
}

function RankingTable(props: { rows: RankingRow[]; title: ReactNode; pill: ReactNode; pullsHeader: string }) {
  const columns: Column<RankingRow>[] = [
    playerColumn(),
    { key: 'pulls', header: props.pullsHeader, align: 'right', sortValue: (row) => row.pulls, render: (row) => <Count value={row.pulls} /> },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (row) => row.total,
      render: (row) => <span className="font-semibold text-ink">{formatDamage(row.total)}</span>,
    },
    { key: 'average', header: 'Per pull', align: 'right', sortValue: (row) => row.average, render: (row) => formatDamage(row.average) },
  ]
  // Warden records carry each player's time alive; then DPS counts only the time alive
  if (props.rows.some((row) => row.alive)) {
    columns.push(
      {
        key: 'dps',
        header: 'DPS alive',
        align: 'right',
        sortValue: (row) => row.alive?.dps,
        render: (row) => (row.alive ? formatDamage(row.alive.dps) : '—'),
      },
      {
        key: 'share',
        header: 'Alive',
        align: 'right',
        sortValue: (row) => row.alive?.share,
        render: (row) =>
          row.alive ? (
            <span
              className={row.alive.share < 0.9 ? 'text-warn' : undefined}
              title={`alive ${formatDuration(row.alive.aliveMs)} of ${formatDuration(row.alive.durationMs)}`}
            >
              {formatPercent(row.alive.share, 0, { fraction: true })}
            </span>
          ) : (
            '—'
          ),
      },
    )
  }
  return (
    <Card title={props.title} padded={false} actions={props.pill}>
      {props.rows.length === 0 ? (
        <div className="p-3">
          <EmptyGroupNote good={false}>Nobody in this group did damage here.</EmptyGroupNote>
        </div>
      ) : (
        <DataTable columns={columns} rows={props.rows} rowKey={(row) => row.key} dense />
      )}
    </Card>
  )
}

export function DamageRanking(props: DamageRankingProps) {
  const rows = selectDamageRanking(props.nights)
  const pullsHeader = props.pullsHeader ?? 'Pulls'
  const lists = splitByGroups(rows, props.groups)
  if (lists.length === 1 && lists[0].group === null) {
    return (
      <RankingTable
        rows={rows}
        title={props.title}
        pullsHeader={pullsHeader}
        pill={<Pill size="sm">{pullsText(countRecords(props.nights))}</Pill>}
      />
    )
  }
  return (
    <CardColumns count={lists.length}>
      {lists.map((list, index) => (
        <RankingTable
          key={list.group?.key ?? `rest-${index}`}
          rows={list.rows}
          title={<GroupTitle group={list.group} />}
          pullsHeader={pullsHeader}
          pill={<Pill size="sm">{formatDamage(list.rows.reduce((sum, row) => sum + row.total, 0))}</Pill>}
        />
      ))}
    </CardColumns>
  )
}
