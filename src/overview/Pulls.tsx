/**
 * Overview / Pulls: one row per pull with the boss columns and the boss % at each phase change
 * (spec screens.md 3.1).
 */
import { Flag, ListOrdered, Trophy } from 'lucide-react'
import { useAppLinks, useReports, useScope } from '../app/context'
import { pullLink } from '../app/links'
import { deathLimitText, formatMoment, nightDate } from '../app/pieces'
import type { PullColumn } from '../contracts/boss'
import { Card, DataTable, DASH, EmptyState, ExternalLink, Pill, Tooltip, cx, formatDamage, formatDuration, formatPercent, toneText, type Column } from '../ui'
import { selectPullTable, type PullRow } from './pullRows'

export function Pulls() {
  const { reports, allNights, screens } = useReports()
  const scope = useScope()
  const links = useAppLinks()
  const table = selectPullTable(reports, scope, screens)

  const columns: Column<PullRow>[] = []
  if (allNights) {
    columns.push({
      key: 'night',
      header: 'Night',
      render: (row) => <span className="text-ink-muted tabular-nums">{nightDate(row.report)}</span>,
      sortValue: (row) => row.report.log.startedAt,
    })
  }
  columns.push(
    {
      key: 'pull',
      header: 'Pull',
      render: (row) => <PullCell row={row} />,
      sortValue: (row) => row.pull.n,
      sortFirst: 'asc',
    },
    {
      key: 'boss',
      header: 'Boss %',
      align: 'right',
      render: (row) => <span className={row.pull.kill ? 'text-good' : undefined}>{formatPercent(row.bossPct, 1)}</span>,
      sortValue: (row) => row.bossPct,
      sortFirst: 'asc',
    },
    {
      key: 'duration',
      header: 'Duration',
      align: 'right',
      render: (row) => formatDuration(row.durationMs),
      sortValue: (row) => row.durationMs,
    },
  )
  table.columns.forEach((column, index) => {
    columns.push({
      key: `boss:${column.id}`,
      header: column.label,
      hint: column.hint,
      align: 'right',
      render: (row) => (
        <BossValue
          column={column}
          value={row.values[index]}
          href={
            column.linkTo && links
              ? links.panelHref(column.linkTo, { pulls: [row.pull.n], log: allNights ? row.report.log.code : undefined })
              : undefined
          }
        />
      ),
      sortValue: (row) => row.values[index],
    })
  })
  table.phaseColumns.forEach((phase, index) => {
    columns.push({
      key: `phase:${phase.key}`,
      header: `→ ${phase.short}`,
      hint: `Boss health when ${phase.label} began`,
      align: 'right',
      render: (row) => {
        const pct = row.phasePct[index]
        return pct === null ? <span className="text-ink-faint">{DASH}</span> : formatPercent(pct, 1)
      },
      sortValue: (row) => row.phasePct[index],
      sortFirst: 'asc',
    })
  })

  return (
    <Card
      title="Pulls"
      icon={ListOrdered}
      subtitle={`Every pull with boss health, length and fails, counted ${deathLimitText(scope, screens?.scopeLimit)}${
        scope.stopAtCalledWipe ? ' and until a called wipe' : ''
      }.`}
      actions={<Pill tone="accent">{table.rows.length === 1 ? '1 pull' : `${table.rows.length} pulls`}</Pill>}
      padded={false}
    >
      <DataTable
        columns={columns}
        rows={table.rows}
        rowKey={(row) => row.key}
        dense
        empty={
          <EmptyState compact icon={ListOrdered} title="No pulls here">
            Nothing is stored for this selection. Connect another report or clear the pull selection.
          </EmptyState>
        }
      />
    </Card>
  )
}

function PullCell({ row }: { row: PullRow }) {
  const href = pullLink(row.report, row.pull.n)
  const called = row.pull.wipeCalledT
  return (
    <span className="inline-flex items-center gap-2">
      <span className="min-w-5 font-semibold text-ink tabular-nums">{row.pull.n}</span>
      {row.pull.kill && (
        <Pill tone="good" size="sm" icon={Trophy}>
          Kill
        </Pill>
      )}
      {called !== null && (
        <Tooltip content={`Wipe called at ${formatMoment(called)}`}>
          <Flag size={13} className="text-bad" aria-label="Wipe called" />
        </Tooltip>
      )}
      {href && <ExternalLink href={href} title={`Pull ${row.pull.n} on Warcraft Logs`} />}
    </span>
  )
}

function BossValue({ column, value, href }: { column: PullColumn; value: number | null; href?: string }) {
  if (value === null) return <span className="text-ink-faint">{DASH}</span>
  const text =
    column.format === 'damage' ? (
      <span>{formatDamage(value)}</span>
    ) : value <= 0 ? (
      <span className="text-ink-faint">0</span>
    ) : (
      <span className={cx('font-semibold', toneText[column.tone ?? 'warn'])}>{value}×</span>
    )
  if (!href || value <= 0) return text
  return (
    <a href={href} className="rounded px-1 underline decoration-dotted underline-offset-4 hover:bg-raised" title={`Open ${column.label} for this pull`}>
      {text}
    </a>
  )
}
