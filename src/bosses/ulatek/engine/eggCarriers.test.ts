import { describe, expect, it } from 'vitest'
import { ev, makeBundle } from '../../../../fixtures/bundle'
import type { WclEvent } from '../../../contracts/wcl'
import { buildEncounter } from '../../../engine/encounter'
import { SPELL } from '../definition'
import { analyzeEggCarriers, type CarryRecord, type EggCarriersResult } from './eggCarriers'
import { ulatek } from './index'

// ---------------------------------------------------------------- hand-made log

const X = 3
const Y = 4
const Z = 5
const W = 6
const V = 7
const BOSS = 50
const ADD = 51

const players = [
  { id: 1, name: 'Tankard', class: 'Warrior' },
  { id: 2, name: 'Bulwark', class: 'Paladin' },
  { id: X, name: 'Xan', class: 'Mage' },
  { id: Y, name: 'Yrel', class: 'Priest' },
  { id: Z, name: 'Zed', class: 'Rogue' },
  { id: W, name: 'Wynn', class: 'Hunter' },
  { id: V, name: 'Vale', class: 'Druid' },
]

type Fight = { id: number; start: number; end: number; friendlyPlayers?: number[] | null }

function analyse(fights: Fight[], events: WclEvent[], deaths: WclEvent[] = []): EggCarriersResult {
  const byTime = (a: WclEvent, b: WclEvent) => a.timestamp - b.timestamp
  const bundle = makeBundle({
    players,
    npcs: [
      { id: BOSS, gameId: 257758, name: "Ula'tek" },
      { id: ADD, gameId: 1, name: 'Gore Rattle' },
    ],
    abilities: [{ id: SPELL.mephiticThrash, name: 'Mephitic Thrash', school: 32 }],
    fights,
    streams: { bossRequested: [...events].sort(byTime), deaths: [...deaths].sort(byTime) },
  })
  return analyzeEggCarriers(buildEncounter(bundle, ulatek))
}

const apply = (f: number, t: number, p: number) => ev('applydebuff', t, f, { sourceID: BOSS, targetID: p, abilityGameID: SPELL.noxiousShell })
const remove = (f: number, t: number, p: number) => ev('removedebuff', t, f, { sourceID: BOSS, targetID: p, abilityGameID: SPELL.noxiousShell })
const coil = (f: number, t: number) => ev('cast', t, f, { sourceID: BOSS, abilityGameID: SPELL.spectralCoilsCast })
const tick = (f: number, t: number, p: number, amount: number) =>
  ev('damage', t, f, { sourceID: BOSS, targetID: p, abilityGameID: SPELL.noxiousShellDamage, amount, tick: true })
const wave = (f: number, t: number, p: number, fields: Partial<WclEvent> = {}) =>
  ev('damage', t, f, { sourceID: BOSS, targetID: p, abilityGameID: SPELL.causticWaves, amount: 400_000, ...fields })
const splash = (f: number, t: number, p: number, fields: Partial<WclEvent> = {}) =>
  ev('damage', t, f, { sourceID: p, targetID: p, abilityGameID: SPELL.noxiousSplash, amount: 250_000, ...fields })
const death = (f: number, t: number, p: number) => ev('death', t, f, { targetID: p, killerID: BOSS, killingAbilityGameID: 1 })

/** One shell lost at 10 000 in a pull without coils, plus the given near events. */
function breakWith(near: WclEvent[], deaths: WclEvent[] = []) {
  return analyse([{ id: 1, start: 0, end: 60_000 }], [apply(1, 5000, X), remove(1, 10_000, X), ...near], deaths)
}

// ---------------------------------------------------------------- break causes (3.2)

