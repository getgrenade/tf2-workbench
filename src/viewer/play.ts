import { hotkeyMatches, isPlayKey, playKeyOf, type HotkeyId } from "../hotkeys";
import * as THREE from "three";
import { avoidTeammates, withPlayers, type OtherPlayer } from "./playerHulls";
import { blastPush, CONTENTS_WATER, DUCK_HULL_MAX, HULL_MAX, HULL_MIN, newWorldPlayer, tickPlayer, TICK, WL_EYES, WL_FEET, WL_WAIST, type WorldCollision, type WorldPlayer, type Vec3 } from "./worldCollision";
import { evalPoses, type PoseRequest } from "../api";
import type { Actor } from "./actor";
import type { AnimState } from "./animUi";
import type { ClipData } from "./payload";
import { sampleClip } from "./poseRig";
import type { ClipMix } from "./animator";
import { capturePlayMouse, type CaptureMouse } from "./playMouse";
import type { WeaponProfile } from "../api";
import { WeaponCycle, type WeaponEvent } from "./weaponCycle";
import { GrapplingHook, grappleMaxSpeed, GRAPPLE, type GrappleEvent, type GrappleTargetPlace, type GrappleWorld } from "./grapple";
import {
  CLASS_SPEED,
  bowArmsStep,
  type BowArms,
  blendPoses,
  cycleRate,
  encodeParam,
  findAction,
  findReplacedAttack,
  findSequence,
  secondaryMode,
  findDeployedSequence,
  findMinigunTransition,
  findHealingTransition,
  findScopedAttack,
  grounded,
  isMoving,
  moveParams,
  newMotion,
  nextSlot,
  bodyYawDegrees,
  stepFeet,
  movementPlaybackRate,
  stepMotion,
  PLAY_SLOTS,type PlayDamageAction,
  type Locomotion,
  type PlayAction,
  type Motion,
  type PlaySlot,
  normalizeAngle,
  type RawPose,
  newSniper,
  sniperFire,
  sniperStep,
  SNIPER,
  type SniperState,
  tauntMoveStep,
  tauntPoseValue,
  tauntTurnStep,
  tauntSpeedStep,
  findForeignSequence,
  foreignStance,
} from "./playLogic";

/** What happens while a lunchbox is used: the Scout's drink starts its effect, a Heavy takes a bite (the first is the bitten one), the food is thrown out. */
export type MealEvent = { type: "drink" } | { type: "bite"; n: number } | { type: "end" } | { type: "drop"; direction: THREE.Vector3 };

type Xyz = { x: number; y: number; z: number };

/** A map's solid world for Play (map units and axes, z up), with its axes to and from the view's. */
export interface WorldBridge {
  collision: WorldCollision;
  /** The same for as long as the same world is loaded. */
  key: object;
  toMap: (p: Xyz) => Vec3;
  fromMap: (p: Vec3) => Xyz;
  dirToMap: (d: Xyz) => Vec3;
  dirFromMap: (d: Vec3) => Xyz;
}

export interface PlayHost {
  actor: Actor;
  anim: AnimState;
  /** Game class name ("soldier", "demoman"): decides the running speed. */
  gameClass: string;
  /** The team of the character (0 red, 1 blue). */
  team?: () => number;
  /** The element the mouse aims on (the 3D view). */
  surface: HTMLElement;
  /**
   * The Engineer's PDAs (see engyPda.ts): a number key pressed (the build and demolish menus take theirs, and 5 takes out the Destruction
   * PDA), the attack (places a blueprint) and the alt-fire (turns it); true: taken by them, the rest of Play mode does not see it.
   */
  pda?: { key(digit: number): boolean; primary(): boolean; secondary(): boolean };
  /** The weapon sets ("primary", "melee" ...) the held weapon idles with, best first. */
  weaponSets: () => string[];
  /** The slots the class has a weapon for, and the one held now. */
  slots: () => PlaySlot[];
  heldSlot: () => PlaySlot | null;
  /** Takes the weapon of a slot into the hands. */
  switchSlot: (slot: PlaySlot) => void;
  /** Where the character ends up when it walks into something solid: given where it is (feet, viewer space) and how fast it goes, the corrected place on the floor, or null when nothing is in the way. */
  collide?: (x: number, y: number, z: number, vx: number, vz: number) => { x: number; z: number } | null;
  /** With a map: how high its floor is under a point (view units, looked for from a step above `y` down); null: the flat floor. */
  ground?: (x: number, y: number, z: number) => number | null;
  /**
   * The other players (their feet, view space; how tall their hull is; whether they are of the other team): an enemy's hull is solid to
   * the player's movement, a teammate's only pushes him aside (see playerHulls.ts).
   */
  others?: () => { feet: { x: number; y: number; z: number }; height: number; enemy: boolean }[];
  /** With a map whose solid world is read: it and the map's axes to and from the view's; the player moves through it as the game's does. */
  world?: () => WorldBridge | null;
  /** Called every frame with where the character is on the floor (viewer units) and the way it faces. */
  onFrame?: (x: number, z: number, yaw: number) => void;
  /** How much faster than his class he runs ("move speed bonus": a Hale's MovespeedTrait); 1 when absent. */
  speedScale?: () => number;
  /** Play mode ended by the player (Escape). */
  onExit: () => void;
  /** Suspend editor mouse controls while play mode owns the pointer. */
  onInputCapture?: (active: boolean) => void;
  onInputError?: (message: string) => void;
  captureMouse?: CaptureMouse;
  weaponProfile?: () => WeaponProfile | null;
  /** The first-person viewmodel plays an action of the weapon (fire, a step of a reload). */
  onViewmodel?: (action: "fire" | "fire2" | "reload" | "reloadStart" | "reloadEnd" | "inspect" | "spinUp" | "spinDown" | "spinLoop" | "fireLoop" | "fireHold" | "idle" | "pullStart" | "pullEnd" | "charge" | "chargeStrain" | "dryfire") => void;
  /** A sound script entry the weapon's code plays (not its script's sounds: the Huntsman's Weapon_CompoundBow.SinglePull). */
  onGameSound?: (name: string) => void;
  /** The action key when the action slot is no hook: a charged canteen the player wears is used (CTFPowerupBottle::Use). */
  useCanteen?: () => void;
  /**
   * The Grappling Hook (see grapple.ts), on a map: the characters its hook can strike (view space) and where a struck one is (null: gone or
   * down); what happens to it (its sounds); where its hook is each frame (null: none), for its model and its cable. `actionIsGrapple`: the
   * action slot holds it (the action key, H, then fires it as the game's +use_action_slot_item does).
   */
  grapple?: {
    character(start: THREE.Vector3, end: THREE.Vector3): { id: number; at: THREE.Vector3 } | null;
    place(id: number): { centre: THREE.Vector3; feet: THREE.Vector3 } | null;
    event(event: "deny" | "shoot" | "latchWorld" | "latchPlayer" | "removed"): void;
    show(hook: { at: THREE.Vector3; dir: THREE.Vector3; normal: THREE.Vector3 | null; latched: boolean } | null): void;
    actionIsGrapple?(): boolean;
  };
  /** The flamethrower's compression blast (mouse 2): its puff at the muzzle. */
  onAirblast?: (direction: THREE.Vector3) => void;
  /** A taunt (or a lunchbox's eating, drinking) starts or ends: from the player's eyes the game puts the camera behind him meanwhile. */
  onTauntCamera?: (on: boolean) => void;
  /** The mouse during a taunt (degrees across and down): the taunt camera turns about the player. */
  turnTauntCamera?: (yawDegrees: number, pitchDegrees: number) => void;
  /** F1 to F9: play as another class (0 Scout ... 8 Spy, the game's order). */
  switchClass?: (index: number) => void;
  /** Takes the held weapon out of the hand (a thrown jar) or puts it back. */
  setHeldHidden?: (hidden: boolean) => void;
  /** Eating and drinking (a lunchbox is a taunt): the moments the app has to show something for. */
  onMeal?: (event: MealEvent, profile: WeaponProfile) => void;
  weaponReady?: () => boolean;
  isDamaged?:()=>boolean;
  /** The attack clicked while dead: he comes back (as Garry's Mod's click to respawn). */
  onDeadClick?:()=>void;
  onDamage?:(action:PlayDamageAction,direction:THREE.Vector3)=>void;
  onMelee?: (direction:THREE.Vector3,profile:WeaponProfile) => void;
  onShot?: (direction: THREE.Vector3, charge?:number) => void;
  /** Whether a shot kicks the view (the weapon's PunchAngle), as in the game (default on). */
  viewPunch?: () => boolean;
  /** A sound of the weapon held (by the kinds of its profile's sounds: single_shot, reload, melee_miss, special1...): once, or (with `on`) a loop on or off. */
  onWeaponSound?: (kind: string, on?: boolean) => void;
  /** The sniper rifle zoomed in or out, and its charge (0..1): the view's zoom, the scope and its charge meter. */
  onScope?: (zoomed: boolean, charge: number) => void;
  /** How much the mouse turns the view zoomed in (the field of view now over the one wanted). */
  zoomSensitivity?: () => number;
  /**
   * A footstep (CBasePlayer::UpdateStepSound): the left or right foot, its loudness before the surface's (walking or running, crouched),
   * and the ray down from the feet to what they stand on (the view's space) that says what it sounds like.
   */
  onFootstep?: (step: { right: boolean; walking: boolean; ducked: boolean; from: THREE.Vector3; to: THREE.Vector3; surface?: "wade" | "water"; volume?: number }) => void;
  /**
   * The player and the water (view space, at his feet): a splash going in ("Physics.WaterSplash"), the wade in or out ("Player.Wade"), a
   * stroke swimming up ("Player.Swim"), the bubbles diving under ("water_playerdive") and the drips coming up ("water_playeremerge").
   */
  onWater?: (event: "splash" | "wade" | "swim" | "dive" | "emerge", at: THREE.Vector3) => void;
  onSecondary?: (direction:THREE.Vector3) => void;
  onHealing?: (direction:THREE.Vector3,attack:boolean) => boolean;
  onFiring?: (firing: boolean) => void;
  onAmmo?: (text: string) => void;
  /** A voice command menu opens (0..2: Z, X, C) or closes (null). */
  voiceMenu?: (menu: number | null) => void;
  /** A voice command is picked (its menu and item, from 0: E is 0, 0, "MEDIC!"). */
  onVoiceCommand?: (menu: number, item: number) => void;
  /**
   * The taunt the character has on (null: none): its scenes' clips, baked as the Animation panel plays them (the same taunt in and out of
   * play mode), and how a moving taunt moves. It plays when its slot is taken out, or with G.
   */
  tauntPlan?: () => Promise<TauntPlan | null>;
  /** The taunt of the weapon held (the class's taunt the game plays for it: G twice, as the game's taunt key with its menu open); null none. */
  weaponTauntPlan?: () => Promise<TauntPlan | null>;
  /**
   * The taunt picker (G held): `open` shows it (false: there is nothing to pick), the mouse moves its cursor, the wheel scrolls it, letters
   * narrow it; `close` hides it, and with `pick` puts the taunt under its cursor on (resolving true when one was), to be played.
   */
  /** Alt held: the mouse turns the camera about the character (pixels) instead of aiming; false when the view cannot (not following it statically). */
  orbitCamera?: (dx: number, dy: number) => boolean;
  /** Whether the camera is the third-person one, moved as thirdperson_mayamode's: Alt and the left button turn it, the right button zooms. */
  mayaCamera?: () => boolean;
  /** Alt and the right button (or the left and middle) held: the third-person camera nearer or farther (pixels down: farther). */
  zoomCamera?: (dy: number) => boolean;
  /** Slides the camera by a mouse movement (the middle button held), as panning the view does; false when the camera does not follow statically. */
  panCamera?: (dx: number, dy: number) => boolean;
  tauntPicker?: {
    open: () => boolean;
    move: (dx: number, dy: number) => void;
    wheel: (steps: number) => void;
    type: (key: string) => void;
    close: (pick: boolean) => Promise<boolean>;
  };
  /**
   * Shows a taunt clip at a time, its prop at `propTime` of the taunt's own (main) clip, or ends the taunt (null: the prop is put away,
   * play mode poses again).
   */
  showTaunt?: (clip: ClipData | null, time: number, propTime?: number, mix?: ClipMix | null) => void;
  /**
   * A part of a taunt starts (its sequence) or the taunt ends (null): its sounds, particles, props and face go with it as out of Play mode.
   * `part`: which, the scene it is, and whether the taunt just began with it.
   */
  onTauntPart?: (sequence: string | null, part?: { kind: "main" | "remap" | "outro"; scene?: string; begins: boolean; weapon: boolean; offset?: number }) => void;
}

/** One scene of a taunt: its sequence's clip, and the loop its scene makes (seconds of the clip: at `at` it goes back to `to`). */
export interface TauntPart {
  clip: ClipData;
  /** The sequence its scene plays (for its sounds, particles, props and face: see onTauntPart). */
  sequence?: string;
  loop: { to: number; at: number } | null;
  /** Its scene (the .vcd), and how long that runs (seconds: the game takes no other remapped input until then). */
  scene?: string;
  duration?: number;
  /** A moving taunt's: its sequence baked at the ends of move_x and move_y (filled in once baked; see TauntBlend). */
  blend?: TauntBlend | null;
  /** Where in its sequence it starts (seconds): a part cut out of a longer animation (see tauntSegments.ts); its sounds and face go by it. */
  offset?: number;
  /** Its sequence's AE_TAUNT_ENABLE_MOVE / AE_TAUNT_DISABLE_MOVE events (seconds into it): from when the player can move, and stops. */
  moveEvents?: { time: number; enable: boolean }[];
}

/** A button the taunt remaps (CTFTauntInfo's input remaps): the scene it plays pressed (and held), and released. */
export interface TauntRemap {
  button: "IN_ATTACK" | "IN_ATTACK2" | "IN_FORWARD" | string;
  pressed: TauntPart | null;
  released: TauntPart | null;
}

/**
 * A moving taunt's sequence at the other settings of the pose parameters the game drives while it moves (CTFPlayerAnimState::Taunt_ComputePoseParam_
 * MoveX/MoveY: the Bumper Car's lean into its turns): `x` at move_x -1 and 1, `y` at move_y -1 and 1, `xy` at the corners ([-1,-1], [1,-1],
 * [-1,1], [1,1]); null where the parameter does not change the sequence.
 */
export interface TauntBlend {
  x: [ClipData, ClipData] | null;
  y: [ClipData, ClipData] | null;
  xy: [ClipData, ClipData, ClipData, ClipData] | null;
}

/** The mix of a blend at move_x `x` and move_y `y` (the pose parameters, -1..1) into its base clip. */
export function tauntMix(blend: TauntBlend | null | undefined, x: number, y: number): ClipMix | null {
  if (!blend || (!blend.x && !blend.y) || (x === 0 && y === 0)) return null;
  const xi = x < 0 ? 0 : 1, yi = y < 0 ? 0 : 1;
  return {
    x: blend.x?.[xi] ?? null,
    y: blend.y?.[yi] ?? null,
    xy: blend.xy?.[yi * 2 + xi] ?? null,
    wx: blend.x ? Math.abs(x) : 0,
    wy: blend.y ? Math.abs(y) : 0,
  };
}

