/**
 * The other players as Play mode's player meets them (CTFGameMovement::PlayerSolidMask, CTFPlayer::ShouldCollide): an enemy's hull
 * (VEC_HULL_MIN..MAX, -24 -24 0 .. 24 24 82) is solid to his movement; a teammate's is not (tf_avoidteammates 1), the two only push
 * apart (C_TFPlayer::AvoidPlayers, tf_avoidteammates_pushaway). Map units, z up, feet at `pos`.
 */
import type { Trace, Vec3, WorldCollision } from "./worldCollision";

export interface OtherPlayer { pos: Vec3; height: number; enemy: boolean }

/**
 * A box (`mins`..`maxs` about the point) swept from `start` to `end` against a player's hull: the fraction along it where they meet and
 * the hull's face it meets, or null. One that starts inside the hull is let move (the game's CheckStuck would nudge it out instead).
 */
export function sweepHull(start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3, other: OtherPlayer): { fraction: number; normal: Vec3 } | null {
  // (the other's hull grown by the moving box: a ray against it)
  const lo: Vec3 = [other.pos[0] - 24 - maxs[0], other.pos[1] - 24 - maxs[1], other.pos[2] - maxs[2]];
  const hi: Vec3 = [other.pos[0] + 24 - mins[0], other.pos[1] + 24 - mins[1], other.pos[2] + other.height - mins[2]];
  let enter = -Infinity, exit = Infinity, axis = -1, sign = 0;
  for (let k = 0; k < 3; k++) {
    const d = end[k] - start[k];
    if (Math.abs(d) < 1e-9) {
      if (start[k] <= lo[k] || start[k] >= hi[k]) return null;
      continue;
    }
    const t0 = (lo[k] - start[k]) / d, t1 = (hi[k] - start[k]) / d;
    const near = Math.min(t0, t1), far = Math.max(t0, t1);
    if (near > enter) { enter = near; axis = k; sign = d > 0 ? -1 : 1; }
    exit = Math.min(exit, far);
  }
  if (enter >= exit || enter > 1 || exit <= 0) return null;
  if (enter < 0) return null; // (inside it already)
  const normal: Vec3 = [0, 0, 0];
  if (axis >= 0) normal[axis] = sign;
  // (DIST_EPSILON back, as CM_BoxTrace leaves the box off the plane)
  return { fraction: Math.max(0, enter - 0.03125 / Math.max(1e-6, Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]))), normal };
}

/** The world with the enemies' hulls in it: what the player's movement traces against (the rest of the world as it is). */
export function withPlayers(world: WorldCollision, others: readonly OtherPlayer[]): WorldCollision {
  const enemies = others.filter((o) => o.enemy);
  if (!enemies.length) return world;
  const out = Object.create(world) as WorldCollision;
  out.trace = (start: Vec3, end: Vec3, mins: Vec3, maxs: Vec3): Trace => {
    const tr = world.trace(start, end, mins, maxs);
    for (const o of enemies) {
      const hit = sweepHull(start, end, mins, maxs, o);
      if (hit && hit.fraction < tr.fraction) {
        tr.fraction = hit.fraction;
        tr.normal = hit.normal;
        tr.sky = false;
        for (let k = 0; k < 3; k++) tr.end[k] = start[k] + (end[k] - start[k]) * hit.fraction;
      }
    }
    return tr;
  };
  return out;
}

const boxesMeet = (a: OtherPlayer, b: OtherPlayer) =>
  Math.abs(a.pos[0] - b.pos[0]) < 48 && Math.abs(a.pos[1] - b.pos[1]) < 48 && a.pos[2] < b.pos[2] + b.height && b.pos[2] < a.pos[2] + a.height;

/**
 * C_TFPlayer::AvoidPlayers: a teammate the player's hull overlaps pushes him sideways, across the way he moves (or, standing, to his view's
 * side), the nearer their centres the harder (0 at the hull's diagonal, 67.9, up to tf_max_separation_force 256): what it adds to his
 * forward and side moves (in move units, cl_forwardspeed 450 a full key), or null when no teammate overlaps him.
 */
export function avoidTeammates(me: OtherPlayer, others: readonly OtherPlayer[], velocity: Vec3, forward: Vec3, right: Vec3): { forward: number; side: number } | null {
  const mate = others.find((o) => !o.enemy && boxesMeet(me, o));
  if (!mate) return null;
  const delta: Vec3 = [mate.pos[0] - me.pos[0], mate.pos[1] - me.pos[1], mate.pos[2] + mate.height / 2 - (me.pos[2] + me.height / 2)];
  const radius = Math.hypot(48, 48);
  const length = Math.hypot(...delta);
  const strength = Math.min(256, Math.max(0, (1 - length / radius) * 256));
  if (strength < 0.01) return null;
  // (across the way he goes: up × velocity; standing still, the view's right)
  let push: Vec3;
  if (velocity[0] * velocity[0] + velocity[1] * velocity[1] > 0.1) {
    const n = Math.hypot(velocity[0], velocity[1]);
    push = [-velocity[1] / n, velocity[0] / n, 0];
  } else push = [right[0], right[1], 0];
  const away = delta[0] * push[0] + delta[1] * push[1] < 0 ? 1 : -1;
  const dir: Vec3 = [push[0] * away, push[1] * away, 0];
  return { forward: (forward[0] * dir[0] + forward[1] * dir[1]) * strength, side: (right[0] * dir[0] + right[1] * dir[1]) * strength };
}
