/** Decodes the binary payloads produced by src-tauri/src/payload.rs. */
import type { JiggleParams } from "./jiggle";

/** Vertex deltas of one flex descriptor on one mesh (see source-formats `MeshFlex`). */
export interface MeshFlexData {
  desc: number;
  /** Weight ramp: 0 at targets[0], 1 from targets[1] to targets[2], 0 at targets[3]. */
  targets: [number, number, number, number];
  /** Indices into the mesh's vertices. */
  vertices: Uint32Array;
  /** xyz per entry. */
  deltas: Float32Array;
  normalDeltas: Float32Array;
  /** A stereo flex (`flexpair`): the other side's descriptor, and per vertex how much follows its weight (0..255) rather than `desc`'s. */
  pair?: number;
  sides?: Uint8Array;
}
export interface MeshData {
  /** Material of skin family 0 (RED). */
  material: string;
  /** Material per skin family (index 1 is BLU). */
  materials: string[];
  flexes: MeshFlexData[];
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  /** xyzw per vertex; w is the bitangent sign. */
  tangents: Float32Array;
  /** 4 bone indices per vertex (widened from u8 for three.js). */
  skinIndices: Uint16Array;
  /** 4 bone weights per vertex. */
  skinWeights: Float32Array;
  indices: Uint32Array;
}
/** Eye shader constants for one eyeball (bind-pose space); see source-formats `eyeball_state`. */
export interface EyeballData {
  material: string;
  /** Bone the eyeball is attached to. */
  bone: number;
  origin: [number, number, number];
  radius: number;
  irisU: [number, number, number, number];
  irisV: [number, number, number, number];
  /** Eyeball origin and up vector in the bone's space. */
  boneOrigin: [number, number, number];
  boneUp: [number, number, number];
  /** 1 / QC pupil scale. */
  irisScale: number;
  /** tan of the QC yaw offset (opposite sign per eye): turns the eye outward from the gaze direction. */
  zoffset: number;
  /** The eyeball's own forward in the bone's space. */
  boneForward?: [number, number, number];
  /** FACS eyelids (`R_StudioEyelidFACS`): absent when the model's lids are not driven from the gaze. */
  lids?: EyeLidsData;
}
/** An eyeball's FACS lids: the raiser / neutral / lowerer flex descriptors of each lid and their heights, and the two lid flexes the engine
 * sets from them and where the eye looks. */
export interface EyeLidsData {
  upperDesc: [number, number, number];
  lowerDesc: [number, number, number];
  upperTarget: [number, number, number];
  lowerTarget: [number, number, number];
  upperLid: number;
  lowerLid: number;
}
/** The "eyes" attachment (bone + attachment-to-bone 3x4 row-major) the gaze target is measured from. */
export interface EyeAttachmentData { bone: number; local: number[] }
export interface SubModelData { name: string; meshes: MeshData[]; eyeballs: EyeballData[] }
export interface BodyPartData { name: string; models: SubModelData[] }
export interface BoneData {
  name: string;
  parent: number;
  /** World -> bone bind transform, 3x4 row-major. */
  poseToBone: number[];
  /** Physics parameters when this is a jiggle bone (see jiggle.ts). */
  jiggle?: JiggleParams | null;
}
export interface FlexControllerData { name: string; min: number; max: number }
export interface FlexRuleData {
  flex: number;
  /** [op, operand] pairs (see flex.ts). */
  ops: [number, number][];
}
export interface ModelData {
  path: string;
  flexDescCount: number;
  flexControllers: FlexControllerData[];
  flexRules: FlexRuleData[];
  /** Number of skin families (team skins). */
  skinCount: number;
  eyeAttachment: EyeAttachmentData | null;
  bones: BoneData[];
  includeModels: string[];
  bodyParts: BodyPartData[];
  /** The LOD these meshes are (0: the full model) and how many the model has. */
  lod: number;
  lodCount: number;
  /** Each LOD's switch point (the QC's $lod distance; the first 0): the LOD metric past which it is drawn. */
  lodSwitch?: number[];
}

interface MeshJson {
  material: string;
  materials: string[];
  flexes: { desc: number; targets: [number, number, number, number]; count: number; vertices: number; deltas: number; normalDeltas: number; pair?: number; sides?: number }[];
  vertexCount: number;
  indexCount: number;
  pos: number;
  normal: number;
  uv: number;
  tangent: number;
  skinIndex: number;
  skinWeight: number;
  index: number;
}

/** Splits `[u32 json_len][json][pad to 4][blob]`. */
function split(buf: ArrayBuffer) {
  const jsonLen = new DataView(buf).getUint32(0, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jsonLen)));
  return { json, blobStart: (4 + jsonLen + 3) & ~3 };
}

