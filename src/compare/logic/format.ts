/** Formats and links of the Compare screens (spec compare.md 11.5). Pure. */

/** m:ss, floored. */
export function minSec(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** 1.23b, 4.56m, 12k, 1.5k, 950. */
export function compactAmount(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}b`
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}m`
  if (abs >= 1e4) return `${Math.round(value / 1e3)}k`
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`
  return String(Math.round(value))
}

/** Rounded whole percent of a share. */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 23rd (rulings compare 7). */
export function ordinal(n: number): string {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1:
      return `${n}st`
    case 2:
      return `${n}nd`
    case 3:
      return `${n}rd`
    default:
      return `${n}th`
  }
}

/** Wowhead icon of a log icon name; null when empty. */
export function iconUrl(icon: string | null | undefined): string | null {
  if (!icon) return null
  const name = icon.toLowerCase().replace(/\.jpg$/, '')
  return `https://wow.zamimg.com/images/wow/icons/medium/${name}.jpg`
}

/** Melee in the logs is id 1, which is no real spell on Wowhead. */
export function spellLink(spellId: number | null | undefined): string | null {
  return spellId && spellId > 1 ? `https://www.wowhead.com/spell=${spellId}` : null
}

/** What Wowhead's tooltip script reads from `data-wowhead` for a worn item. */
export function itemTooltipData(item: { id: number; itemLevel: number; bonusIds?: number[]; enchant?: number; gems?: number[] }): string {
  const parts = [`item=${item.id}`]
  if (item.itemLevel > 0) parts.push(`ilvl=${item.itemLevel}`)
  if (item.bonusIds?.length) parts.push(`bonus=${item.bonusIds.join(':')}`)
  if (item.enchant) parts.push(`ench=${item.enchant}`)
  if (item.gems?.length) parts.push(`gems=${item.gems.join(':')}`)
  return parts.join('&')
}

export function itemLink(itemId: number): string | null {
  return itemId > 0 ? `https://www.wowhead.com/item=${itemId}` : null
}

export function pullLink(code: string, fightId: number): string {
  return `https://www.warcraftlogs.com/reports/${code}#fight=${fightId}`
}

/** Events around a moment: casts (or damage taken) of the player, ±3 s. */
export function momentLink(log: { code: string; fightId: number; fightStart: number; playerId: number }, t: number, kind: 'casts' | 'damage-taken'): string {
  const a = log.fightStart + t
  return `https://www.warcraftlogs.com/reports/${log.code}#fight=${log.fightId}&type=${kind}&source=${log.playerId}&view=events&start=${Math.max(0, a - 3000)}&end=${a + 3000}`
}

/** Days a stored top list is kept: at least 1. */
export function daysKept(expiresAt: number, now: number): number {
  return Math.max(1, Math.ceil((expiresAt - now) / 86_400_000))
}

/** Time grid step of a cast strip. */
export function gridStep(endMs: number): number {
  if (endMs <= 120_000) return 5000
  if (endMs <= 360_000) return 60_000
  return 120_000
}
