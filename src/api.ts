import { invoke } from "@tauri-apps/api/core";

export interface Archive { name: string; files: number; bytes: number }
export interface IndexInfo {
  tfDir: string;
  totalFiles: number;
  totalBytes: number;
  millis: number;
  archives: Archive[];
}
export interface DirListing { dirs: string[]; files: { name: string; size: number }[] }
export interface Preview { size: number; head: number[] }

/** App settings stored in the app's config folder (see settings.rs). */
export interface Settings {
  /** Turn off the web view's colour management to match hlmv.exe's raw colours (needs a restart). */
  matchHlmvColors: boolean;
  /** Picking a weapon switches the animation to the matching stand_* sequence. */
  autoWeaponAnimation: boolean;
  autoStockWeapon: boolean;
  hideRobotItems: boolean;
  /** Smooth camera movement and navigation-axis transitions. */
  cameraSmoothing: boolean;
  /** The view carries on turning for a moment after a drag (off: it stops where the mouse stops). */
  orbitInertia: boolean;
  /** Leaving a camera's view puts the viewport back where it was before entering it. */
  restoreViewportOnCameraExit: boolean;
  playHitReactions:boolean;
  /** Play mode tells why a weapon does not fire and what its projectiles did (in the status line and over the view). */
  playWeaponReports:boolean;
  /** A player killed in Play mode waits for its team's respawn wave too, as in the game (off: the death and freeze cam alone). */
  playRespawnWaves:boolean;
  /** Seconds a bot (any character but the player) killed in Play mode stays dead before it is back where it was placed. */
  playBotRespawn:number;
  /** Seconds the player stays dead in Play mode before coming back (on a map, at one of its team's spawn points). */
  playRespawn:number;
  /** The player killed in Play mode stays dead (until Play mode is left). */
  playKeepPlayerDead:boolean;
  /** A click while dead in Play mode brings the player back at once (Garry's Mod's way). */
  playClickRespawn:boolean;
  /** Bots killed in Play mode stay dead, through leaving and entering Play mode again (Reset damage brings them back). */
  playKeepBotsDead:boolean;
  /** Play mode shows an arrow on the floor in front of the player, which way he faces, when the view is not behind him or in his eyes. */
  playFacingArrow:boolean;
  /** Play mode plays the game's hit sound when the player hurts another character (tf_dingalingaling), and which one (tf_dingalingaling_effect). */
  /** Play mode's attacks hurt teammates too (mp_friendlyfire 1). */
  playFriendlyFire:boolean;
  /** tf/custom's addons (its folders and .vpks) replace the game's own models, animations and textures, as in the game. */
  customOverrides:boolean;
  /** Play mode hides the game's own HUD drawn over the view (the crosshair, the sniper scope and its meter), as cl_drawhud 0. */
  playHideGameUi:boolean;
  /** The bell of a sniper rifle fully charged (tf_sniper_fullcharge_bell). */
  playSniperBell:boolean;
  /** A shot kicks the view up (the weapon's PunchAngle), as in the game. */
  playViewPunch:boolean;
  playHitSounds:boolean;
  playHitSoundEffect:number;
  /** ... and its kill sound when he kills one (tf_dingalingaling_lasthit, tf_dingalingaling_last_effect). */
  playKillSounds:boolean;
  playKillSoundEffect:number;
  /** Mouse-wheel zoom multiplier, 0.1–10; 1 retains the original strength. */
  scrollStrength: number;
  /** The camera behind a followed character: distance (character heights), vertical offset (units), horizontal field of view (degrees). */
  behindDistance: number;
  behindHeight: number;
  behindFov: number;
  /** The horizontal field of view from a followed character's own eyes (first person), in degrees. */
  firstPersonFov: number;
  /** Start with the scene of the last session. */
  restoreLastScene: boolean;
  confirmCloseScene: boolean;
  /** Equipping a cosmetic does not replace the ones that share its equip region. */
  allowOverlappingCosmetics: boolean;
  /** A pasted character takes the place, turn and size of the one it was copied from. */
  pasteInPlace: boolean;
  /** Entering the compiler pauses every character; leaving it puts back what was playing. */
  pauseInCompiler: boolean;
  /** Items in the browsers show a backpack-like tooltip in place of the plain title. */
  itemTooltips: boolean;
  /** The paint picker offers the Halloween spell paints. */
  spellPaints: boolean;
  /** Interface colours of the 3D view ("#rrggbb" display colours and opacities 0..1): the wireframe overlay and the floor grid. */
  /** The base tone of the interface and its highlight ("#rrggbb"). */
  uiBase: string;
  /** The size of the interface: 0 fits it to the screen (80 % on a 1080p screen, laid out for 1440p), otherwise a factor (0.5–2). */
  uiScale: number;
  uiAccent: string;
  /** The fonts of the interface: "" its own, "tf2" the game's (TF2 Build titles, TF2 Secondary text). */
  uiFont: string;
  /** A whole look for the interface: "" its own, "tf2" the game's menus. */
  uiTemplate: string;
  wireColor: string;
  wireOpacity: number;
  gridColor: string;
  gridOpacity: number;
  /** The glow around a clicked character or cosmetic. */
  flashColor: string;
  /** How strong the outline around what is selected is, 0..1 (the glow of a click is in proportion to it). */
  selectionOpacity: number;
  /** Screenshots: size relative to the view (1, 2 or 4) and whether the background is left out. */
  screenshotScale: number;
  screenshotTransparent: boolean;
  /** With a map in the scene, the studio lights light the characters and props too (off: the map's light alone). */
  studioLightsOnMap: boolean;
  /** The bindings the user changed, by action id (see hotkeys.ts); the others have their default. */
  hotkeys: Record<string, string>;
  /** The World panel's saved setups (see viewer/worldSetups.ts). */
  worldSetups: unknown[];
}
export const getSettings = () => invoke<Settings>("get_settings");
export const clearTauntCache = () => invoke<{ removed: number; deferred: number; bytes: number }>("clear_taunt_cache");
export const tauntCachePath = () => invoke<string>("taunt_cache_path");
export const setSettings = (settings: Settings) => invoke<void>("set_settings", { settings });

