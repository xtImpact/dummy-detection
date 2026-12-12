/**
 * Omnium Folio runes read from cast logs (spec compare.md 7.12). Logs do not record the picks
 * (combatant info has no Folio), so a rune counts as picked when something of it shows up:
 * its damage, its healing or its buff. Runes are matched by name, so new spell ids still match.
 */
import type { CastLog } from '../../contracts/api'

export type FolioRowId = 'core' | 'defensive' | 'lingering' | 'stats' | 'amplifier' | 'criticalMass'

export interface FolioRune {
  name: string
  /** ability names in logs */
  logNames: string[]
  /** for the tooltip when the rune is not in the log (Wowhead, 12.1.7) */
  spellId: number
}

export interface FolioRowDef {
  id: FolioRowId
  label: string
  runes: FolioRune[]
}

const rune = (name: string, spellId: number, ...extra: string[]): FolioRune => ({ name, logNames: [`Rune of ${name}`, ...extra], spellId })

/** The rows of the Folio in 12.1.7, one rune per row (Rune of Empowerment, which adds to the stat rune, leaves nothing in logs). */
export const FOLIO_ROWS: FolioRowDef[] = [
  { id: 'core', label: 'Core', runes: [rune('Void-Touched Orbs', 1279596, 'Void-Touched Orbs'), rune('Unleashed Fire', 1279599)] },
  { id: 'defensive', label: 'Defensive', runes: [rune('Self-Mending', 1279603), rune('Void-Tainted Shell', 1279604), rune('Lynxlike Reflexes', 1287978)] },
  { id: 'lingering', label: 'Lingering', runes: [rune('Lingering', 1287663)] },
  {
    id: 'stats',
    label: 'Stat',
    runes: [rune('Critical Power', 1287772), rune('Burning Haste', 1287774), rune('Masterful Cunning', 1287771), { name: 'Versatile Warrior', logNames: ['Rune of the Versatile Warrior', 'Rune of Versatile Warrior'], spellId: 1287770 }],
  },
  { id: 'amplifier', label: 'Amplifier', runes: [rune('Overload', 1279614), rune('Residual Energy', 1279615), rune('Echoes', 1289063)] },
  { id: 'criticalMass', label: 'Critical Mass', runes: [rune('Critical Mass', 1325089)] },
]

export interface FolioPick {
  name: string
  spellId: number
  icon: string | null
  /** pulls in which it showed up */
  pulls: number
  /** share of all damage (healing) over the pulls; null when it did none */
  damageShare: number | null
  healingShare: number | null
  /** own buff applications per minute alive, for runes that only show as a buff */
  procsPerMinute: number | null
}

export interface FolioRow {
  id: FolioRowId
  label: string
  /** seen: a rune of the row showed up · either: Overload or Residual Energy (no events of their own) · notSeen */
  status: 'seen' | 'either' | 'notSeen'
  /** most pulls first */
  picks: FolioPick[]
  /** healing is kept in the cast log (healers), so Self-Mending can show */
  healingKept: boolean
}

export interface FolioView {
  pulls: number
  anySeen: boolean
  rows: FolioRow[]
}

interface Tally {
  pulls: number
  damage: number
  healing: number
  applies: number
  spellId: number | null
  icon: string | null
}

/** The picks of one player over their cast logs (one per pull). */
export function readFolio(logs: CastLog[]): FolioView {
  const tallies = new Map<FolioRune, Tally>()
  let totalDamage = 0
  let totalHealing = 0
  let aliveMs = 0
  let anyFolioLog = 0

  for (const log of logs) {
    totalDamage += log.damage.reduce((sum, d) => sum + d.amount, 0)
    totalHealing += log.healing.reduce((sum, h) => sum + h.amount, 0)
    aliveMs += log.aliveUntil
    const idsOf = new Map<FolioRune, Set<number>>()
    for (const [id, meta] of Object.entries(log.abilities)) {
      for (const row of FOLIO_ROWS)
        for (const r of row.runes) if (r.logNames.includes(meta.name)) (idsOf.get(r) ?? idsOf.set(r, new Set()).get(r)!).add(Number(id))
    }
    let seenHere = false
    for (const [r, ids] of idsOf) {
      const damage = log.damage.filter((d) => ids.has(d.abilityId)).reduce((sum, d) => sum + d.amount, 0)
      const healing = log.healing.filter((h) => ids.has(h.abilityId)).reduce((sum, h) => sum + h.amount, 0)
      const auras = log.auras.filter((a) => ids.has(a.auraId))
      if (!damage && !healing && !auras.length) continue
      seenHere = true
      const t = tallies.get(r) ?? tallies.set(r, { pulls: 0, damage: 0, healing: 0, applies: 0, spellId: null, icon: null }).get(r)!
      t.pulls++
      t.damage += damage
      t.healing += healing
      t.applies += auras.filter((a) => a.kind === 'own' && a.change === 'apply').length
      if (t.spellId === null) {
        // the rune's own spell: one that did damage or healing, else its buff; "Rune of …" names first
        const withEvents = [...ids].filter((id) => log.damage.some((d) => d.abilityId === id) || log.healing.some((h) => h.abilityId === id))
        const pool = withEvents.length ? withEvents : [...ids].filter((id) => log.auras.some((a) => a.auraId === id))
        const id = pool.find((i) => log.abilities[i]?.name.startsWith('Rune of')) ?? pool[0]
        t.spellId = id
        t.icon = log.abilities[id]?.icon ?? null
      }
    }
    if (seenHere) anyFolioLog++
  }

  const healingKept = logs.some((log) => log.role === 'healer')
  const rows = FOLIO_ROWS.map((row): FolioRow => {
    const picks = row.runes
      .filter((r) => tallies.has(r))
      .map((r): FolioPick => {
        const t = tallies.get(r)!
        const damageShare = t.damage > 0 && totalDamage > 0 ? t.damage / totalDamage : null
        const healingShare = t.healing > 0 && totalHealing > 0 ? t.healing / totalHealing : null
        const procsPerMinute = damageShare === null && healingShare === null && t.applies > 0 && aliveMs > 0 ? t.applies / (aliveMs / 60_000) : null
        return { name: r.name, spellId: t.spellId ?? r.spellId, icon: t.icon, pulls: t.pulls, damageShare, healingShare, procsPerMinute }
      })
      .sort((a, b) => b.pulls - a.pulls)
    const status = picks.length ? 'seen' : row.id === 'amplifier' && anyFolioLog > 0 ? 'either' : 'notSeen'
    return { id: row.id, label: row.label, status, picks, healingKept }
  })
  return { pulls: logs.length, anySeen: anyFolioLog > 0, rows }
}