export function parsePayload(buf: ArrayBuffer): ModelData {
  const { json, blobStart } = split(buf);
  const f32 = (off: number, n: number) => new Float32Array(buf, blobStart + off, n);
  const mesh = (m: MeshJson): MeshData => ({
    material: m.material,
    materials: m.materials,
    flexes: m.flexes.map((f) => ({
      desc: f.desc,
      targets: f.targets,
      vertices: new Uint32Array(buf, blobStart + f.vertices, f.count),
      deltas: f32(f.deltas, f.count * 3),
      normalDeltas: f32(f.normalDeltas, f.count * 3),
      ...(f.pair != null && f.sides != null ? { pair: f.pair, sides: new Uint8Array(buf, blobStart + f.sides, f.count) } : {}),
    })),
    positions: f32(m.pos, m.vertexCount * 3),
    normals: f32(m.normal, m.vertexCount * 3),
    uvs: f32(m.uv, m.vertexCount * 2),
    tangents: f32(m.tangent, m.vertexCount * 4),
    skinIndices: Uint16Array.from(new Uint8Array(buf, blobStart + m.skinIndex, m.vertexCount * 4)),
    skinWeights: f32(m.skinWeight, m.vertexCount * 4),
    indices: new Uint32Array(buf, blobStart + m.index, m.indexCount),
  });
  return {
    path: json.path,
    flexDescCount: json.flexDescCount,
    flexControllers: json.flexControllers,
    flexRules: json.flexRules,
    skinCount: json.skinCount,
    eyeAttachment: json.eyeAttachment ?? null,
    bones: json.bones,
    includeModels: json.includeModels,
    lod: json.lod ?? 0,
    lodCount: json.lodCount ?? 1,
    lodSwitch: json.lodSwitch ?? [0],
    bodyParts: json.bodyParts.map((bp: { name: string; models: { name: string; meshes: MeshJson[]; eyeballs: EyeballData[] }[] }) => ({
      name: bp.name,
      models: bp.models.map((m) => ({ name: m.name, meshes: m.meshes.map(mesh), eyeballs: m.eyeballs })),
    })),
  };
}

export interface TextureData {
  width: number;
  height: number;
  /** VTF CLAMPS / CLAMPT flags (otherwise the sampler repeats). */
  clampS?: boolean;
  clampT?: boolean;
  /** RGBA8, top row first. */
  rgba: Uint8Array<ArrayBuffer>;
}

export interface MaterialData {
  path: string;
  shader: string;
  /** Flattened VMT parameters (lowercased keys). */
  params: Record<string, string>;
  /** Material proxies in file order (tint chain etc.); see proxies.ts. */
  proxies: { name: string; params: Record<string, string> }[];
  /** Decoded textures by slot: base, bump, warp, exponent. */
  textures: Record<string, TextureData>;
  errors: string[];
}

export function parseMaterial(buf: ArrayBuffer): MaterialData {
  const { json, blobStart } = split(buf);
  const textures: Record<string, TextureData> = {};
  for (const t of json.textures as { slot: string; width: number; height: number; clampS: boolean; clampT: boolean; offset: number }[]) {
    textures[t.slot] = {
      width: t.width,
      height: t.height,
      clampS: t.clampS,
      clampT: t.clampT,
      rgba: new Uint8Array(buf, blobStart + t.offset, t.width * t.height * 4),
    };
  }
  return { path: json.path, shader: json.shader, params: json.params, proxies: json.proxies ?? [], textures, errors: json.errors };
}

/** Parses a VMT vector like `[.3 1 8]`, `{255 128 0}` or a single number. */
export function parseVec(value: string | undefined, fallback: number[]): number[] {
  if (value === undefined) return fallback;
  const nums = value.replace(/[[\]{}]/g, " ").trim().split(/\s+/).map(Number);
  if (nums.length === 0 || nums.some((n) => Number.isNaN(n))) return fallback;
  return nums.length === 1 ? [nums[0], nums[0], nums[0]] : nums;
}

/**
 * The phong tint the shader receives (`g_SpecularTint`), resolved as skin_dx9_helper.cpp does: `$phongtint` as given, or, when it
 * is unset / all zero, [-1, 0, 0] to tint by `lerp(white, albedo, exponent.g)` (needs a phong exponent texture and
 * `$phongalbedotint 1`, which is off unless the material sets it: Hell-Bent Leather omits it and shows untinted shine in hlmv), else plain white. A negative red channel is the shader's "use the map" flag.
 */
export function resolvePhongTint(params: Record<string, string>, hasExponentTexture: boolean): [number, number, number] {
  const t = parseColor(params["$phongtint"], [0, 0, 0]);
  if (t[0] !== 0 || t[1] !== 0 || t[2] !== 0) return [t[0], t[1], t[2]];
  const albedoTint = hasExponentTexture && Number(params["$phongalbedotint"] ?? 0) !== 0;
  return albedoTint ? [-1, 0, 0] : [1, 1, 1];
}

