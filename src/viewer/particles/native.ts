import * as THREE from "three";
import { resetNativeParticles, startNativeParticles, stepNativeParticles, stopNativeParticles, type NativeParticleNode } from "../../api";
import type { ParticleDefinition } from "./pcf";
import type { ParticleRenderSource, RenderParticle } from "./simulation";

/** Whether the particle helper takes control points 2 to 5 (undefined: not tried yet). */
let multiPoints: boolean | undefined;
let documentGeneration: Promise<number> | null = null;

/** Source MatrixVectors: X = forward, -Y = right, Z = up. */
export function nativeControlPoint(matrix: THREE.Matrix4): number[] {
  const e = matrix.elements;
  // Actor placement is handled by the effect group. These are Source model-space coordinates.
  return [e[0], e[1], e[2], -e[4], -e[5], -e[6], e[8], e[9], e[10], e[12], e[13], e[14]];
}

/** One collection of a binary step frame (see decodeNativeFrame): its clock and its particles as 17 float32 each. */
export interface NativeBinaryNode { time: number; dt: number; count: number; floats: Float32Array }

/**
 * The binary frame of a step: u32 node count, then for each collection f64 time, f64 dt, u32 particle count and the particles (17 float32
 * each: x y z r g b alpha radius roll born life sequence yaw prevx prevy prevz trail). The nodes are in the order of the first frame.
 */
export function decodeNativeFrame(buffer: ArrayBuffer): NativeBinaryNode[] {
  const view = new DataView(buffer), nodes: NativeBinaryNode[] = [];
  const count = view.getUint32(0, true);
  let at = 4;
  for (let i = 0; i < count; i++) {
    const particles = view.getUint32(at + 16, true);
    const floats = new Float32Array(buffer, at + 20, particles * 17);
    nodes.push({ time: view.getFloat64(at, true), dt: view.getFloat64(at + 8, true), count: particles, floats });
    at += 20 + particles * 68;
  }
  if (at !== buffer.byteLength) throw new Error("Invalid native particle frame");
  return nodes;
}

export class NativeRenderNode implements ParticleRenderSource {
  readonly particles: RenderParticle[] = [];
  time = 0;
  stepTime = 1 / 60;
  /** See ParticleRenderSource.lead: set by whoever drives the simulation, every frame. */
  lead = 0;
  constructor(readonly definition: ParticleDefinition, readonly capacity: number) {}
  apply(frame: NativeParticleNode) {
    this.time = frame.time;
    if (frame.dt && frame.dt > 0) this.stepTime = frame.dt;
    this.resize(frame.particles.length);
    for (let i = 0; i < frame.particles.length; ++i) this.write(this.particles[i], frame.particles[i], 0);
  }
  /** The particles of a binary frame (the same numbers, straight from the helper's bytes). */
  applyBinary(frame: NativeBinaryNode) {
    this.time = frame.time;
    if (frame.dt > 0) this.stepTime = frame.dt;
    this.resize(frame.count);
    for (let i = 0; i < frame.count; ++i) this.write(this.particles[i], frame.floats, i * 17);
  }
  private resize(count: number) {
    while (this.particles.length < count) this.particles.push({
      position: new THREE.Vector3(), color: [1, 1, 1], born: 0, life: 1, alpha: 0,
      radius: 0, rotation: 0, yaw: 0, sequence: 0,
    });
    this.particles.length = count;
  }
  private write(p: RenderParticle, a: ArrayLike<number>, o: number) {
    p.position.set(a[o], a[o + 1], a[o + 2]);
    p.color[0] = a[o + 3]; p.color[1] = a[o + 4]; p.color[2] = a[o + 5];
    p.alpha = a[o + 6]; p.radius = a[o + 7]; p.rotation = a[o + 8]; p.born = a[o + 9];
    p.life = a[o + 10]; p.sequence = a[o + 11]; p.yaw = a[o + 12];
    if (a.length >= o + 17) {
      (p.previous ??= new THREE.Vector3()).set(a[o + 13], a[o + 14], a[o + 15]);
      p.trailLength = a[o + 16];
    }
  }
}

/** No JS emission or operators run for this backend. The helper owns all particle state. */
let helperMissing = false;
/** Whether the particle helper (particle-probe.exe) was not found when an effect was started: no effect can run without it. */
export const particleHelperMissing = () => helperMissing;

