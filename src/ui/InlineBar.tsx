import type { ReactNode } from 'react'
import { cx, toneFill, type Tone } from './tone'

export interface InlineBarProps {
  value: number
  max: number
  tone?: Tone
  /** px */
  height?: number
  /** drawn right of the bar */
  label?: ReactNode
  title?: string
  className?: string
}

/** Horizontal value/max bar. */
export function InlineBar({ value, max, tone = 'accent', height = 6, label, title, className }: InlineBarProps) {
  const ratio = max > 0 && Number.isFinite(value) ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <div className={cx('flex min-w-0 items-center gap-2', className)} title={title}>
      <div
        className="relative min-w-8 flex-1 overflow-hidden rounded-full bg-raised"
        style={{ height }}
        role="meter"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className={cx('absolute inset-y-0 left-0 rounded-full', toneFill[tone])} style={{ width: `${ratio * 100}%` }} />
      </div>
      {label != null && <span className="shrink-0 text-xs tabular-nums text-ink-muted">{label}</span>}
    </div>
  )
}
