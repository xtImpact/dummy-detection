# Ula'tek, phase 1 and intermission: eggs, waves, soaks, tank duty

Engine behaviour of four mechanic modules of the Ula'tek plug-in: `eggCarriers`, `waves`, `soaks`, `tankDuty` (ids from `architecture.md` 5.4). Written from the old app at `b9d6de8`. The screens that show these records are specified in `screens.md`; section 7 here only lists what the UI derives, so that the engine stores what it needs.

All times are Warcraft Logs log times in ms unless a value is called `t` (ms since the pull start). "Within X ms" means the absolute difference is ≤ X (inclusive) unless stated otherwise.

---

## 1. Facts

### 1.1 Encounter

| Fact | Value |
|---|---|
| Encounter id | 3492 (Mythic only, difficulty 5) |
| Phase ids on Warcraft Logs | 1 = phase 1, 2 = phase 2, 3 = intermission "The Shattering", 4 = phase 3 |
| Boss NPC name | `Ula'tek` (game id 257758) |
| Add whose melee the second tank takes | `Gore Rattle` (matched by actor name) |
| Melee ability id | 1 |

### 1.2 Abilities used in this spec

| Id | Name | Used for |
|---|---|---|
| 1307612 | Noxious Shell (debuff) | the egg: applied on pickup, removed when the egg breaks |
| 1307617 | Noxious Shell (damage) | damage over time on the carrier |
| 1292403 | Caustic Waves | wave hits |
| 1307635 | Noxious Splash | splash when an egg breaks on a carrier (bump) |
| 1299010 | Spectral Coils (cast) | the intended egg break; defines rounds |
| 1287265 | Spectral Coils (damage) | marks a break caused by the coils |
| 1300685 | Soul Constrictor (debuff) | soaks; also marks a break caused by the coils |
| 1301268 | Putrid Membrane (debuff) | flag on egg fails |
| 1308275 | Putrid Membrane (damage) | excluded from "other hit" |
| 1312150 | Rancid Yolk (debuff) | flag on egg fails |
| 1296301 | Mephitic Thrash | requested in full so it can count as "other hit" |
| 1286835 | Necrotic Vapors | excluded from "other hit" |
| 1298417 | Stone Venom (debuff) | tank stacks |
| 1298418 | Stone Venom (damage) | tank damage, comes with target health |
| 1298367 | Mother's Wrath (cast) | sign of who tanks the boss |
| 1298369 | Mother's Wrath (damage) | counts as a Stone Venom stack hit, comes with target health |
| 1301007 | Unchecked Rage | boss untanked (this is the id seen in logs; the journal lists 1286945) |
| 1299206 | Rattler Slam | Gore Rattle untanked |

### 1.3 Requests and avoidable declarations

| Module | Requests | Avoidable (no defensive expected) |
|---|---|---|
| `eggCarriers` | All event types of 1307612, 1307617, 1292403, 1307635, 1299010, 1287265, 1300685, 1301268, 1312150, 1296301 | ids 1292403, 1307635, 1312150; names containing "caustic waves", "noxious splash", "rancid yolk" |
| `waves` | Same as `eggCarriers` (it needs 1292403 and the Noxious Shell removals) | — (declared once, by `eggCarriers`) |
| `soaks` | All event types of 1300685; melee of `Ula'tek` on players; Stone Venom debuff events; for the phase 2 groups: damage done by players to `Doomscale Warden` in pulls that reached phase 2, and interrupts | — |
| `tankDuty` | All event types of 1298417, 1298367, 1299206, 1301007; damage of 1298418 and 1298369 **with target health**; melee hits from `Ula'tek` and `Gore Rattle` | id 1299206; name containing "rattler slam" |

