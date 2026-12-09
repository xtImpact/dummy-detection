import type { ReactNode } from 'react'
import { Inbox } from 'lucide-react'
import { cx, type Icon } from './tone'

export interface EmptyStateProps {
  icon?: Icon
  title: ReactNode
  children?: ReactNode
  action?: ReactNode
  compact?: boolean
  className?: string
}

export function EmptyState({ icon: IconC = Inbox, title, children, action, compact, className }: EmptyStateProps) {
  return (
    <div
      className={cx(
        'flex flex-col items-center justify-center text-center',
        compact ? 'gap-1.5 px-4 py-6' : 'gap-2 px-6 py-12',
        className,
      )}
    >
      <div className={cx('grid place-items-center rounded-full bg-raised text-ink-faint', compact ? 'size-8' : 'size-11')}>
        <IconC size={compact ? 16 : 20} />
      </div>
      <div className="font-medium text-ink">{title}</div>
      {children != null && <div className="max-w-md text-sm text-ink-muted">{children}</div>}
      {action != null && <div className="mt-2">{action}</div>}
    </div>
  )
}
