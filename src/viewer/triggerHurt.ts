/**
 * The map's hazards and spawning for the player in Play mode, as the game runs them: the `trigger_hurt`s (CTriggerHurt, triggers.cpp)
 * that hurt whoever touches them (the pits, the saws, the train tracks), and where a dead player comes back (CTFPlayer::
 * EntSelectSpawnPoint) and when (CTeamplayRoundBasedRules::GetMinTimeWhenPlayerMaySpawn). No three.js here: map units, Source space.
 */

export type V3 = [number, number, number];

/** A trigger_hurt as the map reader gives it (see source-formats' MapHurt). */
export interface HurtJson {
  min: V3;
  max: V3;
  /** Each brush: the planes it is inside of (normal, distance). */
  brushes: [number, number, number, number][][];
  /** A second: half of it every half second. */
  damage: number;
  damageType: number;
  damageCap: number;
  doubling: boolean;
  noForce: boolean;
  /** Whether its filter lets it hurt RED, BLU. */
  teams: [boolean, boolean];
}

/** A resupply locker's zone as the map reader gives it (see source-formats' MapRegen). */
export interface RegenJson {
  min: V3;
  max: V3;
  brushes: [number, number, number, number][][];
  /** The team it serves: 0 both, 2 RED, 3 BLU (its TeamNum). */
  team: number;
  /** The locker prop it opens (`associatedmodel`), lower case. */
  model: string | null;
  /** Off as the map starts (StartDisabled). */
  disabled: boolean;
}

/** The player's collision hull around its feet (tf_gamerules.cpp g_TFViewVectors: VEC_HULL, VEC_DUCK_HULL). */
export function playerHull(feet: V3, ducked: boolean): { min: V3; max: V3 } {
  return { min: [feet[0] - 24, feet[1] - 24, feet[2]], max: [feet[0] + 24, feet[1] + 24, feet[2] + (ducked ? 62 : 82)] };
}

/** Whether a box reaches into a brush (inside all of its planes; its bevels make the box test exact at the edges). */
export function boxInBrush(min: V3, max: V3, planes: readonly (readonly number[])[]): boolean {
  const c = [0, 1, 2].map((i) => (min[i] + max[i]) / 2), h = [0, 1, 2].map((i) => (max[i] - min[i]) / 2);
  for (const [nx, ny, nz, d] of planes) {
    // (the box's nearest corner to the plane's inside)
    const near = nx * c[0] + ny * c[1] + nz * c[2] - (Math.abs(nx) * h[0] + Math.abs(ny) * h[1] + Math.abs(nz) * h[2]);
    if (near >= d) return false;
  }
  return true;
}

/** Whether a box touches a trigger: its bounds, then its brushes (the box alone when it has none). */
export function boxTouches(min: V3, max: V3, hurt: Pick<HurtJson, "min" | "max" | "brushes">): boolean {
  for (let i = 0; i < 3; i++) if (max[i] <= hurt.min[i] || min[i] >= hurt.max[i]) return false;
  return !hurt.brushes.length || hurt.brushes.some((b) => boxInBrush(min, max, b));
}

/** Half a second: how often a trigger_hurt hurts what is in it (HurtThink), and how much of its damage a second it does then. */
const THINK = 0.5;
/** How long a doubling trigger must hurt nobody before its damage goes back (TRIGGER_HURT_FORGIVE_TIME). */
const FORGIVE = 3;

export interface HurtHit {
  /** Its damage this time. */
  damage: number;
  /** The middle of the trigger, and the point of the player nearest it (CTriggerHurt::HurtEntity's damage position). */
  center: V3;
  point: V3;
  noForce: boolean;
}

/**
 * The trigger_hurts as they think: touching one starts its think at once (Touch: SetNextThink(curtime)), which hurts those touching it
 * by half its damage (HurtAllTouchers(0.5)) and thinks again half a second later while it hurt someone, and stops when it did not.
 */
