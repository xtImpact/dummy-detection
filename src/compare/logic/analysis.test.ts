import { describe, expect, it } from 'vitest'
import type { CastLog } from '../../contracts/api'
import { REPORT_SCHEMA, type Report } from '../../contracts/report'
import { align, myWeight, theirWeight, wholePullSegments, windowSegments } from './align'
import { analyzeComparison, usablePairs, type ComparisonInput } from './analysis'
import { compareAura, stackBin } from './auraCompare'
import { NO_PREFS } from './drill'
import { arrange, phi, sideRelevance } from './relevance'
import { abilityRows, rateVerdict, totalPerSecond, uptimes, weighted } from './rows'
import { compareRule, judgeCast, knownAuras, playerBuild } from './rules'
import { buildSide, buildTracks, stackSegments, stacksBefore } from './side'
import { kish, levelOf, subtract, twoShareZ, union, welch } from './stats'
import { compareSurvival, defensivePresses } from './survival'

function makeLog(fields: Partial<CastLog> = {}): CastLog {
  return {
    code: 'AbCdEfGh1234',
    fightId: 1,
    fightStart: 0,
    playerId: 7,
    playerName: 'Aya',
    role: 'dps',
    durationMs: 100_000,
    kill: false,
    phases: [],
    specId: 63,
    aliveUntil: 100_000,
    casts: [],
    auras: [],
    damage: [],
    healing: [],
    hitsTaken: [],
    buffsAtPull: [],
    abilities: { 1: { name: 'Fireball', icon: 'fb' }, 2: { name: 'Pyroblast', icon: 'pb' }, 50: { name: 'Hot Streak', icon: 'hs' }, 2825: { name: 'Bloodlust', icon: 'bl' } },
    personalDefensiveIds: [],
    ...fields,
  }
}

const aura = (t: number, change: CastLog['auras'][number]['change'], auraId: number, stacks = 0, kind: 'own' | 'enemy' | 'ally' = 'own', target = '', source = 7) => ({
  t,
  change,
  auraId,
  stacks,
  source,
  target,
  kind,
})

describe('helpers', () => {
  it('statistics', () => {
    expect(twoShareZ(0.5, 10, 0.5, 10)).toBe(0)
    expect(twoShareZ(0.8, 50, 0.2, 50)).toBeGreaterThan(5)
    expect(welch([1, 1], [1, 1])).toBe(0)
    expect(welch([2, 2], [1, 1])).toBe(Number.POSITIVE_INFINITY)
    expect(kish([1, 1, 1, 1])).toBe(4)
    expect(kish([1, 0.5])).toBeCloseTo(2.25 / 1.25)
    expect(levelOf(-3)).toBe('strong')
    expect(levelOf(2.9)).toBe('likely')
    expect(union([{ start: 5, end: 8 }, { start: 0, end: 5 }, { start: 9, end: 9 }])).toEqual([{ start: 0, end: 8 }])
    expect(subtract({ start: 0, end: 10 }, [{ start: 2, end: 3 }, { start: 8, end: 12 }])).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 8 },
    ])
  })

  it('tracks: points before the first event, values, buffs at the pull', () => {
    const log = makeLog({
      auras: [aura(1000, 'stackUp', 50, 3), aura(2000, 'remove', 50), aura(3000, 'refresh', 60), aura(4000, 'apply', 70), aura(5000, 'refresh', 70)],
      buffsAtPull: [{ auraId: 60, stacks: 2 }, { auraId: 80, stacks: 1 }],
    })
    const tracks = buildTracks(log)
    const of = (id: number) => tracks.find((t) => t.auraId === id)!.points
    expect(of(50)).toEqual([{ t: 0, v: 2 }, { t: 1000, v: 3 }, { t: 2000, v: 0 }])
    expect(of(60)).toEqual([{ t: 0, v: 2 }])
    expect(of(70)).toEqual([{ t: 4000, v: 1 }])
    expect(tracks.find((t) => t.auraId === 80)!.sub).toBe('whole pull')
    expect(stacksBefore(tracks[0], 1015, 15)).toBe(2)
    expect(stacksBefore(tracks[0], 1016, 15)).toBe(3)
    expect(stackSegments(tracks.filter((t) => t.auraId === 50), 10_000)).toEqual([
      { start: 0, end: 1000, value: 2 },
      { start: 1000, end: 2000, value: 3 },
    ])
  })
})

