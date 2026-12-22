// The rules of play mode (steering a character like in the game) without any rendering or IPC, so they can be tested on their own.
import type { HotkeyId } from "../hotkeys";

/** The kinds of movement animation a player entity picks between (the sequence names are `<kind>_<weapon set>`). */
export type Locomotion = "stand" | "crouch" | "run" | "crouch_walk" | "jump_start" | "jump_float" | "airwalk" | "swim" | "taunt";

/** Running speed per class in Source units per second (tf_shareddefs: the classes' max speeds). */
export const CLASS_SPEED: Record<string, number> = {
  scout: 400,
  soldier: 240,
  pyro: 300,
  demoman: 280,
  heavy: 230,
  engineer: 300,
  medic: 320,
  sniper: 300,
  spy: 320,
};

/** Crouched players move at a third of their speed. */
export const CROUCH_SPEED_SCALE = 1 / 3;
/** The game's jump (CTFGameMovement::CheckJumpButton: 268.33 = sqrt(2 * 800 * 45), a 45 unit jump) under its sv_gravity of 800. */
const JUMP_SPEED = 268.3281573;
const GRAVITY = 800;
/** CGameMovement's ground rules at TF2's settings: sv_friction 4, sv_stopspeed 100, sv_accelerate 10. */
const FRICTION = 4;
const STOP_SPEED = 100;
const ACCELERATE = 10;
/** In the air: sv_airaccelerate 10, its wish speed capped at 30 units / s (CGameMovement::GetAirSpeedCap). */
const AIR_ACCELERATE = 10;
const AIR_SPEED_CAP = 30;
/** Running backwards is at 90% of the speed (TF2's tf_clamp_back_speed). */
const BACKPEDAL_SCALE = 0.9;
/** cl_forwardspeed / cl_sidespeed: what a key asks for before the class's speed limits it. */
const KEY_SPEED = 450;
/** Ducking in the air pulls the legs up: the hull is 20 units shorter (82 standing, 62 ducked), and the feet rise by that. */
const DUCK_HULL_DROP = 20;
/** Below this ground speed (units / s) the movement animation stands (CMultiPlayerAnimState's MOVING_MINIMUM_SPEED). */
const MOVING_MINIMUM_SPEED = 0.5;
/** Below this speed (a fraction of the limit) the character counts as standing. */
const MOVING_FRACTION = 0.08;

/** The things a player can do on top of moving (the game's gestures): attacking, reloading and the voice-command arm gestures. */
export type PlayAction = "attack" | "reload";
/** The keys of Play mode the action bar lists without a button of their own. */
/** `hotkeys`: the keys are the app's rebindable hotkeys (Settings > Hotkeys: their bindings are shown); `key`: what is shown otherwise. */
export const PLAY_KEYS: { label: string; key: string; hotkeys?: HotkeyId[] }[] = [
  { label: "Weapons", key: "1–4", hotkeys: ["play.slot1", "play.slot2", "play.slot3", "play.slot4"] },
  { label: "Airblast / alt", key: "RMB" },
  { label: "Voice menus", key: "Z X C", hotkeys: ["play.voice1", "play.voice2", "play.voice3"] },
  { label: "Inspect", key: "F", hotkeys: ["play.inspect"] },
  { label: "Taunts", key: "G", hotkeys: ["play.taunt"] },
  { label: "Noclip", key: "V", hotkeys: ["play.noclip"] },
  { label: "View", key: "T", hotkeys: ["view.followMode"] },
  { label: "Class", key: "F1–F9", hotkeys: ["play.class1", "play.class2", "play.class3", "play.class4", "play.class5", "play.class6", "play.class7", "play.class8", "play.class9"] },
];

export const PLAY_ACTIONS: { id: PlayAction; label: string; key: string; hotkey?: HotkeyId }[] = [
  { id: "attack", label: "Attack", key: "LMB" },
  { id: "reload", label: "Reload", key: "R", hotkey: "play.reload" },
];

export type PlayDamageAction="ragdoll"|"explode"|"resetDamage"|"toggleDamage";
export const PLAY_DAMAGE_ACTIONS:{id:PlayDamageAction;label:string;key:string;hotkey:HotkeyId}[]=[
  {id:"ragdoll",label:"Kill",key:"K",hotkey:"play.kill"},{id:"explode",label:"Explode",key:"J",hotkey:"play.explode"},
  {id:"resetDamage",label:"Reset",key:"L",hotkey:"play.resetDamage"},{id:"toggleDamage",label:"Damage",key:"9",hotkey:"play.toggleDamage"},
];

export const PLAY_SLOTS = ["primary", "secondary", "melee", "pda", "action"] as const;
/** A weapon slot, or the taunt the character has on (it is scrolled to like a weapon; clicking plays it). */
export type PlaySlot = (typeof PLAY_SLOTS)[number] | "taunt";

export function secondaryMode(gameClass: string, slot: PlaySlot | null, sets: readonly string[]): "minigun" | "scope" | null {
  if (slot !== "primary" || sets[0]?.toLowerCase() !== "primary") return null;
  return gameClass === "heavy" ? "minigun" : gameClass === "sniper" ? "scope" : null;
}

