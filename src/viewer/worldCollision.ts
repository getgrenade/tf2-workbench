/**
 * What a player moves against in a map, and how it moves, as the game does it: box traces against the world's brushes (CM_ClipBoxToBrush:
 * the player's hull swept against each brush's planes, bevels and all) and against the solid displacements' and static props' triangles
 * (each made a thin brush of its own), and the walking of CGameMovement (TryPlayerMove's sliding along what it meets, StepMove's steps
 * up to 18 units, StayOnGround, CategorizePosition). Everything in map units and axes (z up).
 */

export type Vec3 = [number, number, number];

export interface Trace {
  fraction: number;
  end: Vec3;
  normal: Vec3;
  startSolid: boolean;
  allSolid: boolean;
}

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

  /** Sweeps a box (`mins`, `maxs` about the point) from `start` to `end`: where it stops, and on what (CM_BoxTrace). */
  trace(start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3): Trace {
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
const STEP = 18;
const FLOOR_Z = 0.7;
const NON_JUMP_VELOCITY = 140;
const GRAVITY = 800;
const JUMP_SPEED = 268.3281573;
const FRICTION = 4;
const STOP_SPEED = 100;
const ACCELERATE = 10;
const AIR_ACCELERATE = 10;
const AIR_SPEED_CAP = 30;
const KEY_SPEED = 450;
const BACKPEDAL_SCALE = 0.9;
const DUCK_SPEED_SCALE = 1 / 3;
/** How far the feet come up when ducking in the air (the hulls' difference). */
const DUCK_DELTA = HULL_MAX[2] - DUCK_HULL_MAX[2];
/** COORD_RESOLUTION / 2: StayOnGround moves the player down only by more than this. */
const HALF_COORD = 0.5 / 32;

/** A player moving through a map: where his feet are, how fast he goes (map units and axes), on the ground or not, ducked or not. */
export interface WorldPlayer {
  pos: Vec3;
  vel: Vec3;
  onGround: boolean;
  ducked: boolean;
  /** Jumps left in the air (the Scout's second one). */
  airJumps: number;
}

export interface WorldInput {
  /** W / S (+1 / -1) and D / A. */
  forward: number;
  right: number;
  crouch: boolean;
  /** Jump pressed this tick (a press, not held). */
  jump: boolean;
  /** Where the view faces and its right, flat (unit vectors in the map's axes). */
  forwardDir: Vec3;
  rightDir: Vec3;
  /** The class's speed (its maxspeed: slowed when aiming). */
  maxSpeed: number;
  /** Jumps the class has in the air (1 for the Scout). */
  airJumps: number;
}

export const newWorldPlayer = (pos: Vec3): WorldPlayer => ({ pos: [...pos], vel: [0, 0, 0], onGround: false, ducked: false, airJumps: 0 });

const hullMax = (p: WorldPlayer) => (p.ducked ? DUCK_HULL_MAX : HULL_MAX);

/** ClipVelocity: the velocity along a plane (what goes into it taken off). */
function clipVelocity(v: Vec3, n: Vec3, overbounce = 1): Vec3 {
  const back = dot(v, n) * overbounce;
  const out: Vec3 = [v[0] - n[0] * back, v[1] - n[1] * back, v[2] - n[2] * back];
  const adjust = dot(out, n);
  if (adjust < 0) { out[0] -= n[0] * adjust; out[1] -= n[1] * adjust; out[2] -= n[2] * adjust; }
  return out;
}

/** TryPlayerMove: along the velocity for `dt`, sliding along what is met (four bumps at most), as CGameMovement does. */
function tryPlayerMove(w: WorldCollision, p: WorldPlayer, dt: number) {
  const maxs = hullMax(p);
  let original: Vec3 = [...p.vel];
  const primal: Vec3 = [...p.vel];
  const planes: Vec3[] = [];
  let left = dt, all = 0;
  for (let bump = 0; bump < 4; bump++) {
    const v = p.vel;
    if (!v[0] && !v[1] && !v[2]) break;
    const tr = w.trace(p.pos, [p.pos[0] + v[0] * left, p.pos[1] + v[1] * left, p.pos[2] + v[2] * left], HULL_MIN, maxs);
    all += tr.fraction;
    if (tr.allSolid) { p.vel = [0, 0, 0]; return; }
    if (tr.fraction > 0) { p.pos = tr.end; original = [...p.vel]; planes.length = 0; }
    if (tr.fraction === 1) break;
    left -= left * tr.fraction;
    if (planes.length >= 5) { p.vel = [0, 0, 0]; break; }
    // (the same plane again: nudged off it)
    if (planes.some((q) => dot(q, tr.normal) > 0.99)) {
      p.vel = [p.vel[0] + tr.normal[0], p.vel[1] + tr.normal[1], p.vel[2] + tr.normal[2]];
      continue;
    }
    planes.push(tr.normal);
    if (planes.length === 1 && !p.onGround) {
      p.vel = original = clipVelocity(original, planes[0], 1);
      continue;
    }
    let i = 0;
    for (; i < planes.length; i++) {
      p.vel = clipVelocity(original, planes[i], 1);
      let j = 0;
      for (; j < planes.length; j++) if (j !== i && dot(p.vel, planes[j]) < 0) break;
      if (j === planes.length) break;
    }
    if (i === planes.length) {
      if (planes.length !== 2) { p.vel = [0, 0, 0]; break; }
      const dir = norm(cross(planes[0], planes[1]));
      if (!dir) { p.vel = [0, 0, 0]; break; }
      const d = dot(dir, p.vel);
      p.vel = [dir[0] * d, dir[1] * d, dir[2] * d];
    }
    if (dot(p.vel, primal) <= 0) { p.vel = [0, 0, 0]; break; }
  }
  if (all === 0) p.vel = [0, 0, 0];
}

/** StayOnGround: down a step or a slope with the floor, not off it into the air. */
function stayOnGround(w: WorldCollision, p: WorldPlayer) {
  const maxs = hullMax(p);
  const lift = w.trace(p.pos, [p.pos[0], p.pos[1], p.pos[2] + 2], HULL_MIN, maxs);
  const tr = w.trace(lift.end, [p.pos[0], p.pos[1], p.pos[2] - STEP], HULL_MIN, maxs);
  if (tr.fraction > 0 && tr.fraction < 1 && !tr.startSolid && tr.normal[2] >= FLOOR_Z && Math.abs(p.pos[2] - tr.end[2]) > HALF_COORD) p.pos = tr.end;
}

/** StepMove: the move as it is, and from a step up put down again after; the one that got farther. */
function stepMove(w: WorldCollision, p: WorldPlayer, dt: number) {
  const maxs = hullMax(p);
  const pos: Vec3 = [...p.pos], vel: Vec3 = [...p.vel];
  tryPlayerMove(w, p, dt);
  const downPos = p.pos, downVel = p.vel;
  p.pos = [...pos]; p.vel = [...vel];
  const up = w.trace(p.pos, [p.pos[0], p.pos[1], p.pos[2] + STEP], HULL_MIN, maxs);
  if (!up.startSolid && !up.allSolid) p.pos = up.end;
  tryPlayerMove(w, p, dt);
  const down = w.trace(p.pos, [p.pos[0], p.pos[1], p.pos[2] - STEP - EPS], HULL_MIN, maxs);
  if (!down.startSolid && !down.allSolid) p.pos = down.end;
  if (down.fraction === 1 || down.normal[2] < FLOOR_Z) { p.pos = downPos; p.vel = downVel; return; }
  const dd = (downPos[0] - pos[0]) ** 2 + (downPos[1] - pos[1]) ** 2, du = (p.pos[0] - pos[0]) ** 2 + (p.pos[1] - pos[1]) ** 2;
  if (dd > du) { p.pos = downPos; p.vel = downVel; }
  else p.vel = [p.vel[0], p.vel[1], downVel[2]];
}

/** CategorizePosition: on the ground when a standable floor is within two units under the feet and it is not going up fast. */
function categorize(w: WorldCollision, p: WorldPlayer) {
  if (p.vel[2] > NON_JUMP_VELOCITY) { p.onGround = false; return; }
  const tr = w.trace(p.pos, [p.pos[0], p.pos[1], p.pos[2] - 2], HULL_MIN, hullMax(p));
  p.onGround = tr.fraction < 1 && !tr.allSolid && tr.normal[2] >= FLOOR_Z;
  // (onto it: the feet on the floor, not hovering over it)
  if (p.onGround && !tr.startSolid) p.pos = tr.end;
}

/** Whether the hull at a point is in something solid. */
export function solidAt(w: WorldCollision, pos: Vec3, maxs: Vec3): boolean {
  return w.trace(pos, pos, HULL_MIN, maxs).startSolid;
}

/** Out of something solid the hull starts in (put exactly on a floor, or into a brush): up a little at a time. */
export function unstick(w: WorldCollision, p: WorldPlayer) {
  const maxs = hullMax(p);
  if (!solidAt(w, p.pos, maxs)) return;
  for (const up of [0.125, 0.5, 1, 2, 4, 8, 12, 18, 24, 36, 48, 64]) {
    const at: Vec3 = [p.pos[0], p.pos[1], p.pos[2] + up];
    if (!solidAt(w, at, maxs)) { p.pos = at; return; }
  }
}

/**
 * One tick of CGameMovement::FullWalkMove at TF2's settings: ducking (in the air the feet come up), half the gravity, the jump, friction
 * and acceleration on the ground (WalkMove: straight, else StepMove, then StayOnGround) or air acceleration (AirMove: TryPlayerMove), then
 * CategorizePosition and the other half of the gravity.
 */
export function tickPlayer(w: WorldCollision, p: WorldPlayer, input: WorldInput, dt = TICK) {
  unstick(w, p);
  // ducking (instant, as Play's animations are); standing up only where the standing hull fits
  if (input.crouch && !p.ducked) {
    p.ducked = true;
    if (!p.onGround) {
      const tr = w.trace(p.pos, [p.pos[0], p.pos[1], p.pos[2] + DUCK_DELTA], HULL_MIN, DUCK_HULL_MAX);
      p.pos = tr.end;
    }
  } else if (!input.crouch && p.ducked) {
    const to: Vec3 = p.onGround ? [...p.pos] : [p.pos[0], p.pos[1], p.pos[2] - DUCK_DELTA];
    const tr = w.trace(p.pos, to, HULL_MIN, HULL_MAX);
    if (!tr.startSolid && tr.fraction === 1) { p.ducked = false; p.pos = to; }
    else if (!p.onGround && !solidAt(w, p.pos, HULL_MAX)) p.ducked = false;
  }
  // the wish: the keys along the view, flat
  const fm = input.forward * KEY_SPEED, sm = input.right * KEY_SPEED;
  const f = input.forwardDir, r = input.rightDir;
  const wish: Vec3 = [f[0] * fm + r[0] * sm, f[1] * fm + r[1] * sm, 0];
  let wishSpeed = Math.hypot(wish[0], wish[1]);
  const wishDir: Vec3 = wishSpeed > 0 ? [wish[0] / wishSpeed, wish[1] / wishSpeed, 0] : [0, 0, 0];
  const maxSpeed = input.maxSpeed * (p.ducked ? DUCK_SPEED_SCALE : 1) * (input.forward < 0 ? BACKPEDAL_SCALE : 1);
  wishSpeed = Math.min(wishSpeed, maxSpeed);
  const accelerate = (rate: number, cap: number) => {
    const add = Math.min(wishSpeed, cap) - dot(p.vel, wishDir);
    if (add <= 0) return;
    const step = Math.min(rate * dt * wishSpeed, add);
    p.vel = [p.vel[0] + step * wishDir[0], p.vel[1] + step * wishDir[1], p.vel[2]];
  };

  if (!p.onGround) p.vel[2] -= GRAVITY * dt * 0.5;
  if (input.jump) {
    if (p.onGround && !p.ducked) {
      p.vel[2] = JUMP_SPEED;
      p.onGround = false;
    } else if (!p.onGround && p.airJumps > 0) {
      p.airJumps--;
      p.vel = [wishDir[0] * wishSpeed, wishDir[1] * wishSpeed, JUMP_SPEED];
    }
  }
  if (p.onGround) {
    p.airJumps = input.airJumps;
    p.vel[2] = 0;
    // Friction
    const speed = Math.hypot(p.vel[0], p.vel[1]);
    if (speed < 0.1) p.vel = [0, 0, 0];
    else {
      const scale = Math.max(speed - Math.max(speed, STOP_SPEED) * FRICTION * dt, 0) / speed;
      p.vel = [p.vel[0] * scale, p.vel[1] * scale, 0];
    }
    // WalkMove
    accelerate(ACCELERATE, Infinity);
    p.vel[2] = 0;
    const spd = Math.hypot(p.vel[0], p.vel[1]);
    if (spd > maxSpeed) p.vel = [p.vel[0] * maxSpeed / spd, p.vel[1] * maxSpeed / spd, 0];
    if (spd < 1) p.vel = [0, 0, 0];
    else {
      const dest: Vec3 = [p.pos[0] + p.vel[0] * dt, p.pos[1] + p.vel[1] * dt, p.pos[2]];
      const tr = w.trace(p.pos, dest, HULL_MIN, hullMax(p));
      if (tr.fraction === 1) p.pos = dest;
      else stepMove(w, p, dt);
      stayOnGround(w, p);
    }
  } else {
    accelerate(AIR_ACCELERATE, AIR_SPEED_CAP);
    tryPlayerMove(w, p, dt);
  }
  categorize(w, p);
  if (!p.onGround) p.vel[2] -= GRAVITY * dt * 0.5;
  else p.vel[2] = 0;
}