describe('why an egg broke', () => {
  it('row 1: a Spectral Coils cast within 5 ms, coil damage nearby, or a Soul Constrictor at or after the removal', () => {
    expect(breakWith([coil(1, 10_005)]).breakCauses.spectralCoils).toBe(1)
    expect(breakWith([coil(1, 10_006)]).breakCauses.spectralCoils).toBe(0)
    const coilTick = ev('damage', 10_050, 1, { sourceID: BOSS, targetID: X, abilityGameID: SPELL.spectralCoilsDamage, tick: true })
    expect(breakWith([coilTick, wave(1, 10_010, X)]).breakCauses.spectralCoils).toBe(1)
    const soakAt = (t: number) => ev('applydebuff', t, 1, { sourceID: BOSS, targetID: X, abilityGameID: SPELL.soulConstrictor })
    expect(breakWith([soakAt(10_000)]).breakCauses.spectralCoils).toBe(1)
    expect(breakWith([soakAt(9990)]).breakCauses.spectralCoils).toBe(0)
  })

  it('row 2: a direct Caustic Waves hit within 50 ms makes a wave fail from the earliest hit', () => {
    const result = breakWith([wave(1, 9960, X, { tick: true }), wave(1, 10_020, X), wave(1, 10_040, X, { amount: 5 })])
    expect(result.breakCauses.causticWaves).toBe(1)
    expect(result.fails).toHaveLength(1)
    expect(result.fails[0]).toMatchObject({ kind: 'wave', t: 10_020, gapToRemovalMs: 20, damage: 400_000, player: X })
    expect(breakWith([wave(1, 10_051, X)]).fails).toHaveLength(0)
  })

  it('row 3: another direct hit guards against bumps; own hits, ticks and excluded abilities do not', () => {
    const thrash = (fields: Partial<WclEvent>) =>
      ev('damage', 10_010, 1, { sourceID: BOSS, targetID: X, abilityGameID: SPELL.mephiticThrash, amount: 1, ...fields })
    expect(breakWith([thrash({}), splash(1, 10_020, X)]).breakCauses).toMatchObject({ other: 1, bump: 0 })
    expect(breakWith([thrash({ sourceID: undefined }), splash(1, 10_020, X)]).breakCauses.other).toBe(1)
    expect(breakWith([thrash({ sourceID: X }), splash(1, 10_020, X)]).breakCauses.bump).toBe(1)
    expect(breakWith([thrash({ tick: true }), splash(1, 10_020, X)]).breakCauses.bump).toBe(1)
    expect(breakWith([thrash({ abilityGameID: SPELL.necroticVapors }), splash(1, 10_020, X)]).breakCauses.bump).toBe(1)
    expect(breakWith([thrash({ abilityGameID: undefined }), splash(1, 10_020, X)]).breakCauses.bump).toBe(1)
  })

  it('row 4: a lone Noxious Splash is a bump', () => {
    const result = breakWith([splash(1, 10_030, X, { tick: true })])
    expect(result.breakCauses.bump).toBe(1)
    expect(result.fails[0]).toMatchObject({ kind: 'bump', partners: [], collisionGapMs: null, regular: true, allRegularsAlive: null })
  })

  it('rows 5 and 6: a death from 50 ms before to 150 ms after, else other', () => {
    expect(breakWith([], [death(1, 10_150, X)]).breakCauses.playerDeath).toBe(1)
    expect(breakWith([], [death(1, 9950, X)]).breakCauses.playerDeath).toBe(1)
    expect(breakWith([], [death(1, 10_151, X)]).breakCauses).toMatchObject({ playerDeath: 0, other: 1 })
    expect(breakWith([]).breakCauses.other).toBe(1)
  })

  it('flags Putrid Membrane and Rancid Yolk on the fail', () => {
    const membrane = ev('applydebuffstack', 9970, 1, { sourceID: BOSS, targetID: X, abilityGameID: SPELL.putridMembrane })
    const yolk = ev('applydebuff', 10_040, 1, { sourceID: BOSS, targetID: X, abilityGameID: SPELL.rancidYolk })
    const fail = breakWith([membrane, yolk, wave(1, 10_010, X)]).fails[0]
    expect(fail.hadPutridMembrane).toBe(true)
    expect(fail.hadRancidYolk).toBe(true)
  })
})

// ---------------------------------------------------------------- bumps and collisions (3.3)

