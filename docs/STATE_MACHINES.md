# State machines

What the app keeps as state, the states each part can be in, what must hold in each (the invariants), and what moves it from one to
another. Most of these machines are implicit: a few nullable variables and the `await`s between them. Where the code can reach a
state it should not, the finding is listed with its evidence, the fix and the test that guards it (see [Findings](#findings)).

Keep this file in step with the code: when a transition, a guard or a token changes, change its table here.

Legend: **→** a transition, *async* marks a step with an `await` (another transition can run in the gap), **token** is a counter
bumped by each start so that only the newest run applies its result ("latest wins").

---

## 1. The map's doors, triggers and outputs (`src/viewer/mapIO.ts`)

Explicit machines that copy Source SDK 2013 (`game/server/doors.cpp`, `func_movelinear.cpp`, `triggers.cpp`, `logicrelay.cpp`). One
`MapIO` per loaded map, stepped every frame by `MapScene.updateDoors` with the players (characters that are not buildings or
hidden; team 2 RED, 3 BLU).

### 1.1 func_door (`CBaseDoor`)

States (`IoDoor.state`, the SDK's `m_toggle_state`): `bottom` (TS_AT_BOTTOM), `up` (TS_GOING_UP), `top` (TS_AT_TOP), `down`
(TS_GOING_DOWN). Spawns at `top` when it starts open (spawnpos 1, or the obsolete flag 1), else `bottom`.

| From | Event | Guard | To | Side effects |
|---|---|---|---|---|
| bottom, down | Open | not locked | up | area portals open; moving sound unless already moving; OnOpen |
| top, up | Open | | (same) | none |
| any but bottom | Close | | down | moving sound unless already moving; OnClose (fires again if already going down, as the SDK) |
| bottom | Toggle | not locked | up | as Open |
| top | Toggle | not locked | down | as Close |
| up, down | Toggle | | (same) | none |
| any | Lock / Unlock / SetSpeed | | (same) | `locked`, `speed` |
| up | reaches its end | | top | arrived sound; OnFullyOpen (OnFullyClosed with the obsolete flag); `returnAt = now + wait` unless toggle (32) or wait −1; touch armed if toggle |
| down | reaches its end | | bottom | arrived sound; OnFullyClosed (swapped with the obsolete flag); area portals shut 0.5 s later; touch armed |
| top | `now ≥ returnAt` | | down | as Close |
| up, down | its next step would put it into a player who is not already in it (blocked) | not force closed | does not move this step; turns back if `wait ≥ 0` (down → up, else → down); every other door of its name with `wait ≥ 0`: going down → up, else → down (one at rest included) | as Open/Close |
| up, down | blocked | force closed | does not move this step | none |
| bottom, top | a player touches it | touch flag (1024), touch armed, not locked | toggle at top → down; else not top/up → up | touch disarmed (`SetTouch(NULL)`) |
| up, down | nothing left to go (distance 0) | | top / bottom at once | as reaching its end (LinearMove's immediate MoveDone) |

Invariants:

- `state ∈ {bottom, top}` ⇒ `pos` is its closed / open end.
- `returnAt ≠ null` ⇒ `state = top`, not toggle, `wait ≠ −1`.
- `portalOpen` from the first Open until 0.5 s after it is shut (`portalCloseAt`); an Open in that half second keeps it open.
- A blocked door's `pos` does not change in that step.
- Touch is armed at spawn, at the bottom, and at the top for toggle doors only; a touch that sets it going disarms it.

### 1.2 func_movelinear (`CFuncMoveLinear`)

States: at rest (`goal = null`) or moving to `goal`. Its position runs from `closedAt` (position 0) to `closedAt + distance`
(position 1); it spawns at its `startposition`.

| Event | Guard | Result |
|---|---|---|
| Open / Close / SetPosition f | the goal is more than 0.001 from where it is | goal set (the moving sound if it was at rest) |
| Open / Close / SetPosition f | already there | nothing: no MoveDone, no outputs |
| SetSpeed | | `speed` |
| reaches the goal | | at rest; stop sound; OnFullyOpen at position 1, OnFullyClosed at 0 (area portals shut 0.5 s later) |

### 1.3 Triggers (`CBaseTrigger`, `CTriggerMultiple`, `trigger_once`)

State per trigger: `disabled`, `touching` (player ids), `nextTrigger` (OnTrigger's wait), `removed` (a trigger_once that fired).
A player touches it when its hull reaches into the trigger's brushes and the trigger's filter lets its team in.

| Event | Result |
|---|---|
| a player starts touching | OnStartTouch; OnStartTouchAll when he is the first |
| a player stops touching | OnEndTouch; OnEndTouchAll when he was the last |
| touched and `now ≥ nextTrigger` | OnTrigger; `nextTrigger = now + wait`; a trigger_once (wait −1) is removed |
| Enable / Disable / Toggle | `disabled` (a disabled trigger touches nobody: those touching end their touch the next step) |
| DisableAndEndTouch | each toucher's end touch, then disabled |

### 1.4 Relays, logic_auto, the event queue

- logic_relay: `disabled`; Trigger fires OnTrigger unless disabled; Enable / Disable / Toggle.
- logic_auto: its OnMapSpawn / OnMultiNewMap / OnMultiNewRound fire when the map starts (`start()`).
- Outputs go through a queue (`g_EventQueue`): each fires at `now + delay`, at most `times` times (−1: always). Targets are a name,
  a prefix ending in `*`, `!self` / `!caller`. Events that come due queue more; those due now run in the same step (at most 1000
  rounds a step).
- A door the round's logic opens (`openedElsewhere`, which the viewer does not run) is opened as the map starts.

### 1.5 Held doors (the Map panel's Doors)

`hold ∈ {null (auto), open, closed}`, set by `setHold`. Held: triggers, touches and outputs are not run; each step opens (unlocking)
or closes the doors that are not already going that way. Back to auto: `start()` (the map starts again: doors where they spawn,
queue emptied, autos fired) and the `reset` hook stops every door's sound.

Invariant: `MapScene.doorMode` and `io.hold` agree from the first frame the doors exist (the mode set while the map was still being
read is applied when its `MapIO` is made).

---

## 2. A door's sounds (`MapScene.doorSound`)

States per door: silent, moving (a looped sound, `movingSound`), arrived (a one-shot). The moving sound's handle comes back *async*.

| Event | Result |
|---|---|
| start | `moving = true`; `soundToken++`; the old moving sound stops; the new one is kept when it comes back only if no newer start or arrival came first (`token === soundToken`) and it is still moving |
| arrive | `moving = false`; `soundToken++`; the moving sound stops; the arrived sound plays |
| the map starts again (`reset`) | every door: `soundToken++`, moving sound stopped, `moving = false` |

Invariant: a moving sound plays only while its door is moving, and only the newest start's.

---

## 3. The map in the scene (`loadWorldMap` / `removeWorldMap`, `MapScene`)

States: **none** (`worldMap = null`), **loading** (`worldMap = map`, `map.load` pending), **loaded**, **failed** (back to none
with a message). `MapScene.disposed` marks a map taken out; its `load` checks it after each of its own awaits.

| From | Event | To | Notes |
|---|---|---|---|
| none / loading / loaded | pick map B ≠ current | loading B | the current one is removed first (sounds, particles, collision, sky restored) |
| loading / loaded A | pick A again | (same) | only the props' hidden list is applied |
| loading | `map.load` resolves, still `worldMap === map` | loaded | status cleared, settings applied, collision read *async*, sky set *async* |
| loading | `map.load` resolves, superseded | (newer map's state) | returns without touching anything |
| loading | `map.load` throws, still current | none | "Could not load …" |
| loaded | Remove | none | |

Invariants: after every await in `loadWorldMap`, nothing is applied unless `worldMap === map`; the status row (`mapStatus`) belongs
to the current map's load only; `worldSolid.map === worldMap`; the sky before the map is kept in `skyBeforeMap` while a map's
sky is shown (the sky itself is latest-wins by `skyToken`).

---

## 4. Play mode (`startPlay` / `stopPlay` in `tab.ts`, `PlayController` in `play.ts`)

Top level: **off** (`play = null`, `playActor = null`), **starting** (*async*: max health, item list, taunt weapon, weapon
profiles), **on** (`play.active`), back to off by `stopPlay`.

| From | Event | Guard | To |
|---|---|---|---|
| off | Play | a character selected with its sequences read | starting |
| starting | each await resumes | the same character still selected and Play not already on (checked after each await) | starting / on; else abandoned (nothing to undo but the hit reactions and hazards it reset) |
| starting | the last await done | | on: `play` and `playActor` set together, in one synchronous run (no await between the last check and `play.start()`), so two starts cannot both turn it on |
| on | Esc / the play button / `onExit` | | off |
| on | another class picked for the player | | off, then starting again with the view kept (`replay`) |
| on | another character selected | | off (`syncHud`) |
| on | the player's character removed | | off first, then the removal (see finding 3) |

Invariants: `play !== null ⇔ playActor !== null`; `playActor` is in `entities` while Play is on; the respawn timer and the
Engineer's PDA exist only while it is on (`stopPlay` cancels and stops them).

Inside `PlayController` (all cleared by `stop()` and `respawnAt()`, the taunt by bumping `tauntToken` so a taunt still being made
is dropped):

| Sub-state | Values | Notes |
|---|---|---|
| mouse capture | none / captured (`captureGeneration`) | a capture from an older start is released, its events ignored |
| taunt | none / taunting (`main`, `outro`, `attack`) / fading | `startTaunt` is *async* (the plan), applied only if `tauntToken` is unchanged, it is running and not already taunting |
| taunt remaps (`IN_ATTACK`, `IN_ATTACK2`, `IN_FORWARD`) | allowed from `remapAt` | `PlayTauntRemapInputScene`, buttons in the item's order: nothing before the scene playing has run its `duration`; pressed plays its scene (again, if playing), held plays it only from another scene, let go of plays its released scene when its pressed one is playing; never in the outro. Its next `remapAt` is that scene's length |
| taunt movement | `allowMove` off / on | off at the start; the part's `AE_TAUNT_ENABLE_MOVE` / `_DISABLE_MOVE` set it as its clock passes them (again after a loop back). Off: no speed, no turn, the leans back to 0. On a map the forward move goes through the world's movement (the hull, steps, friction), without footsteps |
| sniper rifle zoom | unzoomed / zoomed (`SniperState`), with `unzoomAt` and `rezoomAt` after a shot | CTFSniperRifle: the zoom key held toggles it each 0.3 s (not in the air); jumping unzooms and loses the charge; the charge builds 50/s once the key's wait is over and not between a shot and its unzoom, else drains 75/s; a zoomed shot unzooms 0.5 s later and zooms back in 0.9 s after. Zoomed: FOV 20 over 0.1 s, no viewmodel, the scope and its meter from the eyes |
| long taunt stop | `stopAt` | EndLongTaunt: stopped before `minTime` (2 s, or the item's `min_taunt_time`), the outro waits for it |
| taunt sounds | scene lines and sequence sounds fired once (`CueClock`); item sounds from the taunt's start | a loop back (`LoopToTime`) does not fire what starts before it again; the item's success sound plays until a sound on its channel takes it over (the outro's), its sound loop until the outro or the end |
| meal | none / eating or drinking | the class's taunt04; then the item's meter |
| taunt picker | closed / open (`picking`) | |
| weapon | idle / firing / spinning / scoped / healing | `resetWeaponInput` puts it back to idle on a switch, a death, a respawn, a stop |
| the Huntsman's arms (`bowArmsStep`) | rest → drawn (the pull, then its drawn loop) → strained past 5 s (its strain, then its loop) → rest (the shot's fire, or the let-down's dry fire without one) | reset to rest with the weapon input |

### 4.1 Dead and respawning

States: alive, dead (`viewer.isDamaged`), respawn pending (`respawnTimer`, a map with spawn points only). The timer stops itself
when Play ends, the player changes, or he is alive again; `respawn` checks the same before it places him.

### 4.2 The Engineer's PDAs (`makeEngyPda`, `engyPda.ts`)

| State | Values |
|---|---|
| menu | hidden / build / demolish (by the weapon held; hidden while placing or off) |
| placing | none → reading the blueprint (*async*: its sequences, then its model) → placing (follows the look) | 
| each building | none → building (its construction sequence at half rate) → finished (after its build time) |
| metal | 200 at the start, the cost taken when placed |

| Event | Result |
|---|---|
| 1–4 on the Construction PDA, item active | placing: the toolbox out, the blueprint read (dropped if placing ended meanwhile) |
| attack while placing | valid, affordable, not built: metal taken, the building up, his line, the wrench out |
| the weapon switched while placing | the blueprint dropped |
| 1–4 on the Destruction PDA | the building blown up |
| Play ends | timers cleared; buildings still going up are finished at once; the blueprint dropped; the menu removed |

Invariants: at most one blueprint; a building in `built` is in the scene (`alive`); the menu is hidden while placing.

### 4.3 The Grappling Hook (`grapple.ts`, `play.ts`, `worldCollision.ts`)

Copies `CTFGrapplingHook`, `CTFProjectile_GrapplingHook` and `CTFGameMovement::GrapplingHookMove`. Run once a world tick (66 a second)
after the player's move; off a map there is nothing to hook (every shot is denied).

Hook states: **none** → **flying** (1500 u/s, straight) → **latched** (world: 3 units off the surface, facing into it; player: riding
him) or **fading** (struck sky: removed after 1 s) → none.

| From | Event | Guard | To | Side effects |
|---|---|---|---|---|
| none | fire held (or the action key, H) | hook out; `now ≥ nextAttack`; something within 2000 units along the aim that is not sky | flying | WeaponGrapplingHook.Shoot; the body's grapple shot; the arms' fire start → fire idle; `nextAttack = now + 0.5` |
| none | fire held | nothing (or sky) within 2000 | none | Player.DenyWeaponSelection, once a press |
| flying | strikes a character of the other team | | latched (player) | ImpactFlesh, its flesh loop |
| flying | strikes the world | not sky | latched (world) | ImpactDefault |
| flying | strikes sky | | fading | |
| latched | fire let go | latched in the world | none | the arms' pull end |
| latched (player) | fire let go | | latched (player), `releasedAfterLatched` | kept until the next shot or his death |
| latched | jump held (IN_JUMP) | | none | the move's jump off it this tick: +375 up, at most 750 (not the Heavy); `nextAttack = now + 0.5` |
| latched | its think (every 0.1 s) | the owner dead, or the player it holds gone or down | none | |
| any | the hook put away (Holster) | not holding a player | none | |
| any | Play stops, the player dies or respawns | | none | everything let go |

While latched, the move (each tick): off the ground; velocity straight at the target's centre from the player's at 750 (Heavy ×0.7, a
Pyro on a player ×0.7), or what reaches it this tick; at a player, 64 short of him; within 100 units of the target's origin slowed to
nothing at 80; the keys' move zeroed. The body plays its air walk, ACT_GRAPPLE_PULL_IDLE (the Engineer's own). The reel loop plays
while latched (from its wave's cue point), ReelStop when it lets go.

Invariants: at most one hook; `latched` only on a hook that is not fading; `nextAttack` never earlier than 0.5 s after a shot or a jump
off; the action key's weapon switch is undone on its release only if the hook is still the weapon out.

---

## 5. Latest-wins loaders

Every async load that a newer one can supersede carries a token and drops its result when the token moved on:

| Token | Guards |
|---|---|
| `Entity.showToken` | a character's model and animation (`show`) |
| `Entity.loadoutToken` | its cosmetics and weapon (`applyLoadout`) |
| `Entity.faceToken`, `tauntFxToken` | its face and its taunt's sounds |
| `skyToken`, `reflectionToken` | the scene's sky and reflections |
| `previewToken`, `warPaintViewToken` | the item preview, the war paint view |
| `Viewer.propSimToken` | the props' physics (`startProps` / `stopProps`) |
| `PlayController.tauntToken`, `captureGeneration` | a taunt being made, a mouse capture |
| `MapDoor.soundToken` | a door's moving sound (section 2) |
| `vm.token` with `viewmodelSwapping` | the first-person arms and weapon: hidden from the new model until its weapon is on and drawing, mirrored (flip_viewmodel) from the same moment |
| `worldMap === map` (identity) | everything a map's load applies (section 3) |

Invariant: after an `await`, a loader compares its token (or identity) before it changes shared state, and also checks that its
entity is still in `entities`.

---

## Findings

Reachable invalid states or transitions found in the code, by impact. Each was confirmed against the code path (and, for the
doors, against the SDK), fixed, and has a regression test where the logic can be run outside the app.

### Issue A: doors do not run as the game's (high: wrong map behaviour, a possible frame stall)

| # | Invalid state / transition | Evidence | Fix | Test |
|---|---|---|---|---|
| A1 | func_movelinear fires OnFullyOpen / OnFullyClosed when told to go where it already is; an output that sends it there again loops every step up to the queue's 1000-round guard | `linearInput.to` set `goal` even when `goal === pos`; `step` then ran `linearDone`. SDK: `InputOpen` / `InputClose` move only when not already there, `SetPosition` only past 0.001 | no goal when within 0.001 | `func_movelinear: Open where it already is does nothing` |
| A2 | a blocked door that is force closed or never returns (wait −1) moved through the player | `step` advanced `pos` whenever it did not turn back. SDK: the push fails, the door does not move that frame | a blocked door does not move this step | `a blocked door stays put while blocked` |
| A3 | a door with nothing to go (distance 0) stayed `up` / `down` for ever, never firing OnFullyOpen / OnFullyClosed | `step` skipped a door whose target equalled its position. SDK: LinearMove to where it is calls MoveDone at once | arrive at once | `a door with no distance to go arrives at once` |
| A4 | a blocked door's named group: doors of it at rest were not driven | only moving doors were turned. SDK: each door of the name with wait ≥ 0 gets DoorGoUp if going down, else DoorGoDown | `blocked()` drives the whole group as the SDK | `a door blocked drives its named group too` |
| A5 | a touch door stayed shut for a player still touching it when it closed; a toggle touch door at the top did not close for a player still in it | touch was edge-triggered (a new touch only). SDK: Touch runs every tick while touching, is turned off while moving and re-armed at the bottom (and the top for toggle doors) | `touchArmed`, level-triggered | `a touch door opens again for a player still touching it` |

### Issue B: the Doors setting and door sounds (medium: wrong state shown and heard)

| # | Invalid state / transition | Evidence | Fix | Test |
|---|---|---|---|---|
| B1 | Doors set to Open or Closed while the map was still loading was lost: `doorMode` said held, the doors ran on the triggers | `applyMapSettings` runs on the loading map (`worldMap` is set before `load`); `setDoorMode` stored the mode with no `io` yet, and the call after the load returned early (`mode === this.doorMode`) | `MapIO` is made with the stored mode (`setHold(this.doorMode)`); `setDoorMode` always stores and forwards | `holding the doors and letting go` (the `setHold` part; the seeding is in `MapScene`) |
| B2 | back to Auto, doors that were moving kept their moving sound looping while standing | `io.start()` reset the doors without their sounds | `reset` hook stops them | `holding the doors and letting go` |
| B3 | two quick starts of a door's moving sound could keep the older one (the opening sound while it closes) | `doorSound` kept whichever handle came back first while moving | `soundToken` (latest wins) | none (the sound is played by the app) |

### Issue C: Play mode on a removed character (medium)

| # | Invalid state / transition | Evidence | Fix | Test |
|---|---|---|---|---|
| C1 | the character being played could be removed (the scene list's remove, `outliner.remove`, or undoing its adding, `removeCaptured`) while Play mode went on driving its actor, out of the view | `removeEntity` never ended Play; only `syncHud` does, when the selection changes, and the removal path (`renderEntities`, `charactersChanged`) does not call it | `removeEntity` ends Play first | none (needs the app's tab) |

### Issue D: the map status row (low)

| # | Invalid state / transition | Evidence | Fix | Test |
|---|---|---|---|---|
| D1 | a map load superseded by another cleared the newer load's status ("loading", "reading") when it finished | `mapStatus = ""` ran before the `worldMap !== map` check | the check first | none (needs the app's tab) |

### Earlier, related: alpha-tested map materials (wb231)

A `$translucent` map material that is also `$alphatest` was blended (drawn after the solid ones, without depth), so it sorted
wrongly (props_moonbase/radar_outpost02); the SDK cuts it out and draws it solid (`CBaseVSShader::EvaluateBlendRequirements`). Fixed
in `MapScene`'s material set-up.

## Known differences kept

Not bugs in the sense above, but where the viewer's machines differ from the game's:

- A door in Source pushes the players in its way and is blocked only when one cannot be pushed; here any player in its path blocks it.
- A func_movelinear's moving sound stops when it arrives; the game stops it 0.1 s later, so one sent on at once keeps its sound.
- A trigger_once removed after firing ends nobody's touch (no OnEndTouch).
- The Engineer's buildings belong to one Play session: starting Play again, he can build a new set beside the ones still standing.
- Doors back to Auto restart the whole map's logic (its logic_auto fires again), not just the doors.