/** TF2's deployed activities use different sequence names from ordinary locomotion. */
export function findDeployedSequence(names: ReadonlyMap<string, number>, kind: Locomotion, set="primary"): number | null {
  const candidates = kind === "crouch_walk" ? ["deployed_crouch_walk_primary", "crouch_deployed_primary"]
    : kind === "crouch" ? ["crouch_deployed_primary"]
    : kind === "run" ? ["primary_deployed_movement", "stand_deployed_primary"]
    : ["stand_deployed_primary"];
  return candidates.map(name=>name.replaceAll("primary",set)).concat(kind==="crouch_walk" ? [`crouch_walk_${set}_deployed`] : []).map((name) => names.get(name)).find((seq) => seq !== undefined) ?? null;
}

/** Medi Gun keeps its prefire gesture at its final pose until healing stops. */
export function findHealingTransition(names:ReadonlyMap<string,number>,starting:boolean,crouching:boolean):number|null {
  const phase=starting ? "prefire" : "postfire";
  const candidates=[...(crouching ? [`attackcrouch_secondary_${phase}`] : []),`attackstand_secondary_${phase}`,`layer_attackstand_secondary_${phase}`];
  return candidates.map(name=>names.get(name)).find(seq=>seq!==undefined) ?? null;
}

export function findMinigunTransition(names: ReadonlyMap<string, number>, starting: boolean, crouching: boolean): number | null {
  const phase = starting ? "spoolup" : "spooldown";
  return (crouching ? names.get(`attackcrouch_primary_${phase}`) : undefined) ?? names.get(`attackstand_primary_${phase}`) ?? null;
}

export function findScopedAttack(names: ReadonlyMap<string, number>, crouching: boolean): number[] {
  const seq = (crouching ? names.get("attackcrouch_primary_deployed") : undefined)
    ?? names.get("attackstand_primary_deployed_fire") ?? names.get("attackstand_primary_deployed");
  return seq === undefined ? [] : [seq];
}

/** The slot after (`step` 1) or before (-1) `current` among the slots that have a weapon; null when there are none. */
export function nextSlot(current: PlaySlot | null, available: readonly PlaySlot[], step = 1): PlaySlot | null {
  const order = ([...PLAY_SLOTS, "taunt"] as PlaySlot[]).filter((s) => available.includes(s));
  if (order.length === 0) return null;
  const at = current ? order.indexOf(current) : -1;
  if (at < 0) return order[step > 0 ? 0 : order.length - 1];
  return order[(at + step + order.length) % order.length];
}

/** What to try, in order, when a model has no sequence of a kind (not every class has every weapon set). */
const FALLBACKS: Record<Locomotion, Locomotion[]> = {
  stand: ["stand"],
  crouch: ["crouch", "stand"],
  run: ["run", "stand"],
  crouch_walk: ["crouch_walk", "run", "crouch", "stand"],
  jump_start: ["jump_start", "jump_float", "airwalk"],
  jump_float: ["jump_float", "airwalk", "jump_start", "stand"],
  airwalk: ["airwalk", "jump_float", "jump_start", "stand"],
  swim: ["swim", "airwalk", "jump_float", "stand"],
  taunt: ["stand"],
};
const GENERIC_SETS = ["primary", "secondary", "melee", "melee_allclass", "secondary2", "loser"];

/**
 * The sequence for a kind of movement: the held weapon's own sets (`sets`, e.g. "primary") first, then any weapon set the model has.
 * `names` maps lowercase sequence names to their index. Null when the model has nothing usable.
 */
export function findSequence(names: ReadonlyMap<string, number>, kind: Locomotion, sets: readonly string[]): number | null {
  for (const k of FALLBACKS[kind]) {
    for (const set of [...sets, ...GENERIC_SETS]) {
      const hit = names.get(`${k}_${set}`);
      if (hit !== undefined) return hit;
    }
  }
  return null;
}

/** The weapon sets ("primary", "melee_allclass" ...) a held weapon idles with, from its `stand_*` sequence names. */
export const setsOf = (idleNames: readonly string[]): string[] => idleNames.map((n) => n.replace(/^stand_/, ""));

export interface Motion {
  /** Position on the floor in viewer units. */
  x: number;
  z: number;
  /** Facing (radians about the vertical axis; positive turns to the character's left, like {@link Actor.yaw}). */
  yaw: number;
  /** Aim up / down in degrees (positive looks up, like the body_pitch parameter). */
  pitch: number;
  /** The way the feet (the rendered body) face; the torso twists back to the facing, within {@link MAX_BODY_YAW}. */
  feetYaw: number;
  /** Where the feet are turning to. */
  goalFeetYaw: number;
  /** Seconds since the feet last turned (play time). */
  sinceTurn: number;
  vx: number;
  vz: number;
  /** Height above the floor and vertical speed. */
  h: number;
  vy: number;
  crouching: boolean;
  /** Jumps left before landing (the Scout's double jump). */
  airJumps: number;
}

export const newMotion = (x = 0, z = 0, yaw = 0): Motion => ({ x, z, yaw, pitch: 0, feetYaw: yaw, goalFeetYaw: yaw, sinceTurn: 0, vx: 0, vz: 0, h: 0, vy: 0, crouching: false, airJumps: 0 });

