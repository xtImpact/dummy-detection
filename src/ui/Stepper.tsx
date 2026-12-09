import type { ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cx } from './tone'

export interface StepperProps {
  /** null = any (no limit) */
  value: number | null
  onChange: (value: number | null) => void
  min?: number
  max?: number
  step?: number
  allowAny?: boolean
  anyLabel?: string
  label?: ReactNode
  ariaLabel?: string
  className?: string
}

const stepButton =
  'grid size-7 place-items-center text-ink-muted transition-colors hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-35'

/** Number with − / + and an optional "any" value. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  step = 1,
  allowAny,
  anyLabel = 'Any',
  label,
  ariaLabel,
  className,
}: StepperProps) {
  const isAny = value === null
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  const dec = () => onChange(isAny ? max : clamp(value - step))
  const inc = () => {
    if (isAny) return
    if (allowAny && value >= max) onChange(null)
    else onChange(clamp(value + step))
  }
  const canDec = isAny ? allowAny === true : value > min
  const canInc = !isAny && (value < max || allowAny === true)

  return (
    <div className={cx('flex items-center justify-between gap-3', className)}>
      {label != null && <span className="text-sm text-ink-muted">{label}</span>}
      <div className="flex items-center gap-1.5">
        <div
          role="group"
          aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
          className="inline-flex items-center overflow-hidden rounded-md border border-line bg-raised"
        >
          <button type="button" aria-label="Decrease" className={stepButton} disabled={!canDec} onClick={dec}>
            <Minus size={14} />
          </button>
          <output className="min-w-9 border-x border-line px-1 text-center text-sm font-semibold tabular-nums text-ink" aria-live="polite">
            {isAny ? anyLabel : value}
          </output>
          <button type="button" aria-label="Increase" className={stepButton} disabled={!canInc} onClick={inc}>
            <Plus size={14} />
          </button>
        </div>
        {allowAny && (
          <button
            type="button"
            aria-pressed={isAny}
            onClick={() => !isAny && onChange(null)}
            className={cx(
              'h-7 rounded-md border px-2 text-xs font-medium transition-colors',
              isAny ? 'border-accent/50 bg-accent/18 text-ink' : 'border-line bg-raised text-ink-muted hover:bg-hover hover:text-ink',
            )}
          >
            {anyLabel}
          </button>
        )}
      </div>
    </div>
  )
}
