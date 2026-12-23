import { TriggerHurts, boxTouches, playerHull, type HurtJson, type RegenJson } from "./triggerHurt";
import { ERROR_MODEL, missingTexture, namesBaseTexture } from "./missingAssets";
import * as THREE from "three";
import { DetailSprites, type DetailSpritesJson } from "./detailSprites";
import { listSequences, sequenceEvents, loadMap, loadMapMaterial, loadMapModel, loadMapPropLight, loadModel, mapLightAt, mapMaterialsReflect } from "../api";
import { hangRope, ropeMesh, ropePoints, type MapRopeJson } from "./mapRopes";
import { RopeLights, type LightPicture } from "./ropeLights";
import { kitModel, type Holiday } from "./holiday";
import { floodAreas, portalOutline } from "./areas";
import { MapIO, type IoDoorDef, type IoOutput, type IoRelayDef, type IoTriggerDef } from "./mapIO";
export type { Holiday } from "./holiday";
import type { MapParticleJson } from "./particles/mapParticles";
import { Playback, Rig, SOURCE_TO_VIEWER } from "./animator";
const VIEW_TO_SOURCE = SOURCE_TO_VIEWER.clone().invert();
import { bakeClip } from "./animUi";
import { buildGeometry } from "./geometryCache";
import { rigLightingGLSL } from "./lightingShader";
import { MapEffects, type MapBeamJson, type MapSpinJson, type MapSpriteJson } from "./mapEffects";
import { parseAnimInfo, parsePayload, resolvePhongTint, type ClipData, type ModelData } from "./payload";
import { animationFrame, baseTextureAnimation, evaluateMaterialVars, hasTimeProxies, textureTransform as proxyTransform, type FrameAnimation, type ProxyDef } from "./proxies";

/**
 * A map of the game in the scene, drawn the way the game's world shaders draw it:
 * - brushes and displacements: LightmappedGeneric / WorldVertexTransition, lit by the map's lightmaps, with the three bump-basis
 *   lightmaps where a face has a normal map (or self-shadowed bump), the blend of a displacement's two textures, and the reflection of
 *   the map's nearest cubemap under the env mask;
 * - props: lit by the ambient cube of where they stand with the map's lights that reach them folded in (the game's model lighting);
 * - its 3D skybox and its tool, trigger and sky faces are left out; its 2D sky is the scene's sky.
 * It is placed so that a RED spawn point is where the characters stand, and the characters' ground shadows fall on its floors.
 */

/** The biggest side of a map texture (they are many; the view rarely comes close to a wall). */
const TEXTURE_SIZE = 1024;
/** The side of a cell of the grid of solid triangles (map units). */
const CELL = 128;
/** How many materials and models load at once. */
const PARALLEL = 6;
/**
 * The exposure, as the game's auto exposure sets it (viewpostprocess.cpp, its "new algorithm"): a tonemap scale for the whole picture,
 * the sky's as much as the map's, that brings the brightness only the brightest 2% of the picture's pixels pass to 60% of white (and
 * the middle pixel to at least 3%), within the limits the map's tonemap controller gives (the game's own, 0.5 to 2, when it gives none),
 * eased toward it. Before the first picture: the scale that brings a typical surface (0.35 of the light) under the map's average light
 * to a middle grey. The map's light is drawn LIGHT_SCALE times that scale (matched on harvest: its sky and its walls as the game's).
 */
const EXPOSURE_TARGET = 0.18;
const TYPICAL_ALBEDO = 0.35;
const DEFAULT_EXPOSURE: [number, number] = [0.5, 2];
const LIGHT_SCALE = 1.5;
/** The sky is drawn SKY_SCALE times the tonemap scale (matched on harvest: the game's sky against its walls). */
const SKY_SCALE = 2;
/** The game's targets: the brightness the brightest 2% may pass (of white), and the least the middle pixel may have. */
const BRIGHT_PIXELS = 0.02;
const BRIGHT_TARGET = 0.6;
const MIN_MEDIAN = 0.03;
/** How fast the exposure follows (per second: the part of the way it goes). */
const EXPOSURE_RATE = 1.5;
/** The material name of the sky's faces and the start of an overlay's (see bsp.rs). */
const SKY_MATERIAL = "__sky__";
const OVERLAY_PREFIX = "overlay:";

export interface MapSpawn {
  origin: [number, number, number];
  yaw: number;
  team: number;
  /** Off as the map starts (StartDisabled), its classes (spawnflags bit class - 1; 0: any), kept for the match summary. */
  disabled?: boolean;
  classes?: number;
  summary?: boolean;
}

type V3 = [number, number, number];

interface MapJson {
  name: string;
  meshes: { material: string; vertexCount: number; indexCount: number; pos: number; normal: number; uv: number; lightmap: number; blend: number; tangentS: number; tangentT: number; index: number; sky?: boolean; door?: number | null; tint?: V3 | null; spin?: number | null; /** The area portal window whose picture it is (an index into windows). */ window?: number | null; /** The brush entity with a render alpha it is part of (an index into faders). */ fader?: number | null; texSize?: [number, number] | null; /** Offset in the blob of its runs of indices by visibility group (start, count, group: u32 each). */ visRuns?: number | null; visRunCount?: number }[];
  props: MapProp[];
  spawns: MapSpawn[];
  lightmap: { width: number; height: number; pages: number; offset: number; range: number; average: number };
  sun: { dir: V3; color: V3 } | null;
  exposureMin: number | null;
  exposureMax: number | null;
  /** How its characters cast shadows (its shadow_control): the way they fall (the map's axes), their colour, their reach. */
  shadow?: { dir: V3; color: V3; distance: number } | null;
  sky: string | null;
  /** Its 3D skybox (the meshes and props marked sky): where its camera stands, how much bigger it shows, its fog (colour 0..1, gamma). */
  skyCamera?: { origin: V3; scale: number; fog: MapFog | null } | null;
  /** Its fog (the env_fog_controller the game starts the players with). */
  fog?: MapFog | null;
  /** All its env_fog_controllers (name, fog: null when off); its logic may switch the players between them. `fogStart`: which is `fog`. */
  fogControllers?: { name: string; fog: MapFog | null }[];
  fogStart?: number | null;
  /** Its sliding doors (func_door: direction and distance in map units, speed in units a second) and the triggers that open them. */
  doors?: ({ name: string; dir: V3; distance: number; speed: number; startOpen: boolean; anims?: { on: string; target: string; sequence: string }[]; center?: V3; sounds?: DoorSoundsJson | null; cycle?: boolean; closedAt?: number; idle?: boolean } & Partial<Omit<IoDoorDef, "name" | "dir" | "distance" | "speed" | "startOpen" | "closedAt">>)[];
  /** Its logic_relays and what logic_auto fires as it starts (see mapIO.ts). */
  relays?: IoRelayDef[];
  /** The brush entities drawn with a render alpha or switched on and off (their name, lower case, and alpha as the map starts). */
  faders?: { name: string; alpha: number }[];
  autos?: IoOutput[];
  triggers?: ({ min: V3; max: V3; open: string[]; close: string[] } & Partial<Omit<IoTriggerDef, "min" | "max">>)[];
  /** Its trigger_hurts that hurt players (see triggerHurt.ts). */
  hurts?: HurtJson[];
  /** Its resupply lockers' zones (func_regenerate): see regenPlayer. */
  regens?: RegenJson[];
  /** Its water brushes (see MapLight::water_brushes): the planes a point in each is behind, and whether it is slime. */
  water?: { planes: number[][]; slime: boolean }[];
  /** Where its cubemaps were taken (their pictures: `maps/<map>/c<x>_<y>_<z>`). */
  cubemaps?: V3[];
  /** Its rotating brushes, sprites and spotlight beams (see MapEffects). */
  spins?: MapSpinJson[];
  sprites?: MapSpriteJson[];
  /** Its ropes (move_rope / keyframe_rope: see mapRopes.ts). */
  ropes?: MapRopeJson[];
  /** Whether its ropes may carry holiday lights (tf_gamerules' ropes_holiday_lights_allowed). */
  ropeLights?: boolean;
  /** Its particle systems that play from the start (info_particle_system: see particles/mapParticles.ts). */
  particles?: MapParticleJson[];
  /** Its color_correction entities: each lookup's offset in the blob (32×32×32 RGB bytes), where it is, how it weighs (see colorCorrection). */
  details?: DetailSpritesJson | null;
  colorCorrections?: { name: string; file: string; lut: number; origin: V3; minFalloff: number; maxFalloff: number; maxWeight: number; disabled: boolean }[];
  beams?: MapBeamJson[];
  bounds: [number, number, number, number, number, number];
  /** Its PVS (see MapVis in bsp.rs): offsets into the blob of the tree's planes (4 f32 each) and nodes (3 i32), the leaves' clusters (i32), the rows. */
  vis?: { groups: number; groupStarts: number; groupClusters: number; planes: number; planeCount: number; nodes: number; nodeCount: number; head: number; leaves: number; leafCount: number; clusters: number; row: number; pvs: number; /** Each leaf's area (u32 in the blob). */ leafAreas?: number; /** Each area's portals: [portal key, the area beyond, its outline's first point, its point count]. */ areas?: [number, number, number, number][][]; /** The portals' outlines (f32 x, y, z in the blob). */ portalVerts?: number; portalVertCount?: number } | null;
  /** Its area portals' entities (see AreaPortalJson). */
  areaPortals?: AreaPortalJson[];
  /** Its area portal windows (see MapWindowJson). */
  windows?: MapWindowJson[];
}

/**
 * A fog of the game: its colour (0..1, gamma), where it starts and ends (map units from the eye), how thick it gets at most; `radial`: by
 * the distance from the eye rather than the depth; `blend`: a second colour, the first being seen toward `dir` (Source axes) and the second
 * away from it (viewrender.cpp GetFogColor: blended in gamma by `0.5 * dot(forward, dir) + 0.5`).
 */
export interface MapFog { color: V3; start: number; end: number; max: number; radial?: boolean; blend?: { color: V3; dir: V3 } | null }

interface MaterialJson {
  shader: string;
  params: Record<string, string>;
  /** Its base texture's reflectivity (linear; the VTF header's), when it has one. */
  reflectivity?: [number, number, number] | null;
  /** RGBA at `offset` (half floats with `hdr`: an HDR cubemap's faces); or DXT blocks (`format`), a level each in `levels` (the
   *  largest first, down to 1 x 1). */
  textures: { slot: string; width: number; height: number; offset: number; hdr?: boolean; format?: "dxt1" | "dxt3" | "dxt5"; levels?: { offset: number; size: number }[] }[];
  proxies?: ProxyDef[];
  /** The size the game maps its texture coordinates by (its representative texture's, at full size; see MapMesh.tex_size). */
  mapping?: [number, number] | null;
}

const DXT_FORMATS = { dxt1: THREE.RGBA_S3TC_DXT1_Format, dxt3: THREE.RGBA_S3TC_DXT3_Format, dxt5: THREE.RGBA_S3TC_DXT5_Format } as const;

/** The size of the characters' shadow map (its side, texels). */
const SHADOW_SIZE = 2048;

