/**
 * Venomous Heart windows (spec ulatek-rest.md 3): the windows, damage to heart and boss per
 * player, who switched to the heart when, Falling Debris hits and deaths in each window.
 * Also the Falling Debris hit list (3.7, kept; no screen lists it, rulings screens 9) and the
 * window rule Compare uses for any log (rulings compare 1).
 */
import type { BossModule, MechanicModule } from '../../../contracts/boss'
import type { Attempt, Encounter } from '../../../contracts/encounter'
import type { Moment } from '../../../contracts/report'
import type { AskReport, TableAnswer, TableRequest, WclEvent, WindowEventsRequest } from '../../../contracts/wcl'
import { findAvoidableHits, type AvoidableHit } from '../../../engine/kit'
import { MECHANIC, NPC, SPELL } from '../definition'

/** A window still open after the last event ends at most this long after it opened. */
export const HEART_OPEN_LIMIT_MS = 21_000
const CASTS_BEFORE_MS = 1000
const DEBRIS_MARGIN_MS = 500
const AOE_BEFORE_MS = 50
const AOE_AFTER_MS = 3500
const BEGINCAST_MAX_MS = 4000
const BEGINCAST_BEFORE_START_MS = 200

/** Casts that say nothing about the target (lower-cased names). */
export const SWITCH_PASSIVES: ReadonlySet<string> = new Set([
  'bloodlust',
  'ebon might',
  'empowering venom',
  'fatebound coin (heads)',
  'fatebound coin (tails)',
  'heroism',
  'power infusion',
  'prescience',
  'skyfury',
  'time warp',
  'trueshot',
  'windfury totem',
])

// ---------------------------------------------------------------- result

export interface HeartSwitch {
  /** switch time, ms since the pull start */
  t: number
  /** switch time − the window's first switch time */
  delayMs: number
  abilityId: number
  /** the cast targeted the heart, or its damage hit the heart */
  kind: 'direct' | 'aoe'
}

export interface HeartPlayer {
  player: number
  /** as Warcraft Logs reports it, i.e. with the +100 % the heart takes */
  heart: number
  boss: number
  /** heart + boss */
  effective: number
  /** everything else the player hit in the window */
  other: number
  /** heart / effective × 100, one decimal; 0 when effective is 0 */
  heartShare: number
  debrisHits: number
  switch: HeartSwitch | null
  deadAtStart: boolean
  /** ms from the window start to the player's first death in the window; null = none */
  diedAfterMs: number | null
}

export interface HeartTotals {
  heart: number
  boss: number
  effective: number
  other: number
  debrisHits: number
}

/** Moment = the window start. */
export interface HeartWindow extends Moment {
  /** from 1 per pull */
  window: number
  /** phase key at the window start */
  phase: string
  durationMs: number
  firstSwitch: { player: number; abilityId: number; t: number } | null
  totals: HeartTotals
  /** effective damage desc, then name */
  players: HeartPlayer[]
}

export interface HeartResult {
  /** pull order, then window number */
  windows: HeartWindow[]
  /** every Falling Debris hit on a player (3.7) */
  debrisHits: AvoidableHit[]
}

/** The Warcraft Logs answers of one window. */
export interface HeartWindowAnswers {
  pull: number
  window: number
  all: TableAnswer
  boss: TableAnswer
  heart: TableAnswer
  casts: WclEvent[]
  heartHits: WclEvent[]
}

export type HeartExtra = HeartWindowAnswers[]

// ---------------------------------------------------------------- windows

export interface TimeSpan {
  start: number
  end: number
}

/** Buff windows of one ability: applybuff opens (if none is open), removebuff closes. */
export function buffWindows(events: readonly WclEvent[], abilityId: number, fightEnd: number): TimeSpan[] {
  const windows: TimeSpan[] = []
  let open: number | null = null
  for (const event of events) {
    if (event.abilityGameID !== abilityId) continue
    if (event.type === 'applybuff') {
      if (open === null) open = event.timestamp
    } else if (event.type === 'removebuff' && open !== null) {
      windows.push({ start: open, end: event.timestamp })
      open = null
    }
  }
  if (open !== null) windows.push({ start: open, end: Math.min(fightEnd, open + HEART_OPEN_LIMIT_MS) })
  return windows
}