export class NativeSimulation {
  private disposed = false;
  private inFlight = false;
  private ticks = 0;
  private appliedTicks = 0;
  /** Seconds of simulation the state we have describes (every tick is 1/60). */
  get simClock(): number { return this.appliedTicks / 60; }
  private readonly commands: number[] = [];
  private failed = false;
  private constructor(private readonly handle: number, private readonly nodes: NativeRenderNode[],
    private readonly cp: () => THREE.Matrix4, private readonly boxes: () => number[][],
    private readonly onError: (error: unknown) => void, private readonly flame: number[], private readonly colors: number[], private readonly instances: () => number[][],private readonly target:()=>number[],
    private readonly floor: () => number | null, private readonly oriented: boolean) {}

  /**
   * As `create`, for what can go without (a weapon's muzzle flash, a rocket's trail and burst): null when the particle helper is missing or
   * fails, with the reason kept for the status line (see nativeParticleProblem), so the weapon still fires and its projectiles still fly.
   */
  static async tryCreate(...args: Parameters<typeof NativeSimulation.create>): Promise<NativeSimulation | null> {
    try {
      const sim = await NativeSimulation.create(...args);
      if (!sim) problem = "the particle helper (native/particle-probe.exe) is not installed";
      return sim;
    } catch (error) {
      problem = `the particle helper failed: ${error instanceof Error ? error.message : String(error)}`;
      console.warn("particle helper", args[4], error);
      return null;
    }
  }

  static async create(definitions: Map<string, ParticleDefinition>, cp: () => THREE.Matrix4,
    onError: (error: unknown) => void, file = "particles/smissmas2022_unusuals.pcf", system = "unusual_sheetmusic_silver_parent",
    boxes: () => number[][] = () => [], refire = 0, flame: number[] = [], colors: number[] = [], slots = 1, instances: () => number[][] = () => [],target:()=>number[]=()=>[],
    /** The height of the floor in the space of the control points: what the world traces of the effect (Collision via traces) hit. */
    floor: () => number | null = () => null,
    /** The random seed of the collections: the same seed, control points and ticks give the same particles every time. */
    seed = 273,
    /** The control points after the first come with their orientation (`target` gives twelve numbers each, as nativeControlPoint). */
    oriented = false): Promise<NativeSimulation | null> {
    // A webview reload has no reliable async unload callback. Reap its helpers before starting new ones.
    documentGeneration ??= resetNativeParticles().catch((error) => { documentGeneration = null; throw error; });
    const generation = await documentGeneration;
    let start = await startNativeParticles(nativeControlPoint(cp()), generation, file, system, boxes(), refire, slots, seed);
    if (!start) {
      if (!helperMissing) console.warn("The particle helper (particle-probe.exe) was not found: effects cannot run. See native/particle-probe/README.md.");
      helperMissing = true;
      return null;
    }
    // More than one control point after the first (a weapon unusual effect's unusual_1..5) needs a helper built since it took them: an
    // older one quits on them. Tried once, with a step of no time; when it fails the effect runs on a fresh helper with control point 1 only.
    let points = target;
    if (target().length > 3 && multiPoints !== true) {
      if (multiPoints === undefined) {
        try {
          await stepNativeParticles(start.handle, 0, nativeControlPoint(cp()), boxes(), 0, flame, colors, instances(), target(), floor(), oriented);
          multiPoints = true;
        } catch (error) {
          multiPoints = false;
          console.warn("The particle helper takes one extra control point only (rebuild native/particle-probe for weapon effects' others):", error);
          void stopNativeParticles(start.handle).catch(() => {});
          start = await startNativeParticles(nativeControlPoint(cp()), generation, file, system, boxes(), refire, slots, seed);
          if (!start) return null;
        }
      }
      // (an older helper: control point 1's position alone)
      if (multiPoints === false) { points = oriented ? () => target().slice(9, 12) : () => target().slice(0, 3); oriented = false; }
    }
    try {
      const nodes = start.nodes.map((frame) => {
        const definition = definitions.get(frame.name);
        if (!definition) throw new Error(`Native particle system missing from PCF: ${frame.name}`);
        const node = new NativeRenderNode(definition, frame.capacity); node.apply(frame); return node;
      });
      return new NativeSimulation(start.handle, nodes, cp, boxes, onError, flame, colors, instances, points, floor, oriented);
    } catch (error) { await stopNativeParticles(start!.handle); throw error; }
  }

