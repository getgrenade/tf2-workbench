/**
 * A map's own particle systems: the info_particle_system entities that start active (CParticleSystem::Activate), each at its place and
 * turn, with the control points it names. The systems of the same name with no control points of their own run as the slots of one helper
 * (the helper's processes are few); the rest run one each. Drawn in the map's units (a group under the map's), stepped at 60 a second.
 */
import * as THREE from "three";
import { particleSystemFile } from "../../api";
import { loadDefinitions } from "./assets";
import { buildDraws } from "./effects";
import { NativeSimulation, nativeControlPoint } from "./native";
import type { ParticleDraw } from "./render";
import type { ParticleRopeDraw } from "./rope";

export interface MapParticleJson {
  system: string;
  origin: [number, number, number];
  angles: [number, number, number];
  controlPoints: ([number, number, number] | null)[];
}

/** At most this many helpers for a map (the helper's pool is shared with the characters' effects: 32 in all). */
const MAX_SIMS = 16;

/** AngleMatrix: forward, left, up as the columns, the origin as the translation (Source space). */
function placement(origin: [number, number, number], angles: [number, number, number]): THREE.Matrix4 {
  const [p, y, r] = angles.map((a) => (a * Math.PI) / 180);
  const sp = Math.sin(p), cp = Math.cos(p), sy = Math.sin(y), cy = Math.cos(y), sr = Math.sin(r), cr = Math.cos(r);
  const forward = new THREE.Vector3(cp * cy, cp * sy, -sp);
  const left = new THREE.Vector3(sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, sr * cp);
  const up = new THREE.Vector3(cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp);
  return new THREE.Matrix4().makeBasis(forward, left, up).setPosition(origin[0], origin[1], origin[2]);
}

interface Running {
  sim: NativeSimulation;
  draws: (ParticleDraw | ParticleRopeDraw)[];
  /** Whether the slots are still to be started (command 1) on the next step. */
  holder: { start: boolean };
}

export class MapParticles {
  readonly group = new THREE.Group();
  private readonly running: Running[] = [];
  private accumulated = 0;
  private disposed = false;

  constructor(parent: THREE.Object3D) {
    this.group.name = "Map particles";
    parent.add(this.group);
  }

  /** Starts the map's systems (`near`: a point to keep the nearest ones when there are more than the helpers allow). */
  async load(list: MapParticleJson[], near: [number, number, number] | null) {
    const dist = (p: MapParticleJson) => (near ? Math.hypot(p.origin[0] - near[0], p.origin[1] - near[1], p.origin[2] - near[2]) : 0);
    // (the ones of a system with no control points of their own share one helper; the others are one each)
    const shared = new Map<string, MapParticleJson[]>();
    const single: MapParticleJson[][] = [];
    for (const p of list) {
      if (p.controlPoints.some((c) => c)) single.push([p]);
      else {
        const k = p.system.toLowerCase();
        shared.set(k, [...(shared.get(k) ?? []), p]);
      }
    }
    const groups = [...[...shared.values()].flatMap((g) => {
      const out: MapParticleJson[][] = [];
      for (let i = 0; i < g.length; i += 32) out.push(g.slice(i, i + 32));
      return out;
    }), ...single].sort((a, b) => Math.min(...a.map(dist)) - Math.min(...b.map(dist))).slice(0, MAX_SIMS);
    for (const g of groups) {
      if (this.disposed) return;
      try { await this.start(g); } catch (err) { console.warn(`map particle ${g[0].system}`, err); }
    }
  }

  private async start(g: MapParticleJson[]) {
    const system = g[0].system;
    const file = await particleSystemFile(system);
    const definitions = await loadDefinitions(file);
    const frames = g.map((p) => placement(p.origin, p.angles));
    const slots = g.length;
    const holder = { start: true };
    // (control points 1.. where the entities they name are)
    const cps = g[0].controlPoints;
    const target = () => cps.flatMap((c) => c ? [...c] : [...g[0].origin]);
    const sim = await NativeSimulation.create(definitions, () => frames[0], console.error, file, system, () => [], 0, [], [], slots,
      () => {
        if (slots <= 1) return [];
        const rows = frames.map((m) => [...nativeControlPoint(m), holder.start ? 1 : 0]);
        holder.start = false;
        return rows;
      },
      slots > 1 ? () => [] : target);
    if (!sim) return;
    if (this.disposed) { sim.dispose(); return; }
    const draws = await buildDraws(sim);
    for (const d of draws) this.group.add(d.mesh);
    sim.emission(3);
    this.running.push({ sim, draws, holder });
  }

  step(dt: number, camera: THREE.Camera) {
    if (this.disposed || !this.running.length) return;
    this.accumulated += Math.min(dt, 0.1);
    while (this.accumulated >= 1 / 60) {
      for (const r of this.running) r.sim.step(1 / 60);
      this.accumulated -= 1 / 60;
    }
    this.group.updateWorldMatrix(true, true);
    for (const r of this.running) for (const d of r.draws) d.update(camera);
  }

  get needsSceneDepth(): boolean { return this.running.some((r) => r.draws.some((d) => "source" in d && (d as ParticleDraw).needsSceneDepth)); }
  get needsSceneColor(): boolean { return this.running.some((r) => r.draws.some((d) => "source" in d && (d as ParticleDraw).needsSceneColor)); }
  setSceneDepth(texture: THREE.Texture | null, camera: THREE.Camera, width: number, height: number, color: THREE.Texture | null = null) {
    for (const r of this.running) for (const d of r.draws) if ("setSceneDepth" in d) (d as ParticleDraw).setSceneDepth(texture, camera, width, height, color);
  }

  dispose() {
    this.disposed = true;
    for (const r of this.running) { r.sim.dispose(); for (const d of r.draws) d.dispose(); }
    this.running.length = 0;
    this.group.removeFromParent();
  }
}