/** Venomous Heart windows; Rage of the Shackled only when Venomous Heart gives none. Log times. */
export function heartWindowsOf(events: readonly WclEvent[], fightEnd: number): TimeSpan[] {
  const windows = buffWindows(events, SPELL.venomousHeart, fightEnd)
  return windows.length > 0 ? windows : buffWindows(events, SPELL.rageOfTheShackled, fightEnd)
}

/** Compare's rule: the same windows, in ms since the fight start. */
export function findHeartWindows(events: WclEvent[], fight: { startTime: number; endTime: number }): TimeSpan[] {
  return heartWindowsOf(events, fight.endTime).map((window) => ({
    start: window.start - fight.startTime,
    end: window.end - fight.startTime,
  }))
}

export const heartCompareWindows: NonNullable<BossModule['compareWindows']> = {
  label: 'Heart windows',
  filter: { abilityIds: [SPELL.venomousHeart, SPELL.rageOfTheShackled], types: ['applybuff', 'removebuff'] },
  find: findHeartWindows,
}

function attemptWindows(attempt: Attempt): TimeSpan[] {
  return heartWindowsOf(attempt.events, attempt.end)
}

// ---------------------------------------------------------------- switches (3.4)

export interface SwitchFound {
  /** log time */
  time: number
  abilityId: number
  kind: 'direct' | 'aoe'
}

export interface SwitchInput {
  /** friendly casts from window start − 1 s to the end */
  casts: readonly WclEvent[]
  /** friendly damage on the heart in the window */
  heartHits: readonly WclEvent[]
  /** window start, log time */
  start: number
  heartActorId: number | null
  isPlayer(actorId: number | null | undefined): boolean
  abilityName(abilityId: number): string | undefined
}

/** Each player's earliest switch to the heart in one window. Pets never switch. */
export function detectHeartSwitches(input: SwitchInput): Map<number, SwitchFound> {
  const nameOf = (id: number) => {
    const name = input.abilityName(id)?.trim().toLowerCase()
    return name ? name : undefined
  }
  const byId = new Map<string, number[]>()
  const byName = new Map<string, number[]>()
  const push = (map: Map<string, number[]>, key: string, time: number) => {
    const list = map.get(key)
    if (list) list.push(time)
    else map.set(key, [time])
  }
  for (const hit of input.heartHits) {
    if (hit.type !== 'damage' || hit.tick) continue
    if (!input.isPlayer(hit.sourceID)) continue
    const id = hit.abilityGameID ?? 0
    if (id <= 1) continue
    push(byId, `${hit.sourceID}:${id}`, hit.timestamp)
    const name = nameOf(id)
    if (name) push(byName, `${hit.sourceID}:${name}`, hit.timestamp)
  }

  const casts = [...input.casts].sort((a, b) => a.timestamp - b.timestamp)
  const begins = new Map<string, number>()
  const found = new Map<number, SwitchFound>()
  for (const cast of casts) {
    const player = cast.sourceID
    if (player === undefined || !input.isPlayer(player)) continue
    const id = cast.abilityGameID ?? 0
    if (id <= 1) continue
    const key = `${player}:${id}`
    if (cast.type === 'begincast') {
      begins.set(key, cast.timestamp)
      continue
    }
    if (cast.type !== 'cast' && cast.type !== 'empowerstart') continue

    let kind: SwitchFound['kind'] | null = null
    if (input.heartActorId !== null && cast.targetID === input.heartActorId) {
      kind = 'direct'
    } else if (cast.timestamp >= input.start) {
      const name = nameOf(id)
      if (!(name && SWITCH_PASSIVES.has(name))) {
        const times = byId.get(key) ?? (name ? byName.get(`${player}:${name}`) : undefined)
        const from = cast.timestamp - AOE_BEFORE_MS
        const to = cast.timestamp + AOE_AFTER_MS
        if (times?.some((time) => time >= from && time <= to)) kind = 'aoe'
      }
    }
    if (kind === null) continue

    const begin = begins.get(key)
    const usesBegin =
      begin !== undefined && cast.timestamp - begin <= BEGINCAST_MAX_MS && begin >= input.start - BEGINCAST_BEFORE_START_MS
    const time = Math.max(usesBegin ? begin : cast.timestamp, input.start)
    const earlier = found.get(player)
    if (!earlier || time < earlier.time) found.set(player, { time, abilityId: id, kind })
  }
  return found
}

