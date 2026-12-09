import type { MouseEvent, ReactNode } from 'react'
import { cx } from './tone'

export interface ToggleChipProps {
  on: boolean
  /** receives the click event, e.g. for shift-click ranges */
  onToggle: (event: MouseEvent<HTMLButtonElement>) => void
  /** kill = green, best = amber corner mark, flag = small red dot */
  mark?: 'kill' | 'best' | 'flag'
  title?: string
  disabled?: boolean
  className?: string
  children: ReactNode
}

/** Small on/off chip (pull chips). */
export function ToggleChip({ on, onToggle, mark, title, disabled, className, children }: ToggleChipProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      disabled={disabled}
      onMouseDown={(e) => e.shiftKey && e.preventDefault() /* no text selection on shift-click */}
      onClick={onToggle}
      className={cx(
        'relative inline-flex h-7 min-w-8 select-none items-center justify-center rounded-md border px-1.5 text-xs font-medium tabular-nums transition-colors',
        'disabled:pointer-events-none disabled:opacity-40',
        on
          ? 'border-accent/60 bg-accent/20 text-ink'
          : mark === 'kill'
            ? 'border-good/45 bg-raised text-good hover:bg-hover'
            : 'border-line bg-raised text-ink-muted hover:border-line-strong hover:bg-hover hover:text-ink',
        on && mark === 'kill' && 'ring-1 ring-good/60',
        className,
      )}
    >
      {children}
      {mark === 'kill' && <span className="absolute -right-px -top-px size-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-good" style={{ borderTopRightRadius: 5 }} />}
      {mark === 'best' && <span className="absolute -right-px -top-px size-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-warn" style={{ borderTopRightRadius: 5 }} />}
      {mark === 'flag' && <span className="absolute right-0.5 top-0.5 size-1 rounded-full bg-bad" />}
    </button>
  )
}
