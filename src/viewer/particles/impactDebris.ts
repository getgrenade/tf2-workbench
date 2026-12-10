import * as THREE from "three";
import { SOURCE_TO_VIEWER } from "../animator";
import { loadParticleMaterial, type ParticleMaterial } from "./assets";

/**
 * What a bullet knocks off the map where it strikes, as the game's client draws it (cl_new_impact_effects 0: PerformCustomEffects in
 * fx_impact.cpp, after TF's ImpactCallback): on concrete, tile and wood the debris flecks, dust and specks of FX_DebrisFlecks; on dirt and
 * sand the dust of FX_DustImpact; on metal and vents the sparks and glow of FX_MetalSpark; on a computer the sparks of FX_ElectricSpark.
 * The old particle emitters (CSimpleEmitter, CDustParticle, CFleckParticles, CTrailParticles) are simulated here and drawn as quads in
 * Source space.
 */

type Kind = "simple" | "dust" | "fleck" | "trail" | "quad";
interface Particle {
  kind: Kind;
  material: string;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  die: number;
  startSize: number;
  endSize: number;
  startAlpha: number;
  endAlpha: number;
  roll: number;
  rollDelta: number;
  /** Gamma-space colour (0-1), as its byte colour. */
  color: [number, number, number];
  /** A fleck's and a spark's bounce: the plane struck (they come off it and fall back to it) and the gravity and damping they have. */
  plane?: { point: THREE.Vector3; normal: THREE.Vector3 };
  gravity?: number;
  dampen?: number;
  /** A spark: its width and length (CTrailParticles); a quad: the normal it lies on. */
  width?: number;
  length?: number;
  normal?: THREE.Vector3;
}

const R = (lo: number, hi: number) => lo + (hi - lo) * Math.random();
const RI = (lo: number, hi: number) => Math.floor(lo + (hi - lo + 1) * Math.random());

const DUST_PUFF = "particle/particle_smokegrenade";
const BLOOD_PUFF = "effects/blood";
const FLECK_CEMENT = ["effects/fleck_cement1", "effects/fleck_cement2"];
const FLECK_WOOD = ["effects/fleck_wood1", "effects/fleck_wood2"];
const SPARK = "effects/spark";
const FLARE = "effects/yellowflare";
const ALL = [DUST_PUFF, BLOOD_PUFF, ...FLECK_CEMENT, ...FLECK_WOOD, SPARK, FLARE];
/**
 * A material's own opacity ($alpha), which every particle drawn with it is multiplied by: the dust puff's VMT has "srgb?$alpha" ".27"
 * (the game's sRGB path, the one PC players see), so its puffs are a quarter as solid as their particles' alpha says.
 */
const MATERIAL_ALPHA: Record<string, number> = { [DUST_PUFF]: 0.27 };
/** The materials drawn without their vertex alpha ($vertexalpha unset: effects/spark), only their colour. */
const NO_VERTEX_ALPHA = new Set([SPARK]);

const MAX_PARTICLES = 2000;

export class ImpactDebris {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly draws = new Map<string, { mesh: THREE.Mesh; geometry: THREE.BufferGeometry; capacity: number }>();
  private readonly loaded = new Map<string, ParticleMaterial | null>();

  constructor() {
    this.group.name = "Bullet impact debris";
    this.group.matrixAutoUpdate = false;
    this.group.matrix.copy(SOURCE_TO_VIEWER);
    this.group.frustumCulled = false;
    for (const name of ALL) void loadParticleMaterial(name).then((m) => this.loaded.set(name, m), () => this.loaded.set(name, null));
  }