export const findTf2 = () => invoke<string | null>("find_tf2");
export const indexTf2 = (tfDir: string) => invoke<IndexInfo>("index_tf2", { tfDir });
export const listDir = (dir: string) => invoke<DirListing>("list_dir", { dir });
export const searchPaths = (query: string, limit: number) =>
  invoke<string[]>("search_paths", { query, limit });
export const filePreview = (path: string, max: number) =>
  invoke<Preview>("file_preview", { path, max });

/** Binary model payload; decode with `parsePayload` in viewer/payload.ts. */
export const loadModel = (path: string, lod = 0) => invoke<ArrayBuffer>("load_model", { path, lod });

/** Binary material payload (flags + RGBA pixels); decode with `parseMaterial`. */
export const loadMaterial = (path: string) => invoke<ArrayBuffer>("load_material", { path });
/** Every frame of an animated texture: width, height and frame count (u32 little endian), then the RGBA8 pixels of each frame. */
export const loadTextureFrames = (path: string, maxFrames = 128) => invoke<ArrayBuffer>("load_texture_frames", { path, maxFrames });

/** Original PCF, model attachment/hitbox, and texture sheet data for particle previews. */
export const loadParticleAsset = (path: string) => invoke<ArrayBuffer>("load_particle_asset", { path });
/** The names of the cubemaps in the cubemaps folder (the `.vtf` files of it, without the extension). */
export const listUserCubemaps = () => invoke<string[]>("list_cubemaps");
/** The path of the cubemaps folder. */
export const cubemapsDir = () => invoke<string>("cubemaps_dir");
export const loadOverlayFont = (path: string) => invoke<ArrayBuffer>("load_overlay_font", { path });
/** The family names of the fonts installed on the computer. */
export const listSystemFonts = () => invoke<string[]>("list_system_fonts");
export interface UnusualEffectInfo { id: number; name: string; system: string; kind: "hat" | "taunt" | "weapon" | "other"; file: string | null; attachment: string; root_bone: boolean; refire: number;
  /** The update that brought it (`Scream Fortress 2018`) and the case, crate or Unusualifier it comes in (`Not in a case`). */
  update?: string; case?: string;
  /** A custom effect: the zip it came from, and when it was imported (ms). */
  custom?: string; added?: number }
export interface CustomEffectInfo { name: string; added: number; bytes: number; pcfs: { file: string; systems: string[] }[] }
/** The custom effect zips that are mounted. */
export const listCustomEffects = () => invoke<CustomEffectInfo[]>("list_custom_effects");
/** Adds a custom effect zip (a game-like folder with particles/*.pcf and its materials) and mounts it. */
export const importEffectZip = (path: string) => invoke<CustomEffectInfo[]>("import_effect_zip", { path });
export const removeCustomEffect = (name: string) => invoke<CustomEffectInfo[]>("remove_custom_effect", { name });
export const listUnusualEffects = () => invoke<UnusualEffectInfo[]>("list_unusual_effects");

export interface NativeParticleNode {
  id: number; name: string; capacity: number; time: number; dt?: number; particles: number[][];
}
export const resetNativeParticles = () => invoke<number>("native_particle_reset");
export const startNativeParticles = (cp: number[], generation: number, file: string, system: string, boxes: number[][] = [], refire = 0, slots = 1, seed = 273) =>
  invoke<{ handle: number; nodes: NativeParticleNode[] } | null>("native_particle_start", { cp, generation, file, system, boxes, refire, slots, seed });
/** `oriented`: the control points after the first are twelve numbers each (as `cp`: with their orientation), not positions. */
export const stepNativeParticles = (handle: number, ticks: number, cp: number[], boxes: number[][] = [], action = 0, flame: number[] = [], colors: number[] = [], instances: number[][] = [], target: number[] = [], floor: number | null = null, oriented = false) =>
  invoke<ArrayBuffer>("native_particle_step", { handle, ticks, cp, boxes, action, flame, colors, instances, target, floor, oriented });
export interface ProjectileProfile {
  kind: "rocket" | "grenade" | "energy" | "syringe" | "sticky" | "cannon" | "arrow" | "jar" | "cleaver" | "plate" | "flare";
  model: string; trail: string; speed: number; gravity: number; lifetime: number; spin: boolean; team: number;
  impact?: string; impactAir?: string; damageRadius?:number; /** The weapon script's Damage (a rocket's 90): what its blast does at its centre. */ damage?: number; speedMax?: number; gravityMin?: number; /** A factor on the model's size (the healing bolt is the syringe, three times as big). */ scale?: number; armTime?: number; maxActive?: number; detonateMode?: number; spriteTrail?: string; /** A flare gun's kind (set_weapon_mode, GetFlareGunType): 0 the Flare Gun's, 1 the Detonator's, 2 the Manmelter's, 3 the Scorch Shot's. */ flareType?: number;
}
/** A weapon's first-person view: the arms model (the class's, or the weapon's own v_model), whether the weapon goes on them, and the arms' sequence for each action. */
export interface ViewmodelInfo {
  hands: string;
  attached: boolean;
  /**
   * (The Grappling Hook's: its fire and pull starts with their loops, fireIdle and pullIdle, and the pull's end: ACT_GRAPPLE_*. The
   * Huntsman's: its pull into its drawn loop, charge and chargeIdle, its strain into its loop, chargeStrain and chargeStrainIdle, and dryfire.)
   */
  sequences: Partial<Record<"idle" | "draw" | "fire" | "fire2" | "reload" | "reloadStart" | "reloadEnd" | "inspectStart" | "inspectIdle" | "inspectEnd" | "spinUp" | "spinDown" | "fireIdle" | "pullStart" | "pullIdle" | "pullEnd" | "charge" | "chargeIdle" | "chargeStrain" | "chargeStrainIdle" | "dryfire", string>>;
  /** The Sandman's and the Wrap Assassin's ball: its model on the arms while it has one, the sequences with it in hand, how long a new one takes (s). */
  ball?: { model: string; sequences: Partial<Record<"idle" | "draw" | "fire" | "throw" | "grab", string>>; recharge: number } | null;
}

