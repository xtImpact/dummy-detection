# Encounter: attempts, tanks, cooldown kits, survival, healing

Behaviour spec for `src/engine` (the encounter and attempt model, `core/cooldowns`, `core/survival`, `core/healing`) and for how `analyze` puts the report together. Written from the old app at `b9d6de8`. Everything here is for **every boss**; the boss supplies only the inputs named in section 1.2.

Vocabulary as in `docs/architecture.md`: *log time* is ms since the start of the Warcraft Logs report (what WCL events carry in `timestamp`), *t* is ms since the start of the pull, a *moment* is `{ pull, t, deathsBefore }`. "Player" always means an actor whose WCL `type` is `Player`; pets and NPCs are never players.

Golden counts from the frozen baseline (`parity/baseline/reports`, old engine), as a first sanity check for builders:

| Log | Pulls | Kills | Roster | Tanks (ids) | Healers | Survival checks (drops / deaths) | Consumable rows | Emergencies | Tank-hit records | Player deaths (sum over pulls) |
|---|---|---|---|---|---|---|---|---|---|---|
| `HTdZgcaDzBPXJjGM` | 33 | 0 | 20 | 113, 92 | 4 | 1925 (1433 / 492) | 659 | 376 | 66 | 651 |
| `4fKpdtPgmQBLy8zA` | 41 | 0 | 20 | 12, 43 | 4 | 2262 (1673 / 589) | 819 | 414 | 78 | 807 |
| `2FLhf86MYCnjG3TH` | 8 | 1 | 20 | 11, 6 | 4 | 496 (394 / 102) | 160 | 129 | 22 | 142 |

---

## 1. Inputs

### 1.1 Streams the engine reads

How these are fetched is `wcl.md`. What this spec relies on:

| Stream | Content | Used by |
|---|---|---|
| Fights | Mythic fights of the encounter: id, name, start, end (log time), `kill`, `bossPercentage`, `fightPercentage`, `friendlyPlayers`, `phaseTransitions` | attempts, pull list |
| Actors | id, `gameID`, name, `type`, `subType` (class of a player, e.g. `DeathKnight`, `DemonHunter`), `petOwner` | roster |
| Ability table | `gameID` → name, and `type` = school bit mask (1 = physical) | names, schools, catalog lookup |
| Deaths | WCL `Deaths` data type for the pulls | attempt deaths |
| Boss-requested | non-damage, non-death events of the boss's abilities; melee hits from the boss's tank NPC names; all `interrupt` events; deaths of named NPCs; damage of boss abilities (except those fetched with health or only when low); `cast` events of potion and Healthstone ids; `cast` events of interrupt ids | timeline |
| Hits with health | damage of the abilities a mechanic asks to have with target health (Ula'tek: Stone Venom damage 1298418, Mother's Wrath damage 1298369) | timeline |
| Low-health hits | every damage event taken by a friendly that left it with `hitPoints > 0` and `hitPoints × 100 < maxHitPoints × 35`, with health | timeline (filtered) and healing (unfiltered) |
| Damage on NPCs | per mechanic request (`damageToNpc`) | timeline |
| Defensive auras | `applybuff`, `removebuff`, `refreshbuff`, `applybuffstack` of every ability id whose name is in the defensive catalog (section 2.1, all rows) | timeline |
| Healer casts | `cast` and `begincast` events of the healers (filtered by healer name) for every ability id whose name is in the healer catalog (sections 2.4 and 2.5) | healing, signs of life |
| Healer specs | WCL `playerDetails` healers, per pull (see 1.4) | healing, roster |

Health on a hit: `hitPoints` and `maxHitPoints` are absolute numbers on the event. **Health %** of a hit = `hitPoints / maxHitPoints`, as a percentage rounded to one decimal (round half up on the tenths: round(1000 × hp / max) / 10). It is *unknown* if `hitPoints` is missing or `maxHitPoints` is missing or 0.

### 1.2 What the boss supplies

| Input | Ula'tek value |
|---|---|
| Tank signals: melee NPC names | `Ula'tek`, `Gore Rattle` |
| Tank signals: tank-only abilities | 1298417 (Stone Venom), 1298418 (Stone Venom damage) |
| Unavoidable raid damage (survival triggers) | 1296301 Mephitic Thrash, 1287265 Spectral Coils damage, 1308275 Putrid Membrane damage, 1286835 Necrotic Vapors, 1307367 Rage of the Shackled damage, 1317955 Blight Vein damage |
| Avoidable damage (union over all mechanics; by id, or by lower-case name part) | ids 1292403, 1307635, 1312150, 1299206, 1286885, 1301800, 1313531, 1303414, 1302982; name parts `caustic waves`, `noxious splash`, `rancid yolk`, `rattler slam`, `serpent's bite`, `volatile purge` |
| Tank hits for healing | Stone Venom windows (section 5.5) |

### 1.3 The attempt timeline

Each pull has one **timeline**: the union of the Deaths, Hits with health, Boss-requested, Low-health hits (filtered, see below), Damage-on-NPC and Defensive-aura streams, restricted to events whose `fight` is that pull's fight id, ordered by `timestamp` ascending with a **stable** sort. Ties keep this stream order:

