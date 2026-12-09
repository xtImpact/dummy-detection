/**
 * Turning Warcraft Logs and Raidbots answers into the contract shapes (spec compare.md 2.2,
 * 2.9). Pure.
 */
import type { GearItem, RosterPlayer, TalentNode, TalentPick, TalentTree, TopListEntry } from '../../contracts/api'
import { roleOf } from '../../compare/logic/specs'

type Raw = Record<string, unknown>

const num = (value: unknown, fallback = 0): number => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}
const text = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback)
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as Raw[]) : [])

// ---------------------------------------------------------------- roster (R1)

export function parseGear(raw: unknown): GearItem[] {
  return list(raw).map((item, index) => ({
    slot: item.slot === undefined || item.slot === null ? index : num(item.slot, index),
    id: num(item.id),
    name: text(item.name),
    icon: text(item.icon),
    itemLevel: num(item.itemLevel),
    ...itemExtras(item),
  }))
}

/** Bonus ids, enchant and gems, kept only when present (Wowhead tooltips). */
function itemExtras(item: Raw): Pick<GearItem, 'bonusIds' | 'enchant' | 'gems'> {
  const extras: Pick<GearItem, 'bonusIds' | 'enchant' | 'gems'> = {}
  const bonusIds = (Array.isArray(item.bonusIDs) ? item.bonusIDs : []).map((id) => num(id)).filter((id) => id > 0)
  if (bonusIds.length) extras.bonusIds = bonusIds
  const enchant = num(item.permanentEnchant)
  if (enchant > 0) extras.enchant = enchant
  const gems = list(item.gems).map((gem) => num(gem.id)).filter((id) => id > 0)
  if (gems.length) extras.gems = gems
  return extras
}

function parseStats(raw: unknown): Record<string, number> {
  const stats: Record<string, number> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return stats
  for (const [name, value] of Object.entries(raw as Raw)) {
    if (name === 'Item Level') continue
    const min = value && typeof value === 'object' ? (value as Raw).min : value
    if (min !== undefined && min !== null) stats[name] = num(min)
  }
  return stats
}

/** `data.playerDetails` of R1 → players in the order tanks, healers, dps. */
export function parseRoster(details: unknown): RosterPlayer[] {
  const root = (details as Raw | null)?.data as Raw | undefined
  const buckets = root?.playerDetails
  if (!buckets || typeof buckets !== 'object' || Array.isArray(buckets)) throw new Error('no players for this pull')
  const players: RosterPlayer[] = []
  for (const bucket of ['tanks', 'healers', 'dps']) {
    for (const raw of list((buckets as Raw)[bucket])) {
      const className = text(raw.type)
      const spec = text(list(raw.specs)[0]?.spec)
      const info = raw.combatantInfo && !Array.isArray(raw.combatantInfo) ? (raw.combatantInfo as Raw) : null
      players.push({
        actorId: num(raw.id),
        name: text(raw.name),
        server: text(raw.server),
        class: className,
        spec,
        role: roleOf(className, spec),
        itemLevel: num(raw.minItemLevel),
        stats: info ? parseStats(info.stats) : {},
        gear: info ? parseGear(info.gear) : [],
        talents: info
          ? list(info.talentTree).map((pick): TalentPick => ({ entry: num(pick.id), points: num(pick.rank, 1) }))
          : [],
      })
    }
  }
  return players
}

// ---------------------------------------------------------------- top list (R2)

export function parseTopList(answer: unknown): TopListEntry[] {
  const rankings = (answer as Raw | null)?.rankings
  if (!Array.isArray(rankings)) {
    const error = text((answer as Raw | null)?.error)
    throw new Error(error ? `Warcraft Logs has no ranking: ${error}` : 'Warcraft Logs sent no ranking')
  }
  return list(rankings).map((raw, index) => {
    const server = (raw.server ?? {}) as Raw
    const report = (raw.report ?? {}) as Raw
    return {
      rank: index + 1,
      name: text(raw.name),
      server: text(server.name),
      region: text(server.region),
      amount: Math.round(num(raw.amount)),
      durationMs: num(raw.duration),
      itemLevel: num(raw.bracketData),
      code: text(report.code),
      fightId: num(report.fightID),
      gear: parseGear(raw.gear),
      talents: list(raw.talents).map((pick) => ({ entry: num(pick.talentID), points: num(pick.points, 1) })),
    }
  })
}

export const isAnonymous = (entry: Pick<TopListEntry, 'code'>) => entry.code.startsWith('a:')

// ---------------------------------------------------------------- Raidbots talents (2.2)

/** All specs of Raidbots' talents.json, key 'Hunter-BeastMastery'. */
export function parseTalentTrees(raw: unknown): Record<string, TalentTree> {
  if (!Array.isArray(raw)) throw new Error('talent data is not a list')
  const trees: Record<string, TalentTree> = {}
  for (const spec of list(raw)) {
    const key = `${text(spec.className).replace(/\s+/g, '')}-${text(spec.specName).replace(/\s+/g, '')}`
    const heroEntries: Record<number, string> = {}
    const subTreeNames = new Map<number, string>()
    for (const node of list(spec.subTreeNodes)) {
      for (const entry of list(node.entries)) {
        const name = text(entry.name)
        heroEntries[num(entry.id)] = name
        if (entry.traitSubTreeId !== undefined) subTreeNames.set(num(entry.traitSubTreeId), name)
      }
    }
    const nodes: TalentNode[] = []
    const add = (group: unknown, tree: TalentNode['tree']) => {
      for (const node of list(group)) {
        const subTree = node.subTreeId === undefined || node.subTreeId === null ? undefined : num(node.subTreeId)
        nodes.push({
          id: num(node.id),
          tree,
          heroTree: subTree === undefined ? null : (subTreeNames.get(subTree) ?? null),
          x: num(node.posX),
          y: num(node.posY),
          maxPoints: num(node.maxRanks, 1),
          choice: node.type === 'choice',
          entries: list(node.entries)
            .filter((entry) => typeof entry.name === 'string' && entry.name)
            .map((entry) => ({
              id: num(entry.id),
              name: text(entry.name),
              spellId: entry.spellId === undefined || entry.spellId === null ? null : num(entry.spellId),
              icon: text(entry.icon),
            })),
          next: Array.isArray(node.next) ? node.next.map((id) => num(id)) : [],
        })
      }
    }
    add(spec.classNodes, 'class')
    add(spec.heroNodes, 'hero')
    add(spec.specNodes, 'spec')
    trees[key] = { heroEntries, nodes }
  }
  return trees
}
