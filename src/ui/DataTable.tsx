import { Fragment, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { cx, type Tone } from './tone'

export type SortDir = 'asc' | 'desc'
export interface SortState {
  key: string
  dir: SortDir
}

export type SortValue = number | string | null | undefined

export interface Column<Row> {
  /** unique; used by sorting */
  key: string
  header: ReactNode
  render: (row: Row, index: number) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** makes the column sortable; null/undefined sort last */
  sortValue?: (row: Row) => SortValue
  /** direction of the first click (default desc) */
  sortFirst?: SortDir
  width?: number | string
  /** tooltip on the header */
  hint?: ReactNode
  /** extra class for body cells */
  className?: string
}

export interface DataTableProps<Row> {
  columns: readonly Column<Row>[]
  rows: readonly Row[]
  rowKey: (row: Row, index: number) => string | number
  defaultSort?: SortState
  onSortChange?: (sort: SortState | null) => void
  /** makes rows expandable */
  renderDetail?: (row: Row) => ReactNode
  canExpand?: (row: Row) => boolean
  rowTone?: (row: Row) => Tone | undefined
  onRowClick?: (row: Row) => void
  stickyHeader?: boolean
  stickyOffset?: number
  /** makes the table its own scroll box */
  maxHeight?: number | string
  empty?: ReactNode
  dense?: boolean
  className?: string
}

const alignClass = { left: 'text-left', right: 'text-right', center: 'text-center' }

const rowToneClass: Record<Tone, string> = {
  neutral: '',
  good: 'bg-good/6 [&>td:first-child]:shadow-[inset_2px_0_0] [&>td:first-child]:shadow-good',
  warn: 'bg-warn/6 [&>td:first-child]:shadow-[inset_2px_0_0] [&>td:first-child]:shadow-warn',
  bad: 'bg-bad/6 [&>td:first-child]:shadow-[inset_2px_0_0] [&>td:first-child]:shadow-bad',
  info: 'bg-info/6 [&>td:first-child]:shadow-[inset_2px_0_0] [&>td:first-child]:shadow-info',
  accent: 'bg-accent/8 [&>td:first-child]:shadow-[inset_2px_0_0] [&>td:first-child]:shadow-accent',
}

/** Compares sort values; null/undefined are handled by the caller. */
function compareValues(a: number | string, b: number | string): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

/** Stable sort with null/undefined last regardless of direction. Exported for tests and selectors. */
export function sortRows<Row>(rows: readonly Row[], value: (row: Row) => SortValue, dir: SortDir): Row[] {
  const sign = dir === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, v: value(row) }))
    .sort((x, y) => {
      const xMissing = x.v === null || x.v === undefined || (typeof x.v === 'number' && Number.isNaN(x.v))
      const yMissing = y.v === null || y.v === undefined || (typeof y.v === 'number' && Number.isNaN(y.v))
      if (xMissing || yMissing) return xMissing === yMissing ? x.index - y.index : xMissing ? 1 : -1
      return sign * compareValues(x.v as number | string, y.v as number | string) || x.index - y.index
    })
    .map((e) => e.row)
}

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  defaultSort,
  onSortChange,
  renderDetail,
  canExpand,
  rowTone,
  onRowClick,
  stickyHeader = true,
  stickyOffset = 0,
  maxHeight,
  empty = 'Nothing to show',
  dense,
  className,
}: DataTableProps<Row>) {
  const [sort, setSort] = useState<SortState | null>(defaultSort ?? null)
  const [expanded, setExpanded] = useState<ReadonlySet<string | number>>(() => new Set())
  const expandable = renderDetail != null

  const sorted = useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key)
    if (!sort || !column?.sortValue) return rows
    return sortRows(rows, column.sortValue, sort.dir)
  }, [rows, columns, sort])

  const clickHeader = (column: Column<Row>) => {
    const next: SortState =
      sort?.key === column.key
        ? { key: column.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
        : { key: column.key, dir: column.sortFirst ?? 'desc' }
    setSort(next)
    onSortChange?.(next)
  }

  const toggle = (key: string | number) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const totalColumns = columns.length + (expandable ? 1 : 0)
  const scrollStyle: CSSProperties | undefined = maxHeight != null ? { maxHeight, overflow: 'auto' } : undefined
  const tableStyle = { '--dd-sticky-top': `${maxHeight != null ? 0 : stickyOffset}px` } as CSSProperties

  return (
    <div className={cx('min-w-0', className)} style={scrollStyle}>
      <table className="dd-table" data-dense={dense ? 'true' : undefined} data-sticky={stickyHeader ? 'true' : undefined} style={tableStyle}>
        <thead>
          <tr>
            {expandable && <th aria-label="Expand" style={{ width: 32, paddingRight: 0 }} />}
            {columns.map((column) => {
              const align = column.align ?? 'left'
              const sortable = column.sortValue != null
              const active = sort?.key === column.key
              const ArrowIcon = active && sort.dir === 'asc' ? ArrowUp : ArrowDown
              const label = column.hint ? <Tooltip content={column.hint}><span className="cursor-help border-b border-dotted border-ink-faint/60">{column.header}</span></Tooltip> : column.header
              return (
                <th
                  key={column.key}
                  scope="col"
                  className={alignClass[align]}
                  style={{ width: column.width }}
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => clickHeader(column)}
                      className={cx(
                        'group inline-flex items-center gap-1 uppercase tracking-[inherit] transition-colors hover:text-ink',
                        align === 'right' && 'flex-row-reverse',
                        active && 'text-ink',
                      )}
                    >
                      {label}
                      <ArrowIcon size={12} className={cx('shrink-0', active ? 'text-accent' : 'opacity-0 group-hover:opacity-50')} />
                    </button>
                  ) : (
                    label
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={totalColumns} className="h-auto py-10 text-center text-sm text-ink-faint">
                {empty}
              </td>
            </tr>
          ) : (
            sorted.map((row, index) => {
              const key = rowKey(row, index)
              const rowCanExpand = expandable && (canExpand ? canExpand(row) : true)
              const isOpen = rowCanExpand && expanded.has(key)
              const tone = rowTone?.(row)
              const clickable = rowCanExpand || (!expandable && onRowClick != null)
              const onClick = rowCanExpand ? () => toggle(key) : !expandable && onRowClick ? () => onRowClick(row) : undefined
              return (
                <Fragment key={key}>
                  <tr
                    data-row=""
                    aria-expanded={rowCanExpand ? isOpen : undefined}
                    onClick={onClick}
                    className={cx(clickable && 'cursor-pointer', tone && rowToneClass[tone], isOpen && 'bg-raised/40')}
                  >
                    {expandable && (
                      <td style={{ paddingRight: 0 }} className="text-ink-faint">
                        {rowCanExpand && (
                          <button
                            type="button"
                            aria-label={isOpen ? 'Collapse row' : 'Expand row'}
                            onClick={(e) => {
                              e.stopPropagation()
                              toggle(key)
                            }}
                            className="grid size-5 place-items-center rounded hover:bg-hover hover:text-ink"
                          >
                            <ChevronRight size={14} className={cx('transition-transform', isOpen && 'rotate-90')} />
                          </button>
                        )}
                      </td>
                    )}
                    {columns.map((column) => (
                      <td key={column.key} className={cx(alignClass[column.align ?? 'left'], column.className)}>
                        {column.render(row, index)}
                      </td>
                    ))}
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={totalColumns} className="dd-detail">
                        {renderDetail!(row)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )
}
