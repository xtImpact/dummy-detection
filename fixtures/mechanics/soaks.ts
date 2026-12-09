/** Hand-made `soaks` result on the sample report. Not real data. */
import type { SoakRecord, SoaksResult } from '../../src/bosses/ulatek/engine/soaks'

const soak = (over: Partial<SoakRecord> & Pick<SoakRecord, 'pull' | 't' | 'phase' | 'soak' | 'expectedGroup' | 'soakers'>): SoakRecord => ({
  deathsBefore: 0,
  round: over.phase === 'p1' ? Math.floor((over.soak - 1) / 2) + 1 : Math.floor((over.soak - 1) / 3) + 1,
  confidence: over.phase === 'p1' ? null : 'high',
  correct: over.soakers,
  missed: [],
  wrong: [],
  deadExpected: [],
  exemptTank: null,
  absentAlive: [],
  absentDead: [],
  clean: true,
  ...over,
})

const result: SoaksResult = {
  soaks: [
    soak({ pull: 1, t: 20_000, phase: 'p1', soak: 1, expectedGroup: 1, soakers: [1, 3, 5, 7] }),
    soak({ pull: 1, t: 50_000, phase: 'p1', soak: 2, expectedGroup: 2, soakers: [4, 6, 8], exemptTank: 2 }),
    soak({
      pull: 2, t: 30_000, phase: 'p1', soak: 1, expectedGroup: 1, soakers: [3, 5, 6], correct: [3, 5],
      wrong: [{ player: 6, double: false }], missed: [7], clean: false,
    }),
    soak({ pull: 2, t: 60_000, phase: 'p1', soak: 2, expectedGroup: 2, soakers: [4, 6], deadExpected: [8], deathsBefore: 4, exemptTank: 2 }),
    soak({ pull: 2, t: 257_000, phase: 'p1', soak: 3, expectedGroup: 1, soakers: [1, 3, 5, 7] }),
    soak({
      pull: 3, t: 240_000, phase: 'intermission', soak: 1, expectedGroup: 1, soakers: [1, 5, 7],
      absentAlive: [2, 3, 4, 6], absentDead: [],
    }),
    soak({
      pull: 3, t: 250_000, phase: 'intermission', soak: 2, expectedGroup: 2, soakers: [2, 3, 7], correct: [2, 3],
      wrong: [{ player: 7, double: true }], missed: [6], clean: false, absentAlive: [1, 4, 5, 6], absentDead: [],
    }),
    soak({
      pull: 3, t: 260_000, phase: 'intermission', soak: 3, expectedGroup: 3, soakers: [4, 6], deadExpected: [], deathsBefore: 2,
      absentAlive: [1, 2, 3, 5, 7], absentDead: [],
    }),
  ],
  p1Groups: [
    [1, 3, 5, 7],
    [2, 4, 6, 8],
  ],
  shattering: { groups: [[1, 5], [2, 3, 6], [4]], confidence: 'high', roundsObserved: 2 },
}

export default result
