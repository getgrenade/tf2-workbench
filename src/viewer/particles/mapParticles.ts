import { visionParticle } from "../vision";
/**
 * A map's own particle systems: the info_particle_system entities that start active (CParticleSystem::Activate), each at its place and
 * turn, with the control points it names. The systems of the same name with no control points of their own run as the slots of one helper
 * (the helper's processes are few); the rest run one each. Drawn in the map's units (a group under the map's), stepped at 60 a second.
 * Those in the map's 3D skybox are drawn in it (a group under the skybox's), as the game's skybox view draws what is in its area: as
 * much bigger as it is, behind the map.
 */
import * as THREE from "three";
import { particleSystemFile } from "../../api";
import { loadDefinitions } from "./assets";
import { buildDraws } from "./effects";
import { NativeSimulation, nativeControlPoint } from "./native";
import type { ParticleDraw } from "./render";
import type { ParticleRopeDraw } from "./rope";
import type { ParticleRenderSource } from "./simulation";

export interface MapParticleJson {
  system: string;
  origin: [number, number, number];
  angles: [number, number, number];
  controlPoints: ([number, number, number] | null)[];
  /** Whether it is in the 3D skybox. */
  sky: boolean;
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

type Draw = ParticleDraw | ParticleRopeDraw;

/** One info_particle_system of a helper: its collections (the root and its children, in the helper's order) and their draws. */
interface Instance {
  nodes: ParticleRenderSource[];
  draws: Draw[];
  /** Whether it was drawn the last frame. */
  drawn: boolean;
}

interface Running {
  sim: NativeSimulation;
  /** Whether it is drawn in the 3D skybox (its group the skybox's). */
  sky: boolean;
  draws: Draw[];
  instances: Instance[];
  /** The definition's "maximum draw distance" (Source units). */
  maxDistance: number;
  /** The definition's "time to sleep when not drawn" (seconds), and how long none of its instances has been drawn. */
  sleepAfter: number;
  undrawn: number;
  /** Whether the slots are still to be started (command 1) on the next step. */
  holder: { start: boolean };
}

// reused by every step
const _box = new THREE.Box3(), _camera = new THREE.Vector3(), _toLocal = new THREE.Matrix4(), _view = new THREE.Matrix4(), _frustum = new THREE.Frustum();

export class MapParticles {
  /** The map's particles, and the 3D skybox's (drawn in its pass: not among those that read the scene's depth, which is the map's). */
  readonly group = new THREE.Group();
  private readonly skyGroup = new THREE.Group();
  private readonly running: Running[] = [];
  private accumulated = 0;
  private disposed = false;

  constructor(parent: THREE.Object3D, skyParent: THREE.Object3D | null) {
    this.group.name = "Map particles";
    parent.add(this.group);
    this.skyGroup.name = "Skybox particles";
    skyParent?.add(this.skyGroup);
  }