export interface MoveInput {
  /** W (+1) and S (-1). */
  forward: number;
  /** D (+1) and A (-1). */
  right: number;
  crouch: boolean;
  /** Jump was pressed (as in the game, holding it does not jump again: it has to be pressed again). */
  jump: boolean;
}

/** What a class can do besides moving: jumps it has in the air (the Scout's 1). */
export interface MoveTraits {
  airJumps?: number;
}

export const grounded = (m: Motion) => m.h <= 0 && m.vy <= 0;

/**
 * Advances the motion by `dt` seconds as the game's player movement does (CGameMovement and CTFGameMovement at TF2's settings): on the
 * ground friction (with its stop speed) and then acceleration toward where the keys ask, at most the class's speed (a third of it ducked,
 * 90% of it backwards); in the air a capped acceleration (air strafing), gravity in two halves around the move, a jump only from the ground
 * and not ducked (or the Scout's second one in the air, which sets his speed along the keys), and ducking in the air lifting the legs.
 */
export function stepMotion(m: Motion, input: MoveInput, dt: number, runSpeed: number, unitsPerSource = 1, traits: MoveTraits = {}): void {
  const u = unitsPerSource;
  dt = Math.min(dt, 0.1);
  const onGround = grounded(m);
  // ducking: on the ground at once; in the air the hull shrinks from below, so the feet come up (and go down again on letting go)
  if (onGround) m.crouching = input.crouch;
  else if (input.crouch !== m.crouching) {
    m.crouching = input.crouch;
    m.h = Math.max(0, m.h + (input.crouch ? DUCK_HULL_DROP : -DUCK_HULL_DROP) * u);
  }
  const maxSpeed = runSpeed * u * (m.crouching ? CROUCH_SPEED_SCALE : 1) * (input.forward < 0 ? BACKPEDAL_SCALE : 1);

  // the wish: forward is (sin yaw, cos yaw), the character's right (-cos yaw, sin yaw); each key asks for cl_forwardspeed / cl_sidespeed
  const fx = Math.sin(m.yaw);
  const fz = Math.cos(m.yaw);
  const wvx = (fx * input.forward - fz * input.right) * KEY_SPEED * u;
  const wvz = (fz * input.forward + fx * input.right) * KEY_SPEED * u;
  let wishSpeed = Math.hypot(wvx, wvz);
  const wishX = wishSpeed > 0 ? wvx / wishSpeed : 0;
  const wishZ = wishSpeed > 0 ? wvz / wishSpeed : 0;
  wishSpeed = Math.min(wishSpeed, maxSpeed);

  const accelerate = (rate: number, cap: number) => {
    const current = m.vx * wishX + m.vz * wishZ;
    const add = Math.min(wishSpeed, cap) - current;
    if (add <= 0) return;
    const step = Math.min(rate * dt * wishSpeed, add);
    m.vx += step * wishX;
    m.vz += step * wishZ;
  };

  if (onGround) {
    // CGameMovement::Friction
    const speed = Math.hypot(m.vx, m.vz);
    if (speed < 0.1 * u) {
      m.vx = 0;
      m.vz = 0;
    } else {
      const drop = Math.max(speed, STOP_SPEED * u) * FRICTION * dt;
      const scale = Math.max(speed - drop, 0) / speed;
      m.vx *= scale;
      m.vz *= scale;
    }
    accelerate(ACCELERATE, Infinity);
    // (WalkMove: never faster than the limit on the ground)
    const after = Math.hypot(m.vx, m.vz);
    if (after > maxSpeed && after > 0) {
      m.vx *= maxSpeed / after;
      m.vz *= maxSpeed / after;
    }
    m.airJumps = traits.airJumps ?? 0;
  } else {
    accelerate(AIR_ACCELERATE, AIR_SPEED_CAP * u);
  }

  if (input.jump) {
    if (onGround && !m.crouching) {
      m.vy = JUMP_SPEED * u;
      m.h = Math.max(m.h, 1e-3);
    } else if (!onGround && m.airJumps > 0) {
      // the Scout's air dash: up again, and his speed along the keys (still, he goes straight up)
      m.airJumps--;
      m.vy = JUMP_SPEED * u;
      m.vx = wishX * wishSpeed;
      m.vz = wishZ * wishSpeed;
    }
  }

  if (!onGround || m.vy > 0) {
    // gravity in halves before and after the move, as the game does
    m.vy -= GRAVITY * u * dt * 0.5;
    m.h += m.vy * dt;
    m.vy -= GRAVITY * u * dt * 0.5;
    if (m.h <= 0) {
      m.h = 0;
      m.vy = 0;
    }
  }

  m.x += m.vx * dt;
  m.z += m.vz * dt;
}

/**
 * How fast a movement animation plays (CMultiPlayerAnimState::CalcMovementPlaybackRate): its 9-way blend carries the speed (see
 * moveParams); the clock only runs faster when the character outruns the animation's own ground speed, so the feet never slide.
 */
