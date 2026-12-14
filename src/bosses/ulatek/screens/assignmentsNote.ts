/**
 * The assignments note (screens 5.6): pasted raid assignments, for example a Viserio export
 * for NSRT or MRT, read without relying on one exact format. Every line that names raid
 * members becomes a labelled player list; the line above it without names is its heading.
 * NSRT reminder lines (`tag:…;text:…`) and NSRT kick blocks (`intstart` … `intend`) are read
 * by their fields; NSRT cooldown lines (`spellid:…`) become a cooldown plan. Names in the
 * note's invite list count as raid members even when the log does not have them. Each line
 * gets a guessed use, which the user can change. Pure.
 */
import { RAID_COOLDOWNS } from '../engine/raidCooldowns'
import { nameSpellings } from './soaksNote'

export type AssignmentUse =
  | 'ignore'
  | 'sideA'
  | 'sideB'
  | 'bigEgg'
  | 'smallEgg'
  | 'shattering1'
  | 'shattering2'
  | 'shattering3'
  | 'kick'
  | 'cooldown'

export const ASSIGNMENT_USES: readonly { use: AssignmentUse; label: string }[] = [
  { use: 'ignore', label: 'Not checked' },
  { use: 'sideA', label: 'P2 side A' },
  { use: 'sideB', label: 'P2 side B' },
  { use: 'bigEgg', label: 'P2 Doomscale egg' },
  { use: 'smallEgg', label: 'P2 small eggs' },
  { use: 'kick', label: 'Anguished Cry kick' },
  { use: 'cooldown', label: 'Cooldown timing' },
  { use: 'shattering1', label: 'Shattering group 1' },
  { use: 'shattering2', label: 'Shattering group 2' },
  { use: 'shattering3', label: 'Shattering group 3' },
]

export interface AssignmentLine {
  /** stable between pastes of the same note: heading, label and repeat number */
  key: string
  /** the last line above without raid members; '' when none */
  heading: string
  label: string
  /** NSRT lines with a time: "4:20" from the pull start (phase 1), "P2 0:30" from a later phase; else null */
  when: string | null
  /** NSRT cooldown lines: the spell and when; else null */
  cooldown: { spellId: number; phase: number; seconds: number } | null
  /** raid members named on the line, in order, once each */
  players: string[]
  guess: AssignmentUse
}

export interface ParsedAssignments {
  lines: AssignmentLine[]
  /** names that are not in the logs: from the invite list, NSRT tags and kick blocks, once each */
  unknown: string[]
}

/** The chosen use per line key; lines without one keep their guess. */
export type AssignmentUses = Readonly<Record<string, AssignmentUse>>

export interface Assignments {
  /** side A, then side B */
  sides: [{ label: string; players: string[] }, { label: string; players: string[] }]
  bigEgg: string[]
  smallEgg: string[]
  shattering: [string[], string[], string[]]
  /** one entry per Anguished Cry, in note order */
  kicks: string[][]
  /** one entry per player and cooldown line, in note order */
  cooldowns: PlannedCooldown[]
}

export interface PlannedCooldown {
  player: string
  spellId: number
  name: string
  /** the NSRT phase the time counts from; 1 = the pull start */
  phase: number
  seconds: number
}

/** "3:34" from the pull start (phase 1), "P2 0:30" from the start of a later phase */
export const planTimeText = (plan: { phase: number; seconds: number }) =>
  `${plan.phase === 1 ? '' : `P${plan.phase} `}${formatTime(plan.seconds)}`

const COOLDOWN_NAME = new Map(RAID_COOLDOWNS.map((c) => [c.id, c.name]))
export const cooldownName = (spellId: number) => COOLDOWN_NAME.get(spellId) ?? `Spell ${spellId}`

// ---------------------------------------------------------------- cleaning

const MARKERS = ['', 'Star', 'Circle', 'Diamond', 'Triangle', 'Moon', 'Square', 'Cross', 'Skull']
const MARKER_NUMBER: Record<string, number> = { star: 1, circle: 2, diamond: 3, triangle: 4, moon: 5, square: 6, cross: 7, x: 7, skull: 8 }

function clean(line: string): string {
  return line
    .replace(/\|+c[0-9a-f]{8}/gi, '')
    .replace(/\|+r/gi, '')
    .replace(/\{([^}]*)\}/g, (_, inner: string) => {
      const word = inner.trim().toLowerCase()
      const n = /^rt(\d)$/.exec(word)?.[1]
      const marker = MARKERS[n !== undefined ? Number(n) : (MARKER_NUMBER[word] ?? 0)]
      return marker ? ` ${marker} ` : ' '
    })
    .trim()
}

