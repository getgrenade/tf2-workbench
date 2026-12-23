/**
 * What a player moves against in a map, and how it moves, as the game does it: box traces against the world's brushes (CM_ClipBoxToBrush:
 * the player's hull swept against each brush's planes, bevels and all) and against the solid displacements' and static props' triangles
 * (each made a thin brush of its own), and the walking of CGameMovement (TryPlayerMove's sliding along what it meets, StepMove's steps
 * up to 18 units, StayOnGround, CategorizePosition). Everything in map units and axes (z up).
 */

import { GRAPPLE, grappleVelocity, type GrappleTargetPlace } from "./grapple";

export type Vec3 = [number, number, number];

export interface Trace {
  fraction: number;
  end: Vec3;
  normal: Vec3;
  startSolid: boolean;
  allSolid: boolean;
  /** It stopped on a brush with a sky face (SURF_SKY / SURF_SKY2D): what a hook aimed at goes into (see grapple.ts). */
  sky?: boolean;
}

/** CONTENTS_SLIME, CONTENTS_WATER (bspflags.h): what a player swims in. */
export const CONTENTS_SLIME = 0x10;
export const CONTENTS_WATER = 0x20;
/** WL_NotInWater, WL_Feet, WL_Waist, WL_Eyes. */
export const WL_FEET = 1, WL_WAIST = 2, WL_EYES = 3;

/** DIST_EPSILON: how far a trace stops short of a plane. */
const EPS = 0.03125;
/** The broadphase's cells (map units). */
const CELL = 256;

export class WorldCollision {
  /** Every plane: normal and distance (the map's, then the triangles'). */
  private planes: Float32Array;
  /** Each brush's planes: start and count in `brushPlanes`. */
  private brushStart: Uint32Array;
  private brushCount: Uint32Array;
  private brushPlanes: Uint32Array;
  /** Each brush's bounds (min xyz, max xyz). */
  private bounds: Float32Array;
  private grid = new Map<string, number[]>();
  /** Brushes too big for the cells, tested by every trace. */
  private big: number[] = [];
  private stamp: Uint32Array;
  private stampId = 0;
  /** The brushes with a sky face (the blob's optional section after its triangles). */
  private skyBrush = new Uint8Array(0);

