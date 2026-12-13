import * as THREE from "three";
import { loadTextureFrames } from "../api";
import { parseTextureFrames } from "./sourceMaterials";

/**
 * Pyrovision's look over the whole view, as the game draws it for a player wearing the goggles (Pyroland):
 * - its depth of field (CBaseWorldView::DrawDepthOfField, dev/pyro_dof: pyro_vision $EFFECT 2): the picture blurred, more with its depth
 *   over the far plane past $DOF_START_DISTANCE 0.1, to $DOF_POWER 0.4, at most $DOF_MAX 0.7;
 * - its painted border (DrawPyroVignette and DrawPyroPost, dev/pyro_post: $EFFECT 3): rj/rj_warp_vignette's frame, with strips of
 *   rj/vignette_strip glowing in and out along its sides (pyro_vignette 2), painted over with rj/papergrain_pink where the paper's grain
 *   lets it; and the edges rippling (pyro_vignette_distortion: the frame's alpha, rj/noise sliding by, $HEAT_HAZE_SCALE 0.04).
 */
export const pyroUniforms = {
  uPyroOn: { value: 0 },
  uPyroDof: { value: 0 },
  uPyroNearFar: { value: new THREE.Vector2(1, 1000) },
  uPyroTime: { value: 0 },
  tPyroVignette: { value: null as THREE.Texture | null },
  tPyroTile: { value: null as THREE.Texture | null },
  tPyroNoise: { value: null as THREE.Texture | null },
  tPyroStrip: { value: null as THREE.Texture | null },
  uPyroTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
  uPyroAspect: { value: 1 },
  // the strips: their corners (clip space: x0, y0, x1, y1) and their glow and whether they lie along the top or bottom (1) or a side (0)
  uPyroSides: { value: Array.from({ length: 25 }, () => new THREE.Vector4()) },
  uPyroSideInfo: { value: Array.from({ length: 25 }, () => new THREE.Vector2()) },
};

/** The game's far plane (r_mapextents 16384, times the square root of 3): what the depth of field's depth is a fraction of. */
const GAME_FAR = 16384 * Math.sqrt(3);

export const PYRO_GLSL = /* glsl */ `
uniform float uPyroOn;
uniform float uPyroDof;
uniform vec2 uPyroNearFar;
uniform float uPyroTime;
uniform sampler2D tPyroVignette;
uniform sampler2D tPyroTile;
uniform sampler2D tPyroNoise;
uniform sampler2D tPyroStrip;
uniform vec2 uPyroTexel;
uniform float uPyroAspect;
uniform vec4 uPyroSides[25];
uniform vec2 uPyroSideInfo[25];
// (the game's textures are read top row first: D3D's)
vec2 pyroTex(vec2 uv) { return vec2(uv.x, 1.0 - uv.y); }
// the edges' ripple: the scene read a little lower where the frame's alpha is
vec2 pyroUv(vec2 uv) {
  if (uPyroOn < 0.5) return uv;
  vec2 t = pyroTex(uv);
  float warp = smoothstep(0.1, 1.0, texture2D(tPyroVignette, t).a);
  float noise = texture2D(tPyroNoise, vec2(t.x, t.y * 0.2 + uPyroTime * 0.02)).r;
  return uv - vec2(0.0, warp * noise * 0.04);
}
// the depth of field: the blurred picture over the sharp one, by depth
vec3 pyroDof(sampler2D scene, sampler2D depth, vec2 uv, vec3 c) {
  if (uPyroOn < 0.5 || uPyroDof < 0.5) return c;
  float d = texture2D(depth, uv).r;
  float n = uPyroNearFar.x, f = uPyroNearFar.y;
  float z = 2.0 * n * f / (f + n - (2.0 * d - 1.0) * (f - n));
  float amount = pow(clamp(z / ${GAME_FAR.toFixed(1)} - 0.1, 0.0, 1.0), 0.4) * 0.7;
  if (amount <= 0.0) return c;
  // (the game's: a quarter-size copy blurred across and down)
  vec3 sum = vec3(0.0);
  float w = 0.0;
  for (int i = -2; i <= 2; i++) {
    for (int j = -2; j <= 2; j++) {
      float k = exp(-float(i * i + j * j) / 4.5);
      sum += texture2D(scene, uv + vec2(float(i), float(j)) * uPyroTexel * 4.0).rgb * k;
      w += k;
    }
  }
  return mix(c, sum / w, amount);
}
// the painted frame (on the picture as it shows: the frame and the paper as their textures hold them)
vec3 pyroFrame(vec3 shown, vec2 uv) {
  if (uPyroOn < 0.5) return shown;
  vec2 t = pyroTex(uv);
  float v = texture2D(tPyroVignette, t).r;
  vec2 ndc = uv * 2.0 - 1.0;
  for (int i = 0; i < 25; i++) {
    vec2 info = uPyroSideInfo[i];
    if (info.x <= 0.0) continue;
    vec4 r = uPyroSides[i];
    vec2 st = (ndc - r.xy) / (r.zw - r.xy);
    if (st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) continue;
    if (info.y < 0.5) st = st.yx;
    v += texture2D(tPyroStrip, st).r * info.x;
  }
  v = clamp(v, 0.0, 1.0);
  vec4 tile = texture2D(tPyroTile, t * 50.0);
  float delta = v - tile.a;
  float k = delta <= 0.0 ? 0.0 : mix(v, 1.0, delta / max(v, 1e-4));
  return mix(shown, tile.rgb, k * v);
}
`;

