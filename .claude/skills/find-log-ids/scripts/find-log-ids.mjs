#!/usr/bin/env node
/**
 * Finds the numbers of abilities and NPCs in a Warcraft Logs report, for src/bosses/<boss>/definition.ts.
 *
 *   node find-log-ids.mjs <code or link> [words...] [--live] [--all] [--data <dir>]
 *
 * Without --live it reads only what the app stored in data/logs/<code>/wcl/: the names of every
 * ability and NPC in the report, and the events that the analysis already asked for.
 * With --live it also asks Warcraft Logs for the events of the matching abilities, with the key in .env.
 * Words filter by name (any of them, case ignored) or by number.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(name)
  if (i < 0) return false
  args.splice(i, 1)
  return true
}
const option = (name) => {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  const [, value] = args.splice(i, 2)
  return value
}

const live = flag('--live')
const showAll = flag('--all')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const dataDir = resolve(option('--data') ?? process.env.DATA_DIR ?? join(root, 'data'))
const [target, ...words] = args
if (!target) {
  console.error('Usage: node find-log-ids.mjs <code or link> [words...] [--live] [--all] [--data <dir>]')
  process.exit(1)
}
const code = target.match(/reports\/([A-Za-z0-9]{16})/)?.[1] ?? target.match(/^[A-Za-z0-9]{16}$/)?.[0]
if (!code) {
  console.error(`"${target}" is neither a report code nor a Warcraft Logs link.`)
  process.exit(1)
}
const terms = words.map((w) => w.toLowerCase())
const matches = (name, id) => terms.length === 0 || terms.some((t) => String(id) === t || (name ?? '').toLowerCase().includes(t))

const SCHOOLS = { 1: 'Physical', 2: 'Holy', 4: 'Fire', 8: 'Nature', 16: 'Frost', 32: 'Shadow', 64: 'Arcane' }
const schoolOf = (type) => {
  const n = Number(type)
  if (!n) return ''
  if (SCHOOLS[n]) return SCHOOLS[n]
  return Object.entries(SCHOOLS).filter(([bit]) => n & Number(bit)).map(([, s]) => s).join('+')
}

// ---- What the app stored ------------------------------------------------------------------------

const answersDir = join(dataDir, 'logs', code, 'wcl')
let meta = null
const stored = []
const indexFile = join(answersDir, 'index.json')
if (existsSync(indexFile)) {
  const index = JSON.parse(readFileSync(indexFile, 'utf8'))
  for (const { file, request } of Object.values(index)) {
    const kind = request?.field?.kind
    if (kind !== 'report' && kind !== 'events') continue
    const path = join(answersDir, file)
    if (!existsSync(path)) continue
    const answer = JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'))
    if (kind === 'report') meta = answer
    else for (const ev of answer?.data ?? []) stored.push(ev)
  }
}

// ---- Warcraft Logs ------------------------------------------------------------------------------

function readKeys() {
  const env = { ...process.env }
  const file = join(root, '.env')
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(WCL_CLIENT_ID|WCL_CLIENT_SECRET)\s*=\s*(.*?)\s*$/)
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  if (!env.WCL_CLIENT_ID || !env.WCL_CLIENT_SECRET) throw new Error('--live needs WCL_CLIENT_ID and WCL_CLIENT_SECRET in .env')
  return env
}

let token
async function report(fields) {
  if (!token) {
    const keys = readKeys()
    const res = await fetch('https://www.warcraftlogs.com/oauth/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${keys.WCL_CLIENT_ID}:${keys.WCL_CLIENT_SECRET}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    })
    if (!res.ok) throw new Error(`Warcraft Logs sign-in failed: HTTP ${res.status}`)
    token = (await res.json()).access_token
  }
  const res = await fetch('https://www.warcraftlogs.com/api/v2/client', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `query { reportData { report(code: "${code}") { ${fields} } } }` }),
  })
  if (!res.ok) throw new Error(`Warcraft Logs HTTP ${res.status}`)
  const body = await res.json()
  if (body.errors?.length) throw new Error(`Warcraft Logs: ${JSON.stringify(body.errors)}`)
  return body.data.reportData.report
}

if (!meta && live) {
  const answer = await report(`title startTime endTime
    masterData { actors { id gameID name type subType petOwner } abilities { gameID name type } }
    fights { id name encounterID difficulty startTime endTime kill phaseTransitions { id startTime } friendlyPlayers }`)
  if (!answer) throw new Error(`Report ${code} was not found or is private.`)
  // Mythic only; the boss with the most pulls
  const mythic = answer.fights.filter((f) => f.difficulty === 5 && f.encounterID)
  const counts = new Map()
  for (const f of mythic) counts.set(f.encounterID, (counts.get(f.encounterID) ?? 0) + 1)
  const encounter = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
  answer.fights = mythic.filter((f) => f.encounterID === encounter)
  meta = answer
}
if (!meta) {
  console.error(`No stored answers in ${answersDir}. Open the log in the app first, or add --live.`)
  process.exit(1)
}

const actors = new Map(meta.masterData.actors.map((a) => [a.id, a]))
const abilities = meta.masterData.abilities.filter((a) => a.gameID > 0)
const fights = new Map(meta.fights.map((f) => [f.id, f]))
const isFriendly = (id) => {
  const a = actors.get(id)
  return a?.type === 'Player' || a?.type === 'Pet'
}

const wanted = abilities.filter((a) => matches(a.name, a.gameID))

const fetched = []
if (live) {
  const ids = wanted.map((a) => a.gameID)
  if (ids.length === 0) console.error('No ability matches, so nothing to ask Warcraft Logs for.')
  else if (ids.length > 50) console.error(`${ids.length} abilities match; narrow the words to 50 or fewer for --live.`)
  else {
    const list = [...fights.values()]
    let start = Math.min(...list.map((f) => f.startTime))
    const end = Math.max(...list.map((f) => f.endTime))
    while (start != null) {
      const answer = await report(`events(startTime: ${start}, endTime: ${end}, fightIDs: ${JSON.stringify(list.map((f) => f.id))},
        dataType: All, filterExpression: ${JSON.stringify(`ability.id in (${ids.join(', ')})`)}, limit: 10000) { data nextPageTimestamp }`)
      fetched.push(...(answer.events.data ?? []))
      start = answer.events.nextPageTimestamp ?? null
    }
  }
}

// ---- Counting -----------------------------------------------------------------------------------

const seen = new Set()
const events = (live ? fetched : stored).filter((e) => {
  if (!fights.has(e.fight)) return false
  // Streams overlap, so the same event can be stored more than once
  const key = `${e.fight}|${e.timestamp}|${e.type}|${e.sourceID}|${e.sourceInstance}|${e.targetID}|${e.targetInstance}|${e.abilityGameID}|${e.amount}`
  if (seen.has(key)) return false
  seen.add(key)
  return true
})

/** Warcraft Logs' phase number; the first phase starts at the pull start even when it is not listed */
const phaseAt = (fight, ts) => {
  let phase = 1
  for (const t of fight.phaseTransitions ?? []) if (t.startTime <= ts) phase = t.id
  return phase
}

