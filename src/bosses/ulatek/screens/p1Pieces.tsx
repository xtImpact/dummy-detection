/** Small presentational pieces shared by the P1 and Shattering panels. */
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button, Card, InlineBar, PlayerName, cx, toneText, type Tone } from '../../../ui'
import type { RoundBucket } from './p1Select'

/** A table count: `N×` in the column's tone above 0, a dim 0 otherwise (screens 1.3). */
export function Count(props: { value: number; tone?: Tone }) {
  if (props.value <= 0) return <span className="text-ink-faint">0</span>
  return <span className={cx('font-medium', toneText[props.tone ?? 'neutral'])}>{props.value}×</span>
}

/** Tone that is good at 0 and `other` above. */
export const goodWhenZero = (value: number, other: Tone): Tone => (value > 0 ? other : 'good')

/** A name in its class colour (players matched by name across nights). */
export function NameChip(props: { name: string; playerClass?: string; suffix?: ReactNode }) {
  return <PlayerName name={props.name} playerClass={props.playerClass} suffix={props.suffix} />
}

/**
 * Bars of the three egg rounds with "count× (percent)". With `onPick` each round is a button
 * (`selected` = the picked round index, others dim while one is picked).
 */
export function RoundBars(props: {
  title: ReactNode
  buckets: RoundBucket[]
  tone: Tone
  total: number
  selected?: number | null
  onPick?: (index: number) => void
  /** dims the whole block (it belongs to another tab) */
  muted?: boolean
}) {
  const picked = props.selected ?? null
  return (
    <div className={cx('space-y-1', props.muted && 'opacity-60')}>
      <div className="flex items-center justify-between text-xs">
        <span className="dd-caps text-ink-faint">{props.title}</span>
        <span className="tabular-nums text-ink-muted">{props.total} total</span>
      </div>
      {props.buckets.map((bucket, index) => {
        const bar = (
          <>
            <span className={cx(picked === index ? 'font-medium text-ink' : 'text-ink-muted')}>{bucket.label}</span>
            <InlineBar value={bucket.percent} max={100} tone={props.tone} label={`${bucket.count}× (${bucket.percent}%)`} />
          </>
        )
        const grid = 'grid grid-cols-[5.5rem_1fr] items-center gap-2 rounded-md px-1.5 py-1 text-xs'
        if (!props.onPick) return <div key={bucket.label} className={grid}>{bar}</div>
        return (
          <button
            key={bucket.label}
            type="button"
            aria-pressed={picked === index}
            onClick={() => props.onPick!(index)}
            className={cx(
              grid,
              'w-full text-left transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent',
              picked === index && 'bg-raised ring-1 ring-line-strong',
              picked !== null && picked !== index && 'opacity-50',
            )}
          >
            {bar}
          </button>
        )
      })}
    </div>
  )
}

/**
 * The full-width "When it happens" card above a P1 table: round bars that filter it, and a
 * "<round> only" button that clears the picked round.
 */
export function RoundFilterCard(props: { hint: ReactNode; picked: string | null; onClear: () => void; children: ReactNode }) {
  return (
    <Card
      title="When it happens"
      subtitle={props.hint}
      actions={
        props.picked !== null && (
          <Button size="sm" variant="ghost" icon={X} onClick={props.onClear}>
            {props.picked} only
          </Button>
        )
      }
    >
      {props.children}
    </Card>
  )
}

/** A narrow card beside a panel's main table. */
export function SideCard(props: { title: ReactNode; children: ReactNode }) {
  return (
    <Card title={props.title} className="h-fit">
      <div className="space-y-4">{props.children}</div>
    </Card>
  )
}

/** Main column plus side card, stacked on narrow screens. */
export function WithSide(props: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">{props.main}</div>
      <div className="space-y-4">{props.side}</div>
    </div>
  )
}

/** The drill-down box of a table row. */
export function Drill(props: { children: ReactNode }) {
  return <div className="max-h-80 space-y-1.5 overflow-y-auto px-2 py-2">{props.children}</div>
}
