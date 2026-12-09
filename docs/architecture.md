# Dummy Detector rewrite — architecture

Status: approved design (answers in section 12), written 2026-12-09 against `D:\eggdashboard` at commit `b9d6de8`.
The current app is the behavioural spec. Nothing in the new repository is copied from it.

---

## 1. Decisions at a glance

| Topic | Decision |
|---|---|
| Repository | `D:\dummy-detector`, fresh `git init`, one initial commit, GPL-3.0-or-later |
| Stack | Keep React 19, Vite 6, Tailwind 4, vitest 3, TypeScript, lucide-react. No new runtime dependencies |
| Host | Still the Vite dev server, on port **5190** (old app stays on 5180 so both run side by side). The plugin is a 30-line adapter; all server logic is plain functions under `src/server/`. For hosting, `src/server/serve.ts` is a second small adapter (built files, `/api`, one shared site password), bundled by `npm run build:server` and shipped as a Docker image behind Caddy; see `docs/hosting.md` |
| Layout | One package at the repo root (no `web/` nesting). `contracts → engine → bosses/<boss> → server / app` |
| Boss plug-in | One folder per boss holding both halves (`engine/` and `screens/`), registered in one list. Mechanics own their result type and their panel |
| Report JSON | New schema (`schema: 1`), camelCase, roster-normalised, links computed in the UI. Old archive JSON is **not** readable |
| Old data | Not converted. The two archived logs are downloaded again by the new engine. Compare cache is not carried over |
| Clean-room method | Old code → prose behaviour specs → new code. Builders of the high-risk areas work from the spec and golden numbers, not from the old source |
| Navigation | Three top-level categories: **Overview**, **Mechanics**, **Compare**. Left-aligned two-row top bar. Pull selection is a set of pull numbers, kept in the URL |
| Search | Removed |
| Max-deaths filter | Kept, one global value (default **3**), in the sidebar |
| Called wipe | New: "Stop at called wipe" switch (default on). Records after the pull's called-wipe time (WCL `wipeCalledTime`) are left out |
| Parity | Old engine output for three logs is frozen as baseline; a comparison tool outside the committed tree maps new reports to the old shape and diffs them |

---

## 2. Why the rewrite, and where the care goes

The app was forked from unlicensed code by `danielscheffler80-arch` (30 commits, all dated 2026-11-24, last `d3922fc`). Without a license nothing of theirs may be redistributed. Ideas, game mechanics, thresholds as facts, and Warcraft Logs query semantics are free to reuse; their wording, structure, names, layout and styling are not.

### 2.1 Areas closest to the original

Share of lines still attributed to the original author by `git blame -w -M -C`, and what that means for the rewrite. "Derived" areas have a low blame share only because the original was split up and renamed.

| Area (current files) | Original lines | Risk | Treatment in the rewrite |
|---|---|---|---|
| `src/bosses/ulatek/EggFailsTab.tsx` | 832 / 1083 | Highest | New panel design from the spec; new texts; new component breakdown |
| `src/components/HealersTab.tsx` | 630 / 801 | Highest | Same |
| `analysis/spells.ts` (defensive, healer, kick, potion catalogs) | 435 / 468 | Highest | New ID-keyed catalog files per class, cross-checked against the SimulationCraft dump; no name-keyed sets, no copied list order |
| `src/types.ts` (report schema) | 426 / 502 | Highest | New data model (section 6). No snake_case field survives |
| `HeartPhaseTab`, `TankFailsTab`, `WaveFailsTab`, `DefensivesTab`, `PullsTab` | 60–80 % | High | New panels from the spec |
| `components/ui.tsx`, `index.css` (the "Obsidian" look), `Sidebar`, `PhaseNavBar`, `ImportModal`, `App.tsx` | 40–85 % | High | New design tokens, new primitives, new shell. No `obsidian-*` class, no reused colour values as a set |
| `analysis/wcl.ts`, `lib/liveClient.ts`, `analysis/report.ts` (live status) | 40–85 % | High | New client with a different shape (section 5.2); live rule re-derived from the spec |
| `lib/stats.ts` | 70 / 132 | Medium | Replaced by `scope` + small format helpers |
| Engine: `defensives.ts`, `healers.ts`, `cooldowns.ts`, `bosses/ulatek/{eggs,soaks,tanks,heart,wardens,phase3}.ts`, `raid.ts`, `download.ts` | 0–15 % by blame, but **derived** from the original `web/functions/_shared/analyzer.ts` | High | Spec first, then new code on a new encounter model. The algorithm (what counts as a fail) is kept; the code path is not |
| All user-visible English text | Translation of the original German | Medium | Written fresh; do not paste labels, subtitles or help texts |
| Tests | Mixed | Medium | New tests from the specs. Scenarios may be re-expressed; test code is not copied |

Areas with **no** original ancestry (created after the fork, zero original lines): `src/lib/compare/**`, `src/components/compare/**`, `local/**`, `tools/**`, `analysis/mechanics/addDamage.ts`, `src/data/rules/*.json`. These are the user's own work. The default in this design is still to rewrite them, because they lean on the old schema and UI kit; see open question 1 for the cheaper option.

### 2.2 Clean-room procedure

1. **Spec pass.** Spec writers read the old code and write `docs/spec/<area>.md` in the new repo: rules in prose and tables (what triggers a record, time windows, thresholds, exclusions, edge cases, how numbers on screen are derived). No code blocks from the old source, no old identifiers, no old UI text.
2. **Build pass.** Builders get the contracts (section 5), the spec, a fixture report, and golden numbers. For the Highest/High rows above they do not open the old source files. Questions go back to the spec writer, who answers in prose and updates the spec.
3. **Parity pass.** Differences are resolved by fixing the spec or the new code, never by lifting old code.

