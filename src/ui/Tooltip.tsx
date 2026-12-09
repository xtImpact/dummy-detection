import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './tone'

export interface TooltipProps {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'bottom'
  /** ms before showing */
  delay?: number
  className?: string
}

const GAP = 6
const MARGIN = 8

/** Hover/focus tooltip, drawn in a portal so scroll boxes do not clip it. */
export function Tooltip({ content, children, side = 'top', delay = 120, className }: TooltipProps) {
  const anchor = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const id = useId()
  const empty = content == null || content === false || content === ''

  const show = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(true), delay)
  }, [delay])
  const hide = useCallback(() => {
    window.clearTimeout(timer.current)
    setOpen(false)
    setPos(null)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useLayoutEffect(() => {
    if (!open || !anchor.current || !tip.current) return
    const a = anchor.current.getBoundingClientRect()
    const t = tip.current.getBoundingClientRect()
    let top = side === 'top' ? a.top - t.height - GAP : a.bottom + GAP
    if (side === 'top' && top < MARGIN) top = a.bottom + GAP
    if (side === 'bottom' && top + t.height > window.innerHeight - MARGIN) top = a.top - t.height - GAP
    let left = a.left + a.width / 2 - t.width / 2
    left = Math.max(MARGIN, Math.min(left, window.innerWidth - t.width - MARGIN))
    setPos({ left, top })
  }, [open, side, content])

  useEffect(() => {
    if (!open) return
    const close = () => hide()
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, hide])

  if (empty) return <>{children}</>

  return (
    <span
      ref={anchor}
      className={cx('inline-flex', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      aria-describedby={open ? id : undefined}
    >
      {children}
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
            className="pointer-events-none fixed z-50 max-w-xs rounded-md border border-line-strong bg-raised px-2.5 py-1.5 text-xs leading-snug text-ink shadow-pop"
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  )
}
