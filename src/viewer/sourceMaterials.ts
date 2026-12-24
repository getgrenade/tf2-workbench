import { missingTexture, namesBaseTexture } from "./missingAssets";
import { spellColor } from "./spellPaints";
import * as THREE from "three";
import { particleBlending } from "./particles/blending";
import { eyeFragmentShader, eyeVertexShader } from "./eyeShader";
import { parseColor, parseVec, resolvePhongTint, type EyeballData, type MaterialData, type TextureData } from "./payload";
import { animationFrame, baseTextureAnimation, evaluateMaterialVars, hasTimeProxies, type FrameAnimation, type MaterialEffects, modulationColor, textureTransform, type Rgb } from "./proxies";
import { fragmentShader, sheenFragmentShader, sheenVertexShader, vertexShader } from "./sourceShader";
import { loadMaterial, loadTextureFrames } from "../api";
import { parseMaterial } from "./payload";
import { CUBEMAP_MATERIAL } from "./reflection";

/** The frames of an animated detail texture from the bytes of `loadTextureFrames`: width, height, count (u32 little endian), then RGBA8 frames. */
export function parseTextureFrames(buffer: ArrayBuffer): TextureData[] {
  const header = new DataView(buffer);
  if (buffer.byteLength < 12) return [];
  const width = header.getUint32(0, true), height = header.getUint32(4, true), count = header.getUint32(8, true);
  const size = width * height * 4;
  if (!size || buffer.byteLength < 12 + count * size) return [];
  return Array.from({ length: count }, (_, i) => ({ width, height, rgba: new Uint8Array(buffer, 12 + i * size, size) }) as TextureData);
}

/** Uniform objects shared by every material so one update relights the whole scene. */
export type SharedUniforms = Record<string, THREE.IUniform>;

/** A material whose proxies depend on time (Sine, TextureScroll, ...): re-evaluated every frame. */
interface DynamicMaterial {
  material: THREE.ShaderMaterial;
  data: MaterialData;
  paint: Rgb | null;
  fx?: MaterialEffects;
  frames: THREE.Texture[];
  anim: FrameAnimation | null;
  /** The frames of an animated normal map ($bumpmap), which the Ubercharge material cycles. */
  bumpFrames?: THREE.Texture[];
  bumpAnim?: FrameAnimation | null;
  /** The fire layer of a burning character ($detail with blend mode 6): its texture name and animation; the frames arrive when loaded. */
  detail?: string;
  detailAnim?: FrameAnimation | null;
  /** A $detail faded over the base (blend mode 3, TCOMBINE_FADE: the Missed Connection's static): its texture name and animation. */
  fade?: string;
  fadeAnim?: FrameAnimation | null;
}

/**
 * Source-style materials and their textures: decodes VMT data into shader materials, caches textures, and keeps the
 * time driven proxies of the materials in use up to date.
 */
export class SourceMaterials {
  readonly textures = new Map<string, THREE.Texture>();
  readonly emptyCube = new THREE.CubeTexture(
    Array.from({ length: 6 }, () => makeTexture({ width: 1, height: 1, rgba: new Uint8Array([0, 0, 0, 255]) }, "linear")),
  );
  readonly white = makeTexture({ width: 1, height: 1, rgba: new Uint8Array([255, 255, 255, 255]) }, "srgb");
  /** What a material without a diffuse texture shows (the compiler's preview before a texture is picked): the plain grey, RGB 115 (the GRAY switch's, see uGray in sourceShader.ts). */
  readonly grey = makeTexture({ width: 1, height: 1, rgba: new Uint8Array([115, 115, 115, 255]) }, "srgb");
  wireframe = false;
  private dynamic: DynamicMaterial[] = [];
  /** Animated detail textures by name, once loaded (null: loading or unavailable). */
  private readonly detailFrames = new Map<string, THREE.Texture[] | null>();
  /** What every weapon's sheen pass is drawn from (all the game's weapons name the same): the cubemap and the frames of the sweeping mask. */
  private sheenAssets: { cube: THREE.CubeTexture | null; mask: THREE.Texture[] } | null = null;
  private sheenLoading: Promise<void> | null = null;
  /** The materials drawing a sheen, whose mask frame follows the clock. */
  private sheened: { material: THREE.ShaderMaterial; wait: number; speed: number }[] = [];
  /** Materials shared by every mesh that uses the same VMT and paint (they hold no per-entity state). */
  private cache = new Map<string, THREE.ShaderMaterial>();

  constructor(
    private readonly maxAnisotropy: number,
    readonly shared: SharedUniforms,
  ) {}

  /**
   * Puts new pixels into a texture of a material wherever it is drawn (a replaced texture, see textureOverrides.ts). The image must have the
   * size the texture was made with; a texture not made yet takes the material's own data when it is.
   */
  replaceTexture(path: string, slot: string, data: TextureData) {
    const tex = this.textures.get(`${path}#${slot}`) as THREE.DataTexture | undefined;
    if (!tex) return;
    tex.image = { data: data.rgba, width: data.width, height: data.height };
    tex.needsUpdate = true;
  }