function split(buf: ArrayBuffer) {
  const len = new DataView(buf).getUint32(0, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  return { json, blob: (4 + len + 3) & ~3 };
}

/** A model the map places: its static number (what its baked light is named by), model, place, turn, skin, size and light. */
/** What a solid triangle of the map is: a face's material (its $surfaceprop), or a prop's model (its QC's $surfaceprop). */
export interface MapSurface { material?: string; model?: string; /** a door (its own triangles: metal), and which (see doorOffset) */ door?: boolean; doorIndex?: number }

export interface MapProp { index: number | null; model: string; origin: V3; angles: V3; skin: number; scale: number; ambient: V3[]; sunlit: boolean; key: { dir: V3; color: V3 } | null; animation?: string | null; sky?: boolean ; door?: number | null; name?: string | null; tint?: V3 | null; /** A prop_physics: it falls and is knocked about in Play mode. */ physics?: boolean; /** Its solidity (m_Solid / the entity's solid): 0 nothing meets it, not a player, a shot or the camera; 2 its box; 6 its collision model. */ solid?: number; /** Where it fades out (Source units from the view: whole nearer than the first, gone past the second), when it does. */ fade?: [number, number] | null; /** A static prop's visibility clusters (those of the leaves it is in). */ clusters?: number[] | null; /** The map's cubemap nearest it (an index into its cubemaps): what its "cubemap of the level" is. */ cubemap?: number | null; /** A health or ammo kit with the game's own model (medkit_small, ammopack_large...): its model goes by the holiday; none for a kit the map gives a model of its own. */ kit?: string | null; /** (one of a kit's models, the one drawn when it is the kit's; the map's prop it stands for) */ kitOf?: number }


/** A prop material's key carries the cubemap its env_cubemap reflects: `p:<material>#c<index>`. */
const CUBE_SUFFIX = /#c(\d+)$/;

const vertexShader = /* glsl */ `
  #ifdef PROP
    // (a prop with baked light has no ambient cube: a GPU takes only so many attributes, 16, and passes only so many values on)
    #ifndef STATIC_LIGHT
      attribute vec3 amb0; attribute vec3 amb1; attribute vec3 amb2; attribute vec3 amb3; attribute vec3 amb4; attribute vec3 amb5;
      varying vec3 vAmb0; varying vec3 vAmb1; varying vec3 vAmb2; varying vec3 vAmb3; varying vec3 vAmb4; varying vec3 vAmb5;
    #endif
    // the strongest light on it (toward it, the map's axes) and its colour; the model's tangents
    // (keyDir's w: how much of it shows, its fade with distance; 1 when it has none. And the fragment's vKeyColor's w)
    attribute vec4 keyDir; attribute vec3 keyColor; attribute vec4 propTangent;
    varying vec3 vKeyDir; varying vec4 vKeyColor; varying vec4 vTangent;
    #ifdef STATIC_LIGHT
      // the light the map baked into its vertices (gamma, half of it)
      attribute vec4 vlight;
      varying vec3 vStatic;
    #endif
  #else
    attribute vec2 lightmapUv;
    attribute float blend;
    attribute vec3 tangentS;
    attribute vec3 tangentT;
    varying vec2 vLm;
    varying float vBlend;
    varying vec3 vTs;
    varying vec3 vTt;
  #endif
  uniform mat3 uTexTransform;
  uniform mat3 uTexTransform2;
  uniform mat3 uBumpTransform;
  // the view's axes to the map's (a skinned prop is placed by its mesh's matrix, not by an instance's)
  uniform mat4 uViewToSrc;
  #include <skinning_pars_vertex>
  // the base texture's uv and the second's, together (the GPU passes only so many values on)
  varying vec4 vUvs;
  varying vec2 vBaseUv;
  varying vec2 vBumpUv;
  // the map's axes (z up), for the ambient cube and the cubemap
  varying vec3 vSrcNormal;
  varying vec3 vSrcPos;
  varying vec3 vWorld;
  varying vec3 vWorldNormal;
  varying float vFogDepth;
  // radial fog: by the distance from the eye (CalcRadialFog), not the depth
  uniform bool uFogRadial;
  void main() {
    vec3 objectNormal = vec3(normal);
    vec3 transformed = vec3(position);
    #ifdef PROP
      vec3 objectTangent = propTangent.xyz;
    #endif
    // an animated prop: posed by its bones
    #ifdef USE_SKINNING
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      #ifdef PROP
        objectTangent = (skinMatrix * vec4(objectTangent, 0.0)).xyz;
      #endif
    #endif
    mat4 m = modelMatrix;
    mat3 src = mat3(1.0);
    vec3 srcPos = transformed;
    #ifdef USE_INSTANCING
      m = modelMatrix * instanceMatrix;
      src = mat3(instanceMatrix);
      srcPos = (instanceMatrix * vec4(transformed, 1.0)).xyz;
    #endif
    #ifdef USE_SKINNING
      src = mat3(uViewToSrc) * mat3(modelMatrix);
      srcPos = (uViewToSrc * modelMatrix * vec4(transformed, 1.0)).xyz;
    #endif
    vUvs = vec4((uTexTransform * vec3(uv, 1.0)).xy, (uTexTransform2 * vec3(uv, 1.0)).xy);
    vBaseUv = uv;
    vBumpUv = (uBumpTransform * vec3(uv, 1.0)).xy;
    vSrcNormal = normalize(src * objectNormal);
    vSrcPos = srcPos;
    #ifdef PROP
      #ifndef STATIC_LIGHT
        vAmb0 = amb0; vAmb1 = amb1; vAmb2 = amb2; vAmb3 = amb3; vAmb4 = amb4; vAmb5 = amb5;
      #endif
      vKeyDir = keyDir.xyz; vKeyColor = vec4(keyColor, keyDir.w);
      vTangent = vec4(normalize(src * objectTangent), propTangent.w);
      #ifdef STATIC_LIGHT
        // as the game's shader reads it (common_vs_fxc.h DoLighting: GammaToLinear(color * cOverbright)), VRAD having written
        // 0.5 * light^(1/2.2) (ConvertLinearToRGBA8888, overbright 2)
        vStatic = pow(2.0 * vlight.rgb, vec3(2.2));
      #endif
    #else
      vLm = lightmapUv;
      vBlend = blend;
      vTs = tangentS;
      vTt = tangentT;
    #endif
    vec4 world = m * vec4(transformed, 1.0);
    vWorld = world.xyz;
    vFogDepth = uFogRadial ? distance(world.xyz, cameraPosition) : -(viewMatrix * world).z;
    vWorldNormal = normalize(mat3(m) * objectNormal);
    gl_Position = projectionMatrix * viewMatrix * world;
    #ifdef PROP
      // (faded out: past the far plane, nothing of it drawn)
      if (keyDir.w <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    #endif
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tBase;
  uniform sampler2D tBase2;
  uniform sampler2D tBump;
  uniform sampler2D tBump2;
  uniform sampler2D tEnvMask;
  uniform sampler2D tDetail;
  uniform bool uHasDetail;
  uniform mat3 uDetailTransform;
  uniform vec3 uDetailTint;
  uniform float uDetailFactor;
  uniform int uDetailMode;
  uniform bool uDetailPostLighting;
  uniform samplerCube tCube;
  uniform sampler2D tLightmap;
  uniform sampler2D tShadowDepth;
  uniform bool uHasBase;
  // what it is without a base texture: white (the game's), black with an envmap, grey while loading or when its texture is missing
  uniform float uBlank;
  uniform bool uHasBase2;
  // the second texture's blend made sharper by $blendmodulatetexture (green the middle of the blend, red its half width), at the base
  // texture's coordinates untransformed; $maskedblending: its green is the blend (lightmappedgeneric_ps2_3_x.h FANCY_BLENDING)
  uniform sampler2D tBlendMod;
  uniform bool uHasBlendMod;
  uniform bool uMaskedBlending;
  // UnlitTwoTexture: tBase2 is its second texture, multiplied in (not blended by the vertex alpha)
  uniform bool uTexture2;
  // $nofog: the fog leaves it alone
  uniform bool uNoFog;
  // $additive: fogged toward black, as the game fogs what it adds to the frame (DefaultFog's FogToBlack: fog colour added would brighten it)
  uniform bool uFogToBlack;
  uniform bool uHasBump;
  uniform bool uHasBump2;
  uniform bool uSsbump;
  uniform bool uHasEnv;
  uniform int uEnvMask;
  uniform vec3 uEnvTint;
  uniform bool uEnvHdr;
  uniform vec3 uEnvContrast;
  uniform vec3 uEnvSaturation;
  uniform float uFresnel;
  uniform bool uUnlit;
  // how the map is lit: 0 by its baked light (as the game), 1 unlit: by the scene's own lights (its ambient and main light times uUnlitBrightness)
  uniform int uWorldLight;
  uniform float uUnlitBrightness;
  // the scene's light from everywhere (+X -X +Y -Y +Z -Z of the view) and its own main light (toward it), for 2
  uniform vec3 uSceneAmbient[6];
  uniform vec3 uSceneKeyDir;
  uniform vec3 uSceneKeyColor;
  uniform mat4 uViewToSrc;
  uniform float uRange;
  uniform float uPages;
  uniform float uExposure;
  uniform float uAlphaTest;
  uniform float uAlpha;
  // $vertexalpha on a material of one texture: a displacement's painted alpha is its opacity (vBlend; -1 off displacements: opaque)
  uniform bool uVertexAlpha;
  // the render alpha of the brush entity it is part of (renderamt; its Alpha inputs): see MapScene.faders
  uniform float uRenderAlpha;
  uniform vec3 uColor;
  uniform vec3 uSrcEye;
  // the fog (the map's, or its 3D skybox's while that is drawn): start, end, how thick at most, on; its colour (linear)
  uniform vec4 uFog;
  uniform vec3 uFogColor;
  // the map's water seen from above it (see MapScene.setWaterFog): each surface's box (x, y min, x, y max), its height, fog start and end,
  // its fog colour (linear); what is under it is fogged by the length of water the eye looks through, as the game's refraction draws it
  uniform int uWaterCount;
  uniform vec4 uWaterBox[4];
  uniform vec4 uWaterTop[4];
  uniform vec3 uWaterFogColor[4];
  varying float vFogDepth;
  // the characters' shadows (as the game casts them, its shadow_control: their silhouettes seen along the way the shadows fall,
  // on what lies behind them within its distance, in its colour)
  uniform bool uShadowOn;
  uniform mat4 uShadowMatrix;
  uniform float uShadowRange;
  uniform float uShadowMaxDist;
  uniform vec3 uShadowColor;
  uniform vec3 uShadowDir;
  uniform float uShadowTexel;
  uniform bool uPhong;
  uniform float uPhongExponent;
  uniform float uPhongBoost;
  uniform vec3 uPhongFresnel;
  // (its red below 0: the highlight tinted by the base texture as the exponent map's green says, $phongalbedotint; skin_ps20b.fxc)
  uniform vec3 uPhongTint;
  // $lightwarptexture (with phong): the light of its lights looked up in it (DiffuseTerm, common_vertexlitgeneric_dx9.h)
  uniform sampler2D tLightWarp;
  uniform bool uHasLightWarp;
  uniform int uPhongMask;
  uniform bool uInvertPhongMask;
  uniform sampler2D tExponent;
  // the self-illumination mask (its colour; else the base texture's alpha) and tint
  uniform sampler2D tIllum;
  uniform bool uHasIllum;
  uniform vec3 uSelfIllumTint;
  // the colour its entity tints it by (rendercolor, linear; the game's diffuse modulation)
  uniform vec3 uTint;
  uniform bool uHasExponent;
  uniform bool uRim;
  uniform float uRimExponent;
  uniform float uRimBoost;
  uniform bool uRimMask;
  uniform bool uHalfLambert;
  uniform bool uSelfIllum;
  // Pyroland (TF2's pyro_vision shader, $EFFECT 1, as its replacements.vmt sets it; pyro_vision_ps2x.fxc): the base texture whitened
  // by $DIFFUSE_BASE, greyed toward 0.5 by $DIFFUSE_WHITE (lightmapped only), lit; its grey, to $GRAY_POWER, smoothstepped over $GRAY_STEP
  // and cut in $LIGHTMAP_GRADIENTS steps, is looked up in its colour bar and darkened by itself; its stripes over that
  uniform bool uPyro;
  #define PYRO_BASE_BIAS 4.0
  uniform bool uPyroVertexLit;
  uniform bool uPyroSelfIllum;
  uniform bool uPyroStripes;
  uniform sampler2D tStripe;
  uniform vec3 uStripeScale;
  uniform vec3 uStripeColor;
  uniform float uStripeLm;
  uniform sampler2D tColorbar;
  uniform float uPyroGrayPower;
  uniform vec2 uPyroGrayStep;
  uniform float uPyroWhite;
  uniform float uPyroBase;
  uniform float uPyroGradients;
  varying vec4 vUvs;
  #define vUv (vUvs.xy)
  #define vUv2 (vUvs.zw)
  varying vec2 vBaseUv;
  varying vec2 vBumpUv;
  varying vec3 vSrcNormal;
  varying vec3 vSrcPos;
  varying vec3 vWorld;
  varying vec3 vWorldNormal;
  // (the scene's lights only in the unlit map's shader: their many uniforms would be sent with every draw of the baked map for nothing)
  #ifdef SCENE_LIGHTS
  ${rigLightingGLSL}
  vec3 sceneAmbient(vec3 n) {
    vec3 n2 = n * n;
    return n2.x * (n.x >= 0.0 ? uSceneAmbient[0] : uSceneAmbient[1]) + n2.y * (n.y >= 0.0 ? uSceneAmbient[2] : uSceneAmbient[3]) + n2.z * (n.z >= 0.0 ? uSceneAmbient[4] : uSceneAmbient[5]);
  }
  #endif
  #ifdef PROP
    varying vec3 vKeyDir; varying vec4 vKeyColor; varying vec4 vTangent;
    #ifdef STATIC_LIGHT
      varying vec3 vStatic;
      // (its rim light takes the baked light instead of the cube)
      vec3 ambientCube(vec3 n) { return vStatic; }
    #else
      varying vec3 vAmb0; varying vec3 vAmb1; varying vec3 vAmb2; varying vec3 vAmb3; varying vec3 vAmb4; varying vec3 vAmb5;
      vec3 ambientCube(vec3 n) {
        vec3 n2 = n * n;
        return n2.x * (n.x >= 0.0 ? vAmb0 : vAmb1) + n2.y * (n.y >= 0.0 ? vAmb2 : vAmb3) + n2.z * (n.z >= 0.0 ? vAmb4 : vAmb5);
      }
    #endif
  #else
    varying vec2 vLm;
    varying float vBlend;
    varying vec3 vTs;
    varying vec3 vTt;
  #endif

  vec3 lightmapPage(float page) {
    #ifdef PROP
      return vec3(0.0);
    #else
      vec3 s = texture2D(tLightmap, vec2(vLm.x, (vLm.y + page) / uPages)).rgb;
      return s * s * uRange;
    #endif
  }

  void main() {
    #ifdef PROP
      // fading out with distance: the game blends it; here a dither of as many of its pixels as show (no sorting of what is behind it)
      if (vKeyColor.a < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vKeyColor.a) discard;
    #endif
    float b = 0.0;
    #ifndef PROP
      b = uMaskedBlending ? 0.5 : clamp(vBlend, 0.0, 1.0);
      if (uHasBase2 && uHasBlendMod && !uSelfIllum) {
        vec4 modt = texture2D(tBlendMod, vBaseUv);
        if (uMaskedBlending) b = modt.g;
        else {
          // (HLSL's smoothstep, which an empty range turns into a step)
          float lo = clamp(modt.g - modt.r, 0.0, 1.0), hi = clamp(modt.g + modt.r, 0.0, 1.0);
          float t = clamp((b - lo) / max(hi - lo, 1e-6), 0.0, 1.0);
          b = t * t * (3.0 - 2.0 * t);
        }
      }
    #endif
    // (Pyroland's surfaces show their textures' broad shapes, not their grain: the game's Pyrovision draws its replaced world
    // textures that soft, rock strata and grass speckles gone; read far down their mip levels)
    float baseBias = uPyro ? PYRO_BASE_BIAS : 0.0;
    vec4 albedo = uHasBase ? texture(tBase, vUv, baseBias) : vec4(vec3(uBlank), 1.0);
    vec3 baseColor = albedo.rgb;
    if (uTexture2) albedo *= texture2D(tBase2, vUv2);
    else if (uHasBase2) albedo = mix(albedo, texture(tBase2, vUv2, baseBias), b);
    // the detail texture, on the texture before it is tinted (TextureCombine, common_ps_fxc.h: $detailblendmode), at the material's
    // texture coordinates through its detail transform
    vec4 detail = vec4(0.0);
    if (uHasDetail) {
      detail = texture2D(tDetail, (uDetailTransform * vec3(vBaseUv, 1.0)).xy);
      detail.rgb *= uDetailTint;
      float f = uDetailFactor;
      if (uDetailMode == 7) albedo.rgb *= mix(vec3(1.0), 2.0 * vec3(mix(detail.r, detail.a, albedo.a)), f);
      else if (uDetailMode == 0) albedo.rgb *= mix(vec3(1.0), 2.0 * detail.rgb, f);
      else if (uDetailMode == 1) albedo.rgb += f * detail.rgb;
      else if (uDetailMode == 2) albedo.rgb = mix(albedo.rgb, detail.rgb, f * detail.a);
      else if (uDetailMode == 3) albedo = mix(albedo, detail, f);
      else if (uDetailMode == 4) { albedo.rgb = mix(albedo.rgb, detail.rgb, f * (1.0 - albedo.a)); albedo.a = detail.a; }
      else if (uDetailMode == 8) albedo = mix(albedo, albedo * detail, f);
      else if (uDetailMode == 9) albedo.a = mix(albedo.a, albedo.a * detail.a, f);
    }
    albedo.rgb *= uColor * uTint;
    if (uAlphaTest > 0.0 && albedo.a < uAlphaTest) discard;

    // the normal map (tangent space; for a self-shadowed bump, the light of the three basis directions instead)
    vec4 bumpTexel = vec4(0.5, 0.5, 1.0, 1.0);
    if (uHasBump) bumpTexel = texture2D(tBump, vBumpUv);
    if (uHasBump2) bumpTexel = mix(bumpTexel, texture2D(tBump2, vBumpUv), b);
    vec3 tn = uSsbump ? vec3(0.0, 0.0, 1.0) : normalize(bumpTexel.xyz * 2.0 - 1.0);

    vec3 srcN = normalize(vSrcNormal);
    // the surface's normal with its normal map
    vec3 N = srcN;
    #ifdef PROP
      if (uHasBump && !uSsbump && dot(vTangent.xyz, vTangent.xyz) > 0.0) {
        vec3 T = normalize(vTangent.xyz - srcN * dot(srcN, vTangent.xyz));
        vec3 B = cross(srcN, T) * (vTangent.w < 0.0 ? -1.0 : 1.0);
        N = normalize(tn.x * T + tn.y * B + tn.z * srcN);
      }
    #else
      if (uHasBump && !uSsbump) N = normalize(tn.x * normalize(vTs) + tn.y * normalize(vTt) + tn.z * srcN);
    #endif
    vec3 V = normalize(uSrcEye - vSrcPos);
    vec3 light;
    if (uUnlit) light = vec3(1.0 / max(uExposure, 1e-4));
    #ifdef SCENE_LIGHTS
    else if (uWorldLight == 1) {
      // by the scene's lights, as a character is lit (its normal, with its normal map, turned from the map's axes to the view's)
      mat3 r = mat3(uViewToSrc);
      vec3 wN = normalize(vec3(dot(r[0], N), dot(r[1], N), dot(r[2], N)));
      // (the stage's own light, the scene's ambient and main light, dimmed by the brightness; the rig's lights at their full strength)
      vec3 sum = (sceneAmbient(wN) + uSceneKeyColor * max(dot(wN, uSceneKeyDir), 0.0)) * uUnlitBrightness;
      for (int i = 0; i < 8; i++) {
        if (i >= uRigCount) break;
        vec3 direction, color; rigLight(i, vWorld, direction, color);
        if (uRigShadow[i] > 0.5) {
          rigShadowLit[i] = rigShadow(i, vWorld);
          sum += rigShadowedLight(i, color, dot(wN, direction), rigShadowLit[i]);
        } else sum += color * max(dot(wN, direction), 0.0);
      }
      // (the exposure is the map's own light's: the scene's lights are as bright as on the characters)
      light = sum / max(uExposure, 1e-4);
    }
    #endif
    else {
      #ifdef PROP
        #ifdef STATIC_LIGHT
          // as the game draws a static prop: the light the map baked into it
          light = vStatic;
        #else
          float nl = dot(N, vKeyDir);
          nl = uHalfLambert ? clamp(nl * 0.5 + 0.5, 0.0, 1.0) : clamp(nl, 0.0, 1.0);
          // (half lambert squared, unless warped)
          vec3 diffuse = uHasLightWarp ? 2.0 * texture2D(tLightWarp, vec2(nl, 0.5)).rgb : vec3(uHalfLambert ? nl * nl : nl);
          light = ambientCube(N) + vKeyColor.rgb * diffuse;
        #endif
      #else
        if (vLm.x < 0.0) light = vec3(1.0);
        else if (!uHasBump && !uHasBump2) light = lightmapPage(0.0);
        else {
          // the bump basis (the game's): the light of each of its directions, weighed by how much the normal faces it
          vec3 l1 = lightmapPage(1.0), l2 = lightmapPage(2.0), l3 = lightmapPage(3.0);
          vec3 dp;
          if (uSsbump) dp = bumpTexel.xyz;
          else {
            dp.x = clamp(dot(tn, vec3(0.81649658, 0.0, 0.57735027)), 0.0, 1.0);
            dp.y = clamp(dot(tn, vec3(-0.40824829, 0.70710678, 0.57735027)), 0.0, 1.0);
            dp.z = clamp(dot(tn, vec3(-0.40824829, -0.70710678, 0.57735027)), 0.0, 1.0);
            dp *= dp;
          }
          float sum = dot(dp, vec3(1.0));
          light = sum > 1e-4 ? (dp.x * l1 + dp.y * l2 + dp.z * l3) / (uSsbump ? 1.0 : sum) : lightmapPage(0.0);
        }
      #endif
    }

    // the characters' shadows on it (the map's own shadows: with its baked light only)
    if (uShadowOn && uWorldLight == 0) {
      vec3 sc = (uShadowMatrix * vec4(vWorld, 1.0)).xyz;
      float facing = clamp(-dot(normalize(vWorldNormal), uShadowDir) * 4.0, 0.0, 1.0);
      if (facing > 0.0 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
        float sum = 0.0;
        for (int i = -2; i <= 2; i++) {
          for (int j = -2; j <= 2; j++) {
            float d = texture2D(tShadowDepth, sc.xy + vec2(float(i), float(j)) * uShadowTexel).r;
            // how far behind what casts it, in units: within its distance, fading toward it
            float behind = (sc.z - d) * uShadowRange;
            sum += behind > 1.0 ? 1.0 - smoothstep(uShadowMaxDist * 0.75, uShadowMaxDist, behind) : 0.0;
          }
        }
        light *= mix(vec3(1.0), uShadowColor, sum / 25.0 * facing);
      }
    }

    // (as the game's shader: lit and self-lit mixed by the mask, per channel)
    if (uSelfIllum && !uPyro) light = mix(light, uSelfIllumTint / max(uExposure, 1e-4), uHasIllum ? texture2D(tIllum, vUv).rgb : vec3(albedo.a));
    if (uPyro) {
      vec3 base = mix(albedo.rgb, vec3(1.0), uPyroBase);
      vec3 res = uPyroVertexLit ? base : mix(base, vec3(0.5), uPyroWhite);
      res *= light;
      if (uPyroSelfIllum) res = mix(res, uSelfIllumTint * base, albedo.a);
      float grey = dot(res, vec3(0.30, 0.59, 0.11));
      grey = pow(max(grey, 0.0), uPyroGrayPower);
      grey = smoothstep(uPyroGrayStep.x, uPyroGrayStep.y, grey);
      grey = ceil(grey * uPyroGradients) / uPyroGradients;
      res = texture2D(tColorbar, vec2(clamp(grey, 0.0, 1.0), 0.5)).rgb * grey;
      if (uPyroStripes) {
        vec3 sc = vSrcPos * uStripeScale;
        vec4 stripe = texture2D(tStripe, sc.yz + sc.xz + sc.xy);
        stripe.rgb *= uStripeColor * mix(1.0, grey, uStripeLm);
        res = mix(res, stripe.rgb, stripe.a);
      }
      albedo.rgb = res;
      light = vec3(1.0);
    }
    vec3 color = albedo.rgb * light;
    // (and the ones added after the light, by VertexLitGeneric only: TextureCombinePostLighting, its self-illuminated detail)
    if (uHasDetail && uDetailPostLighting) {
      if (uDetailMode == 5) color += uDetailFactor * detail.rgb / max(uExposure, 1e-4);
      else if (uDetailMode == 6) {
        float f = uDetailFactor, mult = f >= 0.5 ? 1.0 / f : 4.0 * f, add = f >= 0.5 ? 1.0 - mult : -0.5 * mult;
        color += clamp(mult * detail.rgb + add, 0.0, 1.0) / max(uExposure, 1e-4);
      }
    }

    #ifdef PROP
      vec4 expTexel = uHasExponent ? texture2D(tExponent, vUv) : vec4(0.0, 1.0, 0.0, 1.0);
      // the highlight of its strongest light (Source's phong: its exponent, boost, fresnel ranges and mask)
      if (uPhong && uWorldLight == 0 && dot(vKeyColor.rgb, vKeyColor.rgb) > 0.0) {
        float mask = uPhongMask == 1 ? albedo.a : uPhongMask == 2 ? bumpTexel.a : 1.0;
        if (uInvertPhongMask) mask = 1.0 - mask;
        float exponent = uHasExponent ? expTexel.r * 149.0 + 1.0 : uPhongExponent;
        float f = 1.0 - clamp(dot(N, V), 0.0, 1.0);
        f = f * f - 0.5;
        float fresnel = mix(uPhongFresnel.y, f > 0.0 ? uPhongFresnel.z : uPhongFresnel.x, 2.0 * abs(f));
        vec3 R = reflect(-V, N);
        float spec = pow(clamp(dot(R, vKeyDir), 0.0, 1.0), exponent) * clamp(dot(N, vKeyDir), 0.0, 1.0);
        vec3 tint = uPhongTint.r < 0.0 ? mix(vec3(1.0), baseColor, expTexel.g) : uPhongTint;
        color += vKeyColor.rgb * spec * uPhongBoost * fresnel * mask * tint;
      }
      // the rim light: the light behind it, at its edges, from above
      // (only with phong, as the game's shader does: a prop whose material asks for it without phong has none)
      if (uRim && uPhong && uWorldLight == 0) {
        float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), uRimExponent) * uRimBoost * clamp(N.z, 0.0, 1.0);
        if (uRimMask) rim *= expTexel.a;
        color += ambientCube(V) * rim;
      }
    #endif

    // the reflection of the cubemap, under its mask
    if (uHasEnv) {
      vec3 R = reflect(-V, N);
      // (an $envmapmask masks each channel by its own: specularFactor *= tex2D(EnvmapMaskSampler).xyz)
      vec3 mask = vec3(uEnvMask == 1 ? 1.0 : uEnvMask == 2 ? 1.0 - albedo.a : uEnvMask == 3 ? bumpTexel.a : 1.0);
      if (uEnvMask == 1) mask = texture2D(tEnvMask, vUv).rgb;
      // (the skin shader's: the base texture's alpha, or with $normalmapalphaenvmapmask its phong mask; $invertphongmask turns either)
      if (uEnvMask >= 4) {
        mask = vec3(uEnvMask == 4 && uPhongMask == 2 ? bumpTexel.a : albedo.a);
        if (uInvertPhongMask) mask = 1.0 - mask;
      }
      vec3 spec = textureCube(tCube, R).rgb * mask * uEnvTint;
      // $envmapcontrast squares it, $envmapsaturation greys it (LightmappedGeneric and VertexLitGeneric; not the skin shader, nor a
      // blend modulated by a texture: FANCY_BLENDING)
      if (uEnvMask < 4 && !uHasBlendMod && !uMaskedBlending) {
        spec = mix(spec, spec * spec, uEnvContrast);
        spec = mix(vec3(dot(spec, vec3(0.299, 0.587, 0.114))), spec, uEnvSaturation);
      }
      float fresnel = mix(1.0, pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0), clamp(uFresnel, 0.0, 1.0));
      // (an HDR cubemap holds light, exposed as the scene's is; an LDR one the picture as it shows)
      color += spec * fresnel / (uEnvHdr ? 1.0 : max(uExposure, 1e-4));
    }

    float vertexAlpha = 1.0;
    #ifndef PROP
      if (uVertexAlpha && !uHasBase2 && vBlend >= 0.0) vertexAlpha = clamp(vBlend, 0.0, 1.0);
    #endif
    gl_FragColor = vec4(color * uExposure, albedo.a * uAlpha * vertexAlpha * uRenderAlpha);
    // under the water, seen through it from above: the water's fog over it, by how much water lies between (the Water shader's refraction,
    // fogged by $fogstart / $fogend: the deep sea floor is the water's colour, wherever its textures change)
    for (int i = 0; i < 4; i++) {
      if (i >= uWaterCount) break;
      vec4 box = uWaterBox[i], top = uWaterTop[i];
      if (vSrcPos.z >= top.x - 0.5 || uSrcEye.z <= top.x || vSrcPos.x < box.x || vSrcPos.y < box.y || vSrcPos.x > box.z || vSrcPos.y > box.w) continue;
      vec3 d = vSrcPos - uSrcEye;
      vec3 entry = uSrcEye + d * ((top.x - uSrcEye.z) / d.z);
      float f = clamp((length(vSrcPos - entry) - top.y) / max(top.z - top.y, 1.0), 0.0, 1.0);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uWaterFogColor[i], f);
      break;
    }
    // the game's range fog (common_ps_fxc.h): by the depth from the eye, at most its density, mixed in by its square
    if (uFog.w > 0.5 && !uNoFog) {
      float range = max(uFog.y - uFog.x, 1.0);
      float fog = clamp(min(uFog.z, vFogDepth / range - uFog.x / range), 0.0, 1.0);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uFogToBlack ? vec3(0.0) : uFogColor, fog * fog);
    }
    #include <colorspace_fragment>
  }`;

/** A door's sounds (CBaseDoor: noise1 / noise2, startclosesound / closesound, loopmovesound). */
export interface DoorSoundsJson { moving: string; arrived: string; movingClosed?: string | null; arrivedClosed?: string | null; loop: boolean }
/** A sliding door of the map (see MapScene.updateDoors): its triangles (map units, where it is closed) move with its group. */
/**
 * An area portal's entity: its key, the door it opens and closes with, whether it starts open, whether the map's outputs open or close it
 * (what they do is not known here: it is taken as open) and whether it is a window (taken as open).
 */
/**
 * An area portal window: its portal's key, the box of its picture (map units), the distances its picture fades in between (from `limit`
 * to opaque: C_FuncAreaPortalWindow::GetDistanceBlend); past fadeDist + 10 its portal shuts (CFuncAreaPortalWindow::IsWindowOpen).
 */
interface MapWindowJson { key: number; mins: V3; maxs: V3; fadeStart: number; fadeDist: number; limit: number }

interface AreaPortalJson { key: number; door: string | null; startOpen: boolean; toggled: boolean; window: boolean }

interface MapDoor {
  name: string; dir: THREE.Vector3; distance: number; speed: number; pos: number; open: boolean; startOpen: boolean; group: THREE.Group; tris: Float32Array; sounds: DoorSoundsJson | null; center: THREE.Vector3; moving: boolean; movingSound: { stop(): void } | null;
  /** Counts the door's sounds started: a moving sound that comes after a newer start or arrival is stopped, not kept. */
  soundToken: number; cycle: boolean; closedAt: number; idle: boolean;
  anims: { on: string; target: string; sequence: string }[];
}

/** Whether an entity's name is what an output targets (a name, or the start of names when it ends in `*`; lower case). */
function nameMatches(name: string, target: string): boolean {
  return target.endsWith("*") ? name.startsWith(target.slice(0, -1)) : name === target;
}

/** The triangles of a geometry, 9 floats each. */
function triangles(geo: THREE.BufferGeometry, matrix?: THREE.Matrix4): Float32Array {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const index = geo.getIndex();
  if (!index) return new Float32Array(0);
  const out = new Float32Array(index.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < index.count; i++) {
    p.fromBufferAttribute(pos, index.getX(i));
    if (matrix) p.applyMatrix4(matrix);
    out[i * 3] = p.x; out[i * 3 + 1] = p.y; out[i * 3 + 2] = p.z;
  }
  return out;
}

function concatFloats(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(a.length + b.length);
  out.set(a); out.set(b, a.length);
  return out;
}

/** Whether a clip moves (some bone is elsewhere in some frame than in its first). */
function clipMoves(c: ClipData): boolean {
  if (c.frames < 2) return false;
  const per = c.numBones;
  for (let f = 1; f < c.frames; f++) {
    for (let k = 0; k < per * 3; k++) if (Math.abs(c.pos[f * per * 3 + k] - c.pos[k]) > 0.01) return true;
    for (let k = 0; k < per * 4; k++) if (Math.abs(c.quat[f * per * 4 + k] - c.quat[k]) > 1e-4) return true;
  }
  return false;
}

/** `center .5 .5 scale 2 2 rotate 0 translate 0 0` as a 3x3 uv matrix. */
function textureTransform(value: string | undefined): THREE.Matrix3 {
  const m = new THREE.Matrix3();
  if (!value) return m;
  const at = value.toLowerCase().split(/\s+/);
  const num = (key: string, n: number, fallback: number[]) => {
    const i = at.indexOf(key);
    if (i < 0) return fallback;
    return Array.from({ length: n }, (_, k) => Number(at[i + 1 + k]) || 0);
  };
  const [cx, cy] = num("center", 2, [0.5, 0.5]);
  const [sx, sy] = num("scale", 2, [1, 1]);
  const [r] = num("rotate", 1, [0]);
  const [tx, ty] = num("translate", 2, [0, 0]);
  m.setUvTransform(tx, ty, sx || 1, sy || 1, (r * Math.PI) / 180, cx, cy);
  return m;
}

/**
 * The transform a detail texture is read through (CBaseVSShader::SetVertexShaderTextureScaledTransform): VertexLitGeneric's
 * `$detailtexturetransform` (else its base texture's; LightmappedGeneric always the base texture's), its columns scaled by `$detailscale`
 * (one number, or a vector of two; 4 when unset).
 */
function detailTransform(transform: string | undefined, scale: string | undefined): THREE.Matrix3 {
  const m = textureTransform(transform);
  const s = scale === undefined ? [4, 4] : scale.replace(/[[\]{}]/g, " ").trim().split(/\s+/).map(Number);
  const [sx, sy] = [Number.isFinite(s[0]) ? s[0] : 4, Number.isFinite(s[1]) ? s[1] : Number.isFinite(s[0]) ? s[0] : 4];
  const e = m.elements; // (column-major: row 0 is e[0], e[3], e[6]; row 1 is e[1], e[4], e[7])
  e[0] *= sx; e[3] *= sy; e[1] *= sx; e[4] *= sy; e[6] *= sx; e[7] *= sy;
  return m;
}

/** A VMT colour (`[1 .5 .5]`, `{255 128 128}`, `2`). */
function vmtColor(value: string | undefined, fallback: V3): V3 {
  if (!value) return fallback;
  const c = value.replace(/[[\]{}]/g, " ").trim().split(/\s+/).map(Number);
  if (c.length === 1 && Number.isFinite(c[0])) return [c[0], c[0], c[0]];
  if (c.length < 3 || c.some((x) => !Number.isFinite(x))) return fallback;
  return value.includes("{") ? [c[0] / 255, c[1] / 255, c[2] / 255] : [c[0], c[1], c[2]];
}

/** The rotation of a set of game angles (pitch, yaw, roll in degrees), as AngleMatrix makes it. */
function angleMatrix([p, y, r]: V3): THREE.Matrix4 {
  const rad = Math.PI / 180;
  const [sp, cp, sy, cy, sr, cr] = [Math.sin(p * rad), Math.cos(p * rad), Math.sin(y * rad), Math.cos(y * rad), Math.sin(r * rad), Math.cos(r * rad)];
  return new THREE.Matrix4().set(
    cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy, 0,
    cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy, 0,
    -sp, sr * cp, cr * cp, 0,
    0, 0, 0, 1,
  );
}

/** Runs `work` over `items`, `limit` at a time. */
async function pool<T>(items: T[], limit: number, work: (item: T) => Promise<void>, stopped: () => boolean) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !stopped()) await work(items[next++]).catch(() => undefined);
    }),
  );
}

