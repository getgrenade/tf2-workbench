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
    let at = 16;
    // the triangles each become a brush of 11 planes (its face both ways, its three edges, and the six of its bounds)
    const planes = new Float32Array((nPlanes + nTris * 11) * 4);
    for (let i = 0; i < nPlanes * 4; i++, at += 4) planes[i] = f(at);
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
    let next = nPlanes;
    const put = (nx: number, ny: number, nz: number, d: number) => { const k = next * 4; planes[k] = nx; planes[k + 1] = ny; planes[k + 2] = nz; planes[k + 3] = d; list.push(next++); };
    for (let t = 0; t < nTris; t++, at += 36) {
      const v = Array.from({ length: 9 }, (_, i) => f(at + i * 4));
      const a: Vec3 = [v[0], v[1], v[2]], b: Vec3 = [v[3], v[4], v[5]], c: Vec3 = [v[6], v[7], v[8]];
      const n = norm(cross(sub(b, a), sub(c, a)));
      if (!n) continue;
      starts.push(list.length);
      const d = dot(n, a);
      put(n[0], n[1], n[2], d);
      put(-n[0], -n[1], -n[2], -(d - 1)); // (a slab one unit thick)
      for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]] as const) {
        let e = norm(cross(sub(q, p), n));
        if (!e) continue;
        if (dot(e, r) > dot(e, p)) e = [-e[0], -e[1], -e[2]];
        put(e[0], e[1], e[2], dot(e, p));
      }
      for (let k = 0; k < 3; k++) {
        const lo = Math.min(a[k], b[k], c[k]) - (n[k] > 0 ? 1 : 0), hi = Math.max(a[k], b[k], c[k]) + (n[k] < 0 ? 1 : 0);
        put(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0, hi);
        put(k === 0 ? -1 : 0, k === 1 ? -1 : 0, k === 2 ? -1 : 0, -lo);
      }
      counts.push(list.length - starts[starts.length - 1]);
    }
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
/** sv_stepsize, and the steepest floor that can be stood on (a normal's z at least this). */
const STEP = 18;
const FLOOR_Z = 0.7;
/** NON_JUMP_VELOCITY: going up faster than this, the player is off the ground. */
const NON_JUMP_VELOCITY = 140;

export interface WorldMove { pos: Vec3; vel: Vec3; onGround: boolean }

/** ClipVelocity: the velocity along a plane (what goes into it taken off). */
function clipVelocity(v: Vec3, n: Vec3, overbounce = 1): Vec3 {
  const back = dot(v, n) * overbounce;
  const out: Vec3 = [v[0] - n[0] * back, v[1] - n[1] * back, v[2] - n[2] * back];
  const adjust = dot(out, n);
  if (adjust < 0) { out[0] -= n[0] * adjust; out[1] -= n[1] * adjust; out[2] -= n[2] * adjust; }
  return out;
}

/** TryPlayerMove: moves along the velocity for `dt`, sliding along what is met (up to four times), as CGameMovement does. */
function tryPlayerMove(w: WorldCollision, pos: Vec3, vel: Vec3, dt: number, maxs: Vec3, onGround: boolean): { pos: Vec3; vel: Vec3 } {
  let p: Vec3 = [...pos], v: Vec3 = [...vel], original: Vec3 = [...vel];
  const primal: Vec3 = [...vel];
  const planes: Vec3[] = [];
  let left = dt, all = 0;
  for (let bump = 0; bump < 4; bump++) {
    if (!v[0] && !v[1] && !v[2]) break;
    const tr = w.trace(p, [p[0] + v[0] * left, p[1] + v[1] * left, p[2] + v[2] * left], HULL_MIN, maxs);
    all += tr.fraction;
    if (tr.allSolid) return { pos: p, vel: [0, 0, 0] };
    if (tr.fraction > 0) { p = tr.end; original = [...v]; planes.length = 0; }
    if (tr.fraction === 1) break;
    left -= left * tr.fraction;
    if (planes.length >= 5) { v = [0, 0, 0]; break; }
    planes.push(tr.normal);
    if (planes.length === 1 && !onGround) {
      // in the air: off the one plane met (a floor or a wall alike, sv_bounce 0)
      v = original = clipVelocity(original, planes[0], 1);
    } else {
      let i = 0;
      for (; i < planes.length; i++) {
        v = clipVelocity(original, planes[i], 1);
        let j = 0;
        for (; j < planes.length; j++) if (j !== i && dot(v, planes[j]) < 0) break;
        if (j === planes.length) break;
      }
      if (i === planes.length) {
        // along the crease of two planes, or stopped by three
        if (planes.length !== 2) { v = [0, 0, 0]; break; }
        const dir = norm(cross(planes[0], planes[1]));
        if (!dir) { v = [0, 0, 0]; break; }
        const d = dot(dir, v);
        v = [dir[0] * d, dir[1] * d, dir[2] * d];
      }
      // (turned back against where it was going: stopped, so it does not jitter in a corner)
      if (dot(v, primal) <= 0) { v = [0, 0, 0]; break; }
    }
  }
  if (all === 0) v = [0, 0, 0];
  return { pos: p, vel: v };
}

