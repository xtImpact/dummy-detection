import type { ComponentType } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureReport } from '../../../../fixtures/index'
import { PanelProviders } from '../../../app/context'
import type { Scope } from '../../../contracts/scope'
import { PANEL_SLUG } from '../definition'
import { intermissionPanels, p1Panels, p1PullColumns } from './p1'
import { unsortedHeaders } from '../../../../fixtures/unsortedHeaders'

const render = (Panel: ComponentType, scope: Partial<Scope> = {}) =>
  renderToString(
    <PanelProviders reports={[fixtureReport]} scope={scope}>
      <Panel />
    </PanelProviders>,
  )

/** A pull that does not exist: nothing is in scope. */
const nothing: Partial<Scope> = { pulls: [99] }

describe('P1 screens', () => {
  it('lists the panels and columns in order', () => {
    expect(p1Panels.map((p) => p.slug)).toEqual([PANEL_SLUG.eggFails, PANEL_SLUG.waveFails, PANEL_SLUG.tankFails, PANEL_SLUG.soaks])
    expect(intermissionPanels.map((p) => p.slug)).toEqual([PANEL_SLUG.soaks])
    expect(p1PullColumns.map((c) => c.id)).toEqual(['eggFails', 'tankFails'])
  })

  it('lets every named column sort', () => {
    for (const panel of [...p1Panels, ...intermissionPanels]) {
      expect(unsortedHeaders(render(panel.Panel, { maxDeaths: null, stopAtCalledWipe: false }))).toEqual([])
    }
  })

  it('Egg Fails renders, and its empty state', () => {
    const html = render(p1Panels[0].Panel, { maxDeaths: null, stopAtCalledWipe: false })
    expect(html).toContain('Quillon')
    expect(html).toContain('Collisions')
    expect(render(p1Panels[0].Panel, nothing)).toContain('No egg fails in scope')
  })

  it('Wave Fails renders, and its empty state', () => {
    expect(render(p1Panels[1].Panel)).toContain('Quillon')
    expect(render(p1Panels[1].Panel, nothing)).toContain('Nobody stood in a wave')
  })

  it('Tank Fails renders, and its empty state', () => {
    expect(render(p1Panels[2].Panel)).toContain('Brakka')
    expect(render(p1Panels[2].Panel, nothing)).toContain('Nothing in scope for this filter')
  })

  it('P1 Soaks renders, and its empty state with the group preview', () => {
    expect(render(p1Panels[3].Panel)).toContain('Phase 1 group soaks')
    const empty = render(p1Panels[3].Panel, nothing)
    expect(empty).toContain('No soaks in scope')
    expect(empty).toContain('Brakka')
  })

  it('both soak tables (P1 and Shattering) show who was dead during their soak', () => {
    expect(render(p1Panels[3].Panel)).toMatch(/>Dead</)
    expect(render(intermissionPanels[0].Panel)).toMatch(/>Dead</)
  })

  it('Shattering Soaks renders, and its empty state', () => {
    expect(render(intermissionPanels[0].Panel)).toContain('Shattering soaks')
    expect(render(intermissionPanels[0].Panel, nothing)).toContain('No soaks in scope')
  })
})
