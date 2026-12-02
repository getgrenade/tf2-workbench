/**
 * The screen overlay of the player seen from his eyes, as TF2 sets it (CTFPlayerShared: OnAddInvulnerable, OnAddUrine, OnAddBurning set
 * view->SetScreenOverlayMaterial; one at a time, the last one set showing, and one taken off only when it is the one showing), drawn as
 * CViewRender::PerformScreenOverlay draws it over the picture: a Refract one (the Ubercharge's, Jarate's) bends and tints what is behind it
 * by its normal map; the burning one (UnlitTwoTexture, additive) adds its fire.
 */
import * as THREE from "three";
import { loadMaterial, loadTextureFrames } from "../api";
import { parseMaterial, type MaterialData } from "./payload";
import { parseTextureFrames } from "./sourceMaterials";
import { animationFrame, baseTextureAnimation, evaluateMaterialVars, textureTransform } from "./proxies";
import type { ConditionKey } from "./conditions";

/** The overlay material each condition sets (TF_SCREEN_OVERLAY_MATERIAL_*); Mad Milk's is commented out in the game, so it has none. */
export function overlayMaterial(key: ConditionKey, team: number): string | null {
  switch (key) {
    case "uber": return team === 1 ? "effects/invuln_overlay_blue" : "effects/invuln_overlay_red";
    case "urine": return "effects/jarate_overlay";
    case "burning": return "effects/imcookin";
    default: return null;
  }
}

/** What the present pass needs to draw an overlay (see OVERLAY_GLSL). */
export const overlayUniforms = {
  uOvMode: { value: 0 },
  tOvA: { value: null as THREE.Texture | null },
  tOvB: { value: null as THREE.Texture | null },
  uOvHasB: { value: 0 },
  uOvXf: { value: new THREE.Matrix3() },
  uOvTint: { value: new THREE.Vector3(1, 1, 1) },
  uOvAmount: { value: 0 },
};

/**
 * The overlay in the final pass. `overlayUv` bends where the picture is read (Refract: by the normal map, $refractamount); `overlayColor`
 * tints it ($refracttint times $refracttinttexture) or adds the fire (base times texture2 times $color, additive).
 */
export const OVERLAY_GLSL = /* glsl */ `
uniform int uOvMode;
uniform sampler2D tOvA;
uniform sampler2D tOvB;
uniform float uOvHasB;
uniform mat3 uOvXf;
uniform vec3 uOvTint;
uniform float uOvAmount;
vec2 overlayUv(vec2 uv) {
  if (uOvMode != 1) return uv;
  vec2 tc = (uOvXf * vec3(uv, 1.0)).xy;
  vec3 n = texture2D(tOvA, tc).rgb * 2.0 - 1.0;
  return uv + n.xy * uOvAmount;
}
vec3 overlayColor(vec3 c, vec2 uv) {
  if (uOvMode == 1) {
    vec3 tint = uOvTint;
    if (uOvHasB > 0.5) tint *= pow(texture2D(tOvB, uv).rgb, vec3(2.2));
    return c * tint;
  }
  if (uOvMode == 2) {
    vec3 a = pow(texture2D(tOvA, (uOvXf * vec3(uv, 1.0)).xy).rgb, vec3(2.2));
    vec3 b = uOvHasB > 0.5 ? pow(texture2D(tOvB, uv).rgb, vec3(2.2)) : vec3(1.0);
    return c + a * b * uOvTint;
  }
  return c;
}`;

interface Loaded {
  data: MaterialData;
  /** The frames of the textures it animates or reads: the normal map (or base) and the tint texture (or texture2). */
  a: THREE.DataTexture[];
  b: THREE.DataTexture[];
}

const cache = new Map<string, Promise<Loaded | null>>();

