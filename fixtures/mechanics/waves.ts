/** Hand-made `waves` result on the sample report. Not real data. */
import type { WaveHit } from '../../src/bosses/ulatek/engine/waves'

const hit = (pull: number, t: number, player: number, over: Partial<WaveHit> = {}): WaveHit => ({
  pull, t, deathsBefore: 0, player, damage: 380_000, overkill: 0, lethal: false, brokeEgg: false, ...over,
})

const result: WaveHit[] = [
  hit(1, 41_210, 5, { brokeEgg: true }),
  hit(1, 41_260, 6),
  hit(2, 96_300, 3, { lethal: true, overkill: 20_000 }),
  hit(2, 128_500, 7, { brokeEgg: true, deathsBefore: 4 }),
  hit(2, 255_000, 5, { brokeEgg: true }),
  hit(3, 150_100, 5, { brokeEgg: true }),
  hit(3, 151_000, 4),
]

export default result