/** Whether the hull at a point is in something solid (the ducked one can stand up there, or not). */
export function solidAt(w: WorldCollision, pos: Vec3, maxs: Vec3): boolean {
  return w.trace(pos, pos, HULL_MIN, maxs).startSolid;
}

/**
 * One step of the player's movement through the map (FullWalkMove after the velocity is worked out: the gravity, the jump and the
 * friction are the caller's): on the ground it walks (WalkMove: straight if nothing is in the way, else StepMove, up steps and along walls,
 * then kept on the ground down steps and slopes), in the air it flies and slides (TryPlayerMove); then whether it stands on ground.
 */
export function worldMove(w: WorldCollision, pos: Vec3, vel: Vec3, dt: number, ducked: boolean, onGround: boolean): WorldMove {
  const maxs = ducked ? DUCK_HULL_MAX : HULL_MAX;
  let p: Vec3 = [...pos], v: Vec3 = [...vel];
  if (onGround && v[2] <= 0) {
    v[2] = 0;
    const dest: Vec3 = [p[0] + v[0] * dt, p[1] + v[1] * dt, p[2]];
    const tr = w.trace(p, dest, HULL_MIN, maxs);
    if (tr.fraction === 1) p = dest;
    else {
      // StepMove: as it is, and from a step up (put down again after): the one that got farther
      const down = tryPlayerMove(w, p, v, dt, maxs, true);
      const upTr = w.trace(p, [p[0], p[1], p[2] + STEP], HULL_MIN, maxs);
      let up = tryPlayerMove(w, upTr.end, v, dt, maxs, true);
      const land = w.trace(up.pos, [up.pos[0], up.pos[1], up.pos[2] - STEP], HULL_MIN, maxs);
      if (!land.startSolid && !land.allSolid && land.fraction < 1 && land.normal[2] >= FLOOR_Z) up = { pos: land.end, vel: up.vel };
      else up = down;
      const dd = Math.hypot(down.pos[0] - p[0], down.pos[1] - p[1]), du = Math.hypot(up.pos[0] - p[0], up.pos[1] - p[1]);
      const pick = dd > du ? down : { pos: up.pos, vel: [up.vel[0], up.vel[1], down.vel[2]] as Vec3 };
      p = pick.pos; v = pick.vel;
    }
    // StayOnGround: down a step or a slope with it, not off into the air
    const from: Vec3 = [p[0], p[1], p[2] + 2];
    const lift = w.trace(p, from, HULL_MIN, maxs);
    const fall = w.trace(lift.end, [p[0], p[1], p[2] - STEP], HULL_MIN, maxs);
    if (fall.fraction > 0 && fall.fraction < 1 && !fall.startSolid && fall.normal[2] >= FLOOR_Z && Math.abs(p[2] - fall.end[2]) > 0.5) p = fall.end;
  } else {
    const moved = tryPlayerMove(w, p, v, dt, maxs, false);
    p = moved.pos; v = moved.vel;
  }
  // CategorizePosition: on ground when a floor is within two units under the feet and it is not going up fast
  let ground = false;
  if (v[2] <= NON_JUMP_VELOCITY) {
    const tr = w.trace(p, [p[0], p[1], p[2] - 2], HULL_MIN, maxs);
    if (tr.fraction < 1 && tr.normal[2] >= FLOOR_Z && !tr.allSolid) {
      ground = true;
      if (v[2] < 0) v[2] = 0;
    }
  }
  return { pos: p, vel: v, onGround: ground };
}

/** Out of something solid the hull starts in (a floor it stands exactly on, a brush it was put into): up a little at a time, to a step. */
export function unstick(w: WorldCollision, pos: Vec3, ducked: boolean): Vec3 {
  const maxs = ducked ? DUCK_HULL_MAX : HULL_MAX;
  if (!solidAt(w, pos, maxs)) return pos;
  for (const up of [0.125, 0.5, 1, 2, 4, 8, 12, 18, 24, 36, 48, 64]) {
    const p: Vec3 = [pos[0], pos[1], pos[2] + up];
    if (!solidAt(w, p, maxs)) return p;
  }
  return pos;
}