/** Parses a VMT colour: `[r g b]` floats stay as is, `{r g b}` is 0-255 and is scaled to 0-1. */
export function parseColor(value: string | undefined, fallback: number[]): number[] {
  const v = parseVec(value, fallback);
  return value !== undefined && value.includes("{") ? v.map((c) => c / 255) : v;
}

export interface SequenceInfo {
  index: number;
  name: string;
  frames: number;
  fps: number;
  looping: boolean;
  hidden: boolean;
  /** The authored activity (`ACT_MP_THROW`); empty when the sequence has none. */
  activity?: string;
  /** A taunt's part of the cycle (0..1) outside the blends into and out of it, where it is itself and not a mix with the stand pose. */
  window?: [number, number];
  /** The game runs it on its own clock (an autoplay or real-time sequence): a worn item's idle that never stops. */
  onClock?: boolean;
  /** How fast the sequence carries the character over the ground at its fastest (units / s): absent for one that stays put. */
  groundSpeed?: number;
  /** The seconds it fades in and out over when the model changes to or from it (the sequence's fadeintime, fadeouttime). */
  fade?: [number, number];
  /** It snaps in: the sequences before it are dropped instead of faded out (STUDIO_SNAP). */
  snap?: boolean;
  /** Not the game's: an unofficial pose shipped with the program (AndyO's revival of the WAR! update's item preview poses). */
  unofficial?: boolean;
  /** Listed after the other sequences in its tab. */
  sortLast?: boolean;
  /** An unofficial pose set's note on its frames (which weapons each is for). */
  note?: string;
  /** An unofficial pose with a ball in the other hand (on `weapon_bone_L`): the Sandman's, or the Wrap Assassin's ornament in its place. */
  ball?: boolean;
  /** What an unofficial pose holds in the other hand (the Engineer's toolbox), an item id. */
  left?: number;
  /** A face flex to set when this pose is selected. */
  flex?: [string, number];
  /** Who comes with an unofficial pose: the class (its model's name, `heavy`) and that class's pose, spawned where the character stands. */
  partner?: [string, string];
  /** The face a pose comes with: the HWM model's flex controllers (name, 0 to 1 over its range); it is drawn with that model for it. */
  face?: [string, number][];
  /** What an unofficial pose comes with: the weapon held (an item id) and the weapons worn with it (the Demoman's Chargin' Targe). */
  weapon?: number;
  worn?: number[];
  /** A pose the program adds to the list, not one of the model's (the TF2 website pose): what it is, for its tooltip. */
  special?: string;
}

export interface PoseParamInfo {
  name: string;
  start: number;
  end: number;
  looping: number;
  /** Engine default (encoded 0..1). */
  default: number;
}

export interface AnimInfo {
  sequences: SequenceInfo[];
  poseParams: PoseParamInfo[];
}

/** Baked animation: local bone transforms per frame (Source space, bone-local). */
export interface ClipData {
  /** Optional local bone scale for edited poses; game animations default to one. */
  scale?: Float32Array;
  fps: number;
  looping: boolean;
  frames: number;
  numBones: number;
  /** frames * numBones * 3 */
  pos: Float32Array;
  /** frames * numBones * 4 (x y z w) */
  quat: Float32Array;
}

export function parseClip(buf: ArrayBuffer): ClipData {
  const { json, blobStart } = split(buf);
  const n = json.frames * json.numBones;
  return {
    fps: json.fps,
    looping: json.looping,
    frames: json.frames,
    numBones: json.numBones,
    pos: new Float32Array(buf, blobStart, n * 3),
    quat: new Float32Array(buf, blobStart + n * 3 * 4, n * 4),
  };
}

export function parseAnimInfo(buf: ArrayBuffer): AnimInfo {
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf)));
}

/** A selectable item style: may swap the model, the team skin family, the icon and hidden bodygroups. */
export interface ItemStyleInfo {
  /** Localized name; empty when the install has no text for it. */
  name: string;
  model: string | null;
  perClass: Record<string, string>;
  skinRed: number | null;
  skinBlu: number | null;
  image: string | null;
  bodygroups: Record<string, number>;
  /** The model drawn of the item's own first body group (the Neon Annihilator's sign whole or broken). */
  heldBody?: number;
  /** The held weapon's own body groups set by name (a Sandvich's `bites` 1: bitten). */
  heldGroups?: Record<string, number>;
  /** The style puts out the item's pipe smoke (use_smoke_particle_effect 0). */
  noSmoke?: boolean;
  /** The models that go with the item in this style in place of its own (the B.A.S.E. Jumper open: its open pack). */
  extraModels?: string[];
  /** A model put up on the wearer's back in this style (C_TFBuffBanner at bip_spine_3), playing its sequence: a banner's flag, a parachute. */
  banner?: { model: string; sequence: string };
}

