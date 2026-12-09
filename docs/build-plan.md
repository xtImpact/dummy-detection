# Build plan

Seven tasks. T1 to T6 run in parallel; T7 comes last. Each builder reads **section 0, its own section**, the specs that section lists, `docs/ui.md` (UI tasks) and `src/contracts/*`. Nothing else is needed.

---

## 0. Rules for every builder

### 0.1 Clean room

- Never open anything under `D:\eggdashboard`. Never read `.env`.
- In `parity/`, only `parity/baseline/raw/` (stored Warcraft Logs answers) may be read, and only where a brief says so. The rest of `parity/` speaks the old app's names.
- Work from the specs. `docs/spec/rulings.md` overrides a spec where they differ; section 13 of `docs/architecture.md` overrides both.
- Write all user-visible text fresh. No names, labels or structure from any earlier app.
- A question the specs do not answer goes back to the main session. Do not guess silently: put `// OPEN: <question>` in the code and list it in your final report.

### 0.2 Ownership

- Edit only the files and folders your section lists under **Owns**. Everything under `src/contracts/`, the specs and `docs/architecture.md` are read-only. If a contract is wrong or missing something, stop and report it; do not work around it.
- **Frozen files** (written with the contracts, nobody edits them): `src/contracts/*`, `src/bosses/registry.ts`, `src/bosses/screens.ts`, `src/bosses/mechanicOf.ts`, `src/bosses/registry.test.ts`, `src/bosses/ulatek/definition.ts`, `src/bosses/ulatek/engine/index.ts`, `src/bosses/ulatek/screens/layout.ts`, `src/server/module.ts`, `src/server/routes.ts`, `src/architecture.test.ts`, `fixtures/sampleReport.ts`, `fixtures/index.ts`, `fixtures/bundle.ts`, `src/ui/*`.
- **Stubs.** Files marked `STUB(Tn)` belong to task Tn. Their exported names and signatures are frozen; Tn replaces the bodies. When Tn is done, `grep -r "STUB(Tn)" src` finds nothing.
- `package.json`: only T6 edits it (one script). No new dependencies for anyone.
- No git commits.

### 0.3 Layers and imports

`src/architecture.test.ts` enforces this; run it often.

| Layer | May import | Packages |
|---|---|---|
| `contracts` | `contracts` | `react` (types) |
| `engine` | `contracts`, `engine` | none, no `node:*`, no `fetch` |
| `wcl` | `contracts`, `wcl` | none, no `node:*` (global `fetch` is fine) |
| `bosses/<b>/definition.ts` | `contracts` | none |
| `bosses/<b>/engine` | `contracts`, `engine`, own `definition`, own `engine` | none |
| `bosses/<b>/screens` | `contracts`, `ui`, `panels`, the app surface, own `definition`, own `engine`, own `screens`, `bosses/mechanicOf`; `import type` from `engine/kit` | react, lucide-react |
| `server` | `contracts`, `wcl`, `engine`, `bosses/registry`, `compare/logic`, `compare/rules`, `server` | `node:*` only |
| `ui` | `ui` | react, lucide-react |
| `app` | `contracts`, `ui`, `app`, `overview`, `panels`, `compare`, `bosses/screens`, `bosses/mechanicOf`; `fixtures/` (dev log only) | react, react-dom, lucide-react |
| `overview` | `contracts`, `ui`, `overview`, the app surface | react, lucide-react |
| `panels` | `contracts`, `ui`, `panels`, the app surface; `import type` from `engine/kit` | react, lucide-react |
| `compare/logic`, `compare/rules` | `contracts`, `compare/logic`, `compare/rules` | none (JSON data files allowed) |
| `compare` (rest) | `contracts`, `ui`, `compare`, the app surface | react, lucide-react |

**The app surface** = `src/app/context.tsx`, `src/app/scope.ts`, `src/app/links.ts`, `src/app/pieces.tsx`, `src/app/settings.ts`. These exist and work today (see 0.5). Test files (`*.test.ts(x)`) are not checked and may import `fixtures/`.

### 0.4 Data conventions

- Players are ids (report actor ids). Names and classes come from `report.roster`.
- Every record that happens at a moment extends `Moment` = `{ pull, t, deathsBefore }` (`t` = ms since the pull start). In the engine, make it with `attempt.moment(logTime)`.
- Engine interfaces take and return **log time** (ms since the report start, the `timestamp` of events). Reports store `t`, or log time in fields ending in `Ms` on pulls and adds.
- Boss and log abilities are stored as ids; `report.abilities` maps id → name (`abilityLabel(report, id)` in `src/app/pieces.tsx`). Catalog spells (defensives, healer spells, interrupts in a kit) are stored by catalog name.
- The engine stores raw facts. Thresholds the user can change, rates, rankings and texts are computed in the UI, in pure selector functions next to the panel (`selectX(reports, scope, …)`), unit-tested without React.
- Numbers on screen go through `src/ui/format.ts`. Tests compare numbers, not formatted strings.

### 0.5 What already exists

