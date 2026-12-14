import * as THREE from "three";
import type { Actor } from "../actor";
import { particleSystemFile } from "../../api";
import { loadDefinitions } from "./assets";
import { buildDraws } from "./effects";
import { NativeSimulation } from "./native";
import type { ParticleDraw } from "./render";
import type { ParticleRopeDraw } from "./rope";

/** What a lane follows: a character (or its weapon) and where the particles of its system start (control point 0 and the hitboxes they spread over). */
export interface LaneTarget {
  actor: Actor;
  cp: () => THREE.Matrix4;
  boxes: () => number[][];
  /** The burst emitters of the system start again every `every` seconds, the first one `phase` seconds after it is bound (a muzzle flash per shot). */
  burst?: { every: number; phase: number };
  /** Control point 1 (the end of a beam), in the space of control point 0. */
  target?: () => number[];
  /** It is on the viewmodel now: drawn as the viewmodel is (its depth range, after it), as the game puts the local player's crit boost
   * effect in RENDER_GROUP_VIEW_MODEL_TRANSLUCENT. Else the viewmodel, drawn in front of everything, hides it. */
  viewmodel?: () => boolean;
  /** How fast it runs (1 as made; 2 twice as fast): a taunt maker's own particles say it. */
  timeScale?: number;
}

/**
 * One native particle helper for one condition system (peejar_drips, burningplayer_red, ...), built once and lent to a character for as long
 * as it is in the condition. Starting a helper costs far more than a frame (it loads the PCF and starts the engine's particle system), and
 * one per soaked character made a Jarate burst into a crowd stall; a lane is reused instead.
 */
export class ConditionLane {
  readonly group = new THREE.Group();
  target: LaneTarget | null = null;
  private releasing = false;
  private abandoned = false;
  private accumulated = 0;
  private disposed = false;
  private burstClock = 0;
  /** How long it has been let go and still not died out; past FADE_LIMIT it is put out at once (see expired). */
  private releasedFor = 0;
  /**
   * Put out: a system whose particles never die by themselves (an emitter that keeps them alive, a lifetime of none) would keep its lane
   * busy for good, still drawn where it was; such a lane is taken away and made anew when the system is wanted again.
   */
  expired = false;
  static readonly FADE_LIMIT = 6;

  /** The draws of its particles locked to control point 0: carried on to where it is now (see step). */
  private readonly lockedDraws: (ParticleDraw | ParticleRopeDraw)[];
  private constructor(readonly system: string, private readonly sim: NativeSimulation, private readonly draws: (ParticleDraw | ParticleRopeDraw)[]) {
    const locked = sim.lockedNodes();
    this.lockedDraws = draws.filter((draw) => locked.has(draw.simulation as never));
    this.group.matrixAutoUpdate = false;
    this.group.name = `Condition ${system}`;
    // (seen from the player's eyes only the crit boost's sparks show, and on the viewmodel's weapon: the rest is on his body)
    this.group.userData.hideFirstPerson = !system.startsWith("critgun_");
    this.group.visible = false;
    for (const draw of draws) { this.group.add(draw.mesh); this.viewmodelDepth(draw.mesh); }
  }

  /** While its target is on the viewmodel, the mesh is drawn in the viewmodel's depth range (0 to 0.1) and after it. */
  private viewmodelDepth(mesh: THREE.Object3D) {
    const lane = this;
    let order = mesh.renderOrder;
    const before = mesh.onBeforeRender, after = mesh.onAfterRender;
    let set = false;
    mesh.onBeforeRender = function (this: THREE.Object3D, ...args: Parameters<THREE.Object3D["onBeforeRender"]>) {
      before.apply(this, args);
      set = !!lane.target?.viewmodel?.() && (args[2] as THREE.PerspectiveCamera).isPerspectiveCamera === true;
      if (set) args[0].getContext().depthRange(0, 0.1);
    };
    mesh.onAfterRender = function (this: THREE.Object3D, ...args: Parameters<THREE.Object3D["onAfterRender"]>) {
      after.apply(this, args);
      if (set) { args[0].getContext().depthRange(0, 1); set = false; }
    };
    // (sorted after the viewmodel, which is drawn at 1000, while on it)
    Object.defineProperty(mesh, "renderOrder", { get: () => (lane.target?.viewmodel?.() ? 1001 : order), set: (v: number) => { order = v; }, configurable: true });
  }

