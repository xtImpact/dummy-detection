/**
 * Reads a SimulationCraft spell data dump (`SpellDataDump/<class>.txt`), spec compare.md 9.1.
 * Pure: text in, data out.
 */
import { token } from '../../src/compare/logic/simc/token.ts'

export interface DumpSpell {
  name: string
  id: number
  passive: boolean
  /** label → every value of that label, in order */
  fields: Map<string, string[]>
  /** the entry's lines after the header */
  lines: string[]
}

export interface ParsedDump {
  /** game version, e.g. '12.1.7.71319'; '' when the header has none */
  version: string
  spells: DumpSpell[]
}

const HEADER = /^Name\s+: (.*?) \(id=(\d+)\)(.*)$/
const FIELD = /^([A-Za-z][A-Za-z ]*?)\s*: ?(.*)$/
/** the start of a field line, used to end a tooltip */
const FIELD_START = /^[A-Z][A-Za-z ]*:/
const EFFECT_START = /^#\d+ \(id=/

export function parseSpellDump(raw: string): ParsedDump {
  const text = raw.replace(/\r/g, '').replace(/ \(desc=[^)]*\)/g, '')
  const lines = text.split('\n')
  const versionMatch = /World of Warcraft (\d+(?:\.\d+)*)/.exec(text)
  const spells: DumpSpell[] = []
  let current: DumpSpell | null = null
  for (const line of lines) {
    if (/^Name\s+: /.test(line)) {
      const header = HEADER.exec(line)
      if (!header) {
        current = null
        continue
      }
      current = {
        name: header[1].trim(),
        id: Number(header[2]),
        passive: /\bPassive\b/.test(header[3]),
        fields: new Map(),
        lines: [],
      }
      spells.push(current)
      continue
    }
    if (!current) continue
    current.lines.push(line)
    const field = FIELD.exec(line)
    if (field) {
      const label = field[1].trim()
      const values = current.fields.get(label) ?? []
      values.push(field[2])
      current.fields.set(label, values)
    }
  }
  return { version: versionMatch?.[1] ?? '', spells }
}

/** Names of the "Affected Spells" lines, in order, without repeats. */
export function affectedSpellNames(spell: DumpSpell): string[] {
  const names: string[] = []
  for (const line of spell.lines) {
    const match = /^\s+Affected Spells: (.*)$/.exec(line)
    if (!match) continue
    for (const item of match[1].matchAll(/(.+?) \((\d+)\)(?:, |$)/g)) {
      const name = item[1].trim()
      if (name && !names.includes(name)) names.push(name)
    }
  }
  return names
}

/** The tooltip text: the field value plus following lines up to a blank line or the next field. */
export function tooltipText(spell: DumpSpell): string {
  const start = spell.lines.findIndex((line) => /^Tooltip\s*:/.test(line))
  if (start < 0) return ''
  const parts = [spell.lines[start].replace(/^Tooltip\s*: ?/, '')]
  for (let i = start + 1; i < spell.lines.length; i++) {
    const line = spell.lines[i]
    if (line.trim() === '' || FIELD_START.test(line)) break
    parts.push(line)
  }
  return parts.join('\n')
}

const isWordish = (ch: string) => /[A-Za-z0-9_']/.test(ch)

/** Whether the first occurrence of `name` in `text` stands on its own. */
export function mentions(text: string, name: string): boolean {
  const at = text.indexOf(name)
  if (at < 0) return false
  const before = at > 0 ? text[at - 1] : ' '
  const after = at + name.length < text.length ? text[at + name.length] : ' '
  return !isWordish(before) && !isWordish(after)
}

/** Effects of a spell: each starts at a `#n (id=` line and runs over its indented lines. */
export function effectsOf(spell: DumpSpell): string[] {
  const effects: string[][] = []
  let current: string[] | null = null
  for (const line of spell.lines) {
    if (EFFECT_START.test(line)) {
      current = [line]
      effects.push(current)
    } else if (current && /^\s/.test(line) && line.trim() !== '') {
      current.push(line)
    } else {
      current = null
    }
  }
  return effects.map((lines) => lines.join('\n'))
}

const REDUCES_AT_ZERO_OR_MORE = [
  '| Absorb Damage',
  '| Absorb Overkill',
  '| Modify Armor%',
  '| Modify Armor by',
  '| Increase Armor',
  '| Modify Dodge%',
  '| Modify Parry%',
  '| Modify Block',
  '| Add Block Value',
  '| Modify Critical Block',
  '| Modify Spell Block',
]
const REDUCES_WHEN_NEGATIVE = [
  '| Modify AoE Damage Taken%',
  '| Modify Damage Taken% (87)',
  '| Modify Damage Done% (79)',
  '| Modify Damage Done% to Caster',
]

/** Does one of the spell's effects reduce damage taken? */
export function reducesDamage(spell: DumpSpell): boolean {
  return effectsOf(spell).some((effect) => {
    const base = Number(/Base Value: (-?\d+(?:\.\d+)?)/.exec(effect)?.[1] ?? 0)
    if (base >= 0 && REDUCES_AT_ZERO_OR_MORE.some((label) => effect.includes(label))) return true
    if (base < 0 && REDUCES_WHEN_NEGATIVE.some((label) => effect.includes(label))) return true
    return false
  })
}

/** At most this many affected spells; a longer list says nothing about any one of them. */
export const MAX_AFFECTED = 30

export interface DumpFacts {
  version: string
  /** aura id → names of the spells it changes, in the order found */
  affected: Record<string, string[]>
  /** aura ids that reduce damage taken */
  mitigation: number[]
  /** tokens of spells that can always be cast */
  fillers: Set<string>
}

/** Everything the generator takes from one class dump. */
export function dumpFacts(raw: string): DumpFacts {
  const { version, spells } = parseSpellDump(raw)
  const known: string[] = []
  const seen = new Set<string>()
  for (const spell of spells) {
    if (spell.passive || spell.name.length < 4 || seen.has(spell.name)) continue
    seen.add(spell.name)
    known.push(spell.name)
  }

  const affected: Record<string, string[]> = {}
  const mitigation: number[] = []
  for (const spell of spells) {
    if (spell.passive || !spell.fields.has('Duration')) continue
    let names = affectedSpellNames(spell)
    if (names.length > MAX_AFFECTED) names = []
    const tooltip = tooltipText(spell)
    if (tooltip) {
      for (const name of known) {
        if (name === spell.name || names.includes(name)) continue
        if (mentions(tooltip, name)) names.push(name)
      }
    }
    if (names.length > 0) affected[String(spell.id)] = names
    if (reducesDamage(spell)) mitigation.push(spell.id)
  }

  const castable = spells.filter((spell) => !spell.passive && spell.fields.has('Class') && spell.fields.has('GCD'))
  const limited = new Set<string>()
  for (const spell of castable) {
    const resources = spell.fields.get('Resource') ?? []
    if (spell.fields.has('Cooldown') || spell.fields.has('Charges') || resources.some((value) => !/Mana/.test(value))) {
      limited.add(spell.name)
    }
  }
  const fillers = new Set<string>()
  for (const spell of castable) if (!limited.has(spell.name)) fillers.add(token(spell.name))

  return { version, affected, mitigation, fillers }
}