/** What a hit of a weapon does (see the Rust side's `hurt`): its damage per bullet and how the distance changes it. */
export interface HurtInfo { kind: "bullet" | "melee" | "blast" | "flame" | "sniper" | "arrow" | "none"; damage: number; bullets: number; distanceMod: boolean; noClose: boolean; variance: "" | "rocket" | "pipe" | "scatter"; sniper: boolean }

/** How a gun's bullets spread (FX_FireBullets, CTFWeaponBaseGun::GetWeaponSpread). */
export interface SpreadInfo {
  /** The script's Spread with the item's mult_spread_scale. */
  spread: number;
  /** The first bullet's variance after a pause (mult_spread_scale_first_shot; 0: dead on). */
  firstShot: number;
  /** DMG_BUCKSHOT: its pellets may keep the fixed pattern (with `fixed`: fixed_shot_pattern). */
  buckshot: boolean; fixed: boolean;
  /** Wider with each shot (mult_spread_scales_consecutive), and with less health (panic_attack_negative, 1: not). */
  consecutive: boolean; lowHealth: number;
  /** The Ambassador's accuracy coming back a second after a shot; the minigun's spread while it has not spun long. */
  recovers: boolean; minigun: boolean;
}

export interface WeaponProfile {
  viewmodel?: ViewmodelInfo;
  /** The item's flip_viewmodel: its first-person model drawn mirrored (the Huntsman: the bow in the left hand). */
  flipViewmodel?: boolean;
  hurt?: HurtInfo;
  spread?: SpreadInfo;
  /** Its sound script entries by kind (single_shot, burst, reload, empty, melee_miss, melee_hit, melee_hit_world, special1..3, explode). */
  sounds?: Record<string, string>;
  itemId: number; weaponClass: string;
  /** Its script's PunchAngle: how many degrees a shot kicks the view up (CTFWeaponBaseGun::UpdatePunchAngles; 0: none). */
  punchAngle?: number;
  /** Its script's DontDrop: not dropped when its holder dies (the PDAs, the watches, the builders). */
  dontDrop?: boolean;
  /** Its crosshair: a part of a sprite sheet (the weapon script's TextureData "crosshair"), in the sheet's pixels. */
  crosshair?: { file: string; x: number; y: number; width: number; height: number } | null; melee?:{range:number;hull:number;delay:number}|null; hitscan?:boolean;range?:number; clipSize: number; reserve: number; ammoPerShot: number; fireDelay: number;
  reloadSingly: boolean; reloadStart: number; reloadTime: number; reloadEnd: number;
  reloadPlaybackRate?: number;
  /** Seconds after a shot at which the fire animation puts the next round in the clip (the Huntsman has no reload). */
  ammoEvent?: number | null;
  flame?: number[];
  colors?: number[];
  charge?: {seconds:number;autoRelease:boolean;cook:boolean} | null;
  /** A weapon that is thrown once and comes back after `recharge` seconds (Jarate, Mad Milk, the cleaver); the projectile leaves `delay` seconds into the throw. */
  throwable?: {recharge:number;delay:number} | null;
  healing?: {system:string;range:number} | null;
  /** The item's third-person activity replacements (`ACT_MP_ATTACK_STAND_MELEE_SECONDARY` -> `ACT_MP_ATTACK_STAND_ITEM1_SECONDARY`), upper case. */
  animReplacement?: Record<string,string>;
  /** The particle system of a hitscan weapon's tracer (`bullet_pistol_tracer01_red`), empty for none. */
  tracer?: string;
  /**
   * A lunchbox: the Heavy's food (the primary fire is the eating taunt, the secondary throws it out as a health kit) or the Scout's drink (the taunt, then the buff).
   * `recharge` seconds until it is back; the food that `stays` (a Sandvich at full health) is never used up.
   */
  consumable?: { kind: "food" | "drink"; type: number; recharge: number; heal?: number; firstBiteBuff?: string; buffSeconds: number; keepsMelee?: boolean; stays?: boolean; drinkAt?: number; buff?: string; splash?: string } | null;
  projectile?: ProjectileProfile | null;
  muzzle: string; brass: string; ejectTimes: number[]; continuous: boolean;
  /** The flamethrower's flame when its fire is critical (CTFFlameThrower::FlameCritEffectName); empty for other weapons. */
  muzzleCrit?: string;
  /** Its Halloween spells, as the character's weapon has them (see viewer/halloweenSpells.ts: set on the front end, not read). */
  spells?: import("./viewer/halloweenSpells").ItemSpells;
}
/** A character's most health in the game (its class's, with what its items add or take away). */
export const maxHealth = (className: string, items: number[]) => invoke<number>("max_health", { class: className, items });
export const getWeaponProfile = (itemId: number, className: string, team: number) =>
  invoke<WeaponProfile>("get_weapon_profile", { itemId, class: className, team });