// ---------------------------------------------------------------- window record (3.5, 3.6)

function playerTotals(encounter: Encounter, answer: TableAnswer | undefined): Map<number, number> {
  const totals = new Map<number, number>()
  for (const entry of answer ?? []) {
    if (!encounter.roster.isPlayer(entry.actorId)) continue
    totals.set(entry.actorId, (totals.get(entry.actorId) ?? 0) + entry.total)
  }
  return totals
}

const oneDecimal = (value: number) => Math.round(value * 10) / 10

function buildWindow(
  encounter: Encounter,
  attempt: Attempt,
  span: TimeSpan,
  number: number,
  answers: HeartWindowAnswers | undefined,
): HeartWindow {
  const { roster } = encounter
  const { start, end } = span
  const heartActorId = roster.npcByGameId(NPC.venomousHeart)?.id ?? null

  const all = playerTotals(encounter, answers?.all)
  const boss = playerTotals(encounter, answers?.boss)
  const heart = playerTotals(encounter, answers?.heart)

  const debris = new Map<number, number>()
  for (const event of attempt.events) {
    if (event.type !== 'damage' || event.tick || event.abilityGameID !== SPELL.fallingDebris) continue
    if (event.timestamp < start - DEBRIS_MARGIN_MS || event.timestamp > end + DEBRIS_MARGIN_MS) continue
    const target = event.targetID
    if (target === undefined || !roster.isPlayer(target)) continue
    debris.set(target, (debris.get(target) ?? 0) + 1)
  }

  const switches =
    heartActorId === null
      ? new Map<number, SwitchFound>()
      : detectHeartSwitches({
          casts: answers?.casts ?? [],
          heartHits: answers?.heartHits ?? [],
          start,
          heartActorId,
          isPlayer: (id) => roster.isPlayer(id),
          abilityName: (id) => encounter.abilityName(id),
        })

  const diedAfter = new Map<number, number>()
  for (const death of attempt.deaths) {
    if (death.time < start || death.time > end || diedAfter.has(death.player)) continue
    diedAfter.set(death.player, death.time - start)
  }

  let first: { player: number; found: SwitchFound } | null = null
  for (const player of roster.sortedByName(switches.keys())) {
    const found = switches.get(player)!
    if (!first || found.time < first.found.time) first = { player, found }
  }

  const ids = new Set<number>([
    ...all.keys(),
    ...boss.keys(),
    ...heart.keys(),
    ...debris.keys(),
    ...switches.keys(),
    ...diedAfter.keys(),
  ])
  const players: HeartPlayer[] = []
  for (const player of ids) {
    if (!roster.isPlayer(player)) continue
    const heartDamage = heart.get(player) ?? 0
    const bossDamage = boss.get(player) ?? 0
    const effective = heartDamage + bossDamage
    const found = switches.get(player)
    players.push({
      player,
      heart: heartDamage,
      boss: bossDamage,
      effective,
      other: Math.max(0, (all.get(player) ?? 0) - effective),
      heartShare: effective > 0 ? oneDecimal((heartDamage / effective) * 100) : 0,
      debrisHits: debris.get(player) ?? 0,
      switch:
        found && first
          ? { t: found.time - attempt.start, delayMs: found.time - first.found.time, abilityId: found.abilityId, kind: found.kind }
          : null,
      deadAtStart: attempt.isDeadAt(player, start),
      diedAfterMs: diedAfter.get(player) ?? null,
    })
  }
  players.sort((a, b) => b.effective - a.effective || roster.compareByName(a.player, b.player))

  const totals: HeartTotals = { heart: 0, boss: 0, effective: 0, other: 0, debrisHits: 0 }
  for (const row of players) {
    totals.heart += row.heart
    totals.boss += row.boss
    totals.effective += row.effective
    totals.other += row.other
    totals.debrisHits += row.debrisHits
  }

  return {
    ...attempt.moment(start),
    window: number,
    phase: attempt.phaseAt(start),
    durationMs: end - start,
    firstSwitch: first
      ? { player: first.player, abilityId: first.found.abilityId, t: first.found.time - attempt.start }
      : null,
    totals,
    players,
  }
}

