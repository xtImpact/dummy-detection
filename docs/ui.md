# UI primitives (`src/ui`)

Design tokens and small presentational components. They know nothing about reports, bosses or
routes: they take plain values and callbacks. Import everything from the barrel:

```ts
import { Card, Kpi, Pill, DataTable, formatDamage } from '../ui'
```

The stylesheet entry is `src/ui/index.css` (Tailwind 4 + tokens). Import it once from `main.tsx`.
A live showcase of every primitive is `src/ui/Showcase.tsx` (rendered by `npm run dev` until the
app shell replaces `main.tsx`).

## Tokens (`src/ui/tokens.css`)

Defined in a Tailwind 4 `@theme`, so each colour is both a CSS variable and a utility class
(`bg-panel`, `text-ink-muted`, `border-line`, `text-good`, `bg-accent/15`, …).

| Token | Utility stem | Use |
|---|---|---|
| `--color-night` | `night` | page background (deep blue-violet) |
| `--color-sunken` | `sunken` | sidebar, wells, table header band |
| `--color-panel` | `panel` | cards |
| `--color-raised` | `raised` | inputs, chips, segment track, hovered rows |
| `--color-hover` | `hover` | hover on raised things |
| `--color-line` / `--color-line-strong` | `line`, `line-strong` | thin borders / focus-ish borders |
| `--color-ink` / `--color-ink-muted` / `--color-ink-faint` | `ink`, `ink-muted`, `ink-faint` | text: main / secondary / labels and column headers |
| `--color-accent` / `--color-accent-strong` / `--color-accent-ink` | `accent`, … | selection, primary actions (cool periwinkle); `accent-ink` = text on solid accent |
| `--color-good` | `good` | good (teal-green) |
| `--color-warn` | `warn` | warnings (amber) |
| `--color-bad` | `bad` | bad (red) |
| `--color-info` | `info` | information (sky) |
| `--color-class-<class>` | `class-<class>` | WoW class colours: `deathknight demonhunter druid evoker hunter mage monk paladin priest rogue shaman warlock warrior` |
| `--font-sans` / `--font-mono` | `font-sans` / `font-mono` | Inter → system UI; numbers use `tabular-nums` |

Base text is 14px (`text-sm`); small labels 12px (`text-xs`); column headers 11px uppercase
(`.dd-caps`). Radii: `rounded-md` (6px) for controls, `rounded-lg` (10px) for cards,
`rounded-full` for pills.

## Shared types (`tone.ts`)

```ts
type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'accent'
type Icon = ComponentType<{ size?: number | string; className?: string; strokeWidth?: number }>  // any lucide icon
const toneText: Record<Tone, string>   // Tailwind text-colour class per tone, e.g. toneText.warn === 'text-warn'
const toneSoft: Record<Tone, string>   // tinted background + coloured text + faint border (badge look)
const toneFill: Record<Tone, string>   // solid background (bars, dots)
const toneEdge: Record<Tone, string>   // left-border colour
function cx(...parts: (string | false | null | undefined)[]): string   // class joiner
```

Icons are passed as **components** (`icon={Egg}`), not elements; the primitive sizes them.

## Layout

### `Card`
Page/section card.
| Prop | Type | Default | |
|---|---|---|---|
| `title` | `ReactNode` | – | bold heading |
| `subtitle` | `ReactNode` | – | muted line under the title |
| `icon` | `Icon` | – | before the title |
| `actions` | `ReactNode` | – | right side of the header (pills, buttons, segmented) |
| `padded` | `boolean` | `true` | `false` lets a `DataTable` run edge to edge |
| `className` / `bodyClassName` | `string` | – | |
| `children` | `ReactNode` | – | body |

The header is only drawn when `title`, `subtitle` or `actions` is given.

### `Kpi` and `KpiGrid`
`Kpi`: KPI tile with a big tabular number.
| Prop | Type | Default | |
|---|---|---|---|
| `label` | `ReactNode` | – | small label above |
| `value` | `ReactNode` | – | big number (format it yourself) |
| `sub` | `ReactNode` | – | muted line under the value |
| `icon` | `Icon` | – | top right |
| `tone` | `Tone` | `'neutral'` | colours the value and a thin top edge |
| `hint` | `ReactNode` | – | tooltip on the label |

`KpiGrid` (`{ children, min?: number = 200, className? }`): responsive grid, columns at least `min` px.

## Content

### `Pill`
Small rounded badge. `{ tone?: Tone = 'neutral', size?: 'sm' | 'md' = 'md', dot?: boolean, icon?: Icon, title?: string, children }`.
`dot` draws a leading status dot (e.g. LIVE).