| File | What it gives you |
|---|---|
| `src/contracts/wcl.ts` | `WclEvent`, `LogBundle`, `LogStreams`, `LogFight`, `LogActor`, `LogAbility`, `EventRequest`, `FetchPlan`, `AskReport`, `TableRequest`, `TableAnswer`, `WindowEventsRequest`, `EventFilter`, `WclTransport` |
| `src/contracts/encounter.ts` | `Encounter`, `Attempt`, `Roster`, `Death`, `AttemptPhase`, `CooldownTracker`, `ReadyState`, `KickerRef`, `School` |
| `src/contracts/report.ts` | `Report`, `PullSummary`, `Player`, `Moment`, `SurvivalData`, `SurvivalCheck`, `ConsumableUse`, `HealingData`, `Emergency`, `EmergencyReaction`, `TankHitRecord`, `TankHitReaction`, `REPORT_SCHEMA` |
| `src/contracts/boss.ts` | `BossModule`, `MechanicModule`, `PhaseDef`, `TankHitWindow`, `BossScreens`, `PanelDef`, `PullColumn` |
| `src/contracts/scope.ts` | `Scope`, `DEFAULT_SCOPE`, `DEFAULT_MAX_DEATHS`, `MAX_DEATHS_LIMIT`, types `InScope`, `PullInScope`, `PhaseAt` |
| `src/contracts/api.ts` | `API` paths, `StoredLog`, `LogsResponse`, `LogStatus`, `LogPatch`, `CompareQueries`, `CompareResponses`, `RosterPlayer`, `SpecTopList`, `SimilarPlayers`, `CastLog`, `CompareWindows`, `RaidDeaths`, `BestPull`, `ApiError` |
| `src/bosses/ulatek/definition.ts` | `PHASE`, `PHASES`, `NPC`, `NPC_NAME`, `SPELL`, `SPELL_NAME_PART`, `MECHANIC`, `PANEL_SLUG`, `EGG_GROUPS`, `TANK_SIGNALS`, `UNAVOIDABLE_RAID_DAMAGE` |
| `src/bosses/mechanicOf.ts` | `mechanicOf(report, module)` → that mechanic's typed result or `undefined` |
| `src/app/scope.ts` | `inScope(moment, pull, scope)`, `pullInScope`, `phaseAt(pull, t)`, `recordsInScope(report, records, scope)`, `phaseOfMoment(report, moment)` |
| `src/app/context.tsx` | `useReports()` → `{ reports, allNights, screens }`, `useScope()` → `Scope`, `ReportsProvider`, `ScopeProvider`, `PanelProviders` (for tests and previews) |
| `src/app/links.ts` | `pullLink`, `playerHitsLink`, `replayLink`, `raidDamageLink`, `abilityHitsLink`, `auraLink`, `addDamageLink`, `wentOffLink` (spec screens.md 1.5) |
| `src/app/pieces.tsx` | `PlayerLabel`, `MomentLine`, `DeathsBadge`, `playerOf`, `playerName`, `abilityLabel`, `formatMoment`, `nightDate` |
| `src/app/settings.ts` | `useStoredSetting(key, fallback)` → `[value, set, reset]` (localStorage, one key per setting) |
| `fixtures/sampleReport.ts`, `fixtures/index.ts` | `sampleReport` (3 pulls, 8 players, survival and healing records, no mechanics), `fixtureReport` = sample + every `fixtures/mechanics/<mechanic id>.ts` (default export = that mechanic's result), `PLAYER` ids |
| `fixtures/bundle.ts` | `makeBundle({ players, npcs, fights, streams, healers, … })` and `ev(type, timestamp, fight, fields)` for hand-made `LogBundle`s in engine tests |

### 0.6 Done, for every task

`npx tsc --noEmit -p .` and `npx vitest run` pass; no `STUB(Tn)` of your task is left; your final report lists what you built, every `// OPEN:` and every deviation from a spec.

### 0.7 Who waits for whom

- T3 and T4 engine tests call `buildEncounter` (T2). Until T2's first milestone lands they fail at run time with "STUB(T2)"; write them anyway and build the panels and selectors meanwhile (those need only fixtures). **T2 delivers `src/engine/encounter` first.**
- T4 uses the kit builders (T2's second milestone). The kit stubs return inert mechanics, so T4's files load before then.
- T1's server calls `planFetch`, `analyzeLog` and `engineFingerprint` (T2) through their frozen signatures; its tests use fakes.
- T5 develops against the fixture log (code `fixture`) until T1's server answers.
- T6 needs only `ServerContext` (`src/server/module.ts`) from T1 and the app surface from T5; both exist.

---

## T1 — Warcraft Logs client, fetcher, answer store, local server

**Owns:** `src/wcl/**`, `src/server/**` except `src/server/compare/**`, `src/server/module.ts` and `src/server/routes.ts`; `vite.config.ts` (extend the existing minimal one; keep port 5190 and the two plugins); `start.cmd`.

**Read:** `docs/spec/wcl.md` (all), `docs/spec/rulings.md` (wcl section), `docs/architecture.md` sections 3, 5.2, 5.5; `src/contracts/wcl.ts`, `src/contracts/api.ts`, `src/server/module.ts`. You may read `parity/baseline/raw/` to settle `resourceActor` (rulings wcl 2).

**Consumes (frozen signatures, bodies arrive from T2):**
- `planFetch(boss: BossModule): FetchPlan`, `analyzeLog(bundle, boss, ask, { engine, analyzedAt }): Promise<Report>` from `src/engine/analyze.ts`
- `engineFingerprint(bossId: string): string` from `src/engine/fingerprint.ts`
- `defaultBoss`, `bossById` from `src/bosses/registry.ts`
- `routeModules` from `src/server/routes.ts`; `ApiRequest`, `ApiResponse`, `ServerContext`, `RouteModule`, `ApiFailure` from `src/server/module.ts`

**Produces:**

`src/wcl` (no `node:*`; storage is injected):
- `createWclClient(options: { credentials: { clientId: string; clientSecret: string }; store?: AnswerStore; fetch?: typeof fetch; sleep?: (ms: number) => Promise<void> }): WclClient`
- `WclClient` = `WclTransport` (`graphql<T>(query)`) plus `report(code)` → `{ fields(...), events(request), ask: AskReport }`. `ask` implements `AskReport` from the contracts: `tables(requests)` and `events(requests)`, batched 32 aliased fields per request, every `events` field paged to the end, answers in request order.
- `AnswerStore` (your interface): `get(key)`, `put(key, request, answer)`; the key is a hash of the **structured** request, not of the query text.
- `fetchLog(client: WclClient, code: string, plan: FetchPlan): Promise<LogBundle>` — report fields, fights (Mythic, the plan's encounter id, with `wipeCalledTime`), actors, abilities, healers per fight (spec 3.5), the seven streams of `LogStreams` exactly as spec 3.4 defines them from the plan (`requests` → lists A, N, melee sources, NPC deaths, damage with health, damage to NPCs; `raidDamageIds` → list R; `catalog` → catalog ids, kept only when the id is in the log's ability table, plus consumables matched by name part), and `phaseHealth` (spec section 4 with its widening rounds; rulings wcl 5: main boss NPC only, i.e. `plan.bossNpcGameIds[0]`).
- `fetchStatus(client, code, encounterId, now): Promise<LogStatus>` — spec 5.1 and 5.2 (`live`, `minutesSince`, `version`).
- `parseReportCode(input: string): string | null` — spec 1.4.
- The token is shared per process and per client id; 401 → new token once; at most 4 requests in flight; 429 → retry up to 3 times after 2, 5 and 15 s (rulings wcl 6; `sleep` is injectable for tests); page until WCL reports no next page and log a warning past 100 pages of one stream (rulings wcl 1).

`src/server` (Node; no Vite import):
- `handle.ts`: `handle(request: { method: string; url: string; host: string; body?: unknown }): Promise<ApiResponse>`. Builds the `ApiRequest`, refuses `PATCH`/`DELETE` unless the host is `localhost`, `127.0.0.1` or `[::1]` (403), dispatches to the `routeModules` entry whose `prefix` starts the path (else 404), maps `ApiFailure` → its status and any other error → 502, body `ApiError`. Builds the `ServerContext`: `dataDir`, `now`, and `wcl()` which reads `WCL_CLIENT_ID` / `WCL_CLIENT_SECRET` from `.env` at the repo root on each call (trimmed; never logged, never sent to the browser) and throws `ApiFailure(503, …)` when one is missing. Calls every module's `start` once.
- `logs/routes.ts` (replace the stub): `logRoutes: RouteModule` for `GET /api/logs` (`LogsResponse`), `GET /api/logs/<code>` (`Report`; `LogQuery`), `GET /api/logs/<code>/status` (`LogStatus`), `PATCH /api/logs/<code>` (`LogPatch` → `StoredLog`), `DELETE /api/logs/<code>` (`LogDeleteResponse`). Status codes as in `contracts/api.ts`.
- Log store under `data/logs/<code>/`: `meta.json`, `report.json`, `wcl/` with gzipped answers and `index.json`; the disk `AnswerStore`; expiry after 30 days unless pinned; temp-file writes; delete times remembered; "answers folder holds exactly the latest analysis"; outdated = stored fingerprint ≠ `engineFingerprint(boss.id)`; a re-analysis from stored answers that yields fewer pulls or an earlier last pull end is thrown away and run again with downloads (spec 6.2–6.4).
- Analysis runner: `planFetch(boss)` → `fetchLog` → `analyzeLog(bundle, boss, client.report(code).ask, { engine, analyzedAt })`; one analysis per log at a time.
- `vite.config.ts`: a small plugin whose `configureServer` adds a middleware for paths starting with `/api`: read the body, load `/src/server/handle.ts` with `server.ssrLoadModule`, call `handle`, write status, JSON and `Cache-Control: no-store`.

**Tests** (fake `fetch`, temp folders; no network):
- report-code parsing; token reuse, expiry margin, new token on a changed client id; 401 retry once; 429 back-off sequence; concurrency never above 4.
- alias batching at 32; paging until no next page; 250-id chunks; filter text for each `EventFilter` field and for each stream of 3.4 (assert the structured request → the set of clauses, e.g. "plain hits" = wanted − R-only − with-health).
- `fetchLog` on canned answers: stream contents and order, fights sorted, `wipeCalledTime` passed through, healers per fight for both branches of 3.5, `phaseHealth` sample choice and the three widening rounds, events without `fight` dropped.
- `fetchStatus`: version triple, `live` at 45.0 min and on the Berlin-date edge, 9999 without a reference.
- store: expiry maths, pin keeps, PATCH marks opened, temp-file write, delete while analysing is not written back, stale answer files removed.
- `handle`: 400 bad code, 403 non-local PATCH, 404 unknown prefix, 405, 503 without keys, 502 on a thrown error, `ApiFailure` status passed through.

**Done when:** section 0.6 holds; `npm run dev` serves `/api/logs` (an empty list on a fresh data folder) and `/api/logs/<code>/status` for a real code; opening a real log works end to end once T2 has landed (until then the runner fails with the stub's message, as a 502).

---

## T2 — Engine core

**Owns:** `src/engine/**` (`encounter/`, `catalog/`, `core/`, `kit/`, `analyze.ts`, `fingerprint.ts`, tests).

**Read:** `docs/spec/encounter.md` (all), `docs/spec/ulatek-rest.md` section 2 (the four kit builders) and section 8 (worked examples), `docs/spec/wcl.md` sections 3.2–3.4 and 6.6, `docs/spec/rulings.md` (encounter section; wcl 3, 4, 5; ulatek-rest 4, 5, 6), `docs/architecture.md` 5.3, 5.4, 6. You may read `parity/baseline/raw/` to check ability ids for the catalog.

**Consumes:** `src/contracts/*`; `fixtures/bundle.ts` in tests.

**Produces** (all signatures already exist as stubs; keep them):

1. **Milestone 1, first:** `buildEncounter(bundle: LogBundle, boss: BossModule): Encounter` in `src/engine/encounter/index.ts`, implementing every member of `Encounter`, `Attempt`, `Roster` and `CooldownTracker` in `src/contracts/encounter.ts` as documented there: timeline merge order (spec 1.3, duplicates kept), presence, deaths (first per player and time), `deathsBefore` (strictly before), `isDeadAt` (signs of life), `isLethal`, `healthPct`, phases (`phases[0]` is always the boss's first phase at the pull start; unknown WCL ids dropped), `phaseAt`, `phaseStart`, `phaseWindow` (`[start, end)`, ulatek-rest 1.1), tanks (spec 4.8), `otherTank`, healers per pull, `moment`, `wipeCalledT` (rulings wcl 4: only inside the pull, null on kills), ability lookups, `schoolOf`, kits and `interruptOf`, and `attempt.cooldowns()` (spec 3.2).
2. **Milestone 2:** the kit in `src/engine/kit/index.ts` (types there are frozen):
   - `findAvoidableHits(encounter, config): AvoidableHit[]`, `avoidableHitsMechanic(id, config): MechanicModule<AvoidableHit[]>` (declares the `ability` / `abilityNamed` requests and `avoidable`)
   - `interruptsMechanic(id, config: InterruptConfig): MechanicModule<InterruptRecord[]>`
   - `addDamageRequests(config: AddConfig): EventRequest[]`, `findAdds(encounter, config): AddRecord[]`
   - `fetchPhaseDamage(encounter, ask, config): Promise<PhaseDamage[]>`, `phaseDamageMechanic(id, config): MechanicModule<PhaseDamageRecord[], PhaseDamage[]>`
3. **Milestone 3:** `src/engine/catalog` (id-keyed, one file per class; names with no id in the baseline are resolved from SimulationCraft data or left out and listed in a comment, rulings encounter 1), `trackablePersonalDefensiveIds(): number[]` (every id of the "kit" rows), `core/cooldowns`, `core/survival` → `SurvivalData`, `core/healing` → `HealingData` (tank-hit windows come from the mechanic named by `boss.tankHits`, through its `tankHits(attempt)`), and in `src/engine/analyze.ts`:
   - `planFetch(boss): FetchPlan` — `requests` = the mechanics' requests concatenated in mechanic order; `raidDamageIds` = `boss.unavoidableRaidDamage`; `catalog` from the class catalog; phases and ids from the boss.
   - `fetchExtras(encounter, ask): Promise<Record<string, unknown>>` — each mechanic's `fetchExtra`, keyed by mechanic id.
   - `analyze(encounter, extras, options): Report` — survival, healing, then each mechanic's `analyze(encounter, extras[id])` under `report.mechanics[id]`. Fills `roster` (spec 4.9), `tanks`, `healers` (5.1), `pulls` (`PullSummary`; `phases[].bossPct` from `bundle.phaseHealth`, first phase `null`; `tankIds`), `log`, `boss`, and `abilities`.
   - `analyzeLog(bundle, boss, ask, options): Promise<Report>` = the three steps in a row.
   - `report.abilities` must name every ability id a record refers to, when the log names it. Simplest: the name of every ability id that occurs in any event the analysis read (the bundle's streams and the events returned through `ask`), so no mechanic has to register ids.
4. `engineFingerprint(bossId): string` in `src/engine/fingerprint.ts`: a hash over the non-test `.ts` sources of `src/engine`, `src/wcl`, `src/bosses/<bossId>/engine` and `src/bosses/<bossId>/definition.ts`, in sorted path order, each as path + line break + text with CRLF → LF + line break. The engine may not import `node:*`; `import.meta.glob(..., { query: '?raw', import: 'default', eager: true })` works under both vitest and the Vite server and is not an import the architecture test counts. Any stable non-cryptographic hash written in plain TypeScript will do.

**Kit record shapes** (frozen in `src/engine/kit/index.ts`, repeated here for T4):

```ts
interface DamageByPlayer { player: number; damage: number }                    // highest first, ties by name
interface AvoidableHit extends Moment { player: number; abilityId: number; damage: number; lethal: boolean }
interface InterruptSide { key: string; instance: number | null; tank: number | null }
interface InterruptRecord extends Moment {
  kind: 'kick' | 'wentOff'; side: InterruptSide
  player: number | null; kickAbilityId: number | null; castAbilityId: number
  damage: number; ready: KickerRef[]; onCooldown: KickerRef[]                    // KickerRef = { player, spell }
}
interface AddRecord extends Moment {
  npcGameId: number; actorId: number; instance: number; wave: number; last: boolean
  aliveMs: number; firstMs: number; lastMs: number; players: DamageByPlayer[]
}
interface PhaseDamage { pull: number; players: DamageByPlayer[]; total: number }
interface PhaseDamageRecord extends Moment { players: DamageByPlayer[]; total: number }
```

**Tests** (hand-made bundles via `makeBundle`; a tiny test boss with one or two mechanics):
- timeline order at equal times (death first, hit before aura), duplicates kept; presence; death de-duplication; `deathsBefore` strictness; `isDeadAt` with a sign of life at +1000 and +1001 ms; lethal by overkill and by ±50 ms; `healthPct` rounding; phases with and without phase 1 listed; `phaseWindow` edges; tank ranking with ties and a per-pull swap; `wipeCalledT` inside, outside and on a kill.
- cooldown tracker: every step of spec 3.2, ready rules at the exact cooldown, normal vs demonic Healthstone, interrupt candidates skip the dead.
- survival: drop threshold, 4 s gap per player, potion window either side, death with an avoidable killing ability skipped, "used so far" counts.
- healing: begincast pairing (150–3500 ms), emergency skip rules (tank, more than 3 concurrent, 4 s gap set before the no-healer skip), covered-by-other, charge replay for ready buttons, tank-hit record from a supplied window.
- kit: the worked examples of ulatek-rest section 8 (add damage: absorbed, pet credit, support subtraction, waves, last N, phase filter, `deathsBefore`); interrupts: a kick, a cast that went off, the 2500 ms rule per side, ready vs on cooldown at the exact cooldown; avoidable hits by id and by name part, ticks left out; phase damage ordering and the absent NPC.
- `planFetch` on the test boss; `analyze` writes one key per mechanic and never merges; `abilities` covers a record's ability id; fingerprint changes when a source text changes (pass the texts in, test the pure part).

**Done when:** section 0.6 holds, and after T1 lands the golden counts in the table at the top of `docs/spec/encounter.md` are met for the three logs (checked by the main session in the parity pass).

---

## T3 — Ula'tek P1 slice: eggs, waves, soaks, tank duty

**Owns:** in `src/bosses/ulatek/engine/`: `p1.ts` (replace the stub), `eggCarriers.ts`, `waves.ts`, `soaks.ts`, `tankDuty.ts` and helpers you add with a `p1` or mechanic-name prefix; in `src/bosses/ulatek/screens/`: `p1.ts` (replace the stub; rename to `.tsx` if you like) and your panel files; `fixtures/mechanics/eggCarriers.ts`, `waves.ts`, `soaks.ts`, `tankDuty.ts`; tests next to the code.

**Read:** `docs/spec/ulatek-p1.md` (all except 5.7, which is T4's), `docs/spec/screens.md` sections 1, 3.1 (columns 4 and 5), 4 and 6, `docs/spec/rulings.md` (ulatek-p1 section; encounter 9; screens 2, 5, 10, 11, 13), `docs/ui.md`, `docs/architecture.md` 5.4.

**Consumes:** `Encounter`, `Attempt`, `Roster`, `CooldownTracker` (`src/contracts/encounter.ts`); `MechanicModule`, `TankHitWindow`, `PanelDef`, `PullColumn` (`src/contracts/boss.ts`); `definition.ts` constants; the app surface (0.5); `mechanicOf`; `src/ui`; `buildEncounter` and `fixtures/bundle.ts` in tests. You do not use `src/panels` (T4's).

**Produces:**

Engine, one file per mechanic, each exporting the module under the mechanic's id and its result type:

| File | Export | Result type (yours to shape; it must hold at least this) |
|---|---|---|
| `eggCarriers.ts` | `eggCarriers: MechanicModule<EggCarriersResult>` | egg fails (spec 3.4: moment, player, kind `wave`/`collision`/`bump`, damage, overkill, lethal, gap to removal, the two debuff flags, partners, collision gap, carrier standing), carrier records (3.7 and 3.8: moment, player, round, standing, status, reason, pickup/end/break `t`, duration, held before break, time after break, total shell damage, per-second damage, damage after break, was-dead flag), the log's regular carriers (ordered), break-cause counts |
| `waves.ts` | `waves: MechanicModule<WaveHit[]>` | spec section 4 |
| `soaks.ts` | `soaks: MechanicModule<SoaksResult>` | soak records of both kinds (spec 5.6), P1 groups (5.2), Shattering groups with confidence and rounds observed (5.4). **Not** the Warden groups of 5.7 |
| `tankDuty.ts` | `tankDuty: MechanicModule<TankFail[]>` with `tankHits(attempt): TankHitWindow[]` | the four kinds of spec 6.1–6.3 in the order of 6.6; `tankHits` = spec 6.5 (log times) |

- `p1.ts` exports `p1Mechanics = [eggCarriers, waves, soaks, tankDuty]` (this order; `registry.test.ts` checks it).
- Requests and `avoidable` declarations: spec 1.3. `eggCarriers` judges "other hit" on the whole attempt timeline, which holds every mechanic's damage (rulings ulatek-p1 1); do not filter it down.
- Kept old behaviour (rulings): duplicate Gore Rattle deaths are not removed; a carry matching no coil round keeps "pull ended first"; break-cause counts and the two debuff flags stay in the result.

Screens, in `screens/p1.ts`:
- `p1Panels: PanelDef[]` = Egg Fails (`PANEL_SLUG.eggFails`), Wave Fails (`waveFails`), Tank Fails (`tankFails`), Soaks (`soaks`), in this order.
- `intermissionPanels: PanelDef[]` = Shattering Soaks (`PANEL_SLUG.soaks`), with the groups note (screens 6.1; the note text persists through `useStoredSetting`).
- `p1PullColumns: PullColumn[]` = **Egg fails** (`format: 'count'`, `tone: 'warn'`, wave-kind egg fails of the pull in scope, `linkTo { category: 'mechanics', phase: PHASE.p1, panel: PANEL_SLUG.eggFails }`) and **Tank fails** (`tone: 'bad'`, the general set of screens 4.3 **after dropping records whose tank was already dead**, rulings screens 5; `linkTo … PANEL_SLUG.tankFails`). `value` returns the count; 0 is a number, not null.
- Panels take no props: `const { reports, allNights } = useReports()`, `const scope = useScope()`; filter with `recordsInScope(report, records, scope)`; build rows in exported pure selectors. Egg carry limits and the Shattering note are `useStoredSetting` keys of your own (`eggCarry.min`, `eggCarry.max`, `shattering.note`). Combat time for uptime stops at the called wipe when the switch is on (rulings screens 10). No P1 group override (rulings screens 11).
- Regular carriers across nights are matched by player name (rulings ulatek-p1 6).

Fixtures: one file per mechanic id under `fixtures/mechanics/`, default-exporting a small result typed with your result type, using the players and pulls of `fixtures/sampleReport.ts` (at least one record per kind, one record with `deathsBefore` above 3, one after pull 2's called wipe at `t` = 250 000).

**Tests:**
- Engine (hand-made bundles through `buildEncounter`): the scenarios of spec 3.9, 5.8, 6.2 and 6.3; every row of the break-cause table 3.2; cluster chaining at 250 ms; regular-carrier threshold; carry status table 3.7 including the two noted edges; per-second array indices; missed pickups with `deathsBefore` at F − 5000; soak clustering at 1200 ms and the two-player minimum; P1 group votes and ties; boss-tank exemption fallbacks; Shattering order search and confidence; Stone Venom bursts (3000 ms and 5000 ms rules, stack counting, the three excluded auras, lethal close); untanked casts (1000 ms grouping, nearest sign, signs after a tank death ignored, dead blamed tank dropped); `tankHits` windows.
- Selectors (plain data): collision incidents at 300 ms, tolerance maths (too long, early damage, late hit, unnecessary time and damage, uptime), soak rates including the 100 % edges, note parsing and name spellings (screens 6.1), re-judging with a note, the two pull columns under several scopes.
- One render test per panel with `renderToString` inside `PanelProviders` on `fixtureReport` (it renders, and the empty state shows for a scope with no records).

**Done when:** section 0.6 holds; the four panels and the Shattering panel render from the fixture; engine tests are green once T2's milestone 1 has landed.

---

## T4 — Ula'tek rest slice: heart, P2, P3, egg damage

**Owns:** in `src/bosses/ulatek/engine/`: `rest.ts` (replace the stub), `heart.ts`, `blightVein.ts`, `maliceInterrupts.ts`, `wardens.ts`, `wardenSides.ts`, `p2Avoidable.ts`, `p3Burn.ts`, `echoInterrupts.ts`, `p3Avoidable.ts`, `eggDamage.ts`; in `src/bosses/ulatek/screens/`: `rest.ts` (replace the stub; rename to `.tsx` if you like) and your panel files; `src/panels/**` (the generic kick, avoidable-hit and damage-ranking panels); `fixtures/mechanics/` for your nine mechanic ids; tests next to the code.

**Read:** `docs/spec/ulatek-rest.md` (all), `docs/spec/ulatek-p1.md` sections 2 and 5.7 (Warden groups: they belong to your `wardens` mechanic, rulings ulatek-p1 5), `docs/spec/screens.md` sections 1, 3.1 (column 6), 3.2, 3.3, 5, 7, 8, `docs/spec/compare.md` 2.7, `docs/spec/rulings.md` (ulatek-rest section; screens 7, 8, 9, 12; compare 1), `docs/ui.md`, `docs/architecture.md` 5.4.

**Consumes:** the contracts as T3; from the kit (`src/engine/kit`, see the shapes in T2's section): `avoidableHitsMechanic`, `findAvoidableHits`, `interruptsMechanic`, `InterruptConfig`, `InterruptSide`, `addDamageRequests`, `findAdds`, `fetchPhaseDamage`, `phaseDamageMechanic` and their record types (in screens and `src/panels` with `import type` only); `AskReport`, `TableRequest`, `WindowEventsRequest`, `EventFilter`; the app surface; `mechanicOf`; `src/ui`.

**Produces:**

Engine:

| File | Export | Notes |
|---|---|---|
| `heart.ts` | `heart: MechanicModule<HeartResult, HeartExtra>`, `findHeartWindows(events, fight)`, `heartCompareWindows` | windows (spec 3.1) with phase key at the window start (3.2), per-window tables and events through `fetchExtra` (`ask.tables`, `ask.events`; both page, rulings ulatek-rest 3), switches (3.4), debris and deaths (3.5), the window record (3.6). The Falling Debris hit list (3.7) stays in the result; no screen lists it (rulings screens 9) |
| `blightVein.ts` | `blightVein: MechanicModule<BlightOverlap[]>` | spec 4.3 |
| `wardenSides.ts` | `wardenSides(attempt, encounter)` | spec 4.1; used by `maliceInterrupts` and `wardens` |
| `maliceInterrupts.ts` | `maliceInterrupts` = `interruptsMechanic(MECHANIC.maliceInterrupts, …)` | spec 4.2; side `key` = `tank:<id>` or `instance:<n>` |
| `p2Avoidable.ts` | `p2Avoidable` = `avoidableHitsMechanic(MECHANIC.p2Avoidable, …)` | spec 4.4 |
| `wardens.ts` | `wardens: MechanicModule<WardensResult, PhaseDamage[]>` | per-pull record (spec 4.5: moment = P2 start, kills, kill sync, players, total) **and** the log's two Warden groups (ulatek-p1 5.7: per group its tank or none, and its members). Declares `damageToNpc` 264045 reached `p2` and `npcDeaths` "Doomscale Warden" |
| `p3Burn.ts` | `p3Burn` = `phaseDamageMechanic(MECHANIC.p3Burn, { npcGameId: NPC.ulatek, phase: PHASE.p3 })` | spec 5.1 |
| `echoInterrupts.ts` | `echoInterrupts` = `interruptsMechanic(…)` | spec 5.2; one side, `key: 'all'` |
| `p3Avoidable.ts` | `p3Avoidable` = `avoidableHitsMechanic(…)` | spec 5.3 |
| `eggDamage.ts` | `eggDamage: MechanicModule<EggRecord[]>`, `EggRecord = AddRecord & { phase: string }` | spec section 6 from `EGG_GROUPS`; requests from `addDamageRequests` |

- `rest.ts` exports `restMechanics` in the order heart, blightVein, maliceInterrupts, p2Avoidable, wardens, p3Burn, echoInterrupts, p3Avoidable, eggDamage (`registry.test.ts` checks it; the order of the damage-to-NPC streams depends on it) and `heartCompareWindows: BossModule['compareWindows']` = `{ label, filter: { abilityIds: [SPELL.venomousHeart, SPELL.rageOfTheShackled], types: ['applybuff', 'removebuff'] }, find: findHeartWindows }`. `find` returns windows in ms since the fight start and uses the same rule as the engine's windows.
- Kept old behaviour (rulings ulatek-rest 4–6): an egg's first and last hit times count non-player sources; P1 eggs first hit in the intermission are left out; Warden damage runs to the pull end; pets are ignored for Warden sides, kicks and heart switches.

Screens, in `screens/rest.ts`:
- `overviewPanels: PanelDef[]` = Egg Damage (`PANEL_SLUG.eggDamage`, `phaseFilter: true`; screens 3.2 with rulings screens 8: Intermission shows an empty state; P2 and P3 tiles are egg count, average time alive, total damage) and Heart (`PANEL_SLUG.heart`, `phaseFilter: true`; screens 3.3). `scope.phase` is the filter; apply it yourself.
- `p2Panels` = Blight Vein (`blightVein`), Malice Kicks (`malice`), Wardens (`wardens`), Avoidables (`avoidables`); `p3Panels` = Burn (`burn`), Echo Kicks (`echoes`), Avoidables (`avoidables`).
- `P2Summary`, `P3Summary`: the strips of screens 5.1 and 7.1 as components without props; the shell draws them once above the phase's panels (rulings screens 12), so panels do not repeat them.
- `restPullColumns: PullColumn[]` = **Heart dmg** (`format: 'damage'`): sum of the amplified heart damage of the pull's windows in scope, scope tested at the window start; `null` when no window passes (rulings ulatek-rest 1, screens 7).
- `src/panels`: `KickPanel` (screens 8.1; side label written here: the tank's name, else "Warden n", else the raid), `AvoidablePanel` (8.2, optional groups), `DamageRanking` (8.3), each with its pure selector. They take records and options as props and use the app surface for players, moment lines and links.
- P2 groups for the group tables come from your `wardens` result of the newest night that has them (screens 5.1).

Fixtures: one file per mechanic id (nine), small, typed, on the sample report's players and pulls 2 and 3 (which reach P2); include a heart window in P2 and one record after pull 2's called wipe.

**Tests:**
- Engine: heart windows (open/close, ignored second apply, 21 s fallback, Rage of the Shackled only when Venomous Heart gave none), switch rules (direct, AoE with the hit index and the name fallback, passives list, begincast within 4000 ms, raised to the window start, earliest wins), the worked "heart deaths" example, debris borders, record totals and ordering with a fake `AskReport`; blight overlaps (death exclusion, three breaks → two records); warden sides (scores, ties, tank naming) and Warden groups (votes, forced tanks); wardens record (kills, sync); burn example of section 8; egg phases and the left-out intermission Spawn; `findHeartWindows` on raw events.
- Selectors: every table and tile of screens 3.2, 3.3, 5, 7 and 8 on plain data; the Heart dmg column under scopes (limit, called wipe, none in scope → null).
- One render test per panel and per generic panel with `PanelProviders` on `fixtureReport`.

**Done when:** section 0.6 holds; all panels render from the fixture; engine tests are green once T2's milestones 1 and 2 have landed.

---

## T5 — App shell and generic Overview

**Owns:** `src/app/**` (including the five surface files, whose exported names and props stay as they are), `src/overview/**`, `src/main.tsx`, `index.html`.

**Read:** `docs/architecture.md` sections 4, 7, 8, `docs/spec/screens.md` sections 1, 2, 3.1, 3.4, 3.5 and 9, `docs/spec/wcl.md` sections 1.4, 5 and 6 (what the client does when opening, following and checking a log), `docs/spec/encounter.md` section 8, `docs/spec/rulings.md` (screens section), `docs/ui.md`.

**Consumes:** `src/contracts/api.ts` (every `/api/logs` call), `report.ts`, `scope.ts`, `boss.ts`; `bossScreens`, `screensOf(bossId)` from `src/bosses/screens.ts` (never `bosses/registry`); `compareViews` from `src/compare` (T6; empty until then: show an empty state); `fixtureReport` from `fixtures/index.ts`; `src/ui`.

**Produces:**
- **Route** (`src/app/route.ts`, pure): parse and format `#/`, `#/<log>/<boss>/overview/<panel>`, `#/<log>/<boss>/mechanics/<phase>/<panel>`, `#/<log>/<boss>/compare/<view>` with the query `pulls`, `deaths`, `wipe`, `phase` inside the hash (architecture 8.1). `<log>` is a code, `all`, or (dev only) `fixture`. Unknown parts fall back to the nearest valid place; each category remembers its last panel for the session; a log opens on `overview/pulls`.
- **Scope in the URL:** `Scope` ⇄ query (`pulls=3,7`; `deaths` absent = 3, `any`; `wipe=off`; `phase=<key>`), provided through `ScopeProvider`; open reports through `ReportsProvider` (`reports` newest log start first, `allNights`, `screens`).
- **API client** (`src/app/api.ts`): typed calls for `GET /api/logs`, the report (plain, `reanalyze=1`, `refresh=1`), status, `PATCH`, `DELETE`; errors surface the `ApiError` text.
- **Shell:** sidebar (brand, pulls block with chips, kill and best-wipe marks, shift-click runs, clear; max-deaths `Stepper` 0–10 with "any", rulings screens 3; "Stop at called wipe" `Switch`; logs list with archive line, pin, delete confirm; footer), top bar rows 1–3 (state pills, check-for-new-pulls, category switch, panel row, Overview phase filter only for panels with `phaseFilter`, Mechanics phase switch with dimmed unreached phases, the phase's `Summary` drawn once above its panels), home screen, connect dialog, live strip with "Follow latest pull", open / check / follow / re-analysis flows and the 30 s polling (screens 2.3, 2.4; wcl 5.3, 5.4, 6.3, 6.4), "All raid nights" (all reports loaded on demand), loading and failure states, the collapse below 1100 px. Compare hides the pulls block, max deaths and the called-wipe switch.
- **Overview panels** in `src/overview`: `Pulls` (generic columns Night, Pull with kill and called-wipe markers and link, Boss %, Duration, then `screens.overview.pullColumns` rendered by `format` and `tone` with their `linkTo` as a link to that panel with `pulls=<n>` and, in All raid nights, that log; then one column per phase after the first that any shown row reached, from `PullSummary.phases[].bossPct`), `Defensives` (screens 3.4) and `Healers` (3.5; the tank-hit view only when `screens.survival.tankHitLabel` is set; the two limits persist through `useStoredSetting`). Overview order: Pulls, the boss's `overview.panels`, Defensives, Healers.
- **Dev fixture log:** with `import.meta.env.DEV`, the log code `fixture` shows `fixtureReport` without the server, so slice builders can look at their panels at `#/fixture/ulatek/...`.
- The surface files: keep them working; add tests for `links.ts`; extend `pieces.tsx` in look only.
- `src/main.tsx` renders the shell (the UI showcase moves to a dev-only route or is dropped). Window title per screens 2.7.

**Tests** (pure functions; hand-made inputs):
- route parse ⇄ format round trips, fallbacks, scope ⇄ query defaults; pull-chip toggling and shift-range; best wipe (lowest boss %, tie → earlier pull, rulings screens 4); stepper edges (10 → any → 10).
- archive line text (kept, within a day, in N days), time-since text, home best result.
- open flow decisions as a pure state function: stored and up to date, stored and outdated, not stored, status with 0 pulls, check failed with and without a stored copy, deleted in this session; live tick: same version, new version, not live → stop.
- Pulls rows and phase columns from the fixture under several scopes; Defensives tallies, tiles and sort; Healers emergencies (instant-death filter, excused, missed, too short, missed while ready, averages and medians) and tank hits; every link builder of screens 1.5 including clamping.

**Done when:** section 0.6 holds; `npm run dev` shows home, and `#/fixture/ulatek/overview/pulls` shows the fixture with working chips, death limit, called-wipe switch, phase filter and the three generic panels; with T1's server running a real log can be connected, opened, pinned, deleted and followed.

---

## T6 — Compare

**Owns:** `tools/simc/**`, `src/compare/**` (`index.ts` replaces the stub; `logic/` and `rules/` are pure, everything else is UI), `src/server/compare/**` (`routes.ts` replaces the stub), the `update-rules` script line in `package.json`.

**Read:** `docs/spec/compare.md` (all), `docs/spec/rulings.md` (compare section), `docs/spec/wcl.md` section 7 and 1.4, `docs/spec/encounter.md` 2.1 (what "kit" defensives are), `docs/ui.md`, `docs/architecture.md` 5.5, 10.3; `src/contracts/api.ts`, `src/server/module.ts`.

**Consumes:**
- `RouteModule`, `ApiRequest`, `ApiResponse`, `ServerContext`, `ApiFailure` from `src/server/module.ts`. `context.wcl()` gives a `WclTransport`: `graphql<T>(query)` sends your own GraphQL text with the shared token, the 401 retry and the rate limiting, and never touches the log answer store. `context.dataDir` is where `compare/` (your cache folder) goes; `context.now()`.
- `bossById(id)` from `src/bosses/registry.ts` for `encounterId` and `compareWindows` (`{ label, filter, find(events, fight) }`): the windows route fetches each fight's events that pass `filter` (paged, rulings compare 5) and calls `find`. Compare has no Ula'tek import.
- `trackablePersonalDefensiveIds()` from `src/engine/catalog` (server side only) → `CastLog.personalDefensiveIds` (rulings compare 2).
- In the UI: `useReports()` for the open reports (log code, pulls, `survival`, roster, `log.lastPullEndedAt`), `src/ui`, `useStoredSetting` or your own storage for pinned and hidden auras.

**Produces:**
- `compareRoutes: RouteModule` (`prefix: '/api/compare'`) answering the seven actions of `CompareQueries` / `CompareResponses` in `src/contracts/api.ts`: `roster`, `toplist`, `similar`, `castlog`, `windows`, `deaths`, `bestpull`; validation and status codes as spec 2.3; the gzip cache of spec 2.4 under `data/compare/` with its `start` pruning; the re-check rule 2.5; cast-log reduction 2.6; raid deaths and best pull 2.8 (paged, rulings compare 5); roster and top list 2.9; similar players 2.10; Raidbots talent data 2.2.
  - `windows` differs from the spec in one point (architecture section 13): it takes `boss` and a list of `fights` and answers `CompareWindows` (`label` plus windows per fight). The UI asks it for my own log too, so nothing reads heart windows out of the report.
- `src/compare/logic/**`: talents (section 4), similarity (5), cast and buff analysis (7), SimulationCraft judging (8), survival comparison (10) — pure functions on `CastLog`, `RosterPlayer`, `SpecTopList`, `Report`.
- `src/compare/rules/**`: the generated rule data and its loader. `tools/simc` + `npm run update-rules` (section 9), pinned to a SimulationCraft commit that is written into the generated files (rulings compare 4; tell the main session the commit for `NOTICE.md`). No extra output for a defensive cross-check (rulings compare 3).
- `src/compare/index.ts`: `compareViews: CompareView[]` = `talents`, `similar`, `casts` (slugs), each a component without props, sharing the picker card (section 11). The picker state lives in a module-level store of yours so it survives visits to other categories.
- Fixes from the rulings: merge casts and damage by ability id when the log has no name (6); proper ordinals (7); stats for a chosen top player outside the 15 suggestions (8).

**Tests:** parameter validation per action; cache (age, refresh, join a running load, bad key, failed fetch writes nothing); the re-check rule; cast-log reduction from canned events (each row of the table in 2.6, aura order, alive until); best-pull tie-breaks; similarity parts and weights; talent rows, differences and node verdicts; alignment, weights, uptimes and verdict levels on small hand-made cast logs; expression parsing and cast evaluation for the rule language; the generator on a small SimulationCraft sample; ordinals; the survival comparison counts.

**Done when:** section 0.6 holds; with T1's server running, the three views work for a real log against the top list and against a raid member; `npm run update-rules` regenerates the rule files.

---

## T7 — README, NOTICE, credits (main session, last)

**Owns:** `README.md`, `NOTICE.md`.

**Read:** `docs/architecture.md` sections 2, 3 and 12; T6's report (SimulationCraft commit).

**Produces:** set-up (`.env` keys, `start.cmd`, port 5190), what the app does, the credit to `danielscheffler80-arch` with the link, license; `NOTICE.md` with SimulationCraft (commit, game version), Raidbots talent data, Wowhead icons and tooltips, the font.

**Done when:** the final scan of architecture 3.4 is clean (`obsidian`, `egg_fails`, `deaths_before`, no `STUB(`), and `npx tsc --noEmit -p .`, `npx vitest run`, `npm run build` pass.
