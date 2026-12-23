/**
 * The Grappling Hook as TF2 runs it (Source SDK 2013): the weapon (shared/tf/tf_weapon_grapplinghook.cpp CTFGrapplingHook: ItemPostFrame,
 * PrimaryAttack, OnHookReleased, SendWeaponAnim), its hook (server/tf/tf_projectile_arrow.cpp CTFProjectile_GrapplingHook: an arrow that
 * flies straight, latches onto what it strikes, is let go of when its owner or its player target dies) and the pull it puts on its owner
 * (shared/tf/tf_gamemovement.cpp CTFGameMovement::GrapplingHookMove, CheckJumpButton, GetAirSpeedCap; the move is in worldCollision.ts).
 *
 * Map units and axes (z up). No three.js: run by play.ts once a world tick, tested on its own.
 */

export type Vec3 = [number, number, number];

/** The game's convars (FCVAR_CHEAT defaults). */
export const GRAPPLE = {
  /** tf_grapplinghook_projectile_speed */
  projectileSpeed: 1500,
  /** tf_grapplinghook_max_distance: PrimaryAttack's look for something to hook. */
  maxDistance: 2000,
  /** tf_grapplinghook_fire_delay */
  fireDelay: 0.5,
  /** tf_grapplinghook_move_speed (also GetAirSpeedCap while hooked) */
  moveSpeed: 750,
  /** tf_grapplinghook_follow_distance */
  followDistance: 64,
  /** tf_grapplinghook_jump_up_speed */
  jumpUpSpeed: 375,
  /** CTFGrapplingHook::PrimaryAttack's vecOffset (CTFWeaponBaseGun::FireArrow's). */
  fireOffset: [23.5, -8, -3] as Vec3,
  /** HookLatchedThink's interval. */
  thinkInterval: 0.1,
  /** CheckSkyboxImpact: a hook into the sky fades out over a second. */
  skyFade: 1,
} as const;

/** What a hook latched onto: the world (where it stuck, the surface's normal), or a player (a character of the scene, by id). */
export type GrappleLatch = { kind: "world"; normal: Vec3 } | { kind: "player"; id: number };

export interface GrappleHook {
  /** Where the hook is (its origin: in the world, 3 units off the surface it struck). */
  pos: Vec3;
  /** Its direction of flight (normalised). */
  dir: Vec3;
  /** Seconds since it was fired. */
  age: number;
  latched: GrappleLatch | null;
  /** Struck the sky: seconds left until it is removed (FadeOut). */
  fading: number | null;
  /** When HookLatchedThink runs next. */
  nextThink: number;
}

/** The arms' grapple animations (ACT_GRAPPLE_*): each a one-shot that runs into its loop (fire into fire idle, pull start into pull idle). */
export type GrappleAnim = "draw" | "idle" | "fire" | "pullStart" | "pullEnd";

export type GrappleEvent =
  | { type: "deny" }
  | { type: "shoot"; from: Vec3; dir: Vec3 }
  | { type: "latch"; latch: GrappleLatch; at: Vec3 }
  | { type: "removed" }
  | { type: "anim"; anim: GrappleAnim };