  /**
   * PerformCustomEffects for a hit (Source space): `material` the surface's game material letter, `color` the surface's colour
   * (GetColorForSurface: its texture's reflectivity in its light), `shotDir` the bullet's way.
   */
  impact(point: THREE.Vector3, normal: THREE.Vector3, shotDir: THREE.Vector3, material: string, color: [number, number, number]) {
    const m = material.toUpperCase();
    if (m === "C" || m === "T") this.debrisFlecks(point, normal, color, FLECK_CEMENT);
    else if (m === "W") this.debrisFlecks(point, normal, color, FLECK_WOOD);
    else if (m === "D" || m === "N") this.dustImpact(point, normal, color);
    else if (m === "M" || m === "V") {
      const dot = shotDir.dot(normal);
      const reflect = shotDir.clone().addScaledVector(normal, dot * -2).add(new THREE.Vector3(R(-0.2, 0.2), R(-0.2, 0.2), R(-0.2, 0.2)));
      this.metalSpark(point, reflect, normal);
    } else if (m === "P") this.electricSpark(point.clone().addScaledVector(normal, 1), normal);
  }

  private add(p: Partial<Particle> & Pick<Particle, "kind" | "material" | "pos" | "die">) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({ vel: new THREE.Vector3(), life: 0, startSize: 1, endSize: 1, startAlpha: 1, endAlpha: 0, roll: 0, rollDelta: 0, color: [1, 1, 1], ...p });
  }

  private static ramp(color: [number, number, number], lo: number, hi: number): [number, number, number] {
    const r = R(lo, hi);
    return [Math.min(1, color[0] * r), Math.min(1, color[1] * r), Math.min(1, color[2] * r)];
  }

  private static spray(normal: THREE.Vector3, spread: number) {
    return new THREE.Vector3(normal.x + R(-spread, spread), normal.y + R(-spread, spread), normal.z + R(-spread, spread));
  }

  /** FX_DebrisFlecks (PC): CreateFleckParticles, then the dust trail, the specks and the bullet hole capper. */
  private debrisFlecks(point: THREE.Vector3, normal: THREE.Vector3, color: [number, number, number], flecks: string[]) {
    // CreateFleckParticles (FLECK_MIN_SPEED 64, FLECK_MAX_SPEED 128, FLECK_GRAVITY 800, FLECK_DAMPEN 0.3, FLECK_ANGULAR_SPRAY 0.6, scale 1)
    const spawn = point.clone().addScaledVector(normal, 1);
    const spray = Math.max(0.2, 0.6 - 0.2);
    const count = RI(4, 16);
    for (let i = 0; i < count; i++) {
      const size = RI(1, 2);
      const dir = ImpactDebris.spray(normal, spray);
      this.add({ kind: "fleck", material: flecks[RI(0, 1)], pos: spawn.clone(), die: 3, vel: dir.multiplyScalar(R(64, 128) * (3 - size)), startSize: size, endSize: size,
        roll: R(0, 360), rollDelta: R(0, 360), color: ImpactDebris.ramp(color, 0.75, 1.25), plane: { point: point.clone(), normal: normal.clone() }, gravity: 800, dampen: 0.3 });
    }
    const offset = point.clone().addScaledVector(normal, 2);
    // the dust trail
    for (let i = 0; i < 2; i++) {
      const start = RI(2, 4);
      const vel = ImpactDebris.spray(normal, 0.8).multiplyScalar(R(2, 24) * (i + 1));
      vel.z -= R(8, 32) * (i + 1);
      this.add({ kind: "simple", material: DUST_PUFF, pos: offset.clone(), die: 1, vel, startSize: start, endSize: start * 8, startAlpha: RI(100, 200) / 255, endAlpha: 0,
        roll: R(0, 360), rollDelta: R(-1, 1), color: ImpactDebris.ramp(color, 0.5, 1.25) });
    }
    // the specks
    for (let i = 0; i < 4; i++) {
      const start = RI(1, 4);
      const vel = ImpactDebris.spray(normal, 0.8).multiplyScalar(R(8, 32));
      vel.z -= R(8, 64);
      this.add({ kind: "simple", material: BLOOD_PUFF, pos: offset.clone(), die: R(0.25, 0.5), vel, startSize: start, endSize: start * 4, startAlpha: 1, endAlpha: 0,
        roll: R(0, 360), rollDelta: R(-2, 2), color: ImpactDebris.ramp(color, 0.5, 1.25) });
    }
    // the bullet hole capper
    const start = RI(4, 8);
    const vel = ImpactDebris.spray(normal, 0.8).multiplyScalar(R(2, 24));
    vel.z = R(-2, 2);
    this.add({ kind: "simple", material: DUST_PUFF, pos: offset.clone(), die: R(1, 1.5), vel, startSize: start, endSize: start * 4, startAlpha: RI(100, 200) / 255, endAlpha: 0,
      roll: R(0, 360), rollDelta: R(-2, 2), color: ImpactDebris.ramp(color, 0.5, 1.25) });
  }

  /** FX_DustImpact (PC, scale 1): the puffs, the dust specks and the impact hit, in a CDustParticle emitter. */
  private dustImpact(point: THREE.Vector3, normal: THREE.Vector3, color: [number, number, number]) {
    const ids = [3, 1, 2, 0];
    const puff = (spread: number, force: number) => {
      const v = new THREE.Vector3(R(-spread, spread), R(-spread, spread), R(-spread, spread)).addScaledVector(normal, R(1, 6)).normalize();
      return v.multiplyScalar(force);
    };
    for (let i = 0; i < 4; i++) {
      const id = ids[i], start = RI(3, 4) * (id + 1);
      this.add({ kind: "dust", material: DUST_PUFF, pos: point.clone(), die: R(0.5, 1), vel: puff(0.2, R(250, 500) * id), startSize: start, endSize: start * 4,
        startAlpha: RI(32, 255) / 255, roll: RI(0, 360), rollDelta: R(-8, 8), color: ImpactDebris.ramp(color, 0.75, 1.25) });
    }
    for (let i = 0; i < 4; i++) {
      const id = ids[i], start = RI(2, 4) * (id + 1);
      this.add({ kind: "dust", material: BLOOD_PUFF, pos: point.clone(), die: R(0.25, 0.75), vel: puff(0.2, R(250, 500) * id), startSize: start, endSize: start * 2,
        startAlpha: 1, roll: RI(0, 360), rollDelta: R(-2, 2), color: ImpactDebris.ramp(color, 0.75, 1.25) });
    }
    for (let i = 0; i < 4; i++) {
      const start = RI(1, 4);
      const v = new THREE.Vector3(R(-1, 1), R(-1, 1), R(-1, 1)).add(normal).normalize().multiplyScalar(R(0, 50));
      this.add({ kind: "dust", material: DUST_PUFF, pos: point.clone(), die: R(0.5, 1), vel: v, startSize: start, endSize: start * 4,
        startAlpha: RI(32, 64) / 255, roll: RI(0, 360), rollDelta: R(-2, 2), color: ImpactDebris.ramp(color, 0.75, 1.25) });
    }
  }

  /** FX_MetalSpark (scale 1): the sparks (METAL_SPARK_SPREAD 0.5, speed 128-512, gravity 400, dampen 0.25) and the yellow glow. */
  private metalSpark(position: THREE.Vector3, direction: THREE.Vector3, normal: THREE.Vector3) {
    const offset = position.clone().addScaledVector(normal, 1);
    const count = RI(4, 8) * 2;
    for (let i = 0; i < count; i++) {
      const ofs = R(0, 2), s = 0.5 * ofs;
      const dir = new THREE.Vector3(direction.x + R(-s, s), direction.y + R(-s, s), direction.z + R(-s, s)).normalize();
      this.add({ kind: "trail", material: SPARK, pos: offset.clone(), die: R(0.05, 0.1), vel: dir.multiplyScalar(R(128 * (2 - ofs), 512 * (2 - ofs))),
        width: R(1, 4), length: R(0.025, 0.1), gravity: 400, dampen: 0.25, rollDelta: 8, plane: { point: position.clone(), normal: normal.clone() } });
    }
    // the glow on the surface (FX_AddQuad: effects/yellowflare, 24-28 units down to none in 0.1 s)
    const scale = RI(24, 28);
    this.add({ kind: "quad", material: FLARE, pos: offset.clone(), die: 0.1, startSize: scale, endSize: 0, startAlpha: 1, endAlpha: 0, roll: (RI(0, 360) * Math.PI) / 180, normal: normal.clone() });
  }

  /** CEffectsClient::Sparks: FX_ElectricSpark (magnitude 1, trail length 2) along the surface's normal. */
  private electricSpark(position: THREE.Vector3, normal: THREE.Vector3) {
    const count = Math.floor(R(2, 4));
    for (let i = 0; i < count; i++) {
      const ofs = R(0, 2);
      this.add({ kind: "trail", material: SPARK, pos: position.clone(), die: R(0.5, 1), vel: normal.clone().multiplyScalar(R(64 * (2 - ofs), 300 * (2 - ofs))),
        width: R(1, 1.5), length: 2 * R(0.02, 0.05), gravity: 800, dampen: 0.3, rollDelta: 0, plane: { point: position.clone(), normal: normal.clone() } });
    }
  }

  get alive() { return this.particles.length > 0; }

  /** Moves the particles on by `dt` seconds and draws them facing `camera`. */
  step(dt: number, camera: THREE.Camera) {
    if (!this.particles.length) { for (const d of this.draws.values()) d.mesh.visible = false; return; }
    dt = Math.min(dt, 0.1);
    const keep: Particle[] = [];
    for (const p of this.particles) {
      p.life += dt;
      if (p.life >= p.die) continue;
      if (p.kind === "dust") {
        // CDustParticle::UpdateVelocity: slowed to a ten-thousandth in half a second, never under 32 units a second; its roll slows too
        const before = p.vel.clone();
        p.vel.multiplyScalar(Math.exp((Math.log(0.0001) * dt) / 0.5));
        if (p.vel.lengthSq() < 32 * 32) p.vel.copy(before.normalize().multiplyScalar(32));
        p.rollDelta += p.rollDelta * dt * -8;
        if (Math.abs(p.rollDelta) < 0.5) p.rollDelta = p.rollDelta > 0 ? 0.5 : -0.5;
      }
      if (p.gravity) p.vel.z -= p.gravity * dt;
      if (p.kind === "trail" && p.rollDelta) p.vel.multiplyScalar(Math.max(0, 1 - dt * p.rollDelta)); // bitsPARTICLE_TRAIL_VELOCITY_DAMPEN
      p.pos.addScaledVector(p.vel, dt);
      // (CParticleCollision: a fleck or spark that goes back through the surface it came off bounces off it, slowed)
      if (p.plane) {
        const depth = p.pos.clone().sub(p.plane.point).dot(p.plane.normal);
        if (depth < 0) {
          p.pos.addScaledVector(p.plane.normal, -depth);
          const into = p.vel.dot(p.plane.normal);
          if (into < 0) p.vel.addScaledVector(p.plane.normal, -2 * into).multiplyScalar(p.dampen ?? 0.3);
          p.rollDelta *= p.dampen ?? 0.3;
        }
      }
      if (p.kind !== "trail") p.roll += p.rollDelta * dt;
      keep.push(p);
    }
    this.particles.length = 0;
    this.particles.push(...keep);
    this.draw(camera);
  }

  private draw(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    const toSource = SOURCE_TO_VIEWER.clone().invert();
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(toSource);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(toSource);
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).applyMatrix4(toSource);
    const byMaterial = new Map<string, Particle[]>();
    for (const p of this.particles) {
      if (!this.loaded.get(p.material)) continue;
      let list = byMaterial.get(p.material);
      if (!list) byMaterial.set(p.material, (list = []));
      list.push(p);
    }
    for (const [name, d] of this.draws) if (!byMaterial.has(name)) d.mesh.visible = false;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3();
    for (const [name, list] of byMaterial) {
      const draw = this.drawFor(name, list.length);
      const pos = draw.geometry.getAttribute("position") as THREE.BufferAttribute;
      const col = draw.geometry.getAttribute("color") as THREE.BufferAttribute;
      let n = 0;
      const put = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, r: number, g: number, bl: number, al: number) => {
        const k = n * 4;
        for (const [i, v] of [p0, p1, p2, p3].entries()) { pos.setXYZ(k + i, v.x, v.y, v.z); col.setXYZW(k + i, r, g, bl, al); }
        n++;
      };
      for (const p of list) {
        const t = p.life / p.die;
        const [r, g, bl] = p.color.map((v) => Math.pow(v, 2.2));
        if (p.kind === "trail") {
          // CTrailParticles::RenderParticles: a streak along its velocity, shorter as it dies, no wider than it is long
          const scale = Math.max(0.01, (p.length ?? 0.1) * (1 - t));
          const delta = p.vel.clone().multiplyScalar(scale);
          const len = delta.length();
          if (len < 1e-3) continue;
          const width = Math.min(len, p.width ?? 1) * 0.5;
          const side = delta.clone().cross(e.copy(p.pos).sub(eye)).normalize().multiplyScalar(width);
          const end = p.pos.clone().add(delta);
          put(a.copy(p.pos).sub(side), b.copy(p.pos).add(side), c.copy(end).add(side), e.copy(end).sub(side), r, g, bl, 1);
          continue;
        }
        let size: number, alpha: number;
        if (p.kind === "fleck") { size = p.startSize; alpha = 1 - t; }
        else if (p.kind === "dust") { size = p.startSize + (p.endSize - p.startSize) * t; let ramp = 1 - t; if (ramp < 0.75) ramp *= ramp; alpha = ramp; }
        else { size = p.startSize + (p.endSize - p.startSize) * t; alpha = p.startAlpha + (p.endAlpha - p.startAlpha) * t; }
        alpha *= MATERIAL_ALPHA[p.material] ?? 1;
        if (NO_VERTEX_ALPHA.has(p.material)) alpha = 1;
        if (size <= 0 || alpha <= 0) continue;
        let x: THREE.Vector3, y: THREE.Vector3;
        if (p.kind === "quad" && p.normal) {
          // (lying on the surface, turned by its yaw)
          const n0 = p.normal, ref = Math.abs(n0.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
          const u = ref.clone().cross(n0).normalize(), v = n0.clone().cross(u).normalize();
          x = u.clone().multiplyScalar(Math.cos(p.roll)).addScaledVector(v, Math.sin(p.roll));
          y = n0.clone().cross(x).normalize();
        } else {
          x = right.clone().multiplyScalar(Math.cos(p.roll)).addScaledVector(up, Math.sin(p.roll));
          y = up.clone().multiplyScalar(Math.cos(p.roll)).addScaledVector(right, -Math.sin(p.roll));
        }
        x.multiplyScalar(size); y.multiplyScalar(size);
        put(a.copy(p.pos).sub(x).sub(y), b.copy(p.pos).add(x).sub(y), c.copy(p.pos).add(x).add(y), e.copy(p.pos).sub(x).add(y), r, g, bl, alpha);
      }
      draw.geometry.setDrawRange(0, n * 6);
      pos.needsUpdate = true; col.needsUpdate = true;
      draw.mesh.visible = n > 0;
    }
  }

  private drawFor(name: string, count: number) {
    let draw = this.draws.get(name);
    if (draw && draw.capacity >= count) return draw;
    const capacity = Math.max(64, 1 << Math.ceil(Math.log2(count)));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(capacity * 16), 4).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(capacity * 8), index = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) {
      uv.set([0, 1, 1, 1, 1, 0, 0, 0], i * 8);
      index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    const m = this.loaded.get(name)!;
    let material = draw?.mesh.material as THREE.MeshBasicMaterial | undefined;
    if (!material) {
      material = new THREE.MeshBasicMaterial({ map: m.texture, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
        blending: m.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      material.userData.noShadow = true;
    }
    if (draw) { this.group.remove(draw.mesh); draw.geometry.dispose(); }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    this.group.add(mesh);
    draw = { mesh, geometry, capacity };
    this.draws.set(name, draw);
    return draw;
  }

  clear() { this.particles.length = 0; for (const d of this.draws.values()) d.mesh.visible = false; }
  dispose() {
    for (const d of this.draws.values()) { d.geometry.dispose(); (d.mesh.material as THREE.Material).dispose(); }
    this.draws.clear();
    this.group.removeFromParent();
  }
}
