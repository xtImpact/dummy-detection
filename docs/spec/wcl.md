# Warcraft Logs: queries, streams, live status, stored logs

Spec S1. It covers what Dummy Detector asks Warcraft Logs (WCL v2 GraphQL API), how the answers become the named streams of a `LogBundle` (architecture 5.2), how a log counts as live, and how stored logs behave (architecture 5.5). Everything here was taken from the old app at `b9d6de8` unless it is marked **New**. Facts about the WCL API are written as facts. "Old app" describes what the parity baseline was made with.

Times: WCL gives report start as epoch ms. Fight `startTime`/`endTime`, `phaseTransitions[].startTime`, `wipeCalledTime` and every event `timestamp` are ms **relative to report start**. A moment's `t` is `timestamp − fight.startTime`.

---

## 1. Connection

### 1.1 Endpoints and sign-in

| Item | Value |
|---|---|
| Token endpoint | `POST https://www.warcraftlogs.com/oauth/token` |
| Token request | Form-encoded body: `grant_type=client_credentials`, `client_id`, `client_secret` |
| Token answer | `access_token`, `expires_in` (seconds). If `expires_in` is missing, assume 3600 s |
| GraphQL endpoint | `POST https://www.warcraftlogs.com/api/v2/client`, JSON body `{ "query": <text> }`, header `Authorization: Bearer <token>` |
| User-Agent | Send a fixed generic product name on both calls (choose a new one; it must not contain user data) |

- Credentials are `WCL_CLIENT_ID` and `WCL_CLIENT_SECRET` from the `.env` file at the repository root, read again on **every** API request of the local server, with surrounding whitespace removed. If either is missing or empty, the request is answered with status 503 and a message that says which two keys to fill in. Keys are never sent to the browser.
- One token is reused for the whole server process. It is considered valid until 60 000 ms before its expiry; after that a new token is requested before the next query.
- **New (small):** the reused token belongs to the client id it was issued for. If the `.env` client id differs from the one the token was made with, get a new token. (Old app: one token per process regardless of key changes.)
- Token request not OK (any non-2xx) → error naming the HTTP status. Answer without `access_token` → error.

### 1.2 Sending a query