`tankDuty` also supplies the boss's tank hits to `core/healing` (section 6.5) and the tank signals of the boss definition are: melee from `Ula'tek` and `Gore Rattle`; tank-only abilities 1298417 and 1298418.

---

## 2. Shared rules this spec relies on

These belong to the attempt model (`encounter.md` is authoritative); they are repeated here because the results below depend on them exactly.

- **Player**: an actor of type Player. Pets never count as players in this spec (they are not hit counts, not carriers, not soakers).
- **Players of a pull**: the fight's friendly players plus every player seen as source or target of any event of the pull.
- **Deaths**: player death events, one per (player, timestamp); a second identical death event is dropped. `deathsBefore(x)` = number of these deaths with time strictly before x.
- **Died between a and b**: the player has a death with a ≤ time ≤ b.
- **Dead at x**: the player's last death strictly before x exists and the player shows no sign of life after (death + 1000 ms) up to and including x. Signs of life: being the source of a cast, begincast or interrupt (healer cast data counts too); being the target of damage or of an applied debuff. Damage the dead player's own effects deal does not revive them.
- **Lethal hit**: the hit has overkill > 0, or its target died within 50 ms of it (either side).
- **Tanks of a pull**: the two highest-ranked tanks of the whole log who are among the pull's players (rank: +10 per event of a tank-only ability on the player, +1 per melee hit on the player from `Ula'tek` or `Gore Rattle`). Tanks may differ between pulls. "Other tank" = the other of the two (none if the pull has one).
- **Event order**: events of a pull sorted by time; at equal times the order of the streams is: deaths, hits with target health of tank abilities, the main event stream, low-health hits, damage to NPCs, defensive aura events. Consequence that matters: a defensive applied at the same ms as a hit was **not** up for that hit, and one removed at the same ms still was.
- **Damage school** of an ability: from the ability's school bitmask in the log: exactly 1 = physical; > 1 with bit 1 set = all; > 1 without = magic; unknown mask: melee (id 1) = physical, else all.
- **Active and ready defensives** at a moment, per school: `core/cooldowns` in `encounter.md`.

Every record below carries `{ pull, t, deathsBefore }` for the moment named in its table, plus player ids. Names, classes, links and formatted times are UI work.

---

## 3. Eggs and carriers (`eggCarriers`)

### 3.1 Rounds of Spectral Coils

Per pull, take the Spectral Coils **cast** events (1299010, type cast, any source) in time order. A cast joins the current round if it is ≤ 20 000 ms after the **last** cast of that round; otherwise it starts a new round. Rounds are numbered from 1. A pull with no cast has no rounds.

A round has a first cast time and a last cast time.

### 3.2 Why each egg broke (per Noxious Shell removal)

For every Noxious Shell debuff **removal** (1307612, removedebuff) on a player, at time R:

1. Look at the player's events within 50 ms of R ("near events": events whose target is this player and |time − R| ≤ 50).
2. Classify, first match wins:

| # | Condition | Cause | Record |
|---|---|---|---|
| 1 | Any Spectral Coils cast of the pull is within 5 ms of R, **or** a near event is Spectral Coils damage (1287265, type damage, ticks included), **or** a near event is a Soul Constrictor debuff application (1300685, applydebuff) at a time ≥ R | Spectral Coils | none |
| 2 | A near event is a Caustic Waves **direct** hit (1292403, type damage, not a tick) | Caustic Waves | egg fail of kind *wave*, from the earliest such hit |
| 3 | A near event is a direct hit (type damage, not a tick) whose source is not the player (a missing source counts as not the player), whose ability id is known and not one of 1307635, 1307617, 1292403, 1286835, 1308275, 1298418, 1287265 | other | none (the "other damage guard": the egg was broken by something else, so no bump or collision is recorded) |
| 4 | A near event is Noxious Splash damage (1307635, type damage, ticks included) | splash candidate | see 3.3, from the earliest such event |
| 5 | Otherwise: the player died between R − 50 and R + 150 | player death | none |
| 6 | Otherwise | other | none |

Bumping an egg (Noxious Splash with nobody else) is a valid play, and so is a collision for the pull table (section 7); only the wave kind counts as a fail there.

**"Other hit" depends on which damage events exist in the attempt.** In the old app every event the boss downloaded for any mechanic was visible here. Damage that could reach a carrier in phase 1 was: melee from `Ula'tek` and `Gore Rattle`; Mephitic Thrash (1296301, all hits); Rattler Slam, Unchecked Rage; Mother's Wrath damage (1298369); every ability requested by the other Ula'tek modules (heart, phase 2 and phase 3 abilities listed in `ulatek-rest.md`); and raid damage 1307367 (Rage of the Shackled) and 1317955 (Blight Vein) only when the hit left the player below 35 % health. The new `eggCarriers` module must see the same damage set on the carrier, or parity will differ.