export function movementPlaybackRate(m: Motion, groundSpeed: number): number {
  const speed = Math.hypot(m.vx, m.vz);
  if (groundSpeed <= 0 || speed <= MOVING_MINIMUM_SPEED) return 1;
  return Math.max(1, speed / groundSpeed);
}

/** The speed on the floor, as a fraction of the speed the current stance allows (about 0..1). */
export function speedFraction(m: Motion, runSpeed: number, unitsPerSource = 1): number {
  const limit = runSpeed * (m.crouching ? CROUCH_SPEED_SCALE : 1) * unitsPerSource;
  return limit > 0 ? Math.hypot(m.vx, m.vz) / limit : 0;
}

export const isMoving = (m: Motion, runSpeed: number, unitsPerSource = 1) => speedFraction(m, runSpeed, unitsPerSource) > MOVING_FRACTION;

/**
 * The 9-way blend parameters of the move animations (the engine's `move_x` is forward, `move_y` is to the right), each -1..1:
 * the velocity in the character's own frame, in units of the speed the stance allows.
 */
export function moveParams(m: Motion, runSpeed: number, unitsPerSource = 1, groundSpeed = 0): { moveX: number; moveY: number } {
  // (in units of the animation's own ground speed, as the game's animation state sets them: the speed it is drawn at is the speed it moves)
  const limit = groundSpeed > 0 ? groundSpeed * unitsPerSource : runSpeed * (m.crouching ? CROUCH_SPEED_SCALE : 1) * unitsPerSource;
  if (Math.hypot(m.vx, m.vz) <= MOVING_MINIMUM_SPEED * unitsPerSource) return { moveX: 0, moveY: 0 };
  if (limit <= 0) return { moveX: 0, moveY: 0 };
  const fx = Math.sin(m.yaw);
  const fz = Math.cos(m.yaw);
  const forward = m.vx * fx + m.vz * fz;
  const right = m.vz * fx - m.vx * fz;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return { moveX: clamp(forward / limit), moveY: clamp(right / limit) };
}

/** Value of a pose parameter (in its own range) as the 0..1 number the animation code takes. */
export const encodeParam = (value: number, start: number, end: number) => Math.min(Math.max((value - start) / (end - start || 1), 0), 1);

/** How the animation clock advances: cycles per second for a sequence of `frames` at `fps` played at `rate`. */
export const cycleRate = (frames: number, fps: number, rate: number) => (frames > 1 ? (fps / (frames - 1)) * rate : 0);

export interface RawPose {
  pos: Float32Array;
  quat: Float32Array;
}

/** `a` blended towards `b` by `t` (0..1): positions lerped, rotations normalized-lerped (shortest way round). */
export function blendPoses(a: RawPose, b: RawPose, t: number, out: RawPose): RawPose {
  for (let i = 0; i < a.pos.length; i++) out.pos[i] = a.pos[i] + (b.pos[i] - a.pos[i]) * t;
  for (let i = 0; i < a.quat.length; i += 4) {
    const dot = a.quat[i] * b.quat[i] + a.quat[i + 1] * b.quat[i + 1] + a.quat[i + 2] * b.quat[i + 2] + a.quat[i + 3] * b.quat[i + 3];
    const s = dot < 0 ? -1 : 1;
    let l = 0;
    for (let k = 0; k < 4; k++) {
      const v = a.quat[i + k] + (s * b.quat[i + k] - a.quat[i + k]) * t;
      out.quat[i + k] = v;
      l += v * v;
    }
    l = 1 / (Math.sqrt(l) || 1);
    for (let k = 0; k < 4; k++) out.quat[i + k] *= l;
  }
  return out;
}

const TAU = Math.PI * 2;
/** An angle in radians brought into -PI..PI. */
export const normalizeAngle = (a: number) => {
  const r = a % TAU;
  return r > Math.PI ? r - TAU : r < -Math.PI ? r + TAU : r;
};

/** How far the torso may twist against the feet (the body_yaw range of the player models). */
export const MAX_BODY_YAW = (45 * Math.PI) / 180;
/** The game's mp_feetyawrate (degrees per second), mp_facefronttime and the angle below which a turn slows down. */
const FEET_YAW_RATE = (720 * Math.PI) / 180;
const FACE_FRONT_TIME = 3;
const FADE_TURN = (60 * Math.PI) / 180;

/**
 * The feet follow the aim like in the game (CBasePlayerAnimState::ComputePoseParam_BodyYaw): while moving they point where the
 * player looks; standing still the torso twists up to {@link MAX_BODY_YAW} against the feet, and the feet turn under it when the
 * aim goes further than that, or after the player stood still for a few seconds.
 */