  /** From the blob of `map_collision` (see MapLight::player_collision). */
  constructor(buffer: ArrayBuffer) {
    const dv = new DataView(buffer);
    const u = (i: number) => dv.getUint32(i, true), f = (i: number) => dv.getFloat32(i, true);
    const [nPlanes, nBrushes, nSides, nTris] = [u(0), u(4), u(8), u(12)];
    const planeList: number[] = Array.from(fileplanes(dv, 16, nPlanes));
    let at = 16 + nPlanes * 16;
    const brushFirst: number[] = [], brushN: number[] = [];
    for (let i = 0; i < nBrushes; i++, at += 8) { brushFirst.push(u(at)); brushN.push(u(at + 4)); }
    const sides = new Uint32Array(nSides);
    for (let i = 0; i < nSides; i++, at += 4) sides[i] = u(at);
    const list: number[] = [];
    const starts: number[] = [], counts: number[] = [];
    for (let b = 0; b < nBrushes; b++) {
      starts.push(list.length);
      for (let s = brushFirst[b]; s < brushFirst[b] + brushN[b]; s++) if (s < nSides) list.push(sides[s]);
      counts.push(list.length - starts[starts.length - 1]);
    }
    const put = (n: Vec3, d: number) => { list.push(planeList.length / 4); planeList.push(n[0], n[1], n[2], d); };
    // the triangles each become a thin brush (a slab a unit thick under the face) with every plane that can part it from a box: its two
    // faces, its edges' sides, the six of its bounds, and the bevels of each of its edges with each axis (as the game's box tests have)
    const AXES: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    // (after the triangles, when there: the sky brushes, a count and their numbers)
    const triEnd = at + nTris * 36;
    const skyList: number[] = [];
    if (triEnd + 4 <= dv.byteLength) { const nSky = u(triEnd); for (let i = 0; i < nSky && triEnd + 8 + i * 4 <= dv.byteLength; i++) skyList.push(u(triEnd + 4 + i * 4)); }
    for (let t = 0; t < nTris; t++, at += 36) {
      const a: Vec3 = [f(at), f(at + 4), f(at + 8)], b: Vec3 = [f(at + 12), f(at + 16), f(at + 20)], c: Vec3 = [f(at + 24), f(at + 28), f(at + 32)];
      const n = norm(cross(sub(b, a), sub(c, a)));
      if (!n) continue;
      const corners: Vec3[] = [a, b, c, sub(a, n), sub(b, n), sub(c, n)];
      const support = (m: Vec3) => { let best = -Infinity; for (const p of corners) { const d = m[0] * p[0] + m[1] * p[1] + m[2] * p[2]; if (d > best) best = d; } return best; };
      starts.push(list.length);
      put(n, dot(n, a));
      put([-n[0], -n[1], -n[2]], support([-n[0], -n[1], -n[2]]));
      for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
        const e = norm(cross(sub(q, p), n));
        if (e) { put(e, support(e)); put([-e[0], -e[1], -e[2]], support([-e[0], -e[1], -e[2]])); }
      }
      for (const ax of AXES) { put(ax, support(ax)); put([-ax[0], -ax[1], -ax[2]], support([-ax[0], -ax[1], -ax[2]])); }
      for (const edge of [sub(b, a), sub(c, b), sub(a, c)]) {
        for (const ax of AXES) {
          const m = norm(cross(edge, ax));
          if (!m) continue;
          put(m, support(m));
          put([-m[0], -m[1], -m[2]], support([-m[0], -m[1], -m[2]]));
        }
      }
      counts.push(list.length - starts[starts.length - 1]);
    }
    const planes = Float32Array.from(planeList);
    this.planes = planes;
    this.brushStart = Uint32Array.from(starts);
    this.brushCount = Uint32Array.from(counts);
    this.brushPlanes = Uint32Array.from(list);
    const n = starts.length;
    this.skyBrush = new Uint8Array(n);
    for (const b of skyList) if (b < n) this.skyBrush[b] = 1;
    this.bounds = new Float32Array(n * 6);
    this.stamp = new Uint32Array(n);
    for (let b = 0; b < n; b++) {
      // the bounds from the brush's axial planes (every compiled brush has its six)
      const lo = [-Infinity, -Infinity, -Infinity], hi = [Infinity, Infinity, Infinity];
      for (let i = this.brushStart[b]; i < this.brushStart[b] + this.brushCount[b]; i++) {
        const k = this.brushPlanes[i] * 4;
        for (let ax = 0; ax < 3; ax++) {
          if (planes[k + ax] === 1) hi[ax] = Math.min(hi[ax], planes[k + 3]);
          else if (planes[k + ax] === -1) lo[ax] = Math.max(lo[ax], -planes[k + 3]);
        }
      }
      for (let ax = 0; ax < 3; ax++) { this.bounds[b * 6 + ax] = lo[ax]; this.bounds[b * 6 + 3 + ax] = hi[ax]; }
      if (![...lo, ...hi].every(Number.isFinite)) { this.big.push(b); continue; }
      const c0 = lo.map((x) => Math.floor(x / CELL)), c1 = hi.map((x) => Math.floor(x / CELL));
      if ((c1[0] - c0[0] + 1) * (c1[1] - c0[1] + 1) * (c1[2] - c0[2] + 1) > 512) { this.big.push(b); continue; }
      for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++) {
        const key = `${x},${y},${z}`;
        const cell = this.grid.get(key);
        if (cell) cell.push(b); else this.grid.set(key, [b]);
      }
    }
  }

  /**
   * The world's water and slime (see MapLight::water_brushes): each brush's planes (normal, distance: a point inside is behind them all) and
   * bounds. Set from the map once it is read.
   */
  private waterBrushes: { planes: Float32Array; lo: Vec3; hi: Vec3; slime: boolean }[] = [];
  setWater(list: readonly { planes: number[][]; slime: boolean }[]) {
    this.waterBrushes = list.map((w) => {
      const lo: Vec3 = [-Infinity, -Infinity, -Infinity], hi: Vec3 = [Infinity, Infinity, Infinity];
      for (const [x, y, z, d] of w.planes) {
        const n = [x, y, z];
        for (let ax = 0; ax < 3; ax++) {
          if (n[ax] === 1 && n[(ax + 1) % 3] === 0 && n[(ax + 2) % 3] === 0) hi[ax] = Math.min(hi[ax], d);
          else if (n[ax] === -1 && n[(ax + 1) % 3] === 0 && n[(ax + 2) % 3] === 0) lo[ax] = Math.max(lo[ax], -d);
        }
      }
      return { planes: Float32Array.from(w.planes.flat()), lo, hi, slime: w.slime };
    });
  }
  /** Whether the map has any water. */
  get hasWater(): boolean { return this.waterBrushes.length > 0; }

  /** What a point is in, of the water (GetPointContents & MASK_WATER): CONTENTS_WATER, CONTENTS_SLIME, or 0. */
  pointContents(p: Vec3): number {
    for (const w of this.waterBrushes) {
      if (p[0] < w.lo[0] || p[1] < w.lo[1] || p[2] < w.lo[2] || p[0] > w.hi[0] || p[1] > w.hi[1] || p[2] > w.hi[2]) continue;
      let inside = true;
      for (let i = 0; i < w.planes.length; i += 4) {
        if (w.planes[i] * p[0] + w.planes[i + 1] * p[1] + w.planes[i + 2] * p[2] - w.planes[i + 3] > 0) { inside = false; break; }
      }
      if (inside) return w.slime ? CONTENTS_SLIME : CONTENTS_WATER;
    }
    return 0;
  }

  /**
   * The world's parts that move (a map's doors): each its own collision, where it is now (`offset`, map units). A trace meets them too,
   * where they are when it is made (the engine traces the door entities with the world: SV_ClipMoveToEntity).
   */
  movers: { collision: WorldCollision; offset: () => Vec3 }[] = [];

  /** A collision of triangles only (a door's faces, as the player collision's triangles are). */
  static fromTriangles(tris: Float32Array): WorldCollision {
    const n = Math.floor(tris.length / 9);
    const buf = new ArrayBuffer(16 + n * 36);
    const dv = new DataView(buf);
    dv.setUint32(12, n, true);
    for (let i = 0; i < n * 9; i++) dv.setFloat32(16 + i * 4, tris[i], true);
    return new WorldCollision(buf);
  }

  /** Sweeps a box (`mins`, `maxs` about the point) from `start` to `end`: where it stops, and on what (CM_BoxTrace), the movers too. */
  trace(start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3): Trace {
    const tr = this.traceOwn(start, end, mins, maxs);
    for (const m of this.movers) {
      const o = m.offset();
      const t = m.collision.traceOwn([start[0] - o[0], start[1] - o[1], start[2] - o[2]], [end[0] - o[0], end[1] - o[1], end[2] - o[2]], mins, maxs);
      tr.startSolid ||= t.startSolid;
      tr.allSolid ||= t.allSolid;
      if (t.fraction < tr.fraction) { tr.fraction = t.fraction; tr.normal = t.normal; tr.sky = t.sky; }
    }
    if (this.movers.length) for (let k = 0; k < 3; k++) tr.end[k] = start[k] + (end[k] - start[k]) * tr.fraction;
    return tr;
  }

  private traceOwn(start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3): Trace {
    const tr: Trace = { fraction: 1, end: [...end], normal: [0, 0, 0], startSolid: false, allSolid: false };
    const id = ++this.stampId;
    const lo = [0, 1, 2].map((k) => Math.min(start[k], end[k]) + mins[k] - 1), hi = [0, 1, 2].map((k) => Math.max(start[k], end[k]) + maxs[k] + 1);
    const test = (b: number) => {
      if (this.stamp[b] === id) return;
      this.stamp[b] = id;
      const bo = this.bounds, k = b * 6;
      if (bo[k] > hi[0] || bo[k + 3] < lo[0] || bo[k + 1] > hi[1] || bo[k + 4] < lo[1] || bo[k + 2] > hi[2] || bo[k + 5] < lo[2]) return;
      this.clip(b, start, end, mins, maxs, tr);
    };
    for (const b of this.big) test(b);
    const c0 = lo.map((x) => Math.floor(x / CELL)), c1 = hi.map((x) => Math.floor(x / CELL));
    if ((c1[0] - c0[0] + 1) * (c1[1] - c0[1] + 1) * (c1[2] - c0[2] + 1) <= 4096) {
      for (let x = c0[0]; x <= c1[0]; x++) for (let y = c0[1]; y <= c1[1]; y++) for (let z = c0[2]; z <= c1[2]; z++) {
        for (const b of this.grid.get(`${x},${y},${z}`) ?? []) test(b);
      }
    } else {
      for (let b = 0; b < this.brushStart.length; b++) test(b);
    }
    if (tr.allSolid) tr.fraction = 0;
    for (let k = 0; k < 3; k++) tr.end[k] = start[k] + (end[k] - start[k]) * tr.fraction;
    return tr;
  }

  /** CM_ClipBoxToBrush: the box's sweep against one brush. */
  private clip(b: number, start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3, tr: Trace) {
    let enter = -1, leave = 1, getOut = false, startOut = false, clipPlane = -1;
    const p = this.planes;
    for (let i = this.brushStart[b]; i < this.brushStart[b] + this.brushCount[b]; i++) {
      const k = this.brushPlanes[i] * 4;
      const nx = p[k], ny = p[k + 1], nz = p[k + 2];
      // (the plane pushed out by the box: its corner nearest the plane's back)
      const d = p[k + 3] - (nx * (nx < 0 ? maxs[0] : mins[0]) + ny * (ny < 0 ? maxs[1] : mins[1]) + nz * (nz < 0 ? maxs[2] : mins[2]));
      const d1 = nx * start[0] + ny * start[1] + nz * start[2] - d;
      const d2 = nx * end[0] + ny * end[1] + nz * end[2] - d;
      if (d2 > 0) getOut = true;
      if (d1 > 0) startOut = true;
      // in front of this plane all the way: it misses the brush
      if (d1 > 0 && (d2 >= EPS || d2 >= d1)) return;
      if (d1 <= 0 && d2 <= 0) continue;
      if (d1 > d2) {
        const f = Math.max(0, (d1 - EPS) / (d1 - d2));
        if (f > enter) { enter = f; clipPlane = k; }
      } else {
        const f = Math.min(1, (d1 + EPS) / (d1 - d2));
        if (f < leave) leave = f;
      }
    }
    if (!startOut) {
      tr.startSolid = true;
      if (!getOut) { tr.allSolid = true; tr.fraction = 0; }
      return;
    }
    if (enter < leave && enter > -1 && enter < tr.fraction && clipPlane >= 0) {
      tr.fraction = Math.max(0, enter);
      tr.normal = [p[clipPlane], p[clipPlane + 1], p[clipPlane + 2]];
      tr.sky = this.skyBrush[b] === 1;
    }
  }
}