The specs are committed: they document behaviour and make the next boss easier.

---

## 3. Repository, data and secrets

- Location and name: `D:\dummy-detector`. Package name `dummy-detector`. Window title "Dummy Detector – Ula'tek Edition" (the boss name comes from the plug-in).
- License: `LICENSE` holds GPL-3.0. `README.md` has a "Credits" section: the idea and the first set of Ula'tek checks were inspired by a dashboard by GitHub user `danielscheffler80-arch`; this project is an independent rewrite. `NOTICE.md` lists third-party data: SimulationCraft (GPL-3.0, branch and game version of the generated rule files), Raidbots talent data (fetched at run time, not shipped), Wowhead icons and tooltips (loaded at run time), Inter font (loaded from Google Fonts, or dropped for a system font stack).
- `.env`: copied by the main session with `Copy-Item D:\eggdashboard\.env D:\dummy-detector\.env`. Never read into a terminal, never committed. `.gitignore` lists `.env*`, `data/`, `parity/`, `node_modules/`, `dist/`.
- Data folder: `D:\dummy-detector\data\` (ignored).
  - `data/logs/<code>/meta.json` — pinned flag, last opened, engine fingerprint, summary for the home screen.
  - `data/logs/<code>/report.json` — the analysed report.
  - `data/logs/<code>/wcl/` — gzipped Warcraft Logs answers plus `index.json` (request key → file, with the request in readable form).
  - `data/compare/` — rankings, cast logs.
- Old archive: **not copied.** Both logs have `keep: false` and no label, so there is nothing to migrate but the two codes. After the engine works, open `HTdZgcaDzBPXJjGM` and `4fKpdtPgmQBLy8zA` in the new app; it downloads and analyses them. Reason: old report JSON has the old schema, and the old raw answers are stored under a hash of the old query text, which the new client does not reproduce.
- `D:\eggdashboard` stays untouched until parity passes; afterwards the user decides whether to delete it.

---

## 4. Stack

Keep everything. Reasons:

- The stack carries no license problem; the problem is the code written in it.
- The app is local-only, one user, one process. Vite as the host gives TypeScript on the server side, hot reload and static serving for free. A separate Node server would add a second process and a build step for no gain.
- No router, state or chart library: the route is five path parts and a query; charts are bars and strips drawn with divs/SVG.

Changes inside the same stack:

- Root-level package; `start.cmd` runs `npm run dev -- --open`.
- Server logic does not import Vite. `src/server/handle.ts` exports `handle(request): Promise<{status, body}>`; `vite.config.ts` only adapts Node requests to it and loads it with `ssrLoadModule` so that edits apply without a restart.
- Filters and the open report reach panels through React context (`useScope()`, `useReports()`), not through a props bag passed to every tab.
- One `architecture.test.ts` enforces import directions (section 5.1).

---

## 5. Module architecture

### 5.1 Layout and import rules

```
D:\dummy-detector
├─ LICENSE  README.md  NOTICE.md  start.cmd  package.json  vite.config.ts
├─ docs/spec/                 behaviour specs (section 2.2)
├─ tools/simc/                rule generator (SimulationCraft → src/compare/rules/data)
└─ src/
   ├─ contracts/              types only; everything may import it
   │    report.ts  boss.ts  api.ts  wcl.ts  scope.ts
   ├─ wcl/                    Warcraft Logs client + log fetcher (runs in Node, uses fetch only)
   ├─ engine/                 pure TypeScript: no node:*, no react, no fetch
   │    encounter/            Encounter, Attempt, death and presence tracking, tank detection
   │    catalog/              class spell data: defensives, healer buttons, interrupts, consumables
   │    core/                 survival (defensive checks), healing (healer reactions), cooldown tracking
   │    kit/                  mechanic builders: avoidable hits, interrupts, add damage, phase damage
   │    analyze.ts            Encounter + boss → Report
   ├─ bosses/
   │    registry.ts           the list of bosses (engine half) — imported by server and app
   │    screens.ts            the list of boss screens (UI half) — imported by app only
   │    ulatek/
   │       definition.ts      ids, phases, spell and NPC numbers
   │       engine/            one file per mechanic
   │       screens/           one file per panel + layout.tsx
   ├─ server/                 Node only: log store, analysis runner, live status, compare data, handle.ts
   ├─ ui/                     design tokens and primitives (no knowledge of reports)
   ├─ app/                    shell: route, scope state, sidebar, top bar, home, connect dialog
   ├─ overview/               boss-independent panels: pull table, defensives, healers
   ├─ panels/                 reusable mechanic panels matching engine/kit builders
   └─ compare/                Compare: pure logic, rules, panels