  *walk() { yield* this.nodes; }
  /** Where control point 0 was for the particles shown (they come back from the helper a moment after it was sent). */
  private readonly shownAt = new THREE.Vector3();
  private shown = false;
  /**
   * How far control point 0 has moved since the particles shown were made (zero before the first): what particles locked to it (a muzzle
   * flash: Movement Lock to Control Point) are behind it by, for them to be drawn where the game draws them, on the moving muzzle.
   */
  drift(out = new THREE.Vector3()): THREE.Vector3 {
    return this.shown ? out.setFromMatrixPosition(this.cp()).sub(this.shownAt) : out.set(0, 0, 0);
  }
  /** Control point 0's whole frame for the particles shown (see driftFrame). */
  private readonly shownFrame = new THREE.Matrix4();
  /**
   * How control point 0 has moved and turned since the particles shown were made, as a matrix (identity before the first): what carries
   * particles locked to anything fixed on the same thing (a weapon's control points 0 to 5) to where they are now, turning with it as it aims.
   */
  driftFrame(out = new THREE.Matrix4()): THREE.Matrix4 {
    if (!this.shown) return out.identity();
    return out.copy(this.shownFrame).invert().premultiply(this.cp());
  }
  /**
   * Its nodes whose particles are locked to control point 0 (Movement Lock to Control Point): they ride it as it moves, so they are the
   * ones to carry on by driftFrame (the helper's answer is a moment late), not the ones left in the air behind it.
   */
  lockedNodes(): Set<NativeRenderNode> {
    const lock = (f: { name: string; attributes: Record<string, unknown> }) => ((f.attributes.functionName as string | undefined) ?? f.name) === "Movement Lock to Control Point";
    return new Set(this.nodes.filter((node) => (node.definition.functions.operators ?? []).some(lock)));
  }
  /** Restart burst emitters without allocating another helper; stopping leaves existing particles alive. */
  emission(action: 1 | 2 | 3) { this.commands.push(action); this.step(0); }
  step(dt: number) {
    if (this.disposed || this.failed) return;
    this.ticks = Math.min(6, this.ticks + Math.round(dt * 60));
    if (this.inFlight || (!this.ticks && !this.commands.length)) return;
    const action = this.commands.shift() ?? 0;
    const ticks = this.ticks; this.ticks = 0; this.inFlight = true;
    // (a copy: a caller's control point may be a matrix it reuses, its other control points written into it before the answer comes)
    const sent = this.cp().clone();
    void stepNativeParticles(this.handle, ticks, nativeControlPoint(sent), this.boxes(), action, this.flame, this.colors, this.instances(), this.target(), this.floor(), this.oriented).then((buffer) => {
      if (this.disposed) return;
      const frames = decodeNativeFrame(buffer);
      if (frames.length !== this.nodes.length) throw new Error("Native particle graph changed unexpectedly");
      for (let i = 0; i < frames.length; ++i) this.nodes[i].applyBinary(frames[i]);
      this.shownAt.setFromMatrixPosition(sent);
      this.shownFrame.copy(sent);
      this.shown = true;
      this.appliedTicks += ticks;
    }).catch((error) => {
      if (this.disposed) return;
      this.failed = true;
      for (const node of this.nodes) node.particles.length = 0;
      this.onError(error);
      void stopNativeParticles(this.handle).catch(console.error);
    }).finally(() => { this.inFlight = false; if (this.commands.length || this.ticks) this.step(0); }); // the ticks that came while it ran go at once
  }
  /** Runs the simulation `seconds` ahead, in the helper's own steps, and waits for it (a picture taken at a set moment of the effect). */
  async advance(seconds: number): Promise<void> {
    let ticks = Math.round(seconds * 60);
    while (ticks > 0 && !this.disposed && !this.failed) {
      while (this.inFlight) await new Promise((r) => setTimeout(r, 4));
      const n = Math.min(6, ticks);
      ticks -= n;
      this.inFlight = true;
      try {
        const frames = decodeNativeFrame(await stepNativeParticles(this.handle, n, nativeControlPoint(this.cp()), this.boxes(), 0, this.flame, this.colors, this.instances(), this.target(), this.floor(), this.oriented));
        if (this.disposed) return;
        if (frames.length !== this.nodes.length) throw new Error("Native particle graph changed unexpectedly");
        for (let i = 0; i < frames.length; ++i) this.nodes[i].applyBinary(frames[i]);
        this.appliedTicks += n;
      } catch (error) {
        if (this.disposed) return;
        this.failed = true;
        for (const node of this.nodes) node.particles.length = 0;
        this.onError(error);
        void stopNativeParticles(this.handle).catch(console.error);
      } finally {
        this.inFlight = false;
      }
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    void stopNativeParticles(this.handle).catch(console.error);
  }
}

/** Why the last weapon particle effect could not run on the particle helper (null: none failed). */
let problem: string | null = null;
export const nativeParticleProblem = () => problem;
/** Forgets the last problem (before a weapon's effects are made again). */
export const clearNativeParticleProblem = () => { problem = null; };
