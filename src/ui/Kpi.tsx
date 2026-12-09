import type { ReactNode } from 'react'
import { Tooltip } from './Tooltip'
import { cx, toneText, type Icon, type Tone } from './tone'

export interface KpiProps {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  icon?: Icon
  tone?: Tone
  /** tooltip on the label */
  hint?: ReactNode
  className?: string
}

const topEdge: Record<Tone, string> = {
  neutral: 'before:bg-transparent',
  good: 'before:bg-good/70',
  warn: 'before:bg-warn/70',
  bad: 'before:bg-bad/70',
  info: 'before:bg-info/70',
  accent: 'before:bg-accent/70',
}

/** KPI tile: small label, big tabular number, muted sub line. */
export function Kpi({ label, value, sub, icon: IconC, tone = 'neutral', hint, className }: KpiProps) {
  const labelNode = <span className="text-sm font-medium text-ink-muted">{label}</span>
  return (
    <div
      className={cx(
        'relative overflow-hidden rounded-lg border border-line bg-panel px-4 py-3 shadow-panel',
        'before:absolute before:inset-x-0 before:top-0 before:h-0.5',
        topEdge[tone],
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        {hint ? <Tooltip content={hint}>{labelNode}</Tooltip> : labelNode}
        {IconC && <IconC size={16} className="mt-0.5 shrink-0 text-ink-faint" />}
      </div>
      <div className={cx('mt-1 text-kpi font-semibold tabular-nums tracking-tight', toneText[tone])}>{value}</div>
      {sub != null && <div className="mt-1 text-xs leading-snug text-ink-muted">{sub}</div>}
    </div>
  )
}

export interface KpiGridProps {
  children: ReactNode
  /** minimum tile width in px */
  min?: number
  className?: string
}

export function KpiGrid({ children, min = 200, className }: KpiGridProps) {
  return (
    <div
      className={cx('grid gap-3', className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))` }}
    >
      {children}
    </div>
  )
}