export function stepFeet(m: Motion, moving: boolean, dt: number): void {
  if (moving) m.goalFeetYaw = m.yaw;
  else if (m.sinceTurn > FACE_FRONT_TIME) m.goalFeetYaw = m.yaw;
  else {
    const diff = normalizeAngle(m.goalFeetYaw - m.yaw);
    if (Math.abs(diff) > MAX_BODY_YAW) m.goalFeetYaw = m.yaw + Math.sign(diff) * MAX_BODY_YAW;
  }
  m.goalFeetYaw = normalizeAngle(m.goalFeetYaw);

  m.sinceTurn += dt;
  if (m.feetYaw !== m.goalFeetYaw) {
    const diff = normalizeAngle(m.goalFeetYaw - m.feetYaw);
    const abs = Math.abs(diff);
    const scale = abs <= FADE_TURN ? Math.min(Math.max(abs / FADE_TURN, 0.01), 1) : 1;
    let move = FEET_YAW_RATE * dt * scale;
    if (abs > MAX_BODY_YAW) move = abs - MAX_BODY_YAW; // too far behind: catch up at once
    m.feetYaw = abs < move ? m.goalFeetYaw : normalizeAngle(m.feetYaw + Math.sign(diff) * move);
    m.sinceTurn = 0;
  }
}

/** The torso's twist against the feet in degrees: the body_yaw parameter. */
export const bodyYawDegrees = (m: Motion) => (Math.max(-MAX_BODY_YAW, Math.min(MAX_BODY_YAW, normalizeAngle(m.yaw - m.feetYaw))) * 180) / Math.PI;

/**
 * The sequences an action plays, in order (empty when the model has none). The attack is one sequence (`AttackStand_PRIMARY`); a reload
 * is its start sequence and, for weapons that load one round at a time, the loop and end ones after it. Sequence names are matched
 * without case, in the held weapon's sets first.
 */
export function findAction(names: ReadonlyMap<string, number>, action: PlayAction, sets: readonly string[], crouching: boolean, airborne: boolean): number[] {
  const all = [...sets, ...GENERIC_SETS];
  if (action === "attack") {
    // TF2's activities have several authored naming forms across the nine class MDLs.
    // In particular, most melee attacks are <set>_Swing, Soldier inserts an underscore,
    // and Heavy uses separate left/right punches. Never substitute a gun attack for a swing.
    const melee = sets.some((set) => set.toLowerCase().startsWith("melee"));
    const attackSets = [...new Set([...sets, ...(melee ? ["melee", "melee_allclass"] : GENERIC_SETS)])];
    const stances = airborne ? ["Airwalk", "Stand"] : crouching ? ["Crouch", "Stand"] : ["Stand"];
    for (const set of attackSets) {
      for (const stance of stances) {
        const attack = [`Attack${stance}_${set}`, `Attack_${stance}_${set}`];
        const swing = stance === "Stand" ? `${set}_swing` : `${set}_${stance}_swing`;
        // the Huntsman's ACT_MP_ATTACK_*_ITEM2 sequences (ITEM2_fire, ITEM2_crouch_fire) are named for the set, not for the stance
        const fire = stance === "Stand" ? `${set}_fire` : `${set}_${stance}_fire`;
        for (const name of [...attack, swing, fire, ...attack.flatMap((n) => [`${n}_L`, `${n}_R`])]) {
          const hit = names.get(name.toLowerCase());
          if (hit !== undefined) return [hit];
        }
      }
    }
    return [];
  }
  if (action === "reload") {
    const stance = airborne ? "Airwalk" : crouching ? "Crouch" : "Stand";
    for (const set of all) {
      const prefix = set.toLowerCase();
      const modern = stance === "Crouch" ? [`${prefix}_crouch_reload`] : stance === "Airwalk" ? [`${prefix}_reload_airwalk`,`${prefix}_swim_reload`] : [`${prefix}_reload`];
      for (const stem of [...modern,`${prefix}_reload`]) {
        const start=names.get(`${stem}_start`) ?? names.get(stem);
        if (start===undefined) continue;
        const loop=names.get(`${stem}_loop`) ?? names.get(`a_${stem}_loop`);
        const end=names.get(`${stem}_end`) ?? names.get(`a_${stem}_end`);
        return loop!==undefined && end!==undefined ? [start,loop,end] : [start];
      }
      let base = `Reload${stance}_${set}`.toLowerCase();
      let start = names.get(base);
      if (start === undefined && stance !== "Stand") {
        base = `ReloadStand_${set}`.toLowerCase();
        start = names.get(base);
      }
      if (start === undefined) continue;
      const out = [start];
      const loop = names.get(`${base}_loop`);
      const end = names.get(`${base}_end`);
      const bodyLoop = loop ?? names.get(`${prefix}_reload_loop`) ?? names.get(`a_${prefix}_reload_loop`);
      const bodyEnd = end ?? names.get(`${prefix}_reload_end`) ?? names.get(`a_${prefix}_reload_end`);
      if (bodyLoop !== undefined && bodyEnd !== undefined) out.push(bodyLoop, bodyEnd);
      return out;
    }
  }
  return [];
}

/**
 * The attack the game plays for a weapon whose item rewrites the player's activities (`animation_replacement`): the activity the weapon's
 * set would give (`ACT_MP_ATTACK_STAND_MELEE_SECONDARY` for a Buff Banner) is replaced by the item's (`ACT_MP_ATTACK_STAND_ITEM1_SECONDARY`, the
 * bugle call) and the class model's sequence with that activity plays. Null when the item rewrites no attack of its sets (the usual case).
 * `team` picks the sequence of the team when the model has one for each (`item1_buglecall_red` / `_blue`).
 */