export interface ItemInfo {
  /** Stock loadout weapon, read from the game's baseitem schema designation. */
  baseItem?: boolean;
  /** A weapon that is worn, not held (the Demoman's shields, the Razorback, the Gunboats): it goes on besides the held weapon. */
  worn?: boolean;
  /** Pose parameters the item sets while held (`r_hand_grip: 16`), by lowercase name, in the parameter's own units. */
  poseParams: Record<string, number>;
  /** Models shown with the item: its backpack (`extra_wearable`) and attached parts. */
  extraModels: string[];
  /** What goes with the weapon on the first-person arms (its extra_wearable_vm and attached models; not the backpack it puts on the player). */
  vmExtraModels?: string[];
  /** Its `extra_wearable` when it stays on the player whatever weapon is out (the Buff Banner's pack, the Thermal Thruster's tank). */
  stowedModel?: string;
  /** Another weapon in a different look: the Festive, Botkiller and Australium weapons, the all-class pans (same class and stats). */
  reskin?: boolean;
  /** The first-person model when it is not the character's (model_player of a weapon with a model_world: the Hot Hand's c_slapping_glove). */
  vmModel?: string;
  /** What a Festivizer adds to the weapon (its lights); absent when it can't be festivized. */
  festiveModels?: string[];
  /** How big the Strange counter (the Stat Clock's module) is on this weapon, for a weapon made to take one (weapon_stattrak_module_scale). */
  statClockScale?: number;
  /** A canteen (the MvM canteens, a workshop item named one): its styles its looks used up (0) and charged; used in Play with the action key. */
  canteen?: boolean;
  /** A noise maker's sounds (the Duck Badge's quack): one at random with the action key in Play. */
  noiseSounds?: string[];
  /** Seconds after its sound before a noise maker can be used again. */
  noiseDelay?: number;
  /** A noise maker's effect, put out at the wearer's head with each sound (its visuals' `particle_effect`). */
  noiseParticle?: string;
  /** `particle_suffix`: the name a weapon unusual effect has on this weapon (`medigun`); absent: it takes the base one. */
  particleSuffix?: string;
  /** `anim_slot` (uppercase): the animation set a weapon uses (`MELEE_ALLCLASS`, `ITEM1`, ...); empty = by slot. */
  animSlot: string;
  /** Per-class slot overrides (`engineer: "primary"` for the shotgun family). */
  classSlots: Record<string, string>;
  styles: ItemStyleInfo[];
  id: number;
  name: string;
  displayName: string;
  slot: string;
  /** Game class names (`demoman`); empty = unrestricted. */
  classes: string[];
  model: string | null;
  perClass: Record<string, string>;
  image: string | null;
  /** Class bodygroup name -> model index (1 hides the class's own geometry). */
  bodygroups: Record<string, number>;
  /** A body part of the wearer's model (by index) put in a state while it is held (the Short Circuit empties the Engineer's right arm). */
  wmBodygroup?: [number, number];
  /** The item's own skin family for RED / BLU when its style names none (`visuals_red` / `visuals_blu` / `visuals` `skin`: a Botkiller's). */
  skinRed?: number;
  skinBlu?: number;
  equipRegions: string[];
  paintable: boolean;
  /** Wearing the item puts the character in the zombie skin of the class model (the Voodoo-Cursed souls). */
  skinOverride: boolean;
  /** One material the whole model is drawn with (`visuals/material_override`: the Golden Wrench's gold), a path under `materials/`. */
  materialOverride?: string;
  /** A workshop item: when its zip was last written (seconds since 1970), its place in a newest-first list. Unset for the game's items. */
  added?: number;
  /** When the game first sold it (its `first_sale_date`, "YYYY/MM/DD"); absent when the schema has none. */
  released?: string;
  /** A workshop item: the file name of its zip (no `.zip`). */
  zip?: string;
  /**
   * The particle effects the item always shows (a pipe's smoke, the Earbuds' notes): by the game's effect id (as the unusual effects are
   * numbered), or a particle system by name, at an attachment of the item's model.
   */
  particles?: { effect?: number; system?: string; attachment?: string }[];
  /** `override footstep sound set` (CTFPlayer::GetOverrideStepSound): 1 soccer cleats, 9 the octopus' squelch. */
  footsteps?: number;
  /** `add jingle to footsteps` (CTFPlayer::OnEmitFootstepSound): 1 `xmas.jingle`, more `xmas.jingle_higher`. */
  jingle?: number;
  /** Medals and badges (thousands of tournament / community medals); hidden by default in the browser. */
  medal: boolean;
  /** Worn only at Halloween or a full moon. */
  halloween?: boolean;
  /** The item type's token (`tf_wearable_pocketbuddy`), lowercase without the `#`. */
  typeToken?: string;
  /** The seasonal events it belongs to (`halloween`, `smissmas`, `summer`, `birthday`: its holiday restriction, the event collections and
   * cases that list it), for the search's themes. */
  events?: string[];
  /** It falls off its wearer when he dies (`drop_type` "drop"). */
  drops?: boolean;
  /** Seen only in Pyroland (the Rainblower, the Lollichop, Balloonicorn). */
  pyroland?: boolean;
  /** Definition quality (`unique`, `vintage`, `selfmade`, ...), lowercase. */
  quality: string;
  /** Its grade (`common` Civilian … `ancient` Elite): its `item_rarity`, or the grade a collection lists it under. */
  grade?: string;
  /** The localized item type ("Hat", "Cosmetic Robot") and description, as the backpack shows them. */
  typeName?: string;
  description?: string;
  /** The levels an item of this definition can have, [min, max]: the backpack shows "Level 28 Hat" when they are the same. */
  level?: [number, number];
  /** Taunts only: class -> the player's taunt scene name (the sequence it plays). */
  tauntScenes: Record<string, string>;
  /** Taunts only: class -> the prop's own scene name. */
  tauntPropScenes: Record<string, string>;
  /** Taunts only: class -> the player's scene path (`scenes/player/heavy/low/taunt_x.vcd`): the face it makes. */
  tauntScenePaths?: Record<string, string>;
  /** Class -> every intro scene path of a class with more than one (the Pyro's Director's Vision): the game plays one at random. */
  tauntSceneVariants?: Record<string, string[]>;
  /** The sequence each of `tauntSceneVariants` plays, in the same order. */
  tauntVariantSequences?: Record<string, string[]>;
  /** Taunts only: the `taunt attack name` (`TAUNTATK_ALLCLASS_GUITAR_RIFF`) and the seconds after the taunt's start it happens at. */
  tauntAttack?: string;
  tauntAttackTime?: number;
  /** Taunts only: the slot whose weapon the player takes out for it (`primary`: the Heavy's minigun in the Russian Rubdown). */
  tauntWeaponSlot?: string;
  /** Taunts only: class -> the scene stopping the taunt plays (its outro), and the one its attack button plays (the Rocket Jockey's cheer). */
  tauntOutroPaths?: Record<string, string>;
  tauntAttackPaths?: Record<string, string>;
  /** Taunts only: how a moving taunt (the Kazotsky Kick, the Rocket Jockey) moves the player. */
  tauntMove?: import("./play").TauntMove;
  /** The scene its prop plays, per class (a tf_taunt_prop's own: its loop is the prop's). */
  tauntPropScenePaths?: Record<string, string>;
  /** A long taunt (press and hold: TAUNT_LONG), and the seconds it lasts at the least once stopped. */
  /** The buttons that play other scenes of the taunt (`IN_ATTACK`, `IN_ATTACK2`, `IN_FORWARD`): per class, pressed and released. */
  tauntRemaps?: { button: string; pressed: Record<string, string>; released: Record<string, string> }[];
  tauntLong?: boolean;
  tauntMinTime?: number;
  /**
   * The sounds the item plays while its wearer taunts (sound script names): a taunt's success sound and its loop, `offset` seconds after the
   * taunt starts, or a cosmetic's taunt sound (the Boombox, the Infernal Orchestrina).
   */
  tauntSounds?: { name: string; offset: number; looping: boolean }[];
  /** The activity the item's own model plays while its wearer taunts (`visuals/playback_activity`: the Infernal Orchestrina's `ACT_RUN`). */
  tauntActivity?: string;
  /** What its model plays while its wearer holds a blueprint or carries a building (`start_building`: the Hotrod's ACT_RUN, mask down). */
  buildActivity?: string;
  /** A cosmetic from the workshop importer's zips (tf/workshop/import_source), not from the game's own items. */
  workshop: boolean;
}

