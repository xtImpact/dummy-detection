/**
 * Raid cooldown casts on the sample report: Tavish's Spirit Link Totem (98008) at 31 s and
 * 22 s in pulls 1 and 2, none in pull 3; Mirelle's Divine Hymn (64843) 22 s into P2 of
 * pull 2; Mirelle dies at 100 s in pull 3 and stays dead.
 */
import type { CooldownPull } from '../../src/engine/kit/raidCooldowns'

const result: CooldownPull[] = [
  { pull: 1, t: 0, deathsBefore: 0, casts: [{ player: 4, spellId: 98008, t: 31_000 }], deaths: [] },
  {
    pull: 2, t: 0, deathsBefore: 0,
    casts: [{ player: 4, spellId: 98008, t: 22_000 }, { player: 3, spellId: 64843, t: 237_000 }],
    deaths: [],
  },
  { pull: 3, t: 0, deathsBefore: 0, casts: [], deaths: [{ player: 3, t: 100_000, back: null }] },
]

export default result
