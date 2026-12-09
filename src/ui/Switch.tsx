import { useId, type ReactNode } from 'react'
import { cx } from './tone'

export interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: ReactNode
  hint?: ReactNode
  disabled?: boolean
  size?: 'sm' | 'md'
  className?: string
}

/** On/off switch with label. */
export function Switch({ checked, onChange, label, hint, disabled, size = 'md', className }: SwitchProps) {
  const id = useId()
  const sm = size === 'sm'
  return (
    <div className={cx('flex items-start gap-2.5', disabled && 'opacity-50', className)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 shrink-0 rounded-full border transition-colors',
          sm ? 'h-4 w-7' : 'h-5 w-9',
          checked ? 'border-accent bg-accent' : 'border-line-strong bg-raised',
        )}
      >
        <span
          className={cx(
            'absolute top-1/2 -translate-y-1/2 rounded-full shadow transition-all',
            sm ? 'size-3' : 'size-3.5',
            checked ? cx('bg-accent-ink', sm ? 'left-3.5' : 'left-[18px]') : 'left-0.5 bg-ink-muted',
          )}
        />
      </button>
      {(label != null || hint != null) && (
        <label htmlFor={id} className={cx('min-w-0', !disabled && 'cursor-pointer')}>
          {label != null && <span className={cx('block text-ink', sm ? 'text-xs' : 'text-sm')}>{label}</span>}
          {hint != null && <span className="block text-xs text-ink-faint">{hint}</span>}
        </label>
      )}
    </div>
  )
}