  texture(m: MaterialData, slot: string): THREE.Texture | null {
    const data = m.textures[slot];
    if (!data) return null;
    const key = `${m.path}#${slot}`;
    let tex = this.textures.get(key);
    if (!tex) {
      tex = makeTexture(data, slot === "base" || slot.startsWith("base_f") || slot === "ao" || slot === "tex2" ? "srgb" : slot === "warp" || slot === "phongwarp" ? "warp" : "linear");
      tex.anisotropy = this.maxAnisotropy;
      this.textures.set(key, tex);
    }
    return tex;
  }

  cubemap(m: MaterialData): THREE.CubeTexture | null {
    const key = `${m.path}#cube`;
    let cube = this.textures.get(key) as THREE.CubeTexture | undefined;
    if (!cube) {
      const faces = [0, 1, 2, 3, 4, 5].map((i) => m.textures[`env${i}`]);
      if (faces.some((f) => !f)) return null;
      // Face images keep their file order (+X -X +Y -Y +Z -Z in Source axes); D3D and GL share face orientation.
      cube = new THREE.CubeTexture(faces.map((f) => makeTexture(f, "srgb")));
      cube.colorSpace = THREE.SRGBColorSpace;
      cube.generateMipmaps = true;
      cube.minFilter = THREE.LinearMipmapLinearFilter;
      cube.magFilter = THREE.LinearFilter;
      cube.flipY = false;
      cube.needsUpdate = true;
      this.textures.set(key, cube);
    }
    return cube;
  }

  /** EyeRefract material; `eye` carries the origin and iris projection from the MDL eyeball. */
  makeEyeMaterial(m: MaterialData, eye: EyeballData): THREE.ShaderMaterial {
    const p = m.params;
    const num = (k: string, d: number) => (p[k] !== undefined && !Number.isNaN(Number(p[k])) ? Number(p[k]) : d);
    const black = this.white;
    const cornea = this.texture(m, "cornea");
    // the older Eyes shader: its $basetexture is the white of the eye, its $iris the pupil over it
    const classic = m.shader === "eyes";
    const iris = classic ? this.texture(m, "iris") : this.texture(m, "base");
    const sclera = classic ? this.texture(m, "base") : null;
    const ao = this.texture(m, "ao");
    const warp = this.texture(m, "warp");
    const cube = this.cubemap(m);
    const [aoR, aoG, aoB] = parseColor(p["$ambientocclcolor"], [0.33, 0.33, 0.33]);
    return new THREE.ShaderMaterial({
      vertexShader: eyeVertexShader,
      fragmentShader: eyeFragmentShader,
      wireframe: this.wireframe,
      uniforms: {
        ...this.shared,
        tCornea: { value: cornea ?? black },
        // (an iris the material names but that did not load: the engine's checkerboard)
        tIris: { value: iris ?? (namesBaseTexture(m.params) ? missingTexture() : black) },
        tAO: { value: ao ?? black },
        uClassic: { value: classic },
        tSclera: { value: sclera ?? black },
        tWarp: { value: warp ?? black },
        tCube: { value: cube ?? this.emptyCube },
        uHasWarp: { value: !!warp },
        uHasCube: { value: !!cube },
        uEnvWorld: { value: (p["$envmap"] ?? "").toLowerCase() === "env_cubemap" },
        uHalfLambert: { value: Number(p["$halflambert"] ?? 0) !== 0 },
        uEyeOrigin: { value: new THREE.Vector3(...eye.origin) },
        uIrisU: { value: new THREE.Vector4(...eye.irisU) },
        uIrisV: { value: new THREE.Vector4(...eye.irisV) },
        uDilation: { value: num("$dilation", 0.5) },
        uGlossiness: { value: num("$glossiness", 1) },
        uCorneaBumpStrength: { value: num("$corneabumpstrength", 1) },
        uParallaxStrength: { value: num("$parallaxstrength", 0.25) },
        uAmbientOcclColor: { value: new THREE.Vector3(aoR, aoG, aoB) },
      },
    });
  }

  /**
   * The material for a mesh: shared between entities for the same VMT and paint, except eye materials, which carry
   * the eyeball's own constants. Shared materials are never disposed (their textures are cached anyway).
   */
  material(m: MaterialData | null, eye?: EyeballData, paint: Rgb | null = null, fx?: MaterialEffects, skin?: THREE.Texture | null): THREE.ShaderMaterial {
    if (m && eye && (m.shader === "eyerefract" || m.shader === "eyes")) return this.makeMaterial(m, eye, paint);
    // (his health matters only to a material with a Health proxy: the others are not made again for every hit)
    if (fx?.health !== undefined && !m?.proxies.some((p) => p.name === "health")) {
      const { health: _health, ...rest } = fx;
      fx = Object.keys(rest).length ? rest : undefined;
    }
    const key = `${m?.path ?? ""}|${paint ? paint.join(",") : ""}${fx ? `|${JSON.stringify(fx)}` : ""}${skin ? `|skin:${skin.uuid}` : ""}`;
    let mat = this.cache.get(key);
    if (!mat) {
      mat = this.makeMaterial(m, undefined, paint, fx, skin);
      mat.userData.shared = true;
      this.cache.set(key, mat);
    }
    return mat;
  }

