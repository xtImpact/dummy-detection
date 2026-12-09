import type { ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cx } from './tone'

export interface SpinnerProps {
  size?: number
  label?: ReactNode
  className?: string
}

export function Spinner({ size = 16, label, className }: SpinnerProps) {
  return (
    <span role="status" className={cx('inline-flex items-center gap-2 text-ink-muted', className)}>
      <LoaderCircle size={size} className="animate-spin text-accent" aria-hidden />
      {label != null ? <span className="text-sm">{label}</span> : <span className="sr-only">Loading</span>}
    </span>
  )
}

export interface LoadingLineProps {
  active?: boolean
  className?: string
}

/** Thin indeterminate progress line. Keeps its 2px height when inactive. */
export function LoadingLine({ active = true, className }: LoadingLineProps) {
  return (
    <div className={cx('relative h-0.5 w-full overflow-hidden', className)} role={active ? 'progressbar' : undefined} aria-busy={active}>
      {active && (
        <>
          <div className="absolute inset-0 bg-accent/15" />
          <div className="absolute inset-y-0 left-0 w-2/5 animate-dd-slide bg-linear-to-r from-transparent via-accent to-transparent" />
        </>
      )}
    </div>
  )
}