/** A paint can: packed 0xRRGGBB colours (the `set item tint RGB` attributes). */
export interface PaintInfo {
  id: number;
  name: string;
  displayName: string;
  rgb: number;
  /** BLU colour of team-colour paints. */
  rgb2: number | null;
  /** A Halloween spell paint (see spellPaints.ts): its colour moves through a cycle; `rgb` / `rgb2` are where the cycle starts. */
  spell?: number;
}

export interface ItemDb {
  items: ItemInfo[];
  /** Hand-held weapons (primary / secondary / melee). */
  weapons: ItemInfo[];
  /** Taunts that come with a prop model; the prop is the item's per-class model. */
  taunts: ItemInfo[];
  paints: PaintInfo[];
  equipConflicts: Record<string, string[]>;
  /** The war-painted weapons' entries (15000 and up) by id, each with its weapon (`sniperrifle`). */
  paintkitWeapons?: Record<string, string>;
  /** Each war paint's grade (`rare`), by "<paint kit>/<weapon>" for a war-painted weapon and by "<paint kit>" for one that fits any weapon. */
  paintkitGrades?: Record<string, string>;
  /** Each war paint's collection (keyed as the grades): its name, the update that brought it, and when that came (a number that sorts). */
  paintkitCollections?: Record<string, [collection: string, update: string, order: number]>;
}

