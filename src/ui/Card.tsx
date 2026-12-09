import type { ReactNode } from 'react'
import { cx, type Icon } from './tone'

export interface CardProps {
  title?: ReactNode
  subtitle?: ReactNode
  icon?: Icon
  actions?: ReactNode
  /** false lets a table run edge to edge */
  padded?: boolean
  className?: string
  bodyClassName?: string
  children?: ReactNode
}

/** Page or section card with an optional header (title, subtitle, right-side actions). */
export function Card({
  title,
  subtitle,
  icon: IconC,
  actions,
  padded = true,
  className,
  bodyClassName,
  children,
}: CardProps) {
  const hasHeader = title != null || subtitle != null || actions != null
  return (
    <section
      className={cx(
        'rounded-lg border border-line bg-panel shadow-panel',
        className,
      )}
    >
      {hasHeader && (
        <header className="flex items-start gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1">
            {title != null && (
              <h2 className="flex items-center gap-2 text-[15px] font-semibold leading-6 text-ink">
                {IconC && <IconC size={16} className="shrink-0 text-ink-muted" />}
                <span className="truncate">{title}</span>
              </h2>
            )}
            {subtitle != null && <div className="mt-0.5 text-sm text-ink-muted">{subtitle}</div>}
          </div>
          {actions != null && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children != null && <div className={cx(padded && 'p-4', bodyClassName)}>{children}</div>}
    </section>
  )
}
