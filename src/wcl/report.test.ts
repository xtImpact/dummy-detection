import { describe, expect, it, vi } from 'vitest'
import type { WclTransport } from '../contracts/wcl'
import { filterText, fromEventFilter } from './filter'
import { requestKey, stableStringify } from './hash'
import { type AnswerStore, createReportClient, type EventsQuery, type FieldRequest, groupQuery, tableAnswer } from './report'

/** A transport that records queries and answers each alias with `answer(fieldText, alias)`. */
function recordingTransport(answer: (fieldText: string) => unknown) {
  const queries: string[] = []
  const transport: WclTransport = {
    async graphql<T>(query: string) {
      queries.push(query)
      const body = query.slice(query.indexOf('{ ', query.indexOf('report(')) + 2)
      const report: Record<string, unknown> = {}
      for (const match of body.matchAll(/(a\d+): ((?:events|table|playerDetails)\((?:[^()]|\([^()]*\))*\)(?: \{ data nextPageTimestamp \})?)/g)) {
        report[match[1]] = answer(match[2])
      }
      return { reportData: { report } } as T
    },
  }
  return { transport, queries }
}

const table = (fightId: number): FieldRequest => ({
  kind: 'table',
  table: { fightId, startTime: 0, endTime: 10, dataType: 'DamageDone' },
})

describe('aliased fields', () => {
  it('sends at most 32 fields per request, answers in request order', async () => {
    const { transport, queries } = recordingTransport((text) => ({ data: { entries: [{ id: 1, total: Number(/fightIDs: \[(\d+)\]/.exec(text)![1]) }] } }))
    const report = createReportClient(transport, 'AbCdEfGhIjKl')
    const answers = await report.fields(Array.from({ length: 70 }, (_, i) => table(i + 1)))
    expect(queries).toHaveLength(3)
    expect(queries.map((q) => (q.match(/a\d+: /g) ?? []).length)).toEqual([32, 32, 6])
    expect(answers.map((a) => tableAnswer(a)[0].total)).toEqual(Array.from({ length: 70 }, (_, i) => i + 1))
  })

  it('sends nothing for an empty set', async () => {
    const { transport, queries } = recordingTransport(() => null)
    expect(await createReportClient(transport, 'AbCdEfGhIjKl').fields([])).toEqual([])
    expect(queries).toHaveLength(0)
  })

  it('a null report is "not found or private"', async () => {
    const transport: WclTransport = { graphql: async <T,>() => ({ reportData: { report: null } }) as T }
    await expect(createReportClient(transport, 'AbCdEfGhIjKl').fields([table(1)])).rejects.toThrow(/not found or is private/)
  })

  it('writes the report fields question on its own', () => {
    const text = groupQuery('AbCdEfGhIjKl', [{ kind: 'report', encounterId: 3492 }])
    expect(text).toContain('report(code: "AbCdEfGhIjKl")')
    expect(text).toContain('fights(encounterID: 3492, difficulty: 5)')
    expect(text).toContain('wipeCalledTime')
    expect(text).toContain('petOwner')
  })

  it('tables keep entries with an id and total > 0, rounded', () => {
    expect(
      tableAnswer({ data: { entries: [{ id: 3, total: 10.5 }, { id: 4, total: 0 }, { total: 9 }, { id: 5, total: 2.4 }] } }),
    ).toEqual([
      { actorId: 3, total: 11 },
      { actorId: 5, total: 2 },
    ])
    expect(tableAnswer(null)).toEqual([])
  })
})

describe('answer store', () => {
  it('keys on the structured request and skips stored answers', async () => {
    const stored = new Map<string, unknown>()
    const store: AnswerStore = {
      get: async (key) => stored.get(key),
      put: (key, _request, answer) => void stored.set(key, answer),
    }
    const { transport, queries } = recordingTransport(() => ({ data: { entries: [{ id: 9, total: 1 }] } }))
    const first = createReportClient(transport, 'AbCdEfGhIjKl', store)
    await first.fields([table(1), table(2)])
    expect(queries).toHaveLength(1)
    expect(stored.size).toBe(2)
    expect(stored.has(await requestKey({ code: 'AbCdEfGhIjKl', field: table(1) }))).toBe(true)

    const again = createReportClient(transport, 'AbCdEfGhIjKl', store)
    await again.fields([table(2), table(1), table(3)])
    expect(queries).toHaveLength(2)
    expect((queries[1].match(/a\d+: /g) ?? []).length).toBe(1)
  })

  it('the key does not depend on key order', () => {
    expect(stableStringify({ b: 1, a: { d: [1, 2], c: undefined } })).toBe('{"a":{"d":[1,2]},"b":1}')
  })
})