1. Deaths
2. Hits with health
3. Boss-requested
4. Low-health hits, keeping only damage whose ability is one of the boss's unavoidable raid damage ids, or melee (ability 1) from a source whose actor name is one of the boss's tank melee NPC names
5. Damage on NPCs, in the order the mechanics asked for them
6. Defensive auras (if the id list was split into chunks of 250, chunk order)

Within one stream, WCL's order is kept. Consequences that matter for parity:

- A hit and an aura change at the same ms: the hit comes first. A shield that breaks on a hit was still up for that hit; a defensive applied in the same ms as a hit was not.
- A death and anything else at the same ms: the death comes first.
- **Duplicates are kept.** The same game event can be in two streams: a raid hit that a mechanic also asked for (Ula'tek: 1287265 and 1296301) is in Boss-requested without health and again in Low-health hits with health when it left the player below 35 %; a melee hit from a tank NPC that left the tank below 35 % is in both too. Rules below say when a copy has no effect.

The healer-cast stream and the unfiltered low-health stream are **not** part of the timeline; healing reads them separately (each sorted stably by timestamp).

### 1.4 Healers per pull

WCL `playerDetails` for all pulls at once lists the healers, each with a list of specs and counts. The spec of a healer is the `spec` of the **first** entry of that list ('' if none).

- If every listed healer's spec counts add up to at least the number of pulls, the same healer→spec map applies to **every** pull (even one a healer missed).
- Otherwise `playerDetails` is asked per pull and each pull gets its own map.
- If the all-pulls answer lists no healer, there are no healers anywhere: healing produces nothing.

A pull "has healers" if its map contains at least one player.

---

## 2. Spell catalog

The old catalog was keyed by **lower-case, trimmed ability name** and every ability id whose name in the log's ability table matched counted. The new catalog is keyed by id (architecture section 2.1). The ids below are **every id carrying that name in the ability tables of the three baseline logs**; an id marked `*` had matching events in the baseline answers. A row with "—" had no id in any baseline log: take its ids from the SimulationCraft dump (`tools/simc`). For parity the id set must cover all ids listed here.

Columns:

- **CD**: cooldown used for readiness, seconds. Only rows marked *kit* use it.
- **Protects**: the damage school the defensive helps against: `magic`, `physical`, or `any`.
- **Counts as**: *kit* = can be in a player's kit and judged ready/on cooldown; *active* = counts as a defensive that is up when its aura is on the player, but is never judged ready; *ext* = an external from someone else (active only); *base* = class baseline (in every kit of that class from the start).
- **Not vs tank hits**: an aura that does not count as a defensive against tank hits (used by the boss's tank duty, `ulatek-p1.md`).

No defensive has charges, and no duration is used anywhere: a defensive is up from its aura's application to its removal (section 3).

### 2.1 Defensives by class

**Death Knight**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Icebound Fortitude | 48792* | 120 | any | kit, base |
| Anti-Magic Shell | 48707*, 49088, 444740, 444741 | 45 | magic | kit, base |
| Vampiric Blood | 55233* | 90 | any | kit |
| Dancing Rune Weapon | 49028*, 81256*, 1237128, 1264353 | 120 | physical | kit |
| Rune Tap | — | 25 | any | kit |
| Tombstone | — | 60 | any | kit |
| Purgatory | 114556, 123982 | — | any | active |
| Blood Shield | 77535* | — | any | active; not vs tank hits |
| Anti-Magic Zone | 51052*, 145629* | — | magic | ext |

**Demon Hunter**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Blur | 198589*, 212800* | 60 | any | kit, base |
| Netherwalk | — | 180 | any | kit |
| Metamorphosis | 162264*, 200166* | 180 | any | kit (both the tank and the damage-dealer form share the name) |
| Fiery Brand | — | 60 | any | kit |
| Fel Devastation | — | 40 | any | kit |
| Demon Spikes | — | — | physical | active |
| Darkness | 196718, 209426 | — | any | ext |

**Druid**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Barkskin | 22812* | 60 | any | kit, base |
| Survival Instincts | — | 180 | any | kit |
| Incarnation: Guardian of Ursoc | 102558 | 180 | any | kit |
| Frenzied Regeneration | 22842* | — | any | active |
| Bear Form | 5487*, 17057 | — | any | active; not vs tank hits |
| Ironbark | 102342* | — | any | ext |

**Evoker**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Obsidian Scales | 363916* | 90 | any | kit, base |
| Renewing Blaze | 374349* | 60 | any | kit |
| Zephyr | 374227* | — | any | ext |
| Rescue | 370665*, 370666*, 370667*, 420217 | — | any | ext |
| Twin Guardian | — | — | any | ext |
| Blistering Scales | 360827*, 360828* | — | physical | ext |
| Rewind | 363534* | — | any | ext |
| Time Dilation | 357170*, 361029* | — | any | ext |

**Hunter**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Aspect of the Turtle | 186265* | 180 | any | kit, base |
| Exhilaration | 109304*, 128594 | 120 | any | kit, base |
| Survival of the Fittest | 264735* | 90 | any | kit |
| Fortitude of the Bear | — | 120 | any | kit |

**Mage**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Alter Time | 342245, 342246*, 342247, 1219545 | 50 | any | kit, base |
| Ice Block | — | 240 | any | kit |
| Ice Cold | 414658* | 240 | any | kit |
| Greater Invisibility | 110959*, 110960* | 120 | any | kit |
| Mirror Image | 55342*, 321686 | 120 | any | kit |
| Mass Barrier | — | 120 | any | kit |
| Blazing Barrier | — | — | any | active |
| Prismatic Barrier | 235450* | — | any | active |
| Ice Barrier | — | — | any | active |

**Monk**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Fortifying Brew | 115203*, 120954* | 120 | any | kit, base |
| Celestial Infusion | — | 60 | any | kit |
| Celestial Brew | — | 60 | any | kit |
| Invoke Niuzao, the Black Ox | — | 120 | any | kit |
| Dampen Harm | — | 120 | any | kit |
| Diffuse Magic | — | 90 | magic | kit |
| Zen Meditation | — | 180 | magic | kit |
| Touch of Karma | 122470*, 124280*, 125174* | 90 | any | kit |
| Life Cocoon | 116849* | — | any | ext |

**Paladin**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Divine Shield | 642* | 300 | any | kit, base |
| Divine Protection | 498*, 403876* | 60 | any | kit, base |
| Ardent Defender | 31850*, 66235 | 90 | any | kit |
| Guardian of Ancient Kings | 86659*, 212641*, 393108* | 180 | any | kit |
| Shield of Vengeance | 184662*, 184689* | 90 | any | kit |
| Lay on Hands | 633*, 471195* | 420 | any | kit |
| Blessing of Sacrifice | 6940* | — | any | ext |
| Blessing of Protection | 1022* | — | physical | ext |
| Blessing of Spellwarding | 204018* | — | magic | ext |
| Aura Mastery | 31821* | — | any | ext |

**Priest**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Desperate Prayer | 19236* | 90 | any | kit, base |
| Dispersion | 47585* | 90 | any | kit |
| Vampiric Embrace | 15286*, 15290 | 120 | any | kit |
| Fade | 586* | — | any | active |
| Translucent Image | — | — | any | active |
| Pain Suppression | — | — | any | ext |
| Guardian Spirit | 47788*, 48153 | — | any | ext |
| Power Word: Barrier | — | — | any | ext |
| Luminous Barrier | — | — | any | ext |

**Rogue**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Cloak of Shadows | 31224* | 120 | magic | kit, base |
| Evasion | 5277* | 120 | physical | kit, base |
| Feint | 1966* | — | any | active |
| Crimson Vial | 185311* | — | any | active |
| Cheat Death | 31230 | — | any | active |
| Cheating Death | 45182* | — | any | active |

**Shaman**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Astral Shift | 108271* | 90 | any | kit, base |
| Stone Bulwark Totem | — | 180 | any | kit |
| Earth Elemental | 198103* | 300 | any | kit |
| Spirit Link Totem | — | — | any | ext |
| Earthen Wall Totem | — | — | any | ext |
| Ancestral Protection Totem | — | — | any | ext |

**Warlock**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Unending Resolve | 104773* | 180 | any | kit, base |
| Dark Pact | 108416* | 60 | any | kit |

**Warrior**

| Name | Ids | CD | Protects | Counts as |
|---|---|---|---|---|
| Spell Reflection | 23920*, 385391* | 25 | magic | kit, base |
| Shield Wall | — | 210 | any | kit |
| Last Stand | — | 180 | any | kit |
| Die by the Sword | 118038* | 120 | any | kit |
| Enraged Regeneration | — | 120 | any | kit |
| Demoralizing Shout | — | 45 | any | kit |
| Defensive Stance | 386208* | — | any | active |
| Ignore Pain | — | — | any | active; not vs tank hits |
| Intervene | — | — | physical | ext |
| Rallying Cry | 97462, 97463* | — | any | ext |

Every *kit* row has its own cooldown; there is no fallback in use. (The old code had a 120 s fallback for names without one; no kit name lacks one.)

Matching is per ability **name**, not per id: two ids with the same name are the same defensive (one entry in a kit, one entry in the set of active auras; removing the aura under either id removes it).

### 2.2 School of a hit, and which defensives help

School of a hit, from the ability id and the ability table's school mask:

1. No ability id → `any`.
2. The id is in the ability table with a mask: mask exactly 1 → `physical`; mask greater than 1 with bit 1 set → `any`; mask greater than 1 without bit 1 → `magic`. A mask of 0 (or missing value) falls through to step 3.
3. Ability 1 (melee) → `physical`; else `any`.

A defensive helps against a hit if the hit's school is `any`, or the defensive protects against `any`, or the two schools are equal.

### 2.3 Interrupts

| Name | Ids | CD (s) | Class default | Tank default |
|---|---|---|---|---|
| Wind Shear | 57994* | 12 | Shaman | |
| Kick | 1766* | 15 | Rogue | |
| Spear Hand Strike | 116705* | 15 | | Monk |
| Mind Freeze | 47528* | 15 | Death Knight | |
| Rebuke | 96231* | 15 | | Paladin |
| Pummel | 6552* | 15 | Warrior | |
| Skull Bash | 93985, 106839 | 15 | | Druid |
| Disrupt | 183752*, 218903 | 15 | Demon Hunter | |
| Muzzle | — | 15 | | |
| Quell | 351338* | 20 | Evoker | |
| Counterspell | 2139* | 24 | Mage | |
| Counter Shot | 147362* | 24 | Hunter | |
| Spell Lock | — | 24 | Warlock | |
| Optical Blast | — | 24 | | |
| Axe Toss | 89766, 119914 | 30 | | |
| Silence | 15487, 220543 | 45 | | |
| Solar Beam | 78675*, 97547* | 60 | | |

Priests have no default; Monks, Paladins and Druids get theirs only if they are tanks (section 3.1).

### 2.4 Health potions and Healthstones

| Kind | Ids | Also matched by name (lower case, contains) | Cooldown |
|---|---|---|---|
| Health potion | 1234768 Silvermoon Health Potion*, 1295247 Concentrated Silvermoon Health Potion*, 431416, 431418, 370511; by name in the baseline: 1262857 Potent Healing Potion* | `health potion`, `healing potion`, `cavedweller's delight` | 300 s |
| Healthstone | 6262 Healthstone*, 452930 Demonic Healthstone*, 387636 Soulburn: Healthstone; by name in the baseline: 6201 Create Healthstone | `healthstone` | once per pull; Demonic Healthstone (id 452930, or a name containing `demonic`) 60 s |

The potion test comes first: an ability that is both is a potion. Create Healthstone counts as a Healthstone use by the name rule (no such cast inside a pull in the baseline). See Open 2.

### 2.5 Healer spells

**Direct heals** (a heal on a player that counts as a reaction). Externals in the second table count as direct heals too.

| Class | Names (ids seen) |
|---|---|
| Priest | Holy Word: Serenity (2050*), Flash Heal (2061*), Heal (—), Prayer of Mending (33076*, 33110, 41635), Power Word: Shield (17, 1246768), Power Word: Life (—), Penance (47540, 47666, 47750), Renew (139), Binding Heal (368276), Leap of Faith (73325*), Desperate Prayer (19236*) |
| Shaman | Riptide (—), Healing Surge (8004, 447415), Healing Wave (—), Chain Heal (—), Unleash Life (—), Earth Shield (379, 974, 383648), Primordial Wave (—) |
| Druid | Swiftmend (18562*), Regrowth (8936*), Rejuvenation (774*), Rejuvenation (Germination) (155777*), Lifebloom (33763*, 33778, 1227806), Cenarion Ward (—), Wild Growth (48438*), Grove Guardians (—), Adaptive Swarm (—), Overgrowth (1301989) |
| Evoker | Verdant Embrace (360995*, 361195*), Reversion (366155*, 367364), Echo (364343*), Living Flame (361469*, 361500, 361509*), Spiritbloom (—), Emerald Blossom (355913*, 355916), Twin Flame (1265980*, 1265991*), Merithra's Blessing (1256579, 1256581*, 1256688) |
| Paladin | Holy Shock (20473*, 25912, 25914), Word of Glory (85673*), Flash of Light (19750*), Holy Light (82326*), Lay on Hands (633*, 471195*), Eternal Flame (156322*), Bestow Faith (—), Holy Prism (—), Barrier of Faith (—) |
| Monk | Vivify (116670*), Enveloping Mist (124682*, 274062), Soothing Mist (115175*, 198533, 1260617), Renewing Mist (115151*, 119611), Sheilun's Gift (—), Expel Harm (115129, 451968), Zen Pulse (—) |

**Healer externals** (a heal with one of these is marked external): Guardian Spirit, Pain Suppression, Ironbark, Life Cocoon, Time Dilation, Blessing of Sacrifice, Blessing of Protection, Blessing of Spellwarding, Rescue, Spirit Link Totem, Ancestral Protection Totem, Void Shift (—). Ids as in 2.1.

**Emergency buttons** per healer spec (instant heals with a cooldown; judged ready or not at an emergency). *Baseline* = assumed known; otherwise only if that healer cast a spell of that name anywhere in the log's healer casts.

| Class / spec | Name | CD (s) | Charges | Baseline |
|---|---|---|---|---|
| Priest / Holy | Holy Word: Serenity | 60 | 2 | yes |
| | Power Word: Life | 15 | 1 | no |
| | Guardian Spirit | 180 | 1 | no |
| Priest / Discipline | Power Word: Shield | 8 | 1 | yes |
| | Penance | 9 | 1 | yes |
| | Power Word: Life | 15 | 1 | no |
| | Pain Suppression | 180 | 2 | no |
| Shaman / Restoration | Riptide | 6 | 2 | yes |
| | Nature's Swiftness (132158*) | 60 | 1 | no |
| | Ancestral Swiftness (443454*) | 45 | 1 | no |
| | Unleash Life | 15 | 1 | no |
| Druid / Restoration | Swiftmend | 15 | 1 | yes |
| | Nature's Swiftness | 60 | 1 | no |
| | Ironbark | 90 | 1 | no |
| Evoker / Preservation | Reversion | 9 | 2 | yes |
| | Verdant Embrace | 24 | 1 | yes |
| | Time Dilation | 60 | 1 | no |
| Paladin / Holy | Holy Shock | 8 | 1 | yes |
| | Lay on Hands | 420 | 1 | no |
| | Blessing of Sacrifice | 120 | 1 | no |
| Monk / Mistweaver | Renewing Mist | 9 | 2 | yes |
| | Life Cocoon | 120 | 1 | yes |
| | Thunder Focus Tea (116680*) | 30 | 1 | no |

The lookup key is the actor's class (`subType`) and the healer's spec string for that pull; any other pair has no buttons. The healer-cast stream asks for every id whose name is a direct heal, an external, or any button name above.

---

## 3. Cooldown kits and the cooldown tracker (`core/cooldowns`)

### 3.1 Kits (once per log)

For **every player actor of the log** (present in a pull or not):

- **Defensive kit** starts with the class baseline rows of 2.1, under their catalog names.
- Then every timeline event of every pull (pulls in order, timeline order) that is an `applybuff` or a `cast` of a *kit* ability (name trimmed) adds that defensive to a player's kit if not there yet. The player is the event's source if the source is a player; otherwise the target, but only if the target is a player **and the event has no source at all**. (A source id of -1 is "a source", so it does not credit the target.)
- **Interrupt kit** (one interrupt per player): the class default of 2.3; if the class has none and the player is in the log's tank list (section 4.8, all tanks), the tank default. Then every timeline `interrupt` or `cast` event whose source is a player and whose ability is an interrupt of 2.3 sets that player's interrupt to it (with its cooldown). The last one in pull order and timeline order wins.

### 3.2 The tracker (once per pull per user)

A tracker walks one pull's timeline in order. Each user (survival, the boss's tank duty, the interrupt builder) runs its own tracker and feeds it each event **before** asking about that event's moment, so the state at a question includes the current event and everything earlier in timeline order.

On each event:

1. `cast` event: the **consumable user** is the first of (source, target) that is a player. If there is one and the ability is a health potion (2.4): potion count +1, last potion time = now. Otherwise, if it is a Healthstone: Healthstone count +1, last Healthstone = now, remembering whether it was demonic.
2. `cast` event whose source is a player and whose ability is a *kit* defensive: that defensive's last use for the source = now.
3. Source is a player and (the event is an `interrupt` of any ability, or a `cast` of an interrupt of 2.3): last interrupt time for the source = now.
4. If the target is not a player, stop here.
5. `removebuff`: the target's active set loses that ability name (exact name from the ability table).
6. `applybuff`, `refreshbuff` or `applybuffstack` of any defensive of 2.1 (all rows): if the name is not in the target's active set yet, the target's **defensive count** +1, and if it is a *kit* defensive its last use for the target = now. Then add the name to the active set.

So a `refreshbuff` of an aura that was already up before the pull's first event of it counts as a new use. Externals count for the player who has the aura, not for the caster.

**Active defensives against a school** (player, school): names in the active set that help against that school (2.2).

**Ready at a moment** (player, log time `T`, school):

- Defensives: every kit defensive that is not in the active set (compared lower case), helps against the school, and either has no use yet in this pull or `T − last use ≥ cooldown`. Sorted by name (plain string order).
- Potion ready: no potion yet in this pull, or `T − last potion ≥ 300 000`.
- Healthstone ready: no Healthstone yet in this pull, or the last one was demonic and `T − last ≥ 60 000`. After a normal Healthstone it is never ready again in that pull.

**Interrupt candidates at a moment** (players, `T`), used by the interrupt builder (`ulatek-rest.md`): players sorted by name (locale-aware, see 6.4); skip those without an interrupt in their kit and those dead at `T` (4.5); each is *ready* if no interrupt yet in this pull or `T − last interrupt ≥ cooldown`, else *on cooldown*.

---

## 4. Attempt model (`Encounter` / `Attempt` / `Roster`)

### 4.1 Pulls

The fights are sorted by start time (stable) and numbered from 1. Per pull:

| Field | Rule |
|---|---|
| number | position in that order, from 1 |
| fight id | WCL fight id |
| kill | WCL `kill`, absent = false |
| boss % | `bossPercentage`, else `fightPercentage`, else 0; rounded to one decimal (round(10 × v) / 10) |
| start, end | fight start and end, log time |
| duration | end − start |
| deaths | number of attempt deaths (4.3) |
| players | the present players (4.2), ascending by id |
| phase transitions | WCL `phaseTransitions` (id, start), sorted by start, then id |

Kills = pulls with kill; wipes = pulls − kills.

### 4.2 Presence

A player is present in a pull if they are in the fight's `friendlyPlayers` (only ids that are player actors), or appear as source or target of any event of that pull's timeline. The healer-cast stream and the unfiltered low-health stream do not add presence. Pets never count; they are not mapped to owners for presence.

**Pet owner** (roster question): for an id that is a player, the id itself; for an actor with a `petOwner` that is a player, that owner; otherwise none. Only the add-damage builder uses it.

**NPC lookup by game id**: the first actor in ascending report-id order whose `gameID` matches; none if absent.

Unknown names are '' and unknown classes are ''.

### 4.3 Deaths

The attempt's deaths are the timeline's `death` events whose target is a player, in timeline order, keeping only the **first** event per (player, timestamp). Each keeps its event (killer, killing ability).

**deathsBefore** at log time `T` = number of attempt deaths with timestamp **strictly less** than `T`. A death record's own death is not counted, nor any other death in the same ms. Every record carries the deathsBefore of its moment.

**Died between** (player, from, to): the player has a death with from ≤ time ≤ to (both inclusive).

### 4.4 Lethal hit

A hit is lethal if its `overkill` is above 0, or its target died between (hit time − 50) and (hit time + 50).

### 4.5 Alive or dead at a time

**Signs of life** of a player in a pull: the timestamps of timeline events and of that pull's healer-cast events where the player is the **source** of a `cast`, `begincast` or `interrupt`, or the **target** of a `damage` or `applydebuff`. Damage the player deals is not a sign (it goes on after death).

A player is **dead at `T`** if they have a death strictly before `T`, and, taking the latest such death `D`, there is no sign of life with `D + 1000 < sign ≤ T`. (Signs in the first second after a death are ignored, since they may belong to just before it.)

**Time alive** of a player in `[from, to]`: its length minus the time spent dead in it, where each death `D` lasts from `D` until the first sign of life after `D + 1000` (to the end when there is none; a battle res shows as the next sign). Overlapping deaths count once. **Alive again at** after a death `D`: that first sign of life after `D + 1000`, or none.

### 4.6 Phase at a time

The phase of a record is the id of the last phase transition of its pull with start ≤ the record's log time; phase 1 if there is none. (The new `PullSummary.phases` carries keys; the same rule applies.) **Phase start** (pull, phase id): the start of the first transition with that id, or none if the pull never got there.

### 4.7 Moment

Record at log time `T` in pull `P`: `pull` = P's number, `t` = `T − P.start`, `deathsBefore` as in 4.3. Records refer to players by id.

### 4.8 Tanks

**Score** over every timeline event of every pull (pulls in ascending fight-id order, events in timeline order): for events whose target is a player and that have an ability id:

- +10 if the ability is one of the boss's tank-only abilities (any event type: debuff application, damage, removal...);
- otherwise +1 if it is a `damage` event of ability 1 (melee) whose source actor's name is one of the boss's tank melee NPC names.

Duplicated copies (1.3) each score. Players are ranked by score, highest first; ties keep the order in which players first scored.

- **Log tanks** = the first two of the ranking.
- **Pull tanks** = the ranking restricted to players present in that pull, first two. "Is tank" in a pull means one of these.
- **Other tank** of a player = the first pull tank who is not that player (with one pull tank, the other tank of a non-tank is that tank, and a tank has none).
- **All tanks** (report tank list, roster role) = log tanks, then each pull's tanks in pull order, without repeats.

### 4.9 Roster

The roster lists every player present in at least one pull: id, name, class, role, healer spec, number of pulls present. Order: by name (locale-aware, 6.4); equal names keep first-seen order (pull order, then presence order within the pull).

Role: `tank` if in all tanks; else `healer` if in the healer list (5.1); else `dps`. Healer spec = the healer's spec from 5.1.

---

## 5. Healing (`core/healing`)

Only pulls that have healers (1.4) are looked at.

### 5.1 Healer list

For every pull with healers, every healer of that pull's map who is a player contributes the spec they had in that pull. Per healer: spec = the most frequent; on a tie the one that occurred first; pulls = number of pulls contributed. Sorted by name (locale-aware).

### 5.2 Healers of a pull

The pull's healers are the player ids of its map, sorted by name (locale-aware). **Alive healers at `T`** = those not dead at `T` (4.5), in that order.

### 5.3 Heals

From the pull's healer casts (sorted stably by timestamp), per event with a source:

- `begincast`: remember its time for (healer, ability id), replacing any earlier one. It is never cleared.
- `cast`: append its time to the healer's cast times for that spell name (lower case, trimmed). If the target is a player and the spell is a direct heal or a healer external (2.5), it is a **heal** of that healer on that target:
  - **hard cast** if a remembered begincast exists for (healer, ability id) and `150 ≤ cast − begin ≤ 3500`;
  - **heal start** = the begincast time for a hard cast, else the cast time;
  - **external** if the spell is a healer external.

Heals are kept per (healer, target) in cast order. "Known spells" of a healer = names of every `cast` they have in the healer-cast stream of any pull.

### 5.4 Ready emergency buttons

For healer `H` at log time `T`, for each button of `H`'s class and that pull's spec (2.5): skip it if it is not baseline and not among `H`'s known spells. Otherwise replay `H`'s casts of that spell name in this pull with cast time < `T` (stop at the first cast ≥ `T`), keeping a list of recharge end times:

1. Drop every recharge end ≤ the cast time.
2. Append (last remaining recharge end if any, else the cast time) + cooldown. Charges recharge one after another.
3. If the list is longer than the charges, drop its first entry.

The button is **ready** if fewer than `charges` recharge ends are > `T`. The ready buttons are kept in table order.

### 5.5 Emergencies

**Low hits** of a pull: its unfiltered low-health stream (sorted stably by time), keeping `damage` events whose target is a player and whose health % is known, not 0, and below 35. No tick, avoidable or ability filter. Trigger name = ability name, else 'Unknown' if the event has no ability id, else the id as text.

For each low hit in order:

1. Skip it if the victim is a tank of this pull.
2. **Concurrent low** = the set of distinct players with a low hit within 2000 ms either side (inclusive; tanks included, the victim included).
3. Skip it if concurrent low has more than 3 players, or the victim's last emergency in this pull was less than 4000 ms ago.
4. The victim's last emergency = now. (This happens even if step 6 then skips the hit.)
5. **Time to death** = first death of the victim at or after the hit minus the hit time, or none. **Died** = time to death is known and ≤ 4500.
6. Reactions: one per alive healer at the hit (5.2) other than the victim. If there are none, no record.
   - The **reaction heal** is the first heal of that healer on the victim (cast order) with cast ≥ hit, heal start ≥ hit − 500, and heal start ≤ hit + 4000.
   - Status: no heal; hard cast; or instant (a heal that is not a hard cast).
   - Reaction time = max(0, heal start − hit), none without a heal. Also stored: the heal's spell, whether it was external, the ready buttons at the hit (5.4) and whether there was any.
7. **Fastest** = the reaction with the smallest known reaction time; ties go to the earlier healer in name order.
8. If the victim did not die (step 5) and the fastest reaction time is ≤ 1200, every reaction with no heal is marked **covered by another**.
9. Record at the hit's moment: victim, trigger, health %, concurrent low count, died, time to death (raw ms), fastest reaction time and healer, reactions.

### 5.6 Tank-hit reactions

The boss names the mechanic that supplies **tank-hit windows** (tank, start, end, stacks). For Ula'tek, per pull, walking the timeline (full rules for Stone Venom belong to `ulatek-p1.md`; this is the part healing needs):

- A *stack event* is a Stone Venom (1298417) `applydebuff` or `applydebuffstack`, or a Mother's Wrath damage (1298369) `damage`, on a pull tank.
- For a stack event on tank `K`: take `K`'s latest window. If there is none, or the event is more than 3000 ms after that window's last stack event, open a new window: start = now, stacks = the event's `stack` (at least 1, 1 if absent) for Stone Venom, 1 for Mother's Wrath. Otherwise, for Stone Venom only: stacks = max(stacks, event `stack`) if the event has one, else +1 if it is an `applydebuffstack`.
- Then the window's last stack event = now and its end = now + 5000.
- Windows are listed in the order they were opened.

For each window in each pull with healers:

1. **Health samples**: `damage` events on the tank with start ≤ time ≤ end, from the timeline and from the unfiltered low-health stream together (both copies count), with known health % (0 counts here).
2. Reactions: one per alive healer at the window start (5.2). If there are none, no record. Per healer, the heals on the tank with cast time from start − 1000 to end (inclusive): healed = any; reaction time = max(0, heal start of the first of them − window start), none if not healed; heal count; used an external = any of them is external; spells = distinct spell names in cast order, at most 4.
3. Fastest as in 5.5 step 7. Healers who healed = count of healed reactions.
4. Record at the window start's moment: tank, stacks, lowest health % among samples (none if no sample), tank died = died between start and end, any healed, healers who healed, fastest reaction time and healer, reactions.

---

## 6. Survival (`core/survival`)

### 6.1 Checks

Per pull, one tracker (3.2) and the pull's potion and Healthstone **use times** per player, collected up front over the whole pull from timeline `cast` events (user and kind as in 3.2 step 1).

Walk the timeline in order. For each event: feed the tracker; then, if the target is not a player, go on. Then:

**A. Health drop.** The event is a `damage`, not a `tick`, with an ability that is one of the boss's unavoidable raid damage ids. It makes a check if its health % is known, not 0, below 35, and the player's previous **drop** check in this pull is at least 4000 ms earlier (or there is none). Death checks do not count for this gap, and skipped hits do not start one. Trigger = ability name, else the id as text. Health % as computed. Potion window: from 1500 ms before to 3500 ms after.

Copies of a raid hit without health (1.3) never make a check. Tanks are checked like everyone else.

**B. Death.** Otherwise, if the event is one of the attempt's deaths (4.3; only the first copy per player and ms): the killing ability is `killingAbilityGameID`; its name is 'Unknown' if absent, else the ability table name, else the id as text. No check if that ability is avoidable (its id is in the boss's avoidable ids, or its trimmed lower-case name contains one of the avoidable name parts). Otherwise a check with health 0. Potion window: from 3500 ms before to the death itself (0 after).

