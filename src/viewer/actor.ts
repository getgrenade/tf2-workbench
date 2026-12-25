import * as THREE from "three";
import { Playback, Rig, SOURCE_TO_VIEWER, type ClipMix } from "./animator";
import { eyeFragmentShader } from "./eyeShader";
import { applyMeshFlexes, runFlexRules, type FlexGlobals } from "./flex";
import { GeometryCache, buildGeometry } from "./geometryCache";
import { LOOK_DISTANCE, viewTargetLocal } from "./gaze";
import { JiggleBone, type JiggleParams } from "./jiggle";
import { turnedWorld, isIdentityTurn, type BoneTurn } from "../compiler/boneAxes";
import { clampAimToLimits } from "../compiler/jiggleBones";
import type { ClipData, EyeballData, MaterialData, MeshData, ModelData } from "./payload";
import { FINGERS, FINGER_AXIS, MAX_CURL, MIN_CURL, SPREAD_AXIS, boneNameOf, curlAngle, curlFromAngle, type Finger } from "./fingers";
import type { ScreenShape } from "./screenShapes";
import { packMask, unpackMask } from "./bodyRegions";
import { bodyClass, bodyGroups, hiddenBodyBits, legacyBodyGroups, materialBodyGroup, usesBodyAtlas, type BodyClass } from "./bodyGroups";
import { bodyMaskTexture } from "./bodyMasks";
import { PoseHistory, clonePose, poseToClip, sampleClip, type PoseData } from "./poseRig";
import type { Rgb } from "./proxies";
import { DEFAULT_CLOAK, NO_CONDITIONS, anyCondition, materialEffects, type Conditions } from "./conditions";
import { sheenFrame } from "./killstreak";
import type { SourceMaterials } from "./sourceMaterials";

/** A mesh whose vertices follow the flex weights of the model it belongs to. */
interface FlexMesh {
  data: MeshData;
  owner: ModelData;
  position: THREE.BufferAttribute;
  normal: THREE.BufferAttribute;
}

/** A bonemerged model: its materials' paint and team skin, and optionally its own animation for the bones the class lacks. */
/** Flat translucent colours for the selection tint: red (would hide) and green (would come back), skinned like the meshes, drawn over everything. */
const tintMaterials = new Map<boolean, THREE.ShaderMaterial>();
function tintMaterial(show: boolean): THREE.ShaderMaterial {
  let material = tintMaterials.get(show);
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: show ? new THREE.Vector3(0.1, 0.9, 0.3) : new THREE.Vector3(1.0, 0.15, 0.2) } },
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
      fragmentShader: "uniform vec3 uColor; varying float vHideW; void main() { if (vHideW > 0.5) discard; gl_FragColor = vec4(uColor, 0.55); }",
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    material.userData.shared = true;
    tintMaterials.set(show, material);
  }
  return material;
}

/** A selection over the character's body in progress: a box, a lasso or a brush stroke (see {@link Actor.beginSelect}). */
/** A taunt prop's sequence setting one of its body groups (AE_CL_BODYGROUP_SET_VALUE "<body part> <value>"), seconds into it. */
export interface PropBodygroupEvent { time: number; part: string; value: number }

export interface ViewSelection {
  /** Tints what the shape would hide red, or with `show` what it would bring back green (null: nothing). */
  preview(shape: ScreenShape | null, show?: boolean): void;
  /** Hides (or brings back) the triangles the shape touches, at once. */
  apply(shape: ScreenShape, hide: boolean): void;
  /** Takes the tint away. */
  clear(): void;
}

export interface CosmeticSpec {
  data: ModelData;
  paint: Rgb | null;
  skin: number;
  clip?: ClipData | null;
  /** The clip is the item's own first sequence, which poses the bones the class lacks: held at its first frame (the engine's cycle 0), not run with the class's clock. */
  idle?: boolean;
  /** The clip is an animation the item plays over and over on a clock of its own (a pet's idle), whatever the class does. */
  loop?: boolean;
  /**
   * What the item's model plays while its wearer taunts (`playback_activity` `start_taunting`: the Infernal Orchestrina's drum), on the
   * character's clock; the rest of the time `clip` poses it.
   */
  tauntClip?: ClipData | null;
  /**
   * The item's building pose (`playback_activity` `start_building`: the Hotrod's mask down over the Engineer's face), held in place of
   * `clip` when `buildPose` is "down".
   */
  buildClip?: ClipData | null;
  /** "down": the item is held in its building pose (see buildClip). */
  buildPose?: "down";
  /** The item this model belongs to (what a click on it picks). */
  itemId?: number;
  /** A model without any of the class's bones held at this one (its root follows it): a ball in a pose's hand, on `weapon_bone_L`. */
  followBone?: string;
  /**
   * A model parented to an attachment of the class (its roots that no class bone matches go there, with the attachment's offset and their own
   * pose under it): the Intelligence on the back, at the `flag` attachment (CCaptureFlag::PickUp).
   */
  followAttachment?: { bone: number; local: THREE.Matrix4 };
  /** A weapon held in the other hand (a pose's toolbox): its `weapon_bone` follows the class's `weapon_bone_L`, its other weapon bones its own. */
  leftHand?: boolean;
  /** The weapon the character holds. */
  weapon?: boolean;
  /** A taunt's prop that rides the character in its weapon's place (put away by the taunt's AE_WPN_HIDE, as the weapon is). */
  tauntProp?: boolean;
  /** One material every mesh of the model is drawn with, in either team (an item's `material_override`: the Golden Wrench's gold). */
  material?: string;
  /** A Halloween spell paint: the paint follows its colour cycle (`paint` is where it starts). */
  spell?: { index: number; blu: boolean };
  /** The Spirit of Giving's gifts given: the size of its heart (see benefactorLevel). */
  gifts?: number;
}

/** What an entity needs from the viewer it lives in. */
export interface ActorContext {
  scene: THREE.Scene;
  mats: SourceMaterials;
  geometry: GeometryCache;
  /** Whether jiggle bone physics runs (off: jiggle bones sit on their animated goal). */
  jiggle: () => boolean;
}

const _jigFrame = new THREE.Matrix4();
const _jigGoal = new THREE.Matrix4();
const _lp = new THREE.Vector3();
const _lq = new THREE.Quaternion();
const _lq2 = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);

/** Local transform of bone `b` at fractional frame `f` of a baked clip (positions lerped, rotations slerped). */
function ownLocal(clip: ClipData, f: number, b: number, out: THREE.Matrix4): THREE.Matrix4 {
  const nb = clip.numBones;
  const last = clip.frames - 1;
  const i0 = Math.min(Math.max(Math.floor(f), 0), last);
  const i1 = Math.min(i0 + 1, last);
  const s = f - i0;
  const a = (i0 * nb + b) * 3;
  const c = (i1 * nb + b) * 3;
  _lp.set(
    clip.pos[a] + (clip.pos[c] - clip.pos[a]) * s,
    clip.pos[a + 1] + (clip.pos[c + 1] - clip.pos[a + 1]) * s,
    clip.pos[a + 2] + (clip.pos[c + 2] - clip.pos[a + 2]) * s,
  );
  const qa = (i0 * nb + b) * 4;
  const qc = (i1 * nb + b) * 4;
  _lq.set(clip.quat[qa], clip.quat[qa + 1], clip.quat[qa + 2], clip.quat[qa + 3]);
  if (s > 0 && i1 !== i0) {
    _lq2.set(clip.quat[qc], clip.quat[qc + 1], clip.quat[qc + 2], clip.quat[qc + 3]);
    _lq.slerp(_lq2, s);
  }
  if (clip.scale) _one.set(clip.scale[a] + (clip.scale[c] - clip.scale[a]) * s, clip.scale[a+1] + (clip.scale[c+1] - clip.scale[a+1]) * s, clip.scale[a+2] + (clip.scale[c+2] - clip.scale[a+2]) * s);
  else _one.set(1,1,1);
  return out.compose(_lp, _lq, _one);
}

/**
 * The skin family of the zombie look (the Voodoo-Cursed souls) for a team. Every class model ends its skin table with the zombie
 * families (RED, BLU) and the zombie invulnerable ones (RED, BLU): the Soldier has 8 families (zombie at 4 and 5), the Spy 26
 * (his disguise skins come before them: zombie at 22 and 23). A model without them has no zombie look.
 */
export function zombieFamily(familyCount: number, team: number): number | null {
  return familyCount >= 6 ? familyCount - 4 + team : null;
}

// Scratch objects for the per-frame eye update.
const _eyeLocal = new THREE.Matrix4();
const _eyeAtt = new THREE.Matrix4();
const _eyeTarget = new THREE.Vector3();
const _eyeOrigin = new THREE.Vector3();
const _eyeUp = new THREE.Vector3();
const _eyeFwd = new THREE.Vector3();
const _eyeLeft = new THREE.Vector3();
const _eyeToLocal = new THREE.Matrix4();
const _eyeBoneInv = new THREE.Matrix4();
const _lidEyeUp = new THREE.Vector3();

/**
 * `CStudioRender::R_StudioEyelidFACS`: each lid's angle is the raiser / neutral / lowerer weights times the arcsines of their heights over
 * the radius; the lid flex is set to the height, along the eyeball's up, of the point at that angle above where the eye looks (gaze up and
 * forward in the eye bone's space). Writes the two lid weights into `w`.
 */
export function eyelidFacs(w: Float32Array, data: EyeballData, headUp: THREE.Vector3, headForward: THREE.Vector3): void {
  const lids = data.lids;
  if (!lids) return;
  const r = data.radius;
  const angle = (desc: number[], target: number[]) =>
    desc.reduce((sum, d, i) => sum + (w[d] ?? 0) * Math.asin(Math.min(Math.max(target[i] / r, -1), 1)), 0);
  _lidEyeUp.set(...data.boneUp);
  const height = (a: number) => r * (Math.sin(a) * headUp.dot(_lidEyeUp) + Math.cos(a) * headForward.dot(_lidEyeUp));
  const upper = angle(lids.upperDesc, lids.upperTarget);
  const lower = angle(lids.lowerDesc, lids.lowerTarget);
  if (lids.upperLid >= 0 && lids.upperLid < w.length) w[lids.upperLid] = height(upper);
  if (lids.lowerLid >= 0 && lids.lowerLid < w.length) w[lids.lowerLid] = height(lower);
}
const _cosLocal = new THREE.Matrix4();
const _rootRot = new THREE.Matrix4();
const _tilt = new THREE.Euler();
const _placedRoot = new THREE.Matrix4();
const _rootMove = new THREE.Matrix4();

/**
 * One character in the scene: a class model with its bonemerged cosmetics and weapon, an optional animated taunt prop, its own
 * pose, flexes and team skin. Several of them can live in one viewer, side by side; they share textures, materials of the same
 * VMT and paint, and the vertex buffers of the same model.
 */
/** How many doves the taunt releases (MEDIC_RELEASE_DOVE_COUNT) and how long one lives (C_EntityFlyingBird's lifetime timer). */
const DOVE_COUNT = 10;
const DOVE_LIFETIME = 10;
const _dove = new THREE.Matrix4(), _doveTurn = new THREE.Matrix4(), _doveScale = new THREE.Vector3();

/** One dove's flight as SpawnClientsideFlyingBird picks it (from a seed of its own, so a scrubbed taunt shows the same flight each time). */
export interface DoveFlight { z: number; angle: number; angleRate: number; accelZ: number; speed: number; glide: number }
export function doveFlight(index: number): DoveFlight {
  // (mulberry32)
  let seed = 0x9e3779b9 ^ (index * 0x85ebca6b);
  const rand = (lo: number, hi: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return lo + (((r ^ (r >>> 14)) >>> 0) / 4294967296) * (hi - lo);
  };
  // from halfway between the player's middle (41 units up its 82) and its feet, a little higher or lower
  return { z: 20.5 + rand(-10, 20), angle: rand(-Math.PI, Math.PI), angleRate: rand(-1.5, 1.5), accelZ: rand(0.5, 2), speed: rand(200, 500), glide: rand(0.25, 1) };
}
/**
 * Where a dove is `t` seconds after it was let go (C_EntityFlyingBird::ClientThink, a tick at a time): it flies at its speed along its
 * heading, which turns at its rate and climbs as its upward part grows; it grows from a tenth of its size over the first half second.
 * Source units from the character's origin, its yaw and pitch (Source's: nose down positive) in radians.
 */
export function doveAt(f: DoveFlight, t: number): { x: number; y: number; z: number; yaw: number; pitch: number; scale: number } {
  const dt = 1 / 66;
  let x = 0, y = 0, z = f.z, angle = f.angle, up = 0;
  const dir = () => { const len = Math.hypot(1, up); return [Math.cos(angle) / len, Math.sin(angle) / len, up / len]; };
  let [dx, dy, dz] = dir();
  for (let s = 0; s + dt <= t; s += dt) {
    x += dx * f.speed * dt; y += dy * f.speed * dt; z += dz * f.speed * dt;
    angle += f.angleRate * dt;
    up += f.accelZ * dt;
    [dx, dy, dz] = dir();
  }
  return { x, y, z, yaw: Math.atan2(dy, dx), pitch: -Math.atan2(dz, Math.hypot(dx, dy)), scale: Math.min(1, 0.1 + 0.9 * (t / 0.5)) };
}

export class Actor {
  readonly playback = new Playback();
  /** Placement of the character in the scene (viewer space). */
  readonly offset = new THREE.Vector3();
  /** Rotation about the vertical axis, in radians. */
  yaw = 0;
  /** The turn about the sideways axis and about the facing axis (radians), applied after the yaw: a rotation gizmo can tip a character over. Zero for an upright one. */
  pitch = 0;
  roll = 0;
  readonly scale = new THREE.Vector3(1, 1, 1);

  setScale(scale: THREE.Vector3) {
    this.scale.copy(scale).clampScalar(.01, 100);
    this.posedTime = NaN;
    this.poseBones();
    this.changed = true;
  }
  /** Set whenever something that shows in the picture changed; the viewer clears it (it decides when the shadow is redrawn). */
  changed = true;

  private modelGroup: THREE.Group | null = null;
  private classGroup: THREE.Group | null = null;
  private cosmeticGroup: THREE.Group | null = null;
  /** Where editor drawings that belong to the character's own space go (the compiler's jiggle bone helper); not part of any picture. */
  private helperGroup: THREE.Group | null = null;
  private classData: ModelData | null = null;
  private materials = new Map<string, MaterialData | null>();
  private bodygroups: Record<string, number> = {};
  /** The class model at a LOD other than 0 (see setClassLod). */
  private lodClass: ModelData | null = null;
  /** Player conditions that change the look (Jarate, Ubercharge, crit glow, fire); see conditions.ts. */
  conditions: Conditions = { ...NO_CONDITIONS };
  /** How far the Cloak effect has him gone (0..1), while it is on. */
  cloakAmount = DEFAULT_CLOAK;
  setCloakAmount(amount: number) {
    const next = Math.max(0, Math.min(1, amount));
    if (next === this.cloakAmount) return;
    this.cloakAmount = next;
    if (this.conditions.cloak) this.applyConditions();
  }
  /** His health, 0..1 of his most: what the Health material proxy reads (on his body, and on what he wears and holds). */
  healthFraction = 1;
  setHealthFraction(fraction: number) {
    const next = Math.round(Math.max(0, Math.min(1, fraction)) * 100) / 100;
    if (next === this.healthFraction) return;
    this.healthFraction = next;
    this.applyConditions();
  }
  /** The invulnerability material of each team (RED, BLU), which replaces every material while the character is uber. */
  private uberData: [MaterialData | null, MaterialData | null] = [null, null];
  /** Team skin family: 0 RED, 1 BLU. Models without that family fall back to family 0. */
  private skin = 0;
  private cosmeticList: CosmeticSpec[] = [];
  private flexGlobals: FlexGlobals = new Map();
  private flexClass: FlexMesh[] = [];
  private flexCosmetic: FlexMesh[] = [];
  private cosmetics: { rig: Rig; bones: THREE.Bone[]; bindLocal: THREE.Matrix4[]; map: number[]; jiggles: (JiggleBone | null)[]; own: Playback | null; idle: boolean; loop: boolean; clock: number; taunt: Playback | null; build: Playback | null; attach?: { local: THREE.Matrix4; roots: Set<number> } }[] = [];
  /** The character plays a taunt: worn items with a taunt animation of their own play it (see CosmeticSpec.tauntClip). */
  private taunting = false;
  /** A manual aim (a turn about the bone's own axes, clamped to the bone's limits) on an overridden jiggle bone, keyed by lowercase name. */
  private boneAims = new Map<string, BoneTurn>();
  /** Jiggle bones whose rotation is overridden by hand (posed, held, not simulated), keyed by lowercase name; the jiggle inspector sets this. */
  private boneOverride = new Set<string>();
  private weaponBarrelAngle: number | null = null;
  /** A taunt prop with its own skeleton and animation (not bonemerged); it follows the class animation's clock. */
  private prop: { rig: Rig; bones: THREE.Bone[]; group: THREE.Group; playback: Playback; parts: { name: string; subs: THREE.Group[] }[]; bodygroupEvents: PropBodygroupEvent[] } | null = null;
  /** Runs the prop's own sequence's sounds and particles on its clock (see tab.ts refreshPropFx), each time it is posed. */
  propFxDriver: ((playback: Playback) => void) | null = null;
  /** Eye materials with their bind-pose constants; updated every frame from the posed bones. */
  private eyes: { material: THREE.ShaderMaterial; data: EyeballData; headUp?: THREE.Vector3; headForward?: THREE.Vector3 }[] = [];
  /** The lid weights last put on the face (FACS eyelids follow the gaze, so a turn of the head or the eyes re-flexes the face). */
  private lidWeights: number[] = [];
  /** The class model's rule weights for the controllers now (what the lids are worked out from). */
  private lidRules: { globals: FlexGlobals; model: ModelData; w: Float32Array } | null = null;
  private rig: Rig | null = null;
  private bones: THREE.Bone[] = [];
  private skeleton: THREE.Skeleton | null = null;
  private bindBounds = new THREE.Box3();
  /** The class's own meshes are hidden, leaving the cosmetics and the held weapon (their bones still follow the class's pose). */
  private inspectOnlyOn = false;
  /** Whether the gradient fog covers this character (off: it stays clear of it, in front of the fog). */
  fogged = true;
  /** The eyes look at the camera (as in the game's model panels: the loadout, the item preview), not ahead. */
  private eyesFollowCamera = false;
  get followsCamera() { return this.eyesFollowCamera; }
  /** Where the camera is (viewer space), for eyes that follow it. */
  private eyeCamera = new THREE.Vector3(NaN, NaN, NaN);
  /** Makes the eyes follow the camera (from the next time they are told where it is) or look ahead again. */
  setEyesFollowCamera(on: boolean) {
    if (this.eyesFollowCamera === on) return;
    this.eyesFollowCamera = on;
    this.eyeCamera.set(NaN, NaN, NaN);
    this.updateEyes();
    this.changed = true;
  }
  /** Tells the eyes where the camera is; they turn to it when they follow it. */
  setEyeCamera(position: THREE.Vector3) {
    if (!this.eyesFollowCamera || position.equals(this.eyeCamera)) return;
    this.eyeCamera.copy(position);
    this.updateEyes();
  }
  /** The parts of the character that are shown (see bodyRegions.ts); the class meshes are not drawn at all when none is. */
  private shownRegions = new Set<string>(["*"]);
  private maskClass: BodyClass | null = null;
  private legacyRegions = false;
  /** Triangles hidden by hand, per class mesh (key: body part / model / mesh; one byte per triangle); text while still packed as loaded from a scene. */
  private handMask = new Map<string, Uint8Array | string>();
  /** Triangles of the worn items hidden by hand, the same way (key: item / body part / mesh); kept while the items are rebuilt. */
  private itemMask = new Map<string, Uint8Array | string>();
  private readonly gravitySource = new THREE.Vector3(0, 0, -1);
  private readonly gravityBind = new THREE.Vector3(0, -1, 0);
  /** The clip and time the bones were last posed for: a paused entity is not re-posed every frame. */
  private posedClip: ClipData | null = null;
  private posedTime = NaN;
  /** The editable one-frame pose while posing (the clip the character plays then); null otherwise. */
  private poseClip: ClipData | null = null;
  /** The pose posing started from (what "reset" goes back to). */
  private poseBase: PoseData | null = null;
  /** The one-frame clip a controller rewrites every frame in play mode; null otherwise. */
  private liveClip: ClipData | null = null;
  /** The pose left on the character when pose mode ended. */
  private heldClip: ClipData | null = null;
  private readonly poseHistory = new PoseHistory();

