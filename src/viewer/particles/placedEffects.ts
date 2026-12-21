/**
 * Particle systems placed in the scene by hand (Add → Effect): each one runs on its own particle helper, at the origin of its own group,
 * and the group carries it where it was put, turned and sized as it was set (Source space under the group, the viewer's around it). It runs
 * at its speed, can be held still, and an effect that has died out starts again when it loops.
 */
import * as THREE from "three";
import { particleSystemFile } from "../../api";
import { SOURCE_TO_VIEWER } from "../animator";
import { loadDefinitions } from "./assets";
import { buildDraws } from "./effects";
import { NativeSimulation } from "./native";
import type { ParticleDraw } from "./render";
import type { ParticleRopeDraw } from "./rope";

/** One effect in the scene, as it is saved. */
export interface PlacedEffect {
  id: string;
  name: string;
  /** The particle system (by its name in the game's particles/*.pcf). */
  system: string;
  /** Where it is, in the view's space (Source units, the view's axes: y up). */
  position: [number, number, number];
  /** Its turn, degrees about the view's x, y and z. */
  rotation: [number, number, number];
  /** How big it is drawn (1: as made). */
  scale: number;
  /** How fast it runs (1: as made). */
  speed: number;
  /** It starts again once it has died out (a one-shot effect played over and over). */
  loop: boolean;
  /** Held still where it is. */
  paused?: boolean;
  /** Held still at this moment of its run (seconds from its start, its own time): the frame picked on its timeline. */
  holdAt?: number;
  /** Not drawn (and not run). */
  hidden?: boolean;
  /** The outliner folder it is in. */
  group?: string;
  /** Carried by a character or prop (by its id), on one of its bones: its place and turn are then the bone's own (see attachedFrame). */
  attach?: { to: number; bone: string };
}

/** At most this many effects run at a time (each takes a particle helper; the helpers are shared with the characters' effects). */
export const MAX_PLACED_EFFECTS = 12;

type Draw = ParticleDraw | ParticleRopeDraw;

interface Running {
  effect: PlacedEffect;
  group: THREE.Group;
  sim: NativeSimulation | null;
  draws: Draw[];
  accumulated: number;
  /** How long it has run, and how long it has had no particles (seconds of its own time). */
  age: number;
  empty: number;
  /** Made anew (its system changed, or Restart): the one being made, so an older making that ends late is dropped. */
  making: number;
  /** A making is under way (a moment picked while one runs waits for it, then the last one picked is made). */
  busy?: boolean;
  again?: boolean;
  /** How long one run of it lasted before it started again (seconds of its own time): its timeline's length. */
  length?: number;
  error?: string;
}

const _euler = new THREE.Euler(), _quat = new THREE.Quaternion(), _pos = new THREE.Vector3(), _scale = new THREE.Vector3();

/** The group's matrix for an effect: its place, turn and size in the view, around Source space. */
export function effectMatrix(e: Pick<PlacedEffect, "position" | "rotation" | "scale">, out = new THREE.Matrix4()): THREE.Matrix4 {
  _euler.set(...(e.rotation.map((d) => (d * Math.PI) / 180) as [number, number, number]));
  _quat.setFromEuler(_euler);
  const s = Math.max(0.01, e.scale);
  return out.compose(_pos.fromArray(e.position), _quat, _scale.set(s, s, s)).multiply(SOURCE_TO_VIEWER);
}

export class PlacedEffects {
  readonly group = new THREE.Group();
  private readonly running = new Map<string, Running>();
  private makes = 0;
  /** Something went wrong with an effect (its system missing, no helper left). */
  onError: (id: string, error: string) => void = () => {};
  /** Where an attached effect's bone is in the view now (null: what it is on is gone). */
  frameOf: (effect: PlacedEffect) => THREE.Matrix4 | null = () => null;

