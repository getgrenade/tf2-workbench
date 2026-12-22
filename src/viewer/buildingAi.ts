/**
 * What the Engineer's buildings do by themselves once up, as the game's server code runs them: a sentry turning to look about while it
 * has nothing to shoot (tf_obj_sentrygun.cpp: SentryRotate, MoveTurret), and a teleporter spinning up when its other end is ready and
 * pointing its arrow there (tf_obj_teleporter.cpp: DeterminePlaybackRate, ShowDirectionArrow). Plain logic, in the game's units (degrees,
 * seconds); the viewer evaluates the poses.
 */

/** How often a sentry thinks (SENTRY_THINK_DELAY). */
export const SENTRY_THINK = 0.05;
/** How far either side of where it faces a sentry looks about (OnGoActive: its bounds are 50 degrees off its facing). */
const SENTRY_SWEEP = 50;
/** Its base turn rate (m_iBaseTurnRate). */
const SENTRY_BASE_TURN_RATE = 6;

/** UTIL_AngleMod: an angle in [0, 360). */
const angleMod = (a: number) => ((a % 360) + 360) % 360;

/**
 * A sentry's turret while it searches (SENTRY_STATE_SEARCHING), from when it goes active: its angles against where it faces (yaw 0 is
 * straight ahead), as the server keeps them, stepped one think at a time.
 */
export class SentryTurret {
  /** m_vecCurAngles / m_vecGoalAngles: pitch (x, up negative) and yaw (y, degrees in [0, 360), against its facing). */
  cur = { x: 0, y: 0 };
  goal = { x: 0, y: 0 };
  turnRate = 0;
  turningRight = true;
  readonly rightBound: number;
  readonly leftBound: number;
  /** The mini-sentry turns a third faster (MoveTurret: iBaseTurnRate * 1.35). */
  private readonly baseRate: number;

  constructor(mini = false, private readonly random: () => number = Math.random) {
    // OnGoActive: the bounds 50 degrees either side, the lower one first; it starts turning to the right bound
    let right = angleMod(-SENTRY_SWEEP), left = angleMod(SENTRY_SWEEP);
    if (right > left) { right = left; left = angleMod(-SENTRY_SWEEP); }
    this.rightBound = right;
    this.leftBound = left;
    this.goal.y = right;
    this.baseRate = Math.trunc(SENTRY_BASE_TURN_RATE * (mini ? 1.35 : 1));
  }

  /** One think while it searches (SentryRotate): turns; at the end of a turn it heads the other way, true then (its ping). */
  think(): boolean {
    if (this.move()) return false;
    // change direction: the idle sound, the other bound, and 3 times in 10 a look a little up or down
    this.turningRight = !this.turningRight;
    this.goal.y = this.turningRight ? this.rightBound : this.leftBound;
    if (this.random() < 0.3) this.goal.x = Math.trunc(-10 + this.random() * 20);
    return true;
  }

  /** MoveTurret: false when it is where it was heading. */
  private move(): boolean {
    let moved = false;
    const base = this.baseRate;
    if (this.cur.x !== this.goal.x) {
      const dir = this.goal.x > this.cur.x ? 1 : -1;
      this.cur.x += SENTRY_THINK * (base * 5) * dir;
      if (dir === 1 ? this.cur.x > this.goal.x : this.cur.x < this.goal.x) this.cur.x = this.goal.x;
      moved = true;
    }
    if (this.cur.y !== this.goal.y) {
      let dir = this.goal.y > this.cur.y ? 1 : -1;
      let dist = Math.abs(this.goal.y - this.cur.y);
      let reversed = false;
      if (dist > 180) { dist = 360 - dist; dir = -dir; reversed = true; }
      // (no enemy) speeds up far from the goal, slows down near it
      if (dist > 30) { if (this.turnRate < base * 10) this.turnRate += base; }
      else if (this.turnRate > base * 5) this.turnRate -= base;
      this.cur.y += SENTRY_THINK * this.turnRate * dir;
      // passed the goal: pegged to it
      if (dir === -1) { if ((!reversed && this.goal.y > this.cur.y) || (reversed && this.goal.y < this.cur.y)) this.cur.y = this.goal.y; }
      else if ((!reversed && this.goal.y < this.cur.y) || (reversed && this.goal.y > this.cur.y)) this.cur.y = this.goal.y;
      if (this.cur.y < 0) this.cur.y += 360;
      else if (this.cur.y >= 360) this.cur.y -= 360;
      if (dist < SENTRY_THINK * 0.5 * base) this.cur.y = this.goal.y;
      moved = true;
    }
    if (!moved || this.turnRate <= 0) this.turnRate = base * 5;
    return moved;
  }