function texture(name: string, repeat: boolean): Promise<THREE.Texture | null> {
  return loadTextureFrames(name, 1).then((buf) => {
    const f = parseTextureFrames(buf)[0];
    if (!f) return null;
    const t = new THREE.DataTexture(new Uint8Array(f.rgba), f.width, f.height, THREE.RGBAFormat);
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  }).catch(() => null);
}

interface Side { rect: [number, number, number, number]; intensity: number; limit: number; rate: number; rising: boolean; horizontal: boolean }

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** The strips glowing along the frame (CreatePyroSide and DrawPyroVignette's update, with the pyro_* convars' defaults). */
export class PyroPost {
  private sides: Side[] = [];
  private next = 0;
  private loading: Promise<void> | null = null;
  private ready = false;

  private create(n: number) {
    if (this.sides.length >= 50) return;
    const width = rand(0.65, 0.95) * 2, length = rand(0.3, 0.55), max = 2 / 8;
    const c: [number, number, number, number][] = [
      [-1, 1, -1 + width, 1 - length * max], [1, 1, 1 - width, 1 - length * max], [1, 1, 1 - length * max, 1 - width], [1, -1, 1 - length * max, -1 + width],
      [1, -1, 1 - width, -1 + length * max], [-1, -1, -1 + width, -1 + length * max], [-1, -1, -1 + length * max, -1 + width], [-1, 1, -1 + length * max, 1 - width],
    ];
    this.sides.push({ rect: c[n], intensity: 0, limit: rand(0.1, 0.35), rate: rand(0.05, 0.2), rising: true, horizontal: ((n >> 1) & 1) === 0 });
  }

  /** Every frame: on or off (Pyroland), whether its depth of field is, the time (s), the frame's time (s), the view's camera and size. */
  update(on: boolean, dof: boolean, time: number, dt: number, camera: THREE.Camera, width: number, height: number) {
    const u = pyroUniforms;
    if (on && !this.loading) {
      this.loading = Promise.all([texture("rj/rj_warp_vignette", false), texture("rj/papergrain_pink", true), texture("rj/noise", true), texture("rj/vignette_strip", false)]).then(([v, t, n, s]) => {
        u.tPyroVignette.value = v; u.tPyroTile.value = t; u.tPyroNoise.value = n; u.tPyroStrip.value = s;
        this.ready = !!v && !!t;
      });
    }
    u.uPyroOn.value = on && this.ready ? 1 : 0;
    u.uPyroDof.value = on && dof && camera instanceof THREE.PerspectiveCamera ? 1 : 0;
    if (!on) { this.sides = []; return; }
    if (camera instanceof THREE.PerspectiveCamera) u.uPyroNearFar.value.set(camera.near, camera.far);
    u.uPyroTime.value = time;
    u.uPyroTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
    u.uPyroAspect.value = width / Math.max(1, height);
    if (!this.sides.length) { this.create(this.next); this.next = (this.next + 1) & 7; }
    for (const s of this.sides) {
      if (s.rising) { s.intensity += s.rate * dt; if (s.intensity >= s.limit) s.rising = false; }
      else s.intensity -= s.rate * dt;
    }
    this.sides = this.sides.filter((s) => s.rising || s.intensity > 0);
    if (this.sides.length < 25) { this.create(this.next); this.next = (this.next + 1) & 7; }
    u.uPyroSides.value.forEach((v, i) => {
      const s = this.sides[i];
      v.set(...(s?.rect ?? [0, 0, 0, 0]));
      u.uPyroSideInfo.value[i].set(s ? Math.max(0, s.intensity) : 0, s?.horizontal ? 1 : 0);
    });
  }
}
