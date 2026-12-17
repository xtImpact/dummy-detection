/**
 * The Shattering groups note (screens 6.1): parse three groups out of pasted text (an MRT
 * note, for example) and judge the Shattering soaks again against them. Pure.
 */
import { playerName } from '../../../app/pieces'
import { compareNames, type FromNight } from '../../../panels'
import type { SoakRecord, WrongSoaker } from '../engine/soaks'
import { GROUP_ORDERS } from '../engine/soaks'


// ---------------------------------------------------------------- spellings

/** Every spelling a name may be typed in: lower case, accents dropped, ß read three ways. */
export function nameSpellings(name: string): string[] {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
  if (!base.includes('ß')) return [base]
  return [base, base.replace(/ß/g, 'b'), base.replace(/ß/g, 'ss')]
}

// ---------------------------------------------------------------- parsing

export interface ParsedNote {
  /** player names of groups 1, 2, 3 (a name may be in several) */
  groups: [string[], string[], string[]]
  /** names that matched nobody, once per lower-case form, first spelling kept */
  unknown: string[]
  /** players over all groups */
  recognised: number
}

const NUMBERED = /^(?:(?:soak[-\s]*)?(?:gruppe|grp|group|g|soak)\s*)?([123])\s*[:).-](.*)$/i
const SEPARATORS = /[\s,;:/|\-–—•]+/u
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

export function parseGroupsNote(text: string, roster: readonly string[]): ParsedNote {
  const lookup = new Map<string, string>()
  for (const name of roster) {
    for (const spelling of nameSpellings(name)) if (!lookup.has(spelling)) lookup.set(spelling, name)
  }
  const groups: [string[], string[], string[]] = [[], [], []]
  const unknown: string[] = []
  const unknownSeen = new Set<string>()
  let unnumbered = 0

  for (const raw of text.split(/\r?\n/)) {
    const line = raw
      .replace(/\|c[0-9a-f]{8}/gi, '')
      .replace(/\|r/gi, '')
      .replace(/\{[^}]*\}/g, ' ')
      .trim()
    if (line === '') continue
    let group: number
    let rest: string
    const numbered = NUMBERED.exec(line)
    if (numbered) {
      group = Number(numbered[1])
      rest = numbered[2]
    } else {
      group = Math.min(3, ++unnumbered)
      rest = line
    }
    for (const piece of rest.split(SEPARATORS)) {
      const word = piece.replace(EDGES, '')
      if (word.length < 2) continue
      const player = nameSpellings(word).map((s) => lookup.get(s)).find((p) => p !== undefined)
      if (player !== undefined) {
        const list = groups[group - 1]
        if (!list.includes(player)) list.push(player)
      } else if (!unknownSeen.has(word.toLowerCase())) {
        unknownSeen.add(word.toLowerCase())
        unknown.push(word)
      }
    }
  }
  return { groups, unknown, recognised: groups[0].length + groups[1].length + groups[2].length }
}

export const isNoteActive = (note: ParsedNote | null): note is ParsedNote =>
  note !== null && note.groups.some((g) => g.length > 0)

/** A player's note group: of several, the last in the order G1, G2, G3 wins (rulings screens 13). */
export function noteGroupOf(note: ParsedNote, name: string): number | null {
  let found: number | null = null
  note.groups.forEach((members, i) => {
    if (members.includes(name)) found = i + 1
  })
  return found
}

/** The editor text for the detected groups. */
export function groupsAsNote(groups: readonly (readonly string[])[]): string {
  return groups.map((members, i) => `Group ${i + 1}: ${members.join(' ')}`).join('\n')
}

// ---------------------------------------------------------------- judging again

/**
 * The Shattering soaks in scope judged against the note's groups (screens 6.1). Per night and
 * pull: the best order over the first three soaks, then each soak's wrong, missed and dead
 * from its soakers and its absent lists. Returns the records in the input order.
 */
export function rejudgeWithNote(items: readonly FromNight<SoakRecord>[], note: ParsedNote): FromNight<SoakRecord>[] {
  const groupOf = (item: FromNight<SoakRecord>, id: number) => noteGroupOf(note, playerName(item.report, id))
  const byPull = new Map<string, FromNight<SoakRecord>[]>()
  for (const item of items) {
    const key = `${item.report.log.code}:${item.record.pull}`
    let list = byPull.get(key)
    if (!list) byPull.set(key, (list = []))
    list.push(item)
  }
  const judged = new Map<FromNight<SoakRecord>, FromNight<SoakRecord>>()
  for (const list of byPull.values()) {
    const sorted = [...list].sort((a, b) => a.record.soak - b.record.soak || a.record.t - b.record.t)
    const soakersOf = (item: FromNight<SoakRecord>) => [...item.record.correct, ...item.record.wrong.map((w) => w.player)]
    let order = GROUP_ORDERS[0]
    let fit = -1
    for (const candidate of GROUP_ORDERS) {
      const value = sorted
        .slice(0, 3)
        .reduce((sum, item, j) => sum + soakersOf(item).filter((p) => groupOf(item, p) === candidate[j]).length, 0)
      if (value > fit) {
        order = candidate
        fit = value
      }
    }
    sorted.forEach((item, i) => {
      const expected = order[i % 3]
      const { report } = item
      const byName = (a: number, b: number) => compareNames(playerName(report, a), playerName(report, b))
      const soakers = soakersOf(item).sort(byName)
      const previous = sorted.slice(Math.max(0, i - 2), i).map(soakersOf)
      const wrong: WrongSoaker[] = []
      const correct: number[] = []
      for (const player of soakers) {
        const double = previous.some((list) => list.includes(player))
        const group = groupOf(item, player)
        if (double || (group !== null && group !== expected)) wrong.push({ player, double })
        else correct.push(player)
      }
      const missed = item.record.absentAlive.filter((p) => groupOf(item, p) === expected).sort(byName)
      const deadExpected = item.record.absentDead.filter((p) => groupOf(item, p) === expected).sort(byName)
      judged.set(item, {
        report,
        record: {
          ...item.record,
          expectedGroup: expected,
          soakers,
          correct,
          wrong,
          missed,
          deadExpected,
          clean: wrong.length === 0 && missed.length === 0,
        },
      })
    })
  }
  return items.map((item) => judged.get(item)!)
}