1. If the answer store (section 6) has an answer for this request and the current run may use stored answers, return it without contacting WCL.
2. Send the query with the current token.
3. Status 401 on the **first** try: get a new token (ignore the reused one) and send once more. A second 401, or any other non-2xx status, is an error naming the status.
4. Parse the body. A non-empty `errors` array is an error (include WCL's error text). A missing `data` is an error.
5. Only a successful answer (no `errors`, `data` present) is offered to the answer store. Failed answers are never stored.

### 1.3 Rate limit and concurrency

- Old app: no rate-limit handling at all. No retry on 429 or 5xx, no back-off, no concurrency limit; all independent queries of one analysis were sent at once.
- WCL meters API use in points per hour per client. The current state can be read with the query field `rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }`.
- **New:** keep at most 4 GraphQL requests in flight per process. On status 429, wait `pointsResetIn` seconds if known (ask `rateLimitData` once), otherwise 60 s, then retry the same request once; a second 429 is an error that says the hourly limit was reached. 5xx: retry once after 2 s.
- **Open:** the exact point cost of event queries and the client's hourly limit were not checked (no API calls were made for this spec).

### 1.4 Report code

A report code is accepted either bare or inside a URL. If the input contains `reports/` followed by 10–24 letters or digits, those characters are the code; otherwise the whole trimmed input is the candidate. A valid code is 10–24 characters, ASCII letters and digits only. Anything else is rejected (status 400 on the server) before any WCL call. The same rule guards every server path that contains a code.

---

## 2. Batching, paging, splitting

### 2.1 Field aliases

Many small questions about one report are asked in one request as aliased fields of `reportData { report(code: "<code>") { … } }`, each alias of the form `<alias>: <field>(…)`. Aliases are chosen by the client (they only need to be unique within a request and valid GraphQL names).

- At most **32** aliased fields per request (WCL refuses queries with too many fields). A larger set is cut into groups of 32 in the order given; groups are independent requests, and the answers are merged into one alias → answer map.
- An empty set sends no request.

### 2.2 Event pages

An `events(…)` field returns `{ data, nextPageTimestamp }`. Every events request in the old app sets `limit: 10000`.

- If `nextPageTimestamp` is a number, ask the same request again with `startTime` set to that number (same `endTime` and everything else) and append the page's `data`. Stop when it is null or missing.
- Old app: at most 40 pages per stream, then it stopped **silently** (truncated). **New:** keep the 40-page cap as a safety net but treat reaching it with a non-null `nextPageTimestamp` as an error for that log. **Open:** confirm with the main session that failing is preferred to truncating.
- Old app: the aliased `events` fields of the heart windows (section 4.2) asked for `data` only and never paged. **New:** every `events` field asks for `nextPageTimestamp` too and pages; for a window that fits in one page (all known cases) the result is identical.

### 2.3 Long ability lists

A filter with a list of ability ids is limited to **250** ids. The old app split only the defensive-aura list (section 3.4, stream `defensiveAuras`) into consecutive chunks of 250 ids in ascending order, one stream query per chunk. **New:** apply the same 250 limit to every id list in a filter; no other old list reaches it.

### 2.4 Filter text

- `filterExpression` is WCL's expression language, passed as a GraphQL string literal (escape quotes and backslashes). Names in expressions are double-quoted strings (`source.name = "Ula'tek"`). Id lists are written `ability.id in (a, b, c)`.
- `ability.id` is the spell id. In `source.name`/`target.name` the actor's display name is compared exactly.
- `target.id` in an expression compares the actor's **game id** (NPC id, e.g. 265644), not the report actor id. The old add-damage streams rely on this. In contrast the `targetID:` / `sourceID:` **arguments** of `events`/`table` take the **report actor id** (`masterData.actors[].id`).
- `resources.hitPoints` and `resources.maxHitPoints` may be used in expressions; they refer to the resource sample carried by the event.
- The new client builds filter text from structured requests. Its cache key is a hash of the structured request (architecture 5.2), so wording and order of filter text are free, as long as the **set of events returned** is the same as below.

---

## 3. The log download

### 3.1 Report fields (one request)

| Field | Sub-fields kept |
|---|---|
| `title` | — (falls back to the code if empty) |
| `startTime` | epoch ms of report start (0 if missing) |
| `endTime` | epoch ms of report end |
| `masterData { actors }` | `id`, `gameID`, `name`, `type` (`Player`, `NPC`, `Pet`, …), `subType` (class name for players), `petOwner` (report id of the owning actor) |
| `masterData { abilities }` | `gameID`, `name`, `type` |
| `fights(encounterID: <boss encounter id>, difficulty: 5)` | `id`, `name`, `startTime`, `endTime`, `fightPercentage`, `bossPercentage`, `kill`, `friendlyPlayers`, `phaseTransitions { id startTime }`; **New:** `wipeCalledTime` |

- Ula'tek's encounter id is **3492**. Difficulty **5** is Mythic, the only one looked at. No other filter (no `killType`; kills and wipes both count; trash is excluded by the encounter id).
- `zone`, `owner`, `fights.difficulty`, `lastPhase`, `inProgress` are not requested; nothing needs them.
- `report` null → error "not found or private" (a private report and a missing one look the same).
- No fight → error saying the log has no Mythic pulls of the boss.
- An ability's `type` is its damage school as a bit mask (1 = physical). It may arrive as a number or a numeric string; keep it as a number when it is not null, drop it when null.
- Actor `petOwner` is how pet damage, casts and kills are credited to a player: the player of an actor is the actor if its `type` is `Player`, else its `petOwner` if that actor is a `Player`, else nobody.
- Finding an NPC's report id from its game id: the **first** actor in `masterData.actors` order whose `gameID` matches; none → that NPC is absent from the log and every request that needs its report id is skipped.

### 3.2 Pulls

- Fights are ordered by `startTime` ascending. Pull number = position in that order, counted from 1. Pull number is stable only within one download: a new pull always comes last, so earlier numbers never change in a growing log.
- Per pull: `kill` (missing = false), start and end (fight `startTime`/`endTime`), duration = end − start.
- **Boss % at the end** = `bossPercentage`, or `fightPercentage` if that is missing, or 0; rounded to one decimal (round half up: multiply by 10, round to nearest with .5 going up, divide by 10). WCL gives both as percentages (e.g. 71.4), not fractions.
- Phase list of a pull: `phaseTransitions` sorted by `startTime`, ties by `id`. Each entry's `id` is the boss's WCL phase id (Ula'tek: 1 = P1, 2 = P2, 3 = intermission, 4 = P3). The phase start of a phase id is the `startTime` of its first entry with that id; a pull without that id did not reach the phase. **Open:** whether WCL always lists phase 1 at the pull start; the old app assumed so for the P1 egg-damage window and nothing broke in the three logs. Ids not in the boss definition are dropped from `PullSummary.phases`.
- **New — called wipe.** WCL `ReportFight.wipeCalledTime`: Float, optional/null, "time a wipe was explicitly called via the Companion app", ms relative to report start (source: the WCL v2 schema as published in the RPGLogs API SDK type list; the official docs page refused automated access). `PullSummary.wipeCalledT` = `wipeCalledTime − fight.startTime` when the field is a number, else null. **Open:** whether the value can lie outside the fight (before `startTime` or after `endTime`) and whether it is ever set on kills; until checked, store it as is (no clamping) and let the scope filter compare `t` against it.
- Players of a pull: `friendlyPlayers` entries that are `Player` actors, plus every `Player` actor seen as source or target of any event of that pull in the streams of section 3.4 (healer casts included). This belongs to spec `encounter.md`; listed here because it depends on which streams exist.

### 3.3 Common rules for event streams

Unless a stream says otherwise:

- `fightIDs`: all Mythic boss fights of the log (section 3.1), in pull order.
- `startTime`: the smallest fight `startTime` of those fights; `endTime`: the largest fight `endTime`. (With `fightIDs` set, WCL returns only events inside those fights; the time window only bounds paging.)
- `limit: 10000`, paged (2.2).
- No `hostilityType` argument → WCL's default, Friendlies.
- No `includeResources` unless stated (resources make events much larger).
- Each event is kept **whole** (every field WCL sends), and assigned to its pull by its `fight` field. An event without `fight` is dropped.
- Fields the engine reads: `timestamp`, `type`, `fight`, `sourceID`, `sourceInstance`, `targetID`, `targetInstance`, `abilityGameID`, `extraAbilityGameID`, `killerID`, `killingAbilityGameID`, `amount`, `absorbed`, `overkill`, `tick`, `supportID`, `subtractsFromSupportedActor`, `stack`, `hitPoints`, `maxHitPoints` (the last two only on streams with resources). With `includeResources`, a damage event's `hitPoints`/`maxHitPoints` are those of the actor that was hit. **Open:** WCL also sends `resourceActor` (believed 1 = source, 2 = target); the old app ignored it and read the hit actor's health on DamageTaken events, which matched the game. For the boss-health stream (4.4) prefer events whose `resourceActor` is 2 when the field is present.

### 3.4 Streams

Inputs that decide the id lists:

- **Boss ability ids** = union of every id a boss mechanic asks for (list A below).
- **Raid damage ids** = the boss's unavoidable raid damage list (list R below), judged by survival.
- **Named abilities** = every ability in `masterData.abilities` whose lower-cased name contains one of the boss's name parts (list N below). Matching is a substring test on the lower-cased name.
- **Catalog ids** = abilities from `masterData.abilities` selected by the class catalogs (spec `encounter.md`): consumables (health potions and healthstones, by id or by name part), interrupts (by exact lower-cased name), defensive auras (by exact lower-cased name), healer buttons (by exact lower-cased name). Only abilities that occur in the log's master data are listed, sorted ascending, without duplicates.

Ula'tek lists:

| List | Ids / names |
|---|---|
| A, boss ability ids | 1286860, 1286885, 1287265, 1290779, 1290991, 1292403, 1296301, 1298367, 1298369, 1298417, 1298418, 1299010, 1299206, 1299526, 1300685, 1301007, 1301268, 1301800, 1302982, 1303414, 1307612, 1307617, 1307635, 1311611, 1312150, 1313531 |
| R, raid damage | 1296301 (Mephitic Thrash), 1287265 (Spectral Coils damage), 1308275 (Putrid Membrane damage), 1286835 (Necrotic Vapors), 1307367 (Rage of the Shackled damage), 1317955 (Blight Vein damage) |
| R only (in R, not in A) | 1286835, 1307367, 1308275, 1317955 |
| Damage with health | 1298418 (Stone Venom damage), 1298369 (Mother's Wrath damage) |
| N, name parts | `vicious echoes`, `serpent's bite`, `volatile purge` |
| Melee sources (by name) | `Ula'tek`, `Gore Rattle` (melee = ability id 1) |
| NPC deaths (by name) | `Doomscale Warden` |
| Damage to NPCs (game id, phase id) | 264045 Doomscale Warden from P2 (2); 265644 Blightscale Spawn P1 (1); 268121 Blightscale Spawn P2 (2); 263535 Blightscale Clutch P2 (2); 271194 Slithering Clutch P3 (4) |

Derived: **wanted** = A ∪ R ∪ ids of N, ascending, no duplicates. **plain hits** = wanted minus "R only" minus "damage with health".

| Stream (architecture name) | dataType | Resources | Filter (semantics) | Fights |
|---|---|---|---|---|
| `deaths` | `Deaths` | no | none | all |
| `lowHealthHits` | `DamageTaken` | yes | damage events where the hit actor's `hitPoints` > 0 and `hitPoints × 100 < maxHitPoints × 35` | all |
| `tankHitsWithHealth` (part of `bossRequested`) | `DamageTaken` | yes | damage events with ability in "damage with health"; skipped if that list is empty | all |
| `bossRequested` | `All` | no | OR of the clauses below | all |
| `defensiveAuras` | `All` | no | type is `applybuff`, `removebuff`, `refreshbuff` or `applybuffstack`, and ability in one 250-id chunk of the defensive catalog ids; one query per chunk; none if the list is empty | all |
| `damageToNpc:<game id>` | `DamageDone` | no | damage events whose target's game id is that NPC: filter expression `type = "damage"` and `target.id = <game id>`. The `type` condition is required: with it Warcraft Logs returns only landed hits; without it, misses, immune and evade events come back too and move egg first and last hit times (parity pass 2026-12-09) | only the fights that have a phase transition with that phase id; skipped if none. Time window from those fights only |
| `healerCasts` | `Casts` | no | type `cast` or `begincast`, source name in the healer names, ability in the healer-button ids | all; only if there are healers and at least one healer-button id |

Clauses of `bossRequested` (any one matches; clauses whose list is empty are left out):

1. Non-damage, non-death events (any other type: casts, begincasts, auras, removals, stacks, …) of any ability in **wanted**.
2. Damage events of ability 1 (melee) whose source name is one of the melee sources.
3. Every event of type `interrupt`.
4. For each NPC-death name: death events whose target name is that name.
5. Damage events of any ability in **plain hits**.
6. Cast events of the consumable catalog ids.
7. Cast events of the interrupt catalog ids.

`lowHealthHits` is used twice: the whole stream feeds survival (every low hit, any ability), and the subset that is a **boss hit** is also merged into the pull's event list. A boss hit is a damage-taken event whose ability is in R, or whose ability is 1 and whose source actor's name is a melee source.

**Duplicates (parity fact).** The old per-pull event list is the concatenation, in this order, of: `deaths`, tank hits with health, `bossRequested`, boss hits from `lowHealthHits`, each `damageToNpc` stream (order of the table above), each `defensiveAuras` chunk; then sorted by `timestamp` with a **stable** sort (ties keep concatenation order: hits come before aura events at the same ms, so a hit that breaks a shield sees the shield up). No de-duplication was done. So a low-health hit of 1296301 or 1287265, or a low-health boss melee hit, is in the list **twice** (once without and once with health). Spec `encounter.md` decides how the new engine treats this; the fetcher only has to deliver the streams separately and say which stream an event came from.

### 3.5 Healers

1. One aliased field: `playerDetails(fightIDs: <all fights>, includeCombatantInfo: false)`. Read `data.playerDetails.healers`: list of `{ id, name, specs: [{ spec, count }] }`. No healers → no healer data and no `healerCasts`.
2. If for **every** healer the sum of `specs[].count` is ≥ the number of fights, every pull gets the same healer → spec map, spec = `specs[0].spec` (empty if missing).
3. Otherwise ask one aliased `playerDetails(fightIDs: [<id>], includeCombatantInfo: false)` per fight (batched 32 per request) and build the map per pull from each answer the same way.
4. Healer names for `healerCasts`: distinct non-empty names of the healers from step 1, sorted (plain string order), each as a quoted string.

### 3.6 Answers asked by mechanics

These are aliased fields asked after the main download, because their windows depend on events. All go through the 32-per-request batching.

**Damage tables.** A field `table(fightIDs: [<fight>], startTime: <s>, endTime: <e>, dataType: DamageDone, hostilityType: Friendlies[, targetID: <report actor id>])`. The answer is `data.entries[]`; keep `id` → `total` for entries with an `id` and `total > 0`, rounding `total` to the nearest integer. Missing answer → no entries.

| Use | Window | Target |
|---|---|---|
| Phase damage on an NPC (P2 Wardens: game id 264045 from phase 2; P3 burn: Ula'tek 257758 from phase 4) | from that phase's start to the pull end, one field per pull that reached the phase | report id of the NPC; skipped entirely if the NPC is absent |
| Heart window, all damage | window start to end | none |
| Heart window, damage to the boss | same | Ula'tek's report id (skip if absent) |
| Heart window, damage to the heart | same | heart's report id (game id 267460; skip this and the next two rows if absent) |

**Heart window events** (one pair per window; windows come from the boss's heart buffs, spec `ulatek-rest.md`):

- Casts: `events(fightIDs: [<fight>], startTime: max(0, window start − 1000), endTime: window end, hostilityType: Friendlies, dataType: Casts)`, no filter.
- Hits on the heart: `events(fightIDs: [<fight>], startTime: window start, endTime: window end, hostilityType: Friendlies, dataType: DamageDone, targetID: <heart report id>)` with filter "not a periodic tick, and ability id greater than 1" (`isTick = false and ability.id > 1`).

### 3.7 Report summary from the download

- Log date: UTC calendar date of report `startTime` (now, if start is 0).
- Last pull end (epoch ms): report `startTime` + the largest fight `endTime`, if `startTime` > 0; otherwise `startTime`.
- Fight `name` of the first fight is the boss name shown, falling back to the boss definition's name.

---

## 4. New: boss health at each phase change (`bossHealthAtPhaseChange`)

Purpose: `PullSummary.phases[].bossPct`, the boss's health when each phase began. The old app has no such value; it only reads `bossPercentage` at the end of a pull (3.2) and never reads boss health from events.

### 4.1 What is asked

For every pull and every phase entry **after the first** (the first phase starts with the pull, its value is null and nothing is asked; **Open:** whether the screen wants 100 there instead), with T = the transition `startTime`:

`events(fightIDs: [<fight>], startTime: T − W, endTime: T, dataType: DamageDone, hostilityType: Friendlies, includeResources: true, filterExpression: <target is the boss>)` with `data` and `nextPageTimestamp`.

- "Target is the boss": `target.id in (<bossNpcGameIds>)` (game ids; Ula'tek: 257758). Using the game id in the expression covers several report actors of the same NPC.
- `startTime` is never earlier than the fight `startTime`.
- All windows of a log go into aliased fields, 32 per request (2.1); each field pages on its own (2.2).

### 4.2 Picking the sample

From the events of one window keep those with `type` = `damage`, `timestamp` ≤ T, numeric `hitPoints` and `maxHitPoints` > 0 (and `resourceActor` = 2 when present, see 3.3). The sample is the one with the largest `timestamp`; ties go to the later one in answer order. Value = `hitPoints / maxHitPoints × 100`, rounded to one decimal like boss % (3.2). If the hit lowered the boss below 0 the value is 0.

### 4.3 Widening

The boss may be untargetable just before a transition (risk 5 in the architecture; e.g. P3 follows the intermission). Window widths W are tried in this order, each only for transitions still without a sample: **5 000 ms, 30 000 ms, then back to the start of the previous phase** (the previous entry's `startTime`). If even the last window has no sample, the value is null. Each round is one batched set of aliased fields.

### 4.4 Several boss NPCs

`bossNpcGameIds` may list more than one id. Then pick the last sample per game id as above and report their mean, rounded to one decimal. **Open:** whether a future multi-boss encounter wants mean, minimum or WCL's own `bossPercentage` logic; Ula'tek has one id, so this does not affect parity.

### 4.5 Check

Section 10.4 of the architecture: compare three pulls by hand against the boss health WCL shows at the transition time.

---

## 5. Live status

### 5.1 The status request (cheap)

One request: report `title`, `startTime`, `endTime`, and `fights(encounterID: <id>, difficulty: 5) { id startTime endTime fightPercentage bossPercentage kill }`. It is **never** answered from the answer store. `report` null → the same "not found or private" error as 3.1.

Derived (fights ordered by `startTime`):

| Value | Rule |
|---|---|
| Pull count | number of fights |
| Last pull | the last fight in that order; its id, its pull number (= pull count), its boss % (3.2 rule, null if no fight) and its kill flag |
| Last pull end (epoch ms) | report `startTime` + last fight `endTime`, if `startTime` > 0 and there is a fight; otherwise report `endTime` (or `startTime` if that is missing) |
| Log date | UTC date of report `startTime` |
| Version | the triple (pull count, last fight id, last fight `endTime`); two statuses with the same triple mean "nothing new" |
| Checked at | server time of the check, ISO, whole seconds, UTC |

### 5.2 Live, ended

- Reference time = last pull end if > 0, else report start. Minutes since = (now − reference) / 60 000, never below 0, rounded to 0.1. With no reference (both 0) minutes since = 9999.
- **Same day** = reference > 0 and (UTC calendar date of reference = UTC date of now, **or** the `Europe/Berlin` calendar date of reference = the Berlin date of now).
- **Live** = same day and minutes since ≤ **45** (45.0 is still live).
- **Ended** = a followed log whose status is not live. The UI shows minutes since the last pull for both states.

### 5.3 Following a live log

- Opening a log always asks the status first (section 6.4). If that status is live, the log becomes the followed log. Only one log is followed at a time; opening another live log replaces it. The user can stop following (close); deleting the followed log stops following first.
- While the followed log is live, the app asks its status every **30 000 ms**. Only one check runs at a time; a tick that finds a check still running is skipped. A failed tick is silent (the next tick tries again).
- A tick compares the new status's version (5.1) with the previous one. Same version, or pull count 0 → only the status is updated (minutes since etc.). Different → the log is analysed again (6.4, downloading) and the new report replaces the old one; the status then comes from that download (same rules, from the downloaded fights).
- A **manual refresh** of the followed log waits for a running check to end, then checks and always analyses again, even with the same version.
- When the status turns not live, polling stops (no timer while ended). The user can still refresh by hand.
- "Follow latest pull" (architecture 8.3) moves with the newest pull number after each new report.

### 5.4 Check for new pulls (any log)

The top-bar button repeats the open flow of 6.4 for the log on screen: status request; if the stored report already has the same pull count **and** the same last-pull-end epoch ms as the status, nothing is downloaded; otherwise the log is analysed again with downloads. A failure while a stored copy exists keeps the stored copy on screen and shows the error; it still marks the log opened (6.2).

---

## 6. Stored logs (local server)

### 6.1 Layout

Per log under `data/logs/<code>/` (architecture 3): `meta.json` (pinned, last opened, engine fingerprint, home-screen summary), `report.json`, and `wcl/` with gzipped answers plus `index.json` mapping request key → file and the request in readable form. Old app equivalent: one JSON per log plus a folder of gzipped answer texts named by the SHA-1 of the query text. Old files are not read (architecture 3, 6).

### 6.2 Expiry and pinning

- A log expires **30 days** (30 × 24 × 3 600 000 ms) after it was last opened, unless pinned. Expiry time = last opened + 30 days; none if pinned or never opened. A log is expired when now > expiry time (strictly).
- Expired logs are deleted (report and answers) whenever the list is read (`GET /api/logs`) and once at server start.
- Saving a newly analysed log sets last opened = now and keeps the previous pinned flag (false for a new log).
- `PATCH` (pin or unpin, or just "opened") sets last opened = now **as well**, so unpinning never deletes a log at once. Opening a stored log that needs no download also sends this "opened" update.
- The list is sorted by report start, newest first. Each entry carries pinned, last opened, expiry and **outdated** (stored engine fingerprint ≠ current one; a missing fingerprint counts as outdated).
- `DELETE` removes the report and the whole answers folder (retry the folder removal up to 3 times if the OS refuses); answers 404 if there was no stored report.
- PATCH body: `pinned` must be a boolean if present, otherwise 400. Unknown log → 404. Other methods → 405.

### 6.3 Outdated → re-analysis from stored answers

When a stored log is opened and is outdated, the app shows the stored report and starts a background re-analysis that may use stored answers (`?reanalyze=1`). Only one re-analysis per log runs at a time. Requests whose answers are stored are not sent; any request that is missing, or whose stored file is unreadable or damaged, is downloaded. Afterwards the list is reloaded. A failure leaves the old report on screen with an error.

If a re-analysis from stored answers produces a report with **fewer pulls or an earlier last pull end** than the stored report, it is thrown away and the analysis is run again with every request downloaded.

### 6.4 Opening and analysing

- Open flow: status (5.1) → stored report up to date (same pull count and same last-pull-end epoch ms) → show it, mark opened, re-analyse in the background if outdated. Not up to date or not stored → if the status has 0 pulls, error "no Mythic pulls yet"; else analyse with downloads (`?refresh=1` semantics: every request goes to WCL; old app did not reuse stored answers here, and since request keys contain the fight id list a grown log changes most keys anyway).
- A log the user deleted in this page session is not downloaded again by navigating back to it; it shows that it was deleted. Connecting it again (by code or link) clears that.
- **Writing the result.** The request time is taken when the analysis starts. The report is written only if it has at least one pull **and** the log was not deleted after that request time (the server remembers delete times per code for its lifetime). The answers are written only after the report, and only if the report file still exists at that moment. The client's answer does not wait for these writes.
- **Answers kept.** Only answers obtained in this analysis are written (downloaded ones). After writing, every file in the answers folder that this analysis neither read nor downloaded is deleted, so the folder holds exactly the answers of the latest analysis. Nothing touches the disk before the analysis has finished.
- **Temp files.** Every write (report, meta, each answer file, index) goes to `<file>.tmp` first and is then renamed over the target, so a crash never leaves half a file.
- The live status request is never stored and never answered from the store.

### 6.5 Requests, hosts, keys

- Changing requests (`PATCH`, `DELETE`, and any request that writes) are refused with 403 unless the hostname in the `Host` header is exactly `localhost`, `127.0.0.1` or `[::1]` (guards against DNS rebinding, since the middleware runs before Vite's own host check). Old app: applied this check to all archive requests including the list. `OPTIONS` preflights are left to Vite, which refuses other origins.
- `.env` is read per request (1.1); a missing key answers 503 before any WCL call. Server errors from WCL or analysis answer 502 with the message.
- All JSON answers are sent with `Cache-Control: no-store`.

### 6.6 Engine fingerprint

Old app: SHA-1 over every non-test `.ts` file of the analysis folder, in sorted path order, each contributing its relative path, a line break, its text with CRLF turned into LF, and a line break. New: same idea over the folders listed in architecture 5.3.

---

## 7. Compare fetches (brief; details in `compare.md`)

All go through the same client (token, 401 retry); in the old app they bypassed the answer store and used their own gzipped JSON cache with a maximum age of 30 days for pull data and 3 days for top lists, pruned at server start.

- Pull roster with gear and talents: `playerDetails(fightIDs: [<fight>], includeCombatantInfo: true)`.
- Spec top list: `worldData { encounter(id: <encounter id>) { characterRankings(className, specName, difficulty: 5, metric: <dps or hps by role>, includeCombatantInfo: true) } }`.
- Lives: `fights(fightIDs: [...]) { id startTime endTime friendlyPlayers }` plus `events(dataType: Deaths)` over `startTime: 0, endTime: 999999999`; deaths of non-`friendlyPlayers` (pets) ignored. `CombatantInfo` events per player (`sourceID`), and `table(dataType: DamageDone|Healing, sourceID)` per tied pull.
- Cast logs per player and pull, and heart-buff events (`ability.id in (1299526, 1286860)`, types `applybuff`/`removebuff`, `limit: 1000`).
- Raidbots talent data is fetched over plain HTTPS, not from WCL.

---

## 8. Open items

1. Fail instead of truncating at the 40-page cap (2.2).
2. `resourceActor` meaning on damage events (3.3, 4.2): not verified against the docs.
3. Whether phase 1 always appears in `phaseTransitions` (3.2).
4. `wipeCalledTime`: values outside the fight, on kills (3.2). Field type and unit confirmed only through the SDK's schema listing, not the official page (HTTP 403 to automated fetch).
5. First phase boss % null vs 100 (4.1); several boss NPCs (4.4).
6. Point cost of queries and the hourly limit (1.3).