```

Allowed imports (checked by test):

- `engine` → `contracts` only.
- `wcl` → `contracts`.
- `bosses/*/engine` → `engine`, `contracts`. `bosses/*/screens` → `ui`, `panels`, `app` hooks, `contracts`, own `definition.ts`.
- `server` → `wcl`, `engine`, `bosses/registry`, `compare` pure logic, `contracts`.
- `app`, `overview`, `panels`, `compare` panels → `ui`, `contracts`; never `server`, `wcl` or `engine` internals. Pure selector functions that turn a report into table rows live next to their panel and are unit-tested without React.

### 5.2 Warcraft Logs layer (`src/wcl`)

- `createWclClient({ credentials, store })` returns `{ report(code).fields(...), report(code).events(request) }`. It builds GraphQL text from structured requests; the cache key is a hash of the structured request, not of the query text.
- `fetchLog(client, code, boss)` returns a `LogBundle`: fights, actors, ability names and schools, and **named event streams** (`deaths`, `lowHealthHits`, `bossRequested`, `defensiveAuras`, `consumableCasts`, `interruptCasts`, `healerCasts`, `damageToNpc:<id>`, `bossHealthAtPhaseChange`). The engine reads streams by name; it never sees GraphQL.
- The set of streams comes from the union of what the core modules and the boss's mechanics declare (section 5.4). The fetcher plans the fewest queries: it merges filters, splits long ability lists, pages until done.
- WCL semantics kept from the current app (these are facts about the API, see spec `wcl.md`): Mythic only (difficulty 5), filter by encounter id, events with resources only for the streams that need health, field aliases to batch many small questions into one request, 401 → new token once.
- New stream for the pull table: **boss health at each phase change.** For every pull and every phase transition, ask for damage events on the boss NPC with resources in the few seconds before the transition and take the last health sample. All windows of a log go into aliased `events(...)` fields of a handful of requests.

### 5.3 Engine (`src/engine`)

- `Encounter` (one log, one boss) holds `Attempt`s (pulls). An attempt answers: who was present, who was alive at a time, deaths before a time, the phase at a time, the two tanks, the other tank. This replaces the current `Raid`/`Pull` pair with a different split: time and life questions sit on the attempt, name/class/pet-owner questions on a `Roster` object, link building is gone from the engine altogether.
- Records produced by the engine carry `{ pull, t, deathsBefore }` (`t` = ms since pull start) and player **ids**. No formatted time strings, no URLs, no repeated name/class.
- `core/survival` — low-health drops (< 35 %) on unavoidable raid damage and deaths, with which defensive, potion or Healthstone was active, used or ready.
- `core/healing` — single-target emergencies and healer reactions; tank-hit reactions (the boss says which hits).
- `core/cooldowns` — which defensive and interrupt buttons each player has (seen in the log or class baseline) and whether one was ready at a time.
- `kit/` — builders a boss configures in a few lines: `avoidableHits`, `interrupts`, `addDamage`, `phaseDamage`.
- `analyze(encounter, boss, extras)` runs core modules and the boss's mechanics and assembles the report. Each mechanic writes to its own key; there is no merging of several mechanics into shared lists.
- Engine fingerprint: hash of the source of `engine/`, `wcl/`, `bosses/<boss>/engine` and `definition.ts`. A stored report with another fingerprint is analysed again from the stored answers, in the background, as today.

### 5.4 Boss plug-in contract

Engine half (`src/contracts/boss.ts`):

```ts
export interface PhaseDef { key: string; wclId: number; label: string; short: string }

export type EventRequest =
  | { stream: 'ability'; ids: number[]; withTargetHealth?: boolean }
  | { stream: 'abilityNamed'; contains: string[] }          // for abilities WCL only names
  | { stream: 'meleeFrom'; npcNames: string[] }
  | { stream: 'npcDeaths'; npcNames: string[] }
  | { stream: 'damageToNpc'; npcGameId: number; reachedPhase: string }

export interface MechanicModule<Result = unknown, Extra = undefined> {
  id: string                                   // key under report.mechanics
  requests?: EventRequest[]
  avoidable?: { ids?: number[]; nameContains?: string[] }   // no defensive expected against these
  fetchExtra?(encounter: Encounter, ask: AskReport): Promise<Extra>   // damage tables etc.
  analyze(encounter: Encounter, extra: Extra): Result
}

export interface BossModule {
  id: string; name: string; encounterId: number
  phases: PhaseDef[]
  bossNpcGameIds: number[]                     // whose health is "boss %" at a phase change
  tankSignals: { meleeFrom: string[]; tankOnlyAbilities: number[] }
  unavoidableRaidDamage: number[]              // judged by core/survival
  tankHits: MechanicId | null                  // which mechanic supplies tank hits to core/healing
  mechanics: MechanicModule<any, any>[]
}
```

UI half (`src/contracts/boss.ts`, React types only):

```ts
export interface PanelDef { slug: string; label: string; Panel: ComponentType; phaseFilter?: boolean }

export interface PullColumn {
  id: string; label: string
  value(report: Report, pull: PullSummary, scope: Scope): number | string | null
  linkTo?: { category: 'mechanics'; phase: string; panel: string }   // click → that panel, that pull selected
}

