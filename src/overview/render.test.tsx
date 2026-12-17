import type { ComponentType } from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { fixtureReport } from '../../fixtures/index'
import { unsortedHeaders } from '../../fixtures/unsortedHeaders'
import { PanelProviders } from '../app/context'
import { screensOf } from '../bosses/screens'
import type { Scope } from '../contracts/scope'
import { Defensives } from './Defensives'
import { Healers } from './Healers'
import { Pulls } from './Pulls'

const screens = screensOf('ulatek') ?? null

function render(Panel: ComponentType, scope: Partial<Scope> = {}) {
  return renderToString(
    <PanelProviders reports={[fixtureReport]} scope={scope} screens={screens}>
      <Panel />
    </PanelProviders>,
  )
}

describe('generic Overview panels render from the fixture', () => {
  it('Pulls', () => {
    const html = render(Pulls)
    expect(html).toContain('FixtureLog000001?fight=5')
    expect(html).toContain('3 pulls')
    expect(render(Pulls, { pulls: [99] })).toContain('No pulls here')
  })

  it('Defensives', () => {
    const html = render(Defensives)
    expect(html).toContain('Sèverine')
    expect(html).toContain('Unused while ready')
    expect(render(Defensives, { pulls: [99] })).toContain('No low moment in scope')
  })

  it('Healers', () => {
    const html = render(Healers)
    expect(html).toContain('Mirelle')
    expect(html).toContain('Tank hits')
    expect(render(Healers, { pulls: [99] })).toContain('No low-health moment in scope')
  })

  it('lets every named column sort', () => {
    for (const Panel of [Pulls, Defensives, Healers]) expect(unsortedHeaders(render(Panel))).toEqual([])
  })
})