function frames(name: string | undefined, max: number): Promise<THREE.DataTexture[]> {
  if (!name) return Promise.resolve([]);
  return loadTextureFrames(name.replace(/\\/g, "/").toLowerCase().replace(/\.vtf$/, ""), max).then((buf) => parseTextureFrames(buf).map((f) => {
    const t = new THREE.DataTexture(new Uint8Array(f.rgba), f.width, f.height, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  })).catch(() => []);
}

function load(path: string): Promise<Loaded | null> {
  let p = cache.get(path);
  if (!p) {
    p = loadMaterial(`materials/${path}.vmt`).then(async (buf) => {
      const data = parseMaterial(buf);
      const refract = data.shader === "refract";
      const [a, b] = await Promise.all([
        frames(refract ? data.params["$normalmap"] ?? data.params["$bumpmap"] : data.params["$basetexture"], 64),
        frames(refract ? data.params["$refracttinttexture"] : data.params["$texture2"], 64),
      ]);
      return { data, a, b };
    }).catch(() => null);
    cache.set(path, p);
  }
  return p;
}

/** The overlay showing now, kept from frame to frame. */
export class ScreenOverlay {
  /** The conditions that set an overlay, in the order they came on (the last one's shows). */
  private order: ConditionKey[] = [];
  private shown: { path: string; loaded: Loaded | null } | null = null;
  private asked = "";

  /**
   * Every frame: the conditions of the player seen from his eyes (null: none), and the burn level (BurnLevel: in over 0.3 s, out by the
   * end of the flames). Sets the present pass's uniforms.
   */
  update(conditions: Readonly<Record<ConditionKey, boolean>> | null, team: number, burnLevel: number, time: number) {
    const u = overlayUniforms;
    const on = conditions ? (Object.keys(conditions) as ConditionKey[]).filter((k) => conditions[k] && overlayMaterial(k, team)) : [];
    this.order = this.order.filter((k) => on.includes(k));
    for (const k of on) if (!this.order.includes(k)) this.order.push(k);
    const key = this.order.at(-1);
    const path = key ? overlayMaterial(key, team) : null;
    if (!path) { this.shown = null; u.uOvMode.value = 0; return; }
    if (this.shown?.path !== path) {
      this.shown = { path, loaded: null };
      if (this.asked !== path) {
        this.asked = path;
        void load(path).then((loaded) => { if (this.shown?.path === path) this.shown.loaded = loaded; });
      }
    }
    const loaded = this.shown.loaded;
    if (!loaded) { u.uOvMode.value = 0; return; }
    const { data } = loaded;
    // the proxies at this time (Sine on $refractamount, TextureScroll, BurnLevel into $color)
    const vars = evaluateMaterialVars(data.params, data.proxies, { paint: null, time, fx: { burn: burnLevel } });
    const refract = data.shader === "refract";
    const animA = baseTextureAnimation(data.proxies, refract ? (data.params["$normalmap"] ? "$normalmap" : "$bumpmap") : "$basetexture");
    const animB = refract ? null : baseTextureAnimation(data.proxies, "$texture2");
    u.tOvA.value = loaded.a.length ? loaded.a[animA ? animationFrame(animA, time, loaded.a.length) : 0] : null;
    u.tOvB.value = loaded.b.length ? loaded.b[animB ? animationFrame(animB, time, loaded.b.length) : 0] : null;
    u.uOvHasB.value = u.tOvB.value ? 1 : 0;
    const xf = textureTransform(vars, refract ? "$bumptransform" : "$basetexturetransform");
    if (xf) u.uOvXf.value.set(xf[0], xf[1], xf[2], xf[3], xf[4], xf[5], 0, 0, 1);
    else u.uOvXf.value.identity();
    if (!u.tOvA.value) { u.uOvMode.value = 0; return; }
    if (refract) {
      u.uOvMode.value = 1;
      u.uOvAmount.value = vars["$refractamount"]?.[0] ?? 0;
      // $refracttint: 0..255 in the file (gamma), applied to a linear picture
      const t = vars["$refracttint"] ?? [1, 1, 1];
      u.uOvTint.value.set(...(t.slice(0, 3).map((c) => Math.pow(c, 2.2)) as [number, number, number]));
    } else {
      u.uOvMode.value = 2;
      const c = vars["$color"] ?? [1, 1, 1];
      u.uOvTint.value.set(c[0] ?? 1, c[1] ?? 1, c[2] ?? 1);
    }
  }
}

/**
 * Pyroland's screen (materials/dev/pyro_post.vmt, pyro_vision $EFFECT 3): its paper grain ($VIGNETTE_TILE rj/papergrain_pink: a pink
 * whose alpha is the grain, tiled at its own size) over the picture, and the frame of its vignette (rj/rj_warp_vignette: white brush
 * strokes at the screen's edges, black inside). The heat haze and noise of the game's pass are left out.
 */
export const pyroPostUniforms = {
  uPyroPost: { value: 0 },
  tPyroTile: { value: null as THREE.Texture | null },
  tPyroVignette: { value: null as THREE.Texture | null },
  uPyroTileScale: { value: new THREE.Vector2(1, 1) },
};
export const PYRO_POST_GLSL = /* glsl */ `
uniform float uPyroPost;
uniform sampler2D tPyroTile;
uniform sampler2D tPyroVignette;
uniform vec2 uPyroTileScale;
vec3 pyroPost(vec3 c, vec2 uv) {
  if (uPyroPost < 0.5) return c;
  vec4 grain = texture2D(tPyroTile, uv * uPyroTileScale);
  c = mix(c, pow(grain.rgb, vec3(2.2)), grain.a);
  float frame = texture2D(tPyroVignette, uv).r;
  return mix(c, pow(vec3(244.0 / 255.0), vec3(2.2)), frame);
}`;

let pyroTextures: Promise<void> | null = null;
/** Shows Pyroland's screen or not; `size` is the picture's in pixels (the grain is tiled at its own size). */
export function setPyroPost(on: boolean, size: THREE.Vector2) {
  const u = pyroPostUniforms;
  if (on && !pyroTextures) {
    pyroTextures = Promise.all([frames("rj/papergrain_pink", 1), frames("rj/rj_warp_vignette", 1)]).then(([tile, vignette]) => {
      u.tPyroTile.value = tile[0] ?? null;
      if (vignette[0]) { vignette[0].wrapS = vignette[0].wrapT = THREE.ClampToEdgeWrapping; vignette[0].needsUpdate = true; }
      u.tPyroVignette.value = vignette[0] ?? null;
    });
  }
  const tile = u.tPyroTile.value?.image as { width?: number; height?: number } | undefined;
  u.uPyroTileScale.value.set(size.x / (tile?.width || 256), size.y / (tile?.height || 256));
  u.uPyroPost.value = on && u.tPyroTile.value && u.tPyroVignette.value ? 1 : 0;
}
