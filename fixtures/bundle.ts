/**
 * Hand-made LogBundles for engine tests (T2, T3, T4): `makeBundle({ ... })` fills in
 * everything not given. Times are log times in ms.
 */
import type { LogActor, LogBundle, LogFight, LogStreams, WclEvent } from '../src/contracts/wcl'

export interface BundleInput {
  code?: string
  title?: string
  /** epoch ms of the report start */
  startTime?: number
  /** players: report actor id, name, class in WCL spelling */
  players: { id: number; name: string; class: string }[]
  npcs?: { id: number; gameId: number; name: string }[]
  pets?: { id: number; name: string; owner: number }[]
  abilities?: { id: number; name: string; school?: number }[]
  fights: {
    id: number
    start: number
    end: number
    kill?: boolean
    bossPct?: number
    /** [WCL phase id, log time] */
    phases?: [number, number][]
    /** default: every player; pass null for "WCL sent no list" */
    friendlyPlayers?: number[] | null
    wipeCalledTime?: number
  }[]
  streams?: Partial<LogStreams>
  /** healer id → spec, the same for every fight; or per fight id */
  healers?: Record<number, string> | { fightId: number; healers: Record<number, string> }[]
  phaseHealth?: LogBundle['phaseHealth']
}

/** One event: `ev('damage', 12_000, 1, { sourceID: 50, targetID: 3, abilityGameID: 1292403, amount: 900 })`. */
export function ev(type: string, timestamp: number, fight: number, fields: Partial<WclEvent> = {}): WclEvent {
  return { ...fields, type, timestamp, fight }
}

export function makeBundle(input: BundleInput): LogBundle {
  const actors: LogActor[] = [
    ...input.players.map((p) => ({ id: p.id, gameId: null, name: p.name, type: 'Player', subType: p.class, petOwner: null })),
    ...(input.npcs ?? []).map((n) => ({ id: n.id, gameId: n.gameId, name: n.name, type: 'NPC', subType: '', petOwner: null })),
    ...(input.pets ?? []).map((p) => ({ id: p.id, gameId: null, name: p.name, type: 'Pet', subType: '', petOwner: p.owner })),
  ]
  const fights: LogFight[] = [...input.fights]
    .sort((a, b) => a.start - b.start)
    .map((f) => ({
      id: f.id,
      name: "Ula'tek",
      startTime: f.start,
      endTime: f.end,
      kill: f.kill ?? false,
      bossPercentage: f.bossPct ?? (f.kill ? 0 : 50),
      fightPercentage: null,
      friendlyPlayers: f.friendlyPlayers === undefined ? input.players.map((p) => p.id) : f.friendlyPlayers,
      phaseTransitions: (f.phases ?? [[1, f.start]]).map(([id, startTime]) => ({ id, startTime })),
      wipeCalledTime: f.wipeCalledTime ?? null,
    }))
  const nameOf = (id: number) => input.players.find((p) => p.id === id)?.name ?? ''
  const healerList = (map: Record<number, string>) =>
    Object.entries(map).map(([id, spec]) => ({ id: Number(id), name: nameOf(Number(id)), spec }))
  const healers = Array.isArray(input.healers)
    ? input.healers.map((h) => ({ fightId: h.fightId, healers: healerList(h.healers) }))
    : input.healers
      ? fights.map((f) => ({ fightId: f.id, healers: healerList(input.healers as Record<number, string>) }))
      : []
  return {
    code: input.code ?? 'HandMadeLog00001',
    title: input.title ?? 'Hand-made log',
    startTime: input.startTime ?? Date.UTC(2026, 11, 8, 19, 0, 0),
    endTime: (input.startTime ?? Date.UTC(2026, 11, 8, 19, 0, 0)) + Math.max(0, ...fights.map((f) => f.endTime)),
    fights,
    actors,
    abilities: (input.abilities ?? []).map((a) => ({ gameId: a.id, name: a.name, school: a.school ?? null })),
    healers,
    streams: {
      deaths: [],
      hitsWithHealth: [],
      bossRequested: [],
      lowHealthHits: [],
      damageToNpc: [],
      defensiveAuras: [],
      healerCasts: [],
      ...input.streams,
    },
    phaseHealth: input.phaseHealth ?? [],
  }
}
