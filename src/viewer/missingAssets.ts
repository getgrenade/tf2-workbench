/**
 * What the Source engine draws for what it cannot find: a texture that is missing is its pink and black checkerboard, and a model that is
 * missing is models/error.mdl (the red ERROR letters). Every renderer of the app (characters, items, props, the map) uses these, so a
 * missing file is plain to see rather than a flat grey that looks like a texture.
 */

import * as THREE from "three";

/** The model the engine draws in place of one it cannot load. */
export const ERROR_MODEL = "models/error.mdl";

/** Checks across the texture: the engine's error texture repeats over a model's UV sheet in squares this size. */
const CELLS = 8;
const CELL = 4;

let checker: THREE.DataTexture | null = null;

/** The pink and black checkerboard of a missing texture (one texture, shared). */
export function missingTexture(): THREE.DataTexture {
  if (checker) return checker;
  const size = CELLS * CELL;
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pink = (Math.floor(x / CELL) + Math.floor(y / CELL)) % 2 === 0;
      const i = (y * size + x) * 4;
      rgba[i] = pink ? 255 : 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = pink ? 255 : 0;
      rgba[i + 3] = 255;
    }
  }
  checker = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  checker.colorSpace = THREE.SRGBColorSpace;
  checker.wrapS = checker.wrapT = THREE.RepeatWrapping;
  // hard edges up close, as the engine's point-sampled error texture has
  checker.magFilter = THREE.NearestFilter;
  checker.minFilter = THREE.NearestMipmapLinearFilter;
  checker.generateMipmaps = true;
  checker.needsUpdate = true;
  return checker;
}

/** Whether a material names a colour texture (so one that did not load is missing, not merely absent): `$basetexture`, or an eye's `$iris`. */
export function namesBaseTexture(params: Record<string, string> | undefined): boolean {
  if (!params) return false;
  return ["$basetexture", "$iris"].some((k) => {
    const v = params[k];
    return typeof v === "string" && v.trim() !== "";
  });
}
