import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CastLog } from '../contracts/api'
import { FolioCard, shareText } from './Folio'

const log = (playerId: number, abilities: Record<number, string>, damage: [number, number][], auras: number[]): CastLog => ({
  code: 'Code000000000001',
  fightId: 1,
  fightStart: 0,
  playerId,
  playerName: `P${playerId}`,
  role: 'dps',
  durationMs: 60_000,
  kill: false,
  phases: [],
  specId: 62,
  aliveUntil: 60_000,
  casts: [],
  auras: auras.map((auraId) => ({ t: 1, change: 'apply', auraId, stacks: 0, source: playerId, target: '', kind: 'own' })),
  damage: damage.map(([abilityId, amount]) => ({ t: 1, abilityId, amount, tick: false, pet: false })),
  healing: [],
  hitsTaken: [],
  buffsAtPull: [],
  abilities: Object.fromEntries(Object.entries(abilities).map(([id, name]) => [id, { name, icon: 'x.jpg' }])),
  personalDefensiveIds: [],
})

describe('Omnium Folio card', () => {
  it('shows both players per row and marks rows that differ', () => {
    const mine = log(1, { 1: 'Missiles', 1286716: 'Rune of Void-Touched Orbs', 1287772: 'Rune of Critical Power' }, [[1, 9_994], [1286716, 6]], [1287772])
    const theirs = log(2, { 1: 'Missiles', 1286970: 'Rune of Unleashed Fire', 1287772: 'Rune of Critical Power' }, [[1, 990], [1286970, 10]], [1287772])
    const html = renderToString(<FolioCard mine={[mine]} theirs={[theirs]} theirName="Rank 1" />)
    expect(html).toContain('Omnium Folio')
    expect(html).toContain('Void-Touched Orbs')
    expect(html).toContain('Unleashed Fire')
    expect(html).toContain('0.06% of damage')
    expect(html).toContain('1.0 procs a minute')
    expect(html).toContain('Overload or Residual Energy')
    // the core row differs, the stat row does not
    expect(html.match(/differs/g)).toHaveLength(1)
  })

  it('shows only my column when there is nobody to compare with', () => {
    const mine = log(1, { 1286716: 'Rune of Void-Touched Orbs' }, [[1286716, 6]], [])
    const html = renderToString(<FolioCard mine={[mine]} theirs={null} theirName={null} />)
    expect(html).toContain('Void-Touched Orbs')
    expect(html).toContain('Pick a raid member or a top player')
    expect(html.match(/<th[ >]/g)).toHaveLength(2)
    expect(html).not.toContain('differs')
  })

  it('is left out when neither player shows a rune', () => {
    const plain = log(1, { 1: 'Missiles' }, [[1, 5]], [])
    expect(renderToString(<FolioCard mine={[plain]} theirs={[plain]} theirName="Rank 1" />)).toBe('')
  })

  it('keeps two decimals under 1 %', () => {
    expect([shareText(0.0006), shareText(0.034)]).toEqual(['0.06%', '3.4%'])
  })
})