/** What the hook needs of the map and the scene (map space). */
export interface GrappleWorld {
  /** A line through the world (MASK_SOLID): how far along it (0..1) it meets something, the point, the surface's normal, whether it is sky. */
  trace(start: Vec3, end: Vec3): { fraction: number; end: Vec3; normal: Vec3; sky: boolean };
  /** The first character other than the owner along a line, and where. */
  character?(start: Vec3, end: Vec3): { id: number; at: Vec3 } | null;
  /** Whether a character is there and alive. */
  alive?(id: number): boolean;
}

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: Vec3): Vec3 => { const l = len(a); return l > 0 ? scale(a, 1 / l) : [0, 0, 0]; };
const distSq = (a: Vec3, b: Vec3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
/** RemapValClamped */
const remapClamped = (v: number, a: number, b: number, c: number, d: number) => c + (d - c) * Math.min(1, Math.max(0, (v - a) / (b - a)));

/** Where the hook's target is for the pull: its centre (WorldSpaceCenter) and its origin; for a player, also where he is being pulled. */
export interface GrappleTargetPlace { center: Vec3; origin: Vec3; player: boolean; playerGrappleCenter?: Vec3 | null }

/**
 * CTFGameMovement::GrapplingHookMove's velocity (the simple one: tf_grapplinghook_use_acceleration 0): straight at the target's centre from
 * the player's, at the hook's speed or what reaches it this tick; at a player, `followDistance` short of him (or behind him along his own
 * pull); within 100 units of the target's origin slowed to nothing at 80 (the yoyo's damping). `maxSpeed`: 750, ×0.7 for the Heavy, ×0.7 for
 * a Pyro hooked into a player.
 */
export function grappleVelocity(feet: Vec3, center: Vec3, target: GrappleTargetPlace, maxSpeed: number, dt: number): Vec3 {
  let desired = sub(target.center, center);
  if (target.player) {
    if (target.playerGrappleCenter) desired = add(desired, norm(sub(target.playerGrappleCenter, target.center)), -GRAPPLE.followDistance);
    else desired = add(desired, norm(desired), -GRAPPLE.followDistance);
  }
  const dist = len(desired);
  let vel: Vec3 = dist > maxSpeed * dt ? scale(desired, maxSpeed / dist) : scale(desired, 1 / dt);
  const d2 = distSq(feet, target.origin);
  if (d2 < 10000) vel = scale(norm(vel), remapClamped(d2, 6400, 10000, 0, maxSpeed));
  return vel;
}

/** GrapplingHookMove's speed: tf_grapplinghook_move_speed, the Heavy's 0.7, a Pyro hooked into a player's 0.7 (no flag, no rune here). */
export function grappleMaxSpeed(gameClass: string, hookedToPlayer: boolean): number {
  if (gameClass === "heavy") return GRAPPLE.moveSpeed * 0.7;
  if (gameClass === "pyro" && hookedToPlayer) return GRAPPLE.moveSpeed * 0.7;
  return GRAPPLE.moveSpeed;
}

/**
 * The weapon and its hook. `postFrame` is CTFGrapplingHook::ItemPostFrame (run while it is the weapon out, after the tick's movement);
 * `stepHook` moves the hook and runs its think; `holster` / `deploy` are the switches away and back.
 */
export class GrapplingHook {
  hook: GrappleHook | null = null;
  /** m_flNextPrimaryAttack */
  nextAttack = 0;
  /** The arms' activity (GetActivity of the weapon's viewmodel). */
  activity: GrappleAnim = "draw";
  /** m_bReleasedAfterLatched: let go of while it held a player (that hook stays until the next shot). */
  releasedAfterLatched = false;
  /** The fire button was held last frame (the client's bFired: its deny sound once a press). */
  private wasAttacking = false;
  time = 0;

  /** Its target (GetGrapplingHookTarget): the hook once it latched, else nothing. */
  get latched(): GrappleLatch | null { return this.hook?.fading === null ? this.hook.latched : null; }

  /** Taken out (Deploy): any hook of it removed; the draw. */
  deploy(): GrappleEvent[] {
    const events: GrappleEvent[] = [];
    this.remove(events);
    this.releasedAfterLatched = false;
    this.activity = "draw";
    events.push({ type: "anim", anim: "draw" });
    return events;
  }

  /** Put away (Holster): its hook removed unless it holds a player. */
  holster(): GrappleEvent[] {
    const events: GrappleEvent[] = [];
    if (this.latched?.kind !== "player") this.remove(events);
    this.releasedAfterLatched = this.latched?.kind === "player";
    this.wasAttacking = false;
    return events;
  }

  /** The owner died or Play mode ended: everything let go (HookLatchedThink's dead owner). */
  reset(): GrappleEvent[] {
    const events: GrappleEvent[] = [];
    this.remove(events);
    this.releasedAfterLatched = false;
    this.wasAttacking = false;
    return events;
  }

  private remove(events: GrappleEvent[]) {
    if (!this.hook) return;
    this.hook = null;
    events.push({ type: "removed" });
  }

  /**
   * ItemPostFrame: fire held (or the action key) and not jumping off a latched hook: PrimaryAttack, and the arms pulling, firing or idle;
   * else the hook let go of (OnHookReleased, forced by a jump while latched, which also holds the next shot off by the fire delay).
   * `from` / `dir`: where the hook leaves from and the way it goes (GetProjectileFireSetup).
   */
  postFrame(now: number, input: { attack: boolean; jump: boolean; stunned?: boolean }, from: Vec3, dir: Vec3, world: GrappleWorld): GrappleEvent[] {
    this.time = now;
    const events: GrappleEvent[] = [];
    const forceRelease = !!this.latched && input.jump;
    if (!forceRelease && input.attack) {
      this.primaryAttack(now, from, dir, world, events, !this.wasAttacking, !!input.stunned);
      this.wasAttacking = true;
      if (this.latched) this.send("pull", events);
      else if (this.hook) this.send("primary", events);
      else this.send("idle", events);
    } else {
      this.wasAttacking = false;
      this.release(now, forceRelease, events);
    }
    return events;
  }

  private primaryAttack(now: number, from: Vec3, dir: Vec3, world: GrappleWorld, events: GrappleEvent[], pressed: boolean, stunned: boolean) {
    // (unlatched from a player it was let go of: that hook goes before a new one)
    if (this.releasedAfterLatched) { this.remove(events); this.releasedAfterLatched = false; }
    if (this.hook) return;
    if (this.nextAttack > now) return;
    if (stunned) return;
    // (aimed at nothing within reach, or at the sky: no shot, and the deny sound once a press, as the client plays it)
    const tr = world.trace(from, add(from, dir, GRAPPLE.maxDistance));
    if (tr.fraction >= 1 || tr.sky) {
      if (pressed) events.push({ type: "deny" });
      return;
    }
    this.hook = { pos: [...from], dir: norm(dir), age: 0, latched: null, fading: null, nextThink: 0 };
    events.push({ type: "shoot", from: [...from], dir: norm(dir) });
    this.nextAttack = now + GRAPPLE.fireDelay;
  }

  /** OnHookReleased: the hook removed (unless it holds a player and this is not forced), the arms' pull end, the delay after a forced one. */
  private release(now: number, force: boolean, events: GrappleEvent[]) {
    if (force || this.latched?.kind !== "player") this.remove(events);
    this.releasedAfterLatched = this.latched?.kind === "player";
    if (this.activity !== "draw" && this.activity !== "idle" && this.activity !== "pullEnd") this.send("pullEnd", events);
    if (force) this.nextAttack = now + GRAPPLE.fireDelay;
  }

  /**
   * SendWeaponAnim as the hook overrides it: hooked, the pull (its start, then its idle loop); firing, the fire (its start into its idle);
   * otherwise the pull's end after a pull, else the idle. The starts run into their loops on the arms by themselves (their timers).
   */
  private send(want: "pull" | "primary" | "idle" | "pullEnd", events: GrappleEvent[]) {
    let anim: GrappleAnim;
    if (this.latched) {
      if (this.activity === "pullStart") return;
      anim = "pullStart";
    } else if (want === "primary") {
      if (this.activity === "fire") return;
      anim = "fire";
    } else if (this.activity === "pullStart") anim = "pullEnd";
    else if (this.activity === "idle") return;
    else anim = "idle";
    this.activity = anim;
    events.push({ type: "anim", anim });
  }

  /**
   * The hook this tick: flying straight at its speed (MOVETYPE_FLY), striking the first character or the world; the sky fades it out;
   * latched, its think every 0.1 s lets it go when its owner or its player is dead or gone. `ownerAlive`: the owner.
   */
  stepHook(now: number, dt: number, world: GrappleWorld, ownerAlive: boolean): GrappleEvent[] {
    this.time = now;
    const events: GrappleEvent[] = [];
    const h = this.hook;
    if (!h) return events;
    h.age += dt;
    if (h.fading !== null) {
      if ((h.fading -= dt) <= 0) this.remove(events);
      return events;
    }
    if (h.latched) {
      if (this.time + 1e-9 >= h.nextThink) {
        h.nextThink = this.time + GRAPPLE.thinkInterval;
        if (!ownerAlive || (h.latched.kind === "player" && !(world.alive?.(h.latched.id) ?? false))) this.remove(events);
      }
      return events;
    }
    const to = add(h.pos, h.dir, GRAPPLE.projectileSpeed * dt);
    const tr = world.trace(h.pos, to);
    const hit = world.character?.(h.pos, tr.fraction < 1 ? tr.end : to) ?? null;
    if (hit) {
      // (HookTarget on a player: it follows him, the flesh sounds)
      h.pos = [...hit.at];
      h.latched = { kind: "player", id: hit.id };
      h.nextThink = this.time + GRAPPLE.thinkInterval;
      events.push({ type: "latch", latch: h.latched, at: [...h.pos] });
      return events;
    }
    if (tr.fraction < 1) {
      if (tr.sky) {
        // (CheckSkyboxImpact: into the sky, it goes away soon)
        h.pos = [...tr.end];
        h.fading = GRAPPLE.skyFade;
        return events;
      }
      // (into the world: it stays there, turned to face into the surface, 3 units out of it)
      h.pos = add(tr.end, tr.normal, 3);
      h.latched = { kind: "world", normal: [...tr.normal] };
      h.nextThink = this.time + GRAPPLE.thinkInterval;
      events.push({ type: "latch", latch: h.latched, at: [...h.pos] });
      return events;
    }
    h.pos = to;
    return events;
  }
}