export function parseItems(buf: ArrayBuffer): ItemDb {
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf)));
}

/**
 * The model an item (in the given style) shows for a class: the style's per-class model, else the style's model,
 * else the item's own (`CEconItemView::GetPlayerDisplayModel`).
 */
/**
 * The backpack a held weapon brings with it (the Buff Banner's, the Concheror's, the Quick-Fix's, the Vaccinator's, the Thermal
 * Thruster's): its extra models that are worn on the back, not the attached parts (a pilot light, a Botkiller's head). Empty: none.
 */
export function packModels(item: Pick<ItemInfo, "extraModels">): string[] {
  return (item.extraModels ?? []).filter((m) => /pack[^/]*\.mdl$/i.test(m));
}

export function itemModelFor(item: ItemInfo, gameClass: string, style = 0): string | null {
  const s = item.styles[style];
  return s?.perClass[gameClass] ?? s?.model ?? item.perClass[gameClass] ?? item.model;
}

/** The skin family a style uses for the team (0 RED, 1 BLU); null keeps the team's own family. */
export function itemSkinFor(item: ItemInfo, team: number, style = 0): number | null {
  // the style's, then the item's own (CEconItemView::GetSkin)
  const s = item.styles[style];
  return (team === 1 ? s?.skinBlu ?? item.skinBlu : s?.skinRed ?? item.skinRed) ?? null;
}

/** Newest first: a workshop item by when its zip was last written (its id is only a hash of its name), the game's by their number. */
export function newestFirst(a: ItemInfo, b: ItemInfo): number {
  return (b.added ?? 0) - (a.added ?? 0) || sortId(b) - sortId(a) || a.displayName.localeCompare(b.displayName);
}

/**
 * Newest released first (taunts, weapons): by when the game first sold each (`first_sale_date`: their numbers are not in that order, the
 * community items' 30xxx beside Valve's 11xx), then by number (the weapons from before the store all have its opening day); a workshop
 * import by its zip's date above them. One without a date (a Festive or Botkiller weapon, a taunt or two) takes the one of the item
 * numbered just before it; an Australium the one of its weapon, listed just after it.
 */
export function releasedNewestFirst(list: ItemInfo[]): (a: ItemInfo, b: ItemInfo) => number {
  const date = new Map<number, string>();
  let last = "";
  for (const t of list.filter((t) => !t.workshop && schemaId(t.id) === t.id).sort((a, b) => a.id - b.id)) date.set(t.id, (last = t.released || last));
  const when = (t: ItemInfo) => date.get(schemaId(t.id)) ?? "";
  return (a, b) => Number(!!b.workshop) - Number(!!a.workshop) || (b.added ?? 0) - (a.added ?? 0) || when(b).localeCompare(when(a)) || sortId(b) - sortId(a);
}

/** The number added to a cosmetic's for its Pyroland look listed besides it (the Rust side's `PYROLAND_LOOK`). */
export const PYROLAND_LOOK = 0x4000_0000;
/** The number an item sorts by: a Pyroland look just after the item it is the look of. */
/** The number added to a weapon's for its Australium listed besides it (the Rust side's `AUSTRALIUM`). */
export const AUSTRALIUM = 0x2000_0000;
/** The number added to the PASS Time JACK's for its Halloween ball listed besides it (the Rust side's `HALLOWEEN_LOOK`). */
export const HALLOWEEN_LOOK = 0x1000_0000;
/** The schema definition an item listed here stands for (the Rust side's `schema_id`). */
export const schemaId = (id: number) => (id >= PYROLAND_LOOK ? id - PYROLAND_LOOK : id >= AUSTRALIUM ? id - AUSTRALIUM : id >= HALLOWEEN_LOOK ? id - HALLOWEEN_LOOK : id);
const sortId = (i: ItemInfo) => (i.id >= PYROLAND_LOOK ? i.id - PYROLAND_LOOK - 0.5 : i.id >= AUSTRALIUM ? i.id - AUSTRALIUM - 0.25 : i.id >= HALLOWEEN_LOOK ? i.id - HALLOWEEN_LOOK - 0.125 : i.id);

