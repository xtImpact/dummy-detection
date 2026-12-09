/** The list of boss screens, UI half. Imported by the app only. */
import type { BossScreens } from '../contracts/boss'
import { ulatekScreens } from './ulatek/screens/layout'

export const bossScreens: BossScreens[] = [ulatekScreens]

export function screensOf(bossId: string): BossScreens | undefined {
  return bossScreens.find((screens) => screens.bossId === bossId)
}
