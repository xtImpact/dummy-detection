/**
 * Starts the app: loads the dev fixture log (dev only), creates the session, renders the shell.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { logApi } from './api'
import { loadDevFixtures } from './devFixtures'
import { setHash } from './hooks'
import { Session } from './session'
import { App } from './Shell'

export async function mountApp(element: HTMLElement): Promise<void> {
  const fixtures = await loadDevFixtures()
  const session = new Session({ api: logApi, goHome: () => setHash('#/', true), fixtures })
  createRoot(element).render(
    <StrictMode>
      <App session={session} dev={Object.keys(fixtures).length > 0} />
    </StrictMode>,
  )
}
