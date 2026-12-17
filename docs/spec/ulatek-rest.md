# Ula'tek — heart windows, Phase 2, Phase 3, egg damage, and the generic mechanic builders

Behaviour spec for the engine side of these mechanics. Written 2026-12-09 from the old app at commit `b9d6de8`. Screens are covered by `screens.md`; only what the screens derive from these records is summarised here (section 9) so the engine keeps everything they need.

Vocabulary as in `docs/architecture.md`: encounter, attempt (pull), roster, player id, moment (`pull`, `t` = ms since pull start, `deathsBefore`). "Log time" means the absolute timestamp Warcraft Logs (WCL) puts on an event; `t` = log time minus the pull's start time.

Conventions used throughout:

- **Player** means a roster actor of WCL type `Player`. **Pet credit**: a source that is not a player counts as its owner when the actor has a `petOwner` that is a player (one level only); otherwise it counts as nobody.
- **Hit** means an event of type `damage` that is not a tick (`tick` absent or false), unless a rule says ticks count.
- **Dead at a time**, **deaths before a time**, **died between two times**, the pull's two tanks and their order, and the interrupt kit of a player are attempt/roster questions specified in `encounter.md`. Summary where it matters here: deaths are player `death` events, de-duplicated by (player, log time); "deaths before T" counts those strictly before T; "dead at T" = the player has a death strictly before T and no sign of life in (that death + 1000 ms, T].
- **Lethal hit**: the hit has `overkill` > 0, or its target has a death within 50 ms either side of the hit (inclusive).
- All intervals are inclusive at both ends unless written as half-open `[a, b)`.
- Damage tables are WCL `table` requests with `dataType: DamageDone`, `hostilityType: Friendlies`, one fight, a start and end time, optionally `targetID` (the report actor id of an NPC). An answer's entries give an actor id and a `total`; entries without an id or with `total` ≤ 0 are dropped; totals are rounded to whole numbers (half up). Only entries whose id is a player are used. The query semantics (what WCL folds into an entry, pets, support damage) are whatever WCL returns for that request; see `wcl.md`.
- "The report actor of NPC game id G" = the first actor in the report's master data whose `gameID` is G. If none exists, that NPC is "not in the log".

---

## 1. Ula'tek facts

### 1.1 Encounter and phases

| Fact | Value |
|---|---|
| Encounter id | 3492 |
| Difficulty | Mythic (5) |
| Boss NPC (boss health at a phase change, burn target) | Ula'tek, game id 257758 |
| Heart NPC | Venomous Heart, game id 267460 |
| Wardens (Phase 2) | Doomscale Warden, game id 264045 (two at a time; told apart by WCL instance number) |
| Second tank target (tank signals only) | NPC named "Gore Rattle" (matched by name; no game id is used) |

Phases, in order, with the ids WCL uses in a fight's `phaseTransitions`:

| Key | WCL id | Meaning |
|---|---|---|
| `p1` | 1 | Phase 1 |
| `p2` | 2 | Phase 2 (Wardens) |
| `intermission` | 3 | Intermission (soaks) |
| `p3` | 4 | Phase 3 (burn) |

"Phase X start" of a pull = the `startTime` of the first entry in the fight's `phaseTransitions` with that id; a pull without such an entry did not reach the phase. "Phase X window" of a pull = from phase X start to the earliest `startTime` among the pull's other transitions (other id) that is later than phase X start, or the pull end if there is none; used half-open, `[start, end)`.

### 1.2 Boss-level lists (section 5.4 contract)