  /** Its pose parameters as the server sets them: aim_pitch -pitch, aim_yaw -yaw (here in -180..180, the same turn). */
  pose(): { aim_pitch: number; aim_yaw: number } {
    const yaw = this.cur.y > 180 ? this.cur.y - 360 : this.cur.y;
    return { aim_pitch: -this.cur.x, aim_yaw: -yaw || 0 };
  }
}

/** The sound a searching sentry makes when it turns about, by its level (SentryRotate). */
export const sentryIdleSound = (level: number) => (level === 2 ? "Building_Sentrygun.Idle2" : level === 3 ? "Building_Sentrygun.Idle3" : "Building_Sentrygun.Idle");

/**
 * A teleporter's spin (DeterminePlaybackRate, its base object think every 0.1 s): up to full speed at half a unit a second while its other
 * end is ready (TELEPORTER_STATE_READY), down to a stop at a quarter a second once it is not, still if it never was.
 */
export function teleporterSpin(rate: number, ready: boolean, everReady: boolean, dt: number): number {
  if (ready) return Math.min(1, rate + 0.5 * dt);
  if (!everReady) return 0;
  return Math.max(0, rate - 0.25 * dt);
}

/**
 * Where a teleporter's arrow points (ShowDirectionArrow): its `direction` pose parameter, the turn to its other end against its facing,
 * flipped and backwards as the model wants it (anglemod(-yaw + 180)), here in -180..180. `left` / `forward`: the other end from this one,
 * along this one's left and its facing.
 */
export function teleporterDirection(left: number, forward: number): number {
  const yaw = (Math.atan2(left, forward) * 180) / Math.PI;
  const d = angleMod(-yaw + 180);
  return d > 180 ? d - 360 : d;
}

/** A wrench's hit on a building going up adds this to its build rate for a second (tf_construction_build_rate_multiplier). */
export const WRENCH_CONSTRUCTION_VALUE = 1.5;
/** A wrench repairs this much a hit (CTFWrench::GetRepairAmount), 3 health for each metal (Command_Repair's flRepairToMetalRatio). */
export const WRENCH_REPAIR = 100;
/** The metal a hit puts toward an upgrade (tf_obj_upgrade_per_hit), what a level costs (objects.txt UpgradeCost), how long it takes (UpgradeDuration). */
export const UPGRADE_PER_HIT = 25;
export const UPGRADE_COST = 200;
export const UPGRADE_DURATION = 1.5;

/** A building's health at a level (GetMaxHealthForCurrentLevel): 150 (a mini-sentry 100, SENTRYGUN_MINI_MAX_HEALTH), 1.2 times that each level up. */
export function buildingHealth(level: number, mini = false): number {
  if (mini) return 100;
  return Math.trunc(150 * Math.pow(1.2, Math.max(1, level) - 1));
}

/** Where a sentry aims from, over its origin (SetViewOffset: SENTRYGUN_EYE_OFFSET_LEVEL_1/2/3; a mini-sentry is a level 1 gun). */
export const sentryEyeHeight = (level: number, mini: boolean) => (mini || level <= 1 ? 32 : level === 2 ? 40 : 46);

/**
 * The pose parameters that aim a sentry from `from` at `to` (its model space: x its front, y its left, z up), as MoveTurret sets them
 * for the angles VectorAngles gives toward its target: aim_pitch the angle up, aim_yaw the turn to its right.
 */
export function sentryAimAt(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): { aim_yaw: number; aim_pitch: number } {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const deg = 180 / Math.PI;
  return { aim_yaw: -Math.atan2(dy, dx) * deg || 0, aim_pitch: Math.atan2(dz, Math.hypot(dx, dy)) * deg || 0 };
}

/** The way a sentry with those pose parameters looks, in its model space (a unit vector): the inverse of sentryAimAt. */
export function sentryAimDirection(aim: { aim_yaw: number; aim_pitch: number }): [number, number, number] {
  const r = Math.PI / 180, yaw = -aim.aim_yaw * r, pitch = aim.aim_pitch * r;
  return [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)];
}