function* fileplanes(dv: DataView, at: number, n: number) {
  for (let i = 0; i < n * 4; i++) yield dv.getFloat32(at + i * 4, true);
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function norm(v: Vec3): Vec3 | null {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null;
}

// --- CGameMovement, at TF2's settings ---------------------------------------------------------------------------------------------

/** The player's hull (VEC_HULL_MIN / MAX, and ducked VEC_DUCK_HULL_MAX). */
export const HULL_MIN: Vec3 = [-24, -24, 0];
export const HULL_MAX: Vec3 = [24, 24, 82];
export const DUCK_HULL_MAX: Vec3 = [24, 24, 62];
/** The server's tick (TF2 runs at 66.67 a second): the movement is simulated in steps of this, as the game's is. */
export const TICK = 0.015;
// ---- The movement: a port of CTFGameMovement (src/game/shared/tf/tf_gamemovement.cpp) over CGameMovement (gamemovement.cpp), Source
// SDK 2013, for a player walking (MOVETYPE_WALK, out of water) at TF2's settings. Names follow the game's.

/** sv_stepsize, sv_gravity, sv_friction, sv_stopspeed, sv_accelerate, sv_airaccelerate, sv_maxvelocity; GetAirSpeedCap. */
const STEP_SIZE = 18;
const GRAVITY = 800;
const FRICTION = 4;
const STOP_SPEED = 100;
const ACCELERATE = 10;
const AIR_ACCELERATE = 10;
const MAX_VELOCITY = 3500;
const AIR_SPEED_CAP = 30;
/** cl_forwardspeed / cl_sidespeed: what a key asks for (cut to the class's speed by CheckParameters). */
const KEY_SPEED = 450;
/** TF_MAX_SPEED: the most mv->m_flMaxSpeed is (400 * 1.3). */
const TF_MAX_SPEED = 400 * 1.3;
/** tf_clamp_back_speed, tf_clamp_back_speed_min. */
const BACK_SPEED = 0.9;
const BACK_SPEED_MIN = 100;
/** CTFGameMovement::CheckJumpButton: 289 (2 * gravity * jump height); AirDash: 268.33. */
const JUMP_SPEED = 289;
const AIR_DASH_SPEED = 268.3281572999747;
/** BUNNYJUMP_MAX_SPEED_FACTOR. */
const BUNNYJUMP_MAX_SPEED_FACTOR = 1.2;
/** GAMEMOVEMENT_DUCK_TIME (ms), TIME_TO_DUCK / TIME_TO_UNDUCK (s) for TF, TF_TIME_TO_DUCK, TF_AIRDUCKED_COUNT. */
const DUCK_TIME = 1000;
const TIME_TO_DUCK = 0.2;
const TIME_TO_UNDUCK = 0.2;
const TF_TIME_TO_DUCK = 0.3;
const TF_AIRDUCKED_COUNT = 2;
/** COORD_RESOLUTION. */
const COORD_RESOLUTION = 1 / 32;
/** How far the hull grows standing (VEC_HULL - VEC_DUCK_HULL). */
const DUCK_DELTA = HULL_MAX[2] - DUCK_HULL_MAX[2];

/** A player moving through a map: where his feet are, how fast he goes (map units and axes), on the ground or not, ducked or not. */
export interface WorldPlayer {
  pos: Vec3;
  vel: Vec3;
  /** GetGroundEntity() != NULL. */
  onGround: boolean;
  /** FL_DUCKING: the ducked hull. */
  ducked: boolean;
  /** m_Local.m_bDucking (going down or up), m_bDucked, m_flDucktime (ms). */
  ducking: boolean;
  duckedLocal: boolean;
  duckTime: number;
  /** How far the view is down toward the ducked eyes (SetDuckedEyeOffset's fraction, 0..1). */
  duckFraction: number;
  /** The buttons held last tick (m_nOldButtons: IN_JUMP, IN_DUCK). */
  oldJump: boolean;
  oldDuck: boolean;
  /** The Scout's air dashes (m_Shared.GetAirDash), the ducks in the air (AirDuckedCount), and when a duck may start again (GetDuckTimer). */
  airJumps: number;
  airDucked: number;
  duckTimer: number;
  /** m_surfaceFriction, and the clock (gpGlobals->curtime). */
  surfaceFriction: number;
  time: number;
  /** GetWaterLevel (0 out, 1 feet, 2 waist, 3 eyes) and GetWaterType (CONTENTS_WATER / CONTENTS_SLIME / 0), m_flWaterJumpTime (ms),
   * m_vecWaterJumpVel, m_flSwimSoundTime (ms). */
  waterLevel: number;
  waterType: number;
  waterJumpTime: number;
  waterJumpVel: Vec3;
  swimSoundTime: number;
  /** What the tick did to be heard (cleared by the caller): the swim stroke (PlaySwimSound, "Player.Swim"). */
  events: ("swim")[];
}

export interface WorldInput {
  /** W / S (+1 / -1) and D / A. */
  forward: number;
  right: number;
  /** IN_DUCK and IN_JUMP held this tick. */
  crouch: boolean;
  jump: boolean;
  /** Where the view faces and its right, flat (unit vectors in the map's axes). */
  forwardDir: Vec3;
  rightDir: Vec3;
  /** The class's speed (m_flMaxspeed: slowed when aiming). */
  maxSpeed: number;
  /** Air dashes the class has (tf_scout_air_dash_count: 1 for the Scout). */
  airJumps: number;
  /** A moving taunt's forward move (units: CTFGameMovement::TauntMove's m_flForwardMove), in place of the keys'; no side move. */
  forwardMove?: number;
  /** Where the view faces, pitch and all (AngleVectors of the view angles: what swimming goes along), and its right. Flat when left out. */
  viewForward?: Vec3;
  viewRight?: Vec3;
  /** The eyes' height over the feet (GetViewOffset().z). */
  eyeHeight?: number;
  /**
   * The Grappling Hook's target this tick (GetGrapplingHookTarget, see grapple.ts), and the pull's speed: CTFGameMovement::GrapplingHookMove
   * takes the player off the ground and sets his velocity toward it; null or left out: not hooked.
   */
  hook?: (GrappleTargetPlace & { maxSpeed: number }) | null;
  /** The Heavy (no jump off a hook). */
  heavy?: boolean;
}

export const newWorldPlayer = (pos: Vec3): WorldPlayer => ({
  pos: [...pos], vel: [0, 0, 0], onGround: false, ducked: false, ducking: false, duckedLocal: false, duckTime: 0, duckFraction: 0,
  oldJump: false, oldDuck: false, airJumps: 0, airDucked: 0, duckTimer: 0, surfaceFriction: 1, time: 0,
  waterLevel: 0, waterType: 0, waterJumpTime: 0, waterJumpVel: [0, 0, 0], swimSoundTime: 0, events: [],
});

const hullMax = (p: WorldPlayer) => (p.ducked ? DUCK_HULL_MAX : HULL_MAX);

/** One tick's movement state: the player and the command (CMoveData). */
interface Move {
  w: WorldCollision;
  p: WorldPlayer;
  dt: number;
  forwardMove: number;
  sideMove: number;
  maxSpeed: number;
  forward: Vec3;
  right: Vec3;
  jump: boolean;
  duck: boolean;
  airDashes: number;
  clientMaxSpeed: number;
  speedCropped: boolean;
  viewForward: Vec3;
  viewRight: Vec3;
  eyeHeight: number;
  /** Hooked this tick (GetGrapplingHookTarget() != NULL), and the Heavy. */
  hooked: boolean;
  heavy: boolean;
}

const trace = (m: Move, from: Vec3, to: Vec3, maxs = hullMax(m.p), mins: Vec3 = HULL_MIN) => m.w.trace(from, to, mins, maxs);

/** CGameMovement::ClipVelocity (no redirect). */
function clipVelocity(v: Vec3, n: Vec3, overbounce: number): Vec3 {
  const backoff = dot(v, n) * overbounce;
  const out: Vec3 = [v[0] - n[0] * backoff, v[1] - n[1] * backoff, v[2] - n[2] * backoff];
  const adjust = dot(out, n);
  if (adjust < 0) { out[0] -= n[0] * adjust; out[1] -= n[1] * adjust; out[2] -= n[2] * adjust; }
  return out;
}

/** CGameMovement::CheckVelocity. */
function checkVelocity(m: Move) {
  for (let i = 0; i < 3; i++) {
    if (Number.isNaN(m.p.vel[i])) m.p.vel[i] = 0;
    m.p.vel[i] = Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, m.p.vel[i]));
  }
}

