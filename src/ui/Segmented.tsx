import type { ReactNode } from 'react'
import { cx, type Icon } from './tone'

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  count?: number | string
  icon?: Icon
  /** faded but clickable */
  dimmed?: boolean
  disabled?: boolean
  title?: string
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  /** lg = category, md = panel row, sm = sub-view */
  size?: 'lg' | 'md' | 'sm'
  variant?: 'boxed' | 'tabs'
  ariaLabel?: string
  className?: string
}

const boxedSize = {
  lg: 'h-9 px-4 text-sm gap-2',
  md: 'h-8 px-3 text-sm gap-1.5',
  sm: 'h-7 px-2.5 text-xs gap-1.5',
}
const tabsSize = {
  lg: 'h-10 px-3 text-[15px] gap-2',
  md: 'h-9 px-2.5 text-sm gap-1.5',
  sm: 'h-8 px-2 text-xs gap-1.5',
}
const iconSize = { lg: 16, md: 15, sm: 13 }

/** Segmented switch for categories, panels and sub-views. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  variant = 'boxed',
  ariaLabel,
  className,
}: SegmentedProps<T>) {
  const boxed = variant === 'boxed'
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cx(
        'inline-flex max-w-full flex-wrap items-center',
        boxed ? 'gap-0.5 rounded-lg border border-line bg-sunken p-0.5' : 'gap-1 border-b border-line',
        className,
      )}
    >
      {options.map((o) => {
        const selected = o.value === value
        const IconC = o.icon
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={selected}
            disabled={o.disabled}
            title={o.title}
            onClick={() => !selected && onChange(o.value)}
            className={cx(
              'relative inline-flex shrink-0 items-center whitespace-nowrap font-medium transition-colors',
              'disabled:pointer-events-none disabled:opacity-40',
              boxed ? cx('rounded-md', boxedSize[size]) : tabsSize[size],
              boxed &&
                (selected
                  ? 'bg-accent/16 text-ink shadow-[inset_0_0_0_1px] shadow-accent/40'
                  : 'text-ink-muted hover:bg-raised hover:text-ink'),
              !boxed &&
                (selected
                  ? 'text-ink after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent'
                  : 'text-ink-muted hover:text-ink'),
              o.dimmed && !selected && 'opacity-45',
            )}
          >
            {IconC && <IconC size={iconSize[size]} className={selected ? 'text-accent' : undefined} />}
            {o.label}
            {o.count != null && (
              <span
                className={cx(
                  'rounded-full px-1.5 text-[11px] leading-4 tabular-nums',
                  selected ? 'bg-accent/25 text-ink' : 'bg-raised text-ink-faint',
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
