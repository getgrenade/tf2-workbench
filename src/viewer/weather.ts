/**
 * Rain and snow over the scene, as the game's func_precipitation draws them (C_Precipitation, c_effects.cpp): streaks of the game's own
 * `particle/rain` and `particle/snow` materials falling past the camera. Rain falls at 425 units a second in streaks a tenth of a second
 * long and 0.35 wide; snow at 80, in short flakes 0.7 wide, the heavier ones (mass over 1) circling 28 units round as they fall. Both are
 * drawn at r_rainalpha (0.4), pushed sideways by the wind.
 */
import * as THREE from "three";
import { loadParticleMaterial } from "./particles/assets";

export type WeatherKind = "none" | "rain" | "snow";

export interface WeatherState {
  kind: WeatherKind;
  /** How much falls, 1 being the usual. */
  density: number;
  /** The wind, in units a second, and where it blows to (degrees round the vertical). */
  wind: number;
  windAngle: number;
  /** How big the drops and flakes are drawn, 1 being the game's size (its streaks are thin: bigger reads better from afar). */
  scale: number;
}

export const DEFAULT_WEATHER: WeatherState = { kind: "none", density: 1, wind: 0, windAngle: 0, scale: 1 };

export function parseWeather(raw: unknown): WeatherState | undefined {
  const v = raw as Partial<WeatherState> | null;
  if (!v || typeof v !== "object") return undefined;
  const n = (x: unknown, fallback: number, lo: number, hi: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback);
  return {
    kind: v.kind === "rain" || v.kind === "snow" ? v.kind : "none",
    density: n(v.density, 1, 0.05, 4),
    wind: n(v.wind, 0, 0, 400),
    windAngle: n(v.windAngle, 0, 0, 360),
    scale: n(v.scale, 1, 0.25, 10),
  };
}

/** C_Precipitation's numbers for each kind. */
const KINDS = {
  rain: { material: "particle/rain", speed: 425, width: 0.35, ramp: 1, count: 7000 },
  snow: { material: "particle/snow", speed: 80, width: 0.7, ramp: 0.3, count: 5000 },
} as const;
/** r_rainlength: a streak is this many seconds of the drop's way. */
const STREAK_TIME = 0.1;
/** r_rainalpha. */
const ALPHA = 0.4;
/** How far round the camera it falls, and how high above the floor (or the camera) it starts. */
const RADIUS = 1200;
const HEIGHT = 900;

const VERTEX = `
attribute vec3 aStart;
attribute vec3 aDelta;
attribute float aWidth;
varying vec2 vUv;
void main() {
  // a tracer (Tracer_Draw): a strip from the start along the delta, as wide as the drop, turned to face the camera
  vec4 a = modelViewMatrix * vec4(aStart, 1.0);
  vec4 b = modelViewMatrix * vec4(aStart + aDelta, 1.0);
  vec3 along = b.xyz - a.xyz;
  vec3 across = normalize(cross(along, a.xyz));
  vec4 p = mix(a, b, position.y);
  p.xyz += across * (position.x * aWidth);
  vUv = vec2(position.x + 0.5, position.y);
  gl_Position = projectionMatrix * p;
}`;
const FRAGMENT = `
uniform sampler2D map;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(t.rgb, t.a * uAlpha);
  if (gl_FragColor.a < 0.002) discard;
}`;

/** One kind's drops: where each is, how it falls (and its mass, for the snow's circling). */
interface Drops { pos: Float32Array; vel: Float32Array; mass: Float32Array; count: number }