// ---------------------------------------------------------------- the mechanic

async function fetchHeartAnswers(encounter: Encounter, ask: AskReport): Promise<HeartExtra> {
  const bossActorId = encounter.roster.npcByGameId(NPC.ulatek)?.id
  const heartActorId = encounter.roster.npcByGameId(NPC.venomousHeart)?.id
  const tables: TableRequest[] = []
  const events: WindowEventsRequest[] = []
  const plan: { pull: number; window: number; all: number; boss?: number; heart?: number; casts?: number; hits?: number }[] = []

  for (const attempt of encounter.attempts) {
    attemptWindows(attempt).forEach(({ start, end }, index) => {
      const table = (targetActorId?: number) =>
        tables.push({ fightId: attempt.fightId, startTime: start, endTime: end, dataType: 'DamageDone', targetActorId }) - 1
      const entry: (typeof plan)[number] = { pull: attempt.n, window: index + 1, all: table() }
      if (bossActorId !== undefined) entry.boss = table(bossActorId)
      if (heartActorId !== undefined) {
        entry.heart = table(heartActorId)
        entry.casts =
          events.push({
            fightId: attempt.fightId,
            startTime: Math.max(0, start - CASTS_BEFORE_MS),
            endTime: end,
            dataType: 'Casts',
          }) - 1
        entry.hits =
          events.push({
            fightId: attempt.fightId,
            startTime: start,
            endTime: end,
            dataType: 'DamageDone',
            targetActorId: heartActorId,
            filter: { noTicks: true, abilityIdAbove: 1 },
          }) - 1
      }
      plan.push(entry)
    })
  }

  const [tableAnswers, eventAnswers] = await Promise.all([
    tables.length > 0 ? ask.tables(tables) : Promise.resolve([] as TableAnswer[]),
    events.length > 0 ? ask.events(events) : Promise.resolve([] as WclEvent[][]),
  ])
  const tableAt = (index: number | undefined) => (index === undefined ? [] : tableAnswers[index] ?? [])
  const eventsAt = (index: number | undefined) => (index === undefined ? [] : eventAnswers[index] ?? [])
  return plan.map((entry) => ({
    pull: entry.pull,
    window: entry.window,
    all: tableAt(entry.all),
    boss: tableAt(entry.boss),
    heart: tableAt(entry.heart),
    casts: eventsAt(entry.casts),
    heartHits: eventsAt(entry.hits),
  }))
}

export const heart: MechanicModule<HeartResult, HeartExtra> = {
  id: MECHANIC.heart,
  requests: [
    { stream: 'ability', ids: [SPELL.venomousHeart, SPELL.rageOfTheShackled] },
    { stream: 'ability', ids: [SPELL.fallingDebris] },
  ],
  avoidable: { ids: [SPELL.fallingDebris] },
  fetchExtra: fetchHeartAnswers,
  analyze(encounter, extra) {
    const answers = new Map((extra ?? []).map((entry) => [`${entry.pull}:${entry.window}`, entry]))
    const windows: HeartWindow[] = []
    for (const attempt of encounter.attempts) {
      attemptWindows(attempt).forEach((span, index) => {
        windows.push(buildWindow(encounter, attempt, span, index + 1, answers.get(`${attempt.n}:${index + 1}`)))
      })
    }
    return { windows, debrisHits: findAvoidableHits(encounter, { ids: [SPELL.fallingDebris] }) }
  },
}
