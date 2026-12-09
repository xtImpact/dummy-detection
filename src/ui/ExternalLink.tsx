import type { ReactNode } from 'react'
import { ExternalLink as ExternalIcon } from 'lucide-react'
import { cx } from './tone'

export interface ExternalLinkProps {
  href: string
  children?: ReactNode
  title?: string
  className?: string
}

/** Opens in a new tab. Icon-only without children (give a title). */
export function ExternalLink({ href, children, title, className }: ExternalLinkProps) {
  const iconOnly = children == null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={iconOnly ? (title ?? 'Open in a new tab') : undefined}
      className={cx(
        'inline-flex items-center gap-1 rounded text-ink-muted transition-colors hover:text-accent',
        iconOnly && 'p-0.5',
        className,
      )}
    >
      {children}
      <ExternalIcon size={iconOnly ? 14 : 12} className="shrink-0" aria-hidden />
    </a>
  )
}