  static async create(system: string, onError: (error: unknown) => void = console.error): Promise<ConditionLane> {
    const file = await particleSystemFile(system);
    const definitions = await loadDefinitions(file);
    const holder: { lane: ConditionLane | null } = { lane: null };
    const sim = await NativeSimulation.create(definitions, () => holder.lane?.target?.cp() ?? new THREE.Matrix4(), onError, file, system, () => holder.lane?.target?.boxes() ?? [], 0, [], [], 1, () => [], () => holder.lane?.target?.target?.() ?? []);
    if (!sim) throw new Error(`The native particle helper is required for ${system}`);
    try {
      const lane = new ConditionLane(system, sim, await buildDraws(sim));
      holder.lane = lane;
      sim.emission(2); // idle until a character is lent
      return lane;
    } catch (error) { sim.dispose(); throw error; }
  }

  get free() { return !this.target && !this.expired; }
  /** No particle is alive (a released lane is free again only then, so a new character never inherits the old one's drips). */
  private get idle() { return [...this.sim.walk()].every((node) => node.particles.length === 0); }

  bind(target: LaneTarget) {
    this.target = target;
    this.releasing = this.abandoned = false;
    this.releasedFor = 0;
    this.group.visible = true;
    this.burstClock = target.burst ? target.burst.every - target.burst.phase : 0;
    this.sim.emission(3);
  }

  /** The character left the condition: stop emitting and let what is in the air die out. */
  release() {
    if (!this.target || this.releasing) return;
    this.releasing = true;
    this.releasedFor = 0;
    this.sim.emission(2);
  }

  /** Gone at once, what is in the air too (a taunt's own particle changed or taken away in its editor). */
  cut() {
    this.expired = true;
    this.target = null;
    this.releasing = this.abandoned = false;
    this.group.visible = false;
    this.group.removeFromParent();
  }

  /** The character is gone: no longer attached to it (its group is going away), the rest of the particles die out unseen. */
  abandon() {
    if (!this.target) return;
    this.abandoned = true;
    this.target = { actor: this.target.actor, cp: () => new THREE.Matrix4(), boxes: () => [] };
    this.group.removeFromParent();
    this.release();
  }

  step(dt: number, camera: THREE.Camera) {
    if (this.disposed || !this.target) return;
    if (!this.abandoned) this.target.actor.attachParticles(this.group);
    const burst = this.target.burst;
    if (burst && !this.releasing && !this.abandoned) {
      this.burstClock += Math.min(dt, 0.1);
      while (this.burstClock >= burst.every) { this.burstClock -= burst.every; this.sim.emission(1); }
    }
    this.accumulated += Math.min(dt, 0.1) * Math.max(0, this.target.timeScale ?? 1);
    while (this.accumulated >= 1 / 60) { this.sim.step(1 / 60); this.accumulated -= 1 / 60; }
    if (this.releasing) this.releasedFor += dt;
    if (this.releasing && !this.idle && this.releasedFor > ConditionLane.FADE_LIMIT) { this.cut(); return; }
    if (this.releasing && this.idle) {
      this.target = null;
      this.releasing = this.abandoned = false;
      this.group.visible = false;
      this.group.removeFromParent();
      return;
    }
    if (this.abandoned) return;
    // the particles locked to what they're on (an eye, a hand) drawn where it is now, not where it was when the helper was asked: its
    // answer comes a frame or more late, and they'd trail the moving bone by that much (the game simulates them in the same frame)
    if (this.lockedDraws.length) {
      const drift = this.sim.driftFrame(_drift);
      for (const draw of this.lockedDraws) { draw.mesh.matrixAutoUpdate = false; draw.mesh.matrix.copy(drift); draw.mesh.matrixWorldNeedsUpdate = true; }
    }
    this.group.updateWorldMatrix(true, true);
    for (const draw of this.draws) draw.update(camera);
  }

  get needsSceneDepth(): boolean { return !!this.target && !this.abandoned && this.draws.some((draw) => draw.needsSceneDepth); }
  get needsSceneColor(): boolean { return !!this.target && !this.abandoned && this.draws.some((draw) => draw.needsSceneColor); }
  setSceneDepth(texture: THREE.Texture | null, camera: THREE.Camera, width: number, height: number, color: THREE.Texture | null = null) {
    for (const draw of this.draws) draw.setSceneDepth(texture, camera, width, height, color);
  }

  dispose() {
    this.disposed = true;
    this.sim.dispose();
    for (const draw of this.draws) draw.dispose();
    this.group.removeFromParent();
  }
}

