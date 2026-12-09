/** Small pieces shared by the Compare views: side colours, icons, spec labels. */
import { useState, type ReactNode } from 'react'
import { cx } from '../ui'
import { iconUrl, itemLink, itemTooltipData, spellLink } from './logic/format'
import { spaced } from './logic/specs'

/**
 * Fixed side colours from the Okabe–Ito set (sky blue and reddish purple), kept clear of the
 * amber (weak) and red (without / wrong) marks.
 */
export const SIDE = {
  mine: '#56b4e9',
  theirs: '#cc79a7',
  wrong: '#e5484d',
  weak: '#e69f00',
  bloodlust: 'rgba(120, 190, 255, 0.16)',
} as const

export function SideDot(props: { side: 'mine' | 'theirs'; className?: string }) {
  return (
    <span
      className={cx('inline-block size-2 shrink-0 rounded-full', props.className)}
      style={{ backgroundColor: SIDE[props.side] }}
      aria-hidden
    />
  )
}

/** Game icon with a neutral placeholder when missing or broken. */
export function GameIcon(props: { icon: string | null | undefined; size?: number; title?: string; className?: string; grey?: boolean }) {
  const [broken, setBroken] = useState(false)
  const size = props.size ?? 18
  const url = iconUrl(props.icon)
  if (!url || broken)
    return (
      <span
        className={cx('inline-block shrink-0 rounded-sm border border-line bg-raised', props.className)}
        style={{ width: size, height: size }}
        title={props.title}
        aria-hidden
      />
    )
  return (
    <img
      src={url}
      alt=""
      title={props.title}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setBroken(true)}
      className={cx('inline-block shrink-0 rounded-sm', props.grey && 'opacity-40 grayscale', props.className)}
    />
  )
}

export function specLabel(spec: string, className?: string): string {
  return [spaced(spec), className ? spaced(className) : ''].filter(Boolean).join(' ')
}

/** "+12%" / "−5%" with a real minus. */
export function signedPercent(fraction: number): string {
  const value = Math.round(fraction * 100)
  return value > 0 ? `+${value}%` : value < 0 ? `−${Math.abs(value)}%` : '0%'
}

export function signed(value: number, digits = 0): string {
  const text = Math.abs(value).toFixed(digits)
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text
}

/**
 * A spell or item name that shows Wowhead's tooltip on hover (the script is loaded in index.html)
 * and opens the Wowhead page on click. Without an id it is plain text.
 */
export function Wowhead(props: {
  spell?: number | null
  item?: { id: number; itemLevel: number; bonusIds?: number[]; enchant?: number; gems?: number[] } | null
  children: ReactNode
  className?: string
}) {
  const href = props.item ? itemLink(props.item.id) : spellLink(props.spell)
  if (!href) return <span className={props.className}>{props.children}</span>
  return (
    <a
      href={href}
      data-wowhead={props.item ? itemTooltipData(props.item) : `spell=${props.spell}`}
      target="_blank"
      rel="noreferrer"
      className={cx('hover:underline', props.className)}
      onClick={(event) => event.stopPropagation()}
    >
      {props.children}
    </a>
  )
}