export class TriggerHurts {
  private readonly state: { next: number | null; damage: number; resetAt: number }[];
  constructor(readonly hurts: HurtJson[]) {
    this.state = hurts.map((h) => ({ next: null, damage: h.damage, resetAt: 0 }));
  }
  /** Back to how the map starts (a new life, a new Play session). */
  reset() {
    this.hurts.forEach((h, i) => Object.assign(this.state[i], { next: null, damage: h.damage, resetAt: 0 }));
  }
  /**
   * What hurts the player at time `now` (seconds), standing in `hull` (map units), of `team` (2 RED, 3 BLU); a dead player is not
   * asked (PassesTriggerFilters: !IsAlive).
   */
  step(now: number, hull: { min: V3; max: V3 }, team: 2 | 3): HurtHit[] {
    const out: HurtHit[] = [];
    this.hurts.forEach((h, i) => {
      const s = this.state[i];
      const touching = boxTouches(hull.min, hull.max, h) && h.teams[team - 2];
      if (touching && s.next === null) s.next = now;
      // (each think due by now, in order: a slow frame does not skip one)
      for (let guard = 0; s.next !== null && now >= s.next && guard < 8; guard++) {
        const at = s.next;
        let hurt = 0;
        if (touching) {
          const center: V3 = [0, 1, 2].map((k) => (h.min[k] + h.max[k]) / 2) as V3;
          const point = [0, 1, 2].map((k) => Math.max(hull.min[k], Math.min(hull.max[k], center[k]))) as V3;
          out.push({ damage: s.damage * THINK, center, point, noForce: h.noForce });
          hurt = 1;
        }
        if (h.doubling) {
          if (!hurt) { if (at > s.resetAt) s.damage = h.damage; }
          else { s.damage = Math.min(s.damage * 2, h.damageCap); s.resetAt = at + FORGIVE; }
        }
        s.next = hurt ? at + THINK : null;
      }
    });
    return out;
  }
}

/** A spawn point as the map reader gives it. */
export interface SpawnJson {
  origin: V3;
  yaw: number;
  team: number;
  disabled?: boolean;
  classes?: number;
  summary?: boolean;
}

/** The classes' numbers in the game (TF_CLASS_SCOUT 1 .. TF_CLASS_ENGINEER 9): a spawn point's flags have bit `number - 1` for each. */
const CLASS_NUMBER: Record<string, number> = { scout: 1, sniper: 2, soldier: 3, demoman: 4, medic: 5, heavy: 6, heavyweapons: 6, pyro: 7, spy: 8, engineer: 9 };

/**
 * The spawn point a player of `team` (2 RED, 3 BLU) and class comes back on (CTFPlayer::SelectSpawnSpotByType): from the one after the
 * team's last, the first that is its team's, on, not kept for the match summary, not at the map's origin, for its class (when the map
 * gives classes), and with nobody standing in it (`occupied`); then without the class, then with others in the way. Null: none.
 */
export function pickSpawn(spawns: readonly SpawnJson[], team: number, cls: string, last: number | null, occupied: (index: number) => boolean): number | null {
  if (!spawns.length) return null;
  const bit = 1 << ((CLASS_NUMBER[cls] ?? 1) - 1);
  const start = last === null ? 0 : (last + 1) % spawns.length;
  const valid = (s: SpawnJson) => s.team === team && !s.disabled && !s.summary && (s.origin[0] || s.origin[1] || s.origin[2]);
  for (const [byClass, ignorePlayers] of [[true, false], [false, false], [false, true]] as const) {
    for (let k = 0; k < spawns.length; k++) {
      const i = (start + k) % spawns.length, s = spawns[i];
      if (!valid(s)) continue;
      if (byClass && s.classes && !(s.classes & bit)) continue;
      if (!ignorePlayers && occupied(i)) continue;
      return i;
    }
  }
  return null;
}

/**
 * How long after dying a player comes back (GetMinTimeWhenPlayerMaySpawn): the death and the freeze cam (2 s, then spec_freeze_traveltime
 * 0.4 and spec_freeze_time 4), and with respawn times on, one whole respawn wave of its team (mp_respawnwavetime 10, unscaled).
 */
export function respawnDelay(waves: boolean): number {
  return 2 + 0.4 + 4 + (waves ? 10 : 0);
}
