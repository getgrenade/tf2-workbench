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
  // the sniper rifle's scope (CHudScope): on, its normal map and tint texture (the upper left quarter's), its $refractamount, and the
  // shape of the view (width over height) that the 4:3 square of its four quarters is laid in
  uScopeOn: { value: 0 },
  tScopeN: { value: null as THREE.Texture | null },
  tScopeT: { value: null as THREE.Texture | null },
  uScopeAmount: { value: 0.1 },
  uScopeAspect: { value: 16 / 9 },
  // its charge meter (CHudScopeCharge): on, its base texture (slid by the charge) and its second texture, and the slide
  uMeterOn: { value: 0 },
  tMeterBase: { value: null as THREE.Texture | null },
  tMeterMask: { value: null as THREE.Texture | null },
  uMeterOffset: { value: 0 },
  // the crosshair (CHudCrosshair): on, its sheet, the part of it (u0, v0, u1, v1), its size and the view's, in pixels, and its colour
  uXhairOn: { value: 0 },
  tXhair: { value: null as THREE.Texture | null },
  uXhairPart: { value: new THREE.Vector4(0, 0, 1, 1) },
  uXhairSize: { value: new THREE.Vector2(32, 32) },
  uXhairView: { value: new THREE.Vector2(1, 1) },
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
uniform float uScopeOn;
uniform sampler2D tScopeN;
uniform sampler2D tScopeT;
uniform float uScopeAmount;
uniform float uScopeAspect;
// Where in the upper left quarter's textures a point of the scope is (the other quarters are it turned over, by their $scaleamount), which
// way it is turned (x, y: 1 or -1), and whether it is in the scope's 4:3 square at all (CHudScope::Paint: as tall as the view, black beside).
bool scopeAt(vec2 uv, out vec2 tc, out vec2 flip) {
  vec2 hs = uScopeAspect > 4.0 / 3.0 ? vec2(2.0 / 3.0 / uScopeAspect, 0.5) : vec2(0.5, 0.375 * uScopeAspect);
  vec2 d = uv - 0.5;
  flip = vec2(d.x < 0.0 ? 1.0 : -1.0, d.y > 0.0 ? 1.0 : -1.0);
  // (u from the square's outer edge to the middle; v from its top or bottom edge to the middle: the texture's top row is its outer edge)
  tc = 1.0 - abs(d) / hs;
  return abs(d.x) <= hs.x && abs(d.y) <= hs.y;
}
vec2 scopeUv(vec2 uv) {
  if (uScopeOn < 0.5) return uv;
  vec2 tc, flip;
  if (!scopeAt(uv, tc, flip)) return uv;
  // refract_ps2x: the picture read moved by the normal map's x and y times $refractamount (in the screen's units, its y down), turned over
  // with the quarter
  vec3 n = texture2D(tScopeN, tc).rgb * 2.0 - 1.0;
  return uv + vec2(n.x * flip.x, -n.y * flip.y) * uScopeAmount;
}
vec3 scopeColor(vec3 c, vec2 uv) {
  if (uScopeOn < 0.5) return c;
  vec2 tc, flip;
  if (!scopeAt(uv, tc, flip)) return vec3(0.0);
  return c * pow(texture2D(tScopeT, tc).rgb, vec3(2.2));
}
uniform float uMeterOn;
uniform sampler2D tMeterBase;
uniform sampler2D tMeterMask;
uniform float uMeterOffset;
// The charge meter (HUD/sniperscope_numbers: UnlitTwoTexture, $additive): 64 by 128 at 64 right of and 64 above the middle, in the HUD's
// 480-line units (hudlayout.res); its base texture's v is (v - 0.5) * 0.25 + 0.5 + the charge's slide (CProxySniperRifleCharge), times its
// second texture, added to the picture as the HUD draws it (in gamma).
vec3 meterColor(vec3 c, vec2 uv) {
  if (uMeterOn < 0.5) return c;
  vec2 p = (uv - 0.5) * vec2(uScopeAspect, 1.0) * 480.0;
  vec2 st = vec2((p.x - 64.0) / 64.0, (64.0 - p.y) / 128.0);
  if (st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) return c;
  vec3 base = texture2D(tMeterBase, vec2(st.x, fract((st.y - 0.5) * 0.25 + 0.5 + uMeterOffset))).rgb;
  vec3 add = base * texture2D(tMeterMask, st).rgb;
  return pow(pow(max(c, 0.0), vec3(1.0 / 2.2)) + add, vec3(2.2));
}
uniform float uXhairOn;
uniform sampler2D tXhair;
uniform vec4 uXhairPart;
uniform vec2 uXhairSize;
uniform vec2 uXhairView;
// The crosshair: the part of its sheet, its own size in pixels (cl_crosshair_scale 32: as made) in the middle of the view, in
// cl_crosshair_red/green/blue 200 (sprites/crosshairs: UnlitGeneric, $translucent, $vertexcolor), over the picture as the HUD draws it.
vec3 crosshairColor(vec3 c, vec2 uv) {
  if (uXhairOn < 0.5) return c;
  vec2 px = uv * uXhairView - floor(uXhairView * 0.5 + 0.5) + floor(uXhairSize * 0.5);
  vec2 st = vec2(px.x, uXhairSize.y - px.y) / uXhairSize;
  if (st.x < 0.0 || st.x > 1.0 || st.y < 0.0 || st.y > 1.0) return c;
  vec4 t = texture2D(tXhair, mix(uXhairPart.xy, uXhairPart.zw, st));
  vec3 g = pow(max(c, 0.0), vec3(1.0 / 2.2));
  return pow(mix(g, t.rgb * (200.0 / 255.0), t.a), vec3(2.2));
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

const scopeTextures = new Map<string, Promise<THREE.Texture | null>>();
/**
 * The sniper rifle's scope in the present pass (null: none; `alt`: the Classic's): the picture bent by its quarters' normal map at the lens's
 * edge and darkened by their tint texture, black outside it, as CHudScope draws HUD/scope_sniper_* (Refract, $refractamount .1).
 */
export function setScope(scope: { alt: boolean; charge: number; jar: boolean } | null, aspect: number) {
  const u = overlayUniforms;
  if (!scope) { u.uScopeOn.value = 0; u.uMeterOn.value = 0; return; }
  // the meter: HUD/sniperscope_numbers (the Sydney Sleeper's _jar: its second texture HUD/sniperscope_numbers3), slid by (1 - charge) * 0.8 + 0.6
  const meterWant = scope.jar ? "jar" : "std";
  if (meterAsked !== meterWant) {
    meterAsked = meterWant;
    meterReady = false;
    void Promise.all([tex("hud/sniperscope_numbers", true), tex(scope.jar ? "hud/sniperscope_numbers3" : "hud/sniperscope_numbers2")]).then(([b, m]) => {
      if (meterAsked !== meterWant) return;
      u.tMeterBase.value = b; u.tMeterMask.value = m; meterReady = !!b && !!m;
    });
  }
  u.uMeterOn.value = meterReady ? 1 : 0;
  u.uMeterOffset.value = (1 - Math.max(0, Math.min(1, scope.charge))) * 0.8 + 0.6;
  const alt = scope.alt ? "alt_" : "";
  const want = alt ? "alt" : "std";
  u.uScopeAspect.value = aspect;
  if (scopeWant !== want) {
    scopeWant = want;
    u.uScopeOn.value = 0;
    void Promise.all([tex(`hud/scope_normal_${alt}ul`), tex(`hud/scope_sniper_${alt}ul`)]).then(([n, t]) => {
      if (scopeWant !== want) return;
      u.tScopeN.value = n; u.tScopeT.value = t; scopeReady = !!t;
    });
    scopeReady = false;
  }
  u.uScopeOn.value = scopeReady ? 1 : 0;
  // (without the normal map the lens still darkens, unbent)
  u.uScopeAmount.value = u.tScopeN.value ? 0.1 : 0;
}
/**
 * The crosshair of the weapon held (its script's part of its sprite sheet; null: none, hidden while zoomed or not in the player's eyes),
 * and the view's size in pixels.
 */
export function setCrosshair(part: { file: string; x: number; y: number; width: number; height: number } | null, view: [number, number]) {
  const u = overlayUniforms;
  if (!part) { u.uXhairOn.value = 0; return; }
  const want = JSON.stringify(part);
  if (xhairAsked !== want) {
    xhairAsked = want;
    xhairReady = false;
    void tex(part.file.replace(/\\/g, "/")).then((t) => {
      if (xhairAsked !== want || !t) return;
      const w = t.image.width || 1, h = t.image.height || 1;
      u.tXhair.value = t;
      u.uXhairPart.value.set(part.x / w, part.y / h, (part.x + part.width) / w, (part.y + part.height) / h);
      u.uXhairSize.value.set(part.width, part.height);
      xhairReady = true;
    });
  }
  u.uXhairView.value.set(view[0], view[1]);
  u.uXhairOn.value = xhairReady ? 1 : 0;
}
let xhairAsked = "";
let xhairReady = false;
let scopeWant = "";
let scopeReady = false;
let meterAsked = "";
let meterReady = false;
/** A HUD texture, once (clamped at its edges; `repeat`: repeating down, as the meter's sliding base). */
function tex(name: string, repeat = false) {
  const key = `${name}|${repeat}`;
  let p = scopeTextures.get(key);
  if (!p) {
    p = frames(name, 1).then((f) => { const t = f[0] ?? null; if (t) { t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.needsUpdate = true; } return t; });
    scopeTextures.set(key, p);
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
   * Every frame: the conditions of the player seen from his eyes (null: none), the burn level (BurnLevel: in over 0.3 s, out by the
   * end of the flames), and the water's overlay when the eye is under it. Sets the present pass's uniforms.
   */
  update(conditions: Readonly<Record<ConditionKey, boolean>> | null, team: number, burnLevel: number, time: number, underwater: string | null = null) {
    const u = overlayUniforms;
    const on = conditions ? (Object.keys(conditions) as ConditionKey[]).filter((k) => conditions[k] && overlayMaterial(k, team)) : [];
    this.order = this.order.filter((k) => on.includes(k));
    for (const k of on) if (!this.order.includes(k)) this.order.push(k);
    const key = this.order.at(-1);
    // (the water's own overlay under it, CViewRender::DrawUnderwaterOverlay, when no condition's is showing: one is drawn at a time here)
    const path = key ? overlayMaterial(key, team) : underwater;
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