/** CGameMovement::TryPlayerMove: along the velocity for the tick, sliding along what is met (four bumps at most). */
function tryPlayerMove(m: Move, firstDest?: Vec3, firstTrace?: Trace): number {
  const p = m.p;
  let original: Vec3 = [...p.vel];
  const primal: Vec3 = [...p.vel];
  const planes: Vec3[] = [];
  let timeLeft = m.dt, allFraction = 0, blocked = 0;
  for (let bump = 0; bump < 4; bump++) {
    if (Math.hypot(p.vel[0], p.vel[1], p.vel[2]) === 0) break;
    const end: Vec3 = [p.pos[0] + p.vel[0] * timeLeft, p.pos[1] + p.vel[1] * timeLeft, p.pos[2] + p.vel[2] * timeLeft];
    const pm = firstDest && firstTrace && end[0] === firstDest[0] && end[1] === firstDest[1] && end[2] === firstDest[2] ? firstTrace : trace(m, p.pos, end);
    allFraction += pm.fraction;
    if (pm.allSolid) { p.vel = [0, 0, 0]; return 4; }
    if (pm.fraction > 0) {
      if (pm.fraction === 1) {
        // (a swept box can end inside a triangle: tested again unswept)
        const stuck = trace(m, pm.end, pm.end);
        if (stuck.startSolid || stuck.fraction !== 1) { p.vel = [0, 0, 0]; break; }
      }
      p.pos = [...pm.end];
      original = [...p.vel];
      planes.length = 0;
    }
    if (pm.fraction === 1) break;
    if (pm.normal[2] > 0.7) blocked |= 1;
    if (!pm.normal[2]) blocked |= 2;
    timeLeft -= timeLeft * pm.fraction;
    if (planes.length >= 5) { p.vel = [0, 0, 0]; break; }
    planes.push([...pm.normal]);
    if (planes.length === 1 && !p.onGround) {
      // (sv_bounce 0: an overbounce of 1 on walls as on floors)
      original = clipVelocity(original, planes[0], 1);
      p.vel = [...original];
    } else {
      let i = 0;
      for (; i < planes.length; i++) {
        p.vel = clipVelocity(original, planes[i], 1);
        let j = 0;
        for (; j < planes.length; j++) if (j !== i && dot(p.vel, planes[j]) < 0) break;
        if (j === planes.length) break;
      }
      if (i === planes.length) {
        if (planes.length !== 2) { p.vel = [0, 0, 0]; break; }
        const dir = norm(cross(planes[0], planes[1])) ?? [0, 0, 0];
        const d = dot(dir, p.vel);
        p.vel = [dir[0] * d, dir[1] * d, dir[2] * d];
      }
      if (dot(p.vel, primal) <= 0) { p.vel = [0, 0, 0]; break; }
    }
  }
  if (allFraction === 0) p.vel = [0, 0, 0];
  return blocked;
}

/** CGameMovement::SetGroundEntity with CTFGameMovement's (on the ground: no more air dashes or air ducks). */
function setGroundEntity(m: Move, ground: boolean) {
  m.p.onGround = ground;
  if (ground) {
    m.p.vel[2] = 0;
    m.p.airJumps = 0;
    m.p.airDucked = 0;
  }
}

/** TracePlayerBBoxForGround: four quarter boxes, for a floor one of them can stand on. */
function traceForGround(m: Move, start: Vec3, end: Vec3): Trace | null {
  const mx = hullMax(m.p), mn = HULL_MIN;
  const boxes: [Vec3, Vec3][] = [
    [mn, [Math.min(0, mx[0]), Math.min(0, mx[1]), mx[2]]],
    [[Math.max(0, mn[0]), Math.max(0, mn[1]), mn[2]], mx],
    [[mn[0], Math.max(0, mn[1]), mn[2]], [Math.min(0, mx[0]), mx[1], mx[2]]],
    [[Math.max(0, mn[0]), mn[1], mn[2]], [mx[0], Math.min(0, mx[1]), mx[2]]],
  ];
  for (const [lo, hi] of boxes) {
    const tr = m.w.trace(start, end, lo, hi);
    if (tr.fraction < 1 && tr.normal[2] >= 0.7) return tr;
  }
  return null;
}

/** CTFGameMovement::CategorizePosition: on the ground or not (and, walking on it, kept on it down steps and slopes). */
function categorizePosition(m: Move) {
  const p = m.p;
  p.surfaceFriction = 1;
  checkWater(m);
  if (p.vel[2] > 250) { setGroundEntity(m, false); return; }
  const start: Vec3 = [...p.pos];
  const end: Vec3 = [p.pos[0], p.pos[1], p.pos[2] - 2];
  // (walking and still on the ground: down by a step, so it does not bounce down slopes)
  const moveToEnd = p.onGround;
  if (moveToEnd) end[2] -= STEP_SIZE;
  let tr = trace(m, start, end);
  let inAir = false;
  if (tr.normal[2] < 0.7) {
    const quarter = traceForGround(m, start, end);
    if (!quarter) {
      inAir = true;
      if (p.vel[2] > 0) p.surfaceFriction = 0.25;
    } else tr = { ...quarter, fraction: tr.fraction, end: tr.end };
  } else if (moveToEnd && !tr.startSolid && tr.fraction > 0 && tr.fraction < 1) {
    if (Math.abs(p.pos[2] - tr.end[2]) > 0.5 * COORD_RESOLUTION) p.pos = [p.pos[0], p.pos[1], tr.end[2]];
  }
  setGroundEntity(m, !inAir);
}