const SEPARATORS = /[\s,;:/|\-–—•()[\]]+/u
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu
const ROLE_WORD = /^(everyone|tanks?|healers?|damage|dps|melee|ranged|group\d|\d+)$/i

const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

// ---------------------------------------------------------------- parsing

export function parseAssignments(text: string, roster: readonly string[]): ParsedAssignments {
  const lookup = new Map<string, string>()
  for (const name of roster) {
    for (const spelling of nameSpellings(name)) if (!lookup.has(spelling)) lookup.set(spelling, name)
  }
  // raid members of the invite list the logs do not have
  const invited = new Set<string>()
  for (const raw of text.split(/\r?\n/)) {
    const list = /(^|;)\s*invitelist\s*:([^;]*)/i.exec(raw)?.[2]
    for (const entry of list?.split(',') ?? []) {
      const name = entry.split('-')[0].trim()
      if (name === '' || nameSpellings(name).some((s) => lookup.has(s))) continue
      invited.add(name)
      for (const spelling of nameSpellings(name)) if (!lookup.has(spelling)) lookup.set(spelling, name)
    }
  }
  const unknown: string[] = []
  const flag = (word: string) => {
    if (!ROLE_WORD.test(word) && !unknown.some((u) => u.toLowerCase() === word.toLowerCase())) unknown.push(word)
  }
  const playerOf = (word: string) => {
    const player = nameSpellings(word).map((s) => lookup.get(s)).find((p) => p !== undefined)
    if (player !== undefined && invited.has(player)) flag(player)
    return player
  }

  const lines: Omit<AssignmentLine, 'key' | 'guess'>[] = []
  const kickLines = new Set<number>()
  /** players and leftover words of a piece of text; `strict` flags words that are not names */
  const split = (piece: string, strict: boolean) => {
    const players: string[] = []
    const rest: string[] = []
    for (const raw of piece.split(SEPARATORS)) {
      const word = raw.replace(EDGES, '')
      if (word === '') continue
      const player = word.length >= 2 ? playerOf(word) : undefined
      if (player !== undefined) {
        if (!players.includes(player)) players.push(player)
      } else {
        if (strict) flag(word)
        rest.push(word)
      }
    }
    return { players, rest }
  }

  let heading = ''
  let inKicks = false
  let kickNumber = 0
  for (const raw of text.split(/\r?\n/)) {
    const lower = raw.trim().toLowerCase()
    if (lower === 'intstart') {
      inKicks = true
      kickNumber = 0
      continue
    }
    if (lower === 'intend') {
      inKicks = false
      heading = ''
      continue
    }
    const line = clean(raw)
    if (line === '') {
      if (!inKicks) heading = '' // a blank line ends a heading
      continue
    }

    if (inKicks) {
      kickNumber += 1
      // markers stay in the label; every other word should be a name
      const markers = line.split(/\s+/).filter((w) => MARKERS.includes(w) && w !== '')
      const { players } = split(line.split(/\s+/).filter((w) => !MARKERS.includes(w)).join(' '), true)
      kickLines.add(lines.length)
      lines.push({ heading: 'Kick order', label: [`Kick ${kickNumber}`, ...markers].join(' '), when: null, cooldown: null, players })
      continue
    }

    const fields = nsrtFields(line)
    if (fields) {
      if (fields.has('encounterid') || fields.has('invitelist')) continue
      const players = fields.has('tag') ? split(fields.get('tag')!, true).players : []
      const assign = fields.get('assign')
      const fromAssign = assign !== undefined ? split(assign, false) : null
      if (fromAssign) for (const p of fromAssign.players) if (!players.includes(p)) players.push(p)
      if (players.length === 0) continue
      const time = Number(fields.get('time'))
      const phase = Number(fields.get('ph') ?? '1') || 1
      const timed = fields.has('time') && Number.isFinite(time)
      const spellId = Number(fields.get('spellid'))
      const cooldown = fields.has('spellid') && Number.isInteger(spellId) && timed ? { spellId, phase, seconds: Math.max(0, time) } : null
      const label = fields.get('text') ?? fromAssign?.rest.join(' ') ?? (fields.has('spellid') ? cooldownName(spellId) : '')
      // NSRT counts phase 1 times from the pull start
      const when = timed ? `${phase === 1 ? '' : `P${phase} `}${formatTime(Math.max(0, time))}` : null
      // NSRT lines stand on their own: no heading
      lines.push({ heading: '', label: label.trim(), when, cooldown: fields.has('text') ? null : cooldown, players })
      continue
    }

    const { players, rest } = split(line, false)
    const label = rest.join(' ')
    if (players.length === 0) {
      heading = label
      continue
    }
    lines.push({ heading, label, when: null, cooldown: null, players })
  }

  const seen = new Map<string, number>()
  const guesses = guessUses(lines, kickLines)
  return {
    lines: lines.map((line, i) => {
      const base = `${line.heading}|${line.label}`.toLowerCase()
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      return { ...line, key: `${base}|${n}`, guess: guesses[i] }
    }),
    unknown,
  }
}