export const particleSystemFile = (system: string) => invoke<string>("particle_system_file", { system });
/** Every particle system of the game's particles/*.pcf, with its file, by name. */
export const particleSystemNames = () => invoke<[string, string][]>("particle_system_names");
export const stopNativeParticles = (handle: number) => invoke<void>("native_particle_stop", { handle });

/** Sequence list and pose parameters (JSON bytes); decode with `parseAnimInfo`. */
export const listSequences = (path: string) => invoke<ArrayBuffer>("list_sequences", { path });

/** Bakes a sequence with encoded (0..1) pose parameters; decode with `parseClip`. */
export const bakeSequence = (path: string, sequence: number, params: number[], targetPath?: string, blend = true, onClock = false) =>
  invoke<ArrayBuffer>("bake_sequence", { path, sequence, params, targetPath, blend, ...(onClock ? { onClock } : {}) });

export interface WorkshopTaunt { animation: string; sequence: string; prop: string | null }
export const prepareWorkshopTaunt = (itemId: number, className: string) =>
  invoke<WorkshopTaunt>("prepare_workshop_taunt", { itemId, class: className });

/** The cosmetics catalog (JSON bytes); decode with `parseItems`. */
export const listItems = () => invoke<ArrayBuffer>("list_items");
/** A choreography scene for playback (see viewer/faceScene.ts); null when the game has none at that path. */
export const loadScene = (path: string) => invoke<import("./viewer/faceScene").SceneData | null>("load_scene", { path });
/**
 * A class's phoneme mouth shapes, two sets: `plain` drives the class model's viseme controllers (AH, EEE, OH, ...), `hwm` the facial
 * muscles of a high quality head (JawV, Smile, ...).
 */
export const phonemeClasses = (className: string) =>
  invoke<Partial<Record<"plain" | "hwm", import("./viewer/faceScene").PhonemeClasses>>>("phoneme_classes", { class: className });
/** Of the given scenes (in order), the first that plays a sequence, or null. */
export const scenePlaying = (paths: string[], sequence: string) => invoke<string | null>("scene_playing", { paths, sequence });
export interface VoiceLine {
  /** What the line is for (its response, "Cloaked spy identify"). */
  group: string;
  scene: string;
  sound: { name: string; waves: string[] };
  /** Seconds. */
  duration: number;
}
/** A class's voice lines, from its response rules. With `robot` ("norm", "mght" for a giant), the MvM robot's own waves of the lines (and only the lines the robots have). */
export const voiceLines = (className: string, robot?: "norm" | "mght") => invoke<VoiceLine[]>("voice_lines", { class: className, robot: robot ?? null });
/** An NPC's lines, one per wave (no scene): its sound script entries and the sound files under its folders (a map's packed ones too). */
export const npcVoiceLines = (voice: { sounds?: string[]; skip?: string[]; folders?: string[] }) =>
  invoke<VoiceLine[]>("npc_voice_lines", { sounds: voice.sounds ?? [], skip: voice.skip ?? [], folders: voice.folders ?? [] });
/** The lip sync of a wave (the game's phoneme data for its voice lines), or null. */
export const lipSync = (wave: string) => invoke<import("./viewer/faceScene").LipSync | null>("lip_sync", { wave });
/** A sound script entry: what it plays (paths from `sound/`). */
export interface SoundEntry { name: string; waves: string[]; /** 0..1 */ volume?: number; /** CHAN_WEAPON, CHAN_STATIC... ("" unknown) */ channel?: string; /** playback rates, low and high */ pitch?: [number, number]; /** dB (SNDLVL_NORM 75 when not given) */ soundlevel?: number }
/** An animation event of a sequence: seconds after its start, its name (`AE_CL_PLAYSOUND`) and options (the sound, or the particle system and where). */
export interface AnimEvent { time: number; name: string; options: string }
/** A sequence's animation events and the sound script entries its sound events play (by lower case name). */
export const sequenceEvents = (path: string, sequence: number) =>
  invoke<{ events: AnimEvent[]; sounds: Record<string, SoundEntry> }>("sequence_events", { path, sequence });
/** Sound script entries by name, keyed by the lower case name. */
export const soundEntries = (names: string[]) => invoke<Record<string, SoundEntry>>("sound_entries", { names });
/** A surface property's game material (a letter: C concrete, M metal, W wood...) and its step and bullet impact sounds. */
export interface SurfaceInfo { material: string; stepLeft: string; stepRight: string; bulletImpact: string; impactHard?: string; impactSoft?: string; hardness?: number; hardThreshold?: number; hardVelocity?: number }
/** Every surface property (lower case) and each game material's impact decal materials. */
export const impactData = () => invoke<{ surfaces: Record<string, SurfaceInfo>; decals: Record<string, string[]> }>("impact_data");
/** A model's surface property (its QC's $surfaceprop; "" none). */
export const modelSurfaceprop = (path: string) => invoke<string>("model_surfaceprop", { path });
/** A sound file's bytes (from `sound/`). */
export const readSound = (wave: string) => invoke<ArrayBuffer>("read_sound", { wave });
/** A game file's bytes (only the war paints' definitions and names: see `read_game_file`). */
export const readGameFile = (path: string) => invoke<ArrayBuffer>("read_game_file", { path });

