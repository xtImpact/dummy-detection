import { describe, expect, it } from 'vitest'
import type { CastLog } from '../../contracts/api'
import { FOLIO_ROWS, readFolio } from './folio'

type Patch = Partial<Pick<CastLog, 'role' | 'aliveUntil' | 'auras' | 'damage' | 'healing'>> & { abilities: Record<number, string> }

const log = (patch: Patch): CastLog => ({
  code: 'Code000000000001',
  fightId: 1,
  fightStart: 0,
  playerId: 1,
  playerName: 'Me',
  role: patch.role ?? 'dps',
  durationMs: 120_000,
  kill: false,
  phases: [],
  specId: 62,
  aliveUntil: patch.aliveUntil ?? 120_000,
  casts: [],
  auras: patch.auras ?? [],
  damage: patch.damage ?? [],
  healing: patch.healing ?? [],
  hitsTaken: [],
  buffsAtPull: [],
  abilities: Object.fromEntries(Object.entries(patch.abilities).map(([id, name]) => [id, { name, icon: 'icon.jpg' }])),
  personalDefensiveIds: [],
})

const hit = (abilityId: number, amount: number, t = 1000) => ({ t, abilityId, amount, tick: false, pet: false })
const buff = (auraId: number, t: number, change: CastLog['auras'][number]['change'] = 'apply') => ({ t, change, auraId, stacks: 0, source: 1, target: '', kind: 'own' as const })

// the ids and names as they appear in the logs of 2026-12
const kimsalabim = log({
  abilities: {
    1: 'Arcane Missiles',
    1286716: 'Rune of Void-Touched Orbs',
    1287425: 'Void-Touched Orbs',
    1287663: 'Rune of Lingering',
    1287772: 'Rune of Critical Power',
    1287955: 'Rune of Void-Tainted Shell',
    1289063: 'Rune of Echoes',
    326808: 'Rune of Sanguination',
  },
  damage: [hit(1, 900_000), hit(1286716, 60_000), hit(1287663, 40_000)],
  auras: [buff(1287425, 500), buff(1287772, 700), buff(1287772, 10_700, 'remove'), buff(1287772, 30_000), buff(1287955, 40_000), buff(326808, 1), { ...buff(1289063, 16_895), target: '126.1', kind: 'enemy' }],
})

const row = (folio: ReturnType<typeof readFolio>, id: string) => folio.rows.find((r) => r.id === id)!

describe('Omnium Folio from cast logs', () => {
  it('has the six rows of 12.1.7 in order', () => {
    expect(FOLIO_ROWS.map((r) => [r.id, r.runes.length])).toEqual([
      ['core', 2],
      ['defensive', 3],
      ['lingering', 1],
      ['stats', 4],
      ['amplifier', 3],
      ['criticalMass', 1],
    ])
  })

  it('reads each row from the runes that showed up, by name', () => {
    const folio = readFolio([kimsalabim])
    expect(folio.anySeen).toBe(true)
    expect(folio.rows.map((r) => [r.id, r.status, r.picks.map((p) => p.name)])).toEqual([
      ['core', 'seen', ['Void-Touched Orbs']],
      ['defensive', 'seen', ['Void-Tainted Shell']],
      ['lingering', 'seen', ['Lingering']],
      ['stats', 'seen', ['Critical Power']],
      ['amplifier', 'seen', ['Echoes']],
      ['criticalMass', 'notSeen', []],
    ])
  })

  it('gives damage runes their share of damage and buff runes their procs per minute alive', () => {
    const folio = readFolio([kimsalabim])
    expect(row(folio, 'core').picks[0]).toMatchObject({ pulls: 1, damageShare: 0.06, healingShare: null, procsPerMinute: null, spellId: 1286716 })
    expect(row(folio, 'lingering').picks[0]).toMatchObject({ damageShare: 0.04 })
    // two applications in two minutes alive
    expect(row(folio, 'stats').picks[0]).toMatchObject({ damageShare: null, procsPerMinute: 1, spellId: 1287772 })
  })

  it('calls the amplifier "Overload or Residual Energy" when the Folio shows but Echoes does not', () => {
    const noEchoes = log({ abilities: { 1286970: 'Rune of Unleashed Fire', 1287663: 'Rune of Lingering' }, damage: [hit(1286970, 10), hit(1287663, 10)] })
    expect(row(readFolio([noEchoes]), 'amplifier')).toMatchObject({ status: 'either', picks: [] })
  })

  it('counts pulls per rune when a pick changed between pulls', () => {
    const haste = log({ abilities: { 1287774: 'Rune of Burning Haste' }, auras: [buff(1287774, 100)] })
    const crit = log({ abilities: { 1287772: 'Rune of Critical Power' }, auras: [buff(1287772, 100)] })
    const folio = readFolio([haste, crit, haste])
    expect(folio.pulls).toBe(3)
    expect(row(folio, 'stats').picks.map((p) => [p.name, p.pulls])).toEqual([
      ['Burning Haste', 2],
      ['Critical Power', 1],
    ])
  })

  it('says why a defensive rune may not show: Self-Mending heals are only kept for healers', () => {
    const dps = readFolio([log({ abilities: { 1287663: 'Rune of Lingering' }, damage: [hit(1287663, 1)] })])
    expect(row(dps, 'defensive')).toMatchObject({ status: 'notSeen', healingKept: false })
    const mending = log({
      role: 'healer',
      abilities: { 1287700: 'Rune of Self-Mending', 2: 'Heal' },
      healing: [
        { t: 1, abilityId: 2, amount: 900, tick: false, pet: false, overheal: 0, target: 'Me' },
        { t: 2, abilityId: 1287700, amount: 100, tick: false, pet: false, overheal: 0, target: 'Me' },
      ],
    })
    const healer = readFolio([mending])
    expect(row(healer, 'defensive')).toMatchObject({ status: 'seen', healingKept: true })
    expect(row(healer, 'defensive').picks[0]).toMatchObject({ name: 'Self-Mending', healingShare: 0.1, damageShare: null })
  })

  it('shows nothing when no rune appears at all', () => {
    const folio = readFolio([log({ abilities: { 1: 'Arcane Missiles' }, damage: [hit(1, 5)] })])
    expect(folio.anySeen).toBe(false)
    expect(row(folio, 'amplifier').status).toBe('notSeen')
  })
})