  /** Starts the map's systems (`near`: a point to keep the nearest ones when there are more than the helpers allow). */
  async load(list: MapParticleJson[], near: [number, number, number] | null) {
    const dist = (p: MapParticleJson) => (near ? Math.hypot(p.origin[0] - near[0], p.origin[1] - near[1], p.origin[2] - near[2]) : 0);
    // (the ones of a system with no control points of their own share one helper, the skybox's apart; the others are one each)
    const shared = new Map<string, MapParticleJson[]>();
    const single: MapParticleJson[][] = [];
    for (const p of list) {
      if (p.controlPoints.some((c) => c)) single.push([p]);
      else {
        const k = `${p.system.toLowerCase()}${p.sky ? " sky" : ""}`;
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
    // (as Pyrovision sees it: C_ParticleSystem's TranslateEffectForVisionFilter)
    const system = visionParticle(g[0].system);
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
    const sky = g[0].sky && !!this.skyGroup.parent;
    for (const d of draws) (sky ? this.skyGroup : this.group).add(d.mesh);
    sim.emission(3);
    // (the helper sends each slot's collections one after another, the root first)
    const nodes: ParticleRenderSource[] = [...sim.walk()], per = nodes.length / slots;
    const instances: Instance[] = Number.isInteger(per) ? Array.from({ length: slots }, (_, i) => {
      const own = nodes.slice(i * per, (i + 1) * per);
      return { nodes: own, draws: draws.filter((d) => own.includes(d.simulation)), drawn: true };
    }) : [{ nodes, draws, drawn: true }];
    const attribute = (key: string, fallback: number) => { const n = Number(nodes[0]?.definition.attributes[key] ?? fallback); return Number.isFinite(n) && n > 0 ? n : fallback; };
    this.running.push({ sim, sky, draws, instances, maxDistance: attribute("maximum draw distance", 100000), sleepAfter: attribute("time to sleep when not drawn", 8), undrawn: 0, holder });
  }

  step(dt: number, camera: THREE.Camera) {
    if (this.disposed || !this.running.length) return;
    this.accumulated += Math.min(dt, 0.1);
    // (a helper none of whose systems has been drawn for the definition's time to sleep is not simulated, as the engine lets an effect
    // that is not drawn sleep: it goes on where it was when it is seen again)
    while (this.accumulated >= 1 / 60) {
      for (const r of this.running) if (r.undrawn < r.sleepAfter) r.sim.step(1 / 60);
      this.accumulated -= 1 / 60;
    }
    // As the engine draws a system (CNewParticleEffect::DrawModel): not when the box of its particles is farther from the camera than the
    // definition's maximum draw distance, nor when the box is out of the view (its leaves are not seen). One that is not drawn costs nothing.
    // (The skybox's are measured in its own units, from where the eye is in it, as its view sees them.)
    camera.updateWorldMatrix(true, false);
    for (const sky of [false, true]) {
      const group = sky ? this.skyGroup : this.group;
      if (!this.running.some((r) => r.sky === sky)) continue;
      group.updateWorldMatrix(true, true);
      _toLocal.copy(group.matrixWorld).invert();
      camera.getWorldPosition(_camera).applyMatrix4(_toLocal);
      _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld));
      for (const r of this.running) if (r.sky === sky) this.cull(r, camera, dt);
    }
  }

  /** Updates the draws of a helper's systems that are seen and hides the rest (`_camera` and `_frustum` in its group's units). */
  private cull(r: Running, camera: THREE.Camera, dt: number) {
    let any = false;
    for (const instance of r.instances) {
      _box.makeEmpty();
      let radius = 0;
      for (const node of instance.nodes) for (const p of node.particles) { _box.expandByPoint(p.position); if (p.radius > radius) radius = p.radius; }
      // (the box of the particles' places for the distance; with their size for the view, a big sprite's edge shows before its middle)
      const drawn = _box.isEmpty() || (_box.distanceToPoint(_camera) <= r.maxDistance && _frustum.intersectsBox(_box.expandByScalar(radius)));
      if (drawn) for (const d of instance.draws) d.update(camera);
      else if (instance.drawn) for (const d of instance.draws) d.mesh.visible = false;
      instance.drawn = drawn;
      any ||= drawn;
    }
    r.undrawn = any ? 0 : r.undrawn + Math.min(dt, 0.1);
  }

  private shown(d: Draw): d is ParticleDraw { return "source" in d && d.mesh.visible; }
  get needsSceneDepth(): boolean { return this.running.some((r) => !r.sky && r.draws.some((d) => this.shown(d) && d.needsSceneDepth)); }
  get needsSceneColor(): boolean { return this.running.some((r) => !r.sky && r.draws.some((d) => this.shown(d) && d.needsSceneColor)); }
  setSceneDepth(texture: THREE.Texture | null, camera: THREE.Camera, width: number, height: number, color: THREE.Texture | null = null) {
    for (const r of this.running) if (!r.sky) for (const d of r.draws) d.setSceneDepth(texture, camera, width, height, color);
  }

  dispose() {
    this.disposed = true;
    for (const r of this.running) { r.sim.dispose(); for (const d of r.draws) d.dispose(); }
    this.running.length = 0;
    this.group.removeFromParent();
    this.skyGroup.removeFromParent();
  }
}
