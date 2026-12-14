# Compare

Behaviour spec for the Compare category: the data the local server gets for it, how a player's pull is reduced to a cast log, how two players are compared (talents, gear and stats, casts and buffs), how casts are judged against SimulationCraft's priority lists, and how the rule files are generated from SimulationCraft.

Written 2026-12-09 from `D:\eggdashboard` at `b9d6de8`. Vocabulary as in `docs/architecture.md`. "I" / "my" / "mine" always means the player picked in the Compare picker; "the reference" / "theirs" is who they are compared with (a top-list player or a raid member).

Compare is independent of the engine. The only things it takes from a report are: the log code, the pulls (number, fight id, duration, kill, boss %), the heart windows of each pull (through `BossScreens.compareWindows`), the survival records and consumable counts of a player (section 10), and the time the last pull ended.

---

## 1. Concepts

| Term | Meaning |
|---|---|
| Top list | Warcraft Logs character rankings of one spec on the boss, Mythic, first page (up to 100 entries) |
| Top player | One entry of the top list, with the report code and fight id of their kill |
| Raid member (mate) | Another player of the same pull of my log |
| Roster | The players of one pull with class, spec, item level, stats, gear and talents |
| Cast log | Everything one player did in one pull, reduced on the server (section 2.6) |
| Side | One player's cast logs (one or more pulls) plus what is derived from them: aura timelines, moments, Bloodlust intervals |
| Moment | A cast (normal case) or a hit taken (tank view). Each moment has a pull index, a time `t` (ms since pull start), an ability **name**, a target, the aura state before it, attributed amount, and a weight |
| Aura identity | A pair (kind, aura id). Kinds: **own buff** (on the player), **enemy debuff** (cast by the player on an enemy), **ally buff** (cast by the player on someone else; healers only) |
| Track | Stacks of one aura identity from one source (own buffs: per caster id) or on one target (debuffs and ally buffs: per target), as a list of change points `(t, stacks)` |
| Weight | How much a moment counts in the comparison: 0 = outside the compared time; mine are 0 or 1; the reference's can be fractional (section 7.4) |
| Verdict | `strong`, `likely`, `same` (no clear difference) or `few` (too little data) plus a sentence |
| Finding | A verdict of level strong or likely, attached to an ability, with a short label |

Abilities are compared **by name**, not by id: casts and their damage events often use different ids.

---

## 2. Server side

### 2.1 Warcraft Logs requests

All requests are GraphQL against the v2 client API with the app's own client credentials (token handling as in `wcl.md`: one retry with a fresh token on HTTP 401; any GraphQL `errors` entry or missing `data` is an error). Compare requests are **not** written to the log answer store; they have their own cache (2.4).

| # | Purpose | Query (fields and arguments) | Used from the answer |
|---|---|---|---|
| R1 | Roster of a pull | `reportData.report(code).playerDetails(fightIDs: [fight], includeCombatantInfo: true)` | `data.playerDetails` = object with `tanks`, `healers`, `dps` arrays. If missing or an array → error "no players for this pull" |
| R2 | Top list of a spec | `worldData.encounter(id: <encounterId>).characterRankings(className, specName, difficulty: 5, metric: dps\|hps, includeCombatantInfo: true)` | `rankings` array. If not an array → error, including the answer's `error` text if present. No page argument (first page) |
| R3 | Log meta for cast logs | `reportData.report(code) { startTime, fights { id startTime endTime kill friendlyPlayers phaseTransitions { id startTime } }, masterData { actors { id name server type petOwner } abilities { gameID name icon } } }` | Whole object. Missing report → error "no access to this log" |
| R4 | Events of one player in one pull | One request with one aliased `events(...)` field per stream (table in 2.6), each with `fightIDs: [fight]`, `startTime`, `endTime: <fight end>`, `limit: 10000`, the stream's filter, selecting `data nextPageTimestamp` | Paged (2.6) |
| R5 | Heart windows of a pull of another log | `events(fightIDs: [fight], startTime: <fight start>, endTime: <fight end>, limit: 1000, filterExpression: "ability.id in (1299526, 1286860) and type in ('applybuff', 'removebuff')")`, selecting `data` | No paging |
| R6 | Deaths of a log | `fights(fightIDs: [all]) { id startTime endTime friendlyPlayers }` and `events(fightIDs: [all], dataType: Deaths, startTime: 0, endTime: 999999999, limit: 10000) { data }` in one request | No paging |
| R7 | CombatantInfo of a player in all pulls | `events(fightIDs: [all], dataType: CombatantInfo, sourceID: <player>, startTime: 0, endTime: 999999999, limit: 10000) { data }` | No paging |
| R8 | Output of a player in tied pulls | One aliased `table(fightIDs: [f], dataType: DamageDone or Healing, sourceID: <player>)` per tied pull | `data.entries[].total` |

`metric` is `hps` for healer specs and `dps` for every other spec (role table in 3.1). `encounterId` is the boss's (Ula'tek 3492). Mythic = difficulty 5.

### 2.2 Raidbots talent data

`GET https://www.raidbots.com/static/data/live/talents.json` (plain fetch, non-2xx = error). An array of specs, each with `className`, `specName`, `classNodes`, `heroNodes`, `specNodes`, `subTreeNodes`.

The whole file is parsed into one map, key = class name with all whitespace removed, a dash, spec name with all whitespace removed (`Hunter-BeastMastery`). Per spec:

- Hero tree names: the entries of all `subTreeNodes`. Each entry has `id`, `name`, `traitSubTreeId`. Two maps: entry id → name (used to recognise the hero-tree choice in a player's talents) and `traitSubTreeId` → name (used to label nodes).
- Nodes, in the order class nodes, hero nodes, spec nodes. Each node keeps: node id, which tree (class/hero/spec), hero tree name (from the node's `subTreeId` via the second map, else none), `posX`, `posY`, max points (`maxRanks`, default 1), whether it is a choice node (`type` = `choice`), its entries (only those with a name; each: entry id, name, `spellId` or none, `icon` or empty) and `next` (list of node ids, default empty).

If the download or parsing fails, the tree is "unknown" (null) and everything else still works; the failure is not cached.

### 2.3 Local endpoints

All under `GET /api/compare/…`, JSON answers, `Cache-Control: no-store`. 503 if the Warcraft Logs keys are missing from `.env`; 502 with the error message for any failure while answering; 400 for invalid parameters; 404 for "player not in this pull" and for an unknown action.

| Request | Parameters (validation) | Answer |
|---|---|---|
| Roster | log code (`^[A-Za-z0-9]{10,24}$`), fight (`^\d{1,5}$`) | List of players (2.9) |
| Top list | class, spec (each `^[A-Za-z]{3,20}$`), optional refresh flag | Spec list: class, spec, fetched-at (epoch ms), expires-at (= fetched-at + 3 days), ranked entries, talent tree or null |
| Similar players | code, fight, player name | `{ me, suggestions[] }` (2.10) or 404 if the name is not in the roster |
| Cast log | code, fight, player name, optional server, role (`tank`/`healer`/`dps`, else 400) | Cast log (2.6) or 404 if not found |
| Heart windows | code, fight | List of `[start, end]` in ms since pull start (2.7); empty if the fight is unknown |
| Raid deaths | code, fights (`^\d{1,5}(,\d{1,5})*$`), until (`^\d{1,15}$`) | Map fight id → deaths (2.8) |
| Best pull | as Raid deaths, plus player actor id (`^\d{1,6}$`), spec id (`^\d{1,6}$`, 0 = any), role | `{ fightId, aliveMs }` or null (2.8) |

"until" is the epoch ms when the last pull of the log ended as far as the client knows (0 if unknown); "fights" is every pull of the log in report order. Both exist so that a growing live log gets new cache entries.

### 2.4 Cache

- One folder (`data/compare/`), one gzip-compressed JSON file per key holding `{ data, fetchedAt }`.
- Keys must match `^[\w-]+$`, otherwise the request fails (guards against leaving the folder).
- Load(key, max age, fetch, refresh): if a load for the same key is already running, join it. Otherwise read the file (missing or damaged = absent); if present, not refreshing, and `now − fetchedAt < max age`, return it. Else fetch, write (temp file then rename), return. A failed fetch writes nothing.
- At server start, delete every file whose modification time is older than 30 days.

| Entry | Key contains | Max age |
|---|---|---|
| Talent trees (all specs) | fixed | 3 days |
| Roster of a pull | code, fight | 30 days |
| Top list | encounter id, class, spec | 3 days; the refresh flag bypasses the read |
| Log meta (R3) | code | 30 days, but see re-check rule 2.5 |
| Heart windows of another log | code, fight, **fight end time** | 30 days |
| Cast log | role, code, fight, player actor id, **fight end time** | 30 days |
| Raid deaths | code, number of fights, last fight id, until | 30 days |
| Best pull | role, code, player id, spec id, number of fights, last fight id, until | 30 days |

Including the fight end time means a pull that was still running gets a new entry once it has grown. Key spellings are free (the old cache is not carried over).

### 2.5 Finding a pull and a player in a log

Used by the cast log and heart window requests. With the log meta (R3) from the cache:

1. Look the fight up by id. For cast logs also find the player: actors of type `Player` whose name equals the requested name and whose id is in the fight's `friendlyPlayers`; of those, the one whose `server` equals the requested server, else the first.
2. The answer is **final** if something was found and the meta was fetched more than 5 minutes after the found pull ended (`fetchedAt − (report startTime + fight endTime) > 300 000 ms`).
3. If final, or if the meta is younger than 60 s, use the result (which may be "not found").
4. Otherwise fetch the meta again (refresh) and look again; use that result.

So a pull that did not exist yet is looked for again at most once a minute, and a pull that may still be running is re-read before use.

### 2.6 Cast log

**Streams downloaded (R4).** Filter arguments per stream; `player` is the actor id from 2.5.

| Stream | Filter | Roles |
|---|---|---|
| casts | `dataType: Casts, sourceID: player` | all |
| damage | `dataType: DamageDone, sourceID: player` | all |
| buffs | `dataType: Buffs, sourceID: player` | all |
| debuffs | `dataType: Debuffs, hostilityType: Enemies, targetID: player` | all |
| deaths | `dataType: Deaths, sourceID: player` | all |
| combatant info | `dataType: CombatantInfo, sourceID: player` | all |
| healing | `dataType: Healing, sourceID: player` | healer only |
| given buffs | `dataType: Buffs, targetID: player` | healer only |
| hits taken | `dataType: DamageTaken, sourceID: player` | tank only |

Note on the API: in these filters `sourceID` of an aura query selects who **has** the aura and `targetID` who **cast** it; for damage taken `sourceID` selects who **takes** it. In the returned events the fields keep their usual meaning (event `sourceID` = caster/attacker, `targetID` = receiver).

**Paging.** All streams start at the fight start. Each round sends one request with every stream that still has pages; a stream continues from its `nextPageTimestamp` while it returns one. At most 12 rounds.

**Reduction.** Times below are `t = event timestamp − fight startTime` (ms since pull start). "Target string" of an event = `"<targetID>.<targetInstance or 0>"` if `targetID > 0`, else none. The player's pets = actors whose `petOwner` is the player id.

| Part | Rule |
|---|---|
| Casts | Walk the casts stream in order. `begincast` / `empowerstart` remembers its time for that ability id (a later one overwrites). `cast` / `empowerend` makes a cast: time `t`; start = the remembered time if there is one and `t − start ≤ 10 000`, else none; ability id; target string. The remembered start for that ability is cleared either way. Other types are ignored |
| Own buffs | Aura events (types below) of the buffs stream whose `targetID` is the player and that are **kept**: role tank keeps all; otherwise keep if the event `sourceID` is the player or one of their pets, or the aura id is in the external set (3.3) |
| Enemy debuffs | All aura events of the debuffs stream, target = target string (empty if none) |
| Ally buffs | Healers only: aura events of the given-buffs stream whose `targetID` is not the player, target = target string |
| Aura order | The three lists are concatenated in this order (own, debuffs, ally) and then stably sorted by `t`, so events of the same ms keep the log's order within each list |
| Aura event | `t`, change type, aura id, `stack` (0 if absent), event `sourceID`, target (empty for own buffs), kind |
| Damage | Events of type `damage` from the damage stream: `t`, ability id, `amount + absorbed` (missing = 0), flags: *tick* if `tick` is true, *pet* if event `sourceID` ≠ player |
| Healing | Events of type `heal` or `absorbed`: `t`, ability id, `amount + absorbed`, same flags, `overheal` (0 if absent), target string (empty if none) |
| Hits taken | Events of type `damage` from the hits stream: `t`, ability id, `amount + absorbed`, flag *tick*, `unmitigatedAmount` (if absent: the amount incl. absorbed), attacker `"<sourceID>.<sourceInstance or 0>"` |
| Buffs at the pull | The first combatant-info event with `sourceID` = player: its `auras` list, kept by the same rule as own buffs (using the entry's `source` and `ability`): aura id, stacks (`stacks`, default 1) |
| Spec | That event's `specID`, 0 if absent |
| Alive until | `t` of the first event of type `death` with `targetID` = player; else the pull duration |
| Other fields | log code, fight id, fight start (ms since log start), player actor id, requested player name, role, duration (`endTime − startTime`), kill (`kill` true), phases (`phaseTransitions`: id and `t`) |
| Ability names | Only the ids that occur in casts, auras, buffs at the pull, damage, healing or hits: id → name and icon from `masterData.abilities` |

Aura change types: `applybuff`/`applydebuff` = apply, `applybuffstack`/`applydebuffstack` = stack up, `removebuffstack`/`removedebuffstack` = stack down, `removebuff`/`removedebuff` = remove, `refreshbuff`/`refreshdebuff` = refresh. Events of other types (e.g. `absorbed` in the buff stream) are not aura events.

Damage, healing and hits are kept unfiltered by alive time; the analysis cuts them.

### 2.7 Heart windows of another log

Needed only for a top player's kill (raid members share my pulls, whose windows come from my report). After 2.5 finds the fight: R5, then the boss's heart window rule — the same rule as the engine's heart windows (`ulatek-rest.md`): first try the Venomous Heart buff (1299526): each `applybuff` opens a window if none is open, the next `removebuff` closes it; a window still open at the end closes at `min(pull end, start + 21 000)`. If that buff gave no windows, try Rage of the Shackled (1286860) the same way. Answer: windows in ms since pull start, in order.

### 2.8 Raid deaths and best pull

**Raid deaths (R6):** per fight: duration (`endTime − startTime`) and the deaths list: events of type `death` with `fight` = that id and `targetID` in that fight's `friendlyPlayers` (pets are not), each `{ player: targetID, t: timestamp − fight start }`, sorted by `t`.

**Best pull** of a player as a spec (the pull in which they lived longest):

1. Pulls played: fights that have a combatant-info event (R7) with `sourceID` = player and (requested spec 0, or event `specID` missing/0, or equal to the requested spec), and whose duration is known.
2. Per pull: alive = the player's first death `t` in that pull, else the pull duration.
3. Compare whole seconds (`floor(alive / 1000)`). Keep the pulls with the highest value. None → null; exactly one → it.
4. Several tied: R8 per tied pull (Healing for healers, DamageDone otherwise); per pull, sum of entry `total` divided by `max(alive ms, 1)`; take the highest; on equal values the earlier one in the fights list wins.

### 2.9 Roster, top list

**Roster (R1):** players in the order tanks, healers, dps. Per player:

| Field | From |
|---|---|
| actor id, name, server | `id`, `name`, `server` (default empty) |
| class | `type` |
| spec | `specs[0].spec` (default empty) |
| role | from class and spec (3.1), **not** from the bucket the player came in |
| item level | `minItemLevel` (default 0) |
| stats | `combatantInfo.stats`: every entry except `Item Level`, value = its `min`. `combatantInfo` may be an empty array; then no stats, gear or talents |
| gear | `combatantInfo.gear[]`: slot (`slot`, default = index in the list), item id (default 0), name, icon, item level |
| talents | `combatantInfo.talentTree[]`: entry id `id`, points `rank` (default 1) |

**Top list entry (R2):** rank = position + 1; name; server `server.name`; region `server.region`; amount = `amount` rounded (DPS or HPS); duration `duration` ms; item level `bracketData` (default 0); kill = `report.code`, `report.fightID`; gear as above (ranking gear has no `slot`, so slot = index); talents: entry id `talentID`, points `points` (default 1).

**Anonymous** entries have a report code starting with `a:`; their logs cannot be opened. They are never suggested and not offered in the player dropdown.

### 2.10 Similar players

1. Find me in the roster of my pull by name (first match); not there → 404.
2. Load the top list and tree of my class and spec.
3. "Counts as build talent": if the tree has nodes, only entries of hero and spec nodes; otherwise every entry.
4. Candidates: list entries except the one with my name **and** server, and except anonymous ones. Score each with the similarity of section 5 **without** stats; sort by score descending (stable); keep the first **15**.
5. For each candidate (in parallel) load the roster of their kill pull (a failure counts as an empty roster); stats = those of the roster player with the candidate's name and my spec name, else none. Score again with stats.
6. Answer: me, and the 15 suggestions sorted by the new score descending, each with the ranked entry, the stats used (or none) and the full similarity breakdown.

---

## 3. Fixed tables

### 3.1 Roles and metric

Tanks: Blood Death Knight, Vengeance Demon Hunter, Guardian Druid, Brewmaster Monk, Protection Paladin, Protection Warrior.
Healers: Restoration Druid, Preservation Evoker, Mistweaver Monk, Holy Paladin, Discipline Priest, Holy Priest, Restoration Shaman.
Every other class/spec pair is damage. Healers are ranked and compared by healing (HPS), everyone else by damage (DPS).

### 3.2 Spec ids (as in logs)

| Class | Spec → id |
|---|---|
| Death Knight | Blood 250, Frost 251, Unholy 252 |
| Demon Hunter | Havoc 577, Vengeance 581, Devourer 1480 |
| Druid | Balance 102, Feral 103, Guardian 104, Restoration 105 |
| Evoker | Devastation 1467, Preservation 1468, Augmentation 1473 |
| Hunter | Beast Mastery 253, Marksmanship 254, Survival 255 |
| Mage | Arcane 62, Fire 63, Frost 64 |
| Monk | Brewmaster 268, Windwalker 269, Mistweaver 270 |
| Paladin | Holy 65, Protection 66, Retribution 70 |
| Priest | Discipline 256, Holy 257, Shadow 258 |
| Rogue | Assassination 259, Outlaw 260, Subtlety 261 |
| Shaman | Elemental 262, Enhancement 263, Restoration 264 |
| Warlock | Affliction 265, Demonology 266, Destruction 267 |
| Warrior | Arms 71, Fury 72, Protection 73 |

Class and spec names are used in Warcraft Logs' spelling without spaces (`DeathKnight`, `BeastMastery`). Unknown pair → spec id 0 ("unknown, matches anything").

### 3.3 Aura sets

- Bloodlust-like: 2825, 32182, 80353, 390386, 264667, 466904, 381301 (Bloodlust, Heroism, Time Warp, Fury of the Aspects, Primal Rage, Harrier's Cry, drums).
- External set = Bloodlust-like plus Power Infusion 10060. Kept as own buffs although cast by someone else.

### 3.4 Gear slots and stats

Compared slots (WCL slot index → name): 0 Head, 1 Neck, 2 Shoulders, 4 Chest, 5 Waist, 6 Legs, 7 Feet, 8 Wrists, 9 Hands, 10 Ring, 11 Ring, 12 Trinket, 13 Trinket, 14 Back, 15 Main hand, 16 Off hand. Shirt (3), tabard and anything else are ignored.

Compared stats: Crit, Haste, Mastery. Versatility and the primary stat are deliberately left out: logs record them at the pull with or without Vantus Rune and raid buffs, which moves them more than gear does.

---

## 4. Talent comparison

Input: the tree, my talent picks (entry id → points), and a list of other players' picks (the top list, or one raid member). Players with no talents are dropped from the list first.

**Rows.** For every node in tree order:
- A choice node gives one row per entry (each option is its own talent).
- Any other node gives one row covering all its entries (multi-entry non-choice nodes are bought one after the other; their points add up).
- Nodes without entries give nothing.

Per row: the first entry (name, icon, spell id), node max points, my points (sum over the row's entries), pick rate = share of list players with more than 0 points, average points = mean points over the list counting non-takers as 0 (empty list → 0).

**Differences** (each group sorted, groups shown in this order):

| Group | Condition | Sort |
|---|---|---|
| Missing | mine = 0 and pick rate ≥ 0.5 | pick rate descending |
| Unusual | mine > 0 and pick rate < 0.5 | pick rate ascending |
| Other points | mine > 0, pick rate ≥ 0.5, `|mine − average| ≥ 0.5` | that gap descending |

**Node verdict** (for the tree view): mine = 0 → *missing* if pick rate ≥ 0.5 else *neither*; pick rate < 0.5 → *unusual*; gap ≥ 0.5 → *other points*; else *match*.

**Hero tree of a pick set:** the first pick whose entry id is a hero-tree choice entry → its name; else the first node with a hero tree that has an entry among the picks → that hero tree; else none.

**Same build count:** build signature = the sorted list of `entry id:points` over picks that are build talents (hero and spec nodes only). Count of list players with exactly my signature.

---

## 5. Similarity (score 0–1)

Comparing me with another player (gear, item level, talents, optional stats):

1. Comparable items: id > 0 and slot in 3.4. Slot group: 11 counts as 10, 13 as 12 (rings and trinkets may sit in either slot). Item weight: 2 for trinkets (12, 13) and weapons (15, 16), else 1.
2. Shared = my comparable items whose (slot group, id) the other also has.
3. **Gear** = weight of shared ÷ weight of all my comparable items (0 if I have none).
4. **Item level** = `1 − min(|other − mine| / 8, 1)` (mine = roster `minItemLevel`, other = ranking `bracketData` or roster item level).
5. **Stats** = none unless both have all of Crit, Haste, Mastery. Total = sum of my three; 0 → none. Diff = sum of absolute differences. Value `1 − min(2 × diff / total, 1)`.
6. **Talents**: over entry ids that count (2.10 step 3) taken by either: common = Σ min(points), all = Σ max(points); value common ÷ all (0 if all = 0).
7. **Score** = weighted mean of the available parts with weights gear 0.30, item level 0.15, talents 0.25, stats 0.30 (stats left out of both numerator and denominator when none).

Also reported: number of shared items, number of my comparable items, shared trinkets (shared items in 12/13), item level difference (other − mine), and the four part values.

---

## 6. What is compared with what

The Compare picker state, kept for the session while the user visits other categories: log code, fight id, player name, opponent. Opponent is either a top-list entry (identified by its report code, fight id and name) or a raid member (identified by name). Selecting a player clears the opponent. Default pull: the longest pull of the log (first of equal length).

- Opponent = the raid member if one is chosen; else the top-list entry chosen; else the **first suggestion** of 2.10 (so the casts view against the top list needs the similar-players request).
- Raid member of a **different spec** ("other-spec mate"): talents cannot be compared; the casts view only shows output per second and the survival/cooldown tables (section 10); no SimulationCraft rules.

---

## 7. Cast and buff analysis

### 7.1 Aura timelines

Built per cast log from its aura events (in their stored order) and the buffs at the pull:

- Identity = (kind, aura id). Track = identity plus sub: for own buffs the caster's actor id, for debuffs and ally buffs the target string.
- First event of a track that is not *apply*: the aura was up before; put a point at `t = 0` with: stack up → `max(1, stack − 1)`; stack down → `stack + 1`; remove or refresh → the stacks of that aura in the buffs at the pull, else 1.
- Next value: apply → 1; remove → 0; refresh → `max(current, 1)`; stack up/down → the event's stack. A point `(t, value)` is added only when the value changes (current = last point, or 0 before any).
- Buffs at the pull whose aura id has no own-buff event at all get a track with a single point `(0, stacks)` (sub "whole pull").
- Tracks without points are dropped.
- For **tank** logs, the casts analysis (not the hits analysis) keeps own-buff tracks only if the caster is the player or the aura is in the external set; debuff and ally tracks are always kept.

Queries on a track:
- *Stacks before t with lead L*: the value of the last point whose time is `< t − L` (0 if none).
- *Range between a and b*: min and max of the values of points with `a ≤ time ≤ b`; none if there are no points there.
- *Stack segments over several tracks up to end E*: merge all points of all tracks by time (stable); after each point, the current value per track; segment from this point to the next point's time (capped at E): value = the highest current value (or, in *count* mode, the number of tracks with value > 0); kept if value > 0 and length > 0.
- *Up intervals* = union of those segments.

Interval helpers: union (sort by start, merge when start ≤ previous end, drop empty); subtract holes from an interval; overlap length; total length; *contains t* means `start ≤ t < end`.

Per side: aura meta per identity (name and icon from the ability names, debuff flag, max stacks seen in any point, at least 1); Bloodlust intervals per pull = up intervals of tracks of Bloodlust-like auras, up to the pull duration; ability icons by name.

### 7.2 Moments and their aura state

**Casts** (normal view): every cast of the log with `t ≤ alive`. Ability = its name (unknown id → a placeholder name made from the id). Aura state at `t` with lead **15 ms** (effects of a cast are logged up to a few ms before it):

- Considered tracks: own buffs always; debuffs only those on the cast's target (if the cast has no target, debuffs on every target count); ally buffs only those on the cast's target.
- *Before*: per identity, the highest *stacks before t* over its considered tracks; identities at 0 are absent.
- *Dropped*: identities with a track whose range over `[t − 15, t + 100]` has a min below that track's before-value.
- *Gained*: same with a max above it.

**Output attribution:** each damage event (healing for healers) that is neither tick nor pet goes to the last cast of the same ability name with `cast t ≤ event t`, if the gap is ≤ 6000 ms: adds the amount and counts one hit. (Approximate on purpose: a projectile landing after the next cast counts for that one.)

**Hits** (tank view): each hit taken that is not a tick, has unmitigated amount > 0 and `t ≤ alive`. Ability = name; target = attacker; aura state with lead **0** (hits change nothing before they are logged), using **all** tracks including other players' buffs; amount = taken incl. absorbed; unmitigated = the raw amount; one hit.

The role used to pick damage vs healing is the comparison's output role (7.12), not necessarily the role the log was downloaded for.

### 7.3 Statistics helpers

- Mean of an empty list = 0. Variance = sample variance (divide by n − 1), 0 for n ≤ 1.
- Two shares: pooled = `(p1·n1 + p0·n0)/(n1 + n0)`; error = `sqrt(pooled·(1 − pooled)·(1/n1 + 1/n0))`; z = `(p1 − p0)/error`, 0 if error is 0.
- Two means (Welch): equal means → 0; error = `sqrt(v1/n1 + v0/n0)`; t = difference/error; error 0 → ±infinity by sign.
- Effective sample size of weights (Kish): `(Σw)² / Σw²`, 0 if Σw² = 0.
- Level of a distance d: `|d| ≥ 3` → strong, else likely.

### 7.4 Alignment

The fight runs on timers, so both are compared at the **same time since the pull** (or since a heart window started) and only while alive. My pulls count until I died; the reference counts at each moment in proportion to how many of my pulls I was still alive in.

**Segments.** A segment pairs a stretch of one of my pulls with one of theirs: my pull and start, their pull and start, length, heart number (none for whole pulls).
- Whole pulls: each of my pulls from 0 with its counterpart (top player: their single log; raid member: the same pull), length unlimited.
- Heart windows: for my pull i and its counterpart, the k-th window of mine with the k-th window of theirs (if they have one), length = the shorter of the two, heart number k. Optionally only heart number k. My windows come from my report (`compareWindows`); the counterpart's are the same windows for a raid member and the 2.7 windows for a top player.

**Steps.**
1. Shorten each segment to `min(length, my alive − my start, their alive − their start)`; drop segments with length ≤ 0.
2. Their Bloodlust for a segment = their Bloodlust intervals of that pull shifted by (my start − their start).
3. Parts (with or without Bloodlust): for each segment, the interval `[my start, my start + length]` minus (if Bloodlust is left out) my Bloodlust intervals and their shifted Bloodlust; drop segments with nothing left.
4. **Leave Bloodlust out?** If the user chose, that choice. Otherwise yes if Bloodlust differs **and** leaving it out leaves at least one part. *Differs*: over all shortened segments, clip both Bloodlust lists to the segment; mine = total length of mine, theirs = total of theirs, both = sum of pairwise overlaps; differs if `max(mine, theirs) > 0` and `both < max/2`.
5. Included intervals per my pull = the parts' intervals. Share = 1 ÷ number of kept segments (1 if none).
6. Their weight steps, per their pull: the kept parts that use that pull, shifted into their time (+ their start − my start); edges = 0 and every interval end point, unique and sorted; at each edge the weight = (number of those parts that contain the edge) × share. The weight at time t = the value of the last edge ≤ t (0 before any).
7. My exposure = total length of all included intervals. Their exposure = my exposure × share. Compared window = the largest (interval end − segment's my start) over all parts (0 if none).
8. Weights of moments: mine = 1 if `t` is in an included interval of its pull, else 0; theirs = the step weight at `t` in their pull. The sides themselves are not changed (the comparison works on copies).

*In segments* (for lists): with whole pulls everything is in; with heart windows a moment is in if some segment of that side and pull has `start ≤ t < start + length`.

### 7.5 Ability rows

Per side, totals per **ability key** = (own or pet, ability name):
- Casts with weight > 0: count, Σ weight, Σ weight².
- Output events (healing for healer output role, else damage) with the side's weight at that time > 0 (mine: inside an included interval; theirs: step weight): amount × weight and overheal × weight, under *pet* if flagged pet else *own*. Ticks count here. The name is the ability name (unknown id → the id itself).

Per row and side: n = cast count; per minute = Σ weight ÷ (exposure/60 000); per second = output ÷ (exposure/1000); share = output ÷ the side's total output; per cast = output ÷ Σ weight (none if Σ weight = 0); overheal share = overheal ÷ (output + overheal), none if overheal = 0. Zero exposure → per-minute and per-second are 0.

Kind: *pet* for pet keys; *cast* if either side cast it; else *proc*. Rows with no casts and no output on both sides are dropped. Order: reference's share descending, then my share descending, then reference's count descending.

**Total per second** of a side = all output (own and pet) ÷ exposure seconds.

**Rate verdict** (casts only): a = my Σ weight ÷ my minutes, b = theirs ÷ their minutes; none if either minutes is 0. Error = `sqrt(myΣw / myMinutes² + theirΣw² / theirMinutes²)`; distance = (a − b)/error (0 if error 0). Clear only if `a ≥ 1.25·b` or `a ≤ 0.8·b`, and `|distance| ≥ 2`. Level by distance. Sentence: both casts per minute, one decimal. Not used for healers (how often a healer casts depends on the raid).

### 7.6 Uptimes

For each aura identity seen on either side: per pull, stack segments of its tracks up to my/their alive time (count mode for ally buffs = number of allies with it), overlapped with the compared ranges (mine: included intervals, weight 1; theirs: from each step to the next with the step weight; the last step has zero length). Uptime = Σ overlap × weight ÷ exposure; average stacks while up = Σ overlap × weight × value ÷ Σ overlap × weight, only for ally buffs or auras with max stacks > 1, else none.

Kept if the higher uptime ≥ 0.02 and the lower ≤ 0.95. Sorted by `|my uptime − theirs|` descending.

**Permanent split:** a row where one side has ≥ 0.95 and the other ≤ 0.05 is taken out of the table; the aura **names** are listed as "only this player, all the time" — except names that appear in both directions (food and flasks come with different ids but the same name).

### 7.7 Which buffs matter for an ability (relevance)

Works from the casts alone, for any spec. Per side and ability, with **all** casts (weights ignored): own = casts of the ability, other = casts of other abilities; needs at least 5 of each. Healer sides skip enemy debuffs. Per aura identity:

| Quantity | Definition |
|---|---|
| up1, up0 | stack values > 0 among own / other casts |
| p1, p0 | share of own / other casts with the aura up |
| lift | p1 − p0; z = two-share z of (p1, n_own, p0, n_other) |
| many | n_own ≥ 20 |
| always up | max stacks = 1 and (up1 + up0)/(n_own + n_other) ≥ 0.95 |
| consumed | share of own casts that dropped it |
| uses up | consumed × n_own ≥ 2.99, consumed ≥ 0.25·p1, consumed ≥ 2·max(share of other casts that dropped it, 0.05) |
| waits | many: z ≥ 3.5 and (lift ≥ 0.2 or (lift ≥ 0.1 and p1 ≥ 3·p0)); else z ≥ 2.5, lift ≥ 0.4 and at least 3 own casts up |
| avoids | many, z ≤ −3.5, lift ≤ −0.2 |
| shift | (mean up1 − mean up0) / max stacks |
| t | if max stacks > 1 and both up lists have ≥ 3: Welch t of up1 vs up0; else 0 |

Candidate roles (score): uses up → *consumed* (consumed); waits and not always up → *cast with* (lift); avoids and not always up → *cast without* (−0.7·lift); `|t| ≥ 3.5` and `|shift| ≥ 0.1` → *high stacks* or *low stacks* by sign (|shift|·p1). Highest score wins (first in that order on ties). A *cast without* or *low stacks* result becomes *builds* if at least half the own casts gained the aura.

**Ranking for an ability:**
1. Reference's results; mine with score × 0.6 replace the reference's only if higher.
2. Keep score ≥ 0.15 and "changes the ability": with rule data, the aura id's affected-spell list (8.1) must contain the ability name; if the id has no list, it counts if on either side it is the ability's own proc (≥ 3 casts of the ability dropped it, those are ≥ 60 % of all casts that dropped it, and ≥ 50 % of the ability's casts that had it up). Without rule data everything counts.
3. Arrange (shared with 7.10): drop hidden auras; sort by round(score × 100) descending, then role order (consumed, cast with, high stacks, low stacks, builds, cast without; any other role sorts before these), then aura id ascending. Pinned auras (that exist on either side) come first with their score and role if found, else 0 and none. Going down the rest: an aura whose up/down pattern correlates with an already kept one at `|phi| ≥ 0.8` is folded into it (phi over all casts of the side that has both identities, else mine); otherwise kept. Shown = pinned + first 6 kept; the remaining kept are "more".

phi of two auras over n casts: pa, pb = shares with each up; `(both/n − pa·pb) / sqrt(pa(1−pa)pb(1−pb))`, 0 if the root is 0.

### 7.8 Aura comparison at an ability

For an ability and one aura. Only casts with weight > 0. Max stacks = the higher of the two sides' metas (default 1).

Per side:
- n = number of casts; n_eff = Kish of their weights.
- Up share = weighted share with stacks > 0.
- Histogram: weighted share per stack bin (bins below). Damage by stack bin: for casts with attributed hits > 0, unweighted mean amount per bin and count.
- Stacks while up (weighted): mean = Σ s·w / Σ w; n = Kish of those weights; variance = (Σ w(s − mean)² / Σ w) × n/(n − 1) if n > 1, else 0. Mean shown only if max stacks > 1.
- Low share: weighted share of casts with stacks below the low mark.

Low mark: with max stacks > 1, the reference's weighted lower quartile of stacks among casts with the aura up (walk the sorted values accumulating weight; the first value where the running weight exceeds a quarter of the total); the mark exists only if that value is > 1.

Stack bin of s: 0 stays 0; with max stacks ≤ 7 every value is its own bin; else width = `max(2, ceil(max/6))`, values ≥ max go to max, others to `max(1, floor(s/width)·width)`.

**Verdict:**
1. If one side has never had the aura (my side checked first): *same*, saying so.
2. If my n < 5 or their n_eff < 5: *few*, with both counts.
3. Up-share finding: `|my − their| ≥ 0.15` and `|z| ≥ 2` (two-share z with my n and their n_eff) and "own": in the hits view, for *consumed* or pinned auras always; otherwise the difference minus the same difference over all **other** abilities' casts must be ≥ 0.15 in the direction of the difference. Sentence: casts view — how many of my casts were without it (when I have it less) or with it (when more), with the reference's share; hits view — share of hits with it up.
4. Stack finding (casts view only, max stacks > 1, both stack-while-up n ≥ 5): Welch t of the two weighted means; difference ≥ `max(1, 0.08 × max stacks)`, `|t| ≥ 2` and "own" (same rule, against other abilities' stacks-while-up means, with that minimum). Sentence: both average stacks (one decimal); when mine is lower and a low mark exists, also both low shares.
5. No finding → *same*. Otherwise level of the finding with the largest |distance|; sentence = all finding sentences, largest distance first.

### 7.9 Tank hits and mitigation

**Hit rows**, per enemy ability name (moments with weight > 0):
- Per side: n; per minute = Σ weight ÷ exposure minutes; share = Σ weight × unmitigated ÷ the side's Σ weight × unmitigated over all hits; through = Σ weight × taken ÷ Σ weight × unmitigated (none if 0); per hit = Σ weight × taken ÷ Σ weight.
- Kept if the higher share ≥ 0.03. Sorted by reference's share, then mine, descending.
- Verdict: none unless both through values exist, my n ≥ 5 and their Kish n ≥ 5. Per-hit ratio = taken ÷ unmitigated. Welch t of my ratios vs theirs (their n = Kish n); none if the through values differ by < 0.05 or `|t| < 2`. Level by t; sentence: both through percentages.

**Buffs that mitigate an ability:**
1. With rule data, only aura ids in the mitigation list (8.1) are considered.
2. Up share = the higher, over the two sides, of the share of this ability's hits with the aura up; skip below 0.05.
3. Relative through of a hit = its ratio minus the mean ratio of that side's hits of the same ability.
4. Per side, over **all** that side's hits: up and down groups (aura up before the hit or not), each ≥ 3; reduction = mean(down) − mean(up) of relative through; Welch t (down vs up). The side counts if reduction ≥ 0.04 and t ≥ 3. No side counts → skip.
5. Check on this ability only (both sides' hits pooled, plain ratios, groups ≥ 5 each): if that check is possible and its reduction is below 0.02 → skip (e.g. armor does nothing against spells).
6. Score = highest counting reduction × up share; role *less damage*. Several identities with the same aura name: keep the highest score.
7. Arrange as in 7.7 step 3.

The aura comparison (7.8) runs in hits mode (only the up share is judged).

### 7.10 Drill-down and findings per ability

For a cast ability (or hit ability):
1. Relevant auras: 7.7 (or 7.9 for hits), with the user's pins and hides for that ability.
2. SimulationCraft rule (casts only, 8.7), if rules exist for the spec.
3. The rule's auras that are not hidden and not already shown are added with role *condition*.
4. Every shown and condition aura gets a 7.8 comparison.
5. Findings: the rule's verdict (label "timing"); each aura comparison of level strong/likely, except condition auras and auras that are the rule's main reason when the rule has a verdict (label = aura name); the ability's own verdict — rate verdict for casts (none for healers), hit verdict for hits (label "casts" or "damage taken"). Sorted strong first, otherwise in that order.
6. "More" excludes the rule's auras.

**Top findings** (at most 6): first the findings of hit abilities and of cast abilities whose higher share is ≥ 0.01, strong first, up to 6; then those of minor cast abilities; take the first 6 of the concatenation.

### 7.11 Whole-comparison flow

1. Pull pool (11.4) → my pulls. My requests: per pull my name, server, role. Reference: a top player → one request for their kill with **my** role; a raid member → per pull their name, server and role.
2. Pair each of my logs with its counterpart. Usable pairs: both loaded, comparable, my alive > 0; sorted by pull number. Comparable: same spec — spec ids equal or either 0; other-spec mate — my log's spec matches my spec id (or either is 0) and theirs matches the mate's.
3. Counted separately for notes: failed pairs (my failure, else theirs), pairs of another spec, pairs still loading.
4. Sides: output role = my role; for an other-spec mate: healer if both are healers, else dps. Casts sides are built with the output role. Tank and not other-spec → also hits sides. Other-spec mate and both healers → also damage sides for a DPS figure.
5. Segments (7.4) for the chosen phase; align casts; align hits and damage sides with the casts' Bloodlust decision.
6. "All heart windows" mode: for each heart number present, align with only that number; keep those with segments; each gives its own total per second.
7. If Bloodlust is left out: heart numbers that have segments with Bloodlust included but none with it left out are reported (Bloodlust covered that whole window).
8. Ability rows, hit rows, uptimes (not for other-spec mates), totals per second.
9. Rules (8) when the rule file of my class is loaded and the opponent is not an other-spec mate; drill-downs for every cast row and every hit row.

### 7.12 Omnium Folio (rulings compare 9)

Logs do not record Folio picks (combatant info has no Folio; its power sets are empty), so a rune counts as picked when something of it shows in a cast log: damage, healing or an aura. Runes are matched by ability name, so new spell ids still match.

Rows (12.1.7), names in logs "Rune of <name>": Core — Void-Touched Orbs (also the buff "Void-Touched Orbs"), Unleashed Fire · Defensive — Self-Mending, Void-Tainted Shell, Lynxlike Reflexes · Lingering · Stat — Critical Power, Burning Haste, Masterful Cunning, Versatile Warrior ("Rune of the Versatile Warrior") · Amplifier — Overload, Residual Energy, Echoes · Critical Mass. Rune of Empowerment leaves nothing in logs and is not listed. Other "Rune of" names (death knight runes) are not Folio runes.

Per player over their cast logs: per rune the pulls it showed in; damage share = its damage over all damage in those logs, healing share likewise (healing exists only for healers), each only when > 0; when neither, own-aura applications per minute alive (sum of `aliveUntil`). Its spell for the tooltip: an id of it with damage or healing, else one with an aura, "Rune of" names first; the Wowhead id of the rune when it never showed. Row status: seen (any rune, most pulls first); for the amplifier "Overload or Residual Energy" when Echoes never showed but some rune did (neither has events of its own); else not seen. Seen in logs of 2026-12: rune damage in raids is tiny (Void-Touched Orbs 0.06 % of an arcane mage's damage); the stat procs come 2–3.5 times a minute.

---

## 8. SimulationCraft judging

The idea: a log shows buffs and debuffs, but not cooldowns, resources or the number of enemies. A priority list line is reduced to what **auras** must be up for the cast; everything the log cannot tell counts as fulfilled. Only casts that are certainly against the list stand out.

### 8.1 Rule data

Per class: game version; affected-spell lists (aura id → names of spells it changes); per spec with a priority list: actions (spell token → list of condition texts, one per line that can cast it; an empty text always holds) and constant variables (name → expression text). Plus one list of aura ids that reduce damage taken (all classes together). The data is generated (section 9) and is GPL-3.0 data from SimulationCraft. A class without a file has no rules; a spec without a list (most healers) has affected-spell and mitigation data but no rules.

**Token** of a name: lower-case; drop every character except a–z, 0–9, space, underscore, dash; trim; each run of spaces/dashes becomes one underscore ("Arcane Missiles" → `arcane_missiles`).

### 8.2 Build (per player)

- Talent points per token: over every entry of the tree, add that player's points for the entry (0 if not taken) under the token of the entry name. Only if the tree is known and the player has talents; otherwise no talent is known.
- Hero tree: as in section 4 (hero tree of a pick set).
- Constants: `fight_remains` = 1000, `target.time_to_die` = 1000 (nobody can know when a wipe is called), `gcd` = 1.5, `gcd.max` = 1.5. `talent.X`, `talent.X.enabled` → 1 if points under X > 0 else 0; `talent.X.rank` → the points; unknown X → unknown. `hero_tree.X` → 1 if the token of the player's hero tree is X, else 0; unknown without a hero tree. Anything else → unknown.
- Variables: the spec's constant variables.
- Known auras: (buff or debuff, token) pairs that occur on either side: token of the aura name for own buffs and enemy debuffs (ally buffs are not used), plus `bloodlust` for any Bloodlust-like own buff.

Both players use **my spec's** list, each with their own build.

### 8.3 Expression language

Tokens (whitespace between them ignored): numbers (digits with optional decimal part, not directly followed by a letter, digit, underscore or dot); identifiers (letter or underscore, then letters, digits, underscores, dots, colons); operators `<=`, `>=`, `!=`, `!~`, `<?`, `>?`, `%%` and single `| ^ & = < > ~ + - * % ! @ ( )`. Any other character → not an expression.

Binary levels from loosest to tightest, all left-associative: `|`; `^`; `&`; comparisons `= != < <= > >= ~ !~`; `+ -`; `* % %%`; `<? >?`. Primaries: parenthesised expression; prefix `! - + @` applied to a primary; number; identifier; identifier directly followed by `(` = function applied to the following primary (e.g. `floor(…)`). All tokens must be used, else not an expression.

**Constant value** (null = unknown): number → itself; identifier → build constant, else if it is `variable.<name>` with a known variable → value of that variable's parsed text (nesting limit: 32 levels, a variable costs 8); prefix: `!` → 1 if 0 else 0, `-`, `+`, `@` = absolute, `floor`, `ceil`, others unknown; `&` → 0 if either side is 0 (even if the other is unknown), unknown if either unknown, else 1; `|` → 1 if either side is known non-zero, unknown if either unknown, else 0; `+ - *`; `%` = division; `%%` = remainder; `<?` = maximum; `>?` = minimum; comparisons → 1/0; `^`, `~`, `!~` → unknown.

### 8.4 From expression to condition

A condition is: true, false, a **leaf** (buff or debuff, token, min stacks, max stacks; max may be infinite; "0..0" = not up), all-of, or any-of.

*Aura value*: an identifier `buff.T.P`, `debuff.T.P` or `dot.T.P` (kind buff for `buff`, debuff otherwise) whose (kind, T) is a known aura. Unknown auras are not aura values.

*Stacks compared with n* (op, n): `>` → at least floor(n)+1; `>=` → at least ceil(n); `<` → 0 to ceil(n)−1; `<=` → 0 to floor(n); `=` → exactly n; `!=` → at least 1 if n = 0, else true. A range whose max is below max(min, 0) is false; a range 0..infinite is true; min is raised to 0.

*Condition of e, wanted w* (depth limit 8, beyond → true):
1. Constant c → true if (c ≠ 0) equals w, else false.
2. Aura value: up = w, inverted when the property is `down`. Properties `stack`, `react`, `up`, `down`, `ticking`, `remains` → up ? at least 1 : not up. `at_max_stacks` with w → at least 1. Any other property → true.
3. Other identifier: a known `variable.<name>` → condition of its parsed text (depth + 1); else true.
4. `!x` → condition of x with not-w. Other prefixes → true.
5. `a & b`, `a | b`: conditions of both with the same w; combine with all-of when (op is `&`) equals w, otherwise any-of (De Morgan).
6. Comparison (`= != < >= > <=` only; others → true): op as written if w, else its inverse (`=`↔`!=`, `<`↔`>=`, `>`↔`<=`). Exactly one side must be an aura value (else true); if it is on the right, mirror the op (`<`↔`>`, `<=`↔`>=`). n = constant value of the other side. Then: property `stack`/`react` → unknown n → true, else stacks compared with n. Property `remains`: op `>`, or `>=` with n ≠ 0 (including unknown) → at least 1; n = 0 with `=` or `<=` → not up; otherwise true. Other properties → true.

*Condition of an ability*: token of the ability name; not in the actions → no rule. Otherwise any-of over its lines: empty line → true; unparsable → true; else condition with w = true. A final result of true or false → no rule (it always or never casts it).

### 8.5 Simplification

- Any-of: flatten nested any-ofs; a true part → true; false parts dropped; a leaf joins an existing leaf of the same aura when their ranges touch or overlap (`a.min ≤ b.max + 1` and `b.min ≤ a.max + 1`), widening it; a join that covers 0..infinite → true. Then drop parts implied by another top-level leaf of the same aura that contains their range (a leaf; an all-of with any implied part; an any-of whose parts are all implied). Empty → false; one part → that part.
- All-of: flatten; a false part → false; true parts dropped; a leaf intersects an existing leaf of the same aura; an empty intersection → false. Empty → true; one part → that part.

### 8.6 Evaluating a cast

- Holds: true/false as is; all-of every; any-of some; leaf → stacks known? `min ≤ stacks ≤ max` : true (unknown is given the benefit of the doubt).
- Stacks of a leaf at press time p with lead L: buff → the highest *stacks before p with lead L* over this pull's tracks of that token (0 if none); debuff → same over tracks on the cast's target; debuff and the cast has no target → unknown.
- Press time p = the cast's start if it has one, else its time.
- A cast **follows** the rule if the rule holds at any of the leads **400, 200, 15, 0 ms** (buttons are pressed up to 0.4 s early and presses queue).
- A cast that does not follow it is **broken**; its blame (with lead 15): the leaves that do not hold; of those, the ones whose replacement by true alone makes the whole rule hold; if there are none, all the failing leaves.

All casts of the ability are evaluated, whatever their weight.

### 8.7 Rule comparison and verdict

Per side with a rule: casts of the ability with weight > 0; followed = 1 − (Σ weight of broken) ÷ Σ weight (1 if no weight); n = Kish of the weights.

Main reason: over my broken counted casts, count each blamed leaf once per cast; the most frequent (first on ties).

Verdict only if both sides have a rule, a main reason exists, both n ≥ 5 and the reference followed ≥ 0.5 (if not even the reference follows it, the rule is suspect). p = my broken share, q = theirs; z = two-share z (my n, their n). None if `p − q < 0.1` or `z < 2`. Level by z. Sentence: my broken share, how they were pressed (the broken-leaf description; if the main reason covers less than 90 % of my broken casts, "at the wrong time, mostly …"), the reference's share, and the rule text.

Also produced: each side's rule text and followed share (texts can differ because of talents), the set of broken casts of both sides, the aura identities the rule looks at (for each leaf: among identities of either side whose token matches, the one up at the most casts of both sides), the identities of the main reason.

Display names in rule texts: `bloodlust` → "Bloodlust"; else the name of the matching identity as above; else the token with underscores as spaces.

### 8.8 Wording (meaning only)

- Leaf: min 1, no max → "<aura> up"; min > 1, no max → "at least n"; 0..0 → "no <aura>"; 0..m → "at most m"; n..n → "exactly n"; otherwise "n–m". All-of joined with "and", any-of with "or"; nested groups in parentheses.
- Broken leaf (how the cast was): without it / with fewer than n / with it up / with more than m / without exactly n / without n–m.

---

## 9. Rule generator (`npm run update-rules`, `tools/simc`)

Run by hand after a game patch. About 20 MB of downloads. Optional argument: a local folder holding the files (looked up by file name) instead of downloading.

**Source:** `https://raw.githubusercontent.com/simulationcraft/simc/midnight/` — branch `midnight`. Per class: `SpellDataDump/<class>.txt` and per spec `ActionPriorityLists/default/<class>_<spec>.simc`; class = class name lower-cased without spaces (`deathknight`), spec = spec name with an underscore between a lower-case and an upper-case letter, lower-cased (`beast_mastery`). The current data says game version 12.1.7.71423 (commit `1b05a81`).

| Class | Specs with a list |
|---|---|
| DeathKnight | Blood, Frost, Unholy |
| DemonHunter | Devourer, Havoc, Vengeance |
| Druid | Balance, Feral, Guardian |
| Evoker | Augmentation, Devastation |
| Hunter | BeastMastery, Marksmanship, Survival |
| Mage | Arcane, Fire, Frost |
| Monk | Brewmaster, Windwalker |
| Paladin | Protection, Retribution |
| Priest | Shadow |
| Rogue | Assassination, Outlaw, Subtlety |
| Shaman | Elemental, Enhancement |
| Warlock | Affliction, Demonology, Destruction |
| Warrior | Arms, Fury, Protection |

A spec whose parsed list has no actions stops the run with an error.

### 9.1 Spell data dump

1. Remove carriage returns and every ` (desc=…)` annotation.
2. Split into spell entries at lines starting with `Name`, spaces, `: `. Header: name, `(id=N)`, the rest; *passive* if the rest contains the word `Passive`. Lines are "fields" of the form `Label<spaces>: value`.
3. Version: the number after `World of Warcraft `.
4. Known spell names = unique names of non-passive spells with at least 4 characters.
5. For every non-passive spell with a `Duration` field:
   - Affected spells: every line `<spaces>Affected Spells: …`, items "name (digits)" separated by ", " (names may contain commas). More than **30** → cleared.
   - Tooltip: the `Tooltip` field text up to a blank line, the next field line (capital letter, words, spaces, colon) or the end. For each known name other than the spell's own: its first occurrence in the tooltip counts if the characters before and after (space beyond the edges) are neither word characters nor apostrophes. Added after the affected spells (the description is not used: it names what creates the aura too).
   - Non-empty → affected-spell list for that id.
   - Mitigation: split into effects at lines starting `#<digits> (id=`. Base value = `Base Value: x` (0 if absent). The spell reduces damage if an effect has one of `| Absorb Damage`, `| Absorb Overkill`, `| Modify Armor%`, `| Modify Armor by`, `| Increase Armor`, `| Modify Dodge%`, `| Modify Parry%`, `| Modify Block`, `| Add Block Value`, `| Modify Critical Block`, `| Modify Spell Block` with base ≥ 0, or one of `| Modify AoE Damage Taken%`, `| Modify Damage Taken% (87)`, `| Modify Damage Done% (79)`, `| Modify Damage Done% to Caster` with base < 0.
6. Fillers (spells that can always be cast): castable = non-passive with a `Class` and a `GCD` field. Limited names = castable names having a `Cooldown` or `Charges` field, or a `Resource` field that does not mention Mana. Fillers = tokens of castable names not limited. (Enemies may have spells of the same name; those lack `Class`.)

### 9.2 Priority lists

1. Lines (trimmed) of the form `actions=…`, `actions+=…`, `actions.<list>=…` or `actions.<list>+=…`; no list name = the default list. Other lines are ignored.
2. The value splits at `/` into entries (empty ones dropped); an entry splits at `,`: the first part is the action (trimmed), the rest are options `key=value` split at the first `=` (parts without `=` are ignored). For actions ending in `sequence`, the `name` option is `name:spell:spell…`; the spells after the first part form the sequence.
3. Not spells: potion, use_item, use_items, variable, cycling_variable, snapshot_stats, auto_attack, auto_shot, wait, pool_resource, cancel_action, cancel_buff, invoke_external_buff, call_action_list, run_action_list, sequence, strict_sequence, flask, food, augmentation, retarget_auto_attack, stop_moving, start_moving.
4. *A list ends* (nothing after a call to it is reached) if its last entry has no `if` and no `moving` option, the list is not already on the path, and either the last action is a filler, or it calls/runs a list that itself ends.
5. Walk from the default list with condition "" and path [default]. For each entry: its condition = the reached condition combined with its `if` (both non-empty → `(a)&(b)`, else whichever is non-empty). Each spell of the entry (its sequence if any, else the action unless it is not a spell) gets that condition appended to its list. If the action is a list call (ends with `_action_list`) to a list not on the path: walk that list with the entry's condition. Then, if the action is `run_action_list` or the called list ends: with no `if`, stop walking the current list; with an `if`, the reached condition becomes reached combined with `!(<if>)`.
6. Variables: over all lists (precombat included), group `variable` entries by `name`. Keep a variable only if it is defined exactly once, with `op` absent or `set`, a `value`, and no `if`.

The precombat list is only read for variables (the walk starts at the default list).

### 9.3 Output

Per class: version, affected-spell lists (aura id → spell names in the order found), per spec the actions (token → condition texts in walk order) and variables. Plus the sorted unique list of damage-reducing ids over all classes. The old files were compact JSON with a final newline; the new format may differ (parity is by verdict, architecture 10.3). The run prints per class the number of affected-spell lists, specs and game version, and the number of mitigating ids. The architecture also asks the new tool to emit data for the defensive catalog cross-check (see Open items).

---

## 10. Survival comparison of two raid members of different specs

Shown instead of ability tables when the mate plays another spec. Uses the usable pulls of 7.11 (whole pulls, independent of the compared window).

**Survival** (needs the raid deaths of the log, 2.8):
- Time alive: mean of alive time per pull.
- Died before the other: pulls where my alive < theirs (strictly), and vice versa.
- Died early: pulls where the player is among the first **4** deaths of that pull.

**Cooldowns** (per pull = total ÷ number of pulls):
- Own defensives: walk the log's casts in order; count a cast if its ability name is a trackable personal defensive (the catalog's personal defensives minus those excluded from "ready" checks, see `encounter.md`), except Lay on Hands on a target other than the player (`"<player id>.0"`; no target counts). A repeat of the same name within 1000 ms of the last **counted** use (Alter Time: 10 000 ms, as it is pressed again to return) is not counted.
- Health potions and Healthstones: the report's consumable counts of the player in those pulls.
- Danger not answered: the report's survival records of the player in those pulls with `deathsBefore ≤ 4`; count, and how many had nothing used although something was ready.

---

## 11. Screens

Three views share one picker card: **Talents**, **Similar player**, **Casts & buffs**.

### 11.1 Picker card

- Title: choose a player, or "me vs. the top N" / "me vs. mate".
- Log select (only with several logs open, e.g. all raid nights): date and log name. Changing it keeps the player name and clears the rest.
- Pull select: pull number, duration (m:ss), kill or boss %, a marker on the longest pull. Defaults to the longest.
- Player chips in three rows (tanks, healers, damage), each sorted by class then name: class colour, name, spec (spaced: "Beast Mastery").
- If the chosen name is not in this pull: a warning.
- Opponent row: "top N" (default), chips for raid members of the same spec, and a grouped dropdown (by role) of all other raid members (name, spec and class).
- With the top list: a line saying which list it is (spec, class, Mythic, ranked by DPS/HPS), the day it was saved (day and short month) and how many days it is kept (`max(1, ceil((expires − now) / 1 day))`), and a button that reloads the list from Warcraft Logs.

States: no log open; roster loading / error; top list loading (not for other-spec mates) / error; empty top list (nobody of this spec has killed the boss on Mythic yet).

### 11.2 Talents

Needs the tree (from the top-list request, also when comparing with a same-spec mate). With an other-spec mate: an explanation that talents compare only within a spec. Empty states: tree unknown; I have no talents in this pull; the mate has none.

- Three KPI tiles: my hero tree (top list: how many of the list share it and the others with counts; mate: their hero tree; good tone if at least half share it); same build (count of the list with exactly my spec and hero talents / yes or no for a mate); number of differences, split into spec+hero and class.
- Differences table (missing, unusual, other points, in that order): talent (icon, name, Wowhead link), tree (hero tree name or class/spec), kind of difference, my points / max, list average with one decimal (mate: their points) / max, and for the list the pick rate.
- Tree view: class tree, my hero tree only, spec tree. Positions from Raidbots coordinates (600 units between neighbours) at 46 px per column and 56 px per row; lines from each node to its `next` nodes in the same view. Each node shows the option I took, else the option with the highest pick rate (first on ties); border colour by node verdict (dashed for missing), greyed if I did not take it, other options as small grey icons; below it the pick rate (list mode only). Tooltip: taken or not, points if multi-point and taken, and the list share (or whether the mate took it). Legend explains the colours.

**Omnium Folio** (any spec, also an other-spec raid member; 7.12), below the talents: my cast log of the selected pull and, for a raid member, theirs in the same pull, or for a chosen top player, theirs of their kill (no top player chosen: my column only, with a line saying to pick one). A loading line while they load; my log failing hides the card, theirs failing leaves my column. One line per row with my picks and theirs (icon, name with Wowhead tooltip, then "x% of damage" / "of healing" with two decimals under 1 %, or "n procs a minute"); "Overload or Residual Energy" and "not seen" explain themselves on hover (defensive runes only show when they trigger; Self-Mending heals are only kept for healers). A "differs" pill marks a row where both are seen with different first picks, or where one is seen and the other is "Overload or Residual Energy". Footnote: Empowerment leaves nothing in logs; damage dealers got fewer rune procs than tanks and healers until the hotfix of 8 December 2026. Hidden when neither shows a rune.

### 11.3 Similar player

- Against the top list: three suggestion cards (first marked as suggested): name, region, score %, rank, amount (in thousands) with unit, kill duration, badges for same items x/y, trinkets x/2, item level difference with sign, stats % or "no stats", talents %. A dropdown offers any non-anonymous list entry (rank, name, amount). Selecting sets the opponent for all views.
- Gear table (also for a mate): one row per compared slot in slot order, shown if either has an item there; same item id on both sides is highlighted. If the reference wears the same ring or trinket in the other slot (their two items differ and my first matches their second, or my second matches their first), their two are swapped for display. Link to the reference's pull on Warcraft Logs. If I have no gear: empty state.
- Stats table: item level, Crit, Haste, Mastery for both and the difference (my − theirs, with sign). Hidden if either has no stats; for a top player the stats come from the suggestion (none if they are not among the 15).

### 11.4 Casts & buffs

Controls:
- **Pull pool**: this pull (marked if it is the longest); the longest 5 (default; pulls of ≥ 60 s by duration); all pulls ≥ 60 s (raid members only, with the count); best pull (top player only, while it is being looked up or once found: 2.8 with my spec id and role). An unavailable best pull falls back to the longest 5; an empty pool falls back to this pull. While the best pull is being looked up, a loading state is shown.
- **Phase** (only if any pull of the report has heart windows): whole fight; all heart windows; and, with more than one, each heart window by number.
- **Bloodlust** toggle showing whether it is left out; clicking sets the opposite explicitly (until then automatic, 7.4).

Header: what is compared (pull or N pulls; which heart window(s); against the kill of rank N, or pulls both were in), at the same times of the fight (for a top player's whole fight: up to the compared window as m:ss) or after the window starts, only while alive. Big numbers: both totals per second (HPS for healer output, else DPS); for two healers of different specs also both DPS. With DPS a note that this is all damage to all enemies, more than Warcraft Logs shows (it credits Augmentation Evokers and discounts some adds).

Notes (warnings): different roles; best pull lookup failed; N pulls still loading; N pulls left out (failed or not present); N pulls left out (other spec); heart windows lost to Bloodlust; the top player died at m:ss so nothing later is compared (whole fight only).

Sections, in order:
1. Heart table (all heart windows mode with more than one window left): per window number — my pulls compared, compared time in whole seconds (my exposure), both totals per second, difference `mine/theirs − 1` as a signed whole percent ("–" if theirs is 0). Clicking selects that window.
2. Biggest differences: the top findings (7.10); each shows the ability and the sentence; clicking opens that ability's row (hit table if it is a hit finding) and scrolls to it.
3. Hits taken (tanks, same spec): rows of 7.9 with hits/min (one decimal), share that got through (%), per hit; expandable drill-down; up to three finding labels per row (colour by level, full text on hover). Empty state if no rows.
4. Survival and cooldowns (other-spec mate): section 10.
5. Casts and damage/healing (same spec): ability, casts/min (casts only, one decimal), share (one decimal %), per second, per cast (casts only, "–" when share is 0 or none), overheal (healers), finding labels. Proc and pet rows are labelled and cannot be opened. Minor rows (higher share < 0.005, higher per-minute < 0.5, not open) are hidden behind a toggle that says how many. One row open at a time.
6. Uptimes (same spec): first 15 rows, toggle for all; aura, where (enemies/allies), uptime %, stacks while up (one decimal; for ally buffs the number of allies); lines listing auras only one of them had all the time. Hidden if nothing to show.

Empty states: nothing usable (all failed → the first error; else the player or one of them played another spec); never alive at the same time / nobody alive in the chosen heart window(s); the top player's log failed (error with their name).

**Ability drill-down** (opened row):
- Findings of the ability, each as clear (strong) or likely.
- Rule box (when a rule exists): each distinct rule text with the sides that have it, and each side's followed share.
- Buff table: shown comparisons, condition auras, and optionally "more" (from 7.7) or "all" (every aura identity of either side not yet shown that was up at any cast of the ability, by name), compared with 7.8. Columns: aura (icon, name, role badge, "on the target"/"on the ally", "+N that go with it" with their names), up share at the moments, mean stacks (only max stacks > 1), stack distribution bars (only max stacks > 1), number of moments, pin and hide buttons.
- Expanded aura row: legend; cast strip; damage by stacks (casts, max stacks > 1, not a condition aura, at least two bins: per-cast amount per bin and side, count on hover); both cast lists.
- No aura rows: if neither side has 5 counted moments, the cast lists without an aura; otherwise a line that no buff clearly changes when or how it is cast (hits: reduces its damage).
- Buttons: more buffs (count), all buffs / only relevant, and one "show again" per hidden aura that exists.

**Cast strip** (SVG, 1000 wide, 116 for labels, 26 per lane): end = max(compared window, 1000 ms); `x(t) = 116 + min(t, end)/end × 876`. One lane per segment, mine first, then theirs (a counterpart used by several of my segments once). Labels: mine "pull #n" (with several heart windows: pull name and heart number), theirs a name shortened to 8 characters plus pull name and heart. Lane span: segment start to start + length (whole pull: to end). Per lane: a line up to min(alive, span end); Bloodlust bands clipped to the span; thin marks at phase changes strictly inside the span; a death mark if the player died within the span; a tick per moment of the ability in the span, coloured red without the aura, amber below the low mark, else the side colour — or, for condition auras, red if broken by the rule, else the side colour; ticks with weight 0 faded. Tooltip: time, stacks, wrong time, not compared. Time grid every 5 s (end ≤ 2 min), 60 s (≤ 6 min), else 120 s.

**Stack bars**: one bar pair per bin present on either side, mine upwards, theirs downwards, heights relative to the largest share (at least 0.01); first and last bin labelled; tooltip per bin with both shares ("from n stacks" for grouped bins).

**Cast list** (per side): moments of the ability inside the compared segments (weight-0 ones included, faded, with a hint). Sort: by time (default) or weakest first (only with an aura: counted ones first, then fewest stacks — or broken first for condition auras). First 25, toggle for all. Columns: time (m:ss, plus pull name), the aura's stacks (number if it stacks, else yes/no; coloured like the strip, plain for condition auras), timing (ok / wrong, when a rule exists), other shown auras up at that moment (icons, stacks on hover), amount (compact; "–" without attributed hits), link to Warcraft Logs.

### 11.5 Formats and links

- Time m:ss (floor). Compact amounts: ≥ 1e9 two decimals "b", ≥ 1e6 two decimals "m", ≥ 1e4 whole "k", ≥ 1e3 one decimal "k", else whole. Percent = rounded whole percent. Ordinals for heart numbers.
- Icons: `https://wow.zamimg.com/images/wow/icons/medium/<icon lower-cased, without .jpg>.jpg`; a neutral placeholder if empty or the image fails.
- Talent links: `https://www.wowhead.com/spell=<spellId>` (no link without a spell id); Wowhead's tooltip script `https://wow.zamimg.com/js/tooltips.js` is loaded once, with link colouring, icons and renaming turned off.
- Reference's pull: `https://www.warcraftlogs.com/reports/<code>#fight=<fightId>`.
- A moment: `https://www.warcraftlogs.com/reports/<code>#fight=<fightId>&type=<casts | damage-taken>&source=<player actor id>&view=events&start=<max(0, a − 3000)>&end=<a + 3000>` with `a` = fight start (ms since log start) + `t`.
- The two sides have fixed, colour-blind-safe colours used in every chart, legend and value pair; amber = weak, red = without / wrong; Bloodlust as a light blue band. New colour values.

### 11.6 Preferences

Pinned and hidden auras are stored in the browser's local storage, per class-spec and ability name (hits use the ability name with a hit prefix so they do not mix with casts). Pinning an aura removes it from hidden and vice versa; toggling again removes it. If storage fails, preferences last until the page is closed. The new app may use its own storage key (5190 is another origin anyway).

### 11.7 Loading behaviour

- A request result is only shown for the selection it was made for; while a new one loads nothing stale is shown.
- Cast logs are requested at most 3 at a time, remembered for the page session (a failed one is forgotten so it can be retried), and appear as they arrive; the analysis waits for SimulationCraft rule data while it loads.
- The best pull of a live log keeps the previous answer while a new one loads.
- State resets (pool, phase, Bloodlust, open rows) when the log, player, player spec, opponent, mate spec or top player's kill changes.

---

## 12. Parity notes

- Server: for the saved compare answers, same casts (time, start, ability, target), aura events (time, type, aura, stacks, source, target, kind, order), damage/healing/hit tuples, buffs at the pull, alive time, phases and the set of named abilities.
- Logic: for the same cast logs, the same weights per moment, the same rows, and the same verdict level per finding and the same broken set per rule (architecture 10.3). Sentences may be worded differently.
- Generator: on the same downloaded SimulationCraft files, the conditions must lead to the same broken casts.

---

## 13. Open items

1. **Heart windows of a top player's kill.** `compareWindows` only works on my own report; for another log the server needs the boss's window rule (2.7: buff ids 1299526 then 1286860, 21 s fallback). Checked: old server imports the Ula'tek rule directly. Needs a boss-module hook on the server side (e.g. a window request plus rule in the engine half) so Compare stays boss-free.
2. **Trackable personal defensives** (section 10) are matched by ability name in the old app (catalog set minus the "not counted as ready" set, plus the Lay on Hands and Alter Time special cases). The new catalog is id-keyed; `encounter.md` must expose the same set, or parity on the defensives-per-pull row breaks.
3. **Defensive catalog cross-check output** of the generator (architecture 7) has no old behaviour; what to emit is not specified here.
4. **Branch `midnight` is not pinned** to a commit; regenerated rules can change silently. For parity, run old and new generators on one downloaded folder.
5. **No paging** for raid deaths, CombatantInfo (limit 10 000, whole log) and heart buff events (limit 1000). Kept for parity; unlikely to matter.
6. **Unknown ability names** differ in the old app: moments use a placeholder made from the id, damage totals use the bare id, so such a cast and its damage would land in different rows. Only happens when the log's ability list lacks an id. Suggest one placeholder in the new app and accept the difference.
7. **Ordinal suffix**: the old app uses "st/nd/rd" only for 1–3 and "th" for everything else, so 21, 22, 23 come out wrong. Heart numbers are small; the new app may do it properly.
8. **Stats for a chosen top player** who is not among the 15 suggestions are never loaded, so the stats table is hidden. Behaviour as found; the user may want it loaded on demand.