export function findReplacedAttack(activities: ReadonlyMap<string, number[]>, names: ReadonlyMap<string, number>, replacement: Readonly<Record<string, string>> | undefined,
  sets: readonly string[], crouching: boolean, airborne: boolean, team: number): number | null {
  if (!replacement) return null;
  const stances = airborne ? ["AIRWALK", "STAND"] : crouching ? ["CROUCH", "STAND"] : ["STAND"];
  for (const stance of stances) {
    for (const set of sets) {
      const prefix = `ACT_MP_ATTACK_${stance}_${set.toUpperCase()}`;
      // the key is the set's attack activity, or one of its variants (`_SECONDARY` for the secondary fire)
      const key = Object.keys(replacement).find((k) => k === prefix || k.startsWith(`${prefix}_`));
      if (!key) continue;
      const found = activities.get(replacement[key]);
      if (!found?.length) continue;
      const pick = found.length > 1 ? found.find((i) => nameOf(names, i).endsWith(team === 1 ? "_blue" : "_red")) ?? found[0] : found[0];
      return pick;
    }
  }
  return null;
}
const nameOf = (names: ReadonlyMap<string, number>, index: number): string => { for (const [n, i] of names) if (i === index) return n; return ""; };

/** TF_ARROW_MAX_CHARGE_TIME: past this long drawn, the Huntsman's arms strain (ACT_ITEM2_VM_CHARGE_IDLE_3, then ACT_ITEM2_VM_IDLE_3). */
export const BOW_STRAIN_SECONDS = 5;
export type BowArms = "rest" | "drawn" | "strained";
/**
 * The Huntsman's first-person arms as CTFCompoundBow sends them, a frame at a time from how long the bow has been drawn (null: not drawn)
 * and whether an arrow was just let go: the pull when it starts being drawn, the strain past 5 s, the let-down (ACT_ITEM2_VM_DRYFIRE)
 * when it stops without a shot (the shot plays the fire). The arms' sequence to start, if any.
 */
export function bowArmsStep(state: BowArms, drawn: number | null, fired: boolean): { state: BowArms; play: "charge" | "chargeStrain" | "dryfire" | null } {
  if (drawn === null) return { state: "rest", play: state !== "rest" && !fired ? "dryfire" : null };
  if (state === "rest") return { state: "drawn", play: "charge" };
  if (state === "drawn" && drawn >= BOW_STRAIN_SECONDS) return { state: "strained", play: "chargeStrain" };
  return { state, play: null };
}

/** mathlib's SimpleSpline: an ease-in, ease-out curve over 0..1. */
export const simpleSpline = (v: number) => 3 * v * v - 2 * v * v * v;

/**
 * A moving taunt's turn for a step (C_TFPlayer::CreateMove while taunting): the turn speed (degrees per second, unsigned) builds up over the
 * taunt's turn acceleration time while a strafe key is held and falls off while none is, and the view turns, eased by SimpleSpline, only
 * while one is held (left: positive yaw). Returns the new turn speed and the degrees turned.
 */
export function tauntTurnStep(turnSpeed: number, right: number, maxTurn: number, accelTime: number, dt: number): { turnSpeed: number; degrees: number } {
  const sign = right !== 0 ? 1 : -1;
  const speed = accelTime > 0 ? Math.min(Math.max(turnSpeed + sign * (dt / accelTime) * maxTurn, 0), maxTurn) : maxTurn;
  const smooth = maxTurn > 0 ? simpleSpline(speed / maxTurn) * maxTurn : 0;
  return { turnSpeed: speed, degrees: right < 0 ? smooth * dt : right > 0 ? -smooth * dt : 0 };
}

/**
 * CTFPlayerAnimState::Taunt_ComputePoseParam_MoveX / _MoveY: a moving taunt's blend toward -1..1 for a step. `dir`: the way it is pushed
 * (move_x: forward minus back keys; move_y: the sign of the yaw turned this step), 0 when it is not, when it eases back to 0. It changes by
 * dt / `accelTime` a step (the taunt's move or turn acceleration time); with none, by 1 (unsigned, as the game's code has it). The pose
 * parameter set is `tauntPoseValue` of it.
 */
export function tauntMoveStep(value: number, dir: number, accelTime: number, dt: number): number {
  // (mathlib's Sign: 0 is positive)
  const step = accelTime > 0 ? (dir < 0 ? -1 : 1) * (dt / accelTime) : 1;
  if (dir !== 0) return Math.min(Math.max(value + step, -1), 1);
  if (value < 0) return Math.min(Math.max(value + Math.abs(step), -1), 0);
  if (value > 0) return Math.min(Math.max(value - Math.abs(step), 0), 1);
  return 0;
}

/** The pose parameter a taunt's move blend sets: Sign(v) * SimpleSpline(|v|). */
export const tauntPoseValue = (v: number) => (v < 0 ? -1 : 1) * simpleSpline(Math.abs(v));

/**
 * CTFGameMovement::TauntMove for a step: the taunt's speed builds up over its acceleration time while moving (`dir`: the forward and back
 * keys, 1 when it is forced forward) and falls off while not, and the forward move given to the movement is `dir` times that speed eased by
 * SimpleSpline. With no acceleration time, full speed at once.
 */