describe('event pages', () => {
  it('asks again from nextPageTimestamp until there is none, keeping the window', async () => {
    const pages: Record<number, { data: unknown[]; nextPageTimestamp: number | null }> = {
      100: { data: [{ timestamp: 100, type: 'damage', fight: 1 }, { timestamp: 150, type: 'damage' }], nextPageTimestamp: 200 },
      200: { data: [{ timestamp: 200, type: 'cast', fight: 1 }], nextPageTimestamp: 300 },
      300: { data: [{ timestamp: 300, type: 'death', fight: 2 }], nextPageTimestamp: null },
    }
    const { transport, queries } = recordingTransport((text) => pages[Number(/startTime: (\d+)/.exec(text)![1])])
    const query: EventsQuery = { fightIds: [1, 2], startTime: 100, endTime: 900, dataType: 'All' }
    const events = await createReportClient(transport, 'AbCdEfGhIjKl').events(query)
    expect(events.map((e) => e.timestamp)).toEqual([100, 200, 300]) // the event without `fight` is dropped
    expect(queries).toHaveLength(3)
    for (const q of queries) expect(q).toContain('endTime: 900')
    expect(queries[0]).toContain('limit: 10000')
    expect(queries[0]).toContain('{ data nextPageTimestamp }')
  })

  it('warns past 100 pages and keeps going', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { transport } = recordingTransport((text) => {
      const start = Number(/startTime: (\d+)/.exec(text)![1])
      return { data: [{ timestamp: start, type: 'damage', fight: 1 }], nextPageTimestamp: start < 120 ? start + 1 : null }
    })
    const events = await createReportClient(transport, 'AbCdEfGhIjKl').events({ fightIds: [1], startTime: 0, endTime: 999, dataType: 'All' })
    expect(events).toHaveLength(121)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('a page that does not move forward is an error', async () => {
    const { transport } = recordingTransport(() => ({ data: [], nextPageTimestamp: 5 }))
    await expect(
      createReportClient(transport, 'AbCdEfGhIjKl').events({ fightIds: [1], startTime: 5, endTime: 9, dataType: 'All' }),
    ).rejects.toThrow(/did not move forward/)
  })

  it('ask.events pages every window side by side, batched', async () => {
    const { transport, queries } = recordingTransport((text) => {
      const start = Number(/startTime: (\d+)/.exec(text)![1])
      const fight = Number(/fightIDs: \[(\d+)\]/.exec(text)![1])
      return { data: [{ timestamp: start, type: 'cast', fight }], nextPageTimestamp: fight === 2 && start === 10 ? 20 : null }
    })
    const answers = await createReportClient(transport, 'AbCdEfGhIjKl').ask.events([
      { fightId: 1, startTime: 10, endTime: 30, dataType: 'Casts' },
      { fightId: 2, startTime: 10, endTime: 30, dataType: 'DamageDone', targetActorId: 77, filter: { noTicks: true, abilityIdAbove: 1 } },
    ])
    expect(answers.map((list) => list.map((e) => e.timestamp))).toEqual([[10], [10, 20]])
    expect(queries).toHaveLength(2)
    expect(queries[0]).toContain('targetID: 77')
    expect(queries[0]).toContain('hostilityType: Friendlies')
    expect(queries[0]).toContain(JSON.stringify('(ability.id > 1 and isTick = false)'))
  })
})

describe('filter text', () => {
  it('writes each EventFilter field', () => {
    expect(filterText(fromEventFilter({ abilityIds: [1299526, 1286860] })!)).toBe('ability.id in (1299526, 1286860)')
    expect(filterText(fromEventFilter({ abilityIdAbove: 1 })!)).toBe('ability.id > 1')
    expect(filterText(fromEventFilter({ types: ['applybuff', 'removebuff'] })!)).toBe('(type = "applybuff" or type = "removebuff")')
    expect(filterText(fromEventFilter({ noTicks: true })!)).toBe('isTick = false')
    expect(filterText(fromEventFilter({ targetGameIds: [257758] })!)).toBe('target.id = 257758')
    expect(fromEventFilter({})).toBeUndefined()
    expect(
      filterText(fromEventFilter({ types: ['applybuff'], abilityIds: [5, 6], noTicks: true, targetGameIds: [1, 2], abilityIdAbove: 3 })!),
    ).toBe('(type = "applybuff" and ability.id in (5, 6) and ability.id > 3 and isTick = false and target.id in (1, 2))')
  })

  it('quotes names', () => {
    expect(filterText({ sourceNameIn: ["Ula'tek", 'Say "hi" \\o/'] })).toBe(
      '(source.name = "Ula\'tek" or source.name = "Say \\"hi\\" \\\\o/")',
    )
  })

  it('splits id lists longer than 250', () => {
    const ids = Array.from({ length: 600 }, (_, i) => i + 1)
    const text = filterText({ abilityIn: ids })
    const lists = [...text.matchAll(/ability\.id in \(([^)]*)\)/g)].map((m) => m[1].split(', ').length)
    expect(lists).toEqual([250, 250, 100])
    expect(text.startsWith('(') && text.includes(' or ')).toBe(true)
  })

  it('low health is integer arithmetic on the hit actor', () => {
    expect(filterText({ healthBelowPct: 35 })).toBe(
      '(resources.hitPoints > 0 and resources.hitPoints * 100 < resources.maxHitPoints * 35)',
    )
  })
})
