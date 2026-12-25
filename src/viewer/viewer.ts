import { pyrovision, setPyrovision, visionParticle } from "./vision";
import { projectileReport } from "./particles/projectiles";
import { SpellStamps } from "./particles/spellStamps";
import { Precipitation, type WeatherState } from "./weather";
import type { MapParticles } from "./particles/mapParticles";
import { OVERLAY_GLSL, ScreenOverlay, overlayUniforms } from "./screenOverlay";
import { PYRO_GLSL, PyroPost, pyroUniforms, pyroFrameMesh } from "./pyroPost";
import type { MapSurface } from "./mapScene";
import { BloodDecals, loadDecalAssets } from "./particles/decals";
import { decalGroup, impactDecalsOf, playSoundEntry, startSoundEntry, surfaceNamed, surfaceOf } from "./surfaces";
import { soundGain } from "./mapSounds";
import {HitReactions} from "./hitReactions";
import {rangeDamage,blastDamage,blastForce,BULLET_FORCE,MELEE_FORCE} from "./damage";
import { bulletDirections } from "./spread";
import { ImpactDebris } from "./particles/impactDebris";
/** The engine's r_decals: how many decals the world keeps (the oldest go first). */
const R_DECALS = 2048;
import { SOURCE_TO_VIEWER } from "./animator";

const VIEWER_TO_SOURCE = SOURCE_TO_VIEWER.clone().invert();
import * as THREE from "three";
import { rectsOverlap, type BoxHits, type BoxRect } from "./boxSelect";
import { keyboardScaleFactor } from "./scaleGizmo";
import { scaleLinked } from "./scaleLink";
import { PlacementHistory, type PlacementSnapshot } from "./placementHistory";
import { editHistory } from "./editHistory";
import { CameraRig } from "./cameraRig";
import { ViewportCamera } from "./viewportCamera";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { Actor, type ActorContext, type ViewSelection } from "./actor";
import { GeometryCache } from "./geometryCache";
import { FloorGrid } from "./floorGrid";
import { GroundShadow } from "./groundShadow";
import { DEFAULT_GROUND, GroundPlane, type GroundState } from "./groundPlane";
import { freeSlot, slotOffset } from "./layout";
import { RigOverlay } from "./rigOverlay";
import type { FaceRig } from "./faceRig";
import { BlenderRigOverlay } from "./blenderRigOverlay";
import type { BlenderRigApi } from "./blenderRigApi";
import { GizmoSet, createGizmo, gizmoKey } from "./gizmos";
import { turnMatrix, type BoneTurn } from "../compiler/boneAxes";
import { cameraProjection } from "./cameraData";
import { buildJiggleHelper, disposeHelper } from "./jiggleHelper";
import { layoutChart } from "./chartLayout";

/**
 * Layout of the paint chart. Gaps and margin are in pixels of the saved picture (`width` × `height`); a smaller picture of it (the
 * editor's preview) is the same layout scaled down. `background` is a packed 0xRRGGBB colour, or null for a transparent picture.
 */
/** A key (or a mouse button: LMB, RMB) that does something now with the transform tools, as Blender's status bar lists them; `on` while held. */
/** A key hint of the top bar; `widths`: labels it can switch between, the label kept as wide as the widest (it does not jump). */
/** The material(s) an object is drawn with, if it is a kind of object the renderer draws (and compiles shaders for); else null. */
function drawnMaterial(o: THREE.Object3D): THREE.Material | THREE.Material[] | null {
  const x = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
  return x.isMesh || x.isPoints || x.isLine || x.isSprite ? (x.material ?? null) : null;
}

/** The taunt camera's distance back from the eyes and how fast it goes out and in (tf_tauntcam_dist, tf_tauntcam_speed: units, units / s). */
/** The layer the particles that read the scene behind them are drawn on, in a pass of their own after the scene (see renderSceneAndParticles). */
const PARTICLE_PASS_LAYER = 30;
const TAUNTCAM_DIST = 150;
const TAUNTCAM_SPEED = 300;

export interface TransformHint { keys: string[]; label: string; on?: boolean; before?: string; widths?: string[] }

const _vmTurn = new THREE.Matrix4(), _bobM = new THREE.Matrix4(), _bobE = new THREE.Euler(), _bobUp = new THREE.Vector3(), _bobQ = new THREE.Quaternion();

export interface PaintChartOpts {
  cols: number;
  gapX: number;
  gapY: number;
  padding: number;
  align: "center" | "left";
  background: number | null;
  width: number;
  height: number;
  /** Width / height of one cell. */
  cellAspect: number;
  /** Only the cosmetic is drawn, not the parts of the character the Inspect view shows with it (the head, say). */
  cosmeticOnly: boolean;
  /** Each picture fades out toward its edges over this share of its size (0 or absent: none). */
  fade?: number;
}

/** One cell of the paint chart: the paint (null = unpainted) and the skin family it is shown in (0 RED, 1 BLU). */
/**
 * Fades each cell of a chart picture out toward its edges over `fade` of its smaller side (smoothly): to nothing on a transparent
 * picture, to the background colour on one with a background.
 */
/** An Engineer's building (its model one of models/buildables, not a blueprint being placed). */
export const isBuildingActor = (a: Actor) => /^models\/buildables\//i.test(a.modelPath ?? "") && !/_blueprint\.mdl$/i.test(a.modelPath ?? "");

export function fadeCells(px: Uint8ClampedArray, width: number, rects: { x: number; y: number; w: number; h: number }[], fade: number, background: number | null) {
  const br = background === null ? 0 : (background >> 16) & 255, bgG = background === null ? 0 : (background >> 8) & 255, bb = background === null ? 0 : background & 255;
  for (const r of rects) {
    const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y)), x1 = Math.min(width, Math.round(r.x + r.w)), y1 = Math.round(r.y + r.h);
    const band = Math.max(1, fade * Math.min(r.w, r.h));
    for (let y = y0; y < y1; y++) {
      const dy = Math.min(y + 0.5 - r.y, r.y + r.h - y - 0.5);
      for (let x = x0; x < x1; x++) {
        const d = Math.min(dy, x + 0.5 - r.x, r.x + r.w - x - 0.5);
        if (d >= band) continue;
        const t = Math.max(0, d / band), f = t * t * (3 - 2 * t);
        const i = (y * width + x) * 4;
        if (background === null) px[i + 3] = px[i + 3] * f;
        else { px[i] = br + (px[i] - br) * f; px[i + 1] = bgG + (px[i + 1] - bgG) * f; px[i + 2] = bb + (px[i + 2] - bb) * f; }
      }
    }
  }
}

export interface PaintChartCell {
  paint: [number, number, number] | null;
  skin: number;
  /** The team the cell is of (0 RED, 1 BLU): the character, and what it wears besides the item, are drawn in its skin. Absent: as the character is. */
  team?: number;
}
import type { JiggleSetup } from "../compiler/jiggleBones";
import type { ClipData, MaterialData, ModelData } from "./payload";
import { DEFAULT_SHADOW, type ShadowParams } from "./shadowMath";
import { SourceMaterials, type SharedUniforms } from "./sourceMaterials";
import { FOG_GLSL, MAX_FOGS, applyFogUniforms, type FogState } from "./fog";
import { paintBackdrop, type Backdrop as BackdropState } from "./promo";
import { AO_APPLY_GLSL, DEFAULT_AO, aoTintRgb, type AoState } from "./aoMath";
import { AoPass } from "./aoPass";
import { BloomPass, LOOK_GLSL, applyLookUniforms, createLookUniforms, grainSeed, type LookStates } from "./look";
import { DofPass, MotionAccumulator, subframeOffsets } from "./lookPasses";
import { FloorReflection } from "./floorReflection";
import { DEFAULT_RIM_LIGHT, MAX_RIM_LIGHTS, parseRimLight, type RimLightState } from "./rimLight";
import { ActorEffects, cosmeticHitboxes, nativeHitboxes, placeByHand } from "./particles/effects";
import { ConditionParticles, type LaneWant } from "./particles/conditionLanes";
import { loadParticleModel } from "./particles/assets";
import { CONDITION_SECONDS, conditionParticles, type ConditionKey, type Conditions } from "./conditions";
import { DispenserScreens, buildingWants, laneWants, type BuildingFx } from "./buildingFx";
import { buildingOf } from "./buildings";
import { WeaponEffects, type ShellLoader } from "./particles/weapons";
import type { WeaponProfile } from "../api";
import type { UnusualSettings } from "./particles/assets";
import { particleCacheData, particleCacheTextures } from "./particles/assets";
import { cachedDataBytes, cachedGpuBytes, textureImages } from "./cacheMemory";
import { bodyMaskTextures } from "./bodyMasks";
import { bodyMaskPass } from "./bodyMaskPass";
import { lightDirection, parseLightingRig, rotateLightDirection, type LightingRig } from "./lighting";
import { LightingRenderer } from "./lightingRenderer";
import { LightGizmos } from "./lightGizmos";
import { binding, displayBinding, hotkeyMatches, mouseButtonOf, redoMatches } from "../hotkeys";
import { LAYER_GLSL, adaptAlpha, planLayers, rimLayerName, rimLayerPixels, sceneOnlyLook, type ExportLayer } from "./layerExport";
import { resolveCaptureEmission } from "./captureAlpha";
import { setVisDevUniforms, visDevUniforms, type VisDevSettings } from "./visDev";
import { VisDevNormalsPass } from "./visDevPass";
import { PlacedEffects, type PlacedEffect } from "./particles/placedEffects";
import { ParticleThumbs } from "./particles/particleThumbs";

export type { CosmeticSpec } from "./actor";

export interface LightState {
  rig?: LightingRig;
  /** Degrees around the vertical axis; 0 = from the front. */
  azimuth: number;
  /** Degrees above the horizon. */
  elevation: number;
  /** Directional light color scale (hlmv default 1.0). */
  intensity: number;
  /** Directional light colour as shown in the colour picker (`#rrggbb`, gamma space; hlmv default white). */
  color: string;
  /** Flat ambient level on all six cube faces (hlmv default 0.3). */
  ambient: number;
  /** Ambient colour as shown in the colour picker (`#rrggbb`, gamma space; default white). */
  ambientColor: string;
  /** Light stays fixed relative to the camera, like hlmv where the model rotates under the light. */
  followCamera: boolean;
}

/** An extra point light placed in the scene (world space, around the model's centre). */
export interface PointLightState {
  enabled: boolean;
  /** Degrees around the vertical axis; 0 = in front of the model. */
  azimuth: number;
  /** Degrees above the horizon. */
  elevation: number;
  /** Distance from the model centre, in model radii. */
  distance: number;
  /** Distance at which the light fades to nothing, in model radii. */
  range: number;
  /** Attenuation curve exponent: 1 is a gentle fade, larger values concentrate the light near the source. */
  falloff: number;
  intensity: number;
  /** Colour as shown in the colour picker (`#rrggbb`). */
  color: string;
}

export const DEFAULT_POINT_LIGHT: PointLightState = { enabled: false, azimuth: 45, elevation: 20, distance: 1.2, range: 2.5, falloff: 1.5, intensity: 1.5, color: "#ffffff" };

// hlmv defaults (viewersettings.cpp): white directional light, 0.3 ambient, 65 degree horizontal FOV,
// 0.25 gray background.
export const HLMV_FOV_X = 65;
/** The field of view the viewer starts with (horizontal degrees); hlmv itself starts at {@link HLMV_FOV_X}. */
export const DEFAULT_FOV_X = 30;
const HLMV_BACKGROUND = 0x404040;
/** The selection flash: its length (ms), colour (the interface's accent) and the layer the flashing character is also on. */
const FLASH_MS = 450;
/** How strong the outline starts (1 = solid). */
const FLASH_OPACITY = 0.5;
const FLASH_COLOR = 0xe08a3c;
const FLASH_LAYER = 1;
/** The outline that stays around the selected characters: the layer they are also on, and how strong it is. */
const SELECT_LAYER = 2;
const SELECT_OPACITY = 0.85;
/** Default distance between two neighbouring characters (Source units; a player hull is 49 wide). */
export const DEFAULT_SPACING = 37;

/** Three.js scene with orbit controls, an hlmv-style light rig and any number of Source-shaded characters. */
/** A display colour ("#rrggbb") in the linear light the scene is drawn in (the same 2.2 curve as the light colours use). */
function displayColor(hex: string): THREE.Vector3 {
  const c = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? "ffffff";
  return new THREE.Vector3(...[0, 2, 4].map((i) => Math.pow(parseInt(c.slice(i, i + 2), 16) / 255, 2.2)) as [number, number, number]);
}

/** Where a click landed: the cosmetic item under it (null: the character's own body) and the position on screen. */
export interface PickHit {
  item: number | null;
  x: number;
  y: number;
}

/** The Halton sequence's `i`th number in `base` (0 to 1): evenly spread points, for the sub-pixel moves of a smoothed picture. */
function halton(i: number, base: number): number {
  let f = 1, x = 0;
  for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; x += f * (n % base); }
  return x;
}

/** A map's light at a place: its ambient cube (+X -X +Y -Y +Z -Z of the view) and its strongest light (direction toward it, colour). */
export interface WorldLight { cube: THREE.Vector3[]; keyDir: THREE.Vector3 | null; keyColor: THREE.Vector3; /** the viewmodel's: the map's light alone, never the studio's */ viewmodel?: boolean }

/** How the view follows a character: `static` keeps the camera as it is turned, moved along; `behind` is a third-person camera behind its spine. */
/** How the view follows a character: turned as it is (static), from behind it (third person), or from its own eyes (first person). */
export type FollowMode = "static" | "behind" | "first";

/**
 * The character the view follows, where it was a frame ago, how, the height of its spine over its feet (what the camera behind it looks at),
 * the time of the last frame, and the static view to go back to from behind it (camera and orbit centre, from the character).
 */
interface FollowState {
  /** The first-person camera's height over the feet now (it goes to the crouched one and back as the game's view does). */
  eyeHeight?: number;
  /** C_BasePlayer::SmoothViewOnStairs: the height the view is easing to after a step (m_flOldPlayerZ), and the eye height it saw. */
  oldZ?: number;
  oldEye?: number;
  actor: Actor;
  at: THREE.Vector3;
  mode: FollowMode;
  spine: number;
  t: number;
  staticView: { position: THREE.Vector3; target: THREE.Vector3 } | null;
}

/** A map's 3D skybox as the viewer draws it (see MapScene.skyboxDraw). */
export interface SkyboxDraw { object: THREE.Object3D; scale: number; drawing(camera: THREE.Camera | null): void }

export class Viewer {
  readonly cameras: CameraRig;
  onUnusualError: (actor: Actor, error: unknown) => void = () => {};
  private readonly unusualEffects = new Map<Actor, { key: string; settings: UnusualSettings; effect: ActorEffects | null; pending: Promise<void> }>();
  /** The particles of the conditions a character is in (drips, flames), and the seconds left of the conditions Play mode applied. */
  private readonly conditionParticles = new ConditionParticles();
  /** The particle systems of what the characters play (a taunt's events, the Shred Alert's lightning), on lanes of their own (see setTauntParticles). */
  private readonly tauntParticles = new ConditionParticles();
  /** The QC attachment finder's particle, at the attachment being placed (see setAttachmentProbe). */
  private readonly probeParticles = new ConditionParticles(undefined, (error) => this.onProbeError(error), 2);
  private readonly tauntTokens = new Map<Actor, number>();
  /** The particles gibs carry (their trails of blood), on lanes of their own: enough for a few bursts' worth of pieces. */
  private readonly gibParticles = new ConditionParticles(undefined, undefined, 24);
  /** Each burst's gib particles: a stand-in for a character (lanes go to one) put in the scene, and where each one is now. */
  private readonly gibEffects = new Map<object, { owner: Actor; effects: { system: string; follow: boolean; frame: () => THREE.Matrix4 | null }[]; alive: number }>();
  private gibEffectsOf(key: object, effects: { system: string; follow: boolean; frame: () => THREE.Matrix4 | null }[]) {
    // (the lanes want a character to put their group on: this one puts it in the scene, where the frames are)
    const scene = this.scene;
    const owner = { attachParticles(group: THREE.Group) { if (group.parent !== scene) scene.add(group); group.matrixAutoUpdate = false; group.matrix.identity(); group.matrixWorldNeedsUpdate = true; } } as unknown as Actor;
    this.gibEffects.set(key, { owner, effects, alive: -1 });
  }
  /** The gib particles to where their gibs are; a gone gib's let go (its trail fades out). */
  private stepGibEffects() {
    for (const [key, g] of this.gibEffects) {
      const live = g.effects.map((e, i) => ({ e, i })).filter(({ e }) => !!e.frame());
      if (live.length !== g.alive) {
        g.alive = live.length;
        this.gibParticles.sync(g.owner, live.map(({ e, i }) => ({ system: e.system, id: `${e.system}:${i}`, key: "0", target: () => {
          const start = e.follow ? null : e.frame();
          return { actor: g.owner, cp: () => (start ?? e.frame() ?? new THREE.Matrix4()).clone(), boxes: () => [] };
        } })));
      }
      if (!live.length) this.gibEffects.delete(key);
    }
  }
  /** Characters that are buildings: their particles are the building's (setBuildingFx), not those of player conditions. */
  private readonly buildingActors = new Set<Actor>();
  private readonly buildingTokens = new Map<Actor, number>();
  private readonly dispenserScreens = new Map<Actor, DispenserScreens>();
  private readonly conditionTokens = new Map<Actor, number>();
  private readonly conditionTimers = new Map<Actor, Map<ConditionKey, number>>();
  /** Play mode is paused (left): the conditions it started stop where they are, with their particles, until it goes on. */
  private conditionsPaused = false;
  setConditionsPaused(paused: boolean) { this.conditionsPaused = paused; }
  /** Told when Play mode starts a condition or a timed one ends by itself. */
  onConditionsChanged: (actor: Actor) => void = () => {};
  private readonly storedWeaponEffects=new Map<Actor,WeaponEffects[]>();
  private reactions:HitReactions|null=null;
  private hitReactionsEnabled=true;
  get damageEnabled(){return this.hitReactionsEnabled;}
  isDamaged(actor:Actor){return this.reactions?.has(actor) ?? false;}
  selfRagdoll(actor:Actor,direction:THREE.Vector3,floor:number){this.reactionSystem().ragdoll(actor,direction,floor);}
  selfExplode(actor:Actor,direction:THREE.Vector3,floor:number,load:ShellLoader){this.reactionSystem().explodeActor(actor,direction,floor,load);}
  setHitReactions(enabled:boolean){this.hitReactionsEnabled=enabled;this.reactions?.setEnabled(enabled);}
  reactionSceneState(actor:Actor){return this.reactions?.original(actor);}
  resetHitReactions(){this.reactions?.reset();const hurt=[...this.health.keys()];this.health.clear();for(const a of hurt)this.syncHealth(a);}
  /** One character back from the dead, its health whole again (a respawn): the others stay as they are. */
  reviveActor(actor:Actor){
    this.reactions?.remove(actor);this.health.delete(actor);this.syncHealth(actor);
    // (and out of the conditions Play mode put it in, as CTFPlayer::Spawn's RemoveAllCond: the ones switched on by hand stay)
    const timers=this.conditionTimers.get(actor);
    if(timers){const off=Object.fromEntries([...timers.keys()].map(k=>[k,false]));this.conditionTimers.delete(actor);this.burnClock.delete(actor);actor.setConditions({...actor.conditions,...off});this.syncConditionParticles(actor);this.onConditionsChanged(actor);}
  }
  /**
   * Each character's health while Play mode hurts it (the game's: its class's most, with its items', `maxHealthOf`), from the first hit;
   * Reset damage gives it back.
   */
  private readonly health=new Map<Actor,number>();
  /** A character's most health (null: not known yet: 125, the least a class has). */
  maxHealthOf:(actor:Actor)=>number|null=()=>null;
  /** Its health back to its most (a resupply locker: CTFPlayer::Regenerate's InitClass), an overheal kept (`bBoosted`). */
  refillHealth(actor:Actor){const left=this.health.get(actor);if(left===undefined)return;const most=this.maxHealthOf(actor)??125;if(left<most){this.health.delete(actor);this.syncHealth(actor);}}
  /** What the Health material proxy reads of him (C_TFPlayer::HealthFraction: his health over his most, kept within 0..1). */
  private syncHealth(actor:Actor){actor.setHealthFraction?.(this.healthOf(actor)/(this.maxHealthOf(actor) ?? 125));}
  /** How much health a character has left (its most while it has not been hurt). */
  healthOf(actor:Actor){return this.health.get(actor) ?? this.maxHealthOf(actor) ?? 125;}
  /**
   * Damage to a character (CTFPlayer::OnTakeDamage): its health goes down; at 0 it dies (Event_Killed): burst by a blast that leaves it at
   * -10 or less (CTFPlayer::ShouldGib), else ragdolled under the hit's force on the bone it struck. Ubercharged: nothing.
   */
  hurtActor(victim:Actor,amount:number,hit:{kind:"generic"|"melee"|"blast";direction:THREE.Vector3;point?:THREE.Vector3;force?:THREE.Vector3;bone?:number;floor:number;load?:ShellLoader;blood?:boolean;group?:number;burn?:boolean;throughUber?:boolean;velocity?:THREE.Vector3;attacker?:Actor}):boolean{
    // (a trigger_hurt kills through an ÜberCharge: CTFPlayer::OnTakeDamage's bAllowDamage, TF_DMG_CUSTOM_TRIGGER_HURT)
    if(!this.hitReactionsEnabled || (victim.conditions.uber && !hit.throughUber) || amount<=0)return false;
    // (a teammate's attack does nothing with friendly fire off: CTFGameRules::FPlayerCanTakeDamage; his own blast hurts him)
    if(hit.attacker && hit.attacker!==victim && this.canHurt && !this.canHurt(hit.attacker,victim))return false;
    const reactions=this.reactionSystem();if(reactions.has(victim))return false;
    const left=this.healthOf(victim)-amount;
    this.health.set(victim,left);
    this.syncHealth(victim);
    // (who killed him: the death camera turns to face them, C_TFPlayer::CalcDeathCamView's observer target)
    if(left<=0)this.killers.set(victim,hit.attacker && hit.attacker!==victim ? hit.attacker : null);
    // (a crit boosted attacker's hit is critical: "CRITICAL HIT!!!" over the head of who it hit and its sound, to the attacker,
    // C_TFPlayer's TFPlayer.CritHit / crit_text; not for the afterburn, nor on himself)
    if(hit.attacker && hit.attacker!==victim && hit.attacker.conditions?.crit && !hit.burn){
      void this.waterEffect(victim,"crit_text",{height:Math.max(1,victim.bindHeight)*0.95,seconds:2});
      void startSoundEntry("TFPlayer.CritHit");
    }
    this.onDamageDealt?.(victim,amount,left<=0);
    // an Engineer's building does not bleed (CBaseObject: DONT_BLEED), and is not a body when it goes: it explodes (Killed, Explode)
    if(isBuildingActor(victim)){
      if(left>0){this.onCharacterHurt(victim,amount,{group:hit.group,burn:hit.burn});return false;}
      this.onBuildingDestroyed(victim,hit.direction);
      return true;
    }
    if(left>0){if(hit.point && hit.blood!==false)reactions.bleed(hit.point,hit.direction);this.onCharacterHurt(victim,amount,{group:hit.group,burn:hit.burn});return false;}
    if(hit.kind==="blast" && left<=-10 && hit.load)reactions.burst(victim,hit.direction,hit.floor,hit.load,hit.blood!==false);
    else reactions.ragdoll(victim,hit.direction,hit.floor,hit.blood===false?undefined:hit.point,hit.kind==="melee"?"melee":"generic",hit.force,hit.bone ?? -1,hit.velocity);
    return true;
  }
  /** Sets a character's (or a building's) health, as a repair does. */
  setHealth(actor:Actor,value:number){this.health.set(actor,value);this.syncHealth(actor);}
  /** A building's health ran out: it explodes (the tab takes it away, with its sound, its effect and what it leaves). */
  onBuildingDestroyed:(actor:Actor,direction:THREE.Vector3)=>void=()=>{};
  /** A building blown to its gibs (its model's break pieces, metal: no blood), where it stood. */
  explodeBuilding(actor:Actor,direction:THREE.Vector3,load:ShellLoader){this.reactionSystem().explodeActor(actor,direction,actor.offset.y,load,false);}
  /**
   * A melee swing struck a building (CTFWrench::Smack: one of the swinger's team, with a wrench, is a wrench hit, OnFriendlyBuildingHit):
   * true when the tab took it as one (repair, upgrade, construction), so it does no harm; else it is struck as anything else is.
   */
  onBuildingStruck:(attacker:Actor,building:Actor,point:THREE.Vector3,profile:WeaponProfile)=>boolean=()=>false;
  /** A system played once at a point in Source space (a wrench's nuts and bolts, a building's explosion). */
  burstAt(system:string,point:THREE.Vector3,seconds=3){this.spellBurst(system,{frame:SOURCE_TO_VIEWER.clone().multiply(new THREE.Matrix4().makeTranslation(point.x,point.y,point.z))},seconds);}
  /** Whether one character's attacks hurt another (enemies, or anyone with friendly fire on). */
  canHurt:(attacker:Actor,victim:Actor)=>boolean=()=>true;
  /** Damage done to a character (its amount; whether it killed him): the hit and kill sounds of whoever did it. */
  onDamageDealt:(victim:Actor,amount:number,killed:boolean)=>void=()=>{};
  /** A character is hurt and lives (its pain). */
  onCharacterHurt:(actor:Actor,amount:number,hit:{group?:number;burn?:boolean})=>void=()=>{};
  /** Where a character's middle is (WorldSpaceCenter, Source space): what the game measures a hit's distance from. */
  private centreOf(actor:Actor){return this.reactionSystem().blastHull(actor).getCenter(new THREE.Vector3());}
  /** The muzzle of the weapon a character holds, as it is drawn (the viewmodel's from his eyes), in the view; null: none. */
  weaponMuzzle(actor:Actor){const p=this.weaponEffects.get(actor)?.effect?.drawnMuzzlePosition;return p ? p.clone().applyMatrix4(SOURCE_TO_VIEWER) : null;}
  /** A character's middle and feet in the view (its hull's centre, WorldSpaceCenter; its origin): what a Grappling Hook pulls toward. */
  characterPlace(actor:Actor){
    const hull=this.reactionSystem().blastHull(actor);
    return {centre:hull.getCenter(new THREE.Vector3()).applyMatrix4(SOURCE_TO_VIEWER),feet:new THREE.Vector3((hull.min.x+hull.max.x)/2,(hull.min.y+hull.max.y)/2,hull.min.z).applyMatrix4(SOURCE_TO_VIEWER)};
  }
  /** The first character other than `owner` (and those `skip` passes over) along a segment of the view, and where it is struck (view space): a Grappling Hook's hook. */
  characterAlong(owner:Actor,start:THREE.Vector3,end:THREE.Vector3,skip?:(actor:Actor)=>boolean):{actor:Actor;point:THREE.Vector3}|null{
    const hit=this.reactionSystem().trace(owner,start.clone().applyMatrix4(VIEWER_TO_SOURCE),end.clone().applyMatrix4(VIEWER_TO_SOURCE),0,skip);
    return hit ? {actor:hit.actor,point:hit.point.clone().applyMatrix4(SOURCE_TO_VIEWER)} : null;
  }
  freezeHitReactions(){this.reactions?.freeze();}
  /** What bullets, blasts and flames treat as a character: not the props (they have a physics of their own). */
  private characters(){return this.actorList.filter(a=>!a.sourceBind);}
  /**
   * A player's water effect, as C_TFPlayer::OnDataChanged starts it (PATTACH_ABSORIGIN_FOLLOW, control point 1 at his middle): the splash and
   * bubbles of "water_playerdive" going under, the drips of "water_playeremerge" coming up. Spread over his hitboxes; let die out after a while.
   */
  async waterEffect(actor: Actor, system: string, at?: { height: number; seconds: number }) {
    const path = actor.particleModel?.path;
    const model = path ? await loadParticleModel(path).catch(() => null) : null;
    if (!model || !this.actorList.includes(actor)) return;
    const middle = at?.height ?? Math.max(1, actor.bindHeight) / 2;
    this.waterParticles.sync(actor, [{ system, key: `${system}:${++this.waterShots}`, target: () => ({ actor, cp: () => new THREE.Matrix4(), boxes: () => nativeHitboxes(actor, model), target: () => [0, 0, middle] }) }]);
    this.waterTimers.set(actor, at?.seconds ?? (system === "water_playeremerge" ? 4 : 2));
  }
  /**
   * A one-off effect at one of the character's attachments, following it (a noise maker's: CTFPlayer::DoNoiseMaker's TE_TFParticleEffect,
   * PATTACH_POINT_FOLLOW at "head"), let go after `seconds`. Nothing when the class model has no such attachment.
   */
  async attachmentEffect(actor: Actor, system: string, attachmentName: string, seconds: number) {
    const path = actor.particleModel?.path;
    const model = path ? await loadParticleModel(path).catch(() => null) : null;
    if (!model || !this.actorList.includes(actor)) return;
    const named = attachmentName.toLowerCase();
    const attachment = model.attachments.find((a) => a.name.toLowerCase() === named);
    if (!attachment) return;
    const at = () => {
      const bone = actor.particleBoneFrame(attachment.bone);
      return bone ? bone.clone().multiply(attachment.local) : new THREE.Matrix4();
    };
    this.attachmentParticles.sync(actor, [{ system: visionParticle(system), key: `${system}:${++this.waterShots}`, target: () => ({ actor, cp: at, boxes: () => [] }) }]);
    this.attachmentTimers.set(actor, seconds);
  }
  private readonly attachmentParticles = new ConditionParticles();
  private readonly attachmentTimers = new Map<Actor, number>();
  /**
   * How the local player sees gibs (HitReactions.vision): in Pyrovision every gib is a silly one, on the birthday most are party gibs;
   * either way a burst throws confetti ("bday_confetti" 32 units over the feet), and on the birthday plays its song (C_TFRagdoll::CreateTFGibs).
   */
  setGibVision(pyro: boolean, birthday: boolean) {
    // (and the particles and sounds Pyrovision swaps: see vision.ts; a weapon's effects made for the other look are made again)
    if (pyro !== pyrovision()) {
      setPyrovision(pyro);
      for (const list of this.storedWeaponEffects.values()) for (const effect of list) effect.dispose();
      this.storedWeaponEffects.clear();
      this.onPyrovisionChange?.();
    }
    this.gibVision = { pyro, birthday };
    if (this.reactions) this.reactions.vision = { pyro, birthday };
  }
  private gibVision = { pyro: false, birthday: false };
  /** Pyrovision turned on or off: Play mode makes the held weapon's effects again, as it sees them now. */
  onPyrovisionChange: (() => void) | null = null;
  /** The items that fall off their wearer when he dies (`drop_type` "drop"), by id. */
  droppingItems: ReadonlySet<number> = new Set();
  /** The weapon a character drops from his hand when he dies (its item; null: none), as the tab knows what he holds. */
  droppingWeapon: ((actor: Actor) => number | null) | null = null;
  private readonly waterParticles = new ConditionParticles();
  /**
   * The Halloween spells' bursts (halloweenSpells.ts): a footprint, an Exorcism's ghosts where the dead fell, Halloween Fire's flying bits on
   * the burning. Each on a stand-in put in the scene, its control point where it was when it started (a footprint stays where it was left),
   * or on the character (`follow`). Let go after `seconds`.
   */
  private readonly spellParticles = new ConditionParticles(undefined, undefined, 12);
  /** The particles a character's model's keyvalues start on it: whom they're on, with their wants and whether they're out. */
  private readonly modelParticles = new ConditionParticles(undefined, undefined, 32);
  private readonly modelEffectOwners = new Map<Actor, { token: number; wants: LaneWant[] | null; out: boolean; synced?: boolean }>();
  /**
   * Starts (or puts out) the particles its model's keyvalues ask for on a character, as C_BaseAnimating::DelayedInitModelEffects
   * does for any model: a Zombie Infection zombie's eye flares and body glow (`particles { effect { zombie_eyeflare ... eye_particle_R } }`).
   * They're out while he's down (his ragdoll has none, m_bNoModelParticles) and come back with him.
   */
  async setModelEffects(actor: Actor, on: boolean, wears: string[] = []) {
    const was = this.modelEffectOwners.get(actor), token = (was?.token ?? 0) + 1;
    if (!on) { this.modelParticles.sync(actor, []); this.modelEffectOwners.delete(actor); return; }
    // (what runs goes on running until the new list is known: the same effects keep their lanes)
    this.modelEffectOwners.set(actor, { token, wants: was?.wants ?? null, out: was?.out ?? false, synced: was?.synced });
    // the body's, and what is worn's (a wearable is a C_BaseAnimating too: a Hale's auras)
    const path = actor.particleModel?.path;
    // (`wears`: models with no meshes, never drawn, only bonemerged for their particles: on the body's bones of their bones' names)
    const sources: { path: string; itemId: number | null; worn: boolean; merged?: boolean }[] = [
      ...(path ? [{ path, itemId: null, worn: false }] : []),
      ...actor.particleCosmetics().map((c) => ({ path: c.data.path, itemId: c.itemId, worn: true })),
      ...wears.map((w) => ({ path: w, itemId: null, worn: false, merged: true })),
    ];
    const infos = await Promise.all(sources.map(async (src) => ({ ...src, model: await loadParticleModel(src.path).catch(() => null) })));
    const entry = this.modelEffectOwners.get(actor);
    if (!entry || entry.token !== token) return;
    const wants: LaneWant[] = [];
    const names = actor.boneNames.map((n) => n.toLowerCase());
    for (const { path: from, itemId, worn, merged, model } of infos) {
      if (!model?.effects?.length) continue;
      // (a merged model's bone: the wearer's of its name; its root the first it has, as CBoneMergeCache::GetRootBone)
      const toBody = (bone: number) => names.indexOf((model.boneNames?.[bone] ?? "").toLowerCase());
      const mergedRoot = merged ? (model.boneNames ?? []).map((_, i) => toBody(i)).find((b) => b >= 0) ?? 0 : 0;
      const boneFrame = (bone: number) => (worn ? actor.particleCosmeticBoneFrame(itemId, from, bone) : merged ? (toBody(bone) >= 0 ? actor.particleBoneFrame(toBody(bone)) : null) : actor.particleBoneFrame(bone));
      const bodyModel = merged ? await loadParticleModel(path ?? "").catch(() => null) : null;
      if (entry.token !== token) return;
      const boxes = worn ? cosmeticHitboxes(actor, itemId as number, from, model) : merged ? () => (bodyModel ? nativeHitboxes(actor, bodyModel) : []) : () => nativeHitboxes(actor, model);
      model.effects.forEach((effect, i) => {
        const attachment = effect.attachment ? model.attachments.find((a) => a.name.toLowerCase() === effect.attachment!.toLowerCase()) : null;
        if (effect.attachment && !attachment) return; // (the game warns and starts nothing)
        const frame = new THREE.Matrix4();
        // (at its attachment; follow_rootbone: on its root bone, a wearable's the bone it is merged to)
        const at = () => {
          frame.identity();
          const bone = attachment ? boneFrame(attachment.bone) : effect.root ? (worn ? actor.particleCosmeticRootFrame(itemId, from) : actor.particleBoneFrame(mergedRoot)) : null;
          if (bone) frame.copy(bone);
          if (bone && attachment) frame.multiply(attachment.local);
          return frame.clone();
        };
        let start: THREE.Matrix4 | null = null;
        wants.push({ system: visionParticle(effect.name), id: `${from}:${effect.name}:${i}`, key: `${from}:${i}`, target: () => {
          if (!effect.follow) start ??= at();
          // (and the hitboxes, for what spreads over the body: zombie_body_parent's Position on Model Random)
          return { actor, cp: () => start ? start.clone() : at(), boxes };
        } });
      });
    }
    entry.wants = wants;
    entry.synced = false;
  }
  private stepModelEffects() {
    for (const [actor, entry] of this.modelEffectOwners) {
      if (!entry.wants) continue;
      const out = !!this.reactions?.has(actor);
      if (entry.synced && out === entry.out) continue;
      entry.out = out; entry.synced = true;
      this.modelParticles.sync(actor, out ? [] : entry.wants);
    }
  }
  private readonly spellTimers = new Map<Actor, number>();
  spellBurst(system: string, where: { frame: THREE.Matrix4 } | { follow: Actor }, seconds: number, cp1?: number[]) {
    if ("follow" in where) {
      if (!this.actorList.includes(where.follow)) return;
      const owner = where.follow;
      this.spellParticles.sync(owner, [{ system, id: system, key: `${system}:${++this.waterShots}`, target: () => ({ actor: owner, cp: () => new THREE.Matrix4(), boxes: () => [], ...(cp1 ? { target: () => cp1 } : {}) }) }]);
      this.spellTimers.set(owner, seconds);
      return;
    }
    // (left where it was: a stamp of the system's own helper, which keeps a slot for each of the last ones)
    const frame = where.frame.clone();
    let made = this.spellStamps.get(system);
    if (!made) {
      made = SpellStamps.create(system).then((stamps) => { this.spellStampsMade.push(stamps); return stamps; }, (error) => { console.error("Spell effect unavailable", error); return null; });
      this.spellStamps.set(system, made);
    }
    void made.then((stamps) => {
      if (!stamps) return;
      if (stamps.group.parent !== this.scene) this.scene.add(stamps.group);
      stamps.stamp(frame, cp1);
    });
  }
  private readonly spellStamps = new Map<string, Promise<SpellStamps | null>>();
  private readonly spellStampsMade: SpellStamps[] = [];
  /** The characters burning in Halloween Fire (a flamethrower with the spell set them alight): their burning throws its flying bits. */
  private readonly greenBurning = new Set<Actor>();
  private readonly waterTimers = new Map<Actor, number>();
  private waterShots = 0;
  private reactionSystem(){if(!this.reactions){this.reactions=new HitReactions(this.scene,()=>this.characters(),this.mats);this.reactions.passes=(owner,actor)=>!this.canHurt(owner,actor);this.reactions.setEnabled(this.hitReactionsEnabled);this.reactions.onDown=(a,how)=>this.onCharacterDown(a,how);
    this.reactions.vision={...this.gibVision};
    this.reactions.onGibEffects=(key,effects)=>this.gibEffectsOf(key,effects);
    this.reactions.dropsItem=(id)=>this.droppingItems.has(id);
    this.reactions.dropsWeapon=(a)=>this.droppingWeapon?.(a) ?? null;
    this.reactions.onPartyGib=(a,birthday)=>{
      void this.waterEffect(a,"bday_confetti",{height:32,seconds:5});
      if(birthday){const at=new THREE.Vector3().setFromMatrixPosition(a.particleRootFrame());void startSoundEntry("Game.HappyBirthday",(level)=>soundGain(level,this.camera.position.distanceTo(at)));}
    };
    // (a body falls to the map's floor under it, not the scene's: one standing below it was thrown up out of the ground)
    this.reactions.worldOf=()=>this.projectileWorld();
    this.reactions.groundOf=(a)=>{const feet=new THREE.Vector3().setFromMatrixPosition(a.particleRootFrame());const y=this.groundAt(feet.x,feet.y+44,feet.z);return y===null?null:Math.min(y,feet.y+1);};}return this.reactions;}
  /** A character is killed by a hit reaction: how (a shot, a swing, a blast), for its death sound. */
  onCharacterDown:(actor:Actor,how:"generic"|"melee"|"explosion")=>void=()=>{};
  private weaponEffectList(){return [...this.weaponEffects.values()].flatMap(e=>e.effect?[e.effect]:[]).concat([...this.storedWeaponEffects.values()].flat());}
  private readonly weaponEffects = new Map<Actor, { effect: WeaponEffects | null }>();
  readonly renderer: THREE.WebGLRenderer;
  /**
   * The scene is drawn into this linear half-float target and then presented to the canvas with the sRGB conversion.
   * The engine's framebuffer is sRGB-write, so additive and translucent layers (the Jarate glass, the Festive lights, ...)
   * are blended in linear light; blending the already gamma-encoded canvas values instead adds far too much light.
   */
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  /** The ground shadows in the scene (each is a decal of its own and draws the casters once more); a pool that grows as shadows are added. */
  private groundShadows: GroundShadow[] = [];
  private shadowParams: ShadowParams[] = [{ ...DEFAULT_SHADOW }];
  /** The ground plane (it has a colour, so it is kept out of the passes that draw the casters, the marks and the picks, like the decals of the shadows). */
  private ground!: GroundPlane;
  /** Rain or snow over the scene (World → Weather). */
  private precipitation!: Precipitation;
  private groundState: GroundState = { ...DEFAULT_GROUND };
  private shadowQuads(): THREE.Object3D[] { return [...this.groundShadows.map((s) => s.quad), this.ground.mesh, this.reflection.mesh]; }
  private readonly presentScene = new THREE.Scene();
  private readonly presentCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly scene = new THREE.Scene();
  readonly camera = new ViewportCamera(50, 1, 1, 5000);
  readonly controls: OrbitControls;
  /** Called when the user drags the light in the viewport (Shift + drag). */
  onLightChange: (l: LightState) => void = () => {};
  /** The control rig shown on a character that is being posed. */
  readonly rig: RigOverlay;
  /** The face rig of an HWM head (see faceRig.ts), set by the tab: kept in place every frame while it shows. */
  faceRig: FaceRig | null = null;
  /** The controls of a Blender rig (desktop, personal use): shown instead of `rig` while one is in use. */
  readonly blenderRig: BlenderRigApi;
  /** Called when the character being posed went back to playing an animation (the user picked a sequence). */
  onPoseEnded: () => void = () => {};
  /** A click on a character (or on nothing; `at`: where, in client coordinates). `additive`: Shift was held, the click adds to the selection. */
  onPick: (actor: Actor | null, hit?: PickHit, additive?: boolean, at?: { x: number; y: number }) => void = () => {};
  private boneRotate: { set: GizmoSet; pivot: THREE.Object3D } | null = null;
  private boneRotateSpec: { bone: string; actor: Actor; turn: () => BoneTurn; onTurn: (turn: BoneTurn) => void; onEnd: () => void } | null = null;
  private boneRotateStart: { quaternion: THREE.Quaternion; turn: THREE.Quaternion } | null = null;
  /** After a drag the gizmo stays where it was left until the preview has been rebuilt with the new axes. */
  private boneRotateHold = 0;

  /**
   * A rotation gizmo on a bone of the item being built, turning the bone's own axes (see compiler/boneAxes.ts): the rings turn about the
   * bone's own X, Y and Z, and `onTurn` gets the whole turn (degrees) as it is dragged. `turn` gives the bone's turn when a drag begins.
   * Null takes the gizmo away.
   */
  setBoneGizmo(spec: { bone: string; actor: Actor; turn: () => BoneTurn; onTurn: (turn: BoneTurn) => void; onEnd: () => void } | null) {
    this.boneRotateSpec = spec;
    if (!spec || this.boneRotate) return;
    const pivot = new THREE.Object3D();
    const set = new GizmoSet({ camera: this.camera, dom: this.renderer.domElement, scene: this.scene }, ["rotate"], { pivot, space: { rotate: "local" } });
    set.on("mouseDown", () => {
      const current = this.boneRotateSpec;
      if (!current) return;
      this.boneRotateStart = { quaternion: pivot.quaternion.clone(), turn: new THREE.Quaternion().setFromRotationMatrix(turnMatrix(current.turn())) };
    });
    set.on("dragging-changed", (_role, _control, e) => {
      this.controls.enabled = !e.value;
      if (e.value) return;
      this.boneRotateStart = null;
      this.boneRotateHold = performance.now() + 500;
      this.boneRotateSpec?.onEnd();
    });
    set.on("objectChange", () => {
      const current = this.boneRotateSpec, start = this.boneRotateStart;
      if (!current || !start) return;
      // the ring turned the bone about its own axes: the new turn is the old one followed by what the ring did
      const delta = start.quaternion.clone().invert().multiply(pivot.quaternion);
      const total = start.turn.clone().multiply(delta);
      const e = new THREE.Euler().setFromQuaternion(total, "XYZ");
      const round = (v: number) => Math.round(((v * 180) / Math.PI) * 100) / 100;
      current.onTurn([round(e.x), round(e.y), round(e.z)]);
    });
    this.boneRotate = { set, pivot };
  }

  /** Puts the bone's rotation gizmo on the bone's aimed pose, each frame (and leaves it where it is while it is being dragged). */
  private updateBoneGizmo() {
    const g = this.boneRotate;
    if (!g) return;
    const spec = this.boneRotateSpec;
    // the handle follows the aim (not the fixed goal), so it stays where you left it even when the goal is the anchored limit reference
    const goal = spec?.actor.cosmeticBoneGoal(spec.bone, undefined, true);
    const parent = spec?.actor.helpers;
    if (!spec || !goal || !parent) { g.set.show("rotate", false); return; }
    if (g.pivot.parent !== parent) parent.add(g.pivot);
    if (!g.set.dragging && performance.now() > this.boneRotateHold) {
      goal.decompose(g.pivot.position, g.pivot.quaternion, g.pivot.scale);
      g.pivot.scale.set(1, 1, 1);
    }
    g.pivot.updateMatrix();
    g.set.show("rotate", true, g.pivot);
  }

  private boneHelper: { bone: string; setup: JiggleSetup | null; actor: Actor; group: THREE.Group } | null = null;
  /** Draws the axes, length and constraints of a bone of an item being built on a character (null: nothing). `hideTip` leaves out the rest spring+tip when a draggable aim handle stands in for it. */
  setBoneHelper(spec: { bone: string; setup: JiggleSetup | null; hideTip?: boolean } | null, actor: Actor | null) {
    if (this.boneHelper) { this.boneHelper.group.removeFromParent(); disposeHelper(this.boneHelper.group); this.boneHelper = null; }
    if (!spec || !actor) return;
    const group = buildJiggleHelper(spec.setup, 6, spec.hideTip);
    group.matrixAutoUpdate = false;
    this.boneHelper = { ...spec, actor, group };
  }
  /** Puts the bone helper on the bone's goal pose, each frame. */
  private updateBoneHelper() {
    const h = this.boneHelper;
    if (!h) return;
    const goal = h.actor.cosmeticBoneGoal(h.bone);
    const parent = h.actor.helpers;
    if (!goal || !parent) { h.group.visible = false; return; }
    if (h.group.parent !== parent) parent.add(h.group);
    // while its axes are being turned by the gizmo the drawing follows the gizmo, not the preview that is about to be rebuilt
    const turning = this.boneRotate && this.boneRotateSpec?.bone === h.bone && (this.boneRotate.set.dragging || performance.now() < this.boneRotateHold);
    h.group.matrix.copy(turning ? this.boneRotate!.pivot.matrix : goal);
    h.group.matrixWorldNeedsUpdate = true;
    h.group.visible = true;
  }

  private boneAimHandle: { bone: string; actor: Actor; length: number; onAim: (localDir: THREE.Vector3) => void } | null = null;
  private boneAimMesh: THREE.Mesh | null = null;
  private boneAimDragging = false;
  private readonly _aimBaseW = new THREE.Vector3();
  private readonly _aimTipW = new THREE.Vector3();
  private readonly _aimRestQ = new THREE.Quaternion();
  private _aimRadius = 1;
  private readonly _aimM = new THREE.Matrix4();

  /**
   * A draggable white sphere at a jiggle bone's tip, for posing it by hand. It is placed each frame at the tip of the bone's (clamped) aim,
   * so it cannot be dragged past the bone's limits: it stops at the cone, and there is nothing to snap back on release. `onAim` gets the
   * dragged direction in the bone's rest frame; the owner clamps and stores it. Null takes the handle away.
   */
  setBoneAimHandle(spec: { bone: string; actor: Actor; length: number; onAim: (localDir: THREE.Vector3) => void } | null) {
    this.boneAimHandle = spec;
    if (!spec) this.boneAimDragging = false;
  }

  /** Puts the aim handle on the tip of the bone's aimed pose each frame (and remembers the base and rest frame for the drag). */
  private updateBoneAimHandle() {
    if (!this.boneAimMesh) {
      this.boneAimMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95 }));
      this.boneAimMesh.renderOrder = 1001;
      this.boneAimMesh.visible = false;
      this.scene.add(this.boneAimMesh);
    }
    const h = this.boneAimHandle;
    const aimed = h ? h.actor.cosmeticBoneGoal(h.bone, this._aimM, true) : null;
    const parent = h?.actor.helpers;
    if (!h || !aimed || !parent) { this.boneAimMesh.visible = false; return; }
    parent.updateWorldMatrix(true, false);
    this._aimBaseW.setFromMatrixPosition(aimed).applyMatrix4(parent.matrixWorld);
    this._aimTipW.set(0, 0, h.length).applyMatrix4(aimed).applyMatrix4(parent.matrixWorld);
    this._aimRadius = Math.max(1e-3, this._aimBaseW.distanceTo(this._aimTipW)); // the spring length in world: the sphere the aim rides on
    const scale = h.length > 1e-6 ? this._aimRadius / h.length : 1;
    // the dragged direction is measured against the rest goal (the fixed reference the limits use), not the aim
    const rest = h.actor.cosmeticBoneGoal(h.bone, this._aimM, false);
    if (rest) this._aimRestQ.setFromRotationMatrix(this._aimM.premultiply(parent.matrixWorld));
    this.boneAimMesh.position.copy(this._aimTipW);
    this.boneAimMesh.scale.setScalar(Math.max(0.4, h.length * 0.06) * scale);
    this.boneAimMesh.visible = true;
  }

  /** The drag of the aim handle: a sphere the tip rides on (centre the bone base, radius the spring length), the result handed back in the rest frame. */
  private installBoneAimDrag() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const sphere = new THREE.Sphere();
    const hit = new THREE.Vector3();
    const toNdc = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.boneAimHandle || !this.boneAimMesh?.visible) return;
      toNdc(e); ray.setFromCamera(ndc, this.camera);
      if (ray.intersectObject(this.boneAimMesh, false).length === 0) return;
      e.stopImmediatePropagation(); // keep OrbitControls and picking out of it
      this.boneAimDragging = true;
      el.setPointerCapture(e.pointerId);
    }, true);
    el.addEventListener("pointermove", (e) => {
      const h = this.boneAimHandle;
      if (!this.boneAimDragging || !h) return;
      toNdc(e); ray.setFromCamera(ndc, this.camera);
      sphere.set(this._aimBaseW, this._aimRadius);
      if (!ray.ray.intersectSphere(sphere, hit)) ray.ray.closestPointToPoint(this._aimBaseW, hit).sub(this._aimBaseW).normalize().multiplyScalar(this._aimRadius).add(this._aimBaseW);
      const localDir = hit.sub(this._aimBaseW).normalize().applyQuaternion(this._aimRestQ.clone().invert());
      h.onAim(localDir);
    });
    const end = (e: PointerEvent) => { if (this.boneAimDragging) { this.boneAimDragging = false; try { el.releasePointerCapture(e.pointerId); } catch { /* not captured */ } } };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  // --- paint chart: the inspected item drawn once per paint into an offscreen picture, every cell from the view's own camera -------------

  private chartTarget: THREE.WebGLRenderTarget | null = null;
  private readonly chartResolve = new THREE.Scene();

  /**
   * Something that changes whenever the view's camera does (its place, its turn, its lens and its shape), so the paint chart can be
   * drawn again only when there is something new to show.
   */
  cameraStamp(): string {
    const c = this.camera;
    c.updateMatrixWorld();
    return `${c.matrixWorld.elements.map((n) => n.toFixed(5)).join(",")}|${c.fov}|${c.zoom}|${c.isOrthographicCamera ? c.halfHeight : 0}`;
  }

  /**
   * Draws the paint chart (`opts` laid out at its own size, scaled to `w` × `h`) and returns the picture, top row first. Every cell is
   * the item as the view's camera sees it, re-skinned and re-painted per cell; nothing else of the scene is drawn. A null background
   * is transparent.
   */
  renderPaintChart(actor: Actor, cells: PaintChartCell[], opts: PaintChartOpts, w: number, h: number, itemId?: number): ImageData {
    const r = this.renderer;
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (!this.chartTarget || this.chartTarget.width !== w || this.chartTarget.height !== h) {
      this.chartTarget?.dispose();
      this.chartTarget = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, samples: 4 });
    }
    const target = this.chartTarget;
    const layout = layoutChart(cells.length, opts.cellAspect, { width: opts.width, height: opts.height, gapX: opts.gapX, gapY: opts.gapY, padding: opts.padding, cols: opts.cols, align: opts.align });
    const k = w / opts.width;
    // the item's meshes are read each time so a hat switch is picked up at once; the per-paint materials are cached, so this is cheap
    let meshes = actor.cosmeticMeshes(itemId);
    let originals = meshes.map((m) => m.mesh.material);
    const homeSkin = actor.particleTeam;
    // only the charted item is in the cells: hide every other mesh in the scene (ground, the shadow decal, the floor reflection, the
    // backdrop, the grid, editor overlays, other characters), and with `cosmeticOnly` the parts of the character shown with it too
    const shown = new Set<THREE.Object3D>(opts.cosmeticOnly ? meshes.map((m) => m.mesh) : actor.meshes(true));
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !shown.has(o) && o.visible) hidden.push(o); });
    const was = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const bg = this.scene.background;
    this.scene.background = null;
    const prevTarget = r.getRenderTarget();
    const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    const prevViewport = r.getViewport(new THREE.Vector4()), prevScissor = r.getScissor(new THREE.Vector4()), prevScissorTest = r.getScissorTest();
    const aspect = this.camera.aspect, autoClear = r.autoClear;
    // three.js multiplies viewports and scissors by the pixel ratio; the cells are worked out in real pixels
    const pr = r.getPixelRatio();
    const pixels = new Uint8Array(w * h * 4);
    try {
      r.setRenderTarget(target);
      r.setScissorTest(false);
      r.setClearColor(opts.background ?? 0x000000, opts.background === null ? 0 : 1);
      r.clear();
      // the background is drawn once behind the cells; a cell only clears its depth, so the background shows through it
      r.autoClear = false;
      r.setScissorTest(true);
      this.camera.aspect = layout.cellW / Math.max(1e-3, layout.cellH);
      this.camera.updateProjectionMatrix();
      // the cells of the character's own team first, then the others: the character is drawn in each cell's team (the skin is switched once per team,
      // not per cell). With only the item drawn there is nothing else to switch.
      const teamOf = (c: PaintChartCell) => (opts.cosmeticOnly ? homeSkin : c.team ?? homeSkin);
      const order = cells.map((_, i) => i).sort((a, b) => Number(teamOf(cells[a]) !== homeSkin) - Number(teamOf(cells[b]) !== homeSkin));
      for (const i of order) {
        const rect = layout.rects[i];
        const cell = cells[i];
        if (teamOf(cell) !== actor.particleTeam) {
          // (the character's meshes are made again in the other skin: the item's are looked up anew)
          actor.setSkin(teamOf(cell));
          meshes = actor.cosmeticMeshes(itemId);
          originals = meshes.map((m) => m.mesh.material);
        }
        for (const m of meshes) m.mesh.material = this.mats.material(m.skins[cell.skin] ?? m.data, undefined, cell.paint);
        const x = Math.round(rect.x * k), cw = Math.round(rect.w * k), ch = Math.round(rect.h * k);
        const y = Math.round(h - (rect.y + rect.h) * k); // GL's origin is bottom-left; the layout counts from the top
        r.setViewport(x / pr, y / pr, cw / pr, ch / pr);
        r.setScissor(x / pr, y / pr, cw / pr, ch / pr);
        r.clearDepth();
        r.render(this.scene, this.camera);
      }
      // three.js resolves the antialiased picture after each render, but only inside the scissor: an empty render over the whole
      // picture resolves the background between the cells too
      r.setScissorTest(false);
      r.setViewport(0, 0, w / pr, h / pr);
      r.render(this.chartResolve, this.camera);
      r.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    } finally {
      if (actor.particleTeam !== homeSkin) actor.setSkin(homeSkin); // the character's own skin again (made anew with the item's own materials)
      else meshes.forEach((m, i) => (m.mesh.material = originals[i])); // put the item's own materials back
      r.autoClear = autoClear;
      r.setRenderTarget(prevTarget);
      r.setViewport(prevViewport);
      r.setScissor(prevScissor);
      r.setScissorTest(prevScissorTest);
      r.setClearColor(prevClear, prevAlpha);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.scene.background = bg;
      was.forEach((v, i) => (hidden[i].visible = v));
    }
    // WebGL rows run bottom to top
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) out.set(pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    if (opts.fade && opts.fade > 0) fadeCells(out, w, layout.rects.slice(0, cells.length).map((r) => ({ x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k })), opts.fade, opts.background);
    return new ImageData(out, w, h);
  }

  /** Lets go of the paint chart's offscreen picture (when the chart is closed). */
  releasePaintChart() {
    this.chartTarget?.dispose();
    this.chartTarget = null;
  }

  private lightIndicatorsOn = true;
  /** Whether the lights show in the view (a bulb for each light with a position, the direction marker of a simple light); they can be clicked then. */
  get lightIndicators() { return this.lightIndicatorsOn; }
  set lightIndicators(on: boolean) {
    this.lightIndicatorsOn = on;
    this.updateLight();
    this.lightGizmos?.sync();
  }
  /** A click on a camera or on a light's marker in the view: the thing the gizmo should edit from now on. */
  onPickTarget: (target: { kind: "camera" | "light"; id: string }, additive?: boolean) => void = () => {};

  /** Uniform objects shared by every material so one update relights the whole scene. */
  private readonly shared: SharedUniforms = {
    uStudioRimCount: { value: 0 },
    uStudioRimColor: { value: Array.from({ length: MAX_RIM_LIGHTS }, () => new THREE.Vector3(1, 1, 1)) },
    uStudioRimStrength: { value: new Array(MAX_RIM_LIGHTS).fill(0) },
    uStudioRimPower: { value: new Array(MAX_RIM_LIGHTS).fill(8.9) },
    uStudioRimDirection: { value: Array.from({ length: MAX_RIM_LIGHTS }, () => new THREE.Vector2(1, 0)) },
    uStudioRimSoftness: { value: new Array(MAX_RIM_LIGHTS).fill(DEFAULT_RIM_LIGHT.softness) },
    uStudioRimAllAround: { value: new Array(MAX_RIM_LIGHTS).fill(0) },
    uStudioRimPainted: { value: new Array(MAX_RIM_LIGHTS).fill(0) },
    uStudioRimLine: { value: Array.from({ length: MAX_RIM_LIGHTS }, () => new THREE.Vector2(DEFAULT_RIM_LIGHT.cutoff, DEFAULT_RIM_LIGHT.edgeSoftness)) },
    uLightDir: { value: new THREE.Vector3(0, 0, 1) },
    uLightColor: { value: new THREE.Vector3(1, 1, 1) },
    uAmbient: { value: Array.from({ length: 6 }, () => new THREE.Vector3(0.3, 0.3, 0.3)) },
    // Luminance of the ambient cube; the eye shader uses it for view-dependent iris light.
    uAverageAmbient: { value: 0.3 },
    uPointPos: { value: new THREE.Vector3() },
    uPointColor: { value: new THREE.Vector3(0, 0, 0) },
    uPointRange: { value: 100 },
    uPointFalloff: { value: 1.5 },
    // 0 shaded, 1 diffuse colour only, 2 grayscale (see the fragment shaders)
    uViewMode: { value: 0 },
    // the compiler's vis dev look (visDev.ts)
    ...visDevUniforms(),
    // the cubemap that the materials which reflect "the cubemap of the level" (env_cubemap) show instead of their own, when one is picked
    tWorldCube: { value: null as THREE.CubeTexture | null },
    uWorldCube: { value: 0 },
  };
  /** Textures and Source materials, shared by every character. */
  readonly mats: SourceMaterials;
  private readonly lightingRenderer: LightingRenderer;
  private readonly geometry = new GeometryCache();
  private readonly context: ActorContext;

  private readonly actorList: Actor[] = [];
  /** The character the UI edits (and whose animation the scrubber shows). */
  private selectedActor: Actor | null = null;
  /** Slot (position in the row) of each character. */
  private readonly slots = new Map<Actor, number>();
  /** Characters the user placed by hand: the row spacing no longer moves them. */
  private readonly placed = new Set<Actor>();
  /** Moves / turns a character in the view while its gizmo is on. */
  private entityGizmos!: GizmoSet;
  private entityMove!: TransformControls;
  private entityRotate!: TransformControls;
  private entityScale!: TransformControls;
  private entityView!: TransformControls;
  private entityViewMove!: TransformControls;
  private entityParts = { move: true, rotate: false, scale: false, view: false };
  private entityPointer = { x: 0, y: 0, inside: false };
  private readonly entityHistory = new WeakMap<Actor, PlacementHistory>();
  private entityEdit: { actor: Actor; before: PlacementSnapshot; peers: { actor: Actor; before: PlacementSnapshot }[]; lights: Record<string, unknown>[]; cameras: Record<string, unknown>[] } | null = null;
  /** What a group edit (a drag of several characters, lights and cameras at once) changed, by the id that its history entries carry. */
  private readonly groupEdits = new Map<number, { actors: Actor[]; lights: { before: Record<string, unknown>[]; after: Record<string, unknown>[] }; cameras: { before: Record<string, unknown>[]; after: Record<string, unknown>[] } }>();
  private groupEditId = 0;
  private entityModal: { mode: "translate" | "rotate" | "scale"; axis: "x" | "y" | "z" | null; pointer: { x: number; y: number }; position: THREE.Vector3; yaw: number; scale: THREE.Vector3; plane: THREE.Plane; hit: THREE.Vector3; screen: THREE.Vector2; angle: number; placed: boolean; grouped: boolean } | null = null;
  private readonly entityPivot = new THREE.Object3D();
  /**
   * The character gizmo's drag in progress (which of its gizmos), and while Shift is held during it, where on the ground the character was
   * grabbed (its offset from the point of the ground under the pointer): see snapDragToGround.
   */
  private entityDrag: { role: string; control: TransformControls; grab: THREE.Vector3 | null } | null = null;
  private shiftHeld = false;
  /** Called when the keys that work now with a character's transform tools change (the list for the view's top bar). */
  onTransformHints: (hints: TransformHint[]) => void = () => {};
  private hintsShown = "";
  /**
   * The mouse move (Shift + W) on the ground: Shift let go after it began, then held again (`ready`); where it was grabbed, as for the gizmo.
   */
  private modalGround: { ready: boolean; grab: THREE.Vector3 | null } = { ready: false, grab: null };
  private gizmoActor: Actor | null = null;
  /** Other selected characters that move with the one the gizmo is on (they keep their own turn and scale). */
  private gizmoFollowers: Actor[] = [];
  /** While a gizmo drags several characters: where the gizmo and each of them were when the drag began. */
  private groupDrag: {
    p0: THREE.Vector3;
    q0: THREE.Quaternion;
    s0: THREE.Vector3;
    members: { actor: Actor; offset: THREE.Vector3; q: THREE.Quaternion; scale: THREE.Vector3; placed: boolean }[];
    lights: { id: string; position: THREE.Vector3 | null; direction: THREE.Vector3 }[];
    cameras: { id: string; position: THREE.Vector3; q: THREE.Quaternion }[];
  } | null = null;
  /** The lights and cameras (ids) that are selected with the characters the gizmo is on, and move with them. */
  private groupLights: string[] = [];
  private groupCameras: string[] = [];
  private spacing = DEFAULT_SPACING;
  private nextId = 1;
  /** Called each frame the selected character's pose changed (for the UI scrubber). */
  onFrame: (frame: number, frames: number) => void = () => {};
  /** Called after every frame is drawn (the navigation gizmo follows the camera with it). */
  onPostRender: () => void = () => {};
  private selectionTouched = true;

  private jiggleEnabled = true;
  private raf = 0;
  private light: LightState = { azimuth: 0, elevation: 0, intensity: 1, color: "#ffffff", ambient: 0.3, ambientColor: "#ffffff", followCamera: true };
  private readonly gizmo = new THREE.Group();
  private readonly pointGizmo = new THREE.Group();
  private pointLight: PointLightState = { ...DEFAULT_POINT_LIGHT };
  private pointMarker = false;
  /** Moves the point light in 3D while its marker is shown. */
  private pointMove!: TransformControls;
  private readonly pointPivot = new THREE.Object3D();
  readonly lightGizmos: LightGizmos;
  /** Called when the user drags the point light in the viewport (Ctrl + drag). */
  onPointLightChange: (l: PointLightState) => void = () => {};
  /** Centre and radius of the whole group of characters. */
  private center = new THREE.Vector3();
  private radius = 40;
  private wireOverlay = false;
  /** The fog over the final picture; the same uniform objects serve the live view and screenshots. */
  /** Which pixels belong to a character the fog leaves alone (red), as seen from the camera; only drawn when some character is exempt. */
  private readonly fogMaskTarget = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.NoColorSpace, samples: 4 });
  private fogFreeMaterial: THREE.ShaderMaterial | null = null;
  private fogHeldMaterial: THREE.ShaderMaterial | null = null;
  private readonly lookUniforms = createLookUniforms();
  private readonly fogUniforms = {
    tFogMask: { value: this.fogMaskTarget.texture },
    uFogMaskOn: { value: 0 },
    uFogBase: { value: 0 },
    uFogHeight: { value: 80 },
    uFogCount: { value: 0 },
    uFogColor: { value: Array.from({ length: MAX_FOGS }, () => new THREE.Color()) },
    uFogDensity: { value: Array.from({ length: MAX_FOGS }, () => new THREE.Vector2()) },
    uFogShape: { value: Array.from({ length: MAX_FOGS }, () => new THREE.Vector2()) },
    uFogView: { value: new Array<number>(MAX_FOGS).fill(0) },
    uFogStyle: { value: new Array<number>(MAX_FOGS).fill(0) },
    uFogMistA: { value: Array.from({ length: MAX_FOGS }, () => new THREE.Vector4()) },
    uFogMistB: { value: Array.from({ length: MAX_FOGS }, () => new THREE.Vector4()) },
    uFogTime: { value: 0 },
    uFogSun: { value: new THREE.Vector3(0, 1, 0) },
    uFogSunColor: { value: new THREE.Vector3(1, 1, 1) },
    // the same object as the look's frame: the effects and the fogs of the view both belong to a camera's picture
    uFogFrame: this.lookUniforms.uLookFrame,
  };
  /** Some fog is on (what the passes that need the depth and the fog mask ask). */
  private fogOn = false;
  /** Ambient occlusion over the finished picture (post effect), measured from the depth of the scene. */
  private ao: AoState = { ...DEFAULT_AO };
  /** The last picture's compositing material, kept until the next is taken (see capture). */
  private lastCaptureMaterial: THREE.ShaderMaterial | null = null;
  private aoPass: AoPass | null = null;
  private readonly aoUniforms = { tAo: { value: null as THREE.Texture | null }, uAoOn: { value: 0 }, uAoStrength: { value: 0.8 }, uAoPower: { value: 1.5 }, uAoTint: { value: new THREE.Vector3() }, uAoBleed: { value: 0 } };
  /** The look effects (vignette, chromatic aberration, grain, colour grading, bloom) over the finished picture. */
  private look: LookStates = {};
  private readonly lookRes = new THREE.Vector2(1, 1);
  private bloomPass: BloomPass | null = null;
  private dofPass: DofPass | null = null;
  private readonly reflection: FloorReflection;
  private motionAcc: MotionAccumulator | null = null;
  /** The picture of the moments of motion blur of this frame (null: there is no motion blur in the view). */
  private motionTexture: THREE.Texture | null = null;
  /** Height of a character in world units (the fog and the occlusion measure in it). */
  private charHeight = 80;
  // Lines are not moved by polygon offset, so a line lying on a surface flickered against it. This material pulls its lines a hair towards
  // the camera in clip space instead (and skins like the meshes do).
  private readonly wireMaterial = new THREE.ShaderMaterial({
    wireframe: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float hideW;
varying float vHideW;
#include <skinning_pars_vertex>
void main() {
  vHideW = hideW;
  #include <skinbase_vertex>
  vec3 transformed = vec3(position);
  #include <skinning_vertex>
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(transformed, 1.0);
  gl_Position.z -= 8e-6 * gl_Position.w;
}`,
    uniforms: { uColor: { value: new THREE.Vector3(0.25, 0.27, 0.32) }, uOpacity: { value: 0.5 } },
    fragmentShader: "uniform vec3 uColor; uniform float uOpacity; varying float vHideW; void main() { if (vHideW > 0.5) discard; gl_FragColor = vec4(uColor, uOpacity); }",
  });
  private readonly floorGrid: FloorGrid;
  private readonly facingMarker: THREE.Group;
  /** Re-frame the camera on the first animated pose after the first model loads. */
  private frameAfterClip = false;
  /** Once the camera has been placed it stays put across class switches; only the Full body / Focus buttons move it. */
  private cameraPlaced = false;
  /** Horizontal field of view in degrees (hlmv specifies it horizontally). */
  private fovX = DEFAULT_FOV_X;
  private lastTime = performance.now();
  private readonly fpsCounter = document.createElement("div");
  private readonly cacheCounter = document.createElement("span");
  private readonly fpsLabel = document.createElement("span");
  private readonly tmpBox = new THREE.Box3();

  constructor(private container: HTMLElement, private readonly cachedAssets: () => Iterable<unknown> = () => []) {
    bodyMaskPass(this.wireMaterial);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.lightingRenderer = new LightingRenderer(this.shared);
    // the item's normals for the vis dev cavity, drawn before each render of the scene
    new VisDevNormalsPass(this.renderer, this.scene, this.shared);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(this.renderer.domElement);
    this.fpsCounter.className = "fpsCounter";
    this.fpsLabel.textContent = "— FPS";
    this.cacheCounter.className = "cacheCounter";
    this.cacheCounter.textContent = "Viewer cache (RAM) ~0 MiB";
    this.cacheCounter.title = "Estimated viewer asset caches: retained model/material/particle data + GPU textures/static geometry. Shared RAM buffers counted once. Excludes native Rust caches, particle helper memory, live animations, render targets and allocator overhead. Updates every 2 seconds.";
    this.fpsCounter.append(this.fpsLabel, this.cacheCounter);
    document.getElementById("viewerStats")?.appendChild(this.fpsCounter);
    this.mats = new SourceMaterials(this.renderer.capabilities.getMaxAnisotropy(), this.shared);
    this.context = { scene: this.scene, mats: this.mats, geometry: this.geometry, jiggle: () => this.jiggleEnabled };
    // its depth texture (read by the fog and the occlusion) is only attached while one of them is on: resolving a multisampled depth every frame is not free
    this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.presentMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.sceneTarget.texture },
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uCamForward: { value: new THREE.Vector3(0, 0, -1) },
        uBackDist: { value: 100 },
        ...this.aoUniforms,
        tMask: { value: this.flashTarget.texture },
        tSel: { value: this.selectTarget.texture },
        uSelOutline: { value: 0 },
        uOutline: { value: 0 },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uOutlineColor: { value: new THREE.Color(FLASH_COLOR) },
        ...this.fogUniforms,
        ...this.lookUniforms,
        uLookRes: { value: this.lookRes },
        tBloom: { value: null },
        ...overlayUniforms,
        ...pyroUniforms,
        tCC: { value: null },
        uCCCount: { value: 1 },
        uCCIndex: { value: new THREE.Vector2(0, 0) },
        uCCWeight: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      // While a character is flashing, a ring around its silhouette (taken from the mask target) is mixed over the picture.
      fragmentShader: `uniform sampler2D tScene;
uniform sampler2D tMask;
uniform sampler2D tSel;
uniform float uSelOutline;
uniform float uOutline;
uniform vec2 uTexel;
uniform vec3 uOutlineColor;
uniform sampler2D tAo;
uniform float uAoOn;
uniform float uAoStrength;
uniform float uAoPower;
uniform vec3 uAoTint;
uniform float uAoBleed;
${AO_APPLY_GLSL}
${FOG_GLSL}
${LOOK_GLSL}
${OVERLAY_GLSL}
${PYRO_GLSL}
// (the final pass may read at most 16 textures on some GPUs, Direct3D's: the lookups are stacked in one, uCCCount of them)
uniform highp sampler3D tCC;
uniform float uCCCount;
uniform vec2 uCCIndex;
uniform vec2 uCCWeight;
// the map's colour correction (its color_correction entities' lookups, 32 steps a side, read on the picture as the screen shows it)
vec3 ccSrgb(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 ccLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 colorCorrect(vec3 c) {
  if (uCCWeight.x + uCCWeight.y <= 0.0) return c;
  vec3 g = ccSrgb(c);
  vec3 at = g * (31.0 / 32.0) + 0.5 / 32.0;
  vec3 o = g * (1.0 - uCCWeight.x - uCCWeight.y);
  if (uCCWeight.x > 0.0) o += texture(tCC, vec3(at.xy, (uCCIndex.x + at.z) / uCCCount)).rgb * uCCWeight.x;
  if (uCCWeight.y > 0.0) o += texture(tCC, vec3(at.xy, (uCCIndex.y + at.z) / uCCCount)).rgb * uCCWeight.y;
  return ccLinear(o);
}
varying vec2 vUv;
void main() {
  vec2 su = lookDistort(vUv);
  vec2 pu = pyroUv(vUv);
  vec3 c = lookScene(tScene, scopeUv(overlayUv(pu))).rgb;
  c = pyroDof(tScene, tDepth, pu, c);
  c = aoApply(c, su);
  vec3 fogOver;
  float fogA = fogLayers(su, fogOver) * (1.0 - fogFree(su));
  c = c * (1.0 - fogA) + fogOver * (1.0 - fogFree(su));
  c = colorCorrect(c);
  c = lookColor(c, vUv, 1.0);
  if (uOutline > 0.0) {
    float m = texture2D(tMask, su).a;
    float n = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      n = max(n, texture2D(tMask, su + vec2(cos(a), sin(a)) * uTexel * 2.5).a);
    }
    float edge = n * (1.0 - m);
    c = mix(c, uOutlineColor, clamp(edge * uOutline, 0.0, 1.0));
    c += uOutlineColor * m * uOutline * 0.1;
  }
  if (uSelOutline > 0.0) {
    float m = texture2D(tSel, su).a;
    float n = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      n = max(n, texture2D(tSel, su + vec2(cos(a), sin(a)) * uTexel * 2.0).a);
    }
    c = mix(c, uOutlineColor, clamp(n * (1.0 - m) * uSelOutline, 0.0, 1.0));
  }
  c = overlayColor(c, vUv);
  c = scopeColor(c, vUv);
  c = meterColor(c, vUv);
  c = crosshairColor(c, vUv);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += lookDither(vUv);
}`,
      depthTest: false,
      depthWrite: false,
    });
    const present = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.presentMaterial);
    present.frustumCulled = false;
    this.presentScene.add(present);
    // (Pyrovision's painted frame: over the picture, in a pass of its own)
    this.presentScene.add(pyroFrameMesh());
    this.scene.background = new THREE.Color(HLMV_BACKGROUND);
    this.buildGizmo();
    this.buildPointGizmo();
    this.buildEntityGizmo();
    this.floorGrid = new FloorGrid(this.scene);
    this.ground = new GroundPlane(this.scene);
    this.precipitation = new Precipitation(this.scene);
    this.reflection = new FloorReflection(this.scene);
    this.floorGrid.visible = false;
    this.facingMarker = this.buildFacingMarker();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // a drag turns the view at once; the inertia that carries it on after the mouse is let go is a setting (Spin with inertia)
    this.controls.enableDamping = false;
    // grabbing the view yourself ends a running snap to an axis
    this.controls.addEventListener("start", () => this.viewAnim++);
    this.rig = new RigOverlay(this.camera, this.renderer.domElement, this.controls, this.scene);
    this.blenderRig = new BlenderRigOverlay(this.camera, this.renderer.domElement, this.controls, this.scene);
    this.cameras = new CameraRig(this.scene, this.camera, this.controls, container, this.renderer.domElement);
    this.cameras.holdOrbit = () => this.gizmoHot;
    this.cameras.onEnter = () => { this.viewAnim++; this.setActorGizmo(null); this.rig.setActor(null); this.blenderRig.setActor(null); };
    this.lightGizmos = new LightGizmos(this.scene, this.camera, this.controls, this.renderer.domElement,
      () => this.light.rig?.lights.find(l => l.id === this.light.rig?.selected) ?? null,
      () => !!this.light.rig?.marker && !this.cameras.editing && !this.rig.active && !this.blenderRig.active && !this.gizmoActor && !this.selectedActor?.isLive,
      () => { this.updateLight(); this.updatePointLight(); this.onLightChange(this.getLight()); },
      () => this.light.rig?.lights ?? [],
      () => this.lightIndicatorsOn && !this.rig.active && !this.blenderRig.active && !this.selectedActor?.isLive);
    // a directional light reaches the whole scene, so its gizmo is in the middle of it (not at whichever character is selected)
    this.lightGizmos.anchor = () => this.center;
    this.lightGizmos.reach = () => this.radius * 1.4;
    this.installLightDrag();
    this.installPicking();
    this.installBoneAimDrag();

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    let fpsStart = performance.now(), fpsFrames = 0, cacheUpdated = 0;
    const frame = (now: number, dt: number) => {
      this.cameras.update();
      this.lightGizmos.poll();
      this.updateBoneGizmo();
      this.updateBoneHelper();
      this.updateBoneAimHandle();
      let moved = false;
      this.propSim?.step(dt);
      for (const a of this.actorList) {
        const stepped = a.step(dt);
        if (stepped && a === this.selectedActor) this.reportFrame();
        if (stepped || a.changed) {
          a.changed = false;
          moved = true;
        }
      }
      if (!moved && this.reactions?.animating) moved = true;
      // (the particles stop with the scene: while every character's animation is paused they hold where they are, as a frame does)
      const pdt = this.particlesPausedNow() ? 0 : dt;
      for (const entry of [...this.unusualEffects.values(), ...this.heldUnusualEffects.values()]) entry.effect?.step(pdt, this.camera);
      this.placeEffectGizmo();
      this.placeProbe();
      if (this.world?.visible) this.mapParticles?.step(pdt, this.camera);
      if (!this.placedEffects.group.parent) this.scene.add(this.placedEffects.group);
      this.placedEffects.step(pdt, this.camera);
      this.placePlacedGizmo();
      if (this.doorDecals.length) this.moveDoorDecals();
      this.conditionParticles.step(this.conditionsPaused && this.conditionTimers.size ? 0 : pdt, this.camera);
      this.tauntParticles.step(pdt, this.camera);
      this.probeParticles.step(pdt, this.camera);
      this.stepGibEffects();
      this.gibParticles.step(pdt, this.camera);
      this.waterParticles.step(pdt, this.camera);
      this.spellParticles.step(pdt, this.camera);
      this.attachmentParticles.step(pdt, this.camera);
      this.propParticles.step(pdt, this.camera);
      for (const [owner, left] of [...this.attachmentTimers]) {
        if (left - pdt > 0) { this.attachmentTimers.set(owner, left - pdt); continue; }
        this.attachmentTimers.delete(owner);
        this.attachmentParticles.sync(owner, []);
      }
      this.stepModelEffects();
      this.modelParticles.step(pdt, this.camera);
      for (const stamps of this.spellStampsMade) stamps.step(pdt, this.camera);
      for (const [owner, left] of [...this.spellTimers]) {
        if (left - pdt > 0) { this.spellTimers.set(owner, left - pdt); continue; }
        this.spellTimers.delete(owner);
        this.spellParticles.sync(owner, []);
      }
      if (!this.impactDebris.group.parent) this.scene.add(this.impactDebris.group);
      this.impactDebris.step(pdt, this.camera);
      for (const [actor, left] of [...this.waterTimers]) {
        if (left - pdt > 0) { this.waterTimers.set(actor, left - pdt); continue; }
        this.waterTimers.delete(actor);
        this.waterParticles.sync(actor, []);
      }
      for (const screens of this.dispenserScreens.values()) screens.step(dt);
      if (this.conditionTimers.size && !this.conditionsPaused) this.stepConditions(dt);
      this.reactions?.step(dt,this.camera);
      if (this.selectionTouched) {
        this.selectionTouched = false;
        this.reportFrame();
      }
      if (this.rig.actor && !this.rig.actor.isPosing) {
        this.rig.forget(this.rig.actor);
        this.rig.setActor(null);
        this.onPoseEnded();
      }
      if (this.blenderRig.actor && !this.blenderRig.actor.isPosing) this.blenderRig.setActor(null);
      if (this.rig.active) this.rig.update();
      if (this.blenderRig.active) this.blenderRig.update();
      if (this.faceRig?.active) this.faceRig.update();
      this.mats.updateDynamic(now / 1000);
      this.followActor();
      if (this.fly) this.stepFly(dt);
      else if (!this.cameras.active) this.controls.update();
      this.fitNearPlane();
      this.updateViewmodel(dt);
      // (the weapons' effects after the camera and the viewmodel have moved: a muzzle flash is drawn on the muzzle as it is this frame, not
      // the last, which while walking left it behind)
      for (const effect of this.weaponEffectList()) effect.step(dt,this.camera);
      this.aimEyesAt(this.camera);
      this.updateLight();
      this.updatePointLight();
      // (a video waits for every shader: its frames have everything in them)
      if (!this.offline) this.holdUncompiled();
      const floor = this.actorList.reduce((y, a) => Math.min(y, a.floorY), Infinity);
      const floorY = Number.isFinite(floor) ? floor : 0;
      // a map has its own floor: no grid, ground plane or floor reflection then, and the camera sees across it
      const world = !!this.world?.visible;
      if (world && this.camera.far < this.worldFar) {
        this.camera.far = this.worldFar;
        this.camera.updateProjectionMatrix();
      }
      if (world && this.floorGrid.visible) {
        this.gridHiddenForWorld = true;
        this.floorGrid.visible = false;
      } else if (!world && this.gridHiddenForWorld) {
        this.gridHiddenForWorld = false;
        this.floorGrid.visible = true;
      }
      if (this.floorGrid.visible) this.floorGrid.update(this.center.x, this.center.z, floorY, this.radius);
      this.facingMarker.position.y = floorY + 0.14;
      this.ground.update(world ? { ...this.groundState, enabled: false } : this.groundState, this.center.x, this.center.z, floorY, Math.max(1, this.actorList.reduce((h, a) => Math.max(h, a.bindHeight), 0)));
      // (the rain lands on the map's roofs and floors, where one is shown)
      const rainGround = this.world?.visible && this.worldRaycast ? this.rainGround : null;
      if (this.precipitation.ground !== rainGround) { this.precipitation.ground = rainGround; this.precipitation.resetGround(); }
      this.precipitation.update(this.camera, dt, floorY);
      // (seen from his eyes, the player's own body casts its shadow, not the viewmodel's arms: see shadowPass)
      this.shadowView(() => this.updateShadows(floorY, moved));
      if (world) {
        // the map's floors take the characters' shadow themselves (the decal would lie flat at the characters' feet, through the map)
        const shadow = this.groundShadows.find((s) => s.cast);
        for (const s of this.groundShadows) s.quad.visible = false;
        this.onWorldFrame(this.camera, !!shadow?.cast);
      }
      this.applyActorWorldLights();
      if (!world) this.updateReflection(floorY);
      else this.reflection.mesh.visible = false;
      this.shadowView(() => this.renderLightShadows(moved));
      this.collectParticleDepthUsers();
      this.ensureSceneDepth((this.pyroland && this.pyroDof) || this.fogOn || this.ao.enabled || this.look.dof?.enabled === true || this.particleDepthSeen);
      this.sortEditorAfterFloor();
      this.renderer.setRenderTarget(this.sceneTarget);
      this.motionTexture = this.renderLiveScene();
      this.renderer.setRenderTarget(this.sceneTarget);
      if (this.wireOverlay) this.renderWireOverlay();
      this.renderer.setRenderTarget(null);
      this.updateFlash(now);
      this.updateSelectionOutline();
      this.updateFogMask();
      this.updateFogWorld(floorY, now / 1000);
      this.updateAo();
      this.onPostRender();
      // (animated grain: a new grain every so often, by the clock the scene runs on, a video's too)
      this.lookUniforms.uGrainSeed.value = grainSeed(this.look.grain, now);
      this.updateLook();
      this.renderer.render(this.presentScene, this.presentCamera);
      this.restoreHeld();
    };
    this.stepFrame = frame;
    const tick = () => {
      this.raf = requestAnimationFrame(tick);
      this.followGizmoActor();
      const now = performance.now();
      const dt = Math.min((now - this.lastTime) / 1000, 0.1);
      this.lastTime = now;
      // (a video is being rendered: it steps the scene itself, by the time between its frames)
      if (this.offline) { fpsStart = now; fpsFrames = 0; return; }
      // (a frame that throws would leave the view black with no word of why: the error is shown on the view, and the next frame tries again)
      try {
        frame(now, dt);
        if (this.frameError) this.showFrameError(null);
      } catch (err) {
        try { this.renderer.setRenderTarget(null); } catch { /* the context itself may be gone */ }
        this.showFrameError(err);
      }
      const frameEnd = performance.now();
      if (document.hidden) {
        fpsStart = frameEnd;
        fpsFrames = 0;
        this.fpsLabel.textContent = "— FPS";
      } else {
        fpsFrames++;
        if (frameEnd - fpsStart >= 500) {
          this.fpsLabel.textContent = `${Math.round(fpsFrames * 1000 / (frameEnd - fpsStart))} FPS`;
          if (frameEnd - cacheUpdated >= 2000) {
            const textures = [...this.mats.textures.values(), ...particleCacheTextures(), ...bodyMaskTextures()];
            const bytes = cachedDataBytes([...this.cachedAssets(), ...particleCacheData(), ...textures.flatMap(textureImages)])
              + cachedGpuBytes(textures, this.geometry.cachedGeometries());
            this.cacheCounter.textContent = `Viewer cache (RAM) ~${(bytes / 1048576).toFixed(1)} MiB`;
            cacheUpdated = frameEnd;
          }
          fpsStart = frameEnd;
          fpsFrames = 0;
        }
      }
    };
    // (the graphics context lost, to the driver or to GPU memory: three.js asks for it back; the view says so meanwhile)
    this.renderer.domElement.addEventListener("webglcontextlost", () => this.showFrameError("The graphics context was lost (the GPU driver reset, or ran out of memory). Waiting for it to come back…", true));
    this.renderer.domElement.addEventListener("webglcontextrestored", () => this.showFrameError(null));
    tick();
  }

  /** The error the last frame threw (shown on the view), or null. */
  private frameError: { key: string; el: HTMLDivElement } | null = null;
  private showFrameError(err: unknown, plain = false) {
    if (err === null) {
      this.frameError?.el.remove();
      this.frameError = null;
      return;
    }
    const text = plain ? String(err) : err instanceof Error ? `${err.message}\n${err.stack ?? ""}` : String(err);
    if (this.frameError?.key === text) return;
    if (!plain) console.error("The 3D view's frame failed:", err);
    this.frameError?.el.remove();
    const el = document.createElement("div");
    el.className = "viewFrameError";
    const head = document.createElement("div");
    head.textContent = plain ? text : "The 3D view stopped drawing because of an error. Reloading the page brings it back; the details below say what broke:";
    el.append(head);
    if (!plain) {
      const pre = document.createElement("pre");
      pre.textContent = text;
      const copy = document.createElement("button");
      copy.textContent = "Copy details";
      copy.onclick = () => { void navigator.clipboard?.writeText(text); copy.textContent = "Copied"; };
      el.append(pre, copy);
    }
    this.renderer.domElement.parentElement?.append(el);
    this.frameError = { key: text, el };
  }

  // --- characters ---------------------------------------------------------------------------------------------

  /** True while a video is rendered: the live loop stands still and {@link stepFrame} moves the scene by the time between two frames. */
  offline = false;
  /** Moves the whole scene on by `dt` seconds (`now` is the clock in ms that the animated materials read) and draws the view. */
  stepFrame: (now: number, dt: number) => void = () => {};

  /** The size of a picture of the view at full size: the active camera's picture, or the view itself. */
  captureBaseSize(): { w: number; h: number } {
    const shot = this.cameras.captureCamera();
    if (shot) return { w: shot.size.w, h: shot.size.h };
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return { w: buf.x, h: buf.y };
  }

  /** The point a turntable turns around: the target of the free view, or the middle of the selected character when a camera of the scene is in use. */
  turntableCenter(): THREE.Vector3 {
    if (!this.cameras.activeCamera) return this.controls.target.clone();
    const a = this.selectedActor;
    if (a?.hasModel) return a.computeBounds(new THREE.Box3()).getCenter(new THREE.Vector3());
    const box = new THREE.Box3();
    for (const actor of this.actorList) if (actor.hasModel) box.union(actor.computeBounds(this.tmpBox));
    return box.isEmpty() ? this.center.clone() : box.getCenter(new THREE.Vector3());
  }

  private readonly depthUsers: { group: THREE.Object3D; needsSceneDepth: boolean; needsSceneColor: boolean; setSceneDepth(texture: THREE.Texture | null, camera: THREE.Camera, width: number, height: number, color?: THREE.Texture | null): void }[] = [];
  /** What the particles of this frame need of the scene behind them: its depth (soft particles), its colours too (a Refract material). */
  private particleNeeds = { depth: false, color: false };
  /** Particles have wanted the scene's depth: the scene's target keeps its depth texture (not built again each time an effect comes and goes). */
  private particleDepthSeen = false;
  private collectParticleDepthUsers() {
    const effects = this.depthUsers;
    effects.length = 0;
    for (const entry of [...this.unusualEffects.values(), ...this.heldUnusualEffects.values()]) if (entry.effect) effects.push(entry.effect);
    for (const lane of this.conditionParticles.all) effects.push(lane);
    for (const lane of this.tauntParticles.all) effects.push(lane);
    for (const lane of this.probeParticles.all) effects.push(lane);
    for (const lane of this.gibParticles.all) effects.push(lane);
    for (const lane of this.waterParticles.all) effects.push(lane);
    for (const lane of this.spellParticles.all) effects.push(lane);
    for (const lane of this.attachmentParticles.all) effects.push(lane);
    for (const lane of this.propParticles.all) effects.push(lane);
    for (const lane of this.modelParticles.all) effects.push(lane);
    for (const stamps of this.spellStampsMade) effects.push(stamps);
    for (const entry of this.weaponEffects.values()) if (entry.effect) effects.push(entry.effect);
    for (const list of this.storedWeaponEffects.values()) for (const effect of list) effects.push(effect);
    if (this.mapParticles && this.world?.visible) effects.push(this.mapParticles);
    effects.push(this.placedEffects);
    let depth = false, color = false;
    for (const effect of effects) {
      if (!effect.group.visible) continue;
      depth ||= effect.needsSceneDepth;
      // a Refract material (heat haze, a warp, the water of Deep Dive) draws the picture behind it again: then it needs its colours too
      color ||= effect.needsSceneColor;
    }
    this.particleNeeds.depth = depth;
    this.particleNeeds.color = color;
    this.particleDepthSeen ||= depth;
  }

  /**
   * The scene into its target, and the particles that read what is behind them drawn over it afterwards: the scene's own depth and
   * colours, resolved from its multisampled target when it is done, as the engine's soft particles read the depth of the frame they are
   * drawn in (not the scene drawn a second time for them: on a big map that was as many draws again as the map).
   */
  private renderSceneAndParticles(cam: THREE.Camera, target: THREE.WebGLRenderTarget = this.sceneTarget) {
    const r = this.renderer;
    if (!this.particleNeeds.depth || !target.depthTexture || r.getRenderTarget() !== target) { this.renderScene(r, cam); return; }
    const groups = this.depthUsers.map((effect) => effect.group).filter((group) => group.visible);
    groups.forEach((group) => { group.visible = false; });
    try { this.renderScene(r, cam); }
    finally { groups.forEach((group) => { group.visible = true; }); }
    for (const effect of this.depthUsers) effect.setSceneDepth(target.depthTexture, cam, target.width, target.height, this.particleNeeds.color ? target.texture : null);
    // (only the particles: the camera sees their layer alone, and the scene's background is not drawn again)
    const layers = cam.layers.mask, background = this.scene.background, autoClear = r.autoClear;
    for (const group of groups) group.traverse((o) => o.layers.enable(PARTICLE_PASS_LAYER));
    try {
      cam.layers.set(PARTICLE_PASS_LAYER);
      this.scene.background = null;
      r.autoClear = false;
      r.render(this.scene, cam);
    } finally {
      cam.layers.mask = layers;
      this.scene.background = background;
      r.autoClear = autoClear;
      for (const group of groups) group.traverse((o) => o.layers.disable(PARTICLE_PASS_LAYER));
    }
  }

  /** Half the size of the group of characters: about how far a character can walk and stay in the picture. */
  get frameRadius(): number {
    return this.radius;
  }

  /** The chevron on the floor in front of the character in play mode, pointing the way it faces (about unit size, +z forward). */
  private buildFacingMarker(): THREE.Group {
    const group = new THREE.Group();
    // a plain chevron "^" lying on the floor, its tip forward (+z)
    const shape = new THREE.BufferGeometry();
    const pts: [number, number][] = [[0, 0.5], [0.6, -0.1], [0.45, -0.28], [0, 0.12], [-0.45, -0.28], [-0.6, -0.1]]; // x, z
    const tri = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]];
    const p: number[] = [];
    for (const t of tri) for (const k of t) p.push(pts[k][0], 0, pts[k][1]);
    shape.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
    // (a flat shape: drawn in one pass, both faces at once, it needs one shader, not one per face)
    mesh.renderOrder = -0.4;
    mesh.frustumCulled = false;
    group.add(mesh);
    group.visible = false;
    this.scene.add(group);
    return group;
  }

  /** Shows the facing arrow at a place on the floor, turned to `yaw` and `size` units long, or hides it with null. */
  setFacingMarker(marker: { x: number; z: number; yaw: number; size: number } | null) {
    this.facingMarker.visible = marker !== null;
    if (marker) {
      this.facingMarker.position.x = marker.x;
      this.facingMarker.position.z = marker.z;
      this.facingMarker.rotation.y = marker.yaw;
      this.facingMarker.scale.setScalar(marker.size);
    }
  }

  /** Compiles the shaders of the play mode's own marker in the background, so that entering play mode does not wait for them. */
  warmPlayShaders() {
    this.warmShaders([this.facingMarker]);
  }

  /** Whether the graphics driver compiles shaders while the page goes on (KHR_parallel_shader_compile): then the live view need not wait for them. */
  private parallelChecked?: boolean;
  private get parallelCompile(): boolean {
    return this.parallelChecked ??= this.renderer.extensions.has("KHR_parallel_shader_compile");
  }
  /** Materials whose shaders are being compiled in the background (see holdUncompiled). */
  private readonly compiling = new Set<THREE.Material>();
  /** The objects left out of the frame being drawn (see holdUncompiled). */
  private held: THREE.Object3D[] = [];

  /**
   * The live view does not wait for the graphics driver to compile a shader (the first time a weapon is taken out, a model shown, a marker
   * drawn: that stalled the whole view for a few hundred ms). A visible object whose material has no shader yet has it compiled in the
   * background and is left out of the frames until it is ready (a few frames): this hides those for the frame (restoreHeld shows them).
   */
  private holdUncompiled() {
    this.restoreHeld();
    if (!this.parallelCompile) return;
    const props = this.renderer.properties;
    const fresh: THREE.Object3D[] = [];
    const held = this.held;
    this.scene.traverseVisible((o) => {
      const material = drawnMaterial(o);
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (this.compiling.has(m)) { held.push(o); return; }
        if (!(props.get(m) as { currentProgram?: unknown }).currentProgram) { fresh.push(o); held.push(o); return; }
      }
    });
    if (fresh.length) this.warmShaders(fresh);
    for (const o of held) o.visible = false;
  }

  /** Shows the objects holdUncompiled left out of the frame again. */
  private restoreHeld() {
    for (const o of this.held) o.visible = true;
    this.held = [];
  }

  /** Has the shaders of the objects' materials compiled in the background (for the live view: its lights, its picture's format). */
  private warmShaders(objects: THREE.Object3D[]) {
    if (!this.parallelCompile) return;
    // (the objects stay where they are: a group that only lists them hands them to the renderer)
    const batch = new THREE.Group();
    batch.children = objects;
    const materials = new Set<THREE.Material>();
    batch.traverse((o) => { const m = drawnMaterial(o); if (m) for (const x of Array.isArray(m) ? m : [m]) materials.add(x); });
    for (const m of materials) this.compiling.add(m);
    const before = this.renderer.getRenderTarget();
    // (a shader is made for the target it draws into: the live view draws the scene into sceneTarget)
    this.renderer.setRenderTarget(this.sceneTarget);
    let ready: Promise<unknown>;
    try { ready = this.renderer.compileAsync(batch, this.camera, this.scene); }
    catch (error) { ready = Promise.reject(error); }
    finally { this.renderer.setRenderTarget(before); }
    // (at most a few seconds: a material thrown away meanwhile never reports ready, and what uses it must not stay hidden)
    const cap = new Promise((resolve) => setTimeout(resolve, 5000));
    Promise.race([ready, cap]).catch((error) => console.error("Shader compile failed", error)).finally(() => { for (const m of materials) this.compiling.delete(m); });
  }

  /** Whether the floor grid is shown (it is not part of screenshots). */
  get gridVisible(): boolean {
    return this.floorGrid.visible || this.gridHiddenForWorld;
  }

  set gridVisible(v: boolean) {
    // (while a map is shown the grid stays hidden; this is whether it comes back)
    if (this.world?.visible) this.gridHiddenForWorld = v;
    else this.floorGrid.visible = v;
  }

  get actors(): readonly Actor[] {
    return this.actorList;
  }

  get selected(): Actor | null {
    return this.selectedActor;
  }

  /** Adds a character next to the existing ones (in the first free slot of the row) and makes it the selected one. */
  // --- the viewmodel: the first-person arms and weapon, carried by the camera while it looks from a character's eyes ---------------
  private vmActor: Actor | null = null;
  /** Shown while a character is followed in first person (and has a viewmodel set). */
  viewmodelOn = false;
  /** The viewmodel's field of view (Source's viewmodel_fov: horizontal degrees at 4:3). */
  viewmodelFov = 54;
  /** The viewmodel drawn mirrored across the view (the held item's flip_viewmodel, C_BaseCombatWeapon::m_bFlipViewModel). */
  viewmodelFlipped = false;
  /** The viewmodel's own character (not one of the scene's: it is in no list), made at first use. */
  viewmodelActor(): Actor {
    if (!this.vmActor) {
      this.vmActor = new Actor(-1, this.context);
      this.vmActor.rootOverride = new THREE.Matrix4();
      this.vmActor.hideUnmergedRoots = true;
    }
    return this.vmActor;
  }
  /** Loads the arms (or a weapon's own viewmodel) into the viewmodel. */
  setViewmodelModel(data: ModelData, materials: Map<string, MaterialData | null>) {
    this.viewmodelActor().setModel(data, materials);
  }
  clearViewmodel() {
    this.vmActor?.clear();
  }
  /** Takes the viewmodel's particle effects away (its weapon's unusual effect), while it is not shown. */
  clearViewmodelEffects() {
    if (this.vmActor) this.clearUnusuals(this.vmActor);
  }
  /** The followed character in first person, whose eyes the viewmodel is at (null: none). */
  get firstPersonActor(): Actor | null { return this.followed?.mode === "first" ? this.followed.actor : null; }
  private bobTime = 0;
  /**
   * The viewmodel's walking bob, as TF2's weapons make it (CTFWeaponBase::CalcViewmodelBob, the HL2 one: a cycle of 0.45 s at full speed,
   * half of it up, the bob growing with the speed up to 320; AddViewmodelBob: 40% of it forward, 10% up, rolled, pitched and turned by it
   * and slid sideways by the lateral bob). In the view's space.
   */
  private viewmodelBob(dt: number, speed: number): THREE.Matrix4 {
    const CYCLE = 0.45, UP = 0.5;
    speed = THREE.MathUtils.clamp(speed, 0, 320);
    this.bobTime += dt * (speed / 320);
    const t = this.bobTime;
    const phase = (c: number) => (c < UP ? (Math.PI * c) / UP : Math.PI + (Math.PI * (c - UP)) / (1 - UP));
    const v0 = speed * 0.005;
    const vertical = THREE.MathUtils.clamp(v0 * 0.3 + v0 * 0.7 * Math.sin(phase((t - Math.trunc(t / CYCLE) * CYCLE) / CYCLE)), -7, 4);
    // (the game's lateral cycle, its operator precedence and all: t - (int)(t / max * 2) * max * 2, over max * 2)
    const lateral = THREE.MathUtils.clamp(v0 * 0.3 + v0 * 0.7 * Math.sin(phase((t - Math.trunc((t / CYCLE) * 2) * CYCLE * 2) / (CYCLE * 2))), -7, 4);
    // the world's up in the view's space
    const up = _bobUp.set(0, 1, 0).applyQuaternion(_bobQ.copy(this.camera.quaternion).invert());
    const deg = Math.PI / 180;
    _bobM.makeRotationFromEuler(_bobE.set(vertical * 0.4 * deg, -lateral * 0.3 * deg, -vertical * 0.5 * deg, "YXZ"));
    _bobM.setPosition(lateral * 0.2 + up.x * vertical * 0.1, up.y * vertical * 0.1, -vertical * 0.4 + up.z * vertical * 0.1);
    return _bobM;
  }
  /** Whether the viewmodel shows now (in first person, with the hands on). */
  viewmodelShown = false;
  /**
   * The viewmodel is being changed to another weapon's (its arms in, their sequences and the weapon not yet): not drawn meanwhile, so the
   * new arms are not seen for a moment in the old weapon's pose, or the other way round from a mirrored weapon (the Huntsman's).
   */
  viewmodelSwapping = false;
  /** The viewmodel came into the view or left it (the animation panel goes over to it, or back). */
  onViewmodelShown: (shown: boolean) => void = () => {};
  /** Carries the viewmodel with the camera (at its eye, turned as it looks) and moves its animation on. */
  /** Draws a mesh of the viewmodel within the front tenth of the depth (the game's viewmodel depth range), from the view's camera only. */
  private inViewmodelDepth(mesh: THREE.Object3D) {
    if (mesh.userData.vmDepth) return;
    mesh.userData.vmDepth = true;
    // (and after everything else, as the game draws the viewmodel after the world: a see-through part of it, a Jarate jar, is not drawn
    // under the map's see-through overlays, which come after the other see-through things)
    mesh.renderOrder = 1000;
    const gl = this.renderer.getContext(), viewer = this;
    // (along with the hooks it has: the map's light on it sets one too, and either may come first)
    const before = mesh.onBeforeRender, after = mesh.onAfterRender;
    mesh.onBeforeRender = function (this: THREE.Object3D, ...args: Parameters<THREE.Object3D["onBeforeRender"]>) { before.apply(this, args); if (args[2] === viewer.camera) gl.depthRange(0, 0.1); };
    mesh.onAfterRender = function (this: THREE.Object3D, ...args: Parameters<THREE.Object3D["onAfterRender"]>) { after.apply(this, args); if (args[2] === viewer.camera) gl.depthRange(0, 1); };
  }
  /** The overlay of the water the eye is under ($underwateroverlay; null: not under water, or the water has none). */
  underwaterOverlay: string | null = null;
  /** The screen overlay of the player seen from his eyes (Ubercharge, Jarate, fire), and the clock its proxies run on. */
  private readonly screenOverlay = new ScreenOverlay();
  private overlayClock = 0;
  private updateScreenOverlay(dt: number) {
    this.overlayClock += dt;
    const fp = this.cameras.active ? null : this.firstPersonActor;
    // BurnLevel (CProxyBurnLevel): in over 0.3 s, out until the flames end (TF_BURNING_FLAME_LIFE); full while switched on by hand
    let burn = 1;
    const left = fp ? this.conditionTimers.get(fp)?.get("burning") : undefined;
    if (left !== undefined) {
      const life = CONDITION_SECONDS.burning ?? 10, t = life - left;
      burn = t < 0.3 ? t / 0.3 : Math.max(0, Math.min(1, 1 - (t - 0.3) / (life - 0.3)));
    }
    this.screenOverlay.update(fp ? fp.conditions : null, fp?.particleTeam ?? 0, burn, this.overlayClock, this.underwaterOverlay);
  }
  private updateViewmodel(dt: number) {
    this.updateScreenOverlay(dt);
    // (the zoom easing in or out: the lens each frame until it is there)
    if (this.zoomMoving) { this.applyFov(); this.zoomMoving = (performance.now() - this.zoom.at) / 1000 < this.zoom.rate; if (!this.zoomMoving) this.applyFov(); }
    const a = this.vmActor;
    // (not while dead, watching his body from the death camera)
    const dead = !!this.firstPersonActor && this.firstPersonActor === this.deathCamActor && this.isDamaged(this.firstPersonActor);
    const shown = !!a && a.hasModel && this.viewmodelOn && !!this.firstPersonActor && !this.cameras.active && !this.tauntCam && !this.zoomHidesViewmodel && !dead;
    if (shown !== this.viewmodelShown) { this.viewmodelShown = shown; this.onViewmodelShown(shown); }
    if (!a || !a.hasModel) return;
    a.setFirstPersonHidden(!shown || this.viewmodelSwapping);
    if (!shown) return;
    // the player's conditions on his first-person arms and weapon too (the Ubercharge material, Jarate's yellow, the crit glow, the fire,
    // the cloak), as the viewmodel's materials take them from the player in the game
    a.mirrorConditions(this.firstPersonActor!);
    // in front of everything, as the game draws it (the viewmodel's own depth range, 0 to 0.1: a wall it reaches into does not cover it)
    for (const m of a.meshes(true)) this.inViewmodelDepth(m);
    this.camera.updateMatrixWorld(true);
    // drawn with the view's lens, made to look as it would through its own (narrower) one: squeezed across the view by as much
    const vertical = (deg: number) => 2 * Math.atan(Math.tan((deg * Math.PI) / 360) * 0.75);
    const k = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan(vertical(this.viewmodelFov) / 2);
    // the bob of walking (CTFWeaponBase::CalcViewmodelBob / AddViewmodelBob)
    const bob = this.viewmodelBob(dt, this.firstPersonActor!.liveSpeed);
    // (the model's forward is the view's -z, its left the view's -x: half a turn about the vertical)
    // (a weapon whose item has flip_viewmodel, the Huntsman, is drawn mirrored across the view: C_BaseViewModel::ShouldFlipViewModel)
    const flip = this.viewmodelFlipped ? -1 : 1;
    a.rootOverride!.copy(this.camera.matrixWorld).multiply(bob).multiply(_vmTurn.makeScale(-k * flip, k, -1));
    // (its jiggle bones swing in the world, the Holy Mackerel's fish with the player's running and turning: the same place, unsqueezed)
    (a.jiggleWorld ??= new THREE.Matrix4()).copy(this.camera.matrixWorld).multiply(bob).multiply(_vmTurn.makeScale(-flip, 1, -1));
    a.step(dt);
    a.poseBones();
    const pb = a.playback;
    if (pb.clip) this.onFrame(pb.frame(), pb.clip.frames);
  }

  addActor(): Actor {
    const actor = new Actor(this.nextId++, this.context);
    const slot = freeSlot(this.slots.values());
    this.slots.set(actor, slot);
    this.actorList.push(actor);
    actor.setPlacement(this.slotX(slot), this.rowY(this.slotX(slot)), 0, 0);
    this.select(actor);
    return actor;
  }

  /** A character's place in the row; one that has none (it was pasted in place) is given the first free one. */
  private slotOf(actor: Actor): number {
    let slot = this.slots.get(actor);
    if (slot === undefined) { slot = freeSlot(this.slots.values()); this.slots.set(actor, slot); }
    return slot;
  }

  /** Whether the particles follow the scene's pause (false: they always run). */
  particlesFollowPause = true;
  /**
   * Whether the scene is paused for its particles: there are characters with an animation and none of them plays (the play button, or a
   * pose held), and no one is steered in Play mode.
   */
  /** Whether the scene is paused (every character's animation stopped: what particles follow). */
  scenePaused(): boolean { return this.particlesPausedNow(); }
  private particlesPausedNow(): boolean {
    if (!this.particlesFollowPause) return false;
    let any = false;
    for (const a of this.actorList) {
      if (a.sourceBind || a.hiddenInList || !a.playback.clip) continue;
      if (a.playback.playing || a.isLive) return false;
      any = true;
    }
    return any;
  }

  /** Removes a character from the scene. */
  removeActor(actor: Actor) {
    const i = this.actorList.indexOf(actor);
    if (i < 0) return;
    this.reactions?.remove(actor);
    this.actorList.splice(i, 1);
    this.clearUnusuals(actor);
    this.conditionParticles.forget(actor);
    this.tauntParticles.forget(actor);
    this.waterParticles.forget(actor);
    this.attachmentParticles.forget(actor);
    this.propParticles.forget(actor);
    this.modelParticles.forget(actor);
    this.modelEffectOwners.delete(actor);
    this.tauntTokens.delete(actor);
    this.conditionTokens.delete(actor);
    this.conditionTimers.delete(actor);
    this.buildingActors.delete(actor);
    this.buildingTokens.delete(actor);
    this.clearBuildingScreens(actor);
    this.clearWeaponEffects(actor);
    this.slots.delete(actor);
    this.placed.delete(actor);
    if (this.gizmoActor === actor) this.setActorGizmo(null);
    actor.dispose();
    if (this.selectedActor === actor) this.select(this.actorList[Math.min(i, this.actorList.length - 1)] ?? null);
    this.frame(false);
  }

  /**
   * Takes a character out of the scene without disposing it (a scene tab in the background keeps it, to put it back with
   * {@link attachActor} instead of building it again). Its effects (unusuals, weapon particles, conditions) are let go; the one who puts
   * it back puts them back.
   */
  detachActor(actor: Actor) {
    const i = this.actorList.indexOf(actor);
    if (i < 0) return;
    this.reactions?.remove(actor);
    this.actorList.splice(i, 1);
    this.clearUnusuals(actor);
    this.conditionParticles.forget(actor);
    this.tauntParticles.forget(actor);
    this.waterParticles.forget(actor);
    this.attachmentParticles.forget(actor);
    this.propParticles.forget(actor);
    this.tauntTokens.delete(actor);
    this.conditionTokens.delete(actor);
    this.conditionTimers.delete(actor);
    this.clearWeaponEffects(actor);
    this.slots.delete(actor);
    if (this.gizmoActor === actor) this.setActorGizmo(null);
    if (this.selectedActor === actor) this.select(this.actorList[Math.min(i, this.actorList.length - 1)] ?? null);
    // its meshes stay in the scene graph: hidden, or it would still be drawn (and a capture only hides the actors of the list)
    actor.setListHidden(true);
  }

  /** Puts a detached character back into the scene, where it stood (shown; the list's own hiding is applied again by its owner). */
  attachActor(actor: Actor) {
    if (this.actorList.includes(actor)) return;
    if (!this.placed.has(actor)) this.slots.set(actor, freeSlot(this.slots.values()));
    this.actorList.push(actor);
    actor.setListHidden(false);
    actor.changed = true;
  }

  select(actor: Actor | null) {
    this.selectedActor = actor;
    this.selectionTouched = true;
  }

  /** Switches a character's conditions (Jarate, Ubercharge, ...) by hand: the look and the particles that go with them. */
  setConditions(actor: Actor, conditions: Conditions) {
    const timers = this.conditionTimers.get(actor);
    if (timers) for (const key of [...timers.keys()]) if (!conditions[key]) timers.delete(key);
    actor.setConditions(conditions);
    this.syncConditionParticles(actor);
  }

  /** Puts a character in a condition for a while (a Jarate burst, a flame); the time restarts if it already is. */
  addTimedCondition(actor: Actor, key: ConditionKey, seconds = CONDITION_SECONDS[key] ?? 10) {
    let timers = this.conditionTimers.get(actor);
    if (actor.conditions[key] && !timers?.has(key)) return; // switched on by hand: it stays
    if (!timers) this.conditionTimers.set(actor, (timers = new Map()));
    timers.set(key, seconds);
    if (!actor.conditions[key]) { actor.setConditions({ ...actor.conditions, [key]: true }); this.syncConditionParticles(actor); this.onConditionsChanged(actor); }
  }

  /** A jar burst (JarExplode): every living character within the radius is drenched for 10 s, unless it is invulnerable. */
  private soak(owner: Actor, position: THREE.Vector3, radius: number, key: ConditionKey) {
    const reactions = this.reactionSystem();
    for (const target of this.characters()) {
      // (a teammate is only put out, not drenched: JarExplode's InSameTeam)
      if (target === owner || reactions.has(target) || target.conditions.uber || !this.canHurt(owner, target)) continue;
      if (reactions.blastHull(target).distanceToPoint(position) <= radius) this.addTimedCondition(target, key);
    }
  }

  /** The afterburn's clock of each burning character: TF_BURNING_DMG (4) every TF_BURNING_FREQUENCY (0.5 s) while it burns. */
  private readonly burnClock = new Map<Actor, number>();
  private stepConditions(dt: number) {
    for (const [actor, timers] of [...this.conditionTimers]) {
      if (timers.has("burning") && this.hitReactionsEnabled) {
        let clock = (this.burnClock.get(actor) ?? 0) + dt;
        while (clock >= 0.5) {
          clock -= 0.5;
          // (Halloween Fire: each tick of its afterburn throws "halloween_burningplayer_flyingbits" off him, CTFPlayerShared::ConditionThink)
          if (this.greenBurning.has(actor)) this.spellBurst("halloween_burningplayer_flyingbits", { follow: actor }, 1);
          this.hurtActor(actor, 4, { kind: "generic", direction: new THREE.Vector3(0, 0, -1), force: new THREE.Vector3(), floor: this.floorLevel(), blood: false, burn: true });
        }
        this.burnClock.set(actor, clock);
      } else { this.burnClock.delete(actor); this.greenBurning.delete(actor); }
      let ended = false;
      for (const [key, left] of [...timers]) {
        if (left - dt > 0) { timers.set(key, left - dt); continue; }
        timers.delete(key);
        actor.setConditions({ ...actor.conditions, [key]: false });
        ended = true;
      }
      if (!timers.size) this.conditionTimers.delete(actor);
      if (ended) { this.syncConditionParticles(actor); this.onConditionsChanged(actor); }
    }
  }

  /**
   * Starts, moves or stops the particle systems for the character's current conditions (also after its model, weapon or team changed).
   * The systems run on lanes lent by a shared pool (see ConditionLane), so a burst that soaks a crowd starts no process.
   */
  syncConditionParticles(actor: Actor) {
    if (this.buildingActors.has(actor)) return;
    const token = (this.conditionTokens.get(actor) ?? 0) + 1;
    this.conditionTokens.set(actor, token);
    this.conditionWants(actor).then((wants) => {
      if (this.conditionTokens.get(actor) === token && this.actorList.includes(actor) && !this.buildingActors.has(actor)) this.conditionParticles.sync(actor, wants);
    }).catch((error) => console.error("Condition effects unavailable", error));
  }

  private clearBuildingScreens(actor: Actor) {
    this.dispenserScreens.get(actor)?.dispose();
    this.dispenserScreens.delete(actor);
  }

  /** The nearest other character (a building heals nobody), where a dispenser's beam ends: in the building's own Source space, 50 units up. */
  private beamTarget(actor: Actor): number[] {
    let nearest: Actor | null = null, best = Infinity;
    for (const other of this.actorList) {
      if (other === actor || this.buildingActors.has(other) || !other.hasModel) continue;
      const d = other.offset.distanceToSquared(actor.offset);
      if (d < best) { best = d; nearest = other; }
    }
    if (!nearest) return [];
    const world = new THREE.Vector3().setFromMatrixPosition(nearest.particleRootFrame());
    world.add(new THREE.Vector3(0, 0, 50).applyMatrix4(SOURCE_TO_VIEWER)); // 50 units up in the Source space
    return world.applyMatrix4(actor.particleRootFrame().invert()).toArray();
  }

  /**
   * What a building shows of its state: damage smoke, muzzle flashes, the teleporter's glow, a dispenser's healing beam (particle systems on
   * the pool the conditions use, anchored on the building's attachments) and the dispenser's screens. `cls` null: the character is no
   * building (any more) and gets its condition particles back.
   */
  setBuildingFx(actor: Actor, cls: string | null, fx: BuildingFx, team = actor.particleTeam) {
    const info = cls ? buildingOf(cls) : null;
    const token = (this.buildingTokens.get(actor) ?? 0) + 1;
    this.buildingTokens.set(actor, token);
    if (!info) {
      if (this.buildingActors.delete(actor)) this.syncConditionParticles(actor);
      this.clearBuildingScreens(actor);
      return;
    }
    this.buildingActors.add(actor);
    const path = actor.particleModel?.path;
    if (!path) return;
    void loadParticleModel(path).then(async (model) => {
      if (this.buildingTokens.get(actor) !== token || !this.actorList.includes(actor)) return;
      this.conditionParticles.sync(actor, laneWants(actor, model, buildingWants(info, fx, team), () => this.beamTarget(actor)));
      const wantsScreens = info.kind === "dispenser" && info.stage === "finished" && model.attachments.some((a) => a.name.toLowerCase() === "controlpanel0_ll");
      let screens = this.dispenserScreens.get(actor);
      if (!wantsScreens) { this.clearBuildingScreens(actor); return; }
      if (!screens) {
        screens = new DispenserScreens(actor, model);
        this.dispenserScreens.set(actor, screens);
        screens.setMetal(fx.metal);
        screens.snap();
        await screens.load(team);
      } else {
        screens.setMetal(fx.metal);
        if (screens.team !== team) await screens.load(team);
      }
    }).catch((error) => console.error("Building effects unavailable", error));
  }

  /**
   * Runs the particle systems of what a character plays (see tauntFx.ts): each at the class model's attachment it names or at the origin,
   * following it or left where it started. A system it no longer has is let die out; one whose key changed (the taunt started over) starts again.
   */
  setTauntParticles(actor: Actor, running: { id: string; key: string; system: string; attachment: string | null; follow: boolean; bone?: boolean; timeScale?: number }[]) {
    const token = (this.tauntTokens.get(actor) ?? 0) + 1;
    this.tauntTokens.set(actor, token);
    if (!running.length) { this.tauntParticles.sync(actor, []); return; }
    const path = actor.particleModel?.path;
    if (!path) return;
    void loadParticleModel(path).then((model) => {
      if (this.tauntTokens.get(actor) !== token || !this.actorList.includes(actor)) return;
      const wants: LaneWant[] = [];
      for (const p of running) {
        const named = p.attachment?.toLowerCase();
        const attachment = named ? model.attachments.find((a) => a.name.toLowerCase() === named) : null;
        // (a taunt maker's own particle may name a bone of the class model, prop_bone_3 say, where it has no such attachment)
        const boneIndex = named && !attachment && p.bone ? (actor.particleModel?.bones.findIndex((b) => b.name.toLowerCase() === named) ?? -1) : -1;
        if (p.attachment && !attachment && boneIndex < 0) continue; // this model has no such attachment: the game would not start it either
        const at = () => {
          const frame = new THREE.Matrix4();
          const bone = attachment ? actor.particleBoneFrame(attachment.bone) : boneIndex >= 0 ? actor.particleBoneFrame(boneIndex) : null;
          if (attachment && bone) frame.copy(bone).multiply(attachment.local);
          else if (bone) frame.copy(bone);
          return frame;
        };
        // (as Pyrovision sees it: the balloons of the Pyro's taunts, TranslateEffectForVisionFilter)
        wants.push({ system: visionParticle(p.system), id: p.id, key: `${p.key}|${visionParticle(p.system)}`, target: () => {
          const start = p.follow ? null : at(); // a system that does not follow stays where it started
          return { actor, cp: () => start ? start.clone() : at(), boxes: () => [], ...(p.timeScale && p.timeScale !== 1 ? { timeScale: p.timeScale } : {}) };
        } });
      }
      this.tauntParticles.sync(actor, wants);
    }).catch((error) => console.error("Taunt effects unavailable", error));
  }

  /**
   * The particle systems a taunt prop's own sequence starts (AE_CL_CREATE_PARTICLE_EFFECT on the prop: the Roasty Toasty's fire in its
   * fire pit, the smoke of its marshmallows), at the prop's attachments (`attachments`: the prop model's), the prop's origin without one.
   */
  setPropParticles(actor: Actor, running: { id: string; key: string; system: string; attachment: string | null; follow: boolean }[], attachments: { name: string; bone: number; local: THREE.Matrix4 }[]) {
    const wants: LaneWant[] = [];
    for (const p of running) {
      const named = p.attachment?.toLowerCase();
      const attachment = named ? attachments.find((a) => a.name.toLowerCase() === named) : null;
      if (p.attachment && !attachment) continue; // (the game starts none without it either)
      const at = () => {
        const bone = actor.propBoneFrame(attachment?.bone ?? 0);
        const frame = bone ? bone.clone() : new THREE.Matrix4();
        if (attachment && bone) frame.multiply(attachment.local);
        return frame;
      };
      wants.push({ system: visionParticle(p.system), id: p.id, key: `${p.key}|${visionParticle(p.system)}`, target: () => {
        const start = p.follow ? null : at();
        return { actor, cp: () => start ? start.clone() : at(), boxes: () => [] };
      } });
    }
    this.propParticles.sync(actor, wants);
  }
  private readonly propParticles = new ConditionParticles();

  /** Puts out a character's taunt particles at once, what is in the air too (its own particles were changed in the Taunt importer). */
  cutTauntParticles(actor: Actor) {
    this.tauntTokens.set(actor, (this.tauntTokens.get(actor) ?? 0) + 1);
    this.tauntParticles.sync(actor, [], true);
  }

  /** Builds lanes for a system ahead of the moment a taunt starts it (starting a helper takes longer than a frame). */
  warmTauntParticles(systems: string[]) {
    for (const system of new Set(systems.map((x) => visionParticle(x)))) this.tauntParticles.warm(system, 1);
  }

  private async conditionWants(actor: Actor): Promise<LaneWant[]> {
    const specs = conditionParticles(actor.conditions, actor.particleTeam);
    const wants: LaneWant[] = [];
    if (!specs.length) return wants;
    const path = actor.particleModel?.path;
    const model = path ? await loadParticleModel(path) : null;
    const held = specs.some((s) => s.weapon) ? actor.heldWeapon : null;
    const weaponModel = held ? await loadParticleModel(held.path) : null;
    for (const spec of specs) {
      if (spec.attachment) {
        const attachment = model?.attachments.find((a) => a.name.toLowerCase() === spec.attachment);
        if (!attachment) continue; // another model has no such attachment: nothing to start it at
        const frame = new THREE.Matrix4();
        wants.push({ system: spec.system, key: path + ":" + spec.attachment, target: () => ({ actor, cp: () => { frame.identity(); const bone = actor.particleBoneFrame(attachment.bone); if (bone) frame.copy(bone).multiply(attachment.local); return frame.clone(); }, boxes: () => [] }) });
      } else if (!spec.weapon) {
        if (model) wants.push({ system: spec.system, key: path!, target: () => ({ actor, cp: () => new THREE.Matrix4(), boxes: () => nativeHitboxes(actor, model) }) });
      } else if (held && weaponModel) {
        const boxes = cosmeticHitboxes(actor, held.itemId, held.path, weaponModel);
        // (seen from his eyes the effect is on the viewmodel's weapon, UpdateCritBoostEffect's GetViewModel(0) for the local player)
        const vm = () => (this.viewmodelShown && this.firstPersonActor === actor && this.vmActor?.heldWeapon ? this.vmActor : null);
        let vmBoxes: (() => number[][]) | null = null, vmFor: string | null = null;
        const vmWeapon = () => {
          const v = vm(), w = v?.heldWeapon;
          if (!v || !w) return null;
          if (vmFor !== w.path) { vmFor = w.path; vmBoxes = cosmeticHitboxes(v, w.itemId, w.path, weaponModel); }
          return { v, w };
        };
        // (the lane hangs under the character, so the viewmodel's frames, which are the camera's, are given in the character's space:
        // the system's control point with the viewmodel's mirroring and squeeze taken out, the hitboxes as the weapon is drawn)
        const vmToActor = (v: Actor) => actor.particleRootFrame().invert().multiply(v.particleRootFrame());
        const upright = (m: THREE.Matrix4) => {
          const world = actor.particleRootFrame().multiply(m), pos = new THREE.Vector3().setFromMatrixPosition(world);
          const forward = new THREE.Vector3().setFromMatrixColumn(world, 0).normalize(), up = new THREE.Vector3().setFromMatrixColumn(world, 2).normalize();
          const left = up.clone().cross(forward).normalize(); up.copy(forward).cross(left).normalize();
          return actor.particleRootFrame().invert().multiply(new THREE.Matrix4().makeBasis(forward, left, up).setPosition(pos));
        };
        wants.push({ system: spec.system, key: held.path, target: () => ({
          actor,
          cp: () => {
            const x = vmWeapon(), local = x ? x.v.particleCosmeticRootFrame(x.w.itemId, x.w.path) : null;
            if (x && local) return upright(vmToActor(x.v).multiply(local));
            return actor.particleCosmeticRootFrame(held.itemId, held.path) ?? new THREE.Matrix4();
          },
          boxes: () => {
            const x = vmWeapon();
            if (!x || !vmBoxes) return boxes();
            const m = vmToActor(x.v), row = (b: number[]) => {
              // (each box: min, max, then its bone's 3x4 frame by rows; put in the character's space)
              const bone = new THREE.Matrix4().set(b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15], b[16], b[17], 0, 0, 0, 1).premultiply(m), f = bone.elements;
              return [...b.slice(0, 6), f[0], f[4], f[8], f[12], f[1], f[5], f[9], f[13], f[2], f[6], f[10], f[14]];
            };
            return vmBoxes().map(row);
          },
          viewmodel: () => !!vm(),
        }) });
      }
    }
    return wants;
  }

  private clearUnusuals(actor: Actor) {
    this.unusualEffects.get(actor)?.effect?.dispose();
    this.unusualEffects.delete(actor);
    this.heldUnusualEffects.get(actor)?.effect?.dispose();
    this.heldUnusualEffects.delete(actor);
  }

  /**
   * A character's unusual effects, in two parts made apart: what comes with the weapon in his hands (its unusual effect, its own, a
   * killstreak's eyes) and the rest (the hat's, the taunt's, what the worn items show). A weapon switch makes the first again and leaves the
   * rest running, as the game's hat effect plays on through it.
   */
  async setUnusuals(actor: Actor, settings: UnusualSettings, restart = false, seed = 0): Promise<void> {
    const items = settings.items ?? [];
    const { weaponEffect, weaponItem, weaponSuffix, ...rest } = settings;
    const mainItems = items.filter((x) => !x.held), heldItems = items.filter((x) => x.held);
    const main: UnusualSettings = { ...rest, ...(mainItems.length ? { items: mainItems } : { items: undefined }) };
    const held: UnusualSettings = { silver: false, arctic: false, hatItem: null, ...(weaponEffect && weaponItem ? { weaponEffect, weaponItem, weaponSuffix } : {}), ...(heldItems.length ? { items: heldItems } : {}) };
    await Promise.all([this.setEffectsPart(this.unusualEffects, actor, main, restart, seed), this.setEffectsPart(this.heldUnusualEffects, actor, held, restart, seed)]);
  }
  /** The effects that come with the weapon in the hands (see setUnusuals). */
  private readonly heldUnusualEffects = new Map<Actor, { key: string; settings: UnusualSettings; effect: ActorEffects | null; pending: Promise<void> }>();
  private setEffectsPart(map: Map<Actor, { key: string; settings: UnusualSettings; effect: ActorEffects | null; pending: Promise<void> }>, actor: Actor, settings: UnusualSettings, restart: boolean, seed: number): Promise<void> {
    const clear = () => { map.get(actor)?.effect?.dispose(); map.delete(actor); };
    if (!settings.silver && !settings.arctic && !settings.hatEffect && !settings.tauntEffect && !(settings.weaponEffect && settings.weaponItem) && !settings.items?.length) { clear(); return Promise.resolve(); }
    // (the model each item with an effect of its own wears too: a style is another model, and its effect is made again on it)
    // (the offsets set by hand move the running effects: they are read live, not made again)
    const { hatOffset, tauntOffset, hatRotation, tauntRotation, ...made } = settings;
    const key = JSON.stringify([actor.particleModel?.path, actor.particleTeam, actor.particleCosmetic(settings.hatItem)?.path, settings.weaponItem ? actor.particleCosmetic(settings.weaponItem)?.path : null, (settings.items ?? []).map((x) => actor.particleCosmetic(x.item)?.path), made]);
    const previous = map.get(actor);
    if (previous?.key === key && !restart) { Object.assign(previous.settings, { hatOffset, tauntOffset, hatRotation, tauntRotation }); return previous.pending; }
    clear();
    const entry = { key, settings: { ...settings }, effect: null as ActorEffects | null, pending: Promise.resolve() };
    map.set(actor, entry);
    entry.pending = ActorEffects.create(actor, entry.settings, (error) => {
      if (map.get(actor) === entry) this.onUnusualError(actor, error);
    }, () => this.floorLevel(), seed).then((effect) => {
      if (map.get(actor) !== entry) effect.dispose();
      else entry.effect = effect;
    }).catch((err) => {
      if (map.get(actor) === entry) map.delete(actor);
      throw err;
    });
    return entry.pending;
  }

  /**
   * Starts a character's effects again from a seed and runs them `seconds` ahead, then holds them still: a picture of them comes out the
   * same every time it is taken. `holdEffects(actor, false)` lets them run on. Nothing happens for a character without effects.
   */
  async restartEffects(actor: Actor, seed: number, seconds: number): Promise<void> {
    const entry = this.unusualEffects.get(actor), held = this.heldUnusualEffects.get(actor);
    if (!entry && !held) return;
    // (both parts again, as one: see setUnusuals)
    const base: UnusualSettings = entry?.settings ?? { silver: false, arctic: false, hatItem: null };
    const h = held?.settings;
    await this.setUnusuals(actor, { ...base, ...(h?.weaponEffect ? { weaponEffect: h.weaponEffect, weaponItem: h.weaponItem, weaponSuffix: h.weaponSuffix } : {}), items: [...(base.items ?? []), ...(h?.items ?? [])] }, true, seed);
    const effects = [this.unusualEffects.get(actor)?.effect, this.heldUnusualEffects.get(actor)?.effect].filter((x): x is ActorEffects => !!x);
    for (const effect of effects) effect.hold = true;
    await Promise.all(effects.map((effect) => effect.advance(seconds)));
  }

  holdEffects(actor: Actor, on: boolean) {
    for (const effect of [this.unusualEffects.get(actor)?.effect, this.heldUnusualEffects.get(actor)?.effect]) if (effect) effect.hold = on;
  }

  /** The floor of the scene (the lowest of the characters'), which is also z in Source space. */
  private floorLevel(): number {
    const floor = this.actorList.reduce((y, a) => Math.min(y, a.floorY), Infinity);
    return Number.isFinite(floor) ? floor : 0;
  }

  /** The hat or taunt effect of a character being placed by hand with a gizmo (move and turn), and the gizmo's pivot. */
  private effectEdit: { actor: Actor; kind: "hat" | "taunt" } | null = null;
  private readonly effectPivot = new THREE.Object3D();
  private effectGizmos: GizmoSet | null = null;
  /** The effect was moved or turned with its gizmo: its offset and turn as they now are (for the panel and the scene to keep). */
  onEffectPlaced: (actor: Actor, kind: "hat" | "taunt", offset: [number, number, number], rotation: [number, number, number]) => void = () => {};
  /** A drag of a particle gizmo (a hat or taunt effect's, the QC attachment finder's, a placed effect's) starts or ends: one undo step for each. */
  onGizmoDrag: (which: "effect" | "probe" | "placed", dragging: boolean) => void = () => {};

  // --- effects placed in the scene by hand (Add → Effect): their simulations, the browser's pictures, and the gizmo of the one selected ---
  readonly placedEffects = new PlacedEffects();
  readonly particleThumbs = new ParticleThumbs(() => this.renderer);
  /** A placed effect was moved or turned with its gizmo (its place in the view, its turn in degrees). */
  onPlacedEffectMoved: (id: string, position: [number, number, number], rotation: [number, number, number]) => void = () => {};
  private placedGizmoOn: PlacedEffect | null = null;
  private readonly placedPivot = new THREE.Object3D();
  private placedGizmos: GizmoSet | null = null;
  private placedDragging = false;
  /** Puts the move and turn gizmo on a placed effect (as it is now), or takes it away. */
  setPlacedEffectGizmo(effect: PlacedEffect | null) {
    this.placedGizmoOn = effect ? { ...effect } : null;
    if (effect && !this.placedGizmos) {
      if (!this.placedPivot.parent) this.scene.add(this.placedPivot);
      const set = this.placedGizmos = new GizmoSet({ camera: this.camera, dom: this.renderer.domElement, scene: this.scene }, ["move", "rotate"], { pivot: this.placedPivot, space: { move: "world", rotate: "local" } });
      set.on("dragging-changed", (_role, _control, e) => {
        this.controls.enabled = !e.value;
        if (this.placedDragging !== !!e.value) this.onGizmoDrag("placed", !!e.value);
        this.placedDragging = !!e.value;
      });
      window.addEventListener("pointerup", () => { if (this.placedDragging) { this.placedDragging = false; this.controls.enabled = true; this.onGizmoDrag("placed", false); } });
      set.on("objectChange", () => {
        const on = this.placedGizmoOn;
        if (!on) return;
        // (the place and turn in the view: an attached effect's are made its bone's own by the one who hears it)
        const r = new THREE.Euler().setFromQuaternion(this.placedPivot.quaternion);
        const deg = (v: number) => +THREE.MathUtils.radToDeg(v).toFixed(2);
        this.onPlacedEffectMoved(on.id, this.placedPivot.position.toArray().map((v) => +v.toFixed(2)) as [number, number, number], [deg(r.x), deg(r.y), deg(r.z)]);
      });
      set.exclusiveDrag(() => this.placePlacedGizmo());
    }
    this.placePlacedGizmo(true);
  }
  private placePlacedGizmo(force = false) {
    const on = this.placedGizmoOn;
    if (!this.placedGizmos) return;
    const world = on ? this.placedEffects.worldOf(on.id) : null;
    if (on && world && (force || !this.placedDragging)) {
      const scale = new THREE.Vector3();
      world.decompose(this.placedPivot.position, this.placedPivot.quaternion, scale);
      this.placedPivot.updateMatrixWorld(true);
    }
    this.placedGizmos.show("move", !!on && !on.hidden, this.placedPivot);
    this.placedGizmos.show("rotate", !!on && !on.hidden, this.placedPivot);
  }
  /**
   * The QC attachment finder's attachment on a character (null: none): a marker where it is, a particle there if asked, and a move and
   * rotate gizmo to place it. `frame` is its bone's frame in the character's particle space (null: not there now); the attachment's own
   * frame on it is `local()`, and a drag reports the new one, in the bone's space, through `dragged`. While it is dragged the character's
   * animation holds still, so the bone stays where the drag is measured from.
   */
  setAttachmentProbe(probe: { actor: Actor; frame: () => THREE.Matrix4 | null; local: () => THREE.Matrix4; gizmo: boolean; system: string | null;
    dragged: (local: THREE.Matrix4) => void; error: (error: unknown) => void } | null) {
    const was = this.probe;
    if (was && (!probe || was.actor !== probe.actor || was.system !== probe.system)) this.probeParticles.sync(was.actor, [], true);
    if (!probe) { this.probeDragging = false; this.endProbeDrag(); }
    this.probe = probe;
    this.onProbeError = probe?.error ?? (() => {});
    if (probe?.gizmo && !this.probeGizmos) {
      if (!this.probePivot.parent) this.scene.add(this.probePivot);
      const set = this.probeGizmos = new GizmoSet({ camera: this.camera, dom: this.renderer.domElement, scene: this.scene }, ["move", "rotate"], { pivot: this.probePivot, space: { move: "world", rotate: "local" } });
      set.on("dragging-changed", (_role, _control, e) => {
        this.controls.enabled = !e.value;
        if (this.probeDragging !== !!e.value) this.onGizmoDrag("probe", !!e.value);
        this.probeDragging = !!e.value;
        if (e.value && this.probe && !this.probeHeld) { this.probeHeld = { actor: this.probe.actor, playing: this.probe.actor.playback.playing }; this.probe.actor.playback.playing = false; }
        else if (!e.value) this.endProbeDrag();
      });
      // (a drag ends with the button let go wherever it is: the marker goes back to following the bone even if the gizmo missed it)
      window.addEventListener("pointerup", () => { if (this.probeDragging) { this.probeDragging = false; this.onGizmoDrag("probe", false); this.controls.enabled = true; this.endProbeDrag(); } });
      set.on("objectChange", () => this.probeMoved());
      set.exclusiveDrag(() => this.placeProbe());
    }
    if (probe?.system) {
      const actor = probe.actor, system = probe.system;
      this.probeParticles.sync(actor, [{ system, id: "qc-attachment", key: system, target: () => ({ actor, cp: () => this.probeFrame() ?? new THREE.Matrix4(), boxes: () => [] }) }]);
    }
    this.placeProbe();
  }
  private probe: { actor: Actor; frame: () => THREE.Matrix4 | null; local: () => THREE.Matrix4; gizmo: boolean; system: string | null; dragged: (local: THREE.Matrix4) => void } | null = null;
  private onProbeError: (error: unknown) => void = () => {};
  private readonly probePivot = new THREE.Object3D();
  private probeGizmos: GizmoSet | null = null;
  private probeHeld: { actor: Actor; playing: boolean } | null = null;
  /** The attachment's gizmo is being dragged (the marker then stays where the drag puts it, not on the bone). */
  private probeDragging = false;
  /** A small sphere and axes where the attachment is (its X red, forward; Z blue, up), drawn over everything. */
  private readonly probeMarker = (() => {
    const g = new THREE.Group();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc857, depthTest: false, transparent: true }));
    const axes = new THREE.AxesHelper(4);
    (axes.material as THREE.Material).depthTest = false;
    dot.renderOrder = axes.renderOrder = 1100;
    g.add(dot, axes);
    g.visible = false;
    g.userData.noShadow = true;
    return g;
  })();
  private endProbeDrag() {
    const held = this.probeHeld;
    this.probeHeld = null;
    if (held) held.actor.playback.playing = held.playing;
  }
  /** The attachment's frame in the character's particle space (its bone's times its own), or null. */
  private probeFrame(): THREE.Matrix4 | null {
    const bone = this.probe?.frame();
    return bone ? bone.clone().multiply(this.probe!.local()) : null;
  }
  private placeProbe() {
    const p = this.probe, at = p ? this.probeFrame() : null;
    const world = p && at ? p.actor.particleRootFrame().multiply(at) : null;
    if (world && !this.probeDragging) {
      world.decompose(this.probePivot.position, this.probePivot.quaternion, this.probePivot.scale);
      this.probePivot.scale.set(1, 1, 1);
      this.probePivot.updateMatrixWorld(true);
    }
    if (!this.probeMarker.parent) this.scene.add(this.probeMarker);
    const on = !!world && !!p?.gizmo;
    // (the marker, its dot and axes, only while it is being moved: otherwise the particle shows where it is, or nothing does)
    this.probeMarker.visible = on;
    if (world) { this.probeMarker.position.copy(this.probePivot.position); this.probeMarker.quaternion.copy(this.probePivot.quaternion); }
    this.probeGizmos?.show("move", on, this.probePivot);
    this.probeGizmos?.show("rotate", on, this.probePivot);
  }
  private probeMoved() {
    const p = this.probe, bone = p?.frame();
    if (!p || !bone) return;
    // (the pivot back in the bone's space: (root · bone)⁻¹ · pivot)
    const boneWorld = p.actor.particleRootFrame().multiply(bone);
    const pivot = new THREE.Matrix4().compose(this.probePivot.position, this.probePivot.quaternion, new THREE.Vector3(1, 1, 1));
    const local = boneWorld.invert().multiply(pivot);
    // (a scaled character's bone scales the offset: the pivot's own scale is taken off the turn)
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    local.decompose(pos, q, sc);
    p.dragged(new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)));
    this.probeMarker.position.copy(this.probePivot.position); this.probeMarker.quaternion.copy(this.probePivot.quaternion);
  }

  /** Puts the move and rotate gizmo on a character's hat or taunt effect (null: takes it away). */
  editEffectPlacement(actor: Actor | null, kind: "hat" | "taunt" = "hat") {
    this.effectEdit = actor ? { actor, kind } : null;
    if (actor && !this.effectGizmos) {
      if (!this.effectPivot.parent) this.scene.add(this.effectPivot);
      const set = this.effectGizmos = new GizmoSet({ camera: this.camera, dom: this.renderer.domElement, scene: this.scene }, ["move", "rotate"], { pivot: this.effectPivot, space: { move: "world", rotate: "local" } });
      set.on("dragging-changed", (_role, _control, e) => { this.controls.enabled = !e.value; this.onGizmoDrag("effect", !!e.value); });
      set.on("objectChange", (role) => this.effectGizmoMoved(role));
      set.exclusiveDrag(() => this.showEffectGizmo());
    }
    this.showEffectGizmo();
  }
  private showEffectGizmo() {
    const on = !!this.effectEdit && !!this.effectBase();
    this.effectGizmos?.show("move", on, this.effectPivot);
    this.effectGizmos?.show("rotate", on, this.effectPivot);
  }
  /** Where the game puts the effect being placed, in the view (its control point before it is moved by hand), and its entry. */
  private effectBase() {
    const edit = this.effectEdit;
    const entry = edit ? this.unusualEffects.get(edit.actor) : undefined;
    const base = entry?.effect?.baseFrame(edit!.kind);
    return edit && entry && base ? { edit, entry, base, root: edit.actor.particleRootFrame() } : null;
  }
  private placeEffectGizmo() {
    if (!this.effectEdit) return;
    const b = this.effectBase();
    const shown = !!this.effectGizmos?.controls.move?.enabled;
    if (!!b !== shown) this.showEffectGizmo();
    if (!b || this.effectGizmos?.dragging) return;
    const s = b.entry.settings, hat = b.edit.kind === "hat";
    const cp = b.base.clone();
    placeByHand(cp, hat ? s.hatOffset : s.tauntOffset, hat ? s.hatRotation : s.tauntRotation);
    const world = b.root.clone().multiply(cp);
    const scale = new THREE.Vector3();
    world.decompose(this.effectPivot.position, this.effectPivot.quaternion, scale);
    this.effectPivot.scale.set(1, 1, 1);
    this.effectPivot.updateMatrixWorld(true);
  }
  private effectGizmoMoved(role: string) {
    const b = this.effectBase();
    if (!b) return;
    const s = b.entry.settings, hat = b.edit.kind === "hat";
    const offset = [...((hat ? s.hatOffset : s.tauntOffset) ?? [0, 0, 0])] as [number, number, number];
    let rotation = [...((hat ? s.hatRotation : s.tauntRotation) ?? [0, 0, 0])] as [number, number, number];
    const toCharacter = b.root.clone().invert();
    if (role === "move") {
      // (where the pivot is, in the character's space, less where the game puts it)
      const at = this.effectPivot.position.clone().applyMatrix4(toCharacter), from = new THREE.Vector3().setFromMatrixPosition(b.base);
      offset[0] = +(at.x - from.x).toFixed(2); offset[1] = +(at.y - from.y).toFixed(2); offset[2] = +(at.z - from.z).toFixed(2);
    } else {
      // (the turn in the character's axes that takes the game's orientation to the pivot's: R = root⁻¹ · pivot · base⁻¹)
      const rootQ = new THREE.Quaternion(), baseQ = new THREE.Quaternion(), v = new THREE.Vector3();
      b.root.decompose(v, rootQ, new THREE.Vector3()); b.base.decompose(v, baseQ, new THREE.Vector3());
      const turn = rootQ.invert().multiply(this.effectPivot.quaternion).multiply(baseQ.invert());
      const e = new THREE.Euler().setFromQuaternion(turn, "XYZ");
      rotation = [e.x, e.y, e.z].map((r) => +THREE.MathUtils.radToDeg(r).toFixed(2)) as [number, number, number];
    }
    if (hat) { s.hatOffset = offset; s.hatRotation = rotation; } else { s.tauntOffset = offset; s.tauntRotation = rotation; }
    this.onEffectPlaced(b.edit.actor, b.edit.kind, offset, rotation);
  }

  unusualUsesNativeSilver(actor: Actor) { return this.unusualEffects.get(actor)?.effect?.nativeSilver ?? false; }

  clearWeaponEffects(actor: Actor) {
    this.weaponEffects.get(actor)?.effect?.dispose(); this.weaponEffects.delete(actor);
    for(const effect of this.storedWeaponEffects.get(actor) ?? []) effect.dispose();this.storedWeaponEffects.delete(actor);this.healingTargets.delete(actor);
  }
  freezeWeaponEffects(actor:Actor) {
    for(const effect of [this.weaponEffects.get(actor)?.effect,...(this.storedWeaponEffects.get(actor) ?? [])]) effect?.freeze();
    if(!this.snapshotWeaponEffects(actor)) this.clearWeaponEffects(actor);
  }
  hasFrozenWeaponEffects(actor:Actor) {return this.weaponEffects.get(actor)?.effect?.isFrozen === true || this.storedWeaponEffects.get(actor)?.some(e=>e.isFrozen) === true;}
  snapshotWeaponEffects(actor:Actor) {
    const snapshots=[this.weaponEffects.get(actor)?.effect,...(this.storedWeaponEffects.get(actor) ?? [])].flatMap(e=>{const s=e?.snapshot();return s?[s]:[];});
    if(!snapshots.length) return;
    return {nodes:snapshots.flatMap(s=>s.nodes),shellModel:snapshots.find(s=>s.shells.length)?.shellModel ?? "",shells:snapshots.flatMap(s=>s.shells.map(shell=>({...shell,model:shell.model ?? s.shellModel}))),projectiles:snapshots.flatMap(s=>s.projectiles ?? [])};
  }
  retireWeaponEffects(actor:Actor) {
    const effect=this.weaponEffects.get(actor)?.effect;effect?.setFiring(false);
    if(effect) this.storedWeaponEffects.set(actor,[...(this.storedWeaponEffects.get(actor) ?? []),effect]);this.weaponEffects.delete(actor);this.healingTargets.delete(actor);
  }
  async restoreWeaponEffects(actor:Actor,snapshot:Parameters<typeof WeaponEffects.restore>[1],loadShell:ShellLoader) {
    if(!this.actorList.includes(actor)) return;
    this.clearWeaponEffects(actor);
    const entry={effect:null as WeaponEffects|null};this.weaponEffects.set(actor,entry);
    try {
      const effect=await WeaponEffects.restore(actor,snapshot,loadShell,this.mats);
      if(this.weaponEffects.get(actor)!==entry) effect.dispose();else {entry.effect=effect;this.bindViewmodel(actor,effect);}
    } catch(error) {if(this.weaponEffects.get(actor)===entry) this.clearWeaponEffects(actor);throw error;}
  }
  async prepareWeaponEffects(actor: Actor, profile: WeaponProfile, loadShell: ShellLoader, floor: number, report: (what: string) => void = () => {}) {
    const stage=(what:string)=>{this.weaponStages.set(actor,what);report(what);};
    this.retireWeaponEffects(actor);
    const stored=this.storedWeaponEffects.get(actor),index=stored?.findIndex(e=>e.profile?.itemId===profile.itemId && e.pyrovision===pyrovision()) ?? -1;
    if(stored && index>=0) {this.weaponEffects.set(actor,{effect:stored.splice(index,1)[0]});return;}
    const entry = {effect:null as WeaponEffects|null}; this.weaponEffects.set(actor,entry);
    stage("loading the hit reactions' hitboxes and physics");
    await this.reactionSystem().prepare(loadShell);
    this.warmConditionParticles(profile);
    if(this.weaponEffects.get(actor)!==entry) return;
    if(!actor.particleCosmetic(profile.itemId)) { stage(`the weapon's model (item ${profile.itemId}) is not on the character`); return; }
    stage("loading the weapon's model, particles and projectiles");
    const effect = await WeaponEffects.create(actor,profile,loadShell,this.mats,floor,this.projectileBounds(floor),{
      hit:(start,end)=>{
        const hit=this.reactionSystem().trace(actor,start,end);
        // a prop in the way stops it first when it is nearer than what it hits
        const prop=this.propHit(start,end);
        if(prop && (!hit || prop.distance<start.distanceTo(hit.point))){this.propShove(prop,end.clone().sub(start).normalize(),400);return prop.source;}
        // a projectile hurts what it hits (jars do no damage, only wet): its damage at the distance it was fired from
        const hurt=profile.hurt;
        // (a rocket or a grenade that hits someone bursts on him: its blast does the damage, all of it to him, see blast)
        if(hit && hurt?.kind==="blast")this.directHits.set(actor,{victim:hit.actor,at:performance.now()});
        else if(hit && hurt && hurt.kind!=="none" && profile.projectile?.kind!=="jar" && this.hitReactionsEnabled){
          const dir=end.clone().sub(start).normalize(),from=this.centreOf(actor).distanceTo(this.centreOf(hit.actor));
          // a flare sets him alight (DMG_IGNITE: 7.5 s more afterburn, up to 10; a Pyro's only a moment), and one that hits someone already
          // burning crits, but the Detonator's and the Scorch Shot's mini-crit and the Manmelter's never (CTFProjectile_Flare::Explode)
          let flareHit=1;
          if(profile.projectile?.kind==="flare"){
            const type=profile.projectile.flareType ?? 0,burning=!!hit.actor.conditions.burning;
            if(burning) flareHit=type===0 ? 3 : type===1 || type===3 ? 1.35 : 1;
            if(!hit.actor.conditions.uber){
              const pyro=/pyro/i.test(hit.actor.particleModel?.path ?? ""),left=this.conditionTimers.get(hit.actor)?.get("burning") ?? 0;
              this.addTimedCondition(hit.actor,"burning",pyro ? 0.25 : Math.min(10,left+7.5));
            }
          }
          this.hurtActor(hit.actor,rangeDamage(hurt.damage,from,hurt)*flareHit,{kind:"generic",direction:dir,point:hit.point,force:dir.clone().multiplyScalar(BULLET_FORCE),bone:hit.bone,floor,group:this.reactionSystem().hitGroup(hit.actor,hit.box),attacker:actor});
        }
        return hit?.point ?? null;
      },
      // the Huntsman's arrow: 50 to 120 by how long it was drawn (CTFCompoundBow::GetProjectileDamage), three times on the head (a headshot
      // crit); the Crusader's Crossbow's bolt its script's damage
      arrow:(start,end,direction,model)=>this.reactionSystem().arrowStrike(actor,start,end,direction,model,floor,()=>this.projectileBounds(floor),(hit)=>{
        const hurt=profile.hurt;if(!hurt)return true;
        const charge=this.lastCharge.get(actor) ?? 0,base=hurt.kind==="arrow"?(hurt.damage/50)*(50+70*Math.min(1,charge)):hurt.damage;
        const head=this.reactionSystem().hitGroup(hit.actor,hit.box)===1 && hurt.kind==="arrow";
        const dir=direction.clone().normalize();
        return this.hurtActor(hit.actor,head?base*3:base,{kind:"generic",direction:dir,point:hit.point,force:dir.clone().multiplyScalar(BULLET_FORCE),bone:hit.bone,floor,blood:false,group:this.reactionSystem().hitGroup(hit.actor,hit.box),attacker:actor});
      }),
      explosion:(position,radius)=>{this.onWeaponExplosion(actor,position.clone().applyMatrix4(SOURCE_TO_VIEWER),profile);this.propSim?.world.blast(position.clone().applyMatrix4(SOURCE_TO_VIEWER),radius);this.blast(actor,position,radius,profile,floor,loadShell);},
      world:()=>this.projectileWorld(),
      scorch:(point,normal)=>this.scorch(point,normal),
      flare:(position,character)=>this.onFlareImpact(actor,position.clone().applyMatrix4(SOURCE_TO_VIEWER),profile,character),
      splash:(position,radius)=>this.soak(actor,position,radius,profile.weaponClass==="tf_weapon_jar_milk" ? "milk" : "urine"),
    },stage);
    if (this.weaponEffects.get(actor)!==entry) effect.dispose(); else {entry.effect=effect;this.bindViewmodel(actor,effect);stage("ready");}
  }
  /** The weapon's drawn effects come from the first-person hands' weapon while they show it (see WeaponEffects.viewmodel). */
  private bindViewmodel(actor:Actor,effect:WeaponEffects) {
    effect.viewmodel=()=>this.viewmodelShown && this.firstPersonActor===actor ? this.viewmodelActor() : null;
  }
  /** Starts the particle helpers of the conditions a weapon causes before it first does, so a burst or a flame never waits for them. */
  private warmConditionParticles(profile:WeaponProfile) {
    if(profile.projectile?.kind==="jar") this.conditionParticles.warm(profile.weaponClass==="tf_weapon_jar_milk" ? "peejar_drips_milk" : "peejar_drips",2);
    else if(profile.weaponClass==="tf_weapon_flamethrower") for(const system of ["burningplayer_red","burningplayer_blue"]) this.conditionParticles.warm(system,1);
  }
  // --- the physics of the props in play mode ---
  private propSim: import("../props/propSim").PropSim | null = null;
  /** The map's physics props as bodies (set by the map): see startProps. */
  mapPhysicsProps: (() => import("../props/propSim").OtherBody[]) | null = null;
  private propSimToken = 0;
  /** Starts the physics of the props (those with collision); they are put back by `stopProps`. */
  async startProps() {
    this.stopProps();
    const token = ++this.propSimToken;
    const { PropSim } = await import("../props/propSim");
    const floor = this.actorList.reduce((y, a) => Math.min(y, a.floorY), Infinity);
    // the map's physics props (prop_physics: the bottles on a shelf) fall and are shot about too, standing on the map's own floors
    const others = this.world?.visible ? this.mapPhysicsProps?.() ?? [] : [];
    const ground = this.world?.visible && this.worldRaycast ? (p: THREE.Vector3) => this.worldRaycast!(p, new THREE.Vector3(0, -1, 0), 4096)?.point.y ?? null : null;
    const sim = await PropSim.start(this.actorList, Number.isFinite(floor) ? floor : 0, others, ground);
    if (this.world?.visible && this.worldRaycast) sim.world.sweep = (from, to) => {
      const way = to.clone().sub(from), len = way.length();
      const hit = len > 1e-6 ? this.worldRaycast!(from, way.divideScalar(len), len) : null;
      return hit ? { point: hit.point, normal: hit.normal } : null;
    };
    if (token !== this.propSimToken) return;
    this.propSim = sim.size ? sim : null;
  }
  /** Ends it: every prop goes back where it was. */
  stopProps() {
    this.propSimToken++;
    this.propSim?.restore();
    this.propSim = null;
  }
  /** What the props make of a segment in Source space: the nearest prop it goes through (the point in Source space), or null. */
  private propHit(start: THREE.Vector3, end: THREE.Vector3) {
    const sim = this.propSim;
    if (!sim) return null;
    const hit = sim.world.raycast(start.clone().applyMatrix4(SOURCE_TO_VIEWER), end.clone().applyMatrix4(SOURCE_TO_VIEWER));
    return hit ? { ...hit, source: hit.point.clone().applyMatrix4(VIEWER_TO_SOURCE) } : null;
  }
  /** A shove of `strength` (kg * units/s) at a prop where a segment hit it. */
  private propShove(hit: NonNullable<ReturnType<Viewer["propHit"]>>, direction: THREE.Vector3, strength: number) {
    this.propSim?.world.impulse(hit.body, hit.point, direction.clone().transformDirection(SOURCE_TO_VIEWER).multiplyScalar(strength));
  }
  /**
   * Where the player (feet at `position`, in viewer space) ends up for the props in the way: pushed out of them, and they are pushed. Null
   * when there is nothing to push against.
   */
  collidePlayer(position: THREE.Vector3, velocity: THREE.Vector3): THREE.Vector3 | null {
    let at = this.propSim ? this.propSim.world.pushOut(position, 22, 82, velocity) : null;
    // a map's walls: kept a player's half width (24) from what is ahead at the knees and the chest, sliding along it
    if (this.world?.visible && this.worldRaycast) {
      const p = (at ?? position).clone();
      const flat = new THREE.Vector3(velocity.x, 0, velocity.z);
      if (flat.lengthSq() > 1e-6) {
        flat.normalize();
        let moved = false;
        for (const h of [24, 60]) {
          const from = p.clone().add(new THREE.Vector3(0, h, 0)).addScaledVector(flat, -24);
          const hit = this.worldRaycast(from, flat, 48);
          if (!hit || Math.abs(hit.normal.y) > 0.7) continue;
          const n = new THREE.Vector3(hit.normal.x, 0, hit.normal.z).normalize();
          const gap = new THREE.Vector3().subVectors(p.clone().setY(hit.point.y), hit.point).dot(n);
          if (gap < 24) { p.addScaledVector(n, 24 - gap); moved = true; }
        }
        if (moved) at = p;
      }
    }
    return at;
  }

  /** With a map: how high its floor is under a point (view units; looked for from a step above `y` down), or null (no map, nothing under). */
  groundAt(x: number, y: number, z: number): number | null {
    if (!this.world?.visible || !this.worldRaycast) return null;
    const hit = this.worldRaycast(new THREE.Vector3(x, y + 20, z), new THREE.Vector3(0, -1, 0), 8192);
    return hit ? hit.point.y : null;
  }

  /** The splash of a drink at the can (the lunchbox's `drink_spray` attachment). */
  drinkSplash(actor: Actor) { this.weaponEffects.get(actor)?.effect?.splash(); }
  /** How far each character's weapon effects got in being made (for the status line when a shot does nothing). */
  private readonly weaponStages = new Map<Actor,string>();
  /** How far each character's last charged shot was drawn (0..1: the Huntsman's arrow), for its damage when it lands. */
  private readonly lastCharge=new Map<Actor,number>();
  /** `sniper`: a sniper rifle's charged damage (50..150) and whether it may headshot (scoped long enough). */
  fireWeapon(actor: Actor,direction?:THREE.Vector3,charge=0,sniper?:{damage:number;headshots:boolean},aim?:{minigunSpin?:number}) {
    // (crit boosted: a critical shot, its projectile's crit trail, its tracer's)
    const effect=this.weaponEffects.get(actor)?.effect;effect?.shot(direction,charge,actor.conditions.crit);this.lastCharge.set(actor,charge);
    if(!effect) projectileReport(`no weapon effects to fire (${this.weaponEffects.has(actor) ? this.weaponStages.get(actor) ?? "being made" : "none made"})`);
    if(effect?.profile?.weaponClass==="tf_weapon_flamethrower" && direction)this.igniteAlong(actor,effect.muzzlePosition,direction,effect.profile.hurt?.damage ?? 0,!!effect.profile.spells?.fire);
    if(effect?.profile?.hitscan && direction){
      const muzzle=effect.muzzlePosition;if(!muzzle)return;
      const profile=effect.profile,hurt=profile.hurt;
      // (the bullets leave from the eyes, Weapon_ShootPosition, as FX_FireBullets fires them; the tracer from the muzzle)
      const root=SOURCE_TO_VIEWER.clone().invert().multiply(actor.particleRootFrame());
      const eye=actor.eyeFrame();
      const start=eye ? new THREE.Vector3().setFromMatrixPosition(root.multiply(eye)) : muzzle;
      // each bullet of the shot on its own way (FX_FireBullets: the spread about the aim; a sniper rifle has none)
      const bullets=hurt && hurt.kind!=="sniper" ? Math.max(1,Math.round(hurt.bullets)) : 1;
      const now=performance.now()/1000,last=this.lastShots.get(actor);
      const sameGun=last?.item===profile.itemId;
      const state={sinceLastShot:sameGun ? now-last.at : Infinity,consecutive:sameGun ? last.consecutive : 0,healthFraction:this.healthOf(actor)/(this.maxHealthOf(actor) ?? 125),minigunSpin:aim?.minigunSpin,fixedSpreads:this.fixedWeaponSpreads};
      const ways=profile.spread ? bulletDirections(direction,bullets,profile.spread,state) : Array.from({length:bullets},()=>direction.clone().normalize());
      this.lastShots.set(actor,{item:profile.itemId,at:now,consecutive:state.consecutive+1});
      const range=profile.range ?? 8192;
      // what each bullet does to a character, added up (the game's CDmgAccumulator): one hurt for all that struck him
      const sounds:{name:string;at:THREE.Vector3}[]=[];
      const struck=new Map<Actor,{amount:number;force:THREE.Vector3;point:THREE.Vector3;bone:number|undefined;group:number;direction:THREE.Vector3}>();
      for(const way of ways){
        // the map stops the bullet first (and keeps its hole); with no map, the floor does
        const wall=this.worldHit(start,way,range) ?? this.floorHit(start,way,range);
        const reach=wall ? wall.distance : range,far=start.clone().addScaledVector(way,reach);
        const hit=this.hitReactionsEnabled ? this.reactionSystem().trace(actor,start,far) : null;
        // (a tracer for every other bullet: m_iTracerFreq 2, a minigun's 4)
        const traced=this.tracerCount++ % (profile.weaponClass==="tf_weapon_minigun" ? 4 : 2)===0;
        // a prop in the way takes the bullet when it is nearer than a character
        const prop=this.propHit(start,far);
        if(prop && (!hit || prop.distance<start.distanceTo(hit.point))){this.propShove(prop,way,700/bullets);if(traced)effect.tracer(way,prop.source,reach,actor.conditions.crit);continue;}
        // a body lying nearer takes it (it jerks, and bleeds)
        const corpse=this.hitReactionsEnabled ? this.reactionSystem().traceCorpse(start,far) : null;
        if(corpse && (!hit || corpse.distance<start.distanceTo(hit.point)) && (!prop || corpse.distance<prop.distance)){this.reactionSystem().shoveCorpse(corpse.actor,corpse.bone,way,corpse.point);if(traced)effect.tracer(way,corpse.point,reach,actor.conditions.crit);continue;}
        if(hit && this.hitReactionsEnabled){
          // each bullet at its damage for the distance; a sniper rifle its charge, three times on a scoped headshot (CTFSniperRifle: crits
          // from the head once zoomed for TF_WEAPON_SNIPERRIFLE_NO_CRIT_AFTER_ZOOM_TIME)
          if(hurt && hurt.kind!=="none"){
            const from=this.centreOf(actor).distanceTo(this.centreOf(hit.actor));
            const group=this.reactionSystem().hitGroup(hit.actor,hit.box);
            let amount:number;
            if(hurt.kind==="sniper"){const s=sniper ?? {damage:50,headshots:false};amount=Math.max(50,s.damage)*(hurt.damage/50);if(s.headshots && group===1)amount*=3;}
            else amount=rangeDamage(hurt.damage,from,hurt);
            const was=struck.get(hit.actor),force=way.clone().multiplyScalar(BULLET_FORCE);
            if(was){was.amount+=amount;was.force.add(force);}
            else struck.set(hit.actor,{amount,force,point:hit.point,bone:hit.bone,group,direction:way});
          }
        }
        else if(wall) this.bulletHole(wall.point,wall.normal,wall.surface,sounds,way);
        if(traced)effect.tracer(way,hit?.point ?? wall?.point ?? null,reach,actor.conditions.crit);
      }
      for(const [victim,s] of struck)this.hurtActor(victim,s.amount,{kind:"generic",direction:s.direction,point:s.point,force:s.force,bone:s.bone,floor:this.floorLevel(),group:s.group,attacker:actor});
    }
  }
  /** Each character's last shot with a gun (for its spread: CTFWeaponBaseGun's m_flLastFireTime and m_iConsecutiveShots). */
  private readonly lastShots=new Map<Actor,{item:number;at:number;consecutive:number}>();
  private tracerCount=0;
  /**
   * tf_use_fixed_weaponspreads: off, as the game has it offline, on community servers and in Casual (only competitive matches and
   * Mannpower turn it on): a shotgun's pellets scatter at random; a weapon with a fixed pattern of its own (the Panic Attack) keeps it.
   */
  private readonly fixedWeaponSpreads=false;
  /**
   * What a flamethrower sets alight: the flame manager traces a box of tf_flamethrower_boxsize (12) along the stream out to
   * tf_flamethrower_maxdamagedist (350). Burning lasts the initial afterburn (3 s) after the last touch; a Pyro shows it for a
   * moment only, because Pyros do not burn persistently (CTFPlayerShared::Burn).
   */
  /**
   * A blast's damage to who it reaches (CTFGameRules::RadiusDamage): the weapon's damage, half of it at the radius' edge, then the
   * attacker's distance as any hit (rockets and grenades); its push from the blast (CalculateExplosiveDamageForce). The first few bleed.
   */
  /** The character each one's last rocket or grenade struck (and when), for its blast to give him all of its damage. */
  private readonly directHits=new Map<Actor,{victim:Actor;at:number}>();
  private blast(owner:Actor,position:THREE.Vector3,radius:number,profile:WeaponProfile,floor:number,load:ShellLoader){
    const hurt=profile.hurt,damage=profile.projectile?.damage ?? hurt?.damage ?? 90;
    const reactions=this.reactionSystem(),from=this.centreOf(owner);
    // (the one it hit takes the full damage: CTFRadiusDamageInfo::ApplyToEntity, the inflictor's enemy is at distance 0)
    const direct=this.directHits.get(owner);this.directHits.delete(owner);
    const enemy=direct && performance.now()-direct.at<250 ? direct.victim : null;
    reactions.blastCorpses(position,radius,damage);
    reactions.blastVictims(owner,position,radius).forEach(({actor,direction,distance,centre},i)=>{
      const amount=blastDamage(damage,actor===enemy?0:Math.min(distance,radius),radius,from.distanceTo(centre),hurt ?? {distanceMod:true,noClose:false,variance:"rocket",sniper:false});
      this.hurtActor(actor,amount,{kind:"blast",direction,point:centre,force:direction.clone().multiplyScalar(blastForce(amount)),floor,load,blood:i<HitReactions.BLOOD_PER_EXPLOSION,attacker:owner});
    });
  }
  private readonly flameVictims:Actor[]=[];
  private igniteAlong(owner:Actor,start:THREE.Vector3|null,direction:THREE.Vector3,damage=0,green=false){
    // burning is damage: with Damage off nothing burns (like the bullets and the blades)
    if(!start || !this.hitReactionsEnabled)return;
    // the flame does not stop at the first character: everyone along the stream is set alight (the flame manager hits every player its box touches)
    for(const actor of this.reactionSystem().traceAll(owner,start,start.clone().addScaledVector(direction,350),12,this.flameVictims)){
      if(actor.conditions.uber)continue;
      this.addTimedCondition(actor,"burning",/pyro/i.test(actor.particleModel?.path ?? "") ? 0.25 : 3);
      if(green)this.greenBurning.add(actor);else this.greenBurning.delete(actor);
      // (and the flame's own damage, each flame its share of the weapon's damage a second; it does not bleed)
      if(damage>0)this.hurtActor(actor,damage,{kind:"generic",direction,force:direction.clone().normalize().multiplyScalar(200),floor:this.floorLevel(),blood:false,attacker:owner});
    }
  }
  /** A melee weapon's swing at its hit time: what it struck ("flesh" a character, "world" a prop; null nothing), for the sound of it. */
  meleeWeapon(actor:Actor,direction:THREE.Vector3,profile:WeaponProfile):"flesh"|"world"|"building"|null{
    if(!profile.melee)return null;
    const root=SOURCE_TO_VIEWER.clone().invert().multiply(actor.particleRootFrame());
    const eye=actor.eyeFrame() ?? new THREE.Matrix4().makeTranslation(0,0,68);
    const start=new THREE.Vector3().setFromMatrixPosition(root.clone().multiply(eye));
    const scale=Math.max(1,new THREE.Vector3().setFromMatrixScale(root).length()/Math.sqrt(3));
    const range=profile.melee.range*scale,hull=profile.melee.hull*scale;
    // the map in the way first (CTFWeaponBaseMelee::DoSwingTrace: a line, then the swing's hull: here a line and four at its edges)
    const wall=this.meleeWall(start,direction,range,hull);
    const end=start.clone().addScaledVector(direction,wall ? wall.distance : range),reactions=this.reactionSystem();
    const hit=this.hitReactionsEnabled ? reactions.trace(actor,start,end,0,undefined,true) ?? reactions.trace(actor,start,end,hull,undefined,true) : null;
    const prop=this.hitReactionsEnabled || this.propSim ? this.propHit(start,end) : null;
    if(prop && (!hit || prop.distance<start.distanceTo(hit.point))){this.propShove(prop,direction,1600);return "world";}
    // a body lying there: the blow moves it
    const corpse=this.hitReactionsEnabled ? reactions.traceCorpse(start,end,hull) : null;
    if(corpse && (!hit || corpse.distance<start.distanceTo(hit.point))){reactions.shoveCorpse(corpse.actor,corpse.bone,direction,corpse.point);return "flesh";}
    // a building: a teammate's wrench works on it (no harm done, its own sounds); else it is struck as metal (no blood, the world's sound)
    if(hit && isBuildingActor(hit.actor)){
      if(this.onBuildingStruck(actor,hit.actor,hit.point,profile)) return "building";
      const hurt=profile.hurt;
      this.hurtActor(hit.actor,hurt && hurt.kind!=="none"?hurt.damage:65,{kind:"melee",direction,point:hit.point,floor:this.floorLevel(),blood:false,attacker:actor});
      return "world";
    }
    // (a swing's damage is the weapon's, whatever the distance: DMG_CLUB has no distance modifier; its push tf_meleeattackforcescale's)
    if(hit){const hurt=profile.hurt;this.hurtActor(hit.actor,hurt && hurt.kind!=="none"?hurt.damage:65,{kind:"melee",direction,point:hit.point,force:direction.clone().normalize().multiplyScalar(MELEE_FORCE),bone:hit.bone,floor:this.floorLevel(),group:reactions.hitGroup(hit.actor,hit.box),attacker:actor});return "flesh";}
    // the map: UTIL_ImpactTrace( &trace, DMG_CLUB ), its decal (Impact.Concrete as the surface's game material makes it) and impact sound
    // (its debris as a bullet's: the same "Impact" effect, PerformCustomEffects; no ricochet, which is DMG_BULLET's alone)
    if(wall) this.bulletHole(wall.point,wall.normal,wall.surface,undefined,direction.clone().normalize(),true);
    return wall ? "world" : null;
  }
  /** Where a melee swing (Source space) meets the map: the nearest of a line and four along the edges of its hull; null with no map. */
  private meleeWall(start:THREE.Vector3,direction:THREE.Vector3,range:number,hull:number) {
    const dir=direction.clone().normalize(),right=new THREE.Vector3(dir.y,-dir.x,0);
    if(right.lengthSq()<1e-6) right.set(1,0,0); else right.normalize();
    const up=right.clone().cross(dir).normalize();
    let best:{point:THREE.Vector3;normal:THREE.Vector3;distance:number;surface?:MapSurface}|null=null;
    for(const [r,u] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) {
      const from=start.clone().addScaledVector(right,r*hull*0.5).addScaledVector(up,u*hull*0.5);
      const w=this.worldHit(from,dir,range);
      if(w && (!best || w.distance<best.distance)) best=w;
    }
    return best;
  }
  /** Where a line from a point (Source space) first meets the map, with the surface's normal (null: no map, or nothing within `range`). */
  private worldHit(start:THREE.Vector3,direction:THREE.Vector3,range:number):{point:THREE.Vector3;normal:THREE.Vector3;distance:number;surface?:MapSurface}|null {
    if(!this.world?.visible || !this.worldRaycast) return null;
    const toSource=SOURCE_TO_VIEWER.clone().invert();
    // (a shot: glass stops it too)
    const r=this.worldRaycast(start.clone().applyMatrix4(SOURCE_TO_VIEWER),direction.clone().normalize().transformDirection(SOURCE_TO_VIEWER),range,true);
    return r ? {point:r.point.clone().applyMatrix4(toSource),normal:r.normal.clone().transformDirection(toSource),distance:r.distance,surface:r.surface} : null;
  }
  /** With no map shown: where a line (Source space) meets the floor the characters stand on, as a hit on the map. */
  private floorHit(start:THREE.Vector3,direction:THREE.Vector3,range:number):{point:THREE.Vector3;normal:THREE.Vector3;distance:number;surface:"floor"}|null {
    if(this.world?.visible) return null;
    const way=direction.clone().normalize(),floor=this.floorLevel();
    if(way.z>=-1e-6 || start.z<=floor) return null;
    const t=(start.z-floor)/-way.z;
    return t<=range ? {point:start.clone().addScaledVector(way,t),normal:new THREE.Vector3(0,0,1),distance:t,surface:"floor"} : null;
  }
  /** The map's own particle systems (see MapParticles), while the map is shown. */
  mapParticles: MapParticles | null = null;
  /** How far a door of the map has moved (the view's space; see MapScene.doorOffset): the holes in it move with it. */
  doorOffset: ((index: number) => THREE.Vector3) | null = null;
  private readonly doorDecals: { layer: BloodDecals; door: number }[] = [];
  private doorOffsetSource(door: number): THREE.Vector3 {
    const v = this.doorOffset?.(door) ?? new THREE.Vector3();
    // (a direction from the view's space to Source's)
    return v.applyMatrix3(new THREE.Matrix3().setFromMatrix4(SOURCE_TO_VIEWER).invert());
  }
  /** Each frame: the doors' holes where their doors are now. */
  private moveDoorDecals() {
    for (const { layer, door } of this.doorDecals) {
      const o = this.doorOffsetSource(door);
      layer.group.matrix.copy(SOURCE_TO_VIEWER).multiply(new THREE.Matrix4().makeTranslation(o.x, o.y, o.z));
      layer.group.matrixWorldNeedsUpdate = true;
    }
  }
  /** The bullet holes in the map, a layer for each game material's decals (cleared with the map). */
  private readonly bulletHoles=new Map<string,BloodDecals>();
  /** What a raindrop falling at (x, z) of the view lands on: the map's first surface below `fromY`. */
  private readonly rainGround=(x:number,z:number,fromY:number)=>this.worldRaycast?.(new THREE.Vector3(x,fromY,z),new THREE.Vector3(0,-1,0),8192)?.point.y ?? null;
  /** Which layer each bullet hole went to, oldest first (for the shared limit). */
  private holeOrder:BloodDecals[]=[];
  /** What bullets knock off the map (see ImpactDebris). */
  private readonly impactDebris=new ImpactDebris();
  /**
   * The colour of a surface where a bullet struck it (Source space), as GetColorForSurface takes it: its texture's reflectivity in the
   * light there (gamma-space, 0-1); null: not known. Set by the map.
   */
  surfaceColor:((point:THREE.Vector3,normal:THREE.Vector3,surface:MapSurface|undefined)=>Promise<[number,number,number]|null>)|null=null;
  /**
   * A bullet's impact on the map (UTIL_ImpactTrace): the decal of what it struck (its surface's game material: Impact.Concrete, .Wood,
   * .Metal...; none on what the game leaves none) and its bullet impact sound, quieter the farther it is.
   */
  private bulletHole(point:THREE.Vector3,normal:THREE.Vector3,surface?:MapSurface|"floor",grouped?:{name:string;at:THREE.Vector3}[],way?:THREE.Vector3,club=false) {
    const world=this.world;
    // (the floor with no map: concrete, as the steps on it)
    void (surface==="floor" ? surfaceNamed("concrete") : surfaceOf(surface)).then(async(info)=>{
      if(this.world!==world) return;
      // what it knocks off the surface (PerformCustomEffects: flecks and dust, sparks on metal), in the surface's colour
      if(way){
        const tint=surface==="floor" || !this.surfaceColor ? null : await this.surfaceColor(point,normal,surface).catch(()=>null);
        if(this.world===world) this.impactDebris.impact(point,normal,way,info.material,tint ?? [0.5,0.5,0.5]);
      }
      // (TF's ImpactCallback: no impact sound farther than 1024 units from the view; the bullets of one shot sound as one: ImpactSoundGroup
      // leaves out an impact sound the same as one within 300 units of it; a ricochet three times in ten)
      const eye=this.camera.position.clone().applyMatrix4(SOURCE_TO_VIEWER.clone().invert());
      const near=eye.distanceToSquared(point)<1024*1024;
      const heard=grouped?.some(g=>g.name.toLowerCase()===info.bulletImpact.toLowerCase() && g.at.distanceToSquared(point)<300*300);
      if(near && !heard){
        grouped?.push({name:info.bulletImpact,at:point.clone()});
        void playSoundEntry(info.bulletImpact,Math.max(0,Math.min(1,1-(eye.distanceTo(point)-400)/2600)));
      }
      if(near && way && !club && Math.random()<0.3) void playSoundEntry("Bounce.Shrapnel",1);
      const materials=await impactDecalsOf(info.material);
      if(!materials.length || this.world!==world) return;
      // (on a door: a layer of its own that moves with it, the hole kept where it is on the door)
      const door=surface && surface!=="floor" && surface.door && surface.doorIndex!==undefined && surface.doorIndex>=0 && this.doorOffset ? surface.doorIndex : -1;
      const key=door>=0 ? `${info.material}|door${door}` : info.material;
      let layer=this.bulletHoles.get(key);
      if(!layer) {
        layer=new BloodDecals(()=>loadDecalAssets(materials),Math.random,R_DECALS);
        layer.group.name=`Bullet holes (${key})`;
        this.scene.add(layer.group);
        this.bulletHoles.set(key,layer);
        if(door>=0) this.doorDecals.push({layer,door});
      }
      const at=door>=0 ? point.clone().sub(this.doorOffsetSource(door)) : point;
      layer.add(at,normal);
      // (the engine keeps r_decals of them, 2048, whatever they are of: past that the oldest goes, with no time limit)
      this.holeOrder.push(layer);
      if(this.holeOrder.length>R_DECALS) this.holeOrder.shift()!.dropOldest();
    });
  }
  /** A scorch mark (the game's "Scorch" decals) where a blast was, on the surface at `point` (Source space) facing `normal`. */
  private scorch(point:THREE.Vector3,normal:THREE.Vector3) {
    const world=this.world;
    void decalGroup("Scorch").then((materials)=>{
      if(!materials.length || this.world!==world) return;
      let layer=this.bulletHoles.get("#scorch");
      if(!layer) {
        layer=new BloodDecals(()=>loadDecalAssets(materials),Math.random,R_DECALS);
        layer.group.name="Scorch marks";
        this.scene.add(layer.group);
        this.bulletHoles.set("#scorch",layer);
      }
      layer.add(point,normal);
      // (one of the engine's r_decals, with the bullet holes)
      this.holeOrder.push(layer);
      if(this.holeOrder.length>R_DECALS) this.holeOrder.shift()!.dropOldest();
    });
  }
  /** A projectile of a character's weapon burst (in the view's space): for the sound of it. */
  /** A projectile bursts: the character that fired it, where, and the weapon it came from (still in the air after it was put away). */
  onWeaponExplosion: (actor: Actor, position: THREE.Vector3, profile: WeaponProfile) => void = () => {};
  /** A flare went out: on the world (its weapon's ExplosionSound, with its impact effect) or on a character (TFPlayer.FlareImpact). */
  onFlareImpact: (actor: Actor, position: THREE.Vector3, profile: WeaponProfile, character: boolean) => void = () => {};
  private readonly healingTargets=new Map<Actor,Actor>();
  healWeapon(actor:Actor,direction:THREE.Vector3,attack:boolean) {
    const effect=this.weaponEffects.get(actor)?.effect,profile=effect?.profile?.healing;
    if(!effect || !profile || !attack) {effect?.setHealingTarget(null);this.healingTargets.delete(actor);return false;}
    const source=effect.muzzlePosition;if(!source) return false;
    const origin=source.clone().applyMatrix4(SOURCE_TO_VIEWER),aim=direction.clone().transformDirection(SOURCE_TO_VIEWER);
    const boxes=new Map<Actor,THREE.Box3>();
    const box=(other:Actor)=>{let value=boxes.get(other);if(!value){value=other.computeBounds(new THREE.Box3());boxes.set(other,value);}return value;};
    const visible=(other:Actor) => {
      const center=box(other).getCenter(new THREE.Vector3());
      const ray=new THREE.Ray(origin,center.clone().sub(origin).normalize()),distance=center.distanceTo(origin);
      return !this.actorList.some(blocker=>blocker!==actor && blocker!==other && (()=>{
        const hit=ray.intersectBox(box(blocker),new THREE.Vector3());
        return !!hit && hit.distanceTo(origin)<distance;
      })());
    };
    let target=this.healingTargets.get(actor);
    if(target && this.reactions?.has(target))target=undefined;
    if(target && (!this.actorList.includes(target) || target.particleTeam!==actor.particleTeam || box(target).distanceToPoint(origin)>profile.range*1.2 || !visible(target))) target=undefined;
    if(!target) {
      const ray=new THREE.Ray(origin,aim);let nearest=profile.range;
      for(const other of this.characters()) {
        if(other===actor || this.reactions?.has(other)) continue;
        const point=ray.intersectBox(box(other),new THREE.Vector3());
        if(point && point.distanceTo(origin)<nearest) {target=other.particleTeam===actor.particleTeam ? other : undefined;nearest=point.distanceTo(origin);}
      }
    }
    if(target) {this.healingTargets.set(actor,target);const position=new THREE.Vector3().setFromMatrixPosition(target.particleRootFrame()).applyMatrix4(SOURCE_TO_VIEWER.clone().invert());position.z+=50;effect.setHealingTarget(position);return true;}
    effect.setHealingTarget(null);this.healingTargets.delete(actor);return false;
  }
  detonateWeapon(actor:Actor,direction:THREE.Vector3) {for(const effect of [this.weaponEffects.get(actor)?.effect,...(this.storedWeaponEffects.get(actor) ?? [])]) effect?.detonate(direction);}
  /**
   * The map's solid world, set by the tab once it is read (view space): where a box swept along a segment first meets it, and the normal
   * there. Until then the map's drawn surfaces are used.
   */
  /** `startSolid`: the box was in the map where it started (the point is its start). */
  worldTrace: ((start: THREE.Vector3, end: THREE.Vector3, radius: number) => { point: THREE.Vector3; normal: THREE.Vector3; startSolid?: boolean } | null) | null = null;
  /** The world for what flies, in its axes (Source's, x forward and z up): null with no map in the scene. */
  private projectileWorld() {
    if(!this.world?.visible || (!this.worldTrace && !this.worldRaycast)) return null;
    const toView=SOURCE_TO_VIEWER,toSource=this.sourceFromView ??= SOURCE_TO_VIEWER.clone().invert();
    const a=new THREE.Vector3(),b=new THREE.Vector3(),dir=new THREE.Vector3();
    return (start:THREE.Vector3,end:THREE.Vector3,radius:number)=>{
      a.copy(start).applyMatrix4(toView);b.copy(end).applyMatrix4(toView);
      let hit:{point:THREE.Vector3;normal:THREE.Vector3;startSolid?:boolean}|null=null;
      if(this.worldTrace) hit=this.worldTrace(a,b,radius);
      else {
        const len=dir.subVectors(b,a).length();if(len<1e-6)return null;
        const r=this.worldRaycast!(a,dir.divideScalar(len),len);
        if(r) hit={point:r.point,normal:r.normal};
      }
      return hit ? {point:hit.point.clone().applyMatrix4(toSource),normal:hit.normal.clone().transformDirection(toSource),startSolid:hit.startSolid} : null;
    };
  }
  private sourceFromView: THREE.Matrix4 | null = null;
  private projectileBounds(floor:number) {
    const bounds=new THREE.Box3();for(const a of this.actorList) bounds.union(a.computeBounds(new THREE.Box3()));
    bounds.applyMatrix4(SOURCE_TO_VIEWER.clone().invert()).expandByScalar(2048);bounds.min.z=floor;return bounds;
  }
  /** The flamethrower's compression blast of a character: its puff at the muzzle. */
  airblastWeapon(actor: Actor) {this.weaponEffects.get(actor)?.effect?.airblast();}
  setWeaponFiring(actor: Actor, firing: boolean) {this.weaponEffects.get(actor)?.effect?.setFiring(firing,actor.conditions.crit);}

  /** Distance between neighbouring characters; repositions all of them. */
  setSpacing(units: number) {
    this.spacing = units;
    for (const [actor, slot] of this.slots) if (!this.placed.has(actor)) actor.setPlacement(this.slotX(slot), this.rowY(this.slotX(slot)), 0, actor.yaw);
    this.frame(false);
  }

  /**
   * How high a character of the row stands at `x`: on the scene's floor (0), or with a map on the map's floor there (a player stands on
   * the ground, he does not float over a floor lower than the scene's).
   */
  private rowY(x: number): number {
    return this.mapShown ? this.groundUnder(x, 0, 0) : 0;
  }

  /** The characters of the row stand on the ground again (a map came or went). */
  groundRow() {
    for (const [actor, slot] of this.slots) if (!this.placed.has(actor)) actor.setPlacement(actor.offset.x, this.rowY(this.slotX(slot)), actor.offset.z, actor.yaw);
  }

  /** The character gizmo is a move gizmo with a rotation ring (about the vertical axis) around the same pivot. */
  private buildEntityGizmo() {
    this.scene.add(this.entityPivot);
    const set = new GizmoSet({ camera: this.camera, dom: this.renderer.domElement, scene: this.scene }, ["move", "rotate", "scale", "view", "viewMove"], { pivot: this.entityPivot, worldScale: true });
    this.entityGizmos = set;
    this.entityMove = set.controls.move!;
    this.entityRotate = set.controls.rotate!;
    this.entityScale = set.controls.scale!;
    this.entityView = set.controls.view!;
    this.entityViewMove = set.controls.viewMove!;
    set.on("dragging-changed", (role, control, e) => {
      this.controls.enabled = !e.value;
      this.entityDrag = e.value ? { role, control, grab: null } : null;
      this.updateHints();
      if (e.value && this.gizmoActor) {
        this.beginEntityEdit(this.gizmoActor);
        this.beginGroupDrag();
      } else if (!e.value) { this.groupDrag = null; this.finishEntityEdit(true); this.frame(false); }
    });
    set.on("objectChange", () => this.applyEntityGizmo());
    set.exclusiveDrag(() => this.applyEntityParts());
    this.installEntityHotkeys();
  }

  /** What the gizmos did to the pivot (move, any of the three rings, the ring about the line of sight, scale) is the character's placement. */
  private applyEntityGizmo() {
    const a = this.gizmoActor;
    if (!a) return;
    if (this.shiftHeld) this.snapDragToGround();
    const ground = this.shiftHeld && (this.entityDrag?.role === "move" || this.entityDrag?.role === "viewMove");
    if (this.groupDrag) { this.applyGroupDrag(this.groupDrag); if (ground) this.groupToGround(this.groupDrag); return; }
    const turn = new THREE.Euler().setFromQuaternion(this.entityPivot.quaternion, "YXZ");
    a.setScale(this.entityPivot.scale);
    // (the gizmo is on the middle of a prop's mesh: its origin is that far from it, turned and scaled as the gizmo is now)
    const origin = this.entityPivot.position.clone().sub(this.pivotFromOrigin(a, this.entityPivot.quaternion));
    a.setPlacement(origin.x, origin.y, origin.z, turn.y);
    a.setTilt(turn.x, turn.z);
    this.placed.add(a);
  }

  /**
   * Where a model's gizmo is against its origin: a prop's (any model put in as one: a Left 4 Dead pipe bomb, whose mesh is far from its
   * origin) at the middle of its mesh, as a 3D program's "origin to geometry", turned by `turn` (its own now); a character's at its origin,
   * its feet.
   */
  private pivotFromOrigin(a: Actor, turn?: THREE.Quaternion): THREE.Vector3 {
    if (!a.sourceBind) return new THREE.Vector3();
    const box = a.modelBox;
    if (box.isEmpty()) return new THREE.Vector3();
    return box.getCenter(new THREE.Vector3()).applyQuaternion(turn ?? new THREE.Quaternion().setFromEuler(new THREE.Euler(a.pitch, a.yaw, a.roll, "YXZ")));
  }

  /**
   * Between drags, the gizmo stays where its model's is (pivotPoint): after the model is read (its mesh's middle known only then), and
   * after the model is moved some other way (the Properties panel, undo).
   */
  private followGizmoActor() {
    const a = this.gizmoActor;
    if (!a || !a.sourceBind || this.entityDragging() || this.entityModal || this.groupDrag) return;
    if (this.gizmoFollowers.length || this.groupLights.length || this.groupCameras.length) return;
    const at = this.pivotPoint(a);
    if (at.distanceToSquared(this.entityPivot.position) < 1e-8) return;
    this.entityPivot.position.copy(at);
    this.entityPivot.rotation.set(a.pitch, a.yaw, a.roll, "YXZ");
    this.entityPivot.scale.copy(a.scale);
    this.entityPivot.updateMatrixWorld(true);
  }

  /** Where a model's gizmo is (see pivotFromOrigin). */
  private pivotPoint(a: Actor): THREE.Vector3 {
    return a.offset.clone().add(this.pivotFromOrigin(a));
  }

  /**
   * Shift held while the move gizmo (its arrows, its planes or its middle ring) is dragged: the move is locked to the ground, as Source
   * Filmmaker's is. Along the X or the Z arrow the character keeps to its line and its feet follow the floor; any other way it goes where the
   * pointer meets the ground (held where it was grabbed). The ground is the scene's floor (height 0) without a map, the map's surfaces with one.
   */
  private snapDragToGround() {
    const d = this.entityDrag;
    if (!d || (d.role !== "move" && d.role !== "viewMove")) return;
    this.toGround(this.entityPivot.position, d.control.axis === "X" || d.control.axis === "Z", d);
    // (a prop's gizmo is at the middle of its mesh: the mesh's bottom goes on the ground, not its middle)
    const a = this.gizmoActor;
    if (a?.sourceBind && !a.modelBox.isEmpty()) {
      const box = a.modelBox;
      this.entityPivot.position.y += (box.max.y - box.min.y) / 2;
    }
    this.entityPivot.updateMatrixWorld(true);
  }

  /**
   * Puts a point on the ground: along a line (the X or Z axis) only its height changes, its feet following the floor; else it goes where the
   * pointer meets the ground, held where it was grabbed (`hold.grab`, set the first time).
   */
  private toGround(pos: THREE.Vector3, alongLine: boolean, hold: { grab: THREE.Vector3 | null }) {
    let from = pos.y;
    if (!alongLine) {
      const ray = this.rayAt(this.entityPointer.x, this.entityPointer.y);
      const hit = ray ? this.groundHit(ray.ray) : null;
      if (hit) {
        hold.grab ??= new THREE.Vector3(pos.x - hit.x, 0, pos.z - hit.z);
        pos.x = hit.x + hold.grab.x;
        pos.z = hit.z + hold.grab.z;
        from = hit.y;
      }
    }
    pos.y = this.groundUnder(pos.x, from, pos.z);
  }

  /** A group dragged with Shift held: each character on the ground under it (the lights and cameras stay as the gizmo put them). */
  private groupToGround(g: NonNullable<Viewer["groupDrag"]>) {
    for (const m of g.members) m.actor.setPlacement(m.actor.offset.x, this.groundUnder(m.actor.offset.x, m.actor.offset.y, m.actor.offset.z), m.actor.offset.z, m.actor.yaw);
  }

  /** Where the ground meets a ray of the view: the map's surface it hits, else the scene's floor (height 0); null when it looks away from both. */
  private groundHit(ray: THREE.Ray): THREE.Vector3 | null {
    if (this.mapShown) {
      const hit = this.worldRaycast!(ray.origin, ray.direction, this.camera.far);
      if (hit) return hit.point.clone();
    }
    return ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  }

  /** The height of the ground under a point: the scene's floor (0) without a map; with one, its floor looked for from a step over `y` down. */
  private groundUnder(x: number, y: number, z: number): number {
    if (!this.mapShown) return 0;
    // (a stair's height over where it is: what a step up onto a ledge or a stair can reach, not the ceiling above)
    return this.groundAt(x, y + 44, z) ?? this.groundAt(x, y + 2000, z) ?? y;
  }

  /** The other selected characters, lights and cameras that the gizmo moves, turns and scales with the character it is on; the gizmo sits at their average. */
  /** True while the pointer is over a gizmo handle (of a character, a light, a camera or the pose rig): a press there belongs to the gizmo. */
  get gizmoHot(): boolean {
    return [this.pointMove, this.entityMove, this.entityRotate, this.entityScale, this.entityView, this.entityViewMove].some((t) => t.enabled && t.axis !== null) || this.lightGizmos.hot || !!this.effectGizmos?.hot || !!this.probeGizmos?.hot || this.rig.gizmoHot || this.blenderRig.gizmoHot || this.cameras.hot;
  }

  /** True while a mouse transform (Shift + W / E / R) of a character, a light or a camera is in progress: the next click confirms it. */
  get modalActive(): boolean {
    return this.entityModal !== null || this.cameras.inModal || this.lightGizmos.inModal;
  }

  setGizmoGroup(actors: Actor[], lights: string[], cameras: string[]) {
    const same = actors.length === this.gizmoFollowers.length && actors.every((a, i) => a === this.gizmoFollowers[i]) && lights.join() === this.groupLights.join() && cameras.join() === this.groupCameras.join();
    const hadGroup = this.gizmoFollowers.length > 0 || this.groupLights.length > 0 || this.groupCameras.length > 0;
    this.gizmoFollowers = actors;
    this.groupLights = lights;
    this.groupCameras = cameras;
    const lead = this.gizmoActor;
    if (!lead || this.entityDragging() || this.entityModal) return;
    const places = [...[lead, ...actors].map((a) => this.pivotPoint(a)), ...this.groupLightPlaces().map((l) => l.position).filter((p): p is THREE.Vector3 => !!p), ...this.groupCameraList().map((c) => new THREE.Vector3(...c.position))];
    if (actors.length || lights.length || cameras.length) {
      // the gizmo of a group: at the average of the group, upright and unscaled
      const centre = new THREE.Vector3();
      for (const p of places) centre.add(p);
      this.entityPivot.position.copy(centre.divideScalar(places.length));
      this.entityPivot.rotation.set(0, 0, 0);
      this.entityPivot.scale.set(1, 1, 1);
      this.entityPivot.updateMatrixWorld(true);
    } else if (hadGroup && !same) {
      this.entityPivot.position.copy(this.pivotPoint(lead));
      this.entityPivot.rotation.set(lead.pitch, lead.yaw, lead.roll, "YXZ");
      this.entityPivot.scale.copy(lead.scale);
      this.entityPivot.updateMatrixWorld(true);
    }
  }

  private entityDragging(): boolean {
    return [this.entityMove, this.entityRotate, this.entityScale, this.entityView, this.entityViewMove].some((t) => t?.dragging);
  }

  /** Remembers the gizmo and the characters it carries at the start of a drag (only when it carries several). */
  private beginGroupDrag() {
    const lead = this.gizmoActor;
    if (!lead || !(this.gizmoFollowers.length || this.groupLights.length || this.groupCameras.length)) { this.groupDrag = null; return; }
    this.groupDrag = {
      p0: this.entityPivot.position.clone(),
      q0: this.entityPivot.quaternion.clone(),
      s0: this.entityPivot.scale.clone(),
      members: [lead, ...this.gizmoFollowers].map((actor) => ({
        actor,
        offset: actor.offset.clone(),
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler(actor.pitch, actor.yaw, actor.roll, "YXZ")),
        scale: actor.scale.clone(),
        placed: this.placed.has(actor),
      })),
      lights: this.groupLightPlaces(),
      cameras: this.groupCameraList().map((c) => ({ id: c.id, position: new THREE.Vector3(...c.position), q: new THREE.Quaternion().fromArray(c.quaternion) })),
    };
  }

  /** The selected lights the gizmo carries: where they are (none for a light without a place) and which way they point. */
  private groupLightPlaces(): { id: string; position: THREE.Vector3 | null; direction: THREE.Vector3 }[] {
    const rig = this.light.rig;
    if (!rig) return [];
    return rig.lights.filter((l) => this.groupLights.includes(l.id) && l.type !== "directional").map((l) => ({ id: l.id, position: new THREE.Vector3(...l.position), direction: lightDirection(l.azimuth, l.elevation) }));
  }

  private groupCameraList() {
    return this.cameras.cameras.filter((c) => this.groupCameras.includes(c.id));
  }

  /** What the gizmo did since the drag began (it moved, turned, scaled) is done to every character of the group about the gizmo. */
  private applyGroupDrag(g: NonNullable<Viewer["groupDrag"]>) {
    // read the gizmo once: the updates below call back into the panels, which can move it
    const pivot = this.entityPivot.position.clone();
    const dq = this.entityPivot.quaternion.clone().multiply(g.q0.clone().invert());
    const ds = new THREE.Vector3(this.entityPivot.scale.x / (g.s0.x || 1), this.entityPivot.scale.y / (g.s0.y || 1), this.entityPivot.scale.z / (g.s0.z || 1));
    for (const m of g.members) {
      const at = m.offset.clone().sub(g.p0).multiply(ds).applyQuaternion(dq).add(pivot);
      const turn = new THREE.Euler().setFromQuaternion(dq.clone().multiply(m.q), "YXZ");
      m.actor.setScale(m.scale.clone().multiply(ds));
      m.actor.setPlacement(at.x, at.y, at.z, turn.y);
      m.actor.setTilt(turn.x, turn.z);
      this.placed.add(m.actor);
    }
    const rig = this.light.rig;
    if (g.lights.length && rig) {
      for (const start of g.lights) {
        const l = rig.lights.find((x) => x.id === start.id);
        if (!l) continue;
        if (start.position) {
          const at = start.position.clone().sub(g.p0).multiply(ds).applyQuaternion(dq).add(pivot);
          l.position = [at.x, at.y, at.z];
        }
        const d = start.direction.clone().applyQuaternion(dq).normalize();
        l.azimuth = (Math.atan2(d.x, d.z) * 180 / Math.PI + 360) % 360;
        l.elevation = Math.asin(Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI;
        delete l.rotation;
      }
      this.updateLight();
      this.updatePointLight();
      this.onLightChange(this.getLight());
    }
    if (g.cameras.length) {
      for (const start of g.cameras) {
        const c = this.cameras.cameras.find((x) => x.id === start.id);
        if (!c) continue;
        const at = start.position.clone().sub(g.p0).multiply(ds).applyQuaternion(dq).add(pivot);
        c.position = [at.x, at.y, at.z];
        c.quaternion = dq.clone().multiply(start.q).normalize().toArray();
      }
      this.cameras.refresh();
    }
  }

  /** Shows the move + rotate gizmo on a character, or hides it with null. */
  setActorGizmo(actor: Actor | null) {
    if (actor) this.cameras?.stopEditing();
    if (actor === this.gizmoActor) return;
    this.finishEntityModal(false);
    this.gizmoActor = actor;
    this.applyEntityParts();
    if (actor) {
      this.entityPivot.position.copy(this.pivotPoint(actor));
      this.entityPivot.rotation.set(actor.pitch, actor.yaw, actor.roll, "YXZ");
      this.entityPivot.scale.copy(actor.scale);
      this.entityPivot.updateMatrixWorld(true);
    }
  }

  setEntityGizmoParts(parts: { move: boolean; rotate: boolean; scale: boolean; view: boolean }) {
    this.entityParts = { ...parts }; this.applyEntityParts();
  }

  private entitySnapshot(actor: Actor): PlacementSnapshot {
    return { position: actor.offset.toArray() as [number,number,number], yaw: actor.yaw, pitch: actor.pitch, roll: actor.roll, scale: actor.scale.toArray() as [number,number,number], placed: this.placed.has(actor) };
  }

  /** Copies of the selected lights and cameras that the gizmo carries (what an edit of the group changes besides the characters). */
  private groupLightCopies(): Record<string, unknown>[] {
    return (this.light.rig?.lights ?? []).filter((l) => this.groupLights.includes(l.id)).map((l) => structuredClone({ ...l }) as unknown as Record<string, unknown>);
  }
  private groupCameraCopies(): Record<string, unknown>[] {
    return this.groupCameraList().map((c) => structuredClone({ ...c }) as unknown as Record<string, unknown>);
  }

  private beginEntityEdit(actor: Actor) {
    if (this.entityEdit) return;
    this.entityEdit = {
      actor, before: this.entitySnapshot(actor),
      peers: this.gizmoFollowers.filter((a) => a !== actor).map((a) => ({ actor: a, before: this.entitySnapshot(a) })),
      lights: this.groupLightCopies(), cameras: this.groupCameraCopies(),
    };
  }

  /** The steps of the edits of a character's place (a character that is taken out of the scene hands them over, to give them to its return). */
  takePlacementHistory(actor: Actor): PlacementHistory | null { return this.entityHistory.get(actor) ?? null; }
  givePlacementHistory(actor: Actor, history: PlacementHistory | null) { if (history) this.entityHistory.set(actor, history); }

  private historyOf(actor: Actor): PlacementHistory {
    let history = this.entityHistory.get(actor);
    if (!history) { history = new PlacementHistory(); this.entityHistory.set(actor, history); }
    return history;
  }

  private finishEntityEdit(confirm: boolean) {
    const edit = this.entityEdit;
    this.entityEdit = null;
    if (!edit || !confirm) return;
    // an edit of several things at once is one step of the history: every character of it carries the same group id
    const grouped = edit.peers.length > 0 || edit.lights.length > 0 || edit.cameras.length > 0;
    if (!grouped) { this.historyOf(edit.actor).commit(edit.before, this.entitySnapshot(edit.actor)); return; }
    const id = ++this.groupEditId;
    this.groupEdits.set(id, {
      actors: [edit.actor, ...edit.peers.map((p) => p.actor)],
      lights: { before: edit.lights, after: this.groupLightCopies() },
      cameras: { before: edit.cameras, after: this.groupCameraCopies() },
    });
    this.historyOf(edit.actor).commit(edit.before, this.entitySnapshot(edit.actor), id);
    for (const p of edit.peers) this.historyOf(p.actor).commit(p.before, this.entitySnapshot(p.actor), id);
  }

  /** Puts a character back to a snapshot of its placement. */
  private applyPlacement(actor: Actor, state: PlacementSnapshot) {
    actor.setScale(new THREE.Vector3(...state.scale));
    actor.setPlacement(...state.position, state.yaw);
    actor.setTilt(state.pitch ?? 0, state.roll ?? 0);
    if (state.placed) this.placed.add(actor); else this.placed.delete(actor);
  }

  /** Puts lights and cameras back to the copies taken before or after a group edit. */
  private restoreGroupThings(copies: { lights: Record<string, unknown>[]; cameras: Record<string, unknown>[] }) {
    const rig = this.light.rig;
    if (rig && copies.lights.length) {
      for (const copy of copies.lights) {
        const l = rig.lights.find((x) => x.id === copy.id) as unknown as Record<string, unknown> | undefined;
        if (!l) continue;
        for (const key of Object.keys(l)) delete l[key];
        Object.assign(l, structuredClone(copy));
      }
      this.updateLight();
      this.updatePointLight();
      this.onLightChange(this.getLight());
    }
    if (copies.cameras.length) {
      for (const copy of copies.cameras) {
        const c = this.cameras.cameras.find((x) => x.id === copy.id) as unknown as Record<string, unknown> | undefined;
        if (!c) continue;
        Object.assign(c, structuredClone(copy));
      }
      this.cameras.refresh();
    }
  }

  private stepEntityHistory(redo: boolean): boolean {
    const actor = this.gizmoActor ?? this.selectedActor;
    if (!actor || this.entityEdit) return false;
    const history = this.entityHistory.get(actor);
    const group = redo ? history?.redoGroup() : history?.undoGroup();
    const state = redo ? history?.redo(this.entitySnapshot(actor)) : history?.undo(this.entitySnapshot(actor));
    if (!state) return false;
    this.applyPlacement(actor, state);
    // the step of a group edit takes the others of that group (characters, lights, cameras) back or forward with it
    const edit = group !== undefined ? this.groupEdits.get(group) : undefined;
    if (edit) {
      for (const other of edit.actors) {
        if (other === actor) continue;
        const peer = this.entityHistory.get(other);
        if ((redo ? peer?.redoGroup() : peer?.undoGroup()) !== group) continue;
        const snap = redo ? peer!.redo(this.entitySnapshot(other)) : peer!.undo(this.entitySnapshot(other));
        if (snap) this.applyPlacement(other, snap);
      }
      this.restoreGroupThings(redo ? { lights: edit.lights.after, cameras: edit.cameras.after } : { lights: edit.lights.before, cameras: edit.cameras.before });
    }
    const lead = this.gizmoActor ?? actor;
    this.entityPivot.position.copy(this.pivotPoint(lead));
    this.entityPivot.rotation.set(lead.pitch, lead.yaw, lead.roll, "YXZ");
    this.entityPivot.scale.copy(lead.scale);
    this.entityPivot.updateMatrixWorld(true);
    this.frame(false);
    return true;
  }

  private applyEntityParts() {
    for (const [part, role] of [["move","move"],["rotate","rotate"],["scale","scale"],["view","view"],["view","viewMove"]] as const) this.entityGizmos.show(role, !!this.gizmoActor && this.entityParts[part]);
    this.updateHints();
  }

  /** Play mode's keys for the top bar (in place of the transform tools'); null: not in play mode. */
  private playHints: TransformHint[] | null = null;
  setPlayHints(hints: TransformHint[] | null) {
    this.playHints = hints;
    this.updateHints();
  }

  /** The keys that work now: during a mouse transform (Shift + W / E / R), during a gizmo drag, or with a tool picked on a character. */
  private transformHints(): TransformHint[] {
    if (this.playHints) return this.playHints;
    const key = (id: string) => displayBinding(binding(id)).split(" + ").pop() ?? "";
    const m = this.entityModal;
    if (m) {
      const out: TransformHint[] = [{ keys: ["LMB"], label: "Confirm" }, { keys: ["RMB"], label: "Cancel" }];
      if (m.mode !== "rotate") out.push({ keys: ["X", "Y", "Z"], label: m.axis ? `Axis ${m.axis.toUpperCase()}` : "Axis", on: !!m.axis });
      if (m.mode === "translate") out.push({ keys: ["Shift"], label: "Ground Snap", on: this.modalOnGround() });
      return out;
    }
    const d = this.entityDrag;
    if (d) return d.role === "move" || d.role === "viewMove" ? [{ keys: ["Shift"], label: "Ground Snap", on: this.shiftHeld }] : [];
    if (!this.gizmoActor) return [];
    const out: TransformHint[] = [];
    if (this.entityParts.move) out.push({ keys: ["Shift", key("tool.move")], label: "Move" }, { keys: ["Shift"], label: "Ground Snap" }, { keys: ["Alt", key("tool.move")], label: "Reset position" });
    if (this.entityParts.rotate) out.push({ keys: ["Shift", key("tool.rotate")], label: "Rotate" }, { keys: ["Alt", key("tool.rotate")], label: "Reset rotation" });
    if (this.entityParts.scale) out.push({ keys: ["Shift", key("tool.scale")], label: "Scale" }, { keys: ["Alt", key("tool.scale")], label: "Reset scale" });
    return out;
  }

  /** Tells the top bar the keys of now, when they changed. */
  private updateHints() {
    const hints = this.transformHints();
    const text = JSON.stringify(hints);
    if (text === this.hintsShown) return;
    this.hintsShown = text;
    this.onTransformHints(hints);
  }

  private installEntityHotkeys() {
    const dom = this.renderer.domElement;
    dom.addEventListener("pointerenter", () => {this.entityPointer.inside=true;});
    dom.addEventListener("pointerleave", () => {this.entityPointer.inside=false;});
    // (Shift held or let go during a drag: on the ground at once, or the gizmo's own move again; a new hold grabs the character afresh)
    const shift=(held:boolean)=>{
      if(held===this.shiftHeld) return;
      this.shiftHeld=held;
      if(this.entityDrag) this.entityDrag.grab=null;
      if(held&&this.entityDrag) this.applyEntityGizmo();
      if(this.entityModal) {
        this.modalGround.grab=null;
        if(!held) this.modalGround.ready=true;
        if(this.entityModal.mode==="translate"&&this.modalGround.ready) this.updateEntityModal();
      }
      this.updateHints();
    };
    window.addEventListener("keydown",event=>{if(event.key==="Shift")shift(true);},true);
    window.addEventListener("keyup",event=>{if(event.key==="Shift")shift(false);},true);
    window.addEventListener("blur",()=>shift(false));
    // (before the gizmo's own pointermove: the drag step it makes reads where the pointer is now)
    dom.addEventListener("pointermove", event => {this.entityPointer.x=event.clientX;this.entityPointer.y=event.clientY;shift(event.shiftKey);},true);
    dom.addEventListener("pointermove", event => {
      this.entityPointer.x=event.clientX;this.entityPointer.y=event.clientY;
      if(this.entityModal) this.updateEntityModal();
    });
    dom.addEventListener("pointerdown", event => {
      if(!this.entityModal) return;
      event.preventDefault();event.stopImmediatePropagation();this.finishEntityModal(event.button!==2);
    },true);
    window.addEventListener("keydown", event => {
      const target=event.target as HTMLElement|null;
      if(this.cameras?.editing||target?.isContentEditable||(target&&/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const key=event.key.toLowerCase();
      const undo=hotkeyMatches("edit.undo",event),redo=!undo&&redoMatches(event);
      if(undo||redo) {
        const actor=this.gizmoActor??this.selectedActor;
        if(actor&&(actor.isPosing||actor.isLive||this.rig.active||this.blenderRig.active)) return;
        if(this.entityModal||[this.entityMove,this.entityRotate,this.entityScale,this.entityView,this.entityViewMove].some(t=>t.dragging)||editHistory.busy) return;
        // the edits of what the scene is made of (a model deleted, a light added ...) and of a character's place are two histories: the one that was last used goes first
        const placement=actor?this.entityHistory.get(actor):undefined;
        const placed=redo?placement?.redoSeq():placement?.undoSeq();
        const structural=redo?editHistory.topRedoSeq():editHistory.topUndoSeq();
        if(structural!==undefined&&(placed===undefined||structural>placed)) void (redo?editHistory.redo():editHistory.undo());
        else if(actor) this.stepEntityHistory(redo);
        else return;
        event.preventDefault();event.stopImmediatePropagation();
        return;
      }
      if(event.ctrlKey||event.metaKey) return;
      if(event.altKey) {
        if(gizmoKey(event)&&!event.repeat&&!this.entityModal&&this.gizmoActor&&!this.rig.active&&!this.blenderRig.active&&this.entityPointer.inside&&![this.entityMove,this.entityRotate,this.entityScale,this.entityView,this.entityViewMove].some(t=>t.dragging)) {
          const actor=this.gizmoActor;
          this.beginEntityEdit(actor);
          const tool=gizmoKey(event);
          for(const a of [actor,...this.gizmoFollowers]) {
            if(tool==="scale") a.setScale(new THREE.Vector3(1,1,1));
            else if(tool==="rotate") {a.setPlacement(a.offset.x,a.offset.y,a.offset.z,0);a.setTilt(0,0);}
            else {
              a.setPlacement(this.slotX(this.slotOf(a)),this.rowY(this.slotX(this.slotOf(a))),0,a.yaw);
              this.placed.delete(a);
            }
          }
          this.entityPivot.position.copy(this.pivotPoint(actor));
          this.entityPivot.rotation.set(actor.pitch, actor.yaw, actor.roll, "YXZ");
          this.entityPivot.scale.copy(actor.scale);
          this.setGizmoGroup(this.gizmoFollowers,this.groupLights,this.groupCameras);
          this.finishEntityEdit(true);this.frame(false);event.preventDefault();
        }
        return;
      }
      if(this.entityModal) {
        if(key==="escape"||key==="enter") this.finishEntityModal(key==="enter");
        else if(key==="x"||key==="y"||key==="z") {if(this.entityModal.mode==="rotate"&&key!=="y") return;this.entityModal.axis=this.entityModal.axis===key?null:key;this.updateEntityModal();}
        else return;
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      if(!this.gizmoActor||this.rig.active||this.blenderRig.active||!this.entityPointer.inside||event.repeat||[this.entityMove,this.entityRotate,this.entityScale,this.entityView,this.entityViewMove].some(t=>t.dragging)) return;
      const tool=event.shiftKey?gizmoKey(event):null;
      if(!tool) return;
      const actor=this.gizmoActor;
      const grouped=this.gizmoFollowers.length>0||this.groupLights.length>0||this.groupCameras.length>0;
      if(grouped) this.beginGroupDrag();
      const position=grouped&&this.groupDrag?this.groupDrag.p0.clone():actor.offset.clone();
      const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()),position);
      const screen=position.clone().project(this.camera),rect=dom.getBoundingClientRect();
      const point=new THREE.Vector2(rect.left+(screen.x+1)*rect.width/2,rect.top+(1-screen.y)*rect.height/2);
      this.entityModal={mode:tool==="move"?"translate":tool,axis:null,pointer:{x:this.entityPointer.x,y:this.entityPointer.y},position,yaw:actor.yaw,scale:actor.scale.clone(),plane,hit:this.entityRayHit(plane)??position.clone(),screen:point,angle:Math.atan2(this.entityPointer.y-point.y,this.entityPointer.x-point.x),placed:this.placed.has(actor),grouped};
      this.modalGround={ready:false,grab:null};
      this.beginEntityEdit(actor);
      this.updateHints();
      this.controls.enabled=false;event.preventDefault();
    });
  }

  /** The point of the floor (the plane at height `y`) under a position of the screen, or null when that part of the view looks away from it. */
  /** The ray of the view through a point of the page, null off the view. */
  rayAt(clientX: number, clientY: number): THREE.Raycaster | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2), this.camera);
    return ray;
  }

  floorPointAt(clientX: number, clientY: number, y = 0): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2), this.camera);
    // with a map: the surface of the map under the pointer (a floor, a ledge, a roof)
    if (this.world?.visible && this.worldRaycast) {
      const hit = this.worldRaycast(ray.ray.origin, ray.ray.direction, this.camera.far);
      if (hit) return hit.point;
    }
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
  }

  /** The floor under what the camera looks at (the middle of the view): with a map, its floor there. */
  floorInFront(): THREE.Vector3 {
    const t = this.controls.target;
    return new THREE.Vector3(t.x, this.groundAt(t.x, t.y, t.z) ?? 0, t.z);
  }

  /** Whether a map is shown in the scene. */
  get mapShown(): boolean {
    return !!this.world?.visible && !!this.worldRaycast;
  }

  /** Puts a character where the artist wants it: it is then placed by hand (the row spacing leaves it alone). */
  placeActorAt(actor: Actor, x: number, y: number, z: number) {
    actor.setPlacement(x, y, z, actor.yaw);
    this.placed.add(actor);
  }

  private entityRayHit(plane: THREE.Plane) {
    const rect=this.renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((this.entityPointer.x-rect.left)/rect.width*2-1,1-(this.entityPointer.y-rect.top)/rect.height*2),this.camera);
    return ray.ray.intersectPlane(plane,new THREE.Vector3());
  }

  private updateEntityModal() {
    const m=this.entityModal,a=this.gizmoActor;if(!m||!a) return;
    this.updateHints();
    const g=m.grouped?this.groupDrag:null;
    if(g) {
      // the gizmo is moved, turned or scaled, and everything it carries follows (the same as dragging it)
      if(m.mode==="translate") {
        const delta=(this.entityRayHit(m.plane)??m.hit).clone().sub(m.hit);
        if(m.axis) for(const key of ["x","y","z"] as const) if(key!==m.axis) delta[key]=0;
        this.entityPivot.position.copy(g.p0).add(delta);
        if(this.modalOnGround()) this.toGround(this.entityPivot.position,m.axis==="x"||m.axis==="z",this.modalGround);
      } else if(m.mode==="rotate") {
        const angle=Math.atan2(this.entityPointer.y-m.screen.y,this.entityPointer.x-m.screen.x)-m.angle;
        this.entityPivot.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),angle).multiply(g.q0);
      } else {
        const factor=keyboardScaleFactor(this.entityPointer.x-m.pointer.x,this.entityPointer.y-m.pointer.y);
        const scale=g.s0.clone();for(const key of ["x","y","z"] as const) if(!m.axis||m.axis===key||scaleLinked()) scale[key]*=factor;
        this.entityPivot.scale.copy(scale);
      }
      this.entityPivot.updateMatrixWorld(true);
      this.applyGroupDrag(g);
      if(m.mode==="translate"&&this.modalOnGround()) this.groupToGround(g);
      this.frame(false);
      return;
    }
    if(m.mode==="translate") {
      const delta=(this.entityRayHit(m.plane)??m.hit).clone().sub(m.hit);
      if(m.axis) for(const key of ["x","y","z"] as const) if(key!==m.axis) delta[key]=0;
      const p=m.position.clone().add(delta);
      if(this.modalOnGround()) this.toGround(p,m.axis==="x"||m.axis==="z",this.modalGround);
      a.setPlacement(p.x,p.y,p.z,m.yaw);
    } else if(m.mode==="rotate") {
      const angle=Math.atan2(this.entityPointer.y-m.screen.y,this.entityPointer.x-m.screen.x)-m.angle;
      a.setPlacement(m.position.x,m.position.y,m.position.z,m.yaw+angle);
    } else {
      const factor=keyboardScaleFactor(this.entityPointer.x-m.pointer.x,this.entityPointer.y-m.pointer.y);
      const scale=m.scale.clone();for(const key of ["x","y","z"] as const) if(!m.axis||m.axis===key||scaleLinked()) scale[key]*=factor;
      a.setScale(scale);
    }
    this.placed.add(a);this.entityPivot.position.copy(this.pivotPoint(a));this.entityPivot.rotation.set(a.pitch, a.yaw, a.roll, "YXZ");this.entityPivot.scale.copy(a.scale);this.frame(false);
  }

  /** Whether the mouse move puts the character on the ground now (Shift held again after it began). */
  private modalOnGround(): boolean { return this.shiftHeld && this.modalGround.ready; }

  private finishEntityModal(confirm: boolean) {
    const m=this.entityModal,a=this.gizmoActor;if(!m) return;
    this.entityModal=null;this.controls.enabled=true;
    this.updateHints();
    const g=m.grouped?this.groupDrag:null;
    if(g) {
      if(!confirm) {
        // back to how everything was when the edit began
        this.entityPivot.position.copy(g.p0);this.entityPivot.quaternion.copy(g.q0);this.entityPivot.scale.copy(g.s0);this.entityPivot.updateMatrixWorld(true);
        this.applyGroupDrag(g);
        for(const member of g.members) if(!member.placed) this.placed.delete(member.actor);
      }
      this.groupDrag=null;
      if(a) {this.entityPivot.position.copy(this.pivotPoint(a));this.entityPivot.rotation.set(a.pitch, a.yaw, a.roll, "YXZ");this.entityPivot.scale.copy(a.scale);}
      this.setGizmoGroup(this.gizmoFollowers,this.groupLights,this.groupCameras);
      this.finishEntityEdit(confirm);
      this.frame(false);
      return;
    }
    if(a&&!confirm) {a.setScale(m.scale);a.setPlacement(m.position.x,m.position.y,m.position.z,m.yaw);if(!m.placed) this.placed.delete(a);}
    if(a) {this.entityPivot.position.copy(this.pivotPoint(a));this.entityPivot.rotation.set(a.pitch, a.yaw, a.roll, "YXZ");this.entityPivot.scale.copy(a.scale);}
    this.finishEntityEdit(confirm);
    this.frame(false);
  }

  private slotX(slot: number): number {
    return slotOffset(slot, this.spacing);
  }

  private reportFrame() {
    // (in first person with the hands shown, the animation panel is the viewmodel's)
    if (this.viewmodelShown) return;
    const pb = this.selectedActor?.playback;
    if (pb?.clip) this.onFrame(pb.frame(), pb.clip.frames);
  }

  /** Loads the class model into a character. The camera is placed on the first one. */
  setModel(actor: Actor, data: ModelData, materials: Map<string, MaterialData | null>) {
    this.clearUnusuals(actor);
    this.conditionParticles.forget(actor);
    this.tauntParticles.forget(actor);
    this.waterParticles.forget(actor);
    this.attachmentParticles.forget(actor);
    this.propParticles.forget(actor);
    this.clearBuildingScreens(actor);
    actor.setModel(data, materials);
    this.frameAfterClip = !this.cameraPlaced; // only the very first model is framed on its animated pose
    this.frame(!this.cameraPlaced);
  }

  /** Plays a baked clip on a character, or shows the bind pose when `clip` is null. */
  setClip(actor: Actor, clip: ClipData | null, keepTime = false) {
    actor.setClip(clip, keepTime);
    if (clip && this.frameAfterClip) {
      this.frameAfterClip = false;
      this.frame(true);
    }
    if (actor === this.selectedActor) this.selectionTouched = true;
  }

  /**
   * The LOD metric of a model at `point` (the view's space), as the engine works it out to pick its LOD (CModelRender::ComputeLOD):
   * 100 over the width on screen, in pixels, of a sphere half a unit across there (ComputePixelWidthOfSphere(origin, 0.5) and
   * studiohwdata_t::LODMetric): larger the farther away, the narrower the field of view the smaller.
   */
  lodMetric(point: THREE.Vector3): number {
    const cam = this.camera as THREE.PerspectiveCamera;
    const height = this.renderer.domElement.height || 1;
    const distance = Math.max(1e-3, cam.position.distanceTo(point));
    const pixels = (2 * 0.5 * height) / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * distance);
    return pixels > 0 ? 100 / pixels : 0;
  }

  /** Turns jiggle bone physics on or off (off: jiggle bones sit on their animated goal). */
  setJiggle(on: boolean) {
    this.jiggleEnabled = on;
    for (const a of this.actorList) a.updateCosmetics();
  }

  /** The wireframe is drawn over whatever the view shows (not instead of it): a second pass draws every mesh's edges, depth tested. */
  setWireframe(on: boolean) {
    this.wireOverlay = on;
  }

  /** Colour ("#rrggbb", as shown on screen) and opacity of the wireframe overlay. */
  setWireStyle(color: string, opacity: number) {
    this.wireMaterial.uniforms.uColor.value.copy(displayColor(color));
    this.wireMaterial.uniforms.uOpacity.value = opacity;
  }

  /** Colour ("#rrggbb", as shown on screen) and opacity of the floor grid. */
  setGridStyle(color: string, opacity: number) {
    this.floorGrid.setStyle(displayColor(color), opacity);
  }

  /** The compiler's vis dev look: its strengths, and whether it shows (on the geometry that was baked for it). */
  setVisDev(settings: VisDevSettings) {
    setVisDevUniforms(this.shared, settings);
  }

  /** How the surfaces are shown: the lit material, just the diffuse colour (the base texture), or the lit result without colour. */
  setShading(mode: "shaded" | "diffuse" | "gray") {
    this.shared.uViewMode.value = mode === "diffuse" ? 1 : mode === "gray" ? 2 : 0;
  }

  /** Draws the edges of every mesh over the picture just rendered into the scene target. */
  private renderWireOverlay() {
    const hidden = [...this.shadowQuads(), this.floorGrid.mesh, this.facingMarker, ...this.editorObjects];
    const was = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const background = this.scene.background;
    this.scene.background = null;
    this.scene.overrideMaterial = this.wireMaterial;
    const r = this.renderer;
    r.autoClear = false;
    r.render(this.scene, this.camera);
    r.autoClear = true;
    this.scene.overrideMaterial = null;
    this.scene.background = background;
    hidden.forEach((o, i) => (o.visible = was[i]));
  }

  private buildPointGizmo() {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    bulb.name = "pbulb";
    const reach = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.035, depthWrite: false }),
    );
    reach.name = "preach";
    this.pointGizmo.add(bulb, reach);
    this.pointGizmo.visible = false;
    this.scene.add(this.pointGizmo, this.pointPivot);
    this.pointMove = createGizmo({ camera: this.camera, dom: this.renderer.domElement, scene: this.scene }, "move", { pivot: this.pointPivot });
    this.pointMove.addEventListener("dragging-changed", (e) => {
      this.controls.enabled = !e.value;
    });
    // The pivot's position back to the light's spherical placement around the model centre.
    this.pointMove.addEventListener("objectChange", () => {
      const advanced = this.light.rig?.lights.find(l => l.id === this.light.rig?.selected);
      if (advanced) {
        advanced.position = this.pointPivot.position.toArray() as [number, number, number];
        this.onLightChange(this.getLight());
        return;
      }
      const off = this.pointPivot.position.clone().sub(this.center);
      const d = Math.max(off.length(), 1e-4);
      const distance = Math.min(4, Math.max(0.2, d / this.radius));
      this.setPointLight({
        ...this.pointLight,
        azimuth: (((Math.atan2(off.x, off.z) * 180) / Math.PI) % 360 + 360) % 360,
        elevation: Math.max(-89, Math.min(89, (Math.asin(Math.max(-1, Math.min(1, off.y / d))) * 180) / Math.PI)),
        distance,
      });
      this.onPointLightChange(this.getPointLight());
    });
  }

  /** Everything drawn over the scene that is not part of it (gizmos, markers, camera and light symbols): left out of captures and of the shadow and lighting passes. */
  private get editorObjects(): THREE.Object3D[] {
    return [this.gizmo, this.pointGizmo, this.pointMove.getHelper(), ...this.lightGizmos.objects, ...(this.effectGizmos?.objects ?? []), ...(this.probeGizmos?.objects ?? []), this.probeMarker, ...this.entityGizmos.objects, ...this.rig.objects, ...this.blenderRig.objects, ...(this.faceRig?.objects ?? []), ...this.cameras.objects, ...(this.boneHelper ? [this.boneHelper.group] : []), ...(this.boneRotate ? this.boneRotate.set.objects : []), ...(this.boneAimMesh ? [this.boneAimMesh] : [])];
  }

  private buildGizmo() {
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffd36b }),
    );
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.5 }),
    );
    bulb.name = "bulb";
    line.name = "ray";
    this.gizmo.add(bulb, line);
    this.scene.add(this.gizmo);
  }

  getPointLight(): PointLightState {
    return { ...this.pointLight };
  }

  setPointLight(l: PointLightState) {
    this.pointLight = { ...l };
    this.updatePointLight();
  }

  /** Shows the point light's marker and range sphere (always shown while dragging). */
  setPointLightMarkerVisible(v: boolean) {
    this.pointMarker = v;
    this.updatePointLight();
  }

  private updatePointLight() {
    const p = this.pointLight;
    const az = (p.azimuth * Math.PI) / 180;
    const el = (p.elevation * Math.PI) / 180;
    const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(p.distance * this.radius).add(this.center);
    const [r, g, b] = [1, 3, 5].map((i) => Math.pow(parseInt(p.color.slice(i, i + 2), 16) / 255, 2.2) * p.intensity);
    this.shared.uPointPos.value.copy(pos);
    this.shared.uPointColor.value.set(p.enabled ? r : 0, p.enabled ? g : 0, p.enabled ? b : 0);
    this.shared.uPointRange.value = Math.max(p.range * this.radius, 1e-3);
    this.shared.uPointFalloff.value = p.falloff;
    this.pointGizmo.visible = p.enabled && this.pointMarker;
    const pointControls = p.enabled && this.pointMarker && !this.cameras?.editing;
    this.pointMove.getHelper().visible = pointControls;
    this.pointMove.enabled = pointControls;
    this.pointPivot.position.copy(pos);
    const bulb = this.pointGizmo.getObjectByName("pbulb") as THREE.Mesh;
    const reach = this.pointGizmo.getObjectByName("preach") as THREE.Mesh;
    (bulb.material as THREE.MeshBasicMaterial).color.set(p.color);
    (reach.material as THREE.MeshBasicMaterial).color.set(p.color);
    bulb.position.copy(pos);
    bulb.scale.setScalar(this.radius * 0.04);
    reach.position.copy(pos);
    reach.scale.setScalar(this.shared.uPointRange.value);
    if (this.light.rig) {
      this.shared.uPointColor.value.set(0,0,0);
      const rig = this.light.rig;
      const light = rig.lights.find(l => l.id === rig.selected);
      this.pointGizmo.visible = false;
      this.pointMove.getHelper().visible = false;
      this.pointMove.enabled = false;
      if (light) {
        this.pointPivot.position.fromArray(light.position);bulb.position.copy(this.pointPivot.position);reach.position.copy(this.pointPivot.position);
        reach.scale.setScalar(light.range);
        (bulb.material as THREE.MeshBasicMaterial).color.set(light.color);(reach.material as THREE.MeshBasicMaterial).color.set(light.color);
      }
    }
    this.lightGizmos?.sync();
  }

  /**
   * Clicking a character selects it. The scene is drawn once with every character in a flat colour of its own (its id) into a
   * small target and the pixel under the cursor tells which one it is.
   */
  private installPicking() {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; t: number; shift: boolean } | null = null;
    el.addEventListener("pointerdown", (e) => {
      const onGizmo = this.gizmoHot;
      down = e.button === 0 && !e.ctrlKey && !e.altKey && !onGizmo ? { x: e.clientX, y: e.clientY, t: performance.now(), shift: e.shiftKey } : null;
    });
    el.addEventListener("pointerup", (e) => {
      const d = down;
      down = null;
      if (!d || e.button !== 0) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || performance.now() - d.t > 600) return; // a drag orbits the camera
      if (this.blenderRig.active) { this.blenderRig.select(this.blenderRig.pick(e.clientX, e.clientY) ?? null); return; }
      if (this.rig.active) {
        // while posing, a click on a control ring selects it; elsewhere it clears the selection. Characters and cosmetics cannot be clicked
        // then (no glow, no selection change, no paint chart): the clicks belong to the rig.
        const id = this.rig.pick(e.clientX, e.clientY);
        this.rig.select(id ?? null);
        return;
      }
      const marker = this.pickMarker(e.clientX, e.clientY);
      if (marker) { this.onPickTarget(marker, d.shift); return; }
      const hit = this.pickAt(e.clientX, e.clientY);
      this.onPick(hit?.actor ?? null, hit ? { item: hit.item, x: e.clientX, y: e.clientY } : undefined, d.shift, { x: e.clientX, y: e.clientY });
    });
    // a double click on something frames it and keeps the view on it (it follows it as it moves); on nothing, lets go
    el.addEventListener("dblclick", (e) => {
      if (this.blenderRig.active || this.rig.active || this.gizmoHot || e.button !== 0) return;
      const hit = this.pickAt(e.clientX, e.clientY);
      // (on a cosmetic or weapon: framed on that piece, the view still following its wearer)
      if (hit) this.focusActor(hit.actor, this.followModePick, true, hit.slot);
      else this.followed = null;
    });
    el.addEventListener("pointermove", (e) => {
      if (this.blenderRig.active && e.buttons === 0) { const id = this.blenderRig.pick(e.clientX, e.clientY); if (this.blenderRig.hover(id)) el.style.cursor = id ? "pointer" : ""; return; }
      if (!this.rig.active || e.buttons !== 0) return;
      const id = this.rig.pick(e.clientX, e.clientY);
      if (this.rig.hover(id)) el.style.cursor = id ? "pointer" : "";
    });
  }

  /** What lies inside a box of the view (client coordinates): characters whose outline touches it, lights and cameras whose place is in it. */
  boxHits(box: BoxRect): BoxHits<Actor> {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const toScreen = (world: THREE.Vector3) => {
      const p = world.clone().project(this.camera);
      return p.z > 1 ? null : { x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2 };
    };
    const inside = (p: { x: number; y: number } | null) => !!p && p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;
    const actors: Actor[] = [];
    const bounds = new THREE.Box3();
    for (const actor of this.actorList) {
      if (!actor.hasModel || actor.hiddenInList) continue;
      actor.computeBounds(bounds);
      if (bounds.isEmpty()) continue;
      const corners = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => new THREE.Vector3(x ? bounds.max.x : bounds.min.x, y ? bounds.max.y : bounds.min.y, z ? bounds.max.z : bounds.min.z))));
      const shown = corners.map(toScreen).filter((p): p is { x: number; y: number } => !!p);
      if (!shown.length) continue;
      const outline = { x0: Math.min(...shown.map((p) => p.x)), y0: Math.min(...shown.map((p) => p.y)), x1: Math.max(...shown.map((p) => p.x)), y1: Math.max(...shown.map((p) => p.y)) };
      if (rectsOverlap(box, outline)) actors.push(actor);
    }
    const rig = this.light.rig;
    const lights = rig ? rig.lights.filter((l) => l.enabled && l.type !== "directional" && inside(toScreen(new THREE.Vector3(...l.position)))).map((l) => l.id) : [];
    const cameras = this.cameras.active ? [] : this.cameras.cameras.filter((c) => inside(toScreen(new THREE.Vector3(...c.position)))).map((c) => c.id);
    return { actors, lights, cameras };
  }

  /** What is under a click, for the box select tool: a camera or light marker first, else the character. */
  pointHits(clientX: number, clientY: number): BoxHits<Actor> {
    const marker = this.pickMarker(clientX, clientY);
    if (marker) return { actors: [], lights: marker.kind === "light" ? [marker.id] : [], cameras: marker.kind === "camera" ? [marker.id] : [] };
    const hit = this.pickAt(clientX, clientY);
    return { actors: hit ? [hit.actor] : [], lights: [], cameras: [] };
  }

  /** The camera or light marker under a client position, or null. */
  private pickMarker(clientX: number, clientY: number): { kind: "camera" | "light"; id: string } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const screen = (world: THREE.Vector3) => {
      const p = world.clone().project(this.camera);
      return p.z > 1 ? null : { x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2 };
    };
    let best: { kind: "camera" | "light"; id: string } | null = null, bestDistance = Infinity;
    if (!this.cameras.active) {
      // a camera is hit anywhere on the frustum drawn for it (its edges), or near its position, with a generous margin
      const reach = 22;
      for (const data of this.cameras.cameras) {
        const frustum = cameraProjection(data, 2, 28);
        const corner = (x: number, y: number, z: number) => screen(new THREE.Vector3(x, y, z).unproject(frustum));
        const near = [corner(-1, -1, -1), corner(1, -1, -1), corner(1, 1, -1), corner(-1, 1, -1)];
        const far = [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1)];
        const segments: [typeof near[number], typeof near[number]][] = [];
        for (let i = 0; i < 4; i++) segments.push([near[i], near[(i + 1) % 4]], [far[i], far[(i + 1) % 4]], [near[i], far[i]]);
        const origin = screen(new THREE.Vector3().fromArray(data.position));
        let distance = origin ? Math.hypot(origin.x - clientX, origin.y - clientY) : Infinity;
        for (const [p, q] of segments) if (p && q) distance = Math.min(distance, distanceToSegment(clientX, clientY, p, q));
        if (distance < reach && distance < bestDistance) { bestDistance = distance; best = { kind: "camera", id: data.id }; }
      }
    }
    if (!best) {
      const id = this.lightGizmos.pick(clientX, clientY);
      if (id) best = { kind: "light", id };
    }
    return best;
  }

  /** Makes a light the one the gizmo edits (its marker on); false when it is not one that has a position. */
  selectLight(id: string): boolean {
    const rig = this.light.rig;
    if (!rig || !rig.lights.some((l) => l.id === id)) return false;
    rig.selected = id; rig.marker = true;
    this.updateLight(); this.onLightChange(this.getLight());
    return true;
  }

  /** Takes the light gizmo away (the marker off), for when another kind of thing takes the gizmo. */
  hideLightMarker() {
    const rig = this.light.rig;
    if (!rig?.marker) return;
    rig.marker = false;
    this.updateLight(); this.onLightChange(this.getLight());
  }

  /** The orientation of every gizmo: "local" turns them with what they edit, "world" keeps the scene's axes. The pose rig has its own rules on top (a finger always uses its own frame). */
  setGizmoSpace(local: boolean) {
    const space = local ? "local" : "world";
    this.entityGizmos.setSpace(space); this.cameras.setSpace(space); this.lightGizmos.setSpace(space);
    this.rig.setLocal(local);
    this.blenderRig.setLocal(local);
  }

  private pickMaterials = new Map<number, THREE.ShaderMaterial>();
  private readonly presentMaterial: THREE.ShaderMaterial;
  /** Silhouette of the flashing character (alpha); only drawn while a flash runs. */
  private readonly flashTarget = new THREE.WebGLRenderTarget(1, 1);
  /** Silhouette of the selected characters (alpha); drawn every frame while the selection outline is on. */
  private readonly selectTarget = new THREE.WebGLRenderTarget(1, 1);
  private outlineOn = true;
  private outlined: Actor[] = [];
  private outlinedLights: string[] = [];
  private outlinedCameras: string[] = [];
  /** A prop of the map outlined as the selection is: its parts (a mesh of the map, and which of its instances). */
  private outlinedProp: { obj: THREE.Object3D; i: number }[] = [];
  private propOutlineMaterial: THREE.ShaderMaterial | null = null;
  private flashActors: Actor[] = [];
  /** The cosmetic item the flash is limited to (null: the whole character). */
  private flashItem: number | null = null;
  private flashStart = 0;
  private flashMaterial: THREE.ShaderMaterial | null = null;
  private pickTarget: THREE.WebGLRenderTarget | null = null;

  /** The character under a client position (and the cosmetic item of the mesh hit, if it is one), or null. */
  /** The character or prop drawn under a point of the screen (null: none). */
  actorAt(clientX: number, clientY: number): Actor | null {
    return this.pickAt(clientX, clientY)?.actor ?? null;
  }
  private pickAt(clientX: number, clientY: number): { actor: Actor; item: number | null; slot: number } | null {
    if (this.actorList.length === 0) return null;
    const el = this.renderer.domElement;
    const rect = el.getBoundingClientRect();
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const px = Math.floor(((clientX - rect.left) / rect.width) * buf.x);
    const py = buf.y - 1 - Math.floor(((clientY - rect.top) / rect.height) * buf.y);
    if (px < 0 || py < 0 || px >= buf.x || py >= buf.y) return null;
    if (!this.pickTarget) this.pickTarget = new THREE.WebGLRenderTarget(1, 1, { colorSpace: THREE.NoColorSpace });
    this.pickTarget.setSize(buf.x, buf.y);

    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    for (const a of this.actorList) {
      for (const m of a.meshes()) {
        const slot = (m.userData.cosmeticSlot as number | undefined) ?? 0;
        const key = a.id * 256 + slot;
        let mat = this.pickMaterials.get(key);
        if (!mat) {
          mat = makePickMaterial(a.id, slot);
          this.pickMaterials.set(key, mat);
        }
        swapped.push([m, m.material]);
        m.material = mat;
      }
    }
    const hidden: THREE.Object3D[] = [...this.shadowQuads(), ...this.editorObjects];
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const background = this.scene.background;
    this.scene.background = null;
    const prevClear = this.renderer.getClearColor(new THREE.Color());
    const prevAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(this.pickTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    const pixel = new Uint8Array(4);
    this.renderer.readRenderTargetPixels(this.pickTarget, px, py, 1, 1, pixel);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(prevClear, prevAlpha);
    this.scene.background = background;
    hidden.forEach((o, i) => (o.visible = wasVisible[i]));
    for (const [m, mat] of swapped) m.material = mat;

    if (pixel[3] === 0) return null;
    const actor = this.actorList.find((a) => a.id === pixel[0]);
    return actor ? { actor, item: pixel[1] > 0 ? actor.cosmeticItemAt(pixel[1]) : null, slot: pixel[1] } : null;
  }


  /**
   * A picture of the parts of characters as `camera` sees them at w × h (transparent where they are not): in each pixel, red is how much
   * of it is the arms and hands, green the head, blue what is held (by the bones its vertices follow, weighted as they are, so the parts
   * blend at the joints). What a promo shot's fade mask keeps whole by.
   */
  partsPicture(actors: Actor[], camera: THREE.PerspectiveCamera, w: number, h: number): HTMLCanvasElement {
    const target = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.NoColorSpace });
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[], boolean][] = [];
    const made: (THREE.ShaderMaterial | THREE.DataTexture)[] = [];
    const ARMS = /(upperarm|lowerarm|forearm|elbow|wrist|hand|finger|thumb|index|middle|ring|pinky|pinkie)/i, HEAD = /(head|neck|jaw|eye|lid|brow|lip|cheek|tongue|teeth|ear|nose|mouth|hat)/i;
    const groupsOf = new Map<THREE.Skeleton, THREE.DataTexture>();
    const groups = (skeleton: THREE.Skeleton | undefined, held: boolean) => {
      const texture = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1, THREE.RGBAFormat);
      const data = texture.image.data as Uint8Array;
      skeleton?.bones.slice(0, 256).forEach((b, i) => {
        const name = b.name;
        // (the weapon's own bones are part of it, not of the hand it hangs from)
        const weapon = held || /weapon|prp_|prop/i.test(name);
        data[i * 4] = !weapon && ARMS.test(name) && !/handle/i.test(name) ? 255 : 0;
        data[i * 4 + 1] = !weapon && HEAD.test(name) ? 255 : 0;
        data[i * 4 + 2] = weapon ? 255 : 0;
        data[i * 4 + 3] = 255;
      });
      texture.needsUpdate = true;
      made.push(texture);
      return texture;
    };
    for (const a of this.actorList) {
      const shown = actors.includes(a);
      for (const m of a.meshes()) {
        swapped.push([m, m.material, m.visible]);
        if (!shown) { m.visible = false; continue; }
        const held = a.isHeldMesh(m) || a.isPropMesh(m);
        const skeleton = (m as THREE.SkinnedMesh).skeleton;
        let tex = skeleton && !held ? groupsOf.get(skeleton) : undefined;
        if (!tex) { tex = groups(skeleton, held); if (skeleton && !held) groupsOf.set(skeleton, tex); }
        const mat = makePartsMaterial(tex);
        made.push(mat);
        m.material = mat;
      }
    }
    const hidden: THREE.Object3D[] = [...this.shadowQuads(), ...this.editorObjects, this.floorGrid.mesh, ...this.particleGroups()];
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const background = this.scene.background;
    this.scene.background = null;
    const prevClear = this.renderer.getClearColor(new THREE.Color()), prevAlpha = this.renderer.getClearAlpha();
    const pixels = new Uint8Array(w * h * 4);
    try {
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setRenderTarget(target);
      this.renderer.clear();
      this.renderer.render(this.scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    } finally {
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(prevClear, prevAlpha);
      this.scene.background = background;
      hidden.forEach((o, i) => (o.visible = wasVisible[i]));
      for (const [m, mat, vis] of swapped) { m.material = mat; m.visible = vis; }
      for (const x of made) x.dispose();
      target.dispose();
    }
    // (the target's rows are bottom up)
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    const row = w * 4;
    for (let y = 0; y < h; y++) img.data.set(pixels.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /**
   * How much of a worn item `camera` sees, at a small size: `seen` is the share of its pixels that nothing else (an arm, a weapon, the
   * character itself) is in front of, `area` the share of the picture it covers, with nothing in front of it, and `rect` where what is
   * seen of it is in the picture (normalized device coordinates; null when none of it is). What a promo thumbnail's pose is chosen by, and
   * what it is framed on: an item's model can reach well past what shows of it (a boot's leg inside the trousers). (The particle effects are
   * no part of it.)
   */
  itemCoverage(actor: Actor, itemId: number, camera: THREE.PerspectiveCamera, size = 96): { seen: number; area: number; rect: { x0: number; y0: number; x1: number; y1: number } | null } {
    const slots = new Set(actor.cosmeticMeshes(itemId).map(({ mesh }) => mesh.userData.cosmeticSlot as number | undefined).filter((s): s is number => !!s));
    if (!slots.size) return { seen: 0, area: 0, rect: null };
    const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.NoColorSpace });
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[], boolean][] = [];
    for (const a of this.actorList) {
      for (const m of a.meshes()) {
        const slot = (m.userData.cosmeticSlot as number | undefined) ?? 0;
        const key = a.id * 256 + slot;
        let mat = this.pickMaterials.get(key);
        if (!mat) { mat = makePickMaterial(a.id, slot); this.pickMaterials.set(key, mat); }
        swapped.push([m, m.material, m.visible]);
        m.material = mat;
      }
    }
    const hidden: THREE.Object3D[] = [...this.shadowQuads(), ...this.editorObjects, this.floorGrid.mesh, ...this.particleGroups()];
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const background = this.scene.background;
    this.scene.background = null;
    const prevClear = this.renderer.getClearColor(new THREE.Color()), prevAlpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    const pixels = new Uint8Array(size * size * 4);
    // (how many of the seen pixels are in each column and row: where the item is, its few stray bits left out)
    const cols = new Uint32Array(size), rows = new Uint32Array(size);
    const count = (bounds = false) => {
      this.renderer.setRenderTarget(target);
      this.renderer.clear();
      this.renderer.render(this.scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
      let n = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (!(pixels[i + 3] > 0 && pixels[i] === actor.id && slots.has(pixels[i + 1]))) continue;
        n++;
        if (bounds) { cols[(i / 4) % size]++; rows[Math.floor(i / 4 / size)]++; }
      }
      return n;
    };
    let seen = 0, alone = 0;
    try {
      seen = count(true);
      // the item with nothing in front of it: everything else hidden
      for (const [m] of swapped) if (!slots.has((m.userData.cosmeticSlot as number | undefined) ?? 0) || !actor.meshes().includes(m)) m.visible = false;
      alone = count();
    } finally {
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(prevClear, prevAlpha);
      this.scene.background = background;
      hidden.forEach((o, i) => (o.visible = wasVisible[i]));
      for (const [m, mat, vis] of swapped) { m.material = mat; m.visible = vis; }
      target.dispose();
    }
    // where the item is: from the 3rd to the 97th hundredth of its seen pixels across and up (a model can have a few stray bits far off,
    // such as a boot's with some by the hands); the rows read back start at the bottom, as device coordinates do
    const span = (hist: Uint32Array): [number, number] => {
      const cut = seen * 0.03;
      let lo = 0, hi = size - 1, sum = 0;
      while (lo < size - 1 && sum + hist[lo] <= cut) sum += hist[lo++];
      sum = 0;
      while (hi > lo && sum + hist[hi] <= cut) sum += hist[hi--];
      return [(lo / size) * 2 - 1, ((hi + 1) / size) * 2 - 1];
    };
    const [rx0, rx1] = span(cols), [ry0, ry1] = span(rows);
    const rect = seen ? { x0: rx0, y0: ry0, x1: rx1, y1: ry1 } : null;
    return { seen: alone ? Math.min(1, seen / alone) : 0, area: alone / (size * size), rect };
  }

  /** Puts orbit, zoom and pan on the mouse buttons the user chose (Settings, Hotkeys); a button with none of them does nothing in the view. */
  setNavButtons() {
    const buttons = { LEFT: -1, MIDDLE: -1, RIGHT: -1 };
    const slot = (n: number) => (n === 0 ? "LEFT" : n === 1 ? "MIDDLE" : "RIGHT") as keyof typeof buttons;
    for (const [id, action] of [["nav.orbit", THREE.MOUSE.ROTATE], ["nav.zoom", THREE.MOUSE.DOLLY], ["nav.pan", THREE.MOUSE.PAN]] as const) {
      const b = mouseButtonOf(id);
      if (b >= 0) buttons[slot(b)] = action;
    }
    this.controls.mouseButtons = buttons as unknown as typeof this.controls.mouseButtons;
  }

  /**
   * Ctrl + left-drag turns a directional light, as hlmv does, whatever is selected: the selected light when it is a directional one, else
   * the first directional light of the scene (point and spot lights have their gizmo for it).
   */
  private installLightDrag() {
    const el = this.renderer.domElement;
    let last: { x: number; y: number } | null = null;
    /** The rig light being turned (null: the one light of a scene without a rig). */
    let target: { azimuth: number; elevation: number } | null = null;
    el.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0 || !e.ctrlKey || this.lightGizmos.hot) return;
        const rig = this.light.rig;
        if (rig) {
          const selected = rig.lights.find(l => l.id === rig.selected);
          target = (selected?.type === "directional" ? selected : rig.lights.find(l => l.type === "directional")) ?? null;
          if (!target) return;
        } else target = null;
        e.stopImmediatePropagation(); // keep OrbitControls out of it
        last = { x: e.clientX, y: e.clientY };
        el.setPointerCapture(e.pointerId);
      },
      true,
    );
    el.addEventListener("pointermove", (e) => {
      if (!last) return;
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      last = { x: e.clientX, y: e.clientY };
      if (this.light.rig) {
        if (target) {
          [target.azimuth, target.elevation] = rotateLightDirection(target.azimuth, target.elevation, -dx * .5, dy * .5);
          this.updateLight(); this.onLightChange(this.getLight());
        }
        return;
      }
      const [azimuth, elevation] = rotateLightDirection(this.light.azimuth, this.light.elevation, dx * .5, -dy * .5);
      this.setLight({
        ...this.light,
        azimuth, elevation,
      });
      this.onLightChange(this.getLight());
    });
    const end = () => (last = null);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  getLight(): LightState {
    return { ...this.light, rig: this.light.rig ? structuredClone(this.light.rig) : undefined };
  }

  setLight(l: LightState) {
    this.light = { ...l, rig: l.rig ? parseLightingRig(l.rig, l) : undefined };
    this.updateLight();
    this.updatePointLight();
  }

  /** Makes the outline of a character (or of several) blink for a moment (feedback for a click or a box that selected them). */
  flash(actors: Actor | Actor[], item: number | null = null) {
    this.endFlash();
    this.flashActors = Array.isArray(actors) ? [...actors] : [actors];
    this.flashItem = this.flashActors.length === 1 ? item : null;
    this.flashStart = performance.now();
  }

  /** The same blink for lights and cameras, which have no silhouette: a ring that opens and fades where each one is. */
  flashMarkers(items: { kind: "light" | "camera"; id: string }[]) {
    const host = this.renderer.domElement.parentElement;
    if (!host) return;
    const canvas = this.renderer.domElement.getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    const rig = this.light.rig;
    for (const item of items) {
      let place: THREE.Vector3 | null = null;
      if (item.kind === "camera") {
        const data = this.cameras.cameras.find((c) => c.id === item.id);
        if (data && !this.cameras.active) place = new THREE.Vector3(...data.position);
      } else {
        const l = rig?.lights.find((x) => x.id === item.id);
        if (l && l.type !== "directional") place = new THREE.Vector3(...l.position);
      }
      if (!place) continue;
      const p = place.project(this.camera);
      if (p.z > 1) continue;
      const ring = document.createElement("div");
      ring.className = "markerFlash";
      ring.style.left = `${canvas.left - frame.left + (p.x + 1) * canvas.width / 2}px`;
      ring.style.top = `${canvas.top - frame.top + (1 - p.y) * canvas.height / 2}px`;
      ring.style.animationDuration = `${FLASH_MS}ms`;
      ring.onanimationend = () => ring.remove();
      host.append(ring);
    }
  }

  /** What flashes: the character's meshes, or only the meshes of the clicked cosmetic. */
  private flashMeshes(a: Actor): THREE.Mesh[] {
    const all = a.meshes();
    if (this.flashItem === null) return all;
    const own = all.filter((m) => a.cosmeticItemAt((m.userData.cosmeticSlot as number | undefined) ?? 0) === this.flashItem);
    return own.length > 0 ? own : all;
  }

  private selectionStrength = SELECT_OPACITY;
  /** How strong the outline that stays around what is selected is (0..1); the glow of a click is as strong in proportion. */
  setSelectionOpacity(value: number) {
    this.selectionStrength = Math.max(0, Math.min(1, value));
    this.applyHighlights();
  }

  /** Colour ("#rrggbb", as shown on screen) of the glow around a clicked character or cosmetic. */
  setFlashColor(color: string) {
    this.presentMaterial.uniforms.uOutlineColor.value.set(/^#[0-9a-f]{6}$/i.test(color.trim()) ? color.trim() : "#e08a3c");
    this.applyHighlights();
  }

  /** The outline that stays around what is selected: the characters (drawn around their silhouette), the lights and the cameras (their markers). */
  setSelectionHighlight(actors: Actor[], lights: string[], cameras: string[]) {
    this.outlined = actors;
    this.outlinedLights = lights;
    this.outlinedCameras = cameras;
    this.applyHighlights();
  }

  /** Outlines a prop of the map as the selection is (its parts: see `MapScene.propOutlineParts`; none: no prop). */
  setMapPropHighlight(parts: { obj: THREE.Object3D; i: number }[]) {
    this.outlinedProp = parts;
    this.applyHighlights();
  }

  /** Turns the selection outline on or off. */
  setSelectionOutline(on: boolean) {
    this.outlineOn = on;
    this.applyHighlights();
  }

  private applyHighlights() {
    const colour = this.presentMaterial.uniforms.uOutlineColor.value as THREE.Color;
    this.lightGizmos.setHighlight(this.outlineOn ? this.outlinedLights : [], colour);
    this.cameras.setHighlight(this.outlineOn ? this.outlinedCameras : [], colour);
    if ((!this.outlineOn || !this.outlined.length) && !this.outlinedProp.length) this.presentMaterial.uniforms.uSelOutline.value = 0;
  }

  /** Draws the selected characters flat into the selection target (one extra, flat draw of them per frame) and shows the outline. */
  private updateSelectionOutline() {
    const actors = this.outlineOn ? this.outlined.filter((a) => this.actorList.includes(a) && a.hasModel) : [];
    // (a clicked prop of the map is outlined whether the selection's outline is on or not: it is how the click shows)
    const props = this.world?.visible ? this.outlinedProp : [];
    const u = this.presentMaterial.uniforms;
    if (!actors.length && !props.length) {
      u.uSelOutline.value = 0;
      return;
    }
    const r = this.renderer;
    const buf = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.selectTarget.width !== buf.x || this.selectTarget.height !== buf.y) this.selectTarget.setSize(buf.x, buf.y);
    this.flashMaterial ??= makePickMaterial(255, 0);
    const meshes = actors.flatMap((a) => a.meshes());
    for (const m of meshes) m.layers.enable(SELECT_LAYER);
    const background = this.scene.background;
    const hidden = [...this.shadowQuads()];
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    this.scene.background = null;
    this.camera.layers.set(SELECT_LAYER);
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.selectTarget);
    r.clear();
    const autoClear = r.autoClear;
    r.autoClear = false;
    if (meshes.length) {
      this.scene.overrideMaterial = this.flashMaterial;
      r.render(this.scene, this.camera);
    }
    for (const m of meshes) m.layers.disable(SELECT_LAYER);
    if (props.length) {
      // the map's prop: its own instance of the map's mesh, drawn flat (the mesh draws its other instances off screen)
      const mat = (this.propOutlineMaterial ??= makePropOutlineMaterial());
      const before = props.map((p) => p.obj.onBeforeRender);
      for (const p of props) {
        p.obj.layers.enable(SELECT_LAYER);
        p.obj.onBeforeRender = () => { mat.uniforms.uInstance.value = p.i; mat.uniformsNeedUpdate = true; };
      }
      this.scene.overrideMaterial = mat;
      r.render(this.scene, this.camera);
      props.forEach((p, i) => { p.obj.layers.disable(SELECT_LAYER); p.obj.onBeforeRender = before[i]; });
    }
    r.autoClear = autoClear;
    r.setRenderTarget(null);
    this.camera.layers.set(0);
    this.scene.overrideMaterial = null;
    this.scene.background = background;
    r.setClearColor(prevClear, prevAlpha);
    hidden.forEach((o, i) => (o.visible = wasVisible[i]));
    u.uSelOutline.value = this.selectionStrength;
    u.uTexel.value.set(1 / buf.x, 1 / buf.y);
  }

  private endFlash() {
    for (const a of this.flashActors) for (const m of a.meshes()) m.layers.disable(FLASH_LAYER);
    this.flashActors = [];
    this.presentMaterial.uniforms.uOutline.value = 0;
  }

  /**
   * While a flash runs: draws the character alone (layer 1, flat) into the mask target and sets how strong the outline is. It costs
   * one extra, flat draw of that character per frame for under a second, and nothing otherwise.
   */
  private updateFlash(now: number) {
    const flashing = this.flashActors.filter((a) => this.actorList.includes(a));
    if (!flashing.length) { if (this.flashActors.length) this.endFlash(); return; }
    const t = (now - this.flashStart) / FLASH_MS;
    if (t >= 1) {
      this.endFlash();
      return;
    }
    const r = this.renderer;
    const buf = r.getDrawingBufferSize(new THREE.Vector2());
    if (this.flashTarget.width !== buf.x || this.flashTarget.height !== buf.y) this.flashTarget.setSize(buf.x, buf.y);
    this.flashMaterial ??= makePickMaterial(255, 0);
    for (const a of flashing) for (const m of this.flashMeshes(a)) m.layers.enable(FLASH_LAYER);
    const background = this.scene.background;
    const hidden = [...this.shadowQuads()];
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    this.scene.background = null;
    this.scene.overrideMaterial = this.flashMaterial;
    this.camera.layers.set(FLASH_LAYER);
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.flashTarget);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    this.camera.layers.set(0);
    this.scene.overrideMaterial = null;
    this.scene.background = background;
    r.setClearColor(prevClear, prevAlpha);
    hidden.forEach((o, i) => (o.visible = wasVisible[i]));
    // starts at its strongest and eases out (a smoothstep, so it neither pops off nor lingers at the end)
    const fade = 1 - t * t * (3 - 2 * t);
    const u = this.presentMaterial.uniforms;
    u.uOutline.value = this.selectionStrength * (FLASH_OPACITY / SELECT_OPACITY) * fade;
    u.uTexel.value.set(1 / buf.x, 1 / buf.y);
  }

  /** Shows or hides the ground shadow and sets its direction, length, blur and strength. */
  setShadow(p: ShadowParams) {
    this.setShadows([p]);
  }

  /** The ground shadows of the scene, one decal for each. */
  setShadows(list: readonly ShadowParams[]) {
    this.shadowParams = list.map((p) => ({ ...p }));
  }

  /**
   * Where the characters are now and how far they reach (centre on the floor, radius), for what follows them about: the ground shadows and
   * the lights' shadow maps. Not where they were last framed (this.center): one walked off in Play mode keeps his whole shadow.
   */
  private liveExtent(): { cx: number; cz: number; cy: number; radius: number } {
    const live = new THREE.Box3(), one = new THREE.Box3();
    for (const a of this.actorList) if (a.hasModel && !a.inspectOnly) live.union(a.placedBounds(one));
    if (live.isEmpty()) return { cx: this.center.x, cz: this.center.z, cy: this.center.y, radius: this.radius };
    const size = live.getSize(new THREE.Vector3());
    const cx = (live.min.x + live.max.x) / 2, cz = (live.min.z + live.max.z) / 2, cy = (live.min.y + live.max.y) / 2;
    // (the reference pose's box, with room for the arms and props a pose reaches out with; the framed group's own while they are still there)
    const near = Math.hypot(cx - this.center.x, cz - this.center.z) < 1;
    return { cx, cz, cy, radius: Math.max(Math.max(size.x, size.y, size.z) * 0.5 * 1.2, near ? this.radius : 0) };
  }

  /** Draws every shadow of the list (the ones that went off the list are hidden, their decals kept for later). */
  private updateShadows(floorY: number, moved: boolean) {
    while (this.groundShadows.length < this.shadowParams.length) this.groundShadows.push(new GroundShadow(this.renderer, this.scene));
    const off = { ...DEFAULT_SHADOW, enabled: false };
    const quads = this.shadowQuads();
    // a lone inspected item (just a head, say) has no body down to the floor, so its cast shadow reads as a stray blob: it casts none
    const inspectMeshes = this.actorList.filter((a) => a.inspectOnly).flatMap((a) => a.meshes());
    // (a map casts none of it: its floors take the characters' shadow themselves)
    const world = this.world?.visible ? [this.world] : [];
    const { cx, cz, radius } = this.liveExtent();
    this.groundShadows.forEach((s, i) => s.update(this.shadowParams[i] ?? off, cx, cz, radius, floorY, [this.floorGrid.mesh, this.facingMarker, ...this.editorObjects, ...quads, ...inspectMeshes, ...world], moved));
  }

  /** Draws the characters flat into `target`: red for the ones the fog leaves alone, black for the others, nearest in front. */
  private renderFogMask(target: THREE.WebGLRenderTarget, cam: THREE.Camera) {
    const r = this.renderer;
    this.fogFreeMaterial ??= makePickMaterial(255, 0);
    this.fogHeldMaterial ??= makePickMaterial(0, 0);
    const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
    const hidden: THREE.Object3D[] = [this.floorGrid.mesh, this.facingMarker, ...this.shadowQuads()];
    // the editor's own things (the gizmos, the light and camera markers) are drawn in red too: the fog does not lie over them
    const editorSwapped: [THREE.Object3D, THREE.Material | THREE.Material[]][] = [];
    for (const root of this.editorObjects) {
      root.traverseVisible((o) => {
        const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!material) return;
        editorSwapped.push([o, material]);
        (o as THREE.Mesh).material = Array.isArray(material) ? material.map((m) => this.fogRedMaterial(m)) : this.fogRedMaterial(material);
      });
    }
    for (const a of this.actorList) {
      for (const m of a.meshes()) {
        if (m.userData.preview) {
          hidden.push(m); // the tint of a selection in progress is not a character
          continue;
        }
        swapped.push([m, m.material]);
        m.material = a.fogged ? this.fogHeldMaterial : this.fogFreeMaterial;
      }
    }
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const background = this.scene.background;
    this.scene.background = null;
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(target);
    r.clear();
    r.render(this.scene, cam);
    r.setRenderTarget(null);
    r.setClearColor(prevClear, prevAlpha);
    this.scene.background = background;
    hidden.forEach((o, i) => (o.visible = wasVisible[i]));
    for (const [m, mat] of swapped) m.material = mat;
    for (const [o, mat] of editorSwapped) (o as THREE.Mesh).material = mat;
  }

  private readonly fogRedMaterials = new WeakMap<THREE.Material, THREE.Material>();
  /** A red copy of a material of the editor (lines, points, sprites or meshes) that keeps what decides where it shows: its depth test, its size and its opacity. */
  private fogRedMaterial(original: THREE.Material): THREE.Material {
    let red = this.fogRedMaterials.get(original);
    if (!red) {
      const o = original as THREE.Material & { map?: THREE.Texture | null; size?: number; sizeAttenuation?: boolean };
      if (original instanceof THREE.LineBasicMaterial) red = new THREE.LineBasicMaterial({ color: 0xff0000 });
      else if (original instanceof THREE.PointsMaterial) red = new THREE.PointsMaterial({ color: 0xff0000, size: o.size, sizeAttenuation: o.sizeAttenuation, map: o.map ?? null, alphaTest: o.map ? 0.5 : 0 });
      else if (original instanceof THREE.SpriteMaterial) red = new THREE.SpriteMaterial({ color: 0xff0000, map: o.map ?? null, alphaTest: o.map ? 0.5 : 0 });
      else red = new THREE.MeshBasicMaterial({ color: 0xff0000, side: original.side });
      this.fogRedMaterials.set(original, red);
    }
    red.depthTest = original.depthTest;
    red.depthWrite = false;
    red.transparent = original.transparent;
    red.opacity = original.opacity;
    return red;
  }

  /** Attaches the depth texture to the scene target while the fog or the occlusion needs it, and takes it off again afterwards. */
  private ensureSceneDepth(needed: boolean) {
    const target = this.sceneTarget;
    if (needed === !!target.depthTexture) return;
    if (needed) target.depthTexture = new THREE.DepthTexture(target.width, target.height);
    else {target.depthTexture?.dispose(); target.depthTexture = null;}
    target.dispose(); // its framebuffer is built again with or without the texture
    this.presentMaterial.uniforms.tDepth.value = target.depthTexture;
  }

  /** While ambient occlusion is on: measures it from this frame's depth. */
  private updateAo() {
    this.aoUniforms.uAoOn.value = this.ao.enabled ? 1 : 0;
    if (!this.ao.enabled || !this.sceneTarget.depthTexture) return;
    this.aoPass ??= new AoPass();
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.camera.updateMatrixWorld();
    this.aoUniforms.tAo.value = this.aoPass.render(this.renderer, this.sceneTarget.depthTexture, this.camera, buf.x, buf.y, this.ao, this.charHeight);
  }

  /** The size of the picture for the effects, and the glow of bloom while it is on. */
  private updateLook() {
    const buf = this.renderer.getDrawingBufferSize(this.lookRes);
    // through a camera the effects belong to its picture (vignette, grain and the rest are laid out on the frame, as in a screenshot)
    const shot = this.cameras.active ? this.cameras.shotFrame : null;
    if (shot) { this.lookUniforms.uLookFrame.value.set(shot.x, shot.y, shot.w, shot.h); this.lookRes.set(shot.pixels.w, shot.pixels.h); }
    else this.lookUniforms.uLookFrame.value.set(0, 0, 1, 1);
    // the picture the final pass reads: the scene (or the average of its moments), blurred by the depth of field when that is on
    let source: THREE.Texture = this.motionTexture ?? this.sceneTarget.texture;
    const dof = this.look.dof;
    if (dof?.enabled && this.sceneTarget.depthTexture) {
      this.dofPass ??= new DofPass();
      source = this.dofPass.render(this.renderer, source, this.sceneTarget.depthTexture, this.camera, buf.x, buf.y, dof, this.dofFocusDistance(this.camera), this.charHeight);
    } else if (this.dofPass) {
      this.dofPass.dispose();
      this.dofPass = null;
    }
    if (!this.motionTexture && this.motionAcc) { this.motionAcc.dispose(); this.motionAcc = null; }
    this.presentMaterial.uniforms.tScene.value = source;
    {
      const cc = this.colorCorrection?.(this.camera.getWorldPosition(new THREE.Vector3())) ?? null;
      const u = this.presentMaterial.uniforms;
      const [a, b] = cc?.picks ?? [];
      u.tCC.value = cc?.lut ?? null;
      u.uCCCount.value = cc?.count ?? 1;
      (u.uCCIndex.value as THREE.Vector2).set(a?.index ?? 0, b?.index ?? 0);
      (u.uCCWeight.value as THREE.Vector2).set(a?.weight ?? 0, b?.weight ?? 0);
      const now = performance.now() / 1000;
      this.pyroPost.update(this.pyroland, this.pyroDof, this.pyroBorder, now, this.pyroAt ? Math.min(0.1, now - this.pyroAt) : 0, this.camera, buf.x, buf.y);
      this.pyroAt = now;
    }
    const bloom = this.look.bloom;
    if (bloom?.enabled && bloom.intensity > 0) {
      this.bloomPass ??= new BloomPass();
      this.presentMaterial.uniforms.tBloom.value = this.bloomPass.render(this.renderer, source, buf.x, buf.y, bloom);
    } else if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
      this.presentMaterial.uniforms.tBloom.value = null;
    }
  }

  /** The reflection in the floor: where the plane is, and the picture of the scene that it shows. */
  private updateReflection(floorY: number) {
    const unit = Math.max(1, this.actorList.reduce((h, a) => Math.max(h, a.bindHeight), 0));
    this.reflection.update(this.look.reflection ?? null, this.center.x, this.center.z, floorY, unit);
    if (!this.reflection.mesh.visible) return;
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.reflection.render(this.renderer, this.scene, this.camera, buf.x, buf.y, this.reflectionHidden());
  }

  /** What is not part of the world in the picture of the mirror: the floor and its shadows, the grid and the gizmos. */
  private reflectionHidden(): THREE.Object3D[] {
    return [...this.shadowQuads(), this.floorGrid.mesh, this.facingMarker, ...this.editorObjects];
  }

  /** The distance (along the way the camera looks) from `cam` to the middle of the selected character, or of what the view looks at. */
  private dofFocusDistance(cam: THREE.Camera): number {
    const actor = this.selectedActor;
    const centre = actor ? actor.offset.clone().add(new THREE.Vector3(0, actor.bindHeight * 0.5, 0)) : this.controls.target.clone();
    const forward = cam.getWorldDirection(new THREE.Vector3());
    return Math.max(0.1, centre.sub(cam.getWorldPosition(new THREE.Vector3())).dot(forward));
  }

  /**
   * The floor (the ground plane, the reflection, the grid and the shadows) is made of see-through things that are drawn in order, after
   * everything solid: a marker of the editor that is solid (the bulb of a light, the lines of its cone) would be drawn before them and
   * covered by them. So the markers are see-through things too, drawn after the floor.
   */
  private sortEditorAfterFloor() {
    for (const root of this.editorObjects) {
      root.traverse((o) => {
        const material = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!material) return;
        for (const m of Array.isArray(material) ? material : [material]) if (!m.transparent) m.transparent = true;
        if (o.renderOrder < 0) o.renderOrder = 0;
      });
    }
  }

  /** The scene of this frame into the scene target: with motion blur in the view when it is asked for, the average of a few moments of it. */
  private renderLiveScene(): THREE.Texture | null {
    const mb = this.look.motionBlur;
    if (!(mb?.enabled && mb.preview && mb.shutter > 0)) {
      this.renderSceneAndParticles(this.camera);
      return null;
    }
    this.motionAcc ??= new MotionAccumulator();
    return this.renderSubframes(() => { this.renderer.setRenderTarget(this.sceneTarget); this.renderSceneAndParticles(this.camera); }, this.sceneTarget.texture, Math.min(mb.samples, 8), mb.shutter, this.sceneTarget.width, this.sceneTarget.height, this.motionAcc);
  }

  /**
   * Motion blur: the characters are posed at a few moments of their animations around the time they show (the moments of an exposure),
   * `renderOne` draws the scene for each into `source`, and the pictures are averaged. The moment closest to the middle is drawn last, so
   * that its depth is the picture's. The characters are put back at their own time at the end.
   */
  private renderSubframes(renderOne: () => void, source: THREE.Texture, samples: number, shutter: number, w: number, h: number, acc: MotionAccumulator): THREE.Texture {
    const moving = this.actorList.filter((a) => a.playback.clip && a.playback.clip.frames > 1);
    const base = moving.map((a) => a.playback.time);
    const offsets = subframeOffsets(samples, shutter);
    acc.begin(this.renderer, w, h);
    for (const dt of offsets) {
      moving.forEach((a, i) => { a.playback.time = base[i] + dt * a.playback.speed; a.poseBones(); });
      renderOne();
      acc.add(source, 1 / offsets.length);
    }
    moving.forEach((a, i) => { a.playback.time = base[i]; a.poseBones(); });
    return acc.texture;
  }

  /** Sets the look effects (the ones that are on go over the picture, in the live view and in screenshots). */
  setLook(states: LookStates) {
    this.look = states;
    applyLookUniforms(this.lookUniforms, states);
  }

  /** Sets the ambient occlusion over the picture. */
  setAo(a: AoState) {
    this.ao = { ...a };
    this.aoUniforms.uAoStrength.value = a.strength;
    this.aoUniforms.uAoPower.value = a.power;
    this.aoUniforms.uAoTint.value.set(...aoTintRgb(a.tint));
    this.aoUniforms.uAoBleed.value = a.bleed;
  }

  getAo(): AoState {
    return { ...this.ao };
  }

  /** The rim lights (the first MAX_RIM_LIGHTS that are on shine). */
  setRimLights(list: readonly RimLightState[]) {
    const on = list.map(parseRimLight).filter((r) => r.enabled).slice(0, MAX_RIM_LIGHTS);
    const u = this.shared;
    u.uStudioRimCount.value = on.length;
    on.forEach((rim, i) => {
      const radians = rim.direction * Math.PI / 180;
      u.uStudioRimColor.value[i].copy(displayColor(rim.color));
      u.uStudioRimStrength.value[i] = rim.strength;
      u.uStudioRimPower.value[i] = .5 + (1 - rim.width) * 12;
      u.uStudioRimDirection.value[i].set(Math.cos(radians), Math.sin(radians));
      u.uStudioRimSoftness.value[i] = rim.softness;
      u.uStudioRimAllAround.value[i] = rim.allAround ? 1 : 0;
      u.uStudioRimPainted.value[i] = rim.painted ? 1 : 0;
      u.uStudioRimLine.value[i].set(rim.cutoff, rim.edgeSoftness);
    });
  }

  /** Gives the final picture's shader what it needs to place the fog in the world: the camera, the floor and the height of a character. */
  private updateFogWorld(floorY: number, seconds: number) {
    this.charHeight = Math.max(1, this.actorList.reduce((h, a) => Math.max(h, a.bindHeight), 0));
    if (!this.fogOn) return;
    const u = this.presentMaterial.uniforms;
    this.camera.updateMatrixWorld();
    (u.uInvViewProj.value as THREE.Matrix4).copy(this.camera.matrixWorld).multiply(this.camera.projectionMatrixInverse);
    this.camera.getWorldPosition(u.uCamPos.value as THREE.Vector3);
    this.camera.getWorldDirection(u.uCamForward.value as THREE.Vector3);
    u.uBackDist.value = Math.max(1, this.camera.position.distanceTo(this.controls.target));
    this.fogUniforms.uFogBase.value = floorY;
    this.fogUniforms.uFogHeight.value = this.charHeight;
    // a mist drifts with the clock and glows toward the main light
    this.fogUniforms.uFogTime.value = seconds;
    this.fogUniforms.uFogSun.value.copy(this.shared.uLightDir.value);
    this.fogUniforms.uFogSunColor.value.copy(this.shared.uLightColor.value);
  }

  /** While the fog is on and some character is exempt from it: marks the pixels of those characters, one flat extra draw per frame. */
  private updateFogMask() {
    const needed = this.fogOn && (this.actorList.some((a) => !a.fogged) || this.editorObjects.some((o) => o.visible));
    this.fogUniforms.uFogMaskOn.value = needed ? 1 : 0;
    if (!needed) return;
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    if (this.fogMaskTarget.width !== buf.x || this.fogMaskTarget.height !== buf.y) this.fogMaskTarget.setSize(buf.x, buf.y);
    this.renderFogMask(this.fogMaskTarget, this.camera);
  }

  /** Sets the gradient fogs over the picture (the ones that are on are laid over it in the order of the list). */
  setFogs(list: readonly FogState[]) {
    this.fogOn = list.some((f) => f.enabled);
    applyFogUniforms(this.fogUniforms, list);
  }

  setLightGizmoVisible(v: boolean) {
    this.gizmo.visible = v;
  }

  private updateLight() {
    const rig = this.light.rig;
    const { azimuth, elevation, intensity, color, ambient, ambientColor, followCamera } = { ...this.light, ...(rig ? { intensity: 0 } : {}) };
    const az = (azimuth * Math.PI) / 180;
    const el = (elevation * Math.PI) / 180;
    // +Z points toward the viewer (camera space) or toward the model's front (world space).
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    if (followCamera) dir.applyQuaternion(this.camera.quaternion);
    this.shared.uLightDir.value.copy(dir);
    // The picker colour is a display (gamma) colour, converted to linear like the material tints.
    const [r, g, b] = [1, 3, 5].map((i) => Math.pow(parseInt(color.slice(i, i + 2), 16) / 255, 2.2) * intensity);
    this.shared.uLightColor.value.set(r, g, b);
    // Same conversion as the light colour: the picker value is a display colour, converted to linear, times the level.
    const [ar, ag, ab] = [1, 3, 5].map((i) => Math.pow(parseInt(ambientColor.slice(i, i + 2), 16) / 255, 2.2) * ambient);
    for (const a of this.shared.uAmbient.value) a.set(ar, ag, ab);
    const avg = (this.shared.uAmbient.value as THREE.Vector3[]).reduce((s, a) => s + 0.2126 * a.x + 0.7152 * a.y + 0.0722 * a.z, 0) / 6;
    this.shared.uAverageAmbient.value = Math.max(0, Math.min(avg, 1));
    // the light settings' (each character's light of a map is set as its meshes are drawn: see applyActorWorldLights)
    this.baseLight.dir.copy(this.shared.uLightDir.value);
    this.baseLight.color.copy(this.shared.uLightColor.value);
    (this.shared.uAmbient.value as THREE.Vector3[]).forEach((a, i) => this.baseLight.ambient[i].copy(a));
    this.baseLight.average = this.shared.uAverageAmbient.value;
    this.appliedLight = null;

    const bulb = this.gizmo.getObjectByName("bulb") as THREE.Mesh;
    const ray = this.gizmo.getObjectByName("ray") as THREE.Line;
    bulb.position.copy(this.center).addScaledVector(dir, this.radius * 1.9);
    bulb.scale.setScalar(this.radius * 0.03);
    ray.geometry.setFromPoints([bulb.position, this.center]);
    // on a map, what is in the scene is lit by the map where it stands (see applyActorWorldLights), not by the studio lights too
    const onMap = !!this.world?.visible && this.mapLight && !this.studioLightsOnMap && !this.mapLightMixed && !this.mapNeedsRig;
    this.lightingRenderer.update(onMap ? undefined : rig, this.camera);
    this.rigOn = (this.shared as unknown as { uRigCount: { value: number } }).uRigCount.value;
    if (rig) {
      this.gizmo.visible = false;
    }
  }

  private lightAnchor(): THREE.Vector3 { return this.selectedActor ? this.selectedActor.offset.clone().add(new THREE.Vector3(0,this.selectedActor.bindHeight*.5,0)) : this.center.clone(); }
  lightSpawnPosition(): [number, number, number] { const radius=this.selectedActor?.bindHeight ? this.selectedActor.bindHeight*.65 : this.radius;return this.lightAnchor().add(new THREE.Vector3(radius,radius,radius*1.5)).toArray() as [number, number, number]; }
  legacyPointPosition(): [number, number, number] { return this.shared.uPointPos.value.toArray(); }
  get sceneRadius(): number { return this.radius; }

  /** What is not part of the world for the shadows of the lights: the floor and its shadows, the grid and the gizmos. */
  private lightShadowExclude(): THREE.Object3D[] { return [...this.shadowQuads(), this.floorGrid.mesh, this.facingMarker, ...this.editorObjects]; }

  /** Turns the eyes that follow the camera toward `camera` (the view's, or the one a picture is taken with). */
  private aimEyesAt(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    const position = camera.getWorldPosition(this.tmpEyeCamera);
    for (const a of this.actorList) a.setEyeCamera(position);
  }
  private readonly tmpEyeCamera = new THREE.Vector3();

  /** Runs a shadow pass with the first-person player's body in it and the viewmodel out of it (C_TFPlayer's shadow is drawn in first person). */
  private shadowView(pass: () => void) {
    const player = this.firstPersonActor, vm = this.viewmodelShown ? this.vmActor : null;
    player?.shadowPass(true); vm?.shadowPass(false);
    try { pass(); } finally { player?.shadowPass(false); if (vm) vm.shadowPass(true); }
  }

  private renderLightShadows(moved: boolean) {
    const ext = this.liveExtent();
    this.lightingRenderer.render(this.renderer, this.scene, new THREE.Vector3(ext.cx, ext.cy, ext.cz), ext.radius, this.lightShadowExclude(), moved);
  }

  private fixedVerticalFov: number | null = null;
  /** A colour that was asked for behind everything (the studio of the icons); the sky is not shown while there is one. */
  private backgroundColor: number | null = null;
  /** The colour of the scene itself, behind everything when there is no sky and the studio does not ask for another. */
  private backdropColor = HLMV_BACKGROUND;
  /** A gradient or a picture behind everything (over the colour of the scene, under a sky), and the canvas it is painted on for the view. */
  private worldBackdrop: BackdropState | null = null;
  private backdropTexture: THREE.CanvasTexture | null = null;
  private backdropTimer = 0;
  private sky: THREE.CubeTexture | null = null;
  private skyRotation = 0;
  private skyBrightness = 1;
  /** Gives the view a vertical field of view of its own (degrees), whatever its shape; null: the horizontal one of the view setting. */
  setFixedVerticalFov(degrees: number | null, keepSize = false) {
    const before = this.camera.fov;
    this.fixedVerticalFov = degrees;
    this.resize();
    // keepSize: what is at the orbit's centre stays the same size on screen (a dolly zoom): the camera moves back as the field narrows
    if (!keepSize || this.cameras.activeCamera || this.camera.isOrthographicCamera || this.camera.fov === before) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = offset.length() * (Math.tan((before * Math.PI) / 360) / Math.tan((this.camera.fov * Math.PI) / 360));
    this.camera.position.copy(this.controls.target).addScaledVector(offset.normalize(), dist);
    this.camera.near = Math.max(0.1, dist / 100);
    this.camera.far = Math.max(this.camera.far, dist * 20);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  /** The colour of the scene behind everything when there is no sky ("#rrggbb"). */
  setBackdropColor(hex: string) {
    this.backdropColor = parseInt(hex.slice(1), 16);
    this.applyBackground();
  }

  /** A gradient or a picture behind the scene (null: the colour of the scene is what is behind it). */
  setWorldBackdrop(b: BackdropState | null) {
    this.worldBackdrop = b;
    this.rebuildBackdropTexture();
    this.applyBackground();
  }

  /** The background painted on a texture of w × h (long sides kept to what a card can hold). */
  private makeBackdropTexture(b: BackdropState, w: number, h: number): THREE.CanvasTexture {
    const k = Math.min(1, 4096 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    paintBackdrop(c.getContext("2d")!, c.width, c.height, b);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private rebuildBackdropTexture() {
    this.backdropTexture?.dispose();
    this.backdropTexture = null;
    if (!this.worldBackdrop) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.backdropTexture = this.makeBackdropTexture(this.worldBackdrop, Math.min(size.x, 2560), Math.min(size.y, 2560));
  }

  /** The colour behind everything (null: the usual grey, or the sky when there is one). */
  setBackground(color: number | null) {
    this.backgroundColor = color;
    this.applyBackground();
  }

  /** The plane at the floor (see groundPlane.ts). */
  /** Called every frame while a map is shown, before it is drawn: the camera, and whether the characters cast shadows (Ground shadows). */
  onWorldFrame: (camera: THREE.Camera, shadows: boolean) => void = () => {};

  /** Where the characters that are shown are (a sphere around them all) and the tallest one's height, for their shadows on a map; null: none. */
  shadowCasterBounds(): { sphere: THREE.Sphere; height: number } | null {
    const box = new THREE.Box3();
    let height = 0;
    for (const a of this.actorList) {
      if (!a.meshes().some((m) => m.visible)) continue;
      const h = Math.max(a.bindHeight, 16);
      height = Math.max(height, h);
      box.expandByPoint(a.offset.clone().add(new THREE.Vector3(-h * 0.5, 0, -h * 0.5)));
      box.expandByPoint(a.offset.clone().add(new THREE.Vector3(h * 0.5, h * 1.1, h * 0.5)));
    }
    return box.isEmpty() ? null : { sphere: box.getBoundingSphere(new THREE.Sphere()), height };
  }

  /** Draws the characters alone (their depth) with `camera` into `target`: the picture their shadows on a map are made from. */
  private readonly casterMaterial = new THREE.MeshBasicMaterial({ colorWrite: false });
  drawShadowCasters(camera: THREE.Camera, target: THREE.WebGLRenderTarget) { this.shadowView(() => this.drawShadowCastersNow(camera, target)); }
  private drawShadowCastersNow(camera: THREE.Camera, target: THREE.WebGLRenderTarget) {
    const scene = this.scene;
    // the top-level objects that hold a character's meshes stay; the rest (the map, the floor, the gizmos) is hidden meanwhile
    const keep = new Set<THREE.Object3D>();
    for (const a of this.actorList) {
      for (const m of a.meshes()) {
        let o: THREE.Object3D = m;
        while (o.parent && o.parent !== scene) o = o.parent;
        keep.add(o);
      }
    }
    const hidden: THREE.Object3D[] = [];
    for (const child of scene.children) {
      if (!keep.has(child) && child.visible) { child.visible = false; hidden.push(child); }
    }
    // within a character, only its solid models cast (its body, items and props: skinned meshes); its particle sprites, see-through
    // layers and helpers would cast squares
    for (const root of keep) {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !o.visible) return;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
        const solid = (o as THREE.SkinnedMesh).isSkinnedMesh && !!mat && !mat.transparent && mat.blending === THREE.NormalBlending && mat.depthWrite && !mat.userData.noShadow;
        if (!solid) { o.visible = false; hidden.push(o); }
      });
    }
    const background = scene.background, override = scene.overrideMaterial, before = this.renderer.getRenderTarget();
    scene.background = null;
    scene.overrideMaterial = this.casterMaterial;
    this.renderer.setRenderTarget(target);
    this.renderer.clear(true, true, false);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(before);
    scene.overrideMaterial = override;
    scene.background = background;
    for (const o of hidden) o.visible = true;
  }
  /**
   * The map's light where the characters are (in place of the light settings' ambient and main light, as the game lights a model):
   * the ambient cube (+X -X +Y -Y +Z -Z of the view) and the key light (direction toward it, colour); null: the light settings.
   */
  private worldLight: WorldLight | null = null;
  /** With a map shown, the studio lights (the light rig) light the characters too (see the setting of that name). */
  studioLightsOnMap = false;
  /** The map lights what is in the scene (false: the scene's own lights do, as with no map). */
  mapLight = true;
  /** With the map lighting them, the scene's lights (the light rig) light the characters too, over the map's. */
  mapLightMixed = false;
  /** The map is lit by the scene's lights (unlit): the rig is on, also while the map lights the characters (they are kept from it). */
  mapNeedsRig = false;
  /** How many lights of the rig are on this frame (a character the map lights alone draws with none of them). */
  get rigCount(): number { return this.rigOn; }
  private rigOn = 0;
  /** The uniforms of the light rig (its lights and their shadow maps), for the map to be lit by them (see MapScene.useSceneLights). */
  rigUniforms(): Record<string, THREE.IUniform> {
    const shared = this.shared as unknown as Record<string, THREE.IUniform>;
    return Object.fromEntries(Object.entries(shared).filter(([k]) => /^[ut]Rig/.test(k)));
  }
  /** The scene's own light (the light settings': its ambient cube and main light, toward it), as the characters without a map's are lit. */
  get sceneLight(): { ambient: readonly THREE.Vector3[]; dir: THREE.Vector3; color: THREE.Vector3 } {
    return this.baseLight;
  }
  /** How strongly the map's light lights the characters (1: as the game). */
  get mapLightScale(): number { return this.lightScale; }
  set mapLightScale(v: number) { this.lightScale = v; this.appliedLight = null; }
  private lightScale = 1;
  setWorldLight(light: WorldLight | null) {
    this.worldLight = light;
  }

  /**
   * Each character's own light of the map, where it stands (as the game lights each model by the light where it is): the light of one
   * moved with the others before (hiding one, the light of the rest changed). Its meshes take it as they are drawn; one without takes the
   * map's light of setWorldLight.
   */
  private readonly actorWorldLights = new Map<Actor, WorldLight>();
  setActorWorldLight(actor: Actor, light: WorldLight | null) {
    if (light) this.actorWorldLights.set(actor, light);
    else this.actorWorldLights.delete(actor);
  }
  /** The light the shared uniforms hold now (null: the light settings'): a mesh with another sets its own before it is drawn. */
  private appliedLight: WorldLight | null = null;
  private baseLight = { dir: new THREE.Vector3(), color: new THREE.Vector3(), ambient: Array.from({ length: 6 }, () => new THREE.Vector3()), average: 0 };
  private useLight(light: WorldLight | null): boolean {
    if (light === this.appliedLight) return false;
    this.appliedLight = light;
    const u = this.shared;
    // (the rig's lights: on a character the map lights alone, none of them; the rig is on then only for the unlit map)
    (u as unknown as { uRigCount: { value: number } }).uRigCount.value = !light || this.mapLightMixed || this.studioLightsOnMap ? this.rigOn : 0;
    if (!light) {
      u.uLightDir.value.copy(this.baseLight.dir);
      u.uLightColor.value.copy(this.baseLight.color);
      (u.uAmbient.value as THREE.Vector3[]).forEach((a, i) => a.copy(this.baseLight.ambient[i]));
      u.uAverageAmbient.value = this.baseLight.average;
      return true;
    }
    const k = this.lightScale;
    (u.uAmbient.value as THREE.Vector3[]).forEach((a, i) => a.copy(light.cube[i]).multiplyScalar(k));
    if (light.keyDir) u.uLightDir.value.copy(light.keyDir);
    else u.uLightDir.value.copy(this.baseLight.dir);
    u.uLightColor.value.copy(light.keyDir ? light.keyColor : new THREE.Vector3()).multiplyScalar(k);
    const avg = (k * light.cube.reduce((s, a) => s + 0.2126 * a.x + 0.7152 * a.y + 0.0722 * a.z, 0)) / 6;
    u.uAverageAmbient.value = Math.max(0, Math.min(avg, 1));
    return true;
  }
  private vmLightFrom: WorldLight | null = null;
  private vmLight: WorldLight | null = null;
  /** Gives every character's meshes their light for this frame (with a map shown; without, the light settings'). */
  private applyActorWorldLights() {
    const shown = !!this.world?.visible && this.mapLight;
    // (the viewmodel is lit as the game lights it: by the light where the player stands, the one whose eyes it is at)
    const player = this.firstPersonActor;
    const actors = this.vmActor && player ? [...this.actorList, this.vmActor] : this.actorList;
    for (const actor of actors) {
      const vm = actor === this.vmActor && !!player;
      const owner = vm ? player : actor;
      // (the viewmodel: the light at the eyes when it has been asked, else the player's; drawn by the map's light alone, as the game's)
      let light = shown ? (vm ? this.actorWorldLights.get(actor) : undefined) ?? this.actorWorldLights.get(owner) ?? this.worldLight : null;
      if (vm && light && !light.viewmodel) {
        if (this.vmLightFrom !== light) { this.vmLightFrom = light; this.vmLight = { ...light, viewmodel: true }; }
        light = this.vmLight;
      }
      for (const mesh of actor.meshes()) {
        mesh.userData.worldLight = light;
        if (!mesh.userData.worldLightHooked) {
          mesh.userData.worldLightHooked = true;
          const viewer = this;
          // (keeping a hook it had: the viewmodel's depth range)
          const before = mesh.onBeforeRender;
          mesh.onBeforeRender = function (this: THREE.Mesh, r, s, c, g, material, group) {
            before.call(this, r, s, c, g, material, group);
            if (viewer.useLight((this.userData.worldLight as WorldLight | null) ?? null) && (material as THREE.ShaderMaterial).isShaderMaterial) {
              (material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
            }
          };
        }
      }
    }
  }

  /** The map in the scene (one at a time; null: none) and how far the camera must see to take it in. */
  private world: THREE.Object3D | null = null;
  private worldFar = 0;
  /** The grid was on when a map came in (it comes back when the map goes). */
  private gridHiddenForWorld = false;
  /** What a ray meets in the map (see MapScene.raycast); null: no map. */
  worldRaycast: ((origin: THREE.Vector3, dir: THREE.Vector3, max: number, shot?: boolean) => { point: THREE.Vector3; normal: THREE.Vector3; distance: number; surface?: MapSurface } | null) | null = null;
  /** The marks the scene was left with go (a new scene): bullet holes and scorch marks, blood, the debris of impacts. */
  clearDecals() {
    this.impactDebris.clear();
    this.holeOrder = [];
    for (const layer of this.bulletHoles.values()) { layer.group.removeFromParent(); layer.dispose(); }
    this.bulletHoles.clear();
    this.doorDecals.length = 0;
    this.reactions?.clearBlood();
  }

  setWorld(world: THREE.Object3D | null, far = 0, skybox: SkyboxDraw | null = null) {
    // (the bullet holes were in the map that goes)
    this.impactDebris.clear();
    this.precipitation?.resetGround();
    this.precipitation?.clearSplashes();
    this.holeOrder=[];
    for (const layer of this.bulletHoles.values()) layer.dispose();
    this.bulletHoles.clear();
    this.doorDecals.length = 0;
    if (this.world && this.world !== world) this.scene.remove(this.world);
    this.world = world;
    this.worldFar = far;
    if (world && world.parent !== this.scene) this.scene.add(world);
    this.skybox = world ? skybox : null;
    if (this.skybox && this.skybox.object.parent !== this.skyboxScene) this.skyboxScene.add(this.skybox.object);
    // (the characters of the row on the new ground: the map's floor, or the scene's again)
    this.groundRow();
  }

  /** Pyrovision's look over the view (Pyroland: see PyroPost), and whether its depth of field is drawn (pyro_dof). */
  pyroland = false;
  pyroDof = true;
  /** Its painted border and rippling edges (the map's Border setting). */
  pyroBorder = true;
  private readonly pyroPost = new PyroPost();
  private pyroAt = 0;
  /** The map's colour correction where the view is (see MapScene.colorCorrection): up to two lookups and their weights; null: none. */
  colorCorrection: ((eye: THREE.Vector3) => { lut: THREE.Data3DTexture; count: number; picks: { index: number; weight: number }[] } | null) | null = null;
  /** The map's 3D skybox (see MapScene.skybox), drawn in a pass of its own before the scene (see renderScene). */
  private skybox: SkyboxDraw | null = null;
  private readonly skyboxScene = new THREE.Scene();

  /** Puts the map in the scene or takes it out for a while (a promo's scene), keeping it loaded for when it comes back. */
  showWorld(on: boolean) {
    if (!this.world) return;
    if (on && this.world.parent !== this.scene) this.scene.add(this.world);
    else if (!on && this.world.parent === this.scene) this.scene.remove(this.world);
  }

  /** Rain or snow over the scene, or none. */
  setWeather(state: WeatherState) {
    this.precipitation.set(state);
  }

  setGround(state: GroundState) {
    this.groundState = { ...state };
  }

  /** The cubemap that "the cubemap of the level" (env_cubemap) shows, `brightness` times as bright (null: the materials' own). */
  setWorldCube(texture: THREE.CubeTexture | null, brightness = 1) {
    this.shared.tWorldCube.value = texture;
    this.shared.uWorldCube.value = texture ? brightness : 0;
  }

  /** The sky behind everything (null: none); it turns by `rotation` degrees around the vertical axis and is `brightness` times as bright. */
  setSky(texture: THREE.CubeTexture | null, rotation = 0, brightness = 1) {
    this.sky = texture;
    this.skyRotation = rotation;
    this.skyBrightness = brightness;
    this.applyBackground();
  }

  private skyScene: THREE.Scene | null = null;
  private skyQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;

  /**
   * Draws the scene into the current target. Three draws a sky (a cube texture) as a box of one unit around the camera, seen with the
   * camera's own projection: in a parallel projection that box is a dot, so the sky was missing in orthographic views. There the sky is drawn
   * first by a pass of its own, as a perspective picture of the sky (the field of view of the camera, its direction), and the scene over it.
   */
  private renderScene(r: THREE.WebGLRenderer, cam: THREE.Camera) {
    const scene = this.scene, sky = this.sky;
    const box = this.skybox;
    if (box && this.world?.parent === scene && this.world.visible && (cam as THREE.PerspectiveCamera).isPerspectiveCamera) { this.renderWithSkybox(r, cam as THREE.PerspectiveCamera, box); return; }
    if (!(cam as THREE.PerspectiveCamera & { isOrthographicCamera?: boolean }).isOrthographicCamera || !sky || scene.background !== sky) { r.render(scene, cam); return; }
    if (!this.skyQuad) {
      this.skyQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { tCube: { value: null }, uCamera: { value: new THREE.Matrix3() }, uSky: { value: new THREE.Matrix3() }, uTan: { value: new THREE.Vector2(1, 1) }, uIntensity: { value: 1 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }",
        fragmentShader: `uniform samplerCube tCube; uniform mat3 uCamera; uniform mat3 uSky; uniform vec2 uTan; uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 d = uSky * (uCamera * normalize(vec3(ndc.x * uTan.x, ndc.y * uTan.y, -1.0)));
  gl_FragColor = vec4(textureCube(tCube, vec3(-d.x, d.y, d.z)).rgb * uIntensity, 1.0);
}`,
        depthTest: false, depthWrite: false,
      }));
      this.skyQuad.frustumCulled = false;
      this.skyScene = new THREE.Scene();
      this.skyScene.add(this.skyQuad);
    }
    const u = this.skyQuad.material.uniforms;
    const view = cam as THREE.PerspectiveCamera;
    view.updateMatrixWorld();
    const tan = Math.tan(THREE.MathUtils.degToRad(view.fov) / 2);
    u.tCube.value = sky;
    (u.uCamera.value as THREE.Matrix3).setFromMatrix4(view.matrixWorld);
    (u.uSky.value as THREE.Matrix3).setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(scene.backgroundRotation));
    (u.uTan.value as THREE.Vector2).set(tan * view.aspect, tan);
    u.uIntensity.value = scene.backgroundIntensity;
    const target = r.getRenderTarget(), autoClear = r.autoClear;
    scene.background = null;
    r.autoClear = false;
    try {
      r.setRenderTarget(target);
      r.clear();
      r.render(this.skyScene!, this.presentCamera);
      r.clearDepth();
      r.render(scene, cam);
    } finally {
      scene.background = sky;
      r.autoClear = autoClear;
    }
  }

  /**
   * The scene behind its map's 3D skybox, as the game draws it: the sky and the skybox first (seen from its own camera: this one with its
   * near and far planes as far out as the skybox is bigger), then the depth cleared and the scene over it, so the map always hides it.
   */
  private renderWithSkybox(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, box: SkyboxDraw) {
    const scene = this.scene, pass = this.skyboxScene;
    pass.background = scene.background;
    pass.backgroundRotation.copy(scene.backgroundRotation);
    pass.backgroundIntensity = scene.backgroundIntensity;
    pass.backgroundBlurriness = scene.backgroundBlurriness;
    pass.environment = scene.environment;
    const { near, far } = cam;
    const background = scene.background, autoClear = r.autoClear;
    try {
      cam.near = near * box.scale;
      cam.far = Math.max(far, this.worldFar) * box.scale;
      cam.updateProjectionMatrix();
      box.drawing(cam);
      r.render(pass, cam);
    } finally {
      box.drawing(null);
      cam.near = near;
      cam.far = far;
      cam.updateProjectionMatrix();
    }
    try {
      scene.background = null;
      r.autoClear = false;
      r.clearDepth();
      r.render(scene, cam);
    } finally {
      scene.background = background;
      r.autoClear = autoClear;
      pass.background = null;
    }
  }

  /** How much brighter the sky is drawn for the map's exposure (1: no map). */
  private skyExposure = 1;
  setSkyExposure(k: number) {
    if (k === this.skyExposure) return;
    this.skyExposure = k;
    if (this.scene.background === this.sky) this.scene.backgroundIntensity = this.skyBrightness * k;
  }

  private lumTarget: THREE.WebGLRenderTarget | null = null;
  private lumScene: THREE.Scene | null = null;
  private lumQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private lumPixels: Float32Array | null = null;
  /** A reading of the luminance on its way back from the GPU, and the last one that came (not yet handed out). */
  private lumPending = false;
  private lumReady: Float32Array | null = null;
  /**
   * The luminance of the scene as the game's auto exposure counts it (viewpostprocess.cpp): in gamma space, each pixel's at most 1, in
   * the middle of the picture (90% of its width, 85% of its height): a grid of its pixels. It is read back without waiting for the GPU
   * (a reading that waited stalled the frame, some 8 ms, ten times a second: play mode stuttered on a map): this starts a reading and
   * returns the last one that has come back since it was last asked (null: none yet).
   */
  measureLuminance(): Float32Array | null {
    const W = 64, H = 36;
    if (!this.lumTarget) {
      this.lumTarget = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
      this.lumQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { tScene: { value: null } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: "uniform sampler2D tScene; varying vec2 vUv; void main() { vec3 c = texture2D(tScene, mix(vec2(0.05, 0.075), vec2(0.95, 0.925), vUv)).rgb; gl_FragColor = vec4(dot(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), vec3(0.2126, 0.7152, 0.0722)), 0.0, 0.0, 1.0); }",
        depthTest: false, depthWrite: false,
      }));
      this.lumQuad.frustumCulled = false;
      this.lumScene = new THREE.Scene();
      this.lumScene.add(this.lumQuad);
      this.lumPixels = new Float32Array(W * H * 4);
    }
    const ready = this.lumReady;
    this.lumReady = null;
    if (this.lumPending) return ready;
    const r = this.renderer, before = r.getRenderTarget();
    this.lumQuad!.material.uniforms.tScene.value = this.sceneTarget.texture;
    try {
      r.setRenderTarget(this.lumTarget);
      r.render(this.lumScene!, this.presentCamera);
    } catch {
      return ready;
    } finally {
      r.setRenderTarget(before);
    }
    this.lumPending = true;
    const pixels = this.lumPixels!;
    r.readRenderTargetPixelsAsync(this.lumTarget!, 0, 0, W, H, pixels).then(() => {
      const out = new Float32Array(W * H);
      for (let i = 0; i < out.length; i++) out[i] = pixels[i * 4];
      this.lumReady = out;
    }, () => undefined).finally(() => { this.lumPending = false; });
    return ready;
  }

  private applyBackground() {
    const scene = this.scene;
    if (this.backgroundColor === null && this.sky) {
      scene.background = this.sky;
      scene.backgroundRotation.set(0, this.skyRotation * Math.PI / 180, 0);
      scene.backgroundIntensity = this.skyBrightness * this.skyExposure;
    } else if (this.backgroundColor === null && this.backdropTexture) scene.background = this.backdropTexture;
    else scene.background = new THREE.Color(this.backgroundColor ?? this.backdropColor);
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.sceneTarget.setSize(buffer.x, buffer.y);
    // (the background is painted again for the new shape of the view, once it has stopped changing)
    if (this.worldBackdrop) {
      window.clearTimeout(this.backdropTimer);
      this.backdropTimer = window.setTimeout(() => { this.rebuildBackdropTexture(); this.applyBackground(); }, 120);
    }
    this.camera.aspect = w / h;
    this.applyFov();
  }

  /** The camera's lens from the field of view in use (see resize). */
  private applyFov() {
    // hlmv specifies a horizontal FOV; three wants vertical.
    // (from a character's eyes the field of view is the game's: fov_desired is across a 4:3 picture, a wider one sees more at the sides,
    // ScaleFOVByWidthRatio; elsewhere it is across the view itself, as hlmv has it)
    const across = this.followState?.mode === "first" ? 4 / 3 : this.camera.aspect;
    this.camera.fov = this.fixedVerticalFov ?? (2 * Math.atan(Math.tan((this.fovSetting * Math.PI) / 360) / across) * 180) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** Sets the horizontal field of view in degrees; the camera position is unchanged. */
  setFov(degrees: number) {
    // (while the view follows a character from behind, the field of view is that camera's own)
    if (this.followState?.mode === "behind") { this.behindFovX = degrees; this.onBehindFov(degrees); }
    else if (this.followState?.mode === "first") { this.firstFovX = degrees; this.onFirstFov(degrees); }
    else this.fovX = degrees;
    this.resize();
  }
  /** The horizontal field of view in use: the view's, or the camera behind a followed character's own. */
  get fovSetting(): number { return this.followState?.mode === "behind" ? this.behindFovX : this.followState?.mode === "first" ? this.zoomedFov() : this.fovX; }

  /**
   * The player's own field of view set by his weapon (CBasePlayer::SetFOV: the sniper rifle's zoom, 20 degrees, over 0.1 s), from his eyes:
   * eased from where it was to it (C_BasePlayer::GetFOV, SimpleSplineRemapValClamped); 0 is his wanted one (fov_desired).
   */
  private zoom = { from: 0, to: 0, at: 0, rate: 0.1 };
  setZoomFov(fov: number | null, rate = 0.1) {
    const to = fov ?? 0;
    if (to === this.zoom.to) return;
    this.zoom = { from: this.zoomedFov(), to, at: performance.now(), rate };
    this.zoomMoving = true;
  }
  private zoomMoving = false;
  private zoomedFov(): number {
    const want = this.zoom.to || this.firstFovX;
    const t = (performance.now() - this.zoom.at) / 1000 / this.zoom.rate;
    if (t >= 1) return want;
    const k = Math.max(0, t) * Math.max(0, t) * (3 - 2 * Math.max(0, t));
    return this.zoom.from + (want - this.zoom.from) * k;
  }
  /** How much the mouse turns the view now (the view.cpp FOV sensitivity adjust: the field of view in use over the wanted one). */
  zoomSensitivity(): number { return this.followState?.mode === "first" && this.zoom.to ? this.zoomedFov() / this.firstFovX : 1; }
  /** Zoomed in (TF_COND_ZOOMED): the viewmodel is not drawn. */
  zoomHidesViewmodel = false;
  /** The view's own horizontal field of view (not the one behind a followed character). */
  get viewFov(): number { return this.fovX; }
  /** The field of view of the camera behind a followed character (horizontal degrees; TF2's own is 90). */
  private behindFovX = 75;
  /** The field of view from a followed character's own eyes (first person: horizontal degrees). */
  private firstFovX = 90;
  /** The first-person field of view was changed (to keep it). */
  onFirstFov: (degrees: number) => void = () => {};
  setFirstPersonFov(fov: number) {
    this.firstFovX = fov;
    if (this.followState?.mode === "first") this.resize();
  }
  /** The field of view behind a followed character was changed (to keep it). */
  onBehindFov: (degrees: number) => void = () => {};

  /** Camera on the selected character's face (its eyes, or its head when it has none), from the way the view looks now. */
  focusFace(navigated = false) {
    const navigating = navigated && this.cameras.navigatingView;
    if (!navigating && this.cameras.active) this.cameras.leave();
    const c = this.selectedActor?.facePoint();
    if (!c) return;
    // the whole head when there are no eyes to frame (a mask is bigger than the face round the eyes)
    const size = this.selectedActor!.hasEyes ? 8 : 14;
    if (navigating) { this.cameras.frameBall(c, size, 1); return; }
    const dist = size / Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.near = 0.5;
    if (this.camera.isOrthographicCamera) { this.camera.halfHeight = size; this.camera.zoom = 1; }
    this.camera.updateProjectionMatrix();
    // the view keeps the way it looks (like the body and all buttons): only what it looks at and how far changes
    const way = this.camera.position.clone().sub(this.controls.target).normalize();
    if (!Number.isFinite(way.x) || way.lengthSq() < 0.5) way.set(0, 0, 1);
    this.glideTo(c.clone().addScaledVector(way, dist), c);
  }

  /**
   * The near plane as far out as the view allows, every frame: the depth buffer's precision goes with it (a tenth of a unit near plane
   * makes a cosmetic over the body flicker through it a few hundred units away). The game keeps it at 7; here it follows how far the
   * view is from what it looks at (a close look at a face needs it nearer), and flying keeps the game's. A scene camera keeps its own.
   */
  private fitNearPlane() {
    const c = this.camera;
    if (this.cameras.active || c.isOrthographicCamera) return;
    // (the viewmodel is right in front of the eyes)
    const want = this.viewmodelOn && this.firstPersonActor ? 0.5 : this.fly ? 4 : THREE.MathUtils.clamp(c.position.distanceTo(this.controls.target) / 60, 0.1, 7);
    if (Math.abs(c.near - want) <= want * 0.05) return;
    c.near = want;
    c.updateProjectionMatrix();
  }

  /** Where the view is now, to come back to it with {@link glideBack}: the camera's place, what it looks at, its near plane and size. */
  viewState(): { position: THREE.Vector3; target: THREE.Vector3; near: number; halfHeight: number | null; zoom: number } {
    const c = this.camera;
    return { position: c.position.clone(), target: this.controls.target.clone(), near: c.near, halfHeight: c.isOrthographicCamera ? c.halfHeight : null, zoom: c.zoom };
  }

  /** Glides the view to look from `position` at `target` (leaving a camera's view). */
  glideView(position: THREE.Vector3, target: THREE.Vector3) {
    if (this.cameras.active) this.cameras.leave();
    this.glideTo(position.clone(), target.clone());
  }

  /** Glides the view back to a place kept with {@link viewState}. */
  glideBack(state: ReturnType<Viewer["viewState"]>) {
    if (this.cameras.active) this.cameras.leave();
    this.camera.near = state.near;
    if (this.camera.isOrthographicCamera && state.halfHeight !== null) this.camera.halfHeight = state.halfHeight;
    this.camera.zoom = state.zoom;
    this.camera.updateProjectionMatrix();
    this.glideTo(state.position.clone(), state.target.clone());
  }

  /** Looks at a point straight from one way (a face rig's face, from the front), seeing `size` round it. */
  lookStraightAt(target: THREE.Vector3, way: THREE.Vector3, size: number) {
    if (this.cameras.active) this.cameras.leave();
    const dist = size / Math.tan((this.camera.fov * Math.PI) / 360);
    this.camera.near = 0.5;
    if (this.camera.isOrthographicCamera) { this.camera.halfHeight = size; this.camera.zoom = 1; }
    this.camera.updateProjectionMatrix();
    this.glideTo(target.clone().addScaledVector(way, dist), target.clone());
  }

  /** The camera as saved in a scene. */
  getCamera(): { position: [number, number, number]; target: [number, number, number] } {
    return this.cameras.editorView();
  }

  /** Puts the camera where a scene had it; the camera then counts as placed (it is not re-framed on the next model). */
  restoreCamera(position: [number, number, number], target: [number, number, number]) {
    this.camera.position.fromArray(position);
    this.controls.target.fromArray(target);
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.camera.near = Math.max(0.1, dist / 100);
    this.camera.far = Math.max(dist * 20, 5000);
    this.camera.updateProjectionMatrix();
    this.cameraPlaced = true;
    this.frameAfterClip = false;
    this.controls.update();
  }

  /**
   * Freezes the current frame of a character's animation into an editable pose and shows the control rig on it. False when there
   * is no animation to take the pose from.
   */
  startPose(actor: Actor): boolean {
    this.cameras.stopEditing();
    if (!actor.beginPose()) return false;
    this.rig.setActor(actor);
    return true;
  }

  /** Puts a saved pose on a character (it starts posing if it was not) and shows the rig. */
  usePose(actor: Actor, pose: { pos: Float32Array; quat: Float32Array }) {
    actor.usePose(pose);
    if (this.rig.actor !== actor) this.rig.setActor(actor);
  }

  /** Hides the control rig (the character itself has to be given an animation again by the caller). */
  stopPose() {
    if (this.rig.actor) this.rig.forget(this.rig.actor);
    this.rig.setActor(null);
  }

  /** Gives a character the place, turn and size of another (a copy pasted in place). */
  copyPlacement(from: Actor, to: Actor) {
    this.applyPlacement(to, { ...this.entitySnapshot(from), placed: true });
    // it stands where it was pasted, not in the row: the next character added takes the place in the row it would have had
    this.slots.delete(to);
    this.frame(false);
  }

  /** Whether a character was placed by hand (and so ignores the row spacing). */
  isPlaced(actor: Actor): boolean {
    return this.placed.has(actor);
  }

  /** Places a character by hand. */
  placeActor(actor: Actor, x: number, y: number, z: number, yaw: number) {
    actor.setPlacement(x, y, z, yaw);
    this.placed.add(actor);
    this.frame(false);
  }

  getSpacing(): number {
    return this.spacing;
  }

  private viewAnim = 0;

  /** Whether moving the view to a place (focus, an axis of the navigation gizmo) eases there, or jumps at once. */
  private smoothing = true;
  setCameraSmoothing(enabled: boolean) {
    this.smoothing = enabled;
  }

  /** Whether the view carries on turning for a moment after a drag (OrbitControls' damping), or stops where the mouse stops. */
  setOrbitInertia(enabled: boolean) {
    if (this.controls.enableDamping === enabled) return;
    this.controls.enableDamping = enabled;
    // Finish pending orbit deltas once, then stop accumulating inertia.
    this.controls.update();
  }

  setScrollStrength(strength: number) {
    this.controls.zoomSpeed = Number.isFinite(strength) ? Math.max(.1, Math.min(10, strength)) : 1;
  }

  /**
   * The character the view follows (a double click, or its outliner label), where it was a frame ago, how (`static`: the camera moves as
   * much as it moves, turned as it was; `behind`: a third-person camera over its shoulders, swinging round behind it as it turns), and the
   * height of its spine over its feet (what the camera behind it looks at).
   */
  private followState: FollowState | null = null;
  /** The taunt camera of the followed player in first person: the view angles of the taunt's start, its distance now and where it goes. */
  private tauntCam: { yaw: number; pitch: number; dist: number; target: number } | null = null;
  /** The view is out behind the player for his taunt (the game's taunt camera). */
  get inTauntCamera() { return !!this.tauntCam; }
  /**
   * A taunt starts (`on`) or ends for the player followed in first person: the camera goes out behind him (C_TFPlayer::TurnOnTauntCam), and
   * back into his eyes after (TurnOffTauntCam).
   */
  setTauntCamera(on: boolean) {
    const f = this.followState;
    if (!f || f.mode !== "first") { this.tauntCam = null; return; }
    if (on) {
      const aim = f.actor.aimView;
      this.tauntCam = { yaw: aim?.yaw ?? f.actor.yaw, pitch: ((aim?.pitch ?? 0) * Math.PI) / 180, dist: this.tauntCam?.dist ?? 0, target: TAUNTCAM_DIST };
    } else if (this.tauntCam) this.tauntCam.target = 0;
  }
  /** Turns the taunt camera about the player (degrees, as the mouse turns the view). */
  turnTauntCamera(yawDegrees: number, pitchDegrees: number) {
    const tc = this.tauntCam;
    if (!tc) return;
    tc.yaw -= (yawDegrees * Math.PI) / 180;
    tc.pitch = Math.min(Math.max(tc.pitch - (pitchDegrees * Math.PI) / 180, (-89 * Math.PI) / 180), (89 * Math.PI) / 180);
  }
  private get followed() { return this.followState; }
  private set followed(f: FollowState | null) {
    const was = this.followState;
    this.followState = f;
    if (f !== was) this.tauntCam = null;
    // (seen from its eyes, a character is not drawn: from any other view it is again)
    if (was && (was.actor !== f?.actor || f?.mode !== "first")) was.actor.setFirstPersonHidden(false);
    if (was?.mode === "behind" || f?.mode === "behind" || was?.mode === "first" || f?.mode === "first") this.resize(); // (the field of view: behind it and from its eyes, the game's own)
    if ((f?.actor ?? null) !== (was?.actor ?? null)) this.onFollowChange(f?.actor ?? null, f?.mode ?? null);
  }
  /**
   * The camera behind a character (Settings, Viewport): how far back (in the character's heights), how much higher than its spine it
   * looks (units), and how high it is (radians). The wheel and a drag change it only until it starts behind a character again.
   */
  private behindView = { back: 1.8, height: 0, el: 0.2 };
  /** The camera behind a followed character's distance (heights), vertical offset (units) and horizontal field of view (degrees). */
  setBehindCamera(back: number, height: number, fov: number) {
    const changed = back !== this.behindView.back || height !== this.behindView.height;
    this.behindView = { ...this.behindView, back, height };
    this.behindFovX = fov;
    const f = this.followState;
    if (f?.mode === "behind") { this.resize(); if (changed) this.startBehind(f); }
  }
  /** The way a newly followed character is followed: the last one picked. */
  private followModePick: FollowMode = "static";
  /** The character the view starts or stops following (null: none now), and how; for the view's "Following" chip and the outliner. */
  onFollowChange: (actor: Actor | null, mode: FollowMode | null) => void = () => {};
  /** Lets go of the character the view follows (the camera stays where it is). */
  stopFollowing() { this.followed = null; }
  /** The character the view follows and how (null: none). */
  get following(): { actor: Actor; mode: FollowMode } | null { return this.followState ? { actor: this.followState.actor, mode: this.followState.mode } : null; }
  /** Follows the character it follows another way (and the next one that way too). */
  setFollowMode(mode: FollowMode) {
    this.followModePick = mode;
    const f = this.followState;
    if (!f || f.mode === mode) return;
    f.t = performance.now();
    if (mode === "first") {
      // (from static, its view is kept for going back to it; the camera goes to its eyes as it is next drawn)
      if (f.mode === "static") f.staticView = { position: this.camera.position.clone().sub(f.actor.offset), target: this.controls.target.clone().sub(f.actor.offset) };
      f.mode = mode;
      this.resize();
    } else if (mode === "behind") {
      // (the static view is kept, where it is from the character, for going back to it)
      if (f.mode === "static") f.staticView = { position: this.camera.position.clone().sub(f.actor.offset), target: this.controls.target.clone().sub(f.actor.offset) };
      f.mode = mode;
      this.resize();
      this.startBehind(f);
    } else {
      const fromEyes = f.mode === "first";
      if (fromEyes) f.actor.setFirstPersonHidden(false);
      f.mode = mode;
      this.resize();
      const v = f.staticView;
      // (out of its eyes with no view of its own to go back to: where the game's third person has it, not left in its head)
      if (fromEyes && !v) this.gameThirdPerson(f);
      else if (v) {
        this.camera.position.copy(f.actor.offset).add(v.position);
        this.controls.target.copy(f.actor.offset).add(v.target);
      }
      f.at.copy(f.actor.offset);
    }
    this.onFollowChange(f.actor, mode);
  }

  /**
   * Frames a character (zoomed in on it, from where the camera looks now) and keeps the view on it until something else moves the view;
   * `mode`: how (else the way the last one was followed). `frame` false: a static follow starts from the view as it is (not framed).
   */
  focusActor(actor: Actor, mode: FollowMode = this.followModePick, frame = true, slot = 0) {
    if (!actor.hasModel) return;
    const box = actor.computeBounds(new THREE.Box3());
    if (box.isEmpty()) return;
    this.followModePick = mode;
    this.cameras.prepareNavigation();
    // (the spine: three quarters of the way up the character from its feet)
    const f: FollowState = { actor, at: actor.offset.clone(), mode, spine: Math.max(10, (box.max.y - actor.offset.y) * 0.72), t: performance.now(), staticView: null };
    this.followed = null;
    this.followed = f;
    if (mode === "behind") {
      f.staticView = { position: this.camera.position.clone().sub(actor.offset), target: this.controls.target.clone().sub(actor.offset) };
      this.startBehind(f);
      return;
    }
    if (!frame) return;
    // (a little farther than a plain framing: room around what was double-clicked; a cosmetic or weapon, that piece alone)
    const part = slot > 0 ? actor.computeItemBounds(slot, new THREE.Box3()) : null;
    const framed = part && !part.isEmpty() ? part : box;
    this.frameCamera(framed, true, undefined, true, 1.4);
    const center = framed.getCenter(new THREE.Vector3());
    window.setTimeout(() => this.ping(center), this.controls.enableDamping ? 250 : 0);
  }

  /**
   * The camera where TF2's third person has it (CThirdPersonManager: cam_idealdist 150 back from the eyes along the view, none to the side
   * or up), held short of a wall as the taunt camera is.
   */
  private gameThirdPerson(f: FollowState) {
    const eye = f.actor.facePoint() ?? f.actor.offset.clone().add(new THREE.Vector3(0, f.spine * 1.25, 0));
    const aim = f.actor.aimView;
    const yaw = aim?.yaw ?? f.actor.yaw, pitch = ((aim?.pitch ?? 0) * Math.PI) / 180;
    const forward = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    let dist = TAUNTCAM_DIST * f.actor.scale.y;
    if (this.world?.visible && this.worldRaycast) {
      const hit = this.worldRaycast(eye, forward.clone().negate(), dist + 9);
      if (hit) dist = Math.max(0, hit.distance - 9);
    }
    this.camera.position.copy(eye).addScaledVector(forward, -dist);
    this.controls.target.copy(eye);
  }

  /**
   * The camera behind a character starts as far back and as high as the last one behind a character was (at first: over its shoulders,
   * a little above, the character most of the view's height); the wheel takes it nearer or farther, a drag up or down higher or lower.
   */
  private startBehind(f: FollowState) {
    const target = f.actor.offset.clone().add(new THREE.Vector3(0, f.spine + this.behindView.height, 0));
    const back = new THREE.Vector3(-Math.sin(f.actor.yaw), 0, -Math.cos(f.actor.yaw));
    const dist = (f.spine / 0.72) * this.behindView.back;
    const el = this.behindView.el;
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(back, dist * Math.cos(el)).add(new THREE.Vector3(0, dist * Math.sin(el), 0));
  }

  /**
   * While the view follows a character. Static: moves the camera and what it looks at by as much as the character moved. Behind: looks at
   * its spine from where the camera is above it and as far as it is, keeping its own angle as he turns (thirdperson_mayamode).
   */
  /** Who killed each dead character (null: himself, the world), for the death camera. */
  private readonly killers = new Map<Actor, Actor | null>();
  /** The character played in Play mode: dead, he is seen from the game's death camera (see deathCamView). */
  deathCamActor: Actor | null = null;
  private deathCam: { actor: Actor; start: number; yaw: number; pitch: number; dist: number; aimYaw: number; aimPitch: number } | null = null;
  /**
   * The game's death camera (OBS_MODE_DEATHCAM, C_TFPlayer::CalcDeathCamView): from his body (its ragdoll's origin, 14 units up: the dead
   * view height, over the ragdoll rather than through it), looking the way he last looked, turning to face his killer over half the death
   * animation's time (TF_DEATH_ANIMATION_TIME 2: 1 s, eased by SimpleSpline), drawn back from it at 48 units a second from
   * CHASE_CAM_DISTANCE_MIN (16) to CHASE_CAM_DISTANCE_MAX (96), held short of a wall (its hull, WALL_OFFSET 6).
   */
  private deathCamView(f: NonNullable<typeof this.followed>, dt: number) {
    const actor = f.actor, scale = actor.scale.y;
    if (this.deathCam?.actor !== actor) {
      const aim = actor.aimView;
      this.deathCam = { actor, start: performance.now(), yaw: aim?.yaw ?? actor.yaw, pitch: ((aim?.pitch ?? 0) * Math.PI) / 180, dist: 16, aimYaw: aim?.yaw ?? actor.yaw, aimPitch: aim?.pitch ?? 0 };
    }
    const dc = this.deathCam!;
    actor.setFirstPersonHidden(false);
    const origin = actor.boneWorldPoint("bip_pelvis") ?? actor.offset.clone();
    origin.y += 14 * scale;
    let yaw = dc.yaw, pitch = dc.pitch;
    const killer = this.killers.get(actor);
    if (killer && this.actorList.includes(killer)) {
      const eye = killer.facePoint() ?? killer.offset.clone().add(new THREE.Vector3(0, 68 * killer.scale.y, 0));
      const to = eye.sub(origin);
      if (to.lengthSq() > 1e-6) {
        const t = THREE.MathUtils.clamp((performance.now() - dc.start) / 1000, 0, 1), k = t * t * (3 - 2 * t);
        const toYaw = Math.atan2(to.x, to.z), toPitch = Math.asin(THREE.MathUtils.clamp(to.y / to.length(), -1, 1));
        yaw += Math.atan2(Math.sin(toYaw - yaw), Math.cos(toYaw - yaw)) * k;
        pitch += (toPitch - pitch) * k;
      }
    }
    // (and the mouse turns it about his body from there: what the view has turned since he fell)
    const aim = actor.aimView;
    if (aim) {
      yaw += aim.yaw - dc.aimYaw;
      pitch = THREE.MathUtils.clamp(pitch + ((aim.pitch - dc.aimPitch) * Math.PI) / 180, -1.5, 1.5);
    }
    dc.dist = THREE.MathUtils.clamp(dc.dist + dt * 48, 16, 96);
    const forward = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    let dist = dc.dist * scale;
    if (this.world?.visible && this.worldRaycast) {
      const hit = this.worldRaycast(origin, forward.clone().negate(), dist + 6 * scale);
      if (hit) { dist = Math.max(1, hit.distance - 6 * scale); dc.dist = dist / scale; }
    }
    this.camera.position.copy(origin).addScaledVector(forward, -dist);
    this.controls.target.copy(origin);
  }

  private followActor() {
    const f = this.followed;
    if (!f) return;
    if (!this.actorList.includes(f.actor) || this.cameras.active) { this.followed = null; return; }
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - f.t) / 1000));
    f.t = now;
    // dead in Play mode, seen from the first-person or behind view: the game's death camera on his body
    if (f.mode !== "static" && f.actor === this.deathCamActor && this.isDamaged(f.actor)) { this.deathCamView(f, dt); return; }
    if (this.deathCam?.actor === f.actor) this.deathCam = null;
    // moved by hand (the gizmo, or a mouse transform): the view stays where it is. Carried along with it, the drag's next step would be
    // measured from a camera that has moved too, and the character would run away from the mouse.
    if (this.movingByHand(f.actor)) { f.at.copy(f.actor.offset); return; }
    if (f.mode === "first") {
      // from its eyes, looking where it aims in Play mode (else where it faces). A class's are where the game has them: over its feet at its
      // view height (VEC_DUCK_VIEW crouched, the view going down and up as the game's does), still as the body breathes and walks
      f.at.copy(f.actor.offset);
      let eye: THREE.Vector3;
      // (in Play mode the place the movement has reached, not the pose shown, which comes back unevenly: the view stays smooth)
      const feet = f.actor.livePlace ?? f.actor.offset;
      if (f.actor.viewHeight !== null) {
        const duck = f.actor.liveDuck;
        if (duck !== null) {
          // the game's movement: the view between the class's eyes and VEC_DUCK_VIEW (45) as SetDuckedEyeOffset puts it
          f.eyeHeight = 45 * duck + f.actor.viewHeight * (1 - duck);
        } else {
          const want = f.actor.crouched ? 45 : f.actor.viewHeight;
          f.eyeHeight = f.eyeHeight === undefined ? want : f.eyeHeight + (want - f.eyeHeight) * (1 - Math.exp(-dt / 0.06));
        }
        eye = feet.clone().add(new THREE.Vector3(0, f.eyeHeight * f.actor.scale.y, 0));
        // C_BasePlayer::SmoothViewOnStairs: on the ground, a step up or down eases the view after it at 150 units a second, 18 at most behind
        const s = f.actor.scale.y, z = feet.y;
        if (duck !== null && f.actor.liveOnGround && f.oldZ !== undefined && z !== f.oldZ && f.oldEye === f.eyeHeight) {
          const dir = z > f.oldZ ? 1 : -1;
          f.oldZ += dt * 150 * s * dir;
          if (dir > 0) f.oldZ = Math.max(Math.min(f.oldZ, z), z - 18 * s);
          else f.oldZ = Math.min(Math.max(f.oldZ, z), z + 18 * s);
          eye.y += f.oldZ - z;
        } else { f.oldZ = z; f.oldEye = f.eyeHeight; }
      } else eye = f.actor.facePoint() ?? f.actor.offset.clone().add(new THREE.Vector3(0, f.spine * 1.25, 0));
      const aim = f.actor.aimView;
      const yaw = aim?.yaw ?? f.actor.yaw;
      const pitch = ((aim?.pitch ?? 0) * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
      // a taunt: the game's taunt camera (C_TFPlayer::TauntCamInterpolation), back from the eyes along the view of the taunt's start, out to
      // tf_tauntcam_dist and in again at tf_tauntcam_speed, held short of a wall (its 9 unit hull: here a line, 9 short of what it meets)
      const tc = this.tauntCam;
      if (tc) {
        const step = TAUNTCAM_SPEED * dt;
        tc.dist = tc.target > tc.dist ? Math.min(tc.target, tc.dist + step) : Math.max(tc.target, tc.dist - step);
        const forward = new THREE.Vector3(Math.sin(tc.yaw) * Math.cos(tc.pitch), Math.sin(tc.pitch), Math.cos(tc.yaw) * Math.cos(tc.pitch));
        const scale = f.actor.scale.y;
        if (this.world?.visible && this.worldRaycast && tc.dist > 0) {
          const hit = this.worldRaycast(eye, forward.clone().negate(), tc.dist * scale + 9);
          if (hit) tc.dist = Math.min(tc.dist, Math.max(0, hit.distance - 9) / scale);
        }
        if (tc.target === 0 && tc.dist <= 0) this.tauntCam = null;
        else {
          f.actor.setFirstPersonHidden(false);
          this.camera.position.copy(eye).addScaledVector(forward, -tc.dist * scale);
          this.controls.target.copy(eye);
          return;
        }
      }
      f.actor.setFirstPersonHidden(true);
      this.camera.position.copy(eye);
      this.controls.target.copy(eye).addScaledVector(dir, 64);
      return;
    }
    f.actor.setFirstPersonHidden(false);
    if (f.mode === "behind") {
      f.at.copy(f.actor.offset);
      const target = f.actor.offset.clone().add(new THREE.Vector3(0, f.spine + this.behindView.height, 0));
      const off = this.camera.position.clone().sub(this.controls.target);
      const dist = Math.max(1, off.length());
      const el = Math.asin(THREE.MathUtils.clamp(off.y / dist, -0.6, 1.3));
      // (as thirdperson_mayamode: the camera keeps its own angle in the world as he turns, CInput::CAM_Think turning its angle from his
      // view by as much as his view turned; only Alt and the mouse move it, see orbitFollowed and zoomFollowed)
      const az = Math.atan2(off.x, off.z);
      this.controls.target.copy(target);
      this.camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
      return;
    }
    const moved = f.actor.offset.clone().sub(f.at);
    if (moved.lengthSq() < 1e-8) return;
    f.at.copy(f.actor.offset);
    this.camera.position.add(moved);
    this.controls.target.add(moved);
  }

  /**
   * Turns the camera of a character followed the static way about it (its spine) by a mouse movement (pixels): Play mode's Alt held. The
   * camera and the point it looks at turn together, so the view swings around the character from where it is (it is not re-aimed at
   * it). False when the view does not follow a character that way.
   */
  orbitFollowed(dx: number, dy: number): boolean {
    const f = this.followed;
    if (!f || this.cameras.active) return false;
    if (f.mode === "behind") {
      // (thirdperson_mayamode's Alt + left drag: about him, still looking at him; CAM_ANGLE_MOVE .5 degree a pixel, kept from over the top
      // and from under him)
      const k = (0.5 * Math.PI) / 180;
      const target = this.controls.target, off = this.camera.position.clone().sub(target);
      const dist = Math.max(1, off.length());
      const el = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(off.y / dist, -1, 1)) + dy * k, -0.6, 1.3);
      const az = Math.atan2(off.x, off.z) - dx * k;
      this.camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
      this.camera.lookAt(target);
      return true;
    }
    if (f.mode !== "static") return false;
    const pivot = f.actor.offset.clone().add(new THREE.Vector3(0, f.spine, 0));
    const k = (0.25 * Math.PI) / 180; // (a quarter of a degree a pixel)
    const pos = this.camera.position.clone().sub(pivot), target = this.controls.target.clone().sub(pivot);
    const up = new THREE.Vector3(0, 1, 0);
    // across: about the upright through the character; up and down: about the camera's sideways axis (not over the top or under)
    const yaw = new THREE.Quaternion().setFromAxisAngle(up, -dx * k);
    pos.applyQuaternion(yaw);
    target.applyQuaternion(yaw);
    const side = new THREE.Vector3().crossVectors(up, pos).normalize();
    if (side.lengthSq() > 0.5) {
      const pitch = new THREE.Quaternion().setFromAxisAngle(side, -dy * k); // (the mouse down: the camera up, as an orbit drag)
      const tilted = pos.clone().applyQuaternion(pitch);
      const polar = tilted.angleTo(up);
      if (polar > 0.05 && polar < Math.PI - 0.05) { pos.copy(tilted); target.applyQuaternion(pitch); }
    }
    this.camera.position.copy(pivot).add(pos);
    this.controls.target.copy(pivot).add(target);
    this.camera.lookAt(this.controls.target);
    return true;
  }

  /**
   * The third-person camera nearer or farther by a mouse movement up or down (pixels): thirdperson_mayamode's Alt + right drag (or left and
   * middle), from 30 to 200 units (c_mindistance, c_maxdistance) times his scale. False when the view is not behind a character.
   */
  zoomFollowed(dy: number): boolean {
    const f = this.followed;
    if (!f || f.mode !== "behind" || this.cameras.active) return false;
    const target = this.controls.target, off = this.camera.position.clone().sub(target);
    const dist = Math.max(1, off.length()), scale = f.actor.scale.y || 1;
    const next = THREE.MathUtils.clamp(dist + dy * 0.5 * scale, 30 * scale, 200 * scale);
    this.camera.position.copy(target).addScaledVector(off.normalize(), next);
    return true;
  }

  /**
   * Following statically, slides the camera (and the point it looks at) by a mouse movement in pixels, as panning the view does: what is
   * under the mouse moves with it. The camera goes on following from where it is then. False when it does not follow statically.
   */
  panFollowed(dx: number, dy: number): boolean {
    const f = this.followed;
    if (!f || f.mode !== "static" || this.cameras.active) return false;
    const cam = this.camera;
    const height = Math.max(1, this.renderer.domElement.clientHeight);
    const distance = cam.position.distanceTo(this.controls.target) * Math.tan(((cam.fov / 2) * Math.PI) / 180);
    const scale = (2 * distance) / height;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
    const move = right.multiplyScalar(-dx * scale).addScaledVector(up, dy * scale);
    cam.position.add(move);
    this.controls.target.add(move);
    return true;
  }

  /** Whether a character is being moved by the gizmo or a mouse transform now (it, or the group it carries). */
  private movingByHand(actor: Actor): boolean {
    if (!this.entityDragging() && !this.entityModal) return false;
    return actor === this.gizmoActor || this.gizmoFollowers.includes(actor);
  }

  // --- fly mode: the game's noclip flight (wasd along the view, q / e down and up, the mouse aims) --------------------------------

  private fly: {
    yaw: number; pitch: number; vel: THREE.Vector3; keys: Set<string>; dist: number;
    off: () => void; onExit: (() => void) | null;
  } | null = null;
  /** Whether the view flies (see startFly). */
  get flying(): boolean { return !!this.fly; }
  /** How fast the flight goes (1: the game's noclip speed); the wheel changes it while flying. */
  flySpeed = 1;

  /**
   * Flies the camera as the game's noclip does: W / A / S / D along where it looks and across, Q / E straight down and up, the mouse
   * aims (the pointer is locked to the view), Shift faster, Ctrl slower, the wheel sets the speed; Esc, the fly key (or the pointer let go) ends it,
   * the view then orbits about a point ahead of the camera. `onExit` is called when it ends.
   */
  startFly(onExit?: () => void): boolean {
    if (this.fly) return true;
    if (this.cameras.active) this.cameras.leave(true);
    if (this.camera.isOrthographicCamera) this.toggleProjection();
    this.followed = null;
    this.viewAnim++;
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const canvas = this.renderer.domElement;
    const keys = new Set<string>();
    const sens = 0.0022;
    const look = (dx: number, dy: number) => {
      const f = this.fly;
      if (!f) return;
      f.yaw -= dx * sens;
      f.pitch = THREE.MathUtils.clamp(f.pitch - dy * sens, -Math.PI / 2 + 0.01, Math.PI / 2 - 0.01);
    };
    // the mouse aims while the pointer is locked; without the lock (refused), a drag aims
    const onMove = (ev: MouseEvent) => { if (document.pointerLockElement === canvas || ev.buttons) look(ev.movementX, ev.movementY); };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.code === "F12") return;
      // the flight takes every key: no tool, gizmo or hotkey acts while flying
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (ev.type === "keydown" && (ev.code === "Escape" || (!ev.repeat && hotkeyMatches("view.fly", ev)))) { this.stopFly(); return; }
      if (ev.type === "keydown") keys.add(ev.code); else keys.delete(ev.code);
    };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.flySpeed = THREE.MathUtils.clamp(this.flySpeed * (ev.deltaY < 0 ? 1.25 : 0.8), 0.05, 8);
    };
    const onBlur = () => keys.clear();
    let locked = false;
    const lock = () => {
      try {
        const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        p?.then?.(() => { locked = true; }, () => {});
      } catch { /* refused: a drag aims */ }
    };
    // Esc while the pointer is locked only lets the lock go (the page never sees the key): that ends the flight too
    const onLockChange = () => {
      if (document.pointerLockElement === canvas) locked = true;
      else if (locked && this.fly) this.stopFly();
    };
    // (a click while the lock was refused asks again)
    const onDown = (ev: MouseEvent) => { if (document.pointerLockElement !== canvas) { ev.preventDefault(); ev.stopImmediatePropagation(); lock(); } };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", onBlur);
    document.addEventListener("mousemove", onMove);
    document.addEventListener("pointerlockchange", onLockChange);
    canvas.addEventListener("wheel", onWheel, { capture: true, passive: false });
    canvas.addEventListener("pointerdown", onDown, true);
    const off = () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("pointerlockchange", onLockChange);
      canvas.removeEventListener("wheel", onWheel, true);
      canvas.removeEventListener("pointerdown", onDown, true);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
    this.fly = {
      yaw: Math.atan2(-dir.x, -dir.z), pitch: Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)), vel: new THREE.Vector3(), keys,
      dist: Math.max(this.controls.minDistance, Math.min(this.camera.position.distanceTo(this.controls.target), 400)), off, onExit: onExit ?? null,
    };
    this.controls.enabled = false;
    lock();
    return true;
  }

  /** Ends the flight (see startFly): the view orbits about a point ahead of the camera again. */
  stopFly() {
    const f = this.fly;
    if (!f) return;
    this.fly = null;
    f.off();
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    this.controls.target.copy(this.camera.position).addScaledVector(dir, f.dist);
    this.controls.enabled = true;
    this.controls.update();
    f.onExit?.();
  }

  /**
   * A step of the flight, as the game's FullNoClipMove: the wished velocity (forward and side moves of 450, up of 320, times the noclip
   * factor of 5, at most sv_maxspeed 320 times it) reached by its acceleration (sv_noclipaccelerate 5), the speed bled off by the
   * friction (sv_friction 4, never less than a quarter of the top speed's worth), so it glides to a stop.
   */
  private stepFly(dt: number) {
    const f = this.fly;
    if (!f || dt <= 0) return;
    const k = f.keys;
    let factor = 5 * this.flySpeed;
    if (k.has("ShiftLeft") || k.has("ShiftRight")) factor *= 2.5;
    if (k.has("ControlLeft") || k.has("ControlRight")) factor *= 0.25;
    const maxspeed = 320 * factor;
    const fmove = ((k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0)) * 450 * factor;
    const smove = ((k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0)) * 450 * factor;
    const umove = ((k.has("KeyE") ? 1 : 0) - (k.has("KeyQ") ? 1 : 0)) * 320 * factor;
    const cp = Math.cos(f.pitch);
    const wish = new THREE.Vector3(-Math.sin(f.yaw) * cp, Math.sin(f.pitch), -Math.cos(f.yaw) * cp).multiplyScalar(fmove)
      .addScaledVector(new THREE.Vector3(Math.cos(f.yaw), 0, -Math.sin(f.yaw)), smove);
    wish.y += umove;
    let wishspeed = wish.length();
    if (wishspeed > 0) wish.divideScalar(wishspeed);
    wishspeed = Math.min(wishspeed, maxspeed);
    // accelerate toward the wished velocity
    const add = wishspeed - f.vel.dot(wish);
    if (add > 0 && wishspeed > 0) f.vel.addScaledVector(wish, Math.min(5 * dt * wishspeed, add));
    // the friction
    const spd = f.vel.length();
    if (spd < 1) f.vel.set(0, 0, 0);
    else f.vel.multiplyScalar(Math.max(0, spd - Math.max(spd, maxspeed / 4) * 4 * dt) / spd);
    this.camera.position.addScaledVector(f.vel, dt);
    this.camera.quaternion.setFromEuler(new THREE.Euler(f.pitch, f.yaw, 0, "YXZ"));
    this.camera.updateMatrixWorld(true);
  }

  /** Whether the pointer is over the view (F focuses what is under it there; elsewhere, what is selected). */
  get pointerInView() { return this.entityPointer.inside; }

  /** Frames a point with room `radius` around it from where the camera looks now, gliding there (a light or a camera of the scene). */
  focusPoint(center: THREE.Vector3, radius: number) {
    this.followed = null;
    this.cameras.prepareNavigation();
    this.frameCamera(new THREE.Box3().setFromCenterAndSize(center, new THREE.Vector3().setScalar(radius * 2)), true, undefined, true, 1.4);
    const at = center.clone();
    window.setTimeout(() => this.ping(at), this.controls.enableDamping ? 250 : 0);
  }

  /**
   * Frames a whole map (its bounds, `box`) from above at a slant, as a strategy game's camera looks down on its field: turned the way the
   * view looks now, tilted down 55°.
   */
  focusMap(box: THREE.Box3) {
    if (box.isEmpty()) return;
    this.followed = null;
    this.cameras.prepareNavigation();
    const back = this.camera.position.clone().sub(this.controls.target).setY(0);
    if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
    const tilt = (55 * Math.PI) / 180;
    const dir = back.normalize().multiplyScalar(Math.cos(tilt)).setY(Math.sin(tilt));
    // (nearer than a plain framing: the bounds reach out to the sky brushes around the play space, and its corners may go off the view)
    this.frameCamera(box, false, dir, true, 0.75);
  }

  /** Center the actual posed surface (or the map's) under the pointer and orbit around that point. */
  focusAtPointer(): boolean {
    this.followed = null;
    if (!this.entityPointer.inside || this.entityModal || this.cameras.hot || this.rig.gizmoHot) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const { x, y } = this.entityPointer;
    if (!rect.width || !rect.height || x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
    this.camera.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2), this.camera);
    const meshes = this.actorList.flatMap(actor => actor.meshes()).filter(mesh => {
      for (let parent: THREE.Object3D | null = mesh; parent; parent = parent.parent) if (!parent.visible) return false;
      return !mesh.userData.preview && (Array.isArray(mesh.material) ? mesh.material.some(material => material.visible) : mesh.material.visible);
    });
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      if (mesh instanceof THREE.SkinnedMesh) {
        // Bind-pose bounds cannot reject a hit on an animated or edited pose.
        for (const bone of mesh.skeleton.bones) bone.updateWorldMatrix(true, false);
        mesh.computeBoundingSphere();
        if (mesh.boundingBox) mesh.computeBoundingBox();
      }
    }
    const actorHit = ray.intersectObjects(meshes, false)[0];
    // the map's surfaces too (whichever is nearer: a character in front of a wall, or the wall)
    const mapHit = this.world?.visible && this.worldRaycast ? this.worldRaycast(ray.ray.origin, ray.ray.direction, this.camera.far) : null;
    const hit = mapHit && (!actorHit || mapHit.distance < actorHit.distance) ? { point: mapHit.point } : actorHit;
    if (!hit) return false;
    const direction = this.camera.getWorldDirection(new THREE.Vector3());
    const distance = this.camera.isOrthographicCamera ? this.camera.position.distanceTo(this.controls.target) : hit.point.distanceTo(this.camera.position);
    this.cameras.prepareNavigation();
    const point = hit.point.clone();
    // the ping shows where the view arrived, when it has
    this.glideTo(point.clone().addScaledVector(direction, -Math.max(distance, this.controls.minDistance)), point, () => this.ping(point));
    return true;
  }

  /**
   * Moves the camera and what it looks at to a new place: eased over a moment when camera smoothing is on, at once when it is
   * off (the same as the navigation gizmo's clicks). Any movement by the user (or another view change) stops it.
   */
  private glideTo(position: THREE.Vector3, target: THREE.Vector3, done?: () => void) {
    const token = ++this.viewAnim;
    // finish the inertia of a drag before the view is moved by hand, so it does not carry on from the new place
    const smooth = this.controls.enableDamping;
    this.controls.enableDamping = false;
    try { this.controls.update(); } finally { this.controls.enableDamping = smooth; }
    const finish = () => {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
      this.camera.updateMatrixWorld(true);
      done?.();
    };
    if (!smooth) {
      finish();
      return;
    }
    const fromPosition = this.camera.position.clone(), fromTarget = this.controls.target.clone();
    const start = performance.now();
    const step = (now: number) => {
      if (token !== this.viewAnim) return;
      // camera smoothing can be switched off while it glides: it then ends at once
      const t = this.smoothing ? Math.min((now - start) / 240, 1) : 1;
      if (t >= 1) { finish(); return; }
      const e = t * t * (3 - 2 * t);
      this.camera.position.lerpVectors(fromPosition, position, e);
      this.controls.target.lerpVectors(fromTarget, target, e);
      this.controls.update();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Whether the pointer is over the view (the keys that act on the view only work then). */
  get pointerInside(): boolean {
    return this.entityPointer.inside;
  }

  /** A ping where the view focused: two rings that open from the point and fade, like a radar blip. */
  private ping(point: THREE.Vector3) {
    const host = this.renderer.domElement.parentElement;
    if (!host) return;
    const canvas = this.renderer.domElement.getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    const p = point.clone().project(this.camera);
    if (p.z > 1) return;
    const x = canvas.left - frame.left + (p.x + 1) * canvas.width / 2;
    const y = canvas.top - frame.top + (1 - p.y) * canvas.height / 2;
    for (const delay of [0, 140]) {
      const ring = document.createElement("div");
      ring.className = "focusPing";
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      ring.style.animationDelay = `${delay}ms`;
      ring.onanimationend = () => ring.remove();
      host.append(ring);
    }
    const dot = document.createElement("div");
    dot.className = "focusDot";
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.onanimationend = () => dot.remove();
    host.append(dot);
  }

  toggleProjection() {
    if (this.cameras.active) this.cameras.leave(true);
    this.viewAnim++;
    const camera = this.camera, target = this.controls.target;
    const offset = camera.position.clone().sub(target);
    if (camera.isOrthographicCamera) {
      const distance = camera.halfHeight / camera.zoom / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      camera.position.copy(target).addScaledVector(offset.normalize(), distance);
      camera.zoom = 1; camera.setOrthographic(false, distance);
    } else camera.setOrthographic(true, offset.length());
    this.controls.update();
  }

  restoreProjection(state?: { orthographic: boolean; halfHeight: number; zoom: number }) {
    this.camera.setOrthographic(state?.orthographic === true, this.camera.position.distanceTo(this.controls.target));
    this.camera.halfHeight = state?.halfHeight ?? 1; this.camera.zoom = state?.zoom ?? 1;
    this.camera.updateProjectionMatrix();
  }

  /** Turns the camera about what it looks at by a mouse movement in pixels: a drag on the navigation gizmo, like Alt + drag in Blender. */
  orbitBy(dx: number, dy: number) {
    if (this.cameras.locked) return;
    this.cameras.prepareNavigation();
    this.viewAnim++;
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const sph = new THREE.Spherical().setFromVector3(offset);
    const speed = (2 * Math.PI) / Math.max(1, this.container.clientHeight);
    sph.theta -= dx * speed;
    sph.phi = Math.min(Math.max(sph.phi - dy * speed, 0.001), Math.PI - 0.001);
    this.camera.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
    this.controls.update();
  }

  /** The unit direction from what the camera looks at to the camera. */
  viewDir(): THREE.Vector3 {
    return this.camera.position.clone().sub(this.controls.target).normalize();
  }

  /** Turns the camera (about what it looks at) to the `dir` side, smoothly: a click on an axis of the navigation gizmo. */
  snapView(dir: THREE.Vector3) {
    this.cameras.prepareNavigation();
    const token = ++this.viewAnim;
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const dist = Math.max(offset.length(), 1e-3);
    const from = offset.clone().normalize();
    const to = dir.clone().normalize();
    // straight above or below the orbit controls have no up direction: lean a hair to one side
    if (Math.abs(to.y) > 0.999) to.set(0, Math.sign(to.y) * 0.9999, 0.0141).normalize();
    if (!this.smoothing) {
      this.camera.position.copy(target).addScaledVector(to, dist);
      this.controls.update();
      return;
    }
    const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
    const start = performance.now();
    const step = (now: number) => {
      if (token !== this.viewAnim) return;
      const t = this.smoothing ? Math.min((now - start) / 220, 1) : 1;
      const e = t * t * (3 - 2 * t);
      const q = new THREE.Quaternion().slerp(turn, e);
      this.camera.position.copy(target).addScaledVector(from.clone().applyQuaternion(q), dist);
      this.controls.update();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** Moves the camera closer (`factor` below 1) or further away from what it looks at. */
  zoomBy(factor: number) {
    if (this.cameras.locked) { this.cameras.zoomView(factor); return; } // a fixed camera: only the view zooms
    this.cameras.prepareNavigation();
    this.viewAnim++;
    if (this.camera.isOrthographicCamera) {
      this.camera.zoom = Math.max(.001, Math.min(1000, this.camera.zoom / factor));
      this.camera.updateProjectionMatrix(); this.controls.update(); return;
    }
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const dist = Math.min(Math.max(offset.length() * factor, this.controls.minDistance), this.controls.maxDistance);
    this.camera.position.copy(target).addScaledVector(offset.normalize(), dist);
    this.controls.update();
  }

  /** Moves the view sideways and up / down by a mouse movement in pixels (what the right mouse button does, too). */
  panBy(dx: number, dy: number) {
    if (this.cameras.locked) { this.cameras.panView(dx, dy); return; } // a fixed camera: the view slides over the screen
    this.cameras.prepareNavigation();
    this.viewAnim++;
    const cam = this.camera;
    const dist = cam.position.distanceTo(this.controls.target);
    const span = cam.isOrthographicCamera ? 2 * cam.halfHeight / cam.zoom : 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const perPixel = span / Math.max(1, this.container.clientHeight);
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
    const move = right.multiplyScalar(-dx * perPixel).addScaledVector(up, dy * perPixel);
    cam.position.add(move);
    this.controls.target.add(move);
    this.controls.update();
  }

  /** Camera on the selected character's full body, from where it looks now. */
  focusBody(navigated = false) {
    const actor = this.selectedActor;
    // a camera that is navigated stays the view: it is moved to frame the character, looking the way it does
    if (navigated && this.cameras.navigatingView) {
      if (actor?.hasModel) this.frameNavigated(actor.computeBounds(new THREE.Box3()));
      return;
    }
    if (this.cameras.active) this.cameras.leave();
    if (!actor?.hasModel) return;
    this.frameCamera(actor.computeBounds(new THREE.Box3()), true, undefined, true);
  }

  /** Frames bounds with the camera that is navigated (it keeps its direction and field of view). */
  private frameNavigated(box: THREE.Box3) {
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    this.cameras.frameBall(box.getCenter(new THREE.Vector3()), Math.max(size.x, size.y, size.z) * 0.5);
  }

  /** After characters were added or taken away: the scene is measured again, and the camera stays where it is (unless it was never placed). */
  charactersChanged() {
    this.frame(!this.cameraPlaced);
  }

  /** Camera back on all the characters, from where it looks now. */
  focusAll(navigated = false) {
    this.followed = null;
    if (navigated && this.cameras.navigatingView) {
      const box = new THREE.Box3();
      for (const a of this.actorList) if (a.hasModel) box.union(a.computeBounds(this.tmpBox));
      this.frameNavigated(box);
      return;
    }
    if (this.cameras.active) this.cameras.leave();
    if (this.actorList.length === 0) return;
    this.frame(true, true, undefined, true);
  }

  /**
   * The shape of a character on screen as it is posed now: the height over the width of its bounds as the view's camera looks at it
   * (2 is a figure twice as tall as it is wide). Null without a model.
   */
  screenShape(actor: Actor): number | null {
    if (!actor.hasModel) return null;
    const box = actor.computeBounds(this.tmpBox);
    if (box.isEmpty()) return null;
    this.camera.updateMatrixWorld();
    // the corners in the camera's frame: the shape does not depend on how far away the camera is or on the view's own shape
    const view = this.camera.matrixWorldInverse;
    const p = new THREE.Vector3();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(view);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    return (maxY - minY) / Math.max(1e-6, maxX - minX);
  }

  /**
   * A camera for a picture of `aspect` (width over height) that frames these characters as they are posed: looking at their bounds from
   * `direction`, as close as it can while every corner of the bounds stays inside `fill` of the picture. `userData.target` is the point
   * it looks at.
   */
  framingCamera(actors: Actor[], direction: THREE.Vector3, aspect: number, fill = 0.9, fovDegrees = 30, distance?: number, bounds?: THREE.Box3): THREE.PerspectiveCamera {
    // (`bounds`: what to frame instead of the characters, such as one item of theirs: the camera turns about its middle)
    const box = bounds ?? this.posedBounds(actors);
    const cam = new THREE.PerspectiveCamera(fovDegrees, aspect, 0.1, 5000);
    if (box.isEmpty()) return cam;
    const center = box.getCenter(new THREE.Vector3());
    const dir = direction.clone().normalize();
    const far = box.getSize(new THREE.Vector3()).length() * 10 + 100;
    cam.position.copy(center).addScaledVector(dir, far);
    cam.lookAt(center);
    cam.updateMatrixWorld(true);
    const tanV = Math.tan((fovDegrees * Math.PI) / 360) * fill, tanH = tanV * aspect;
    // how much nearer the camera can come, along its view, before a corner leaves the frame
    const view = cam.matrixWorldInverse, p = new THREE.Vector3();
    let closer = Infinity;
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(view);
      const needed = Math.max(Math.abs(p.x) / tanH, Math.abs(p.y) / tanV);
      closer = Math.min(closer, -p.z - needed);
    }
    // a distance given keeps the scale of other shots (the same characters at the same size); else as near as the frame allows
    distance ??= far - closer;
    cam.userData.distance = far - closer;
    cam.position.copy(center).addScaledVector(dir, distance);
    cam.lookAt(center);
    cam.near = Math.max(0.1, distance / 100);
    cam.far = distance * 20;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    cam.userData.target = center;
    return cam;
  }

  /** The groups of every particle effect the characters have (a hat's effect, smoke, a weapon's, the conditions'). */
  private particleGroups(): THREE.Object3D[] {
    const groups: THREE.Object3D[] = [];
    for (const entry of [...this.unusualEffects.values(), ...this.heldUnusualEffects.values()]) if (entry.effect) groups.push(entry.effect.group);
    for (const lane of this.conditionParticles.all) groups.push(lane.group);
    for (const lane of this.tauntParticles.all) groups.push(lane.group);
    for (const lane of this.propParticles.all) groups.push(lane.group);
    for (const lane of this.probeParticles.all) groups.push(lane.group);
    for (const lane of this.gibParticles.all) groups.push(lane.group);
    for (const lane of this.modelParticles.all) groups.push(lane.group);
    for (const entry of this.weaponEffects.values()) if (entry.effect) groups.push(entry.effect.group);
    for (const list of this.storedWeaponEffects.values()) for (const effect of list) groups.push(effect.group);
    groups.push(this.placedEffects.group);
    return groups;
  }

  /** Whether these characters have a particle effect on them now (smoke, a hat's effect, a weapon's, a condition's). */
  hasParticles(actors: Actor[]): boolean {
    return actors.some((a) => !!this.unusualEffects.get(a)?.effect || !!this.heldUnusualEffects.get(a)?.effect || !!this.weaponEffects.get(a)?.effect || (this.storedWeaponEffects.get(a)?.length ?? 0) > 0) || this.conditionParticles.all.length > 0 || this.tauntParticles.busy > 0 || this.probeParticles.busy > 0;
  }

  /** Runs `job` with the particle effects hidden: what measures the characters themselves (their silhouette), not the smoke round them. */
  async withoutParticles<T>(job: () => Promise<T>): Promise<T> {
    const groups = this.particleGroups();
    const was = groups.map((g) => g.visible);
    groups.forEach((g) => (g.visible = false));
    try {
      return await job();
    } finally {
      groups.forEach((g, i) => (g.visible = was[i]));
    }
  }

  /** The bounds of one item a character wears, as it is posed (empty when it wears none of it). */
  itemBounds(actor: Actor, itemId: number): THREE.Box3 {
    const box = new THREE.Box3(), part = new THREE.Box3();
    for (const { mesh: m } of actor.cosmeticMeshes(itemId)) {
      m.updateMatrixWorld(true);
      const skinned = m as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh) {
        skinned.skeleton.update();
        skinned.computeBoundingBox();
        if (skinned.boundingBox) box.union(part.copy(skinned.boundingBox).applyMatrix4(m.matrixWorld));
      } else {
        m.geometry.computeBoundingBox();
        if (m.geometry.boundingBox) box.union(part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
      }
    }
    return box;
  }

  /**
   * The bounds of characters as they are posed, with everything they wear (the class's own bounds leave the cosmetics out: a tall hat
   * would be cut off a picture framed on them). A held weapon is left out unless `withHeld`: framed with it, a long one would make the
   * character small; it may reach past the frame instead.
   */
  posedBounds(actors: Actor[], withHeld = false): THREE.Box3 {
    const box = new THREE.Box3(), part = new THREE.Box3();
    for (const a of actors) {
      if (!a.hasModel) continue;
      // the class's body (an item shown alone: the item), then the models worn on it; not the particle effects that hang off the
      // character (a flame, a glow: their bounds can be the size of the scene)
      const body = a.computeBounds(new THREE.Box3());
      box.union(body);
      // what is worn widens the bounds only near the body (a hat above it, a backpack behind it): a part flung away (a jiggle bone not
      // settled yet, a model not on the skeleton) would make the character small in its picture. An item shown alone is its own body.
      const size = body.getSize(new THREE.Vector3());
      const reach = Math.max(size.x, size.y, size.z);
      const near = a.inspectOnly || body.isEmpty() ? null : body.clone().expandByVector(new THREE.Vector3(reach * 0.35, 0, reach * 0.35));
      if (near) { near.max.y += size.y * 0.35; near.min.y -= size.y * 0.05; }
      const widen = (b: THREE.Box3) => {
        if (near) b.intersect(near);
        if (!b.isEmpty()) box.union(b);
      };
      for (const m of a.wornMeshes()) {
        let visible = true;
        m.traverseAncestors((o) => { if (!o.visible) visible = false; });
        if (!m.visible || !visible || m.userData.preview || (!withHeld && a.isHeldMesh(m))) continue;
        m.updateMatrixWorld(true);
        const skinned = m as THREE.SkinnedMesh;
        if (skinned.isSkinnedMesh) {
          skinned.skeleton.update();
          skinned.computeBoundingBox(); // posed: the bones' transforms applied
          if (skinned.boundingBox) widen(part.copy(skinned.boundingBox).applyMatrix4(m.matrixWorld));
        } else {
          m.geometry.computeBoundingBox();
          if (m.geometry.boundingBox) widen(part.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
        }
      }
    }
    return box;
  }

  /** Starts a selection (box, lasso or brush) over a character's body, the items it wears, or both ("all"), as the view looks now. */
  beginSelect(actor: Actor, target: "body" | "items" | "all" = "body"): ViewSelection | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    const ndc = new THREE.Vector3();
    return actor.beginSelect((p, out) => {
      ndc.copy(p).project(this.camera);
      if (ndc.z < -1 || ndc.z > 1) return false;
      out.x = rect.left + (ndc.x * 0.5 + 0.5) * rect.width;
      out.y = rect.top + (0.5 - ndc.y * 0.5) * rect.height;
      return true;
    }, target);
  }

  /** Camera on everything shown, from the front and a little to the side and above, as for looking over a single item. */
  focusInspect() {
    if (this.actorList.length === 0) return;
    this.frame(true, false, new THREE.Vector3(0.45, 0.3, 1));
  }

  /**
   * Measures the group of characters (light gizmo size, shadow footprint, focus targets) and, when `placeCamera`, aims the camera
   * at it: from the front for the very first placement, else from the current direction (`keepDirection`).
   */
  frame(placeCamera: boolean, keepDirection = false, direction?: THREE.Vector3, glide = false) {
    const box = new THREE.Box3();
    for (const a of this.actorList) {
      if (a.hasModel) box.union(a.computeBounds(this.tmpBox));
    }
    if (box.isEmpty()) return;
    box.getCenter(this.center);
    const size = box.getSize(new THREE.Vector3());
    this.radius = Math.max(size.x, size.y, size.z) * 0.5;
    if (!placeCamera) return;
    this.frameCamera(box, keepDirection, direction, glide);
  }

  /** Frames bounds without changing the whole scene's light and shadow measurements (`room`: how much farther than its size it is seen from). */
  private frameCamera(box: THREE.Box3, keepDirection: boolean, direction?: THREE.Vector3, glide = false, room = 1.15) {
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) * 0.5;
    this.cameraPlaced = true;
    const dist = (radius / Math.tan((this.camera.fov * Math.PI) / 360)) * room;
    const dir = direction ? direction.clone().normalize() : keepDirection ? this.camera.position.clone().sub(this.controls.target).normalize() : new THREE.Vector3(0, 0, 1);
    if (!Number.isFinite(dir.x) || dir.lengthSq() < 0.5) dir.set(0, 0, 1);
    const place = center.clone().addScaledVector(dir, dist);
    if (this.camera.isOrthographicCamera) { this.camera.halfHeight = radius * room / Math.min(1, this.camera.aspect); this.camera.zoom = 1; }
    this.camera.near = Math.max(0.1, dist / 100);
    this.camera.far = Math.max(dist * 20, 5000); // (framed on something small, what is around it still drawn)
    this.camera.updateProjectionMatrix();
    if (glide) { this.glideTo(place, center); return; }
    this.controls.target.copy(center);
    this.camera.position.copy(place);
    this.controls.update();
  }

  /**
   * Renders the scene at `scale` times the size of the view into a PNG, with the gizmos hidden. With `transparent` the background
   * is left out (the ground shadow keeps its soft alpha). Large sizes are capped by the GPU's texture size and a pixel budget.
   */
  async capture(
    scale: number,
    transparent: boolean,
    opts?: { size?: { w: number; h: number }; camera?: THREE.PerspectiveCamera; only?: Actor | Actor[]; fullScene?: boolean; layers?: boolean;
      /** Turns the camera by this many radians about the vertical axis through `center` (a turntable frame). */
      orbit?: { angle: number; center: THREE.Vector3 };
      /** Returns the picture as a canvas, not as a PNG (a frame of a video). */
      canvas?: boolean;
      /** Makes both sizes even (what video codecs ask for). */
      even?: boolean;
      /** Scales the size of a camera's picture (a camera has a size of its own, which `scale` does not touch). */
      scaleSize?: number;
      /** With `only`: the character's own ground shadow is in the picture (as the scene's shadow settings have it, or as given). */
      groundShadow?: boolean | ShadowParams;
      /** With `camera` or `only`: the look's effects are in the picture too (the grade, bloom, depth of field, AO and so on). */
      look?: boolean;
      /** Ambient occlusion of its own for this picture (a promo thumbnail's), in place of the scene's, with or without the look. */
      ao?: AoState },
  ): Promise<{ blob: Blob; width: number; height: number; layers?: ExportLayer[]; merged?: Uint8ClampedArray; canvas?: HTMLCanvasElement }> {
    const r = this.renderer;
    const shot = !opts?.camera && !opts?.only ? this.cameras.captureCamera() : null;
    if (shot) opts = { ...opts, camera: shot.camera, size: shot.size, fullScene: true };
    // a shot of a camera has the background (the sky or the colour) and the ground plane when the camera says so; any other shot, when the setting does not ask for a transparent one
    if (shot) transparent = this.cameras.activeCamera?.captureBackground !== true;
    const buf = r.getDrawingBufferSize(new THREE.Vector2());
    const cam = opts?.camera ?? this.camera;
    const camPosition = cam.position.clone(), camQuaternion = cam.quaternion.clone();
    if (opts?.orbit) {
      const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), opts.orbit.angle);
      cam.position.sub(opts.orbit.center).applyQuaternion(turn).add(opts.orbit.center);
      cam.quaternion.premultiply(turn);
      cam.updateMatrixWorld(true);
    }
    let w = opts?.size ? Math.round(opts.size.w * (opts.scaleSize ?? 1)) : Math.round(buf.x * scale);
    let h = opts?.size ? Math.round(opts.size.h * (opts.scaleSize ?? 1)) : Math.round(buf.y * scale);
    const k = Math.min(1, r.capabilities.maxTextureSize / w, r.capabilities.maxTextureSize / h, Math.sqrt((opts?.layers ? 8e6 : 24e6) / (w * h)));
    w = Math.max(1, Math.floor(w * k));
    h = Math.max(1, Math.floor(h * k));
    if (opts?.even) { w = Math.max(2, w & ~1); h = Math.max(2, h & ~1); }
    const pixels = w * h;
    // multisampling as far as the memory goes; a larger picture is smoothed by drawing it a few times, each moved by part of a pixel, and
    // averaging them (as many as make up the samples it lacks)
    const samples = pixels <= 6e6 ? 4 : pixels <= 12e6 ? 2 : 0;
    const jitters = cam instanceof THREE.PerspectiveCamera && !cam.view?.enabled ? (samples >= 4 ? 1 : samples === 2 ? 4 : 8) : 1;
    const sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(w, h) });
    const outRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace });
    // characters that stay clear of the fog are marked in a target of their own, as seen from the capture camera
    const onlyList = opts?.only ? (Array.isArray(opts.only) ? opts.only : [opts.only]) : null;
    const shown = onlyList ?? this.actorList;
    const maskRT = this.fogOn && shown.some((a) => !a.fogged) ? new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.NoColorSpace, samples: pixels <= 6e6 ? 4 : 0 }) : null;
    const hidden: THREE.Object3D[] = [this.floorGrid.mesh, this.facingMarker, ...this.editorObjects, ...(transparent ? [this.ground.mesh] : [])];
    const reflectionWas = this.reflection.mesh.visible;
    // a single character (a pose thumbnail): the others and the ground shadow stay out of the picture
    // (its own ground shadow can be asked for: the decals stay, drawn again with the others out of the way)
    const ownShadow = !!opts?.only && !!opts.groundShadow;
    const decals = new Set<THREE.Object3D>(this.groundShadows.map((s) => s.quad));
    if (opts?.only) hidden.push(...this.shadowQuads().filter((o) => !ownShadow || !decals.has(o)), ...this.actorList.filter((a) => !onlyList!.includes(a)).flatMap((a) => a.meshes(true)));
    const wasVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const shadowsWere = this.shadowParams;
    if (ownShadow && typeof opts!.groundShadow === "object") this.shadowParams = [{ ...opts!.groundShadow, enabled: true }];
    if (ownShadow) this.updateShadows(Math.min(...onlyList!.map((a) => a.floorY)), true);
    const background = this.scene.background;
    // the gradient or picture behind the scene is painted for the shape of this picture
    let captureBackdrop: THREE.CanvasTexture | null = null;
    if (!transparent && this.worldBackdrop && background === this.backdropTexture && background !== null) {
      captureBackdrop = this.makeBackdropTexture(this.worldBackdrop, w, h);
      this.scene.background = captureBackdrop;
    }
    const prevClear = r.getClearColor(new THREE.Color());
    const prevAlpha = r.getClearAlpha();
    if (transparent) {
      this.scene.background = null;
      r.setClearColor(0x000000, 0);
    }
    let aoTexture: THREE.Texture | null = null;
    // the look effects are part of a picture of the scene (not of a thumbnail of one character, or of a backpack icon)
    const sceneLook = (!opts?.camera || opts.fullScene) && !opts?.only;
    // (a promo shot of one character can ask for the look too; the reflection in the floor stays a picture-of-the-scene thing)
    const withLook = sceneLook || opts?.look === true;
    let captureBloom: BloomPass | null = null;
    let captureDof: DofPass | null = null;
    let captureMotion: MotionAccumulator | null = null;
    const material = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: sceneRT.texture }, tDepth: { value: sceneRT.depthTexture }, uInvViewProj: { value: cam.matrixWorld.clone().multiply(cam.projectionMatrixInverse) }, uCamPos: { value: cam.getWorldPosition(new THREE.Vector3()) }, uCamForward: { value: cam.getWorldDirection(new THREE.Vector3()) }, uBackDist: { value: Math.max(1, this.camera.position.distanceTo(this.controls.target)) }, uTransparent: { value: transparent }, ...this.fogUniforms, ...(withLook ? this.lookUniforms : createLookUniforms()), uLookFrame: { value: new THREE.Vector4(0, 0, 1, 1) }, uFogFrame: { value: new THREE.Vector4(0, 0, 1, 1) }, uLookRes: { value: new THREE.Vector2(w, h) }, tBloom: { value: null }, uFogCount: { value: opts?.camera && !opts.fullScene ? 0 : this.fogUniforms.uFogCount.value }, tAo: { value: aoTexture }, uAoOn: { value: aoTexture ? 1 : 0 }, uAoStrength: { value: this.ao.strength }, uAoPower: { value: this.ao.power }, uAoTint: { value: new THREE.Vector3(...aoTintRgb(this.ao.tint)) }, uAoBleed: { value: this.ao.bleed }, tFogMask: { value: maskRT?.texture ?? this.fogMaskTarget.texture }, uFogMaskOn: { value: maskRT ? 1 : 0 }, uLayer: { value: 0 }, uLayerAlt: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      // Preserve all light, including emission at zero alpha. Resolve PNG coverage after readback.
      fragmentShader: `uniform sampler2D tScene;
uniform bool uTransparent;
uniform sampler2D tAo;
uniform float uAoOn;
uniform float uAoStrength;
uniform float uAoPower;
uniform vec3 uAoTint;
uniform float uAoBleed;
${AO_APPLY_GLSL}
${FOG_GLSL}
${LOOK_GLSL}
${LAYER_GLSL}
varying vec2 vUv;
void main() {
  vec2 su = lookDistort(vUv);
  vec4 c = lookScene(tScene, vUv);
  if (uLayer > 0) { gl_FragColor = lookLayer(c, su, vUv); return; }
  vec3 rgb = c.rgb;
  float a = uTransparent ? clamp(c.a, 0.0, 1.0) : 1.0;
  rgb = aoApply(rgb, su);
  // the fog lies over the picture: over a transparent background it becomes part of the picture's coverage
  vec3 fogOver;
  float f = fogLayers(su, fogOver) * (1.0 - fogFree(su));
  float outA = f + a * (1.0 - f);
  // Output colour over black; ordinary-alpha PNG coverage is resolved in display space.
  rgb = fogOver * (1.0 - fogFree(su)) + rgb * (1.0 - f);
  a = outA;
  // (the coverage is 0..1: a light that is brighter than white, a rim light or a glow, does not make the effects stronger)
  rgb = lookColor(rgb, vUv, clamp(max(a, max(rgb.r, max(rgb.g, rgb.b))), 0.0, 1.0));
  gl_FragColor = vec4(rgb, a);
  #include <colorspace_fragment>
  gl_FragColor.rgb += lookDither(vUv) * step(0.004, max(a, max(rgb.r, max(rgb.g, rgb.b))));
}`,
      depthTest: false,
      depthWrite: false,
      transparent: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const quadScene = new THREE.Scene();
    quadScene.add(quad);
    const pixelsOut = new Uint8Array(w * h * 4);
    let capturePass: AoPass | null = null;
    let restoreVisibility: (() => void) | null = null;
    const rimCountWas = this.shared.uStudioRimCount.value as number;
    const exportLayers: ExportLayer[] = [];
    // WebGL rows run bottom to top
    const flipRows = (px: Uint8Array, width: number, height: number) => {
      const out = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) out.set(px.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
      return out;
    };
    try {
      this.aimEyesAt(cam);
      this.renderLightShadows(true);
      this.collectParticleDepthUsers();
      // the reflection in the floor is part of a picture of the scene (not of a thumbnail or an icon), seen from the camera of the picture
      if (sceneLook && reflectionWas) this.reflection.render(r, this.scene, cam, w, h, this.reflectionHidden());
      else this.reflection.mesh.visible = false;
      // the picture the final pass reads: the scene, or the average of its moments (motion blur), blurred by the depth of field
      const mb = this.look.motionBlur;
      const drawPicture = (withMask: boolean): THREE.Texture => {
        r.setRenderTarget(sceneRT);
        let tex: THREE.Texture = sceneRT.texture;
        // The shadows' filter is turned differently in each picture that is drawn and the pictures are averaged, as Source Filmmaker does for its
        // final renders (its shadow jitter): the grain of the soft edges goes. With motion blur each of its moments gets a turn of its own.
        const shadowTurns = this.lightingRenderer.casting ? (this.offline ? 4 : 8) : 1;
        const turns = Math.max(shadowTurns, jitters);
        let turn = 0;
        const renderTurned = () => {
          const i = turn++;
          this.lightingRenderer.jitter(i / Math.max(turns, 1));
          // (the camera moved by part of a pixel: a Halton (2, 3) point about the pixel's middle)
          if (jitters > 1) (cam as THREE.PerspectiveCamera).setViewOffset(w, h, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, w, h);
          r.setRenderTarget(sceneRT);
          this.renderSceneAndParticles(cam, sceneRT);
          if (jitters > 1) (cam as THREE.PerspectiveCamera).clearViewOffset();
        };
        if (withLook && mb?.enabled && mb.shutter > 0 && mb.samples > 1) {
          captureMotion ??= new MotionAccumulator();
          tex = this.renderSubframes(renderTurned, sceneRT.texture, mb.samples, mb.shutter, w, h, captureMotion);
        } else if (turns > 1) {
          captureMotion ??= new MotionAccumulator();
          captureMotion.begin(r, w, h);
          for (let i = 0; i < turns; i++) { renderTurned(); captureMotion.add(sceneRT.texture, 1 / turns); }
          tex = captureMotion.texture;
        } else this.renderSceneAndParticles(cam, sceneRT);
        this.lightingRenderer.jitter(0);
        if (withMask && maskRT) this.renderFogMask(maskRT, cam);
        if (withLook && this.look.dof?.enabled && sceneRT.depthTexture) {
          captureDof ??= new DofPass();
          tex = captureDof.render(r, tex, sceneRT.depthTexture, cam, w, h, this.look.dof, this.dofFocusDistance(cam), this.charHeight);
        }
        return tex;
      };
      const sceneTex = drawPicture(true);
      material.uniforms.tScene.value = sceneTex;
      if (withLook && this.look.bloom?.enabled && this.look.bloom.intensity > 0) {
        captureBloom = new BloomPass();
        material.uniforms.tBloom.value = captureBloom.render(r, sceneTex, w, h, this.look.bloom);
      }
      const ao = opts?.ao ?? this.ao;
      if (ao.enabled && (!opts?.camera || opts.fullScene || opts.look || opts.ao) && sceneRT.depthTexture) {
        capturePass = new AoPass();
        aoTexture = capturePass.render(r, sceneRT.depthTexture, cam as THREE.PerspectiveCamera, w, h, ao, this.charHeight);
        material.uniforms.tAo.value = aoTexture;
        material.uniforms.uAoOn.value = 1;
        material.uniforms.uAoStrength.value = ao.strength;
        material.uniforms.uAoPower.value = ao.power;
        material.uniforms.uAoTint.value = new THREE.Vector3(...aoTintRgb(ao.tint));
        material.uniforms.uAoBleed.value = ao.bleed;
      }
      r.setRenderTarget(outRT);
      r.render(quadScene, this.presentCamera);
      r.readRenderTargetPixels(outRT, 0, 0, w, h, pixelsOut);
      if (opts?.layers && withLook) {
        // the layered export: the picture again, one layer at a time (the effects get uniforms of their own so that the live view keeps its)
        const own = createLookUniforms();
        Object.assign(material.uniforms, own);
        material.uniformsNeedUpdate = true;
        const aoWas = material.uniforms.uAoOn.value as number, fogWas = material.uniforms.uFogCount.value as number;
        for (const spec of planLayers(this.look, { ao: aoWas > 0.5, fog: fogWas > 0 })) {
          const scene = spec.shader === 0;
          applyLookUniforms(own, scene ? sceneOnlyLook(this.look) : this.look);
          material.uniforms.uLayer.value = spec.shader;
          material.uniforms.uLayerAlt.value = spec.alt ?? 0;
          material.uniforms.uAoOn.value = scene ? 0 : aoWas;
          material.uniforms.uFogCount.value = scene ? 0 : fogWas;
          r.setRenderTarget(outRT);
          r.render(quadScene, this.presentCamera);
          const px = new Uint8Array(w * h * 4);
          r.readRenderTargetPixels(outRT, 0, 0, w, h, px);
          if (scene && transparent) resolveCaptureEmission(px);
          exportLayers.push({ name: spec.name, blend: spec.blend, data: flipRows(px, w, h) });
        }
        if (rimCountWas > 0 && exportLayers.length) {
          // the fresnel rim lights are shading in the scene: each one is found as the difference between the picture with it and without it,
          // so the Scene layer becomes the picture with none of them and every light is a screen layer over it
          applyLookUniforms(own, sceneOnlyLook(this.look));
          material.uniforms.uLayer.value = 0;
          material.uniforms.uAoOn.value = 0;
          material.uniforms.uFogCount.value = 0;
          const stages: Uint8ClampedArray[] = [];
          for (let lights = 0; lights < rimCountWas; lights++) {
            this.shared.uStudioRimCount.value = lights;
            material.uniforms.tScene.value = drawPicture(false);
            r.setRenderTarget(outRT);
            r.render(quadScene, this.presentCamera);
            const px = new Uint8Array(w * h * 4);
            r.readRenderTargetPixels(outRT, 0, 0, w, h, px);
            if (transparent) resolveCaptureEmission(px);
            stages.push(flipRows(px, w, h));
          }
          stages.push(exportLayers[0].data);
          const rims = stages.slice(1).map((over, k): ExportLayer => ({ name: rimLayerName(k + 1, rimCountWas), blend: "screen", data: rimLayerPixels(stages[k], over) }));
          exportLayers[0].data = stages[0];
          exportLayers.splice(1, 0, ...rims);
        }
        if (!transparent && exportLayers.length) {
          // a picture with a background: the Scene layer is split into the background (the sky, the colour or the camera's picture), the ground
          // plane and the rest (the characters, their shadows and the reflection), each drawn on its own, so that they can be changed or left
          // out in Photoshop. The rim lights are left out of the last one: their layers are over it.
          applyLookUniforms(own, sceneOnlyLook(this.look));
          material.uniforms.uLayer.value = 0;
          material.uniforms.uAoOn.value = 0;
          material.uniforms.uFogCount.value = 0;
          this.shared.uStudioRimCount.value = 0;
          const ground = this.ground.mesh;
          const groundShows = ground.visible;
          /** Hides what is in the scene and not `keep` (the lights stay: the number of them is part of how the materials are made). */
          const only = (keep: (o: THREE.Object3D) => boolean) => {
            const was = this.scene.children.map((o) => [o, o.visible] as const);
            for (const o of this.scene.children) if (!(o as THREE.Light).isLight && !keep(o)) o.visible = false;
            restoreVisibility = () => { was.forEach(([o, visible]) => (o.visible = visible)); restoreVisibility = null; };
            return restoreVisibility;
          };
          const drawLayer = (empty: boolean): Uint8ClampedArray => {
            material.uniforms.tScene.value = drawPicture(false);
            material.uniforms.uTransparent.value = empty;
            r.setRenderTarget(outRT);
            r.render(quadScene, this.presentCamera);
            const px = new Uint8Array(w * h * 4);
            r.readRenderTargetPixels(outRT, 0, 0, w, h, px);
            if (empty) resolveCaptureEmission(px);
            return flipRows(px, w, h);
          };
          const full = exportLayers[0].data;
          const split: ExportLayer[] = [];
          // the pictures with a background: of the background alone, and with the ground plane over it
          let restore = only(() => false);
          const backPixels = drawLayer(false);
          restore();
          let under = backPixels;
          if (groundShows) {
            restore = only((o) => o === ground);
            under = drawLayer(false);
            restore();
          }
          // and the layers over it, on a clear background: each with the alpha that gives the picture with it (see adaptAlpha)
          this.scene.background = null;
          r.setClearColor(0x000000, 0);
          split.push({ name: "Background", blend: "normal", data: backPixels });
          if (groundShows) {
            restore = only((o) => o === ground);
            const layer = drawLayer(true);
            restore();
            adaptAlpha(layer, backPixels, under);
            split.push({ name: "Ground plane", blend: "normal", data: layer });
          }
          restore = only((o) => o !== ground);
          const charPixels = drawLayer(true);
          restore();
          adaptAlpha(charPixels, under, full);
          split.push({ name: "Scene", blend: "normal", data: charPixels });
          this.scene.background = background;
          r.setClearColor(prevClear, prevAlpha);
          material.uniforms.uTransparent.value = false;
          exportLayers.splice(0, 1, ...split);
        }
      }
    } finally {
      if (opts?.orbit) { cam.position.copy(camPosition); cam.quaternion.copy(camQuaternion); cam.updateMatrixWorld(true); }
      (restoreVisibility as (() => void) | null)?.();
      this.shared.uStudioRimCount.value = rimCountWas;
      r.setRenderTarget(null);
      r.setClearColor(prevClear, prevAlpha);
      this.scene.background = background;
      captureBackdrop?.dispose();
      hidden.forEach((o, i) => (o.visible = wasVisible[i]));
      // the shadows of the whole scene again
      if (ownShadow) {
        this.shadowParams = shadowsWere;
        const floor = this.actorList.reduce((y, a) => Math.min(y, a.floorY), Infinity);
        this.updateShadows(Number.isFinite(floor) ? floor : 0, true);
      }
      this.lightingRenderer.invalidate();
      capturePass?.dispose();
      this.reflection.mesh.visible = reflectionWas;
      captureBloom?.dispose();
      // (both are made inside drawPicture, which the compiler does not follow)
      (captureDof as DofPass | null)?.dispose();
      (captureMotion as MotionAccumulator | null)?.dispose();
      sceneRT.dispose();
      sceneRT.depthTexture?.dispose();
      outRT.dispose();
      maskRT?.dispose();
      // (the material goes after the next picture is taken: its compiled program, which every picture shares, stays compiled; disposed
      // now, it went with it, and every picture was compiled again)
      this.lastCaptureMaterial?.dispose();
      this.lastCaptureMaterial = material;
      quad.geometry.dispose();
    }
    if (transparent) resolveCaptureEmission(pixelsOut);
    const flipped = flipRows(pixelsOut, w, h);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.putImageData(new ImageData(flipped, w, h), 0, 0);
    if (opts?.canvas) return { blob: new Blob([]), width: w, height: h, canvas };
    if (opts?.layers) {
      // the layered export wants the merged picture and the pixels, not a PNG
      return { blob: new Blob([]), width: w, height: h, layers: exportLayers, merged: canvas.getContext("2d")!.getImageData(0, 0, w, h).data };
    }
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"));
    return { blob, width: w, height: h };
  }

  /**
   * The backpack icon of what a character wears, 512x512 RGBA (top row first): seen from where the view is, with the view's own vertical
   * field of view (so it is the square the view's full height shows). The colours come from a picture over a black background, the alpha
   * from the coverage of a transparent picture of the same view.
   */
  async captureIcon(actor: Actor): Promise<Uint8Array> {
    const size = { w: 512, h: 512 };
    this.camera.updateMatrixWorld(true);
    // the view's camera as it is (orthographic too, with its zoom: a perspective camera at its place would frame something else), made square:
    // the square the view's full height shows, as the studio's frame has it
    const camera = new ViewportCamera();
    camera.copy(this.camera);
    camera.clearViewOffset();
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const color = await this.capture(1, false, { size, camera, only: actor });
    const mask = await this.capture(1, true, { size, camera, only: actor });
    const read = async (blob: Blob) => {
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const g = canvas.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(bitmap, 0, 0);
      bitmap.close();
      return g.getImageData(0, 0, 512, 512).data;
    };
    const rgb = await read(color.blob), alpha = await read(mask.blob);
    const out = new Uint8Array(512 * 512 * 4);
    for (let i = 0; i < out.length; i += 4) {
      out[i] = rgb[i]; out[i + 1] = rgb[i + 1]; out[i + 2] = rgb[i + 2];
      out[i + 3] = alpha[i + 3];
    }
    return out;
  }

  /**
   * A small picture of one character as a WebP data URL (transparent background), for the pose library. `focus` frames a spot (a hand)
   * instead of the whole body; the view direction is the camera's own.
   */
  async thumbnail(actor: Actor, focus: { center: THREE.Vector3; radius: number } | null, width: number, height: number): Promise<string> {
    const cam = new THREE.PerspectiveCamera(this.camera.fov, width / height, 0.1, 5000);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    let center: THREE.Vector3;
    let dist: number;
    if (focus) {
      center = focus.center;
      dist = (focus.radius / (tan * Math.min(1, cam.aspect))) * 1.1;
    } else {
      const box = actor.computeBounds(new THREE.Box3());
      const size = box.getSize(new THREE.Vector3());
      center = box.getCenter(new THREE.Vector3());
      const half = Math.max(size.x, size.z) / 2;
      dist = Math.max(size.y / 2 / tan, half / (tan * cam.aspect)) * 1.08 + half;
    }
    cam.position.copy(center).addScaledVector(dir, dist);
    cam.lookAt(center);
    cam.near = Math.max(0.1, dist / 100);
    cam.far = dist * 20;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    // drawn at twice the size and scaled down, which smooths the edges
    const { blob } = await this.capture(1, true, { size: { w: width * 2, h: height * 2 }, camera: cam, only: actor });
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return canvas.toDataURL("image/webp", 0.72);
  }

  /**
   * The view as it is on screen now, scaled down to `maxSide` pixels on its longest side, as a WebP data URL (the preview of a scene
   * tab). It is a copy of the last picture drawn (the drawing buffer is kept), so it costs no render; null when the view has no size.
   */
  viewSnapshot(maxSide = 280): string | null {
    const src = this.renderer.domElement;
    if (!src.width || !src.height) return null;
    const k = Math.min(1, maxSide / Math.max(src.width, src.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(src.width * k));
    canvas.height = Math.max(1, Math.round(src.height * k));
    const g = canvas.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.8);
  }

  dispose() {
    this.lightGizmos.dispose();
    this.cameras.dispose();
    this.finishEntityModal(false);
    for (const control of [this.entityMove,this.entityRotate,this.entityScale,this.entityView,this.entityViewMove]) control.dispose();
    this.fpsCounter.remove();
    cancelAnimationFrame(this.raf);
    for (const actor of [...this.unusualEffects.keys(), ...this.heldUnusualEffects.keys()]) this.clearUnusuals(actor);
    this.conditionParticles.dispose();
    this.waterParticles.dispose();
    this.spellParticles.dispose();
    this.attachmentParticles.dispose();
    this.propParticles.dispose();
    this.modelParticles.dispose();
    for (const stamps of this.spellStampsMade) stamps.dispose();
    this.tauntParticles.dispose();
    this.probeParticles.dispose();
    this.probeGizmos?.dispose();
    this.probeMarker.removeFromParent();
    for (const actor of [...this.dispenserScreens.keys()]) this.clearBuildingScreens(actor);
    for (const actor of new Set([...this.weaponEffects.keys(),...this.storedWeaponEffects.keys()])) this.clearWeaponEffects(actor);
    this.reactions?.reset();
    for (const a of this.actorList) a.dispose();
    for (const s of this.groundShadows) s.dispose();
    this.ground.dispose();
    this.lightingRenderer.dispose();
    this.reactions?.dispose();
    this.sceneTarget.dispose();
    this.renderer.dispose();
  }
}

/** A flat colour that encodes a character's id (the red channel), for picking; skinned like the real materials. */
function makePickMaterial(id: number, slot: number): THREE.ShaderMaterial {
  return bodyMaskPass(new THREE.ShaderMaterial({
    uniforms: { uId: { value: id / 255 }, uSlot: { value: slot / 255 } },
    vertexShader: /* glsl */ `
      attribute float hideW;
      varying float vHideW;
      #include <skinning_pars_vertex>
      void main() {
        vHideW = hideW;
        #include <skinbase_vertex>
        vec3 transformed = vec3(position);
        #include <skinning_vertex>
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }`,
    fragmentShader: "uniform float uId; uniform float uSlot; varying float vHideW; void main() { if (vHideW > 0.5) discard; gl_FragColor = vec4(uId, uSlot, 0.0, 1.0); }",
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
  }));
}

/** The flat material of a map prop's outline: one instance of a mesh of the map (`uInstance`), the others moved off screen. */
function makePropOutlineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uInstance: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform int uInstance;
      #include <skinning_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        vec3 transformed = vec3(position);
        #include <skinning_vertex>
        vec4 p = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = gl_InstanceID == uInstance ? projectionMatrix * modelViewMatrix * p : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
  });
}

/** The material of the parts picture (see `partsPicture`): the parts of the bones a vertex follows, weighted, from `groups`. */
function makePartsMaterial(groups: THREE.DataTexture): THREE.ShaderMaterial {
  return bodyMaskPass(new THREE.ShaderMaterial({
    uniforms: { tGroups: { value: groups } },
    vertexShader: /* glsl */ `
      attribute float hideW;
      varying float vHideW;
      varying vec3 vParts;
      uniform sampler2D tGroups;
      #include <skinning_pars_vertex>
      vec3 partOf(float i) { return texture2D(tGroups, vec2((i + 0.5) / 256.0, 0.5)).rgb; }
      void main() {
        vHideW = hideW;
        #include <skinbase_vertex>
        vec3 transformed = vec3(position);
        #include <skinning_vertex>
        #ifdef USE_SKINNING
          vParts = partOf(skinIndex.x) * skinWeight.x + partOf(skinIndex.y) * skinWeight.y + partOf(skinIndex.z) * skinWeight.z + partOf(skinIndex.w) * skinWeight.w;
        #else
          vParts = partOf(0.0);
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }`,
    fragmentShader: "varying float vHideW; varying vec3 vParts; void main() { if (vHideW > 0.5) discard; gl_FragColor = vec4(vParts, 1.0); }",
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
  }));
}

/** The distance in pixels from a point to a segment. */
function distanceToSegment(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x, dy = b.y - a.y, length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / length2));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}