describe('alignment', () => {
  const me = (alive: number, bl: [number, number] | null = null) =>
    makeLog({ aliveUntil: alive, auras: bl ? [aura(bl[0], 'apply', 2825, 0, 'own', '', 9), aura(bl[1], 'remove', 2825, 0, 'own', '', 9)] : [] })

  it('weights the reference by how many of my pulls were alive', () => {
    const mine = buildSide([me(100_000), me(50_000)], 'dps')
    const theirs = buildSide([me(80_000)], 'dps')
    const a = align(wholePullSegments([{ mine: 0, theirs: 0 }, { mine: 1, theirs: 0 }]), mine, theirs, null)
    expect(a.segments.map((s) => s.length)).toEqual([80_000, 50_000])
    expect(a.share).toBe(0.5)
    expect(a.myExposure).toBe(130_000)
    expect(a.theirExposure).toBe(65_000)
    expect(a.window).toBe(80_000)
    expect(myWeight(a, 0, 79_999)).toBe(1)
    expect(myWeight(a, 0, 80_000)).toBe(0)
    expect(theirWeight(a, 0, 10_000)).toBe(1)
    expect(theirWeight(a, 0, 60_000)).toBe(0.5)
    expect(theirWeight(a, 0, 90_000)).toBe(0)
  })

  it('leaves Bloodlust out when it differs, unless the user says otherwise', () => {
    const mine = buildSide([me(100_000, [10_000, 50_000])], 'dps')
    const theirs = buildSide([me(100_000, [60_000, 90_000])], 'dps')
    const segments = wholePullSegments([{ mine: 0, theirs: 0 }])
    const auto = align(segments, mine, theirs, null)
    expect(auto.bloodlustDiffers).toBe(true)
    expect(auto.bloodlustOut).toBe(true)
    expect(auto.included.get(0)).toEqual([
      { start: 0, end: 10_000 },
      { start: 50_000, end: 60_000 },
      { start: 90_000, end: 100_000 },
    ])
    expect(align(segments, mine, theirs, false).myExposure).toBe(100_000)
    const same = align(segments, mine, buildSide([me(100_000, [12_000, 50_000])], 'dps'), null)
    expect(same.bloodlustOut).toBe(false)
  })

  it('pairs the k-th windows and keeps the shorter length', () => {
    const segments = windowSegments([
      { mine: 0, theirs: 0, myWindows: [{ start: 10_000, end: 31_000 }, { start: 60_000, end: 80_000 }], theirWindows: [{ start: 12_000, end: 30_000 }] },
    ])
    expect(segments).toEqual([{ myPull: 0, myStart: 10_000, theirPull: 0, theirStart: 12_000, length: 18_000, window: 1 }])
    const mine = buildSide([me(100_000)], 'dps')
    const a = align(segments, mine, mine, false)
    expect(theirWeight(a, 0, 12_000)).toBe(1)
    expect(theirWeight(a, 0, 11_999)).toBe(0)
    expect(theirWeight(a, 0, 30_000)).toBe(0)
  })
})

/** n casts of `ability` at the given times, each with a damage hit 100 ms later. */
function castsAt(times: number[], ability: number, amount = 1000) {
  return {
    casts: times.map((t) => ({ t, start: null, abilityId: ability, target: '40.0' })),
    damage: times.map((t) => ({ t: t + 100, abilityId: ability, amount, tick: false, pet: false })),
  }
}

function merge(...parts: Partial<CastLog>[]): Partial<CastLog> {
  const out: Partial<CastLog> = { casts: [], damage: [], auras: [] }
  for (const part of parts) {
    out.casts!.push(...(part.casts ?? []))
    out.damage!.push(...(part.damage ?? []))
    out.auras!.push(...(part.auras ?? []))
  }
  out.casts!.sort((a, b) => a.t - b.t)
  out.damage!.sort((a, b) => a.t - b.t)
  out.auras!.sort((a, b) => a.t - b.t)
  return out
}