describe('bumps and collisions', () => {
  it('two carriers 18 ms apart collide; a third alone 20 s later bumps (spec 3.9)', () => {
    const result = analyse(
      [{ id: 1, start: 0, end: 90_000 }],
      [
        apply(1, 5000, X), apply(1, 5000, Y), apply(1, 6000, Z),
        splash(1, 30_000, X), remove(1, 30_000, X),
        splash(1, 30_018, Y), remove(1, 30_018, Y),
        splash(1, 50_018, Z), remove(1, 50_018, Z),
      ],
    )
    expect(result.fails.map((f) => [f.player, f.kind, f.partners, f.collisionGapMs])).toEqual([
      [X, 'collision', [Y], 18],
      [Y, 'collision', [X], 18],
      [Z, 'bump', [], null],
    ])
    expect(result.breakCauses).toMatchObject({ collision: 2, bump: 1 })
  })

  it('chains candidates at 250 ms from the previous one', () => {
    const events = [
      apply(1, 1000, X), apply(1, 1000, Y), apply(1, 1000, Z), apply(1, 1000, W),
      splash(1, 10_000, X), remove(1, 10_000, X),
      splash(1, 10_250, Y), remove(1, 10_250, Y),
      splash(1, 10_500, Z), remove(1, 10_500, Z),
      splash(1, 10_751, W), remove(1, 10_751, W),
    ]
    const fails = analyse([{ id: 1, start: 0, end: 60_000 }], events).fails
    expect(fails.map((f) => f.kind)).toEqual(['collision', 'collision', 'collision', 'bump'])
    expect(fails[0].partners).toEqual([Y, Z])
    expect(fails[1].collisionGapMs).toBe(250)
  })

  it('one player with two splashes in a cluster stays a bump', () => {
    const events = [apply(1, 1000, X), splash(1, 10_000, X), remove(1, 10_000, X), apply(1, 10_050, X), splash(1, 10_200, X), remove(1, 10_200, X)]
    const fails = analyse([{ id: 1, start: 0, end: 60_000 }], events).fails
    expect(fails.map((f) => f.kind)).toEqual(['bump', 'bump'])
  })
})

// ---------------------------------------------------------------- regulars, carries, missed pickups

describe('regular carriers and carries (spec 3.9, second scenario)', () => {
  // four pulls with a coil round each
  const fights: Fight[] = [
    { id: 1, start: 0, end: 100_000 },
    { id: 2, start: 200_000, end: 300_000 },
    { id: 3, start: 400_000, end: 500_000 },
    { id: 4, start: 600_000, end: 700_000 },
  ]
  const events = [
    // pull 1: X and Y carry, X clean with two ticks
    apply(1, 20_000, X), apply(1, 22_000, Y),
    tick(1, 25_000, X, 60_000), tick(1, 35_000, X, 90_000.4),
    coil(1, 40_000), remove(1, 40_000, X), remove(1, 40_000, Y),
    // pull 2: X misses the break; Y does not carry
    apply(2, 225_000, X), coil(2, 240_000), tick(2, 250_000, X, 200_000), remove(2, 255_000, X),
    // pull 3: Y died at 10 s; X carries; Z (not a regular) carries while Y is dead
    apply(3, 430_000, X), apply(3, 431_000, Z), coil(3, 440_000), remove(3, 440_000, X), remove(3, 440_000, Z),
    // pull 4: X and Y carry
    apply(4, 625_000, X), apply(4, 626_000, Y), coil(4, 640_000), remove(4, 640_000, X), remove(4, 640_000, Y),
  ]
  const deaths = [death(2, 238_000, W), death(3, 410_000, Y)]
  const result = analyse(fights, events, deaths)
  const carry = (pull: number, player: number) => result.carries.find((c) => c.pull === pull && c.player === player)!

  it('finds the regulars with the threshold max(2, ceil(0.4 N))', () => {
    expect(result.regulars).toEqual([X, Y])
  })

  it('pull 1: clean, with the per-second shell damage indexed back from the break', () => {
    expect(carry(1, X)).toMatchObject({
      status: 'clean',
      reason: 'spectralCoils',
      round: 1,
      shellDamage: 150_000,
      heldBeforeBreakMs: 20_000,
      durationMs: 20_000,
      breakT: 40_000,
      regular: true,
    })
    const perSecond = carry(1, X).perSecondDamage
    expect(perSecond).toHaveLength(16)
    expect(perSecond[15]).toBe(60_000)
    expect(perSecond[5]).toBe(90_000)
  })

  it('pull 2: a missed break with time and damage after it, and a missed pickup', () => {
    expect(carry(2, X)).toMatchObject({
      status: 'missedBreak',
      reason: 'missedBreak',
      afterBreakMs: 13_500,
      damageAfterBreak: 200_000,
      heldBeforeBreakMs: 15_000,
      perSecondDamage: [],
    })
    expect(carry(2, Y)).toMatchObject({ status: 'missedAlive', t: 40_000, durationMs: 0, wasDead: false, reason: null })
    // a death 2 s before the round does not count: deathsBefore is taken 5 s before it
    expect(carry(2, Y).deathsBefore).toBe(0)
  })

  it('pull 3: a dead regular misses excused, and the backup carrier is flagged', () => {
    expect(carry(3, Y)).toMatchObject({ status: 'missedDead', wasDead: true, deathsBefore: 1 })
    expect(carry(3, Z)).toMatchObject({ regular: false, allRegularsAlive: false, deadRegulars: [Y] })
  })

  it('orders carrier records by round, moment, name within each pull', () => {
    const pull1 = result.carries.filter((c) => c.pull === 1).map((c) => c.player)
    expect(pull1).toEqual([X, Y])
    expect(result.carries.map((c) => c.pull)).toEqual([...result.carries.map((c) => c.pull)].sort())
  })
})