const emptyCube = new THREE.CubeTexture();

export class MapScene {
  /**
   * Whether the GPU takes the maps' DXT textures as the game files keep them (and in sRGB, for colour): then they come compressed, not
   * decoded to RGBA (a quarter to an eighth of the bytes to send and to hold, and no levels to make). Set by the view from its renderer.
   */
  static compressedTextures = false;
  /** Whether the map is drawn as Pyroland (its materials' replacements, see `setPyroland`). */
  private pyroland = false;
  /** Draws the map as Pyroland shows it, or as it is: every material it has made is read again (its textures change). */
  setPyroland(on: boolean) {
    if (on === this.pyroland) return;
    this.pyroland = on;
    for (const key of this.materials.keys()) void this.fill(key).catch(() => undefined);
    void this.loadDetailTexture();
  }
  /** The map's detail sprites and their sheet's material (see DetailSprites). */
  private details: { sprites: DetailSprites; material: string } | null = null;
  private detailAsk = 0;
  /** The detail sprites' sheet, as the map is drawn (Pyroland: its replacement's). */
  private async loadDetailTexture() {
    const d = this.details;
    if (!d) return;
    const ask = ++this.detailAsk;
    const pic = await this.spritePicture(d.material, this.pyroland).catch(() => null);
    if (ask !== this.detailAsk || this.details !== d || this.disposed) { pic?.texture.dispose(); return; }
    d.sprites.setTexture(pic?.texture ?? null, pic?.width ?? 1, pic?.height ?? 1);
  }
  /** In the viewer's axes, moved so the spawn point is at the origin. */
  readonly group = new THREE.Group();
  readonly name: string;
  spawns: MapSpawn[] = [];
  sky: string | null = null;
  /** The size of the map (its diagonal, in units). */
  extent = 0;
  /** The world's bounds in the map's units (min xyz, max xyz: its brushes and displacements, not those of its 3D skybox). */
  private sourceBounds: number[] | null = null;
  /** The world's bounds in the view (null: not loaded yet). */
  viewBounds(): THREE.Box3 | null {
    const b = this.sourceBounds;
    if (!b || b.every((v) => v === 0)) return null;
    this.group.updateMatrixWorld(true);
    return new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])).applyMatrix4(this.group.matrixWorld);
  }
  /** The tonemap scale (see the exposure constants), and the limits it keeps to. */
  private tonemap = 1;
  private tonemapRange: [number, number] = [...DEFAULT_EXPOSURE];
  /** How much brighter the map's light is drawn: LIGHT_SCALE times the tonemap scale. */
  get exposure(): number { return LIGHT_SCALE * this.tonemap * this.bias; }
  /** How much brighter the sky is drawn (SKY_SCALE times the tonemap scale). */
  get skyExposure(): number { return SKY_SCALE * this.tonemap * this.bias; }
  /**
   * Follows the game's auto exposure from a picture just drawn (`luminance`: its pixels' linear luminance, each at most 1; `dt`: the
   * seconds since the last). Returns whether the exposure changed.
   */
  adaptExposure(luminance: Float32Array, dt: number): boolean {
    const n = luminance.length;
    if (!n) return false;
    const sorted = Float32Array.from(luminance).sort();
    // (the picture as the game's exposure alone would have it: the bias is not taken back by the adapting)
    const bright = Math.max(1e-4, sorted[Math.min(n - 1, Math.floor(n * (1 - BRIGHT_PIXELS)))] / this.bias);
    const median = sorted[Math.floor(n / 2)] / this.bias;
    let factor = BRIGHT_TARGET / bright;
    if (median > 0 && MIN_MEDIAN / median > factor) factor = MIN_MEDIAN / median;
    const [lo, hi] = this.tonemapRange;
    const target = Math.min(hi, Math.max(lo, this.tonemap * factor));
    // (a few percent off is close enough: the game's histogram does not move for less either)
    if (Math.abs(target / this.tonemap - 1) < 0.03) return false;
    const k = 1 - Math.exp(-EXPOSURE_RATE * Math.min(dt, 0.5));
    this.tonemap += (target - this.tonemap) * k;
    this.shared.uExposure.value = this.exposure;
    return true;
  }
  /** The game's auto exposure times this (1: as the game): it keeps adapting, within the map's own limits, as without it. */
  private bias = 1;
  setExposureBias(bias: number) {
    this.bias = Math.max(0.01, bias);
    this.shared.uExposure.value = this.exposure;
  }
  private lightmap: THREE.DataTexture | null = null;
  private readonly materials = new Map<string, THREE.ShaderMaterial>();
  private readonly textures: THREE.Texture[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private disposed = false;
  private readonly world = new THREE.Group();
  /** The map's particle systems that play from the start, and the groups their particles go in: the map's units, its 3D skybox's (none without one). */
  particles: MapParticleJson[] = [];
  get particleParent(): THREE.Object3D { return this.world; }
  get skyParticleParent(): THREE.Object3D | null { return this.skyScale ? this.skybox : null; }
  /** Shared by every material: the exposure, the lightmap, the eye, the characters' shadow. */
  private readonly shared = {
    uExposure: { value: 1 },
    uRange: { value: 4 },
    uPages: { value: 4 },
    tLightmap: { value: null as THREE.Texture | null },
    uSrcEye: { value: new THREE.Vector3() },
    uShadowOn: { value: false },
    tShadowDepth: { value: null as THREE.Texture | null },
    uShadowMatrix: { value: new THREE.Matrix4() },
    uShadowRange: { value: 1 },
    uShadowMaxDist: { value: 75 },
    uShadowColor: { value: new THREE.Vector3(0.25, 0.25, 0.25) },
    uShadowDir: { value: new THREE.Vector3(0, -1, 0) },
    uShadowTexel: { value: 1 / SHADOW_SIZE },
    uViewToSrc: { value: new THREE.Matrix4() },
    uFog: { value: new THREE.Vector4(0, 1, 0, 0) },
    uFogColor: { value: new THREE.Vector3() },
    uFogRadial: { value: false },
    uWaterCount: { value: 0 },
    uWaterBox: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
    uWaterTop: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
    uWaterFogColor: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
    uWorldLight: { value: 0 },
    uUnlitBrightness: { value: 1 },
    uSceneAmbient: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
    uSceneKeyDir: { value: new THREE.Vector3(0, 1, 0) },
    uSceneKeyColor: { value: new THREE.Vector3() },
  };
  /**
   * The scene's lights for the map to be lit by (see setWorldLight): the uniforms of the view's light rig (its lights and their shadow
   * maps), shared, so the map's materials read them as they change. Given before the map loads (its materials take them as they are made).
   */
  useSceneLights(rig: Record<string, THREE.IUniform>) {
    // (all but how many there are: the view takes them from a character the map lights alone, so the map has its own count: setSceneLight)
    Object.assign(this.shared, rig, { uRigCount: this.rigCount });
  }
  private readonly rigCount = { value: 0 };
  /** How the map is lit: by its baked light (as the game), or unlit: by the scene's lights, `unlitBrightness` times as strongly. */
  setWorldLight(mode: "baked" | "unlit", unlitBrightness = 1) {
    const on = mode === "unlit" ? 1 : 0;
    if (this.shared.uWorldLight.value !== on) {
      // (its materials' shaders with the scene's lights in them, or without: compiled once each way, then kept)
      for (const m of this.materials.values()) {
        if (on) m.defines.SCENE_LIGHTS = 1;
        else delete m.defines.SCENE_LIGHTS;
        m.needsUpdate = true;
      }
    }
    this.shared.uWorldLight.value = on;
    this.shared.uUnlitBrightness.value = unlitBrightness;
  }
  /** The scene's light from everywhere (the six of the cube), its own main light, and how many lights of its rig are on, for the unlit map. */
  setSceneLight(ambient: readonly THREE.Vector3[], keyDir: THREE.Vector3, keyColor: THREE.Vector3, rigCount: number) {
    this.rigCount.value = rigCount;
    this.shared.uSceneAmbient.value.forEach((a, i) => a.copy(ambient[i] ?? a));
    this.shared.uSceneKeyDir.value.copy(keyDir);
    this.shared.uSceneKeyColor.value.copy(keyColor);
  }
  /**
   * The 3D skybox: the small copy of the scenery around the map that it keeps out of the way, drawn (by the viewer, before the map and
   * behind it) where the game shows it: a point p of it at (p - its camera) * its scale in the map.
   */
  readonly skybox = new THREE.Group();
  private skyScale = 0;
  private skyFog: MapFog | null = null;
  private fog: MapFog | null = null;
  /** The fog the map's file gives (env_fog_controller; null: none), and its 3D skybox's. */
  private mapFogs: { fog: MapFog | null; sky: MapFog | null } = { fog: null, sky: null };
  get mapFog(): MapFog | null { return this.mapFogs.fog; }
  /** Its fog controllers (see MapJson.fogControllers) and which one the game starts with. */
  fogControllers: { name: string; fog: MapFog | null }[] = [];
  fogStart: number | null = null;
  /**
   * The fog drawn: `fog` in place of the map's (its 3D skybox's fog goes with it: off when it is off), or undefined: the map's own, that of
   * its fog controller `controller` when given (as the game's SetFogController switches a player to it; the skybox keeps its own).
   */
  setFogOverride(fog: MapFog | null | undefined, controller?: number) {
    const own = controller !== undefined && this.fogControllers[controller] ? this.fogControllers[controller].fog : this.mapFogs.fog;
    this.fog = fog === undefined ? own : fog;
    this.skyFog = fog === undefined ? this.mapFogs.sky : fog && (this.mapFogs.sky ? { ...this.mapFogs.sky, color: fog.color, blend: null } : fog);
    this.setFog(this.fog);
  }
  /**
   * The water materials, by material: where their surfaces are (map units), their fog ($fogcolor, $fogstart, $fogend) and
   * $underwateroverlay. (A material filled again, as Pyroland does, replaces its own.)
   */
  private readonly waterLooks = new Map<string, { boxes: THREE.Box3[]; fog: MapFog; overlay: string | null }>();
  /**
   * What the eye is under, when it is in the map's water (CUnderWaterView: the water's fog in place of the map's, its overlay over the
   * picture); null out of it.
   */
  underwater: { fog: MapFog; overlay: string | null } | null = null;
  /** Whether a point (map units) is in the map's water (GetPointContents & MASK_WATER). */
  inWater(p: THREE.Vector3): boolean {
    return this.water.some((w) => w.planes.every(([x, y, z, d]) => x * p.x + y * p.y + z * p.z - d <= 0));
  }
  /** The water over a point under it: the material of the surface nearest above it, whose surface it is under (else the first). */
  private waterOver(p: THREE.Vector3): { fog: MapFog; overlay: string | null } | null {
    let best: { fog: MapFog; overlay: string | null } | null = null, bestDz = Infinity;
    for (const w of this.waterLooks.values()) for (const b of w.boxes) {
      if (p.x < b.min.x - 1 || p.x > b.max.x + 1 || p.y < b.min.y - 1 || p.y > b.max.y + 1) continue;
      const dz = b.max.z - p.z;
      if (dz >= -1 && dz < bestDz) { bestDz = dz; best = w; }
    }
    const first = this.waterLooks.values().next().value;
    return best ?? (first ? { fog: first.fog, overlay: first.overlay } : null);
  }
  /**
   * The water surfaces seen from above (the shader's uWaterBox...): the largest four of the water materials' surfaces (a material's
   * boxes merged: Canaveral's ocean is one), each with its fog.
   */
  private setWaterFog() {
    const surfaces: { box: THREE.Box3; fog: MapFog }[] = [];
    for (const [key, w] of this.waterLooks) {
      if (!w.boxes.length || /beneath/i.test(key)) continue;
      const box = w.boxes.reduce((a, b) => a.clone().union(b));
      // (one surface's parts in materials of their own, the patches vbsp makes: one surface)
      const same = surfaces.find((s) => Math.abs(s.box.max.z - box.max.z) < 1 && s.fog.color.every((c, i) => Math.abs(c - w.fog.color[i]) < 1e-3));
      if (same) same.box.union(box); else surfaces.push({ box: box.clone(), fog: w.fog });
    }
    surfaces.sort((a, b) => (b.box.max.x - b.box.min.x) * (b.box.max.y - b.box.min.y) - (a.box.max.x - a.box.min.x) * (a.box.max.y - a.box.min.y));
    const u = this.shared;
    u.uWaterCount.value = Math.min(4, surfaces.length);
    surfaces.slice(0, 4).forEach((s, i) => {
      u.uWaterBox.value[i].set(s.box.min.x, s.box.min.y, s.box.max.x, s.box.max.y);
      u.uWaterTop.value[i].set(s.box.max.z, s.fog.start, s.fog.end, 0);
      u.uWaterFogColor.value[i].set(...(s.fog.color.map((v) => Math.pow(v, 2.2)) as V3));
    });
  }
  /** The fog drawn now: the water's for an eye under it, else the map's. */
  private liveFog(): MapFog | null { return this.underwater?.fog ?? this.fog; }
  /** Where the eye looks, in the map's axes (what a blended fog's colour follows). */
  private readonly eyeForward = new THREE.Vector3(1, 0, 0);
  /**
   * Sets the fog uniforms to a fog (null: none), its distances in map units. (The 3D skybox's too: the game divides the sky_camera's by its
   * scale to fog the skybox in its own units, CSkyboxView::Enable3dSkyboxFog, which is the sky_camera's figure in the map's units; the
   * viewer draws the skybox that much bigger around the same eye, so its fog is measured in the map's units already.)
   */
  private setFog(fog: MapFog | null) {
    this.shared.uFog.value.set(fog?.start ?? 0, fog?.end ?? 1, fog?.max ?? 0, fog ? 1 : 0);
    this.shared.uFogRadial.value = !!fog?.radial;
    if (!fog) return;
    const b = fog.blend;
    const k = b ? 0.5 * (this.eyeForward.x * b.dir[0] + this.eyeForward.y * b.dir[1] + this.eyeForward.z * b.dir[2]) + 0.5 : 1;
    const c = fog.color.map((v, i) => (b ? v * k + b.color[i] * (1 - k) : v));
    this.shared.uFogColor.value.set(...(c.map((v) => Math.pow(v, 2.2)) as V3));
  }
  private readonly skyInverse = new THREE.Matrix4();
  /** The sky_camera's origin (map units), and where the eye is in the skybox (see MapEffects.tick). */
  private readonly skyOrigin = new THREE.Vector3();
  private readonly skyEye = new THREE.Vector3();
  private readonly beforeSky = { eye: new THREE.Vector3(), viewToSrc: new THREE.Matrix4(), shadow: false, water: 0 };
  /** What the viewer draws the skybox by (null: the map has none). `drawing` is told when its pass starts (with the camera) and ends. */
  get skyboxDraw(): { object: THREE.Object3D; scale: number; drawing(camera: THREE.Camera | null): void } | null {
    if (!this.skyScale) return null;
    return {
      object: this.skybox,
      scale: this.skyScale,
      drawing: (camera) => {
        const u = this.shared;
        if (camera) {
          // seen from the skybox's own camera (the eye where it is in the skybox: its reflections), without the characters' shadows, fogged
          this.beforeSky.eye.copy(u.uSrcEye.value);
          this.beforeSky.viewToSrc.copy(u.uViewToSrc.value);
          this.beforeSky.shadow = u.uShadowOn.value;
          u.uSrcEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.skyInverse);
          u.uViewToSrc.value.copy(this.skyInverse);
          u.uShadowOn.value = false;
          // (and without the map's water over it: the skybox is in its own units)
          this.beforeSky.water = u.uWaterCount.value;
          u.uWaterCount.value = 0;
          this.setFog(this.skyFog);
        } else {
          u.uWaterCount.value = this.beforeSky.water;
          u.uSrcEye.value.copy(this.beforeSky.eye);
          u.uViewToSrc.value.copy(this.beforeSky.viewToSrc);
          u.uShadowOn.value = this.beforeSky.shadow;
          this.setFog(this.liveFog());
        }
      },
    };
  }
  private readonly inverse = new THREE.Matrix4();
  /** The meshes of each material (their draw order follows the material's). */
  private readonly meshesOf = new Map<string, THREE.Object3D[]>();
  constructor(name: string) {
    this.name = name;
    this.group.name = `map:${name}`;
    this.group.matrixAutoUpdate = false;
    this.group.add(this.world);
    this.world.matrixAutoUpdate = false;
    this.skybox.name = `skybox:${name}`;
    this.skybox.matrixAutoUpdate = false;
  }

  /** Before the map is drawn: where the eye is, in the map's axes (for the reflections, and the props' fades). */
  setEye(camera: THREE.Camera) {
    this.shared.uSrcEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse);
    camera.getWorldDirection(this.eyeForward).transformDirection(this.inverse);
    // under the water: its fog and overlay (CUnderWaterView), until the eye is out of it
    const under = this.water.length && this.inWater(this.shared.uSrcEye.value) ? this.waterOver(this.shared.uSrcEye.value) : null;
    if (under !== this.underwater && (!under || !this.underwater || under.fog !== this.underwater.fog)) {
      this.underwater = under;
      this.setFog(this.liveFog());
    } else if (this.liveFog()?.blend) this.setFog(this.liveFog());
    this.updateFades(camera);
  }

  /** The props that fade with distance: their meshes, which instance each is, its middle (map units) and its fade distances squared. */
  private readonly fading: { inst: THREE.InstancedMesh; attr: THREE.InstancedBufferAttribute; items: { i: number; center: THREE.Vector3; min2: number; max2: number; clusters: Uint32Array | null }[] }[] = [];
  /** Whether props fade with distance as the game's do (off: all of them drawn, as the game's level overviews show them). */
  private propFade = true;
  setPropFade(on: boolean) { this.propFade = on; }
  /** The map's PVS (none: compiled without vvis, all of it drawn), and whether the props are drawn by it. */
  private vis: { planes: Float32Array; nodes: Int32Array; head: number; leaves: Int32Array; row: number; pvs: Uint8Array; groupStarts: Uint32Array; groupClusters?: Uint32Array } | null = null;
  private propVis = true;
  setPropVis(on: boolean) { this.propVis = on; }
  /** Whether the world's brush faces are drawn by the PVS too (see updateWorldVis). */
  private worldVis = true;
  setWorldVis(on: boolean) { this.worldVis = on; }
  /** The world's meshes drawn by the PVS: their drawn geometry and index buffer, all their indices, and their runs (start, count, group). */
  private readonly visMeshes: { geo: THREE.BufferGeometry; index: THREE.BufferAttribute; full: Uint32Array; runs: Uint32Array }[] = [];
  /** Which visibility groups the eye's cluster sees, and the cluster they were found for (-1: all of them; -2: not yet). */
  private groupSeen = new Uint8Array(0);
  private worldCluster = -2;

  /**
   * The world's faces as the game draws them (R_DrawWorldLists after Map_VisSetup): those in a leaf whose cluster the eye's cluster sees,
   * each material's still in one draw. Done again only when the eye goes into another cluster: the index buffers are written then.
   */
  private updateWorldVis(cluster: number, areasChanged = false) {
    const v = this.vis;
    if (!v || !this.visMeshes.length) return;
    if (!this.worldVis) cluster = -1;
    if (cluster === this.worldCluster && !areasChanged) return;
    this.worldCluster = cluster;
    const seen = this.groupSeen, starts = v.groupStarts, clusters = v.groupClusters!;
    // (and in an area reached through the open portals)
    const ok = this.areaVis?.clusterOk;
    if (cluster >= 0) {
      const row = cluster * v.row;
      for (let g = 0; g < seen.length; g++) {
        let s = 0;
        for (let k = starts[g]; k < starts[g + 1]; k++) { const c = clusters[k]; if (v.pvs[row + (c >> 3)] & (1 << (c & 7)) && (!ok || ok[c])) { s = 1; break; } }
        seen[g] = s;
      }
    }
    for (const m of this.visMeshes) {
      const out = m.index.array as Uint32Array, runs = m.runs;
      let n = 0;
      if (cluster < 0) { out.set(m.full); n = m.full.length; }
      else for (let r = 0; r < runs.length; r += 3) {
        const g = runs[r + 2];
        if (g !== 0xffffffff && !seen[g]) continue;
        const start = runs[r], count = runs[r + 1];
        // (runs one after another in the whole list stay one copy)
        let end = start + count;
        while (r + 3 < runs.length && runs[r + 3] === end && (runs[r + 5] === 0xffffffff || seen[runs[r + 5]])) { end += runs[r + 4]; r += 3; }
        out.set(m.full.subarray(start, end), n);
        n += end - start;
      }
      m.index.clearUpdateRanges();
      m.index.addUpdateRange(0, n);
      m.index.needsUpdate = true;
      m.geo.setDrawRange(0, n);
    }
  }

  /** The cluster a point (map units) is in (CM_PointLeafnum, then its leaf's cluster): -1 in a solid leaf or out of the map. */
  private clusterAt(p: THREE.Vector3): number {
    const leaf = this.leafAt(p);
    return leaf >= 0 ? this.vis!.leaves[leaf] ?? -1 : -1;
  }

  /** The leaf a point (map units) is in (CM_PointLeafnum; -1: no tree). */
  private leafAt(p: THREE.Vector3): number {
    const v = this.vis;
    if (!v) return -1;
    let node = v.head;
    for (let guard = 0; node >= 0 && guard < 4096; guard++) {
      const plane = v.nodes[node * 3], o = plane * 4;
      node = p.x * v.planes[o] + p.y * v.planes[o + 1] + p.z * v.planes[o + 2] - v.planes[o + 3] >= 0 ? v.nodes[node * 3 + 1] : v.nodes[node * 3 + 2];
    }
    return node < 0 ? -1 - node : -1;
  }

  /**
   * The map's areas and their portals (vbsp's func_areaportal), and which the eye reaches: the game draws only the leaves of the areas
   * reached from the eye's through portals that are open (the client's area bits, CM_FloodAreaConnections; a closed door's portal shuts
   * what is behind it). `clusterOk`: whether a cluster is in an area reached (its leaves' areas, any of them).
   */
  private readonly areaMatrix = new THREE.Matrix4();
  /** The area portal windows (their boxes), and the meshes of their pictures. */
  private windows: (MapWindowJson & { box: THREE.Box3 })[] = [];
  private readonly windowMeshes: { mesh: THREE.Mesh; window: number }[] = [];
  private readonly ownMaterials: THREE.Material[] = [];
  /** How much nearer a narrow view brings things (GetFOVDistanceAdjustFactor), as of the last frame. */
  private fovFactor = 1;

  /** The windows' pictures: each as opaque as the eye's distance to it makes it (none of it nearer than its fade start, past its limit). */
  private updateWindows(eye: THREE.Vector3) {
    for (const { mesh, window } of this.windowMeshes) {
      const w = this.windows[window];
      if (!w) continue;
      const d = w.box.distanceToPoint(eye) * this.fovFactor;
      const t = w.fadeDist > w.fadeStart ? Math.min(1, Math.max(0, (d - w.fadeStart) / (w.fadeDist - w.fadeStart))) : d >= w.fadeDist ? 1 : 0;
      const alpha = w.limit + (1 - w.limit) * t;
      const u = (mesh.material as THREE.ShaderMaterial).uniforms?.uAlpha;
      if (u) u.value = alpha;
      mesh.visible = alpha > 0.001;
    }
  }

  private areaVis: { leafAreas: Uint32Array; clusterAreas: number[][]; areas: [number, number, number, number][][]; portalVerts: Float32Array; portals: AreaPortalJson[]; reached: Uint8Array; clusterOk: Uint8Array; sig: string } | null = null;

  /**
   * Whether an area portal is open: as its door is (open, or moving: it opens as the door starts to and shuts once it is closed); without
   * one, as it starts unless the map's outputs work it (then, not knowing, open); a window, and a portal with no entity, open.
   */
  private portalOpen(key: number): boolean {
    const ents = this.areaVis!.portals.filter((p) => p.key === key);
    if (!ents.length) return true;
    return ents.some((p) => {
      // (a window: open while the eye is within its fade distance, and 10 more)
      if (p.window) {
        const w = this.windows.find((x) => x.key === key);
        const eye = this.shared.uSrcEye.value as THREE.Vector3;
        return !w || w.box.distanceToPoint(eye) * this.fovFactor <= w.fadeDist + 10;
      }
      if (p.door) {
        const doors = this.doors.filter((d) => nameMatches(d.name.toLowerCase(), p.door!));
        if (doors.length) return doors.some((d) => this.io?.isOpen(this.doors.indexOf(d)) ?? (d.open || d.moving));
      }
      return p.toggled || p.startOpen;
    });
  }

  /**
   * Floods the areas from the eye's leaf through the open portals (none: from no area, all of them, as from outside the map), and marks
   * the clusters in them; returns whether that changed.
   */
  private updateAreas(eye: THREE.Vector3, camera: THREE.Camera): boolean {
    const a = this.areaVis;
    if (!a) return false;
    const leaf = this.worldVis || this.propVis ? this.leafAt(eye) : -1;
    const start = leaf >= 0 ? a.leafAreas[leaf] : 0;
    const open = new Map<number, boolean>();
    const isOpen = (key: number) => { let o = open.get(key); if (o === undefined) { o = this.portalOpen(key); open.set(key, o); } return o; };
    const reached = a.reached;
    // (the map's units to the screen: through the portals only as far as each shows on it)
    camera.updateMatrixWorld();
    const m = this.areaMatrix.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse).multiply(this.world.matrixWorld).elements;
    const verts = a.portalVerts;
    floodAreas(start, a.areas, isOpen, reached, verts.length ? (first, count, within) => portalOutline(verts, first, count, m, within) : null);
    let sig = `${start}`;
    if (start > 0) for (let i = 0; i < reached.length; i++) sig += reached[i] ? "1" : "0";
    if (sig === a.sig) return false;
    a.sig = sig;
    a.clusterAreas.forEach((list, c) => { a.clusterOk[c] = start <= 0 || !list.length || list.some((x) => reached[x]) ? 1 : 0; });
    return true;
  }

  /**
   * As the game fades a prop (cdll_util.cpp ComputeDistanceFade): whole while the eye is nearer its middle than its fade's start, not
   * drawn at all past its end, in between by the square of the distance; a narrower view than 90 degrees (zoomed) brings it nearer, as
   * the game's GetFOVDistanceAdjustFactor does. And a static prop none of whose leaves' clusters is in the PVS of the eye's cluster is
   * not drawn (as the game draws only the leaves it marks visible). A mesh none of whose props shows is not drawn.
   */
  private updateFades(camera: THREE.Camera) {
    const eye = this.shared.uSrcEye.value as THREE.Vector3;
    const view = camera as THREE.PerspectiveCamera;
    // (the game's FOV is across a 4:3 picture)
    const fov = view.isPerspectiveCamera ? 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(view.fov) / 2) * 4 / 3) : Math.PI / 2;
    const k = Math.min(1, fov / (Math.PI / 2)), k2 = k * k;
    this.fovFactor = k;
    this.updateWindows(eye);
    // the clusters seen from the eye's (Map_VisSetup: from a solid leaf, or outside the map, all of it)
    const here = this.propVis || this.worldVis ? this.clusterAt(eye) : -1;
    const areasChanged = this.updateAreas(eye, camera);
    this.updateWorldVis(here, areasChanged);
    const areaOk = here >= 0 ? this.areaVis?.clusterOk : undefined;
    const cluster = this.propVis ? here : -1;
    const v = this.vis, row = cluster >= 0 && v ? cluster * v.row : -1;
    for (const f of this.fading) {
      let any = false, changed = false;
      for (const it of f.items) {
        let a = 1;
        if (row >= 0 && it.clusters) {
          let seen = false;
          for (const c of it.clusters) if (v!.pvs[row + (c >> 3)] & (1 << (c & 7)) && (!areaOk || areaOk[c])) { seen = true; break; }
          if (!seen) a = 0;
        }
        if (a > 0 && this.propFade && it.max2 !== Infinity) {
          const d2 = eye.distanceToSquared(it.center) * k2;
          a = d2 <= it.min2 ? 1 : d2 >= it.max2 ? 0 : (it.max2 - d2) / (it.max2 - it.min2);
        }
        if (f.attr.getW(it.i) !== a) { f.attr.setW(it.i, a); changed = true; }
        any ||= a > 0;
      }
      if (changed) f.attr.needsUpdate = true;
      // (one with props that do not fade is drawn for them anyway)
      f.inst.visible = any || f.items.length < f.inst.count;
    }
  }

  private readonly reflectivities = new Map<string, [number, number, number]>();
  /** A brush material's reflectivity (its base texture's average colour, linear), once it is loaded; null: not known. */
  reflectivity(material: string): [number, number, number] | null { return this.reflectivities.get(material.toLowerCase()) ?? null; }

  /** A point of the view in the map's own units and axes (z up). */
  toMap(p: THREE.Vector3): THREE.Vector3 {
    return p.clone().applyMatrix4(this.inverse);
  }

  /** A direction of the map's axes in the view's. */
  static toView(v: V3): THREE.Vector3 {
    return new THREE.Vector3(v[1], v[2], v[0]);
  }

  /** How the characters cast shadows on it (its shadow_control, in the view's axes); null: they cast none. */
  private shadowStyle: { dir: THREE.Vector3; color: THREE.Vector3; distance: number } | null = null;
  private shadowTarget: THREE.WebGLRenderTarget | null = null;
  private readonly shadowCamera = new THREE.OrthographicCamera();

  /**
   * The characters' shadows on the map, as the game casts them: their silhouettes seen along the way the map's shadows fall (a depth
   * picture fitted around `bounds`, where they are), which the map's surfaces behind them, within its distance, take in its colour.
   * `draw` draws them (only them) with that camera into that target. Null bounds (no character), or off: no shadows.
   */
  renderShadow(casters: { sphere: THREE.Sphere; height: number } | null, draw: (camera: THREE.Camera, target: THREE.WebGLRenderTarget) => void) {
    const u = this.shared;
    const style = this.shadowStyle;
    const bounds = casters?.sphere;
    if (!style || !casters || !bounds || bounds.radius <= 0) { u.uShadowOn.value = false; return; }
    // how far a shadow reaches: the map's distance beyond the whole character (as the game measures it), so a long shadow of a low
    // sun reaches from the head down to the floor
    const reach = style.distance + casters.height / Math.max(Math.abs(style.dir.y), 0.25);
    if (!this.shadowTarget) {
      this.shadowTarget = new THREE.WebGLRenderTarget(SHADOW_SIZE, SHADOW_SIZE, { depthBuffer: true, depthTexture: new THREE.DepthTexture(SHADOW_SIZE, SHADOW_SIZE) });
      u.tShadowDepth.value = this.shadowTarget.depthTexture;
    }
    const r = bounds.radius + 8;
    const back = r + 32;
    const cam = this.shadowCamera;
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
    cam.near = 0;
    cam.far = back + r + reach + 32;
    cam.position.copy(bounds.center).addScaledVector(style.dir, -back);
    cam.up.set(0, 1, 0);
    if (Math.abs(style.dir.y) > 0.99) cam.up.set(1, 0, 0);
    cam.lookAt(bounds.center);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    draw(cam, this.shadowTarget);
    // the view's positions to the depth picture (0..1)
    u.uShadowMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    u.uShadowRange.value = cam.far - cam.near;
    u.uShadowMaxDist.value = reach;
    u.uShadowColor.value.copy(style.color);
    u.uShadowDir.value.copy(style.dir);
    // the blur: steps of about three quarters of a unit, never more than a texel and a half apart (wider steps stamp the
    // silhouette several times over: squares)
    u.uShadowTexel.value = Math.min(1.5 / SHADOW_SIZE, Math.max(1 / SHADOW_SIZE, 0.75 / (2 * r)));
    u.uShadowOn.value = true;
  }

  /** Every frame: its animated textures and scrolling ones, and its animated props (`now`: ms). */
  tick(now: number) {
    const t = now / 1000;
    const dt = this.lastTick ? Math.min(0.1, t - this.lastTick) : 0;
    this.lastTick = t;
    for (const d of this.dynamicMaterials) {
      const u = d.material.uniforms;
      if (d.anim && d.frames.length > 1) u.tBase.value = d.frames[animationFrame(d.anim, t, d.frames.length)];
      if (d.bumpAnim && d.bumpFrames.length > 1) u.tBump.value = d.bumpFrames[animationFrame(d.bumpAnim, t, d.bumpFrames.length)];
      if (d.timed) {
        const vars = evaluateMaterialVars(d.params, d.proxies, { paint: null, time: t });
        const set = (key: string, uniform: string) => {
          const m = proxyTransform(vars, key);
          if (m) (u[uniform].value as THREE.Matrix3).set(m[0], m[1], m[2], m[3], m[4], m[5], 0, 0, 1);
        };
        set("$basetexturetransform", "uTexTransform");
        set("$bumptransform", "uBumpTransform");
        if (u.uTexture2.value) set("$texture2transform", "uTexTransform2");
      }
    }
    const eye = this.shared.uSrcEye.value as THREE.Vector3;
    this.effects.tick(t, dt, eye, this.skyScale ? this.skyEye.copy(eye).divideScalar(this.skyScale).add(this.skyOrigin) : null);
    // (the ropes' lights: Pyrovision's fluff before Christmas's bulbs, as CRopeManager::IsHolidayLightMode picks)
    this.ropeLights?.update(this.kitPyroland ? 1 : this.holiday === "christmas" ? 0 : null, eye, t);
    for (const a of this.animated) {
      const clip = a.playback.clip ?? a.clip;
      const before = a.playback.frame() / Math.max(1, clip.fps);
      a.playback.advance(dt);
      // (its sequence's sound events as the animation passes them, where the prop is: C_BaseAnimating::FireEvent's AE_CL_PLAYSOUND)
      if (a.sounds?.length && this.onDoorSound && clip === a.clip) {
        const after = a.playback.frame() / Math.max(1, clip.fps);
        for (const ev of a.sounds) {
          const passed = after >= before ? ev.time > before && ev.time <= after : ev.time > before || ev.time <= after;
          if (passed && dt > 0) { const at = a.at(); if (at) void this.onDoorSound(ev.name, at, false); }
        }
      }
      a.rig.poseFromClip(clip, a.playback.frame());
      a.rig.boneWorld.forEach((m, i) => a.bones[i].matrixWorld.copy(m));
    }
  }
  private lastTick = 0;
  /** The materials that change with the clock: their frames, their proxies. */
  private readonly dynamicMaterials: { material: THREE.ShaderMaterial; frames: THREE.Texture[]; anim: FrameAnimation | null; bumpFrames: THREE.Texture[]; bumpAnim: FrameAnimation | null; timed: boolean; params: Record<string, string>; proxies: ProxyDef[] }[] = [];
  /** The props that play an animation (prop entities whose sequence moves): their bones and clip. */
  private readonly animated: { rig: Rig; bones: THREE.Bone[]; clip: ClipData; playback: Playback; sounds?: { time: number; name: string }[]; at: () => THREE.Vector3 | null }[] = [];

  /** Loads the map: its geometry first (shown at once, grey), then its textures and props (`progress` says how far). */
  async load(progress: (text: string) => void = () => undefined) {
    progress(`Reading ${this.name}…`);
    const buf = await loadMap(this.name);
    if (this.disposed) return;
    const { json, blob } = split(buf) as { json: MapJson; blob: number };
    this.spawns = json.spawns;
    this.sky = json.sky;
    const b = json.bounds;
    this.extent = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    this.sourceBounds = [...b];
    const lm = json.lightmap;
    const [lo, hi] = [json.exposureMin ?? DEFAULT_EXPOSURE[0], json.exposureMax ?? DEFAULT_EXPOSURE[1]];
    const auto = lm.average > 0 ? EXPOSURE_TARGET / (TYPICAL_ALBEDO * lm.average) : 1;
    this.tonemapRange = [Math.min(lo, hi), Math.max(lo, hi)];
    this.tonemap = Math.min(Math.max(auto, this.tonemapRange[0]), this.tonemapRange[1]);
    this.shared.uExposure.value = this.exposure;
    this.shadowStyle = json.shadow ? { dir: MapScene.toView(json.shadow.dir).normalize(), color: new THREE.Vector3(...json.shadow.color), distance: json.shadow.distance } : null;
    this.shared.uRange.value = lm.range;
    this.shared.uPages.value = lm.pages;
    // the characters stand at the origin: put a RED spawn point there (else any, else the middle of the map's floor)
    const spawn = json.spawns.find((s) => s.team === 2) ?? json.spawns[0];
    const anchor = spawn ? new THREE.Vector3(...spawn.origin) : new THREE.Vector3((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, b[2]);
    this.group.matrix.copy(SOURCE_TO_VIEWER).multiply(new THREE.Matrix4().makeTranslation(-anchor.x, -anchor.y, -anchor.z));
    this.group.matrixWorldNeedsUpdate = true;
    this.inverse.copy(this.group.matrix).invert();
    this.shared.uViewToSrc.value.copy(this.inverse);
    if (json.vis) {
      const v = json.vis;
      this.vis = { planes: new Float32Array(buf.slice(blob + v.planes, blob + v.planes + v.planeCount * 16)), nodes: new Int32Array(buf.slice(blob + v.nodes, blob + v.nodes + v.nodeCount * 12)),
        head: v.head, leaves: new Int32Array(buf.slice(blob + v.leaves, blob + v.leaves + v.leafCount * 4)), row: v.row, pvs: new Uint8Array(buf.slice(blob + v.pvs, blob + v.pvs + v.clusters * v.row)),
        groupStarts: new Uint32Array(buf.slice(blob + v.groupStarts, blob + v.groupStarts + (v.groups + 1) * 4)) };
      this.vis.groupClusters = new Uint32Array(buf.slice(blob + v.groupClusters, blob + v.groupClusters + this.vis.groupStarts[v.groups] * 4));
      this.groupSeen = new Uint8Array(v.groups);
      // the areas: each leaf's, each cluster's (those of its leaves), their portals and the entities that open and close them
      if (v.leafAreas != null && v.areas?.length) {
        const leafAreas = new Uint32Array(buf.slice(blob + v.leafAreas, blob + v.leafAreas + v.leafCount * 4));
        const clusterAreas: number[][] = Array.from({ length: v.clusters }, () => []);
        for (let l = 0; l < v.leafCount; l++) {
          const c = this.vis.leaves[l], a = leafAreas[l];
          if (c >= 0 && c < v.clusters && a > 0 && !clusterAreas[c].includes(a)) clusterAreas[c].push(a);
        }
        const portalVerts = v.portalVerts != null && v.portalVertCount ? new Float32Array(buf.slice(blob + v.portalVerts, blob + v.portalVerts + v.portalVertCount * 12)) : new Float32Array(0);
        this.areaVis = { leafAreas, clusterAreas, areas: v.areas, portalVerts, portals: json.areaPortals ?? [], reached: new Uint8Array(v.areas.length), clusterOk: new Uint8Array(v.clusters).fill(1), sig: "" };
      }
    }
    this.fog = json.fog ?? null;
    this.mapFogs.fog = this.fog;
    this.fogControllers = json.fogControllers ?? [];
    this.fogStart = json.fogStart ?? null;
    this.setFog(this.fog);
    const sc = json.skyCamera;
    if (sc && sc.scale > 0) {
      this.skyScale = sc.scale;
      this.skyOrigin.set(sc.origin[0], sc.origin[1], sc.origin[2]);
      this.skyFog = sc.fog;
      this.mapFogs.sky = sc.fog;
      this.skybox.matrix.copy(this.group.matrix).multiply(new THREE.Matrix4().makeScale(sc.scale, sc.scale, sc.scale)).multiply(new THREE.Matrix4().makeTranslation(-sc.origin[0], -sc.origin[1], -sc.origin[2]));
      this.skybox.matrixWorldNeedsUpdate = true;
      this.skyInverse.copy(this.skybox.matrix).invert();
    }

    const data = new Uint8Array(buf, blob + lm.offset, lm.width * lm.height * lm.pages * 4).slice();
    this.lightmap = new THREE.DataTexture(data, lm.width, lm.height * lm.pages, THREE.RGBAFormat);
    this.lightmap.colorSpace = THREE.NoColorSpace;
    this.lightmap.magFilter = THREE.LinearFilter;
    this.lightmap.minFilter = THREE.LinearFilter;
    this.lightmap.generateMipmaps = false;
    this.lightmap.needsUpdate = true;
    this.shared.tLightmap.value = this.lightmap;

    this.doors = (json.doors ?? []).map((d) => {
      const group = new THREE.Group();
      group.matrixAutoUpdate = false;
      this.world.add(group);
      // (from where it stands: a door's closed place; a func_movelinear's start position, between its ends)
      const closedAt = d.closedAt ?? 0;
      const pos = d.startOpen ? closedAt + d.distance : 0;
      const door: MapDoor = { name: d.name, dir: new THREE.Vector3(...d.dir), distance: d.distance, speed: d.speed, pos, open: d.startOpen, startOpen: d.startOpen, group, tris: new Float32Array(0), anims: d.anims ?? [], sounds: d.sounds ?? null, center: new THREE.Vector3(...(d.center ?? [0, 0, 0])), moving: false, movingSound: null, soundToken: 0, cycle: !!d.cycle, closedAt, idle: !!d.idle };
      // (one that goes back and forth sets off from where it starts at once)
      if (door.cycle) door.open = !d.startOpen;
      group.matrix.makeTranslation(door.dir.x * pos, door.dir.y * pos, door.dir.z * pos);
      return door;
    });
    this.effects.setSpins(json.spins ?? []);
    this.hurts = new TriggerHurts(json.hurts ?? []);
    this.regens = json.regens ?? [];
    this.water = json.water ?? [];
    // the doors' inputs and outputs, as the game runs them (see mapIO.ts): its func_doors and func_movelinears, its triggers and relays
    const doorDefs: IoDoorDef[] = (json.doors ?? []).map((d) => ({
      name: d.name, linear: !!d.linear, dir: d.dir, distance: d.distance, speed: d.speed, closedAt: d.closedAt ?? 0, startOpen: d.startOpen,
      wait: d.wait ?? 0, toggle: !!d.toggle, locked: !!d.locked, touch: !!d.touch, forceClosed: !!d.forceClosed, obsoleteOpen: !!d.obsoleteOpen,
      openedElsewhere: !!d.openedElsewhere, min: d.min ?? [0, 0, 0], max: d.max ?? [0, 0, 0], outputs: d.outputs ?? [],
    }));
    const triggerDefs: IoTriggerDef[] = (json.triggers ?? []).filter((t) => t.outputs).map((t) => ({ name: t.name ?? "", min: t.min, max: t.max, brushes: t.brushes ?? [], outputs: t.outputs ?? [], teams: t.teams ?? [true, true], disabled: !!t.disabled, wait: t.wait ?? 0.2 }));
    // (the props an output animates: their sequences made ready, see loadAnimated)
    for (const o of [...doorDefs.flatMap((d) => d.outputs), ...triggerDefs.flatMap((t) => t.outputs), ...(json.relays ?? []).flatMap((r) => r.outputs), ...(json.autos ?? [])]) {
      if (o.input === "setanimation" && o.param) this.scriptedAnims.push({ target: o.target, sequence: o.param });
    }
    // (a resupply locker opens and closes as its zone resupplies someone: CRegenerateZone::Regenerate's SetAnimation)
    for (const r of json.regens ?? []) if (r.model) this.scriptedAnims.push({ target: r.model, sequence: "open" }, { target: r.model, sequence: "close" });
    this.faders = (json.faders ?? []).map((f) => ({ name: f.name, alpha: f.alpha, start: f.alpha, enabled: true, meshes: [] }));
    this.io = new MapIO(doorDefs, triggerDefs, json.relays ?? [], json.autos ?? [], {
      input: (target, input, param) => this.fadeInput(target, input, param),
      sound: (io, what, closing) => { const d = this.doors[this.io!.doors.indexOf(io)]; if (d) this.doorSound(d, what, closing); },
      animate: (target, sequence) => this.animateProp(target, sequence),
      // (the map started again: no door is moving, its sound with it)
      reset: () => {
        for (const d of this.doors) { d.soundToken++; d.movingSound?.stop(); d.movingSound = null; d.moving = false; }
        for (const f of this.faders) { f.alpha = f.start; f.enabled = true; for (const m of f.meshes) m.visible = f.alpha > 0; }
      },
    });
    // (the Map panel's Doors as it was set while the map was read: held from the first frame)
    this.io.setHold(this.doorMode);
    this.syncDoors();
    for (const m of json.meshes) {
      // the sky's faces are not drawn: the scene's sky (the World settings', made the map's) shows through them
      if (m.material === SKY_MATERIAL) continue;
      const geo = new THREE.BufferGeometry();
      const f32 = (off: number, count: number) => new Float32Array(buf.slice(blob + off, blob + off + count * 4));
      geo.setAttribute("position", new THREE.BufferAttribute(f32(m.pos, m.vertexCount * 3), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(f32(m.normal, m.vertexCount * 3), 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(f32(m.uv, m.vertexCount * 2), 2));
      geo.setAttribute("lightmapUv", new THREE.BufferAttribute(f32(m.lightmap, m.vertexCount * 2), 2));
      geo.setAttribute("blend", new THREE.BufferAttribute(f32(m.blend, m.vertexCount), 1));
      geo.setAttribute("tangentS", new THREE.BufferAttribute(f32(m.tangentS, m.vertexCount * 3), 3));
      geo.setAttribute("tangentT", new THREE.BufferAttribute(f32(m.tangentT, m.vertexCount * 3), 3));
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.slice(blob + m.index, blob + m.index + m.indexCount * 4)), 1));
      geo.computeBoundingSphere();
      this.geometries.push(geo);
      // the world's faces by the leaves they are in: drawn with indices of their own, of the runs the PVS shows (the whole geometry
      // stays for what is solid)
      let drawn: THREE.BufferGeometry = geo;
      if (m.visRuns != null && m.visRunCount && this.vis) {
        drawn = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(geo.attributes)) drawn.setAttribute(k, a);
        const full = geo.index!.array as Uint32Array;
        const index = new THREE.BufferAttribute(full.slice(), 1);
        index.setUsage(THREE.DynamicDrawUsage);
        drawn.setIndex(index);
        drawn.boundingSphere = geo.boundingSphere!.clone();
        this.geometries.push(drawn);
        this.visMeshes.push({ geo: drawn, index, full, runs: new Uint32Array(buf.slice(blob + m.visRuns, blob + m.visRuns + m.visRunCount * 12)) });
      }
      const mesh = new THREE.Mesh(drawn, this.material(m.material, "w"));
      const fader = m.fader != null ? this.faders[m.fader] : undefined;
      MapScene.tint(mesh, m.tint, fader);
      if (fader) { fader.meshes.push(mesh); mesh.visible = fader.alpha > 0 && fader.enabled; }
      mesh.name = m.material;
      if (m.texSize) mesh.userData.texSize = m.texSize;
      this.meshesOf.set(`w:${m.material}`, [...(this.meshesOf.get(`w:${m.material}`) ?? []), mesh]);
      mesh.matrixAutoUpdate = false;
      if (m.sky) {
        this.skybox.add(mesh);
        continue;
      }
      // (on a rotating brush: turning with it, not something to stand on)
      const spin = this.effects.spinGroup(m.spin);
      if (spin) {
        spin.add(mesh);
        continue;
      }
      const door = m.door != null ? this.doors[m.door] : undefined;
      if (door) {
        door.group.add(mesh);
        door.tris = concatFloats(door.tris, triangles(geo));
        continue;
      }
      // (a window's picture: not solid, drawn fading with distance, see updateWindows)
      if (m.window != null && json.windows?.[m.window]) {
        this.windowMeshes.push({ mesh, window: m.window });
        this.world.add(mesh);
        continue;
      }
      if (!m.material.startsWith(OVERLAY_PREFIX)) this.colliders.push({ geo, matrices: null, key: `w:${m.material}`, surface: { material: m.material } });
      this.world.add(mesh);
    }
    this.world.updateMatrixWorld(true);
    this.skybox.updateMatrixWorld(true);

    // the textures, then the props
    const keys = [...this.materials.keys()];
    let done = 0;
    await pool(keys, PARALLEL, async (key) => {
      await this.fill(key);
      progress(`${this.name}: textures ${++done}/${keys.length}`);
    }, () => this.disposed);
    this.buildColliders();
    this.windows = (json.windows ?? []).map((w) => ({ ...w, box: new THREE.Box3(new THREE.Vector3(...w.mins), new THREE.Vector3(...w.maxs)) }));
    // (each picture its own material, now that it is filled: it fades on its own; the scene's uniforms stay shared)
    for (const wm of this.windowMeshes) {
      const shared = wm.mesh.material as THREE.ShaderMaterial;
      const own = shared.clone();
      for (const k of Object.keys(this.shared)) own.uniforms[k] = (this.shared as Record<string, THREE.IUniform>)[k];
      own.transparent = true;
      own.depthWrite = false;
      wm.mesh.material = own;
      this.ownMaterials.push(own);
    }
    this.cubemaps = json.cubemaps ?? [];
    this.particles = json.particles ?? [];
    // its colour corrections' lookups, 32×32×32 each (red fastest: x), stacked in one 3D texture (one sampler for the view's final
    // pass, which has few to spare), filtered as the game reads them, between their steps
    const ccs = (json.colorCorrections ?? []).filter((c) => !c.disabled);
    this.ccLut?.dispose();
    this.ccLut = null;
    if (ccs.length) {
      const rgba = new Uint8Array(32 * 32 * 32 * 4 * ccs.length);
      ccs.forEach((c, n) => {
        const rgb = new Uint8Array(buf, blob + c.lut, 32 * 32 * 32 * 3), o = n * 32 * 32 * 32 * 4;
        for (let i = 0; i < 32 * 32 * 32; i++) { rgba[o + i * 4] = rgb[i * 3]; rgba[o + i * 4 + 1] = rgb[i * 3 + 1]; rgba[o + i * 4 + 2] = rgb[i * 3 + 2]; rgba[o + i * 4 + 3] = 255; }
      });
      const lut = new THREE.Data3DTexture(rgba, 32, 32, 32 * ccs.length);
      lut.format = THREE.RGBAFormat;
      lut.minFilter = lut.magFilter = THREE.LinearFilter;
      lut.wrapS = lut.wrapT = lut.wrapR = THREE.ClampToEdgeWrapping;
      lut.unpackAlignment = 1;
      lut.needsUpdate = true;
      this.ccLut = lut;
    }
    this.colorCorrections = ccs.map((c, index) => ({ index, origin: new THREE.Vector3(...c.origin), min: c.minFalloff, max: c.maxFalloff, weight: Math.max(0, Math.min(1, c.maxWeight)), name: c.name }));
    await this.effects.load(json.sprites ?? [], json.beams ?? [], (name) => this.spritePicture(name));
    this.ropeLightsAllowed = json.ropeLights !== false;
    await this.loadRopes(json.ropes ?? []).catch((err) => console.warn("map ropes", err));
    // (each kit with the game's own model comes with its other models too, hidden: the holiday shows the one that is its, at once)
    const props = [...json.props];
    json.props.forEach((p, n) => {
      if (!p.kit) return;
      const models = new Set((["none", "birthday", "halloween"] as Holiday[]).flatMap((h) => [kitModel(p.kit!, h, false), kitModel(p.kit!, h, true)]));
      models.delete(p.model);
      for (const model of models) props.push({ ...p, model, kitOf: n, name: null });
      p.kitOf = n;
    });
    await this.loadProps(props, progress);
    this.applyKits();
    if (json.details && !this.disposed) {
      this.details = { sprites: new DetailSprites(json.details, buf, blob, this.shared.uExposure, this.group), material: json.details.material };
      void this.loadDetailTexture();
    }
    this.setSoldierStatue(this.statueOn, true);
    progress("");
  }

  /**
   * Draws a mesh tinted by its entity's colour (linear; none: white): its material, shared with others, takes the colour just before it is
   * drawn when the one drawn before left another.
   */
  private static tint(mesh: THREE.Object3D, tint: V3 | null | undefined, fader?: { alpha: number }): void {
    const t = new THREE.Vector3(...(tint ?? [1, 1, 1]));
    mesh.onBeforeRender = (_r, _s, _c, _g, material) => {
      const m = material as THREE.ShaderMaterial;
      // (and its brush entity's render alpha, 1 for any other)
      const a = m.uniforms?.uRenderAlpha;
      const alpha = fader ? fader.alpha : 1;
      if (a && a.value !== alpha) { a.value = alpha; m.uniformsNeedUpdate = true; }
      const u = m.uniforms?.uTint;
      if (!u || (u.value as THREE.Vector3).equals(t)) return;
      (u.value as THREE.Vector3).copy(t);
      m.uniformsNeedUpdate = true;
    };
  }

  /**
   * The brush entities drawn with a render alpha or switched on and off (see the map's faders): their meshes, their alpha as their
   * Alpha inputs set it (renderamt / 255), whether they are drawn (func_brush's Enable / Disable / Toggle). One at alpha 0 is not drawn,
   * as the game does not (Canaveral's projector slides, which its logic shows in turn).
   */
  /** The cubemap each reflecting water shares (see where materials are made), by its look. */
  private readonly waterCubes = new Map<string, THREE.CubeTexture>();
  private faders: { name: string; alpha: number; start: number; enabled: boolean; meshes: THREE.Mesh[] }[] = [];
  private fadeInput(name: string, input: string, param: string) {
    for (const f of this.faders) {
      if (!f.name || !(name.endsWith("*") ? f.name.startsWith(name.slice(0, -1)) : f.name === name)) continue;
      if (input === "alpha") { const v = Number(param); if (Number.isFinite(v)) f.alpha = Math.min(1, Math.max(0, v / 255)); }
      else if (input === "enable" || input === "turnon") f.enabled = true;
      else if (input === "disable" || input === "turnoff") f.enabled = false;
      else if (input === "toggle") f.enabled = !f.enabled;
      else continue;
      for (const m of f.meshes) m.visible = f.alpha > 0 && f.enabled;
    }
  }

  /** The rotating brushes, the sprites and the spotlights' beams (in the map's units: the world group, the skybox). */
  private readonly effects = new MapEffects(this.world, this.skybox, this.shared.uExposure, (from, to) => {
    const a = from.clone().applyMatrix4(this.group.matrix), b = to.clone().applyMatrix4(this.group.matrix);
    const d = b.clone().sub(a);
    const len = from.distanceTo(to);
    return len > 0 && !!this.raycast(a, d.normalize(), len, true);
  });

  /** The map's ropes: hung as the game hangs them, lit where their nodes are, drawn with their materials (in the world group). */
  private async loadRopes(ropes: MapRopeJson[]) {
    if (!ropes.length) return;
    const hung = ropes.map((r) => hangRope(r, null));
    // (ComputeLighting at each node: the light of the map there, its ambient cube's average and its brightest light)
    const points = hung.flat();
    const lights = (await mapLightAt(this.name, points).catch(() => null)) ?? [];
    if (this.disposed) return;
    const lightOf = (i: number): [number, number, number] => {
      const l = lights[i];
      if (!l) return [1, 1, 1];
      const avg = [0, 1, 2].map((c) => l.cube.reduce((s, v) => s + v[c], 0) / Math.max(1, l.cube.length));
      return [0, 1, 2].map((c) => avg[c] + (l.key?.color[c] ?? 0)) as [number, number, number];
    };
    const pictures = new Map<string, Promise<{ texture: THREE.Texture | null; height: number }>>();
    const picture = (name: string) => {
      let p = pictures.get(name);
      if (!p) {
        p = this.spritePicture(`materials/${name.replace(/^materials\//, "")}`).then((x) => ({ texture: x?.texture ?? null, height: x?.height ?? 1 })).catch(() => ({ texture: null, height: 1 }));
        pictures.set(name, p);
      }
      return p;
    };
    let at = 0;
    const lit: { points: [number, number, number][]; perNode: number }[] = [];
    for (let i = 0; i < ropes.length; i++) {
      const r = ropes[i], nodes = hung[i];
      const light = nodes.map((_, k) => lightOf(at + k));
      at += nodes.length;
      const material = await picture(r.material);
      if (this.disposed) return;
      const points = ropePoints(nodes, r);
      const mesh = ropeMesh(r, points, light, material, this.shared.uExposure);
      this.world.add(mesh);
      lit.push({ points, perNode: nodes.length > 1 ? Math.round((points.length - 1) / (nodes.length - 1)) - 1 : 0 });
    }
    // (their holiday lights, made now, drawn when the holiday or Pyrovision has them: see tick)
    if (this.ropeLightsAllowed) {
      this.ropeLights = new RopeLights(lit, this.skyScale ? this.skyOrigin : null, this.shared.uExposure);
      this.world.add(this.ropeLights.mesh);
      const [bulb, fluff] = await Promise.all(["materials/effects/christmas_bulb", "materials/effects/mtp_fluff"].map((m) => this.spritePicture(m).catch(() => null)));
      if (this.disposed) return;
      this.ropeLights.setPictures(bulb, fluff);
    }
  }
  /**
   * The holiday lights any rope of the map carries now (CRopeManager::IsHolidayLightMode, its style: 0 Christmas bulbs, 1 Pyrovision's
   * fluff; null: none) and their pictures: for the Grappling Hook's cable too.
   */
  async holidayLights(): Promise<{ style: 0 | 1 | null; bulb: LightPicture | null; fluff: LightPicture | null }> {
    const style = !this.ropeLightsAllowed ? null : this.kitPyroland ? 1 : this.holiday === "christmas" ? 0 : null;
    this.lightPictures ??= Promise.all(["materials/effects/christmas_bulb", "materials/effects/mtp_fluff"].map((m) => this.spritePicture(m).catch(() => null))) as Promise<[LightPicture | null, LightPicture | null]>;
    const [bulb, fluff] = await this.lightPictures;
    return { style, bulb, fluff };
  }
  private lightPictures: Promise<[LightPicture | null, LightPicture | null]> | null = null;
  /** The lights on the ropes (none: no ropes, or the map allows none: tf_gamerules' ropes_holiday_lights_allowed 0). */
  private ropeLights: RopeLights | null = null;
  private ropeLightsAllowed = true;

  /** A sprite's picture (its material's base texture, in sRGB) and size. */
  /** A material's base texture as the map's sprites and ropes take it (a material name under materials/): a grappling hook's cable. */
  materialPicture(name: string) { return this.spritePicture(name); }

  private async spritePicture(name: string, pyroland = false): Promise<{ texture: THREE.Texture; width: number; height: number; additive: boolean } | null> {
    // (a material's name under materials/, as loadMapMaterial reads it: without that folder or the extension)
    const buf = await loadMapMaterial(name.replace(/\\/g, "/").replace(/^\/?materials\//i, "").replace(/\.vmt$/i, ""), TEXTURE_SIZE, undefined, false, pyroland);
    if (this.disposed) return null;
    const { json, blob } = split(buf) as { json: MaterialJson; blob: number };
    const t = json.textures.find((x) => x.slot === "base");
    if (!t) return null;
    const texture = this.dataTexture(buf, blob + t.offset, t.width, t.height, true);
    return { texture, width: t.width, height: t.height, additive: Number(json.params["$additive"] ?? 0) !== 0 };
  }

  /** The material of a map (or prop) material name, made grey at first and filled when its textures come. */
  private material(name: string, kind: "w" | "p" | "s"): THREE.ShaderMaterial {
    const key = `${kind}:${name}`;
    let m = this.materials.get(key);
    if (m) return m;
    m = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      defines: { ...(kind === "s" ? { PROP: 1, STATIC_LIGHT: 1 } : kind === "p" ? { PROP: 1 } : {}), ...(this.shared.uWorldLight.value === 1 ? { SCENE_LIGHTS: 1 } : {}) },
      uniforms: {
        ...this.shared,
        tBase: { value: null },
        tBase2: { value: null },
        tBump: { value: null },
        tBump2: { value: null },
        tEnvMask: { value: null },
        tDetail: { value: null },
        uHasDetail: { value: false },
        uDetailTransform: { value: new THREE.Matrix3() },
        uDetailTint: { value: new THREE.Vector3(1, 1, 1) },
        uDetailFactor: { value: 1 },
        uDetailMode: { value: 0 },
        uDetailPostLighting: { value: false },
        tCube: { value: emptyCube },
        uHasBase: { value: false },
        uBlank: { value: 0.6 },
        uHasBase2: { value: false },
        tBlendMod: { value: null },
        uHasBlendMod: { value: false },
        uMaskedBlending: { value: false },
        uTexture2: { value: false },
        uNoFog: { value: false },
        uFogToBlack: { value: false },
        uHasBump: { value: false },
        uHasBump2: { value: false },
        uSsbump: { value: false },
        uHasEnv: { value: false },
        uEnvMask: { value: 0 },
        uEnvTint: { value: new THREE.Vector3(1, 1, 1) },
        uEnvHdr: { value: false },
        uEnvContrast: { value: new THREE.Vector3(0, 0, 0) },
        uEnvSaturation: { value: new THREE.Vector3(1, 1, 1) },
        uFresnel: { value: 0 },
        uUnlit: { value: false },
        uAlphaTest: { value: 0 },
        uAlpha: { value: 1 },
        uVertexAlpha: { value: false },
        uRenderAlpha: { value: 1 },
        uColor: { value: new THREE.Color(1, 1, 1) },
        uTexTransform: { value: new THREE.Matrix3() },
        uTexTransform2: { value: new THREE.Matrix3() },
        uBumpTransform: { value: new THREE.Matrix3() },
        uPhong: { value: false },
        uPhongExponent: { value: 5 },
        uPhongBoost: { value: 1 },
        uPhongFresnel: { value: new THREE.Vector3(0, 0.5, 1) },
        uPhongTint: { value: new THREE.Vector3(1, 1, 1) },
        tLightWarp: { value: null },
        uHasLightWarp: { value: false },
        uPhongMask: { value: 0 },
        uInvertPhongMask: { value: false },
        tExponent: { value: null },
        tIllum: { value: null },
        uHasIllum: { value: false },
        uSelfIllumTint: { value: new THREE.Vector3(1, 1, 1) },
        uTint: { value: new THREE.Vector3(1, 1, 1) },
        uHasExponent: { value: false },
        uRim: { value: false },
        uRimExponent: { value: 4 },
        uRimBoost: { value: 1 },
        uRimMask: { value: false },
        uHalfLambert: { value: false },
        uSelfIllum: { value: false },
        uPyro: { value: false },
        tColorbar: { value: null },
        uPyroGrayPower: { value: 1 },
        uPyroGrayStep: { value: new THREE.Vector2(0, 1) },
        uPyroWhite: { value: 0.5 },
        uPyroBase: { value: 0 },
        uPyroGradients: { value: 255 },
        uPyroVertexLit: { value: false },
        uPyroSelfIllum: { value: false },
        uPyroStripes: { value: false },
        tStripe: { value: null },
        uStripeScale: { value: new THREE.Vector3(0.002, 0.002, 0.2) },
        uStripeColor: { value: new THREE.Vector3(0, 1, 1) },
        uStripeLm: { value: 0 },
      },
    });
    // (the map is no character: it casts no ground shadow and no light shadow)
    m.userData.noShadow = true;
    m.userData.mapMaterial = name;
    // (its own uniforms as made, to start from again when it is filled again: Pyroland's material has none of the normal one's
    // bump map, detail, cubemap...)
    const shared = new Set(Object.keys(this.shared));
    m.userData.defaults = Object.entries(m.uniforms).filter(([k]) => !shared.has(k)).map(([k, u]) => [k, (u.value as { clone?: () => unknown } | null)?.clone && !(u.value instanceof THREE.Texture) ? (u.value as { clone: () => unknown }).clone() : u.value]);
    this.materials.set(key, m);
    return m;
  }

  private dataTexture(buf: ArrayBuffer, offset: number, w: number, h: number, srgb: boolean) {
    const tex = new THREE.DataTexture(new Uint8Array(buf, offset, w * h * 4).slice(), w, h, THREE.RGBAFormat);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  /** A DXT texture as the files keep it, its levels given (none made). */
  private compressedTexture(buf: ArrayBuffer, blob: number, format: keyof typeof DXT_FORMATS, w: number, h: number, levels: { offset: number; size: number }[], srgb: boolean) {
    const mipmaps = levels.map((l, i) => ({ data: new Uint8Array(buf, blob + l.offset, l.size).slice(), width: Math.max(1, w >> i), height: Math.max(1, h >> i) }));
    const tex = new THREE.CompressedTexture(mipmaps as unknown as ImageData[], w, h, DXT_FORMATS[format]);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  private async fill(key: string) {
    const m = this.materials.get(key);
    if (!m) return;
    if (key.slice(2) === SKY_MATERIAL) return;
    const overlay = key.slice(2).startsWith(OVERLAY_PREFIX);
    const cube = CUBE_SUFFIX.exec(key);
    const name = key.slice(2).replace(OVERLAY_PREFIX, "").replace(CUBE_SUFFIX, "");
    // (a prop's env_cubemap is the map's cubemap nearest it, a picture in the map's own files)
    const at = cube ? this.cubemaps[Number(cube[1])] : undefined;
    const levelCubemap = at ? `maps/${this.name.toLowerCase()}/c${at.map((v) => Math.round(v)).join("_")}` : undefined;
    let buf: ArrayBuffer;
    try {
      buf = await loadMapMaterial(name, TEXTURE_SIZE, levelCubemap, MapScene.compressedTextures, this.pyroland);
    } catch {
      // a material the game files do not have: the engine's pink and black checkerboard
      if (this.disposed) return;
      m.uniforms.tBase.value = missingTexture();
      m.uniforms.uHasBase.value = true;
      m.needsUpdate = true;
      return;
    }
    if (this.disposed) return;
    const { json, blob } = split(buf) as { json: MaterialJson; blob: number };
    if (json.reflectivity) this.reflectivities.set(name.toLowerCase(), json.reflectivity);
    // (filled again, as Pyroland turns on or off: from its uniforms and state as made, nothing of the other material's kept)
    for (const [k, v] of (m.userData.defaults ?? []) as [string, unknown][]) {
      m.uniforms[k].value = (v as { clone?: () => unknown } | null)?.clone && !(v instanceof THREE.Texture) ? (v as { clone: () => unknown }).clone() : v;
    }
    m.transparent = false;
    m.depthWrite = true;
    m.blending = THREE.NormalBlending;
    m.side = THREE.FrontSide;
    m.userData.hidden = false;
    m.visible = true;
    m.polygonOffset = false;
    delete m.userData.renderOrder;
    const p = json.params;
    const flag = (k: string) => Number(p[k] ?? 0) !== 0;
    const u = m.uniforms;
    const faces: THREE.DataTexture[] = [];
    const frames: THREE.Texture[] = [], bumpFrames: THREE.Texture[] = [];
    for (const t of json.textures) {
      // an animated texture's other frames
      const frame = /^(base|bump)_f(\d+)$/.exec(t.slot);
      if (frame) {
        const tex = this.dataTexture(buf, blob + t.offset, t.width, t.height, frame[1] === "base");
        (frame[1] === "base" ? frames : bumpFrames)[Number(frame[2])] = tex;
        continue;
      }
      const env = /^env(\d)$/.exec(t.slot);
      if (env) {
        const tex = t.hdr
          ? new THREE.DataTexture(new Uint16Array(buf.slice(blob + t.offset, blob + t.offset + t.width * t.height * 8)), t.width, t.height, THREE.RGBAFormat, THREE.HalfFloatType)
          : new THREE.DataTexture(new Uint8Array(buf, blob + t.offset, t.width * t.height * 4).slice(), t.width, t.height, THREE.RGBAFormat);
        tex.colorSpace = t.hdr ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace;
        u.uEnvHdr.value = !!t.hdr;
        faces[Number(env[1])] = tex;
        continue;
      }
      // (a detail texture is read as sRGB but for the mod2x blend, as the shaders load it: LoadTexture with TEXTUREFLAGS_SRGB)
      const srgb = t.slot === "base" || t.slot === "base2" || t.slot === "texture2" || t.slot === "colorbar" || t.slot === "stripe" || (t.slot === "detail" && Number(p["$detailblendmode"] ?? 0) !== 0);
      const tex = t.format && t.levels ? this.compressedTexture(buf, blob, t.format, t.width, t.height, t.levels, srgb) : this.dataTexture(buf, blob + t.offset, t.width, t.height, srgb);
      if (t.slot === "texture2") { u.tBase2.value = tex; u.uTexture2.value = true; }
      if (t.slot === "base") { u.tBase.value = tex; u.uHasBase.value = true; }
      if (t.slot === "base2") { u.tBase2.value = tex; u.uHasBase2.value = true; }
      if (t.slot === "bump") { u.tBump.value = tex; u.uHasBump.value = true; }
      if (t.slot === "bump2") { u.tBump2.value = tex; u.uHasBump2.value = true; }
      if (t.slot === "blendmod") { u.tBlendMod.value = tex; u.uHasBlendMod.value = true; }
      if (t.slot === "envmask") { u.tEnvMask.value = tex; u.uEnvMask.value = 1; }
      if (t.slot === "exponent") { u.tExponent.value = tex; u.uHasExponent.value = true; }
      if (t.slot === "lightwarp") { tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true; u.tLightWarp.value = tex; u.uHasLightWarp.value = flag("$phong"); }
      if (t.slot === "illum") { u.tIllum.value = tex; u.uHasIllum.value = true; }
      if (t.slot === "stripe") { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.needsUpdate = true; u.tStripe.value = tex; }
      if (t.slot === "colorbar") { tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true; u.tColorbar.value = tex; }
      if (t.slot === "detail") {
        // (10 and 11 light by the detail as a self-shadowed bump map: not drawn)
        const mode = Number(p["$detailblendmode"] ?? 0);
        if (mode >= 0 && mode <= 9) {
          const vertexLit = /^(vertexlitgeneric|unlitgeneric)$/i.test(json.shader);
          u.tDetail.value = tex;
          u.uHasDetail.value = true;
          u.uDetailMode.value = mode;
          u.uDetailPostLighting.value = vertexLit;
          u.uDetailTransform.value = detailTransform(vertexLit && p["$detailtexturetransform"] ? p["$detailtexturetransform"] : p["$basetexturetransform"], p["$detailscale"]);
          (u.uDetailTint.value as THREE.Vector3).set(...vmtColor(p["$detailtint"], [1, 1, 1]));
          u.uDetailFactor.value = Number(p["$detailblendfactor"] ?? 1);
        }
      }
    }
    // a prop's phong material drawn by the Skin shader (WantsSkinShader, vertexlitgeneric_dx9_helper.cpp: with a lightwarp, the base
    // texture's alpha as its phong mask, or a bump map): half-lambert, and its envmap masked as skin_ps20b.fxc masks it
    const skin = (key[0] === "p" || key[0] === "s") && flag("$phong") && (u.uHasLightWarp.value || flag("$basemapalphaphongmask") || u.uHasBump.value);
    // (a water that reflects the scene, $reflecttexture: the game draws its reflection, not its cubemap, so the patches vbsp makes of it,
    // each with the cubemap nearest its part, look the same; here they share one cubemap, else each part shows a different sky and the
    // water has seams where they meet, as Canaveral's ocean did)
    const waterKey = json.shader.toLowerCase() === "water" && p["$reflecttexture"] ? `${p["$normalmap"] ?? ""}|${p["$fogcolor"] ?? ""}|${p["$reflecttint"] ?? ""}` : null;
    const sharedCube = waterKey ? this.waterCubes.get(waterKey) : undefined;
    if (sharedCube || (faces.length === 6 && faces.every(Boolean))) {
      const cube = sharedCube ?? new THREE.CubeTexture(faces);
      if (waterKey && !sharedCube) this.waterCubes.set(waterKey, cube);
      if (!sharedCube) {
        cube.colorSpace = faces[0].colorSpace;
        cube.type = faces[0].type;
        cube.flipY = false;
        cube.generateMipmaps = true;
        cube.minFilter = THREE.LinearMipmapLinearFilter;
        cube.magFilter = THREE.LinearFilter;
        cube.needsUpdate = true;
        this.textures.push(cube);
      }
      u.tCube.value = cube;
      u.uHasEnv.value = true;
      (u.uEnvTint.value as THREE.Vector3).set(...vmtColor(p["$envmaptint"], [1, 1, 1]));
      if (skin) u.uEnvMask.value = flag("$normalmapalphaenvmapmask") ? 4 : 5;
      else if (!u.uEnvMask.value) u.uEnvMask.value = flag("$basealphaenvmapmask") ? 2 : flag("$normalmapalphaenvmapmask") && u.uHasBump.value ? 3 : 0;
      (u.uEnvContrast.value as THREE.Vector3).set(...vmtColor(p["$envmapcontrast"], [0, 0, 0]));
      (u.uEnvSaturation.value as THREE.Vector3).set(...vmtColor(p["$envmapsaturation"], [1, 1, 1]));
      u.uFresnel.value = p["$fresnelreflection"] !== undefined ? 1 - Number(p["$fresnelreflection"]) : 0;
    }
    // a colour texture the material names that did not load: the checkerboard too (water has none of its own: it is its fog colour)
    if (!u.uHasBase.value && namesBaseTexture(p) && json.shader.toLowerCase() !== "water") {
      u.tBase.value = missingTexture();
      u.uHasBase.value = true;
    }
    u.uSsbump.value = flag("$ssbump");
    u.uMaskedBlending.value = flag("$maskedblending");
    // Pyroland's look (pyro_vision), or none
    u.uPyro.value = json.shader.toLowerCase() === "pyro_vision" && !!u.tColorbar.value;
    if (u.uPyro.value) {
      u.uPyroGrayPower.value = Number(p["$gray_power"] ?? 1) || 1;
      const step = (p["$gray_step"] ?? "").replace(/[[\]]/g, " ").trim().split(/\s+/).map(Number);
      (u.uPyroGrayStep.value as THREE.Vector2).set(Number.isFinite(step[0]) ? step[0] : 0, Number.isFinite(step[1]) ? step[1] : 1);
      // (the shader's defaults: SET_PARAM_*_IF_NOT_DEFINED in pyro_vision.cpp)
      u.uPyroWhite.value = Number(p["$diffuse_white"] ?? 0) || 0;
      u.uPyroBase.value = Number(p["$diffuse_base"] ?? 0) || 0;
      u.uPyroGradients.value = Math.max(1, Number(p["$lightmap_gradients"] ?? 255) || 255);
      u.uPyroVertexLit.value = Number(p["$vertex_lit"] ?? 0) !== 0;
      u.uPyroSelfIllum.value = flag("$selfillum");
      u.uPyroStripes.value = !!u.tStripe.value;
      (u.uStripeScale.value as THREE.Vector3).set(...(vmtColor(p["$stripe_scale"], [0.002, 0.002, 0.2]) as [number, number, number]));
      (u.uStripeColor.value as THREE.Vector3).set(...(vmtColor(p["$stripe_color"], [0, 1, 1]) as [number, number, number]));
      u.uStripeLm.value = Number(p["$stripe_lm_scale"] ?? 0) || 0;
    }
    u.uPhong.value = flag("$phong");
    u.uPhongExponent.value = Number(p["$phongexponent"] ?? 5) || 5;
    u.uPhongBoost.value = Number(p["$phongboost"] ?? 1);
    (u.uPhongFresnel.value as THREE.Vector3).set(...vmtColor(p["$phongfresnelranges"], [0, 0.5, 1]));
    (u.uPhongTint.value as THREE.Vector3).set(...(resolvePhongTint(p, u.uHasExponent.value) as V3));
    u.uPhongMask.value = flag("$basemapalphaphongmask") ? 1 : u.uHasBump.value ? 2 : 0;
    u.uInvertPhongMask.value = flag("$invertphongmask");
    u.uRim.value = flag("$rimlight");
    u.uRimExponent.value = Number(p["$rimlightexponent"] ?? 4) || 4;
    u.uRimBoost.value = Number(p["$rimlightboost"] ?? 1);
    u.uRimMask.value = flag("$rimmask");
    u.uHalfLambert.value = flag("$halflambert") || skin;
    u.uSelfIllum.value = flag("$selfillum");
    (u.uSelfIllumTint.value as THREE.Vector3).set(...(vmtColor(p["$selfillumtint"], [1, 1, 1]) as [number, number, number]));
    u.uTexTransform.value = textureTransform(p["$basetexturetransform"]);
    u.uTexTransform2.value = u.uTexture2.value ? textureTransform(p["$texture2transform"]) : textureTransform(p["$basetexturetransform2"] ?? p["$basetexturetransform"]);
    u.uNoFog.value = flag("$nofog");
    u.uFogToBlack.value = flag("$additive");
    u.uBumpTransform.value = textureTransform(p["$bumptransform"] ?? p["$basetexturetransform"]);
    const shader = json.shader.toLowerCase();
    // no base texture: the game's white, black with an envmap (BindStandardTexture TEXTURE_WHITE / TEXTURE_BLACK); one it names but
    // that is missing stays grey
    u.uBlank.value = p["$basetexture"] ? 0.6 : p["$envmap"] ? 0 : 1;
    // the modulation colour: $color times $color2 (ComputeModulationColor, ApplyColor2Factor); the vertex lit shaders (a model's, and
    // UnlitGeneric's on a brush too) take it as gamma and make it linear (SetModulationPixelShaderDynamicState_LinearColorSpace: what is
    // over 1 kept), the lightmapped ones as it is
    // (on a model, a prop's, $color is the entity's render colour: studiorender's ColorModulate sets it to that before each draw, so what
    // the material file says of it is never seen: the red $color of koth_king's rollupdoor001b is not drawn. A prop's rendercolor is its tint.)
    // (a prop's material: "p", or "s" with its light baked into its vertices, as most static props are)
    const model = key[0] === "p" || key[0] === "s";
    const c1 = model ? [1, 1, 1] : vmtColor(p["$color"], [1, 1, 1]), c2 = vmtColor(p["$color2"], [1, 1, 1]);
    const vertexLit = model || shader === "vertexlitgeneric" || shader === "unlitgeneric";
    (u.uColor.value as THREE.Color).setRGB(...([0, 1, 2].map((i) => { const c = c1[i] * c2[i]; return vertexLit && c <= 1 ? Math.pow(c, 2.2) : c; }) as [number, number, number]));
    u.uUnlit.value = shader === "unlitgeneric" || shader === "sprite" || shader === "unlittwotexture";
    if (shader === "water") {
      // (its fog and overlay for an eye under it, and where its surfaces are: see underwater)
      // (the map's own: not the 3D skybox's, in its small units)
      const boxes = (this.meshesOf.get(key) ?? []).filter((mesh) => mesh.parent !== this.skybox).map((mesh) => {
        const g = (mesh as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
        if (!g) return null;
        g.computeBoundingBox();
        return g.boundingBox ? g.boundingBox.clone() : null;
      }).filter((b): b is THREE.Box3 => !!b);
      const num = (v: string | undefined, d: number) => (v !== undefined && Number.isFinite(Number(v)) ? Number(v) : d);
      this.waterLooks.set(key, {
        boxes,
        fog: { color: vmtColor(p["$fogcolor"], [0.35, 0.43, 0.47]), start: num(p["$fogstart"], 0), end: num(p["$fogend"], 1000), max: 1 },
        overlay: p["$underwateroverlay"]?.trim().replace(/\\/g, "/").replace(/\.vmt$/i, "").toLowerCase() || null,
      });
      if (p["$abovewater"] === undefined || flag("$abovewater")) this.setWaterFog();
      // water: its fog colour, see-through, with the reflection of its cubemap
      (u.uColor.value as THREE.Color).setRGB(...vmtColor(p["$fogcolor"], [0.35, 0.43, 0.47]));
      u.uHasBase.value = false;
      u.uBlank.value = 0.6;
      u.uAlpha.value = 0.75;
      m.transparent = true;
      m.depthWrite = false;
    }
    if (flag("$alphatest")) u.uAlphaTest.value = Number(p["$alphatestreference"] ?? 0.5) || 0.5;
    // (CBaseVSShader::EvaluateBlendRequirements: the base texture's alpha blends only when the material is not alpha tested; with $alphatest,
    // $translucent or not, it is cut out and drawn opaque, writing depth, as props_moonbase/radar_outpost02's. Additive still adds.)
    const alphaTested = flag("$alphatest");
    const blendsAlpha = flag("$translucent") && (!alphaTested || flag("$vertexalpha") || Number(p["$alpha"] ?? 1) < 1);
    u.uVertexAlpha.value = flag("$vertexalpha");
    if (blendsAlpha || flag("$additive")) {
      m.transparent = true;
      m.depthWrite = false;
      if (flag("$additive")) m.blending = THREE.AdditiveBlending;
    }
    // its opacity: as written, or as its proxies set it (pd_galleria's ice keeps a placeholder material its Equals proxy makes see-through,
    // $alpha 0, which the game never draws)
    let alpha = p["$alpha"] !== undefined ? Number(p["$alpha"]) : 1;
    if (json.proxies?.length) {
      const vars = evaluateMaterialVars(p, json.proxies, { paint: null, time: 0 });
      const a = vars["$alpha"];
      if (a && Number.isFinite(a[0])) alpha = a[0];
    }
    if (Number.isFinite(alpha) && alpha <= 0) {
      m.visible = false;
      m.userData.hidden = true;
    } else if (Number.isFinite(alpha) && alpha < 1) {
      u.uAlpha.value = alpha;
      m.transparent = true;
    }
    if (flag("$nocull")) m.side = THREE.DoubleSide;
    // the see-through ones are drawn after the solid ones: the water first, then what is over it (rails, glass, decals)
    if (shader === "water") m.userData.renderOrder = 1;
    else if (m.transparent) m.userData.renderOrder = 2;
    if (overlay) {
      // an overlay lies on its surface: drawn over it, blended by its alpha
      m.transparent = true;
      m.depthWrite = false;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -2;
      m.polygonOffsetUnits = -2;
      m.userData.renderOrder = 0.5;
    } else if (flag("$decal")) {
      // ($decal: a surface meant to lie on another, as Canaveral's projector slides lie on their wall: the game draws it with a depth bias,
      // the decal polygon offset (MATERIAL_VAR_DECAL's PolyOffset), so it shows over that surface rather than fighting it)
      m.polygonOffset = true;
      m.polygonOffsetFactor = -2;
      m.polygonOffsetUnits = -2;
    }
    for (const mesh of this.meshesOf.get(key) ?? []) {
      mesh.renderOrder = m.userData.renderOrder ?? 0;
      // a brush face's uvs were divided by the size the map gives its texture (its material's preview image when it was compiled): the
      // game maps them by the material's own texture (IMaterial::GetMappingWidth), so they are scaled by the two, once
      const size = mesh.userData.texSize as [number, number] | undefined, mapping = json.mapping;
      if (size && mapping && !mesh.userData.uvMapped && (size[0] !== mapping[0] || size[1] !== mapping[1])) {
        mesh.userData.uvMapped = true;
        const uv = ((mesh as THREE.Mesh).geometry as THREE.BufferGeometry).getAttribute("uv") as THREE.BufferAttribute;
        const a = uv.array as Float32Array, ku = size[0] / mapping[0], kv = size[1] / mapping[1];
        for (let i = 0; i < a.length; i += 2) { a[i] *= ku; a[i + 1] *= kv; }
        uv.needsUpdate = true;
      }
    }
    // its animated textures and scrolling ones run on the clock (see tick)
    const proxies = json.proxies ?? [];
    const anim = baseTextureAnimation(proxies), bumpAnim = baseTextureAnimation(proxies, "$bumpmap");
    if (u.tBase.value) frames[0] = u.tBase.value as THREE.Texture;
    if (u.tBump.value) bumpFrames[0] = u.tBump.value as THREE.Texture;
    const timed = hasTimeProxies(proxies);
    // (its animation of before, when filled again, is the other material's)
    for (let i = this.dynamicMaterials.length - 1; i >= 0; i--) if (this.dynamicMaterials[i].material === m) this.dynamicMaterials.splice(i, 1);
    if ((anim && frames.filter(Boolean).length > 1) || (bumpAnim && bumpFrames.filter(Boolean).length > 1) || timed) {
      this.dynamicMaterials.push({ material: m, frames: frames.filter(Boolean), anim, bumpFrames: bumpFrames.filter(Boolean), bumpAnim, timed, params: p, proxies });
    }
    m.needsUpdate = true;
  }

  /** The map's props, by their number in `props`: what draws them (a mesh and its instance per part), and which are hidden. */
  private props: MapProp[] = [];
  /** Where the map's cubemaps were taken. */
  private cubemaps: V3[] = [];

  /** The material name a prop shows for a material: with its nearest cubemap when the material reflects the cubemap of the level. */
  private propMaterialName(name: string, reflects: boolean, p: MapProp): string {
    return reflects && p.cubemap != null && this.cubemaps[p.cubemap] ? `${name}#c${p.cubemap}` : name;
  }
  private readonly propParts = new Map<number, { inst: THREE.InstancedMesh | null; mesh?: THREE.Object3D; i: number; collider: { matrices: THREE.Matrix4[] | null } | null }[]>();
  private readonly hiddenProps = new Set<number>();

  /**
   * The props: each model once. A static prop the map baked light into is drawn on its own, by that light (as the game draws it);
   * the others, of a model and skin, are drawn together, each lit by the light where it stands.
   */
  private async loadProps(props: MapJson["props"], progress: (text: string) => void) {
    this.props = props;
    const byModel = new Map<string, number[]>();
    props.forEach((p, n) => byModel.set(p.model, [...(byModel.get(p.model) ?? []), n]));
    const models = [...byModel.keys()];
    let done = 0;
    await pool(models, PARALLEL, async (path) => {
      let data: ModelData;
      const list = byModel.get(path)!;
      const statics = list.filter((n) => props[n].index !== null);
      let baked: Uint8Array | null = null;
      let missing = false;
      try {
        try {
          data = parsePayload(await loadMapModel(path));
        } catch (err) {
          // a model the game files do not have: the engine's ERROR model in its place (its light baked for the real one does not fit it)
          if (path.toLowerCase() === ERROR_MODEL) throw err;
          data = parsePayload(await loadMapModel(ERROR_MODEL));
          missing = true;
        }
        if (statics.length && !missing && !this.disposed) baked = new Uint8Array(await loadMapPropLight(this.name, path, statics.map((n) => props[n].index!), statics.map((n) => props[n].skin)).catch(() => new ArrayBuffer(0)));
      } finally {
        progress(`${this.name}: props ${++done}/${models.length}`);
      }
      if (this.disposed) return;
      // the prop entities whose sequence moves (a swaying lantern, a flag): drawn posed by their bones, playing it (static props stay)
      const moving = missing ? new Set<number>() : await this.loadAnimated(path, list.filter((n) => props[n].index === null));
      const meshes = data.bodyParts.flatMap((part) => part.models[0]?.meshes ?? []);
      const vertexStart: number[] = [];
      let per = 0;
      for (const md of meshes) { vertexStart.push(per); per += md.positions.length / 3; }
      // a static prop's baked light (null when the map baked none for it)
      const lightOf = new Map<number, Uint8Array>();
      if (baked && baked.length === statics.length * per * 4) {
        statics.forEach((n, k) => {
          const block = baked!.subarray(k * per * 4, (k + 1) * per * 4);
          // (any of its meshes: one the game lights by its cube instead has none)
          if (vertexStart.some((s) => block[s * 4 + 3] === 255)) lightOf.set(n, block);
        });
      }
      const skinOf = (n: number) => (props[n].skin >= 0 && props[n].skin < Math.max(1, data.skinCount) ? props[n].skin : 0);
      // its materials that reflect the cubemap of the level: the engine gives each prop the cubemap nearest it, so those props go by it
      const matName = (md: (typeof meshes)[number], skin: number) => (md.materials[skin] ?? md.material).replace(/^materials\//, "").replace(/\.vmt$/, "");
      const used = [...new Set(meshes.flatMap((md) => [...new Set(list.map(skinOf))].map((s) => matName(md, s))))];
      const reflecting = new Set<string>();
      if (!this.disposed) {
        const flags = await mapMaterialsReflect(used).catch(() => used.map(() => false));
        used.forEach((m, i) => { if (flags[i]) reflecting.add(m); });
      }
      if (this.disposed) return;
      const cubeOf = (n: number) => (reflecting.size && props[n].cubemap != null ? props[n].cubemap! : -1);
      // the batches: each baked prop alone, the others by skin
      // (and the 3D skybox's apart)
      const batches: { skin: number; placed: number[]; light: Uint8Array | null; sky: boolean; tint: V3 | null }[] = [];
      const bySkin = new Map<string, { skin: number; sky: boolean; tint: V3 | null; placed: number[] }>();
      for (const n of list) {
        if (moving.has(n)) continue;
        // (on a door: alone, to move with it)
        const tint = props[n].tint ?? null;
        if (props[n].door != null && this.doors[props[n].door!]) { batches.push({ skin: skinOf(n), placed: [n], light: lightOf.get(n) ?? null, sky: false, tint }); continue; }
        const light = lightOf.get(n);
        const sky = !!props[n].sky && !!this.skyScale;
        // (and by the cubemap nearest them, when it shows)
        const k = `${skinOf(n)} ${sky} ${tint} ${cubeOf(n)}`;
        if (light) batches.push({ skin: skinOf(n), placed: [n], light, sky, tint });
        else {
          const b = bySkin.get(k) ?? { skin: skinOf(n), sky, tint, placed: [] };
          b.placed.push(n);
          bySkin.set(k, b);
        }
      }
      for (const b of bySkin.values()) batches.push({ ...b, light: null });
      const fills: Promise<void>[] = [];
      // the middle of the model (what its fade is measured to: the game's WorldSpaceCenter)
      const modelBox = new THREE.Box3();
      for (const md of meshes) for (let v = 0; v < md.positions.length; v += 3) modelBox.expandByPoint(new THREE.Vector3(md.positions[v], md.positions[v + 1], md.positions[v + 2]));
      const modelCenter = modelBox.isEmpty() ? new THREE.Vector3() : modelBox.getCenter(new THREE.Vector3());
      meshes.forEach((md, mi) => {
        const position = new THREE.BufferAttribute(md.positions, 3);
        const normal = new THREE.BufferAttribute(md.normals, 3);
        const uv = new THREE.BufferAttribute(md.uvs, 2);
        const tangent = new THREE.BufferAttribute(md.tangents.length ? md.tangents : new Float32Array(md.positions.length / 3 * 4), 4);
        const index = new THREE.BufferAttribute(md.indices, 1);
        const count = md.positions.length / 3;
        for (const batch of batches) {
          const { skin, placed, sky } = batch;
          // (its baked light for this mesh; none when the game lights its material by the cube: a bump-mapped one)
          const light = batch.light && batch.light[vertexStart[mi] * 4 + 3] === 255 ? batch.light : null;
          const geo = new THREE.InstancedBufferGeometry();
          geo.setAttribute("position", position);
          geo.setAttribute("normal", normal);
          geo.setAttribute("uv", uv);
          geo.setAttribute("propTangent", tangent);
          geo.setIndex(index);
          if (light) geo.setAttribute("vlight", new THREE.BufferAttribute(light.slice(vertexStart[mi] * 4, (vertexStart[mi] + count) * 4), 4, true));
          // the light of each one: its ambient cube (an attribute per face; not for baked light) and its strongest light
          if (!light) for (let face = 0; face < 6; face++) {
            const a = new Float32Array(placed.length * 3);
            placed.forEach((n, i) => a.set(props[n].ambient[face] ?? [0.3, 0.3, 0.3], i * 3));
            geo.setAttribute(`amb${face}`, new THREE.InstancedBufferAttribute(a, 3));
          }
          const keyDir = new Float32Array(placed.length * 4).fill(1);
          const keyColor = new Float32Array(placed.length * 3);
          placed.forEach((n, i) => {
            const key = props[n].key;
            if (!key) return;
            keyDir.set(key.dir, i * 4);
            keyColor.set(key.color, i * 3);
          });
          const keyDirAttr = new THREE.InstancedBufferAttribute(keyDir, 4);
          geo.setAttribute("keyDir", keyDirAttr);
          geo.setAttribute("keyColor", new THREE.InstancedBufferAttribute(keyColor, 3));
          geo.instanceCount = placed.length;
          geo.computeBoundingSphere();
          this.geometries.push(geo);
          const base = matName(md, skin);
          const name = this.propMaterialName(base, reflecting.has(base), props[placed[0]]);
          const kind = light ? "s" : "p";
          const key = `${kind}:${name}`;
          const fresh = !this.materials.has(key);
          const material = this.material(name, kind);
          if (fresh) fills.push(this.fill(key).catch(() => undefined));
          const inst = new THREE.InstancedMesh(geo, material, placed.length);
          MapScene.tint(inst, batch.tint);
          placed.forEach((n, i) => inst.setMatrixAt(i, MapScene.propMatrix(props[n])));
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.name = path;
          inst.matrixAutoUpdate = false;
          inst.userData.props = placed;
          // the ones that fade with distance, and the static ones (in the leaves the map lists for them: drawn when one is in the PVS)
          // (not the 3D skybox's: seen from its own camera)
          const fades = sky ? [] : placed.flatMap((n, i) => {
            const f = props[n].fade, c = props[n].clusters;
            if (!f && !c?.length) return [];
            return [{ i, center: modelCenter.clone().applyMatrix4(MapScene.propMatrix(props[n])), min2: f ? f[0] * f[0] : Infinity, max2: f ? f[1] * f[1] : Infinity, clusters: c?.length ? Uint32Array.from(c) : null }];
          });
          if (fades.length) this.fading.push({ inst, attr: keyDirAttr, items: fades });
          const door = placed.length === 1 && props[placed[0]].door != null ? this.doors[props[placed[0]].door!] : undefined;
          (sky ? this.skybox : door ? door.group : this.world).add(inst);
          this.meshesOf.set(key, [...(this.meshesOf.get(key) ?? []), inst]);
          if (door) {
            // (it stands where the map places it with its door closed, as the door's own triangles: the door's offset moves both, whether
            // the door has moved already or not)
            door.tris = concatFloats(door.tris, triangles(geo, MapScene.propMatrix(props[placed[0]])));
            this.propParts.set(placed[0], [...(this.propParts.get(placed[0]) ?? []), { inst, i: 0, collider: null }]);
            continue;
          }
          // (not the kits: triggers, which shots and players go through, FSOLID_TRIGGER; nor the props the map made not solid, SOLID_NONE,
          // as 2fort's window frames over their openings: the game's traces pass them, so they are left out where all are)
          const collider = sky || !placed.some((n) => MapScene.meetsTraces(props[n])) ? null : { geo, matrices: placed.map((n) => (MapScene.meetsTraces(props[n]) ? MapScene.propMatrix(props[n]) : new THREE.Matrix4().makeScale(0, 0, 0))), key, surface: { model: path } };
          if (collider) this.colliders.push(collider);
          placed.forEach((n, i) => this.propParts.set(n, [...(this.propParts.get(n) ?? []), { inst, i, collider }]));
        }
      });
      this.world.updateMatrixWorld(true);
      this.skybox.updateMatrixWorld(true);
      await Promise.all(fills);
    }, () => this.disposed);
    this.world.updateMatrixWorld(true);
    this.skybox.updateMatrixWorld(true);
    this.buildColliders();
  }

  /**
   * The props of `list` (prop entities of the model at `path`) posed by a sequence (their DefaultAnim, moving or a held pose; else their
   * first, when it moves; as the game plays them): each drawn by its bones, posed every frame (see tick). Returns which they are.
   */
  private async loadAnimated(path: string, list: number[]): Promise<Set<number>> {
    const out = new Set<number>();
    if (!list.length) return out;
    // the sequences the doors start on each prop (a gate that a door's opening animates), by prop
    const scriptedSeqs = new Map<number, Set<string>>();
    for (const n of list) {
      const name = this.props[n].name;
      if (!name) continue;
      for (const a of [...this.doors.flatMap((d) => d.anims), ...this.scriptedAnims]) if (nameMatches(name, a.target)) {
        if (!scriptedSeqs.has(n)) scriptedSeqs.set(n, new Set());
        scriptedSeqs.get(n)!.add(a.sequence.toLowerCase());
      }
    }
    let info: ReturnType<typeof parseAnimInfo>;
    try {
      info = parseAnimInfo(await listSequences(path));
    } catch {
      return out;
    }
    const defaults = info.poseParams.map((p) => p.default);
    const clips = new Map<number, ClipData | null>();
    const seqOf = new Map<number, number>();
    const clipOf = async (n: number) => {
      const want = this.props[n].animation?.toLowerCase();
      const seq = want ? info.sequences.find((q) => q.name.toLowerCase() === want) : info.sequences[0];
      if (!seq) return null;
      seqOf.set(n, seq.index);
      if (!clips.has(seq.index)) clips.set(seq.index, await bakeClip(path, seq.index, defaults).catch(() => null));
      const clip = clips.get(seq.index) ?? null;
      // (a sequence the map names is played even when it holds still: a pose, as pd_watergate's abducted Demomen hold
      // selectionmenu_startpose, a single frame; without one, a model's first sequence only when it moves, else it stays a static mesh)
      return clip && (want || clipMoves(clip)) ? clip : null;
    };
    const playing: { n: number; clip: ClipData; scripted?: Map<string, ClipData> }[] = [];
    for (const n of list) {
      const seqs = scriptedSeqs.get(n);
      if (seqs) {
        // (its sequences, played when its door says, whether or not they move: the first pose until then)
        const scripted = new Map<string, ClipData>();
        for (const name of seqs) {
          const seq = info.sequences.find((q) => q.name.toLowerCase() === name);
          const c = seq && (await bakeClip(path, seq.index, defaults).catch(() => null));
          if (c) scripted.set(name, c);
        }
        const first = info.sequences[0];
        const rest = first && (await bakeClip(path, first.index, defaults).catch(() => null));
        const clip = rest ?? scripted.values().next().value;
        if (clip) playing.push({ n, clip, scripted });
        continue;
      }
      const clip = await clipOf(n);
      if (clip) playing.push({ n, clip });
    }
    if (!playing.length || this.disposed) return out;
    let data: ModelData;
    try {
      data = parsePayload(await loadModel(path));
    } catch {
      return out;
    }
    if (this.disposed) return out;
    const fills: Promise<void>[] = [];
    for (const { n, clip, scripted } of playing) {
      const p = this.props[n];
      const rig = new Rig(data.bones);
      if (clip.numBones !== data.bones.length) continue;
      const bones = data.bones.map((b) => {
        const bone = new THREE.Bone();
        bone.name = b.name;
        bone.matrixAutoUpdate = false;
        bone.matrixWorldAutoUpdate = false;
        return bone;
      });
      const skeleton = new THREE.Skeleton(bones, rig.poseToBone);
      const skin = p.skin >= 0 && p.skin < Math.max(1, data.skinCount) ? p.skin : 0;
      const meshes: THREE.SkinnedMesh[] = [];
      for (const md of data.bodyParts.flatMap((part) => part.models[0]?.meshes ?? [])) {
        if (!md.indices.length) continue;
        const { geo } = buildGeometry(md, false);
        const count = md.positions.length / 3;
        geo.setAttribute("propTangent", geo.getAttribute("tangent"));
        // its light where it stands, the same at every vertex
        const fill = (v: V3) => { const a = new Float32Array(count * 3); for (let i = 0; i < count; i++) a.set(v, i * 3); return new THREE.BufferAttribute(a, 3); };
        for (let face = 0; face < 6; face++) geo.setAttribute(`amb${face}`, fill(p.ambient[face] ?? [0.3, 0.3, 0.3]));
        geo.setAttribute("keyDir", fill(p.key?.dir ?? [0, 0, 0]));
        geo.setAttribute("keyColor", fill(p.key?.color ?? [0, 0, 0]));
        this.geometries.push(geo);
        const base = (md.materials[skin] ?? md.material).replace(/^materials\//, "").replace(/\.vmt$/, "");
        const reflects = !!(await mapMaterialsReflect([base]).catch(() => [false]))[0];
        if (this.disposed) return out;
        const name = this.propMaterialName(base, reflects, p);
        const key = `p:${name}`;
        const fresh = !this.materials.has(key);
        const material = this.material(name, "p");
        if (fresh) fills.push(this.fill(key).catch(() => undefined));
        const mesh = new THREE.SkinnedMesh(geo, material);
        MapScene.tint(mesh, p.tint);
        // (skinned in the model's own space, as a character's: its matrix places it in the map)
        mesh.bindMode = THREE.DetachedBindMode;
        mesh.bind(skeleton, new THREE.Matrix4());
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(MapScene.propMatrix(p));
        mesh.name = path;
        mesh.userData.props = [n];
        // (one parented to a door or a func_movelinear moves with it: the sawmill's spinning blades on their sliding saws)
        const mover = p.door != null ? this.doors[p.door] : undefined;
        (p.sky && this.skyScale ? this.skybox : mover ? mover.group : this.world).add(mesh);
        this.meshesOf.set(key, [...(this.meshesOf.get(key) ?? []), mesh]);
        meshes.push(mesh);
      }
      if (!meshes.length) continue;
      const playback = new Playback();
      playback.clip = clip;
      if (scripted) {
        playback.loopAll = false;
        playback.playing = false;
        this.scripted.push({ name: p.name!, playback, clips: scripted });
      }
      // (the sounds its looping sequence plays: its AE_CL_PLAYSOUND events)
      const seqIndex = scripted ? undefined : seqOf.get(n);
      const events = seqIndex !== undefined ? await sequenceEvents(path, seqIndex).catch(() => null) : null;
      const sounds = (events?.events ?? []).filter((ev) => ev.name === "AE_CL_PLAYSOUND" && ev.options.trim()).map((ev) => ({ time: ev.time, name: ev.options.trim() }));
      const on = p.door != null ? this.doors[p.door] : undefined;
      const at = () => { const v = new THREE.Vector3(...p.origin); if (on) v.addScaledVector(on.dir, on.pos); return v.applyMatrix4(this.group.matrix); };
      this.animated.push({ rig, bones, clip, playback, sounds, at });
      rig.poseFromClip(clip, 0);
      rig.boneWorld.forEach((m, i) => bones[i].matrixWorld.copy(m));
      this.propParts.set(n, meshes.map((mesh) => ({ mesh, inst: null, i: 0, collider: null })));
      out.add(n);
    }
    await Promise.all(fills);
    return out;
  }

  /** Where a prop is in the map: its place, turn and size (map units). */
  private static propMatrix(p: MapProp): THREE.Matrix4 {
    return new THREE.Matrix4().makeTranslation(p.origin[0], p.origin[1], p.origin[2]).multiply(angleMatrix(p.angles)).multiply(new THREE.Matrix4().makeScale(p.scale, p.scale, p.scale));
  }

  /**
   * The props under a ray of the view, up to the first wall of the map (one prop behind another: both): the solid ones nearest first,
   * then the see-through ones (a light shaft or a glass pane in front of a door: the door first).
   */
  propsAt(ray: THREE.Raycaster): number[] {
    if (!this.group.visible) return [];
    const out: number[] = [];
    const seeThrough: number[] = [];
    for (const hit of ray.intersectObject(this.world, true)) {
      const m = (hit.object as THREE.Mesh).material as THREE.Material;
      // (a part never drawn, as a material of $alpha 0, is not there)
      if (m && !m.visible) continue;
      const placed = hit.object.userData.props as number[] | undefined;
      if (!placed) {
        // a see-through surface (water, glass, a decal) is looked through
        if (m?.transparent) continue;
        break;
      }
      const n = placed[hit.instanceId ?? 0];
      if (n === undefined || this.hiddenProps.has(n) || this.kitsOff.has(n) || out.includes(n)) continue;
      if (m?.transparent) { if (!seeThrough.includes(n)) seeThrough.push(n); }
      else out.push(n);
    }
    return [...out, ...seeThrough.filter((n) => !out.includes(n))];
  }

  /** A prop: its model and skin, and where it is in the view (place, rotation as three's "YXZ" Euler: pitch, yaw, roll; size). */
  propPlacement(n: number): { model: string; skin: number; position: THREE.Vector3; pitch: number; yaw: number; roll: number; scale: number } | null {
    const p = this.props[n];
    if (!p) return null;
    // the view's matrix of the model (its vertices are in the map's axes): the actor's root is place * turn * size * SOURCE_TO_VIEWER
    const world = this.group.matrix.clone().multiply(MapScene.propMatrix(p)).multiply(SOURCE_TO_VIEWER.clone().invert());
    const position = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    world.decompose(position, q, s);
    const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
    return { model: p.model, skin: p.skin, position, pitch: e.x, yaw: e.y, roll: e.z, scale: p.scale };
  }

  /** The meshes a prop is drawn with and which of their instances it is (none when it is hidden): to outline it. */
  propOutlineParts(n: number): { obj: THREE.Object3D; i: number }[] {
    if (this.hiddenProps.has(n)) return [];
    return (this.propParts.get(n) ?? []).map((part) => (part.inst ? { obj: part.inst, i: part.i } : { obj: part.mesh!, i: 0 }));
  }

  /**
   * The map's physics props as bodies of Play mode's prop world (see PropSim): each its model's box (its meshes' bounds, in its own space,
   * sized), where it stands in the view, its model following the body. They are taken out of the map's solid triangles meanwhile (what
   * shots and the camera meet), and all put back by `restore`.
   */
  physicsBodies(): import("../props/propSim").OtherBody[] {
    const out: import("../props/propSim").OtherBody[] = [];
    const inverse = this.group.matrix.clone().invert();
    const taken: number[] = [];
    for (const [n, parts] of this.propParts) {
      const p = this.props[n];
      if (!p?.physics || p.sky || this.hiddenProps.has(n) || !parts.length) continue;
      const box = new THREE.Box3();
      for (const part of parts) {
        const geo = ((part.inst ?? part.mesh) as THREE.Mesh | undefined)?.geometry;
        if (!geo) continue;
        geo.computeBoundingBox();
        if (geo.boundingBox) box.union(geo.boundingBox);
      }
      if (box.isEmpty()) continue;
      const world = this.group.matrix.clone().multiply(MapScene.propMatrix(p));
      const position = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
      world.decompose(position, q, s);
      const local = box.getCenter(new THREE.Vector3());
      const center = local.clone().applyMatrix4(world);
      const half = box.getSize(new THREE.Vector3()).multiply(s).multiplyScalar(0.5);
      const place = (m: THREE.Matrix4) => {
        for (const part of parts) {
          if (part.inst) { part.inst.setMatrixAt(part.i, m); part.inst.instanceMatrix.needsUpdate = true; part.inst.computeBoundingSphere(); }
          else if (part.mesh) { part.mesh.matrix.copy(m); part.mesh.matrixWorldNeedsUpdate = true; }
        }
      };
      taken.push(n);
      out.push({
        center, quaternion: q, half, model: p.model,
        move: (c, rot) => place(inverse.clone().multiply(new THREE.Matrix4().compose(c, rot, s).multiply(new THREE.Matrix4().makeTranslation(-local.x, -local.y, -local.z)))),
        restore: () => { place(MapScene.propMatrix(p)); this.solidAgain(n); },
      });
    }
    this.setPropsSolid(taken, false);
    return out;
  }
  /** The physics props to be put back into the map's solid triangles, all at once (see solidAgain). */
  private readonly solidPending = new Set<number>();
  /**
   * Puts a physics prop back into the map's solid triangles once Play mode lets it go. Every prop is let go of in the same moment, and
   * each putting back rebuilt the colliders of the whole map: with a map's many physics props that held the window for seconds on leaving
   * Play mode. They are gathered and put back together, with one rebuild.
   */
  private solidAgain(n: number) {
    if (!this.solidPending.size) queueMicrotask(() => {
      const ns = [...this.solidPending];
      this.solidPending.clear();
      if (!this.disposed) this.setPropsSolid(ns, true);
    });
    this.solidPending.add(n);
  }
  /** Takes props out of the map's solid triangles (or puts them back). */
  private setPropsSolid(ns: number[], solid: boolean) {
    if (!ns.length) return;
    for (const n of ns) for (const part of this.propParts.get(n) ?? []) {
      if (part.collider?.matrices) part.collider.matrices[part.i] = solid ? this.colliderMatrix(n) : new THREE.Matrix4().makeScale(0, 0, 0);
    }
    this.buildColliders();
  }

  /** The holiday the kits are dressed for, and whether Pyrovision shows them (see kitModel). */
  private holiday: Holiday = "none";
  private kitPyroland = false;
  /** The models of the kits not drawn (not the kit's for the holiday). */
  private readonly kitsOff = new Set<number>();
  setHoliday(holiday: Holiday, pyroland: boolean) {
    if (holiday === this.holiday && pyroland === this.kitPyroland) return;
    this.holiday = holiday;
    this.kitPyroland = pyroland;
    this.applyKits();
  }

  /** Shows each kit's model for the holiday, hides its others. */
  private applyKits() {
    this.props.forEach((p, n) => {
      if (p.kitOf == null) return;
      const kit = this.props[p.kitOf];
      const off = p.model !== kitModel(kit.kit ?? "", this.holiday, this.kitPyroland);
      if (off === this.kitsOff.has(n)) return;
      if (off) this.kitsOff.add(n);
      else this.kitsOff.delete(n);
      this.placeProp(n);
    });
  }

  /** The Soldier statue (CTFGameRules::CreateSoldierStatue: on the game's maps in the Soldier's holiday): put up or not. */
  private statueOn = false;
  private get statueIndex(): number { return this.props.findIndex((p) => p.name === "__soldier_statue"); }
  setSoldierStatue(on: boolean, force = false) {
    if (on === this.statueOn && !force) return;
    this.statueOn = on;
    const n = this.statueIndex;
    if (n < 0) return;
    if (on) this.kitsOff.delete(n);
    else this.kitsOff.add(n);
    this.placeProp(n);
    const solid = on;
    for (const part of this.propParts.get(n) ?? []) if (part.collider?.matrices) part.collider.matrices[part.i] = solid ? this.colliderMatrix(n) : new THREE.Matrix4().makeScale(0, 0, 0);
  }
  /** Whether the map is one the game puts the statue on. */
  get hasSoldierStatue(): boolean { return this.statueIndex >= 0; }
  /** Where the statue stands (the view's space), when it is up. */
  soldierStatueAt(): THREE.Vector3 | null {
    const n = this.statueIndex;
    if (n < 0 || !this.statueOn) return null;
    this.group.updateMatrixWorld();
    return new THREE.Vector3(...this.props[n].origin).applyMatrix4(this.group.matrixWorld);
  }

  /** Whether shots, the camera and the like meet a prop: not a kit (a trigger), not made SOLID_NONE by the map. */
  static meetsTraces(p: MapProp): boolean {
    return p.kitOf == null && p.solid !== 0;
  }
  /** A prop's place among the solid triangles: where it stands, or nowhere when traces pass through it. */
  private colliderMatrix(n: number): THREE.Matrix4 {
    const p = this.props[n];
    return p && MapScene.meetsTraces(p) && !this.kitsOff.has(n) ? MapScene.propMatrix(p) : new THREE.Matrix4().makeScale(0, 0, 0);
  }

  /** Puts a prop's meshes where it stands, or out of sight when it is hidden or a kit's model not drawn. */
  private placeProp(n: number) {
    const hidden = this.hiddenProps.has(n) || this.kitsOff.has(n);
    const m = hidden ? new THREE.Matrix4().makeScale(0, 0, 0) : MapScene.propMatrix(this.props[n]);
    for (const part of this.propParts.get(n) ?? []) {
      if (part.mesh) part.mesh.visible = !hidden;
      if (!part.inst) continue;
      part.inst.setMatrixAt(part.i, m);
      part.inst.instanceMatrix.needsUpdate = true;
      part.inst.computeBoundingSphere();
    }
  }

  /** Hides a prop of the map (or shows it again): a movable copy of it takes its place. */
  setPropHidden(n: number, hidden: boolean) {
    if (hidden === this.hiddenProps.has(n) || !this.props[n]) return;
    if (hidden) this.hiddenProps.add(n);
    else this.hiddenProps.delete(n);
    const m = hidden || this.kitsOff.has(n) ? new THREE.Matrix4().makeScale(0, 0, 0) : MapScene.propMatrix(this.props[n]);
    for (const part of this.propParts.get(n) ?? []) {
      if (part.mesh) part.mesh.visible = !hidden;
      if (!part.inst) continue;
      part.inst.setMatrixAt(part.i, m);
      part.inst.instanceMatrix.needsUpdate = true;
      part.inst.computeBoundingSphere();
      if (part.collider?.matrices) part.collider.matrices[part.i] = hidden ? m.clone() : this.colliderMatrix(n);
    }
    this.buildColliders();
  }

  /** The props hidden (made movable). */
  get hiddenPropList(): number[] {
    return [...this.hiddenProps];
  }

  // --- what is solid: a grid of the map's triangles, to find what a ray meets (the floor under a point, a wall ahead) ---------------

  private readonly colliders: { geo: THREE.BufferGeometry; matrices: THREE.Matrix4[] | null; key: string; surface?: MapSurface }[] = [];
  /** What each solid triangle is (its collider's surface: a face's material, a prop's model): what a hit on it sounds and looks like. */
  private triSurface: (MapSurface | undefined)[] = [];
  /** The see-through triangles (glass: not water), which only a shot meets (see raycast), and what each is. */
  private glassTris = new Float32Array(0);
  private glassSurface: (MapSurface | undefined)[] = [];
  /** The solid triangles, 9 floats each (map units), and per grid cell (CELL units square, in x and y) the triangles over it. */
  private tris = new Float32Array(0);
  /** Each triangle's lowest and highest z (a ray passing above or below it in a cell skips it). */
  private triZ = new Float32Array(0);
  private cells = new Map<number, number[]>();
  private stamp = new Uint32Array(0);
  private stampId = 0;

  private static cellKey(ix: number, iy: number) {
    return (ix + 32768) * 65536 + (iy + 32768);
  }

  /** Puts the solid triangles into the grid (the see-through ones, water and glass, are not solid). */
  private buildColliders() {
    const out: number[] = [];
    const surfaces: (MapSurface | undefined)[] = [];
    const glass: number[] = [];
    this.glassSurface = [];
    const v = new THREE.Vector3();
    for (const c of this.colliders) {
      const m = this.materials.get(c.key);
      // (see-through glass is no floor or wall to the eye, but it stops a bullet: CONTENTS_WINDOW is in MASK_SHOT; water stops neither)
      if (m && m.userData.renderOrder === 1) continue;
      const seeThrough = !!m?.transparent;
      const pos = c.geo.getAttribute("position") as THREE.BufferAttribute;
      const index = c.geo.getIndex();
      if (!index) continue;
      for (const mat of c.matrices ?? [null]) {
        if (mat && mat.determinant() === 0) continue;
        for (let i = 0; i < index.count; i++) {
          v.fromBufferAttribute(pos, index.getX(i));
          if (mat) v.applyMatrix4(mat);
          (seeThrough ? glass : out).push(v.x, v.y, v.z);
          if (i % 3 === 0) (seeThrough ? this.glassSurface : surfaces).push(c.surface);
        }
      }
    }
    this.glassTris = new Float32Array(glass);
    this.triSurface = surfaces;
    this.tris = new Float32Array(out);
    const count = this.tris.length / 9;
    this.stamp = new Uint32Array(count);
    this.triZ = new Float32Array(count * 2);
    for (let t = 0; t < count; t++) {
      const o = t * 9;
      this.triZ[t * 2] = Math.min(this.tris[o + 2], this.tris[o + 5], this.tris[o + 8]);
      this.triZ[t * 2 + 1] = Math.max(this.tris[o + 2], this.tris[o + 5], this.tris[o + 8]);
    }
    this.cells = new Map();
    for (let t = 0; t < count; t++) {
      const o = t * 9;
      const x0 = Math.floor(Math.min(this.tris[o], this.tris[o + 3], this.tris[o + 6]) / CELL);
      const x1 = Math.floor(Math.max(this.tris[o], this.tris[o + 3], this.tris[o + 6]) / CELL);
      const y0 = Math.floor(Math.min(this.tris[o + 1], this.tris[o + 4], this.tris[o + 7]) / CELL);
      const y1 = Math.floor(Math.max(this.tris[o + 1], this.tris[o + 4], this.tris[o + 7]) / CELL);
      for (let ix = x0; ix <= x1; ix++) for (let iy = y0; iy <= y1; iy++) {
        const k = MapScene.cellKey(ix, iy);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(t);
      }
    }
  }

  /**
   * The first solid surface along a ray of the view (from `origin`, toward `dir`, up to `max`): where it is met (view units), its normal
   * and how far; null when nothing is met (or the map is hidden).
   */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, max = 1e5, any = false, shot = false): { point: THREE.Vector3; normal: THREE.Vector3; distance: number; surface?: MapSurface } | null {
    if (!this.group.visible || !this.tris.length) return null;
    const o = origin.clone().applyMatrix4(this.inverse);
    const d = dir.clone().transformDirection(this.inverse).normalize();
    const id = ++this.stampId;
    let best = max, bestTri = -1;
    const tris = this.tris, triZ = this.triZ;
    // (`any`: whether anything is in the way is all that is asked: the first hit will do)
    let found = false;
    // the heights the ray spans in the cell it is in (a triangle wholly above or below them is not met there)
    let zLo = 0, zHi = 0;
    const test = (list: number[] | undefined) => {
      if (!list) return;
      for (const t of list) {
        if (this.stamp[t] === id || triZ[t * 2] > zHi || triZ[t * 2 + 1] < zLo) continue;
        this.stamp[t] = id;
        const k = t * 9;
        const e1x = tris[k + 3] - tris[k], e1y = tris[k + 4] - tris[k + 1], e1z = tris[k + 5] - tris[k + 2];
        const e2x = tris[k + 6] - tris[k], e2y = tris[k + 7] - tris[k + 1], e2z = tris[k + 8] - tris[k + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det;
        const sx = o.x - tris[k], sy = o.y - tris[k + 1], sz = o.z - tris[k + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const w = (d.x * qx + d.y * qy + d.z * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (dist > 1e-4 && dist < best) {
          best = dist;
          bestTri = t;
          if (any) { found = true; return; }
        }
      }
    };
    // walk the cells the ray crosses (seen from above), nearest first, until a hit nearer than the next cell
    let ix = Math.floor(o.x / CELL), iy = Math.floor(o.y / CELL);
    const stepX = d.x > 0 ? 1 : -1, stepY = d.y > 0 ? 1 : -1;
    const tDx = Math.abs(d.x) > 1e-9 ? CELL / Math.abs(d.x) : Infinity;
    const tDy = Math.abs(d.y) > 1e-9 ? CELL / Math.abs(d.y) : Infinity;
    let tMx = Math.abs(d.x) > 1e-9 ? ((d.x > 0 ? (ix + 1) * CELL - o.x : o.x - ix * CELL) / Math.abs(d.x)) : Infinity;
    let tMy = Math.abs(d.y) > 1e-9 ? ((d.y > 0 ? (iy + 1) * CELL - o.y : o.y - iy * CELL) / Math.abs(d.y)) : Infinity;
    let enter = 0;
    for (let steps = 0; steps < 4096; steps++) {
      const exit = Math.min(tMx, tMy);
      const za = o.z + d.z * enter, zb = o.z + d.z * Math.min(exit, best);
      zLo = Math.min(za, zb) - 1e-3;
      zHi = Math.max(za, zb) + 1e-3;
      test(this.cells.get(MapScene.cellKey(ix, iy)));
      if (found || best <= exit || exit > max || exit === Infinity) break;
      enter = exit;
      if (tMx < tMy) { ix += stepX; tMx += tDx; } else { iy += stepY; tMy += tDy; }
    }
    // the doors, where they are now (a few triangles each: all of them)
    let hitTris = tris, hitDoor = -1;
    // a shot: the glass too (all of its few triangles)
    if (shot) {
      const gt = this.glassTris;
      for (let k = 0; k < gt.length; k += 9) {
        const e1x = gt[k + 3] - gt[k], e1y = gt[k + 4] - gt[k + 1], e1z = gt[k + 5] - gt[k + 2];
        const e2x = gt[k + 6] - gt[k], e2y = gt[k + 7] - gt[k + 1], e2z = gt[k + 8] - gt[k + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det;
        const sx = o.x - gt[k], sy = o.y - gt[k + 1], sz = o.z - gt[k + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const w = (d.x * qx + d.y * qy + d.z * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (dist > 1e-4 && dist < best) { best = dist; bestTri = k / 9; hitTris = gt; }
      }
    }
    for (const [doorIndex, door] of this.doors.entries()) {
      const dt = door.tris;
      if (!dt.length) continue;
      const ox = o.x - door.dir.x * door.pos, oy = o.y - door.dir.y * door.pos, oz = o.z - door.dir.z * door.pos;
      for (let k = 0; k < dt.length; k += 9) {
        const e1x = dt[k + 3] - dt[k], e1y = dt[k + 4] - dt[k + 1], e1z = dt[k + 5] - dt[k + 2];
        const e2x = dt[k + 6] - dt[k], e2y = dt[k + 7] - dt[k + 1], e2z = dt[k + 8] - dt[k + 2];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det;
        const sx = ox - dt[k], sy = oy - dt[k + 1], sz = oz - dt[k + 2];
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const w = (d.x * qx + d.y * qy + d.z * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const dist = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (dist > 1e-4 && dist < best) { best = dist; bestTri = k / 9; hitTris = dt as Float32Array<ArrayBuffer>; hitDoor = doorIndex; }
      }
    }
    if (bestTri < 0) return null;
    const k = bestTri * 9;
    const tris2 = hitTris;
    const a = new THREE.Vector3(tris2[k], tris2[k + 1], tris2[k + 2]);
    const n = new THREE.Vector3(tris2[k + 3], tris2[k + 4], tris2[k + 5]).sub(a).cross(new THREE.Vector3(tris2[k + 6], tris2[k + 7], tris2[k + 8]).sub(a)).normalize();
    if (n.dot(d) > 0) n.negate();
    const point = o.addScaledVector(d, best).applyMatrix4(this.group.matrix);
    // (what it is: the map's own triangles know; a door's are of metal, the usual stuff of the game's doors)
    const surface = hitTris === tris ? this.triSurface[bestTri] : hitTris === this.glassTris ? this.glassSurface[bestTri] : { material: "", model: "", door: true, doorIndex: hitDoor } as MapSurface;
    return { point, normal: n.transformDirection(this.group.matrix), distance: best, surface };
  }

  // --- the doors: open while someone is in a trigger that opens them, as the map's outputs say --------------------------------------

  private doors: MapDoor[] = [];
  /** The props a door's opening or closing animates (a gate whose door is an invisible brush): their playback and sequences. */
  private readonly scripted: { name: string; playback: Playback; clips: Map<string, ClipData> }[] = [];

  /** The doors' inputs and outputs, run as the game's (null until the map is read). */
  private io: MapIO | null = null;
  /** The props the map's outputs animate (SetAnimation: their name, or a pattern, and the sequence). */
  private readonly scriptedAnims: { target: string; sequence: string }[] = [];

  /** A prop's SetAnimation (the map's outputs): its sequence from its start. */
  private animateProp(target: string, sequence: string) {
    for (const s of this.scripted) {
      const clip = s.clips.get(sequence.toLowerCase());
      if (!clip || !nameMatches(s.name, target)) continue;
      s.playback.clip = clip;
      s.playback.time = 0;
      s.playback.playing = true;
    }
  }

  /** Puts each door where the doors' state has it. */
  private syncDoors() {
    const io = this.io;
    if (!io) return;
    this.doors.forEach((d, i) => {
      const s = io.doors[i];
      if (!s) return;
      d.open = s.state === "top" || s.state === "up";
      if (d.pos === s.pos) return;
      d.pos = s.pos;
      d.group.matrix.makeTranslation(d.dir.x * d.pos, d.dir.y * d.pos, d.dir.z * d.pos);
      d.group.updateMatrixWorld(true);
    });
  }
  /**
   * Plays a door's sounds (the program's: a sound, how loud for where it is in the view, looped; returns its stop), null for none.
   */
  onDoorSound: ((name: string, at: THREE.Vector3, loop: boolean) => Promise<{ stop(): void } | null>) | null = null;
  /**
   * A door starts moving or arrives (CBaseDoor::StartMovingSound / DoorHitTop / DoorHitBottom): its moving sound (noise1, or
   * startclosesound as it closes when given) until it arrives, then its arrived one (noise2, or closesound as it closes when given).
   */
  private doorSound(d: MapDoor, what: "start" | "arrive", closing = !d.open) {
    d.moving = what === "start";
    const token = ++d.soundToken;
    d.movingSound?.stop();
    d.movingSound = null;
    const s = d.sounds;
    if (!s || !this.onDoorSound) return;
    const at = d.center.clone().add(d.dir.clone().multiplyScalar(d.pos)).applyMatrix4(this.group.matrix);
    // (opening is "going up": its moving sound noise1, its arrival at the top noise2; closing's the closed ones when given)
    if (what === "start") {
      const name = closing && s.movingClosed ? s.movingClosed : s.moving;
      void this.onDoorSound(name, at, s.loop).then((h) => {
        if (token === d.soundToken && d.moving) d.movingSound = h;
        else h?.stop();
      });
    } else {
      void this.onDoorSound(closing && s.arrivedClosed ? s.arrivedClosed : s.arrived, at, false);
    }
  }
  /** The map has doors (that a trigger opens). */
  get hasDoors(): boolean { return this.doors.length > 0; }
  /** The doors: opened by the triggers characters stand in (as the game), or held open or closed. */
  private doorMode: "auto" | "open" | "closed" = "auto";
  setDoorMode(mode: "auto" | "open" | "closed") {
    this.doorMode = mode;
    // (a map still being read takes it when its doors are made; back to the triggers, the map starts again, its doors where they spawn)
    if (this.io?.setHold(mode)) this.syncDoors();
  }
  /** Where a spawn point of the map is in the view, and the turn a character standing on it has (as the game faces it). */
  spawnPlacement(n: number): { position: THREE.Vector3; yaw: number } | null {
    const sp = this.spawns[n];
    if (!sp) return null;
    const world = this.group.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(...sp.origin)).multiply(new THREE.Matrix4().makeRotationZ((sp.yaw * Math.PI) / 180)).multiply(SOURCE_TO_VIEWER.clone().invert());
    const position = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    world.decompose(position, q, s);
    return { position, yaw: new THREE.Euler().setFromQuaternion(q, "YXZ").y };
  }
  private hurts = new TriggerHurts([]);
  /** Its water brushes, for what a player swims in (WorldCollision.setWater). */
  water: { planes: number[][]; slime: boolean }[] = [];
  /** The map has trigger_hurts that hurt players. */
  get hasHurts(): boolean { return this.hurts.hurts.length > 0; }
  /** The trigger_hurts think anew (a new life, a new Play session). */
  resetHurts() { this.hurts.reset(); }
  /**
   * What the map's trigger_hurts do to a player whose feet are at `feet` (the view), ducked or not, of `team` (2 RED, 3 BLU), at `now`
   * (seconds): each hurt this moment, with the direction from the trigger's middle to the player (Source space, as hits give it).
   */
  hurtPlayer(now: number, feet: THREE.Vector3, ducked: boolean, team: 2 | 3): { damage: number; direction: THREE.Vector3; noForce: boolean }[] {
    if (!this.hurts.hurts.length) return [];
    const p = feet.clone().applyMatrix4(this.inverse);
    return this.hurts.step(now, playerHull([p.x, p.y, p.z], ducked), team).map((h) => {
      const from = new THREE.Vector3(...h.center).applyMatrix4(this.group.matrix), to = new THREE.Vector3(...h.point).applyMatrix4(this.group.matrix);
      // (as the hits give it: Source space, the view's turned back)
      const direction = to.sub(from).applyMatrix4(VIEW_TO_SOURCE);
      return { damage: h.damage, direction: direction.lengthSq() > 1e-6 ? direction.normalize() : new THREE.Vector3(0, 0, -1), noForce: h.noForce };
    });
  }
  /** Its resupply lockers' zones. */
  private regens: RegenJson[] = [];
  /** The map has resupply lockers. */
  get hasRegens(): boolean { return this.regens.length > 0; }
  /**
   * The resupply locker zone a player whose feet are at `feet` (the view), ducked or not, of `team` (2 RED, 3 BLU) touches and may use
   * (CRegenerateZone::Touch: on, and of his team or of both), or null. Its locker opens, and closes two seconds after
   * (TF_REGENERATE_NEXT_USE_TIME less one: an EventQueue SetAnimation "close"). Whether the player may be resupplied again so soon is
   * his own (CTFPlayer::GetNextRegenTime): the caller's.
   */
  regenPlayer(feet: THREE.Vector3, ducked: boolean, team: 2 | 3): { at: THREE.Vector3 } | null {
    if (!this.regens.length) return null;
    const p = feet.clone().applyMatrix4(this.inverse), hull = playerHull([p.x, p.y, p.z], ducked);
    const zone = this.regens.find((r) => !r.disabled && (r.team === 0 || r.team === team) && boxTouches(hull.min, hull.max, r));
    if (!zone) return null;
    if (zone.model) {
      const name = zone.model;
      this.animateProp(name, "open");
      setTimeout(() => this.animateProp(name, "close"), 2000);
    }
    const c = zone.min.map((v, i) => (v + zone.max[i]) / 2) as V3;
    return { at: new THREE.Vector3(...c).applyMatrix4(this.group.matrix) };
  }

  /** Whether someone stands in a spawn point (its player hull, around one of `feet`: the view). */
  spawnOccupied(n: number, feet: THREE.Vector3[]): boolean {
    const sp = this.spawns[n];
    if (!sp) return false;
    const [x, y, z] = sp.origin;
    return feet.some((f) => {
      const p = f.clone().applyMatrix4(this.inverse);
      return Math.abs(p.x - x) < 48 && Math.abs(p.y - y) < 48 && Math.abs(p.z - z) < 82;
    });
  }

  /**
   * Moves the doors on by `dt` seconds: a trigger with someone in it (`points`: where the characters stand, in the view) opens the doors
   * it names, and closes them once it is left (the team a trigger lets through is not asked). Returns whether a door moved.
   */
  /** How far a door has moved from where it is closed (the view's space: the map's placement applied). */
  /**
   * Where a named entity of the map is now, in the view: a door or func_movelinear (its middle, where it has moved to), or a prop entity
   * (its origin, moved with what it is parented to). Null when no entity has the name.
   */
  entityAt(name: string): THREE.Vector3 | null {
    const want = name.toLowerCase();
    const door = this.doors.find((d) => d.name === want);
    if (door) return door.center.clone().addScaledVector(door.dir, door.pos).applyMatrix4(this.group.matrix);
    const prop = this.props.find((p) => p.name?.toLowerCase() === want);
    if (!prop) return null;
    const at = new THREE.Vector3(...prop.origin);
    const on = prop.door != null ? this.doors[prop.door] : undefined;
    if (on) at.addScaledVector(on.dir, on.pos);
    return at.applyMatrix4(this.group.matrix);
  }
  doorOffset(index: number): THREE.Vector3 {
    const d = this.doors[index];
    if (!d) return new THREE.Vector3();
    const zero = new THREE.Vector3().applyMatrix4(this.group.matrix);
    return new THREE.Vector3(d.dir.x * d.pos, d.dir.y * d.pos, d.dir.z * d.pos).applyMatrix4(this.group.matrix).sub(zero);
  }

  /** The doors as what a player runs into: each one's faces (map units, closed) and where it has moved to now (map units). */
  doorSolids(): { tris: Float32Array; offset: () => [number, number, number] }[] {
    return this.doors.map((d) => ({ tris: d.tris, offset: () => [d.dir.x * d.pos, d.dir.y * d.pos, d.dir.z * d.pos] as [number, number, number] }));
  }

  /**
   * Runs the map's doors on by `dt` seconds with `players` in it (feet in the view, team 2 RED or 3 BLU, ducked): its triggers, its
   * outputs and inputs, its doors moving (see mapIO.ts). Returns whether a door moved.
   */
  updateDoors(dt: number, players: { id: number; feet: THREE.Vector3; team: 2 | 3; ducked?: boolean }[]): boolean {
    if (!this.io || (!this.doors.length && !this.faders.length)) return false;
    const moved = this.io.step(dt, players.map((p) => {
      const f = p.feet.clone().applyMatrix4(this.inverse);
      return { id: p.id, feet: [f.x, f.y, f.z] as [number, number, number], team: p.team, ducked: p.ducked };
    }));
    this.syncDoors();
    return moved;
  }

  /** The map's colour corrections (see load): their lookups and how each weighs. */
  private colorCorrections: { index: number; origin: THREE.Vector3; min: number; max: number; weight: number; name: string }[] = [];
  private ccLut: THREE.Data3DTexture | null = null;
  /**
   * The colour corrections where the view is (`eye` in the view's space), as C_ColorCorrection::ClientThink weighs them: one with no
   * falloff (-1) everywhere at its maxweight; else full within minfalloff of the eye, none past maxfalloff, between them in proportion.
   * The game's lookups blend by their weights (their sum held to 1); the two that weigh most are kept, which is all the maps use at once.
   */
  colorCorrection(eye: THREE.Vector3): { lut: THREE.Data3DTexture; count: number; picks: { index: number; weight: number }[] } | null {
    const lut = this.ccLut;
    if (!lut || !this.colorCorrections.length) return null;
    const at = eye.clone().applyMatrix4(this.group.matrix.clone().invert());
    const weighed = this.colorCorrections.map((c) => {
      if (c.min < 0 || c.max < 0) return { index: c.index, weight: c.weight };
      const d = at.distanceTo(c.origin);
      const k = d <= c.min ? 1 : d >= c.max ? 0 : 1 - (d - c.min) / Math.max(1e-3, c.max - c.min);
      return { index: c.index, weight: c.weight * k };
    }).filter((c) => c.weight > 0).sort((a, b) => b.weight - a.weight).slice(0, 2);
    const sum = weighed.reduce((t, c) => t + c.weight, 0);
    return { lut, count: this.colorCorrections.length, picks: sum > 1 ? weighed.map((c) => ({ index: c.index, weight: c.weight / sum })) : weighed };
  }

  dispose() {
    this.details?.sprites.dispose();
    this.details = null;
    this.ccLut?.dispose();
    this.ccLut = null;
    this.colorCorrections = [];
    this.disposed = true;
    for (const d of this.doors) { d.movingSound?.stop(); d.movingSound = null; d.moving = false; }
    this.effects.dispose();
    this.group.removeFromParent();
    this.skybox.removeFromParent();
    this.ropeLights?.dispose();
    for (const m of this.ownMaterials) m.dispose();
    for (const g of this.geometries) g.dispose();
    for (const t of this.textures) t.dispose();
    for (const m of this.materials.values()) m.dispose();
    this.lightmap?.dispose();
    this.shadowTarget?.dispose();
    this.materials.clear();
  }
}