export function tauntSpeedStep(speed: number, dir: number, maxSpeed: number, accelTime: number, dt: number): { speed: number; forwardMove: number } {
  const next = accelTime > 0 ? Math.min(Math.max(speed + (dir !== 0 ? 1 : -1) * (dt / accelTime) * maxSpeed, 0), maxSpeed) : maxSpeed;
  const smooth = maxSpeed > 0 ? simpleSpline(next / maxSpeed) * maxSpeed : 0;
  return { speed: next, forwardMove: Math.max(-1, Math.min(1, dir)) * smooth };
}

/** CTFSniperRifle's constants: the charge a second zoomed and its loss a second when not, the least and most a shot does, the zoom's time. */
export const SNIPER = { chargePerSec: 50, unchargePerSec: 75, damageMin: 50, damageMax: 150, zoomTime: 0.3, noCritAfterZoom: 0.2, unzoomDelay: 0.5, rezoomDelay: 0.9, zoomFov: 20 } as const;

/**
 * A sniper rifle's zoom and charge (CTFSniperRifle, seconds on one clock): zoomed (TF_COND_ZOOMED and TF_COND_AIMING), the damage charged,
 * when the zoom key and the shot are taken next (m_flNextSecondaryAttack, m_flNextPrimaryAttack), the unzoom and rezoom after a shot, and
 * when it last zoomed in (the player's FOV time, which a headshot's crit waits on).
 */
export interface SniperState { zoomed: boolean; charge: number; nextSecondary: number; nextPrimary: number; unzoomAt: number; rezoomAt: number; rezoomAfterShot: boolean; zoomedAt: number }
export const newSniper = (): SniperState => ({ zoomed: false, charge: 0, nextSecondary: 0, nextPrimary: 0, unzoomAt: -1, rezoomAt: -1, rezoomAfterShot: false, zoomedAt: -Infinity });

function sniperZoomIn(s: SniperState, t: number) { s.zoomed = true; s.zoomedAt = t; }
/** ZoomOut: the aim, the timers, the rezoom and the charge go. */
function sniperZoomOut(s: SniperState) { s.zoomed = false; s.unzoomAt = -1; s.rezoomAt = -1; s.rezoomAfterShot = false; s.charge = 0; }

/**
 * CTFSniperRifle::ItemPostFrame for a step at time `t`: HandleZooms (the unzoom and rezoom after a shot; the zoom key held toggles the zoom
 * each time it is taken, not in the air), then the charge (jumping unzooms and loses it; zoomed, once the zoom key's wait is over and not
 * between a shot and its unzoom, it builds; else it drains). `taunting`: HandleZooms takes the zoom down and holds the timers.
 */
export function sniperStep(s: SniperState, t: number, dt: number, zoomHeld: boolean, jumping: boolean, taunting = false) {
  if (taunting) { if (s.zoomed) sniperZoomOut(s); s.unzoomAt = s.rezoomAt = -1; s.rezoomAfterShot = false; }
  if (s.unzoomAt > 0 && t > s.unzoomAt) {
    const again = s.rezoomAfterShot;
    sniperZoomOut(s);
    // (ZoomOutIn: cl_autorezoom, on by default, zooms back in)
    if (again) s.rezoomAt = t + SNIPER.rezoomDelay;
  }
  if (s.rezoomAt > 0 && t > s.rezoomAt) { sniperZoomIn(s, t); s.rezoomAt = -1; }
  if (zoomHeld && s.nextSecondary <= t) {
    if (s.rezoomAt > 0 || s.unzoomAt > 0) {
      // (rezooming: cancelled, and not sooner than it would have been)
      s.nextSecondary = s.rezoomAt + SNIPER.zoomTime;
      s.rezoomAt = -1;
    } else if (!(jumping && !s.zoomed)) {
      if (s.zoomed) sniperZoomOut(s); else sniperZoomIn(s, t);
      s.nextPrimary = Math.max(s.nextPrimary, t + 0.1);
      s.nextSecondary = t + SNIPER.zoomTime;
    }
  }
  if (jumping) {
    if (s.zoomed) sniperZoomOut(s);
    s.charge = 0; s.rezoomAfterShot = false; s.rezoomAt = -1;
  } else if (s.nextSecondary <= t) {
    if (s.zoomed && !s.rezoomAfterShot) s.charge = Math.min(s.charge + dt * SNIPER.chargePerSec, SNIPER.damageMax);
    else s.charge = Math.max(0, s.charge - dt * SNIPER.unchargePerSec);
  }
}

/**
 * The shot (CTFSniperRifle::Fire, GetProjectileDamage, CanFireCriticalShot): its damage (the charge, at least 50), whether a headshot crits
 * (zoomed in for 0.2 s at least), then zoomed it unzooms in half a second and comes back in after (more ammo), or, not zoomed, the zoom key
 * waits for the shot's animation (`shotSeconds`).
 */
export function sniperFire(s: SniperState, t: number, shotSeconds: number, ammoLeft = true): { damage: number; headshots: boolean } {
  const out = { damage: Math.max(s.charge, SNIPER.damageMin), headshots: s.zoomed && t - s.zoomedAt >= SNIPER.noCritAfterZoom };
  if (s.zoomed) { s.unzoomAt = t + SNIPER.unzoomDelay; s.rezoomAfterShot = ammoLeft; }
  else s.nextSecondary = t + shotSeconds;
  return out;
}