/** The one material an item is drawn with whatever its model says (`materialOverride`, the Golden Wrench's gold), as a material path; null for most items. */
export function itemMaterialOverride(item: ItemInfo): string | null {
  if (!item.materialOverride) return null;
  return `materials/${item.materialOverride.replace(/^\/+/, "").replace(/\.vmt$/i, "")}.vmt`.toLowerCase();
}

/** The inventory icon of an item in the given style. */
export function itemImageFor(item: ItemInfo, style = 0): string | null {
  return item.styles[style]?.image ?? item.image;
}

/** The PASS Time JACK's item id (TF_WEAPON_PASSTIME_GUN). */
export const PASS_TIME_JACK = 1155;

/**
 * The browser category of a loadout slot: the PDAs, sappers, toolboxes and the disguise kit are all "pda" (the PDA tab); the action
 * items (the canteens, the Secret Diary, the ConTracker, the Duck Badge, the Grappling Hook) "action".
 */
export type WeaponCategory = "primary" | "secondary" | "melee" | "pda" | "action" | "objective";
export function weaponCategory(slot: string): WeaponCategory {
  return slot === "pda" || slot === "pda2" || slot === "building" ? "pda" : (slot as WeaponCategory);
}

/**
 * The loadout category an item is listed in for a class, as the game's loadout shows it: the Spy's revolvers (the `secondary` slot) are his
 * Primary and his sappers (`building`) his Secondary; everyone else's by their slot (see `weaponCategory`).
 */
export function loadoutCategory(item: ItemInfo, gameClass: string): WeaponCategory {
  // the PASS Time JACK (an action item in the game's loadout) is with the flags, in the Objective tab
  if (schemaId(item.id) === PASS_TIME_JACK) return "objective";
  const slot = slotForClass(item, gameClass);
  if (gameClass === "spy") {
    if (slot === "secondary") return "primary" as WeaponCategory;
    if (slot === "building") return "secondary" as WeaponCategory;
  }
  return weaponCategory(slot);
}

/** The loadout slot of an item for a class (`primary`, `secondary`, `melee`, ...): the per-class override, else its own. */
export function slotForClass(item: ItemInfo, gameClass: string): string {
  return item.classSlots?.[gameClass] ?? item.slot;
}

/**
 * The animation set an `anim_slot` names, lower case: the PASS Time JACK's PASSTIME_BALL is the class models' PASSTIME set (stand_PASSTIME,
 * run_PASSTIME...: ACT_MP_STAND_PASSTIME, played while the player has the ball).
 */
export function animSet(animSlot: string | undefined): string {
  const anim = (animSlot ?? "").toLowerCase();
  return anim === "passtime_ball" ? "passtime" : anim;
}

/**
 * Sequence names (lowercase) that show a held weapon's idle pose, best first: the weapon's `anim_slot` set, then
 * the set of its loadout slot (`stand_primary` ...). The engine builds the same names from the animation slot.
 */
export function weaponIdleSequences(item: ItemInfo, gameClass: string): string[] {
  const names: string[] = [];
  const anim = animSet(item.animSlot);
  if (anim && anim !== "force_not_used") names.push(`stand_${anim}`);
  const slot = slotForClass(item, gameClass);
  names.push(`stand_${slot}`);
  // The Spy's sapper is a `building` item that idles with stand_SAPPER; the Engineer's destruction PDA uses stand_PDA.
  if (slot === "building") names.push("stand_sapper");
  if (slot === "pda2") names.push("stand_pda");
  return names;
}

/** "Style 2" style label: the localized name when the install has one. */
export function styleLabel(item: ItemInfo, style: number): string {
  return item.styles[style]?.name || `Style ${style + 1}`;
}

/**
 * A melee weapon that is the wearer's own arm (the Gunslinger: no model of its own, its player_bodygroups giving him the arm), which the
 * game shows whenever it is equipped, not only while it is out (CTFWeaponBase::UpdateBodygroups for every weapon he has).
 */
export function isArmWeapon(item: ItemInfo): boolean {
  return item.slot === "melee" && item.model === null && Object.keys(item.perClass).length === 0 && Object.keys(item.bodygroups ?? {}).length > 0;
}

