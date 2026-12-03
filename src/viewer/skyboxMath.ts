/**
 * Skyboxes of the game: `materials/skybox/<name>{ft,bk,lf,rt,up,dn}.vmt`, six pictures of the sky seen from inside a box around the camera
 * (the `sky` shader draws them at infinity, so they turn with the view and never move with it). The shader multiplies the texture by the
 * material's `$color` (1 unless it says; see `tintPicture`) and puts the VMT's `$basetexturetransform` on the coordinates of each face; the textures of most skies are cut off
 * at the horizon and are stretched twice as tall by that transform, with the last row repeating below (a clamped texture).
 *
 * This file is the geometry: which direction each face is in, where a direction hits a face, and how the six faces become the
 * cube texture of three.js. Directions are Source's (x forward, y left, z up) unless it says viewer.
 */

export type SkyFace = "ft" | "bk" | "lf" | "rt" | "up" | "dn";
export const SKY_FACES: readonly SkyFace[] = ["ft", "bk", "lf", "rt", "up", "dn"];

type V3 = readonly [number, number, number];

/**
 * The faces as seen from inside the box: the direction of the face, and where the right and the top of its picture point. These are
 * the engine's: rt +x, lf -x, bk +y, ft -y (the SDK's vtf.h CUBEMAP_FACE_* and vbsp's default cubemap, which copies the sky's faces
 * into them), with the pictures laid on as its sky drawing does (Quake's st_to_vec, which Source keeps). The right edge of ft meets
 * the left edge of lf, lf meets bk, bk meets rt and rt meets ft; the top of up is next to lf, its right to ft, its bottom to rt and its left to bk.
 */
const FRAMES: Record<SkyFace, { n: V3; right: V3; up: V3 }> = {
  rt: { n: [1, 0, 0], right: [0, -1, 0], up: [0, 0, 1] },
  lf: { n: [-1, 0, 0], right: [0, 1, 0], up: [0, 0, 1] },
  bk: { n: [0, 1, 0], right: [1, 0, 0], up: [0, 0, 1] },
  ft: { n: [0, -1, 0], right: [-1, 0, 0], up: [0, 0, 1] },
  up: { n: [0, 0, 1], right: [0, -1, 0], up: [-1, 0, 0] },
  dn: { n: [0, 0, -1], right: [0, -1, 0], up: [1, 0, 0] },
};

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The face a direction looks at, and where on its picture (u right, v down, both 0..1). */
export function skyLookup(d: V3): { face: SkyFace; u: number; v: number } {
  const [x, y, z] = d, ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  const face: SkyFace = ax >= ay && ax >= az ? (x > 0 ? "rt" : "lf") : ay >= az ? (y > 0 ? "bk" : "ft") : z > 0 ? "up" : "dn";
  const f = FRAMES[face];
  const m = Math.max(Math.abs(dot(d, f.n)), 1e-12);
  return { face, u: 0.5 + 0.5 * dot(d, f.right) / m, v: 0.5 - 0.5 * dot(d, f.up) / m };
}

/** The direction (not normalised) of a point of a face's picture; the other way round from `skyLookup`. */
export function skyDirection(face: SkyFace, u: number, v: number): [number, number, number] {
  const f = FRAMES[face], r = 2 * u - 1, t = 1 - 2 * v;
  return [f.n[0] + f.right[0] * r + f.up[0] * t, f.n[1] + f.right[1] * r + f.up[1] * t, f.n[2] + f.right[2] * r + f.up[2] * t];
}

/** A VMT texture transform: `center 0 0 scale 1 2 rotate 0 translate 0 0`. */
export interface TextureTransform {
  center: [number, number];
  scale: [number, number];
  rotate: number;
  translate: [number, number];
}

export const IDENTITY_TRANSFORM: TextureTransform = { center: [0.5, 0.5], scale: [1, 1], rotate: 0, translate: [0, 0] };