  /** Starts loading the sheen's cubemap and mask (once): cubemaps/cubemap_sheen001 and effects/animatedsheen/animatedsheen0, as every weapon VMT names them. */
  private loadSheen(cubeName: string, maskName: string) {
    this.sheenLoading ??= (async () => {
      const [cubeData, maskBuffer] = await Promise.all([
        loadMaterial(CUBEMAP_MATERIAL(cubeName.toLowerCase())).then(parseMaterial),
        loadTextureFrames(maskName.toLowerCase()),
      ]);
      const mask = parseTextureFrames(maskBuffer).map((frame) => {
        const t = makeTexture(frame, "linear");
        t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        return t;
      });
      this.sheenAssets = { cube: this.cubemap(cubeData), mask };
    })().catch((error) => console.error("Weapon sheen unavailable", error));
  }

  /**
   * The sheen pass of a killstreak weapon's material (one whose VMT has $sheenpassenabled; null for any other): drawn over the weapon's
   * mesh by a mesh of its own, sharing its geometry and skeleton. One per sheen (its colour, and where its mask lies on that weapon).
   */
  sheenMaterial(m: MaterialData | null, sheen: NonNullable<MaterialEffects["sheen"]>): THREE.ShaderMaterial | null {
    const p = m?.params ?? {};
    if (!m || Math.trunc(Number(p["$sheenpassenabled"] ?? 0)) === 0) return null;
    this.loadSheen(p["$sheenmap"] ?? "cubemaps/cubemap_sheen001", p["$sheenmapmask"] ?? "effects/animatedsheen/animatedsheen0");
    // (one material per colour and place on the weapon: its timing is set on it, so a speed being dragged does not make new ones)
    const { wait, speed, ...look } = sheen;
    const key = `sheen|${JSON.stringify(look)}`;
    let material = this.cache.get(key);
    if (!material) {
      material = new THREE.ShaderMaterial({
        vertexShader: sheenVertexShader,
        fragmentShader: sheenFragmentShader,
        userData: { noShadow: true, shared: true },
        transparent: true,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
        uniforms: {
          uSheen: { value: 0 },
          uSheenTint: { value: new THREE.Vector3(...sheen.tint) },
          uSheenIndex: { value: sheen.index },
          uSheenDir: { value: sheen.dir },
          uSheenScale: { value: new THREE.Vector2(...sheen.scale) },
          uSheenOffset: { value: new THREE.Vector2(...sheen.offset) },
          tSheenCube: { value: this.emptyCube },
          tSheenMask: { value: this.white },
        },
      });
      this.cache.set(key, material);
      this.sheened.push({ material, wait, speed: speed ?? 1 });
    }
    const timing = this.sheened.find((d) => d.material === material);
    if (timing) { timing.wait = wait; timing.speed = speed ?? 1; }
    return material;
  }

  /** Starts loading the frames of a detail texture (once); materials that use it pick them up on their next update. */
  private loadDetail(name: string) {
    if (this.detailFrames.has(name)) return;
    this.detailFrames.set(name, null);
    Promise.resolve().then(() => loadTextureFrames(name)).then((buffer) => {
      const frames = parseTextureFrames(buffer).map((frame) => makeTexture(frame, "srgb"));
      this.detailFrames.set(name, frames.length ? frames : null);
    }).catch((error) => console.error(`Detail texture ${name} unavailable`, error));
  }

  /** Lets go of the materials made with a skin (a war paint's texture) that is no longer worn. */
  forgetSkin(skin: THREE.Texture) {
    for (const [k, mat] of [...this.cache]) {
      if (!k.endsWith(`|skin:${skin.uuid}`)) continue;
      this.cache.delete(k);
      mat.dispose();
    }
  }

  /** Forgets the materials and textures of the VMT paths `match` accepts, so they are read again (their files changed). */
  purge(match: (path: string) => boolean) {
    for (const [k, tex] of [...this.textures]) {
      if (!match(k.split("#")[0])) continue;
      tex.dispose();
      this.textures.delete(k);
    }
    for (const k of [...this.cache.keys()]) if (match(k.split("|")[0])) this.cache.delete(k);
  }

  setWireframe(on: boolean) {
    this.wireframe = on;
    for (const mat of this.cache.values()) mat.wireframe = on;
  }