const stats = new Map()
for (const e of events) {
  if (!e.abilityGameID) continue
  const s = stats.get(e.abilityGameID) ?? { types: new Map(), pulls: new Set(), phases: new Set(), sources: new Set(), hitPlayers: 0, fromEnemy: 0 }
  stats.set(e.abilityGameID, s)
  s.types.set(e.type, (s.types.get(e.type) ?? 0) + 1)
  s.pulls.add(e.fight)
  s.phases.add(phaseAt(fights.get(e.fight), e.timestamp))
  if (!isFriendly(e.sourceID)) {
    s.fromEnemy++
    const name = actors.get(e.sourceID)?.name
    if (name) s.sources.add(name)
  }
  if (e.type === 'damage' && isFriendly(e.targetID)) s.hitPlayers++
}

// ---- Output -------------------------------------------------------------------------------------

const pulls = [...fights.values()]
console.log(`${meta.title ?? code} (${code}): ${pulls.length} pulls of ${pulls[0]?.name ?? '?'}, ${pulls.filter((f) => f.kill).length} kills`)
const phaseIds = [...new Set([1, ...pulls.flatMap((f) => (f.phaseTransitions ?? []).map((t) => t.id))])].sort((a, b) => a - b)
console.log(`Warcraft Logs phase numbers reached: ${phaseIds.join(', ')}`)
console.log(`Events counted: ${live ? 'asked from Warcraft Logs (--live)' : 'only those the app already downloaded'}\n`)

// Enemy abilities by default; player spells only when asked for by name, or with --all
const rows = wanted
  .map((a) => ({ a, s: stats.get(a.gameID) }))
  .filter(({ s }) => showAll || terms.length > 0 || (s && s.fromEnemy > 0))
  .sort((x, y) => (y.s?.pulls.size ?? 0) - (x.s?.pulls.size ?? 0) || x.a.name.localeCompare(y.a.name))

console.log(`ABILITIES (${rows.length})`)
console.log(['id'.padEnd(9), 'name'.padEnd(32), 'school'.padEnd(10), 'pulls', 'phases'.padEnd(8), 'from'.padEnd(26), 'events'].join(' '))
for (const { a, s } of rows) {
  const kinds = s ? [...s.types].sort((x, y) => y[1] - x[1]).map(([t, n]) => `${t} ${n}`).join(', ') : 'none stored'
  const hits = s?.hitPlayers ? ` (hit players ${s.hitPlayers}x)` : ''
  console.log(
    [
      String(a.gameID).padEnd(9),
      a.name.slice(0, 32).padEnd(32),
      schoolOf(a.type).padEnd(10),
      String(s?.pulls.size ?? 0).padStart(5),
      [...(s?.phases ?? [])].sort().join(',').padEnd(8),
      [...(s?.sources ?? [])].join(', ').slice(0, 26).padEnd(26),
      kinds + hits,
    ].join(' '),
  )
}

const npcs = new Map()
for (const a of actors.values()) {
  if (a.type !== 'NPC' || !a.gameID || !matches(a.name, a.gameID)) continue
  const n = npcs.get(a.gameID) ?? { name: a.name, boss: false, actorIds: [] }
  n.boss ||= a.subType === 'Boss'
  n.actorIds.push(a.id)
  npcs.set(a.gameID, n)
}
const seenIn = (actorIds) => new Set(events.filter((e) => actorIds.includes(e.sourceID) || actorIds.includes(e.targetID)).map((e) => e.fight)).size
// The report's NPC list covers every fight in it, trash and other bosses too: by default only those seen in these pulls
const npcRows = [...npcs]
  .map(([gameID, n]) => ({ gameID, n, pulls: seenIn(n.actorIds) }))
  .filter((r) => showAll || terms.length > 0 || r.pulls > 0)
  .sort((x, y) => y.pulls - x.pulls)
console.log(`\nNPCS (${npcRows.length}) — the first number is the game id that NPC in definition.ts uses`)
for (const { gameID, n, pulls: seenPulls } of npcRows) {
  console.log(`${String(gameID).padEnd(9)} ${n.name.slice(0, 32).padEnd(32)} ${n.boss ? 'boss ' : '     '} in ${seenPulls} pulls of the counted events`)
}