const _drift = new THREE.Matrix4();

/** What a character wants running on it: a system, the lane target to start it with, and a key that says when the target changed (another weapon). */
export interface LaneWant {
  system: string;
  /** Tells two wants of the same system apart (one on each arm); the system when absent. */
  id?: string;
  key: string;
  target: () => LaneTarget;
}

/** The lanes of every condition system, and which character has which. */
export class ConditionParticles {
  /** Most helpers per system; a character that finds them all busy goes without particles (its look still changes). */
  static readonly MAX_LANES = 5;
  private readonly lanes = new Map<string, ConditionLane[]>();
  private readonly creating = new Map<string, number>();
  private readonly leases = new Map<Actor, Map<string, { lane: ConditionLane | null; key: string }>>();

  constructor(private readonly make: (system: string) => Promise<ConditionLane> = (system) => ConditionLane.create(system), private readonly onError: (error: unknown) => void = console.error, private readonly maxLanes = ConditionParticles.MAX_LANES) {}

  get all(): ConditionLane[] { return [...this.lanes.values()].flat(); }
  /** How many characters have particles right now. */
  get busy() { return this.all.filter((lane) => !lane.free).length; }

  private count(system: string) { return (this.lanes.get(system)?.length ?? 0) + (this.creating.get(system) ?? 0); }

  private build(system: string): Promise<ConditionLane> | null {
    if (this.count(system) >= this.maxLanes) return null;
    this.creating.set(system, (this.creating.get(system) ?? 0) + 1);
    return this.make(system).then((lane) => {
      this.creating.set(system, (this.creating.get(system) ?? 1) - 1);
      const list = this.lanes.get(system) ?? [];
      list.push(lane);
      this.lanes.set(system, list);
      return lane;
    }, (error) => {
      this.creating.set(system, (this.creating.get(system) ?? 1) - 1);
      throw error;
    });
  }

  /** Builds lanes ahead of the first burst (a throw is no time to start helpers). */
  warm(system: string, count: number) {
    for (let i = 0; i < count; i++) this.build(system)?.catch(this.onError);
  }

  /** Makes the character's particles what it `wants`: starts the ones it lacks, releases the ones it no longer is in. */
  /** `cut`: what it no longer wants is put out at once rather than left to die out. */
  sync(actor: Actor, wants: LaneWant[], cut = false) {
    let leases = this.leases.get(actor);
    if (!leases) this.leases.set(actor, (leases = new Map()));
    const mine = leases;
    const wanted = new Map(wants.map((w) => [w.id ?? w.system, w]));
    for (const [id, lease] of [...mine]) {
      if (wanted.get(id)?.key === lease.key) continue;
      mine.delete(id);
      if (cut) lease.lane?.cut(); else lease.lane?.release();
    }
    for (const want of wants) {
      const id = want.id ?? want.system;
      if (mine.has(id)) continue;
      const lane = this.lanes.get(want.system)?.find((l) => l.free);
      if (lane) { lane.bind(want.target()); mine.set(id, { lane, key: want.key }); continue; }
      const pending = this.build(want.system);
      if (!pending) continue; // every lane of the system is busy
      const lease = { lane: null as ConditionLane | null, key: want.key };
      mine.set(id, lease);
      pending.then((made) => {
        if (this.leases.get(actor)?.get(id) === lease) { lease.lane = made; made.bind(want.target()); }
      }).catch((error) => {
        if (this.leases.get(actor)?.get(id) === lease) mine.delete(id);
        this.onError(error);
      });
    }
  }

  /** The character is leaving the scene. */
  forget(actor: Actor) {
    for (const lease of this.leases.get(actor)?.values() ?? []) lease.lane?.abandon();
    this.leases.delete(actor);
  }

  step(dt: number, camera: THREE.Camera) {
    for (const lane of this.all) lane.step(dt, camera);
    // (the lanes put out are let go: a new one is made when their system is wanted again)
    for (const [system, list] of this.lanes) {
      if (!list.some((lane) => lane.expired)) continue;
      for (const lane of list) if (lane.expired) lane.dispose();
      const left = list.filter((lane) => !lane.expired);
      if (left.length) this.lanes.set(system, left); else this.lanes.delete(system);
    }
  }

  dispose() {
    for (const lane of this.all) lane.dispose();
    this.lanes.clear();
    this.leases.clear();
  }
}