- **Tank signals** (detail in `encounter.md`): melee hits (ability id 1) from NPCs named "Ula'tek" or "Gore Rattle"; tank-only abilities Stone Venom 1298417 and Stone Venom (damage) 1298418.
- **Unavoidable raid damage** judged by core/survival: Mephitic Thrash 1296301, Spectral Coils damage 1287265, Putrid Membrane damage 1308275, Necrotic Vapors 1286835, Rage of the Shackled damage 1307367, Blight Vein damage 1317955.
- **Tank hits** for core/healing come from the `tankDuty` mechanic (Stone Venom stacks 1298417 `applydebuff`/`applydebuffstack`, and Mother's Wrath damage 1298369); grouping rules are in `ulatek-p1.md`.
- **Avoidable damage** (no defensive expected) declared by the mechanics in this file: Falling Debris 1286885 (heart); Acidic Burst 1301800, Acidic Expulsion 1313531, Petrifying Sting 1303414, Virulent Spit 1302982 (Phase 2); abilities whose name contains "serpent's bite" or "volatile purge" (Phase 3). The P1 mechanics declare more (Caustic Waves, Noxious Splash, Rancid Yolk, Rattler Slam; see `ulatek-p1.md`).

### 1.3 Abilities used in this file

| Ability | Id | Used by |
|---|---|---|
| Venomous Heart (buff on the boss while the heart is exposed) | 1299526 | heart windows |
| Rage of the Shackled (buff; fallback for heart windows) | 1286860 | heart windows |
| Falling Debris | 1286885 | heart (debris counts), avoidable list |
| Grasping Fangs (debuff on a player; its removal = a broken fang) | 1311611 | Blight Vein overlaps |
| Malice (Warden cast to interrupt) | 1290779 | Malice interrupts |
| Malice damage | 1290991 | damage of a Malice that went off |
| Acidic Burst / Acidic Expulsion / Petrifying Sting / Virulent Spit | 1301800 / 1313531 / 1303414 / 1302982 | P2 avoidable |
| Vicious Echoes (P3 cast to interrupt; known by name only) | name contains "vicious echoes" | Echo interrupts |
| Anguished Cry (P2 Doomscale cast to interrupt; known by name only) | name contains "anguished cry" | Anguished Cry interrupts |
| Doomscale Shell (big egg carried in P2) / Noxious Shell (small egg) | 1300312 / 1307612 | P2 egg carries |
| Serpent's Bite, Volatile Purge (known by name only) | name contains "serpent's bite" / "volatile purge" | P3 avoidable |
| Melee | 1 | excluded from heart switch detection |

Name matching: the ability's name from the report's master data, lower-cased, contains the given lower-case part. Abilities matched by name are requested by resolving the name parts to ids through the master data (`abilityNamed` request, `wcl.md`).

### 1.4 Egg NPCs (egg damage)

| Phase | NPC | Game id |
|---|---|---|
| P1 | Blightscale Spawn | 265644 |
| P2 | Blightscale Spawn (a different NPC with the same name) | 268121 |
| P2 | Blightscale Clutch | 263535 |
| P3 | Slithering Clutch | 271194 |

---

## 2. Generic builders (`kit/`)

Four builders, each configured in a few lines by a boss. Each returns its own record type. Records are produced pull by pull in pull order, and inside a pull in the order described. Every record that happens at a moment carries `{ pull, t, deathsBefore }` and player ids, never names.

### 2.1 Avoidable hits

Configuration: a list of ability ids and/or a list of lower-case name parts.

Declares: an `ability` event request for the ids, an `abilityNamed` request for the name parts, and the same ids/parts as avoidable (section 5.4).

For every pull, every hit in the pull's events (ticks excluded) whose target is a player (pets are not players) and whose ability id is in the list or whose name contains one of the parts produces one record:

| Field | Value |
|---|---|
| moment | the hit's time; `deathsBefore` at that time |
| player | the target |
| ability | the ability id (the screen shows its name; when the name is unknown it shows the id) |
| damage | the hit's `amount` (absorbed and overkill not added or removed) |
| lethal | lethal hit rule above |

No phase restriction: a hit counts in whatever phase it happens. Order: pull, then event order. Several identical hits (same player, same time, same ability) are separate records.

### 2.2 Interrupts

Configuration:

- the cast: an ability id, or a lower-case name part when WCL only names it;
- optional: the ability id of the damage the cast deals when it goes off;
- a **side rule**: given the pull, maps a WCL instance number of the casting enemy to a side (which players are responsible, and optionally the tank who names the side).

Declares: an `ability` request for the cast id and the damage id, or an `abilityNamed` request for the name part.

Per pull, the events are walked in order. Every event is first shown to the pull's cooldown tracker (core/cooldowns: it records each player's last interrupt use, from `interrupt` events and from `cast` events of interrupt spells), then examined:

**A kick** — an event of type `interrupt` whose source is a player (pet interrupts are not counted) and whose interrupted ability (`extraAbilityGameID`) is the cast (by id, or by name part on the interrupted ability's name). One record:

| Field | Value |
|---|---|
| moment | the interrupt's time |
| player | the source |
| side | the side of the event's `targetInstance` (missing → instance 1) |
| kick ability | the event's `abilityGameID` (the interrupt spell used) |
| interrupted ability | the interrupted ability id |
| ready / on cooldown | the side's players other than the kicker, split by the kicker rule below |

**A cast that went off** — an event of type `cast` whose source is not a player and whose `abilityGameID` is the cast (by id, or by name part). The side is that of the event's `sourceInstance` (missing → 1). If an earlier counted cast of the **same side** is less than 2500 ms before it, the event is skipped (the time of the last *counted* cast is what matters; skipped casts do not move it). Otherwise one record:

| Field | Value |
|---|---|
| moment | the cast's time |
| side | as above (no player: nobody kicked it) |
| damage | if a damage id is configured: sum of `amount` of hits (ticks excluded) of that id on players with time in [cast, cast + 5000 ms]; else 0 |
| ready / on cooldown | all of the side's players, split by the kicker rule |

**Kicker rule** (at the record's time, players sorted by name): a player without a known interrupt (kit from `encounter.md`: class default, tank default for players who tanked in any pull, overridden by the interrupt spell last seen used by that player in the log) is left out; a player dead at that time is left out; the rest are **ready** if they have not used an interrupt in this pull, or if at least the kit spell's cooldown has passed since their last use (≥, inclusive), otherwise **on cooldown**. Each entry is the player id and the kit's interrupt spell.

Because the tracker sees each event before it is examined, a kick at the same log time that comes earlier in event order already counts as used.

No phase restriction. Order: pull, then event order.

### 2.3 Add damage

Configuration: a list of NPC game ids, the phase they belong to (WCL id), and N = how many of the last to die in each wave to mark (default 0).

Declares: for each NPC game id a `damageToNpc` request (all `damage` events with that NPC as target, `dataType: DamageDone`, friendlies, ticks included; filter expression `type = "damage"` and `target.id = <game id>`) limited to pulls that reached the phase (`wcl.md`).

Per pull that reached the phase:

1. **Adds.** Every `damage` event in the pull's events (ticks included) whose target actor's game id is in the list belongs to the add identified by (target actor id, `targetInstance`; missing instance = 0, which is a different add from instance 1). Every such event, whatever its source, sets the add's first time (earliest) and last time (latest). There is no hit-type rule in the engine: every event of the stream counts. What the stream holds is decided by the request (`type = "damage"` in the filter expression, see `wcl.md`). With that condition Warcraft Logs returns only landed hits (in the three parity logs only `hitType` 1 and 2). Without it, misses, immune and evade events come back too, and in the parity pass (2026-12-09) the immune and evade ones moved first and last hit times.
2. **Credit.** The event's value is `amount` + `absorbed` (overkill is not subtracted). It is credited to the source with pet credit; a source that is neither a player nor a player's pet is credited to nobody (the time still counts). **Augmentation support**: if the event has `subtractsFromSupportedActor` true, the same value is also *subtracted* from the player behind `supportID` (with pet credit). The supporting player keeps their own credit.
3. **Phase filter.** Only adds whose first time lies in the phase window `[start, end)` are kept. Adds of other kinds (other game ids) are never mixed in.
4. **Waves.** Kept adds are sorted by first time. The first add opens wave 1; each next add joins the current wave if its first time is at most 20 000 ms after the first time of the add before it (the immediately previous one in sort order), else it opens the next wave. Waves are numbered from 1 per pull and per configured phase.
5. **Last N.** In each wave the N adds with the latest last time are marked as "last"; ties keep the add that comes earlier in first-time order. N = 0 marks none; a wave with ≤ N adds has all marked.
6. **Players.** Each add lists the players with a credited total > 0, rounded to a whole number (half up) after summing, highest first, ties by name.

One record per kept add, in wave order then first-time order:

| Field | Value |
|---|---|
| moment | the add's first time; `deathsBefore` at that time |
| npc | the add's game id (the screen uses it to tell Spawn from Clutch) |
| wave | wave number |
| last | marked by step 5 |
| alive | last time − first time, in ms |
| span | first and last log time (for the "damage done to this add" link: end = last + 1) |
| players | (player id, damage) list |

Pulls without the phase in `phaseTransitions` produce nothing, even if they have hits on the NPC.

### 2.4 Phase damage

Configuration: an NPC game id and a phase (WCL id).

Fetch: if the NPC is not in the log, nothing is asked and every pull's list is empty. Otherwise one damage table per pull that reached the phase, from phase start to **pull end** (not phase end), with `targetID` = the NPC's report actor id.

Result per pull that reached the phase: players with damage (table rules above), highest first, ties by name; and the total = sum of those players' values.

---

## 3. Heart windows (mechanic `heart`)

### 3.1 Finding the windows

Declares an `ability` request for Venomous Heart 1299526 and Rage of the Shackled 1286860 (non-damage events, which includes `applybuff` and `removebuff`).

Per pull, using that pull's events in order, with no restriction on target, source or phase (windows are found in **any** phase; in the reference log `2FLhf86MYCnjG3TH` they fall in P2):

1. Try Venomous Heart first. Walk the events of that ability id: an `applybuff` opens a window if none is open (an `applybuff` while one is open is ignored); a `removebuff` while a window is open closes it at the remove's time; a `removebuff` with nothing open is ignored. If a window is still open after the last event, it ends at the earlier of pull end and open time + 21 000 ms.
2. If that gives at least one window, those are the pull's windows. Only if it gives none, do the same with Rage of the Shackled.
3. Windows are numbered from 1 in the order found (start order).

The same rule is used by Compare for its heart windows (`compare.md`).

### 3.2 Phase of a window (new)

The phase a window belongs to is the phase in effect at the window's start: the transition with the latest `startTime` ≤ window start. If the pull has no such transition, P1. Stored on each window for the phase column and filter (design 8.5).

### 3.3 Damage per window

For each window [start, end] of each pull, ask:

| Request | Content |
|---|---|
| all | damage table over [start, end], no target |
| boss | the same with `targetID` = Ula'tek's actor (skipped if Ula'tek is not in the log) |
| heart | the same with `targetID` = the heart's actor (skipped if the heart is not in the log) |
| casts | friendly events, `dataType: Casts`, from max(0, start − 1000) to end (heart in the log only) |
| heart hits | friendly events, `dataType: DamageDone`, `targetID` = heart actor, from start to end, filter: not a tick and ability id > 1 (heart in the log only) |

The old app asked the two event requests with `limit: 10000` and read one page only. See Open item 3.

**Amplification.** The heart takes double damage (+100 %) in game, and WCL's numbers for the heart already include it. The engine stores WCL's numbers unchanged ("heart damage" below is the amplified value). Effective damage = heart damage + boss damage (heart counted 2×, boss 1×). The raw heart damage (÷ 2) is derived on screen only.

### 3.4 Target-switch time per player

Goal: when each player first attacked the heart in the window, either with a cast aimed at it or with a cast whose damage hit it.

Hit index: from the heart-hit events, every event of type `damage`, not a tick, with a player source (pets excluded) and ability id > 1 is indexed under (player, ability id) and, when the ability has a name, also under (player, lower-cased trimmed name).

Then the cast events are sorted by time (stable) and walked. Events whose source is not a player (pets included) or whose ability id is ≤ 1 (melee, missing) are skipped.

- `begincast`: remember its time for (player, ability id), replacing any earlier one. Nothing else.
- Only `cast` and `empowerstart` events go on:
  - **Direct** if the event's target is the heart's actor. This applies even to casts in the second before the window.
  - Otherwise, only if the cast time ≥ start and its lower-cased trimmed name is not one of the **passives that say nothing about the target**: Bloodlust, Ebon Might, Empowering Venom, Fatebound Coin (Heads), Fatebound Coin (Tails), Heroism, Power Infusion, Prescience, Skyfury, Time Warp, Trueshot, Windfury Totem. Look up the hit times under (player, ability id); only if that key has no entry at all, under (player, name). It is an **AoE** switch if any of those hit times lies in [cast − 50 ms, cast + 3500 ms].
  - Neither → not a switch.
- **Switch time**: if a begincast of the same (player, ability id) is remembered, is at most 4000 ms before the cast, and is not earlier than start − 200 ms, use the begincast time (a cast-time spell counts from when casting began); otherwise the cast time. Then raise it to at least the window start.
- Keep, per player, the switch with the earliest switch time; a later candidate replaces it only if strictly earlier. Each switch stores time, ability id, and kind (direct / AoE).

**First switcher** of a window: the player with the earliest switch time, ties by name. A player's **switch delay** = their switch time − the first switcher's switch time (so the first switcher has 0). Players without a switch have no delay.

Procs and other damage without a player cast event (trinket procs, passive effects) cannot produce a switch, because only `cast`/`empowerstart` events are candidates; buffs and procs that do log a cast but say nothing about the target are excluded by the name list above. An on-use trinket that logs a cast is treated like any other cast.

### 3.5 Debris and deaths in a window

- **Debris hits**: per player, count of Falling Debris 1286885 hits (ticks excluded) on that player with time in [start − 500 ms, end + 500 ms]. A hit near the border of two close windows counts in both.
- **Death in the window**: a player's first death with time in [start, end]; stored as ms after start.
- **Dead at the start**: the "dead at a time" rule at the window start.

### 3.6 Window record

Players of a window = every id that appears in any of the three tables, the debris counts, the switches, or the deaths in the window, kept if it is a player. For each:

| Field | Value |
|---|---|
| heart damage | heart table value or 0 |
| boss damage | boss table value or 0 |
| effective | heart + boss |
| other targets | max(0, all-table value − effective) (eggs, adds and everything else) |
| heart share | heart / effective × 100, rounded to one decimal (half up); 0 when effective is 0 |
| debris hits | 3.5 |
| switch | time, delay, ability id, kind; or none |
| dead at start | 3.5 |
| died after | ms after start, or none |

Players sorted by effective damage, highest first, ties by name.

Per window:

| Field | Value |
|---|---|
| moment | window start (`t`, `deathsBefore` at start) |
| window number | 3.1 |
| phase | 3.2 |
| duration | end − start, ms |
| first switch | player id, ability id, switch time; or none |
| totals | sums over the players list of heart damage, boss damage, effective, other targets, debris hits |

Windows are listed pull by pull, in number order. If the heart is not in the log, windows are still produced, with no heart damage and no switches; if Ula'tek is not in the log, boss damage is 0.

### 3.7 Falling Debris hits

The heart mechanic also produces an avoidable-hit list (2.1) for Falling Debris 1286885, over the whole pull. No screen shows this list today; it is kept for parity and because the ability is declared avoidable.

### 3.8 Heart damage per pull (pull table, design 8.4)

"Heart dmg" of a pull = the sum of the heart-damage totals (3.6) of the pull's heart windows, as WCL reports them (amplified, 2×). "–" when the pull has no window. A pull with windows but no heart damage (or with the heart not in the log) shows 0. See Open item 1 for how scope applies.

---

## 4. Phase 2

### 4.1 Warden sides

Used by Malice interrupts, and by the Phase 2 Warden groups of the soak mechanic (`ulatek-p1.md`).

Per pull, over all of its events: for every event of type `damage` (ticks included) or `interrupt` whose source is a player (pets do not count) and whose target actor is named "Doomscale Warden", add to that player's score for the target's instance (`targetInstance`, missing → 1): a damage event adds max(1, `amount`) (absorbed not added); an interrupt adds 1000. Each player belongs to the instance with the highest score; on a tie, the instance the player hit first in event order. A side = the set of players belonging to one instance.

The damage events on Wardens come from the Warden `damageToNpc` request (4.5), so sides exist only in pulls that reached P2 (interrupts alone also make a side).

A side is named after a tank when one of the pull's two tanks (taken in the pull's tank order, `encounter.md`) is in it: that tank is the side's tank. Otherwise it is "Warden n" with n the instance number. Store the instance number and the tank id (or none); the screen writes the label. An instance that nobody scored on has an empty side.

### 4.2 Malice interrupts (mechanic `maliceInterrupts`)

Interrupts builder (2.2) with: cast Malice 1290779, damage Malice damage 1290991, side rule = 4.1 (a Warden's instance → its side). The side map is computed once per pull before the walk, from the whole pull.

Effect of 2.2 here: a kick is credited to its side by the interrupted Warden's instance; a Malice that went off is attributed to the casting Warden's side, two casts on one side less than 2.5 s apart count once, its damage is the Malice damage on players in the 5 s from the cast, and ready kickers are the living players of that side with an interrupt ready.

### 4.3 Blight Vein overlaps (mechanic `blightVein`)

Declares an `ability` request for Grasping Fangs 1311611.

Per pull, take every `removedebuff` event of Grasping Fangs on a player, in event order, leaving out those whose target died in [remove − 100 ms, remove + 150 ms] (a fang that went away because its carrier died is not a break). For each of these breaks after the first, compare with the break immediately before it in this list: if the gap is ≤ 2500 ms, one record:

| Field | Value |
|---|---|
| moment | the later break |
| player | the later breaker |
| previous breaker | the player of the earlier break |
| gap | ms between the two |

The earlier break is the immediately preceding one whether or not it was itself part of an overlap; three breaks within 2.5 s give two records. No phase restriction. Damage 0, never lethal.

### 4.4 Phase 2 avoidable hits (mechanic `p2Avoidable`)

Avoidable hits builder (2.1) with ids 1301800, 1313531, 1303414, 1302982.

### 4.5 Warden damage and kill sync (mechanic `wardens`)

Declares a `damageToNpc` request for 264045 reached `p2`, and an `npcDeaths` request for "Doomscale Warden".

Damage: phase damage builder (2.4) for 264045 and P2 (table from P2 start to pull end, all Warden instances together since they share one actor).

One record per pull that reached P2:

| Field | Value |
|---|---|
| moment | P2 start (`deathsBefore` = player deaths before P2 start) |
| Warden kills | number of `death` events of actors named "Doomscale Warden" in the pull (any time) |
| kill sync | second Warden death time − first, in ms, when there are at least two; else none |
| duration | pull end − P2 start, ms |
| players / total | from 2.4; each player also with their time alive (encounter 4.5) from P2 start to the pull end |
| sides | the pull's Warden sides (4.1) in the order they formed: instance number and players by name |

### 4.6 Phase 2 egg carries (mechanic `p2EggCarries`)

Declares an `ability` request for Doomscale Shell 1300312 (the big egg; a debuff on its carrier) and Noxious Shell 1307612 (the small eggs).

Per pull that reached P2, every `applydebuff` of either id on a player at or after the P2 start is one record: moment = the application, player, egg = big (1300312) or small (1307612), held = ms until the next `removedebuff` of the same id on the same player, or none when it is not removed before the pull ends. Seen in the logs of 2026-12: one apply and one remove per carry; the big egg 3 times in 9 P2 pulls, the small eggs 29 times.

### 4.7 Anguished Cry interrupts (mechanic `anguishedCryInterrupts`)

Interrupts builder (2.2) with: cast = abilities whose name contains "anguished cry" (cast by the Doomscales of P2), no damage id, and one side for everybody, as Vicious Echoes (5.2). Not seen in a log yet (2026-12); the guides describe three kickers per Doomscale.

### 4.8 Raid cooldown casts (mechanic `raidCooldowns`)

Extra: per pull one Casts question for the whole pull, type `cast`, ability in the kit's list of raid, healing and utility cooldowns (`engine/kit/raidCooldowns.ts`, cast ids as NSRT notes name them, with names). One record per pull: moment = pull start; casts by players (actor type Player) of those ids, once per (player, id, time), in time order with t = ms since the pull start; the pull's player deaths with t and `back` (alive again at, encounter 4.5; null when never). Used by the assignments note's cooldown timings (screens 5.6).

---

## 5. Phase 3

### 5.1 Burn (mechanic `p3Burn`)

Phase damage builder (2.4) for Ula'tek 257758 and P3: damage to the boss from P3 start to pull end. One record per pull that reached P3: moment = P3 start (`deathsBefore` there), players, total. A pull whose transitions stop at the intermission has no record (P3 is WCL id 4, not 3).

### 5.2 Vicious Echoes interrupts (mechanic `echoInterrupts`)

Interrupts builder (2.2) with: cast = abilities whose name contains "vicious echoes", no damage id (damage 0), and one side for everybody: every player present in the pull (roster of the attempt), no tank, regardless of instance. Effect: casts that went off less than 2.5 s apart count once across all casters; ready kickers are all living present players with an interrupt ready.

### 5.3 Phase 3 avoidable hits (mechanic `p3Avoidable`)

Avoidable hits builder (2.1) with name parts "serpent's bite" and "volatile purge".

---

## 6. Egg damage (mechanic `eggDamage`)

Three add-damage configurations (2.3), one result:

| Phase | NPCs | Last per wave |
|---|---|---|
| P1 (id 1) | 265644 | 3 |
| P2 (id 2) | 268121, 263535 (together: one set of waves) | 0 |
| P3 (id 4) | 271194 | 0 |

Each record also stores its phase key. Phase windows follow 1.1: P1 eggs are those first hit in [P1 start, P2 start) — or until pull end if P2 was not reached; P2 eggs in [P2 start, intermission start); P3 eggs in [P3 start, pull end). Blightscale Spawn 265644 that are first hit after P2 start (for example in the intermission) belong to no phase and are not listed. Wave gap 20 s, waves numbered per pull and phase. Alive time = first hit to last hit on that egg.

Order of records: by pull, then by first hit time (phases do not overlap, so ties only arise inside one phase and keep the wave order).

---

## 7. Moments and scope

For the max-deaths filter and the called-wipe switch, a record's moment is: avoidable hit / kick / missed cast / overlap: the event time; heart window: window start; egg: first hit; Warden and burn records: phase start. Scope rules themselves are in `screens.md`.

---

## 8. Worked examples (from the old tests, re-expressed)

**Add damage.** One pull 0–300 s, P1 from 0, P2 from 200 s; players A (mage), B (warlock) with a demon pet, C (evoker); egg NPC 265644, N = 2.

- On egg 1: A hits for 100 with 900 absorbed, B's pet hits for 2000, A hits for 500 with 400 overkill → B 2000, A 1500 (100 + 900 + 500); listed B first. First hit at 10 s, last at 12 s → alive 2000 ms, `t` = 10 000.
- On one egg at the same time: A hits for 1000; C hits for 300 with support id A and "subtracts from supported actor" → A 700, C 300.
- Five eggs: wave 1 with eggs first hit at 10, 11, 12 s and last hit at 30, 15, 40 s; wave 2 with eggs first hit at 80 and 81 s (last at 90 and 85 s). Marks: wave 1 → egg at 10 s last, 11 s not, 12 s last; wave 2 → both last (only two).
- An egg first hit at P2 start + 5 s is not a P1 egg; an egg of another game id (268121) at 20 s is not a P1 egg.
- A player death at 5 s and an egg first hit at 10 s → `deathsBefore` 1.

**Heart deaths.** Window 245–265 s (log time) in a pull starting at 100 s; heart table gives damage to players 2, 3, 4. Deaths: player 3 at 240 s (before), player 4 at 255 s and again at 260 s, player 5 at 257.5 s (no damage at all), player 2 at 266 s (after). Died-after values: player 2 none, player 3 none, player 4 10 000 (first death in the window), player 5 12 500 (listed only because of the death).

**Phase 3 start.** Transitions 1, 2, 3, 4 at 100, 200, 300, 400 s in a pull starting at 100 s → one burn record at `t` = 300 000. With only 1, 2, 3 → no record.

---

## 9. What the screens derive (for the engine's benefit only; `screens.md` is the authority)

- **Heart**: per player over the windows in scope: windows present (not counting a window in which the player died without any damage, debris hit or switch), heart, raw heart (÷ 2), boss, effective, average effective per window present, other targets, heart share, debris hits, average and maximum switch delay, how often first (delay 0), and how often the window had a first switcher but the player had no switch while alive at the start. A player who died without doing anything is not shown as having a first switcher. A death is shown as seconds after start and as a share of max(window duration, 20 s).
- **Egg damage**: per player: damage, eggs hit, eggs in the pulls the player was present in (from the pull's player list; when a pull has no list, those who hit an egg), per-pull breakdown; average alive time of all eggs and of the "last" ones; P2 split by NPC (Spawn vs Clutch).
- **Interrupts**: per side: kicks, casts that went off; per player: kicks made, and casts that went off while that player was in the ready list.
- **Avoidable and overlaps**: per player count, damage sum, lethal count.
- **Warden and burn**: per player total, pulls present, average per pull present (rounded).

---

## Open items

1. **Open:** Pull-table heart column and scope. Design 8.4 says "summed over the pull's heart windows". Not settled: whether max deaths and called wipe drop individual windows (by window start, as with other records) or only whole pulls; and whether the column shows the amplified value (recommended, matches the Heart panel's headline) or raw (÷ 2). Checked: old overview has no such column.
2. **Open:** Phase of a window (3.2) is new. Not checked against logs whether a window can straddle a phase transition, or whether the Rage of the Shackled fallback ever yields windows (no API calls made).
3. **Open:** The two heart event requests read one page of up to 10 000 events, no paging. Recommend paging in the new engine; a difference would only show with more than 10 000 friendly casts in one window.
4. **Open:** Add first/last times count every damage event on the add in the pull's event set, including non-player sources from other requests (for example boss abilities that also hit eggs). Keep for parity unless the fetch layer makes the event set differ.
5. **Open:** P1 egg damage leaves out Spawn first hit in the intermission; Warden damage runs to pull end, not P2 end. Both are old behaviour; confirm they are intended.
6. **Open:** Pets are ignored for Warden sides, kicks (a Felhunter's interrupt is not counted) and heart switches. Old behaviour, kept for parity.
7. **Open:** Boss health at phase change uses Ula'tek 257758 only; if the boss cannot be hit around a transition, see architecture risk 5.
