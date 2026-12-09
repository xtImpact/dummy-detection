/**
 * What the parts of the shell share: the session, its state and navigation.
 */
import { createContext, useContext } from 'react'
import type { Route } from './route'
import type { Session, SessionState } from './session'

export interface ShellApi {
  session: Session
  state: SessionState
  /** the dev fixture log is available */
  dev: boolean
  go(route: Route, options?: { replace?: boolean }): void
  goHome(options?: { replace?: boolean }): void
  openConnect(): void
  /** the boss of the app (home screen texts, connect dialog) */
  bossId: string
  bossName: string
}

export const ShellContext = createContext<ShellApi | null>(null)

export function useShell(): ShellApi {
  const value = useContext(ShellContext)
  if (!value) throw new Error('useShell needs the app shell above it')
  return value
}