/** CGameMovement::StartGravity / FinishGravity: half the tick's gravity before the move and half after. */
function startGravity(m: Move) { m.p.vel[2] -= GRAVITY * 0.5 * m.dt; checkVelocity(m); }
function finishGravity(m: Move) { m.p.vel[2] -= GRAVITY * m.dt * 0.5; checkVelocity(m); }

/** CGameMovement::Friction. */
function friction(m: Move) {
  const p = m.p;
  const speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
  if (speed < 0.1) return;
  let drop = 0;
  if (p.onGround) {
    const control = speed < STOP_SPEED ? STOP_SPEED : speed;
    drop += control * FRICTION * p.surfaceFriction * m.dt;
  }
  let newSpeed = Math.max(0, speed - drop);
  if (newSpeed !== speed) {
    newSpeed /= speed;
    p.vel = [p.vel[0] * newSpeed, p.vel[1] * newSpeed, p.vel[2] * newSpeed];
  }
}

/** CGameMovement::Accelerate / AirAccelerate. */
function accelerate(m: Move, wishDir: Vec3, wishSpeed: number, accel: number) {
  const add = wishSpeed - dot(m.p.vel, wishDir);
  if (add <= 0) return;
  const step = Math.min(accel * m.dt * wishSpeed * m.p.surfaceFriction, add);
  for (let i = 0; i < 3; i++) m.p.vel[i] += step * wishDir[i];
}
function airAccelerate(m: Move, wishDir: Vec3, wishSpeed: number, accel: number) {
  const add = Math.min(wishSpeed, AIR_SPEED_CAP) - dot(m.p.vel, wishDir);
  if (add <= 0) return;
  const step = Math.min(accel * wishSpeed * m.dt * m.p.surfaceFriction, add);
  for (let i = 0; i < 3; i++) m.p.vel[i] += step * wishDir[i];
}

/** The wish of the keys along the view, flat: its direction and speed. */
function wish(m: Move): [Vec3, number] {
  const v: Vec3 = [m.forward[0] * m.forwardMove + m.right[0] * m.sideMove, m.forward[1] * m.forwardMove + m.right[1] * m.sideMove, 0];
  const speed = Math.hypot(v[0], v[1]);
  return [speed > 0 ? [v[0] / speed, v[1] / speed, 0] : [0, 0, 0], speed];
}

/** CTFGameMovement::StepMove: the "high road" (up a step, over, down again), and the "low road" when that one does not stand or go. */
function stepMove(m: Move, dest: Vec3, first: Trace) {
  const p = m.p;
  const pos: Vec3 = [...p.pos], vel: Vec3 = [...p.vel];
  let lowRoad = false, upRoad = true;
  const up = trace(m, p.pos, [p.pos[0], p.pos[1], p.pos[2] + STEP_SIZE + EPS]);
  if (!up.startSolid && !up.allSolid) p.pos = [...up.end];
  tryPlayerMove(m);
  const down = trace(m, p.pos, [p.pos[0], p.pos[1], p.pos[2] - STEP_SIZE - EPS]);
  if (!down.startSolid && !down.allSolid) p.pos = [...down.end];
  if ((down.fraction !== 1 && down.normal[2] < 0.7) || (p.pos[0] === pos[0] && p.pos[1] === pos[1] && p.pos[2] === pos[2])) {
    lowRoad = true;
    upRoad = false;
  }
  if (lowRoad) {
    const upPos: Vec3 = [...p.pos], upVel: Vec3 = [...p.vel];
    p.pos = [...pos];
    p.vel = [...vel];
    tryPlayerMove(m, dest, first);
    if (upRoad) {
      const downPos: Vec3 = [...p.pos], downVel: Vec3 = [...p.vel];
      const upDist = (upPos[0] - pos[0]) ** 2 + (upPos[1] - pos[1]) ** 2;
      const downDist = (downPos[0] - pos[0]) ** 2 + (downPos[1] - pos[1]) ** 2;
      if (upDist >= downDist) { p.pos = upPos; p.vel = [upVel[0], upVel[1], downVel[2]]; }
    }
  }
}

/** CTFGameMovement::WalkMove. */
function walkMove(m: Move) {
  const p = m.p;
  const [wishDir, ws] = wish(m);
  const wishSpeed = Math.max(0, Math.min(ws, m.maxSpeed));
  p.vel[2] = 0;
  let accel = ACCELERATE;
  const fric = FRICTION * p.surfaceFriction;
  // (a wish too slow to get over friction: accelerated more)
  if (wishSpeed > 0 && wishSpeed < (100 * fric) / ACCELERATE) {
    const speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
    const control = speed < STOP_SPEED ? STOP_SPEED : speed;
    accel = (control * fric) / wishSpeed + 1;
  }
  accelerate(m, wishDir, wishSpeed, accel);
  const max = m.maxSpeed;
  let speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
  if (speed > max) { p.vel[0] *= max / speed; p.vel[1] *= max / speed; }
  // backwards: at most tf_clamp_back_speed of the max
  if (BACK_SPEED < 1 && Math.hypot(p.vel[0], p.vel[1], p.vel[2]) > BACK_SPEED_MIN) {
    const back = dot(m.forward, p.vel);
    if (back < 0) {
      let bx = m.forward[0] * back, by = m.forward[1] * back, bz = m.forward[2] * back;
      const side = dot(m.right, p.vel);
      const backSpeed = Math.hypot(bx, by, bz), maxBack = max * BACK_SPEED;
      if (backSpeed > maxBack) { bx *= maxBack / backSpeed; by *= maxBack / backSpeed; bz *= maxBack / backSpeed; }
      p.vel = [bx + m.right[0] * side, by + m.right[1] * side, bz + m.right[2] * side];
      speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
      if (speed > max) { p.vel[0] *= max / speed; p.vel[1] *= max / speed; }
    }
  }
  if (Math.hypot(p.vel[0], p.vel[1], p.vel[2]) < 1) { p.vel = [0, 0, 0]; return; }
  const dest: Vec3 = [p.pos[0] + p.vel[0] * m.dt, p.pos[1] + p.vel[1] * m.dt, p.pos[2]];
  const tr = trace(m, p.pos, dest);
  if (tr.fraction === 1) { p.pos = [...tr.end]; return; }
  stepMove(m, dest, tr);
}

/** CTFGameMovement::AirMove. */
function airMove(m: Move) {
  const [wishDir, ws] = wish(m);
  const wishSpeed = ws !== 0 && ws > m.maxSpeed ? m.maxSpeed : ws;
  airAccelerate(m, wishDir, wishSpeed, AIR_ACCELERATE);
  tryPlayerMove(m);
}

