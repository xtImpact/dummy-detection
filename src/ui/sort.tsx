/**
 * Sorting by column, shared by `DataTable` and the hand-built tables (docs/ui.md "Sorting"):
 * the stable sort, what a header click does, the header button, and a hook for tables that
 * draw their own rows.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cx } from './tone'

export type SortDir = 'asc' | 'desc'
export interface SortState {
  key: string
  dir: SortDir
}

export type SortValue = number | string | null | undefined

/** How one column sorts: its value per row and the direction of the first click (default desc). */
export interface Sorter<Row> {
  value: (row: Row) => SortValue
  first?: SortDir
}

/** Compares sort values; null/undefined are handled by the caller. */
function compareValues(a: number | string, b: number | string): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

function missing(v: SortValue): boolean {
  return v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
}

/** Stable sort with null/undefined last regardless of direction. Exported for tests and selectors. */
export function sortRows<Row>(rows: readonly Row[], value: (row: Row) => SortValue, dir: SortDir): Row[] {
  const sign = dir === 'asc' ? 1 : -1
  return rows
    .map((row, index) => ({ row, index, v: value(row) }))
    .sort((x, y) => {
      const xMissing = missing(x.v)
      const yMissing = missing(y.v)
      if (xMissing || yMissing) return xMissing === yMissing ? x.index - y.index : xMissing ? 1 : -1
      return sign * compareValues(x.v as number | string, y.v as number | string) || x.index - y.index
    })
    .map((e) => e.row)
}

/** The sort after a click on a column's header: the first click uses `first`, a second toggles. */
export function nextSort(current: SortState | null, key: string, first: SortDir = 'desc'): SortState {
  if (current?.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
  return { key, dir: first }
}

/** Rows in the chosen sort; the input order when nothing (or an unknown column) is chosen. */
export function sortBy<Row>(rows: readonly Row[], sorters: Readonly<Record<string, Sorter<Row>>>, sort: SortState | null): readonly Row[] {
  const sorter = sort ? sorters[sort.key] : undefined
  if (!sort || !sorter) return rows
  return sortRows(rows, sorter.value, sort.dir)
}

/** `aria-sort` of a header cell. */
export function ariaSort(sort: SortState | null, key: string): 'ascending' | 'descending' | undefined {
  if (sort?.key !== key) return undefined
  return sort.dir === 'asc' ? 'ascending' : 'descending'
}

/** The clickable header label with its arrow. */
export function SortButton(props: { columnKey: string; sort: SortState | null; align?: 'left' | 'right' | 'center'; onClick: () => void; children: ReactNode }) {
  const active = props.sort?.key === props.columnKey
  const ArrowIcon = active && props.sort?.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <button
      type="button"
      data-sort-key={props.columnKey}
      onClick={props.onClick}
      className={cx(
        'group inline-flex items-center gap-1 uppercase tracking-[inherit] transition-colors hover:text-ink',
        props.align === 'right' && 'flex-row-reverse',
        active && 'text-ink',
      )}
    >
      {props.children}
      <ArrowIcon size={12} className={cx('shrink-0', active ? 'text-accent' : 'opacity-0 group-hover:opacity-50')} />
    </button>
  )
}

/**
 * Sorting for a table that draws its own rows: `rows` in the chosen order, and `header(key, label)`
 * for the header cell's content (a sort button when `sorters` has the key, else the label).
 */
export function useSortedRows<Row>(rows: readonly Row[], sorters: Readonly<Record<string, Sorter<Row>>>, defaultSort?: SortState) {
  const [sort, setSort] = useState<SortState | null>(defaultSort ?? null)
  const sorted = useMemo(() => sortBy(rows, sorters, sort), [rows, sorters, sort])
  const header = (key: string, label: ReactNode, align?: 'left' | 'right' | 'center') =>
    sorters[key] ? (
      <SortButton columnKey={key} sort={sort} align={align} onClick={() => setSort(nextSort(sort, key, sorters[key].first))}>
        {label}
      </SortButton>
    ) : (
      label
    )
  return { rows: sorted, sort, header, ariaSort: (key: string) => ariaSort(sort, key) }
}
