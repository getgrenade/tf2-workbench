/**
 * The moving pictures of the effect browser: a particle system run on its own helper for a short while and drawn into a small picture at
 * each step, framed on where its particles go. Made one at a time (each takes a helper while it is made), kept for as long as the app runs.
 */
import * as THREE from "three";
import { particleSystemFile } from "../../api";
import { SOURCE_TO_VIEWER } from "../animator";
import { loadDefinitions } from "./assets";
import { buildDraws } from "./effects";
import { NativeSimulation } from "./native";

export interface ParticleLoop {
  frames: ImageBitmap[];
  /** Frames a second. */
  fps: number;
}

/** Linear light to the screen's (the picture is read back in the renderer's linear space). */
const TO_SRGB = (() => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  }
  return t;
})();

/** The tiles' background, behind the particles (additive ones need something to add to). */
const BACKGROUND = new THREE.Color(0x15171b);

/** Runs a system and takes its pictures: `frames` of them `1 / fps` seconds apart, after it has run a moment. */
export async function renderParticleLoop(renderer: THREE.WebGLRenderer, system: string, opts: { size?: number; frames?: number; fps?: number } = {}): Promise<ParticleLoop> {
  const size = opts.size ?? 112, count = opts.frames ?? 24, fps = opts.fps ?? 12;
  const file = await particleSystemFile(system);
  const definitions = await loadDefinitions(file);
  const at = new THREE.Matrix4();
  // (the same seed each time: the same picture for the same system)
  const sim = await NativeSimulation.create(definitions, () => at, () => {}, file, system);
  if (!sim) throw new Error("The particle helper is not available.");
  const draws = await buildDraws(sim).catch((err) => { sim.dispose(); throw err; });
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  group.matrix.copy(SOURCE_TO_VIEWER);
  scene.add(group);
  for (const d of draws) { group.add(d.mesh); d.setSceneDepth(null, new THREE.PerspectiveCamera(), size, size, null); }
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 20000);
  const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.NoColorSpace });
  const pixels = new Uint8Array(size * size * 4);
  const frames: ImageBitmap[] = [];
  try {
    sim.emission(3);
    await sim.advance(0.7);
    // framed on where its particles are after that moment (and where it starts)
    const box = new THREE.Box3().expandByPoint(new THREE.Vector3());
    let radius = 0;
    const measure = () => {
      for (const node of sim.walk()) for (const p of node.particles) { box.expandByPoint(p.position); radius = Math.max(radius, p.radius); }
    };
    measure();
    await sim.advance(0.5);
    measure();
    box.applyMatrix4(SOURCE_TO_VIEWER);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const r = Math.min(600, Math.max(6, sphere.radius + radius * 0.5));
    const dist = (r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05;
    camera.position.copy(sphere.center).add(new THREE.Vector3(0.35, 0.25, 1).normalize().multiplyScalar(dist));
    camera.near = Math.max(0.1, dist - r * 3);
    camera.far = dist + r * 3;
    camera.lookAt(sphere.center);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    const prevTarget = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    for (let i = 0; i < count; i++) {
      if (i) await sim.advance(1 / fps);
      for (const d of draws) d.update(camera);
      renderer.setRenderTarget(target);
      renderer.setClearColor(BACKGROUND, 1);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
      // (read bottom up; to the screen's light)
      const image = new ImageData(size, size);
      for (let y = 0; y < size; y++) {
        const from = (size - 1 - y) * size * 4, to = y * size * 4;
        for (let x = 0; x < size * 4; x += 4) {
          image.data[to + x] = TO_SRGB[pixels[from + x]];
          image.data[to + x + 1] = TO_SRGB[pixels[from + x + 1]];
          image.data[to + x + 2] = TO_SRGB[pixels[from + x + 2]];
          image.data[to + x + 3] = 255;
        }
      }
      frames.push(await createImageBitmap(image));
    }
  } finally {
    sim.dispose();
    for (const d of draws) d.dispose();
    target.dispose();
  }
  return { frames, fps };
}

/** The pictures made so far (by system), and the ones on their way; made one after another, the latest asked for first. */
export class ParticleThumbs {
  private readonly made = new Map<string, ParticleLoop | Error>();
  private readonly waiting: { system: string; resolve: (l: ParticleLoop | Error) => void }[] = [];
  private busy = false;
  /** Most kept at once (the oldest go first). */
  private static readonly KEEP = 160;

  constructor(private readonly renderer: () => THREE.WebGLRenderer | null) {}

  has(system: string) { return this.made.get(system); }

  /** A system's pictures (or why there are none); `stillWanted` is asked just before it is made, to skip what scrolled away. */
  get(system: string, stillWanted: () => boolean = () => true): Promise<ParticleLoop | Error> {
    const had = this.made.get(system);
    if (had) return Promise.resolve(had);
    return new Promise((resolve) => {
      this.waiting.unshift({ system, resolve: (l) => resolve(l) });
      (this.waiting[0] as { wanted?: () => boolean }).wanted = stillWanted;
      void this.pump();
    });
  }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.waiting.length) {
        const next = this.waiting.shift()! as { system: string; resolve: (l: ParticleLoop | Error) => void; wanted?: () => boolean };
        if (next.wanted && !next.wanted()) { next.resolve(new Error("skipped")); continue; }
        const had = this.made.get(next.system);
        if (had) { next.resolve(had); continue; }
        const renderer = this.renderer();
        if (!renderer) { next.resolve(new Error("No view to draw in.")); continue; }
        let made: ParticleLoop | Error;
        try { made = await renderParticleLoop(renderer, next.system); } catch (err) { made = err instanceof Error ? err : new Error(String(err)); }
        this.made.set(next.system, made);
        while (this.made.size > ParticleThumbs.KEEP) {
          const oldest = this.made.keys().next().value as string;
          const gone = this.made.get(oldest);
          if (gone && !(gone instanceof Error)) for (const f of gone.frames) f.close();
          this.made.delete(oldest);
        }
        next.resolve(made);
      }
    } finally {
      this.busy = false;
    }
  }
}
