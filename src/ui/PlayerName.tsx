import type { ReactNode } from 'react'
import { cx } from './tone'

export const WOW_CLASSES = [
  'DeathKnight',
  'DemonHunter',
  'Druid',
  'Evoker',
  'Hunter',
  'Mage',
  'Monk',
  'Paladin',
  'Priest',
  'Rogue',
  'Shaman',
  'Warlock',
  'Warrior',
] as const

export type WowClass = (typeof WOW_CLASSES)[number]

const CLASS_HEX: Record<string, string> = {
  deathknight: '#C41E3A',
  demonhunter: '#A330C9',
  druid: '#FF7C0A',
  evoker: '#33937F',
  hunter: '#AAD372',
  mage: '#3FC7EB',
  monk: '#00FF98',
  paladin: '#F48CBA',
  priest: '#FFFFFF',
  rogue: '#FFF468',
  shaman: '#0070DD',
  warlock: '#8788EE',
  warrior: '#C69B6D',
}

const normalize = (playerClass: string) => playerClass.toLowerCase().replace(/[^a-z]/g, '')

/** Hex colour of a WoW class, any common spelling ("DeathKnight", "Death Knight", "death-knight"). */
export function classColor(playerClass?: string): string | undefined {
  return playerClass ? CLASS_HEX[normalize(playerClass)] : undefined
}

export interface PlayerNameProps {
  name: string
  playerClass?: string
  href?: string
  /** class-colour dot before the name */
  dot?: boolean
  /** colour the name itself */
  colorName?: boolean
  suffix?: ReactNode
  title?: string
  className?: string
}

export function PlayerName({
  name,
  playerClass,
  href,
  dot = true,
  colorName = true,
  suffix,
  title,
  className,
}: PlayerNameProps) {
  const color = classColor(playerClass)
  const inner = (
    <>
      {dot && (
        <span
          aria-hidden
          className="size-2 shrink-0 rounded-full ring-1 ring-black/30"
          style={{ background: color ?? 'var(--color-ink-faint)' }}
        />
      )}
      <span className="truncate font-medium" style={colorName && color ? { color } : undefined}>
        {name}
      </span>
      {suffix != null && <span className="shrink-0 text-xs text-ink-faint">{suffix}</span>}
    </>
  )
  const classes = cx('inline-flex min-w-0 items-center gap-1.5', className)
  return href ? (
    <a href={href} title={title} className={cx(classes, 'hover:underline decoration-ink-faint underline-offset-2')}>
      {inner}
    </a>
  ) : (
    <span title={title} className={classes}>
      {inner}
    </span>
  )
}
