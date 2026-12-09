/**
 * Reads a SimulationCraft action priority list (`.simc`) and reduces it to the conditions
 * under which each spell is cast, spec compare.md 9.2. Pure: text in, data out.
 */

export interface AplEntry {
  /** the action, e.g. 'frostbolt', 'call_action_list' */
  action: string
  options: Record<string, string>
  /** spells of a `*sequence` action; empty otherwise */
  sequence: string[]
}

export const DEFAULT_LIST = 'default'

/** Actions that are not spells. */
export const NOT_SPELLS = new Set([
  'potion',
  'use_item',
  'use_items',
  'variable',
  'cycling_variable',
  'snapshot_stats',
  'auto_attack',
  'auto_shot',
  'wait',
  'pool_resource',
  'cancel_action',
  'cancel_buff',
  'invoke_external_buff',
  'call_action_list',
  'run_action_list',
  'sequence',
  'strict_sequence',
  'flask',
  'food',
  'augmentation',
  'retarget_auto_attack',
  'stop_moving',
  'start_moving',
])

const LINE = /^actions(?:\.([^=+]+))?\+?=(.*)$/

export function parseEntry(text: string): AplEntry {
  const [first, ...rest] = text.split(',')
  const options: Record<string, string> = {}
  for (const part of rest) {
    const at = part.indexOf('=')
    if (at < 0) continue
    options[part.slice(0, at).trim()] = part.slice(at + 1).trim()
  }
  const action = first.trim()
  const sequence = action.endsWith('sequence') && options.name ? options.name.split(':').slice(1).filter(Boolean) : []
  return { action, options, sequence }
}

/** Lists by name ('default' for the unnamed one), entries in file order. */
export function parseApl(raw: string): Map<string, AplEntry[]> {
  const lists = new Map<string, AplEntry[]>()
  for (const rawLine of raw.replace(/\r/g, '').split('\n')) {
    const match = LINE.exec(rawLine.trim())
    if (!match) continue
    const name = match[1]?.trim() || DEFAULT_LIST
    const entries = lists.get(name) ?? []
    for (const part of match[2].split('/')) {
      if (part.trim() === '') continue
      entries.push(parseEntry(part))
    }
    lists.set(name, entries)
  }
  return lists
}

export function combine(a: string, b: string): string {
  if (a && b) return `(${a})&(${b})`
  return a || b
}

const isListCall = (entry: AplEntry) => entry.action.endsWith('_action_list')

/** Nothing after a call to this list is reached (9.2 step 4). */
export function listEnds(lists: Map<string, AplEntry[]>, name: string, path: string[], fillers: Set<string>): boolean {
  if (path.includes(name)) return false
  const entries = lists.get(name)
  if (!entries || entries.length === 0) return false
  const last = entries[entries.length - 1]
  if ('if' in last.options || 'moving' in last.options) return false
  if (fillers.has(last.action)) return true
  if (isListCall(last) && last.options.name !== undefined) {
    return listEnds(lists, last.options.name, [...path, name], fillers)
  }
  return false
}

export interface WalkedList {
  /** spell token → condition texts, one per line that can cast it, in walk order */
  actions: Record<string, string[]>
  /** constant variables: name → value text */
  variables: Record<string, string>
}

/** Walk from the default list (9.2 step 5) and collect the constant variables (step 6). */
export function walkApl(lists: Map<string, AplEntry[]>, fillers: Set<string>): WalkedList {
  const actions: Record<string, string[]> = {}
  const add = (spell: string, condition: string) => {
    if (!Object.hasOwn(actions, spell)) actions[spell] = []
    actions[spell].push(condition)
  }

  const walk = (name: string, start: string, path: string[]) => {
    let reached = start
    for (const entry of lists.get(name) ?? []) {
      const own = entry.options.if ?? ''
      const condition = combine(reached, own)
      const spells = entry.sequence.length > 0 ? entry.sequence : NOT_SPELLS.has(entry.action) ? [] : [entry.action]
      for (const spell of spells) add(spell, condition)
      if (!isListCall(entry)) continue
      const target = entry.options.name
      if (target !== undefined && !path.includes(target)) walk(target, condition, [...path, target])
      const ends = target !== undefined && listEnds(lists, target, path, fillers)
      if (entry.action === 'run_action_list' || ends) {
        if (!own) return
        reached = combine(reached, `!(${own})`)
      }
    }
  }
  walk(DEFAULT_LIST, '', [DEFAULT_LIST])

  const definitions = new Map<string, AplEntry[]>()
  for (const entries of lists.values()) {
    for (const entry of entries) {
      if (entry.action !== 'variable' || entry.options.name === undefined) continue
      const list = definitions.get(entry.options.name) ?? []
      list.push(entry)
      definitions.set(entry.options.name, list)
    }
  }
  const variables: Record<string, string> = {}
  for (const [name, entries] of definitions) {
    if (entries.length !== 1) continue
    const { options } = entries[0]
    if (options.op !== undefined && options.op !== 'set') continue
    if (options.value === undefined || options.if !== undefined) continue
    variables[name] = options.value
  }
  return { actions, variables }
}