  constructor(
    readonly id: number,
    private readonly ctx: ActorContext,
  ) {}

  get hasModel(): boolean {
    return this.classData !== null;
  }

  /** The eyes' materials (focus target of the "Focus face" button). */
  get eyeMaterials(): THREE.ShaderMaterial[] {
    return this.eyes.map((e) => e.material);
  }

  /** Height of the bind pose, in viewer space (what the fog measures its heights in). */
  get bindHeight(): number {
    return this.bindBounds.isEmpty() ? 0 : (this.bindBounds.max.y - this.bindBounds.min.y) * this.scale.y;
  }

  /**
   * The bind pose of the models of the player (and their cosmetics) is stored in the viewer's own Y-up frame; that of a prop is in Source's, Z up, like
   * what an animation gives. A prop is turned into the viewer's frame whatever it is doing (see props/propList.ts).
   */
  sourceBind = false;

  /** The path of the model that was last shown (what a prop's collision is looked up by). */
  modelPath = "";

  /** The bounds of the shown model in its own frame, scaled: the box a prop's physics body has. */
  get modelBox(): THREE.Box3 {
    const box = this.bindBounds.clone();
    if (box.isEmpty()) return box;
    box.min.multiply(this.scale);
    box.max.multiply(this.scale);
    // a negative scale swaps the corners
    return new THREE.Box3(box.min.clone().min(box.max), box.min.clone().max(box.max));
  }

  /** Lowest point of the bind pose, in viewer space (the floor for the ground shadow). A prop does not set the floor: it stands on it. */
  get floorY(): number {
    if (this.sourceBind) return Infinity;
    return this.bindBounds.isEmpty() ? 0 : this.bindBounds.min.y * this.scale.y;
  }

  /** Lowest point of the model in its own frame (what puts a prop on the floor), 0 before there is a model. */
  get bindMinY(): number {
    return this.bindBounds.isEmpty() ? 0 : this.bindBounds.min.y * this.scale.y;
  }

  /** Places the character: position in viewer space and rotation about the vertical axis. */
  setPlacement(x: number, y: number, z: number, yaw: number) {
    this.offset.set(x, y, z);
    this.yaw = yaw;
    this.posedTime = NaN; // the root matrix changes
    this.poseBones();
    this.changed = true;
  }

  /** Tips the character: pitch about its sideways axis, roll about its facing axis (the rotation is yaw, then pitch, then roll: three's "YXZ"). */
  setTilt(pitch: number, roll: number) {
    this.pitch = pitch;
    this.roll = roll;
    this.posedTime = NaN; // the root matrix changes
    this.poseBones();
    this.changed = true;
  }

  /** The root matrix: the placement, and for animated poses (Source space, z up) the conversion to viewer space. */
  /** A placement in the view that replaces the character's own (a viewmodel, carried by the camera); null: its own. */
  rootOverride: THREE.Matrix4 | null = null;

  private rootMatrix(out: THREE.Matrix4, animated: boolean): THREE.Matrix4 {
    if (this.rootOverride) {
      out.copy(this.rootOverride);
      if (animated) out.multiply(SOURCE_TO_VIEWER);
      return out;
    }
    if (animated) out.copy(SOURCE_TO_VIEWER);
    else out.identity();
    out.premultiply(_rootRot.makeScale(this.scale.x, this.scale.y, this.scale.z));
    if (this.yaw !== 0 || this.pitch !== 0 || this.roll !== 0) out.premultiply(_rootRot.makeRotationFromEuler(_tilt.set(this.pitch, this.yaw, this.roll, "YXZ")));
    out.premultiply(_rootMove.makeTranslation(this.offset.x, this.offset.y, this.offset.z));
    return out;
  }

  /**
   * Shows the default bodygroup (model 0 of every body part). `materials` maps
   * material path to its loaded data; missing/failed ones render flat gray.
   */
  setModel(data: ModelData, materials: Map<string, MaterialData | null>) {
    const allShown = !this.partsHidden;
    const previousClass = this.maskClass;
    this.modelPath = data.path;
    this.clear();
    // Skeleton: bone matrices are written every frame from the rig (Source space); the inverse bind
    // matrices are the MDL poseToBone matrices, so skinning is exactly boneToWorld * poseToBone.
    this.classData = data;
    this.lodClass = null; // a LOD belongs to the model it was read from; the viewer asks for it again
    this.materials = materials;
    // Materials are a viewer-wide cache containing every class loaded so far.
    this.maskClass = bodyClass(data.path);
    if (this.maskClass) {
      if (allShown || (previousClass && previousClass !== this.maskClass)) this.shownRegions = new Set(bodyGroups(this.maskClass).map(g => g.id));
      else if (this.legacyRegions) this.shownRegions = new Set(legacyBodyGroups(this.maskClass, this.shownRegions));
      else this.shownRegions = new Set([...this.shownRegions].filter(id => this.bodyGroups.some(g => g.id === id)));
      this.legacyRegions = false;
    }
    this.bodygroups = {};
    this.cosmetics = [];
    this.cosmeticList = [];
    this.flexCosmetic = [];
    this.rig = new Rig(data.bones);
    // A clip belongs to one skeleton; drop the previous model's until the new one is baked.
    this.playback.clip = null;
    this.playback.time = 0;
    this.bones = data.bones.map((info) => {
      const b = new THREE.Bone();
      b.name = info.name; // (what a picture of the parts of the character tells the bones apart by)
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      return b;
    });
    this.skeleton = new THREE.Skeleton(this.bones, this.rig.poseToBone);

    this.modelGroup = new THREE.Group();
    this.modelGroup.matrixAutoUpdate = false;
    this.classGroup = new THREE.Group();
    this.cosmeticGroup = new THREE.Group();
    this.helperGroup = new THREE.Group();
    this.modelGroup.add(this.classGroup, this.cosmeticGroup, this.helperGroup);
    this.ctx.scene.add(this.modelGroup);
    this.syncHidden();
    this.bindBounds.makeEmpty();
    this.buildClassMeshes();
    this.posedTime = NaN;
    this.poseBones();
    this.changed = true;
  }

  get inspectOnly(): boolean {
    return this.inspectOnlyOn;
  }

  /** Marks a character that is an item shown alone (the camera frames the item, the reference pose is kept); which parts of the character show is separate. */
  setInspectOnly(on: boolean) {
    this.inspectOnlyOn = on;
  }

  /** The parts of the character that are shown. */
  get visibleRegions(): ReadonlySet<string> {
    return this.shownRegions;
  }

  /** Whether some part of the character is hidden. */
  get partsHidden(): boolean {
    return !this.shownRegions.has("*") && (!this.maskClass || this.bodyGroups.some(g => !this.shownRegions.has(g.id)));
  }

  get bodyGroups() { return this.maskClass ? bodyGroups(this.maskClass) : []; }

  setVisibleRegions(parts: Iterable<string>, legacy = false) {
    // Older authored selections may still contain the retired standalone eyes group.
    this.shownRegions = new Set([...parts].filter(id => id !== "eyes"));
    this.legacyRegions = legacy;
    if (legacy && this.maskClass) {
      this.shownRegions = new Set(legacyBodyGroups(this.maskClass, this.shownRegions));
      this.legacyRegions = false;
    }
    this.buildClassMeshes();
  }

  /** The by-hand masks a mesh's triangles are in: a worn item's, or the character's own. */
  private masksOf(mesh: THREE.Object3D) {
    return mesh.userData.cosmeticSlot ? this.itemMask : this.handMask;
  }

  /**
   * The by-hand mask of a mesh (unpacked on first use), or null when it has none (`create` makes an empty one). A mask made for another
   * number of triangles (the item was rebuilt with other geometry) no longer means anything and is dropped.
   */
  private maskFor(key: string, count: number, create: boolean, masks = this.handMask): Uint8Array | null {
    let mask = masks.get(key);
    if (typeof mask === "string") {
      mask = unpackMask(mask, count);
      masks.set(key, mask);
    }
    if (mask && mask.length !== count) {
      masks.delete(key);
      mask = undefined;
    }
    if (!mask && create) {
      mask = new Uint8Array(count);
      masks.set(key, mask);
    }
    return mask ?? null;
  }

  /** Manual hiding still operates on triangles; authored groups are masked in the material's UV space. */
  private maskMesh(mesh: THREE.SkinnedMesh) {
    this.refreshHand(mesh);
  }

  /**
   * Leaves out the triangles hidden by hand, so what is hidden follows the model's own triangles exactly. The mesh draws through an index
   * of its own, rewritten in place (with a shorter draw range) when the mask changes.
   */
  private refreshHand(mesh: THREE.SkinnedMesh) {
    const m = mesh.userData.meshData as MeshData | undefined;
    const key = mesh.userData.maskKey as string | undefined;
    if (!m || !key) return;
    const src = m.indices;
    const mask = this.maskFor(key, src.length / 3, false, this.masksOf(mesh));
    let index = mesh.userData.handIndex as THREE.BufferAttribute | undefined;
    if (!index) {
      if (!mask || !mask.some((x) => x)) return;
      index = new THREE.BufferAttribute(Uint32Array.from(src), 1);
      this.ownGeometry(mesh).setIndex(index);
      mesh.userData.handIndex = index;
    }
    const out = index.array as Uint32Array;
    let n = 0;
    for (let t = 0; t < src.length / 3; t++) {
      if (mask && mask[t]) continue;
      out[n++] = src[t * 3];
      out[n++] = src[t * 3 + 1];
      out[n++] = src[t * 3 + 2];
    }
    this.ownGeometry(mesh).setDrawRange(0, n);
    index.needsUpdate = true;
    this.changed = true;
  }