export function parseTextureTransform(value: string | undefined): TextureTransform {
  const t: TextureTransform = { center: [0.5, 0.5], scale: [1, 1], rotate: 0, translate: [0, 0] };
  if (!value) return t;
  const words = value.trim().split(/\s+/);
  const num = (i: number) => { const n = Number(words[i]); return Number.isFinite(n) ? n : 0; };
  for (let i = 0; i < words.length; i++) {
    const key = words[i].toLowerCase();
    if (key === "center") { t.center = [num(i + 1), num(i + 2)]; i += 2; }
    else if (key === "scale") { t.scale = [num(i + 1), num(i + 2)]; i += 2; }
    else if (key === "rotate") { t.rotate = num(i + 1); i += 1; }
    else if (key === "translate") { t.translate = [num(i + 1), num(i + 2)]; i += 2; }
  }
  return t;
}

/** The coordinates a transform gives a point: moved to the centre, scaled, turned, moved back and then translated. */
export function applyTransform(t: TextureTransform, u: number, v: number): [number, number] {
  const x = (u - t.center[0]) * t.scale[0], y = (v - t.center[1]) * t.scale[1];
  const a = t.rotate * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s + t.center[0] + t.translate[0], x * s + y * c + t.center[1] + t.translate[1]];
}

/** The picture of a face: its pixels (RGBA), the transform of its material and whether the texture is clamped on each side (else it repeats). */
export interface SkyPicture {
  width: number;
  height: number;
  rgba: Uint8Array | Uint8ClampedArray;
  transform: TextureTransform;
  clampS: boolean;
  clampT: boolean;
}

/** The order of the faces of a cube texture in three.js: +x, -x, +y, -y, +z, -z (of the viewer, which is y up). */
const CUBE_DIRECTIONS: readonly V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/**
 * The direction (of the viewer: x to the side, y up, z forward) that a pixel of a face of a three.js cube texture shows: the faces are laid
 * out as in OpenGL, and three.js turns the x of a cube texture that is not a render target round before it looks.
 * `s` and `t` run over the picture from its left and its top, 0..1.
 */
export function cubeFaceDirection(index: number, s: number, t: number): [number, number, number] {
  const sc = 2 * s - 1, tc = 2 * t - 1;
  const d: [number, number, number] =
    index === 0 ? [1, -tc, -sc] : index === 1 ? [-1, -tc, sc] : index === 2 ? [sc, 1, tc] : index === 3 ? [sc, -1, -tc] : index === 4 ? [sc, -tc, 1] : [-sc, -tc, -1];
  return [-d[0], d[1], d[2]];
}

/** A direction of the viewer (x side, y up, z forward) in Source's (x forward, y left, z up). */
export const viewerToSource = (v: V3): [number, number, number] => [v[2], v[0], v[1]];

/**
 * A face's pixels (sRGB) times its material's `$color`, as the `sky` shader draws them (sky_dx9.cpp / sky_hdr_dx9.cpp: the texture read
 * as linear, `color.rgb *= InputScale.rgb`, written as sRGB). A map can darken a sky this way: pd_snowville_event's own sky_stormfront_02
 * is the lavender sky_stormfront_01 times [0.02 0.1 0.15], a night. Returns the pixels as they were when the colour is 1.
 */
export function tintPicture(rgba: Uint8Array | Uint8ClampedArray, color: readonly number[]): Uint8Array | Uint8ClampedArray {
  if (color.length < 3 || (color[0] === 1 && color[1] === 1 && color[2] === 1)) return rgba;
  const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const lut = [0, 1, 2].map((k) => Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * toSrgb(Math.min(1, toLinear(i / 255) * Math.max(0, color[k]))))));
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    out[i] = lut[0][rgba[i]]; out[i + 1] = lut[1][rgba[i + 1]]; out[i + 2] = lut[2][rgba[i + 2]]; out[i + 3] = rgba[i + 3];
  }
  return out;
}