export function itemUsableBy(item: ItemInfo, gameClass: string): boolean {
  // The only stock melee with no world model is Heavy's fists (the hands are on the player).
  if (item.baseItem && item.slot === "melee" && item.model === null && Object.keys(item.perClass).length === 0) return item.classes.includes(gameClass);
  // nor the Gunslinger: the Engineer's own arm, its player_bodygroups taking his hand for the gauntlet
  if (isArmWeapon(item)) return item.classes.includes(gameClass);
  // a taunt without a prop is only an animation: it needs no model, just a scene for the class
  if (item.slot === "taunt" && itemModelFor(item, gameClass) === null) return item.tauntScenes[gameClass] !== undefined && (item.classes.length === 0 || item.classes.includes(gameClass));
  // nor a worn weapon that is only the pack it brings (the B.A.S.E. Jumper: its extra_wearable)
  // (or a noise maker, nothing to see but its sound and effect)
  if (item.worn && itemModelFor(item, gameClass) === null && ((item.extraModels?.length ?? 0) > 0 || (item.noiseSounds?.length ?? 0) > 0)) return item.classes.includes(gameClass);
  if (item.classes.length === 0) return itemModelFor(item, gameClass) !== null;
  return item.classes.includes(gameClass) && itemModelFor(item, gameClass) !== null;
}

/** Lowercase, without the filler words and underscores: `taunt_the_Skating_scorcher` and `tauntskating_scorcher` compare equal. */
function sequenceKey(name: string): string {
  return name
    .toLowerCase()
    .split("_")
    .filter((w) => w !== "the" && w !== "layer")
    .join("")
    .replaceAll("taunt", "");
}

/**
 * The class sequence a taunt scene plays. The scene file (`taunt_flying_colors.vcd`) is not readable here, but its name follows
 * the sequence's: usually equal, sometimes with the class appended (`taunt_cheers_soldier`) or a filler word / underscore
 * different. Plain sequences win over `layer_` ones; among prefix matches (`taunt_vehicle_tank` -> `..._start`, `..._honk`, `..._end`) the first in the model wins.
 */
export function tauntSequence(scene: string, gameClass: string, sequences: string[], propModel?: string): string | null {
  const plain = sequences.filter((s) => !/^layer_|_layer$/i.test(s));
  const keyed = plain.map((s) => [s, sequenceKey(s)] as const);
  const cls = sequenceKey(gameClass === "demoman" ? "demo" : gameClass);
  const find = (name: string) => {
    const want = sequenceKey(name);
    if (!want) return null;
    const exact = keyed.find(([, k]) => k === want) ?? keyed.find(([, k]) => k === want + cls);
    if (exact) return exact[0];
    // the first one in the model's order: a taunt's opening comes before its loop / outro variants
    const prefix = keyed.find(([, k]) => k.startsWith(want));
    return prefix?.[0] ?? null;
  };
  // Some scenes are named after the item, not the animation (taunt_flying_colors plays taunt_flag_<class>): the prop's file
  // name (taunt_flag.mdl) is the next best clue.
  const propName = propModel?.split("/").pop()?.replace(/.mdl$/i, "");
  return find(scene) ?? (propName ? find(propName) : null);
}

/**
 * The sequence a taunt prop plays: the one named like its prop scene, else, for a prop with exactly one real
 * animation, that one. Props without their own animation (`ref` only) are static.
 */
export function tauntPropSequence(propScene: string | undefined, gameClass: string, sequences: string[]): string | null {
  const real = sequences.filter((s) => s.toLowerCase() !== "ref" && !s.toLowerCase().startsWith("layer_"));
  if (real.length === 0) return null;
  if (propScene) {
    const strip = (k: string) => k.replaceAll("prop", "").replaceAll("intro", "");
    const want = strip(sequenceKey(propScene));
    const cls = sequenceKey(gameClass === "demoman" ? "demo" : gameClass);
    const keyed = real.map((s) => [s, strip(sequenceKey(s))] as const);
    const hit =
      keyed.find(([, k]) => k === want) ??
      keyed.find(([, k]) => k === want + cls) ??
      keyed.filter(([, k]) => k.length > 0 && (k.startsWith(want) || want.startsWith(k))).sort((a, b) => b[1].length - a[1].length)[0] ??
      // an intro scene whose animation is named after the prop part (engys_new_chair_intro -> chair_intro_qcistyle)
      (propScene.toLowerCase().includes("intro") ? real.map((s) => [s, s] as const).find(([s]) => s.toLowerCase().includes("intro")) : undefined);
    if (hit) return hit[0];
    // a prop shared by every class holds one animation per class (taunt_killer_joke_heavy, spy_break ...): take this class's, the one
    // sharing the most with the scene name
    const common = (a: string, b: string) => {
      let n = 0;
      while (n < a.length && n < b.length && a[n] === b[n]) n++;
      return n;
    };
    const mine = keyed.filter(([, k]) => k.includes(cls)).sort((a, b) => common(b[1], want) - common(a[1], want))[0];
    if (mine) return mine[0];
  }
  return real.length === 1 ? real[0] : null;
}