describe('rows, uptimes and verdicts', () => {
  // me: 30 Fireballs, 10 Pyroblasts; reference: 30 Fireballs, 30 Pyroblasts
  const times = (n: number, from: number, step: number) => Array.from({ length: n }, (_, i) => from + i * step)
  const myLog = makeLog(merge(castsAt(times(30, 1000, 3000), 1), castsAt(times(10, 2000, 9000), 2, 5000)))
  const theirLog = makeLog(merge(castsAt(times(30, 1000, 3000), 1), castsAt(times(30, 2000, 3000), 2, 5000)))
  const mine = buildSide([myLog], 'dps')
  const theirs = buildSide([theirLog], 'dps')
  const a = align(wholePullSegments([{ mine: 0, theirs: 0 }]), mine, theirs, null)

  it('ability rows with per minute, share, per cast and attribution', () => {
    const rows = abilityRows(mine, theirs, a)
    expect(rows.map((r) => r.name)).toEqual(['Pyroblast', 'Fireball'])
    const pyro = rows[0]
    expect(pyro.mine.n).toBe(10)
    expect(pyro.mine.perMinute).toBeCloseTo(6)
    expect(pyro.theirs.perMinute).toBeCloseTo(18)
    expect(pyro.mine.perCast).toBe(5000)
    expect(pyro.theirs.share).toBeCloseTo(150_000 / 180_000)
    expect(totalPerSecond(mine, a, 'mine')).toBeCloseTo(80_000 / 100)
    expect(mine.pulls[0].casts.every((m) => m.hits === 1)).toBe(true)
    const verdict = rateVerdict(pyro, a)
    expect(verdict?.level).toBe('strong')
    expect(rateVerdict(rows[1], a)).toBeNull()
  })

  it('uptimes and the permanent split', () => {
    const withAuras = (auras: CastLog['auras']) => buildSide([makeLog({ auras })], 'dps')
    const m = withAuras([aura(0, 'apply', 50), aura(50_000, 'remove', 50), aura(0, 'apply', 2), aura(0, 'apply', 1, 0, 'enemy', '40.0')])
    const t = withAuras([aura(0, 'apply', 50), aura(20_000, 'remove', 50), aura(0, 'apply', 1, 0, 'enemy', '40.0')])
    const al = align(wholePullSegments([{ mine: 0, theirs: 0 }]), m, t, false)
    const ups = uptimes(m, t, al)
    expect(ups.rows.map((r) => [r.meta.name, r.mine, r.theirs])).toEqual([['Hot Streak', 0.5, 0.2]])
    expect(ups.onlyMine).toEqual(['Pyroblast'])
    expect(ups.onlyTheirs).toEqual([])
  })
})