/** Writes a text file (scene) the user picked with the save dialog. */
export const writeTextFile = (path: string, contents: string) => invoke<void>("write_text_file", { path, contents });
export const readTextFile = (path: string) => invoke<string>("read_text_file", { path });
/** A source model (.fbx, .smd, .dmx) or texture (.tga) from the artist's folders, for the item compiler. */
/** A compiled model the user picked on disk (.mdl with its .vvd and .vtx beside it), as a payload for `parsePayload`. */
export const loadModelFile = (path: string) => invoke<ArrayBuffer>("load_model_file", { path });
export const readSourceFile = (path: string) => invoke<ArrayBuffer>("read_source_file", { path });
/** The names of the model (.fbx, .smd, .dmx) and .tga files in the folder of a source file. */
export const sourceSiblings = (path: string) => invoke<string[]>("source_siblings", { path });
/** What the compiler sends to build an item; see src-tauri commands.rs ItemBuildRequest. */
export interface ItemBuildRequest {
  name: string; displayName: string; prefab: string; equipRegion: string; bodygroups: string[]; paintable: boolean;
  /** The classes with a model of their own (one: that class's folder; several: an all-class item), each with its LODs. */
  classes: { folder: string; /** QC commands added to the class's QC (the `$jigglebone` blocks). */ qcExtra: string; /** The commands inside its LOD 1 and LOD 2 blocks (bone commands, `nofacial`). */ lodCommands?: string[][]; lods: { sourcePath: string; smd: string; /** The model as a binary .dmx (bytes) when it has flexes: the smd is empty then. */ dmx?: number[]; triangles: number; vertices: number }[] }[];
  materials: { sourceName: string; vmt: string; color: string | null; normal: string | null; phongexponent: string | null; illum: string | null; /** The material takes paint: the session text says so for the importer. */ paintable?: boolean; blue: { vmt: string; color: string | null } | null }[];
  icon: string;
  /** How the model textures are stored: DXT (the importer's), or exact pixels. */
  compression?: "dxt" | "none";
}
export const buildItem = (request: ItemBuildRequest) => invoke<{ zip: string; session: string; log: string[]; millis: number }>("build_item", { request });
/** What the compiler sends to build a prop; see src-tauri commands.rs PropBuildRequest. */
export interface PropBuildRequest {
  name: string; folder: string; surfaceprop: string; mass: number; staticProp: boolean; collision: string | null; concave: boolean;
  lods: { sourcePath: string; smd: string; dmx?: number[]; triangles: number; vertices: number }[];
  materials: { name: string; vmt: string; color: string | null; normal: string | null; phongexponent: string | null; illum: string | null; /** How its textures are stored: DXT (small) or exact pixels. */ compression?: "dxt" | "none" }[];
  maxTexture: number; qcExtra: string;
  /** How every material's textures are stored. */
  compression?: "dxt" | "none";
  /** The text of the file that opens the prop again in the compiler (written beside the models folder). */
  session?: string;
  /** The folder the files are written to. */
  outDir: string;
}
export const buildProp = (request: PropBuildRequest) => invoke<{ folder: string; files: string[]; log: string[]; millis: number }>("build_prop", { request });
/** The models of the game's archives, each with the game it comes from (`tf2`, `hl2`...): the prop browser's list. */
export const listModels = () => invoke<{ path: string; game: string }[]>("list_models");
/** A picture the program kept on disk of a file of the game (`icon`: an item's inventory icon by its .vmt path; `prop`: a prop's thumbnail by its model path), or null. */
export const thumbCacheGet = async (kind: "icon" | "prop", key: string): Promise<ArrayBuffer | null> => {
  const bytes = await invoke<ArrayBuffer>("thumb_cache_get", { kind, key });
  return bytes && bytes.byteLength ? bytes : null;
};
export const thumbCachePut = (kind: "icon" | "prop", key: string, bytes: Uint8Array) =>
  invoke<void>("thumb_cache_put", bytes, { headers: { kind: encodeURIComponent(kind), key: encodeURIComponent(key) } });
