import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { unsortedHeaders } from '../../fixtures/unsortedHeaders'
import { CastTable, HitsTable, UptimeCard, WindowTable } from './Casts'
import type { Comparison } from './logic/analysis'

const side = (perMinute: number, share: number) => ({ perMinute, share, perSecond: share * 1000, perCast: 5000, overhealShare: 0.1, through: 0.5, perHit: 900 })
const comparison = {
  windowRows: [
    { n: 1, pulls: 3, exposure: 20_000, mine: 100, theirs: 120 },
    { n: 2, pulls: 2, exposure: 15_000, mine: 90, theirs: 0 },
  ],
  rows: [
    { key: 'a', name: 'Fireball', kind: 'cast', pet: false, icon: 'fb', spellId: 1, mine: side(10, 0.6), theirs: side(12, 0.5) },
    { key: 'b', name: 'Pyroblast', kind: 'cast', pet: false, icon: 'pb', spellId: 2, mine: side(4, 0.4), theirs: side(5, 0.5) },
  ],
  hits: [{ name: 'Slam', spellId: 9, mine: side(2, 0), theirs: side(3, 0) }],
  uptimes: {
    rows: [{ identity: 'x', meta: { icon: 'hs', auraId: 50, name: 'Hot Streak', kind: 'own' }, mine: 0.3, theirs: 0.4, myStacks: null, theirStacks: null }],
    onlyMine: [],
    onlyTheirs: [],
  },
  drills: new Map(),
} as unknown as Comparison

const table = { comparison, open: null, setOpen: () => {}, specKey: 'mage-fire', theirName: 'Them', pullName: () => 'Pull 1' }

describe('Compare tables sort by column', () => {
  it('has a sort button on every named header', () => {
    const html = [
      renderToString(<WindowTable comparison={comparison} unit="DPS" label="Waves" onPick={() => {}} />),
      renderToString(<CastTable {...table} healer showMinor setShowMinor={() => {}} />),
      renderToString(<HitsTable {...table} />),
      renderToString(<UptimeCard comparison={comparison} all setAll={() => {}} theirName="Them" />),
    ]
    // Findings only shows labels, so it does not sort
    expect(html.map(unsortedHeaders)).toEqual([[], ['Findings'], ['Findings'], []])
    expect(html[1]).toContain('data-sort-key="overheal"')
  })
})