export interface BossScreens {
  bossId: string
  overview: { pullColumns: PullColumn[]; panels: PanelDef[] }   // added after the generic Pulls panel
  survival: { raidDamageLabel: string; tankHitLabel: string }   // texts for the generic panels
  mechanics: { phase: string; panels: PanelDef[] }[]            // one entry per phase, in order
  compareWindows?: { label: string; of(report: Report, fightId: number): { start: number; end: number }[] }
}
```

Each mechanic file exports its result type; its panel imports that type and reads `report.mechanics[id]` through a typed accessor `mechanicOf(report, eggs)`. Adding a mechanic = one engine file, one panel file, two list entries. Adding a boss = one folder and two registry lines; nothing in `engine/`, `app/`, `overview/` or `server/` changes. A registry test checks that both halves list the same bosses, that panel slugs are unique per phase, and that every `linkTo` points at an existing panel.

Ula'tek's mechanics (ids): `eggCarriers`, `waves`, `soaks`, `tankDuty`, `heart`, `blightVein`, `maliceInterrupts`, `p2Avoidable`, `wardens`, `p3Burn`, `echoInterrupts`, `p3Avoidable`, `eggDamage`.

### 5.5 Local server (`src/server`)

| Request | Does |
|---|---|
| `GET /api/logs` | Summaries of stored logs (code, title, date, pulls, best pull, pinned, expires, stale). Deletes expired logs |
| `GET /api/logs/<code>` | The report. Analyses on first open; `?reanalyze=1` uses stored answers; `?refresh=1` asks Warcraft Logs again |
| `GET /api/logs/<code>/status` | Cheap live check: pull count, last pull, live or ended |
| `PATCH /api/logs/<code>` | `{ pinned }` |
| `DELETE /api/logs/<code>` | Removes report and answers |
| `GET /api/compare/...` | Pull roster with gear and talents, spec top list, similar players, cast log of a player in a pull |

Kept behaviour: logs expire 30 days after last opened unless pinned; writes go through a temp file; local hosts only for changing requests; keys are read from `.env` per request and never sent to the browser; an analysis that was deleted meanwhile is not written back.

Change: the list no longer returns every full report. The app loads reports on demand and all of them for "All raid nights".

---

## 6. Data model

```ts
export interface Report {
  schema: 1
  engine: string                       // fingerprint
  log: { code: string; title: string; startedAt: number; lastPullEndedAt: number; analyzedAt: string }
  boss: { id: string; encounterId: number; difficulty: 5 }
  roster: Player[]                     // { id, name, class, role: 'tank'|'healer'|'dps', healerSpec?, pulls }
  pulls: PullSummary[]
  survival: SurvivalData               // low-health checks, consumable use per pull and player
  healing: HealingData                 // emergencies, tank-hit reactions
  mechanics: Record<string, unknown>   // one key per MechanicModule.id
}

export interface PullSummary {
  n: number; fightId: number; kill: boolean
  bossPct: number                      // at the end
  startMs: number; endMs: number       // log time
  deaths: number
  wipeCalledT: number | null           // ms since pull start when the wipe was called (WCL wipeCalledTime), else null
  playerIds: number[]
  phases: { key: string; startMs: number; bossPct: number | null }[]   // boss health when the phase began
}

/** Every record that happened at a moment */
export interface Moment { pull: number; t: number; deathsBefore: number }
```

Rules:

- Player references are ids; names and classes come from `roster`.
- Links to Warcraft Logs (events around a moment, replay position, damage done in a window) are built in the UI by `src/app/links.ts` from `log.code`, `fightId`, `t` and a player id.
- Times are numbers; formatting is a UI concern.
- Mechanic results are shaped by their module, not by a shared catch-all event type. Kit builders return their own generic result types (`AvoidableHit[]`, `InterruptRecord[]`, `AddRecord[]`).
- User-adjustable thresholds (egg carry tolerance, healer survival limits) stay UI-side: the report stores raw durations, the panel applies the threshold.

Old archives: not readable, by decision. Every log is re-analysed from Warcraft Logs by the new engine. `schema` and `engine` make later changes cheap: other fingerprint → re-analyse from stored answers; other schema → same.

---

## 7. Feature inventory

| Feature today | Decision | Notes |
|---|---|---|
| Home screen: logs by date, best pull, live badge, keep/delete, connect | Keep | New layout and texts |
| Connect a log (link or code) | Keep | |
| Live log: 30 s status polling, auto re-analysis on a new pull, "ended > 45 min" state, close live | Keep | "Current pull" becomes "Follow latest pull" (section 8.3) |
| Check for new pulls on an archived log | Keep | Button in the top bar |
| Archive: 30-day expiry, keep (pin), delete, outdated → background re-analysis | Keep | "keep" is called "pinned" |
| All raid nights | Keep | Pull chips hidden; pull table gets a Night column |
| Deep links (`#/log/boss/section/tab`, old `?live=CODE`) | Redesign | New route shape (section 8.1). Old links are not supported; `?live=` is dropped |
| Sidebar search, Ctrl+K | **Drop** | Required change 2 |
| Pull range "from–to" | **Drop** → pull chips | Required change 1 |
| Max-deaths stepper (per tab memory) | Redesign | One global value, default 3, "any" allowed |
| Called wipe | **New** | Sidebar switch under max deaths, default on; uses `PullSummary.wipeCalledT` |
| General section | **Drop** | Required change 3 |
| Pull overview | Redesign → Overview / Pulls | Required change 4 |
| Def CD / Pot / HS (General and in each phase) | Redesign → Overview / Defensives | All phases by default, phase filter in the panel |
| Healers: emergencies, tank-hit reactions, survival limits (General and each phase) | Redesign → Overview / Healers | Same |
| Egg Damage (three tabs, one per phase) | Redesign → Overview / Egg Damage | One panel, phase switch All / P1 / P2 / P3; "last 3 per wave" view stays for P1 |
| Heart phase (under Phase 1) | Redesign → Overview / Heart | Shows every heart window whatever the phase (the kill log has windows in P2 too), with a phase column and filter; falling debris hits stay here |
| P1: Egg Fails (fails, collisions, carriers and carry time, tolerance) | Keep | Mechanics / P1. Accepts a pull from the pull table |
| P1: Wave Fails | Keep | |
| P1: Tank Fails (aggro, Stone Venom, Unchecked Rage, Rattler Slam) | Keep | |
| P1: Soaks (two alternating groups, tank exemption, group override) | Keep | |
| P2: Blight Vein overlaps, Malice kicks, Warden DPS and kill sync, P2 avoidables | Keep | |
| Intermission: Shattering soaks (three groups, confidence, note override) | Keep | |
| P3: Burn, Vicious Echoes kicks, P3 avoidables | Keep | |
| Compare / Talents (vs top list or raid member) | Keep | |
| Compare / Similar player (gear and stats, peer picker, raid member) | Keep | |
| Compare / Casts & buffs: SimulationCraft judging, ability drill-down, cast strips, stack bars, heart windows, survival of two raid members, healer view | Keep | Heart windows come from `BossScreens.compareWindows`, so Compare has no Ula'tek import |
| `npm run update-rules` (SimulationCraft → rule files) | Keep | `tools/simc`, also emits data for the defensive catalog cross-check |
| Mobile drawer for the sidebar | Drop | Local desktop tool; the sidebar collapses to icons below 1100 px instead |
| Python CLI, Cloudflare functions, GitHub Pages | Already gone | Not rebuilt |