  /** Builds the Source-style material for a VMT (or a flat gray fallback). */
  /** `skin`: a base texture in place of the material's own (a war-painted weapon's, see warPaintCompositor.ts). */
  makeMaterial(m: MaterialData | null, eye?: EyeballData, paint: Rgb | null = null, fx?: MaterialEffects, skin?: THREE.Texture | null): THREE.ShaderMaterial {
    if (m && eye && (m.shader === "eyerefract" || m.shader === "eyes")) return this.makeEyeMaterial(m, eye);
    const p = m?.params ?? {};
    // the engine reads a switch as a whole number (GetIntValue): "$phong" ".5" is 0, off
    const flag = (k: string) => Math.trunc(Number(p[k] ?? 0)) !== 0;
    const num = (k: string, d: number) => (p[k] !== undefined && !Number.isNaN(Number(p[k])) ? Number(p[k]) : d);

    const base = skin ?? (m ? this.texture(m, "base") : null);
    // a material that could not be read, or whose colour texture could not: the engine's pink and black checkerboard, not a plain grey
    const missing = !skin && !base && (!m || namesBaseTexture(m.params));
    // a self-shadowing bump map ($ssbump) holds the weights of three lighting directions, not a normal: read as one it would only darken
    const bump = m && !flag("$ssbump") ? this.texture(m, "bump") : null;
    const warp = m ? this.texture(m, "warp") : null;
    const phongWarp = m ? this.texture(m, "phongwarp") : null;
    const exp = m ? this.texture(m, "exponent") : null;
    const tex2 = m ? this.texture(m, "tex2") : null;
    // DecalModulate (a bullet hole modelled as a quad): the picture multiplies what is behind it (2 * src * dst), so mid grey leaves it unchanged
    const decalModulate = m?.shader === "decalmodulate";
    const unlit = m?.shader === "unlitgeneric" || m?.shader === "unlittwotexture" || decalModulate;
    const envMask = m ? this.texture(m, "envmask") : null;
    const illumMask = m ? this.texture(m, "illum") : null;
    // a detail layer that colours the base (the burn's mode 6 is a layer of its own)
    const detailMode = num("$detailblendmode", 0);
    const detailMat = m && [0, 1, 8].includes(detailMode) && p["$detail"] ? this.texture(m, "detail") : null;
    // a detail faded over the base by $detailblendfactor (mode 3): its frames (an animated static), set each frame with the factor its proxies make
    const fade = m && detailMode === 3 && p["$detail"] ? p["$detail"] : undefined;
    if (fade) this.loadDetail(fade);
    const [fMin, fMid, fMax] = parseVec(p["$phongfresnelranges"], [0, 0.5, 1]);
    const eyes = m?.shader === "eyerefract"; // eyerefract without eyeball data falls back to this shader
    // Refract bends what is behind it; there is no picture of that to bend here, so it is drawn as the clear, tinted glass it stands for
    const refract = m?.shader === "refract";
    const translucent = flag("$translucent") || refract;
    const alphaTest = flag("$alphatest");
    // CBaseShader::SetNormalBlendingShadowState: the base texture's alpha blends only when the material is not alpha tested; with $alphatest
    // ($translucent or not) it is cut out and drawn opaque, writing depth (the Festive Stocking's sock and wire). $alpha below 1 still blends.
    const blended = refract || (translucent && (!alphaTest || num("$alpha", 1) < 1));
    const envCube = m ? this.cubemap(m) : null;
    // The proxies (ItemTintColor -> SelectFirstIfNonZero -> ... -> $color2) decide the tint: an item's paint,
    // else its $colortint_base. The shader gets $color * $color2 in linear space.
    const now = performance.now() / 1000;
    // (a model's own $color is not drawn: studiorender sets the material's colour modulation to the entity's render colour before each draw,
    // over it (IMaterial::ColorModulate); only a proxy writing $color as it binds changes it. The Spirit of Giving's screen stays green)
    const vars = evaluateMaterialVars(withoutStaticColor(p), m?.proxies ?? [], { paint, time: now, fx });
    const modulation = modulationColor(vars);
    if (refract && p["$refracttint"]) {
      const t = parseColor(p["$refracttint"], [1, 1, 1]);
      for (let i = 0; i < 3; i++) modulation[i] *= Math.pow(Math.min(Math.max(t[i] ?? t[0], 0), 1), 2.2);
    }
    const xf = textureTransform(vars);
    const detailXf = textureTransform(vars, "$detailtexturetransform");
    const selfIllum = flag("$selfillum");
    // The shaders do not have a combination of $blendtintbybasealpha with $selfillum (both read the base alpha): the glowing layer of an item
    // that has both (the ghost trail of the Haunted Henchman) is tinted as a whole, the way HLMV draws it, not by its alpha.
    const blendTint = flag("$blendtintbybasealpha") && !selfIllum;
    const [siMin, siMax, siExp] = parseVec(p["$selfillumfresnelminmaxexp"], [0, 1, 1]);
    const siBias = siMax !== 0 ? siMin / siMax : 0;
    // proxies may drive the tint (Sine on $selfillumtint pulses the glow)
    const siTintVar = vars["$selfillumtint"];
    const siTint = siTintVar ? [siTintVar[0] ?? 1, siTintVar[1] ?? siTintVar[0] ?? 1, siTintVar[2] ?? siTintVar[0] ?? 1] : parseColor(p["$selfillumtint"], [1, 1, 1]);
    const additive = flag("$additive");
    // CBaseShader::TextureIsTranslucent: the base texture's alpha is opacity only on a $translucent or $alphatest material, and not when it is the
    // self-illum mask or the envmap mask ($opaquetexture says it never is)
    // (and not in the Skin shader when the alpha is the phong mask: skin_ps20b.fxc takes the material's own alpha then, `lerp(baseColor.a * alpha, alpha, $basemapalphaphongmask)`: the translucent eyes of Sight for Sore Eyes are opaque)
    const phongSkinMask = flag("$phong") && !eyes && (!!warp || flag("$basemapalphaphongmask") || !!bump) && flag("$basemapalphaphongmask");
    const baseAlphaIsOpacity = (translucent || alphaTest) && !selfIllum && !flag("$basealphaenvmapmask") && !flag("$opaquetexture") && !phongSkinMask;
    const envTint = parseColor(p["$envmaptint"], [1, 1, 1]);
    const phong = flag("$phong") && !eyes;
    // WantsSkinShader() in vertexlitgeneric_dx9_helper.cpp: phong materials with a lightwarp (or
    // base-alpha phong mask, or a bump map) are drawn by the Skin shader, which forces half-lambert.
    const skinPath = phong && (!!warp || flag("$basemapalphaphongmask") || !!bump);
    // a phong tint the proxies make (the paint chain: $color2 * $yellow ...) is the tint the material has
    const proxiedTint = (m?.proxies ?? []).some((x) => Object.entries(x.params).some(([k, v]) => k.toLowerCase() === "resultvar" && v.toLowerCase() === "$phongtint")) ? vars["$phongtint"] : undefined;
    const tint = resolvePhongTint(proxiedTint ? { ...p, "$phongtint": proxiedTint.join(" ") } : p, !!exp);

    const material = new THREE.ShaderMaterial({
      // translucent and additive layers (glass, glows) do not cast a ground shadow
      userData: { noShadow: blended || additive || decalModulate },
      vertexShader,
      fragmentShader,
      wireframe: this.wireframe,
      side: flag("$nocull") ? THREE.DoubleSide : THREE.FrontSide,
      // (a cloaking Spy is see-through, still writing depth so his far side stays hidden)
      transparent: blended || additive || !!fx?.cloak,
      // a translucent material does not write depth in the engine: what lies behind it (the pupil under the glass of Sight for Sore Eyes) is drawn through it, whatever order the triangles come in
      ...(blended ? { depthWrite: false } : {}),
      // $additive adds the colour to the frame without writing depth. The engine blends it as SRC_ALPHA, ONE (BT_BLENDADD) only when
      // the base texture's alpha counts as translucency (see baseAlphaIsOpacity), else as ONE, ONE (BT_ADD): the output alpha is then 1
      // (uUseBaseAlpha is off), which makes SRC_ALPHA, ONE the same plain add. The Airdog's goggle lens and the Jarate liquid are added
      // whole although their base alpha is a mask.
      ...(additive ? { ...particleBlending(true), depthWrite: false } : {}),
      ...(decalModulate ? { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
      uniforms: {
        ...this.shared,
        tBase: { value: base ?? (missing ? missingTexture() : this.grey) },
        tBodyMask: { value: this.white },
        uBodyHideBits: { value: 0 },
        tBump: { value: bump ?? this.white },
        tWarp: { value: warp ?? this.white },
        tPhongWarp: { value: phongWarp ?? this.white },
        uHasPhongWarp: { value: !!phongWarp },
        tExp: { value: exp ?? this.white },
        uHasBump: { value: !!bump },
        uUnlit: { value: unlit },
        uDecalModulate: { value: decalModulate },
        tTex2: { value: tex2 ?? this.white },
        uHasTex2: { value: !!tex2 && m?.shader === "unlittwotexture" },
        uMod2x: { value: flag("$mod2x") ? 1 : 0 },
        tDetail: { value: this.white },
        uHasDetail: { value: false },
        uDetailScale: { value: num("$detailscale", 1) },
        uDetailBlend: { value: 0 },
        tDetailMat: { value: detailMat ?? this.white },
        uDetailMode: { value: detailMat || fade ? detailMode : -1 },
        uDetailXf: { value: new THREE.Matrix3().set(detailXf?.[0] ?? 1, detailXf?.[1] ?? 0, detailXf?.[2] ?? 0, detailXf?.[3] ?? 0, detailXf?.[4] ?? 1, detailXf?.[5] ?? 0, 0, 0, 1) },
        uDetailAmount: { value: vars["$detailblendfactor"]?.[0] ?? 1 },
        uHasWarp: { value: !!warp },
        uHasExp: { value: !!exp },
        tEnvMask: { value: envMask ?? this.white },
        tIllumMask: { value: illumMask ?? this.white },
        uHasEnvMask: { value: !!envMask },
        uHasIllumMask: { value: !!illumMask },
        uSelfIllumEnvMaskAlpha: { value: flag("$selfillum_envmapmask_alpha") && !!envMask },
        uHalfLambert: { value: flag("$halflambert") },
        // without the Skin shader there is no phong (nor rim light, which is part of it): VertexLitGeneric's own pixel shader has neither,
        // so "$phong" "1" with no bump map, lightwarp or base-alpha phong mask is drawn plain (the Warrior's Spirit's claws)
        uPhong: { value: skinPath },
        uSkinPath: { value: skinPath },
        uSpecTint: { value: new THREE.Vector3(tint[0], tint[1], tint[2]) },
        // with no $phongexponent the Skin shader reads the exponent map, white when there is none (150: a small, faint highlight)
        uPhongExponent: { value: num("$phongexponent", 0) },
        // TF2 leaves a $phongboost the VMT does not name at 0: no highlight at all (the rim light, boosted on its own, stays), as the
        // Business Casual shows in the game and in HLMV
        uPhongBoost: { value: num("$phongboost", 0) },
        uFresnel: { value: new THREE.Vector3((fMid - fMin) * 2, fMid, (fMax - fMid) * 2) },
        uBaseAlphaPhongMask: { value: flag("$basemapalphaphongmask") },
        uRim: { value: flag("$rimlight") },
        // The engine keeps the rim power at 1 or more (`max( power, 1.0f )` in skin_dx9_helper.cpp).
        uRimExponent: { value: Math.max(num("$rimlightexponent", 4), 1) },
        uRimBoost: { value: num("$rimlightboost", 1) },
        uRimMask: { value: flag("$rimmask") },
        uTint: { value: new THREE.Vector3(1, 1, 1) },
        uAlphaTest: { value: alphaTest ? num("$alphatestreference", 0.7) : 0 },
        // what passes the test is opaque (a screenshot with a clear background keeps it whole)
        uAlphaOpaque: { value: alphaTest && !blended && !additive },
        uOpacity: { value: refract ? 0.3 : num("$alpha", 1) },
        // With self-illum or blend-tint the base alpha is a mask, not opacity.
        uUseBaseAlpha: { value: baseAlphaIsOpacity && !blendTint },
        tCube: { value: envCube ?? this.emptyCube },
        uHasEnv: { value: !!envCube },
        uEnvWorld: { value: (p["$envmap"] ?? "").toLowerCase() === "env_cubemap" },
        uEnvTint: { value: new THREE.Vector3(envTint[0], envTint[1], envTint[2]) },
        uEnvFresnel: { value: num("$envmapfresnel", 0) },
        uEnvMaskNormalAlpha: { value: flag("$normalmapalphaenvmapmask") },
        uEnvMaskBaseAlpha: { value: flag("$basealphaenvmapmask") || flag("$basemapalphaenvmapmask") },
        uEnvContrast: { value: num("$envmapcontrast", 0) },
        uEnvSaturation: { value: num("$envmapsaturation", 1) },
        uEnvScale: { value: 1 },
        uInvertPhongMask: { value: flag("$invertphongmask") },
        uModulation: { value: new THREE.Vector3(modulation[0], modulation[1], modulation[2]) },
        uUvXf: { value: new THREE.Matrix3().set(xf?.[0] ?? 1, xf?.[1] ?? 0, xf?.[2] ?? 0, xf?.[3] ?? 0, xf?.[4] ?? 1, xf?.[5] ?? 0, 0, 0, 1) },
        uGray: { value: fx?.gray ? 1 : 0 },
        uGrayColor: { value: new THREE.Color().setRGB(...((fx?.grayColor ?? [115, 115, 115]).map((c) => c / 255) as [number, number, number]), THREE.SRGBColorSpace) },
        uCloak: { value: fx?.cloak ?? 0 },
        uCloakTint: { value: new THREE.Vector3(...(fx?.cloakTint ?? [1, 1, 1])) },
        uBlendTint: { value: blendTint },
        uTintReplace: { value: num("$blendtintcoloroverbase", 0) },
        uSelfIllum: { value: selfIllum },
        uSelfIllumTint: { value: new THREE.Vector3(siTint[0], siTint[1], siTint[2]) },
        uSelfIllumFresnel: { value: flag("$selfillumfresnel") },
        uSelfIllumFresnelParams: { value: new THREE.Vector4(1 - siBias, siBias, siExp, siMax) },
      },
    });
    // geometry without the vis dev bake reads it as zero: off (see visDev.ts)
    material.defaultAttributeValues.visDev = [0, 0];
    material.defaultAttributeValues.visDevPos = [0, 0, 0];
    // Plain grey: lit by the lights alone (no normal map, specular, environment, rim or glow), the texture's alpha still cutting the shape out
    if (fx?.gray) {
      const u = material.uniforms;
      if (!fx.grayBump) u.uHasBump.value = false;
      u.uPhong.value = false;
      u.uHasEnv.value = false;
      u.uRim.value = false;
      u.uSelfIllum.value = false;
      u.uHasIllumMask.value = false;
      u.uHasPhongWarp.value = false;
      u.uHasDetail.value = false;
      u.uDetailMode.value = -1;
      u.uHasTex2.value = false;
      u.uBlendTint.value = false;
    }
    // Animated base textures (the Festive lights): frame 0 is `base`, the others `base_f1`, `base_f2`, ...
    const anim = m ? baseTextureAnimation(m.proxies) : null;
    const frames: THREE.Texture[] = [];
    if (m && anim) {
      for (let i = 0; ; i++) {
        const t = this.texture(m, i === 0 ? "base" : `base_f${i}`);
        if (!t) break;
        frames.push(t);
      }
    }
    // A Strange counter's dial (StatTrakDigit): its $basetexture's ten frames are the digits 0 to 9; the digit it shows (`displayDigit`,
    // counted from the right) is set by setStatTrakCount, from the count the character's weapon has
    const digit = m?.proxies.find((x) => x.name === "stattrakdigit");
    if (m && digit) {
      const digits: THREE.Texture[] = [];
      for (let i = 0; i < 10; i++) {
        const t = this.texture(m, i === 0 ? "base" : `base_f${i}`);
        if (!t) break;
        digits.push(t);
      }
      material.userData.statDigit = { place: Math.max(0, Math.floor(Number(digit.params["displaydigit"] ?? 0)) || 0), trimZeros: Number(digit.params["trimzeros"] ?? 0) !== 0, frames: digits };
    }
    // The burn: $detail (an animated fire texture) added after lighting, its strength driven by BurnLevel (blend mode 6). The
    // frames are read only for a character that is on fire; everyone else's materials do not carry them.
    const detail = m && fx?.burn && num("$detailblendmode", 0) === 6 && p["$detail"] ? p["$detail"] : undefined;
    if (detail) {
      this.loadDetail(detail);
      material.uniforms.uDetailBlend.value = vars["$detailblendfactor"]?.[0] ?? 0;
    }
    const bumpAnim = m ? baseTextureAnimation(m.proxies, "$bumpmap") : null;
    const bumpFrames: THREE.Texture[] = [];
    if (m && bumpAnim) {
      for (let i = 0; ; i++) {
        const t = this.texture(m, i === 0 ? "bump" : `bump_f${i}`);
        if (!t) break;
        bumpFrames.push(t);
      }
    }
    if (m && (hasTimeProxies(m.proxies) || frames.length > 1 || bumpFrames.length > 1 || detail || fade || fx?.spell)) {
      this.dynamic.push({ material, data: m, paint, fx, frames, anim, bumpFrames, bumpAnim, detail, detailAnim: detail ? baseTextureAnimation(m.proxies, "$detail") : null,
        fade, fadeAnim: fade ? baseTextureAnimation(m.proxies, "$detail") : null });
    }
    return material;
  }


  /** Re-runs the time driven proxies and pushes their results into the shader uniforms. */
  updateDynamic(time: number) {
    // the sheen sweeps at tf_sheen_framerate (25 frames a second) through the mask's frames, then waits (none on a high streak)
    this.sheened = this.sheened.filter((d) => !d.material.userData.disposed);
    const sheen = this.sheenAssets;
    if (sheen?.cube && sheen.mask.length) {
      for (const { material, wait, speed } of this.sheened) {
        // (the speed scales the sweep and the wait after it alike)
        const rate = 25 * speed;
        const cycle = sheen.mask.length / rate + wait / speed;
        const frame = Math.floor((((time % cycle) + cycle) % cycle) * rate);
        const u = material.uniforms;
        u.uSheen.value = frame < sheen.mask.length ? 1 : 0;
        u.tSheenCube.value = sheen.cube;
        u.tSheenMask.value = sheen.mask[Math.min(frame, sheen.mask.length - 1)];
      }
    }
    this.dynamic = this.dynamic.filter((d) => !d.material.userData.disposed);
    for (const { material, data, paint, fx, frames, anim, bumpFrames, bumpAnim, detail, detailAnim, fade, fadeAnim } of this.dynamic) {
      if (anim && frames.length > 1) material.uniforms.tBase.value = frames[animationFrame(anim, time, frames.length)];
      if (bumpAnim && bumpFrames && bumpFrames.length > 1) material.uniforms.tBump.value = bumpFrames[animationFrame(bumpAnim, time, bumpFrames.length)];
      // a spell paint moves through its colour cycle (RemapOverridePaintIndexToRGB)
      const painted = fx?.spell ? spellColor(fx.spell[0], fx.spell[1] === 1, time) : paint;
      const vars = evaluateMaterialVars(withoutStaticColor(data.params), data.proxies, { paint: painted, time, fx });
      const u = material.uniforms;
      const mod = modulationColor(vars);
      u.uModulation.value.set(mod[0], mod[1], mod[2]);
      const xf = textureTransform(vars);
      u.uUvXf.value.set(xf?.[0] ?? 1, xf?.[1] ?? 0, xf?.[2] ?? 0, xf?.[3] ?? 0, xf?.[4] ?? 1, xf?.[5] ?? 0, 0, 0, 1);
      const dxf = textureTransform(vars, "$detailtexturetransform");
      u.uDetailXf.value.set(dxf?.[0] ?? 1, dxf?.[1] ?? 0, dxf?.[2] ?? 0, dxf?.[3] ?? 0, dxf?.[4] ?? 1, dxf?.[5] ?? 0, 0, 0, 1);
      const alpha = vars["$alpha"]?.[0];
      if (alpha !== undefined) u.uOpacity.value = alpha;
      const tint = vars["$selfillumtint"];
      if (tint) u.uSelfIllumTint.value.set(tint[0] ?? 1, tint[1] ?? tint[0] ?? 1, tint[2] ?? tint[0] ?? 1);
      const env = vars["$envmaptint"];
      if (env) u.uEnvTint.value.set(env[0] ?? 1, env[1] ?? env[0] ?? 1, env[2] ?? env[0] ?? 1);
      const fres = vars["$selfillumfresnelminmaxexp"];
      if (fres && fres.length >= 3) {
        const bias = fres[1] !== 0 ? fres[0] / fres[1] : 0;
        u.uSelfIllumFresnelParams.value.set(1 - bias, bias, fres[2], fres[1]);
      }
      const boost = vars["$phongboost"]?.[0];
      if (boost !== undefined) u.uPhongBoost.value = boost;
      if (detail) {
        const layer = this.detailFrames.get(detail);
        if (layer?.length) {
          u.uHasDetail.value = true;
          u.tDetail.value = layer[detailAnim ? animationFrame(detailAnim, time, layer.length) : 0];
        }
        u.uDetailBlend.value = vars["$detailblendfactor"]?.[0] ?? 0;
      }
      if (fade) {
        const layer = this.detailFrames.get(fade);
        if (layer?.length) u.tDetailMat.value = layer[fadeAnim ? animationFrame(fadeAnim, time, layer.length) : 0];
        u.uDetailAmount.value = layer?.length ? vars["$detailblendfactor"]?.[0] ?? 1 : 0;
      }
    }
  }

}

function makeTexture(data: TextureData, kind: "srgb" | "linear" | "warp"): THREE.DataTexture {
  const tex = new THREE.DataTexture(data.rgba, data.width, data.height, THREE.RGBAFormat);
  tex.flipY = false; // Source UVs have v = 0 at the top, like the pixel data
  tex.colorSpace = kind === "srgb" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  if (kind === "warp") {
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
  } else {
    // Source honours the VTF CLAMPS/CLAMPT flags; otherwise samplers repeat.
    tex.wrapS = data.clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = data.clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shows a Strange counter's count on a dial material of the Stat Clock's module (see `statDigit` above): CStatTrakDigitProxy, its
 * `displayDigit`-th digit from the right (a digit past the count's own is a 0, unless the dial trims zeros: then it shows nothing).
 * True when the material is such a dial.
 */
export function setStatTrakCount(material: THREE.Material, count: number): boolean {
  const d = material.userData.statDigit as { place: number; trimZeros: boolean; frames: THREE.Texture[] } | undefined;
  const u = (material as THREE.ShaderMaterial).uniforms;
  if (!d || !d.frames.length || !u?.tBase) return false;
  const n = Math.max(0, Math.floor(count));
  const value = Math.floor(n / 10 ** d.place) % 10;
  const blank = d.trimZeros && d.place > 0 && n < 10 ** d.place;
  u.tBase.value = d.frames[blank ? 0 : Math.min(value, d.frames.length - 1)];
  material.visible = !blank;
  return true;
}

/** A model material's parameters without its own $color (see makeMaterial: the render colour, white, stands in its place). */
function withoutStaticColor(params: Record<string, string>): Record<string, string> {
  if (!Object.keys(params).some((k) => k.toLowerCase() === "$color")) return params;
  return Object.fromEntries(Object.entries(params).filter(([k]) => k.toLowerCase() !== "$color"));
}