describe('carry status table (3.7)', () => {
  const run = (events: WclEvent[], deaths: WclEvent[] = [], end = 100_000) =>
    analyse([{ id: 1, start: 0, end }], events, deaths).carries.filter((c) => c.player === X && c.status !== 'missedAlive')
  const one = (events: WclEvent[], deaths: WclEvent[] = [], end = 100_000): CarryRecord => run(events, deaths, end)[0]

  it('hit: the matching wave fail within 150 ms of the end', () => {
    const c = one([apply(1, 30_000, X), wave(1, 38_020, X), remove(1, 38_000, X), coil(1, 40_000)])
    expect(c).toMatchObject({ status: 'hit', reason: 'wave', breakT: 40_000, heldBeforeBreakMs: 8000 })
  })

  it('player death: no coil within 1.5 s and a death around the end', () => {
    const c = one([apply(1, 30_000, X), remove(1, 37_000, X), coil(1, 40_000)], [death(1, 37_000, X)])
    expect(c).toMatchObject({ status: 'playerDeath', reason: 'playerDeath' })
  })

  it('clean (other): dropped early without a death', () => {
    expect(one([apply(1, 30_000, X), remove(1, 37_000, X), coil(1, 40_000)])).toMatchObject({ status: 'clean', reason: 'other' })
  })

  it('edge: a carry without a round keeps "pull ended first" even mid-pull', () => {
    const c = one([apply(1, 30_000, X), remove(1, 37_000, X)])
    expect(c).toMatchObject({ status: 'pullEndedFirst', round: 1, perSecondDamage: [], heldBeforeBreakMs: 0, breakT: 37_000 })
  })

  it('edge: a carry open at the pull end past L + 2 s is a missed break', () => {
    const c = one([apply(1, 30_000, X), coil(1, 40_000)], [], 45_000)
    expect(c).toMatchObject({ status: 'missedBreak', endedWithPull: true, endT: 45_000, afterBreakMs: 3500 })
  })

  it('a carry open at the pull end within L + 2 s and no coil near keeps "pull ended first"', () => {
    const c = one([apply(1, 30_000, X), coil(1, 40_000)], [], 41_800)
    expect(c).toMatchObject({ status: 'pullEndedFirst', endedWithPull: true })
  })

  it('takes the round whose last cast is at most 2 s before the pickup', () => {
    const c = one([coil(1, 10_000), apply(1, 12_000, X), remove(1, 40_000, X), coil(1, 40_000)])
    expect(c.round).toBe(1)
    const late = run([coil(1, 10_000), apply(1, 12_001, X), remove(1, 40_000, X), coil(1, 40_000)])
    expect(late[0].round).toBe(2)
  })

  it('caps the per-second array at 125 entries and ignores refreshes', () => {
    const c = one([apply(1, 1000, X), apply(1, 2000, X), tick(1, 1500, X, 7), coil(1, 200_000), remove(1, 200_000, X)], [], 300_000)
    expect(c.pickupT).toBe(1000)
    expect(c.perSecondDamage).toHaveLength(125)
    expect(c.perSecondDamage[124]).toBe(7)
  })
})