/** How a moving taunt moves (items_game's taunt move attributes): units / degrees per second, seconds to full speed, always forward. */
export interface TauntMove {
  speed: number;
  turn: number;
  moveAccel: number;
  turnAccel: number;
  forward: boolean;
}

/** A taunt: its scene, the one stopping it plays (outro) and the one the attack button plays (the Rocket Jockey's cheer), its movement. */
export interface TauntPlan {
  main: TauntPart;
  outro: TauntPart | null;
  /** The buttons that play its other scenes, in its order (the Bumper Car's honk, the Boxtrot's walk and hide). */
  remaps: TauntRemap[];
  move: TauntMove | null;
  /** A long taunt (press and hold: TAUNT_LONG): stopped, it goes on to `minTime` seconds at the least (EndLongTaunt). */
  long?: boolean;
  minTime?: number;
  /** The loop of its prop's own scene (a tf_taunt_prop's), in seconds of the prop's sequence; absent: the prop goes with the main scene. */
  propLoop?: { to: number; at: number } | null;
}

/** A clip sampled at a frame with a mix of its blend in (the pose ClipMix gives when shown: see Rig.poseFromClip). */
function mixedSample(clip: ClipData, frame: number, mix: ClipMix | null): RawPose {
  const base = sampleClip(clip, frame);
  if (!mix) return base;
  const at = (c: ClipData | null) => (c && c.numBones === clip.numBones ? sampleClip(c, frame) : null);
  const blend = (a: RawPose, b: RawPose | null, w: number) => (b && w > 0 ? blendPoses(a, b, Math.min(1, w), { pos: new Float32Array(a.pos.length), quat: new Float32Array(a.quat.length) }) : a);
  const x = at(mix.x), y = at(mix.y), xy = at(mix.xy);
  const near = blend(base, x, mix.wx);
  return y ? blend(near, blend(y, xy, x ? mix.wx : 0), mix.wy) : near;
}


/** Seconds a taunt crossfades in from the pose the player was in, and out into play mode's again (studiomdl's default sequence fade, 0.2 s: the game's sequence transition). */
const TAUNT_FADE = 0.2;
const MOUSE_DEGREES_PER_PIXEL = 0.25;
/** How high a step the character walks up or down without jumping or falling (the game's 18 units). */
const STEP = 18;
const GROUND_KINDS: ReadonlySet<Locomotion> = new Set(["stand", "crouch", "run", "crouch_walk"]);
const ONE_SHOT: ReadonlySet<Locomotion> = new Set(["jump_start", "taunt"]);

/** A gesture layer playing over the movement: the sequences it goes through (a reload has a start, a loop and an end) and where it is. */
interface Gesture {
  seqs: number[];
  at: number;
  cycle: number;
  looping?: boolean;
  hold?:boolean;
  duration?: number;
  rate?: number;
}

interface Playing {
  seq: number;
  cycle: number;
  loco: Locomotion;
}

/**
 * Steers a character like in the game: WASD walks relative to where it faces, moving the mouse over the view turns and tilts it
 * (the body_yaw / body_pitch aim), Space jumps, Ctrl crouches, 1-4 and Q change the weapon, Z / X / C open the voice menus (T is the follow camera's).
 * The animations are chosen as CTFPlayerAnimState chooses them, and every frame the engine side evaluates the pose as the game's
 * StandardBlendingRules builds it: the movement sequence, those being faded out of, the gesture slots, then the IK.
 */
export class PlayController {
  private readonly host: PlayHost;
  private readonly motion: Motion;
  private readonly keys = new Set<string>();
  private readonly seqInfo = new Map<number, { frames: number; fps: number; name: string; groundSpeed: number; fade: [number, number]; snap: boolean }>();
  private readonly seqNames = new Map<string, number>();
  /** The sequences by their authored activity (upper case, `ACT_MP_THROW`). */
  private readonly seqActs = new Map<string, number[]>();
  /** A character of another game (none of TF2's movement sequences): what it holds and how, for its movement activities. */
  private foreign: ReturnType<typeof foreignStance> | null = null;
  private readonly startPose: { x: number; y: number; z: number; yaw: number };
  /** How the character was tipped before play: it plays upright, and is tipped again when play ends. */
  private readonly startTilt: { pitch: number; roll: number };
  private raf = 0;
  private last = 0;
  private running = false;
  private captureGeneration = 0;
  private wheelDelta = 0;
  /** G is down and not held long enough yet to open the taunt picker (its timer); a tap plays or stops the taunt. */
  private gHold = 0;
  /** The taunt picker is open (G held). */
  private picking = false;
  /** Alt is held: the mouse turns the camera about the character (with a static follow) instead of aiming. */
  private altHeld = false;
  /** The middle mouse button is held: the mouse pans the camera (following statically) instead of aiming. */
  private middleHeld = false;
  /** The buttons held with Alt for the third-person camera (see onMouseButtons). */
  private mayaLeft = false;
  private mayaRight = false;
  private mayaMiddle = false;
  private primaryDown = false;
  /** The voice command menu open (0..2), or none. */
  private voiceMenu: number | null = null;
  /**
   * The gesture a voice command plays (CTFPlayerAnimState's PLAYERANIMEVENT_VOICE_COMMAND_GESTURE: in the attack and reload slot, only when
   * nothing plays there).
   */
  voiceGesture(activity: string) {
    const seq = this.activitySequence(activity);
    if (seq !== null && !this.fight) this.fight = { seqs: [seq], at: 0, cycle: 0 };
  }

  /** The sequence of an activity as the held weapon translates it (ACT_MP_JUMP_LAND: ACT_MP_JUMP_LAND_PRIMARY), else the plain activity's. */
  private activitySequence(activity: string): number | null {
    const act = activity.toUpperCase();
    if (!act) return null;
    for (const set of [...this.host.weaponSets(), ""]) {
      const seqs = this.seqActs.get(set ? `${act}_${set.toUpperCase()}` : act);
      if (seqs?.length) return seqs[0];
    }
    return null;
  }
  /** Whether the fire button is held. */
  get primaryHeld(): boolean { return this.primaryDown; }
  /** Where the player looks across (the view's yaw: forward is (sin, 0, cos)). */
  get lookYaw(): number { return this.motion.yaw; }
  private secondaryDown = false;
  /** The sniper rifle's zoom and charge (see SniperState; seconds of performance.now()). */
  private sniper: SniperState = newSniper();
  private get scoped() { return this.sniper.zoomed; }
  /** The held weapon's profile (null: none, or not loaded). */
  heldProfile() { return this.weapon?.profile ?? null; }
  /**
   * A sniper rifle's shot (CTFSniperRifle): its charge, TF_WEAPON_SNIPERRIFLE_CHARGE_PER_SEC (50) a second while zoomed, up to 150, the
   * shot doing at least 50; a headshot crits once zoomed for TF_WEAPON_SNIPERRIFLE_NO_CRIT_AFTER_ZOOM_TIME (0.2 s). The charge starts again.
   */
  sniperShot(): { damage: number; headshots: boolean } {
    // (not zoomed, the zoom key waits for the shot's animation: the rifle's time between shots)
    return sniperFire(this.sniper, performance.now() / 1000, this.weapon?.profile.fireDelay ?? 1.5);
  }
  /** The sniper rifle's zoom and its charge (0..1 of the most), for the view's zoom and the scope. */
  get sniperScope(): { zoomed: boolean; charge: number } { return { zoomed: this.sniper.zoomed, charge: this.sniper.charge / SNIPER.damageMax }; }
  /**
   * How long the minigun has been spun up past the time it needs, or has fired, whichever is longer (CTFMinigun::GetWeaponSpread: its
   * bullets spread half as wide again at first, its own after a second). Undefined for any other weapon.
   */
  minigunSpin(): number | undefined {
    if (this.weaponMode() !== "minigun") return undefined;
    const now = performance.now();
    if (this.firingAt === null) this.firingAt = now;
    const windUp = this.windUpAt === null ? 0 : (now - this.windUpAt) / 1000;
    return Math.max(windUp - 0.75, (now - this.firingAt) / 1000);
  }
  private windUpAt: number | null = null;
  /** What the first-person arms were last told of the minigun's spin. */
  private vmSpin: "spinUp" | "spinLoop" | "fireLoop" | null = null;
  private firingAt: number | null = null;
  private spin: "idle" | "starting" | "ready" = "idle";
  private spinTime = 0;
  private barrelVelocity = 0;
  private barrelAngle = 0;
  private readonly ammo = new Map<number, WeaponCycle>();
  private weapon: WeaponCycle | null = null;
  private meleeClock=0;
  private meleeHits:{at:number;profile:WeaponProfile}[]=[];
  private jumpQueued = false;
  /** The floor under the character (view units): where the height is measured from (a map's floor, else the start's). */
  private floorY: number | null = null;
  /** On a map with its solid world: the player as the game moves him, ticked at the game's rate (null: not on one, or not yet). */
  private worldPlayer: { key: object; p: WorldPlayer; prev: Vec3; acc: number; wrote: Vec3 } | null = null;
  /** A jump pressed between the world's ticks, for the next one. */
  private jumpLeft = false;
  /** The game's attack and reload gesture slot (GESTURE_SLOT_ATTACK_AND_RELOAD; voice commands play there too, when it is free). */
  private fight: Gesture | null = null;
  /** The game's jump gesture slot (GESTURE_SLOT_JUMP): the landing, the Scout's double jump. */
  private jump: Gesture | null = null;
  private healing=false;
  private healingCrouch=false;
  private cur: Playing | null = null;
  /** CTFPlayerAnimState's jump: jumping (m_bJumping) since when (seconds, performance clock), and in an air walk (m_bInAirWalk). */
  private jumping = false;
  private jumpStart = 0;
  private inAirWalk = false;
  /** The jump this frame's movement made (PLAYERANIMEVENT_JUMP, PLAYERANIMEVENT_DOUBLEJUMP), for the animation to take up. */
  private jumpEvent: "jump" | "double" | null = null;
  /**
   * The animations being faded out of, oldest first (CSequenceTransitioner's queue): each keeps playing for its fade-out time
   * (the shorter of its own `fadeouttime` and the next one's `fadeintime`) and is laid over the current one at a weight that falls from 1 to 0.
   */
  private fading: { p: Playing; age: number; out: number }[] = [];
  /** The pose requests in flight (they overlap: waiting for each before the next skipped frames, the body moving on without its pose),
   * the newest one asked and the newest one shown (an older answer arriving late is dropped). */
  private inFlight = 0;
  private poseAsked = 0;
  private poseShown = 0;
  private pitchRange = { start: -45, end: 90 };
  /**
   * What has been worked out to show, newest last: where the character was and its pose, at the time the frame asked for it. Shown a little
   * behind the clock (see present), blended between the two around that moment, so poses that come back from the engine side unevenly
   * still play evenly.
   */
  private readonly shown: { t: number; x: number; y: number; z: number; yaw: number; pose: RawPose }[] = [];
  /** How long a pose takes to come back (ms, smoothed): how far behind the clock the character is shown. */
  private latency = 16;
  private readonly off: (() => void)[] = [];

  constructor(host: PlayHost) {
    this.host = host;
    const a = host.actor;
    this.startPose = { x: a.offset.x, y: a.offset.y, z: a.offset.z, yaw: a.yaw };
    this.startTilt = { pitch: a.pitch, roll: a.roll };
    a.setTilt(0, 0);
    this.motion = newMotion(0, 0, a.yaw);
    for (const s of host.anim.info?.sequences ?? []) {
      this.seqInfo.set(s.index, { frames: s.frames, fps: s.fps, name: s.name.toLowerCase(), groundSpeed: s.groundSpeed ?? 0, fade: s.fade ?? [0.2, 0.2], snap: s.snap ?? false });
      this.seqNames.set(s.name.toLowerCase(), s.index);
      if (s.activity) { const act = s.activity.toUpperCase(); this.seqActs.set(act, [...(this.seqActs.get(act) ?? []), s.index]); }
    }
    // (another game's character moves by its activities, with the weapon of the sequence it was standing in: see findForeignSequence)
    if (findSequence(this.seqNames, "stand", []) === null && this.seqActs.size) {
      this.foreign = foreignStance(host.anim.info?.sequences.find((s) => s.index === host.anim.seq)?.activity);
    }
    const pitch = host.anim.info?.poseParams.find((p) => p.name.toLowerCase() === "body_pitch");
    if (pitch) this.pitchRange = { start: pitch.start, end: pitch.end };
  }