export class Precipitation {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private state: WeatherState = { ...DEFAULT_WEATHER };
  private drops: Drops | null = null;
  private start: THREE.InstancedBufferAttribute;
  private delta: THREE.InstancedBufferAttribute;
  private width: THREE.InstancedBufferAttribute;
  private loading: WeatherKind = "none";
  private clock = 0;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const max = Math.max(KINDS.rain.count, KINDS.snow.count) * 4;
    this.start = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.delta = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.width = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aStart", this.start);
    geo.setAttribute("aDelta", this.delta);
    geo.setAttribute("aWidth", this.width);
    geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, uAlpha: { value: ALPHA } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    material.userData.noShadow = true;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
    scene.add(this.mesh);
  }

  set(state: WeatherState) {
    const kindChanged = state.kind !== this.state.kind || state.density !== this.state.density;
    this.state = { ...state };
    if (state.kind === "none") { this.drops = null; this.mesh.visible = false; return; }
    if (kindChanged) this.drops = null;
    if (this.loading !== state.kind) {
      const kind = state.kind;
      this.loading = kind;
      void loadParticleMaterial(KINDS[kind].material).then((m) => {
        if (this.state.kind !== kind) return;
        this.mesh.material.uniforms.map.value = m.texture;
      }).catch((error) => console.error("Weather material unavailable", error));
    }
  }

  /** Moves the drops on by `dt` seconds round the camera, above the floor at `floorY`. */
  update(camera: THREE.Camera, dt: number, floorY: number) {
    const s = this.state;
    if (s.kind === "none") return;
    const k = KINDS[s.kind];
    const cam = camera.getWorldPosition(_cam);
    const top = Math.max(floorY + HEIGHT, cam.y + HEIGHT * 0.5);
    const wind = s.wind, a = THREE.MathUtils.degToRad(s.windAngle);
    const wx = Math.cos(a) * wind, wz = Math.sin(a) * wind;
    if (!this.drops) {
      const count = Math.min(Math.round(k.count * s.density), this.width.count);
      const d: Drops = { pos: new Float32Array(count * 3), vel: new Float32Array(count * 3), mass: new Float32Array(count), count };
      for (let i = 0; i < count; i++) {
        d.pos[i * 3] = cam.x + (Math.random() * 2 - 1) * RADIUS;
        d.pos[i * 3 + 1] = floorY + Math.random() * (top - floorY);
        d.pos[i * 3 + 2] = cam.z + (Math.random() * 2 - 1) * RADIUS;
        d.mass[i] = 0.5 + Math.random();
      }
      this.drops = d;
    }
    const d = this.drops;
    this.clock += dt;
    const pos = d.pos, start = this.start.array as Float32Array, delta = this.delta.array as Float32Array, width = this.width.array as Float32Array;
    const span = 2 * RADIUS;
    for (let i = 0; i < d.count; i++) {
      const j = i * 3;
      // falling at its speed, carried by the wind
      d.vel[j] = wx; d.vel[j + 1] = -k.speed * (s.kind === "snow" ? 0.75 + 0.25 * d.mass[i] : 1); d.vel[j + 2] = wz;
      pos[j] += d.vel[j] * dt; pos[j + 1] += d.vel[j + 1] * dt; pos[j + 2] += d.vel[j + 2] * dt;
      // past the floor: falls again from the top, somewhere round the camera
      if (pos[j + 1] < floorY) {
        pos[j + 1] += top - floorY;
        pos[j] = cam.x + (Math.random() * 2 - 1) * RADIUS;
        pos[j + 2] = cam.z + (Math.random() * 2 - 1) * RADIUS;
      }
      // kept round the camera as it moves
      if (pos[j] - cam.x > RADIUS) pos[j] -= span; else if (cam.x - pos[j] > RADIUS) pos[j] += span;
      if (pos[j + 2] - cam.z > RADIUS) pos[j + 2] -= span; else if (cam.z - pos[j + 2] > RADIUS) pos[j + 2] += span;
      let sx = pos[j], sy = pos[j + 1], sz = pos[j + 2];
      let dx = d.vel[j], dy = d.vel[j + 1], dz = d.vel[j + 2];
      if (s.kind === "snow" && d.mass[i] > 1) {
        // the heavier flakes circle as they fall
        const t = this.clock * Math.PI * (1 + d.mass[i] * 0.1) + d.mass[i] * 5 + i;
        const cx = 28 * Math.cos(t), cz = 28 * Math.sin(t);
        sx += cx; sz += cz; dx += cx; dz += cz;
      }
      const scale = STREAK_TIME * k.ramp * s.scale;
      start[j] = sx; start[j + 1] = sy; start[j + 2] = sz;
      delta[j] = dx * scale; delta[j + 1] = dy * scale; delta[j + 2] = dz * scale;
      width[i] = k.width * s.scale;
    }
    const geo = this.mesh.geometry;
    geo.instanceCount = d.count;
    this.start.needsUpdate = this.delta.needsUpdate = this.width.needsUpdate = true;
    this.start.clearUpdateRanges(); this.delta.clearUpdateRanges(); this.width.clearUpdateRanges();
    this.start.addUpdateRange(0, d.count * 3); this.delta.addUpdateRange(0, d.count * 3); this.width.addUpdateRange(0, d.count);
    this.mesh.visible = !!this.mesh.material.uniforms.map.value;
  }
}
const _cam = new THREE.Vector3();