/** `key:value;key:value` fields of an NSRT line, keys lower-cased; null when it is not one. */
function nsrtFields(line: string): Map<string, string> | null {
  if (!/(^|;)\s*(tag|text|time|ph|spellid|assign|encounterid|invitelist)\s*:/i.test(line)) return null
  const fields = new Map<string, string>()
  for (const part of line.split(';')) {
    const colon = part.indexOf(':')
    if (colon <= 0) continue
    fields.set(part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim())
  }
  return fields
}

function guessUses(lines: readonly Omit<AssignmentLine, 'key' | 'guess'>[], kickLines: ReadonlySet<number>): AssignmentUse[] {
  let sides = 0
  let groups = 0
  return lines.map((line, i) => {
    if (kickLines.has(i)) return 'kick'
    if (line.cooldown) return 'cooldown'
    const words = `${line.heading} ${line.label}`.toLowerCase()
    if (/\b(intermission|shattering)\b/.test(words)) {
      groups += 1
      return groups <= 3 ? (`shattering${groups}` as AssignmentUse) : 'ignore'
    }
    if (/\b(egg|eggs)\b/.test(words)) {
      if (/\b(big|doomscale)\b/.test(words)) return 'bigEgg'
      if (/\bsmall\b/.test(words)) return 'smallEgg'
      return 'ignore'
    }
    // P1 soaks ("Left Soak #2") belong to the soaks note, not to the P2 sides
    if (/\bsoaks?\b/.test(words)) return 'ignore'
    if (/\bleft\b/.test(words)) {
      sides += 1
      return 'sideA'
    }
    if (/\bright\b/.test(words)) {
      sides += 1
      return 'sideB'
    }
    if (/\bsides?\b/.test(words)) {
      sides += 1
      return sides === 1 ? 'sideA' : sides === 2 ? 'sideB' : 'ignore'
    }
    return 'ignore'
  })
}

// ---------------------------------------------------------------- resolving

export const useOf = (line: AssignmentLine, uses: AssignmentUses): AssignmentUse => uses[line.key] ?? line.guess

export function resolveAssignments(parsed: ParsedAssignments, uses: AssignmentUses): Assignments {
  const out: Assignments = {
    sides: [
      { label: '', players: [] },
      { label: '', players: [] },
    ],
    bigEgg: [],
    smallEgg: [],
    shattering: [[], [], []],
    kicks: [],
    cooldowns: [],
  }
  const add = (list: string[], players: readonly string[]) => {
    for (const p of players) if (!list.includes(p)) list.push(p)
  }
  for (const line of parsed.lines) {
    const use = useOf(line, uses)
    if (use === 'sideA' || use === 'sideB') {
      const side = out.sides[use === 'sideA' ? 0 : 1]
      if (side.label === '') side.label = line.label || line.heading
      add(side.players, line.players)
    } else if (use === 'bigEgg') add(out.bigEgg, line.players)
    else if (use === 'smallEgg') add(out.smallEgg, line.players)
    else if (use === 'kick') out.kicks.push([...line.players])
    else if (use === 'cooldown' && line.cooldown) {
      const { spellId, phase, seconds } = line.cooldown
      for (const player of line.players) out.cooldowns.push({ player, spellId, name: cooldownName(spellId), phase, seconds })
    }
    else if (use.startsWith('shattering')) add(out.shattering[Number(use.slice(-1)) - 1], line.players)
  }
  out.sides.forEach((side, i) => {
    if (side.label === '') side.label = `Side ${i === 0 ? 'A' : 'B'}`
  })
  return out
}

/** Whether anything is assigned at all. */
export const hasAssignments = (a: Assignments) =>
  a.sides.some((s) => s.players.length > 0) ||
  a.bigEgg.length > 0 ||
  a.smallEgg.length > 0 ||
  a.kicks.length > 0 ||
  a.cooldowns.length > 0 ||
  a.shattering.some((g) => g.length > 0)