/** CTFGameMovement::CheckJumpButton (and AirDash, PreventBunnyJumping). */
function checkJumpButton(m: Move) {
  const p = m.p;
  if (!checkWaterJumpButton(m)) return;
  // CTFGameMovement::CheckJumpButton: off a hook (not the Heavy), up by tf_grapplinghook_jump_up_speed, no faster than GetAirSpeedCap
  // (the hook's speed while hooked); the weapon lets go of the hook after this tick's move
  if (m.hooked && !m.heavy) {
    p.vel[2] = Math.min(p.vel[2] + GRAPPLE.jumpUpSpeed, GRAPPLE.moveSpeed);
    finishGravity(m);
    p.oldJump = true;
    return;
  }
  const onGround = p.onGround;
  if (p.ducked && !(m.airDashes > 0 && !onGround)) return;
  if ((p.ducking && p.ducked)) return;
  if (p.oldJump) return;
  if (!onGround) {
    if (p.airJumps < m.airDashes) {
      // AirDash: the wish (the keys' amounts along the view) and the dash up
      p.vel = [m.forward[0] * m.forwardMove + m.right[0] * m.sideMove, m.forward[1] * m.forwardMove + m.right[1] * m.sideMove, AIR_DASH_SPEED];
      p.airJumps++;
      p.airDucked = 0;
      return;
    }
    p.oldJump = true;
    return;
  }
  // PreventBunnyJumping
  const most = BUNNYJUMP_MAX_SPEED_FACTOR * m.clientMaxSpeed;
  const speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
  if (most > 0 && speed > most) { const k = most / speed; p.vel = [p.vel[0] * k, p.vel[1] * k, p.vel[2] * k]; }
  setGroundEntity(m, false);
  if (p.ducking || p.ducked) p.vel[2] = JUMP_SPEED;
  else p.vel[2] += JUMP_SPEED;
  finishGravity(m);
  p.oldJump = true;
}

/** CGameMovement::SetDuckedEyeOffset's fraction, and SimpleSpline. */
const simpleSpline = (v: number) => 3 * v * v - 2 * v * v * v;

/** CGameMovement::CanUnduck: the standing hull fits where it would stand. */
function canUnduck(m: Move): boolean {
  const p = m.p;
  const to: Vec3 = p.onGround ? [...p.pos] : [p.pos[0], p.pos[1], p.pos[2] - DUCK_DELTA];
  const tr = m.w.trace(p.pos, to, HULL_MIN, HULL_MAX);
  return !tr.startSolid && tr.fraction === 1;
}
function finishDuck(m: Move) {
  const p = m.p;
  if (p.ducked) return;
  p.ducked = true;
  p.duckedLocal = true;
  p.ducking = false;
  p.duckFraction = 1;
  // (in the air the feet come up: the head stays where it was)
  if (!p.onGround) p.pos = [p.pos[0], p.pos[1], p.pos[2] + DUCK_DELTA];
  // FixPlayerCrouchStuck (up)
  if (solidAt(m.w, p.pos, DUCK_HULL_MAX)) {
    const was: Vec3 = [...p.pos];
    for (let i = 0; i < 36; i++) {
      p.pos = [p.pos[0], p.pos[1], p.pos[2] + 1];
      if (!solidAt(m.w, p.pos, DUCK_HULL_MAX)) break;
    }
    if (solidAt(m.w, p.pos, DUCK_HULL_MAX)) p.pos = was;
  }
  categorizePosition(m);
}
function finishUnDuck(m: Move) {
  const p = m.p;
  if (!p.onGround) p.pos = [p.pos[0], p.pos[1], p.pos[2] - DUCK_DELTA];
  p.ducked = false;
  p.duckedLocal = false;
  p.ducking = false;
  p.duckFraction = 0;
  p.duckTime = 0;
  categorizePosition(m);
}

/** CTFGameMovement::Duck (DuckOverrides, HandleDuckingSpeedCrop, OnDuck / OnUnDuck). */
function duck(m: Move) {
  const p = m.p;
  const onGroundNow = p.onGround;
  // DuckOverrides (tf_clamp_airducks): not again too soon on the ground, not while finishing, and twice at most in the air
  let duckButton = m.duck;
  if (p.time < p.duckTimer && onGroundNow) duckButton = false;
  if (p.duckedLocal && p.ducking) duckButton = false;
  if (!onGroundNow && p.airDucked >= TF_AIRDUCKED_COUNT) duckButton = false;
  const pressed = duckButton && !p.oldDuck, released = !duckButton && p.oldDuck;
  p.oldDuck = duckButton;
  // HandleDuckingSpeedCrop
  if (!m.speedCropped && p.ducked && p.onGround) {
    m.forwardMove *= 0.33333333; m.sideMove *= 0.33333333;
    m.speedCropped = true;
  }
  const inAir = !p.onGround, inDuck = p.ducked;
  if (!(duckButton || p.ducking || inDuck)) return;
  if (duckButton) {
    // OnDuck
    if (pressed && !inDuck) { p.duckTime = DUCK_TIME; p.ducking = true; }
    if (p.ducking) {
      const seconds = Math.max(0, DUCK_TIME - p.duckTime) * 0.001;
      if (seconds > TIME_TO_DUCK || inDuck || inAir) finishDuck(m);
      else p.duckFraction = simpleSpline(seconds / TIME_TO_DUCK);
    }
    return;
  }
  // OnUnDuck
  if (released) {
    p.duckTimer = p.time + TF_TIME_TO_DUCK;
    if (inAir) p.airDucked++;
  }
  if (released) {
    if (inDuck) p.duckTime = DUCK_TIME;
    else if (p.ducking && !p.duckedLocal) {
      const elapsed = DUCK_TIME - p.duckTime;
      const frac = elapsed / (1000 * TIME_TO_DUCK);
      p.duckTime = DUCK_TIME - 1000 * TIME_TO_UNDUCK + frac * 1000 * TIME_TO_UNDUCK;
    }
  }
  if (canUnduck(m)) {
    if (p.ducking || p.duckedLocal) {
      const seconds = Math.max(0, DUCK_TIME - p.duckTime) * 0.001;
      if (seconds > TIME_TO_UNDUCK || inAir) finishUnDuck(m);
      else { p.duckFraction = simpleSpline(1 - seconds / TIME_TO_UNDUCK); p.ducking = true; }
    }
  } else if (p.duckTime !== DUCK_TIME) {
    p.duckFraction = 1;
    p.duckTime = DUCK_TIME;
    p.duckedLocal = true;
    p.ducking = false;
    p.ducked = true;
  }
}

// ---- In water: CTFGameMovement::CheckWater, CheckWaterJumpButton, WaterMove, CheckWaterJump, FullWalkMoveUnderwater; CGameMovement::WaterJump.

/** TF_WATERJUMP_FORWARD, TF_WATERJUMP_UP, WATERJUMP_HEIGHT. */
const WATERJUMP_FORWARD = 30;
const WATERJUMP_UP = 300;
const WATERJUMP_HEIGHT = 8;

/** CTFGameMovement::CheckWater: the water at the feet (1 up from them), then the eyes, else the waist (12 over the hull's middle). */
function checkWater(m: Move): boolean {
  const p = m.p;
  const maxs = hullMax(p);
  const x = p.pos[0] + (HULL_MIN[0] + maxs[0]) / 2, y = p.pos[1] + (HULL_MIN[1] + maxs[1]) / 2;
  let wl = 0, wt = 0;
  const feet = m.w.pointContents([x, y, p.pos[2] + HULL_MIN[2] + 1]);
  if (feet) {
    wt = feet;
    wl = WL_FEET;
    if (m.w.pointContents([x, y, p.pos[2] + m.eyeHeight])) wl = WL_EYES;
    else if (m.w.pointContents([x, y, p.pos[2] + (HULL_MIN[2] + maxs[2]) * 0.5 + 12])) wl = WL_WAIST;
  }
  p.waterLevel = wl;
  p.waterType = wt;
  return wl > WL_FEET;
}
const inWater = (p: WorldPlayer) => p.waterLevel > WL_FEET;