---

## 8. Navigation and screens

### 8.1 Routes

```
#/                                              home
#/<log>/<boss>/overview/<panel>                 pulls | egg-damage | heart | defensives | healers
#/<log>/<boss>/mechanics/<phase>/<panel>        p1/egg-fails, p2/malice, intermission/soaks, p3/burn …
#/<log>/<boss>/compare/<view>                   talents | similar | casts
        ?pulls=3,7,12   &deaths=3   &wipe=off   &phase=p2
```

- `<log>` is a report code or `all`.
- The query sits inside the hash. `pulls` absent = all pulls. `deaths` absent = 3, `deaths=any` = no limit. `wipe` absent = stop at the called wipe, `wipe=off` = keep records after it. `phase` is the Overview phase filter (absent = all phases).
- A log opens on `overview/pulls`.
- Unknown trailing parts fall back to the nearest valid place. Each category remembers its last panel for the session.
- Because the scope is in the URL, "egg fails of pull 7" is just a link: `#/<log>/ulatek/mechanics/p1/egg-fails?pulls=7`.

### 8.2 Screen

```
┌──────────────────────┬─────────────────────────────────────────────────────────────────────┐
│ (o) Dummy Detector   │ Ula'tek Mythic / Tuesday raid   33 pulls   [check for new pulls]     │
│     Ula'tek Edition  │ [ Overview ][ Mechanics ][ Compare ]                                 │
│                      │ Pulls   Egg Damage   Heart   Defensives   Healers      Phase: All ▾  │
│ PULLS                ├─────────────────────────────────────────────────────────────────────┤
│ All 33 pulls     [v] │                                                                     │
│ ┌──────────────────┐ │  Pull  Boss %  Duration  Egg fails  Tank fails  Heart dmg  → P2  …  │
│ │ 1  2  3  4  5  6 │ │   1    94.2    01:12        2          0          –         –       │
│ │ 7  8  9 10 11 12 │ │   2    71.5    03:40        1          1        412 M      70.0     │
│ │ … 33             │ │   7    69.1    04:26       [3]         0        398 M      70.0     │
│ │ [clear]          │ │   …                                                                 │
│ └──────────────────┘ │                                                                     │
│ Max deaths  [-] 3 [+]│
│ [x] Stop at called wipe│                                                                     │
│                      │                                                                     │
│ LOGS                 │                                                                     │
│ [+ Connect a log]    │                                                                     │
│ ● LIVE  Tuesday raid │                                                                     │
│ All raid nights  74  │                                                                     │
│ Tue 8 Dec   33  [pin]│                                                                     │
│ Sun 6 Dec   41  [pin]│                                                                     │
└──────────────────────┴─────────────────────────────────────────────────────────────────────┘
```

Top bar, everything left-aligned:

- Row 1: boss and log name, pull count, state pills (live, checking, updating analysis, "3 of 33 pulls" when a selection is active), check-again button.
- Row 2: category switch `Overview | Mechanics | Compare`.
- Row 3: panels of the category.
  - Overview: `Pulls · Egg Damage · Heart · Defensives · Healers`, then a phase filter (`All · P1 · P2 · Intermission · P3`) shown only for panels with `phaseFilter` (all but Pulls).
  - Mechanics: phase switch `P1 · P2 · Intermission · P3` first, then that phase's panels. Phases no selected pull reached are dimmed, still clickable.
  - Compare: `Talents · Similar player · Casts & buffs`.

Mechanics panels after the move:

| Phase | Panels |
|---|---|
| P1 | Egg Fails · Wave Fails · Tank Fails · Soaks |
| P2 | Blight Vein · Malice Kicks · Wardens · Avoidables |
| Intermission | Shattering Soaks |
| P3 | Burn · Echo Kicks · Avoidables |

### 8.3 Sidebar pull selection

