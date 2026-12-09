import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, OctagonAlert } from 'lucide-react'
import { cx, toneEdge, toneText, type Icon } from './tone'

export type NoteTone = 'neutral' | 'info' | 'good' | 'warn' | 'bad'

export interface NoteProps {
  tone?: NoteTone
  title?: ReactNode
  /** null hides the icon */
  icon?: Icon | null
  className?: string
  children?: ReactNode
}

const defaultIcon: Record<NoteTone, Icon> = {
  neutral: Info,
  info: Info,
  good: CheckCircle2,
  warn: AlertTriangle,
  bad: OctagonAlert,
}

const background: Record<NoteTone, string> = {
  neutral: 'bg-raised/60',
  info: 'bg-info/8',
  good: 'bg-good/8',
  warn: 'bg-warn/8',
  bad: 'bg-bad/8',
}

/** Info note / callout with a coloured left edge. */
export function Note({ tone = 'info', title, icon, className, children }: NoteProps) {
  const IconC = icon === null ? null : (icon ?? defaultIcon[tone])
  return (
    <div
      className={cx(
        'flex gap-2.5 rounded-md border border-line border-l-2 px-3 py-2.5 text-sm',
        toneEdge[tone],
        background[tone],
        className,
      )}
    >
      {IconC && <IconC size={16} className={cx('mt-0.5 shrink-0', tone === 'neutral' ? 'text-ink-faint' : toneText[tone])} />}
      <div className="min-w-0 text-ink-muted">
        {title != null && <div className="font-medium text-ink">{title}</div>}
        {children}
      </div>
    </div>
  )
}