/** The text of a prop session file (`<name>.prop.txt`). */
export const readPropSession = (path: string) => invoke<string>("read_prop_session", { path });
/** The folders of loose files that are mounted (the game's `tf/custom` addons, and the ones the user added). */
/** A mounted source of models: a folder or addon, or (`game`) another Source game's content. */
export interface CustomContent { name: string; root: string; auto: boolean; files: number; models: number; game?: boolean }
export const listCustomContent = () => invoke<CustomContent[]>("list_custom_content");
/** Reads the folders of loose files again (tf/custom, Source Filmmaker's workshop items, the user's folders): whether anything changed. */
export const refreshCustomContent = () => invoke<boolean>("refresh_custom_content");
/** Forgets the models, materials and animations read so far: read again from the files as they are now (Reload models). */
export const forgetReadFiles = () => invoke<void>("forget_read_files");
/** A game's app icon (`tf2`, `hl2`, `sfm`, `gmod`) as the bytes of an .ico file, read from its install. */
export const gameIcon = (game: string) => invoke<ArrayBuffer>("game_icon", { game });
/** Mounts a folder of loose files (or a folder of such folders); the mounts it made. */
export const addCustomContent = (path: string) => invoke<CustomContent[]>("add_custom_content", { path });
/** The models (models/....mdl) of one mounted folder or addon, by its name. */
export const customContentModels = (name: string) => invoke<string[]>("custom_content_models", { name });
export const removeCustomContent = (root: string) => invoke<void>("remove_custom_content", { root });
/** Imports a Festivizer replacement (.vpk, or .zip of its files or of its .vpk): unpacked into a folder of its own in the app's folder and mounted. */
export const importFestivizer = (path: string) => invoke<CustomContent[]>("import_festivizer", { path });
/** Makes a Festivizer or Stat Clock replacement one of the app's folders (unpacked or copied), renamed when `name` is given; what it is mounted as now. */
export const editFestivizer = (root: string, name: string | null) => invoke<CustomContent>("edit_festivizer", { root, name });
/** Sets one model of a replacement (one of the app's folders): `target` (the game's path) a copy of the .mdl at `source` (and the files beside it), or none. */
/** Deletes a replacement that is one of the app's folders: no longer read, its folder deleted. */
export const deleteFestivizer = (root: string) => invoke<void>("delete_festivizer", { root });
export const setFestivizerModel = (root: string, target: string, source: string | null) => invoke<CustomContent>("set_festivizer_model", { root, target, source });
/** A content source for the Content sources window: a mounted folder, addon or game, or one switched off (`enabled` false). */
export interface ContentSource {
  name: string; root: string; auto: boolean; files: number; models: number; game: boolean; enabled: boolean;
  /** How many maps (maps/*.bsp) it has. */
  maps?: number;
  /** custom (TF2's tf/custom), sfm, gmod, game (another Source game), added (by you), tf2 (the rest of TF2's own folder: on like the game). */
  kind: "custom" | "sfm" | "gmod" | "l4d2" | "game" | "added" | "tf2";
  /** The Steam app it comes from (its icon). */
  appId?: number | null;
}
/** A Steam game's icon (the library's), as image bytes. */
export const steamAppIcon = (appId: number) => invoke<ArrayBuffer>("steam_app_icon", { appId });
export const listContentSources = () => invoke<ContentSource[]>("list_content_sources");
/** Switches a content source off (now and at the next start) or on again. */
export const setContentEnabled = (root: string, enabled: boolean) => invoke<void>("set_content_enabled", { root, enabled });
/** The cache of unpacked older Garry's Mod downloads: where it is, its size (bytes) and file count. */
export const contentCacheInfo = () => invoke<{ path: string; bytes: number; files: number }>("content_cache_info");
export const clearContentCache = () => invoke<void>("clear_content_cache");
export const revealFile = (path: string) => invoke<void>("reveal_file", { path });
/** Waits for a click anywhere on the screen and gives the colour under it (0-255); null when Escape was pressed. */
export const pickScreenColor = () => invoke<[number, number, number] | null>("pick_screen_color");
/** When a source file last changed (ms since the epoch), or null while it is missing. */
export const sourceStamp = (path: string) => invoke<number | null>("source_stamp", { path });
/** Writes raw bytes (a PNG screenshot) to a path the user picked. */
/** Saves a backpack icon (a 512x512 TGA) as `<name>_icon.tga` in the tool's `icons` folder; the path it was saved at. */
export const saveItemIcon = (name: string, bytes: Uint8Array) =>
  invoke<string>("save_item_icon", bytes, { headers: { name: encodeURIComponent(name) } });
/** The importer's session folder, and the text of one of its session files (a .txt). */
export const importSourceDir = () => invoke<string>("import_source_dir");
/** A cosmetic worn in game (see ingame.rs): the item definition it is made as (its skin the definition's), its model, paint and unusual effect. */
export interface InGameItem { def: number; model: string; paint: number; paint2: number; unusual: number }
/** A character's loadout to wear in TF2: the map, the class (1 Scout ... 9 Engineer), the team (2 RED, 3 BLU), the bodygroups. */
/** The weapon held in game: its definition, a model it wears in place of its own ("": its own), and whether it is the Australium one. */
export interface InGameWeapon { def: number; model: string; australium: boolean }
export interface InGameLoadout { map: string; class: number; team: number; items: InGameItem[]; weapon: InGameWeapon | null; bodygroups: [string, number][] }
/** Starts TF2 on the map wearing the loadout, sends the TF2 that is open there, or dresses its players again when it is on the map already. */
export const previewInGame = (loadout: InGameLoadout) => invoke<"started" | "sent" | "updated">("preview_in_game", { loadout });
/** Takes the in-game preview out of TF2 (closed): the player's own binds and camera settings back, its files deleted. */
export const cleanUpInGame = () => invoke<void>("clean_up_in_game");
export const readItemSession = (path: string) => invoke<string>("read_item_session", { path });
export const writeBinaryFile = (path: string, bytes: Uint8Array) =>
  invoke<void>("write_binary_file", bytes, { headers: { path: encodeURIComponent(path) } });
/** Writes a copy of a model (an `adjusted_*.fbx` or `temp_*.fbx` file) beside the original. */
export const writeAdjustedModel = (path: string, bytes: Uint8Array) =>
  invoke<void>("write_adjusted_model", bytes, { headers: { path: encodeURIComponent(path) } });
/** Writes a model file (an existing .fbx) again where it is. */
export const rewriteModelFile = (path: string, bytes: Uint8Array) =>
  invoke<void>("rewrite_model_file", bytes, { headers: { path: encodeURIComponent(path) } });
/** The scene of the last session (JSON text) and its autosave. */
export const loadSession = () => invoke<string | null>("load_session");
export const saveSession = (contents: string) => invoke<void>("save_session", { contents });

/** The promo boards kept between runs (see viewer/promoStore.ts): a folder per board in the app's config folder. */
export const savePromoFile = (id: string, name: string, bytes: Uint8Array) =>
  invoke<void>("save_promo_file", bytes, { headers: { id: encodeURIComponent(id), name: encodeURIComponent(name) } });
export const readPromoFile = (id: string, name: string) => invoke<ArrayBuffer>("read_promo_file", { id, name });
export const listPromos = () => invoke<string[]>("list_promos");