### `InlineBar`
Horizontal bar for value/max. `{ value: number, max: number, tone?: Tone = 'accent', height?: number = 6, label?: ReactNode, className?, title? }`.
`label` is drawn to the right of the bar (tabular). `max <= 0` draws an empty track.

### `EmptyState`
`{ icon?: Icon, title: ReactNode, children?: ReactNode, action?: ReactNode, compact?: boolean }`.

### `Note`
Info note / callout. `{ tone?: 'neutral' | 'info' | 'good' | 'warn' | 'bad' = 'info', title?: ReactNode, icon?: Icon | null, children }`.
A default icon per tone is used unless `icon={null}`.

### `PlayerName`
Class-colour dot + name. `{ name: string, playerClass?: string, href?: string, dot?: boolean = true, colorName?: boolean = true, suffix?: ReactNode, title?: string }`.
`playerClass` accepts Warcraft Logs spellings (`DeathKnight`, `Death Knight`, `death-knight`, …).
Helpers: `WOW_CLASSES` (list), `classColor(playerClass?: string): string | undefined` (hex), `type WowClass`.

### `ExternalLink`
Link that opens a new tab with an external-link icon. `{ href: string, children?: ReactNode, title?: string, className? }`.
Without `children` it is icon-only (give `title`).

### `Tooltip`
Hover/focus tooltip rendered in a portal (works inside scrolling tables).
`{ content: ReactNode, children: ReactElement | ReactNode, side?: 'top' | 'bottom' = 'top', delay?: number = 120, className? }`.
Wraps children in an inline `span`. `content` null/empty → no tooltip.

### `Spinner` and `LoadingLine`
`Spinner`: `{ size?: number = 16, label?: ReactNode, className? }`.
`LoadingLine`: thin indeterminate bar, `{ active?: boolean = true, className? }`; renders a 2px-high placeholder when inactive so layout does not jump.

## Controls

### `Button`
`{ variant?: 'primary' | 'secondary' | 'ghost' | 'danger' = 'secondary', size?: 'sm' | 'md' = 'md', icon?: Icon, iconRight?: Icon, busy?: boolean }` + all `<button>` attributes. `type` defaults to `button`. `busy` shows a spinner and disables.

### `IconButton`
`{ icon: Icon, label: string, variant?: 'secondary' | 'ghost' = 'ghost', size?: 'sm' | 'md' = 'md', active?: boolean }` + `<button>` attributes. `label` is the aria-label and the tooltip.

### `Segmented<T extends string>`
Segmented switch for categories, panels and sub-views.
| Prop | Type | Default | |
|---|---|---|---|
| `options` | `SegmentOption<T>[]` | – | see below |
| `value` | `T` | – | selected |
| `onChange` | `(value: T) => void` | – | |
| `size` | `'lg' \| 'md' \| 'sm'` | `'md'` | lg = category, md = panel row, sm = sub-view inside a card |
| `variant` | `'boxed' \| 'tabs'` | `'boxed'` | boxed = pill track; tabs = flat text row with underline |
| `ariaLabel` | `string` | – | |

`SegmentOption<T> = { value: T, label: ReactNode, count?: number | string, icon?: Icon, dimmed?: boolean, disabled?: boolean, title?: string }`.
`dimmed` = faded but clickable (e.g. a phase no selected pull reached).

### `ToggleChip`
Small on/off chip (pull chips). `{ on: boolean, onToggle: (event: React.MouseEvent<HTMLButtonElement>) => void, mark?: 'kill' | 'best' | 'flag', children, title?, disabled? }`.
`onToggle` gets the click event so the caller can read `event.shiftKey` for range selection.
`mark`: `kill` = green corner mark + green outline, `best` = amber corner mark, `flag` = small red dot (e.g. called wipe).

### `Stepper`
Number with − / + and an optional "any". `{ value: number | null, onChange: (v: number | null) => void, min?: number = 0, max?: number = 99, step?: number = 1, allowAny?: boolean, anyLabel?: string = 'Any', label?: ReactNode, ariaLabel?: string }`.
`null` means "any" (no limit). With `allowAny`: + at `max` goes to any, − from any goes to `max`, and an "Any" button sets it directly.

### `Switch`
On/off switch with label. `{ checked: boolean, onChange: (checked: boolean) => void, label?: ReactNode, hint?: ReactNode, disabled?: boolean, size?: 'sm' | 'md' = 'md' }`.

## Data table