  /** Where an effect is in the view now (its place and turn, no size): its own, or its bone's times its own. */
  worldOf(id: string): THREE.Matrix4 | null {
    const r = this.running.get(id);
    const e = r?.effect;
    if (!e) return null;
    const own = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(e.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(e.rotation.map((d) => (d * Math.PI) / 180) as [number, number, number]))), new THREE.Vector3(1, 1, 1));
    if (!e.attach) return own;
    const frame = this.frameOf(e);
    return frame ? frame.multiply(own) : null;
  }

  constructor() {
    this.group.name = "Placed effects";
  }

  /** The effects of the scene now: new ones start, changed ones follow (a new system starts again), gone ones stop. */
  sync(list: readonly PlacedEffect[]) {
    const ids = new Set(list.map((e) => e.id));
    for (const [id, r] of [...this.running]) if (!ids.has(id)) this.stop(id, r);
    for (const effect of list) {
      const r = this.running.get(effect.id);
      if (!r) { this.start(effect); continue; }
      const systemChanged = r.effect.system !== effect.system;
      r.effect = { ...effect };
      this.place(r);
      if (systemChanged) { r.length = undefined; void this.make(r); }
      // (held at another moment of its timeline: run again from its start up to it)
      else if (this.wantsSeek(r)) void this.make(r);
    }
  }

  /** Held at a moment it is not at now. */
  private wantsSeek(r: Running): boolean {
    const t = r.effect.holdAt;
    return !!r.effect.paused && t !== undefined && Math.abs(t - r.age) > 0.5 / 60;
  }

  /** How far into its run an effect is (seconds), and how long a run of it is (null until it has died out once). */
  time(id: string): { now: number; length: number | null } | null {
    const r = this.running.get(id);
    if (!r) return null;
    return { now: r.effect.paused && r.effect.holdAt !== undefined ? r.effect.holdAt : r.age, length: r.length ?? null };
  }

  /** Starts an effect again from nothing. */
  restart(id: string) {
    const r = this.running.get(id);
    if (r) void this.make(r);
  }

  /** Whether an effect could not run, and why. */
  problem(id: string): string | undefined {
    return this.running.get(id)?.error;
  }

  private start(effect: PlacedEffect) {
    if (this.running.size >= MAX_PLACED_EFFECTS) {
      this.onError(effect.id, `At most ${MAX_PLACED_EFFECTS} placed effects run at a time.`);
      return;
    }
    const group = new THREE.Group();
    group.name = `Effect ${effect.system}`;
    group.matrixAutoUpdate = false;
    this.group.add(group);
    const r: Running = { effect: { ...effect }, group, sim: null, draws: [], accumulated: 0, age: 0, empty: 0, making: 0 };
    this.running.set(effect.id, r);
    this.place(r);
    void this.make(r);
  }

  private place(r: Running) {
    effectMatrix(r.effect, r.group.matrix);
    let on = true;
    if (r.effect.attach) {
      // (on what carries it, as that moves; hidden while that is gone)
      const frame = this.frameOf(r.effect);
      if (frame) r.group.matrix.premultiply(frame); else on = false;
    }
    r.group.matrixWorldNeedsUpdate = true;
    r.group.visible = !r.effect.hidden && on;
  }

  /** (Re)makes an effect's simulation and draws. */
  private async make(r: Running) {
    // (one at a time: scrubbing its timeline asks for many; the last one asked for is made after the one running)
    if (r.busy) { r.again = true; return; }
    r.busy = true;
    try { await this.makeOnce(r); }
    finally { r.busy = false; }
    if (r.again && this.running.get(r.effect.id) === r) { r.again = false; void this.make(r); }
  }
  private async makeOnce(r: Running) {
    const ticket = (r.making = ++this.makes);
    // (the one shown stays until the new one is ready: no blink while a timeline is scrubbed)
    r.error = undefined;
    try {
      const system = r.effect.system;
      const file = await particleSystemFile(system);
      const definitions = await loadDefinitions(file);
      const at = new THREE.Matrix4();
      const sim = await NativeSimulation.create(definitions, () => at, (error) => { r.error = String(error); this.onError(r.effect.id, r.error); }, file, system);
      if (!sim) throw new Error("The particle helper is not available.");
      if (r.making !== ticket || !this.running.has(r.effect.id)) { sim.dispose(); return; }
      const draws = await buildDraws(sim);
      if (r.making !== ticket || !this.running.has(r.effect.id)) { sim.dispose(); for (const d of draws) d.dispose(); return; }
      sim.emission(3);
      // (held at a moment of its run: run up to it before it is shown)
      const hold = r.effect.paused ? r.effect.holdAt ?? 0 : 0;
      if (hold > 0) await sim.advance(hold);
      if (r.making !== ticket || !this.running.has(r.effect.id)) { sim.dispose(); for (const d of draws) d.dispose(); return; }
      this.clear(r);
      for (const d of draws) r.group.add(d.mesh);
      r.sim = sim;
      r.draws = draws;
      r.age = hold;
      r.empty = r.accumulated = 0;
    } catch (err) {
      if (r.making !== ticket) return;
      this.clear(r);
      r.error = err instanceof Error ? err.message : String(err);
      this.onError(r.effect.id, r.error);
    }
  }

  private clear(r: Running) {
    r.sim?.dispose();
    for (const d of r.draws) { d.mesh.removeFromParent(); d.dispose(); }
    r.sim = null;
    r.draws = [];
  }

  private stop(id: string, r: Running) {
    r.making = -1;
    this.clear(r);
    r.group.removeFromParent();
    this.running.delete(id);
  }

  step(dt: number, camera: THREE.Camera) {
    for (const r of this.running.values()) {
      if (r.effect.attach) this.place(r);
      if (!r.sim || r.effect.hidden) continue;
      if (!r.effect.paused) {
        r.accumulated += Math.min(dt, 0.1) * Math.max(0, r.effect.speed);
        while (r.accumulated >= 1 / 60) {
          r.sim.step(1 / 60);
          r.accumulated -= 1 / 60;
          r.age += 1 / 60;
        }
        // (a one-shot effect that has died out: a looping one fires again, after a breath)
        let alive = false;
        for (const node of r.sim.walk()) if (node.particles.length) { alive = true; break; }
        r.empty = alive ? 0 : r.empty + Math.min(dt, 0.1) * Math.max(0, r.effect.speed);
        if (r.effect.loop && r.age > 0.5 && r.empty > 0.4) { r.length = r.age; r.sim.emission(1); r.sim.emission(3); r.empty = 0; r.age = 0; }
        else if (!r.effect.loop && r.age > 0.5 && r.empty > 0.4 && r.length === undefined) r.length = r.age;
      }
      for (const d of r.draws) d.update(camera);
    }
  }

  private shown(d: Draw): d is ParticleDraw { return "source" in d && d.mesh.visible; }
  get needsSceneDepth(): boolean { return [...this.running.values()].some((r) => !r.effect.hidden && r.draws.some((d) => this.shown(d) && d.needsSceneDepth)); }
  get needsSceneColor(): boolean { return [...this.running.values()].some((r) => !r.effect.hidden && r.draws.some((d) => this.shown(d) && d.needsSceneColor)); }
  setSceneDepth(texture: THREE.Texture | null, camera: THREE.Camera, width: number, height: number, color: THREE.Texture | null = null) {
    for (const r of this.running.values()) for (const d of r.draws) d.setSceneDepth(texture, camera, width, height, color);
  }

  dispose() {
    for (const [id, r] of [...this.running]) this.stop(id, r);
    this.group.removeFromParent();
  }
}