/** The custom war paints kept between runs (see viewer/customWarPaints.ts): a folder per paint in the app's config folder. */
export const importWarpaintFiles = (id: string, paths: string[]) => invoke<string[]>("import_warpaint_files", { id, paths });
export const writeWarpaintFile = (id: string, name: string, bytes: Uint8Array) =>
  invoke<void>("write_warpaint_file", bytes, { headers: { id: encodeURIComponent(id), name: encodeURIComponent(name) } });
/** A file of a custom war paint (a `.vtf` decoded when `decode`: `VTF0`, width, height, RGBA8). */
export const readWarpaintFile = (id: string, name: string, decode = false) => invoke<ArrayBuffer>("read_warpaint_file", { id, name, decode });
export const listWarpaints = () => invoke<string[]>("list_warpaints");
export const removeWarpaint = (id: string) => invoke<void>("remove_warpaint", { id });
/** A picture (RGBA8) as a war paint texture `.vtf` (DXT with its mip maps). */
export const encodeWarpaintVtf = (width: number, height: number, rgba: Uint8Array) => {
  const body = new Uint8Array(8 + rgba.length);
  new DataView(body.buffer).setUint32(0, width, true);
  new DataView(body.buffer).setUint32(4, height, true);
  body.set(rgba, 8);
  return invoke<ArrayBuffer>("encode_warpaint_vtf", body);
};
/** Writes a zip of files (name → bytes) to a path. */
export const writeZipFile = (path: string, files: [name: string, bytes: Uint8Array][]) => {
  const enc = new TextEncoder();
  const parts = files.map(([n, b]) => [enc.encode(n), b] as const);
  const body = new Uint8Array(parts.reduce((s, [n, b]) => s + 8 + n.length + b.length, 0));
  const dv = new DataView(body.buffer);
  let at = 0;
  for (const [n, b] of parts) { dv.setUint32(at, n.length, true); body.set(n, at + 4); at += 4 + n.length; dv.setUint32(at, b.length, true); body.set(b, at + 4); at += 4 + b.length; }
  return invoke<void>("write_zip_file", body, { headers: { path: encodeURIComponent(path) } });
};
export const removePromo = (id: string) => invoke<void>("remove_promo", { id });
/** Deletes a kept board's images that are not in `keep` (the files its board.json names); resolves to how many were deleted. */
export const prunePromo = (id: string, keep: string[]) => invoke<number>("prune_promo", { id, keep });

/** The pose library (files in the app's config folder): names newest first, save, load and delete. */
/** Rescans the workshop importer's zips (tf/workshop/import_source) without reindexing the game. */
export const refreshWorkshop = () => invoke<void>("refresh_workshop");

/** Takes dropped item zips to mount in place (read-only, this session only): the next workshop refresh shows them under the Workshop filter. */
export const mountItemZips = (paths: string[]) => invoke<void>("mount_item_zips", { paths });
/** Copies an item zip into tf/workshop/import_source (beside the importer's own): where it went, whether one of its name was replaced. */
export const installWorkshopZip = (path: string) => invoke<{ path: string; replaced: boolean; already: boolean }>("install_workshop_zip", { path });
/** Deletes a workshop item's zip (its file name, no .zip) from tf/workshop/import_source. */
export const deleteWorkshopZip = (name: string) => invoke<void>("delete_workshop_zip", { name });
/** The maps in the game's maps folder (names without .bsp). */
export const listMaps = () => invoke<string[]>("list_maps");
/** A map's picture that is not one of the game's menu thumbnails (Garry's Mod's `maps/thumb`, a workshop map's Workshop preview): a PNG or JPEG file's bytes, empty when there is none. */
export const mapThumbnail = (name: string) => invoke<ArrayBuffer>("map_thumbnail", { name });
/** A map's geometry, lightmap, props and spawn points (binary; see mapScene.ts). */
export const loadMap = (name: string) => invoke<ArrayBuffer>("load_map", { name });
/** The light of the loaded map at points (map units): per point its ambient cube (+X -X +Y -Y +Z -Z) and its key light. */
export interface MapLightAt { cube: [number, number, number][]; key: { dir: [number, number, number]; color: [number, number, number] } | null }
/** What a player moves against in the loaded map (see map_collision): a binary blob, empty without a map. */
export const mapCollision = (name: string) => invoke<ArrayBuffer>("map_collision", { name });
export const mapLightAt = (name: string, points: [number, number, number][]) => invoke<MapLightAt[] | null>("map_light_at", { name, points });
/** A model as a map places it: posed by its first sequence (binary, as loadModel). */
export const loadMapModel = (path: string) => invoke<ArrayBuffer>("load_map_model", { path });
/** The light a map baked into its static props of a model (`indices`: their numbers): RGBA per vertex of the model's meshes, all zero for none. */
/** A map's sounds: its ambient_generics, its soundscape zones and the soundscapes they play (see `workbench_core::map::map_sounds`). */
export interface MapSoundsJson {
  /** `soundlevel`: dB (0: heard everywhere), from the radius as CAmbientGeneric computes it. */
  ambients: { origin: [number, number, number]; waves: string[]; radius: number; soundlevel: number; volume: number; pitch: number; everywhere: boolean; silent: boolean; looped: boolean; /** The entity it plays from (SourceEntityName, lower case): it moves with it. */ source?: string | null }[];
  /** `positions`: where its position0..7 name (null: not named or not found). */
  zones: { origin: [number, number, number]; radius: number; soundscape: string; positions?: ([number, number, number] | null)[] }[];
  /** `position`: which of the zone's positions a sound plays at (-1: around the listener); `soundlevel` in dB. */
  soundscapes: Record<string, {
    looping: { wave: string; volume: number; pitch: number; position?: number; soundlevel?: number }[];
    random: { waves: string[]; time: [number, number]; volume: [number, number]; pitch: [number, number]; position?: number; soundlevel?: number }[];
  }>;
}
/** What a character says for a concept (the talker rules' best response to it and the criteria): a scene and its length; null: nothing. */
export interface SpokenResponse { kind: string; value: string; duration: number; contexts: string[] }
export const speakConcept = (concept: string, criteria: [string, string][]) => invoke<SpokenResponse | null>("speak_concept", { concept, criteria });
/** A class's death sound script entries, by how it died. */
export const classDeathSounds = (cls: string) => invoke<{ generic: string; crit: string; melee: string; explosion: string }>("class_death_sounds", { class: cls });
/** The voice command menus (Z, X, C): their items' concepts, labels and gestures. */
export const voiceMenus = () => invoke<{ concept: string; label: string; activity: string }[][]>("voice_menus");
export const mapSounds = (name: string) => invoke<MapSoundsJson>("map_sounds", { name });
export const loadMapPropLight = (map: string, path: string, indices: number[], skins: number[]) => invoke<ArrayBuffer>("load_map_prop_light", { map, path, indices, skins });
/** A map material's shader, parameters and base textures no bigger than `maxSize` (binary; see mapScene.ts). */
/** `levelCubemap`: the cubemap its `$envmap env_cubemap` reflects (`maps/<map>/c<x>_<y>_<z>`: a prop's nearest). */
/** A map material and its textures (`compressed`: its DXT ones as the files keep them, for a GPU that takes them). */
export const loadMapMaterial = (name: string, maxSize: number, levelCubemap?: string, compressed = false, pyroland = false) => invoke<ArrayBuffer>("load_map_material", { name, maxSize, levelCubemap: levelCubemap ?? null, compressed, pyroland });
/** A material as Pyroland shows it (its replacement; itself when it has none): the sky's faces. */
export const loadPyrolandMaterial = (path: string) => invoke<ArrayBuffer>("load_pyroland_material", { path });
/** The maps the game makes Pyroland of (cfg/mtp.cfg), lower case without ".bsp". */
export const pyrolandMaps = () => invoke<string[]>("pyroland_maps");
/** Which of these map materials reflect "the cubemap of the level" (env_cubemap). */
export const mapMaterialsReflect = (names: string[]) => invoke<boolean[]>("map_materials_reflect", { names });
/** Mounts the files a map packs (`tf/maps/<map>.bsp`), for the models only a map has. */
export const mountMap = (map: string) => invoke<void>("mount_map", { map });
/** A value that changes when those zips do. */
export const workshopStamp = () => invoke<string>("workshop_stamp");
export const listPoses = () => invoke<string[]>("list_poses");
/** Every saved pose as [name, file text], newest first. */
export const readPoses = () => invoke<[string, string][]>("read_poses");
/** Opens the poses folder in the file explorer; resolves to its path. */
export const openPosesFolder = () => invoke<string>("open_poses_folder");
export const savePoseFile = (name: string, contents: string) => invoke<void>("save_pose", { name, contents });
export const loadPoseFile = (name: string) => invoke<string>("load_pose", { name });
export const deletePoseFile = (name: string) => invoke<void>("delete_pose", { name });