/** The colour of a picture at a point of its face (0..1), bilinear; the result is written to `out` as 0..255. */
function sample(p: SkyPicture, u: number, v: number, out: number[]) {
  const [tu, tv] = applyTransform(p.transform, u, v);
  // a texel in from the edges, as the engine draws its sky (its faces' outer texels are often lighter or darker: a seam otherwise)
  const inset = (t: number, n: number) => (n > 2 ? Math.min(n - 2, Math.max(1, t)) : t);
  const x = inset(tu * p.width - 0.5, p.width), y = inset(tv * p.height - 0.5, p.height);
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const wrap = (i: number, n: number, clamp: boolean) => (clamp ? Math.min(n - 1, Math.max(0, i)) : ((i % n) + n) % n);
  const xa = wrap(x0, p.width, p.clampS), xb = wrap(x0 + 1, p.width, p.clampS), ya = wrap(y0, p.height, p.clampT), yb = wrap(y0 + 1, p.height, p.clampT);
  const px = p.rgba;
  const i00 = (ya * p.width + xa) * 4, i10 = (ya * p.width + xb) * 4, i01 = (yb * p.width + xa) * 4, i11 = (yb * p.width + xb) * 4;
  for (let c = 0; c < 3; c++) out[c] = (px[i00 + c] * (1 - fx) + px[i10 + c] * fx) * (1 - fy) + (px[i01 + c] * (1 - fx) + px[i11 + c] * fx) * fy;
}

/** The six pictures of a cube texture of three.js (RGBA, `size` pixels square), looked up from the faces of a sky. */
export function buildCubeFaces(pictures: Record<SkyFace, SkyPicture>, size: number): Uint8ClampedArray<ArrayBuffer>[] {
  return CUBE_DIRECTIONS.map((_, index) => buildCubeFace(pictures, size, index));
}

export function buildCubeFace(pictures: Record<SkyFace, SkyPicture>, size: number, index: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(size * size * 4);
  const rgb = [0, 0, 0];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hit = skyLookup(viewerToSource(cubeFaceDirection(index, (x + 0.5) / size, (y + 0.5) / size)));
      sample(pictures[hit.face], hit.u, hit.v, rgb);
      const i = (y * size + x) * 4;
      out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2]; out[i + 3] = 255;
    }
  }
  return out;
}

/** How a flat picture looks into a sky: turned about the vertical and tilted up (degrees), with a horizontal field of view. */
export interface SkyView {
  turn: number;
  tilt: number;
  fov: number;
}

/**
 * A sky as a camera of the game sees it, w × h pixels (RGBA, opaque): each pixel's direction looked up on the sky's faces, as the `sky`
 * shader does. Turn 0 looks the way the sky's front face does, a positive turn to the left (Source's angles), a positive tilt up.
 */
export function renderSkyView(pictures: Record<SkyFace, SkyPicture>, view: SkyView, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4);
  const yaw = (view.turn * Math.PI) / 180, pitch = (view.tilt * Math.PI) / 180;
  // (Source: x forward, y left, z up; the camera looks along the front face's direction at turn 0)
  const base = FRAMES.ft.n;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fx = base[0] * cy - base[1] * sy, fy = base[0] * sy + base[1] * cy;
  const forward: V3 = [fx * cp, fy * cp, sp];
  const right: V3 = [fy, -fx, 0];
  // up = right × forward
  const up: V3 = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const tx = Math.tan((Math.min(170, Math.max(1, view.fov)) * Math.PI) / 360), ty = (tx * h) / w;
  const rgb = [0, 0, 0];
  const d: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    const v = (1 - (2 * (y + 0.5)) / h) * ty;
    for (let x = 0; x < w; x++) {
      const u = ((2 * (x + 0.5)) / w - 1) * tx;
      d[0] = forward[0] + right[0] * u + up[0] * v;
      d[1] = forward[1] + right[1] * u + up[1] * v;
      d[2] = forward[2] + right[2] * u + up[2] * v;
      const hit = skyLookup(d);
      sample(pictures[hit.face], hit.u, hit.v, rgb);
      const i = (y * w + x) * 4;
      out[i] = rgb[0]; out[i + 1] = rgb[1]; out[i + 2] = rgb[2]; out[i + 3] = 255;
    }
  }
  return out;
}
