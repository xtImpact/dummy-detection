/**
 * Raid cooldown casts (spec ulatek-rest.md 4.8): every cast of a known raid, healing or
 * utility cooldown by a player, per pull, with the pull's player deaths. The assignments
 * note's cooldown plan is checked against it in the browser.
 */
import type { MechanicModule } from '../../contracts/boss'
import type { Moment } from '../../contracts/report'
import type { WclEvent } from '../../contracts/wcl'

/** Cast spell ids (what NSRT notes name with `spellid:`) and their names. */
export const RAID_COOLDOWNS: readonly { id: number; name: string }[] = [
  // Priest
  { id: 64843, name: 'Divine Hymn' },
  { id: 200183, name: 'Apotheosis' },
  { id: 62618, name: 'Power Word: Barrier' },
  { id: 47536, name: 'Rapture' },
  { id: 472433, name: 'Evangelism' },
  { id: 15286, name: 'Vampiric Embrace' },
  { id: 64901, name: 'Symbol of Hope' },
  { id: 47788, name: 'Guardian Spirit' },
  { id: 33206, name: 'Pain Suppression' },
  { id: 10060, name: 'Power Infusion' },
  // Druid
  { id: 740, name: 'Tranquility' },
  { id: 391528, name: 'Convoke the Spirits' },
  { id: 33891, name: 'Incarnation: Tree of Life' },
  { id: 197721, name: 'Flourish' },
  { id: 102342, name: 'Ironbark' },
  { id: 29166, name: 'Innervate' },
  { id: 77764, name: 'Stampeding Roar' },
  // Evoker
  { id: 363534, name: 'Rewind' },
  { id: 370537, name: 'Stasis' },
  { id: 374968, name: 'Time Spiral' },
  { id: 357170, name: 'Time Dilation' },
  { id: 359816, name: 'Dream Flight' },
  { id: 370960, name: 'Emerald Communion' },
  { id: 374227, name: 'Zephyr' },
  // Shaman
  { id: 98008, name: 'Spirit Link Totem' },
  { id: 108280, name: 'Healing Tide Totem' },
  { id: 114052, name: 'Ascendance' },
  { id: 207399, name: 'Ancestral Protection Totem' },
  { id: 192077, name: 'Wind Rush Totem' },
  // Paladin
  { id: 31821, name: 'Aura Mastery' },
  { id: 31884, name: 'Avenging Wrath' },
  { id: 1044, name: 'Blessing of Freedom' },
  { id: 6940, name: 'Blessing of Sacrifice' },
  { id: 1022, name: 'Blessing of Protection' },
  { id: 633, name: 'Lay on Hands' },
  // Monk
  { id: 115310, name: 'Revival' },
  { id: 388615, name: 'Restoral' },
  { id: 116849, name: 'Life Cocoon' },
  { id: 322118, name: "Invoke Yu'lon, the Jade Serpent" },
  { id: 325197, name: 'Invoke Chi-Ji, the Red Crane' },
  // other classes
  { id: 51052, name: 'Anti-Magic Zone' },
  { id: 196718, name: 'Darkness' },
  { id: 97462, name: 'Rallying Cry' },
]

export const RAID_COOLDOWN_IDS: readonly number[] = RAID_COOLDOWNS.map((c) => c.id)

/** Moment = pull start. */
export interface CooldownPull extends Moment {
  /** casts of RAID_COOLDOWNS by players, in time order; t = ms since the pull start */
  casts: { player: number; spellId: number; t: number }[]
  /** the pull's player deaths, in time order; t and back (the first sign of life after it, null = none) in ms since the pull start */
  deaths: { player: number; t: number; back: number | null }[]
}

export function raidCooldownsMechanic(id: string): MechanicModule<CooldownPull[], WclEvent[][]> {
  return {
    id,
    fetchExtra(encounter, ask) {
      return ask.events(
        encounter.attempts.map((a) => ({
          fightId: a.fightId,
          startTime: a.start,
          endTime: a.end,
          dataType: 'Casts' as const,
          filter: { types: ['cast'], abilityIds: [...RAID_COOLDOWN_IDS] },
        })),
      )
    },
    analyze(encounter, extra) {
      const known = new Set(RAID_COOLDOWN_IDS)
      return encounter.attempts.map((attempt, index) => {
        const seen = new Set<string>()
        const casts: CooldownPull['casts'] = []
        for (const e of extra?.[index] ?? []) {
          if (e.type !== 'cast' || !encounter.roster.isPlayer(e.sourceID) || !known.has(e.abilityGameID ?? -1)) continue
          const key = `${e.sourceID}|${e.abilityGameID}|${e.timestamp}`
          if (seen.has(key)) continue
          seen.add(key)
          casts.push({ player: e.sourceID!, spellId: e.abilityGameID!, t: e.timestamp - attempt.start })
        }
        casts.sort((a, b) => a.t - b.t || a.player - b.player)
        return {
          ...attempt.moment(attempt.start),
          casts,
          deaths: attempt.deaths.map((d) => {
            const back = attempt.aliveAgainAt(d.player, d.time)
            return { player: d.player, t: d.time - attempt.start, back: back === null ? null : back - attempt.start }
          }),
        }
      })
    },
  }
}
