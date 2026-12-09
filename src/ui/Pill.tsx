import type { ReactNode } from 'react'
import { cx, toneFill, toneSoft, type Icon, type Tone } from './tone'

export interface PillProps {
  tone?: Tone
  size?: 'sm' | 'md'
  /** leading status dot */
  dot?: boolean
  icon?: Icon
  title?: string
  className?: string
  children?: ReactNode
}

/** Small rounded badge. */
export function Pill({ tone = 'neutral', size = 'md', dot, icon: IconC, title, className, children }: PillProps) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border font-medium tabular-nums',
        size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-6 px-2.5 text-xs',
        toneSoft[tone],
        className,
      )}
    >
      {dot && <span className={cx('size-1.5 rounded-full', toneFill[tone])} />}
      {IconC && <IconC size={size === 'sm' ? 11 : 12} className="shrink-0" />}
      {children}
    </span>
  )
}