  get active() {
    return this.running;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.shown.length = 0;
    const generation = ++this.captureGeneration;
    this.wheelDelta = 0;
    this.resetWeaponInput();
    // The character runs around the spot it stands on.
    this.motion.x = 0;
    this.motion.z = 0;
    this.last = performance.now();
    const on = <K extends keyof WindowEventMap>(target: Window, type: K, fn: (ev: WindowEventMap[K]) => void) => {
      target.addEventListener(type, fn);
      this.off.push(() => target.removeEventListener(type, fn));
    };
    on(window, "keydown", (ev) => this.onKey(ev, true));
    on(window, "keyup", (ev) => this.onKey(ev, false));
    on(window, "blur", () => {
      this.keys.clear(); this.held.clear();
      this.altHeld = false;
      this.middleHeld = false;
      this.host.onExit();
    });
    const failed = () => {
      if (!this.running || generation !== this.captureGeneration) return;
      this.host.onExit();
      this.host.onInputError?.("Could not capture the mouse for Play mode. Click Play mode again to retry.");
    };
    // Locked clicks must not select characters, drag lights, orbit, or open editor menus.
    const block = (ev: Event) => {
      ev.stopImmediatePropagation();
      ev.preventDefault();
    };
    for (const type of ["pointerdown", "pointerup", "click", "dblclick", "contextmenu", "wheel"]) {
      window.addEventListener(type, block, { capture: true, passive: false });
      this.off.push(() => window.removeEventListener(type, block, true));
    }
    this.host.onInputCapture?.(true);
    this.host.surface.focus({ preventScroll: true });
    document.documentElement.classList.add("playMouseCaptured");
    this.off.push(() => document.documentElement.classList.remove("playMouseCaptured"));
    try {
      void (this.host.captureMouse ?? capturePlayMouse)(this.host.surface, (x, y) => {
        if (generation === this.captureGeneration) this.onPointerMove(x, y);
      }, () => {
        if (this.running && generation === this.captureGeneration) this.host.onExit();
      }, (delta) => {
        if (!this.running || generation !== this.captureGeneration) return;
        // Windows reports 120 units per notch; accumulate high-resolution wheel fractions.
        this.wheelDelta -= delta / 120;
        const steps = Math.trunc(this.wheelDelta);
        this.wheelDelta -= steps;
        if (this.picking) { if (steps) this.host.tauntPicker?.wheel(steps); return; }
        for (let i = 0; i < Math.abs(steps); i++) this.cycleWeapon(Math.sign(steps));
      }, (flags) => {
        if (this.running && generation === this.captureGeneration) this.onMouseButtons(flags);
      }).then((release) => {
        if (!this.running || generation !== this.captureGeneration) release();
        else this.off.push(release);
      }, failed);
    } catch { failed(); }
    if (!this.running) return;
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min((now - this.last) / 1000, 0.05);
      this.last = now;
      this.frame(dt);
      this.present(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Ends play mode: the character stays where it stopped. The caller puts an animation back. */
  stop() {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.gHold);
    this.gHold = 0;
    if (this.picking) { this.picking = false; void this.host.tauntPicker?.close(false); }
    if (this.voiceMenu !== null) { this.voiceMenu = null; this.host.voiceMenu?.(null); }
    // (it stays where it last got to, not where it was shown a moment behind)
    const last = this.shown[this.shown.length - 1];
    if (last && !this.taunting) this.host.actor.setPlacement(last.x, last.y, last.z, last.yaw);
    this.shown.length = 0;
    for (const f of this.off.splice(0)) f();
    this.host.onInputCapture?.(false);
    this.keys.clear(); this.held.clear();
    this.altHeld = false;
    this.middleHeld = false;
    this.resetWeaponInput();
    if(!this.host.isDamaged?.())this.host.actor.endLive();
    this.host.actor.setTilt(this.startTilt.pitch, this.startTilt.roll);
    this.host.actor.aimView = null;
    this.host.actor.liveDuck = null;
    this.host.actor.livePlace = null;
    this.host.actor.liveSpeed = 0;
    this.host.actor.crouched = false;
    this.host.setHeldHidden?.(false);
    if (this.meal || this.taunting) this.host.onTauntCamera?.(false);
    this.meal = null;
    this.taunting = null;
    this.tauntFade = null;
    this.tauntToken++;
    this.host.actor.setHeldBodyState(0);
    this.grappleReset();
  }

  /**
   * Where the player is in the map's world now and how fast it goes (the view's space, units and units a second), and whether it is
   * ducked: what the map's triggers touch. Null off a map's world (or before it has moved in it).
   */
  liveState(): { feet: Xyz; velocity: Xyz; ducked: boolean } | null {
    const w = this.worldPlayer, bridge = this.lastBridge;
    if (!w || !bridge || bridge.key !== w.key) return null;
    return { feet: bridge.fromMap(w.p.pos), velocity: bridge.dirFromMap(w.p.vel), ducked: w.p.ducked };
  }
  private lastBridge: WorldBridge | null = null;

  /**
   * Back alive at a spawn point (the view: its feet; facing `yaw`), as CTFPlayer::Spawn puts a player: standing still there, looking
   * level the way it faces, every weapon full again (GiveDefaultItems) and the first one out, no taunt or meal going.
   */
  respawnAt(x: number, y: number, z: number, yaw: number) {
    if (!this.running) return;
    Object.assign(this.startPose, { x, y, z, yaw });
    Object.assign(this.motion, newMotion(0, 0, yaw));
    this.floorY = y;
    this.worldPlayer = null;
    this.jumpQueued = this.jumpLeft = false;
    this.shown.length = 0;
    if (this.picking) { this.picking = false; void this.host.tauntPicker?.close(false); }
    if (this.meal || this.taunting) this.host.onTauntCamera?.(false);
    this.meal = null;
    this.taunting = null;
    this.tauntFade = null;
    this.tauntToken++;
    this.resetWeaponInput();
    this.grappleReset();
    this.actionHeld = false;
    this.slotBeforeAction = null;
    this.ammo.clear();
    this.weapon = null;
    this.host.actor.setPlacement(x, y, z, yaw);
    this.host.actor.liveDuck = null;
    this.host.actor.crouched = false;
    const first = this.host.slots().find((s) => s !== "taunt");
    if (first) this.host.switchSlot(first);
  }

  /** The place the character stood at when play started. */
  get origin() {
    return this.startPose;
  }

  private onKey(ev: KeyboardEvent, down: boolean) {
    const t = ev.target as HTMLElement | null;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    if (document.getElementById("view")?.hidden) return;
    const code = ev.code;
    // Alt held: the mouse orbits the camera (it is let go with the other keys too)
    if (code === "AltLeft" || code === "AltRight") {
      this.altHeld = down;
      ev.preventDefault();
      return;
    }
    // the taunt picker open: G let go plays the taunt under its cursor, Escape closes it, letters narrow it; the rest waits
    if (this.picking) {
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      // (G again with the menu open: the weapon's own taunt, as in the game)
      if (isPlayKey("play.taunt", code)) { if (down && !ev.repeat) { this.closePicker(false); void this.startTaunt(false, 0, false, true); } return; }
      if (!down) return;
      if (code === "Escape") this.closePicker(false);
      else if (code === "Backspace" || code === "Space" || /^(Key[A-Z]|Digit\d)$/.test(code)) this.host.tauntPicker?.type(code === "Backspace" ? "Backspace" : ev.key);
      return;
    }
    // (the Engineer's PDA menus and his Destruction PDA take their number keys first)
    if (down && !ev.repeat && this.voiceMenu === null && /^Digit\d$/.test(code) && !ev.ctrlKey && !ev.altKey && !ev.metaKey && this.host.pda?.key(Number(code.slice(5)))) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.resetWeaponInput();
      return;
    }
    // (the follow camera's keys and the play mode key stay their own, whatever they are bound to)
    if (down && (hotkeyMatches("view.followMode", ev) || hotkeyMatches("view.stopFollow", ev) || hotkeyMatches("play.mode", ev))) return;
    // the keys of Play mode (Settings > Hotkeys); the arrows move too, and the numbers pick from a voice menu open
    const action = playKeyOf(code);
    const mine = !!action || /^Arrow(Up|Down|Left|Right)$/.test(code) || (this.voiceMenu !== null && (/^Digit[0-9]$/.test(code) || code === "Escape"));
    // (Alt held does not stop the movement keys: the camera is orbited while running; a key let go is always let go)
    if (!mine || (down && ev.metaKey)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (!down) {
      this.keys.delete(code);
      if (action) this.held.delete(action);
      if (action === "play.action") this.useActionSlot(false);
      return;
    }
    if (ev.repeat) return;
    // the voice command menus, as the game binds them: Z, X and C open them (the same key again closes it), a number picks from the one
    // open (0 or Escape closes it); E calls for a medic (voicemenu 0 0)
    const menuKey = action ? ["play.voice1", "play.voice2", "play.voice3"].indexOf(action) : -1;
    if (menuKey >= 0) {
      this.voiceMenu = this.voiceMenu === menuKey ? null : menuKey;
      this.host.voiceMenu?.(this.voiceMenu);
      return;
    }
    if (this.voiceMenu !== null && (code.startsWith("Digit") || code === "Escape")) {
      const menu = this.voiceMenu, n = code.startsWith("Digit") ? Number(code.slice(5)) : 0;
      this.voiceMenu = null;
      this.host.voiceMenu?.(null);
      if (n >= 1) this.host.onVoiceCommand?.(menu, n - 1);
      return;
    }
    this.keys.add(code);
    if (action) this.held.add(action);
    // (IN_FORWARD pressed: a taunt that remaps it plays its scene, the Boxtrot walks)
    if ((action === "play.forward" || code === "ArrowUp") && this.taunting) this.tauntRemap("IN_FORWARD");
    if (action === "play.jump") this.jumpQueued = true;
    else if (action === "play.exit") this.host.onExit();
    else if (action === "play.nextWeapon") this.cycleWeapon(1);
    else if (action === "play.medic") this.host.onVoiceCommand?.(0, 0);
    else if (action === "play.reload") this.trigger("reload");
    else if (action === "play.noclip") { this.noclip = !this.noclip; this.motion.vx = this.motion.vy = this.motion.vz = 0; }
    else if (action === "play.inspect") this.host.onViewmodel?.("inspect"); // (inspecting the weapon: the first-person hands show it)
    else if (action === "play.action") this.useActionSlot(true);
    // the class, in the game's order (Scout, Soldier, Pyro, Demoman, Heavy, Engineer, Medic, Sniper, Spy)
    else if (action?.startsWith("play.class")) this.host.switchClass?.(Number(action.slice(10)) - 1);
    else if (action?.startsWith("play.slot")) this.selectSlot(PLAY_SLOTS[Number(action.slice(9)) - 1]); // (the game's slots: 1 primary, 2 secondary, 3 melee, 4 the fourth)
    else if (action === "play.kill") this.damage("ragdoll");
    else if (action === "play.explode") this.damage("explode");
    else if (action === "play.resetDamage") this.damage("resetDamage");
    else if (action === "play.toggleDamage") this.damage("toggleDamage");
    else if (action === "play.taunt") {
      // the taunt key, as the game's: a taunt playing stops; else the taunt menu opens (G again in it: the weapon's own taunt; with no menu
      // to open, the weapon's taunt at once)
      if (this.taunting) this.stopTaunt();
      else if (this.host.tauntPicker?.open()) {
        this.picking = true;
        this.keys.clear(); this.held.clear();
        this.resetWeaponInput();
      } else void this.startTaunt(false, 0, false, true);
    }
  }
  /** The Play mode actions whose keys are held down. */
  private readonly held = new Set<HotkeyId>();

  damage(action:PlayDamageAction){
    if(!this.running)return;
    if(action==="ragdoll" || action==="explode") { this.resetWeaponInput(); this.grappleReset(); }
    this.host.onDamage?.(action,this.aimDirection());
  }
  /** Takes out the weapon of a slot (its number key), when the character has one there. */
  private selectSlot(slot: PlaySlot) {
    if (this.host.isDamaged?.() || !this.host.slots().includes(slot) || slot === this.host.heldSlot()) return;
    this.resetWeaponInput();
    this.fight = null;
    this.endTaunt();
    this.host.switchSlot(slot);
  }
  private cycleWeapon(step: number) {
    if(this.host.isDamaged?.())return;
    const next = nextSlot(this.host.heldSlot(), this.host.slots(), step);
    if (next && next !== this.host.heldSlot()) {
      if (next === "taunt") this.slotBeforeTaunt = this.host.heldSlot();
      this.resetWeaponInput();
      this.fight = null;
      this.endTaunt();
      this.host.switchSlot(next);
      // the taunt's slot plays it: standing in it with its prop and the weapon's stand is not a state the game has
      if (next === "taunt") void this.startTaunt(false);
    }
  }

  // --- the Grappling Hook (grapple.ts) ---------------------------------------------------------------------------------------------

  /** The Huntsman's arms: at rest, drawn or straining (see bowArmsStep). */
  private bowArms: BowArms = "rest";
  private readonly grapple = new GrapplingHook();
  /** It was the weapon out last tick (its Deploy / Holster on a change). */
  private grappleOut = false;
  /** Its clock (seconds of ticks run). */
  private grappleClock = 0;
  /** Where the hook is in the character it struck, from his feet (map units): it goes where he goes (FollowEntity). */
  private grappleOffset: Vec3 = [0, 0, 0];
  /** The action key held (IsUsingActionSlot), and the slot it took the hook out from. */
  private actionHeld = false;
  private slotBeforeAction: PlaySlot | null = null;

  /** The hook is the weapon out (and the player can use it: not taunting, eating or down). */
  private grappleHeld(): boolean {
    return this.host.weaponProfile?.()?.weaponClass === "tf_weapon_grapplinghook" && !this.taunting && !this.meal && !this.host.isDamaged?.();
  }

  /** The action key (+use_action_slot_item): held, the hook out (from the weapon that was) and fired; let go, that weapon back. */
  private useActionSlot(down: boolean) {
    if (down) {
      if (this.actionHeld || this.host.isDamaged?.()) return;
      if (!this.host.grapple?.actionIsGrapple?.()) { if (!this.taunting) this.host.useCanteen?.(); return; }
      const before = this.host.heldSlot();
      if (before !== "action") { this.selectSlot("action"); this.slotBeforeAction = before; }
      this.actionHeld = true;
      return;
    }
    if (!this.actionHeld) return;
    this.actionHeld = false;
    const back = this.slotBeforeAction;
    this.slotBeforeAction = null;
    if (back && this.host.heldSlot() === "action") this.selectSlot(back);
  }

  /** Everything of the hook let go of (Play mode ends, the player dies or respawns). */
  private grappleReset() {
    this.grappleEvents(this.grapple.reset());
    this.grappleOut = false;
    this.host.grapple?.show(null);
  }

  /** What the hook sees of the map and the scene (map space). */
  private grappleWorld(bridge: WorldBridge | null): GrappleWorld {
    if (!bridge) return { trace: (_a, b) => ({ fraction: 1, end: b, normal: [0, 0, 0], sky: false }) };
    const v = (p: Vec3) => { const q = bridge.fromMap(p); return new THREE.Vector3(q.x, q.y, q.z); };
    return {
      trace: (a, b) => { const tr = bridge.collision.trace(a, b, [0, 0, 0], [0, 0, 0]); return { fraction: tr.fraction, end: tr.end, normal: tr.normal, sky: !!tr.sky }; },
      character: (a, b) => { const hit = this.host.grapple?.character(v(a), v(b)); return hit ? { id: hit.id, at: bridge.toMap(hit.at) } : null; },
      alive: (id) => !!this.host.grapple?.place(id),
    };
  }

  /** Its target this tick for the move (map space): the hook in the world, or the character it is in (the pull's speed with it). */
  private grappleTarget(bridge: WorldBridge): (GrappleTargetPlace & { maxSpeed: number }) | null {
    const l = this.grapple.latched, h = this.grapple.hook;
    if (!l || !h) return null;
    if (l.kind === "world") return { center: h.pos, origin: h.pos, player: false, maxSpeed: grappleMaxSpeed(this.host.gameClass, false) };
    const place = this.host.grapple?.place(l.id);
    if (!place) return null;
    return { center: bridge.toMap(place.centre), origin: bridge.toMap(place.feet), player: true, maxSpeed: grappleMaxSpeed(this.host.gameClass, true) };
  }

  /**
   * GetProjectileFireSetup with the hook's offset (23.5 forward, 8 left, 3 down from the eyes): where it leaves, and the way to what the eyes
   * look at (the world 2000 units along the view, or that far).
   */
  private grappleFireSetup(p: WorldPlayer, bridge: WorldBridge): { from: Vec3; dir: Vec3 } {
    const m = this.motion, pitch = (m.pitch * Math.PI) / 180;
    const eye: Vec3 = [p.pos[0], p.pos[1], p.pos[2] + (p.ducked ? 45 : this.host.actor.viewHeight ?? 68)];
    const f = bridge.dirToMap({ x: Math.sin(m.yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(m.yaw) * Math.cos(pitch) });
    const r = bridge.dirToMap({ x: -Math.cos(m.yaw), y: 0, z: Math.sin(m.yaw) });
    const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const [ox, oy, oz] = GRAPPLE.fireOffset;
    const from: Vec3 = [0, 1, 2].map((k) => eye[k] + f[k] * ox + r[k] * oy + u[k] * oz) as Vec3;
    const end = bridge.collision.trace(eye, [eye[0] + f[0] * 2000, eye[1] + f[1] * 2000, eye[2] + f[2] * 2000], [0, 0, 0], [0, 0, 0]).end;
    const d: Vec3 = [end[0] - from[0], end[1] - from[1], end[2] - from[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    return { from, dir: [d[0] / l, d[1] / l, d[2] / l] };
  }

  /** A tick of the hook: Deploy / Holster as it comes out or goes away, ItemPostFrame while out, the hook's flight and think. */
  private grappleTick(bridge: WorldBridge | null, p: WorldPlayer | null, jump: boolean, dt = TICK) {
    this.grappleClock += dt;
    const out = this.grappleHeld();
    const events: GrappleEvent[] = [];
    if (out !== this.grappleOut) { events.push(...(out ? this.grapple.deploy() : this.grapple.holster())); this.grappleOut = out; }
    const world = this.grappleWorld(bridge);
    if (out) {
      const shot = bridge && p ? this.grappleFireSetup(p, bridge) : { from: [0, 0, 0] as Vec3, dir: [1, 0, 0] as Vec3 };
      events.push(...this.grapple.postFrame(this.grappleClock, { attack: this.primaryDown || this.actionHeld, jump }, shot.from, shot.dir, world));
    }
    // (in a character, it goes where he goes)
    const h = this.grapple.hook, l = h?.latched;
    if (bridge && h && l?.kind === "player") {
      const place = this.host.grapple?.place(l.id);
      if (place) { const feet = bridge.toMap(place.feet); h.pos = [feet[0] + this.grappleOffset[0], feet[1] + this.grappleOffset[1], feet[2] + this.grappleOffset[2]]; }
    }
    events.push(...this.grapple.stepHook(this.grappleClock, dt, world, !this.host.isDamaged?.()));
    this.grappleEvents(events, bridge);
  }

  /** What the hook did: its sounds (the host's), the body's shot, the arms' grapple animations. */
  private grappleEvents(events: GrappleEvent[], bridge: WorldBridge | null = null) {
    for (const e of events) {
      if (e.type === "deny") this.host.grapple?.event("deny");
      else if (e.type === "shoot") { this.host.grapple?.event("shoot"); this.animate("attack"); }
      else if (e.type === "removed") this.host.grapple?.event("removed");
      else if (e.type === "latch") {
        if (e.latch.kind === "player" && bridge) {
          const place = this.host.grapple?.place(e.latch.id);
          const feet = place ? bridge.toMap(place.feet) : e.at;
          this.grappleOffset = [e.at[0] - feet[0], e.at[1] - feet[1], e.at[2] - feet[2]];
        }
        this.host.grapple?.event(e.latch.kind === "player" ? "latchPlayer" : "latchWorld");
      } else if (e.type === "anim" && e.anim !== "draw") this.host.onViewmodel?.(e.anim);
    }
  }

  /** Where the hook is this frame (view space), for its model and cable. */
  private showGrapple(bridge: WorldBridge | null) {
    const h = this.grapple.hook;
    if (!h || !bridge) { this.host.grapple?.show(null); return; }
    const at = bridge.fromMap(h.pos), dir = bridge.dirFromMap(h.dir);
    const n = h.latched?.kind === "world" ? bridge.dirFromMap(h.latched.normal) : null;
    this.host.grapple?.show({
      at: new THREE.Vector3(at.x, at.y, at.z), dir: new THREE.Vector3(dir.x, dir.y, dir.z),
      normal: n ? new THREE.Vector3(n.x, n.y, n.z) : null, latched: !!this.grapple.latched,
    });
  }

  /** Flying through everything (V), as the game's noclip. */
  private noclip = false;

  /** The sniper rifle's step (CTFSniperRifle::ItemPostFrame's zoom and charge), with the zoom shown (the view's field of view, the scope). */
  private updateSniper(dt: number) {
    if (this.weaponMode() !== "scope") { if (this.sniper.zoomed) this.sniper = newSniper(); this.host.onScope?.(false, 0); return; }
    sniperStep(this.sniper, performance.now() / 1000, dt, this.secondaryDown, !grounded(this.motion), !!this.taunting);
    this.host.onScope?.(this.sniper.zoomed, this.sniper.charge / SNIPER.damageMax);
  }

  private resetWeaponInput() {
    this.meleeHits=[];
    this.bowArms = "rest";
    this.weapon?.cancel(); this.weapon = null;
    this.host.onFiring?.(false);this.host.onHealing?.(this.aimDirection(),false);
    this.primaryDown = this.secondaryDown = false;
    this.sniper = newSniper();
    this.spin = "idle"; this.spinTime = 0;this.healing=false;this.vmSpin=null;
    this.barrelVelocity = this.barrelAngle = 0;
    this.host.actor.setWeaponBarrel?.(null);
  }

  private weaponMode() { return this.host.weaponProfile?.()?.weaponClass==="tf_weapon_compound_bow" ? null : secondaryMode(this.host.gameClass, this.host.heldSlot(), this.host.weaponSets()); }

  /** Closes the taunt picker; `pick`: the taunt under its cursor goes on and plays (in place of one playing). */
  private closePicker(pick: boolean) {
    this.picking = false;
    const picker = this.host.tauntPicker;
    if (!picker) return;
    void picker.close(pick).then((picked) => {
      if (!picked || !this.running) return;
      if (this.taunting) this.endTaunt(false);
      void this.startTaunt(true);
    });
  }

  private onMouseButtons(flags: number) {
    // (the buttons held for the third-person camera: let go whatever else is going on)
    if (flags & 2) this.mayaLeft = false;
    if (flags & 8) this.mayaRight = false;
    if (flags & 32) this.mayaMiddle = false;
    // Alt held with the third-person camera: the buttons move the camera (thirdperson_mayamode), they do not fire
    if (this.altHeld && this.host.mayaCamera?.() && (flags & (1 | 4 | 16))) {
      if (flags & 1) this.mayaLeft = true;
      if (flags & 4) this.mayaRight = true;
      if (flags & 16) this.mayaMiddle = true;
      return;
    }
    if (flags & 16) this.middleHeld = true;
    if (flags & 32) this.middleHeld = false;
    // (dead: a click brings him back; the shot it would be is not fired)
    if (this.host.isDamaged?.()) { if (flags & 2) this.primaryDown = false; if (flags & 1) this.host.onDeadClick?.(); return; }
    // the taunt picker open: a click plays the taunt under its cursor, the right button closes it
    if (this.picking) {
      if (flags & 1) this.closePicker(true);
      else if (flags & 4) this.closePicker(false);
      return;
    }
    // the taunt's slot: the attack plays the taunt (again: stops it)
    if (this.host.heldSlot() === "taunt") {
      if (flags & 2) this.tauntButtons.delete("IN_ATTACK");
      if (flags & 8) this.tauntButtons.delete("IN_ATTACK2");
      if (flags & 4) { this.tauntButtons.add("IN_ATTACK2"); this.tauntRemap("IN_ATTACK2"); }
      if (flags & 1) {
        this.tauntButtons.add("IN_ATTACK");
        const tg = this.taunting;
        // (a taunt that remaps the attack plays its scene when the game takes it: the Bumper Car honks, the Rocket Jockey cheers; else the
        // attack stops the taunt, as playing it again would)
        if (tg?.plan.remaps.some((r) => r.button === "IN_ATTACK")) this.tauntRemap("IN_ATTACK");
        else if (tg) this.stopTaunt();
        else void this.startTaunt(false);
      }
      return;
    }
    // (a blueprint out: the attack places it, the alt-fire turns it)
    if ((flags & 1) && this.host.pda?.primary()) return;
    if ((flags & 4) && this.host.pda?.secondary()) return;
    if (flags & 1) { this.primaryDown = true; if (this.weaponMode() !== "minigun") {
      if (this.host.weaponProfile?.()) this.updateFiring(0); else this.animate("attack");
    } }
    if (flags & 2) { this.primaryDown = false; this.host.onFiring?.(false); }
    if (flags & 4) {
      // (the sniper rifle's zoom key: taken in the frame, as CTFSniperRifle::HandleZooms takes IN_ATTACK2 held)
      if (!this.secondaryDown && this.weaponMode() === "scope") { this.secondaryDown = true; this.updateSniper(0); this.fight = null; }
      if(!this.secondaryDown) {if(this.weapon?.profile.weaponClass==="tf_weapon_compound_bow") this.weapon.cancelCharge();this.airblast();this.host.onSecondary?.(this.aimDirection());this.dropMeal();}
      this.secondaryDown = true;
    }
    if (flags & 8) this.secondaryDown = false;
  }

  private updateWeaponInput(dt: number) {
    if (this.weaponMode() !== "minigun") { this.vmSpin = null; return; }
    const held = this.primaryDown || this.secondaryDown;
    const transition = (starting: boolean) => {
      const seq = findMinigunTransition(this.seqNames, starting, this.motion.crouching);
      this.fight = seq === null ? null : { seqs: [seq], at: 0, cycle: 0 };
    };
    // (its sounds: winding up, spinning, winding down; firing is the firing loop, see the host's onFiring)
    const sound = this.host.onWeaponSound;
    if (held && this.spin === "idle") { this.spin = "starting"; this.spinTime = 0; this.windUpAt = performance.now(); transition(true); sound?.("special1"); }
    if (!held && this.spin !== "idle") { this.spin = "idle"; this.windUpAt = null; transition(false); sound?.("special3", false); sound?.("special2"); }
    // (m_flStartedFiringAt: from its first shot until it stops firing, spinning on or not)
    if (!this.primaryDown || this.spin !== "ready") this.firingAt = null;
    if (this.spin === "starting") {
      this.spinTime += dt;
      if (this.spinTime >= 0.75) { this.spin = "ready"; this.fight = null; sound?.("special3", true); }
    }
    if (this.spin === "ready") {
      const attackSeq = findAction(this.seqNames, "attack", this.host.weaponSets(), this.motion.crouching, !grounded(this.motion))[0];
      if (this.primaryDown && (!this.fight || (this.fight.looping && this.fight.seqs[0] !== attackSeq))) {
        this.trigger("attack");
        const attack = this.fight as Gesture | null;
        if (attack) attack.looping = true;
      } else if (!this.primaryDown && this.fight?.looping) this.fight = null;
    }
    // the arms as the minigun sends them (CTFMinigun::WindUp, the SharedAttack states, WindDown): winding up, then spinning (ACT_VM_SECONDARYATTACK)
    // or firing (ACT_VM_PRIMARYATTACK, which loops on), and winding down; each once as it starts
    const vmState = this.spin === "idle" ? (this.vmSpin === null ? null : "spinDown") : this.spin === "starting" ? "spinUp"
      : this.primaryDown && this.weapon?.hasAmmo !== false ? "fireLoop" : "spinLoop";
    if (vmState !== this.vmSpin) { if (vmState) this.host.onViewmodel?.(vmState); this.vmSpin = vmState === "spinDown" ? null : vmState; }
    // CTFMinigun::UpdateBarrelMovement: target 20 rad/s, approach by 0.1 per rendered frame.
    const target = this.spin === "idle" ? 0 : 20;
    this.barrelVelocity += Math.max(-0.1, Math.min(0.1, target - this.barrelVelocity));
    this.barrelAngle = (this.barrelAngle + this.barrelVelocity * dt) % (Math.PI * 2);
    this.host.actor.setWeaponBarrel?.(this.barrelAngle);
  }

  /**
   * The view's kick (the player's punch angle, up being +, degrees) and how fast it moves: a shot kicks it (UpdatePunchAngles: a whole number
   * of degrees from PunchAngle - 1 to + 1, SharedRandomInt), and a damped spring brings it back (CGameMovement::DecayPunchAngle). The view
   * looks, and shots go, along the aim with it.
   */
  private punch = 0;
  private punchVel = 0;
  private kickView(angle: number) {
    if (!(angle > 0) || !this.viewPunchOn()) return;
    const lo = Math.trunc(angle - 1), hi = Math.trunc(angle + 1);
    this.punch = Math.min(89, this.punch + lo + Math.floor(Math.random() * (hi - lo + 1)));
  }
  private viewPunchOn() { return this.host.viewPunch?.() ?? true; }
  /** The view kicked up by a hit (CTFPlayer::ApplyPunchImpulseX: the punch set to it, not added). */
  punchView(angle: number) { if (this.viewPunchOn()) this.punch = angle; }
  private decayPunch(dt: number) {
    if (this.punch * this.punch <= 0.001 && this.punchVel * this.punchVel <= 0.001) { this.punch = this.punchVel = 0; return; }
    // (the engine's own tick: 66 a second, each a step of the spring)
    for (let left = dt; left > 1e-6; ) {
      const t = Math.min(left, 1 / 66);
      left -= t;
      this.punch += this.punchVel * t;
      this.punchVel *= Math.max(0, 1 - 9 * t);
      this.punchVel -= this.punch * Math.min(Math.max(65 * t, 0), 2);
      this.punch = Math.min(Math.max(this.punch, -89), 89);
    }
  }
  /** Where the view looks up and down: the aim with its kick, as far as the game lets it. */
  private viewPitch() { return Math.min(Math.max(this.motion.pitch + this.punch, -89), 89); }
  private aimDirection() {const pitch=this.viewPitch()*Math.PI/180,yaw=this.motion.yaw;return new THREE.Vector3(Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch));}

  private updateFiring(dt: number) {
    if(this.host.isDamaged?.())return;
    const profile = this.host.weaponProfile?.();
    this.meleeClock+=dt;
    const due=this.meleeHits.filter(hit=>hit.at<=this.meleeClock);this.meleeHits=this.meleeHits.filter(hit=>hit.at>this.meleeClock);
    for(const hit of due)if(profile?.itemId===hit.profile.itemId && this.host.weaponReady?.()!==false)this.host.onMelee?.(this.aimDirection(),hit.profile);
    if (!profile || this.host.weaponReady?.() === false) { this.host.onFiring?.(false); return; }
    if (this.weapon?.profile.itemId !== profile.itemId) {
      this.weapon = this.ammo.get(profile.itemId) ?? new WeaponCycle(profile, true); // reloads keep their rules, the reserve never ends
      this.ammo.set(profile.itemId,this.weapon);
    }
    if (profile.consumable) { this.updateMeal(profile, dt); return; }
    // (the Grappling Hook is not a gun: it runs a tick at a time, see grappleTick)
    if (profile.weaponClass === "tf_weapon_grapplinghook") { this.host.onFiring?.(false); this.host.onAmmo?.(""); return; }
    const attack = this.primaryDown && (this.weaponMode() !== "minigun" || this.spin === "ready");
    if(profile.healing) {
      const healing=this.host.onHealing?.(this.aimDirection(),attack) ?? false;
      if(healing!==this.healing || (healing && this.motion.crouching!==this.healingCrouch)) {
        const seq=findHealingTransition(this.seqNames,healing,this.motion.crouching);
        this.fight=seq===null ? null : {seqs:[seq],at:0,cycle:0,hold:healing};
        this.healing=healing;this.healingCrouch=this.motion.crouching;
      }
      this.host.onAmmo?.(healing ? "Healing" : "");return;
    }
    const events=this.weapon.step(dt,attack);
    for (const event of events) this.weaponEvent(event);
    if (profile.weaponClass === "tf_weapon_compound_bow") {
      // the Huntsman's arms as it is drawn, strained and let down (see bowArmsStep), and the pull's sound (CTFCompoundBow::PrimaryAttack)
      const next = bowArmsStep(this.bowArms, this.weapon.chargeTime, events.some((e) => e.type === "shot"));
      this.bowArms = next.state;
      if (next.play) this.host.onViewmodel?.(next.play);
      if (next.play === "charge") this.host.onGameSound?.("Weapon_CompoundBow.SinglePull");
    } else this.bowArms = "rest";
    const firing=(profile.charge ? this.weapon.chargeTime!==null : attack) && !this.weapon.phase && (this.weapon.hasAmmo || events.some(event=>event.type==="shot"));
    this.host.onFiring?.(firing);
    if (profile.weaponClass === "tf_weapon_flamethrower") this.flameBody(dt, firing); else this.flame = null;
    this.host.onAmmo?.(this.weapon.chargeTime!==null ? `Charge ${Math.min(100,Math.round(this.weapon.chargeTime/(profile.charge?.seconds ?? 1)*100))}%` : this.weapon.statusText);
    if (profile.continuous && (!attack || !this.weapon.hasAmmo) && this.fight?.looping) this.fight=null;
  }

  /** The flamethrower firing (see flameBody): the seconds since the press, and when its fire gesture starts (again). */
  private flame: { t: number; next: number } | null = null;
  /**
   * The body of a firing flamethrower as the game plays it: the press plays the spool-up (ACT_MP_ATTACK_*_PREFIRE, held at its end: not
   * killed for a flamethrower), 0.16 s on the fire gesture starts (ACT_MP_ATTACK_*_PRIMARYFIRE) and starts over every 1.4 s, before its
   * end (its last frames settle the arm), and letting go plays the spool-down (ACT_MP_ATTACK_*_POSTFIRE). Each is chosen crouched or not
   * as the player is when it starts. A compression blast takes the slot until the flamethrower can fire again.
   */
  private flameBody(dt: number, firing: boolean) {
    if (performance.now() / 1000 < this.airblastReady) { this.flame = null; return; }
    const crouched = this.motion.crouching;
    if (!firing) {
      if (!this.flame) return;
      this.flame = null;
      // (the arms back to their idle, WeaponIdle's ACT_VM_IDLE once the fire is let go)
      this.host.onViewmodel?.("idle");
      const seq = findMinigunTransition(this.seqNames, false, crouched);
      this.fight = seq === null ? null : { seqs: [seq], at: 0, cycle: 0 };
      return;
    }
    if (!this.flame) {
      this.flame = { t: 0, next: 0.16 };
      // (the arms' fire, ACT_VM_PRIMARYATTACK sent once as the fire starts: a loop, played on until it is let go, not restarted for
      // each of the flames: CTFFlameThrower::PrimaryAttack's FT_STATE_IDLE)
      this.host.onViewmodel?.("fireHold");
      const seq = findMinigunTransition(this.seqNames, true, crouched);
      this.fight = seq === null ? null : { seqs: [seq], at: 0, cycle: 0, hold: true };
      return;
    }
    this.flame.t += dt;
    if (this.flame.t < this.flame.next) return;
    this.flame.next = this.flame.t + 1.4;
    const seqs = findAction(this.seqNames, "attack", this.host.weaponSets(), crouched, !grounded(this.motion));
    this.fight = seqs.length ? { seqs: [seqs[0]], at: 0, cycle: 0 } : null;
  }

  /** When the flamethrower can blast again (tf_weapon_flamethrower: one compression blast every 0.75 s). */
  private airblastReady = 0;
  /**
   * The flamethrower's compression blast (CTFFlameThrower::SecondaryAttack): its sound, its puff at the muzzle, the body's secondary fire
   * gesture and the arms' alternate fire; again only after 0.75 s. (Pushing what is in front of it away is not done.)
   */
  private airblast() {
    const profile = this.weapon?.profile;
    if (profile?.weaponClass !== "tf_weapon_flamethrower" || this.taunting) return;
    const now = performance.now() / 1000;
    if (now < this.airblastReady) return;
    this.airblastReady = now + 0.75;
    const crouched = this.motion.crouching;
    const seq = this.seqNames.get(crouched ? "secondaryattackcrouch_primary" : "secondaryattackstand_primary");
    if (seq !== undefined) this.fight = { seqs: [seq], at: 0, cycle: 0 };
    this.host.onViewmodel?.("fire2");
    this.host.onWeaponSound?.("double_shot");
    this.host.onAirblast?.(this.aimDirection());
  }


  private weaponEvent(event: WeaponEvent) {
    // (the viewmodel plays it too: the shot, each step of a reload)
    // (the minigun's arms go by its spin: see updateWeaponInput)
    // (and the flamethrower's arms: its firing loop, sent once as it starts firing, see flameBody)
    if (!(event.type === "shot" && (this.weaponMode() === "minigun" || this.weapon?.profile.weaponClass === "tf_weapon_flamethrower"))) this.host.onViewmodel?.(event.type === "shot" ? "fire" : event.phase === "start" ? "reloadStart" : event.phase === "end" ? "reloadEnd" : "reload");
    if (event.type === "shot") {
      if (this.weapon?.profile.throwable) this.thrownAt = performance.now();
      // (a flamethrower's body is its own: see flameBody)
      if (this.weapon?.profile.weaponClass !== "tf_weapon_flamethrower" && (!this.weapon?.profile.continuous || !this.fight?.looping)) {
        this.animate("attack");
        if (this.weapon?.profile.continuous && this.fight) this.fight.looping=true;
      }
      const profile=this.weapon?.profile;
      // (the swing's whoosh; what it hits sounds when it does)
      if(profile?.melee) {this.meleeHits.push({at:this.meleeClock+profile.melee.delay,profile});this.host.onWeaponSound?.("melee_miss");}
      else {
        // (a weapon that fires on and on sounds as a loop while it fires: see the host's onFiring)
        if(!profile?.continuous) this.host.onWeaponSound?.("single_shot");
        this.host.onShot?.(this.aimDirection(),event.charge);
      }
      this.kickView(profile?.punchAngle ?? 0);
      return;
    }
    // a reload (each shell of one that loads them one at a time) sounds as the game's world reload
    if (event.phase !== "end") this.host.onWeaponSound?.("reload");
    const seqs = findAction(this.seqNames,"reload",this.host.weaponSets(),this.motion.crouching,!grounded(this.motion));
    const index = event.phase === "insert" ? Math.min(1,seqs.length-1) : event.phase === "end" ? seqs.length-1 : 0;
    // Source reload events replace the current third-person gesture at its authored
    // rate. Viewmodel phase timers must never compress the full body gesture.
    this.fight = seqs.length ? {seqs:[seqs[index]],at:0,cycle:0,rate:this.weapon?.profile.reloadPlaybackRate ?? 1} : null;
  }

  // --- the taunt the character has on -------------------------------------------------------------------------------------------------
  /**
   * The taunt playing: its plan, the scene of it playing (the taunt's own, its attack's or its outro) with the seconds it has run, the time of
   * the prop (it follows the taunt's own scene, looping with it), and a moving taunt's speed (units / s) and turning (degrees / s). While it
   * plays its clip is the pose (the aim and the gestures wait); a moving taunt moves the player with the movement keys, the game's way.
   */
  /**
   * The taunt playing: its plan, the part playing and where in it (`t`, `propT` in its main clip for the prop), its movement (`speed`, the turn
   * speed `turn`, and the move_x / move_y blends `moveX`, `moveY` before easing: see tauntMoveStep), seconds since it began (`clock`) and the
   * time from which the game takes its remapped input (the attack's scene) again (`remapAt`).
   */
  private taunting: {
    plan: TauntPlan; kind: "main" | "remap" | "outro"; part: TauntPart; t: number; propT: number; speed: number; turn: number; moveX: number; moveY: number;
    clock: number; remapAt: number; weapon: boolean;
    /** The player can move (m_bAllowMoveDuringTaunt, from the parts' move events), and where in the part those were last looked at. */
    allowMove: boolean; eventT: number;
    /** Stopped before its least time (a long taunt): the clock time its outro plays at. */
    stopAt: number | null;
    /** The forward move this step (CTFGameMovement::TauntMove's m_flForwardMove), what the world's movement takes. */
    forwardMove: number;
  } | null = null;
  /** The buttons held for the taunt's remapped input (IN_ATTACK, IN_ATTACK2; IN_FORWARD is the forward key). */
  private tauntButtons = new Set<string>();
  private tauntToken = 0;
  /** The slot out before the taunt's: a taunt that is over puts its weapon back in the hand (the game's player is in his weapon again). */
  private slotBeforeTaunt: PlaySlot | null = null;
  /** The pose a taunt crossfades from (into it, between its scenes, or out of it into play mode's pose), with the seconds of the fade left. */
  private tauntFade: { pose: RawPose; left: number } | null = null;

  /**
   * Plays the taunt (G takes its slot out first). `from`: a moment to start at (seconds); `continuing`: the taunt is already showing (play mode
   * started in it), so it goes on as it is instead of blending in; `weapon`: the held weapon's own taunt instead, the weapon staying in the hands.
   */
  async startTaunt(fromKey: boolean, from = 0, continuing = false, weapon = false) {
    if (this.taunting || this.meal || this.host.isDamaged?.() || !grounded(this.motion)) return;
    if (fromKey && !weapon && this.host.heldSlot() !== "taunt" && this.host.slots().includes("taunt")) { this.slotBeforeTaunt = this.host.heldSlot(); this.resetWeaponInput(); this.host.switchSlot("taunt"); }
    const token = ++this.tauntToken;
    const plan = (await (weapon ? this.host.weaponTauntPlan?.() : this.host.tauntPlan?.())) ?? null;
    const clip = plan?.main.clip;
    if (!plan || !clip || clip.fps <= 0 || clip.frames < 2 || token !== this.tauntToken || !this.running || this.taunting) return;
    this.fight = this.jump = null;
    this.motion.crouching = false;
    this.motion.vx = this.motion.vz = 0;
    // (CTFPlayer::Taunt: "Slam velocity to zero", the world's player's too)
    if (this.worldPlayer) this.worldPlayer.p.vel = [0, 0, this.worldPlayer.p.vel[2]];
    const t = Math.min(Math.max(0, from), (clip.frames - 1) / clip.fps);
    const scene = plan.main.duration ?? (clip.frames - 1) / clip.fps;
    this.taunting = { plan, kind: "main", part: plan.main, t, propT: t, speed: 0, turn: 0, moveX: 0, moveY: 0, clock: 0, remapAt: scene - t, weapon, allowMove: false, eventT: -1e-6, stopAt: null, forwardMove: 0 };
    // (started part way in: the move events before that have happened)
    if (t > 0) this.tauntMoveEvents(t);
    this.host.onTauntCamera?.(true);
    this.host.onTauntPart?.(plan.main.sequence ?? null, { kind: "main", scene: plan.main.scene, begins: true, weapon, offset: plan.main.offset });
    const snap = continuing ? null : this.host.actor.snapshotPose();
    this.tauntFade = snap ? { pose: snap, left: TAUNT_FADE } : null;
    this.showTauntFrame();
  }

  /** Goes on to another scene of the taunt playing (its attack's, its outro), from its start, blending into it. */
  private playTauntPart(kind: "remap" | "outro", part: TauntPart | null) {
    const tg = this.taunting;
    if (!tg || !part || part.clip.frames < 2) return;
    const snap = this.host.actor.snapshotPose();
    this.tauntFade = snap ? { pose: snap, left: TAUNT_FADE } : null;
    tg.kind = kind;
    tg.part = part;
    tg.t = 0;
    tg.eventT = -1e-6;
    this.host.onTauntPart?.(part.sequence ?? null, { kind, scene: part.scene, begins: false, weapon: tg.weapon, offset: part.offset });
    this.showTauntFrame();
  }

  /**
   * CTFPlayer::PlayTauntRemapInputScene, from PlayerRunCommand: once the scene playing has run its length, the attack pressed plays the taunt's
   * attack scene (again, if it is the one playing), and held plays it when it is not the one playing; the next is taken when that has run its
   * own length. Not in the outro.
   */
  private tauntRemap(pressed: string | null) {
    const tg = this.taunting;
    if (!tg || !tg.plan.remaps.length || tg.kind === "outro" || tg.clock < tg.remapAt) return;
    const held = (button: string) => (button === "IN_FORWARD" ? this.held.has("play.forward") || this.keys.has("ArrowUp") : this.tauntButtons.has(button));
    // (the press is the game's m_afButtonPressed: taken only this step)
    let next: TauntPart | null = null;
    for (const r of tg.plan.remaps) {
      if (!r.pressed) continue;
      if (pressed === r.button) { next = r.pressed; break; }
      if (held(r.button)) {
        // (already in its scene: the next state waits)
        if (tg.part === r.pressed) return;
        next = r.pressed;
        break;
      }
      if (tg.part === r.pressed && r.released) { next = r.released; break; }
    }
    if (!next) return;
    this.playTauntPart("remap", next);
    tg.remapAt = tg.clock + (next.duration ?? (next.clip.frames - 1) / next.clip.fps);
  }

  /** The part's move events passed up to `t` (seconds into it) since they were last looked at (CTFPlayer::HandleAnimEvent). */
  private tauntMoveEvents(t: number) {
    const tg = this.taunting;
    if (!tg) return;
    for (const ev of tg.part.moveEvents ?? []) if (ev.time > tg.eventT && ev.time <= t) tg.allowMove = ev.enable;
    tg.eventT = t;
  }

  /** Stops the taunt the way the game does: its outro plays when it has one (then it ends), else it ends now. */
  private stopTaunt() {
    const tg = this.taunting;
    if (!tg || tg.kind === "outro") return;
    // (EndLongTaunt: a long taunt lasts its least time; its outro plays then)
    const least = tg.plan.long ? tg.plan.minTime ?? 2 : 0;
    if (tg.clock < least) { tg.stopAt = least; return; }
    if (tg.plan.outro) this.playTauntPart("outro", tg.plan.outro);
    else this.endTaunt(true);
  }

  /** Advances the taunt: its scene's loop, its end (the attack's goes back to the taunt's loop, the rest end it), its prop. */
  private advanceTaunt(dt: number) {
    const tg = this.taunting;
    if (!tg) return;
    tg.t += dt;
    tg.propT += dt;
    tg.clock += dt;
    if (tg.stopAt !== null && tg.clock >= tg.stopAt) { tg.stopAt = null; this.stopTaunt(); if (this.taunting !== tg) return; }
    this.tauntRemap(null);
    if (this.taunting !== tg) return;
    const main = tg.plan.main;
    // (a tf_taunt_prop loops as its own scene does, else as the player's)
    const propLoop = tg.plan.propLoop !== undefined ? tg.plan.propLoop : main.loop;
    if (propLoop && tg.propT >= propLoop.at) tg.propT -= propLoop.at - propLoop.to;
    this.tauntMoveEvents(tg.t);
    const loop = tg.part.loop;
    if (loop && tg.t >= loop.at) { tg.t -= loop.at - loop.to; tg.eventT = tg.t - 1e-6; }
    if (tg.t < (tg.part.clip.frames - 1) / tg.part.clip.fps) return;
    if (tg.kind === "remap" && main.loop) {
      const snap = this.host.actor.snapshotPose();
      this.tauntFade = snap ? { pose: snap, left: TAUNT_FADE } : null;
      tg.kind = "main"; tg.part = main; tg.t = main.loop.to; tg.eventT = tg.t;
      if (tg.plan.propLoop === undefined) tg.propT = main.loop.to;
      this.host.onTauntPart?.(main.sequence ?? null, { kind: "main", scene: main.scene, begins: false, weapon: tg.weapon, offset: main.offset });
    } else this.endTaunt(true);
  }

  /**
   * A moving taunt's step (CTFGameMovement while taunting): forward (or always, `forward`) and back at its speed, the strafe keys turn the
   * player at its turn speed, each reached over its acceleration time. Its outro holds him where he is.
   */
  private moveTaunt(dt: number, forward: number, right: number, direct: boolean) {
    const tg = this.taunting, mv = tg?.plan.move, m = this.motion;
    // (CanMoveDuringTaunt: not before the taunt's move event, nor after its stop; the speed goes, the view holds, the leans go back)
    if (!tg || !mv || !tg.allowMove) {
      if (tg) { tg.speed = tg.turn = tg.moveX = tg.moveY = tg.forwardMove = 0; }
      if (direct) m.vx = m.vz = 0;
      return;
    }
    const step = tauntSpeedStep(tg.speed, mv.forward ? 1 : forward, mv.speed, mv.moveAccel, dt);
    tg.speed = step.speed;
    tg.forwardMove = step.forwardMove;
    const turned = tauntTurnStep(tg.turn, right, mv.turn, mv.turnAccel, dt);
    tg.turn = turned.turnSpeed;
    m.yaw += THREE.MathUtils.degToRad(turned.degrees);
    // (the lean into the move and the turn: move_x from the forward and back keys, move_y from the way the yaw went this step)
    tg.moveX = tauntMoveStep(tg.moveX, forward, mv.moveAccel, dt);
    tg.moveY = tauntMoveStep(tg.moveY, turned.degrees, mv.turnAccel, dt);
    m.feetYaw = m.goalFeetYaw = m.yaw;
    if (!direct) return;
    // (no map: straight along, nothing in the way)
    m.vx = Math.sin(m.yaw) * tg.forwardMove;
    m.vz = Math.cos(m.yaw) * tg.forwardMove;
    m.x += m.vx * dt;
    m.z += m.vz * dt;
  }

  /** The taunt's frame on the character, mixed with the pose it fades in from while the fade lasts. */
  private showTauntFrame() {
    const tg = this.taunting;
    if (!tg) return;
    const clip = tg.part.clip;
    const fade = this.tauntFade;
    const mix = tauntMix(tg.part.blend, tauntPoseValue(tg.moveX), tauntPoseValue(tg.moveY));
    if (!fade || fade.left <= 0) { this.host.showTaunt?.(clip, tg.t, tg.propT, mix); return; }
    const target = mixedSample(clip, tg.t * clip.fps, mix);
    if (target.pos.length !== fade.pose.pos.length) { this.tauntFade = null; this.host.showTaunt?.(clip, tg.t, tg.propT, mix); return; }
    const a = this.host.actor;
    a.setLive(blendPoses(fade.pose, target, 1 - fade.left / TAUNT_FADE, { pos: new Float32Array(target.pos.length), quat: new Float32Array(target.quat.length) }));
    a.setPropTime(tg.propT);
  }

  /** Ends the taunt; `over`: it finished (or was stopped) in its slot, which gives the hand back to the weapon out before it. */
  private endTaunt(over = false) {
    this.tauntToken++;
    if (!this.taunting) return;
    // (play mode's pose takes over from the taunt's last frame over a fade)
    const snap = this.host.actor.snapshotPose();
    this.tauntFade = snap ? { pose: snap, left: TAUNT_FADE } : null;
    this.taunting = null;
    // (held in the taunt's last frame, where it stands, until play mode's first pose comes back: its pose is asked of the game's code and
    // comes a few frames later, and meanwhile the character showed what its playback had then, its bind pose turned on its own axes
    // after a weapon or prop change, or the panel's animation)
    this.shown.length = 0;
    if (snap) {
      const a = this.host.actor;
      this.shown.push({ t: performance.now(), x: a.offset.x, y: a.offset.y, z: a.offset.z, yaw: a.yaw, pose: snap });
      a.setLive(snap);
    }
    this.host.onTauntPart?.(null);
    if (!this.meal) this.host.onTauntCamera?.(false);
    this.motion.vx = this.motion.vz = 0;
    this.cur = null; // (play mode poses from the stand again, not from before the taunt)
    this.fading = [];
    this.host.showTaunt?.(null, 0);
    if (over && this.host.heldSlot() === "taunt") {
      const slots = this.host.slots();
      const back = this.slotBeforeTaunt && this.slotBeforeTaunt !== "taunt" && slots.includes(this.slotBeforeTaunt) ? this.slotBeforeTaunt : slots.find((x) => x !== "taunt");
      if (back) { this.resetWeaponInput(); this.host.switchSlot(back); }
    }
  }

  /** Whether a taunt is playing (a resupply locker does nothing to a taunting player: CRegenerateZone::Touch). */
  get isTaunting(): boolean { return !!this.taunting || !!this.meal; }

  /**
   * A resupply locker's refill (CTFPlayer::Regenerate): every weapon's magazine and reserve full (GiveDefaultItems), what recharges
   * (a thrown weapon, the lunchboxes' meters) ready again.
   */
  resupply() {
    for (const w of this.ammo.values()) {
      w.clip = Math.max(0, w.profile.clipSize);
      w.reserve = w.profile.reserve;
      w.rechargeLeft = 0;
    }
    this.mealMeter.clear();
  }

  // --- lunchboxes ------------------------------------------------------------------------------------------------------------------
  /** The eating or drinking taunt that is playing, with the seconds it has run. */
  private meal: { t: number; length: number; seq: number; drank: boolean; bites: number } | null = null;
  /** Seconds until a lunchbox is back (by item): the Heavy's item meter and the Scout's effect bar. */
  private readonly mealMeter = new Map<number, number>();
  /** The food that was bitten and stays in the hand (a Sandvich at full health is never used up). */
  private bittenItem: number | null = null;

  /**
   * CTFLunchBox::PrimaryAttack is a taunt (the class's taunt04): the player stands still while it plays. A Scout's drink starts its effect 0.9 s in, a Heavy
   * takes a bite every second from the first; when it is over the item is used up and its meter runs (a Sandvich at full health, which is what a character
   * here always is, can be eaten again at once). The status line shows what is happening or the seconds left.
   */
  private updateMeal(profile: WeaponProfile, dt: number) {
    const c = profile.consumable!;
    const left = this.mealMeter.get(profile.itemId) ?? 0;
    if (!this.meal && left <= 0 && this.primaryDown) this.startMeal();
    const meal = this.meal;
    if (meal) {
      meal.t += dt;
      if (c.kind === "drink" && !meal.drank && meal.t >= (c.drinkAt ?? 0.9)) { meal.drank = true; this.host.onMeal?.({ type: "drink" }, profile); }
      if (c.kind === "food") while (meal.t >= meal.bites + 1) { meal.bites++; this.bittenItem = profile.itemId; this.host.onMeal?.({ type: "bite", n: meal.bites }, profile); }
      if (meal.t >= meal.length) this.finishMeal(profile);
    }
    this.host.onFiring?.(false);
    this.host.onAmmo?.(this.meal ? (c.kind === "drink" ? "Drinking" : "Eating") : left > 0 ? `${Math.ceil(left)}s` : "");
  }

  private startMeal() {
    const seq = this.seqNames.get("taunt04");
    const info = seq === undefined ? null : this.seqInfo.get(seq);
    if (seq === undefined || !info || info.fps <= 0) return;
    this.fight = this.jump = null;
    this.meal = { t: 0, length: Math.max(0.2, (info.frames - 1) / info.fps), seq, drank: false, bites: 0 };
    this.host.onTauntCamera?.(true);
  }

  private finishMeal(profile: WeaponProfile) {
    const c = profile.consumable!;
    this.meal = null;
    if (!this.taunting) this.host.onTauntCamera?.(false);
    this.host.onMeal?.({ type: "end" }, profile);
    this.useUp(profile, !!c.stays && c.kind === "food");
  }

  /** The item is spent: its meter starts and the player goes back to another weapon (the Heavy to his melee after a steak, which keeps him there). */
  private useUp(profile: WeaponProfile, keeps: boolean) {
    const c = profile.consumable!;
    if (keeps) return;
    this.mealMeter.set(profile.itemId, c.recharge);
    this.bittenItem = null;
    const slots = this.host.slots();
    const next: PlaySlot | undefined = c.keepsMelee && slots.includes("melee") ? "melee" : slots.includes("primary") ? "primary" : slots.find((x) => x !== this.host.heldSlot());
    if (next) this.host.switchSlot(next);
  }

  /** The secondary fire of food throws it out as a health kit (CTFLunchBox::SecondaryAttack), which uses it up. */
  private dropMeal() {
    const profile = this.host.weaponProfile?.();
    const c = profile?.consumable;
    if (!profile || !c || c.kind !== "food" || this.meal || (this.mealMeter.get(profile.itemId) ?? 0) > 0) return;
    this.host.onMeal?.({ type: "drop", direction: this.aimDirection() }, profile);
    this.useUp(profile, false);
  }

  /** A thrown weapon (jar, cleaver) is out of the hand from the moment it leaves until it is back (the effect bar is full again). */
  private thrownAt = -1;
  private updateHeldVisibility() {
    const throwable = this.weapon?.profile.throwable;
    let out = !!throwable && this.weapon!.rechargeLeft > 0 && this.thrownAt >= 0 && performance.now() - this.thrownAt >= throwable.delay * 1000;
    if (!throwable || this.weapon!.rechargeLeft <= 0) this.thrownAt = -1;
    // a lunchbox that was used is not in the hand until its meter is full again
    const used = this.host.weaponProfile?.();
    if (used?.consumable && !this.meal && (this.mealMeter.get(used.itemId) ?? 0) > 0) out = true;
    // food that was bitten shows the bitten model (CTFLunchBox::SwitchBodyGroups)
    if (this.bittenItem !== null && used?.itemId !== this.bittenItem) this.bittenItem = null;
    this.host.actor.setHeldBodyState(used?.consumable && this.bittenItem === used.itemId ? 1 : 0);
    this.host.setHeldHidden?.(out);
  }

  /** Plays an attack or a reload over the movement (in the game's gesture slot for them). */
  trigger(action: PlayAction) {
    if (!this.running || this.host.isDamaged?.()) return;
    if (action === "reload" && this.host.weaponProfile?.()) {
      this.updateFiring(0); this.weapon?.reload(); this.updateFiring(0); return;
    }
    if (action === "attack" && this.host.weaponProfile?.() && this.weaponMode() !== "minigun") {
      const held=this.primaryDown; this.primaryDown=true; this.updateFiring(0); this.primaryDown=held; return;
    }
    this.animate(action);
  }

  private animate(action: PlayAction) {
    const m = this.motion;
    // an item that rewrites the player's attack activity (a banner's bugle call, a jar's throw) plays the sequence that stands for the new one
    const replaced = action === "attack" && !this.scoped ? findReplacedAttack(this.seqActs, this.seqNames, this.host.weaponProfile?.()?.animReplacement, this.host.weaponSets(), m.crouching, !grounded(m), this.host.team?.() ?? 0) : null;
    // (the Grappling Hook shoots with its own gesture: the body's grapple shot, not the all-class melee swing of its anim slot)
    const grapple = action === "attack" && this.host.weaponProfile?.()?.weaponClass === "tf_weapon_grapplinghook" ? this.seqNames.get("layer_grapple_shoot") ?? this.seqNames.get("a_grapple_shoot") : undefined;
    const seqs = grapple !== undefined ? [grapple] : replaced !== null ? [replaced] : action === "attack" && this.scoped ? findScopedAttack(this.seqNames, m.crouching)
      : findAction(this.seqNames, action, this.host.weaponSets(), m.crouching, !grounded(m));
    if (seqs.length === 0) return;
    // (an attack or a reload takes the slot over from what plays there: a voice command's gesture too)
    this.fight = { seqs, at: 0, cycle: 0 };
  }

  private onPointerMove(x: number, y: number) {
    if (!this.running || !document.hasFocus() || document.getElementById("view")?.hidden) return;
    if (this.picking) { this.host.tauntPicker?.move(x, y); return; }
    // (Alt with the third-person camera, as thirdperson_mayamode: the left button turns it about him, the right (or the left and middle)
    // zooms it, no button leaves it; the mouse does not aim meanwhile)
    if (this.altHeld && this.host.mayaCamera?.()) {
      if (this.mayaRight || (this.mayaLeft && this.mayaMiddle)) this.host.zoomCamera?.(y);
      else if (this.mayaLeft) this.host.orbitCamera?.(x, y);
      return;
    }
    if (this.altHeld && this.host.orbitCamera?.(x, y)) return;
    if (this.middleHeld && this.host.panCamera?.(x, y)) return;
    // (a taunt holds the player as he stands: the mouse turns the taunt camera about him instead, as the game's does)
    if (this.taunting || this.meal) { this.host.turnTauntCamera?.(x * MOUSE_DEGREES_PER_PIXEL, y * MOUSE_DEGREES_PER_PIXEL); return; }
    const m = this.motion;
    // (zoomed in, the mouse turns the view by as much less as the field of view is narrower: zoom_sensitivity_ratio 1)
    const k = this.host.zoomSensitivity?.() ?? 1;
    m.yaw -= x * k * MOUSE_DEGREES_PER_PIXEL * (Math.PI / 180);
    // (the view looks as far up and down as the game's, cl_pitchup / cl_pitchdown 89; the body's aim follows only as far as it bends)
    m.pitch = Math.min(Math.max(m.pitch - y * k * MOUSE_DEGREES_PER_PIXEL, -89), 89);
  }

  private frame(dt: number) {
    // (dead: the mouse still turns the view, which the death camera looks along about his body, as the game's free look while dead)
    if(this.host.isDamaged?.()){this.host.actor.aimView={yaw:this.motion.yaw,pitch:this.viewPitch()};return;}
    const k = this.keys;
    // (an action's key held, or the arrow that does the same)
    const ARROW: Partial<Record<HotkeyId, string>> = { "play.forward": "ArrowUp", "play.back": "ArrowDown", "play.left": "ArrowLeft", "play.right": "ArrowRight" };
    const hold = (id: HotkeyId) => this.held.has(id) || (!!ARROW[id] && k.has(ARROW[id]!));
    const m = this.motion;
    this.updateWeaponInput(dt);
    for (const [item, left] of this.mealMeter) this.mealMeter.set(item, Math.max(0, left - dt));
    if (this.taunting) {
      if (this.tauntFade) this.tauntFade.left -= dt;
      this.advanceTaunt(dt);
      this.showTauntFrame();
    } else if (this.tauntFade && (this.tauntFade.left -= dt) <= 0) this.tauntFade = null;
    const still = !!this.meal || !!this.taunting;
    this.updateFiring(dt);
    this.updateHeldVisibility();
    const aiming = this.scoped || this.spin !== "idle" || this.weapon?.chargeTime!==null && this.weapon?.chargeTime!==undefined;
    // (a speed bonus on the class's speed, at most the game's 520: CTFPlayer::TeamFortress_CalculateMaxSpeed's cap)
    // (another game's character runs at its run animation's own speed: the stride it is drawn with)
    const foreignRun = this.foreign ? this.seqInfo.get(findForeignSequence(this.seqActs, "run", this.foreign) ?? -1)?.groundSpeed ?? 0 : 0;
    const run = aiming ? (this.weaponMode() === "minigun" ? 110 : 80) : Math.min(520, (foreignRun > 0 ? foreignRun : CLASS_SPEED[this.host.gameClass] ?? 300) * (this.host.speedScale?.() ?? 1));
    const moving = this.taunting?.plan.move;
    // (a moving taunt on a map goes through the world as the game's movement takes it: its TauntMove's forward move, the hull and all)
    const tauntWorld = moving && !this.noclip ? this.host.world?.() ?? null : null;
    if (moving) this.moveTaunt(dt, (hold("play.forward") ? 1 : 0) - (hold("play.back") ? 1 : 0), (hold("play.right") ? 1 : 0) - (hold("play.left") ? 1 : 0), !tauntWorld);
    const o = this.startPose;
    this.floorY ??= o.y;
    const keys = {
      forward: still ? 0 : (hold("play.forward") ? 1 : 0) - (hold("play.back") ? 1 : 0),
      right: still ? 0 : (hold("play.right") ? 1 : 0) - (hold("play.left") ? 1 : 0),
      crouch: !still && hold("play.crouch"),
      // (pressed, as in the game: holding Space does not jump again on landing)
      jump: !still && this.jumpQueued,
      // (IN_JUMP: Space held, as the game reads it each tick)
      jumpHeld: !still && hold("play.jump"),
    };
    const wasGround = grounded(m), airJumpsLeft = m.airJumps, airDashes = this.worldPlayer?.p.airJumps ?? 0;
    if (!moving && this.noclip) {
      // noclip (CGameMovement::FullNoClipMove): flying where the view looks, through everything, without gravity
      const fwd = (hold("play.forward") ? 1 : 0) - (hold("play.back") ? 1 : 0), side = (hold("play.right") ? 1 : 0) - (hold("play.left") ? 1 : 0);
      const p = (m.pitch * Math.PI) / 180, cp = Math.cos(p);
      let wx = Math.sin(m.yaw) * cp * fwd - Math.cos(m.yaw) * side, wy = Math.sin(p) * fwd, wz = Math.cos(m.yaw) * cp * fwd + Math.sin(m.yaw) * side;
      const len = Math.hypot(wx, wy, wz), speed = run * 3;
      if (len > 0) { wx *= speed / len; wy *= speed / len; wz *= speed / len; }
      const k = 1 - Math.exp(-dt * 8);
      m.vx += (wx - m.vx) * k; m.vy += (wy - m.vy) * k; m.vz += (wz - m.vz) * k;
      m.x += m.vx * dt; m.z += m.vz * dt; m.h += m.vy * dt;
    }
    // on a map with its solid world: moved as the game moves the player (its hull through the world, a tick at a time); noclip flies
    // through it (let go of, the world's player starts again from where he is)
    const bridge = moving ? tauntWorld : !this.noclip ? this.host.world?.() ?? null : null;
    const tauntMove = moving && this.taunting ? { forwardMove: this.taunting.forwardMove, maxSpeed: this.taunting.allowMove ? this.taunting.plan.move?.speed ?? 0 : 0 } : undefined;
    const moved = !!bridge && this.worldStep(bridge, keys, tauntMove?.maxSpeed ?? run, dt, tauntMove);
    if (!bridge) { this.worldPlayer = null; this.host.actor.liveDuck = null; this.grappleTick(null, null, keys.jumpHeld, dt); }
    this.showGrapple(bridge);
    if (!moved && !moving && !this.noclip) {
      stepMotion(m, keys, dt, run, 1,
        // the Scout jumps a second time in the air
        { airJumps: this.host.gameClass === "scout" ? 1 : 0 },
      );
      // (no map: the steps on the floor, timed the same way as on a map, by the frame's time instead of ticks)
      this.stepOn(grounded(m), Math.hypot(m.vx, m.vz), m.crouching, run, dt * 1000, () => {
        const feet = new THREE.Vector3(o.x + m.x, (this.floorY ?? 0) + m.h, o.z + m.z);
        return { from: feet.clone().setY(feet.y + 8), to: feet.clone().setY(feet.y - 32) };
      });
    }
    this.jumpQueued = moved && this.jumpLeft;
    // the jump the movement made (the game's PLAYERANIMEVENT_JUMP), or the Scout's air dash (PLAYERANIMEVENT_DOUBLEJUMP)
    if (moved ? (this.worldPlayer?.p.airJumps ?? 0) > airDashes : !wasGround && m.airJumps < airJumpsLeft) this.jumpEvent = "double";
    else if (wasGround && !grounded(m) && m.vy > 0) this.jumpEvent = "jump";
    // TF2 cancels rifle zoom when the player jumps.
    this.updateSniper(dt);
    this.decayPunch(dt);
    if (!moving) stepFeet(m, isMoving(m, run), dt);
    // the height is over the floor under the feet: the start's, or a map's where the character is
    let y = this.floorY + m.h;
    const blocked = moved || this.noclip ? null : this.host.collide?.(o.x + m.x, y, o.z + m.z, m.vx, m.vz);
    if (blocked) { m.x = blocked.x - o.x; m.z = blocked.z - o.z; }
    const ground = moved || this.noclip ? null : this.host.ground?.(o.x + m.x, y, o.z + m.z);
    if (ground !== undefined && ground !== null) {
      const onGround = grounded(m);
      if (ground >= y) {
        // a step up (or a landing): onto it
        y = ground;
        if (m.vy < 0) m.vy = 0;
      } else if (onGround && ground >= y - STEP) {
        // down a step or a slope: the feet follow the floor
        y = ground;
      }
      // (more than a step below: off a ledge, falling from where it is)
      this.floorY = ground;
      m.h = Math.max(0, y - ground);
      if (m.h > 0 && m.vy === 0 && onGround) m.vy = -1e-3;
    }
    const place = { x: o.x + m.x, y: this.floorY + m.h, z: o.z + m.z, yaw: m.feetYaw };
    // (placed with its pose as it is shown; at once until there is a pose to show it with, and while taunting)
    if (this.taunting || !this.shown.length) this.host.actor.setPlacement(place.x, place.y, place.z, place.yaw);
    // (where it aims, at once: what the first-person camera looks along)
    this.host.actor.aimView = { yaw: m.yaw, pitch: this.viewPitch() };
    (this.host.actor.livePlace ??= new THREE.Vector3()).set(place.x, place.y, place.z);
    this.host.actor.liveSpeed = Math.hypot(m.vx, m.vz);
    this.host.actor.crouched = m.crouching;
    this.host.onFrame?.(o.x + m.x, o.z + m.z, m.yaw);

    if (this.taunting) { this.shown.length = 0; return; } // (the taunt's clip is the pose)
    this.chooseAnimation(run);
    this.advance(dt);
    void this.pose(run, place, performance.now());
  }

  /**
   * A blast of the player's own weapon went off (view space): pushed away from it as TF2 pushes its shooter (see blastPush), on a map.
   */
  blast(at: THREE.Vector3, info: { damage: number; radius: number; rocket: boolean; demo: boolean }) {
    const bridge = this.host.world?.() ?? null;
    const w = this.worldPlayer;
    if (!bridge || !w || w.key !== bridge.key) return;
    blastPush(w.p, bridge.collision, bridge.toMap(at), { ...info, soldier: this.host.gameClass === "soldier" });
  }

  /** The time to the next footstep (ms) and the foot it is. */
  private stepTime = 0;
  private stepRight = false;
  /** When the player went into the water (the clock), for the dive's bubbles (C_TFPlayer: under within half a second of going in). */
  private waterEntry = -Infinity;
  /**
   * What the water does as the player's level in it changes (CTFGameMovement::PlayerMove's splash, CBasePlayer's wade, C_TFPlayer's dive
   * and emerge effects) and his swim strokes.
   */
  private waterEvents(bridge: WorldBridge, p: WorldPlayer, oldLevel: number) {
    const fire = this.host.onWater;
    const events = p.events.splice(0);
    if (!fire) return;
    const feet = () => { const v = bridge.fromMap(p.pos); return new THREE.Vector3(v.x, v.y, v.z); };
    for (const e of events) if (e === "swim") fire("swim", feet());
    const level = p.waterLevel;
    if (level === oldLevel) return;
    if (oldLevel === 0 && level > 0) {
      this.waterEntry = p.time;
      // a splash falling in hard, or going into water deep enough to sink in (nothing solid 20 under the feet)
      const deep = bridge.collision.trace(p.pos, [p.pos[0], p.pos[1], p.pos[2] - 20], [0, 0, 0], [0, 0, 0]).fraction >= 1;
      if (p.vel[2] <= -200 || deep) fire("splash", feet());
      if (p.waterType === CONTENTS_WATER) fire("wade", feet());
    } else if (oldLevel > 0 && level === 0) fire("wade", feet());
    if (level === WL_EYES && p.time - this.waterEntry < 0.5) fire("dive", feet());
    else if (oldLevel === WL_EYES && level < WL_EYES) fire("emerge", feet());
  }

  /**
   * The footsteps, a tick of them (CBasePlayer::UpdateStepSound, with TF's GetStepSoundVelocities): on the ground and moving at least at
   * the walking speed (30% of the class's speed, 25% crouched), a step every 400 ms walking (under 80%, 30% crouched) or 300 ms running,
   * 100 ms more crouched; the feet take turns.
   */
  private stepSound(bridge: WorldBridge, p: WorldPlayer, maxSpeed: number) {
    this.stepOn(p.onGround, Math.hypot(p.vel[0], p.vel[1]), p.ducked, maxSpeed, TICK * 1000, () => {
      const at = p.pos;
      const from = bridge.fromMap([at[0], at[1], at[2] + 8]), to = bridge.fromMap([at[0], at[1], at[2] - 32]);
      return { from: new THREE.Vector3(from.x, from.y, from.z), to: new THREE.Vector3(to.x, to.y, to.z) };
    }, p.waterLevel);
  }
  /** CBasePlayer::PlayStepSound's static iSkipStep: wading, a step in four is not heard. */
  private wadeSkip = 0;
  /** A footstep when it is time for one (see stepSound): `elapsed` ms since the last call, `where` the ray down to what the feet stand on. */
  private stepOn(onGround: boolean, speed: number, ducked: boolean, maxSpeed: number, elapsed: number, where: () => { from: THREE.Vector3; to: THREE.Vector3 }, water = 0) {
    if (this.stepTime > 0) this.stepTime = Math.max(0, this.stepTime - elapsed);
    if (this.stepTime > 0 || !onGround) return;
    const velWalk = maxSpeed * (ducked ? 0.25 : 0.3), velRun = maxSpeed * (ducked ? 0.3 : 0.8);
    if (speed <= 0 || speed < velWalk) return;
    const walking = speed < velRun;
    // in water to the waist, the "wade" surface's steps (0.65, every 600 ms); to the feet, the "water" surface's (0.2 walking, 0.5 running)
    let surface: "wade" | "water" | undefined, volume: number | undefined;
    if (water === WL_WAIST) {
      if (this.wadeSkip === 0) { this.wadeSkip++; return; }
      if (this.wadeSkip++ === 3) this.wadeSkip = 0;
      surface = "wade"; volume = 0.65;
      this.stepTime = 600 + (ducked ? 100 : 0);
    } else {
      if (water === WL_FEET) { surface = "water"; volume = walking ? 0.2 : 0.5; }
      this.stepTime = (walking ? 400 : 300) + (ducked ? 100 : 0);
    }
    this.stepRight = !this.stepRight;
    this.host.onFootstep?.({ right: this.stepRight, walking, ducked, ...where(), ...(surface ? { surface, volume } : {}) });
  }

  /**
   * The player moved through the map's solid world as the game moves him (CGameMovement at TF2's tick: see tickPlayer), and the motion
   * set from it: where the feet are (between the last two ticks, so it is smooth at any frame rate), how fast, on the ground or not,
   * ducked or not. False when it can not (the feet not placed yet).
   */
  private worldStep(bridge: WorldBridge, keys: { forward: number; right: number; crouch: boolean; jump: boolean; jumpHeld?: boolean }, run: number, dt: number, taunt?: { forwardMove: number; maxSpeed: number }): boolean {
    const m = this.motion, o = this.startPose;
    if (this.floorY === null) return false;
    this.lastBridge = bridge;
    let w = this.worldPlayer;
    // (anew when the world changed, or the player was put somewhere else: a reset, a respawn)
    if (w && (w.key !== bridge.key || w.wrote[0] !== m.x || w.wrote[1] !== this.floorY || w.wrote[2] !== m.z)) w = null;
    if (!w) {
      // from where the player is now (its speed with it)
      const p = newWorldPlayer(bridge.toMap({ x: o.x + m.x, y: this.floorY + m.h, z: o.z + m.z }));
      p.vel = bridge.dirToMap({ x: m.vx, y: m.vy, z: m.vz });
      p.onGround = grounded(m);
      p.ducked = m.crouching;
      // (stood on the ground: put back on it from a step above. Where it was left can be a hair under a displacement's or a prop's
      // surface, which have no inside to be stuck in, and it would fall through: the game's player never starts below the floor.)
      if (p.onGround) {
        const maxs: Vec3 = p.ducked ? DUCK_HULL_MAX : HULL_MAX;
        const tr = bridge.collision.trace([p.pos[0], p.pos[1], p.pos[2] + 18], [p.pos[0], p.pos[1], p.pos[2] - 18], HULL_MIN, maxs);
        if (!tr.startSolid && tr.fraction < 1) p.pos = [...tr.end];
      }
      w = this.worldPlayer = { key: bridge.key, p, prev: [...p.pos], acc: 0, wrote: [0, 0, 0] };
    }
    const p = w.p;
    w.acc += Math.min(dt, 0.25);
    // the other players, in the map's axes: the enemies' hulls in the world his hull moves through, the teammates to be pushed aside by
    const others: OtherPlayer[] = (this.host.others?.() ?? []).map((o) => ({ pos: bridge.toMap(o.feet), height: o.height, enemy: o.enemy }));
    const world = withPlayers(bridge.collision, others);
    let jump = keys.jump;
    while (w.acc >= TICK) {
      w.acc -= TICK;
      w.prev = [...p.pos];
      const f = bridge.dirToMap({ x: Math.sin(m.yaw), y: 0, z: Math.cos(m.yaw) });
      const r = bridge.dirToMap({ x: -Math.cos(m.yaw), y: 0, z: Math.sin(m.yaw) });
      // (the view's own forward, pitch and all: what swimming goes along)
      const pitch = (m.pitch * Math.PI) / 180;
      const vf = bridge.dirToMap({ x: Math.sin(m.yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(m.yaw) * Math.cos(pitch) });
      const oldLevel = p.waterLevel;
      // (C_TFPlayer::AvoidPlayers: a teammate he stands in adds to his moves, which stay within cl_forwardspeed / cl_sidespeed)
      let { forward, right } = keys;
      const avoid = taunt ? null : avoidTeammates({ pos: p.pos, height: p.ducked ? DUCK_HULL_MAX[2] : HULL_MAX[2], enemy: false }, others, p.vel, [f[0], f[1], 0], [r[0], r[1], 0]);
      if (avoid) {
        forward += avoid.forward / 450; right += avoid.side / 450;
        const over = Math.max(1, Math.abs(forward), Math.abs(right));
        forward /= over; right /= over;
      }
      tickPlayer(world, p, {
        ...keys, forward, right, jump: jump || !!keys.jumpHeld,
        // (the Grappling Hook's pull: GrapplingHookMove before the move)
        hook: this.grappleTarget(bridge), heavy: this.host.gameClass === "heavy",
        forwardDir: [f[0], f[1], 0], rightDir: [r[0], r[1], 0],
        viewForward: vf, viewRight: [r[0], r[1], 0],
        // (the eyes: the class's, VEC_DUCK_VIEW ducked)
        eyeHeight: p.ducked ? 45 : this.host.actor.viewHeight ?? 68,
        maxSpeed: run,
        airJumps: this.host.gameClass === "scout" ? 1 : 0,
        ...(taunt ? { forwardMove: taunt.forwardMove } : {}),
      });
      // (after the move, the weapon's ItemPostFrame and the hook's flight: IN_JUMP held lets go of a latched hook)
      this.grappleTick(bridge, p, jump || !!keys.jumpHeld);
      jump = false;
      this.waterEvents(bridge, p, oldLevel);
      // (C_TFPlayer::UpdateStepSound: no steps while taunting)
      if (!taunt) this.stepSound(bridge, p, run);
    }
    // (a jump pressed between ticks waits for the next one)
    this.jumpLeft = jump;
    const k = w.acc / TICK;
    const at = bridge.fromMap([w.prev[0] + (p.pos[0] - w.prev[0]) * k, w.prev[1] + (p.pos[1] - w.prev[1]) * k, w.prev[2] + (p.pos[2] - w.prev[2]) * k]);
    const vel = bridge.dirFromMap(p.vel);
    m.x = at.x - o.x;
    m.z = at.z - o.z;
    this.floorY = at.y;
    m.vx = vel.x; m.vz = vel.z;
    m.vy = p.onGround ? 0 : vel.y;
    // (the motion's height only says "in the air": the feet are where the world put them)
    m.h = p.onGround ? 0 : 1e-3;
    if (!p.onGround && m.vy === 0) m.vy = -1e-3;
    m.crouching = p.ducked;
    this.host.actor.liveDuck = p.duckFraction;
    this.host.actor.liveOnGround = p.onGround;
    w.wrote = [m.x, this.floorY, m.z];
    return true;
  }

  /**
   * Picks the movement animation as CTFPlayerAnimState does (HandleJumping, then crouching, moving or standing): a jump plays its start and,
   * 0.5 s in, its float, until the player is on the ground again (looked for from 0.2 s on), the landing then a gesture in the jump slot over
   * the ground animation, which starts over; going up faster than 300 units / s (a blast jump) is an air walk, landing the same way;
   * otherwise the ground animation, in the air too (off a ledge).
   */
  private chooseAnimation(run: number) {
    if (this.meal) {
      const next: Playing = { seq: this.meal.seq, cycle: Math.min(1, this.meal.t / this.meal.length), loco: "taunt" };
      if (this.cur?.loco !== "taunt") this.transition(next.seq);
      this.cur = next;
      return;
    }
    const m = this.motion;
    const ground = grounded(m);
    const now = performance.now() / 1000;
    let restart = false;
    const event = this.jumpEvent;
    this.jumpEvent = null;
    if (event && !this.jumping) { this.jumping = true; this.jumpStart = now; restart = true; }
    if (event === "double") { this.inAirWalk = false; this.jumpGesture("ACT_MP_DOUBLEJUMP"); }
    let want: Locomotion | null = null;
    // in the water: the jump is over once the feet are in it (CheckWater's SetJumping(false)); to the waist, swimming (HandleSwimming:
    // ACT_MP_SWIM), unless ducked
    const water = this.worldPlayer?.p.waterLevel ?? 0;
    if (water >= WL_FEET) { this.jumping = false; this.inAirWalk = false; }
    if (water >= WL_WAIST && !m.crouching) want = "swim";
    // (hooked, an air walk too: HandleJumping's GetGrapplingHookTarget())
    else if (!m.crouching && (m.vy > 300 || this.inAirWalk || !!this.grapple.latched)) {
      if (ground && this.inAirWalk) { this.inAirWalk = false; restart = true; this.jumpGesture("ACT_MP_JUMP_LAND"); }
      else if (!ground) { want = "airwalk"; this.inAirWalk = true; }
    } else if (this.jumping) {
      if (now - this.jumpStart > 0.2 && ground) { this.jumping = false; restart = true; this.jumpGesture("ACT_MP_JUMP_LAND"); }
      else want = now - this.jumpStart > 0.5 ? "jump_float" : "jump_start";
    }
    const moving = isMoving(m, run);
    want ??= moving ? (m.crouching ? "crouch_walk" : "run") : m.crouching ? "crouch" : "stand";
    // the sequence is looked up again every frame: a new weapon has its own set of animations
    const bowCharging=this.weapon?.profile.weaponClass==="tf_weapon_compound_bow" && this.weapon.chargeTime!==null;
    const deployed = this.scoped || this.spin !== "idle" || bowCharging;
    // (hooked, the air walk is the hook's pull, ACT_GRAPPLE_PULL_IDLE, in s_grapplinghook_normal_acttable; the Engineer's table keeps his own)
    const pull = want === "airwalk" && this.grapple.latched && this.host.gameClass !== "engineer" && this.host.weaponProfile?.()?.weaponClass === "tf_weapon_grapplinghook" ? this.activitySequence("ACT_GRAPPLE_PULL_IDLE") : null;
    const seq = pull ?? (deployed ? findDeployedSequence(this.seqNames, want,bowCharging ? "item2" : "primary") : null) ?? findSequence(this.seqNames, want, this.host.weaponSets())
      ?? (this.foreign ? findForeignSequence(this.seqActs, want, this.foreign) : null);
    if (seq === null) return;
    // (RestartMainSequence: the animation from its start)
    if (this.cur && this.cur.loco === want && this.cur.seq === seq) { if (restart) this.cur.cycle = 0; return; }
    this.transition(seq);
    // ground animations carry their phase over to the next so a run does not restart its stride
    const keep = !restart && this.cur && (this.cur.loco === want || (GROUND_KINDS.has(this.cur.loco) && GROUND_KINDS.has(want))) ? this.cur.cycle : 0;
    this.cur = { seq, cycle: keep, loco: want };
  }

  /** A gesture in the jump slot (RestartGesture(GESTURE_SLOT_JUMP, ...)): its activity as the held weapon translates it. */
  private jumpGesture(activity: string) {
    const seq = this.activitySequence(activity);
    if (seq !== null) this.jump = { seqs: [seq], at: 0, cycle: 0 };
  }

  /**
   * The current animation starts fading out as `next` takes over (CSequenceTransitioner::CheckForSequenceChange): over the shorter of its
   * fade-out and the next one's fade-in; a sequence that snaps in drops everything before it.
   */
  private transition(next: number) {
    const cur = this.cur;
    if (!cur) return;
    const to = this.seqInfo.get(next);
    if (to?.snap) { this.fading = []; return; }
    const out = Math.min(this.seqInfo.get(cur.seq)?.fade[1] ?? 0.2, to?.fade[0] ?? 0.2);
    if (out > 0) this.fading.push({ p: cur, age: 0, out });
  }

  /** How much of an animation being faded out is still laid over the current one (CAnimationLayer::GetFadeout: a spline from 1 to 0). */
  private static fadeWeight(f: { age: number; out: number }): number {
    const s = Math.min(1, 1 - f.age / f.out);
    return s > 0 ? 3 * s * s - 2 * s * s * s : 0;
  }

  private advance(dt: number) {
    const m = this.motion;
    // a movement animation's 9-way blend carries the speed; its clock runs faster only past its own ground speed (the game's playback rate)
    const rate = (p: Playing) => (p.loco === "run" || p.loco === "crouch_walk" ? movementPlaybackRate(m, this.seqInfo.get(p.seq)?.groundSpeed ?? 0) : 1);
    for (const p of [this.cur, ...this.fading.map((f) => f.p)]) {
      if (!p) continue;
      const info = this.seqInfo.get(p.seq);
      if (!info) continue;
      p.cycle += dt * cycleRate(info.frames, info.fps, rate(p));
      if (ONE_SHOT.has(p.loco)) p.cycle = Math.min(p.cycle, 1);
      else p.cycle -= Math.floor(p.cycle);
    }
    for (const slot of ["fight", "jump"] as const) {
      const g = this[slot];
      if (!g) continue;
      const info = this.seqInfo.get(g.seqs[g.at]);
      g.cycle += g.duration ? dt / g.duration : info ? dt * cycleRate(info.frames, info.fps, g.rate ?? 1) : 1;
      if (g.cycle >= 1) {
        if(g.hold) {g.cycle=1;continue;}
        if (g.looping) { g.cycle %= 1; continue; }
        g.at++;
        g.cycle = 0;
        if (g.at >= g.seqs.length) this[slot] = null;
      }
    }
    if (this.meal && this.cur?.loco === "taunt") this.cur.cycle = Math.min(1, this.meal.t / this.meal.length);
    for (const f of this.fading) f.age += dt;
    this.fading = this.fading.filter((f) => PlayController.fadeWeight(f) > 0);
  }

  /** The pose parameters (encoded 0..1) for this frame: the animation panel's values with the movement and aim on top. */
  private params(run: number): number[] {
    const { info, encoded } = this.host.anim;
    const out = encoded.slice();
    const info2 = info?.poseParams ?? [];
    // (in units of the movement animation's own ground speed: the stride it is drawn with is the speed it moves)
    const moving = this.cur && (this.cur.loco === "run" || this.cur.loco === "crouch_walk") ? this.seqInfo.get(this.cur.seq)?.groundSpeed ?? 0 : 0;
    const { moveX, moveY } = moveParams(this.motion, run, 1, moving);
    const set = (name: string, value: number) => {
      const i = info2.findIndex((p) => p.name.toLowerCase() === name);
      if (i >= 0) out[i] = encodeParam(value, info2[i].start, info2[i].end);
    };
    set("move_x", moveX);
    set("move_y", moveY);
    // Half-Life 2's movement blends by direction alone (move_yaw: the way it moves against the way it faces, to its left positive)
    if (moveX || moveY) set("move_yaw", (Math.atan2(-moveY, moveX) * 180) / Math.PI);
    // (TF2's animation state sets body_pitch to the eyes' pitch turned over, up positive; Left 4 Dead's and Source's other games' set it as
    // the eyes have it, down positive: a character of another game aims up when the view looks up only the other way round)
    const aimPitch = this.foreign ? -this.motion.pitch : this.motion.pitch;
    set("body_pitch", Math.min(Math.max(aimPitch, this.pitchRange.start), this.pitchRange.end));
    // the model's body_yaw turns the torso the other way round to the way the feet are measured against the aim
    set("body_yaw", -bodyYawDegrees(this.motion));
    return out;
  }

  /**
   * How a playing animation is evaluated: its sequence and the layers that belong to it. A taunt (a lunchbox's) is authored to lie over
   * the player's stand pose (its first and last frames hold nothing: alone they lay the body flat in the bind pose), and the game plays it
   * as a layer over the weapon's stand animation, blending in and out by itself.
   */
  private movement(p: Playing): { seq: number; cycle: number; layers: [number, number, number][] } {
    if (p.loco === "taunt") {
      const stand = findSequence(this.seqNames, "stand", this.host.weaponSets());
      if (stand !== null) return { seq: stand, cycle: 0, layers: [[p.seq, p.cycle, 1]] };
    }
    return { seq: p.seq, cycle: p.cycle, layers: [] };
  }

  /**
   * What to evaluate for the current animation, as C_BaseAnimating::StandardBlendingRules builds the pose: the animation, the ones being
   * faded out of laid over it (the newest first, MaintainSequenceTransitions), then the gesture slots in their order (attack and reload,
   * then jump: additive, over whatever the legs are doing); the IK is solved once all are on.
   */
  private request(p: Playing): PoseRequest {
    const { seq, cycle, layers } = this.movement(p);
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i];
      const w = PlayController.fadeWeight(f);
      const m = this.movement(f.p);
      layers.push([m.seq, m.cycle, w], ...m.layers.map(([s, c, lw]): [number, number, number] => [s, c, lw * w]));
    }
    // (a lunchbox's taunt is played alone)
    if (p.loco !== "taunt") for (const g of [this.fight, this.jump]) if (g) layers.push([g.seqs[g.at], g.cycle, 1]);
    return [seq, cycle, layers];
  }

  /**
   * Shows the character as it was a little before now (by about how long a pose takes to come back): its place and pose blended between the
   * two worked out around that moment, so it moves at an even pace whatever the engine side's timing.
   */
  private present(now: number) {
    if (!this.running || this.taunting || this.host.isDamaged?.() || !this.shown.length) return;
    const delay = Math.min(Math.max(this.latency + 8, 12), 80);
    const at = now - delay;
    const list = this.shown;
    let i = list.length - 1;
    while (i > 0 && list[i].t > at) i--;
    const a = list[i];
    const b = list[Math.min(i + 1, list.length - 1)];
    const k = b === a || b.t <= a.t ? 0 : Math.min(Math.max((at - a.t) / (b.t - a.t), 0), 1);
    const yaw = a.yaw + normalizeAngle(b.yaw - a.yaw) * k;
    const actor = this.host.actor;
    actor.setPlacement(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, yaw);
    const n = a.pose.pos.length;
    if (b.pose.pos.length !== n) { actor.setLive(a.pose); return; }
    actor.setLive(k > 0 ? blendPoses(a.pose, b.pose, k, { pos: new Float32Array(n), quat: new Float32Array(a.pose.quat.length) }) : a.pose);
    // (what is behind the moment shown is no longer needed)
    if (i > 1) list.splice(0, i - 1);
  }

  private async pose(run: number, place: { x: number; y: number; z: number; yaw: number }, asked: number) {
    if (this.inFlight >= 3 || !this.cur) return;
    const a = this.host.actor;
    const path = this.host.anim.modelPath;
    if (!path) return;
    this.inFlight++;
    const ticket = ++this.poseAsked;
    try {
      const buf = await evalPoses(path, [this.request(this.cur)], this.params(run));
      if (!this.running || this.host.isDamaged?.() || this.taunting || ticket < this.poseShown) return;
      this.poseShown = ticket;
      // (the reply's own buffer: the pose is kept as it is)
      const f = new Float32Array(buf);
      const nb = f.length / 7;
      let pose: RawPose = { pos: f.subarray(0, nb * 3), quat: f.subarray(nb * 3) };
      const out = this.tauntFade;
      if (out && out.left > 0 && out.pose.pos.length === pose.pos.length) pose = blendPoses(out.pose, pose, 1 - out.left / TAUNT_FADE, { pos: new Float32Array(nb * 3), quat: new Float32Array(nb * 4) });
      // kept to be shown with where the character was when it was asked for (see present)
      this.latency = this.latency * 0.9 + (performance.now() - asked) * 0.1;
      this.shown.push({ t: asked, ...place, pose });
      this.shown.sort((p, q) => p.t - q.t);
      if (this.shown.length > 12) this.shown.splice(0, this.shown.length - 12);
      if (this.shown.length === 1) { a.setLive(this.shown[0].pose); a.setPlacement(place.x, place.y, place.z, place.yaw); }
    } catch (err) {
      console.error(err);
      this.host.onExit();
    } finally {
      this.inFlight--;
    }
  }
}