### 3.3 Bumps and collisions (splash candidates)

Per pull, sort the splash candidates by the splash hit time. Walk them in that order and form clusters: a candidate joins the current cluster if its time is ≤ 250 ms after the **previous candidate** of the cluster (chained), else it starts a new cluster.

- A cluster with at least **two different players** is a collision: every candidate in it becomes an egg fail of kind *collision*. Its partners are the distinct other players of the cluster. Its collision gap is the smallest |time difference| between this candidate and any candidate of another player in the cluster.
- Otherwise (one player, even with several candidates) every candidate becomes an egg fail of kind *bump*.

The break cause counted for each candidate is its final kind (collision or bump).

### 3.4 Egg fail record

One per wave break, collision candidate and bump candidate.

| Field | Value |
|---|---|
| Moment | the time of the hit that classified it (the wave hit or the splash hit), not R |
| Player | the carrier |
| Kind | wave, collision or bump |
| Damage | the hit's amount (0 if missing) |
| Overkill | the hit's overkill (0 if missing) |
| Lethal | lethal-hit rule of section 2, applied to that hit |
| Gap to removal | hit time − R (may be negative) |
| Had Putrid Membrane | a near event is 1301268 applydebuff or applydebuffstack |
| Had Rancid Yolk | a near event is 1312150 applydebuff |
| Partners, collision gap | collisions only (3.3); otherwise none / null |
| Carrier standing | regular or not, and for non-regulars whether all regulars were alive at pickup and which were dead; filled from the matching carry (3.7). Bumps are never matched: they stay "regular, no standing". A wave or collision fail with no matching carry also stays "regular, no standing" |

Order within a pull: by moment.

### 3.5 Break cause counts

Over the whole log, count the causes of all removals of 3.2/3.3: Spectral Coils, Caustic Waves, collision, bump, player death, other. Stored once per report. (Not shown by the old UI; kept for parity and diagnostics.)

### 3.6 Regular carriers

Per log, not per pull:

1. Take the pulls that have at least one round (3.1). Call their number N.
2. For each such pull, the set of players who got Noxious Shell applied (1307612, applydebuff, target a player) at any time in the pull.
3. A player's count = number of these pulls in which they are in the set.
4. Threshold: 1 if N ≤ 1, else max(2, ⌈0.4 × N⌉).
5. Regular carriers = players with count ≥ threshold, ordered by count descending, then by name.

### 3.7 Carries

Per pull, walk the events in order:

- A Noxious Shell **application** (applydebuff) on a player opens a carry at that time if the player has no open carry; a second application while open is ignored. Refresh and stack events are ignored.
- A Noxious Shell **removal** closes the player's open carry at that time (ignored if none is open).
- Carries still open at the pull end are closed at the fight end time and marked "ended with the pull".

For each carry (pickup P, end E):