describe('aura comparison and relevance', () => {
  // casts of Pyroblast: mine without Hot Streak most of the time, theirs with it
  function side(withHot: number, without: number) {
    const auras: CastLog['auras'] = []
    const casts: CastLog['casts'] = []
    let t = 1000
    for (let i = 0; i < withHot + without; i++) {
      if (i < withHot) {
        auras.push(aura(t - 500, 'apply', 50))
        auras.push(aura(t + 5, 'remove', 50))
      }
      casts.push({ t, start: null, abilityId: 2, target: '40.0' })
      casts.push({ t: t + 1000, start: null, abilityId: 1, target: '40.0' })
      t += 2500
    }
    return buildSide([makeLog({ casts, auras, durationMs: t + 5000, aliveUntil: t + 5000 })], 'dps')
  }
  const mine = side(5, 25)
  const theirs = side(28, 2)
  const a = align(wholePullSegments([{ mine: 0, theirs: 0 }]), mine, theirs, false)
  const myCasts = weighted(mine, a, 'mine', 'cast')
  const theirCasts = weighted(theirs, a, 'theirs', 'cast')
  const lists = (name: string) => ({
    mine: myCasts.filter((x) => x.m.ability === name),
    theirs: theirCasts.filter((x) => x.m.ability === name),
    otherMine: myCasts.filter((x) => x.m.ability !== name),
    otherTheirs: theirCasts.filter((x) => x.m.ability !== name),
  })

  it('finds that the reference consumes Hot Streak with Pyroblast', () => {
    const result = sideRelevance(theirs, 'Pyroblast').get('own:50')
    expect(result?.role).toBe('consumed')
    expect(result?.score).toBeCloseTo(28 / 30)
    expect(theirs.pulls[0].casts[0].dropped).toEqual(['own:50'])
  })

  it('judges the up share at the ability as a strong finding', () => {
    const c = compareAura({ identity: 'own:50', name: 'Hot Streak', maxStacks: 1, mode: 'casts', present: { mine: true, theirs: true }, ...lists('Pyroblast') })
    expect(c.mine.upShare).toBeCloseTo(5 / 30)
    expect(c.verdict.level).toBe('strong')
    const few = compareAura({ identity: 'own:50', name: 'Hot Streak', maxStacks: 1, mode: 'casts', present: { mine: true, theirs: true }, ...lists('Pyroblast'), mine: lists('Pyroblast').mine.slice(0, 4) })
    expect(few.verdict.level).toBe('few')
    const never = compareAura({ identity: 'own:99', name: 'Nope', maxStacks: 1, mode: 'casts', present: { mine: false, theirs: true }, ...lists('Pyroblast') })
    expect(never.verdict.level).toBe('same')
  })

  it('stack bins', () => {
    expect([0, 3, 7].map((s) => stackBin(s, 7))).toEqual([0, 3, 7])
    expect([1, 2, 5, 12, 20].map((s) => stackBin(s, 12))).toEqual([1, 2, 4, 12, 12])
  })

  it('arranges pins first, folds correlated auras', () => {
    const m = mine.pulls[0].casts
    expect(phi(m, 'own:50', 'own:50')).toBeCloseTo(1)
    const out = arrange({
      kept: [
        { identity: 'own:50', role: 'consumed', score: 0.9 },
        { identity: 'own:51', role: 'castWith', score: 0.5 },
      ],
      all: new Map(),
      pins: ['enemy:7', 'own:99'],
      hidden: new Set(),
      exists: (id) => id !== 'own:99',
      mine: { moments: m.map((x) => ({ ...x, before: { ...x.before, ...(x.before['own:50'] ? { 'own:51': 1 } : {}) } })), has: () => true },
      theirs: { moments: [], has: () => false },
    })
    expect(out.shown.map((x) => [x.identity, x.pinned, x.folded])).toEqual([
      ['enemy:7', true, []],
      ['own:50', false, ['own:51']],
    ])
  })
})

describe('SimulationCraft judging', () => {
  const log = makeLog({
    casts: [
      { t: 1000, start: null, abilityId: 2, target: '40.0' },
      { t: 5000, start: 4500, abilityId: 2, target: '40.0' },
    ],
    auras: [aura(800, 'apply', 50), aura(1010, 'remove', 50), aura(4800, 'apply', 50), aura(5010, 'remove', 50)],
  })
  const side = buildSide([log], 'dps')
  const rules = { actions: { pyroblast: ['buff.hot_streak.up'] }, variables: {} }
  const known = knownAuras([side])
  const build = playerBuild(null, null, rules, known)

  it('a press is checked at the start of a cast and up to 400 ms early', () => {
    const [first, second] = side.pulls[0].casts
    const rule = { k: 'leaf' as const, kind: 'buff' as const, token: 'hot_streak', min: 1, max: Infinity }
    expect(judgeCast(side, rule, first).followed).toBe(true)
    // pressed at 4500, Hot Streak came at 4800: within 400 ms? no (needs it before 4500 − lead)
    expect(judgeCast(side, rule, second)).toEqual({ followed: false, blame: [rule] })
  })

  it('compares the broken share of both sides', () => {
    const casts = weighted(side, align(wholePullSegments([{ mine: 0, theirs: 0 }]), side, side, false), 'mine', 'cast')
    const result = compareRule('Pyroblast', rules, { mine: build, theirs: build }, { mine: side, theirs: side }, { mine: casts, theirs: casts })
    expect(result.mine?.followed).toBe(0.5)
    expect(result.mine?.text).toBe('Hot Streak up')
    expect(result.mainReason?.token).toBe('hot_streak')
    expect(result.identities).toEqual(['own:50'])
    expect(result.verdict).toBeNull() // too few casts
  })
})