/** CTFGameMovement::CheckWaterJumpButton: in water to the waist the jump swims up (100, slime 80), a stroke heard each second. */
function checkWaterJumpButton(m: Move): boolean {
  const p = m.p;
  if (p.waterJumpTime) {
    p.waterJumpTime = Math.max(0, p.waterJumpTime - m.dt);
    return false;
  }
  if (p.waterLevel >= WL_WAIST) {
    setGroundEntity(m, false);
    if (p.waterType === CONTENTS_WATER) p.vel[2] = 100;
    else if (p.waterType === CONTENTS_SLIME) p.vel[2] = 80;
    if (p.swimSoundTime <= 0) { p.swimSoundTime = 1000; p.events.push("swim"); }
    return false;
  }
  return true;
}

/** CTFGameMovement::WaterMove: along the view, pitch and all; up with the jump under water, sinking at 60 with no keys; 0.8 of the speed. */
function waterMove(m: Move) {
  const p = m.p;
  const wishVel: Vec3 = [0, 1, 2].map((i) => m.viewForward[i] * m.forwardMove + m.viewRight[i] * m.sideMove) as Vec3;
  if (m.jump) { if (p.waterLevel === WL_EYES) wishVel[2] += m.clientMaxSpeed; }
  else if (!m.forwardMove && !m.sideMove) wishVel[2] -= 60;
  let wishSpeed = Math.hypot(wishVel[0], wishVel[1], wishVel[2]);
  if (wishSpeed > m.maxSpeed) {
    for (let i = 0; i < 3; i++) wishVel[i] *= m.maxSpeed / wishSpeed;
    wishSpeed = m.maxSpeed;
  }
  wishSpeed *= 0.8;
  // water friction
  const speed = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
  let newSpeed = 0;
  if (speed) {
    newSpeed = speed - m.dt * speed * FRICTION * p.surfaceFriction;
    if (newSpeed < 0.1) newSpeed = 0;
    for (let i = 0; i < 3; i++) p.vel[i] *= newSpeed / speed;
  }
  // water acceleration
  if (wishSpeed >= 0.1) {
    const add = wishSpeed - newSpeed;
    if (add > 0) {
      const len = Math.hypot(wishVel[0], wishVel[1], wishVel[2]) || 1;
      const accel = Math.min(ACCELERATE * wishSpeed * m.dt * p.surfaceFriction, add);
      for (let i = 0; i < 3; i++) p.vel[i] += accel * (wishVel[i] / len);
    }
  }
  // the move: as a step or a slope, pressed down from a step above, else along the way it goes
  const dest: Vec3 = [p.pos[0] + p.vel[0] * m.dt, p.pos[1] + p.vel[1] * m.dt, p.pos[2] + p.vel[2] * m.dt];
  const tr = trace(m, p.pos, dest);
  if (tr.fraction === 1) {
    const start: Vec3 = [dest[0], dest[1], dest[2] + STEP_SIZE + 1];
    const down = trace(m, start, dest);
    if (!down.startSolid && !down.allSolid) { p.pos = [...down.end]; return; }
    tryPlayerMove(m);
  } else {
    if (!p.onGround) { tryPlayerMove(m); return; }
    stepMove(m, dest, tr);
  }
}

/** CTFGameMovement::CheckWaterJump: at the waist, against a wall with open ground over it at the eyes, the player leaps out (300 up, 2 s). */
function checkWaterJump(m: Move) {
  const p = m.p;
  if (p.waterJumpTime) return;
  if (p.vel[2] < -180) return;
  const flatVel: Vec3 = [p.vel[0], p.vel[1], 0];
  const curSpeed = Math.hypot(flatVel[0], flatVel[1]);
  if (curSpeed) { flatVel[0] /= curSpeed; flatVel[1] /= curSpeed; }
  const ff: Vec3 = [m.viewForward[0] * m.forwardMove + m.viewRight[0] * m.sideMove, m.viewForward[1] * m.forwardMove + m.viewRight[1] * m.sideMove, 0];
  const fl = Math.hypot(ff[0], ff[1]);
  if (fl) { ff[0] /= fl; ff[1] /= fl; }
  if (curSpeed !== 0 && dot(flatVel, ff) < 0 && !m.jump) return;
  const maxs = hullMax(p);
  const start: Vec3 = [p.pos[0] + (HULL_MIN[0] + maxs[0]) / 2, p.pos[1] + (HULL_MIN[1] + maxs[1]) / 2, p.pos[2] + (HULL_MIN[2] + maxs[2]) / 2];
  let end: Vec3 = [start[0] + ff[0] * WATERJUMP_FORWARD, start[1] + ff[1] * WATERJUMP_FORWARD, start[2]];
  let tr = trace(m, start, end);
  if (tr.fraction < 1) {
    start[2] = p.pos[2] + m.eyeHeight + WATERJUMP_HEIGHT;
    end = [start[0] + ff[0] * WATERJUMP_FORWARD, start[1] + ff[1] * WATERJUMP_FORWARD, start[2]];
    p.waterJumpVel = [-50 * tr.normal[0], -50 * tr.normal[1], -50 * tr.normal[2]];
    tr = trace(m, start, end);
    if (tr.fraction === 1) {
      const down = trace(m, end, [end[0], end[1], end[2] - 1024]);
      if (down.fraction < 1 && down.normal[2] >= 0.7) {
        p.vel[2] = WATERJUMP_UP;
        p.oldJump = true;
        p.waterJumpTime = 2000;
      }
    }
  }
}

/** CGameMovement::WaterJump: the leap's sideways speed held for its time, ended out of the water. */
function waterJump(m: Move) {
  const p = m.p;
  if (p.waterJumpTime > 10000) p.waterJumpTime = 10000;
  if (!p.waterJumpTime) return;
  p.waterJumpTime -= 1000 * m.dt;
  if (p.waterJumpTime <= 0 || !p.waterLevel) p.waterJumpTime = 0;
  p.vel[0] = p.waterJumpVel[0];
  p.vel[1] = p.waterJumpVel[1];
}

/** CTFGameMovement::FullWalkMoveUnderwater. */
function fullWalkMoveUnderwater(m: Move) {
  const p = m.p;
  if (p.waterLevel === WL_WAIST) checkWaterJump(m);
  if (p.vel[2] < 0 && p.waterJumpTime) p.waterJumpTime = 0;
  if (m.jump) checkJumpButton(m);
  else p.oldJump = false;
  waterMove(m);
  categorizePosition(m);
  if (p.onGround) p.vel[2] = 0;
}

/** Whether the hull at a point is in something solid. */
export function solidAt(w: WorldCollision, pos: Vec3, maxs: Vec3): boolean {
  return w.trace(pos, pos, HULL_MIN, maxs).startSolid;
}