### `DataTable<Row>`
| Prop | Type | Default | |
|---|---|---|---|
| `columns` | `Column<Row>[]` | – | |
| `rows` | `readonly Row[]` | – | |
| `rowKey` | `(row: Row, index: number) => string \| number` | – | |
| `defaultSort` | `{ key: string, dir: 'asc' \| 'desc' }` | – | initial sort; omitted = input order |
| `onSortChange` | `(sort: SortState \| null) => void` | – | notified after header clicks |
| `renderDetail` | `(row: Row) => ReactNode` | – | makes rows expandable; detail is drawn in a full-width row under it |
| `canExpand` | `(row: Row) => boolean` | all | which rows get a chevron |
| `rowTone` | `(row: Row) => Tone \| undefined` | – | tints a row (left edge + faint background) |
| `onRowClick` | `(row: Row) => void` | – | when set (and no `renderDetail`), rows are clickable |
| `stickyHeader` | `boolean` | `true` | header sticks to the nearest scrolling ancestor |
| `stickyOffset` | `number` | `0` | px from the top where the header sticks |
| `maxHeight` | `number \| string` | – | makes the table its own scroll box (header sticks inside it) |
| `empty` | `ReactNode` | "Nothing to show" | shown in place of the body when `rows` is empty |
| `dense` | `boolean` | `false` | tighter rows |
| `className` | `string` | – | |

`Column<Row>`:
| Field | Type | |
|---|---|---|
| `key` | `string` | unique; used by sorting |
| `header` | `ReactNode` | drawn uppercase small |
| `render` | `(row: Row, index: number) => ReactNode` | cell content |
| `align` | `'left' \| 'right' \| 'center'` | default `left` |
| `sortValue` | `(row: Row) => number \| string \| null \| undefined` | makes the column sortable; null/undefined always sort last |
| `sortFirst` | `'asc' \| 'desc'` | direction of the first click, default `desc` |
| `width` | `number \| string` | |
| `hint` | `ReactNode` | tooltip on the header |
| `className` | `string` | extra class for body cells |

Behaviour: clicking a sortable header sorts by it (first click `sortFirst`, then toggles). Sorting is
stable. Without `maxHeight` the table does not create its own scroll box, so a sticky header sticks
to the page's scrolling area (an ancestor with `overflow: auto/hidden` becomes the sticky container instead). Cells use tabular numerals.
Expanded rows are remembered by `rowKey`.

`sortRows(rows, value, dir)` is the same stable sort (missing values last), exported for selectors and tests.

### Sorting (`sort.tsx`)

Every table column that shows a value sorts when its header is clicked: give a `DataTable` column a
`sortValue`, and use `useSortedRows` in a table that draws its own rows. Columns with only buttons or
a chart (the Spread bars, the pin buttons) do not sort. Lists of fixed measures keep their order and
have no sort buttons: Survival and cooldowns, the Omnium Folio rows, gear slots and stats in Compare.
A cell showing "you / them" sorts by your value. Player columns use `playerColumn()` from `panels`
(name, A first). The guard `fixtures/unsortedHeaders.ts` lists named headers without a sort button;
the panel tests expect it to be empty.

| Export | |
|---|---|
| `nextSort(current, key, first = 'desc')` | the sort after a header click: `first` on a new column, then toggles |
| `sortBy(rows, sorters, sort)` | `rows` in that sort; the input order for none or an unknown key |
| `useSortedRows(rows, sorters, defaultSort?)` | `{ rows, sort, header(key, label, align?), ariaSort(key) }` for hand-built tables; `header` gives the sort button when `sorters` has the key |
| `SortButton`, `ariaSort(sort, key)` | the header button (with `data-sort-key`) and the cell's `aria-sort` |
| `Sorter<Row>` | `{ value: (row) => SortValue, first?: SortDir }` |

## Formatting (`format.ts`)

All take plain numbers; `null`, `undefined` and `NaN` give `DASH` (`'–'`). Times are **ms**, as in the report.

| Function | Example |
|---|---|
| `formatDuration(ms)` | `101_600 → '01:41'`, `3_723_000 → '1:02:03'`, `-5_000 → '-00:05'` (truncates to whole seconds) |
| `formatDamage(n, { decimals? })` | `512 → '512'`, `4_520 → '4.5k'`, `369_123 → '369k'`, `1_234_567 → '1.23M'`, `1_200_000_000 → '1.2B'`; rounding carries into the next unit (`999_700 → '1.00M'`) |
| `formatPercent(value, decimals = 1, { fraction? })` | `92.66 → '92.7%'`; with `fraction: true` the input is 0..1 (`0.355 → '35.5%'`) |
| `formatSignedSeconds(ms, decimals = 1)` | `1_234 → '+1.2s'`, `-800 → '−0.8s'` (U+2212 minus), `0 → '0.0s'` |
| `formatInt(n)` | `12345 → '12,345'` (rounded) |
| `DASH` | `'–'` |
