import * as THREE from "three";
import { particleSystemFile } from "../../api";
import { loadDefinitions } from "./assets";
import { buildDraws } from "./effects";
import { NativeSimulation, nativeControlPoint } from "./native";
import type { ParticleDraw } from "./render";
import type { ParticleRopeDraw } from "./rope";

/**
 * One particle system stamped again and again where things happen and left there to play out: the Halloween footprints of every step, an
 * Exorcism's ghosts. One helper with a slot for each stamp (as a weapon's projectile bursts are made: a slot's command 1 makes its effect
 * anew where its control point is), the oldest slot taken for the next; a lane of its own for each would run out of helpers and stop.
 */
export class SpellStamps {
  readonly group = new THREE.Group();
  private readonly slots: { matrix: THREE.Matrix4; action: number }[];
  private next = 0;
  private accumulated = 0;
  private disposed = false;
  /** Control point 1 for all of them (the footprints' colour). */
  private cp1: number[] = [];

  private constructor(readonly system: string, private readonly sim: NativeSimulation, private readonly draws: (ParticleDraw | ParticleRopeDraw)[], slots: { matrix: THREE.Matrix4; action: number }[]) {
    this.slots = slots;
    this.group.matrixAutoUpdate = false;
    this.group.name = `Spell ${system}`;
    for (const draw of draws) this.group.add(draw.mesh);
  }

  static async create(system: string, count = 24): Promise<SpellStamps> {
    const file = await particleSystemFile(system);
    const definitions = await loadDefinitions(file);
    const slots = Array.from({ length: count }, () => ({ matrix: new THREE.Matrix4(), action: 0 }));
    const holder: { stamps: SpellStamps | null } = { stamps: null };
    const sim = await NativeSimulation.create(definitions, () => new THREE.Matrix4(), console.error, file, system, () => [], 0, [], [], count,
      () => slots.map((slot) => { const row = [...nativeControlPoint(slot.matrix), slot.action]; slot.action = 0; return row; }),
      () => holder.stamps?.cp1 ?? []);
    if (!sim) throw new Error(`The native particle helper is required for ${system}`);
    try {
      const stamps = new SpellStamps(system, sim, await buildDraws(sim), slots);
      holder.stamps = stamps;
      return stamps;
    } catch (error) { sim.dispose(); throw error; }
  }

  /** Starts the system anew at a frame (the scene's space: the group sits in the scene as it is), its control point 1 at `cp1`. */
  stamp(frame: THREE.Matrix4, cp1?: number[]) {
    const slot = this.slots[this.next];
    this.next = (this.next + 1) % this.slots.length;
    slot.matrix.copy(frame);
    slot.action = 1;
    if (cp1) this.cp1 = cp1;
  }

  step(dt: number, camera: THREE.Camera) {
    if (this.disposed) return;
    this.accumulated += Math.min(dt, 0.1);
    while (this.accumulated >= 1 / 60) { this.sim.step(1 / 60); this.accumulated -= 1 / 60; }
    this.group.updateWorldMatrix(true, true);
    for (const draw of this.draws) draw.update(camera);
  }

  get needsSceneDepth(): boolean { return this.draws.some((draw) => draw.needsSceneDepth); }
  get needsSceneColor(): boolean { return this.draws.some((draw) => draw.needsSceneColor); }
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