- Closed state shows one line: "All 33 pulls" or "3 of 33 pulls". Clicking it folds out a grid of small chips, one per pull, all off by default. Kill pulls and the best wipe are marked.
- Toggling a chip adds or removes that pull. No chip on = every pull is shown. A "clear" link turns all off. Shift-click selects a run of chips.
- The selection applies to Overview and Mechanics. Compare has its own pull picker and hides the pull block.
- "All raid nights": the pull block shows "All pulls of 2 nights" without chips.
- Live log: a "Follow latest pull" switch in the live strip selects only the newest pull and moves with it; touching a chip turns it off. A live log opens with it on, as today.
- Max deaths: kept, directly under the pulls. Reason: fails after the raid has already wiped are noise, and every count on screen depends on it today (default 4). It becomes one global value in the URL instead of one per tab, so numbers stay comparable while moving between panels. Default **3** (user's choice).
- Stop at called wipe: a switch under max deaths, on by default. When a raid leader called the wipe (Warcraft Logs `wipeCalledTime` on the fight), every record with `t` after that moment is left out, like records past the death limit. Pulls without a called wipe are unaffected. The pull table shows a small marker on pulls with a called wipe.

### 8.4 Pull table (Overview / Pulls)

Columns, left to right:

1. **Pull** — the number only; kills get a marker. Link icon to the pull on Warcraft Logs.
2. **Boss %** — at the end of the pull.
3. **Duration**.
4. **Egg fails** — boss column. Count of wave hits on egg carriers (bumps and splashes are valid plays and do not count, as today). A number above 0 is a link to `mechanics/p1/egg-fails?pulls=<n>` (in "All raid nights" it also switches to that log).
5. **Tank fails** — boss column; same subset as today's overview (no Unchecked Rage; Stone Venom only when lethal). Links to Tank Fails the same way.
6. **Heart dmg** — boss column; damage to the heart summed over the pull's heart windows; "–" if the pull had none.
7. **→ P2, → Intermission, → P3** — generic, one column per phase after the first that any shown pull reached: boss health when that phase began; "–" if not reached.

Columns 4–6 come from `BossScreens.overview.pullColumns`; the rest is generic. The Wave Fails column of today's table is dropped (not in the requested list). Rows respect pull selection and max deaths. In "All raid nights" a Night column is added in front.

### 8.5 Overview panels — coverage today and after

| Panel | Today | After |
|---|---|---|
| Egg Damage | Three tabs, one under each of P1, P2, P3 | One panel; phase switch; All shows a per-phase summary plus the player table over all eggs |
| Heart | One tab under P1; the engine already finds windows in any phase | One panel; all windows; phase column; phase filter |
| Defensives | Whole fight under General; phase-filtered copies under each phase | One panel; all phases by default; phase filter |
| Healers | Same as Defensives | Same |

No engine extension is needed for these: the data already spans all phases. The only new engine output is boss health at phase changes (section 5.2).

---

## 9. Build order

Stage 0 and 1 are sequential. Within stage 2 and 3 the tasks run in parallel; each lists the interface it depends on.

**Stage 0 — groundwork (main session)**

- 0.1 Freeze the baseline: run the scratch harness at `b9d6de8` for `HTdZgcaDzBPXJjGM`, `4fKpdtPgmQBLy8zA`, `2FLhf86MYCnjG3TH`; copy the three outputs and the three raw folders from the scratchpad to `D:\dummy-detector\parity\baseline\` (the scratchpad can be wiped by a reboot). Also save a few `/api/compare` answers of the old app for one player and pull.
- 0.2 Create `D:\dummy-detector` (git init, no commit yet), package, configs, LICENSE, `.gitignore`, copy `.env`.
- 0.3 Write `src/contracts/*` from sections 5 and 6 and a hand-made `fixtures/sampleReport.ts` (two pulls, every mechanic with one or two records). **Everything else builds against these two.**

**Stage 1 — specs (parallel, read-only on the old repo)**

- S1 WCL queries and streams, live rule, archive rules.
- S2 Encounter model: presence, alive/dead, tanks, cooldown kits; survival; healing.
- S3 Ula'tek P1: eggs and carriers, waves, soaks, tank duty.
- S4 Ula'tek heart, P2, intermission, P3, egg damage; kit builders.
- S5 Screens: what every panel shows and how each number is computed from the report (selectors), default thresholds.
- S6 Compare: server data, cast log reduction, rule evaluation and verdicts, SimulationCraft parsing.

**Stage 2 — build (parallel)**

| Task | Builds | Needs |
|---|---|---|
| A | `src/wcl`: client, fetcher, answer store | `contracts/wcl.ts`, spec S1 |
| B | `src/engine/encounter`, `catalog`, `core`, `analyze.ts` | `contracts`, spec S2; tests use hand-made bundles |
| C | `src/engine/kit` + `src/panels` (the matching generic panels) | `contracts`, spec S4; `ui` API from task F |
| D1–D4 | Ula'tek engine mechanics: D1 eggs + waves, D2 soaks, D3 tank duty, D4 heart + P2 + P3 + egg damage | `Encounter` interface (from contracts; implementation from B arrives later), specs S3/S4 |
| E | `src/server`: log store, runner, live, `handle.ts`, Vite adapter | `contracts/api.ts`, spec S1; uses A and B through their interfaces |
| F | `src/ui` (tokens, primitives) and `src/app` (route, scope, sidebar with pull chips, top bar, home, connect, live strip) | `contracts/scope.ts`, fixture report; section 8 |
| G | `src/overview`: Pulls, Defensives, Healers | fixture report, spec S5, `ui` API |
| H1–H3 | Ula'tek screens: H1 P1 panels, H2 P2/intermission/P3 panels, H3 Egg Damage + Heart + pull columns | fixture report, spec S5, `ui` API, mechanic result types |
| I | `tools/simc`, `src/compare` logic and rules, compare server data, compare panels | `contracts/api.ts`, spec S6, `ui` API; independent of the engine |

F must publish the `ui` primitive list (names and props) on day one, before the primitives are finished, so C, G, H, I can start. D depends on the `Encounter` *interface*, which is part of stage 0.3; B supplies the implementation.

**Stage 3 — integration (sequential)**

- 3.1 Wire A + B + D + E; download and analyse the three logs.
- 3.2 Parity loop (section 10) until clean.
- 3.3 Switch the screens from the fixture to real reports; side-by-side check against the old app.
- 3.4 README (set-up, credits), NOTICE, final `tsc`, `vitest run`, `vite build`; a last scan that no old identifier or CSS class survived (`obsidian`, `egg_fails`, `deaths_before`, …); then the single initial commit.

---

## 10. Verification

### 10.1 Engine parity

Inputs: three logs. `HTdZgcaDzBPXJjGM` (33 pulls, 9 reach P2) and `4fKpdtPgmQBLy8zA` (41 pulls, 6 reach P2) are the user's archive; `2FLhf86MYCnjG3TH` (8 pulls, one kill, all four phases, heart windows in P2) is the only one that exercises the intermission and P3, so it is required even though it is not in the archive. Note: the archived `4fKpdtPgmQBLy8zA.json` was written by an older analyser (no egg damage); the baseline must come from the harness run at `b9d6de8`, not from the archive files.

Method:

1. Baseline = old engine output from stage 0.1.
2. The new engine downloads the same three reports itself and analyses them.
3. `parity/compare.mjs` (in the ignored `parity/` folder, because it has to speak the old field names) maps each list of the old report and the matching part of the new report to plain tuples and diffs them as sets. Examples:
   - egg fails: `(pull, timestamp, player name, kind, damage, lethal, partner names)`
   - carriers: `(pull, round, player, status, pickup ms, end ms, shell damage, damage after break)`
   - survival: `(pull, timestamp, player, kind, hp %, trigger ability, active, ready, used flags)`
   - healer emergencies: `(pull, timestamp, victim, died, fastest ms, per healer: status, reaction ms, spell)`
   - soaks, tank fails, heart windows (per player damage, switch delay), wardens, burn, add damage, kicks, avoidables, pulls, roster, tanks, healers.
4. Output per list: same / missing / extra / changed, with the first differences.

Pass rule: zero differences on all lists of all three logs, except entries in `parity/accepted.md`, each with a reason (a bug in the old engine, or a deliberate change). Timestamps, counts and damage sums must match exactly; nothing is compared with a tolerance.

Because the new engine downloads with its own queries, this also proves the fetch layer. If a difference turns out to come from different input (an event the old query caught and the new one misses), fix the request planner.

Fallback if a report is no longer on Warcraft Logs: a scratch script uses the old code to dump its in-memory log from the old raw folder as JSON, and a parity-only adapter turns that into a `LogBundle`. This stays outside the committed tree.

### 10.2 Screen numbers

Much of what the user reads is computed in the browser (rankings, rates, averages). For each panel, capture the old app's numbers for the old default scope (all pulls, max deaths 4, called wipe off) and two other scopes (one pull; max deaths any) by running the old selector functions over the baseline reports in the scratch harness. The new selectors must return the same numbers from the new reports. These goldens live in `parity/`; the new repo's own unit tests use hand-made inputs.

Then a manual pass with both apps open (5180 and 5190) on the same log: every panel once, plus the pull-table link into Egg Fails.

### 10.3 Compare

- Rule generator: run old and new on the same SimulationCraft files; the judged outcome (verdict per cast) for the saved cast logs must match, even though the rule file format may differ.
- Cast logs and verdicts: for the saved `/api/compare` answers from stage 0.1, the new server must return the same casts, auras and intervals, and the new verdict function the same verdict per cast.

### 10.4 New behaviour (no baseline)

- Boss % at phase change: check three pulls by hand against the boss health shown on Warcraft Logs at the transition time.
- Pull chips, routes, scope: unit tests on the route parser and scope filter; a click-through in the browser.

### 10.5 Standing checks

`npx tsc --noEmit`, `npx vitest run`, `npm run build`, and the architecture test for import directions.

---

## 11. Risks

1. **Derived expression slips through.** An agent that has read the old file tends to reproduce its shape. Mitigation: spec pass and build pass by different agents for the Highest/High areas; final identifier/CSS scan (3.4).
2. **Parity on defensives and healers after re-authoring the spell catalog.** A catalog that differs by one spell changes hundreds of records. Mitigation: the *set* of tracked spells and their cooldowns is a list of facts and is specified in `docs/spec`; only its form changes (ids, per-class files). Parity catches any slip.
3. **Size.** About 24k lines to respecify and rebuild; Compare is a third of it. See open question 1.
4. **Reports must still be downloadable** from Warcraft Logs for parity and for refilling the archive. Check all three codes with a status request before stage 2 ends; fallback in 10.1.
5. **Boss health at phase change** depends on damage events on the boss carrying target health near the transition. If a phase starts while the boss cannot be hit, the last sample may be seconds old; widen the window backwards until a sample is found.
6. **Warcraft Logs rate limit** while three logs are downloaded repeatedly during parity work. The answer store makes repeat runs free; only changed requests hit the API.

---

## 12. Answers from the user (2026-12-09)

1. **Own code after the fork:** rewrite everything. Nothing is carried over, Compare and the local server included.
2. **Look:** close to today: dark, similar density and feel, but new design tokens and components (no reused colour set, no `obsidian-*`).
3. **Max deaths:** keep, default **3**. Also add the called-wipe option that Warcraft Logs supports (section 8.3).
4. **Publishing:** the repository will likely go to GitHub. The README credit names `danielscheffler80-arch` and links https://github.com/danielscheffler80-arch. Test reports, `data/` and `parity/` stay out of the repo.

---

## 13. Build rulings (main session)

- **Vertical slices for boss mechanics.** Instead of separate engine (D) and screen (H) builders, one builder owns a group of mechanics end to end: engine module, result type and panel. Why: fewer cross-agent interfaces. Cost if wrong: a builder needs both engine and UI skills; mitigated by the UI kit API in `docs/ui.md`.
- **Contracts after the specs.** `src/contracts/*` is written by the main session once the specs exist, so the shared types match the real behaviour (survival and healing record shapes come from `spec/encounter.md`). The UI kit is built in parallel with the specs because it knows nothing of reports.
- **Baseline frozen** in `parity/baseline/` (reports from the old harness at `b9d6de8` for all three logs, plus their raw Warcraft Logs answers) and screenshots of the old app in `parity/screens/` for the look. Both folders are git-ignored.
- **Called wipe default on.** Screen goldens are compared with the switch off and max deaths 4 (the old default), then the new defaults apply.

### 13.1 Contract rulings (contracts architect, 2026-12-09)

Made while writing `src/contracts/*` and `docs/build-plan.md`. Where they differ from sections 5 and 6, these win.

- **Streams follow `spec/wcl.md`, not the list in 5.2.** `LogStreams` has `deaths`, `hitsWithHealth`, `bossRequested`, `lowHealthHits`, `damageToNpc[]`, `defensiveAuras`, `healerCasts`. Consumable and interrupt casts are part of `bossRequested`, because the timeline order (and so parity) depends on it. Boss health at phase changes is not a stream of events: the fetcher resolves it (it needs the widening rounds) into `LogBundle.phaseHealth`.
- **`EventRequest` lives in `contracts/wcl.ts`** (re-exported by `boss.ts`). The fetcher takes a `FetchPlan` that the engine builds (`planFetch(boss)`), so `src/wcl` imports contracts only and never the class catalog. `src/wcl` also imports no `node:*`; the disk answer store is in `src/server`.
- **`fetchExtra` asks through `AskReport`** = `tables(requests)` and `events(requests)`: batched, paged, stored, answers in request order.
- **Tank hits.** The mechanic named by `BossModule.tankHits` has a method `tankHits(attempt): TankHitWindow[]`; core/healing calls it before the mechanics run.
- **Compare windows.** `BossModule.compareWindows = { label, filter, find(events, fight) } | null`; `BossScreens.compareWindows` is dropped (rulings compare 1). `GET /api/compare/windows` takes the boss and a list of fights and is used for the user's own log too, so Compare reads no heart data from the report.
- **Report additions.** `abilities` (id → name for every ability a record refers to), `tanks`, `healers`, `boss.name`, `PullSummary.tankIds`. `PullSummary.phases` is never empty: the first phase at the pull start comes first, with `bossPct: null`. Survival and healing records store raw facts only (no derived "used something" / "anything ready" flags). Catalog spells are stored by catalog name, boss and log abilities by id.
- **`BossScreens` additions.** `name` and `phases` (so the browser app imports `bosses/screens` only, never `bosses/registry`), and an optional `Summary` component per Mechanics phase (rulings screens 12). `PullColumn` gets `format` and `tone`, and `value` returns `number | null`.
- **Slice seams.** `bosses/ulatek/engine/index.ts` and `screens/layout.ts` are fixed assembly files; the P1 slice fills `engine/p1.ts` and `screens/p1.ts`, the rest slice `engine/rest.ts` and `screens/rest.ts`. Pull columns are split by data owner: Egg fails and Tank fails come from the P1 slice, Heart dmg from the rest slice. `src/panels` (generic kick, avoidable and damage-ranking panels) belongs to the rest slice, their only user.
- **App surface.** Panels outside the shell may import `app/context`, `app/scope`, `app/links`, `app/pieces` and `app/settings` and nothing else of `src/app`. Boss screens may import their own boss's engine modules (for `mechanicOf(report, module)` and the result types); boss screens and `src/panels` may `import type` from `engine/kit`.
- **Server seam.** `src/server/module.ts` defines `RouteModule`, `ApiRequest`, `ApiResponse`, `ServerContext` and `ApiFailure`; `src/server/routes.ts` lists the modules. The log routes are `src/server/logs/routes.ts`, Compare's are `src/server/compare/routes.ts`. Compare's server code reaches Warcraft Logs through `ServerContext.wcl()` (a `WclTransport`: raw GraphQL with the shared token and rate limiting, no answer store).
- **Personal defensives for Compare** travel in the cast log: `CastLog.personalDefensiveIds`, filled on the server from `trackablePersonalDefensiveIds()` of the catalog (rulings compare 2), so Compare's browser code needs no engine import.
- **Engine entry points.** `buildEncounter`, `planFetch`, `fetchExtras`, `analyze`, `analyzeLog`, `engineFingerprint(bossId)`. `analyze` takes `(encounter, extras, options)`; the boss is `encounter.boss`.
- **Stubs.** Files marked `STUB(Tn)` hold frozen signatures for task Tn of `docs/build-plan.md`; none may remain at the initial commit.
- **Dev fixture log.** In dev the log code `fixture` shows `fixtures/index.ts`' `fixtureReport` (the sample report plus every `fixtures/mechanics/<id>.ts`).
