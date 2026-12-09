/**
 * The Compare picker state (spec compare.md 6), kept at module level so it survives visits
 * to other categories during the session.
 */
import { useSyncExternalStore } from 'react'

export type Opponent = { kind: 'top'; code: string; fightId: number; name: string } | { kind: 'mate'; name: string }

export interface Selection {
  code: string | null
  fightId: number | null
  name: string | null
  /** null = the first suggestion of the top list */
  opponent: Opponent | null
}

let selection: Selection = { code: null, fightId: null, name: null, opponent: null }
const listeners = new Set<() => void>()

export function getSelection(): Selection {
  return selection
}

export function setSelection(patch: Partial<Selection>): void {
  selection = { ...selection, ...patch }
  for (const listener of listeners) listener()
}

export function useSelection(): Selection {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSelection,
    getSelection,
  )
}

/** Picking a log keeps the player name and clears the rest. */
export function chooseLog(code: string): void {
  setSelection({ code, fightId: null, opponent: null })
}

export function choosePull(fightId: number): void {
  setSelection({ fightId })
}

/** Selecting a player clears the opponent. */
export function choosePlayer(name: string): void {
  setSelection({ name, opponent: null })
}

export function chooseOpponent(opponent: Opponent | null): void {
  setSelection({ opponent })
}