### 6.2 What a check stores

With `T` = event time, `S` = school of the trigger ability (2.2; for a death, of the killing ability; none → `any`):

| Fact | Rule |
|---|---|
| kind | drop or death |
| trigger, health % | as above |
| active defensives | tracker's active defensives of the player against `S`, sorted by name (plain string order) |
| had a defensive | active defensives not empty |
| potion here / Healthstone here | the player has a potion (Healthstone) use time `u` with `T − before ≤ u ≤ T + after` (both inclusive), from the up-front list (so a use **after** the hit counts) |
| used anything here | had a defensive, or potion here, or Healthstone here |
| ready defensives | tracker's ready defensives at `T` against `S` |
| potion ready | tracker says ready **and** not potion here |
| Healthstone ready | tracker says ready **and** not Healthstone here |
| anything ready | ready defensives not empty, or potion ready, or Healthstone ready |
| potion used so far / Healthstone used so far | the tracker's count for the player is above 0 at this moment (events up to and including this one), not over the whole pull |

### 6.3 Consumable use per pull and player

After walking a pull: one row per present player (ascending id): potion count, Healthstone count (both from the tracker, so whole pull), and the defensive count (3.2 step 6: how many times a defensive aura of any kind became active on them).

### 6.4 Orders and comparisons

- **Locale-aware name order** = the JavaScript default `localeCompare` of the runtime (Node's ICU, default locale). Names contain accents (for example À, ì), so a plain code-unit sort differs.
- **Plain string order** (sorted defensive names) = code-unit order.

---

## 7. Assembly and record order

The core modules run first (survival, then healing), then the boss's mechanics in the boss's order. In the new design each writes its own report key; nothing is merged. The old app merged lists that several modules filled and then sorted them stably by (pull number, log time); none of the lists in this spec was filled by more than one module, so their order is exactly as produced:

| List | Order |
|---|---|
| pulls | pull number |
| roster | 4.9 |
| tanks | all tanks, 4.8 |
| healers | 5.1 |
| survival checks | pull order; within a pull timeline order (by time, ties as in 1.3) |
| consumable rows | pull order, then player id |
| emergencies | pull order (pulls with healers only); within a pull low-hit order |
| tank-hit reactions | pull order; windows in opening order |
| reactions inside a record | healer name order |

Report-level facts: title = log title, else the code. Log start = report start time. Last pull end = report start + the largest pull end (pull ends are log time); if the report start is 0, it stays 0. Date = the UTC calendar date of the report start (of now if the start is 0). Boss name = the first fight's name in WCL's order, else the boss's own name. Difficulty is always 5.

---

## 8. What stays in the UI

The engine stores raw facts; the panels (`screens.md`) apply:

- **Survival**: a check is "missed" if nothing was used here and anything was ready. All per-player tallies, rates and their sort.
- **Healing emergencies**: the two survival limits (default 0.5 s and 1.7 s) are UI settings. The engine stores time to death in ms, the died flag (fixed 4500 ms in the engine), status, reaction time, covered-by-another, and whether a button was ready. The UI drops emergencies whose time to death is below the first limit, and excuses a no-heal when it was covered, or when no button was ready and the victim died within the larger of the two limits. Averages and medians of reaction times are UI-side.
- **Tank-hit reactions**: "tank got low" (lowest health below 30 %) and all rates are UI-side.
- Phase filter (4.6), max-deaths filter (deathsBefore ≤ the limit), called-wipe cut-off.

---

## 9. Open

1. **Ids for catalog names missing from the baseline logs** (every "—" in section 2, e.g. Rune Tap, Shield Wall, Pain Suppression, Riptide). Checked: the ability tables of all three baseline logs. They must come from the SimulationCraft dump. Name matching (old) and id matching (new) give the same result on the baseline only if the listed ids are all present; on a future log a missing id silently drops a defensive.
2. **Create Healthstone (6201)** counts as a Healthstone use because its name contains "healthstone". No such cast falls inside a baseline pull, so parity does not depend on it. Keep it for fidelity or drop it as a fix and list it in `parity/accepted.md`.
3. **Duplicate events in the timeline** (1.3) change tank scores (a low melee hit scores twice) and health samples in tank-hit records. They do not change survival checks. If the new fetcher merges streams differently, the tank ranking is the risk; not checked whether the top two would change without duplicates.
4. **Healer map for all pulls**: when every healer's spec counts cover the number of pulls, every pull gets every healer, even a pull a healer missed. An absent healer has no deaths, so is never "dead", and gets a no-heal reaction in that pull. Kept for parity; not checked whether it happens in the baseline.
5. **Begincast pairing** is never cleared after use (5.3), so an instant cast of the same spell 150–3500 ms after an old, unrelated begincast counts as a hard cast. Kept for parity.
6. **The emergency gap** (5.5 step 4) is set before the "no alive healer" skip. Kept for parity.
7. **Role overlap**: a player who is both in all tanks and in the healer list becomes a tank. Not seen in the baseline.
8. **Pets** are never resolved to owners in survival or healing (heals from pets, hits on pets are ignored). Intended.
9. **Ula'tek tank-hit windows** are described in 5.6 because healing needs them; `ulatek-p1.md` owns Stone Venom. If the two differ, align them.