/** Portable lighting presets, stored separately from scenes and poses. */
export const readLightSetups = () => invoke<[string, string][]>("read_light_setups");
export const saveLightSetup = (name: string, contents: string) => invoke<void>("save_light_setup", { name, contents });
export const deleteLightSetup = (name: string) => invoke<void>("delete_light_setup", { name });
export const openLightSetupsFolder = () => invoke<string>("open_light_setups_folder");

/**
 * Poses evaluated live (play mode): each request is [sequence, cycle, layers], the layers being [sequence, cycle, weight] triples of
 * sequences accumulated over it in order (those being faded out of, then the gestures); `params` are the encoded pose parameters.
 * Returns, per request, the local bone positions (bones * 3 floats) then rotations (bones * 4 floats).
 */
export type PoseRequest = [number, number, [number, number, number][]];
export const evalPoses = (path: string, requests: PoseRequest[], params: number[]) =>
  invoke<ArrayBuffer>("eval_poses", { path, requests, params });

export interface GibDefinition {model:string;bone:string;attachment:string;offset:number[];velocity:number[];burst:number;fadeTime:number}
export const playerGibs=(path:string)=>invoke<GibDefinition[]>("player_gibs",{path});

export interface ModelPhysics {solids:{index:number;bone:string;mass:number}[];joints:{parent:number;child:number;min:number[];max:number[];friction:number[]}[];collisionPairs:number[][];collisionRules?:boolean;selfCollisions?:boolean}
export const modelPhysics=(path:string)=>invoke<ModelPhysics>("model_physics",{path});

/** Blender executables found on this machine, newest first (desktop). */
export const findBlender = () => invoke<string[]>("find_blender");
/** The rig of a .blend file as JSON, read with Blender in the background (`blender`: the executable, empty for the newest found). */
export const exportBlendRig = (blend: string, blender: string) => invoke<string>("export_blend_rig", { blend, blender });

/** An image picked to replace a texture: a .vtf comes decoded (`VTF0`, width, height, RGBA8), any other file as it is. */
export const readTextureFile = (path: string) => invoke<ArrayBuffer>("read_texture_file", { path });
/** The text of a material's VMT as the game has it. */
export const readMaterialText = (path: string) => invoke<string>("read_material_text", { path });
/** A material made from edited VMT text (decode with `parseMaterial`); fails with the parse error. */
export const materialFromText = (path: string, text: string) => invoke<ArrayBuffer>("material_from_text", { path, text });
/** Opens a page of the app's releases on GitHub in the default browser. */
export const openReleasePage = (url: string) => invoke<void>("open_release_page", { url });
