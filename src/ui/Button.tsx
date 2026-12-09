import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Tooltip } from './Tooltip'
import { cx, type Icon } from './tone'

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { children?: ReactNode }

export interface ButtonProps extends Native {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  size?: 'sm' | 'md'
  icon?: Icon
  iconRight?: Icon
  /** shows a spinner and disables */
  busy?: boolean
}

const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'border-transparent bg-accent text-accent-ink hover:bg-accent-strong hover:text-white',
  secondary: 'border-line bg-raised text-ink hover:border-line-strong hover:bg-hover',
  ghost: 'border-transparent bg-transparent text-ink-muted hover:bg-raised hover:text-ink',
  danger: 'border-bad/30 bg-bad/12 text-bad hover:bg-bad/20',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: IconC,
  iconRight: IconRight,
  busy,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  const iconSize = size === 'sm' ? 14 : 16
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-medium transition-colors',
        'disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm',
        variants[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <LoaderCircle size={iconSize} className="animate-spin" /> : IconC && <IconC size={iconSize} />}
      {children}
      {IconRight && <IconRight size={iconSize} />}
    </button>
  )
}

export interface IconButtonProps extends Omit<Native, 'children'> {
  icon: Icon
  /** aria-label and tooltip */
  label: string
  variant?: 'secondary' | 'ghost'
  size?: 'sm' | 'md'
  active?: boolean
}

export function IconButton({
  icon: IconC,
  label,
  variant = 'ghost',
  size = 'md',
  active,
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <Tooltip content={label}>
      <button
        type={type}
        aria-label={label}
        aria-pressed={active}
        className={cx(
          'inline-grid shrink-0 place-items-center rounded-md border transition-colors',
          'disabled:pointer-events-none disabled:opacity-50',
          size === 'sm' ? 'size-7' : 'size-8',
          active
            ? 'border-accent/40 bg-accent/15 text-accent'
            : variant === 'secondary'
              ? 'border-line bg-raised text-ink-muted hover:bg-hover hover:text-ink'
              : 'border-transparent text-ink-muted hover:bg-raised hover:text-ink',
          className,
        )}
        {...rest}
      >
        <IconC size={size === 'sm' ? 14 : 16} />
      </button>
    </Tooltip>
  )
}
