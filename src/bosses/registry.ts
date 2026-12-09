/**
 * The list of bosses, engine half. Imported by the server (and by tests); the browser app
 * uses `./screens` instead. Adding a boss = one line here and one in `./screens`.
 */
import type { BossModule } from '../contracts/boss'
import { ulatek } from './ulatek/engine'

export const bosses: BossModule[] = [ulatek]

export function bossById(id: string): BossModule | undefined {
  return bosses.find((boss) => boss.id === id)
}

/** The boss every new log is analysed for, until there is a second one. */
export const defaultBoss: BossModule = ulatek