1. **Shell damage**: Noxious Shell damage events (1307617, type damage, ticks included) on the player with amount > 0 and P − 200 ≤ time ≤ E + 200. Amounts are rounded to whole numbers.
2. **Matching fail**: the first egg fail of this pull (in moment order) of kind wave or collision for this player whose moment is within 150 ms of E.
3. **Standing at pickup**: regular if the player is a regular carrier of the log. For a non-regular: the regulars who are **present** (in the fight's friendly-player list; if the fight has no such list, all regulars) and dead at P. "All regulars alive" = that list is empty. This standing is also written into the matching fail.
4. **Round**: the first round whose last cast is ≥ P − 2000. If none, the carry has no round.
5. Defaults: status *hit* if there is a matching fail (reason = the fail's kind), else status *pull ended first* (reason the same). Break time = E. Held before break = 0, damage after break = 0, time after break = 0, per-second damage = empty.
6. With a round (first cast F, last cast L):
   - Coil = the first cast of the round within 1500 ms of E (may be none).
   - Break time = the coil if found, else F.
   - Held before break = max(0, min(E, break time) − P).
   - Missed break = no matching fail and E > L + 2000.
   - Status, first match wins:

| Condition | Status | Reason |
|---|---|---|
| missed break | missed break | missed break |
| no fail and a coil was found | clean | Spectral Coils |
| no fail and the player died between E − 1500 and E + 1500 | player death | player death |
| no fail and the carry did not end with the pull | clean | other |
| otherwise | keeps the default (hit, or pull ended first) | — |

   - Time after break = missed break ? max(0, E − (L + 1500)) : 0.
   - Late ticks = (missed break only) shell damage ticks after L + 1500. Damage after break = their sum.
   - Per-second damage before the break: from the ticks that are not late and are at or before break time + 200. Make an array of length min(125, ⌊held / 1000⌋ + 2), all zero; add each tick to index ⌊(break time − tick time) / 1000⌋ clamped to [0, length − 1]. Drop trailing zeros. Index 0 is the last second before the break (ticks just after the break land there too).
7. The player is marked as a carrier of that round (used by 3.8). Carries without a round mark nothing.

Note the old edge: a carry with **no** round keeps status "pull ended first" even if it ended in mid-pull; a carry open at the pull end that ran past L + 2000 becomes "missed break", not "pull ended first".

**Carry record**

| Field | Value |
|---|---|
| Moment | pickup time P |
| Player, round number | round index + 1; carries without a round get (number of rounds + 1) |
| Standing at pickup | regular; for non-regulars: all regulars alive yes/no, list of dead regulars |
| Status, reason | as above |
| Pickup `t`, end `t`, break `t` | P, E, break time, each minus pull start |
| Duration | E − P |
| Held before break, time after break | ms |
| Total shell damage | sum of all shell damage ticks of step 1 |
| Per-second damage before break | the array of step 6 |
| Damage after break | step 6 |

### 3.8 Missed pickups

For every round of a pull (first cast F) and every **present** regular carrier (as in 3.7 step 3) who is not marked as a carrier of that round:

- Dead = dead at F − 3000. Status *missed (dead)* or *missed (alive)*.
- Record: moment at F **but** `deathsBefore` = deaths before F − 5000; regular; pickup, end and break `t` all = F − pull start; all durations and damage 0; per-second damage empty; "was dead" flag as above.

Order of all carrier records of a pull: round number, then moment, then player name.

### 3.9 Scenarios

- Two carriers splash 18 ms apart and lose their shells → two collision fails, each the other's partner. A third carrier splashes alone 20 s later → one bump.
- One log, four pulls, each with a coil round. Carrier X carries in all four, carrier Y in two: N = 4, threshold 2, both regular. Pull 1: X picks up at 20 s, shell ticks at 25 s (60 000) and 35 s (90 000), coil and removal at 40 s → clean, total 150 000, per-second damage has 60 000 at index 15 and 90 000 at index 5. Pull 2: X picks up at 25 s, coil at 40 s, a tick at 50 s, removal at 55 s → missed break (time after break 13.5 s, damage after break 200 000 because the tick is after L + 1.5 s); Y did not carry → missed (alive). Pull 3: Y died at 10 s, coil at 40 s, no sign of life → missed (dead).

---

### 3.10 Hatched Vipers (the boss limit)

Every egg fail of kind wave or collision (3.4) hatches a Viper; bumps are valid plays. A collision hatches one per carrier in it. `PullSummary.limitTs` = the moments of these fails in the pull, ascending; the scope's boss limit (screens 1.1, default 2) counts them.

## 4. Waves (`waves`)

Every Caustic Waves **direct** hit (1292403, type damage, not a tick) on a player, in any phase, is a wave record.

| Field | Value |
|---|---|
| Moment | hit time |
| Player | target |
| Damage, overkill | amount, overkill (0 if missing) |
| Lethal | lethal-hit rule |
| Broke an egg | there is a wave-kind egg fail (3.4) for the same player at exactly this time |

"Broke an egg" therefore holds only for the first wave hit within 50 ms of a shell removal that was not classified as a Spectral Coils break. The `waves` module may compute this itself with the rules of 3.2; it must give the same result.

Order: by hit time within a pull.

---

## 5. Soaks (`soaks`)

### 5.1 Finding soaks

Per pull, take Soul Constrictor applications (1300685, applydebuff or applydebuffstack) on players in time order. A debuff joins the current soak if its time is ≤ 1200 ms after the **latest** debuff of that soak (chained); else it starts a new soak. A soak has a start (first debuff), an end and a set of players. Soaks with fewer than two different players are discarded (after clustering).

- Phase 1 soaks: start < the earlier of phase 2 start and intermission start (a phase the pull did not reach counts as never).
- Shattering soaks: start ≥ intermission start and < phase 3 start.
- Other soaks are ignored.

### 5.2 Phase 1 groups (two, alternating)

Across all pulls of the log: in each pull, the phase 1 soaks with even index (0, 2, …) vote "group 1" for each of their players, odd index votes "group 2". A player's group is the one with more votes; a tie goes to group 1. Players who never soaked in phase 1 have no group.

The stored phase 1 group lists: the members of each group (UI orders by name).

### 5.3 Judging a phase 1 soak

Per pull with at least one phase 1 soak:

1. Starting group: count the first soak's players in group 1 and group 2; group 1 starts if its count ≥ group 2's.
2. Soak i (from 0) expects the starting group when i is even, the other group when i is odd. Round number = ⌊i / 2⌋ + 1; soak number = i + 1.
3. Members = players of the pull whose group is the expected group.
4. **Boss tank** at the soak start S:
   - Melee hits (ability 1, type damage) from `Ula'tek` on a tank of the pull. Look in [S − 12 000, S + 5000]; take the hit nearest to S (tie: the later one). If none, the same in [S − 25 000, S + 10 000]. The boss tank is that hit's target.
   - If still none: the last Stone Venom debuff application (1298417, applydebuff or applydebuffstack) on a tank of the pull in [S − 10 000, S]. Its target.
   - Otherwise unknown. (Stone Venom damage ticks are not a sign.)
5. **Exempt**: the boss tank, if known, a member, and not in the soak. Expected = members without the exempt tank. A boss tank who soaked anyway is judged like anyone else.
6. Wrong group = soak players who have a group and it is not the expected one. Players without a group are never wrong.
7. Double soak (flag on each wrong-group player): i > 0, the player was in soak i − 1, and S − start of soak i − 1 ≤ 35 000.
8. Then the common judging of 5.5.

### 5.4 Shattering groups (three) and confidence

Across all pulls of the log:

1. Each pull's shattering soaks are cut into rounds of three in order (the last round may have one or two). Complete rounds have three.
2. Process all complete rounds first (in pull order), then the incomplete ones. For each round, choose the order of the three groups that fits best: try the six orders 1-2-3, 1-3-2, 2-1-3, 2-3-1, 3-1-2, 3-2-1 in this sequence; the score of an order is the sum, over the round's soaks j and their players, of the player's votes so far for the group the order puts at position j. The first order with the highest score wins (so the very first round always gets 1-2-3). Then each player of soak j votes for that position's group.
3. A player's group: most votes; tie goes to the lower group number.
4. Confidence: *none* if there is no shattering round at all; *high* if at least two complete rounds; otherwise *provisional*. Rounds observed = number of complete rounds.

Stored: the three member lists, the confidence and rounds observed.

### 5.5 Judging a shattering soak

Per pull:

1. Order = the best order for this pull's first three soaks, scoring 1 for each player whose group (5.4) is the group of that position (same six orders, first best wins).
2. Soak i expects the group at position i mod 3. Round number = ⌊i / 3⌋ + 1; soak number = i + 1. S = soak start.
3. Double soak: the player was in soak i − 1 or i − 2 of this pull (no time limit).
4. At the third soak of a round (i mod 3 = 2): never soaked = players of the pull alive at S who are in none of the round's soaks.
5. With confidence **high**: expected = players of the pull with the expected group; wrong = soak players who double-soaked or belong to another group; extra misses = never-soaked players **without** a group.
   With confidence **provisional** (or none): expected = nobody; wrong = soak players who double-soaked; extra misses = all never-soaked players.
6. Absent = players of the pull not in this soak, split into alive at S and dead at S. Stored on every shattering soak (the note override needs them, section 7).
7. Then the common judging below.

### 5.6 Common judging and soak record

- Correct = soak players not in wrong.
- Missing = expected players not in the soak; of these, dead at S → "dead expected", alive → missed.
- Missed (alive) = alive missing players plus extra misses (no duplicates).
- Clean = no wrong player and no missed player. Dead expected players do not make a soak unclean.

| Field | Value |
|---|---|
| Phase | phase 1 or shattering |
| Moment | soak start S |
| Soak number, round number | as above |
| Expected group | 1/2 (phase 1) or 1/2/3 (shattering) |
| Confidence | shattering only |
| Soakers | all players of the soak |
| Correct, missed (alive), wrong group (with double-soak flag each), dead expected | player id lists |
| Boss tank exempt | phase 1: the exempt tank or none |
| Absent alive, absent dead | shattering only |
| Clean | yes/no |

### 5.7 Phase 2 Warden groups

Stored with the soak groups in the old report and used by phase 2 panels (`ulatek-rest.md` may reference this):

1. The log's two tanks (the two highest-ranked of the whole log, regardless of pull). Ordered by name: the first is tank A, the second tank B.
2. Per pull, **sides**: for each player, sum per Warden instance (the target instance number, 1 if missing) of their damage events on an actor named `Doomscale Warden` (each counts max(1, amount)) and interrupts targeting one (each counts 1000). The player's side is the instance with the highest total (tie: the instance seen first).
3. Per pull: first, a side containing tank A is group A, else a side containing tank B is group B. Then go through all sides in order (a side's place in the order is when it first became some player's side, players taken in the order they were first seen dealing damage or interrupting): a side without a group gets B if any side already has A (the tank sides, or sides given a group earlier in this pass), else A. Every player of a side votes for its group.
4. A player's group: most votes over the log, tie → A. Then tank A is forced into A and tank B into B.
5. Stored per group: its tank (for the label and class colour) and its members. Without tanks the groups are just "1" and "2".

### 5.8 Scenarios

- Intermission, two rounds. Round 1: three soaks of three players each set the groups (1: players a, c, d; 2: b, e, f; 3: g, h, i). g dies between rounds. Round 2: soak 2 has b, e and c → c is wrong and double (was in the previous soak), f is missed alive; soak 3 has h and i, g is dead expected and the soak is clean. Confidence high, rounds observed 2.
- Phase 1, boss tank exempt: soak 3 starts at S; an `Ula'tek` melee on tank T lands 1.1 s after S, while the other tank has only Stone Venom damage ticks before S. T is in the expected group and did not soak → exempt, not missed.

---

## 6. Tank duty (`tankDuty`)

Four kinds of record. All use the tanks of the pull (section 2).

### 6.1 Stone Venom without a defensive

Per pull, one tracker per tank; events in order. All events also feed the defensive tracker (`core/cooldowns`) before they are judged, so an aura event is applied before a later event is looked at.

- **Stack event** on a tank: Stone Venom applied or stacked (1298417, applydebuff or applydebuffstack), or a Mother's Wrath damage hit (1298369, type damage).
- On a stack event: if the tank has an open burst and this event is more than 3000 ms after the burst's last stack event, close that burst first (below). Then, for Stone Venom events, update the tank's stack count: the event's stack value if present; otherwise, with an open burst, +1 on a stack event and unchanged (or 1 if unknown) on an application; without an open burst, 1. Then extend the open burst's last-stack time to this event, or open a new burst here.
- A Stone Venom removal sets the stack count to 0.
- With an open burst, the current stacks = max(1, stack count). If the burst already has a fail and this is a stack event, the fail's stacks = max(fail stacks, current).
- Only **damage** events on the tank are judged further:
  - If the hit is more than 5000 ms after the burst's last stack, close the burst and skip this hit.
  - Health % = round(hit points / max hit points × 1000) / 10; skip if the hit carries no health or the value is ≥ 30.
  - Skip if the tank has an active defensive that mitigates the hit's damage school, not counting Bear Form, Ignore Pain and Blood Shield.
  - Otherwise: if the burst has no fail yet, create one at this hit: lowest health = this value, stacks = current, the other tank, and what the tank had **ready** at this time against this school (defensives, health potion, Healthstone, any). If it has one, lowest health = min, stacks = max.
- **Closing a burst** with a fail: lethal if the tank's first death in [burst start, last stack + 5000] exists; then store the death `t` and the killing ability id (unknown if missing). The fail is kept either way. All bursts still open at the pull end are closed.

Hits that carry health are the Stone Venom damage and Mother's Wrath damage (requested with health) and the low-health hits of melee and raid damage; other damage has no health and is never judged.

| Field | Value |
|---|---|
| Moment | first unprotected hit below 30 % |
| Tank, other tank | ids |
| Lowest health %, stacks | as above |
| Lethal, death `t`, killing ability | as above |
| Ready at the moment | defensive names (sorted), potion ready, Healthstone ready, any ready |

### 6.2 Gore Rattle killed someone (tentacle aggro)

Per pull, events in order. For each tank, keep the time of its latest sign of being on the boss: a melee hit from `Ula'tek` on it, or **any** event of Stone Venom (1298417) or Stone Venom damage (1298418) on it.

For every **death event** of a player who is not a tank of the pull, with killer named `Gore Rattle` and killing ability melee (1):

1. Boss tank = among the pull's tanks whose latest sign is ≥ death time − 8000, the one with the latest sign (tie: the first in tank order).
2. Responsible tank = the other tank of the boss tank, if a boss tank was found and the pull has two tanks; else the pull's first tank.
3. If the responsible tank is dead at the death time, no record.
4. Record: moment = death time; responsible tank (none if the pull has no tank); victim; other tank = the boss tank, else the pull's second tank; lethal yes; death ability = Gore Rattle melee.

Scenarios: the rattle tank died a minute earlier and showed no sign of life → the kill is not counted. The same tank took a hit or cast something in between → counted. A hit 200 ms after their death, or damage from their own lingering effects, does not revive them. With a tank swap between pulls, the second pull's tanks are the two ranked highest among its players.

### 6.3 Boss or Gore Rattle untanked

**Signs** of who holds what, per pull, from events on a tank T of the pull: a melee hit from `Ula'tek` on T, or a Mother's Wrath **cast** (1298367) targeting T → T holds the boss, the other tank holds the rattle. A melee hit from `Gore Rattle` on T → T holds the rattle, the other tank the boss.

**Hits**: Unchecked Rage (1301007) and Rattler Slam (1299206) damage events on players (pets ignored) with amount + absorbed > 0 (fully absorbed hits count). A hit starts a new cast unless the last cast of the same ability started ≤ 1000 ms earlier; then it joins it (window measured from the cast's first hit). A cast collects its distinct targets and the sum of amount + absorbed.

For each cast at time H:

1. Next tank death = the first death of a pull tank at or after H. Only signs at or before that time count (after a tank dies the other improvises).
2. Nearest sign = the counting sign with the smallest |sign time − H| (tie: the earlier sign).
3. Unchecked Rage blames the boss holder, other = rattle holder; Rattler Slam blames the rattle holder, other = boss holder. No sign → tank unknown.
4. A tank counts as dead here if it is not among the cast's targets and is dead at H (these hits reach everyone alive, so a tank who was hit is alive). If the blamed tank is dead, no record.
5. Killed = players whose death (deduplicated) has this ability as killing ability, with H ≤ death time ≤ H + 1000.

| Field | Value |
|---|---|
| Moment | H |
| Kind | Unchecked Rage or Rattler Slam |
| Tank (or unknown), other tank, other tank dead | as above |
| Gap to the sign | \|sign time − H\| in ms, or none (UI shows it in seconds with one decimal: round(gap / 100) / 10) |
| Players hit, total damage | distinct targets, sum |
| Killed, lethal | ids; lethal = anyone killed |

Scenarios: two Unchecked Rage casts 2.4 s apart are two records; the first hit five players and a pet (5 counted, damage 5 × (100 000 + 20 000)), killed one player by Rage (another player died to a different ability and is not listed). Signs 26 s before and 12 s after a slam → the later one wins. A boss-tank melee before the hit and the tank's death after it: later signs are ignored. Without any sign the tank is unknown and the gap is none.

### 6.4 Pull-table subset

The pull table's tank-fail count includes: every Gore Rattle kill, every Rattler Slam, and Stone Venom records **only when lethal**. Unchecked Rage is never included (it hardly hurts); a survived Stone Venom is only shown in the tank panel.

### 6.5 Tank hits for `core/healing`

Per pull, for every stack event (6.1 definition) on a tank, in order: it starts a new tank hit unless the tank's last tank hit had a stack event ≤ 3000 ms earlier. New hit: start = this time, stacks = the event's stack value (at least 1) for Stone Venom, 1 for Mother's Wrath. Joining: for Stone Venom, stacks = max(stacks, stack value) if given, else +1 on a stack event. Each stack event sets the hit's end to its time + 5000.

### 6.6 Order

Tank records of the log: by pull, then moment. At equal moments: Stone Venom, then Gore Rattle kills, then untanked casts.

---

## 7. What the UI derives (stored data must allow it)

Detail in `screens.md`. The engine stores raw values only.

- **Pull table**: egg-fail column counts only wave-kind egg fails (bumps and collisions are valid plays); wave column counts all wave records; tank column as 6.4. All filtered by the max-deaths limit on `deathsBefore`.
- **Egg panel**: groups collision fails of a pull into incidents when they are ≤ 300 ms apart (chained); time buckets by `t`: before 75 s, 75–140 s, from 140 s. Regular carriers across several logs are combined by player name; if no log has any regular, everyone is treated as regular.
- **Carry tolerance**: the panel has a lower and an upper limit in whole seconds, default 5 and 12; the lower can be set 0–30, the upper 1–45, and moving one past the other drags it along. With upper U and lower L:
  - a carry with a break (not a missed pickup, not "pull ended first", held > 0) was held too long by max(0, held − U × 1000); its early damage = sum of the per-second array from index U on;
  - a *hit* carry with 0 < held < L × 1000 is a late hit;
  - unnecessary time = too long + time after break; unnecessary damage = early damage + damage after break;
  - uptime = sum of carry durations / sum of durations of the pulls in scope.
  The engine therefore stores held before break, time after break, duration, the per-second array (up to 125 s) and damage after break, and never applies a tolerance.
- **Soaks**: per-player counts of correct, missed alive, wrong group, double soaks, dead expected and boss-tank exemptions; soak rate = correct / (correct + missed alive); clean rate. The shattering panel can replace the detected groups with groups read from a raid note (MRT); then it re-judges each pull's shattering soaks itself from the soak's players and the absent-alive and absent-dead lists, with double soak = the player was in one of the two previous soaks of that pull in scope.
- **Tank panel**: hides records whose tank was already dead (the old engine never produced such a record: dead responsible tanks are skipped instead), flags the blame as uncertain when the gap to the sign, rounded to 0.1 s, is more than 20 s.

Link windows the old app used (for `src/app/links.ts`): egg fail and wave: damage taken by the player ± 3 s; carry: damage taken by the player ± max(3 s, carry duration) around the pickup; missed pickup: ± 8 s around the first cast, replay 11 s before it; soak: Soul Constrictor auras from S − 2 s to S + 4 s; untanked cast: damage taken by that ability ± 3 s; replay elsewhere starts 3 s before the moment.

---

## 8. Open

- **Open:** "Other hit" in 3.2 depends on every damage event the attempt holds (checked: the old download merged all mechanics' requests into one stream per pull). If the new request planner fetches a different set, break causes and therefore bumps/collisions can differ. Resolve by giving `eggCarriers` the damage set listed in 3.2.
- **Open:** Gore Rattle kills are taken from the raw death events, not the deduplicated deaths list (checked the loop); two identical death events would give two records. Not seen in the baseline logs as far as checked; decide whether the new engine dedupes (and list it in `parity/accepted.md` if it does).
- **Open:** A carry with no matching round keeps the "pull ended first" status even when it ended mid-pull (3.7). Kept for parity; probably a quirk.
- **Open:** Break cause counts (3.5) and the Putrid Membrane / Rancid Yolk flags (3.4) are not shown anywhere in the old UI. Kept here for parity; the builder may drop them if parity excludes them.
- **Open:** Section 5.7 (phase 2 Warden groups) is produced by the old soak module but used only by phase 2 panels; confirm whether it belongs to `soaks` or to the warden module in `ulatek-rest.md`.
- **Open:** Regular carriers are per log; with "All raid nights" the old UI unions them by player name. With ids per log, the screens spec has to say how to combine them (by name, as before).