describe('whole comparison', () => {
  const ready = (log: CastLog) => ({ status: 'ready' as const, log })
  const base = (pairs: ComparisonInput['pairs']): ComparisonInput => ({
    pairs,
    reference: { kind: 'top', name: 'Zed' },
    mySpecId: 63,
    theirSpecId: 63,
    myRole: 'dps',
    theirRole: 'dps',
    windows: new Map(),
    phase: { kind: 'whole' },
    bloodlust: null,
    rules: null,
    spec: 'Fire',
    mitigation: null,
    tree: null,
    myTalents: null,
    theirTalents: null,
    prefs: () => NO_PREFS,
  })

  it('counts failed, loading and other-spec pairs', () => {
    const counts = usablePairs(
      base([
        { pull: 3, mine: ready(makeLog()), theirs: ready(makeLog()) },
        { pull: 1, mine: { status: 'failed', error: 'down' }, theirs: ready(makeLog()) },
        { pull: 2, mine: { status: 'loading' }, theirs: ready(makeLog()) },
        { pull: 4, mine: ready(makeLog({ specId: 64 })), theirs: ready(makeLog()) },
        { pull: 5, mine: ready(makeLog({ specId: 0 })), theirs: ready(makeLog()) },
      ]),
    )
    expect(counts.usable.map((p) => p.pull)).toEqual([3, 5])
    expect([counts.failed, counts.firstError, counts.loading, counts.otherSpec]).toEqual([1, 'down', 1, 1])
  })

  it('runs end to end and produces rows and drills', () => {
    const log = makeLog(castsAt([1000, 4000, 7000, 10_000, 13_000, 16_000], 1))
    const result = analyzeComparison(base([{ pull: 1, mine: ready(log), theirs: ready(log) }]))
    expect(result.rows).toHaveLength(1)
    expect(result.totals?.mine).toBeCloseTo(60)
    expect(result.drills.get('cast:Fireball')?.findings).toEqual([])
    expect(result.findings).toEqual([])
  })
})

describe('survival comparison', () => {
  it('counts alive time, who died first, early deaths, defensives, consumables and dangers', () => {
    const def = { 300: { name: 'Ice Block', icon: '' }, 301: { name: 'Lay on Hands', icon: '' } }
    const mine = makeLog({
      playerId: 7,
      aliveUntil: 40_000,
      abilities: def,
      personalDefensiveIds: [300, 301],
      casts: [
        { t: 1000, start: null, abilityId: 300, target: null },
        { t: 1500, start: null, abilityId: 300, target: null },
        { t: 2600, start: null, abilityId: 300, target: null },
        { t: 3000, start: null, abilityId: 301, target: '9.0' },
        { t: 4000, start: null, abilityId: 301, target: '7.0' },
      ],
    })
    const theirs = makeLog({ playerId: 9, aliveUntil: 90_000 })
    expect(defensivePresses(mine)).toBe(3)
    const report = {
      schema: REPORT_SCHEMA,
      pulls: [{ n: 1, fightId: 1 }],
      survival: {
        consumables: [{ pull: 1, player: 7, potions: 1, healthstones: 2, defensives: 0 }],
        checks: [
          { pull: 1, player: 7, deathsBefore: 0, activeDefensives: [], potionHere: false, healthstoneHere: false, readyDefensives: ['Ice Block'], potionReady: false, healthstoneReady: false },
          { pull: 1, player: 7, deathsBefore: 5, activeDefensives: [], potionHere: false, healthstoneHere: false, readyDefensives: [], potionReady: false, healthstoneReady: false },
        ],
      },
    } as unknown as Report
    const deaths = { 1: { durationMs: 100_000, deaths: [1, 2, 3, 4, 7].map((player, i) => ({ player, t: i * 1000 })) } }
    const s = compareSurvival(report, [{ mine, theirs }], deaths)
    expect(s.mine).toMatchObject({ meanAlive: 40_000, diedFirst: 1, diedEarly: 0, defensivesPerPull: 3, potionsPerPull: 1, healthstonesPerPull: 2, dangers: 1, dangersMissed: 1 })
    expect(s.theirs).toMatchObject({ diedFirst: 0, dangers: 0 })
  })
})