  /** The mesh's geometry, made its own first when it is shared with other characters (so that it can carry attributes of its own). */
  private ownGeometry(mesh: THREE.SkinnedMesh): THREE.BufferGeometry {
    if (mesh.userData.sharedMesh && !mesh.userData.ownGeometry) {
      const own = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) own.setAttribute(name, attribute);
      own.setIndex(mesh.geometry.index);
      mesh.geometry = own;
      mesh.userData.ownGeometry = true;
    }
    return mesh.geometry;
  }

  /** Whether any triangle is hidden by hand. */
  get hasHandMask(): boolean {
    return [...this.handMask.values()].some((v) => typeof v === "string" || v.some((x) => x));
  }

  /** The hand-hidden triangles as text per mesh, for a scene file (undefined when there are none). */
  get handMaskState(): Record<string, string> | undefined {
    const out: Record<string, string> = {};
    for (const [key, v] of this.handMask) {
      if (typeof v === "string") out[key] = v;
      else if (v.some((x) => x)) out[key] = packMask(v);
    }
    return Object.keys(out).length ? out : undefined;
  }

  setHandMaskState(state: Record<string, string> | undefined) {
    this.handMask = new Map(Object.entries(state ?? {}));
    this.buildClassMeshes();
  }

  /** The worn items' triangles hidden by hand as text per mesh (keyed by the item: the same item keeps them), or undefined when none are. */
  get itemMaskState(): Record<string, string> | undefined {
    const out: Record<string, string> = {};
    for (const [key, v] of this.itemMask) {
      if (typeof v === "string") out[key] = v;
      else if (v.some((x) => x)) out[key] = packMask(v);
    }
    return Object.keys(out).length ? out : undefined;
  }

  /** The worn items' triangles hidden by hand are these (the items worn now show it at once, the ones put on later as they are built). */
  setItemMaskState(state: Record<string, string> | undefined) {
    this.itemMask = new Map(Object.entries(state ?? {}));
    this.cosmeticGroup?.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh && o.userData.maskKey) this.refreshHand(o);
    });
  }

  /** Whether any triangle of the worn items is hidden by hand. */
  get hasItemMask(): boolean {
    return [...this.itemMask.values()].some((v) => typeof v === "string" || v.some((x) => x));
  }

  /** Brings back every triangle of the worn items hidden by hand. */
  clearItemMask() {
    this.itemMask.clear();
    this.cosmeticGroup?.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh && o.userData.handIndex) this.refreshHand(o);
    });
  }

  /**
   * Starts a selection over the view: where every vertex of the class meshes is on screen right now (`toScreen` gives the client
   * pixels of a vertex in viewer space, false when it is out of view), kept for the whole stroke so that what the tint shows is exactly
   * what is hidden afterwards. A shape picks the triangles it touches that face the camera (all of them for a two-sided material); the
   * tint is drawn over everything, cosmetics included, red for the triangles that would be hidden and green for the ones that would return.
   */
  beginSelect(toScreen: (p: THREE.Vector3, out: { x: number; y: number }) => boolean, target: "body" | "items" | "all" = "body"): ViewSelection | null {
    if (!this.classData || !this.classGroup || !this.skeleton) return null;
    // ("all": the body and the worn items together, as the view's Hide triangles does; each mesh keeps its own mask, the body's or the items')
    const groups = (target === "all" ? [this.classGroup, this.cosmeticGroup] : [target === "items" ? this.cosmeticGroup : this.classGroup]).filter((g): g is THREE.Group => !!g);
    if (!groups.length) return null;
    this.modelGroup?.updateMatrixWorld(true);
    this.skeleton.update();
    const p = new THREE.Vector3();
    const at = { x: 0, y: 0 };
    interface Part {
      mesh: THREE.SkinnedMesh;
      m: MeshData;
      key: string;
      tris: number;
      xy: Float32Array;
      /** 1 for a triangle that faces the camera (or whose material is drawn on both sides). */
      front: Uint8Array;
      picked: Uint8Array;
      preview: { mesh: THREE.SkinnedMesh; index: THREE.BufferAttribute; sign: number } | null;
    }
    const parts: Part[] = [];
    const meshes: THREE.SkinnedMesh[] = [];
    for (const group of groups) {
      group.traverse((o) => {
        // (the body's meshes even when a part is off: their masks are kept; a worn item only when it is shown)
        if (o instanceof THREE.SkinnedMesh && !o.userData.preview && (group === this.classGroup || o.visible)) meshes.push(o);
      });
    }
    for (const o of meshes) {
      const m = o.userData.meshData as MeshData | undefined;
      const key = o.userData.maskKey as string | undefined;
      if (!m || !key) continue;
      const n = m.positions.length / 3;
      const xy = new Float32Array(n * 2).fill(NaN);
      for (let i = 0; i < n; i++) {
        o.getVertexPosition(i, p).applyMatrix4(o.matrixWorld);
        if (toScreen(p, at)) {
          xy[i * 2] = at.x;
          xy[i * 2 + 1] = at.y;
        }
      }
      // which triangles the graphics card would draw: counter-clockwise on screen (clockwise for a mirrored model), per the material's side
      const side = (o.material as THREE.Material).side;
      const mirrored = o.matrixWorld.determinant() < 0;
      const tris = m.indices.length / 3;
      const front = new Uint8Array(tris);
      for (let t = 0; t < tris; t++) {
        const i = m.indices[t * 3], j = m.indices[t * 3 + 1], k = m.indices[t * 3 + 2];
        const area = (xy[j * 2] - xy[i * 2]) * (xy[k * 2 + 1] - xy[i * 2 + 1]) - (xy[j * 2 + 1] - xy[i * 2 + 1]) * (xy[k * 2] - xy[i * 2]);
        if (side === THREE.DoubleSide) front[t] = 1;
        else {
          const ccwOnScreen = area < 0; // client pixels run downwards
          front[t] = (side === THREE.BackSide ? !ccwOnScreen : ccwOnScreen) !== mirrored ? 1 : 0;
        }
      }
      parts.push({ mesh: o, m, key, tris, xy, front, picked: new Uint8Array(tris), preview: null });
    }
    /** Marks the triangles of every mesh that the shape touches. */
    const pick = (shape: ScreenShape) => {
      for (const part of parts) {
        const idx = part.m.indices, xy = part.xy;
        for (let t = 0; t < part.tris; t++) {
          const i = idx[t * 3] * 2, j = idx[t * 3 + 1] * 2, k = idx[t * 3 + 2] * 2;
          part.picked[t] = part.front[t] && xy[i] === xy[i] && xy[j] === xy[j] && xy[k] === xy[k] && shape.hits(xy[i], xy[i + 1], xy[j], xy[j + 1], xy[k], xy[k + 1]) ? 1 : 0;
        }
      }
    };
    const previewOf = (part: Part) => {
      if (part.preview) return part.preview;
      const geometry = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(part.mesh.geometry.attributes)) geometry.setAttribute(name, attribute);
      const index = new THREE.BufferAttribute(new Uint32Array(part.m.indices.length), 1);
      geometry.setIndex(index);
      const mesh = new THREE.SkinnedMesh(geometry, tintMaterial(false));
      mesh.userData.preview = true;
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(part.mesh.skeleton, part.mesh.bindMatrix);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = 100;
      (part.mesh.parent ?? groups[0]).add(mesh);
      part.preview = { mesh, index, sign: 1 };
      return part.preview;
    };
    const removePreviews = () => {
      for (const part of parts) {
        if (!part.preview) continue;
        part.preview.mesh.removeFromParent();
        part.preview.mesh.geometry.dispose();
        part.preview = null;
      }
      this.changed = true;
    };
    const setPreview = (shape: ScreenShape | null, show = false) => {
      if (!shape) {
        removePreviews();
        return;
      }
      pick(shape);
      for (const part of parts) {
        const mask = this.maskFor(part.key, part.tris, false, this.masksOf(part.mesh));
        const pv = previewOf(part);
        const out = pv.index.array as Uint32Array;
        const src = part.m.indices;
        let n = 0;
        for (let t = 0; t < part.tris; t++) {
          // red: picked and visible; green: picked and hidden by hand (drawn although it is hidden)
          if (!part.picked[t] || (mask && mask[t] === 1) !== show) continue;
          out[n++] = src[t * 3];
          out[n++] = src[t * 3 + 1];
          out[n++] = src[t * 3 + 2];
        }
        pv.mesh.geometry.setDrawRange(0, n);
        pv.index.needsUpdate = true;
        if ((pv.sign > 0) === show) {
          pv.mesh.material = tintMaterial(show);
          pv.sign = show ? -1 : 1;
        }
      }
      this.changed = true;
    };
    return {
      preview: setPreview,
      clear: removePreviews,
      apply: (shape, hide) => {
        pick(shape);
        const value = hide ? 1 : 0;
        for (const part of parts) {
          const mask = this.maskFor(part.key, part.tris, true, this.masksOf(part.mesh))!;
          let changed = false;
          for (let t = 0; t < part.tris; t++) {
            if (part.picked[t] && mask[t] !== value) {
              mask[t] = value;
              changed = true;
            }
          }
          if (changed) this.refreshHand(part.mesh);
        }
      },
    };
  }

  /** Removes the entity's objects from the scene and frees what only it used. */
  clear() {
    this.removeDoves();
    if (this.modelGroup) {
      this.ctx.scene.remove(this.modelGroup);
      this.disposeObject(this.modelGroup);
      this.modelGroup = this.classGroup = this.cosmeticGroup = this.helperGroup = null;
    }
    if (this.prop) {
      this.ctx.scene.remove(this.prop.group);
      this.disposeObject(this.prop.group);
      this.prop = null;
    }
    this.classData = null;
    this.rig = null;
    this.eyes = [];
    this.flexClass = [];
    this.flexCosmetic = [];
    this.cosmetics = [];
    this.changed = true;
  }

  dispose() {
    this.clear();
  }

  private disposeObject(root: THREE.Object3D) {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const shared = o.userData.sharedMesh as MeshData | undefined;
      if (shared) this.ctx.geometry.release(shared);
      if (!shared || o.userData.ownGeometry) o.geometry.dispose();
      const mat = o.material as THREE.Material;
      if (!mat.userData.shared && !mat.userData.keep) {
        mat.dispose(); // textures stay cached
        mat.userData.disposed = true;
      }
    });
  }

  /** A skinned mesh for one MDL mesh, skinned by `skeleton` in Source space (the group matrix converts to the viewer). */
  private makeSkinnedMesh(m: MeshData, material: THREE.ShaderMaterial, skeleton: THREE.Skeleton, owner: ModelData, flexList: FlexMesh[]): THREE.SkinnedMesh {
    let geo: THREE.BufferGeometry;
    const flexed = m.flexes.length > 0;
    if (flexed) {
      // Flexed meshes get their own writable copies; the payload arrays stay the bind pose.
      const built = buildGeometry(m, true);
      geo = built.geo;
      flexList.push({ data: m, owner, position: built.position, normal: built.normal });
    } else {
      geo = this.ctx.geometry.acquire(m);
    }
    const mesh = new THREE.SkinnedMesh(geo, material);
    if (!flexed) mesh.userData.sharedMesh = m;
    // Detached: skinning stays in bone-world (Source) space and the group matrix converts it to the
    // viewer; the default "attached" mode would cancel the group transform.
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; // the bind-pose bounds do not follow the animation
    mesh.matrixAutoUpdate = false; // always the identity: the group carries the transform
    return mesh;
  }

  /** Model index to show for a body part: the loadout's bodygroup override, else the default (0). */
  private bodygroupIndex(name: string, count: number): number {
    const v = this.bodygroups[name.toLowerCase()];
    return v !== undefined && v >= 0 && v < count ? v : 0;
  }

  /** The material path of a mesh in the current team skin (families a model lacks fall back to RED). */
  private skinMaterial(m: MeshData): string {
    const family = this.zombie ? zombieFamily(m.materials.length, this.skin) ?? this.skin : this.skin + (this.maskFamily ?? 0);
    return m.materials[family] ?? m.materials[this.skin] ?? m.material;
  }

  /**
   * Shows the class at one of its LODs: `lod` is the same model read at that LOD (its own meshes, the bones collapsed onto their
   * parents and the facial flexes dropped as the QC's `$lod` blocks say), or null for the full model. Bones, flex rules and the
   * rest stay those of the model itself.
   */
  setClassLod(lod: ModelData | null) {
    this.lodClass = lod;
    this.buildClassMeshes();
  }

  /** (Re)builds the class meshes for the current bodygroup selection. */
  private buildClassMeshes() {
    const data = this.classData;
    if (!data || !this.classGroup || !this.skeleton) return;
    const source = this.lodClass && this.lodClass.bodyParts.length === data.bodyParts.length ? this.lodClass : data;
    // (the eyes' materials are the actor's own (each eyeball's constants): kept for the rebuilt eyes, not made anew. Disposing them let
    // their shader program go, and the new ones, compiled in parallel, were not drawn until it was ready: the eyes blinked out for a
    // moment each time a cosmetic changed a body group)
    const oldEyes = new Map<string, THREE.ShaderMaterial>();
    for (const e of this.eyes) { oldEyes.set(`${e.data.bone}|${e.data.material}`, e.material); e.material.userData.keep = true; }
    for (const child of [...this.classGroup.children]) {
      this.classGroup.remove(child);
      this.disposeObject(child);
    }
    this.eyes = [];
    this.flexClass = [];
    const p = new THREE.Vector3();
    for (const bp of source.bodyParts) {
      const modelIndex = this.bodygroupIndex(bp.name, bp.models.length);
      const sub = bp.models[modelIndex];
      if (!sub) continue;
      for (const [meshIndex, m] of sub.meshes.entries()) {
        if (m.indices.length === 0) continue;
        for (let i = 0; i < m.positions.length; i += 3) {
          p.set(m.positions[i], m.positions[i + 1], m.positions[i + 2]);
          if (this.sourceBind) p.applyMatrix4(SOURCE_TO_VIEWER);
          this.bindBounds.expandByPoint(p);
        }
        const eye = sub.eyeballs.find((e) => e.material === m.material);
        const path = this.skinMaterial(m);
        // (kept while it is made from the same material and paint)
        const eyeKey = eye ? `${eye.bone}|${eye.material}` : "";
        const kept = eye ? oldEyes.get(eyeKey) : undefined;
        const eyeData = this.materials.get(path) ?? null;
        const same = !!kept && kept.userData.eyeData === eyeData && kept.userData.eyePaint === String(this.bodyPaint);
        if (same) oldEyes.delete(eyeKey);
        let material = same ? kept! : this.ctx.mats.material(eyeData, eye, this.bodyPaint);
        if (eye) { material.userData.eyeData = eyeData; material.userData.eyePaint = String(this.bodyPaint); delete material.userData.keep; }
        if (this.maskClass && usesBodyAtlas(path)) {
          const bits = hiddenBodyBits(this.maskClass, this.shownRegions);
          if (bits) {
            const base = material;
            material = base.clone();
            // Keep lighting and animated material proxies shared, but visibility belongs to this actor.
            material.uniforms = { ...base.uniforms, tBodyMask: { value: bodyMaskTexture(this.maskClass) }, uBodyHideBits: { value: bits } };
            material.userData.shared = false;
          }
        }
        if (eye && material.fragmentShader === eyeFragmentShader) this.eyes.push({ material, data: eye });
        const mesh = this.makeSkinnedMesh(m, material, this.skeleton, data, this.flexClass);
        // what the condition materials are made from (a body mask or an eyeball has a material of its own, which they leave alone)
        if (!eye && material.userData.shared) mesh.userData.source = { data: this.materials.get(path) ?? null, paint: this.bodyPaint };
        // (a zombie's skin under an ÜberCharge: the zombie invulnerable family, two past the zombie one, e.g. soldier_red_zombie_invun:
        // its own zombie texture, holes and all, with the invulnerability's sheen; C_TFPlayer::GetSkin's + 2, no override material)
        const zf = this.zombie ? zombieFamily(m.materials.length, this.skin) : null;
        const zu = zf !== null ? m.materials[zf + 2] : undefined;
        mesh.userData.zombieUber = zu ? this.materials.get(zu) ?? null : null;
        if (material.uniforms.uBodyHideBits?.value) mesh.userData.bodyMask = { texture: material.uniforms.tBodyMask.value, bits: material.uniforms.uBodyHideBits.value };
        const group = materialBodyGroup(path);
        // (only a class model has these groups: on any other one, an MvM robot's or a prop's, a material named like the head's is no group,
        // and its shown parts are all of it, "*")
        if (group && this.maskClass) mesh.visible = this.shownRegions.has("*") || this.shownRegions.has(group);
        mesh.userData.meshData = m;
        mesh.userData.maskKey = `${bp.name}/${modelIndex}/${meshIndex}`;
        // (what the grey is made from: the body's own material data; an eye is plain grey)
        mesh.userData.grayData = { data: eye ? null : this.materials.get(path) ?? null };
        if (eye) mesh.userData.eye = true;
        this.maskMesh(mesh);
        this.classGroup.add(mesh);
      }
    }
    // (the old eyes' materials no new eye took)
    for (const m of oldEyes.values()) { delete m.userData.keep; m.dispose(); m.userData.disposed = true; }
    // (and not seen from its own eyes: a class changed while the view is in them keeps the body out of the way)
    this.classGroup.visible = this.shownRegions.size > 0 && !this.firstPersonHidden;
    this.updateFlexes();
    this.updateEyes();
    if (anyCondition(this.conditions)) this.applyConditions();
    if (this.gray) this.applyGray();
    this.changed = true;
  }

  /** Switches the conditions that change the character's look: the Jarate yellow, the crit glow, and the Ubercharge material over everything. */
  setConditions(next: Readonly<Conditions>) {
    if (Object.keys(next).every((k) => next[k as keyof Conditions] === this.conditions[k as keyof Conditions])) return;
    this.conditions = { ...next };
    this.applyConditions();
  }

  /** Whether the Ubercharge material of the current team is still to be loaded (see {@link setUberMaterials}). */
  get needsUberMaterial(): boolean {
    return this.conditions.uber && !this.uberData[this.skin === 1 ? 1 : 0];
  }

  /** The character's own body (and eyes) in plain grey (RGB 115), on top of the team: icons in the grey clay style. What it wears and holds keeps its look. */
  gray = false;
  /** The grey's colour (sRGB, 0..255) and whether the grey keeps the normal maps' bumps. */
  grayColor: [number, number, number] = [115, 115, 115];
  grayBump = false;
  setGray(on: boolean) {
    if (this.gray === on) return;
    this.gray = on;
    this.applyGray();
  }
  /** The grey's colour and normal mapping (the GRAY switch's options): its materials are made again with them. */
  setGrayLook(color: [number, number, number], bump: boolean) {
    if (color.every((c, i) => c === this.grayColor[i]) && bump === this.grayBump) return;
    this.grayColor = [...color];
    this.grayBump = bump;
    this.classGroup?.traverse((o) => { if (o instanceof THREE.SkinnedMesh) delete o.userData.grayMaterial; });
    if (this.gray) this.applyGray();
  }

  /** Gives the class's meshes the grey materials, or their own back. */
  private applyGray() {
    this.classGroup?.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      const ud = o.userData;
      if (this.gray) {
        if (!ud.ownMaterial) ud.ownMaterial = o.material;
        if (!ud.grayMaterial) {
          const grey = this.ctx.mats.material((ud.grayData?.data as MaterialData | null | undefined) ?? null, undefined, null,
            { gray: true, ...(this.grayColor.some((c) => c !== 115) ? { grayColor: this.grayColor } : {}), ...(this.grayBump ? { grayBump: true } : {}) });
          const mask = ud.bodyMask as { texture: THREE.Texture; bits: number } | undefined;
          if (mask) {
            // a part of the body hidden by a mask: the grey material hides it too (a material of its own, with the shared uniforms)
            const own = grey.clone();
            own.uniforms = { ...grey.uniforms, tBodyMask: { value: mask.texture }, uBodyHideBits: { value: mask.bits } };
            own.userData.shared = false;
            ud.grayMaterial = own;
          } else ud.grayMaterial = grey;
        }
        o.material = ud.grayMaterial;
      } else if (ud.ownMaterial) {
        o.material = ud.ownMaterial;
        delete ud.ownMaterial;
      }
    });
    this.changed = true;
  }

  /** Takes another character's conditions, cloak and Ubercharge materials (the viewmodel takes its player's). */
  mirrorConditions(from: Actor) {
    const same = (Object.keys(from.conditions) as (keyof Conditions)[]).every((k) => from.conditions[k] === this.conditions[k])
      && from.cloakAmount === this.cloakAmount && from.healthFraction === this.healthFraction && from.uberData[0] === this.uberData[0] && from.uberData[1] === this.uberData[1];
    if (same) return;
    this.conditions = { ...from.conditions };
    this.cloakAmount = from.cloakAmount;
    this.healthFraction = from.healthFraction;
    this.uberData = [from.uberData[0], from.uberData[1]];
    this.applyConditions();
  }

  setUberMaterials(red: MaterialData | null, blue: MaterialData | null) {
    this.uberData = [red, blue];
    this.applyConditions();
  }

  /** Gives every mesh the material for the current conditions: its own with the player proxies' values, or the Ubercharge one. */
  /**
   * Draws the meshes of a material with new data (its VMT edited in the Textures panel): the meshes made from that material take it, with
   * their paint and the character's conditions as before. Whether any mesh of this character uses it.
   */
  replaceMaterial(path: string, data: MaterialData): boolean {
    const want = path.toLowerCase();
    let found = false;
    for (const group of [this.classGroup, this.cosmeticGroup]) {
      group?.traverse((o) => {
        const source = o.userData.source as { data: MaterialData | null } | undefined;
        if (!source?.data || source.data.path.toLowerCase() !== want) return;
        source.data = data;
        found = true;
      });
    }
    if (found) {
      this.applyConditions(); // (rebuilds every mesh's material from its source, conditions or not)
      this.changed = true;
    }
    return found;
  }

  private applyConditions() {
    const fx = materialEffects(this.conditions, this.skin, this.cloakAmount, this.healthFraction);
    const uberData = this.conditions.uber ? this.uberData[this.skin === 1 ? 1 : 0] : null;
    const uber = uberData ? this.ctx.mats.material(uberData, undefined, null, { invuln: 1 }) : null;
    for (const group of [this.classGroup, this.cosmeticGroup]) {
      group?.traverse((o) => {
        if (!(o instanceof THREE.SkinnedMesh)) return;
        const source = o.userData.source as { data: MaterialData | null; paint: Rgb | null; spell?: [number, number]; gifts?: number; warPaint?: THREE.Texture | null } | undefined;
        if (!source) {
          // the eyes and the parts of the body under a mask keep materials of their own: a cloak takes them too (the eyes go with his face)
          if (o.userData.eye) o.visible = !(fx?.cloak && fx.cloak >= 0.4);
          else if (o.userData.bodyMask && (o.material as THREE.ShaderMaterial).uniforms?.uCloak) {
            const mat = o.material as THREE.ShaderMaterial;
            mat.uniforms.uCloak = { value: fx?.cloak ?? 0 };
            mat.uniforms.uCloakTint = { value: new THREE.Vector3(...(fx?.cloakTint ?? [1, 1, 1])) };
            mat.userData.baseTransparent ??= mat.transparent;
            mat.transparent = mat.userData.baseTransparent || !!fx?.cloak;
            mat.needsUpdate = true;
          }
          return;
        }
        // (a zombie under an ÜberCharge is not drawn in the override material: the class model is in its zombie invulnerable skin)
        const zombieUber = uber && this.zombie ? (o.userData.zombieUber as MaterialData | null | undefined) : undefined;
        // (a soul's parts are drawn in the class's zombie materials, `medic_red_zombie`; its invulnerable one alpha-tests what the soul
        // covers away, so the soul is not given it: it takes the invulnerability overlay as any other cosmetic does)
        const next = zombieUber ? this.ctx.mats.material(zombieUber, undefined, source.paint, { ...fx, invuln: 1 })
          : uber ?? this.ctx.mats.material(source.data, undefined, source.paint, source.spell || source.gifts !== undefined ? { ...fx, ...(source.spell ? { spell: source.spell } : {}), ...(source.gifts !== undefined ? { gifts: source.gifts } : {}) } : fx, source.warPaint);
        // a body in grey stays grey: what the conditions make of it shows when the grey is taken off
        if (this.gray && o.userData.ownMaterial) { o.userData.ownMaterial = next; return; }
        if (o.material !== next) o.material = next;
      });
    }
    this.changed = true;
  }

  /**
   * Sets which model each class body part shows, by body part name (e.g. `{ hat: 1 }` hides the
   * Soldier's helmet). Unlisted body parts show their default model.
   */
  setBodygroups(groups: Record<string, number>) {
    const next = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k.toLowerCase(), v]));
    // A loadout reapplied unchanged would rebuild every class mesh for nothing.
    const a = JSON.stringify(Object.entries(this.bodygroups).sort());
    const b = JSON.stringify(Object.entries(next).sort());
    this.bodygroups = next;
    if (a !== b) this.buildClassMeshes();
  }

  /** The weapon in the character's hand (its item and model path), or null. */
  get heldWeapon(): { itemId: number; path: string } | null {
    const held = this.cosmeticList.find((c) => c.weapon && c.itemId !== undefined);
    return held ? { itemId: held.itemId!, path: held.data.path } : null;
  }

  /**
   * Bonemerges cosmetics onto the class skeleton: every cosmetic bone with the name of a class bone
   * follows that bone's current transform; extra bones follow their parent with their bind offset.
   */
  /** A thrown or eaten weapon is not in the hand until it is back: the held weapon's meshes are hidden (and come back with false). */
  private heldHidden = false;
  /** Which model of the held weapon's first body group is drawn (a Sandvich's bites: 1 is the bitten one, CTFLunchBox::SwitchBodyGroups). */
  private heldBodyState = 0;
  setHeldBodyState(state: number) {
    if (this.heldBodyState === state) return;
    this.heldBodyState = state;
    if (this.cosmeticList.some((c) => c.weapon)) this.setCosmetics(this.cosmeticList);
  }
  /**
   * The held weapon's other body groups by name (the Grenade Launcher's `reload`: the grenade pushed into its drum), as the animation events
   * set them (AE_CL_BODYGROUP_SET_VALUE_CMODEL_WPN); unlisted ones show their first model.
   */
  private heldBodygroups: Record<string, number> = {};
  /** The held weapon's body groups as its style sets them (a Sandvich bitten: `bites` 1), over what the animation events set; see setCosmetics. */
  private heldStyleGroups: Record<string, number> = {};
  setHeldStyleGroups(groups: Record<string, number> | undefined) {
    this.heldStyleGroups = Object.fromEntries(Object.entries(groups ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  }
  private heldGroupValue(name: string): number {
    const key = name.toLowerCase();
    return this.heldStyleGroups[key] ?? this.heldBodygroups[key] ?? 0;
  }
  setHeldBodygroup(name: string, value: number) {
    const key = name.toLowerCase();
    if ((this.heldBodygroups[key] ?? 0) === value) return;
    this.heldBodygroups[key] = value;
    this.applyHeldHidden();
    this.changed = true;
  }
  setHeldHidden(hidden: boolean) {
    if (this.heldHidden === hidden) return;
    this.heldHidden = hidden;
    this.applyHeldHidden();
    this.changed = true;
  }
  /** The taunt's own prop put away for part of it (AE_WPN_HIDE ... AE_WPN_UNHIDE: the Hippocratic Hypocrite's bottle once it is drunk). */
  private tauntPropHidden = false;
  /** The held weapon put away for part of a class taunt played with it (the Frontier Justice's guitar once smashed). */
  private tauntWeaponHidden = false;
  /**
   * What the equipped taunt's animation events hide at this point of it: the character itself (`taunt_attr_player_invis_percent`: the
   * Heavy gone while the Yeti plays; the separate prop stays) and the prop it holds in its weapon's place.
   */
  setTauntHidden(body: boolean, prop: boolean, weapon = false) {
    if (this.tauntBodyHidden === body && this.tauntPropHidden === prop && this.tauntWeaponHidden === weapon) return;
    const propChanged = this.tauntPropHidden !== prop || this.tauntWeaponHidden !== weapon;
    this.tauntBodyHidden = body;
    this.tauntPropHidden = prop;
    this.tauntWeaponHidden = weapon;
    if (propChanged) this.applyHeldHidden();
    this.syncHidden();
  }
  private applyHeldHidden() {
    if (!this.cosmeticGroup) return;
    for (const child of this.cosmeticGroup.children) {
      const slot = child.userData.cosmeticSlot as number | undefined;
      const spec = slot ? this.cosmeticList[slot - 1] : undefined;
      const group = child.userData.heldGroup as { part: string; model: number } | undefined;
      if (spec?.weapon) child.visible = !this.droppedItems?.has(slot! - 1) && !this.heldHidden && !this.tauntWeaponHidden && (!group || this.heldGroupValue(group.part) === group.model);
      else if (spec?.tauntProp) child.visible = !this.tauntPropHidden && !this.tauntPropsGone;
    }
  }

  /** How many models the character wears or holds besides its own. */
  get cosmeticCount(): number { return this.cosmeticList.length; }

  setCosmetics(list: CosmeticSpec[]) {
    if (!this.cosmeticGroup || !this.classData) return;
    for (const child of [...this.cosmeticGroup.children]) {
      this.cosmeticGroup.remove(child);
      this.disposeObject(child);
    }
    this.cosmetics = [];
    this.flexCosmetic = [];
    this.cosmeticList = list;
    this.boneAims.clear(); // the worn items changed; any hand-aim/override no longer refers to a bone that is on
    this.boneOverride.clear();
    const classIndex = new Map(this.classData.bones.map((b, i) => [b.name.toLowerCase(), i]));
    for (const [index, { data, paint, skin, clip, idle, loop, tauntClip, buildClip, buildPose, followBone, followAttachment, leftHand }] of list.entries()) {
      let weaponFrame: ReturnType<typeof sheenFrame> | undefined;
      const rig = new Rig(data.bones);
      const bones = data.bones.map((info) => {
        const b = new THREE.Bone();
        b.name = info.name;
        b.matrixAutoUpdate = false;
        b.matrixWorldAutoUpdate = false;
        return b;
      });
      const skeleton = new THREE.Skeleton(bones, rig.poseToBone);
      const bindLocal = rig.bindWorld.map((w, i) => {
        const p = rig.parents[i];
        return p < 0 ? w.clone() : rig.bindWorld[p].clone().invert().multiply(w);
      });
      const map = data.bones.map((b) => {
        const name = b.name.toLowerCase();
        // (in the other hand: its weapon bone is the left one, its other weapon bones are its own, not the right hand's)
        // (a weapon with a left weapon bone of its own, the Medi Gun's, has both there)
        if (leftHand && name.startsWith("weapon_bone")) return name === "weapon_bone" || name === "weapon_bone_l" ? classIndex.get("weapon_bone_l") ?? -1 : -1;
        return classIndex.get(name) ?? -1;
      });
      // (a model held at a bone: its roots that no class bone matches follow that bone)
      const follow = followBone ? classIndex.get(followBone.toLowerCase()) : undefined;
      if (follow !== undefined) data.bones.forEach((b, i) => { if (b.parent < 0 && map[i] < 0) map[i] = follow; });
      // (a model at an attachment: its free roots there, posed under it)
      let attach: { local: THREE.Matrix4; roots: Set<number> } | undefined;
      if (followAttachment && followAttachment.bone >= 0 && followAttachment.bone < this.classData.bones.length) {
        attach = { local: followAttachment.local.clone(), roots: new Set() };
        data.bones.forEach((b, i) => { if (b.parent < 0 && map[i] < 0) { map[i] = followAttachment.bone; attach!.roots.add(i); } });
      }
      // Jiggle bones that are not merged into the class skeleton are simulated; merged ones follow the class bone.
      const jiggles = data.bones.map((b, i) => (b.jiggle && map[i] < 0 ? new JiggleBone(b.jiggle) : null));
      let own: Playback | null = null;
      if (clip) {
        own = new Playback();
        own.clip = clip;
      }
      let taunt: Playback | null = null;
      if (tauntClip) {
        taunt = new Playback();
        taunt.clip = tauntClip;
      }
      let build: Playback | null = null;
      if (buildClip && buildPose === "down") {
        build = new Playback();
        build.clip = buildClip;
      }
      this.cosmetics.push({ rig, bones, bindLocal, map, jiggles, own, idle: !!idle && !!own, loop: !!loop && !!own, clock: 0, taunt, build, attach });
      for (const [partIndex, bp] of data.bodyParts.entries()) {
        // (the held weapon's other body groups: each model of them built, the one its group is set to shown: see setHeldBodygroup)
        const subs = list[index].weapon && partIndex > 0 ? bp.models.map((sub, model) => ({ sub, model })) : [{ sub: (list[index].weapon && partIndex === 0 ? bp.models[this.heldStyleGroups[bp.name.toLowerCase()] ?? this.heldBodyState] : null) ?? bp.models[0], model: -1 }];
        for (const { sub, model } of subs) {
        if (!sub) continue;
        for (const [meshIndex, m] of sub.meshes.entries()) {
          if (m.indices.length === 0) continue;
          const override = list[index].material;
          const path = override ?? m.materials[skin] ?? m.material;
          const spell = list[index].spell, gifts = list[index].gifts;
          const spellFx = spell || gifts !== undefined ? { ...(spell ? { spell: [spell.index, spell.blu ? 1 : 0] as [number, number] } : {}), ...(gifts !== undefined ? { gifts } : {}) } : undefined;
          // (the held weapon in a war paint has its skin for a base texture)
          // (and a cosmetic made to take one, the Yeti Park Hardhat, its own; see setCosmeticSkin)
          const own = list[index].itemId;
          const warPaint = list[index].weapon ? this.heldSkin : own !== undefined && own !== null ? this.cosmeticSkins.get(own) ?? null : null;
          const material = this.ctx.mats.material(this.materials.get(path) ?? null, undefined, paint, spellFx, warPaint);
          const mesh = this.makeSkinnedMesh(m, material, skeleton, data, this.flexCosmetic);
          mesh.userData.source = { data: this.materials.get(path) ?? null, paint, skins: override ? [override] : m.materials, base: override ?? m.material, spell: spellFx?.spell, gifts: spellFx?.gifts, warPaint };
          // (the held weapon's meshes: a killstreak's sheen sweeps along its length, see setSheen)
          if (list[index].weapon) mesh.userData.sheenFrame = weaponFrame ??= sheenFrame(data);
          mesh.userData.cosmeticSlot = index + 1; // 1.. in the order of the list; 0 / unset is the class's own mesh
          // (what hiding by hand keys the item's triangles by: the same item keeps them when it is rebuilt)
          mesh.userData.meshData = m;
          mesh.userData.maskKey = `${list[index].itemId ?? `#${index}`}/${partIndex}/${meshIndex}`;
          if (model >= 0) mesh.userData.heldGroup = { part: bp.name.toLowerCase(), model };
          this.refreshHand(mesh);
          this.cosmeticGroup.add(mesh);
        }
        }
      }
    }
    this.updateFlexes();
    this.posedTime = NaN;
    this.updateCosmetics();
    this.applyHeldHidden();
    if (anyCondition(this.conditions)) this.applyConditions();
    this.applySheen();
    this.changed = true;
  }

  /** The sheen of the held weapon's killstreak (null: none): its colour, whether it is an Australium's, and the wait between sweeps. */
  private sheen: { tint: Rgb; index: number; wait: number; speed?: number } | null = null;
  setSheen(sheen: { tint: Rgb; index: number; wait: number; speed?: number } | null) {
    if (JSON.stringify(sheen) === JSON.stringify(this.sheen)) return;
    this.sheen = sheen;
    this.applySheen();
  }

  /** Gives the held weapon's meshes the sheen pass over them (a mesh of their own on the same geometry and skeleton), or takes it off. */
  private applySheen() {
    const meshes: THREE.SkinnedMesh[] = [];
    this.cosmeticGroup?.traverse((o) => { if (o instanceof THREE.SkinnedMesh && o.userData.sheenFrame) meshes.push(o); });
    for (const mesh of meshes) {
      for (const child of [...mesh.children]) if (child.userData.sheenPass) mesh.remove(child);
      const frame = mesh.userData.sheenFrame as ReturnType<typeof sheenFrame>;
      const source = mesh.userData.source as { data: MaterialData | null } | undefined;
      const material = this.sheen ? this.ctx.mats.sheenMaterial(source?.data ?? null, { ...this.sheen, ...frame }) : null;
      if (!material) continue;
      const pass = new THREE.SkinnedMesh(mesh.geometry, material);
      pass.bindMode = mesh.bindMode;
      pass.bind(mesh.skeleton, mesh.bindMatrix);
      pass.frustumCulled = false;
      pass.renderOrder = 1;
      pass.userData.sheenPass = true;
      pass.raycast = () => {}; // (clicks go to the weapon under it)
      mesh.add(pass);
    }
    this.changed = true;
  }

  /**
   * Shows a taunt prop as its own animated entity at the origin (the engine spawns it as a separate `tf_taunt_prop`), or removes
   * it with null. `clip` is the prop's baked animation; without one the prop stays in its bind pose. The prop's clock is the class
   * animation's, so both start and loop together.
   */
  /** The taunt prop shown (see setProp), as it was given. */
  private propSpec: { data: ModelData; skin: number } | null = null;

  /** Every model drawn with the character besides its own: its worn and held items as they were given (see setCosmetics), then its taunt prop. */
  drawnModels(): { data: ModelData; skin: number; itemId?: number; weapon?: boolean; material?: string; prop?: boolean }[] {
    return [...this.cosmeticList, ...(this.propSpec ? [{ ...this.propSpec, prop: true }] : [])];
  }

  setProp(prop: { data: ModelData; skin: number; clip: ClipData | null; bodygroupEvents?: PropBodygroupEvent[] } | null) {
    this.propSpec = prop ? { data: prop.data, skin: prop.skin } : null;
    if (this.prop) {
      this.ctx.scene.remove(this.prop.group);
      this.disposeObject(this.prop.group);
      this.prop = null;
    }
    if (!prop) {
      this.changed = true;
      return;
    }
    const { data, skin, clip } = prop;
    const rig = new Rig(data.bones);
    const bones = data.bones.map((info) => {
      const b = new THREE.Bone();
      b.name = info.name;
      b.matrixAutoUpdate = false;
      b.matrixWorldAutoUpdate = false;
      return b;
    });
    const skeleton = new THREE.Skeleton(bones, rig.poseToBone);
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    // (every body part's every model, the one of its value shown: the Pool Party's pool, gas can and duck are body groups its own
    // sequence sets as it goes, AE_CL_BODYGROUP_SET_VALUE, from empty ones)
    const parts = data.bodyParts.map((bp) => ({
      name: bp.name.toLowerCase(),
      subs: bp.models.map((sub, index) => {
        const holder = new THREE.Group();
        holder.matrixAutoUpdate = false;
        holder.visible = index === 0;
        for (const m of sub.meshes) {
          if (m.indices.length === 0) continue;
          const material = this.ctx.mats.material(this.materials.get(m.materials[skin] ?? m.material) ?? null, undefined, null);
          holder.add(this.makeSkinnedMesh(m, material, skeleton, data, []));
        }
        group.add(holder);
        return holder;
      }),
    }));
    this.ctx.scene.add(group);
    const playback = new Playback();
    playback.clip = clip;
    this.prop = { rig, bones, group, playback, parts, bodygroupEvents: [...(prop.bodygroupEvents ?? [])].sort((a, b) => a.time - b.time) };
    group.visible = !(this.reactionHidden || this.listHidden || this.propHidden);
    this.propOver = false;
    this.poseProp();
    this.changed = true;
  }

  /** The doves of Meet the Medic (see setDoves): each its own model, rig and flight. */
  private doves: { clip: ClipData; start: number; birds: { group: THREE.Group; rig: Rig; bones: THREE.Bone[]; flight: DoveFlight }[] } | null = null;

  /**
   * The doves the Medic's heroic taunt releases (`TAUNTATK_MEDIC_RELEASE_DOVES`, three seconds after its attack: CTFPlayer::DoTauntAttack):
   * ten of `models/props_forest/dove.mdl` from between his middle and his feet, each flying off as C_EntityFlyingBird does, on the taunt's
   * clock (`start` seconds into it). Null takes them away.
   */
  setDoves(spec: { data: ModelData; skin: number; clip: ClipData; start: number } | null) {
    this.removeDoves();
    if (!spec) return;
    const birds = Array.from({ length: DOVE_COUNT }, (_, i) => {
      const rig = new Rig(spec.data.bones);
      const bones = spec.data.bones.map((info) => {
        const b = new THREE.Bone();
        b.name = info.name;
        b.matrixAutoUpdate = false;
        b.matrixWorldAutoUpdate = false;
        return b;
      });
      const skeleton = new THREE.Skeleton(bones, rig.poseToBone);
      const group = new THREE.Group();
      group.matrixAutoUpdate = false;
      for (const bp of spec.data.bodyParts) {
        for (const m of bp.models[0]?.meshes ?? []) {
          if (m.indices.length === 0) continue;
          const material = this.ctx.mats.material(this.materials.get(m.materials[spec.skin] ?? m.material) ?? null, undefined, null);
          group.add(this.makeSkinnedMesh(m, material, skeleton, spec.data, []));
        }
      }
      group.visible = false;
      this.ctx.scene.add(group);
      return { group, rig, bones, flight: doveFlight(i) };
    });
    this.doves = { clip: spec.clip, start: spec.start, birds };
    this.poseDoves();
    this.changed = true;
  }
  private removeDoves() {
    for (const b of this.doves?.birds ?? []) {
      this.ctx.scene.remove(b.group);
      this.disposeObject(b.group);
    }
    this.doves = null;
  }
  /** Each dove where its flight has taken it by now (on the taunt's clock), while the character taunts and is shown. */
  private poseDoves() {
    const d = this.doves;
    if (!d) return;
    const pb = this.playback;
    const t = (pb.clip && pb.clip.fps > 0 ? pb.frame() / pb.clip.fps : pb.time) - d.start;
    const shown = this.taunting && t >= 0 && t < DOVE_LIFETIME && !(this.reactionHidden || this.listHidden || this.firstPersonHidden);
    for (const b of d.birds) {
      b.group.visible = shown;
      if (!shown) continue;
      const at = doveAt(b.flight, t);
      // gliding (its first sequence, the bind pose: the fly cycle's first frame here), then flapping
      const frame = t < b.flight.glide ? 0 : (((t - b.flight.glide) * d.clip.fps) % Math.max(1, d.clip.frames - 1));
      b.rig.poseFromClip(d.clip, frame);
      _dove.makeRotationZ(at.yaw).multiply(_doveTurn.makeRotationY(at.pitch)).scale(_doveScale.setScalar(at.scale)).setPosition(at.x, at.y, at.z);
      this.rootMatrix(b.group.matrix, true);
      b.group.matrixWorldNeedsUpdate = true;
      const world = b.rig.boneWorld;
      for (let i = 0; i < world.length; i++) b.bones[i].matrixWorld.multiplyMatrices(_dove, world[i]);
    }
  }

  /** Poses the prop for the class animation's current time. */
  private poseProp() {
    const p = this.prop;
    if (!p) return;
    const pb = this.playback;
    // the prop follows where the character is in its taunt (each time the taunt starts over, so does the prop's scene)
    const cycle = pb.clip && pb.clip.fps > 0 ? pb.frame() / pb.clip.fps : pb.time;
    p.playback.time = this.propTime ?? cycle;
    p.playback.loopAll = false;
    // a prop entity goes when its scene is over (the Yeti leaves as the Heavy comes back) and is there again when the taunt starts over
    const own = p.playback.clip;
    const over = this.propTime === null && !!own && !own.looping && own.frames > 1 && own.fps > 0 && cycle > (own.frames - 1) / own.fps + 0.05;
    if (over !== this.propOver) { this.propOver = over; this.syncHidden(); }
    if (p.playback.clip) {
      p.rig.poseFromClip(p.playback.clip, p.playback.frame());
      this.rootMatrix(p.group.matrix, true);
    } else {
      p.rig.setBindPose();
      this.rootMatrix(p.group.matrix, false); // the bind pose is already in viewer space
    }
    p.group.matrixWorldNeedsUpdate = true;
    const world = p.rig.boneWorld;
    for (let i = 0; i < world.length; i++) p.bones[i].matrixWorld.copy(world[i]);
    // (its body groups as its sequence has set them by now: from their first models each time it starts over)
    if (p.bodygroupEvents.length) {
      const t = p.playback.clip && p.playback.clip.fps > 0 ? p.playback.frame() / p.playback.clip.fps : p.playback.time;
      const value = new Map<string, number>();
      for (const ev of p.bodygroupEvents) { if (ev.time > t + 1e-4) break; value.set(ev.part, ev.value); }
      for (const part of p.parts) {
        const v = value.get(part.name) ?? 0;
        part.subs.forEach((sub, i) => { sub.visible = i === v; });
      }
    }
    this.propFxDriver?.(p.playback);
  }

  /** The prop's bone's frame now (as particleBoneFrame is the class model's): null without a prop or such a bone. */
  propBoneFrame(bone: number): THREE.Matrix4 | null {
    return this.prop?.rig.boneWorld[bone] ?? null;
  }

  /** Whether the class model is drawn in its zombie skin family (the Voodoo-Cursed souls): the team's family + 4. */
  private zombie = false;

  /**
   * The Voodoo-Cursed souls set the player's skin override: the class model is drawn with the zombie families of its skin table
   * (see zombieFamily). The materials of the family must already be in the material map.
   */
  /**
   * The Spy's disguise mask (C_TFPlayer::GetSkin): the skin family past the team's that shows a class's face on his mask (4 + 2 per
   * class, Scout first), or null for his own. The other meshes look the same in those families.
   */
  private maskFamily: number | null = null;
  setMaskFamily(family: number | null) {
    if (family === this.maskFamily) return;
    this.maskFamily = family;
    this.buildClassMeshes();
  }

  /** Puts him in his zombie skin (a soul worn; `_items`, the souls, are drawn as any other cosmetic, the invulnerability overlay included). */
  setZombieSkin(on: boolean, _items: Set<number> = new Set()) {
    if (on === this.zombie) { this.applyConditions(); return; }
    this.zombie = on;
    this.buildClassMeshes();
  }

  /** Switches the team skin (0 RED, 1 BLU). The materials for it must already be in the material map. */
  /** The paint of the model's own tintable materials (a prop's, as a worn item's paint: ItemTintColor, Garry's Mod's PlayerColor). */
  private bodyPaint: Rgb | null = null;
  setBodyPaint(paint: Rgb | null) {
    if (paint === this.bodyPaint || (paint && this.bodyPaint && paint.every((c, i) => c === this.bodyPaint![i]))) return;
    this.bodyPaint = paint;
    if (this.hasModel) this.buildClassMeshes();
  }

  setSkin(skin: number) {
    if (skin === this.skin) return;
    this.skin = skin;
    this.buildClassMeshes();
    if (this.cosmeticList.length) this.setCosmetics(this.cosmeticList);
  }

  /**
   * Sets the flex controllers by name (real values, case-insensitive keys) and re-poses every flexed mesh.
   * Cosmetics read the controllers that share a name with the class model's, like the engine's bonemerged items.
   */
  setFlexControllers(globals: FlexGlobals) {
    this.flexGlobals = globals;
    this.updateFlexes();
    this.updateEyes();
    this.changed = true;
  }

  /** The model's FACS eyelids over its rule weights (`ComputeEyelidStateFACS`), from where each eye looks now. Remembers what it set. */
  private applyEyelids(w: Float32Array) {
    const out: number[] = [];
    for (const e of this.eyes) {
      if (!e.data.lids) continue;
      if (!e.headUp || !e.headForward) {
        // no gaze worked out yet: the eye looks along its own forward
        e.headUp = new THREE.Vector3(...e.data.boneUp);
        e.headForward = new THREE.Vector3(...(e.data.boneForward ?? [0, 0, 1]));
      }
      eyelidFacs(w, e.data, e.headUp, e.headForward);
      out.push(w[e.data.lids.upperLid] ?? 0, w[e.data.lids.lowerLid] ?? 0);
    }
    this.lidWeights = out;
  }

  private ruleWeightsForLids(): Float32Array {
    const model = this.classData!;
    if (!this.lidRules || this.lidRules.globals !== this.flexGlobals || this.lidRules.model !== model) this.lidRules = { globals: this.flexGlobals, model, w: runFlexRules(model, this.flexGlobals) };
    return this.lidRules.w.slice();
  }

  private updateFlexes() {
    if (this.flexClass.length === 0 && this.flexCosmetic.length === 0) return;
    const weights = new Map<ModelData, Float32Array>();
    for (const fm of [...this.flexClass, ...this.flexCosmetic]) {
      let w = weights.get(fm.owner);
      if (!w) {
        w = runFlexRules(fm.owner, this.flexGlobals);
        if (fm.owner === this.classData) this.applyEyelids(w);
        weights.set(fm.owner, w);
      }
      applyMeshFlexes(fm.data, w, fm.position.array as Float32Array, fm.normal.array as Float32Array);
      fm.position.needsUpdate = true;
      fm.normal.needsUpdate = true;
    }
  }

  // --- posing ---------------------------------------------------------------------------------------------

  /** Whether the character holds an editable pose (and not an animation). */
  get isPosing(): boolean {
    return this.poseClip !== null && this.playback.clip === this.poseClip;
  }

  /**
   * How upright the character stands as posed: the cosine of the angle between its pelvis-to-head line and straight up (1 upright, 0
   * lying down; null without those bones). A frame of an animation that holds the skeleton's raw reference pose lies the character down.
   */
  uprightness(): number | null {
    if (!this.rig || !this.modelGroup) return null;
    const names = this.boneNames.map((n) => n.toLowerCase());
    const head = names.indexOf("bip_head"), pelvis = names.indexOf("bip_pelvis");
    if (head < 0 || pelvis < 0 || !this.rig.boneWorld[head] || !this.rig.boneWorld[pelvis]) return null;
    // (the root's matrix is set by poseBones, by hand: Source's Z up turned to the view's Y up)
    const root = this.modelGroup.matrix;
    const a = new THREE.Vector3().setFromMatrixPosition(this.rig.boneWorld[pelvis]).applyMatrix4(root);
    const b = new THREE.Vector3().setFromMatrixPosition(this.rig.boneWorld[head]).applyMatrix4(root);
    const d = b.sub(a);
    return d.lengthSq() > 1e-9 ? d.normalize().y : null;
  }

  /**
   * Which way the face looks in the world as the character is posed now (a unit vector: the eyes' attachment's forward, its X axis, the way
   * the eyes look when they look ahead); null without the attachment.
   */
  faceDirection(): THREE.Vector3 | null {
    const att = this.classData?.eyeAttachment;
    if (!att || !this.rig || !this.modelGroup || !this.rig.boneWorld[att.bone]) return null;
    const l = att.local;
    _eyeLocal.set(l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8], l[9], l[10], l[11], 0, 0, 0, 1);
    _eyeAtt.multiplyMatrices(this.rig.boneWorld[att.bone], _eyeLocal);
    this.modelGroup.updateMatrixWorld(true);
    return new THREE.Vector3(1, 0, 0).transformDirection(_eyeAtt).transformDirection(this.modelGroup.matrixWorld);
  }

  /** Where a bone of the character is in the world as it is posed now (by name, any case); null without it. */
  boneWorldPoint(name: string): THREE.Vector3 | null {
    if (!this.rig || !this.modelGroup) return null;
    const i = this.boneNames.findIndex((n) => n.toLowerCase() === name.toLowerCase());
    if (i < 0 || !this.rig.boneWorld[i]) return null;
    this.modelGroup.updateMatrixWorld(true);
    return new THREE.Vector3().setFromMatrixPosition(this.rig.boneWorld[i]).applyMatrix4(this.modelGroup.matrixWorld);
  }

  /**
   * How far the frame playing is from the model's reference (bind) pose: the mean angle, in degrees, its limbs and spine are turned from
   * it (null without an animation). Near 0, it is the raw reference pose, or a blend still mostly in it, not a pose of the animation.
   */
  distanceFromBind(): number | null {
    const clip = this.playback.clip;
    if (!clip || !this.rig || clip.numBones !== this.rig.boneWorld.length) return null;
    const frame = sampleClip(clip, this.playback.frame()), bind = this.bindPose();
    if (!bind) return null;
    const key = /^bip_(pelvis|spine_\d|neck|head|upperarm_[lr]|lowerarm_[lr]|hip_[lr]|knee_[lr]|foot_[lr])$/i;
    let sum = 0, n = 0;
    this.boneNames.forEach((name, i) => {
      if (!key.test(name)) return;
      const d = Math.abs(frame.quat[i * 4] * bind.quat[i * 4] + frame.quat[i * 4 + 1] * bind.quat[i * 4 + 1] + frame.quat[i * 4 + 2] * bind.quat[i * 4 + 2] + frame.quat[i * 4 + 3] * bind.quat[i * 4 + 3]);
      sum += (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI;
      n++;
    });
    return n ? sum / n : null;
  }

  /**
   * How far the weapon's bone is from the nearer hand, in model units, as posed (null without those bones). A weapon is held near 0; far
   * from both hands, the animation has let go of it (a stun drops it by the feet).
   */
  weaponReach(): number | null {
    if (!this.rig) return null;
    const names = this.boneNames.map((n) => n.toLowerCase());
    const w = names.indexOf("weapon_bone"), hands = [names.indexOf("bip_hand_r"), names.indexOf("bip_hand_l")].filter((i) => i >= 0);
    const world = this.rig.boneWorld;
    if (w < 0 || !hands.length || !world[w]) return null;
    const at = new THREE.Vector3().setFromMatrixPosition(world[w]), hand = new THREE.Vector3();
    return Math.min(...hands.map((h) => at.distanceTo(hand.setFromMatrixPosition(world[h]))));
  }

  /** Names of the class skeleton's bones, in order. */
  get boneNames(): string[] {
    return this.classData?.bones.map((b) => b.name) ?? [];
  }

  /** Whether the model has eyes to frame (a Pyro, in his mask, has none). */
  get hasEyes(): boolean { return this.eyes.length > 0; }

  /**
   * Where the face is in the scene: the middle of the eyes, or, for a model without eyes (a Pyro, in his mask), the head bone. Null when the model
   * has neither.
   */
  facePoint(out = new THREE.Vector3()): THREE.Vector3 | null {
    if (this.eyes.length) {
      out.set(0, 0, 0);
      for (const e of this.eyes) out.add(e.material.uniforms.uEyeOrigin.value);
      return out.divideScalar(this.eyes.length);
    }
    const names = this.boneNames.map((n) => n.toLowerCase());
    let head = names.indexOf("bip_head");
    if (head < 0) head = names.findIndex((n) => /head/.test(n) && !/jiggle|end$/.test(n));
    const world = head >= 0 ? this.rig?.boneWorld[head] : undefined;
    const root = this.modelGroup?.matrix;
    if (!world || !root) return null;
    out.setFromMatrixPosition(world);
    // the head bone is at the neck: the middle of the head is halfway to the tip of the bone (its end, when it has one)
    const tip = names.indexOf(names[head] + "_end");
    const tipWorld = tip >= 0 ? this.rig?.boneWorld[tip] : undefined;
    if (tipWorld) out.lerp(new THREE.Vector3().setFromMatrixPosition(tipWorld), 0.5);
    return out.applyMatrix4(root);
  }

  /** Bone-to-model matrices of the current pose (Source space). */
  get boneWorlds(): THREE.Matrix4[] | null {
    return this.rig?.boneWorld ?? null;
  }

  /** The class model's data (its bones, meshes, flexes); null before it is loaded. */
  get modelData(): ModelData | null {
    return this.classData;
  }

  /**
   * Takes a point of the model's bind pose (its meshes' own positions) to where a bone carries it in the scene now: the scene placement,
   * the bone as posed, its bind pose undone (as skinning does). Null without that bone.
   */
  bindToScene(bone: number, out = new THREE.Matrix4()): THREE.Matrix4 | null {
    const world = this.rig?.boneWorld[bone], inv = this.rig?.poseToBone[bone];
    if (!world || !inv || !this.modelGroup) return null;
    this.modelGroup.updateMatrixWorld(true);
    return out.multiplyMatrices(this.modelGroup.matrixWorld, world).multiply(inv);
  }

  /** The matrix that takes Source space into the scene (conversion and placement); null before a model is loaded. */
  get modelMatrix(): THREE.Matrix4 | null {
    return this.modelGroup?.matrix ?? null;
  }

  /** Particle queries use Source-space bones, even when the visible model is in its bind pose. */
  particleBoneFrame(bone: number): THREE.Matrix4 | null {
    return this.rig?.boneWorld[bone] ?? null;
  }

  particleRootFrame(out = new THREE.Matrix4()): THREE.Matrix4 {
    return this.rootMatrix(out, true);
  }

  get particleModel(): ModelData | null { return this.classData; }
  get particleTeam(): number { return this.skin; }

  /** The models worn and held (with their item ids): the QC attachment finder lists them. */
  particleCosmetics(): { itemId: number | null; data: ModelData }[] {
    return this.cosmeticList.map((c) => ({ itemId: c.itemId ?? null, data: c.data }));
  }

  particleCosmetic(itemId: number | null): ModelData | null {
    return this.cosmeticList.find((item) => item.itemId === itemId)?.data ?? null;
  }

  /** Attachment bones can be cosmetic-only (including jiggle bones); query the rendered bonemerged rig. */
  particleCosmeticBoneFrame(itemId: number | null, modelPath: string, bone: number): THREE.Matrix4 | null {
    const slot = this.cosmeticList.findIndex((item) => item.itemId === itemId && item.data.path === modelPath);
    return this.cosmetics[slot]?.rig.boneWorld[bone] ?? null;
  }

  /** CBoneMergeCache::GetRootBone follows the first merged bone, rather than the player's origin. */
  particleCosmeticRootFrame(itemId: number | null, modelPath: string): THREE.Matrix4 | null {
    const slot = this.cosmeticList.findIndex((item) => item.itemId === itemId && item.data.path === modelPath);
    const cosmetic = this.cosmetics[slot];
    if (!cosmetic) return null;
    const merged = cosmetic.map.find((bone) => bone >= 0);
    return merged === undefined ? cosmetic.rig.boneWorld[0] ?? null : this.particleBoneFrame(merged);
  }

  /** Parenting previews to the actor makes scene isolation and screenshot visibility apply to effects too. */
  /**
   * The particle effects on the character that the player does not see from his own eyes (an unusual effect, the cigarette smoke, the
   * fire and drips on his body; marked hideFirstPerson): under a group of their own, hidden in first person. (Its matrix stays the identity,
   * so what is under it is placed as under the model's group.)
   */
  private fpParticles: THREE.Group | null = null;
  private particleParent(group: THREE.Group): THREE.Object3D {
    if (!group.userData.hideFirstPerson) return this.modelGroup!;
    if (!this.fpParticles || this.fpParticles.parent !== this.modelGroup) {
      this.fpParticles = new THREE.Group();
      this.fpParticles.name = "Effects hidden in first person";
      this.fpParticles.visible = !this.firstPersonHidden;
      this.modelGroup!.add(this.fpParticles);
    }
    return this.fpParticles;
  }
  attachParticles(group: THREE.Group) {
    if (!this.modelGroup) return;
    group.userData.particles = true;
    const parent = this.particleParent(group);
    if (group.parent !== parent) parent.add(group);
    group.matrix.copy(this.modelGroup.matrix).invert().multiply(this.particleRootFrame());
    group.matrixWorldNeedsUpdate = true;
  }

  /** World-space emitters leave smoke and shells where they were emitted as the character moves. */
  attachWorldParticles(group: THREE.Group) {
    if (!this.modelGroup) return;
    group.userData.particles = true;
    const parent = this.particleParent(group);
    if (group.parent !== parent) parent.add(group);
    this.modelGroup.updateWorldMatrix(true, false);
    group.matrix.copy(this.modelGroup.matrixWorld).invert().multiply(SOURCE_TO_VIEWER);
    group.matrixWorldNeedsUpdate = true;
  }

  get parents(): number[] {
    return this.rig?.parents ?? [];
  }

  /** Bind-pose bone-to-model matrices. */
  get bindWorlds(): THREE.Matrix4[] | null {
    return this.rig?.bindWorld ?? null;
  }

  /** The eyes' attachment frame in the current pose (Source space: x forward, y left, z up), or null when the model has none. */
  eyeFrame(out = new THREE.Matrix4()): THREE.Matrix4 | null {
    const att = this.classData?.eyeAttachment;
    const world = att ? this.rig?.boneWorld[att.bone] : undefined;
    if (!att || !world) return null;
    const l = att.local;
    const local = new THREE.Matrix4().set(l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8], l[9], l[10], l[11], 0, 0, 0, 1);
    return out.multiplyMatrices(world, local);
  }

  private bindLocalQuats: THREE.Quaternion[] | null = null;

  /** The local rotation of every bone in the model's bind pose. */
  private bindLocal(): THREE.Quaternion[] {
    if (this.bindLocalQuats) return this.bindLocalQuats;
    const rig = this.rig!;
    const wq = rig.bindWorld.map((m) => {
      const q = new THREE.Quaternion();
      m.decompose(new THREE.Vector3(), q, new THREE.Vector3());
      return q;
    });
    this.bindLocalQuats = wq.map((q, i) => {
      const p = rig.parents[i];
      return p < 0 ? q.clone() : wq[p].clone().invert().multiply(q);
    });
    return this.bindLocalQuats;
  }

  /** The three bones of a finger (knuckle, middle, tip), -1 where missing. */
  private fingerBones(side: "L" | "R", finger: Finger): number[] {
    const names = this.boneNames.map((n) => n.toLowerCase());
    return [0, 1, 2].map((j) => names.indexOf(boneNameOf(finger, j, side).toLowerCase()));
  }

  private localQuat(bone: number): THREE.Quaternion {
    const cur = this.pose!;
    return new THREE.Quaternion(cur.quat[bone * 4], cur.quat[bone * 4 + 1], cur.quat[bone * 4 + 2], cur.quat[bone * 4 + 3]);
  }

  /** The rotation of a finger joint's hinge for a curl. */
  private hingeQuat(finger: Finger, joint: number, curl: number): THREE.Quaternion {
    return new THREE.Quaternion().setFromAxisAngle(FINGER_AXIS, (curlAngle(finger, joint, curl) * Math.PI) / 180);
  }

  /**
   * The turn of a finger's knuckle beyond its curl (a spread sideways, a twist, the thumb's swing), in the knuckle's own frame, worked
   * out from the current pose: its rotation from the bind pose with the hinge part of the current curl taken off.
   */
  private knuckleSwing(side: "L" | "R", finger: Finger): THREE.Quaternion {
    const bones = this.fingerBones(side, finger);
    if (bones[0] < 0 || !this.pose) return new THREE.Quaternion();
    const bind = this.bindLocal()[bones[0]];
    const hinge = this.hingeQuat(finger, 0, this.getFingerCurl(side, finger));
    return bind.clone().invert().multiply(this.localQuat(bones[0])).multiply(hinge.invert());
  }

  /**
   * The turn of a finger's tip joint beyond its curl, in the joint's own frame (the tip joint's rotation from the bind pose with the
   * hinge part of the current curl taken off): what the tip control's rotation sets.
   */
  tipExtra(side: "L" | "R", finger: Finger): THREE.Quaternion {
    const bone = this.fingerBones(side, finger)[2];
    if (bone < 0 || !this.pose) return new THREE.Quaternion();
    const base = this.bindLocal()[bone].clone().multiply(this.hingeQuat(finger, 2, this.getFingerCurl(side, finger)));
    return base.invert().multiply(this.localQuat(bone));
  }

  /** Sets the turn of a finger's tip joint beyond its curl (see {@link tipExtra}), keeping the rest of the finger as it is. */
  setTipExtra(side: "L" | "R", finger: Finger, extra: THREE.Quaternion) {
    if (!this.pose || !this.rig) return;
    this.writeFinger(side, finger, this.getFingerCurl(side, finger), this.knuckleSwing(side, finger), extra);
    this.refreshPose();
  }

  /** Writes a finger's joint rotations for a curl, a knuckle swing (in the knuckle's frame) and a turn of the tip joint (in its frame). */
  private writeFinger(side: "L" | "R", finger: Finger, curl: number, swing: THREE.Quaternion, extra = new THREE.Quaternion()) {
    const cur = this.pose;
    if (!cur) return;
    const bind = this.bindLocal();
    this.fingerBones(side, finger).forEach((bone, joint) => {
      if (bone < 0) return;
      const q = bind[bone].clone().multiply(joint === 0 ? swing : new THREE.Quaternion()).multiply(this.hingeQuat(finger, joint, curl)).multiply(joint === 2 ? extra : new THREE.Quaternion()).normalize();
      cur.quat.set([q.x, q.y, q.z, q.w], bone * 4);
    });
  }

  /**
   * Sets one finger to a curl (0 open, 1 a tight fist). The result does not depend on the pose the finger was in before: every
   * joint is set to the bind rotation closed about its hinge by that curl. With `keepSwing` the knuckle keeps the turn it has beyond
   * its curl (a spread or twist), and only the curl changes.
   */
  setFingerCurl(side: "L" | "R", finger: Finger, curl: number, keepSwing = false) {
    if (!this.pose || !this.rig) return;
    this.writeFinger(side, finger, curl, keepSwing ? this.knuckleSwing(side, finger) : new THREE.Quaternion(), keepSwing ? this.tipExtra(side, finger) : new THREE.Quaternion());
    this.refreshPose();
  }

  /**
   * The curl (0 open, 1 a tight fist) a finger has in the current pose, read from its middle joint. It is the inverse of
   * {@link setFingerCurl}, so a finger set to a curl reads back as that curl.
   */
  getFingerCurl(side: "L" | "R", finger: Finger): number {
    const bone = this.fingerBones(side, finger)[1];
    if (bone < 0 || !this.pose || !this.rig) return 0;
    const rel = this.bindLocal()[bone].clone().invert().multiply(this.localQuat(bone));
    let angle = 2 * Math.atan2(rel.x * FINGER_AXIS.x + rel.y * FINGER_AXIS.y + rel.z * FINGER_AXIS.z, rel.w);
    if (angle > Math.PI) angle -= 2 * Math.PI;
    if (angle < -Math.PI) angle += 2 * Math.PI;
    return curlFromAngle(finger, 1, (angle * 180) / Math.PI);
  }

  private tipOffsets = new Map<string, THREE.Vector3>();

  /** The fingertip's offset from the tip bone, in the tip bone's own frame (the bone's direction, a bit longer than the last segment). */
  private tipOffset(side: "L" | "R", finger: Finger): THREE.Vector3 {
    const key = `${side}${finger}`;
    let off = this.tipOffsets.get(key);
    if (!off) {
      const bones = this.fingerBones(side, finger);
      off = new THREE.Vector3(0, 1, 0);
      const bind = this.rig?.bindWorld;
      if (bind && bones[1] >= 0 && bones[2] >= 0) {
        const p1 = new THREE.Vector3().setFromMatrixPosition(bind[bones[1]]);
        const p2 = new THREE.Vector3().setFromMatrixPosition(bind[bones[2]]);
        const q2 = new THREE.Quaternion();
        bind[bones[2]].decompose(new THREE.Vector3(), q2, new THREE.Vector3());
        const d = p2.sub(p1);
        off = d.clone().multiplyScalar(0.8).applyQuaternion(q2.invert());
      }
      this.tipOffsets.set(key, off);
    }
    return off;
  }

  /** The direction the fingertip points in the tip bone's own frame (unit length): the way the last segment runs. */
  fingerTipDirection(side: "L" | "R", finger: Finger): THREE.Vector3 {
    return this.tipOffset(side, finger).clone().normalize();
  }

  /** Where a finger's tip is in the current pose (model space), or null without the bones. */
  fingerTip(side: "L" | "R", finger: Finger, out = new THREE.Vector3()): THREE.Vector3 | null {
    const bone = this.fingerBones(side, finger)[2];
    const worlds = this.rig?.boneWorld;
    if (bone < 0 || !worlds) return null;
    return out.copy(this.tipOffset(side, finger)).applyMatrix4(worlds[bone]);
  }

  /** The frame of a finger's parent (the hand): where the finger is attached. */
  fingerHandFrame(side: "L" | "R", finger: Finger): THREE.Matrix4 | null {
    const base = this.fingerBones(side, finger)[0];
    const parent = base >= 0 ? this.rig?.parents[base] ?? -1 : -1;
    return parent >= 0 ? this.rig!.boneWorld[parent] : null;
  }

  /** The tip position (model space) of a finger for a curl and a knuckle swing, by walking the chain from the hand. */
  private tipFor(side: "L" | "R", finger: Finger, curl: number, swing: THREE.Quaternion, hand: THREE.Matrix4, extra: THREE.Quaternion): THREE.Vector3 {
    const bones = this.fingerBones(side, finger);
    const cur = this.pose!;
    const bind = this.bindLocal();
    const m = hand.clone();
    const local = new THREE.Matrix4();
    const one = new THREE.Vector3(1, 1, 1);
    bones.forEach((bone, joint) => {
      const q = bind[bone].clone().multiply(joint === 0 ? swing : new THREE.Quaternion()).multiply(this.hingeQuat(finger, joint, curl)).multiply(joint === 2 ? extra : new THREE.Quaternion());
      local.compose(new THREE.Vector3(cur.pos[bone * 3], cur.pos[bone * 3 + 1], cur.pos[bone * 3 + 2]), q, cur.scale ? new THREE.Vector3().fromArray(cur.scale,bone*3) : one);
      m.multiply(local);
    });
    return this.tipOffset(side, finger).clone().applyMatrix4(m);
  }

  /**
   * Moves a finger so its tip reaches `target` (model space), or comes as close as the finger can. A finger is a flat chain: its
   * joints bend together (the curl, with the fixed relation between the joints the measured ranges give) and the knuckle can spread it
   * sideways. Both are searched for the closest tip, within the ranges the game's animations use.
   */
  solveFingerTip(side: "L" | "R", finger: Finger, target: THREE.Vector3) {
    const bones = this.fingerBones(side, finger);
    const hand = this.fingerHandFrame(side, finger);
    if (!this.pose || !this.rig || !hand || bones.some((b) => b < 0)) return;
    const base = this.knuckleSwing(side, finger);
    const extra = this.tipExtra(side, finger);
    const spreadQ = new THREE.Quaternion();
    const baseSpread = (2 * Math.atan2(base.x * SPREAD_AXIS.x + base.y * SPREAD_AXIS.y + base.z * SPREAD_AXIS.z, base.w) * 180) / Math.PI;
    const wrap = (d: number) => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);
    const maxSpread = finger === "thumb" ? 60 : 35;
    const rad = Math.PI / 180;
    const cost = (curl: number, spread: number) => {
      spreadQ.copy(base).multiply(new THREE.Quaternion().setFromAxisAngle(SPREAD_AXIS, spread * rad));
      return this.tipFor(side, finger, curl, spreadQ, hand, extra).distanceToSquared(target);
    };
    let best = { c: this.getFingerCurl(side, finger), s: 0, d: Infinity };
    const search = (c0: number, c1: number, cStep: number, s0: number, s1: number, sStep: number) => {
      for (let s = s0; s <= s1 + 1e-9; s += sStep) {
        if (Math.abs(wrap(baseSpread) + s) > maxSpread) continue;
        for (let c = c0; c <= c1 + 1e-9; c += cStep) {
          const d = cost(c, s);
          if (d < best.d) best = { c, s, d };
        }
      }
    };
    search(MIN_CURL, MAX_CURL, 0.05, -maxSpread - 20, maxSpread + 20, 5);
    search(Math.max(MIN_CURL, best.c - 0.06), Math.min(MAX_CURL, best.c + 0.06), 0.01, best.s - 6, best.s + 6, 1);
    spreadQ.copy(base).multiply(new THREE.Quaternion().setFromAxisAngle(SPREAD_AXIS, best.s * rad));
    this.writeFinger(side, finger, best.c, spreadQ, extra);
    this.refreshPose();
  }

  /** Puts a hand's fingers (both hands without `side`) back to the pose posing started from (undoable). */
  resetFingers(side?: "L" | "R") {
    const cur = this.pose;
    const base = this.poseBase;
    if (!cur || !base) return;
    this.poseHistory.record(cur);
    const names = this.boneNames.map((n) => n.toLowerCase());
    for (const sd of side ? [side] : (["L", "R"] as const)) {
      for (const finger of FINGERS) {
        for (let joint = 0; joint < 3; joint++) {
          const bone = names.indexOf(boneNameOf(finger, joint, sd).toLowerCase());
          if (bone < 0) continue;
          cur.quat.set(base.quat.subarray(bone * 4, bone * 4 + 4), bone * 4);
        }
      }
    }
    this.refreshPose();
  }

  /** The index of a finger's first (knuckle) bone, or -1. */
  fingerBase(side: "L" | "R", finger: Finger): number {
    return this.boneNames.map((n) => n.toLowerCase()).indexOf(boneNameOf(finger, 0, side).toLowerCase());
  }

  /** Whether the skeleton has the finger bones (they are what the hand controls drive). */
  hasFingers(side: "L" | "R"): boolean {
    const names = new Set(this.boneNames.map((n) => n.toLowerCase()));
    return FINGERS.every((f) => names.has(boneNameOf(f, 1, side).toLowerCase()));
  }

  /** The pose being edited (live arrays), or null. */
  get pose(): PoseData | null {
    if (!this.isPosing || !this.poseClip) return null;
    this.poseClip.scale ??= new Float32Array(this.poseClip.pos.length).fill(1);
    return { pos: this.poseClip.pos, quat: this.poseClip.quat, scale: this.poseClip.scale };
  }

  /** A detached copy of an edited or held custom pose for scene saving and duplication. */
  snapshotCustomPose(): PoseData | null {
    return this.isPosing || this.holdsPose ? this.snapshotPose() : null;
  }

  /** The local pose of every bone at the current frame of what the character plays (null without an animation). */
  snapshotPose(): PoseData | null {
    const clip = this.playback.clip;
    if (!clip || !this.rig || clip.numBones !== this.rig.boneWorld.length) return null;
    return sampleClip(clip, this.playback.frame());
  }

  /** Freezes the current frame of the playing animation into an editable pose. False when there is no animation to take it from. */
  beginPose(): boolean {
    const clip = this.playback.clip;
    if (!this.rig) return false;
    if (clip && clip.numBones === this.rig.boneWorld.length) {
      this.startPose(sampleClip(clip, this.playback.frame()));
      return true;
    }
    // no animation (the bind pose is showing): the pose starts from the bind pose
    const bind = this.bindPose();
    if (!bind) return false;
    this.startPose(bind);
    return true;
  }

  /** The local pose of every bone in the model's bind (reference) pose. */
  bindPose(): PoseData | null {
    const rig = this.rig;
    if (!rig) return null;
    const n = rig.bindWorld.length;
    const out: PoseData = { pos: new Float32Array(n * 3), quat: new Float32Array(n * 4) };
    const local = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const parent = rig.parents[i];
      if (parent < 0) local.copy(rig.bindWorld[i]);
      else local.copy(rig.bindWorld[parent]).invert().multiply(rig.bindWorld[i]);
      local.decompose(p, q, sc);
      out.pos.set([p.x, p.y, p.z], i * 3);
      out.quat.set([q.x, q.y, q.z, q.w], i * 4);
    }
    return out;
  }

  /** Puts a pose on the character: it becomes the editable pose (as an undoable edit when already posing). */
  usePose(p: PoseData) {
    if (!this.rig || p.pos.length !== this.rig.boneWorld.length * 3) return;
    const cur = this.pose;
    if (!cur) {
      this.startPose(clonePose(p));
      return;
    }
    this.poseHistory.record(cur);
    cur.pos.set(p.pos);
    cur.quat.set(p.quat);
    cur.scale!.set(p.scale ?? new Float32Array(cur.pos.length).fill(1));
    this.refreshPose();
  }

  private startPose(p: PoseData) {
    this.poseBase = clonePose(p);
    this.poseHistory.clear();
    this.poseClip = poseToClip(clonePose(p));
    this.playback.clip = this.poseClip;
    this.playback.time = 0;
    this.playback.playing = false;
    this.refreshPose();
  }

  /**
   * Leaves pose mode. The character keeps showing the pose, paused, until the caller puts an animation back ({@link holdsPose}).
   * `keep` false forgets the pose (the caller is about to play something else).
   */
  endPose(keep = true) {
    this.heldClip = keep ? this.poseClip : null;
    this.poseClip = null;
    this.poseBase = null;
    this.poseHistory.clear();
  }

  /** True while a custom pose that is no longer being edited is what the character shows. */
  get holdsPose(): boolean {
    return !this.isPosing && this.heldClip !== null && this.playback.clip === this.heldClip;
  }

  private reactionHidden = false;
  private listHidden = false;
  /** Seen from its own eyes (the first-person camera): its model is not drawn, so the view is not from inside its head. */
  private firstPersonHidden = false;
  /**
   * For the shadows only (seen from its own eyes): the body and what it wears put back for a shadow pass (`cast` true) and hidden again
   * after, as the game draws the local player's shadow in first person while not drawing him; or, for the viewmodel, its whole model left out
   * of the pass (`cast` false), as the game's viewmodel casts none. Nothing else changes.
   */
  shadowPass(cast: boolean) {
    if (this.id === -1) { if (this.modelGroup) this.modelGroup.visible = !cast ? false : !(this.reactionHidden || this.listHidden || this.tauntBodyHidden); return; }
    if (!this.firstPersonHidden) return;
    for (const g of [this.classGroup, this.cosmeticGroup, this.helperGroup]) if (g) g.visible = cast && (g !== this.classGroup || this.shownRegions.size > 0);
  }
  setFirstPersonHidden(hidden: boolean) { if (this.firstPersonHidden !== hidden) { this.firstPersonHidden = hidden; this.syncHidden(); } }
  /** Where a player steered in Play mode aims (its view: yaw as the character's, pitch in degrees, up positive); null when not steered. */
  aimView: { yaw: number; pitch: number } | null = null;
  /** Where Play mode has the player now, ahead of the pose shown (the first-person camera follows this, smooth as the movement); null: not played. */
  livePlace: THREE.Vector3 | null = null;
  /** How fast the player moves across the ground (units / s), for the viewmodel's bob. */
  liveSpeed = 0;
  /** How high a class's eyes are over its feet in the game (the first-person camera's height, standing); null: not a class (its face is used). */
  viewHeight: number | null = null;
  /**
   * Whether a prop is a physics prop in Play mode (falls, is shot and knocked about): true always (even one its model gives no mass, or
   * one too heavy to move), false never; undefined: by its model (its .phy's mass), as before.
   */
  physics: boolean | undefined = undefined;
  /** Crouched (Play mode): the first-person camera is at the crouched eye height. */
  crouched = false;
  /**
   * Play mode on a map: how far the view is down toward the ducked eyes (the game's SetDuckedEyeOffset fraction; null when the game's
   * movement does not move it), and whether the feet are on the ground (for the view's smoothing up and down steps).
   */
  liveDuck: number | null = null;
  liveOnGround = false;
  /** The taunt prop out of sight (play mode: it is out only while the taunt plays). */
  private propHidden = false;
  /** The taunt prop's scene is over for now (see poseProp). */
  private propOver = false;
  /** The taunt prop's own clock (play mode's taunt; null: the class animation's). */
  private propTime: number | null = null;
  /** The character made invisible by its taunt (see setTauntHidden). */
  private tauntBodyHidden = false;
  /**
   * He is dead (a ragdoll, or burst): his taunt props are gone, the one he held in his weapon's place and the separate one (tf_taunt_prop):
   * C_TFRagdoll copies his wearables only, and the taunt prop entity goes with the taunt.
   */
  private tauntPropsGone = false;
  setTauntPropsGone(gone: boolean) {
    if (this.tauntPropsGone === gone) return;
    this.tauntPropsGone = gone;
    this.applyHeldHidden();
    this.syncHidden();
  }
  private syncHidden() {
    const hidden = this.reactionHidden || this.listHidden || this.firstPersonHidden;
    // (seen from its own eyes the body and what it wears are not drawn, but its weapon's effects are: the muzzle flash, the flames,
    // the smoke; they hang under the model's group. A taunt's invisibility hides it all.)
    if (this.modelGroup) this.modelGroup.visible = !(this.reactionHidden || this.listHidden || this.tauntBodyHidden);
    for (const g of [this.classGroup, this.cosmeticGroup, this.helperGroup]) if (g) g.visible = !this.firstPersonHidden && (g !== this.classGroup || this.shownRegions.size > 0);
    if (this.fpParticles) this.fpParticles.visible = !this.firstPersonHidden;
    if (this.prop) this.prop.group.visible = !hidden && !this.propHidden && !this.propOver && !this.tauntPropsGone;
    this.changed = true;
  }
  /** Play mode's taunt: the prop shown at a time of its scene, or put away (null). */
  setPropTime(time: number | null) {
    this.propTime = time;
    this.propHidden = time === null;
    this.syncHidden();
  }
  /** Back to the prop following the class animation, in sight. */
  clearPropTime() {
    this.propTime = null;
    this.propHidden = false;
    this.syncHidden();
  }
  setReactionHidden(hidden: boolean) { this.reactionHidden = hidden; this.syncHidden(); }
  /**
   * The worn items (not the held weapon): each one's model, skin, item, its place in the worn list and the class bone its root follows,
   * for the ones that fall off when he dies (C_TFPlayer::DropWearable).
   */
  wornItems(): { data: ModelData; skin: number; itemId?: number; index: number; root: number; classBone: number }[] {
    return this.cosmeticList.flatMap((c, index) => {
      const worn = this.cosmetics[index];
      if (c.weapon || !worn) return [];
      const root = c.data.bones.findIndex((b) => b.parent < 0);
      const classBone = root >= 0 ? worn.map[root] : -1;
      return classBone >= 0 ? [{ data: c.data, skin: c.skin, itemId: c.itemId, index, root, classBone }] : [];
    });
  }
  /**
   * A worn item as it is on him now, to be made a model of its own (detached): its model, its skin, and its bones' pose (each bone in its
   * parent's space, the root in the model's: what that model, placed where he is, shows as the item on him). Null: not worn.
   */
  wornItemPose(itemId: number): { path: string; skin: number; pose: PoseData } | null {
    const index = this.cosmeticList.findIndex((c) => c.itemId === itemId && !c.weapon);
    const c = this.cosmeticList[index], worn = this.cosmetics[index];
    if (!c || !worn) return null;
    const world = worn.rig.boneWorld, bones = c.data.bones;
    const pos = new Float32Array(world.length * 3), quat = new Float32Array(world.length * 4);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), local = new THREE.Matrix4();
    world.forEach((m, i) => {
      const parent = bones[i]?.parent ?? -1;
      local.copy(parent >= 0 ? world[parent] : new THREE.Matrix4()).invert().multiply(m).decompose(p, q, s);
      p.toArray(pos, i * 3);
      q.toArray(quat, i * 4);
    });
    return { path: c.data.path, skin: c.skin, pose: { pos, quat } };
  }
  /** The held weapon of an item as it is on him (its model, skin, place in the list, root and the class bone it follows), for it to fall off. */
  heldItem(itemId: number): { data: ModelData; skin: number; itemId?: number; index: number; root: number; classBone: number } | null {
    const index = this.cosmeticList.findIndex((c) => c.weapon && c.itemId === itemId);
    const c = this.cosmeticList[index], worn = this.cosmetics[index];
    if (!c || !worn) return null;
    const root = c.data.bones.findIndex((b) => b.parent < 0);
    const classBone = root >= 0 ? worn.map[root] : -1;
    return classBone >= 0 ? { data: c.data, skin: c.skin, itemId: c.itemId, index, root, classBone } : null;
  }
  /** The items fallen off him (their places in the list), none: all on him. */
  droppedItems: ReadonlySet<number> | null = null;
  /** Worn items no longer drawn on him (by their place in the worn list): fallen off (null: all drawn again). */
  setDroppedItems(indices: ReadonlySet<number> | null) {
    this.droppedItems = indices;
    this.cosmeticGroup?.traverse((o) => {
      const slot = o.userData.cosmeticSlot as number | undefined;
      if (slot) o.visible = !indices?.has(slot - 1);
    });
    // (what is held keeps its own rules: put away, or a taunt prop gone with its owner)
    this.applyHeldHidden();
  }
  /** Hidden from the scene list (the eye of the hierarchy): not drawn, not cast as a shadow, not clickable. */
  setListHidden(hidden: boolean) { this.listHidden = hidden; this.syncHidden(); }
  get hiddenInList(): boolean { return this.listHidden; }

  /** How many bones its skeleton has (0 before its model). */
  get boneCount(): number { return this.rig?.boneWorld.length ?? 0; }
  /** True while a controller (play mode) feeds the character a new pose every frame. */
  get isLive(): boolean {
    return this.liveClip !== null && this.playback.clip === this.liveClip;
  }

  /** Shows a pose computed by a controller; unlike {@link usePose} it is not an edit (no undo history). */
  setLive(p: PoseData) {
    if (!this.rig || p.pos.length !== this.rig.boneWorld.length * 3) return;
    if (!this.liveClip || this.liveClip.numBones !== p.pos.length / 3 || this.playback.clip !== this.liveClip) {
      this.liveClip = poseToClip(clonePose(p));
      this.playback.clip = this.liveClip;
      this.playback.time = 0;
      this.playback.playing = false;
    } else {
      (this.liveClip.pos as Float32Array).set(p.pos);
      (this.liveClip.quat as Float32Array).set(p.quat);
    }
    this.posedTime = NaN;
    this.poseBones();
    this.changed = true;
  }

  /** Stops the live pose; the caller puts an animation back. */
  endLive() {
    this.liveClip = null;
  }

  /** Call before an edit (a drag, a reset) so it can be undone. */
  recordUndo() {
    const cur = this.pose;
    if (cur) this.poseHistory.record(cur);
  }

  /** Drops the undo step recorded for an edit that was cancelled. */
  discardUndo() {
    this.poseHistory.discard();
  }

  get canUndo(): boolean {
    return this.isPosing && this.poseHistory.canUndo;
  }

  get canRedo(): boolean {
    return this.isPosing && this.poseHistory.canRedo;
  }

  undoPose(): boolean {
    return this.stepHistory((cur) => this.poseHistory.undo(cur));
  }

  redoPose(): boolean {
    return this.stepHistory((cur) => this.poseHistory.redo(cur));
  }

  private stepHistory(step: (cur: PoseData) => PoseData | null): boolean {
    const cur = this.pose;
    if (!cur) return false;
    const p = step(clonePose(cur));
    if (!p) return false;
    cur.pos.set(p.pos);
    cur.quat.set(p.quat);
    cur.scale!.set(p.scale ?? new Float32Array(cur.pos.length).fill(1));
    this.refreshPose();
    return true;
  }

  /** Turns a bone: sets its local rotation. */
  setBoneQuat(bone: number, q: THREE.Quaternion) {
    const cur = this.pose;
    if (!cur) return;
    cur.quat.set([q.x, q.y, q.z, q.w], bone * 4);
    this.refreshPose();
  }

  /** Moves a bone: sets its local position. */
  setBoneScale(bone: number, scale: THREE.Vector3) {
    const cur = this.pose;
    if (!cur || bone < 0 || bone >= cur.pos.length / 3) return;
    cur.scale!.set(scale.clone().clampScalar(.01, 100).toArray(), bone * 3);
    this.refreshPose();
  }

  setBonePos(bone: number, x: number, y: number, z: number) {
    const cur = this.pose;
    if (!cur) return;
    cur.pos.set([x, y, z], bone * 3);
    this.refreshPose();
  }

  /** Puts one bone back to the pose posing started from (undoable). */
  resetBone(bone: number) {
    const cur = this.pose;
    const base = this.poseBase;
    if (!cur || !base) return;
    this.poseHistory.record(cur);
    cur.pos.set(base.pos.subarray(bone * 3, bone * 3 + 3), bone * 3);
    cur.quat.set(base.quat.subarray(bone * 4, bone * 4 + 4), bone * 4);
    cur.scale!.set(base.scale?.subarray(bone * 3, bone * 3 + 3) ?? [1, 1, 1], bone * 3);
    this.refreshPose();
  }

  /** Puts the position and / or the rotation of some bones back to the pose posing started from, as one undoable edit. */
  resetBones(bones: number[], position: boolean, rotation: boolean) {
    const cur = this.pose;
    const base = this.poseBase;
    if (!cur || !base || bones.length === 0) return;
    this.poseHistory.record(cur);
    for (const bone of bones) {
      if (position) cur.pos.set(base.pos.subarray(bone * 3, bone * 3 + 3), bone * 3);
      if (rotation) cur.quat.set(base.quat.subarray(bone * 4, bone * 4 + 4), bone * 4);
    }
    this.refreshPose();
  }

  /** Puts the whole pose back to where posing started (undoable). */
  resetPose() {
    const cur = this.pose;
    const base = this.poseBase;
    if (!cur || !base) return;
    this.poseHistory.record(cur);
    cur.pos.set(base.pos);
    cur.quat.set(base.quat);
    cur.scale!.set(base.scale ?? new Float32Array(cur.pos.length).fill(1));
    this.refreshPose();
  }

  /** Re-poses the bones from the edited arrays. */
  private refreshPose() {
    this.posedTime = NaN;
    this.poseBones();
    this.changed = true;
  }

  /** The item a cosmetic slot number (see `meshes()`' userData) belongs to. */
  cosmeticItemAt(slot: number): number | null {
    return this.cosmeticList[slot - 1]?.itemId ?? null;
  }

  /** Every mesh of the character (class, cosmetics and a separate prop). */
  /**
   * The character's meshes. Its particle effects' meshes are left out unless `particles`: they are instanced sprite batches, so a pass that
   * draws the character flat (the selection outline, picking, the click flash) would draw one plain quad of each where the effect is
   * rooted, a square on the floor that never moved.
   */
  meshes(particles = false): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    if (this.listHidden) return out;
    const add = (root: THREE.Object3D | null | undefined) => {
      const walk = (o: THREE.Object3D) => {
        if (!particles && o.userData.particles) return;
        if (o instanceof THREE.Mesh) out.push(o);
        for (const c of o.children) walk(c);
      };
      if (root) walk(root);
    };
    add(this.modelGroup);
    add(this.prop?.group);
    return out;
  }

  setWireframe(on: boolean) {
    const apply = (root: THREE.Object3D | null | undefined) =>
      root?.traverse((o) => {
        if (o instanceof THREE.Mesh) (o.material as THREE.ShaderMaterial).wireframe = on;
      });
    apply(this.modelGroup);
    apply(this.prop?.group);
  }

  /** Jiggle bones that are simulated (not merged into the class skeleton) keep moving even in a still pose, and so do items that play an animation of their own. */
  private get hasJiggle(): boolean {
    return (this.ctx.jiggle() && this.cosmetics.some((c) => c.jiggles.some(Boolean))) || this.cosmetics.some((c) => c.loop);
  }

  /** The group for drawings in the character's own space (null until it has a model). */
  get helpers(): THREE.Group | null {
    return this.helperGroup;
  }

  /**
   * Where an extra bone of a cosmetic (one the class lacks) is meant to be: its parent's current pose with its bind offset, the pose a jiggle
   * bone's physics is driven from. In the character's own space; null when there is no such bone.
   */
  cosmeticBoneGoal(name: string, out = new THREE.Matrix4(), aimHandle = false): THREE.Matrix4 | null {
    const lower = name.toLowerCase();
    for (const c of this.cosmetics) {
      const i = c.bones.findIndex((b, k) => b.name.toLowerCase() === lower && c.map[k] < 0);
      if (i < 0) continue;
      const parent = c.rig.parents[i];
      if (parent >= 0) out.multiplyMatrices(c.rig.boneWorld[parent], c.bindLocal[i]);
      else out.copy(c.rig.bindWorld[i]);
      // `aimHandle` (the gizmo) follows the override pose, so the handle stays on the bone you posed. The helper (aimHandle false) stays on
      // the animated goal so the constraint cone is the fixed reference the posed bone sits within.
      const aim = this.boneAims.get(lower);
      if (aimHandle && this.boneOverride.has(lower) && aim && !isIdentityTurn(aim)) turnedWorld(out, aim, out);
      return out;
    }
    return null;
  }

  /** The JiggleParams of a worn cosmetic's simulated jiggle bone, for clamping an aim to its limits; null when the bone has none. */
  private jiggleParamsOf(lower: string): JiggleParams | null {
    for (const [slot, c] of this.cosmetics.entries()) {
      const data = this.cosmeticList[slot]?.data;
      if (!data) continue;
      const i = c.bones.findIndex((b, k) => b.name.toLowerCase() === lower && c.map[k] < 0);
      if (i >= 0 && data.bones[i]?.jiggle) return data.bones[i].jiggle!;
    }
    return null;
  }

  /** Whether a jiggle bone's rotation is overridden by hand (posed, held). */
  boneOverridden(name: string): boolean {
    return this.boneOverride.has(name.toLowerCase());
  }

  /** Takes a jiggle bone's pose over (or hands it back to the animation). Off also drops its aim. */
  setBoneOverride(name: string, on: boolean) {
    const lower = name.toLowerCase();
    if (on) this.boneOverride.add(lower);
    else { this.boneOverride.delete(lower); this.boneAims.delete(lower); }
    this.updateCosmetics();
    this.changed = true;
  }

  /** The manual aim held on an overridden jiggle bone (a turn about its own axes, degrees), or no turn. */
  boneAim(name: string): BoneTurn {
    return this.boneAims.get(name.toLowerCase()) ?? [0, 0, 0];
  }

  /** Aims an overridden jiggle bone by hand; the aim is clamped to the bone's limits. Re-poses the cosmetics so the change shows at once. */
  setBoneAim(name: string, turn: BoneTurn | null) {
    const lower = name.toLowerCase();
    if (turn && !isIdentityTurn(turn)) {
      const params = this.jiggleParamsOf(lower);
      this.boneAims.set(lower, params ? clampAimToLimits(params, turn) : turn);
    } else this.boneAims.delete(lower);
    this.updateCosmetics();
    this.changed = true;
  }

  /**
   * The cosmetic meshes that carry a source material, for the live paint chart to re-skin per paint. `skins` is each mesh's material
   * per skin family (null where that skin's material is not loaded: the mesh's own is used then).
   */
  /** The models it wears, without what else hangs off the character (particle effects, helpers): what a picture is framed on. */
  wornMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    this.cosmeticGroup?.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
    return out;
  }

  /** Whether a mesh is of the animated prop of a taunt (what the character holds in it). */
  isPropMesh(mesh: THREE.Object3D): boolean {
    for (let o: THREE.Object3D | null = mesh; o; o = o.parent) if (o === this.prop?.group) return true;
    return false;
  }

  /** The held weapon's war paint skin (its base texture), or null for its own. */
  private heldSkin: THREE.Texture | null = null;
  /** The war paints' skins of the worn cosmetics made to take one (by item id). */
  private readonly cosmeticSkins = new Map<number, THREE.Texture>();
  /** Paints a worn cosmetic made to take a war paint (the Yeti Park Hardhat) with its skin, or takes it off with null. */
  setCosmeticSkin(itemId: number, skin: THREE.Texture | null) {
    if ((this.cosmeticSkins.get(itemId) ?? null) === skin) return;
    if (skin) this.cosmeticSkins.set(itemId, skin); else this.cosmeticSkins.delete(itemId);
    this.cosmeticGroup?.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh) || this.isHeldMesh(o)) return;
      if (this.cosmeticList[(o.userData.cosmeticSlot ?? 0) - 1]?.itemId !== itemId) return;
      const source = o.userData.source as { warPaint?: THREE.Texture | null } | undefined;
      if (source) source.warPaint = skin;
    });
    this.applyConditions();
  }
  /**
   * Paints the held weapon with a war paint's skin (see warPaintCompositor.ts), or takes it off with null. It stays on through the
   * conditions and is given to the held weapon when the worn items are made again (the caller drops it when the weapon changes).
   */
  setHeldSkin(skin: THREE.Texture | null) {
    if (skin === this.heldSkin) return;
    this.heldSkin = skin;
    this.cosmeticGroup?.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh) || !this.isHeldMesh(o)) return;
      const source = o.userData.source as { warPaint?: THREE.Texture | null } | undefined;
      if (source) source.warPaint = skin;
    });
    this.applyConditions();
  }
  get heldWarPaint(): THREE.Texture | null {
    return this.heldSkin;
  }

  /** Whether a mesh is of the weapon the character holds (a cosmetic slot that is the held weapon). */
  isHeldMesh(mesh: THREE.Object3D): boolean {
    const slot = mesh.userData?.cosmeticSlot as number | undefined;
    return !!slot && this.cosmeticList[slot - 1]?.weapon === true;
  }

  cosmeticMeshes(itemId?: number): { mesh: THREE.Mesh; data: MaterialData | null; skins: (MaterialData | null)[] }[] {
    const out: { mesh: THREE.Mesh; data: MaterialData | null; skins: (MaterialData | null)[] }[] = [];
    this.cosmeticGroup?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const src = mesh.userData?.source as { data: MaterialData | null; skins?: string[]; base?: string } | undefined;
      if (!mesh.isMesh || !src) return;
      // with an item named, only that item's models (its slot in the worn list)
      if (itemId !== undefined && this.cosmeticList[(mesh.userData.cosmeticSlot ?? 0) - 1]?.itemId !== itemId) return;
      const skins = (src.skins ?? []).map((path) => this.materials.get(path) ?? null);
      out.push({ mesh, data: src.data, skins });
    });
    return out;
  }

  /**
   * The simulated jiggle bones of the worn cosmetics (those not merged into the class skeleton), with the parameters the simulation runs.
   * Read-only; for the inspector. `cosmetics` and `cosmeticList` share their index, and `c.jiggles[i]` lines up with `data.bones[i]`.
   */
  simulatedJiggleBones(): { name: string; params: JiggleParams }[] {
    const out: { name: string; params: JiggleParams }[] = [];
    this.cosmetics.forEach((c, slot) => {
      const data = this.cosmeticList[slot]?.data;
      if (!data) return;
      c.jiggles.forEach((j, i) => { if (j && data.bones[i]?.jiggle) out.push({ name: data.bones[i].name, params: data.bones[i].jiggle! }); });
    });
    return out;
  }

  /** Writes each cosmetic's bone transforms from the class skeleton (bonemerge). */
  /** Source's minigun rotates its weapon-only barrel bone procedurally around local Z. */
  setWeaponBarrel(angle: number | null) {
    this.weaponBarrelAngle = angle;
    this.updateCosmetics();
    this.changed = true;
  }

  /**
   * The viewmodel: what its weapon has that does not hang from the arms (a bone chain none of whose bones the arms have, the Thermal
   * Thruster's tank and thrusters, which ride the player's back) is not drawn there; only what is merged onto the hands shows.
   */
  hideUnmergedRoots = false;
  /**
   * Where the character's jiggle bones swing in the world (the rigid part of its placement, without the viewmodel's squeeze): their
   * simulation runs there, as the game's does (CJiggleBones::BuildJiggleTransformations works on world-space bone matrices), so the
   * player's moving and turning sets them swinging; null: in the character's own space.
   */
  jiggleWorld: THREE.Matrix4 | null = null;
  private readonly jiggleDown = new THREE.Vector3(0, -1, 0);

  /** A jiggle bone's step: in the world when the character has its place there (jiggleWorld), else in its own space. */
  private jiggleStep(j: JiggleBone, now: number, goal: THREE.Matrix4): THREE.Matrix4 {
    const gravity = this.playback.clip ? this.gravitySource : this.gravityBind;
    if (!this.jiggleWorld) return j.update(now, goal, gravity);
    _jigFrame.copy(this.jiggleWorld);
    if (this.playback.clip) _jigFrame.multiply(SOURCE_TO_VIEWER);
    const out = j.update(now, _jigGoal.multiplyMatrices(_jigFrame, goal), this.jiggleDown);
    return out.premultiply(_jigFrame.invert());
  }

  updateCosmetics() {
    if (!this.rig) return;
    const classWorld = this.rig.boneWorld;
    const jiggleOn = this.ctx.jiggle();
    const now = performance.now() / 1000;
    for (const c of this.cosmetics) {
      const world = c.rig.boneWorld;
      for (let i = 0; i < world.length; i++) {
        const j = c.map[i];
        if (this.weaponBarrelAngle !== null && c.bones[i].name.toLowerCase() === "barrel" && j < 0) {
          const bind = c.bindLocal[i].elements;
          _cosLocal.makeRotationZ(this.weaponBarrelAngle).setPosition(bind[12], bind[13], bind[14]);
          if (c.rig.parents[i] >= 0) world[i].multiplyMatrices(world[c.rig.parents[i]], _cosLocal);
          else world[i].copy(_cosLocal);
        } else if (j >= 0 && j < classWorld.length && c.attach?.roots.has(i)) {
          // a root at an attachment: the attachment's frame, then the root's own pose under it (its idle's, else its bind pose)
          world[i].copy(classWorld[j]).multiply(c.attach.local);
          if (c.own) {
            const p = c.own;
            p.time = c.loop ? c.clock : 0;
            world[i].multiply(ownLocal(p.clip!, p.frame(), i, _cosLocal));
          } else world[i].multiply(c.bindLocal[i]);
        } else if (j >= 0 && j < classWorld.length) {
          world[i].copy(classWorld[j]); // merged bone: identical transform
        } else if (c.taunt && this.taunting && this.playback.clip) {
          // the item's own animation of the taunt, from the taunt's start (the Infernal Orchestrina's drum turns while the Pyro taunts)
          const p = c.taunt;
          p.time = this.playback.time;
          p.loopAll = this.playback.loopAll;
          const local = ownLocal(p.clip!, p.frame(), i, _cosLocal);
          if (c.rig.parents[i] >= 0) world[i].multiplyMatrices(world[c.rig.parents[i]], local);
          else world[i].copy(local);
        } else if (c.build) {
          // the item held in its building pose (the Hotrod's mask down over the Engineer's face)
          const p = c.build;
          p.time = 0;
          const local = ownLocal(p.clip!, p.frame(), i, _cosLocal);
          if (c.rig.parents[i] >= 0) world[i].multiplyMatrices(world[c.rig.parents[i]], local);
          else world[i].copy(local);
        } else if (c.own && (c.loop || c.idle || this.playback.clip || c.own.clip!.frames <= 1)) {
          // extra bone of a model with its own animation (the tank's tracks): the clip's local transform under the parent
          const p = c.own;
          p.time = c.loop ? c.clock : c.idle ? 0 : this.playback.time;
          p.loopAll = c.loop || this.playback.loopAll;
          const local = ownLocal(p.clip!, p.frame(), i, _cosLocal);
          if (c.rig.parents[i] >= 0) world[i].multiplyMatrices(world[c.rig.parents[i]], local);
          else world[i].copy(local);
          // (a jiggle bone swings about where the item's own animation puts it, or is posed by hand there)
          if (c.rig.parents[i] >= 0 && c.jiggles[i]) {
            const lower = c.bones[i].name.toLowerCase();
            if (this.boneOverride.has(lower)) {
              const aim = this.boneAims.get(lower);
              if (aim && !isIdentityTurn(aim)) turnedWorld(world[i], aim, world[i]);
            } else if (jiggleOn) world[i].copy(this.jiggleStep(c.jiggles[i]!, now, world[i]));
          }
        } else if (c.rig.parents[i] >= 0) {
          world[i].multiplyMatrices(world[c.rig.parents[i]], c.bindLocal[i]); // extra bone: follow the parent (the goal)
          const lower = c.bones[i].name.toLowerCase();
          if (this.boneOverride.has(lower)) {
            // overridden: the bone is posed by hand (its aim is already clamped to the limits) and held: the simulation does not run
            const aim = this.boneAims.get(lower);
            if (aim && !isIdentityTurn(aim)) turnedWorld(world[i], aim, world[i]);
          } else {
            const jiggle = jiggleOn ? c.jiggles[i] : null;
            if (jiggle) world[i].copy(this.jiggleStep(jiggle, now, world[i]));
          }
        } else {
          world[i].copy(c.rig.bindWorld[i]);
        }
        // (on the viewmodel: a chain from an unmerged root with no merged bone above it is folded away)
        if (this.hideUnmergedRoots && j < 0) {
          let k = i, loose = true;
          while (k >= 0) { if (c.map[k] >= 0) { loose = false; break; } k = c.rig.parents[k]; }
          if (loose && c.map.some((m) => m >= 0)) world[i].makeScale(0, 0, 0).setPosition(new THREE.Vector3().setFromMatrixPosition(world[i]));
        }
        c.bones[i].matrixWorld.copy(world[i]);
      }
    }
  }

  /** Plays a baked clip, or shows the bind pose when `clip` is null. Returns true when the camera should frame the pose. */
  setClip(clip: ClipData | null, keepTime = false) {
    this.playback.clip = clip;
    if (!keepTime) this.playback.time = 0;
    this.posedTime = NaN;
    this.poseBones();
    this.changed = true;
    this.onClip?.(clip);
  }

  /** Called when the clip changes (the face of the scene that goes with the new animation is looked up). */
  onClip: ((clip: ClipData | null) => void) | null = null;
  /**
   * Drives the face every frame while set (a scene's expressions, a voice line's mouth): given the playback, it returns the controller
   * values to show, or null when they did not change.
   */
  faceDriver: ((playback: Playback) => FlexGlobals | null) | null = null;

  /** Whether the character plays a taunt now (the worn items' taunt animations play with it). */
  setTaunting(on: boolean) {
    if (this.taunting === on) return;
    this.taunting = on;
    this.updateCosmetics();
    this.changed = true;
  }

  /** Runs every frame the clip plays: keeps what the character plays heard and seen in step with it (its taunt's sounds and particles, see tauntFx.ts). */
  fxDriver: ((playback: Playback) => void) | null = null;

  /** Runs the face driver; whether the face changed. */
  private stepFace(): boolean {
    const globals = this.faceDriver?.(this.playback);
    if (!globals) return false;
    this.setFlexControllers(globals);
    return true;
  }

  /**
   * Advances the clip and poses the skeleton. Returns whether the picture changed: a paused character is not re-posed (unless
   * a jiggle bone is still settling or the time was moved).
   */
  /** The flinch of a hit playing over the character's animation (a delta clip, see animator's deltaClip) and how far in it is (s). */
  private flinch: { clip: ClipData; time: number } | null = null;
  private bindFlinchClip: ClipData | null = null;
  /** The playback clip baked at other blend settings, mixed into it (a moving taunt turning: see ClipMix); only while `base` is the clip shown. */
  clipMix: (ClipMix & { base: ClipData }) | null = null;
  /** Plays a hit's flinch over whatever the character plays (the game's gesture slot, GESTURE_SLOT_FLINCH: it starts again on each hit). */
  playFlinch(delta: ClipData) { this.flinch = { clip: delta, time: 0 }; }
  private flinchOverlay() {
    const f = this.flinch;
    if (!f) return null;
    const frame = f.time * f.clip.fps;
    // (eased in and out at the ends, as a gesture's layer is)
    const end = (f.clip.frames - 1) / Math.max(1, f.clip.fps);
    const weight = Math.min(1, f.time / 0.05, Math.max(0, end - f.time) / 0.1);
    return { clip: f.clip, frame, weight };
  }

  step(dt: number): boolean {
    if (!this.rig || !this.modelGroup) return false;
    const pb = this.playback;
    if (this.flinch) {
      this.flinch.time += dt;
      if (this.flinch.time * this.flinch.clip.fps >= this.flinch.clip.frames - 1) this.flinch = null;
      // (posed again every frame it plays, and the frame it ends: in its bind pose too)
      if (!this.isLive) { if (pb.clip) { pb.advance(dt); this.fxDriver?.(pb); } this.stepFace(); this.poseBones(); return true; }
    }
    // (an item's own animation runs on its own clock: the class standing still does not stop it)
    for (const c of this.cosmetics) if (c.loop) c.clock += dt;
    if (!pb.clip) {
      const faced = this.stepFace();
      // Jiggle bones keep settling in the bind pose too.
      if (this.hasJiggle) {
        this.updateCosmetics();
        return true;
      }
      return faced;
    }
    pb.advance(dt);
    this.fxDriver?.(pb);
    const faced = this.stepFace();
    if (pb.time === this.posedTime && pb.clip === this.posedClip && !this.hasJiggle) return faced;
    this.poseBones();
    return true;
  }

  /** Writes the current pose into the bones, the root transform and the eye constants. */
  poseBones() {
    if (!this.rig || !this.modelGroup) return;
    // (a flinch over a character standing in its bind pose: over that pose, as a clip of one frame)
    if (!this.playback.clip && this.flinch) {
      const bind = this.bindPose();
      if (bind && (!this.bindFlinchClip || this.bindFlinchClip.numBones !== bind.pos.length / 3)) this.bindFlinchClip = poseToClip(clonePose(bind));
    }
    const clip = this.playback.clip ?? (this.flinch ? this.bindFlinchClip : null);
    if (clip) {
      this.rig.poseFromClip(clip, clip === this.playback.clip ? this.playback.frame() : 0, this.flinchOverlay(), this.clipMix?.base === clip ? this.clipMix : null);
      this.rootMatrix(this.modelGroup.matrix, clip === this.playback.clip ? true : this.sourceBind);
    } else {
      this.rig.setBindPose();
      this.rootMatrix(this.modelGroup.matrix, this.sourceBind);
    }
    this.posedClip = clip;
    this.posedTime = this.playback.time;
    this.modelGroup.matrixWorldNeedsUpdate = true;
    const world = this.rig.boneWorld;
    for (let i = 0; i < world.length; i++) this.bones[i].matrixWorld.copy(world[i]);
    this.updateCosmetics();
    this.updateEyes();
    this.poseProp();
    this.poseDoves();
  }

  /**
   * Aims every eyeball at the view target and rebuilds its iris projection, as the engine does. The target is the camera when the eyes follow
   * it (the game's model panels), else a point 512 units straight ahead (C_TFPlayer::UpdateLookAt), worked through C_BaseFlex::SetViewTarget
   * (see viewTargetLocal). Each eye looks at that point, turned outward by twice its `zoffset` (R_StudioEyeballPosition: forward +=
   * right * (zoffset + dz), dz = zoffset), which keeps the pair from converging.
   */
  private updateEyes() {
    if (!this.rig || !this.classData || this.eyes.length === 0) return;
    const root = this.modelGroup?.matrix;
    if (!root) return;
    const att = this.classData.eyeAttachment;
    let haveTarget = false;
    if (att && this.rig.boneWorld[att.bone]) {
      const l = att.local;
      _eyeLocal.set(l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8], l[9], l[10], l[11], 0, 0, 0, 1);
      _eyeAtt.multiplyMatrices(this.rig.boneWorld[att.bone], _eyeLocal);
      // the target in attachment space: the camera, or straight ahead
      let local: [number, number, number] = [LOOK_DISTANCE, 0, 0];
      if (this.eyesFollowCamera && Number.isFinite(this.eyeCamera.x)) {
        _eyeToLocal.multiplyMatrices(root, _eyeAtt).invert();
        const p = _eyeTarget.copy(this.eyeCamera).applyMatrix4(_eyeToLocal);
        local = [p.x, p.y, p.z];
      }
      const [x, y, z] = viewTargetLocal(local, this.flexGlobals.get("eyes_updown") ?? 0, this.flexGlobals.get("eyes_rightleft") ?? 0);
      _eyeTarget.set(x, y, z).applyMatrix4(_eyeAtt).applyMatrix4(root);
      haveTarget = true;
    }
    let lidsMoved = false;
    let lid = 0;
    for (const eye of this.eyes) {
      const { material, data } = eye;
      const bone = this.rig.boneWorld[data.bone];
      if (!bone || !haveTarget) continue;
      _eyeOrigin.set(...data.boneOrigin).applyMatrix4(bone).applyMatrix4(root);
      _eyeUp.set(...data.boneUp).transformDirection(bone).transformDirection(root);
      _eyeFwd.subVectors(_eyeTarget, _eyeOrigin).normalize();
      _eyeLeft.crossVectors(_eyeUp, _eyeFwd).normalize();
      // the QC yaw offset (zoffset) turns each eye outward, twice over (right = -left)
      _eyeFwd.addScaledVector(_eyeLeft, -2 * data.zoffset).normalize();
      _eyeLeft.crossVectors(_eyeUp, _eyeFwd).normalize();
      _eyeUp.crossVectors(_eyeFwd, _eyeLeft); // re-orthogonalised up
      if (data.lids) {
        // the gaze in the eye bone's space (VectorIRotate by the bone's world transform)
        _eyeBoneInv.multiplyMatrices(root, bone).invert();
        (eye.headUp ??= new THREE.Vector3()).copy(_eyeUp).transformDirection(_eyeBoneInv);
        (eye.headForward ??= new THREE.Vector3()).copy(_eyeFwd).transformDirection(_eyeBoneInv);
        if (this.classData) {
          // (cheap: the lids' new heights from the rule weights, against what the face has now)
          const w = this.ruleWeightsForLids();
          eyelidFacs(w, data, eye.headUp, eye.headForward);
          const up = w[data.lids.upperLid] ?? 0, low = w[data.lids.lowerLid] ?? 0;
          const was = this.lidWeights;
          if (lid + 1 >= was.length || Math.abs(up - was[lid]) > 0.002 || Math.abs(low - was[lid + 1]) > 0.002) lidsMoved = true;
        }
        lid += 2;
      }
      const u = _eyeLeft.multiplyScalar(data.irisScale);
      const v = _eyeUp.multiplyScalar(-data.irisScale);
      const uniforms = material.uniforms;
      uniforms.uEyeOrigin.value.copy(_eyeOrigin);
      uniforms.uIrisU.value.set(u.x, u.y, u.z, 0.5 - u.dot(_eyeOrigin));
      uniforms.uIrisV.value.set(v.x, v.y, v.z, 0.5 - v.dot(_eyeOrigin));
    }
    if (lidsMoved) { this.updateFlexes(); this.changed = true; }
  }

  /** Its reference pose's bounds where it stands now (cheap, every frame: what follows it about, as its ground shadow does). */
  placedBounds(target: THREE.Box3): THREE.Box3 {
    return target.copy(this.bindBounds).applyMatrix4(this.rootMatrix(_placedRoot, false));
  }

  /**
   * The posed bounds in viewer space (class meshes and cosmetics, with the placement), falling back to the bind pose.
   * `target` receives the box.
   */
  /** Where one cosmetic or held item (its slot, see `meshes()`' userData) is as posed: the shown meshes of it alone; empty if none. */
  computeItemBounds(slot: number, target: THREE.Box3): THREE.Box3 {
    target.makeEmpty();
    if (!this.modelGroup || slot <= 0) return target;
    this.modelGroup.updateMatrixWorld(true);
    const box = new THREE.Box3();
    this.modelGroup.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || o.userData.cosmeticSlot !== slot) return;
      if (o instanceof THREE.SkinnedMesh) { o.skeleton.update(); o.computeBoundingBox(); if (o.boundingBox) target.union(box.copy(o.boundingBox).applyMatrix4(o.matrixWorld)); }
      else { o.geometry.computeBoundingBox(); if (o.geometry.boundingBox) target.union(box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); }
    });
    return target;
  }

  computeBounds(target: THREE.Box3): THREE.Box3 {
    target.makeEmpty();
    if (this.modelGroup && this.skeleton) {
      this.modelGroup.updateMatrixWorld(true);
      this.skeleton.update();
      const box = new THREE.Box3();
      (this.inspectOnlyOn ? this.cosmeticGroup : this.classGroup)?.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh && (this.inspectOnlyOn || o.skeleton === this.skeleton)) {
          o.computeBoundingBox();
          if (o.boundingBox) target.union(box.copy(o.boundingBox).applyMatrix4(o.matrixWorld));
        }
      });
    }
    if (target.isEmpty()) target.copy(this.bindBounds).applyMatrix4(this.rootMatrix(new THREE.Matrix4(), false));
    return target;
  }
}