/** Out of something solid the hull starts in (put exactly on a floor, or into a brush): up a little at a time (CheckStuck's way out). */
export function unstick(w: WorldCollision, p: WorldPlayer) {
  const maxs = hullMax(p);
  if (!solidAt(w, p.pos, maxs)) return;
  for (const up of [0.125, 0.5, 1, 2, 4, 8, 12, 18, 24, 36, 48, 64]) {
    const at: Vec3 = [p.pos[0], p.pos[1], p.pos[2] + up];
    if (!solidAt(w, at, maxs)) { p.pos = at; return; }
  }
}

/**
 * One tick of the player's movement as TF2 runs it: CTFGameMovement::ProcessMovement -> CGameMovement::PlayerMove (CheckParameters,
 * ReduceTimers, CategorizePosition, Duck) -> CTFGameMovement::FullWalkMove (gravity, the jump, Friction and WalkMove on the ground or
 * AirMove, CategorizePosition, the rest of the gravity).
 */
export function tickPlayer(w: WorldCollision, p: WorldPlayer, input: WorldInput, dt = TICK) {
  unstick(w, p);
  p.time += dt;
  const m: Move = {
    w, p, dt,
    forwardMove: input.forwardMove ?? input.forward * KEY_SPEED, sideMove: input.forwardMove !== undefined ? 0 : input.right * KEY_SPEED,
    maxSpeed: TF_MAX_SPEED, forward: input.forwardDir, right: input.rightDir,
    jump: input.jump, duck: input.crouch, airDashes: input.airJumps,
    clientMaxSpeed: input.maxSpeed, speedCropped: false,
    viewForward: input.viewForward ?? input.forwardDir, viewRight: input.viewRight ?? input.rightDir, eyeHeight: input.eyeHeight ?? (p.ducked ? 45 : 68),
    hooked: !!input.hook, heavy: !!input.heavy,
  };
  // CTFGameMovement::GrapplingHookMove (before PlayerMove): off the ground, the pull's velocity, no keys' move
  if (input.hook) {
    p.onGround = false;
    const height = p.ducked ? DUCK_HULL_MAX[2] : HULL_MAX[2];
    p.vel = grappleVelocity(p.pos, [p.pos[0], p.pos[1], p.pos[2] + height / 2], input.hook, input.hook.maxSpeed, dt);
    m.maxSpeed = input.hook.maxSpeed;
    m.forwardMove = m.sideMove = 0;
  }
  // CheckParameters: the command's speed cut to the class's
  if (m.clientMaxSpeed !== 0) m.maxSpeed = Math.min(m.clientMaxSpeed, m.maxSpeed);
  const spd = m.forwardMove ** 2 + m.sideMove ** 2;
  if (spd !== 0 && spd > m.maxSpeed * m.maxSpeed) {
    const ratio = m.maxSpeed / Math.sqrt(spd);
    m.forwardMove *= ratio; m.sideMove *= ratio;
  }
  // ReduceTimers
  if (p.duckTime > 0) p.duckTime = Math.max(0, p.duckTime - 1000 * dt);
  if (p.swimSoundTime > 0) p.swimSoundTime = Math.max(0, p.swimSoundTime - 1000 * dt);
  // (sv_optimizedmovement: going up fast leaves the ground; else the position as the last tick left it)
  if (p.vel[2] > 250) setGroundEntity(m, false);
  // (CategorizePosition's CheckWater at the start of the tick: the level the move goes by)
  checkWater(m);
  duck(m);
  // FullWalkMove: gravity out of the water; a leap out of it; swimming in it; else walking or in the air
  if (!inWater(p)) startGravity(m);
  if (p.waterJumpTime) {
    waterJump(m);
    tryPlayerMove(m);
    checkWater(m);
    return;
  }
  if (inWater(p)) {
    fullWalkMoveUnderwater(m);
    return;
  }
  if (m.jump) checkJumpButton(m);
  else p.oldJump = false;
  checkVelocity(m);
  if (p.onGround) {
    p.vel[2] = 0;
    friction(m);
    walkMove(m);
  } else airMove(m);
  categorizePosition(m);
  if (!inWater(p)) finishGravity(m);
  if (p.onGround) p.vel[2] = 0;
  checkVelocity(m);
}

/** TF_ROCKET_RADIUS_FOR_RJS: the radius a blast is applied to its own shooter with (TFGameRules::RadiusDamage). */
const RJ_RADIUS = 110 * 1.1;

/**
 * A blast pushing its own shooter, as TF2 does it: CTFRadiusDamageInfo::ApplyToEntity's damage at his distance (the nearer of his middle
 * and his feet; the base damage at the centre, half at the radius, DMG_HALF_FALLOFF; rockets at TF_ROCKET_RADIUS_FOR_RJS; a Demoman's own
 * pipes and stickies three quarters of it), the Soldier's own rocket 60% of it in the air (tf_damagescale_self_soldier), then
 * CTFPlayer::ApplyPushFromDamage: away from the blast (from 10 under its centre to his middle) by DamageForce (damage times 48×48×82 over
 * his hull's size, 55 high crouched, times 10 in the air or 5 on the ground for the Soldier, 9 for the others, at most 1000), added to his
 * velocity (ApplyAbsVelocityImpulse). Map units. Returns whether he was pushed.
 */
export function blastPush(p: WorldPlayer, w: WorldCollision, at: Vec3, blast: { damage: number; radius: number; rocket: boolean; demo: boolean; soldier: boolean }): boolean {
  const radius = blast.rocket ? RJ_RADIUS : blast.radius;
  const height = p.ducked ? DUCK_HULL_MAX[2] : HULL_MAX[2];
  const center: Vec3 = [p.pos[0], p.pos[1], p.pos[2] + height / 2];
  // (only through what is open: the line from the blast to his middle, MASK_RADIUS_DAMAGE)
  const tr = w.trace(at, center, [0, 0, 0], [0, 0, 0]);
  if (tr.fraction < 1) return false;
  const dist = Math.min(Math.hypot(at[0] - center[0], at[1] - center[1], at[2] - center[2]), Math.hypot(at[0] - p.pos[0], at[1] - p.pos[1], at[2] - p.pos[2]));
  if (dist > radius) return false;
  let damage = blast.damage + (blast.damage * 0.5 - blast.damage) * Math.min(1, dist / radius);
  if (blast.demo) damage *= 0.75;
  if (damage <= 0) return false;
  const soldierJump = blast.soldier && !p.onGround;
  if (soldierJump) damage *= 0.6;
  const sz = p.ducked ? 55 : height;
  const scale = blast.soldier ? (p.onGround ? 5 : 10) : 9;
  const force = Math.min(1000, damage * ((48 * 48 * 82) / (48 * 48 * sz)) * scale);
  let dir: Vec3 = [at[0] - center[0], at[1] - center[1], at[2] - 10 - center[2]];
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  dir = len > 0 ? [dir[0] / len, dir[1] / len, dir[2] / len] : [0, 0, -1];
  for (let k = 0; k < 3; k++) p.vel[k] -= dir[k] * force;
  // (going up faster than 250: off the ground, as CategorizePosition has it)
  if (p.vel[2] > 250) p.onGround = false;
  p.airDucked = 0;
  return true;
}