/**
 * What a character of another game holds, from the activity of the sequence it stands in (ACT_IDLE_INJURED_RIFLE: the rifle, injured;
 * ACT_HL2MP_IDLE_SMG1: Garry's Mod's SMG; ACT_IDLE: nothing): the weapon token its movement activities end in, and the mood (a Left 4 Dead
 * survivor's CALM_ or INJURED_) they may carry before it.
 */
export function foreignStance(activity: string | undefined): { hl2mp: boolean; mood: string; weapon: string } {
  const act = (activity ?? "").toUpperCase();
  const hl2mp = act.startsWith("ACT_HL2MP_");
  let rest = act.replace(/^ACT_HL2MP_(IDLE_CROUCH|IDLE|WALK_CROUCH|WALK|RUN|JUMP)/, "").replace(/^ACT_(CROUCHIDLE|IDLE|RUN_CROUCH|WALK_CROUCH|RUN|WALK|JUMP)/, "");
  rest = rest.replace(/^_/, "");
  let mood = "";
  const m = /^(CALM|INJURED)_/.exec(rest);
  if (m) { mood = m[1]; rest = rest.slice(m[0].length); }
  // (HL2's stances that are not a weapon: ACT_IDLE_ANGRY, ACT_IDLE_STIMULATED, ACT_IDLE_AIM_RIFLE_STIMULATED's aim)
  rest = rest.replace(/^(ANGRY|STIMULATED|AGITATED|RELAXED|AIM)_?/, "").replace(/_(STIMULATED|AGITATED|RELAXED|AIM)$/, "");
  if (/^(ANGRY|STIMULATED|AGITATED|RELAXED|SUBTLE)?$/.test(rest)) rest = "";
  return { hl2mp, mood, weapon: rest };
}

/**
 * The movement sequence of a character of another game (a Left 4 Dead survivor, a Half-Life 2 NPC, a Garry's Mod player model), which has
 * none of TF2's names: by its activities, as its game's animation state asks for them (ACT_RUN_<weapon>, ACT_RUN_CALM_<weapon>,
 * ACT_RUN_CROUCH_<weapon>, ACT_JUMP_<weapon>; Garry's Mod's ACT_HL2MP_RUN_<weapon>...), with the weapon of the stance it was standing in.
 * Half-Life 2's rifle activities stand for the SMG's and the pulse rifle's too. Null when it has nothing for the movement or to stand in.
 */
export function findForeignSequence(acts: ReadonlyMap<string, number[]>, kind: Locomotion, stance: { hl2mp: boolean; mood: string; weapon: string }): number | null {
  const first = (names: string[]) => { for (const n of names) { const s = acts.get(n); if (s?.length) return s[0]; } return null; };
  const w = stance.weapon;
  const weapons = [...new Set([w, ...(w === "SMG1" || w === "AR2" ? ["RIFLE"] : []), ...(w === "RIFLE" ? ["SMG1", "AR2"] : [])])].filter(Boolean);
  const forms = (base: string, withMood: boolean) => [
    ...(withMood && stance.mood ? weapons.map((x) => `${base}_${stance.mood}_${x}`) : []),
    ...weapons.map((x) => `${base}_${x}`),
    base,
  ];
  const mp = (base: string) => [...weapons.map((x) => `ACT_HL2MP_${base}_${x}`), `ACT_HL2MP_${base}`];
  const stand = () => first(stance.hl2mp ? [...mp("IDLE"), "ACT_IDLE"] : forms("ACT_IDLE", true));
  const any = (re: RegExp) => { for (const [k, v] of acts) if (re.test(k) && v.length) return v[0]; return null; };
  switch (kind) {
    case "stand":
    case "taunt":
      return stand();
    case "run":
      return first(stance.hl2mp ? mp("RUN") : forms("ACT_RUN", true)) ?? first(forms("ACT_WALK", false)) ?? any(/^ACT_RUN(_(?!CROUCH|AIM)[A-Z0-9_]+)?$/) ?? stand();
    case "crouch":
      return first(stance.hl2mp ? mp("IDLE_CROUCH") : [...forms("ACT_CROUCHIDLE", false), "ACT_COVER_LOW"]) ?? stand();
    case "crouch_walk":
      return first(stance.hl2mp ? mp("WALK_CROUCH") : [...forms("ACT_RUN_CROUCH", false), ...forms("ACT_WALK_CROUCH", false)])
        ?? any(/^ACT_(RUN|WALK)_CROUCH(_(?!AIM)[A-Z0-9_]+)?$/) ?? findForeignSequence(acts, "crouch", stance);
    case "jump_start":
    case "jump_float":
    case "airwalk":
      return first(stance.hl2mp ? mp("JUMP") : forms("ACT_JUMP", false)) ?? first(["ACT_GLIDE"]) ?? stand();
    case "swim":
      return first(["ACT_SWIM", ...(stance.hl2mp ? mp("SWIM") : [])]) ?? stand();
  }
  return null;
}
