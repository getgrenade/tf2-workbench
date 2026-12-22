import { visionParticle } from "./vision";
import { setPlayButton } from "./playButton";
import { ERROR_MODEL } from "./missingAssets";
import { MapParticles } from "./particles/mapParticles";
import { clearNativeParticleProblem, nativeParticleProblem } from "./particles/native";
import { hitSoundEntry, overrideStepSound, playSoundEntry, startSoundEntry, stepVolume, surfaceNamed, surfaceOf } from "./surfaces";
import { WeaponSounds } from "./weaponSounds";
import { icon as svgIcon, ICONS as LUCIDE, type IconName } from "../icons";
import { boundsOf, shadowApart, shadowLayer, shadowOf, shotRegions, solidForBounds, solidOf, type ShotEffects, type ShotEnv } from "./promo";
import { isRobotOnlyItem } from "./robotItems";
import { partsOf } from "./promoMask";
import { boardPsd, picturePsd } from "./promoPsd";
import { confirm, open, save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ImportedTaunt, TauntClassCheck, TauntImporterHost } from "../compiler/tauntImporterUi";
import { createCompilerUi, type PreviewApplication } from "../compiler/compilerUi";
import { importModel, MODEL_EXTENSIONS } from "../compiler/importModel";
import type { ImportedModel } from "../compiler/fbx";
import { buildPreviewModel } from "../compiler/preview";
import { isCompiledModel, loadModelSwaps, saveModelSwaps, swapMaterials, SWAP_EXTENSIONS } from "./modelSwaps";
import { createPropPanel, PROP_DRAG_TYPE } from "../props/propPanel";
import { PlacementGhost } from "./placementGhost";

/** What an entry of the Add menu dragged into the view carries: what it adds (`character`, `building:<kind>`). */
const ADD_DRAG_TYPE = "application/x-workbench-add";
import { L4D2_GAME, propLabel } from "../props/propList";
import { forgetThumbnail, propThumbnail } from "../props/propThumbs";
import { decodeTga, encodeTga, iconProblem, ICON_SAFE_ROWS } from "../compiler/tga";
import { fadeAmount, maskIcon, type IconFade } from "../compiler/iconMask";
import { particleSystemNames, pyrolandMaps, listCustomContent, customContentModels } from "../api";
import { searchPaths, importSourceDir, readItemSession, readPropSession, saveItemIcon, buildItem, buildProp, loadTextureFrames, readGameFile, readSourceFile, revealFile, sourceSiblings, sourceStamp, mountItemZips, installWorkshopZip, deleteWorkshopZip, listMaps, mapThumbnail, gameIcon, mapLightAt, mapCollision, type MapLightAt, refreshCustomContent, forgetReadFiles, mountMap } from "../api";
import { WorldCollision } from "./worldCollision";
import type { WorldBridge } from "./play";
import { FILE_DROP_EVENT, type FileDropDetail } from "../fileDrop";
import { parseTextureFrames, setStatTrakCount } from "./sourceMaterials";
import { collectionOf, gradeOf, parseLocalization, parsePaintKits, randomSeed, seedOf, warPaintWeaponOf, type PaintKitDefs } from "./warPaints";
import { isWarPaintCosmetic } from "./robotItems";
import { WarPaintCompositor, type WarPaint } from "./warPaintCompositor";
import { buildCustomPaints, carrySwaps, compiledTextures, slotLabels, withStickerShine, packageTextures, paintOwnTextures, paintTextures, readImport, type CompiledPaintInfo, type CustomDefinition, type CustomPaint, type CustomPaintFile } from "./customWarPaints";
import { readBlocks } from "./paintKitProto";
import { packReadme, slugOf } from "./warPaintPack";
import type { WarPaintCompilerHost } from "../compiler/warPaintCompilerUi";
import { askConfirm, modal } from "../dock/layoutDialogs";
import { encodeWarpaintVtf, importWarpaintFiles, listWarpaints, readWarpaintFile, removeWarpaint, writeWarpaintFile, writeZipFile } from "../api";
import { createWarPaintUi } from "./warPaintUi";
import { maxHealth, addCustomContent, previewInGame, cleanUpInGame, type InGameItem, type InGameWeapon } from "../api";
import { particleSystemFile } from "../api";
import { loadDefinitions } from "./particles/assets";
import { listModels, getWeaponProfile, importEffectZip, removeCustomEffect, type ViewmodelInfo, type WeaponProfile, type UnusualEffectInfo } from "../api";
import { activitySequence, clipMoves, clockSequence } from "./itemAnimations";
import { SniperScope } from "./sniperScope";
import { createQcAttachmentFinder, type QcModel } from "./qcAttachmentUi";
import { attachmentLocal, attachmentPlace } from "./qcAttachment";
import { setCrosshair } from "./screenOverlay";
import { behaviorPlan, loadBehavior, loadSegments, PARTNER_RANGE, segmentPlan } from "./tauntSegments";
import { WORKSHOP_RELOADED_EVENT } from "../compiler/tauntImporterUi";
import { planTauntFx, tauntSoundNames, TauntFxDriver } from "./tauntFx";
import { sequenceEvents, soundEntries, speakConcept, classDeathSounds, voiceMenus, type AnimEvent, type SoundEntry } from "../api";
import { lipSync, loadScene, npcVoiceLines, phonemeClasses, scenePlaying, voiceLines, type VoiceLine } from "../api";
import { closeVoiceLines, openVoiceLines } from "./voiceLinesUi";
import { FaceDriver, type FaceLine } from "./faceDriver";
import { flexKey, flexRealValue, type FlexGlobals } from "./flex";
import type { LipSync, PhonemeClasses, SceneData } from "./faceScene";
import { loadVoice, setSoundVolume, setUnderwaterSound, setVoiceMuted, setVoicePitchOf, soundVolume, stopAll as stopVoices, voiceMuted } from "./voicePlayer";
import { MapSounds, soundGain } from "./mapSounds";
import { GrappleVisual } from "./grappleVisual";
import { approachAngle, BUILD_OBJECTS, BUILD_ROTATION_SPEED, ENGINEER_METAL, EngyPdaMenu, placeBlueprint, type GroundRay, type MenuItemState } from "./engyPda";
import { loadModelFile as apiLoadModelFile, materialFromText, readMaterialText, readTextureFile } from "../api";
import { editedItems } from "./editedItems";
import { VmtEdits } from "./vmtEdits";
import { editsFor, loadMaterialEdits, saveMaterialEdits } from "./materialEditsStore";
import { bakeSequence, listSequences, loadMaterial as apiLoadMaterial, loadModel as apiLoadModel, loadSession, prepareWorkshopTaunt, readTextFile, saveSession, rewriteModelFile, writeAdjustedModel, writeBinaryFile, writeTextFile, type WorkshopTaunt } from "../api";
import { loadItemDb, workshopItemsAsZipped } from "./itemCatalog";
import { openItemStyles } from "./workshopStyles";
import { parseScene, type SceneEntity, type SceneFile } from "./scene";
import { deletePoseFile, openPosesFolder, readPoses, refreshWorkshop as refreshWorkshopCommand, savePoseFile, workshopStamp as workshopStampCommand } from "../api";
import { applyHandFile, parsePoseFile, poseForSkeleton, toHandFile, toPoseFile, type PoseData, type PoseFile } from "./poseRig";
import * as THREE from "three";
import { createItemsUi, TEMPORARY_ITEM, type Equipped, type ItemsEls } from "./itemsUi";
import { bakeVisDev, copyVisDev, loadVisDev, saveVisDev, type VisDevSettings } from "./visDev";
import { unpackRgb } from "./proxies";
import { spellPaints } from "./spellPaints";
import { PlayController, type PlayHost, type TauntPart, type TauntPlan } from "./play";
import { createNavGizmo } from "./navGizmo";
import { addGrouped, createBrowserView, createSortSelect, makeTile, setTileImage } from "./browserView";
import { createCameraUi } from "./cameraUi";
import { createSceneTabs } from "./sceneTabs";
import { gizmoKey } from "./gizmos";
import { createHierarchy, type HierarchyHooks, type OutlinerItem, type OutlinerNode, type Pick } from "./hierarchy";
import { editHistory } from "./editHistory";
import { PARTNER_PLACES, PARTNER_POSES, POSE_PROPS, partnerPose, posePropPose, type PoseProp } from "./partnerPoses";
import type { PlacementHistory } from "./placementHistory";
import { cameraSize, horizontalFov, nearestRatio, verticalFov, type SceneCamera } from "./cameraData";
import { combine, createBoxSelect, type BoxHits, type BoxMode } from "./boxSelect";
import { createTransformFields } from "./transformFields";
import { openMenu, type MenuItem } from "./popMenu";
import { createStillsWriter, recordVideo, type VideoOptions } from "./videoRecorder";
import { toggleVideoPanel } from "./videoUi";
import { createPostUi } from "./postEffects";
import { createSkyUi } from "./skyUi";
import { createReflectionUi } from "./reflectionUi";
import { CUBEMAP_MATERIAL, loadCubemapTexture } from "./reflection";
import { DEFAULT_REFLECTION, type ReflectionState } from "./reflectionState";
import { createGroundUi } from "./groundUi";
import { createWeatherUi } from "./weatherUi";
import { DEFAULT_WEATHER, type WeatherState } from "./weather";
import { DEFAULT_GROUND, type GroundState } from "./groundPlane";
import { DEFAULT_SKY, loadSkyTexture, type SkyState } from "./skybox";
import { MapScene, type Holiday, type MapSurface } from "./mapScene";
import { OBJECTIVE_ITEMS, OBJECTIVE_SLOT, flagStyles, objectiveFlag, objectiveMapOf } from "./objectiveItems";
import { pickSpawn } from "./triggerHurt";
import { countOf, newPostId, POST_KINDS, statesOf, type PostItem, type PostKind } from "./postStack";
import { entityHidden, isInside, newGroupName, parseGroups, withDescendants, type HierarchyGroup } from "./hierarchyTree";
import { createBodyPicker, createHideTools, type HideTool } from "./bodyPicker";
import { createTexturePreview, type PreviewItem } from "./texturePreview";
import { decodeReplacement, REPLACEMENT_EXTENSIONS, TextureOverrides } from "./textureOverrides";
import { closePaintChart, openPaintChart, type ChartCell } from "./paintChart";
import { openRandomLoadout, regionLabel, rollLoadout, type LoadoutRule, type RollSettings } from "./randomLoadout";
import { choosePose, NOT_A_POSE, NOT_ROLLED_TAUNT, rollFace, type PoseChoice, type PoseSource } from "./randomPose";
import { layoutChart } from "./chartLayout";
import { bodyMasksLoaded } from "./bodyMasks";
import { DEFAULT_CHART, DEFAULT_TEXT, LINEUP_SPACING, PROMO_FOV, aimDirection, layer, measureContent, openPromo, textLayer, type ChartCellRect, layerRect, renderText, renderPicture, type ChartSpec, type PromoLayer, type PromoPicture, type PromoText, type ShotSpec } from "./promo";
import { EXPORT_SIZES, boardShotEffects, showBoard, type BoardHost, type ShownBoard } from "./promoBoard";
import { boardFileText, forgetBoard, loadBoards, readBoardFile, saveBoard, type Written } from "./promoStore";
import type { PaintChartOpts, TransformHint } from "./viewer";
import { isJunkSequence } from "./sequenceFilter";
import { animationSets, weaponForSequence } from "./sequenceWeapon";
import { npcWeaponFor, type NpcWeapon } from "./npcWeapons";
import { FRONTIER_JUSTICE_GUITAR, FRONTIER_JUSTICES, TAUNT_WEAPONS, tauntWeaponIds } from "./tauntWeapons";
import { paramsToSetup } from "../compiler/jiggleBones";
import { turnTowards } from "../compiler/boneAxes";
import type { JiggleParams } from "./jiggle";
import { defaultBodyGroupsFor, type BodyGroup } from "./bodyGroups";
import { itemIcon, purgeIcons } from "./itemIcons";
import { reloadItemDb } from "./itemCatalog";
import type { PoseHud } from "./poseHud";
import { createRigControls, type RigControls } from "../rig/rigControls";
import type { LimbId } from "./poseRig";
import type { CaptureMouse } from "./playMouse";
import { CLASS_SPEED, PLAY_KEYS, PLAY_ACTIONS, PLAY_DAMAGE_ACTIONS, PLAY_SLOTS, encodeParam, setsOf, type PlaySlot } from "./playLogic";
import { TauntPicker, rememberTaunt } from "./tauntPicker";
import { AUSTRALIUM, PYROLAND_LOOK, newestFirst, itemImageFor, itemMaterialOverride, itemModelFor, packModels, slotForClass, loadoutCategory, itemSkinFor, itemUsableBy, isArmWeapon, parseAnimInfo, parseClip, parseMaterial, parsePayload, tauntPropSequence, tauntSequence, weaponIdleSequences, type ClipData, type ItemDb, type ItemInfo, type PaintInfo, type MaterialData, type ModelData, type SequenceInfo } from "./payload";
import { createWeaponsUi, type WeaponsEls } from "./weaponsUi";
import { loadSettings, onSettingsChange, settings, updateSetting } from "../settingsStore";
import { accentHex } from "../theme";
import { zombieFamily, type Actor } from "./actor";
import { DISPENSER_MAX_METAL, defaultFx, type BuildingFx } from "./buildingFx";
import { BOSSES, GIANT_SCALE, HL2_CITIZEN_GROUPS, ROBOTS, ZOMBIE_EMERGE, bossOf, hl2Keys, l4d2Keys, robotOf, sameKindAs } from "./npcs";
import { BUILDINGS, MINI_SENTRY_SCALE, buildingCls, buildingKeyCls, buildingLabel, buildingOf, buildingSkin, classPath, defaultBuildingSequence, isBuildingCls, type BuildingKey, type BuildingStage, type TeleporterMode } from "./buildings";
import { deltaClip, Rig, SOURCE_TO_VIEWER } from "./animator";
const VIEW_TO_SOURCE = SOURCE_TO_VIEWER.clone().invert();
import { addFavorite, bakeClip, blendingTaunts, forgetClips, createAnimUi, favoriteSequences, newAnimState, recentSequences, removeFavorite, specialPoses, type AnimEls, type AnimState } from "./animUi";
import { createFlexUi, flexGlobalsFor, type FlexEls } from "./flexUi";
import { applyPoseFaceFlex, clearPoseFaceFlex, type PoseFlexOverride } from "./poseFlex";
import { analyzeFace, FaceRig, type FaceLayout } from "./faceRig";
import { DEFAULT_FOV_X, DEFAULT_POINT_LIGHT, Viewer, type CosmeticSpec, type FollowMode, type LightState, type PointLightState } from "./viewer";
import { createLightingUi } from "./lightingUi";
import { MAX_LIGHTS, defaultLightingRig, newRigLight, parseLightingRig, type RigLight } from "./lighting";
import { blankUnusuals, isGenteelSmoke, loadParticleModel, parseUnusualSettings, loadUnusualCatalog as fetchUnusualCatalog, customEffectZips, type UnusualSettings } from "./particles/assets";
import { particleHelperMissing } from "./particles/native";
import { DEFAULT_SHADOW, type ShadowParams } from "./shadowMath";
import { parseStudio, studioAo, studioRigLights, DEFAULT_STUDIO, STUDIO_LABELS, STUDIO_ROLES, type StudioLight } from "./studioLight";
import { createLightRigPanel, DEFAULT_SCENE_RIG } from "./lightRigPanel";
import { createMapPanel, DEFAULT_MAP_SETTINGS, type MapSettings } from "./mapPanel";
import { KILLSTREAKERS, NO_KILLSTREAK, SHEENS, hasKillstreak, killstreakEyes, sheenTint, sheenWait, type Killstreak } from "./killstreak";
import { SPY_MASKS, spyMaskFamily } from "./spyMask";
import { CONDITION_CLASS, CONDITION_KEYS, CONDITION_LABELS, anyCondition, parseConditions, uberMaterialPath, type ConditionKey, cigaretteEffects, coversSpyHead } from "./conditions";
import { DEFAULT_FOG, MIST_PRESET, parseFog, type FogState } from "./fog";
import { createBackdropPicker } from "./backdropPicker";
import { colourBackdrop } from "./backdropPresets";
import { loadBackdropPictures, type Backdrop } from "./promo";
import { DEFAULT_AO, parseAo, type AoState } from "./aoMath";
import { binding, displayBinding, hotkeyMatches, redoMatches, type HotkeyId } from "../hotkeys";
import { buildPsd } from "./layerExport";
import { PART_LABEL, PART_SUFFIX, parseLightsFile, parsePostFile, partFilter, partPath, type ScenePart } from "./sceneParts";
import { LOOK_KINDS, defaultLook, parseLook, type LookKind, type LookStates } from "./look";
import { createLookEditors } from "./lookUi";
import { DEFAULT_RIM_LIGHT, parseRimLight, type RimLightState } from "./rimLight";
import { lineupPose, type LineupClass } from "./websiteLineup";
import { WEBSITE_LINEUP } from "./websiteLineupData";
import { MEET_THE_TEAM } from "./meetTheTeam";
import { MAIN_MENU_POSES } from "./mainMenuPosesData";
import { loadCounter } from "../loadingSpinner";
import { FOOTPRINTS, footprintColor, footprintSystem, parseSpells, weaponSpellsFor, withSpells, wornSpells, type ItemSpells } from "./halloweenSpells";
import { MAX_PLACED_EFFECTS, type PlacedEffect } from "./particles/placedEffects";
import { createEffectPanel, EFFECT_DRAG_TYPE, openEffectBrowser } from "./effectBrowser";

/** A line shown over the view for a few seconds (Play mode's reports: why a weapon does not fire, what its projectiles did). */
let playNoticeTimer = 0;
function playNotice(text: string) {
  let el = document.getElementById("playNotice");
  if (!el) {
    el = document.createElement("div");
    el.id = "playNotice";
    el.style.cssText = "position:fixed;left:50%;top:56px;transform:translateX(-50%);z-index:9999;max-width:80vw;padding:6px 12px;border-radius:6px;background:rgba(0,0,0,.8);color:#fff;font:13px/1.4 Consolas,monospace;pointer-events:none;white-space:pre-wrap";
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(playNoticeTimer);
  playNoticeTimer = window.setTimeout(() => { if (el) el.hidden = true; }, 6000);
}


/** The models (and their materials) and maps the view is waiting for: the TF logo turns over the view while any is loading. */
const viewLoads = loadCounter(() => document.getElementById("canvasWrap"));
const loadModel = (path: string, lod?: number) => viewLoads.track(apiLoadModel(path, lod));
const loadModelFile = (path: string) => viewLoads.track(apiLoadModelFile(path));
const loadMaterial = (path: string) => viewLoads.track(apiLoadMaterial(path));

/** A loadout slot as the first-person animation tabs group it: the PDAs, the Engineer's toolbox and the Spy's sapper together. */
function vmSlotTab(slot: string): string {
  const s = slot.toLowerCase();
  return s === "primary" || s === "secondary" || s === "melee" || s === "action" ? s : /^(pda|pda2|building)$/.test(s) ? "pda" : "other";
}
/** The animation set of a viewmodel sequence's activity (ACT_ITEM1_VM_DRAW: item1; ACT_GRAPPLE_PULL_IDLE: grapple); "" for the generic ACT_VM_. */
function vmActivitySet(activity: string): string {
  const a = activity.toUpperCase();
  if (!a.startsWith("ACT_") || a.startsWith("ACT_VM_")) return "";
  const rest = a.slice(4);
  const m = /^(.+?)_(?:VM_|RELOAD_|RELOAD$|PRIMARYATTACK|DRAW|IDLE|FIRE_|PULL_|ATTACK_)/.exec(rest);
  return (m ? m[1] : rest).toLowerCase();
}
/** The slot of an animation set no weapon of the class names, by its name. */
function vmSetGuess(set: string): string {
  if (/^primary/.test(set)) return "primary";
  if (/^secondary|revolver/.test(set)) return "secondary";
  if (/^melee|backstab/.test(set)) return "melee";
  if (/pda|bld|building|sapper/.test(set)) return "pda";
  if (/grapple|spell|throwable|ball|passtime/.test(set)) return "action";
  return "other";
}

/** What the characters of Add > All classes start in, with its label in the menu. */
type ClassesStart = "ref" | "winner" | "loser" | "menu" | "website" | "mainmenu" | "team" | "primary" | "secondary" | "melee";
const ALL_CLASSES_STARTS: [ClassesStart, string][] = [
  ["ref", "Reference pose"], ["winner", "Competitive winner"], ["loser", "Competitive loser"], ["menu", "Selection menu idle"],
  ["website", "TF2 website lineup"], ["mainmenu", "Main menu poses"], ["team", "Meet the Team pose"], ["primary", "Primary"], ["secondary", "Secondary"], ["melee", "Melee"],
];
/** The classes of Add > All classes, left to right (as they stand in the game's group pictures). */
/**
 * The slot of the stock weapon each class's competitive win and loss idles are made for: the primary (the Engineer's shotgun, the
 * Demoman's grenade launcher, the Medic's syringe gun, ...), but the Spy's knife.
 */
const COMPETITIVE_SLOT: Record<string, string> = { spy: "melee" };
/** The same for the class selection menu's idle: the primary, but the Engineer's wrench, the Spy's knife and the Medic's medigun. */
const MENU_SLOT: Record<string, string> = { engineer: "melee", spy: "melee", medic: "secondary" };
/** How far behind the characters already in the scene the row of Add > All classes stands (Source units). */
const ROW_BEHIND = 90;
const ALL_CLASSES_ORDER = ["pyro", "engineer", "spy", "heavy", "sniper", "scout", "soldier", "demo", "medic"];
/** The classes of Add > Heads in the game's order (as the class picker has them): five in the top row, four below. */
const HEADS_ORDER = ["scout", "sniper", "soldier", "demo", "medic", "heavy", "pyro", "spy", "engineer"];
/** The body groups a head of Add > Heads shows: the head (its eyes, a Pyro's mask), and the Medic's and the Sniper's glasses; no hat. */
const HEAD_PARTS = ["head", "glasses"];
/** How Add > Heads lays its heads out (remembered): the gap between two in a row, between the rows (Source units), and the order. */
interface HeadsLayout { spacing: number; rowGap: number; random: boolean }
const HEADS_KEY = "tf2workbench.headsLayout";

/** Label, model file name under models/player, and the class name items_game.txt uses. */
/** The model a character is drawn with: a merc's HWM model when it is set to (see Entity.hwm), else its class's or the building's or prop's. */
const modelPath = (e: { cls: string; hwm?: boolean; body?: string }, cls = e.cls) => {
  const merc = CLASSES.some(([, m]) => m === cls);
  // (a merc with a body of its own, any model: it wears the class's cosmetics, which follow the bones of the same names)
  if (merc && e.body) return e.body;
  return e.hwm && merc ? `models/player/hwm/${cls}.mdl` : classPath(cls);
};

const CLASSES: [label: string, mdl: string, gameClass: string][] = [
  // (the game's own order: the class menu's and the scoreboard's)
  ["Scout", "scout", "scout"],
  ["Soldier", "soldier", "soldier"],
  ["Pyro", "pyro", "pyro"],
  ["Demoman", "demo", "demoman"],
  ["Heavy", "heavy", "heavy"],
  ["Engineer", "engineer", "engineer"],
  ["Medic", "medic", "medic"],
  ["Sniper", "sniper", "sniper"],
  ["Spy", "spy", "spy"],
];
/** The class a new character starts as (a new scene's single Soldier). */
const DEFAULT_CLASS = "soldier";

/**
 * The Attributes panel's footsteps: a jingle added to each step (add_jingle_to_footsteps: the Jingle Belt's bells, 2 the higher ones) or
 * a footstep sound set in their place (override_footstep_sound_set: 1 the Ball-Kicking Boots' soccer cleats, 9 the Sprinting
 * Cephalopod's tentacles; GetOverrideStepSound).
 */
const FOOTSTEPS = [
  { value: "normal", label: "Normal", jingle: 0, footsteps: 0 },
  { value: "jingle", label: "Jingle bells", jingle: 1, footsteps: 0 },
  { value: "jingle2", label: "Higher jingle bells", jingle: 2, footsteps: 0 },
  { value: "cleats", label: "Soccer cleats", jingle: 0, footsteps: 1 },
  { value: "octopus", label: "Tentacles", jingle: 0, footsteps: 9 },
] as const;

interface Els {
  wrap: HTMLElement;
  /** Container the class icon buttons are built into. */
  classes: HTMLElement;
  wire: HTMLInputElement;
  jiggle: HTMLInputElement;
  worldLods: HTMLInputElement;
  worldHoliday: HTMLSelectElement;
  fov: HTMLInputElement;
  info: HTMLElement;
  azimuth: HTMLInputElement;
  elevation: HTMLInputElement;
  intensity: HTMLInputElement;
  lightColor: HTMLInputElement;
  ambient: HTMLInputElement;
  ambientColor: HTMLInputElement;
  follow: HTMLInputElement;
  gizmo: HTMLInputElement;
  ao: {
    on: HTMLInputElement;
    strength: HTMLInputElement;
    radius: HTMLInputElement;
    power: HTMLInputElement;
    tint: HTMLInputElement;
    bleed: HTMLInputElement;
    reset: HTMLButtonElement;
  };
  rimLight: {
    on: HTMLInputElement; allAround: HTMLInputElement; color: HTMLInputElement;
    strength: HTMLInputElement; width: HTMLInputElement; direction: HTMLInputElement; softness: HTMLInputElement; reset: HTMLButtonElement;
    painted: HTMLInputElement; cutoff: HTMLInputElement; edgeSoftness: HTMLInputElement;
  };
  fog: {
    on: HTMLInputElement;
    color: HTMLInputElement;
    top: HTMLInputElement;
    bottom: HTMLInputElement;
    middle: HTMLInputElement;
    softness: HTMLInputElement;
    view: HTMLInputElement;
    style: HTMLSelectElement;
    scale: HTMLInputElement;
    coverage: HTMLInputElement;
    detail: HTMLInputElement;
    speed: HTMLInputElement;
    wind: HTMLInputElement;
    shafts: HTMLInputElement;
    bands: HTMLInputElement;
    reset: HTMLButtonElement;
  };
  shadow: {
    on: HTMLInputElement;
    azimuth: HTMLInputElement;
    length: HTMLInputElement;
    blur: HTMLInputElement;
    opacity: HTMLInputElement;
    reset: HTMLButtonElement;
  };
  lightReset: HTMLButtonElement;
  point: {
    on: HTMLInputElement;
    azimuth: HTMLInputElement;
    elevation: HTMLInputElement;
    distance: HTMLInputElement;
    range: HTMLInputElement;
    falloff: HTMLInputElement;
    intensity: HTMLInputElement;
    color: HTMLInputElement;
    marker: HTMLInputElement;
    reset: HTMLButtonElement;
  };
  focusFace: HTMLButtonElement;
  focusBody: HTMLButtonElement;
  focusAll: HTMLButtonElement;
  unusual: { hat: HTMLSelectElement; taunt: HTMLSelectElement; hatClear: HTMLButtonElement; tauntClear: HTMLButtonElement; restart: HTMLButtonElement; status: HTMLElement; search: HTMLInputElement; catalog: HTMLElement; bar: HTMLElement; loadZip: HTMLButtonElement; custom: HTMLElement };
  anim: AnimEls;
  face: { scene: HTMLInputElement; mute: HTMLButtonElement; pick: HTMLSelectElement; keep: HTMLButtonElement; lines: HTMLButtonElement; info: HTMLElement };
  flex: FlexEls;
  /** RED / BLU team buttons. */
  teams: HTMLButtonElement[];
  pose: {
    /** The controls over the 3D view (toolbar, body map, hand bar). */
    hud: PoseHud;
    /** The docked Pose tab: the pose library. */
    status: HTMLElement;
    name: HTMLInputElement;
    save: HTMLButtonElement;
    saveHand: HTMLButtonElement;
    filter: HTMLElement;
    folder: HTMLButtonElement;
    library: HTMLElement;
    search: HTMLInputElement;
    foot: HTMLElement;
    count: HTMLElement;
  };
  capture: {
    shot: HTMLButtonElement;
    psd: HTMLButtonElement;
    video: HTMLButtonElement;
    status: HTMLElement;
    menu: HTMLButtonElement;
    paintChart: HTMLButtonElement;
    promo: HTMLButtonElement;
    randomLoadout: HTMLButtonElement;
  };
  entities: {
    list: HTMLElement;
    add: HTMLButtonElement;
    buildPanel: HTMLElement;
    spacing: HTMLInputElement;
  };
  items: ItemsEls;
  weapons: WeaponsEls;
  isIndexed: () => boolean;
  /** Brings a panel of the docks to the front (showing it when it was hidden). */
  reveal: (id: string) => void;
}

// hlmv defaults: white directional light from the front, 0.3 ambient, light fixed to the camera.
const DEFAULT_LIGHT = { azimuth: 0, elevation: 0, intensity: 1, color: "#ffffff", ambient: 0.3, ambientColor: "#ffffff", followCamera: true };

/** What a new character plays, and how, when it is not simply the class default (a copy, or a restored scene). */
interface AnimPreset {
  seq?: number;
  seqName?: string;
  encoded?: number[];
  /** The playback clock to start from, read when the animation is loaded. */
  playback?: () => { time: number; speed: number; loopAll: boolean; playing: boolean } | null;
  /** An edited pose (bones by name) to put on the character once its model and animation are loaded (a restored scene). */
  pose?: { bones: string[]; pos: Float32Array; quat: Float32Array; scale?: Float32Array; editing?: boolean };
}

/** One character in the scene and everything the panels show for it. */
/** An animation a character played, kept to put back (see animationOf). */
interface SavedAnimation {
  modelPath: string;
  seqName: string;
  encoded: number[];
  time: number;
  playing: boolean;
}

interface Entity {
  /** The war paint of each weapon the character has held, by item id: each weapon keeps its own, whatever the others have. */
  warPaints?: Map<number, WarPaint>;
  /** The skins made for the worn cosmetics made to take a war paint (the Yeti Park Hardhat), by item id, with what each was made from. */
  cosmeticWarPaints?: Map<number, { key: string; tex: THREE.Texture }>;
  /** Each weapon's unusual effect (item id: effect id), shown while it is held. */
  weaponUnusuals?: Map<number, number>;
  /** The weapon held as each class (by game class; null: empty hands), so switching class and back brings the weapon back. */
  heldByClass?: Map<string, number | null>;
  /** The war paint's skin on the held weapon now, with what it was made from. */
  warPaintSkin?: { key: string; tex: THREE.Texture } | null;
  /** Counts the war paint skins asked for, so a slower one never replaces a newer. */
  warPaintToken?: number;
  unusuals: UnusualSettings;
  unusualError: string;
  /** A worn item sets the player skin override (a Voodoo-Cursed soul): the class model is drawn in its zombie skin family. */
  zombie?: boolean;
  /** A Spy's disguise mask: the class whose face it shows (null or absent: no mask). */
  spyMask?: string | null;
  id: number;
  actor: Actor;
  /** The name given in the hierarchy (absent: the class). */
  name?: string;
  /** The hierarchy group it is in. */
  group?: string;
  /** Hidden by its eye in the hierarchy. */
  hidden: boolean;
  /** Model name under models/player ("soldier"). */
  cls: string;
  /** A merc drawn with its HWM model (models/player/hwm: the high-detail head, with more face flexes), not the game's own. */
  hwm?: boolean;
  /**
   * A merc drawn with any model as its body (`models/....mdl`: a workshop character such as a buff Pyro), wearing the class's cosmetics and
   * weapons, which are merged onto its bones by their names (a model of the game's skeleton takes them as the class's own does).
   */
  body?: string;
  /** A prop's paint (0xRRGGBB) on its tintable materials (ItemTintColor, Garry's Mod's PlayerColor), as a worn item's; absent: none. */
  tint?: number;
  /**
   * The character a prop is attached to (its id): the prop is drawn on that character, its bones following the bones of the same names
   * (as a worn item's do), and its own copy is hidden.
   */
  attachedTo?: number;
  /** Held on this bone of what it is attached to (its place on the bone in `attachLocal`), not bonemerged (it shares no bones with it). */
  attachBone?: string;
  attachLocal?: THREE.Matrix4;
  /** A colour it is marked with in the outliner (#rrggbb), in place of its icon. */
  tag?: string;
  /** Team skin family: 0 RED, 1 BLU. */
  team: number;
  /** The cosmetics browser's state (the full loadout, including items the class cannot wear right now). */
  items: { loadout: Equipped[]; activeId: number | null };
  /** The part of the loadout last applied to the character (what a team change reapplies). */
  applied: Equipped[];
  /** The picked weapon or taunt, as picked. */
  held: ItemInfo | null;
  /** The weapons worn besides it (a shield, the Razorback, the Gunboats: one a slot), as picked. */
  wornWeapons: ItemInfo[];
  /** Play mode: the arm weapon equipped in his melee slot (the Gunslinger), shown as it is while another weapon is out (not saved). */
  equippedArm?: ItemInfo | null;
  /** The arm weapon he had before Play mode (which equips its own melee): put back when it ends. */
  armOutsidePlay?: ItemInfo | null;
  /** The style picked for a weapon or a worn weapon (item id: its index in the item's styles): the broken Neon Annihilator, a canteen's power-up. */
  weaponStyles?: Map<number, number>;
  /** The killstreaks of its weapons (by item id): the held one's sheen and eye effect are shown. */
  killstreaks?: Map<number, Killstreak>;
  /** The weapons the character has festivized (by item id): a Festivizer's lights are drawn on them while held. */
  festive?: Set<number>;
  /** What an item does set by hand in the Attributes panel (by item id), over what it does in the game: its jingle with each step, a canteen. */
  itemAttrs?: Map<number, { jingle?: number; footsteps?: number; canteen?: boolean }>;
  /** The weapons with a Strange counter on them (by item id: the count it shows), drawn on them while held. */
  statClock?: Map<number, number>;
  /** The Spirit of Giving's gifts given (its strange count): how big its heart beats (unset: SPIRIT_OF_GIVING_GIFTS). */
  giftsGiven?: number;
  /** The weapons with a backpack of their own (packModels) drawn as the backpack alone: the weapon is held but not shown. */
  packOnly?: Set<number>;
  /** Its items' Halloween spells besides the paints (by item id: a weapon's Pumpkin Bombs, a cosmetic's footprints; see halloweenSpells.ts). */
  spells?: Map<number, ItemSpells>;
  anim: AnimState;
  /** Buildings only: what the building is doing (see buildingFx.ts). */
  fx: BuildingFx;
  /** Flex controller values by name. */
  flex: Map<string, number>;
  /** Body groups set by hand (lowercase part name -> model index); they win over what the cosmetics set. */
  bodyManual: Map<string, number>;
  /** The body groups the worn cosmetics ask for. */
  bodyItems: Record<string, number>;
  loadoutToken: number;
  showToken: number;
  /** The level of detail the character and its cosmetics are drawn at (0 is the full model). */
  lod: number;
  /** With the World panel's LODs on: the LOD metric it was last drawn for (see Viewer.lodMetric), the LODs that gave (its class model's
   *  and each of its items'), and the models of its items (each at its own LOD for that metric). */
  lodMetric?: number | null;
  lodSig?: string;
  lodItems?: Set<string>;
  lodBusy?: boolean;
  /** What drives the face now (the scene of the animation, a taunt's); see faceDriver.ts. */
  face?: FaceDriver | null;
  faceToken?: number;
  /** The look-up of the scene face of the animation now playing (settled when the face is on or known to be none). */
  facePending?: Promise<void>;
  /** The sliders' values from before a paused scene face was shown on them. */
  heldFlex?: Map<string, number>;
  /** A pose's temporary face flex and whether the user changed it. */
  poseFlex?: PoseFlexOverride;
  /** The whole face a pose put on (Meet the Team's), as it put it: taken off with the pose unless edited since. */
  poseFace?: Map<string, number>;
  /** The HWM model was switched on by a pose's face (not by hand): switched off again with it, unless the face was edited since. */
  poseHwm?: boolean;
  /** The game class the character was last shown as (the Spy's cigarette is lit when it becomes a Spy). */
  classSeen?: string;
  /** The flex sliders hold a face a random roll put there. */
  rolledFlex?: boolean;
  /** The sounds the face's scene says (for the choice of line where a sound has several). */
  faceSounds?: { name: string; waves: string[] }[];
  /** The line picked for a sound of several (lower-case sound name -> index into its waves). */
  voicePicks?: Map<string, number>;
  /** A voice line the browser put on the face (its name); the animation's scene waits until it is let go. */
  faceVoiceLine?: string;
  /** What keeps the sounds and particles of the animation now playing in step with it (a taunt's); see tauntFx.ts. */
  tauntFx?: TauntFxDriver | null;
  tauntFxToken?: number;
  /** The sequence of the taunt Play mode is playing (its sounds, particles and face follow it, not the Animation panel's). */
  playTauntSeq?: string | null;
  /** Which part of the taunt that is, its scene, and whether the taunt is the held one's (not a weapon's own). */
  playTauntPart?: { kind: "main" | "remap" | "outro"; scene?: string; own: boolean; offset?: number } | null;
  /** The sounds the held taunt's item plays in Play mode (its success sound and sound loop: see playTauntItemSounds). */
  playTauntSounds?: { name: string; looping: boolean; channel: string; timer: number; handle: { stop(): void } | null; stopped: boolean }[];
  /** What the character played before a taunt was picked (it comes back when the taunt is put away). */
  beforeTaunt?: SavedAnimation;
  /** The held weapon is the stock stand-in of the sequence picked (see holdForSequence), not one picked by hand. */
  autoHeld?: boolean;
  /** The other character a two-character pose brought (Meet the Scout's Heavy with the Scout), or the one that brought this one: picking
   * the pose again does not bring another. */
  posePartner?: Entity;
  /** Brought by a pose and not touched since (never selected): it goes when the one that brought it is put in another pose. */
  posePartnerAuto?: boolean;
  /** The world model an NPC or another game's character holds for its sequence now (npcWeaponFor), null: empty hands. */
  npcWeapon?: string | null;
  /** The prop a pose brought (the WAR pose's sack under the Soldier's boot): it goes as a pose's partner does. */
  poseProp?: Entity;
  /** The pose that brought this prop (the name it is listed by). */
  posePropOf?: string;
  /** The held weapon is a pose's, held though the class has none of it (Meet the Scout's Scout with the Heavy's Sandvich). */
  poseWeaponAnyClass?: boolean;
  /** The worn weapons a pose put on (the Demoman WAR pose's Chargin' Targe): taken off again when another sequence is picked. */
  autoWorn?: Set<number>;
  /** What a pose holds in the other hand (the Engineer's toolbox besides his wrench): put away when another sequence is picked. */
  leftHeld?: ItemInfo | null;
  /** The held weapon is drawn as another model for what is played (the Spy's website and main menu poses' w_revolver, the Frontier Justice's taunt guitar: see applyLoadout). */
  heldSwapped?: boolean;
  /** The weapon held before a taunt was picked (the one a taunt that takes out a weapon of its slot uses: tauntWeaponFor). */
  weaponBeforeTaunt?: ItemInfo | null;
  /** A partner taunt: the character that joined his (he is the one taunting), or the one whose he joined (he is the partner). */
  tauntPartner?: Entity;
  partnerOf?: Entity;
  /**
   * His loadout: the weapon last held in each slot (by slot, for his class). A taunt that takes out a slot's weapon (The Punchline the
   * Spy's revolver, `taunt force weapon slot`) takes out this one, as the game takes out the one equipped, whatever is in his hands.
   */
  slotWeapons?: Map<string, ItemInfo>;
  /** The held weapon is held but not drawn (a promo shot's Models: see ShotSpec.weaponHidden). */
  weaponHidden?: boolean;
}

/** The "Viewer" tab: class picker, light controls and the 3D view. */
/** The next way of following a character (C, and the follow chip): static, from behind (third person), its own eyes (first person). */
/** g_TFClassViewVectors: how high each class's eyes are over its feet, standing (crouched, all at VEC_DUCK_VIEW: 45). */
const CLASS_VIEW_HEIGHT: Record<string, number> = { scout: 65, soldier: 68, pyro: 68, demoman: 68, heavy: 75, engineer: 68, medic: 75, sniper: 75, spy: 75 };
/** (Behind it, third person, is a Play mode camera: outside it the next after static is first person.) */
const nextFollowMode = (mode: FollowMode | undefined, playing = true): FollowMode => (mode === "static" ? (playing ? "behind" : "first") : mode === "behind" ? "first" : "static");

/** A mouse with its left or right button lit (as Blender's status bar draws them). */
function mouseGlyph(button: "LMB" | "RMB" | "MMB"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 10 14");
  svg.setAttribute("class", "hintMouse");
  svg.setAttribute("aria-label", button);
  const lit = button === "LMB" ? "M1 6V5a4 4 0 0 1 4-4v5z" : button === "RMB" ? "M9 6V5a4 4 0 0 0-4-4v5z" : "M4 2h2v3H4z";
  svg.innerHTML = `<rect x="1" y="1" width="8" height="12" rx="4" fill="none" stroke="currentColor"/><path d="${lit}" fill="currentColor"/>`;
  return svg;
}

/** The keys that work now with the transform tools, on the left of the view's top bar: key caps and mice, a word each (Blender's status bar). */
function showTransformHints(hints: TransformHint[]) {
  const header = document.getElementById("viewHeader");
  if (!header) return;
  let bar = document.getElementById("viewHints");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "viewHints";
    header.prepend(bar);
  }
  bar.replaceChildren(...hints.map((h) => {
    const item = document.createElement("span");
    item.className = h.on ? "hint on" : "hint";
    if (h.before) {
      // (part of what to do, as the keys are: in their colour, not the result's)
      const pre = document.createElement("span");
      pre.className = "hintPre";
      pre.textContent = h.before;
      item.append(pre);
    }
    for (const k of h.keys) {
      if (k === "LMB" || k === "RMB" || k === "MMB") { item.append(mouseGlyph(k)); continue; }
      const kbd = document.createElement("kbd");
      kbd.textContent = k;
      item.append(kbd);
    }
    const label = document.createElement("span");
    label.className = "hintLabel";
    if (h.widths?.length) {
      // (every label it switches between in one place, the others unseen: as wide as the widest)
      label.classList.add("fixed");
      for (const text of new Set([h.label, ...h.widths])) {
        const option = document.createElement("span");
        option.textContent = text;
        if (text !== h.label) option.className = "unseen";
        label.append(option);
      }
    } else label.textContent = h.label;
    item.append(label);
    return item;
  }));
}

/** The ball a pose with one in the other hand shows for the weapon held: the Sandman's baseball, the Wrap Assassin's ornament. */
const BALLS: Record<number, string> = {
  44: "models/weapons/v_models/v_baseball.mdl",
  648: "models/weapons/c_models/c_xms_festive_ornament.mdl",
};
/** For weapons made to take a Strange counter, whether their model has the bone it goes on (c_weapon_stattrack), once loaded. */
const statClockModels = new Map<number, boolean>();
/** The Spirit of Giving (its heart grows with the gifts given: the BenefactorLevel proxy), and the count it shows unless set: the whole heart. */
const SPIRIT_OF_GIVING = 655;
const SPIRIT_OF_GIVING_GIFTS = 250;
/** The Stat Clock's module, the Strange counter put on a weapon made for one (weapon_uses_stattrak_module's model). */
const STAT_CLOCK_MODEL = "models/weapons/c_models/stattrack.mdl";

export function createViewTab(els: Els) {
  let viewer: Viewer | null = null;
  let pendingLight: LightState = { ...DEFAULT_LIGHT, rig: defaultLightingRig(DEFAULT_LIGHT) };
  let lightingUi: ReturnType<typeof createLightingUi> | null = null;
  // the skybox behind the scene (its pictures are made when it is picked and kept while it is shown)
  let sky: SkyState = { ...DEFAULT_SKY };
  /** The map in the scene (one at a time), and the sky from before it brought its own. */
  let worldMap: MapScene | null = null;
  /** What a player moves against in the map's world (its brushes, displacements and static props), once read. */
  let worldSolid: { map: MapScene; collision: WorldCollision } | null = null;
  /** The map's solid world for Play, with the map's axes to and from the view's (null: none yet). */
  function worldForPlay(): WorldBridge | null {
    const w = worldSolid;
    if (!w || w.map !== worldMap) return null;
    // (the map's own placement: map units and axes, z up, to the view's)
    const m = w.map.group.matrix, inv = m.clone().invert();
    const lin = new THREE.Matrix3().setFromMatrix4(m), invLin = new THREE.Matrix3().setFromMatrix4(inv);
    const v = new THREE.Vector3();
    return {
      collision: w.collision,
      key: w,
      toMap: (p) => { v.set(p.x, p.y, p.z).applyMatrix4(inv); return [v.x, v.y, v.z]; },
      fromMap: (p) => { v.set(p[0], p[1], p[2]).applyMatrix4(m); return { x: v.x, y: v.y, z: v.z }; },
      dirToMap: (d) => { v.set(d.x, d.y, d.z).applyMatrix3(invLin); return [v.x, v.y, v.z]; },
      dirFromMap: (d) => { v.set(d[0], d[1], d[2]).applyMatrix3(lin); return { x: v.x, y: v.y, z: v.z }; },
    };
  }
  let skyBeforeMap: SkyState | null = null;
  /** The game's maps: the list from the last session at once (the game is indexed only seconds after the start), then read again once
   * the game is indexed (see onIndexed) and kept for the next start. */
  let mapNames: string[] | null = null;
  try { const saved = JSON.parse(localStorage.getItem("tf2workbench.mapNames") ?? "null"); if (Array.isArray(saved)) mapNames = saved; } catch { /* read when indexed */ }
  let mapNamesLoading: Promise<void> | null = null;
  // (a content source switched on or off in Content sources: the maps it brings come or go, the other games' maps too)
  window.addEventListener("tf2wb-content-changed", () => { mapNamesLoading = null; void fetchMapNames(); });
  const fetchMapNames = () => (mapNamesLoading ??= listMaps().then((m) => {
    mapNames = m;
    try { localStorage.setItem("tf2workbench.mapNames", JSON.stringify(m)); } catch { /* read again next start */ }
  }).catch(() => { mapNamesLoading = null; }));
  // newly downloaded content (Source Filmmaker's workshop, tf/custom, the user's folders, workshop maps) is found when the window comes
  // back (from Steam or SFM, where it was downloaded): at most every ten seconds; the prop browser and the map list then have it
  let contentChecked = 0;
  const checkNewContent = () => {
    if (performance.now() - contentChecked < 10_000) return;
    contentChecked = performance.now();
    mapNamesLoading = null;
    void refreshCustomContent().then((changed) => {
      if (changed) document.dispatchEvent(new CustomEvent("workbench:custom-content-changed", { detail: {} }));
    }).catch(() => undefined);
  };
  window.addEventListener("focus", checkNewContent);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkNewContent(); });
  let skyUi: ReturnType<typeof createSkyUi> | null = null;
  let skyShown: { name: string; texture: import("three").CubeTexture } | null = null;
  /** Whether the map is shown as Pyroland now (its setting, on a map the game supports or forced). */
  let pyrolandOn = false;
  /** The maps the game makes Pyroland of (cfg/mtp.cfg), once read. */
  let pyrolandMapList: Set<string> | null = null;
  let pyrolandAsking = false;
  /** Reads the list (once it can be: the game's files may not be open yet when the tab starts; a failure is asked again with the next map). */
  function learnPyrolandMaps() {
    if (pyrolandMapList || pyrolandAsking) return;
    pyrolandAsking = true;
    void pyrolandMaps().then((list) => { pyrolandMapList = new Set(list); applyMapSettings(); mapPanel.refresh(); })
      .catch((err) => console.warn("Pyroland maps", err)).finally(() => { pyrolandAsking = false; });
  }
  const pyrolandSupported = (name: string) => !!pyrolandMapList?.has(name.toLowerCase().replace(/\.bsp$/, "").split("/").pop() ?? "");
  let skyToken = 0;
  // the cubemap the shiny materials reflect (null: their own)
  let reflection: ReflectionState = { ...DEFAULT_REFLECTION };
  let reflectionUi: ReturnType<typeof createReflectionUi> | null = null;
  let reflectionToken = 0;
  // the plane at the floor
  const DEFAULT_BACKGROUND = "#404040";
  const bgInput = document.getElementById("bgColor") as HTMLInputElement;
  /** Sets the colour behind the scene (it shows when there is no skybox). */
  function setBackgroundColor(hex: string) {
    bgInput.value = hex;
    viewer?.setBackdropColor(hex);
  }
  bgInput.oninput = () => { viewer?.setBackdropColor(bgInput.value); };
  bgInput.ondblclick = () => { setBackgroundColor(DEFAULT_BACKGROUND); };
  /** A gradient or a picture behind the scene, over the colour (null: the colour alone is behind it). */
  let worldBackdrop: Backdrop | null = null;
  const worldBackground = (): Backdrop => worldBackdrop ?? colourBackdrop(bgInput.value);
  /** Sets what is behind the scene: a colour (the scene's own), or a gradient or a picture. */
  function setWorldBackground(b: Backdrop) {
    if (b.kind === "gradient" || b.kind === "picture") {
      worldBackdrop = b;
      viewer?.setWorldBackdrop(b);
    } else {
      worldBackdrop = null;
      viewer?.setWorldBackdrop(null);
      setBackgroundColor(b.from);
    }
  }
  const worldPicker = createBackdropPicker({ get: worldBackground, set: (b) => setWorldBackground(b), picture: true });
  document.getElementById("worldBackdrop")?.append(worldPicker.el);
  /** Rain or snow over the scene (World → Weather; saved with the scene). */
  let weather: WeatherState = { ...DEFAULT_WEATHER };
  let weatherUi: ReturnType<typeof createWeatherUi> | null = null;
  function setWeatherState(next: WeatherState) {
    weather = { ...next };
    weatherUi?.sync();
    viewer?.setWeather(weather);
  }
  let ground: GroundState = { ...DEFAULT_GROUND };
  let groundUi: ReturnType<typeof createGroundUi> | null = null;
  // Whether the ground plane shows is a choice of the app's, like the grid and the outline (remembered, the same in every scene); its look
  // (colour, opacity, fade) goes with the scene.
  let groundOn = false;
  try { groundOn = localStorage.getItem("tf2workbench.groundPlane") === "1"; } catch { /* off */ }
  ground.enabled = groundOn;
  /** `user`: the switch was flipped (remembered for every scene); a scene's own state takes the remembered switch; `off`: none here (the icon studio). */
  function setGroundState(next: GroundState, how: "user" | "scene" | "off" = "scene") {
    if (how === "user") {
      groundOn = next.enabled;
      try { localStorage.setItem("tf2workbench.groundPlane", groundOn ? "1" : "0"); } catch { /* not remembered */ }
    }
    ground = { ...next, enabled: how === "off" ? false : groundOn };
    groundUi?.sync();
    const button = document.getElementById("hudGround");
    button?.classList.toggle("on", ground.enabled);
    button?.setAttribute("aria-pressed", String(ground.enabled));
    viewer?.setGround(ground);
  }
  /** Shows the sky of `sky` in the view. */
  async function applySky() {
    const v = viewer;
    if (!v) return;
    const token = ++skyToken;
    if (!sky.name) {
      v.setSky(null);
      skyShown?.texture.dispose();
      skyShown = null;
      return;
    }
    // (the map's own sky in Pyroland is Pyroland's)
    const pyroSky = pyrolandOn && !!worldMap?.sky && sky.name === worldMap.sky;
    const shownKey = `${sky.name}${pyroSky ? "|pyroland" : ""}`;
    let texture = skyShown?.name === shownKey ? skyShown.texture : null;
    if (!texture) {
      texture = await loadSkyTexture(sky.name, pyroSky);
      if (token !== skyToken) { texture.dispose(); return; }
    }
    v.setSky(texture, sky.rotation, sky.brightness);
    if (skyShown && skyShown.texture !== texture) skyShown.texture.dispose();
    skyShown = { name: shownKey, texture };
  }
  /** Shows the reflections of `reflection` in the view. */
  async function applyReflection() {
    const v = viewer;
    if (!v) return;
    const token = ++reflectionToken;
    if (!reflection.cubemap) { v.setWorldCube(null); return; }
    const texture = await loadCubemapTexture(v.mats, reflection.cubemap);
    if (token !== reflectionToken) return;
    v.setWorldCube(texture, reflection.brightness);
  }
  /** Makes `next` the reflections of the scene (a scene was opened or started, or the panel changed it). */
  async function setReflectionState(next: ReflectionState) {
    reflection = { ...next };
    reflectionUi?.sync();
    await applyReflection();
  }
  /** Makes `next` the sky of the scene (a scene was opened or started, or the panel changed it). */
  async function setSkyState(next: SkyState) {
    sky = { ...next };
    skyUi?.sync();
    await applySky();
  }
  // Caches: switching class/skin is instant after the first load.
  const models = new Map<string, ModelData>();
  const materials = new Map<string, MaterialData | null>();
  const materialErrors = new Map<string, string>();
  const importedTaunts = new Map<string, Promise<WorkshopTaunt>>();

  function prepareTaunt(item: ItemInfo, cls: string) {
    const key = `${item.id}/${cls}`;
    let pending = importedTaunts.get(key);
    if (!pending) {
      pending = prepareWorkshopTaunt(item.id, cls).catch((err) => { importedTaunts.delete(key); throw err; });
      importedTaunts.set(key, pending);
    }
    return pending;
  }

  /** The selected character: the panels (class, team, cosmetics, weapons, animation, flex) edit this one. */
  let selected: Entity | null = null;
  // --- the compiler: the item under construction, shown on the selected character ---
  let compilerPreview: PreviewApplication | null = null;
  /** The paint picked for the compiler's item in the paint chart (kept while the item is worn, also as it is rebuilt). */
  let compilerPaint: PaintInfo | null = null;
  let compilerTarget: Entity | null = null;
  let compilerOn = false;
  /** What each character was doing when the compiler paused them all (null: the compiler did not pause them). */
  let playingBeforeCompiler: Map<Actor, boolean> | null = null;
  /** The bone of the item being built that is drawn with its axes and constraints (see the jiggle bone editor). */
  let boneGizmoSpec: { bone: string; turn: () => import("../compiler/boneAxes").BoneTurn; onTurn: (turn: import("../compiler/boneAxes").BoneTurn) => void; onEnd: () => void } | null = null;
  let boneHelperSpec: { bone: string; setup: import("../compiler/jiggleBones").JiggleSetup | null } | null = null;
  /** The scene tab that is the backpack icon studio (the compiler's item alone, framed square), while it is the open one. */
  let iconTab: SceneTab | null = null;
  /** The scene the studio was opened from: it comes back when the studio closes. */
  let iconOrigin: SceneTab | null = null;
  let iconSaved = { grid: false, indicators: true };
  /** The vertical field of view icons are taken with (degrees). */
  const ICON_FOV = 5;
  /** The prop being compiled, shown in the scene (the compiler's Prop side). */
  let propPreview: Entity | null = null;
  const PROP_PREVIEW_CLS = "__workbench__/prop_preview";
  /** Shows the prop of the compiler in the scene as a prop of its own, or takes it away. It is a prop of the game in every way but where its model comes from. */
  async function showCompilerProp(preview: { data: ModelData; materials: Map<string, MaterialData> } | null) {
    if (propPreview && !entities.includes(propPreview)) propPreview = null;
    if (!preview) {
      if (propPreview) { const gone = propPreview; propPreview = null; removeEntity(gone); }
      return;
    }
    const v = ensureViewer();
    const path = classPath(PROP_PREVIEW_CLS);
    // the model and materials are put where the viewer looks for what it loaded from the game
    models.set(path, preview.data);
    viewer?.mats.purge((p) => p.includes("__workbench__/prop_preview"));
    for (const [p, m] of preview.materials) materials.set(p, m);
    let first = false;
    if (!propPreview) {
      first = true;
      const e = newEntity(v.addActor(), PROP_PREVIEW_CLS, 0);
      e.name = "Prop (compiler)";
      const at = v.floorInFront();
      v.placeActorAt(e.actor, at.x, 0, at.z);
      entities.push(e);
      propPreview = e;
      renderEntities();
    }
    const e = propPreview;
    await show(e, e.cls);
    // it stands on the floor, whatever the origin of the model
    if (first && entities.includes(e)) v.placeActorAt(e.actor, e.actor.offset.x, -e.actor.bindMinY, e.actor.offset.z);
  }

  // --- vis dev: the compiler's item with baked-looking shading made from its geometry (visDev.ts) ---
  let visDev = loadVisDev();
  let visDevRun = 0;
  let visDevTimer = 0;
  /** Bakes the occlusion and curvature of the compiler's item into its geometry, unless it holds them for this distance already. */
  async function bakeCompilerVisDev() {
    const e = compilerTarget;
    if (!visDev.on || !e) return;
    const meshes = e.actor.cosmeticMeshes(TEMPORARY_ITEM).map((m) => m.mesh);
    const geos = [...new Set(meshes.map((m) => m.geometry))];
    const key = `2|${visDev.aoDistance}`;
    if (geos.length === 0 || geos.every((g) => g.userData.visDevKey === key && g.getAttribute("visDev"))) return;
    const run = ++visDevRun;
    const parts = geos.map((g) => ({ positions: g.getAttribute("position").array, normals: g.getAttribute("normal").array, indices: g.getIndex()?.array ?? new Uint32Array(0) }));
    const baked = await bakeVisDev(parts, visDev.aoDistance, () => run !== visDevRun);
    if (!baked || run !== visDevRun) return;
    geos.forEach((g, i) => {
      g.setAttribute("visDev", new THREE.BufferAttribute(baked[i].occlusion, 2));
      g.setAttribute("visDevPos", new THREE.BufferAttribute(baked[i].place, 3));
      g.userData.visDevKey = key;
    });
  }
  function setVisDev(next: VisDevSettings) {
    const rebake = next.on && (!visDev.on || next.aoDistance !== visDev.aoDistance);
    visDev = next;
    saveVisDev(next);
    viewer?.setVisDev(next);
    window.clearTimeout(visDevTimer);
    // a slider being dragged bakes once it rests
    if (rebake) visDevTimer = window.setTimeout(() => void bakeCompilerVisDev(), 250);
  }

  /** Puts the item (or nothing) on the selected character and takes it off the one that wore it. */
  function showCompilerItem(preview: PreviewApplication | null) {
    // the materials of the item keep their paths while their textures change: the shared material and texture caches go by path
    const stale = new Set([...(compilerPreview?.materials.keys() ?? []), ...(preview?.materials.keys() ?? [])]);
    if (stale.size) viewer?.mats.purge((path) => stale.has(path));
    compilerPreview = preview;
    if (!preview) compilerPaint = null;
    const previous = compilerTarget;
    compilerTarget = preview ? selected : null;
    if (previous && previous !== compilerTarget && entities.includes(previous)) void applyLoadout(previous, previous.applied);
    itemsUi?.refreshEquipped();
    viewer?.setBoneHelper(boneHelperSpec, compilerTarget?.actor ?? null);
    viewer?.setBoneGizmo(boneGizmoSpec && compilerTarget ? { ...boneGizmoSpec, actor: compilerTarget.actor } : null);
    if (compilerTarget) void applyLoadout(compilerTarget, compilerTarget.applied);
    else if (previous && entities.includes(previous)) void applyLoadout(previous, previous.applied);
  }
  const compiler = createCompilerUi({
    warPaint: warPaintCompilerHost(),
    taunt: tauntImporterHost(),
    root: document.getElementById("compilerPane")!,
    flyout: document.getElementById("compilerFlyout")!,
    io: {
      read: readSourceFile,
      stamp: sourceStamp,
      siblings: sourceSiblings,
      gameTexture: async (name) => parseTextureFrames(await loadTextureFrames(name, 1))[0] ?? null,
      gameCubemap: async (name) => {
        const m = parseMaterial(await loadMaterial(CUBEMAP_MATERIAL(name)));
        const faces = [0, 1, 2, 3, 4, 5].map((i) => m.textures[`env${i}`]);
        return faces.every(Boolean) ? faces : null;
      },
    },
    selection: () => {
      const e = selected;
      return e ? { cls: e.cls, team: e.team, lod: e.lod, model: models.get(modelPath(e)) ?? null } : null;
    },
    classes: () => CLASSES.map(([label, mdl]) => ({ id: mdl, label, icon: buttons.get(mdl)?.querySelector("img")?.src ?? "" })),
    selectClass: (cls) => pick(cls),
    setTeam: (team) => { if (selected) void setTeam(selected, team); },
    setLod: (lod) => { if (selected) void setEntityLod(selected, lod); },
    openIconStudio: () => void openIconStudio(),
    setBoneGizmo: (gizmo) => { boneGizmoSpec = gizmo; viewer?.setBoneGizmo(gizmo && compilerTarget ? { ...gizmo, actor: compilerTarget.actor } : null); },
    setBoneHelper: (helper) => { boneHelperSpec = helper; viewer?.setBoneHelper(helper, compilerTarget?.actor ?? null); },
    openSession: async () => {
      const folder = await importSourceDir().catch(() => "");
      const picked = await open({ multiple: false, directory: false, defaultPath: folder || undefined, filters: [{ name: "Importer session", extensions: ["txt"] }] });
      return typeof picked === "string" ? readItemSession(picked) : null;
    },
    setPreview: showCompilerItem,
    visDev: () => copyVisDev(visDev),
    setVisDev,
    pick: async (kind, current) => {
      const filter = kind === "fbx" ? { name: "Model", extensions: [...MODEL_EXTENSIONS] }
        : { name: kind === "smd" ? "Collision model" : "Texture", extensions: [kind] };
      const picked = await open({ multiple: false, directory: false, defaultPath: current || undefined, filters: [filter] });
      return typeof picked === "string" ? picked : null;
    },
    searchTextures: async (query) => {
      const found = await searchPaths(query.toLowerCase(), 600);
      return found.filter((p) => /^materials\/.*\.vtf$/i.test(p)).map((p) => p.replace(/^materials\//i, "").replace(/\.vtf$/i, ""));
    },
    pickFolder: async (current) => {
      const picked = await open({ multiple: false, directory: true, defaultPath: current || undefined });
      return typeof picked === "string" ? picked : null;
    },
    setPropPreview: (preview) => void showCompilerProp(preview),
    openPropSession: async (path) => {
      const file = path ?? (await open({ multiple: false, directory: false, filters: [{ name: "Prop session", extensions: ["txt"] }] }));
      return typeof file === "string" ? readPropSession(file) : null;
    },
    buildProp: async (request) => {
      const built = await buildProp(request);
      // the folder it went to is mounted: the prop is in the browser (and the one of the same name that was loaded is read again)
      const model = `models/${request.folder}/${request.name}.mdl`;
      models.delete(model);
      forgetThumbnail(model);
      document.dispatchEvent(new CustomEvent("workbench:custom-content-changed", { detail: { name: built.folder.replace(/[\/]+$/, "").split(/[\/]/).pop() } }));
      const warnings = built.log.filter((l) => /warning/i.test(l));
      return { ok: true, path: built.folder, message: `Built ${request.name}: ${built.files.length} files in ${built.millis} ms${warnings.length ? ` (${warnings.length} warning${warnings.length === 1 ? "" : "s"})` : ""}.` };
    },
    build: async (request) => {
      const built = await buildItem(request);
      // the zip is in the importer's folder, where the weapon and taunt lists look: let them see it
      void refreshWorkshopItems(true);
      const warnings = built.log.filter((l) => /warning/i.test(l));
      return { ok: true, path: built.zip, message: `Built ${request.name}.zip in ${built.millis} ms${warnings.length ? ` (${warnings.length} warning${warnings.length === 1 ? "" : "s"})` : ""}.` };
    },
    reveal: (path) => void revealFile(path),
    writeModel: (path, bytes) => writeAdjustedModel(path, bytes),
    rewriteModel: (path, bytes) => rewriteModelFile(path, bytes),
  });
  const entities: Entity[] = [];
  /** The promo character being edited in 3D: the only one the view and the list show (the others are in other shots). */
  /** The groups of the hierarchy. */
  let groups: HierarchyGroup[] = [];
  let nextEntity = 1;
  /** The character whose move / rotate gizmo is on. */
  let gizmoEntity: Entity | null = null;

  const anim = createAnimUi(els.anim, () => viewer, () => (viewer?.viewmodelShown ? viewer.viewmodelActor() : selected?.actor ?? null), () => entities.map((e) => e.actor), () => {
    // every character takes the new setting: a Workshop taunt's prop clip is baked with the loadout, the rest are baked again
    for (const e of entities) {
      if (e.held?.workshop && e.held.slot === "taunt") void applyLoadout(e, e.applied);
      else anim.rebake(e.actor, e.anim);
    }
  }, (actor, sequence) => {
    // (a sequence of the hands picked by hand stays: no return to the idle)
    if (viewer?.viewmodelShown && actor === viewer.viewmodelActor()) { clearTimeout(vm.timer); void vmHoldFor(sequence); return; }
    const e = entities.find((x) => x.actor === actor);
    if (e) void holdForSequence(e, sequence);
  });
  /**
   * With Settings → Hold a weapon for weapon animations on, a sequence picked from the list that is played with a weapon (stand_PRIMARY,
   * run_MELEE_ALLCLASS, a competitive pose) puts the weapon of its animation set (see sequenceWeapon.ts) in the hands when they are empty; it is the character's until another sequence is picked (one of another slot
   * swaps it for that slot's, one of none puts it away). A weapon picked by hand is never touched, and picking one ends the stand-in.
   */
  async function holdForSequence(e: Entity, sequence: string) {
    clearPoseFlex(e);
    e.poseWeaponAnyClass = false;
    // An unofficial pose or animation comes with its weapons (and a two-character pose with the other character).
    const pose = e.anim.info?.sequences.find((s) => s.name === sequence && s.unofficial && (s.frames === 1 || s.weapon !== undefined));
    // the HWM model a pose's face switched on goes back off with it, when another pose (one without a face) is picked and the face was
    // left as it was (see clearPoseFlex: an edited face is the user's, and so is the model)
    if (e.poseHwm && !pose?.face?.length) {
      e.poseHwm = false;
      e.hwm = false;
      if (e === selected) markSelected();
      await show(e, e.cls, { seqName: sequence });
      if (!entities.includes(e)) return;
    }
    // the other character a pose brought goes when another is picked (one that does not bring him), unless he was touched since
    const partner = e.posePartner;
    if (partner && (!entities.includes(partner) || (partner.posePartnerAuto && pose?.partner?.[0] !== partner.cls))) {
      if (partner.posePartnerAuto && entities.includes(partner)) { removeEntity(partner); renderEntities(); }
      e.posePartner = undefined;
    }
    const prop = e.poseProp;
    if (prop && (!entities.includes(prop) || (prop.posePartnerAuto && prop.posePropOf !== (pose ? sequence : undefined)))) {
      if (prop.posePartnerAuto && entities.includes(prop)) { removeEntity(prop); renderEntities(); }
      e.poseProp = undefined;
    }
    // what the pose before put on comes off (the WAR pose's Chargin' Targe, the toolbox in the other hand), as its held weapon is put away
    if (e.autoWorn?.size || e.leftHeld || e.heldSwapped) {
      e.heldSwapped = false;
      const off = e.autoWorn ?? new Set<number>();
      e.autoWorn = undefined;
      e.leftHeld = null;
      e.wornWeapons = e.wornWeapons.filter((w) => !off.has(w.id));
      if (e === selected) weapons.loadWorn(e.wornWeapons);
      await applyLoadout(e, e.applied);
    }
    // an NPC or another game's character takes out the weapon its new sequence is played with (or puts it away)
    if (isBuildingCls(e.cls) && (npcWeaponOf(e)?.model ?? null) !== (e.npcWeapon ?? null)) await applyLoadout(e, e.applied ?? []);
    if (pose && !isBuildingCls(e.cls)) {
      // a pose with a face of the HWM head's (Meet the Team's): the merc drawn with his HWM model, as it was made with (its face has the
      // controllers the game's model lacks)
      // (only when the face is to go on: not over one the user made)
      if (pose.face?.length && !e.hwm && !e.body && CLASSES.some(([, m]) => m === e.cls) && !currentFlex(e).size) {
        e.hwm = true;
        e.poseHwm = true;
        if (e === selected) markSelected();
        await show(e, e.cls, { seqName: sequence });
        if (!entities.includes(e)) return;
      }
      await holdPoseWeapons(e, pose);
      if (pose.partner) await addPosePartner(e, pose.partner);
      const spec = POSE_PROPS[pose.name];
      if (spec) await addPoseProp(e, pose.name, spec);
      return;
    }
    // a pose the program adds (the TF2 website pose, the main menu pose) comes with the class's weapon of its picture
    const website = specialPoses(modelPath(e)).find((p) => p.name === sequence)?.entry ?? null;
    if (website && !isBuildingCls(e.cls)) {
      const db = await loadItemDb();
      const weapon = website.weapon !== null ? db.weapons.find((w) => w.id === website.weapon && itemUsableBy(w, gameClassOf(e.cls))) ?? null : null;
      e.held = weapon;
      e.autoHeld = !!weapon;
      if (e === selected) weapons.load(weapon);
      await applyLoadout(e, e.applied); // (the pose picked stays)
      return;
    }
    // the class select menu's animations come with the weapon of the class's picture there (the Engineer's wrench, the Spy's knife), as the
    // program's own poses do
    // a class taunt comes with a weapon that plays it (the one held, when it is one of them; else the stock one: the Engineer's taunt02 his
    // pistol, taunt07 the Frontier Justice), and it is played with that weapon's model for it (the guitar)
    const tauntIds = isBuildingCls(e.cls) ? [] : tauntWeaponIds(gameClassOf(e.cls), sequence);
    if (tauntIds.length) {
      const db = await loadItemDb();
      const game = gameClassOf(e.cls);
      const weapon = e.held && tauntIds.includes(e.held.id) ? e.held : tauntIds.map((id) => db.weapons.find((w) => w.id === id && itemUsableBy(w, game))).find((w) => !!w) ?? null;
      if (weapon) {
        if (weapon !== e.held) {
          e.held = weapon;
          e.autoHeld = true;
          if (e === selected) weapons.load(weapon);
        }
        await applyLoadout(e, e.applied);
      }
      return;
    }
    // (and the competitive win idle with the class's weapon it was made for, wherever it is picked from)
    if (/^(selectionmenu_|competitive_winnerstate_idle$)/i.test(sequence) && !isBuildingCls(e.cls)) {
      const db = await loadItemDb();
      const weapon = weaponForSequence(db.weapons, sequence, gameClassOf(e.cls));
      if (weapon && weapon.id !== e.held?.id) {
        e.held = weapon;
        e.autoHeld = true;
        if (e === selected) weapons.load(weapon);
        await applyLoadout(e, e.applied);
      }
      return;
    }
    if (!settings().autoStockWeapon || isBuildingCls(e.cls) || (e.held && !e.autoHeld)) return;
    const game = gameClassOf(e.cls);
    const db = await loadItemDb();
    const stock = weaponForSequence(db.weapons, sequence, game);
    if ((stock?.id ?? null) === (e.held?.id ?? null)) return;
    if (e.held && !e.autoHeld) return; // (a weapon was picked by hand while the catalog loaded)
    e.held = stock;
    e.autoHeld = !!stock;
    if (e === selected) weapons.load(stock);
    await applyLoadout(e, e.applied); // (the sequence picked stays: no idle is switched to)
  }
  /**
   * Puts an unofficial pose or animation's weapons on: the one it holds in the hands (in place of what is there, as a stand-in a sequence picked later
   * puts away) and the ones it wears (in place of the worn weapons of their slots). A pose of none empties the hands of a stand-in.
   */
  async function holdPoseWeapons(e: Entity, pose: SequenceInfo) {
    applyPoseFlex(e, pose);
    const db = await loadItemDb();
    const game = gameClassOf(e.cls);
    const byId = (id: number) => db.weapons.find((w) => w.id === id && itemUsableBy(w, game)) ?? null;
    // (the pose's own weapon even when the class has none of it: Meet the Scout's Scout eats the Heavy's Sandvich)
    const own = pose.weapon !== undefined ? byId(pose.weapon) : null;
    const weapon = own ?? (pose.weapon !== undefined ? db.weapons.find((w) => w.id === pose.weapon) ?? null : null);
    e.poseWeaponAnyClass = !!weapon && !own;
    const worn = (pose.worn ?? []).map(byId).filter((w): w is ItemInfo => !!w);
    e.leftHeld = pose.left !== undefined ? byId(pose.left) : null;
    if (weapon) {
      e.held = weapon;
      e.autoHeld = true;
    } else if (e.autoHeld) {
      e.held = null;
      e.autoHeld = false;
    }
    if (worn.length) {
      const slots = new Set(worn.map((w) => slotForClass(w, game)));
      const had = new Set(e.wornWeapons.map((w) => w.id));
      e.wornWeapons = [...e.wornWeapons.filter((w) => !(itemUsableBy(w, game) && slots.has(slotForClass(w, game)))), ...worn];
      // (only what was not worn already comes off later)
      e.autoWorn = new Set(worn.filter((w) => !had.has(w.id)).map((w) => w.id));
    }
    if (e === selected) {
      weapons.loadWorn(e.wornWeapons);
      weapons.load(e.held);
    }
    await applyLoadout(e, e.applied); // (the pose picked stays: no idle is switched to)
  }
  /**
   * The other character of a two-character pose (Meet the Scout's Scout and Heavy, posed together in one shot): `cls` in its pose `name`,
   * where the character stands (the poses are made from the same spot), in the other team and the same folder. Once: picked again, the pose keeps
   * the one it brought, as long as that is still in the scene. He goes with the pose (another one picked) until he is selected.
   */
  async function addPosePartner(e: Entity, [cls, name]: [string, string]) {
    const alive = (x?: Entity) => !!x && entities.includes(x);
    if (alive(e.posePartner) || entities.some((x) => x.posePartner === e && x.cls === cls)) return;
    // (the one a partner was brought by, put in its own pose by hand: it does not bring another)
    if (e.posePartnerAuto) return;
    const v = ensureViewer();
    // (on the other team: the Scout's victim is a RED Heavy when he is BLU, the Soldier's a BLU one when he is RED)
    const p = newEntity(v.addActor(), cls, e.team === 1 ? 0 : 1);
    p.group = e.group;
    p.posePartner = e;
    p.posePartnerAuto = true;
    e.posePartner = p;
    v.copyPlacement(e.actor, p.actor);
    p.actor.setScale(e.actor.scale);
    // (moved from there where the pose has him elsewhere: turned with the character, at its scale)
    const place = PARTNER_PLACES[name];
    if (place) {
      const scale = e.actor.scale.x || 1;
      const d = new THREE.Vector3(...place.at).multiplyScalar(scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), e.actor.yaw);
      const at = e.actor.offset.clone().add(d), yaw = e.actor.yaw + place.yaw * RAD;
      v.placeActorAt(p.actor, at.x, at.y, at.z);
      p.actor.setPlacement(at.x, at.y, at.z, yaw);
    }
    entities.push(p);
    markTeams();
    renderEntities();
    // (not an edit of its own: he comes and goes with the pose; selected, he is the scene's)
    const fixed = PARTNER_POSES[name];
    if (fixed) {
      // a pose of the program's (an SFM session's, the Heavy dead under the Soldier's boot): held on his reference pose, editable in pose mode
      await show(p, cls, { seqName: "ref" });
      const base = alive(p) ? p.actor.snapshotPose() ?? p.actor.bindPose() : null;
      const pose = base && partnerPose(fixed, p.actor.boneNames, base);
      if (pose) { p.actor.usePose(pose); p.actor.endPose(); }
    } else {
      await show(p, cls, { seqName: name });
      if (alive(p)) await holdForSequence(p, name);
    }
    if (selected) { anim.show(selected.anim, selected.actor); syncPoseUi(); }
    v.charactersChanged();
  }

  /** The prop a pose stands on (see POSE_PROPS), where the character stands, in his team (its skin) and folder; once, as a partner is. */
  async function addPoseProp(e: Entity, poseName: string, spec: PoseProp) {
    if (e.poseProp && entities.includes(e.poseProp)) return;
    const v = ensureViewer();
    const cls = spec.model.replace(/^models\//i, "").replace(/\.mdl$/i, "");
    const p = newEntity(v.addActor(), cls, e.team);
    p.group = e.group;
    p.name = spec.name;
    p.posePartnerAuto = true;
    p.posePropOf = poseName;
    e.poseProp = p;
    const a = e.actor, place = spec.place;
    // (placed, not in the row of characters: a scene saved with it keeps it where it stands)
    v.copyPlacement(a, p.actor);
    const d = place ? new THREE.Vector3(...place.at).multiplyScalar(a.scale.x || 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw) : new THREE.Vector3();
    p.actor.setScale(a.scale.clone().multiplyScalar(place?.scale ?? 1));
    p.actor.setPlacement(a.offset.x + d.x, a.offset.y + d.y, a.offset.z + d.z, a.yaw + (place ? place.rot[1] * RAD : 0));
    p.actor.setTilt(place ? place.rot[0] * RAD : a.pitch, place ? place.rot[2] * RAD : a.roll);
    entities.push(p);
    renderEntities();
    await show(p, cls);
    if (!entities.includes(p)) return;
    // (still: posed by its root and with the parts it does not show left out)
    p.actor.playback.playing = false;
    const base = p.actor.snapshotPose() ?? p.actor.bindPose();
    if (base) { p.actor.usePose(posePropPose(spec, p.actor.boneNames, base)); p.actor.endPose(); }
    if (selected) { anim.show(selected.anim, selected.actor); syncPoseUi(); }
    v.charactersChanged();
  }

  const flex = createFlexUi(els.flex, (globals, edited) => {
    if (selected?.poseFlex && edited && (Array.isArray(edited) ? edited : [edited]).includes(selected.poseFlex.key)) selected.poseFlex.edited = true;
    selected?.actor.setFlexControllers(globals);
    selected?.face?.touch(); // paused, the sliders are the face; it is theirs now
    selected?.face?.invalidate(); // a scene face goes over the sliders
  }, (model) => { flexModel = model; syncFaceRig(); });

  function currentFlex(e: Entity): Map<string, number> {
    if (e !== selected) return new Map(e.flex);
    return e.face?.showing() && e.heldFlex ? new Map(e.heldFlex) : flex.state();
  }

  /** Whether the face is still the one a pose put on (none of it edited since). */
  function faceIsPoses(e: Entity): boolean {
    const put = e.poseFace;
    if (!put) return false;
    const now = currentFlex(e);
    return now.size === put.size && [...put].every(([k, v]) => Math.abs((now.get(k) ?? NaN) - v) < 1e-4);
  }
  function clearPoseFlex(e: Entity) {
    // a whole face a pose put on: off again with it, unless edited since (then it is the user's, and so is the HWM model it came with)
    if (e.poseFace) {
      const untouched = faceIsPoses(e);
      e.poseFace = undefined;
      if (untouched) {
        e.flex = new Map();
        if (e === selected) flex.restore(e.flex, models.get(modelPath(e)) ?? null);
        e.actor.setFlexControllers(flexBase(e));
      } else e.poseHwm = false;
    }
    const active = e.poseFlex;
    if (!active) return;
    const values = clearPoseFaceFlex(currentFlex(e), active);
    e.poseFlex = undefined;
    e.flex = values;
    if (e === selected) flex.restore(values, models.get(modelPath(e)) ?? null);
    e.actor.setFlexControllers(flexBase(e));
  }

  function applyPoseFlex(e: Entity, pose: SequenceInfo) {
    // a whole face (Meet the Team's): each controller at its place over its range, in place of the face there was
    if (pose.face?.length) {
      const model = models.get(modelPath(e)) ?? null;
      const values = new Map<string, number>();
      for (const [name, w] of pose.face) {
        const c = model?.flexControllers.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (c) values.set(flexKey(c.name), flexRealValue(c, w));
      }
      if (!values.size) return;
      // (not over a face the user made: his stays)
      if (currentFlex(e).size) return;
      clearFace(e);
      e.flex = values;
      e.poseFace = new Map(values);
      e.poseFlex = undefined;
      e.rolledFlex = false;
      if (e === selected) flex.restore(values, model);
      e.actor.setFlexControllers(flexBase(e));
      return;
    }
    if (!pose.flex) return;
    clearFace(e);
    const { values, override } = applyPoseFaceFlex(currentFlex(e), pose.flex[0], pose.flex[1]);
    e.flex = values;
    e.poseFlex = override;
    if (override) e.rolledFlex = false;
    if (e === selected) flex.restore(values, models.get(modelPath(e)) ?? null);
    e.actor.setFlexControllers(flexBase(e));
  }

  // --- the face rig of an HWM head (faceRig.ts): on-face controls in place of the sliders, switched on under the Flex tab ---
  let flexModel: ModelData | null = null;
  let faceRig: FaceRig | null = null;
  let faceRigOn = false;
  const faceLayouts = new WeakMap<ModelData, FaceLayout | null>();
  const faceLayoutOf = (model: ModelData): FaceLayout | null => {
    if (!faceLayouts.has(model)) {
      const names = model.bones.map((b) => b.name.toLowerCase());
      const head = names.indexOf("bip_head");
      faceLayouts.set(model, head >= 0 ? analyzeFace(model, head) : null);
    }
    return faceLayouts.get(model) ?? null;
  };
  const faceRigBtn = document.createElement("button");
  faceRigBtn.className = "faceRigToggle";
  faceRigBtn.textContent = "Face rig";
  faceRigBtn.setAttribute("aria-pressed", "false");
  const faceMirror = document.createElement("label");
  faceMirror.className = "flexEyesFollow faceRigMirror";
  faceMirror.title = "Moving a control of one side moves the other side's the same";
  faceMirror.innerHTML = `<input type="checkbox" /> Mirror`;
  const faceMirrorBox = faceMirror.querySelector("input")!;
  els.flex.reset.after(faceRigBtn, faceMirror);
  faceMirrorBox.onchange = () => { if (faceRig) faceRig.mirror = faceMirrorBox.checked; };
  /** Where the view was before the face rig took it to the face: it goes back there when the rig is switched off. */
  let faceRigReturn: ReturnType<Viewer["viewState"]> | null = null;
  /** The character whose animation the face rig paused: it plays again when the rig is switched off (if nothing else changed it). */
  let faceRigPaused: Entity | null = null;
  faceRigBtn.onclick = () => {
    faceRigOn = !faceRigOn;
    syncFaceRig();
    if (faceRigOn) {
      // the animation stops on its frame while the face is posed (through the Animation tab's button: its label and the view's keep up)
      if (selected?.actor.playback.playing && !selected.actor.isPosing) { els.anim.play.click(); faceRigPaused = selected.actor.playback.playing ? null : selected; }
      // (the face, from the front: its controls are small)
      const f = faceRig?.front();
      if (f && viewer) { faceRigReturn = viewer.viewState(); viewer.lookStraightAt(f.target, f.way, f.size * 1.5); }
    } else {
      if (faceRigPaused && faceRigPaused === selected && !selected.actor.playback.playing && !selected.actor.isPosing && !selected.actor.holdsPose) els.anim.play.click();
      faceRigPaused = null;
      if (faceRigReturn) {
        viewer?.glideBack(faceRigReturn);
        faceRigReturn = null;
      }
    }
  };
  function syncFaceRig() {
    const layout = selected && flexModel ? faceLayoutOf(flexModel) : null;
    faceRigBtn.disabled = !layout;
    faceRigBtn.title = layout
      ? "Controls on the face, as an animator's face rig has them: drag one in its box to pull that part of the face (Shift: straight). A selected one lists all its flexes; Esc lets go"
      : "The face rig is for the HWM model's face: switch on HWM model under the class buttons (Properties)";
    const on = faceRigOn && !!layout;
    faceRigBtn.classList.toggle("on", on);
    faceRigBtn.setAttribute("aria-pressed", String(on));
    faceMirror.hidden = !on;
    // (a click off everything in the view lets go of the character: its controls go until it is selected again, the rig stays switched on)
    const shown = on && !noneSelected();
    faceRig?.setActor(shown ? selected!.actor : null, shown ? layout : null);
  }
  /** Whether a click off everything let go of the character (`nothingSelected`, declared further on: false before it is). */
  const noneSelected = () => { try { return nothingSelected; } catch { return false; } };
  // (the selection changes in many places: the rig follows it on its own)
  window.setInterval(() => { if (faceRigOn) syncFaceRig(); }, 150);
  const eyesFollow = document.getElementById("flexEyesFollow") as HTMLInputElement | null;
  if (eyesFollow) eyesFollow.onchange = () => { selected?.actor.setEyesFollowCamera(eyesFollow.checked); };
  const gameClassOf = (mdl: string) => robotOf(mdl)?.gameClass ?? CLASSES.find(([, m]) => m === mdl)?.[2] ?? mdl;
  const classLabelOf = (mdl: string) => {
    const building = buildingOf(mdl);
    if (building) return buildingLabel(building);
    const npc = robotOf(mdl) ?? bossOf(mdl);
    if (npc) return npc.label;
    // any other model of a path is a prop: it goes by its model's name
    return CLASSES.find(([, m]) => m === mdl)?.[0] ?? (isBuildingCls(mdl) ? propLabel(mdl.split("#")[0]) : "…");
  };

  function newEntity(actor: Actor, cls: string, team: number, id?: number): Entity {
    // a model of a path that is not a building is a prop: its geometry is in Source's frame
    actor.sourceBind = isBuildingCls(cls) && !buildingOf(cls);
    // a new character's eyes follow the camera, an NPC's and another game's character's too (a restored scene's then say what they did
    // when it was saved); a buildable has none
    if (!buildingOf(cls)) actor.setEyesFollowCamera(true);
    const e: Entity = {
      id: id ?? nextEntity++,
      hidden: false,
      lod: 0,
      unusuals: blankUnusuals(),
      unusualError: "",
      actor,
      cls,
      team,
      items: { loadout: [], activeId: null },
      applied: [],
      held: null,
      wornWeapons: [],
      anim: newAnimState(),
      fx: defaultFx(),
      flex: new Map(),
      bodyManual: new Map(),
      bodyItems: {},
      loadoutToken: 0,
      showToken: 0,
    };
    // a new animation: the face of its scene (and its lines), its sounds and particle effects
    actor.onClip = () => { void refreshFace(e); void refreshTauntFx(e); };
    return e;
  }

  // --- the Attributes panel (the panel that was Particles): what one item does, the item picked at its top -------------------------
  /** The item the Attributes panel sets things on (its unusual effect, its QC attachment, its jingle, a canteen). */
  let attrItem: number | null = null;
  const attrEls = {
    item: document.getElementById("attrItem") as HTMLSelectElement | null,
    jingle: document.getElementById("attrJingle") as HTMLSelectElement | null,
    canteen: document.getElementById("attrCanteen") as HTMLInputElement | null,
  };
  /** What the selected character wears and holds that attributes can be set on. */
  function attrItems(e: Entity | null): ItemInfo[] {
    if (!e) return [];
    const out = [...e.applied.filter((x) => !x.hidden).map((x) => x.item), ...e.wornWeapons, ...(e.held && e.held.slot !== "taunt" ? [e.held] : [])];
    return out.filter((it, i) => out.findIndex((x) => x.id === it.id) === i);
  }
  /** Shows the panel's item (kept while worn; else the hat with the effect, else the first hat, else the first item) and its attributes. */
  function syncAttributes() {
    const e = selected, list = attrItems(e);
    // (the item the properties show is the one its settings are for)
    if (propsKind === "item" && propsItem !== null && list.some((it) => it.id === propsItem)) attrItem = propsItem;
    if (attrItem === null || !list.some((it) => it.id === attrItem)) {
      attrItem = (e && list.find((it) => it.id === e.unusuals.hatItem)?.id) ?? list.find(isHat)?.id ?? list[0]?.id ?? null;
    }
    const sel = attrEls.item;
    if (sel) {
      const key = list.map((it) => it.id).join();
      if (sel.dataset.key !== key) {
        sel.dataset.key = key;
        sel.replaceChildren(...list.map((it) => new Option(it.displayName, String(it.id))));
      }
      sel.value = attrItem === null ? "" : String(attrItem);
      sel.disabled = !list.length;
    }
    // (nothing worn: the item's sections say so instead of showing settings that do nothing)
    const empty = document.getElementById("attrEmpty");
    if (empty) empty.hidden = !!list.length;
    document.querySelector(".attrItemRow")?.toggleAttribute("hidden", !list.length);
    for (const s of document.querySelectorAll<HTMLElement>("#particlesPane .attrSection.perItem")) s.hidden = !list.length;
    const it = list.find((x) => x.id === attrItem);
    const own = e && it ? e.itemAttrs?.get(it.id) : undefined;
    if (attrEls.jingle) {
      // (one choice of how its steps sound: a jingle added to them (add_jingle_to_footsteps), or a set in their place (override_footstep_sound_set))
      const kind = (j: number, f: number) => FOOTSTEPS.find((x) => x.jingle === Math.min(2, j) && x.footsteps === f)?.value ?? "normal";
      attrEls.jingle.value = own?.jingle === undefined && own?.footsteps === undefined ? "" : kind(own?.jingle ?? it?.jingle ?? 0, own?.footsteps ?? it?.footsteps ?? 0);
      const game = FOOTSTEPS.find((x) => x.value === kind(it?.jingle ?? 0, it?.footsteps ?? 0));
      attrEls.jingle.options[0].text = it ? `As in game (${game?.label.toLowerCase() ?? "normal"})` : "As in game";
      attrEls.jingle.disabled = !it;
    }
    if (attrEls.canteen) {
      attrEls.canteen.checked = !!(e && it && isCanteen(e, it));
      attrEls.canteen.disabled = !it;
    }
  }
  /** Sets an attribute of the panel's item (undefined: back to what it does in the game). */
  function setItemAttr(patch: { jingle?: number | undefined; footsteps?: number | undefined; canteen?: boolean | undefined }) {
    const e = selected, it = attrItems(e).find((x) => x.id === attrItem);
    if (!e || !it) return;
    const map = (e.itemAttrs ??= new Map());
    const next = { ...(map.get(it.id) ?? {}), ...patch };
    for (const k of Object.keys(next) as (keyof typeof next)[]) if (next[k] === undefined) delete next[k];
    if (next.canteen !== undefined && next.canteen === !!it.canteen) delete next.canteen;
    if (Object.keys(next).length) map.set(it.id, next); else map.delete(it.id);
    // (a canteen is the one action item: the others come off)
    if (patch.canteen) oneActionItem(e, it);
    syncAttributes();
  }
  if (attrEls.item) attrEls.item.onchange = () => {
    attrItem = attrEls.item!.value ? Number(attrEls.item!.value) : null;
    qcFinder.focusItem(attrItem);
    syncPanePickers();
  };
  if (attrEls.jingle) attrEls.jingle.onchange = () => {
    const pick = FOOTSTEPS.find((x) => x.value === attrEls.jingle!.value);
    setItemAttr(pick ? { jingle: pick.jingle, footsteps: pick.footsteps } : { jingle: undefined, footsteps: undefined });
  };
  if (attrEls.canteen) attrEls.canteen.onchange = () => setItemAttr({ canteen: attrEls.canteen!.checked });

  /** The cosmetic whose popup shows the hat effect picker: it shows the effect only when the effect is over that cosmetic. */
  let unusualHatFor: number | null = null;
  const hatUnusualSection = document.getElementById("hatUnusualSection");
  const tauntUnusualSection = document.getElementById("tauntUnusualSection");
  /** A cosmetic that can have an unusual effect: a hat (what the game makes unusual). */
  let refreshUnusualCards = () => {};
  const isHat = (item: ItemInfo) => item.equipRegions.some((r) => r === "hat" || r === "whole_head");
  /** The name of an unusual effect by its picker value ("effect:12", "silver", "arctic"). */
  function unusualName(kind: "hat" | "taunt", e: Entity): string | null {
    const id = kind === "hat" ? e.unusuals.hatEffect : e.unusuals.tauntEffect;
    if (id) return unusualCatalog.find((x) => x.id === id)?.name ?? `Effect #${id}`;
    return kind === "hat" ? (e.unusuals.silver ? "Silver Serenade" : null) : e.unusuals.arctic ? "Arctic Delight" : null;
  }
  /** The same pickers in the Particles panel (the hat's: whichever hat the effect is over). */
  const panePickers = {
    hat: document.getElementById("unusualHatPane") as HTMLSelectElement | null,
    taunt: document.getElementById("unusualTauntPane") as HTMLSelectElement | null,
    hatClear: document.getElementById("unusualHatPaneClear") as HTMLButtonElement | null,
    tauntClear: document.getElementById("unusualTauntPaneClear") as HTMLButtonElement | null,
  };
  const tauntValue = (e: Entity | null) => (e?.unusuals.tauntEffect ? `effect:${e.unusuals.tauntEffect}` : e?.unusuals.arctic ? "arctic" : "");
  /** The Particles panel's switch that puts out the Genteel Smoke of what the character wears (shown when something worn has it). */
  const genteelOff = document.getElementById("unusualNoGenteel") as HTMLInputElement | null;
  const genteelRow = document.getElementById("unusualNoGenteelRow");
  if (genteelOff) genteelOff.onchange = () => {
    const e = selected;
    if (!e) return;
    const { noGenteel: _, ...rest } = e.unusuals;
    e.unusuals = genteelOff.checked ? { ...rest, noGenteel: true } : rest;
    void applyUnusuals(e);
  };
  function syncGenteel() {
    const e = selected;
    const smokes = !!e && [...e.applied.map((x) => x.item), ...(e.held ? [e.held] : [])].some((item) => (item.particles ?? []).some(isGenteelSmoke));
    if (genteelRow) genteelRow.hidden = !smokes;
    if (genteelOff) genteelOff.checked = !!e?.unusuals.noGenteel;
  }
  /**
   * The hat and taunt effects moved and turned by hand (not the game's): Location (forward, left, up from where the game puts it, in the
   * character's axes) and Rotation (degrees about them), as the effect runs; "Move in view" puts a gizmo on it to drag. Shown for an effect that is on.
   */
  const offsetRows = { hat: document.getElementById("unusualHatOffset"), taunt: document.getElementById("unusualTauntOffset") };
  /** The effect whose gizmo is in the view (its character's id and which), or null. */
  let effectGizmoOn: { id: number; kind: "hat" | "taunt" } | null = null;
  const offsetFields = new Map<"hat" | "taunt", { fields: ReturnType<typeof createTransformFields>; move: HTMLButtonElement; reset: HTMLButtonElement }>();
  const placeKeys = (kind: "hat" | "taunt") => (kind === "hat" ? ["hatOffset", "hatRotation"] as const : ["tauntOffset", "tauntRotation"] as const);
  function setEffectPlace(e: Entity, kind: "hat" | "taunt", offset: [number, number, number], rotation: [number, number, number], apply = true) {
    const [ko, kr] = placeKeys(kind);
    const { [ko]: _o, [kr]: _r, ...rest } = e.unusuals;
    e.unusuals = { ...rest, ...(offset.some((n) => n !== 0) ? { [ko]: offset } : {}), ...(rotation.some((n) => n !== 0) ? { [kr]: rotation } : {}) };
    if (apply) void applyUnusuals(e);
    syncOffsets();
  }
  function syncOffsets() {
    const e = selected;
    if (effectGizmoOn && (!e || e.id !== effectGizmoOn.id)) { effectGizmoOn = null; viewer?.editEffectPlacement(null); }
    for (const kind of ["hat", "taunt"] as const) {
      const box = offsetRows[kind];
      if (!box) continue;
      const on = !!e && (kind === "hat" ? !!(e.unusuals.hatEffect || e.unusuals.silver) : !!(e.unusuals.tauntEffect || e.unusuals.arctic));
      box.hidden = !on;
      if (!on && effectGizmoOn?.kind === kind) { effectGizmoOn = null; viewer?.editEffectPlacement(null); }
      if (!on || !e) continue;
      let ui = offsetFields.get(kind);
      if (!ui) {
        const fields = createTransformFields({
          position: (v) => { const t = selected; if (t) setEffectPlace(t, kind, v, t.unusuals[placeKeys(kind)[1]] ?? [0, 0, 0]); },
          rotation: (v) => { const t = selected; if (t) setEffectPlace(t, kind, t.unusuals[placeKeys(kind)[0]] ?? [0, 0, 0], v); },
        }, { positionLabel: "Location", positionTitle: "From where the game puts it (units, the character's axes: X forward, Y left, Z up)", speed: { position: 0.25 } });
        const move = document.createElement("button");
        move.textContent = "Move in view";
        move.title = "Drag it with a gizmo in the view";
        move.onclick = () => {
          const t = selected;
          if (!t || !viewer) return;
          effectGizmoOn = effectGizmoOn?.kind === kind ? null : { id: t.id, kind };
          viewer.editEffectPlacement(effectGizmoOn ? t.actor : null, kind);
          syncOffsets();
        };
        const reset = document.createElement("button");
        reset.textContent = "Reset";
        reset.title = "Back to where the game puts it";
        reset.onclick = () => { const t = selected; if (t) setEffectPlace(t, kind, [0, 0, 0], [0, 0, 0]); };
        const buttons = document.createElement("div");
        buttons.className = "row2";
        buttons.append(move, reset);
        box.replaceChildren(fields.el, buttons);
        offsetFields.set(kind, (ui = { fields, move, reset }));
      }
      const [ko, kr] = placeKeys(kind);
      ui.fields.set({ position: e.unusuals[ko] ?? [0, 0, 0], rotation: e.unusuals[kr] ?? [0, 0, 0], scale: null });
      ui.reset.disabled = !e.unusuals[ko] && !e.unusuals[kr];
      const active = effectGizmoOn?.kind === kind;
      ui.move.classList.toggle("on", active);
      ui.move.textContent = active ? "Done" : "Move in view";
    }
  }
  // the QC attachment finder: on the selected character, its model's or a worn item's attachment placed and written as a QC line
  const qcFinder = createQcAttachmentFinder({
    target: () => {
      const e = selected;
      if (!e) return null;
      const name = (id: number | null) => e.items.loadout.find((x) => x.item.id === id)?.item.name ?? (e.held?.id === id ? e.held.name : null);
      const own = e.actor.particleModel;
      const models: QcModel[] = [
        ...(own ? [{ label: `${CLASSES.find((c) => c[1] === e.cls)?.[0] ?? e.cls} (${own.path.split("/").pop()})`, path: own.path, itemId: null, bones: own.bones.map((b) => b.name), bind: () => new Rig(own.bones).bindWorld }] : []),
        ...e.actor.particleCosmetics().map((c) => ({ label: `${name(c.itemId) ?? "Item"} (${c.data.path.split("/").pop()})`, path: c.data.path, itemId: c.itemId, bones: c.data.bones.map((b) => b.name), bind: () => new Rig(c.data.bones).bindWorld })),
      ];
      return { key: String(e.id), title: entityTitle(e), models };
    },
    attachments: (path) => loadParticleModel(path).then((m) => m.attachments),
    particleSystems: () => particleSystemNames(),
    probe: (p) => {
      const e = selected;
      if (!viewer) return;
      if (!p || !e) { viewer.setAttachmentProbe(null); return; }
      const local = attachmentLocal(p.position, p.rotation);
      // (an item's bone that the class has, bip_head, is bonemerged: the class's own bone, as it moves; the item's own bones its own)
      const boneName = p.model.bones[p.bone]?.toLowerCase() ?? "";
      const classBone = () => e.actor.particleModel?.bones.findIndex((b) => b.name.toLowerCase() === boneName) ?? -1;
      viewer.setAttachmentProbe({
        actor: e.actor,
        frame: () => {
          const merged = classBone();
          if (merged >= 0) return e.actor.particleBoneFrame(merged);
          return p.model.itemId === null && p.model.path === e.actor.particleModel?.path ? e.actor.particleBoneFrame(p.bone) : e.actor.particleCosmeticBoneFrame(p.model.itemId, p.model.path, p.bone);
        },
        local: () => local,
        gizmo: p.gizmo,
        system: p.system,
        dragged: (m) => { const place = attachmentPlace(m); local.copy(m); qcFinder.moved(place.position, place.rotation); },
        error: (error) => console.warn("QC attachment finder particle", error),
      });
    },
  });
  (document.getElementById("attrQc") ?? document.getElementById("particlesPane"))?.append(qcFinder.element);
  function syncPanePickers() {
    syncAttributes();
    syncGenteel();
    syncOffsets();
    qcFinder.sync();
    const e = selected;
    for (const kind of ["hat", "taunt"] as const) {
      const pane = panePickers[kind], clear = panePickers[`${kind}Clear`];
      if (!pane) continue;
      if (pane.innerHTML !== els.unusual[kind].innerHTML) pane.innerHTML = els.unusual[kind].innerHTML;
      // (the hat effect of the Attributes panel's item: none while the effect is over another)
      pane.value = kind === "hat" ? (e && attrItem !== null && e.unusuals.hatItem === attrItem ? hatValue(e, true) : "") : tauntValue(e);
      pane.disabled = !e || (kind === "hat" && attrItem === null);
      if (clear) clear.disabled = !e || !pane.value;
    }
  }
  function hatValue(e: Entity | null, anyHat = false): string {
    if (!e || (!anyHat && unusualHatFor !== null && e.unusuals.hatItem !== unusualHatFor)) return "";
    return e.unusuals.hatEffect ? `effect:${e.unusuals.hatEffect}` : e.unusuals.silver ? "silver" : "";
  }
  function syncUnusuals() {
    const e = selected;
    // (the cards of the hat and the taunt with an effect show the unusual icon)
    refreshUnusualCards();
    if (unusualCatalog.length) filterUnusualCatalog();
    els.unusual.hat.value = hatValue(e);
    els.unusual.taunt.value = e?.unusuals.tauntEffect ? `effect:${e.unusuals.tauntEffect}` : e?.unusuals.arctic ? "arctic" : "";
    els.unusual.hat.disabled = els.unusual.taunt.disabled = !e;
    els.unusual.hatClear.disabled = !e || !els.unusual.hat.value;
    els.unusual.tauntClear.disabled = !e || !els.unusual.taunt.value;
    syncPanePickers();
    els.unusual.restart.disabled = !e || !(e.unusuals.silver || e.unusuals.arctic || e.unusuals.hatEffect || e.unusuals.tauntEffect);
    const anyEffect = !!e && !!(e.unusuals.silver || e.unusuals.hatEffect || e.unusuals.tauntEffect);
    els.unusual.status.textContent = anyEffect && particleHelperMissing()
      ? "Particle helper not found (particle-probe.exe): effects can't run. A development build needs native/particle-probe/bin or a build of it (see its README)."
      : e?.unusualError || (e?.unusuals.silver
      ? viewer?.unusualUsesNativeSilver(e.actor) ? "Silver Serenade: native simulation" : "Silver Serenade: compatibility preview"
      : e?.unusuals.hatEffect || e?.unusuals.tauntEffect ? "Native Source simulation · preview rendering" : "");
  }

  let unusualCatalog: UnusualEffectInfo[] = [];
  let catalogLoading: Promise<void> | null = null;
  /** Newest first: the custom effects by the day they were loaded, the game's by their number (they are numbered as they were added). */
  const newestEffect = (a: UnusualEffectInfo, b: UnusualEffectInfo) => (b.added ?? 0) - (a.added ?? 0) || b.id - a.id || a.name.localeCompare(b.name);
  const effectSort = createSortSelect(els.unusual.bar, "effects", [["newest", "Date added"], ["alpha", "A–Z"], ["update", "Update added"], ["case", "Case"]] as const, "newest", () => filterUnusualCatalog());
  els.unusual.bar.prepend(effectSort.element); // (before the filter box, which takes the rest of the row)
  function filterUnusualCatalog() {
    const query = els.unusual.search.value.trim().toLowerCase();
    for (const kind of ["hat", "taunt"] as const) {
      const picker = els.unusual[kind], selectedValue = kind === "hat"
        ? hatValue(selected)
        : selected?.unusuals.tauntEffect ? `effect:${selected.unusuals.tauntEffect}` : selected?.unusuals.arctic ? "arctic" : "";
      picker.replaceChildren(new Option("None", ""));
      const custom = document.createElement("optgroup");
      custom.label = "Custom effects";
      // by update or by case: in groups, the newest first (by their newest effect), each A–Z
      const order = effectSort.order();
      const groupOf = (e: UnusualEffectInfo) => (order === "update" ? e.update : order === "case" ? e.case : "") ?? "Other effects";
      const groups = new Map<string, HTMLOptionElement[]>();
      const newestIn = new Map<string, number>();
      const effects = unusualCatalog.filter((e) => e.kind === kind).sort(order === "newest" ? newestEffect : (a, b) => a.name.localeCompare(b.name) || a.id - b.id);
      for (const e of effects) if (!e.custom) newestIn.set(groupOf(e), Math.max(newestIn.get(groupOf(e)) ?? 0, e.id));
      for (const effect of effects) {
        const key = effect.system === "unusual_sheetmusic_silver_parent" ? "silver"
          : effect.system === "utaunt_innerblizzard_purple_parent" ? "arctic" : `effect:${effect.id}`;
        if (query && key !== selectedValue && !`${effect.name} ${effect.id} ${effect.system}`.toLowerCase().includes(query)) continue;
        const available = !!effect.file;
        const option = new Option(effect.custom ? `${effect.name} (${effect.custom})` : `${effect.name} (#${effect.id})${available ? "" : " — definition not installed"}`, key);
        option.disabled = !available;
        if (effect.custom) custom.append(option);
        else {
          const group = groupOf(effect);
          groups.set(group, [...(groups.get(group) ?? []), option]);
        }
      }
      addGrouped(picker, [...groups].sort((a, b) => (newestIn.get(b[0]) ?? 0) - (newestIn.get(a[0]) ?? 0)));
      if (custom.children.length) picker.insertBefore(custom, picker.children[1] ?? null);
      picker.value = selectedValue;
    }
    syncPanePickers();
  }
  function loadUnusualCatalog() {
    if (catalogLoading) return catalogLoading;
    catalogLoading = fetchUnusualCatalog(true).then((effects) => {
      unusualCatalog = effects; filterUnusualCatalog(); syncUnusuals();
      const own = effects.filter((e) => e.custom && e.kind === "hat").length;
      els.unusual.catalog.textContent = `${effects.filter((e) => e.kind === "hat" && !e.custom).length} hat effects · ${effects.filter((e) => e.kind === "taunt" && !e.custom).length} taunt effects from installed TF2${own ? ` · ${own} custom` : ""}`;
      renderCustomEffects();
    }).catch((error) => { els.unusual.catalog.textContent = `Could not read unusual catalog: ${String(error)}`; })
      .finally(() => { catalogLoading = null; });
    return catalogLoading;
  }
  els.unusual.search.oninput = filterUnusualCatalog;

  /** The imported effect zips, each with a button that removes it. */
  function renderCustomEffects() {
    els.unusual.custom.replaceChildren(...customEffectZips().map((zip) => {
      const row = document.createElement("div");
      row.className = "particleCustomRow";
      const name = document.createElement("span");
      const systems = zip.pcfs.reduce((n, p) => n + p.systems.length, 0);
      name.textContent = zip.name;
      name.title = `${zip.name}.zip: ${zip.pcfs.length} particle file${zip.pcfs.length === 1 ? "" : "s"}, ${systems} systems, ${(zip.bytes / 1048576).toFixed(1)} MB`;
      const remove = document.createElement("button");
      remove.className = "iconBtn";
      remove.textContent = "×";
      remove.title = `Remove ${zip.name} from the custom effects`;
      remove.setAttribute("aria-label", remove.title);
      remove.onclick = async () => {
        remove.disabled = true;
        try {
          await removeCustomEffect(zip.name);
          // characters that use one of its effects lose it
          const gone = new Set(unusualCatalog.filter((e) => e.custom === zip.name).map((e) => e.id));
          for (const e of entities) {
            if ((e.unusuals.hatEffect && gone.has(e.unusuals.hatEffect)) || (e.unusuals.tauntEffect && gone.has(e.unusuals.tauntEffect))) {
              const { hatEffect, tauntEffect, ...rest } = e.unusuals;
              e.unusuals = { ...rest, ...(hatEffect && !gone.has(hatEffect) ? { hatEffect } : {}), ...(tauntEffect && !gone.has(tauntEffect) ? { tauntEffect } : {}) };
              void applyUnusuals(e);
            }
          }
          await loadUnusualCatalog();
        } catch (err) { els.unusual.status.textContent = `Could not remove it: ${String(err)}`; remove.disabled = false; }
      };
      row.append(name, remove);
      return row;
    }));
  }
  els.unusual.loadZip.onclick = async () => {
    const picked = await open({ multiple: false, filters: [{ name: "Effect zip", extensions: ["zip"] }] });
    if (typeof picked !== "string") return;
    els.unusual.loadZip.disabled = true;
    els.unusual.status.textContent = "Loading the custom effect…";
    try {
      const zips = await importEffectZip(picked);
      await loadUnusualCatalog();
      const name = picked.split(/[\\/]/).pop()?.replace(/\.zip$/i, "");
      const zip = zips.find((z) => z.name === name);
      const found = unusualCatalog.filter((e) => e.custom === zip?.name && e.kind === "hat").length;
      els.unusual.status.textContent = found ? `Loaded ${zip!.name}: ${found} effect${found === 1 ? "" : "s"}, listed under Custom effects in both pickers.` : "Loaded, but no effect could be read from it (see the console).";
    } catch (err) {
      els.unusual.status.textContent = `Could not load the effect zip: ${String(err)}`;
    } finally { els.unusual.loadZip.disabled = false; }
  };

  async function applyUnusuals(e: Entity, restart = false) {
    if (!viewer || !e.actor.hasModel || !entities.includes(e)) return;
    if ((e.unusuals.silver || e.unusuals.hatEffect) && !e.applied.some((x) => x.item.id === e.unusuals.hatItem)) {
      const hat = e.applied.find((x) => x.item.equipRegions.some((r) => r === "hat" || r === "whole_head"));
      e.unusuals = { ...e.unusuals, hatItem: hat?.item.id ?? null };
    }
    // the effects the worn items always show (a halo, a pipe's smoke) play with the ones chosen, each on its own item
    // (the pipe smoke, Genteel Smoke: not shown on a style that puts it out (use_smoke_particle_effect 0, as CEconEntity::SetParticleSystemsVisible),
    // nor on any item when the Particles panel's switch has it off)
    const smokeOut = (x: Equipped) => !!e.unusuals.noGenteel || !!x.item.styles[x.style]?.noSmoke;
    const ownOf = (x: Equipped) => (x.item.particles ?? []).filter((p) => !(isGenteelSmoke(p) && smokeOut(x))).map((p) => ({ item: x.item.id, ...p }));
    // (the held weapon's own too, while it is in the hands: the Spy-cicle's mist)
    const heldOwn = e.held && !e.weaponHidden && e.actor.particleCosmetic(e.held.id) ? ownOf({ item: e.held, paint: null, style: e.weaponStyles?.get(e.held.id) ?? 0 }).map((x) => ({ ...x, held: true })) : [];
    // a carried flag's papers (CCaptureFlag::ManageTrailEffects: its flag_paper at the flag's origin, the class's flag attachment, while the
    // carrier runs at 20% of his top speed or more)
    const flagPapers = e.wornWeapons.filter((w) => itemUsableBy(w, gameClassOf(e.cls))).flatMap((w) => {
      const paper = objectiveFlag(w)?.paper;
      // (the papers of the flag he carries: the other team's)
      return paper ? [{ item: null, system: e.team === 1 ? paper.red : paper.blu, attachment: "flag", file: paper.file, moving: 0.2 * (CLASS_SPEED[gameClassOf(e.cls)] ?? 300) }] : [];
    });
    const own: NonNullable<UnusualSettings["items"]> = [...e.applied.flatMap(ownOf), ...heldOwn, ...flagPapers, ...cigaretteEffects(e.actor.conditions),
      // a Professional Killstreak's eye effect, while its weapon is held (not on a cloaked Spy, as UpdateKillStreakEffects)
      ...(e.held && !(e.actor.conditions as { cloak?: boolean }).cloak ? killstreakEyes(e.killstreaks?.get(e.held.id), e.team, gameClassOf(e.cls)).map((x) => ({ ...x, held: true })) : [])];
    const chosen = e.unusuals;
    // (only while that weapon is in the hands of this class: after a class change it is gone, and its effect with it)
    const weaponEffect = e.held && itemUsableBy(e.held, gameClassOf(e.cls)) && e.actor.particleCosmetic(e.held.id) ? e.weaponUnusuals?.get(e.held.id) : undefined;
    const settings: UnusualSettings = { ...chosen, ...(own.length ? { items: own } : {}),
      ...(weaponEffect && e.held && !e.weaponHidden ? { weaponEffect, weaponItem: e.held.id, weaponSuffix: e.held.particleSuffix ?? "" } : {}) };
    e.unusualError = "";
    if (viewer.firstPersonActor === e.actor) void refreshViewmodel(); // (the first-person weapon's effect too)
    try { await viewer.setUnusuals(e.actor, settings, restart); }
    catch (err) {
      if (e.unusuals === chosen) e.unusualError = `Could not preview effects: ${String(err)}`;
      console.error("Unusual effect preview", err);
    }
    if (e === selected) syncUnusuals();
  }

  /** One picker changed (the other effect stays: the hat picker of another cosmetic shows none while the effect is over this one). */
  const changeUnusuals = (kind: "hat" | "taunt", v = els.unusual[kind].value, hatFor = unusualHatFor) => {
    const e = selected;
    if (!e) return;
    const { hatEffect, tauntEffect, ...rest } = e.unusuals;
    e.unusuals = kind === "hat"
      ? { ...rest, silver: v === "silver", hatItem: v ? hatFor ?? e.unusuals.hatItem : null, ...(v.startsWith("effect:") ? { hatEffect: Number(v.slice(7)) } : {}), ...(tauntEffect ? { tauntEffect } : {}) }
      : { ...rest, arctic: v === "arctic", ...(v.startsWith("effect:") ? { tauntEffect: Number(v.slice(7)) } : {}), ...(hatEffect ? { hatEffect } : {}) };
    syncUnusuals();
    els.unusual.status.textContent = "Loading effects…";
    void applyUnusuals(e);
  };
  for (const kind of ["hat", "taunt"] as const) {
    // (the Particles panel's: the hat's effect stays over the hat it is over, else goes on the first hat worn)
    const pane = panePickers[kind], clear = panePickers[`${kind}Clear`];
    if (pane) pane.onchange = () => changeUnusuals(kind, pane.value, kind === "hat" ? attrItem : null);
    if (clear) clear.onclick = () => { if (kind === "hat" && selected?.unusuals.hatItem !== attrItem) return syncPanePickers(); changeUnusuals(kind, "", null); };
    els.unusual[kind].onchange = () => changeUnusuals(kind);
    els.unusual[`${kind}Clear`].onclick = () => {
      els.unusual[kind].value = "";
      changeUnusuals(kind);
    };
  }
  els.unusual.restart.onclick = () => { if (selected) void applyUnusuals(selected, true); };

  /**
   * The animated prop of a taunt: its model, team skin and baked animation, or null when the prop has no animation of its own
   * (the caller then bonemerges it).
   */
  async function loadProp(path: string, taunt: ItemInfo, cls: string, separate: boolean, team: number) {
    let seqs: { name: string; index: number; onClock?: boolean }[];
    let defaults: number[];
    try {
      const info = parseAnimInfo(await listSequences(path));
      seqs = info.sequences;
      defaults = info.poseParams.map((p) => p.default);
    } catch {
      return null;
    }
    const real = seqs.filter((s) => s.name.toLowerCase() !== "ref");
    if (real.length === 0) return null;
    let data = models.get(path);
    if (!data) {
      data = parsePayload(await loadModel(path));
      models.set(path, data);
    }
    await ensureMaterials(data, team);
    const name = tauntPropSequence(separate ? taunt.tauntPropScenes[cls] : undefined, cls, seqs.map((s) => s.name));
    const seq = seqs.find((s) => s.name === name);
    // (an autoplay sequence runs on the game's clock, CalcAutoplaySequences, whatever the model is asked to play: baked at the clock's
    // moments, or it is held at its start; the Panzer Pants' tracks)
    const clip = seq ? (seq.onClock ? await cosmeticClockClip(path) : await bakeClip(path, seq.index, defaults)) : null;
    return { data, skin: team, clip, onClock: !!seq?.onClock };
  }

  /** Loads the equipped cosmetics for a character's class and bonemerges them onto its skeleton. */
  /**
   * The weapon a taunt takes out (its `taunt force weapon slot`): the one the character held before the taunt when it is of that slot, else
   * the class's stock weapon of the slot (as the game switches to whatever the player has equipped there).
   */
  /**
   * A partner taunt played by `e`: the nearest character within reach (PARTNER_RANGE) that can play it and is not taunting with another
   * joins in, as the game's partner does: put in front of him at the taunt's separation, facing him, playing it (or its partner's part),
   * both from the start. Nothing when no one is near.
   */
  async function startPartnerTaunt(e: Entity) {
    const taunt = e.held;
    if (!taunt || taunt.slot !== "taunt" || !taunt.workshop || e.partnerOf || !entities.includes(e)) return;
    const made = loadBehavior(taunt.name)?.partner;
    if (!made) return;
    if (e.tauntPartner && entities.includes(e.tauntPartner)) return;
    const v = viewer;
    if (!v) return;
    const near = entities
      .filter((x) => x !== e && !isPropEntity(x) && !isBuildingCls(x.cls) && CLASSES.some(([, , g]) => g === gameClassOf(x.cls)) && itemUsableBy(taunt, gameClassOf(x.cls)))
      .filter((x) => !x.partnerOf && !x.tauntPartner && x.held?.slot !== "taunt")
      .map((x) => ({ x, d: Math.hypot(x.actor.offset.x - e.actor.offset.x, x.actor.offset.z - e.actor.offset.z) }))
      .filter((c) => c.d <= PARTNER_RANGE * (e.actor.scale.x || 1))
      .sort((a, b) => a.d - b.d)[0]?.x;
    if (!near) return;
    // his part of it: what he held and played before, for when it ends
    near.weaponBeforeTaunt = near.held;
    if (!near.actor.isPosing && !near.actor.holdsPose) near.beforeTaunt = animationOf(near);
    near.held = taunt;
    near.partnerOf = e;
    e.tauntPartner = near;
    // in front of him (his forward is +z in his frame), to his right by the taunt's, facing him
    const scale = e.actor.scale.x || 1;
    const d = new THREE.Vector3(-made.right, 0, made.forward).multiplyScalar(scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), e.actor.yaw);
    const at = e.actor.offset.clone().add(d);
    v.placeActorAt(near.actor, at.x, near.actor.offset.y, at.z);
    near.actor.setPlacement(at.x, near.actor.offset.y, at.z, e.actor.yaw + Math.PI);
    await applyLoadout(near, near.applied);
    if (!entities.includes(near) || near.partnerOf !== e) return;
    // (both from the start of it, together)
    for (const x of [e, near]) { x.actor.playback.setFrame(0); x.actor.playback.playing = true; }
    renderEntities();
  }
  /** A partner taunt over: his partner goes back to what it held and played before joining. */
  function endPartnerTaunt(e: Entity) {
    const p = e.tauntPartner;
    e.tauntPartner = undefined;
    if (!p || p.partnerOf !== e || !entities.includes(p)) return;
    p.partnerOf = undefined;
    p.held = p.weaponBeforeTaunt ?? null;
    p.weaponBeforeTaunt = undefined;
    const before = p.beforeTaunt;
    p.beforeTaunt = undefined;
    void applyLoadout(p, p.applied).then(() => { if (before && entities.includes(p)) return restoreAnimation(p, before); if (p.held) playWeaponAnimation(p, p.held); });
    renderEntities();
  }

  /** A weapon held goes in his loadout's slot for it (not a taunt, an action item or a building's). */
  function rememberSlotWeapon(e: Entity, w: ItemInfo | null | undefined) {
    if (!w || w.slot === "taunt" || w.slot === "action" || !itemUsableBy(w, gameClassOf(e.cls))) return;
    (e.slotWeapons ??= new Map()).set(slotForClass(w, gameClassOf(e.cls)), w);
  }
  async function tauntWeaponFor(e: Entity, slot: string, cls: string): Promise<ItemInfo | null> {
    // (the game switches to the weapon in that slot of his hands, Weapon_GetSlot: the Spy's first is his revolver, a "secondary" item,
    // and his second his sapper)
    if (cls === "spy") slot = slot === "primary" ? "secondary" : slot === "secondary" ? "building" : slot;
    const before = e.weaponBeforeTaunt;
    // (a weapon taunt with the weapon held before it: that one, else the class's first: what the game has out when a taunt has no prop)
    if (slot === "held") return before && itemUsableBy(before, cls) ? before : tauntWeaponFor(e, "primary", cls);
    if (before && itemUsableBy(before, cls) && slotForClass(before, cls) === slot) return before;
    const equipped = e.slotWeapons?.get(slot);
    if (equipped && itemUsableBy(equipped, cls) && slotForClass(equipped, cls) === slot) return equipped;
    const db = await loadItemDb();
    return db.weapons.find((w) => w.baseItem && itemUsableBy(w, cls) && slotForClass(w, cls) === slot) ?? null;
  }

  /**
   * The weapon a taunt takes out (`taunt force weapon slot`), or for an imported taunt the one its maker picked on the compiler's Taunt side
   * (a weapon taunt: "held", or a slot); null: none, its prop is in the hands.
   */
  function tauntWeaponSlotOf(item: ItemInfo): string | null {
    const choice = item.workshop ? loadBehavior(item.name)?.weapon : undefined;
    if (choice) return choice === "prop" ? null : choice;
    return item.tauntWeaponSlot ?? null;
  }

  /** The weapon an NPC or another game's character (a prop with a skeleton) holds for the sequence it plays now (see npcWeapons.ts). */
  function npcWeaponOf(e: Entity): NpcWeapon | null {
    if (!isPropEntity(e)) return null;
    const seq = e.anim.info?.sequences.find((x) => x.index === e.anim.seq);
    const data = modelOfEntity(e);
    if (!seq || !data) return null;
    return npcWeaponFor(e.cls.split("#")[0].toLowerCase(), data.bones.map((b) => b.name), seq);
  }

  async function applyLoadout(e: Entity, loadout: Equipped[]) {
    const token = ++e.loadoutToken;
    if (isBuildingCls(e.cls)) {
      // a building wears nothing: its team is its skin
      e.actor.setSkin(bodySkin(e));
      applyBuildingFx(e);
      // a boss has the models the game attaches to it (the Horsemann's axe, the Skeleton King's crown, the tank's tracks)
      const boss = bossOf(e.cls);
      const attached = await attachedSpecs(e);
      // an NPC's or another game's character's weapon for the sequence it plays (the Combine soldier's rifle, a survivor's SMG)
      const npcWeapon = npcWeaponOf(e);
      e.npcWeapon = npcWeapon?.model ?? null;
      if (boss?.attached || attached.length || npcWeapon || e.actor.cosmeticCount > 0) {
        const list: CosmeticSpec[] = [...attached];
        if (npcWeapon) {
          try {
            let data = models.get(npcWeapon.model);
            if (!data) {
              data = parsePayload(await loadModel(npcWeapon.model));
              models.set(npcWeapon.model, data);
            }
            await ensureMaterials(data, 0);
            const host = modelOfEntity(e);
            // bonemerged on the hand's bones; a model of none of them (a gas can) held at the hand's weapon bone
            const shared = host ? sharedBones(data, host) : 0;
            list.push({ data, paint: null, skin: 0, weapon: true, ...(shared ? {} : { followBone: npcWeapon.bone }) });
          } catch (err) {
            console.error(`${npcWeapon.model}: ${String(err)}`);
          }
        }
        for (const a of boss?.attached ?? []) {
          const path = `models/${a.model}.mdl`;
          try {
            let data = models.get(path);
            if (!data) {
              data = parsePayload(await loadModel(path));
              models.set(path, data);
            }
            await ensureMaterials(data, 0);
            const clip = a.loop ? await cosmeticSequenceClip(path, a.loop) : null;
            list.push({ data, paint: null, skin: 0, clip, loop: !!clip });
          } catch (err) {
            console.error(`${path}: ${String(err)}`);
          }
        }
        if (token !== e.loadoutToken || !entities.includes(e)) return;
        e.actor.setCosmetics(list);
      }
      return;
    }
    loadout = loadout.filter((x) => !x.hidden); // an item hidden with its eye stays in the loadout but is not worn
    e.applied = loadout;
    // (the outliner's rows of what he wears and holds follow)
    queueOutliner();
    const team = e.team;
    const cls = gameClassOf(e.cls);
    const list: CosmeticSpec[] = [];
    const groups: Record<string, number> = {};
    // The held weapon rides along with the cosmetics: it is bonemerged onto the class's weapon bones the same way.
    const weapon = e.held && (itemUsableBy(e.held, cls) || (e.poseWeaponAnyClass && e.autoHeld)) ? e.held : null;
    // a taunt that takes out a weapon of a slot (`taunt force weapon slot`: the Russian Rubdown's minigun) has it in the hands too
    const forcedSlot = weapon?.slot === "taunt" ? tauntWeaponSlotOf(weapon) : null;
    let forced = forcedSlot ? await tauntWeaponFor(e, forcedSlot, cls) : null;
    if (token !== e.loadoutToken || !entities.includes(e)) return;
    const held = (it: ItemInfo) => it === weapon || it === forced;
    let imported: WorkshopTaunt | null = null;
    let importedPropClip: ClipData | null = null;
    // Cancel any old animation bake before a different loadout can complete.
    if (e.anim.targetPath || (weapon?.workshop && weapon.slot === "taunt")) e.anim.token++;
    if (weapon?.workshop && weapon.slot === "taunt") {
      if (e === selected) els.anim.frameLabel.textContent = `Preparing ${weapon.displayName}…`;
      try {
        imported = await prepareTaunt(weapon, cls);
        if (token !== e.loadoutToken || !entities.includes(e)) return;
        const made = loadBehavior(weapon.name);
        // (the partner of a partner taunt plays the partner's part when its maker gave one for this class)
        const part = e.partnerOf ? made?.partner?.receiver?.[cls] : undefined;
        if (part) imported = { ...imported, sequence: part };
        // a weapon taunt (no prop: the weapon out instead, as the game has it when a taunt has none; or its maker made it one)
        const choice = loadBehavior(weapon.name)?.weapon;
        // (a taunt with a prop on another class only: the classes it has none for hold nothing, their weapon put away for it, not the
        // weapon held: only a taunt with no prop at all is a weapon taunt)
        const propElsewhere = !imported.prop && (Object.keys(weapon.perClass).length > 0 || !!weapon.model);
        if (!forced && !choice && !imported.prop && !propElsewhere) forced = await tauntWeaponFor(e, "held", cls);
        if (token !== e.loadoutToken || !entities.includes(e)) return;
        if (forced) imported = { ...imported, prop: null };
        if (imported.prop) {
          const info = parseAnimInfo(await listSequences(imported.animation));
          const seq = info.sequences.find((s) => s.name === imported!.sequence);
          if (!seq) throw new Error("Imported taunt sequence is missing");
          importedPropClip = await bakeClip(imported.animation, seq.index, info.poseParams.map((p) => p.default), imported.prop);
        }
      } catch (err) {
        if (token === e.loadoutToken && e === selected) els.anim.frameLabel.textContent = `Cannot load Workshop taunt: ${String(err)}`;
        return;
      }
    }
    // (a promo shot's weapon can be held for its pose and not drawn: see ShotSpec.weaponHidden)
    // (and the weapons worn besides the held one: a shield, the Razorback, worn as the cosmetics are)
    const styleOf = (w: ItemInfo) => e.weaponStyles?.get(w.id) ?? 0;
    const wornWeapons: Equipped[] = e.wornWeapons.filter((w) => itemUsableBy(w, cls)).map((w) => ({ item: w, paint: null, style: styleOf(w) }));
    // (a weapon that is his own arm, equipped but not out: the Gunslinger's arm stays while Play mode's other weapons are held)
    const armWeapons: Equipped[] = (e.equippedArm && e.equippedArm !== weapon && itemUsableBy(e.equippedArm, cls) ? [e.equippedArm] : []).map((w) => ({ item: w, paint: null, style: 0 }));
    const everything: Equipped[] = weapon && !heldUnseen(e, weapon) ? [...loadout, ...wornWeapons, ...armWeapons, ...(forced ? [{ item: forced, paint: null, style: 0 }] : []), { item: weapon, paint: null, style: styleOf(weapon) }] : [...loadout, ...wornWeapons, ...armWeapons];
    /** Loads a model (cached) and its materials for a skin family, then adds it to the bonemerged list. */
    const add = async (path: string, rgb: number | null, skin: number, clip: ClipData | null = null, itemId?: number, idle = false, loop = false, material?: string, tauntClip: ClipData | null = null, spell?: number, buildClip: ClipData | null = null, followBone?: string) => {
      let data = models.get(path);
      if (!data) {
        try {
          data = parsePayload(await loadModel(path));
          models.set(path, data);
        } catch (err) {
          els.items.count.textContent = `failed to load ${path}: ${String(err)}`;
          // the engine's ERROR model in its place (it has none of the character's bones, so it stands at its feet, as in the game)
          const error = await errorModel();
          if (!error) return;
          data = error;
        }
      }
      // at a lower LOD every item is drawn at that LOD too (one with fewer LODs at its own last)
      // (with the World panel's LODs: each at its own, by its own switch points for the character's distance)
      (e.lodItems ??= new Set()).add(path);
      const itemLod = lodOfModel(e, data);
      if (itemLod > 0) data = await modelAtLod(path, itemLod).catch(() => data!);
      // a worn item's model swapped for the user's own (the Textures panel's Model row)
      const swapped = itemId !== undefined ? await swappedModel(path, e.cls, data!) : null;
      if (swapped) data = swapped;
      // a skin past the model's families: the team's own, else the first (studiorender draws family 0; a Botkiller's fob is drawn with its
      // weapon's skin 4 to 11, and has only the two team families)
      if (skin >= data!.skinCount) skin = team < data!.skinCount ? team : 0;
      if (material) await loadMaterials([material]);
      else await ensureMaterials(data!, skin);
      list.push({ data: data!, paint: rgb === null ? null : unpackRgb(rgb), skin, clip, itemId, idle, loop, material, tauntClip, buildClip, ...(spell !== undefined ? { spell: { index: spell, blu: team === 1 } } : {}), ...(followBone ? { followBone } : {}), ...(itemId === SPIRIT_OF_GIVING ? { gifts: e.giftsGiven ?? SPIRIT_OF_GIVING_GIFTS } : {}) });
    };
    let prop: { data: ModelData; skin: number; clip: ClipData | null } | null = null;
    for (const { item: it, paint, style: picked, skin: forced, pose } of everything) {
      // (a canteen in Play: charged until used, whatever style was picked; see chargeCanteens)
      const style = canteenStyle(e, it, picked);
      // (a cosmetic can be worn in the other team's skin: its paint takes that team's colour too)
      const team = canteenSkin(e, it) ?? forced ?? e.team;
      if (imported && it === weapon) {
        if (imported.prop) await add(imported.prop, null, team, importedPropClip, it.id);
        continue;
      }
      // the Spy's website and main menu poses were posed with the old world model of the revolver (w_revolver: another rig than c_revolver's)
      const oldRevolver = it === weapon && cls === "spy" && (it.id === 24 || it.id === 210) && specialPoses(modelPath(e)).some((p) => p.index === e.anim.seq);
      // and the Frontier Justice is a guitar while the Engineer plays its taunt
      const guitar = it === weapon && cls === "engineer" && FRONTIER_JUSTICES.includes(it.id) && e.anim.info?.sequences.find((s) => s.index === e.anim.seq)?.name.toLowerCase() === "taunt07";
      if (it === weapon) e.heldSwapped = oldRevolver || guitar;
      const path = oldRevolver ? "models/weapons/w_models/w_revolver.mdl" : guitar ? FRONTIER_JUSTICE_GUITAR : itemModelFor(it, cls, style);
      if (!path) {
        // (an item with no model of its own, only one it brings: the Secret Diary's book; or one that is a body part of the wearer: the
        // Gunslinger's arm, its player_bodygroups)
        for (const extra of it.extraModels ?? []) await add(extra, null, team, null, it.id);
        Object.assign(groups, it.bodygroups, it.styles[style]?.bodygroups);
        continue;
      }
      if (it.slot === OBJECTIVE_SLOT) {
        // the Intelligence on the back (CCaptureFlag::PickUp): parented to the class's `flag` attachment with no offset, in its team's picked-up
        // skin (its team's plus TF_FLAG_NUMBEROFSKINS, 3), playing its `idle` sequence; a map's own flag is read from the map, mounted
        const flag = objectiveFlag(it);
        if (flag?.map) await mountMap(flag.map).catch(() => undefined);
        // (the flag a player carries is the other team's: a RED carrier has BLU's, which on Penguin Peak is a model of its own)
        const flagTeam = team === 1 ? 0 : 1;
        const flagPath = flagTeam === 1 && flag?.blu ? flag.blu : path;
        const classInfo = await loadParticleModel(modelPath(e)).catch(() => null);
        const at = classInfo?.attachments.find((a) => a.name.toLowerCase() === "flag");
        const before = list.length;
        const idle = await flagIdleClip(flagPath);
        // its skins as styles (the first, the default, the team's picked-up one when it has them), once its model is read
        if (!it.styles.length) {
          const data = models.get(flagPath) ?? await loadModel(flagPath).then(parsePayload).then((d) => { models.set(flagPath, d); return d; }).catch(() => null);
          if (data) it.styles = flagStyles(data.skinCount);
        }
        await add(flagPath, null, itemSkinFor(it, team, style) ?? flagTeam + 3, idle, it.id, !!idle, (idle?.frames ?? 0) > 1);
        if (list.length > before && at) list[list.length - 1].followAttachment = { bone: at.bone, local: at.local };
        continue;
      }
      if (it.slot === "taunt") {
        // A prop with its own intro scene is a separate entity (tf_taunt_prop). One without replaces the weapon's world model,
        // which the engine bonemerges: it follows the class's prop bones and plays its own animation on the bones the class lacks.
        const separate = !!it.tauntPropScenes[cls];
        const loaded = await loadProp(path, it, cls, separate, team).catch((err) => {
          els.items.count.textContent = `taunt prop ${path}: ${String(err)}`;
          return null;
        });
        if (loaded && separate) {
          prop = loaded;
          continue;
        }
        // (its own looping animation runs on its own clock, as the entity's does: the Panzer Pants' tracks roll on, not with the taunt's loop)
        await add(path, null, team, loaded?.clip ?? null, it.id, false, !!loaded?.clip?.looping || !!loaded?.onClock);
        if (list.length) list[list.length - 1].tauntProp = true;
        continue;
      }
      // A style can pick its own skin family (skin_red / skin_blu); otherwise the team decides.
      const skin = itemSkinFor(it, team, style) ?? team;
      // Team paints carry a second colour for BLU; ordinary paints use their one colour on both teams.
      const rgb = paint ? (team === 1 ? paint.rgb2 ?? paint.rgb : paint.rgb) : null;
      let weaponClip:ClipData|null=null;
      if(held(it) && (slotForClass(it,cls)==="secondary" && cls==="medic")) {
        const info=parseAnimInfo(await listSequences(path));
        if(info.sequences.length) weaponClip=await bakeClip(path,0,info.poseParams.map(p=>p.default));
      }
      // a worn item's bones the class lacks are posed by the item's own idle animation, as the game does (the old all-class hats are one
      // model for every class, fitted to each by that animation)
      let idle = false, loop = false;
      // while its wearer taunts, an item with a `playback_activity` plays that activity's sequence in step with the taunt (the Infernal
      // Orchestrina's drum turns), whichever taunt it is
      const tauntClip = !held(it) && it.tauntActivity ? await cosmeticActivityClip(path, it.tauntActivity) : null;
      // an item with a `start_building` pose held in it by its Pose menu (the Hotrod's mask down over the Engineer's face)
      const buildClip = !held(it) && pose === "down" && it.buildActivity ? await cosmeticActivityClip(path, it.buildActivity, true) : null;
      // the items that play an animation of their own all the time: a sequence the game runs on its own clock (a style without it has none:
      // it is posed as the others are)
      if (!weaponClip && !held(it)) { weaponClip = await cosmeticClockClip(path); loop = !!weaponClip; }
      // (the held weapon too: the game runs a bonemerged model's own sequence on the bones the class lacks, which turns the Short
      // Circuit's arm_attach_R onto the forearm; without it the gauntlet floats at its bind pose)
      if (!weaponClip) { weaponClip = await cosmeticIdleClip(path, e.cls); idle = !!weaponClip; }
      // an item drawn in one material of its own whatever its model says (the Golden Wrench's gold)
      // (a weapon with a backpack can be shown as the backpack alone)
      const packOnly = held(it) && e.packOnly?.has(it.id) && packModels(it).length > 0;
      if (!packOnly) {
        await add(path, rgb, skin, weaponClip, it.id, idle, loop, itemMaterialOverride(it) ?? undefined, tauntClip, paint?.spell, buildClip);
        if (buildClip && pose && list.length) list[list.length - 1].buildPose = pose;
        if (held(it) && list.length) list[list.length - 1].weapon = true;
      }
      // Models that travel with the item (a weapon's backpack, an attached part) share its paint and skin.
      for (const extra of it.extraModels ?? []) if (!packOnly || packModels(it).includes(extra)) await add(extra, rgb, skin, null, it.id);
      // a pose with a weapon in the other hand (the Engineer's toolbox)
      if (held(it) && e.leftHeld && itemUsableBy(e.leftHeld, cls)) {
        const other = itemModelFor(e.leftHeld, cls, 0);
        const before = list.length;
        if (other) await add(other, null, team, null, e.leftHeld.id);
        if (list.length > before) list[list.length - 1].leftHand = true;
      }
      // a pose with a ball in the other hand (AndyO's Sandman poses): the Sandman's baseball, or the Wrap Assassin's ornament
      const ball = held(it) && e.anim.info?.sequences.find((s) => s.index === e.anim.seq)?.ball ? BALLS[it.id] : undefined;
      if (ball) await add(ball, rgb, skin, null, it.id, false, false, undefined, null, undefined, null, "weapon_bone_L");
      // a festivized weapon: the Festivizer's lights, on the weapon's bones (they are not painted)
      if (held(it) && e.festive?.has(it.id)) for (const lights of it.festiveModels ?? []) await add(lights, null, skin, null, it.id);
      // a Strange counter: the Stat Clock's module (stattrack.mdl) merged to the weapon's c_weapon_stattrack bone, at the weapon's size for
      // it (weapon_stattrak_module_scale), in its team's happy skin (CTFWeaponBase::AddStatTrakModel); its dials show the count
      // (whether its model has the bone a Strange counter goes on: the option is offered only then)
      if (held(it) && it.statClockScale && !statClockModels.has(it.id)) {
        const weapon = models.get(path);
        if (weapon) { statClockModels.set(it.id, !!statClockAt(weapon, e.actor.boneNames)); if (e === selected) try { refreshFestive(); } catch { /* (before the panel is made) */ } }
      }
      if (held(it) && it.statClockScale && e.statClock?.has(it.id)) {
        const weapon = models.get(path);
        const before = list.length;
        if (weapon && statClockAt(weapon, e.actor.boneNames)) await add(STAT_CLOCK_MODEL, null, team, null, it.id);
        const at = weapon && list.length > before ? statClockAt(weapon, e.actor.boneNames, list[list.length - 1].data, it.statClockScale) : null;
        if (at) list[list.length - 1].followAttachment = at;
      }
      Object.assign(groups, it.bodygroups, it.styles[style]?.bodygroups);
    }
    // the item being built hides what its Hides chips say, as an item of the game does
    if (compilerPreview && e === compilerTarget && compilerPreview.cls === e.cls) Object.assign(groups, compilerPreview.bodygroups);
    // wm_bodygroup_override: a body part of the class model in a state while the item is out (the held Short Circuit takes the Engineer's
    // own right arm away, the Gunslinger's too: its gauntlet is the arm; the Purity Fist gives the Heavy the hand made for it)
    for (const { item } of everything) {
      if (!item.wmBodygroup) continue;
      const part = models.get(classPath(e.cls))?.bodyParts[item.wmBodygroup[0]]?.name;
      if (part) groups[part.toLowerCase()] = item.wmBodygroup[1];
    }
    // a Spy's disguise mask: the spyMask body part on, its skin family the class's (both as the game sets them while he is disguised)
    const mask = gameClassOf(e.cls) === "spy" && e.spyMask ? spyMaskFamily(e.spyMask) : null;
    if (mask !== null) groups.spymask = 1;
    const merged = { ...groups, ...Object.fromEntries(e.bodyManual) };
    // a Voodoo-Cursed soul puts the class model in its zombie skin: its materials load before the skin changes
    e.zombie = everything.some(({ item }) => item.skinOverride);
    const classData = models.get(modelPath(e)); // (the model's name: the Demoman's is demo.mdl)
    if (classData) await ensureClassMaterials(e, classData);
    await ensureGroupMaterials(e, merged);
    if (token !== e.loadoutToken || !entities.includes(e)) return; // a newer loadout or class superseded this one
    e.actor.setSkin(robotOf(e.cls)?.skin ?? team);
    e.actor.setZombieSkin(!!e.zombie, new Set(everything.filter(({ item }) => item.skinOverride).map(({ item }) => item.id)));
    e.actor.setMaskFamily(mask);
    e.bodyItems = groups;
    e.actor.setBodygroups(merged);
    if (e === selected) renderBodygroups();
    // the item being built in the compiler is worn like any other cosmetic, by the character it is shown on
    if (compilerPreview && e === compilerTarget && compilerPreview.cls === e.cls) {
      for (const [path, material] of compilerPreview.materials) materials.set(path, material);
      const rgb = compilerPaint && compilerPreview.paintable ? (team === 1 ? compilerPaint.rgb2 ?? compilerPaint.rgb : compilerPaint.rgb) : null;
      list.push({ data: compilerPreview.data, paint: rgb === null ? null : unpackRgb(rgb), skin: team, clip: null, itemId: TEMPORARY_ITEM });
    }
    // a skin made for another weapon (or team, or paint) is not given to the weapon now held: the right one follows
    if ((e.warPaintSkin?.key ?? null) !== warPaintKey(e)) e.actor.setHeldSkin(null);
    // and the props attached to it
    list.push(...(await attachedSpecs(e)));
    // Meet the Medic's heroic taunt lets doves go three seconds after its attack (TAUNTATK_MEDIC_RELEASE_DOVES)
    const doves = weapon?.slot === "taunt" && weapon.tauntAttack === "TAUNTATK_MEDIC_HEROIC_TAUNT" ? await doveSpec(weapon.tauntAttackTime ?? 0) : null;
    if (token !== e.loadoutToken || !entities.includes(e)) return;
    // (the held weapon's own first body group, as its style has it: the Neon Annihilator's sign broken)
    e.actor.setHeldBodyState(weapon && !heldUnseen(e, weapon) ? weapon.styles[styleOf(weapon)]?.heldBody ?? 0 : 0);
    e.actor.setCosmetics(list);
    showStatClockCounts(e);
    void refreshCosmeticWarPaints(e);
    if (e === selected) syncAttributes();
    // (their keyvalues' particles with the body's, and those of what his kind always wears: a Hale's auras)
    void viewer?.setModelEffects(e.actor, true, robotOf(e.cls)?.wears ?? []);
    e.actor.setProp(prop);
    e.actor.setDoves(doves);
    if (viewer?.firstPersonActor === e.actor) void refreshViewmodel(); // (the weapon in the first-person hands follows)
    syncSheen(e, forced ?? weapon);
    if (e === selected) refreshKillstreak();
    if (e === compilerTarget) void bakeCompilerVisDev();
    void syncConditions(e);
    refreshTextures(); // (the panel lists every character's models, not only the selected one's)
    if (e === selected) renderJiggles();
    if (e === selected) { refreshFestive(); refreshPackOnly(); refreshWeaponUnusual(); refreshWeaponSpells(); }
    if (imported) {
      const target = modelPath(e);
      if (e.anim.modelPath !== imported.animation || e.anim.targetPath !== target) {
        await anim.attach(e.actor, e.anim, imported.animation, { seqName: imported.sequence }, target);
      }
      if (token === e.loadoutToken && e === selected) anim.show(e.anim, e.actor);
    } else if (e.anim.targetPath) {
      await anim.attach(e.actor, e.anim, modelPath(e));
      if (token === e.loadoutToken) playWeaponAnimation(e, weapon);
    }
    if (token === e.loadoutToken) await applyUnusuals(e);
    if (token === e.loadoutToken) void refreshTauntFx(e); // the worn items' taunt sounds
    if (token === e.loadoutToken) void refreshWarPaint(e);
  }

  // ---- war paints (see warPaints.ts and warPaintCompositor.ts) ----
  let warPaintData: Promise<PaintKitDefs> | null = null;
  /** The game's own war paint files, read once: its proto_defs.vpd and their names. */
  let warPaintGame: Promise<{ vpd: Uint8Array; names: Map<string, string> }> | null = null;
  function warPaintGameFiles() {
    warPaintGame ??= Promise.all([readGameFile("scripts/protodefs/proto_defs.vpd"), readGameFile("resource/tf_proto_obj_defs_english.txt")])
      .then(([proto, names]) => ({ vpd: new Uint8Array(proto), names: parseLocalization(new Uint8Array(names)) }));
    warPaintGame.catch(() => { warPaintGame = null; });
    return warPaintGame;
  }
  /** The custom war paints kept (see customWarPaints.ts), read once and again when one is added, changed or deleted. */
  let customPaints: Promise<CustomPaint[]> | null = null;
  function loadCustomPaints(): Promise<CustomPaint[]> {
    customPaints ??= (async () => {
      const text = async (folder: string, name: string) => new TextDecoder().decode(await readWarpaintFile(folder, name));
      const out: CustomPaint[] = [];
      for (const folder of (await listWarpaints().catch(() => [] as string[])).sort()) {
        try {
          const file = JSON.parse(await text(folder, "paint.json")) as CustomPaintFile;
          const defs = file.kind === "import" ? (JSON.parse(await text(folder, "defs.json")) as CustomDefinition[]) : [];
          out.push({ folder, file, defs });
        } catch (err) { console.warn(`custom War Paint ${folder}:`, err); }
      }
      return out;
    })();
    return customPaints;
  }
  /** The war paints: the game's (proto_defs.vpd and their names; the 15000s' weapons come from the item list) and the custom ones. */
  function warPaintDefs(): Promise<PaintKitDefs> {
    warPaintData ??= (async () => {
      const [game, db, custom] = await Promise.all([warPaintGameFiles(), loadItemDb(), loadCustomPaints()]);
      const build = buildCustomPaints(custom, game.names);
      const defs = parsePaintKits(game.vpd, game.names, (id) => db.paintkitWeapons?.[String(id)], { blocks: build.blocks, names: build.names });
      build.finish(defs);
      return defs;
    })();
    warPaintData.catch(() => { warPaintData = null; });
    return warPaintData;
  }
  let warPaintComp: WarPaintCompositor | null = null;
  async function warPaintCompositor(): Promise<WarPaintCompositor> {
    const defs = await warPaintDefs();
    warPaintComp ??= new WarPaintCompositor(ensureViewer().renderer, defs, async (path) => parseTextureFrames(await loadTextureFrames(path, 1))[0] ?? null, async (ref) => {
      try { return await readSwapRef(ref); } catch { return null; }
    });
    return warPaintComp;
  }
  /**
   * A war paint texture of yours as a picture: a .png or .jpg has no alpha (opaque), a .tga or .vtf keeps its own. `<file>#alpha` is a
   * sticker's shine: the picture's alpha as its colour.
   */
  async function decodeSwap(bytes: ArrayBuffer, name: string) {
    const img = await decodeReplacement(bytes, name);
    if (/\.(png|jpe?g)$/i.test(name)) for (let i = 3; i < img.rgba.length; i += 4) img.rgba[i] = 255;
    return img;
  }
  /** A texture of a war paint of yours by its reference: `<folder>/<file>`, or `picked:<path>` (a picture not kept yet); `#alpha`: its shine. */
  async function readSwapRef(ref: string) {
    const shine = ref.endsWith("#alpha");
    const plain = shine ? ref.slice(0, -6) : ref;
    let img;
    if (plain.startsWith("picked:")) { const path = plain.slice(7); img = await decodeSwap(await readTextureFile(path), path); }
    else { const at = plain.indexOf("/"), folder = plain.slice(0, at), name = plain.slice(at + 1); img = await decodeSwap(await readWarpaintFile(folder, name, /\.vtf$/i.test(name)), name.replace(/\.vtf0$/i, ".vtf")); }
    if (shine) for (let i = 0; i < img.rgba.length; i += 4) { const a = img.rgba[i + 3]; img.rgba[i] = img.rgba[i + 1] = img.rgba[i + 2] = a; img.rgba[i + 3] = 255; }
    return img;
  }
  /** The custom war paints changed: everything is read again, and every weapon that wears a custom one is painted again. */
  async function customPaintsChanged() {
    customPaints = null;
    warPaintData = null;
    warPaintComp?.dispose();
    warPaintComp = null;
    for (const x of entities) if (x.warPaintSkin) { x.warPaintSkin = { ...x.warPaintSkin, key: "" }; void refreshWarPaint(x); }
    await warPaintDefs();
  }
  /** A folder for a new custom war paint. */
  const newPaintFolder = () => `wp-${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36)}`;
  const writeJson = (folder: string, name: string, value: unknown) => writeWarpaintFile(folder, name, new TextEncoder().encode(JSON.stringify(value, null, "\t")));
  /**
   * Imports war paints from files: a tool's package (.zip, .vpk), its definition JSON, a proto_defs.vpd, its textures (each read once and
   * kept). Paint definitions come in as paints of their own; textures without any are a copy of the paint on the held weapon (or the one
   * the war paint viewer's README names), with them in place of its own. Resolves with what came in (the first that fits is put on the
   * held weapon), or null when nothing was picked.
   */
  async function importWarPaints(): Promise<string | null> {
    const picked = await open({ multiple: true, directory: false, title: "Import War Paints", filters: [{ name: "War Paint", extensions: ["zip", "vpk", "json", "vpd", "vtf", "png", "jpg", "jpeg", "tga", "txt"] }] });
    const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
    if (!paths.length) return null;
    const folder = newPaintFolder();
    const stem = paths[0].split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "").replace(/__(operation|definition|item).*$/i, "");
    try {
      const files = (await importWarpaintFiles(folder, paths)).map((f) => `pkg/${f}`);
      const game = await warPaintGameFiles();
      // (its own names first, from a tf_proto_obj_defs file it brings)
      const names = new Map(game.names);
      for (const f of files.filter((f) => /proto_obj_defs.*english.*\.txt$/i.test(f))) for (const [k, v] of parseLocalization(new Uint8Array(await readWarpaintFile(folder, f)))) names.set(k, v);
      // a war paint compiled here: back as it was made, to edit (not its definitions: they are the game's with it added)
      const infoFile = files.find((f) => /(^|\/)workbench_warpaint\.json$/i.test(f));
      if (infoFile) {
        const info = JSON.parse(new TextDecoder().decode(await readWarpaintFile(folder, infoFile))) as CompiledPaintInfo;
        const all = await warPaintDefs();
        const base = all.kits.get(info.base)?.name === info.baseName ? info.base : [...all.kits.values()].find((k) => !all.custom?.has(k.id) && k.name === info.baseName)?.id;
        if (base === undefined) throw new Error(`it was made from ${info.baseName}, which this game does not have`);
        const own = compiledTextures(info, infoFile, files);
        // (a sticker of it shines by its alpha, as it did)
        const held = selected?.held ? warPaintWeaponOf(selected.held) : null;
        const on = held && all.kits.get(base)?.weapons[held] ? held : Object.keys(all.kits.get(base)?.weapons ?? {})[0];
        if (on) Object.assign(own, withStickerShine(own, paintTextures(all, base, on)));
        await writeJson(folder, "paint.json", { version: 1, name: info.name, kind: "clone", created: Date.now(), base, textures: own } satisfies CustomPaintFile);
        await customPaintsChanged();
        const made = [...((await warPaintDefs()).custom ?? [])].find(([, c]) => c.folder === folder)?.[0];
        const weapon = selected?.held ? warPaintWeaponOf(selected.held) : null;
        if (made !== undefined && weapon && all.kits.get(base)?.weapons[weapon]) equipWarPaint(made);
        return `${info.name} is back to edit (made from ${info.baseName}, ${Object.keys(own).length} texture${Object.keys(own).length === 1 ? "" : "s"} of its own).`;
      }
      const read: { name: string; text?: string; bytes?: Uint8Array }[] = [];
      for (const f of files) {
        if (/\.json$/i.test(f)) read.push({ name: f, text: new TextDecoder().decode(await readWarpaintFile(folder, f)) });
        else if (/\.vpd$/i.test(f)) read.push({ name: f, bytes: new Uint8Array(await readWarpaintFile(folder, f)) });
      }
      const { defs, names: kitNames } = readImport(read, readBlocks(game.vpd), names);
      const textures = packageTextures(files);
      const kits = defs.filter((d) => d.kind === "definition");
      if (kits.length) {
        const only = kits.length === 1 ? Object.values(kitNames)[0] : undefined;
        await writeJson(folder, "defs.json", defs);
        await writeJson(folder, "paint.json", { version: 1, name: only || stem, kind: "import", created: Date.now(), textures, names: kitNames } satisfies CustomPaintFile);
        await customPaintsChanged();
        const all = await warPaintDefs();
        const weapon = selected?.held ? warPaintWeaponOf(selected.held) : null;
        const mine = [...(all.custom ?? [])].filter(([, c]) => c.folder === folder).map(([id]) => id);
        const message = `Imported ${mine.length} War Paint${mine.length === 1 ? "" : "s"}${Object.keys(textures).length ? ` with ${Object.keys(textures).length} texture${Object.keys(textures).length === 1 ? "" : "s"}` : ""}.`;
        const fits = mine.find((id) => weapon && all.kits.get(id)?.weapons[weapon]);
        if (fits !== undefined) equipWarPaint(fits);
        return weapon && fits === undefined ? `${message} None of them is made for the held weapon.` : fits !== undefined ? `${message} ${all.kits.get(fits)?.name} is on the held weapon.` : message;
      }
      // textures alone: the paint chosen now, with them in place of its own (by path, else by file name)
      const weapon = selected?.held ? warPaintWeaponOf(selected.held) : null;
      if (!Object.keys(textures).length) throw new Error("no War Paint definitions or textures were found in what was picked");
      if (!weapon) throw new Error("these files have textures but no paint definitions: hold a weapon that can be painted, with the War Paint they are made for, then import them again");
      const all = await warPaintDefs();
      // (the paint chosen now; else the one the war paint viewer's README says it was built from)
      let base = selected?.held ? selected.warPaints?.get(selected.held.id)?.kit : undefined;
      if (base === undefined) {
        for (const f of files.filter((f) => /readme[^/]*\.txt$/i.test(f))) {
          const named = /Built from the war paint "([^"]+)"/.exec(new TextDecoder().decode(await readWarpaintFile(folder, f)))?.[1];
          const kit = named ? [...all.kits.values()].find((k) => !all.custom?.has(k.id) && k.name.toLowerCase() === named.toLowerCase() && k.weapons[weapon]) : undefined;
          if (kit) { base = kit.id; break; }
        }
      }
      if (base === undefined) throw new Error("these files have textures but no paint definitions: choose the War Paint they are made for first, then import them again");
      const uses = paintTextures(all, base, weapon).map((t) => t.path);
      const swaps: Record<string, string> = {};
      for (const [key, file] of Object.entries(textures)) {
        if (!key.startsWith("*")) { if (uses.includes(key)) swaps[key] = file; continue; }
        const at = uses.find((u) => u.split("/").pop() === key.slice(1));
        if (at) swaps[at] = file;
      }
      if (!Object.keys(swaps).length) throw new Error(`none of these textures is one ${all.kits.get(base)?.name ?? "the chosen paint"} paints with (by path or file name)`);
      await writeJson(folder, "paint.json", { version: 1, name: `${all.kits.get(base)?.name ?? "War Paint"} (${stem})`, kind: "clone", created: Date.now(), base, textures: swaps } satisfies CustomPaintFile);
      await customPaintsChanged();
      const made = [...((await warPaintDefs()).custom ?? [])].find(([, c]) => c.folder === folder)?.[0];
      if (made !== undefined) equipWarPaint(made);
      return `Made a War Paint from ${all.kits.get(base)?.name ?? "the paint"} with ${Object.keys(swaps).length} of its textures swapped; it is on the held weapon.`;
    } catch (err) {
      await removeWarpaint(folder).catch(() => {});
      throw new Error(`Could not import the War Paint: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  /** The paint kit of the war paint being edited in the compiler, shown on the held weapon as it changes (never saved with a scene). */
  const PREVIEW_KIT = 4_100_000_000;
  /** The weapon the preview is on, and the paint it had before. */
  let previewOn: { e: Entity; weaponId: number; before: WarPaint | undefined } | null = null;
  let previewToken = 0;
  /** Gives the weapon the preview is on its paint back. */
  function endWarPaintPreview() {
    const on = previewOn;
    previewOn = null;
    if (!on) return;
    if (on.before) (on.e.warPaints ??= new Map()).set(on.weaponId, on.before);
    else on.e.warPaints?.delete(on.weaponId);
    if (on.e.held?.id === on.weaponId) {
      if (on.e.warPaintSkin) on.e.warPaintSkin = { ...on.e.warPaintSkin, key: "" };
      void refreshWarPaint(on.e);
    }
  }
  /**
   * Shows the war paint being edited in the compiler on the selected character's held weapon, as it is now (its unsaved swaps too: a
   * picture's path read as it is), or (null) puts back the paint the weapon had.
   */
  function previewWarPaint(state: Parameters<WarPaintCompilerHost["preview"]>[0]) {
    const token = ++previewToken;
    void (async () => {
      const defs = await warPaintDefs();
      const paints = await loadCustomPaints();
      if (token !== previewToken) return;
      const e = selected;
      if (!state || !e?.held || !defs.kits.get(state.base)) { endWarPaintPreview(); return; }
      if (previewOn && (previewOn.e !== e || previewOn.weaponId !== e.held.id)) endWarPaintPreview();
      const base = defs.kits.get(state.base)!;
      // its textures: an import's own (its package's) or what the paint it is made from paints with, then its kept ones, then the swaps
      const baseMap = new Map(defs.textures?.get(state.base) ?? []);
      const file = state.folder ? paints.find((p) => p.folder === state.folder)?.file : undefined;
      const under = state.kind === "import" && file ? new Map(Object.entries(file.textures).map(([k, f]) => [k, `${state.folder}/${f}`])) : baseMap;
      const map = new Map(under);
      if (state.folder) for (const [k, f] of Object.entries(state.own)) map.set(k, `${state.folder}/${f}`);
      for (const [k, f] of state.swaps) {
        if (f) map.set(k, `picked:${f}`);
        else if (under.has(k)) map.set(k, under.get(k)!);
        else map.delete(k);
      }
      for (const t of paintTextures(defs, state.base, warPaintWeaponOf(e.held) ?? "")) {
        if (t.role !== "sticker" || !t.spec) continue;
        const ref = map.get(t.path);
        if (ref && ref !== under.get(t.path)) map.set(t.spec, `${ref.replace(/#alpha$/, "")}#alpha`);
        else if (under.has(t.spec)) map.set(t.spec, under.get(t.spec)!);
      }
      defs.kits.set(PREVIEW_KIT, { ...base, id: PREVIEW_KIT, name: `${base.name} (editing)` });
      (defs.textures ??= new Map()).set(PREVIEW_KIT, map);
      previewOn ??= { e, weaponId: e.held.id, before: e.warPaints?.get(e.held.id) };
      const before = previewOn.before;
      (e.warPaints ??= new Map()).set(e.held.id, { kit: PREVIEW_KIT, wear: state.wear, seed: state.seed ?? before?.seed ?? "0" });
      if (e.warPaintSkin) e.warPaintSkin = { ...e.warPaintSkin, key: "" };
      void refreshWarPaint(e);
    })();
  }
  /** The weapons war paints are made for, one of each (its stock item: the lowest numbered), with the classes that hold it. */
  async function paintableWeapons(): Promise<{ id: number; key: string; name: string; classes: string[] }[]> {
    const db = await loadItemDb();
    const one = new Map<string, ItemInfo>();
    for (const w of db.weapons) {
      const key = warPaintWeaponOf(w);
      if (!key) continue;
      const was = one.get(key);
      if (!was || w.id < was.id) one.set(key, w);
    }
    return [...one].map(([key, w]) => ({ id: w.id, key, name: w.displayName, classes: CLASSES.map(([, , c]) => c).filter((c) => itemUsableBy(w, c)) })).sort((a, b) => a.name.localeCompare(b.name));
  }
  /** Gives the selected character a weapon to hold: as its class when it can, else as the first class that can (switching class). */
  async function holdForPreview(id: number, gameClass?: string) {
    const e = selected;
    if (!e || isBuildingCls(e.cls)) return;
    const item = (await loadItemDb()).weapons.find((w) => w.id === id);
    if (!item) return;
    // (as the class it was picked under; else the character's own when it can hold it, else the first that can)
    const own = gameClassOf(e.cls);
    const want = gameClass ?? (itemUsableBy(item, own) ? own : undefined);
    if (want === own && itemUsableBy(item, own)) { if (e.held?.id !== id) { weapons.load(item); weaponPicked(item, true); } return; }
    const next = CLASSES.find(([, , c]) => (want ? c === want : true) && itemUsableBy(item, c));
    if (!next) return;
    // (the class picked takes it out: the weapon remembered for a class is what it holds when switched to)
    heldById.set(item.id, item);
    (e.heldByClass ??= new Map()).set(next[2], item.id);
    e.autoHeld = false;
    pick(next[1]);
  }
  /** The view before the compiler's War paint side took it into the character's eyes, to come back to. */
  let warPaintViewToken = 0;
  let warPaintViewReturn: { view: ReturnType<Viewer["viewState"]>; follow: { actor: Actor; mode: FollowMode } | null } | null = null;
  /** The War paint side looks through the selected character's eyes (on), or the view goes back to what it was (off). */
  function warPaintView(on: boolean) {
    const v = viewer;
    if (!v) return;
    if (on) {
      const e = selected;
      if (!e || isBuildingCls(e.cls)) return;
      if (!warPaintViewReturn) {
        const before = v.following;
        warPaintViewReturn = { view: v.viewState(), follow: before ? { actor: before.actor, mode: before.mode } : null };
      }
      // (two frames on: the compiler's panels have taken their place and the view its size, which the first time they had not yet,
      // leaving the view black)
      const token = ++warPaintViewToken;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (token !== warPaintViewToken || !warPaintViewReturn || selected !== e) return;
        window.dispatchEvent(new Event("resize"));
        if (v.following?.actor !== e.actor || v.following.mode !== "first") v.focusActor(e.actor, "first");
        syncFollowChip();
      }));
      return;
    }
    warPaintViewToken++;
    const back = warPaintViewReturn;
    warPaintViewReturn = null;
    if (!back) return;
    if (back.follow && entities.some((x) => x.actor === back.follow!.actor)) v.focusActor(back.follow.actor, back.follow.mode);
    else { v.stopFollowing(); v.glideBack(back.view); }
    syncFollowChip();
  }
  /** Puts a war paint on the selected character's held weapon (its wear and seed as they were). */
  function equipWarPaint(kit: number, look?: { wear: number; seed?: string }) {
    endWarPaintPreview();
    const e = selected;
    if (!e?.held) return;
    const was = e.warPaints?.get(e.held.id);
    (e.warPaints ??= new Map()).set(e.held.id, { kit, wear: look?.wear ?? was?.wear ?? 1, seed: look?.seed ?? was?.seed ?? "0" });
    void refreshWarPaint(e);
    void warPaintUi.refresh();
  }
  /** Keeps a war paint made from another (new when it has no folder): its name, what it is made from, and the pictures swapped in. */
  async function saveWarPaint(draft: { folder?: string; name: string; base: number; own?: Record<string, string>; swaps: Map<string, string | null>; from?: string }): Promise<{ folder: string; kit: number | null }> {
    const folder = draft.folder ?? newPaintFolder();
    const before = draft.folder ? (await loadCustomPaints()).find((p) => p.folder === draft.folder)?.file : undefined;
    // (saved as new from another: its own textures are copied into the new one's folder)
    if (draft.from && draft.own) {
      for (const file of new Set(Object.values(draft.own).map((f) => f.replace(/#alpha$/, "")))) {
        await writeWarpaintFile(folder, file, new Uint8Array(await readWarpaintFile(draft.from, file)));
      }
    }
    // (an import keeps its own textures; yours go over them, and reverting one brings its own back)
    const imported = before?.kind === "import";
    // (its own textures as the compiler has them now: moved to another paint's textures when what it is made from changed)
    const textures = { ...(draft.own ?? (imported ? before.swaps : before?.textures) ?? {}) };
    let n = Date.now();
    for (const [path, file] of draft.swaps) {
      if (file === null) { delete textures[path]; continue; }
      // (kept as it was read: a .vtf decoded, any other picture as it is)
      const ext = /\.vtf$/i.test(file) ? "vtf0" : file.split(".").pop()!.toLowerCase();
      const name = `tex/${(n++).toString(36)}.${ext}`;
      await writeWarpaintFile(folder, name, new Uint8Array(await readTextureFile(file)));
      textures[path] = name;
    }
    // (a sticker of yours shines by its own alpha)
    const weapon = selected?.held ? warPaintWeaponOf(selected.held) : null;
    if (weapon) {
      const shined = withStickerShine(textures, paintTextures(await warPaintDefs(), draft.base, weapon));
      for (const k of Object.keys(textures)) delete textures[k];
      Object.assign(textures, shined);
    }
    if (imported) await writeJson(folder, "paint.json", { ...before, name: draft.name, rename: draft.name, swaps: textures } satisfies CustomPaintFile);
    else await writeJson(folder, "paint.json", { version: 1, name: draft.name, kind: "clone", created: before?.created ?? Date.now(), base: draft.base, textures } satisfies CustomPaintFile);
    await customPaintsChanged();
    return { folder, kit: [...((await warPaintDefs()).custom ?? [])].find(([, c]) => c.folder === folder)?.[0] ?? null };
  }
  /** A picture at a power of two in each direction (as the game's textures are), the nearest, at most 2048. */
  function powerOfTwo(img: { width: number; height: number; rgba: Uint8Array }) {
    const fit = (n: number) => Math.min(2048, 2 ** Math.round(Math.log2(Math.max(1, n))));
    const w = fit(img.width), h = fit(img.height);
    if (w === img.width && h === img.height) return img;
    const from = new OffscreenCanvas(img.width, img.height);
    from.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.rgba), img.width, img.height), 0, 0);
    const to = new OffscreenCanvas(w, h);
    const ctx = to.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(from, 0, 0, w, h);
    return { width: w, height: h, rgba: new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer) };
  }
  /**
   * Exports a War Paint made from a template (asking where to write its zip):
   * - for the Workshop: its own textures as .tga named after it (Name_Primary.tga, Name_Sticker.tga: a .tga picked is copied as it is, any
   *   other picture made one, with its alpha when it has one), and instructions saying which texture of the template each replaces. Valve
   *   makes the game's files from them;
   * - as a mod: its own textures as the game's .vtf at the template's own paths, in a folder to put in tf/custom (see warPaintPack.ts).
   * Both carry workbench_warpaint.json, so importing the zip again gives the War Paint back to edit.
   */
  async function exportWarPaint(folder: string, how: "workshop" | "mod"): Promise<{ path: string; message: string } | null> {
    const p = (await loadCustomPaints()).find((x) => x.folder === folder);
    if (!p) throw new Error("That War Paint is gone.");
    const all = await warPaintDefs();
    const heldKey = selected?.held ? warPaintWeaponOf(selected.held) : null;
    // its template: what it is made from; an import is its own (its paint kit for the held weapon, else its first)
    const mine = [...(all.custom ?? [])].filter(([, c]) => c.folder === folder).map(([id]) => id);
    const baseId = p.file.kind === "clone" ? p.file.base : mine.find((id) => heldKey && all.kits.get(id)?.weapons[heldKey]) ?? mine[0];
    const base = baseId === undefined ? undefined : all.kits.get(baseId);
    if (!base) throw new Error(p.file.kind === "clone" ? "The template it is made from is gone." : "Its War Paints could not be read.");
    // its own textures: a made one's (with its stickers' shines), an import's (its package's, with yours over them) that its paint uses
    let ownAll: [string, string][];
    if (p.file.kind === "clone") ownAll = Object.entries(p.file.textures);
    else {
      const uses = new Set(Object.keys(base.weapons).flatMap((w) => paintTextures(all, base.id, w)).filter((t) => t.role !== "mask" && !t.path.startsWith("models/")).map((t) => t.path));
      ownAll = Object.entries({ ...p.file.textures, ...(p.file.swaps ?? {}) }).filter(([k]) => uses.has(k));
    }
    const specs = new Set(Object.keys(base.weapons).flatMap((w) => paintTextures(all, base.id, w)).filter((t) => t.role === "sticker spec").map((t) => t.path));
    const own = ownAll.filter(([k, f]) => !f.endsWith("#alpha") && (p.file.kind === "clone" || !specs.has(k)));
    if (!own.length) throw new Error(p.file.kind === "clone" ? "Swap at least one texture first: without any it is its template." : "Its paint uses none of its own textures.");
    const slug = slugOf(p.file.name);
    const stem = p.file.name.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "") || "WarPaint";
    const folderName = how === "workshop" ? stem : slug;
    const target = await save({ title: how === "workshop" ? "Export for Workshop" : "Export as Mod", defaultPath: `${folderName}.zip`, filters: [{ name: "Zip", extensions: ["zip"] }] });
    if (!target) return null;
    const files: [string, Uint8Array][] = [];
    const info: CompiledPaintInfo = { app: "tf2-workbench", kind: "warpaint", version: 1, name: p.file.name, base: base.id, baseName: base.name, mode: how === "workshop" ? "workshop" : "replace", textures: {} };
    if (how === "workshop") {
      // (named by what each is to the template, on a weapon it is made for: the held one, else its first)
      const weapon = (heldKey && base.weapons[heldKey] ? heldKey : Object.keys(base.weapons)[0]) ?? "";
      const known = paintOwnTextures(all, base.id, weapon);
      const labels = slotLabels(known);
      const used = new Set<string>();
      const lines: string[] = [];
      info.files = {};
      for (const [path, file] of own) {
        let name = `${stem}_${labels.get(path) ?? path.split("/").pop()}`;
        for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem}_${labels.get(path) ?? path.split("/").pop()}_${i}`;
        used.add(name.toLowerCase());
        const tga = /\.tga$/i.test(file) ? new Uint8Array(await readWarpaintFile(folder, file)) : await (async () => { const img = await readSwapRef(`${folder}/${file}`); return encodeTga(img.rgba, img.width, img.height, true); })();
        files.push([`${folderName}/${name}.tga`, tga]);
        info.files[path] = `${name}.tga`;
        const role = known.find((t) => t.path === path)?.role ?? "pattern";
        lines.push(`${name}.tga`.padEnd(40) + ` replaces  materials/${path}.vtf  (${role})`);
      }
      const text = [
        `War Paint: ${p.file.name}`,
        "",
        `This War Paint uses ${base.name} as a base${p.file.kind === "clone" ? ` (paint kit ${base.id})` : ""}, with these textures in place of its own. Every other`,
        "texture, and how the textures are laid out and combined, stays the base's.",
        "",
        "TEXTURES",
        "--------",
        ...lines,
        "",
      ].join("\r\n");
      files.push([`${folderName}/${stem}_instructions.txt`, new TextEncoder().encode(text)]);
      files.push([`${folderName}/workbench_warpaint.json`, new TextEncoder().encode(JSON.stringify(info, null, "\t"))]);
      await writeZipFile(target, files);
      return { path: target, message: `Exported ${p.file.name} for the Workshop: ${own.length} texture${own.length === 1 ? "" : "s"} as .tga, with ${stem}_instructions.txt saying what each replaces in ${base.name}.` };
    }
    // as a mod: the game's .vtf at the template's paths (a sticker's shine from its alpha: its spec map); not a custom coded paint's,
    // which is not one of the game's
    if (p.file.kind !== "clone") throw new Error("A custom coded War Paint cannot be exported as a mod: it is not one of the game's.");
    const used: string[] = [];
    for (const [path, file] of ownAll) {
      const img = powerOfTwo(await readSwapRef(`${folder}/${file}`));
      used.push(path);
      if (!file.endsWith("#alpha")) info.textures[path] = path;
      files.push([`${slug}/materials/${path}.vtf`, new Uint8Array(await encodeWarpaintVtf(img.width, img.height, img.rgba))]);
    }
    files.push([`${slug}/workbench_warpaint.json`, new TextEncoder().encode(JSON.stringify(info, null, "\t"))]);
    files.push([`${slug}/README.txt`, new TextEncoder().encode(packReadme({ name: p.file.name, base: base.name, mode: "replace", slug, textures: used }))]);
    await writeZipFile(target, files);
    return { path: target, message: `Exported ${p.file.name} as a mod: put its ${slug} folder into tf/custom and ${base.name} looks like it in the game.` };
  }
  /** The compiler's War paint side (warPaintCompilerUi.ts): your own war paints. (A function: the compiler is made before this part.) */
  /**
   * The compiler's Taunt side (tauntImporterUi.ts): taunt zips from the game's importer mounted as the dropped item zips are, what each brings
   * read from its scenes (as the item test plays them: workshop.rs compiles the animation, voice.rs reads the zip's VCDs), and played on a
   * character of a class, in the Animation panel or in Play mode.
   */
  function tauntImporterHost(): TauntImporterHost {
    const inspect = async (item: ItemInfo): Promise<ImportedTaunt> => {
      const problems: string[] = [];
      const classes: TauntClassCheck[] = [];
      for (const cls of item.classes.length ? item.classes : Object.keys(item.tauntScenePaths ?? {})) {
        const path = item.tauntScenePaths?.[cls] ?? null;
        const scene = path ? await loadSceneCached(path) : null;
        const seq = scene?.events.find((x) => x.kind === "sequence");
        const offset = seq?.start ?? 0;
        const loopEvent = scene?.events.find((x) => x.kind === "loop");
        const to = loopEvent ? Number(loopEvent.params) - offset : NaN, at = loopEvent ? loopEvent.start - offset : NaN;
        const length = scene?.events.length ? Math.max(...scene.events.map((x) => Math.max(x.start, x.end))) : null;
        const sounds = [...new Set((scene?.events ?? []).filter((x) => x.kind === "speak").map((x) => x.params))];
        const label = CLASSES.find((c) => c[2] === cls)?.[0] ?? cls;
        if (!path) problems.push(`The ${label} has no scene in its item schema (custom_taunt_scene_per_class).`);
        else if (!scene) problems.push(`The ${label}'s scene ${path} is not in the zip.`);
        else if (!seq) problems.push(`The ${label}'s scene plays no sequence.`);
        if (scene && item.tauntLong && !loopEvent) problems.push(`The ${label}'s taunt is press and hold but its scene does not loop: it plays once.`);
        // (its sounds by the scene's speak events: what neither the game's sound scripts nor the zip's have is silent in the game too)
        const known = sounds.length ? await soundsNamed(sounds) : {};
        const unknown = sounds.filter((n) => !known[n.toLowerCase()]?.waves.length);
        if (unknown.length) problems.push(`The ${label}'s scene says ${unknown.length} sound${unknown.length === 1 ? "" : "s"} no sound script or animation has: ${unknown.slice(0, 4).join(", ")}${unknown.length > 4 ? "…" : ""}.`);
        classes.push({
          cls, scene: path, found: !!scene && !!seq, sequence: seq?.params ?? null,
          loop: at > to && to >= 0 ? { to, at } : null, length, outro: item.tauntOutroPaths?.[cls] ?? null,
          remaps: (item.tauntRemaps ?? []).filter((r) => r.pressed[cls]).map((r) => r.button), sounds,
          prop: itemModelFor(item, cls),
        });
      }
      return {
        id: item.id, name: item.name, displayName: item.displayName, zip: item.zip ?? null, added: item.added ?? 0, classes, long: !!item.tauntLong, minTime: item.tauntMinTime ?? 2,
        move: item.tauntMove ? { speed: item.tauntMove.speed, turn: item.tauntMove.turn, forward: item.tauntMove.forward } : null, problems,
        icon: item.image ? await itemIcon(item.image).catch(() => null) : null,
      };
    };
    let particleNames: Promise<[string, string][]> | null = null;
    const workshopTaunts = async () => (await loadItemDb()).taunts.filter((t) => t.workshop);
    /** Puts the taunt on the selected character (on a character of its class), compiled, playing in the Animation panel. */
    const equip = async (id: number, cls: string) => {
      const item = (await workshopTaunts()).find((t) => t.id === id);
      if (!item) throw new Error("That taunt is no longer mounted.");
      if (play?.active) stopPlay(true);
      let e = selected;
      const mdl = CLASSES.find((c) => c[2] === cls)?.[1];
      if (!mdl) throw new Error(`No class ${cls}`);
      if (!e) { await pick(mdl); e = selected; }
      if (!e) throw new Error("No character to put it on.");
      if (gameClassOf(e.cls) !== cls) await show(e, mdl);
      // (compiled first, so what goes wrong is said here: TF2's studiomdl compiles the zip's DMX and QCI, see workshop.rs)
      await prepareTaunt(item, cls);
      weapons.load(item);
      await weaponPicked(item, true);
      return e;
    };
    return {
      pickZips: async () => {
        const folder = await importSourceDir().catch(() => "");
        const picked = await open({ multiple: true, directory: false, defaultPath: folder || undefined, filters: [{ name: "Taunt zip", extensions: ["zip"] }] });
        if (!picked) return null;
        return (Array.isArray(picked) ? picked : [picked]).map(String);
      },
      importZips: async (paths) => {
        const beforeItems = new Set((await loadItemDb()).items.filter((i) => i.workshop).map((i) => i.id));
        // (into tf/workshop/import_source, beside the cosmetics: they stay, as the importer's own zips do)
        const copied = await Promise.all(paths.map((p) => installWorkshopZip(p)));
        await refreshWorkshopItems(true, true);
        // (a zip brought in again, rebuilt: its scenes and animation are read and compiled anew)
        for (const k of [...sceneCache.keys()]) if (k.includes("workshop")) sceneCache.delete(k);
        importedTaunts.clear();
        const db = await loadItemDb();
        const stems = copied.map((c) => c.path.replace(/\\/g, "/").split("/").pop()!.replace(/\.zip$/i, "").toLowerCase());
        const taunts = db.taunts.filter((t) => t.workshop && !!t.zip && stems.includes(t.zip.toLowerCase()));
        const cosmetics = db.items.filter((i) => i.workshop && !beforeItems.has(i.id));
        const found = await Promise.all(taunts.map((t) => inspect(t)));
        const replaced = copied.some((c) => c.replaced) ? " (replacing the zip of its name there)" : "";
        const message = found.length
          ? `${found.map((t) => `“${t.displayName}”`).join(", ")} ${copied.every((c) => c.already) ? "is already in" : "copied into"} tf/workshop/import_source${replaced}${found.some((t) => t.problems.length) ? ". See what to look at below." : "."}`
          : cosmetics.length ? `That zip is a cosmetic (“${cosmetics[0].displayName}”), not a taunt: it is under the Workshop filter of the Cosmetics panel.`
          : "No taunt came in: is it a zip the game's importer built for a taunt (its manifest.txt names one)?";
        return { taunts: found, message };
      },
      list: async () => Promise.all((await workshopTaunts()).map((t) => inspect(t))),
      remove: async (zip, name) => {
        if (!(await confirm(`Delete “${name}”? Its zip, ${zip}.zip, is deleted from tf/workshop/import_source.`, { title: "Delete taunt", kind: "warning", okLabel: "Delete" }))) return false;
        if (play?.active) stopPlay(true);
        await deleteWorkshopZip(zip);
        importedTaunts.clear();
        await refreshWorkshopItems(true, true);
        return true;
      },
      reveal: (zip) => void importSourceDir().then((dir) => revealFile(`${dir}\\${zip}.zip`)).catch(() => {}),
      classIcon: (cls) => { const mdl = CLASSES.find((c) => c[2] === cls)?.[1]; return (mdl && buttons.get(mdl)?.querySelector("img")?.src) || ""; },
      classLabel: (cls) => CLASSES.find((c) => c[2] === cls)?.[0] ?? cls,
      particleSystems: () => (particleNames ??= particleSystemNames().catch((err) => { particleNames = null; throw err; })),
      maps: () => listMaps().catch(() => []),
      currentMap: () => worldMap?.name ?? null,
      preview: async (id, cls) => {
        const e = await equip(id, cls);
        // (played where it is, in the compiler: the compiler holds the characters still, but not the one a taunt is previewed on)
        e.actor.playback.playing = true;
        if (e === selected) setPlayButton(els.anim.play, true);
      },
      refresh: () => { const e = selected; if (e?.held?.slot === "taunt" && e.held.workshop) void applyLoadout(e, e.applied ?? []); },
      // (the particles it had are put out at once: an edited or removed one must not linger, nor keep a lane busy)
      refreshFx: () => { const e = selected; if (!e) return; viewer?.cutTauntParticles(e.actor); void refreshTauntFx(e); },
      showClass: (cls) => {
        const mdl = CLASSES.find((c) => c[2] === cls)?.[1];
        if (!mdl || play?.active || (selected && gameClassOf(selected.cls) === cls)) return;
        void pick(mdl);
      },
      team: () => (selected ? selected.team : null),
      setTeam: async (team) => { if (selected) await setTeam(selected, team); },
      frames: async (id, cls) => {
        // (known once compiled: its animation's sequence, as Preview and Play compile it)
        const pending = importedTaunts.get(`${id}/${cls}`);
        if (!pending) return null;
        const ready = await pending.catch(() => null);
        if (!ready) return null;
        const seq = parseAnimInfo(await listSequences(ready.animation)).sequences.find((q) => q.name === ready.sequence);
        return seq ? { frames: seq.frames, fps: seq.fps } : null;
      },
      play: async (id, cls, map) => {
        if (map && worldMap?.name !== map) await loadWorldMap(map);
        await equip(id, cls);
        // into Play mode where it is (the Taunt side stays open beside it), the taunt out and played from its start, as G and a pick
        // would play it
        await startPlay({ tauntFromStart: true });
      },
    };
  }

  function warPaintCompilerHost(): WarPaintCompilerHost { return {
    weapon: () => {
      const held = selected?.held;
      const key = held ? warPaintWeaponOf(held) : null;
      return held && key ? { key, name: held.displayName } : null;
    },
    list: async () => {
      const [paints, all] = await Promise.all([loadCustomPaints(), warPaintDefs()]);
      const weapon = selected?.held ? warPaintWeaponOf(selected.held) : null;
      return paints.map((p) => {
        const kits = [...(all.custom ?? [])].filter(([, c]) => c.folder === p.folder).map(([id]) => id);
        return {
          folder: p.folder, kit: kits.find((id) => weapon && all.kits.get(id)?.weapons[weapon]) ?? kits[0] ?? null, name: p.file.name, kind: p.file.kind,
          base: p.file.base, baseName: p.file.base === undefined ? undefined : all.kits.get(p.file.base)?.name,
          // (an import's own textures are its package's: what you swapped is yours)
          textures: Object.fromEntries(Object.entries(p.file.kind === "import" ? p.file.swaps ?? {} : p.file.textures).filter(([, f]) => !f.endsWith("#alpha"))),
          fits: !!weapon && kits.some((id) => all.kits.get(id)?.weapons[weapon]), count: kits.length,
        };
      }).sort((a, b) => a.name.localeCompare(b.name));
    },
    bases: async (weapon) => {
      const all = await warPaintDefs();
      // (the game's war paints, not its decorated weapons; and the imported ones)
      const { paintkitGrades: grades, paintkitCollections: collections } = await loadItemDb();
      return [...all.kits.values()].filter((k) => k.weapons[weapon] && k.id !== PREVIEW_KIT && all.custom?.get(k.id)?.kind !== "clone" && (k.tool || all.custom?.has(k.id))).map((k) => {
        const imported = all.custom?.has(k.id) ?? false;
        return { id: k.id, name: k.name, imported, grade: imported ? null : gradeOf(grades, k.id, weapon), collection: imported ? null : collectionOf(collections, k.id, weapon) };
      }).sort((a, b) => a.name.localeCompare(b.name));
    },
    textures: async (kit, weapon) => paintOwnTextures(await warPaintDefs(), kit, weapon),
    carry: carrySwaps,
    importFiles: importWarPaints,
    save: saveWarPaint,
    remove: async (folder) => {
      const p = (await loadCustomPaints()).find((x) => x.folder === folder);
      if (!p) return false;
      if (!(await askConfirm({ title: "Delete War Paint", message: `Delete ${p.file.name}? Weapons wearing it go back to their own look.`, ok: "Delete", danger: true }))) return false;
      await removeWarpaint(folder);
      await customPaintsChanged();
      void warPaintUi.refresh();
      return true;
    },
    equip: (kit, look) => { equipWarPaint(kit, look); compiler.weaponChanged(); },
    equipped: () => {
      const e = selected;
      const p = e?.held ? e.warPaints?.get(e.held.id) : undefined;
      return p && p.kit !== PREVIEW_KIT ? p.kit : null;
    },
    unequip: () => {
      const e = selected;
      if (!e?.held) return;
      endWarPaintPreview();
      e.warPaints?.delete(e.held.id);
      void refreshWarPaint(e);
      void warPaintUi.refresh();
      compiler.weaponChanged();
    },
    pickImage: async () => {
      const f = await open({ multiple: false, directory: false, title: "A texture", filters: [{ name: "Image", extensions: REPLACEMENT_EXTENSIONS }] });
      return typeof f === "string" ? f : null;
    },
    exportPaint: exportWarPaint,
    reveal: (path) => void revealFile(path),
    preview: previewWarPaint,
    inspect: (on) => void viewmodelPlay(on ? "inspectHold" : "inspectEnd"),
    weapons: paintableWeapons,
    classIcon: (c) => { const mdl = CLASSES.find(([, , g]) => g === c)?.[1]; return (mdl && buttons.get(mdl)?.querySelector("img")?.src) || ""; },
    previewOn: holdForPreview,
    view: warPaintView,
    kitWeapons: async (kit) => Object.keys((await warPaintDefs()).kits.get(kit)?.weapons ?? {}),
    team: () => (selected ? selected.team : null),
    setTeam: async (team) => { if (selected) await setTeam(selected, team); },
    thumbnail: async (src) => {
      let img: { width: number; height: number; rgba: Uint8Array } | null = null;
      const own = async (folder: string, file: string) => decodeReplacement(await readWarpaintFile(folder, file, /\.vtf$/i.test(file)), file);
      if ("picked" in src) img = await decodeReplacement(await readTextureFile(src.picked), src.picked);
      else if ("folder" in src) img = await own(src.folder, src.file);
      else {
        // (a paint of your own paints with its own texture there: that one; else the game's)
        const mine = (await warPaintDefs()).textures?.get(src.kit);
        const ref = mine?.get(src.path) ?? mine?.get(`*${src.path.split("/").pop()}`);
        img = ref ? await own(ref.slice(0, ref.indexOf("/")), ref.slice(ref.indexOf("/") + 1)) : parseTextureFrames(await loadTextureFrames(src.path, 1))[0] ?? null;
      }
      if (!img || !img.width || !img.height) return null;
      // (small: 128 across its longer side, for a 64 pixel box on any screen)
      const scale = Math.min(1, 128 / Math.max(img.width, img.height));
      const from = new OffscreenCanvas(img.width, img.height);
      // (its colour alone: a war paint texture's alpha is data for the compositor, a mask or a shine, not see-through)
      const pixels = new Uint8ClampedArray(img.rgba.subarray(0, img.width * img.height * 4));
      for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
      from.getContext("2d")!.putImageData(new ImageData(pixels, img.width, img.height), 0, 0);
      const to = new OffscreenCanvas(Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale)));
      const ctx = to.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(from, 0, 0, to.width, to.height);
      return URL.createObjectURL(await to.convertToBlob({ type: "image/png" }));
    },
  }; }
  /**
   * Gives each worn cosmetic made to take a war paint (the Yeti Park Hardhat) its war paint's skin, painted as the paint's War Paint item
   * is (paintkit_tool), made again only when what it is made from changed; or takes it off.
   */
  async function refreshCosmeticWarPaints(e: Entity) {
    const worn = e.applied.map((x) => x.item).filter(isWarPaintCosmetic);
    const made = (e.cosmeticWarPaints ??= new Map());
    for (const [id, old] of [...made]) {
      if (worn.some((w) => w.id === id) && e.warPaints?.has(id)) continue;
      made.delete(id);
      e.actor.setCosmeticSkin(id, null);
      viewer?.mats.forgetSkin(old.tex);
      (old.tex.userData.dispose as (() => void) | undefined)?.();
    }
    for (const item of worn) {
      const paint = e.warPaints?.get(item.id);
      if (!paint) continue;
      const team = e.team === 1 ? "BLU" : "RED";
      const key = `${paint.kit}|${paint.wear}|${team}|${paint.seed}`;
      const had = made.get(item.id);
      if (had?.key === key) { e.actor.setCosmeticSkin(item.id, had.tex); continue; }
      let tex: THREE.Texture | null = null;
      try {
        tex = await (await warPaintCompositor()).composite("paintkit_tool", paint, team, seedOf(paint.seed));
      } catch (err) {
        console.warn("could not paint the cosmetic:", err);
      }
      // (asked again meanwhile: that one is the one kept)
      if (e.warPaints?.get(item.id) !== paint || !entities.includes(e)) { (tex?.userData.dispose as (() => void) | undefined)?.(); continue; }
      const before = made.get(item.id);
      if (tex) made.set(item.id, { key, tex }); else made.delete(item.id);
      e.actor.setCosmeticSkin(item.id, tex);
      if (before) { viewer?.mats.forgetSkin(before.tex); (before.tex.userData.dispose as (() => void) | undefined)?.(); }
    }
  }
  /**
   * The Spirit of Giving's popup: its gifts given (its strange count), as a number and a slider. The heart beats bigger the more were
   * given, at its whole size from 250 (CProxyBenefactorLevel); none given, no heart.
   */
  function giftsGivenSection(e: Entity): HTMLElement {
    const box = document.createElement("div");
    box.className = "weaponPopSection giftsGiven";
    const head = document.createElement("div");
    head.className = "weaponPopHead";
    head.textContent = "Gifts given";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "250";
    slider.step = "1";
    slider.title = "How many gifts it counts: its heart grows with them, the whole heart from 250 (none: no heart)";
    const count = document.createElement("input");
    count.type = "number";
    count.className = "text";
    count.min = "0";
    count.max = "999999";
    count.step = "1";
    count.title = slider.title;
    const row = document.createElement("div");
    row.className = "row2";
    row.append(slider, count);
    box.append(head, row);
    const now = e.giftsGiven ?? SPIRIT_OF_GIVING_GIFTS;
    slider.value = String(Math.min(250, now));
    count.value = String(now);
    let timer = 0;
    const set = (n: number) => {
      e.giftsGiven = Math.max(0, Math.min(999999, Math.floor(n) || 0));
      // (the heart redrawn once the slider rests a moment: its material is made again for the count)
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (entities.includes(e)) void applyLoadout(e, e.applied); }, 120);
    };
    slider.oninput = () => { count.value = slider.value; set(Number(slider.value)); };
    count.oninput = () => { slider.value = String(Math.min(250, Number(count.value) || 0)); set(Number(count.value)); };
    return box;
  }
  /** The war paint picker in the popup of a worn cosmetic made to take one: its paint, its wear and a new seed. */
  function cosmeticWarPaintSection(e: Entity, item: ItemInfo): HTMLElement {
    const box = document.createElement("div");
    box.className = "weaponPopSection cosmeticWarPaint";
    const head = document.createElement("div");
    head.className = "weaponPopHead";
    head.textContent = "War Paint";
    const kitSel = document.createElement("select");
    kitSel.title = "The war paint on it (painted as the War Paint item is)";
    kitSel.add(new Option("None", ""));
    const wearSel = document.createElement("select");
    wearSel.title = "Its wear";
    ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle Scarred"].forEach((name, i) => wearSel.add(new Option(name, String(i + 1))));
    const seed = document.createElement("button");
    seed.type = "button";
    seed.textContent = "New seed";
    seed.title = "Another seed: the paint's pattern placed differently";
    const row = document.createElement("div");
    row.className = "row2";
    row.append(wearSel, seed);
    box.append(head, kitSel, row);
    const now = () => e.warPaints?.get(item.id);
    const show = () => {
      const p = now();
      kitSel.value = p ? String(p.kit) : "";
      wearSel.value = String(p?.wear ?? 1);
      wearSel.disabled = seed.disabled = !p;
    };
    const set = (paint: WarPaint | null) => {
      e.warPaints ??= new Map();
      if (paint) e.warPaints.set(item.id, paint); else e.warPaints.delete(item.id);
      show();
      void refreshCosmeticWarPaints(e);
    };
    kitSel.onchange = () => {
      const kit = Number(kitSel.value);
      set(kitSel.value ? { kit, wear: now()?.wear ?? 1, seed: now()?.seed ?? randomSeed() } : null);
    };
    wearSel.onchange = () => { const p = now(); if (p) set({ ...p, wear: Number(wearSel.value) }); };
    seed.onclick = () => { const p = now(); if (p) set({ ...p, seed: randomSeed() }); };
    void warPaintDefs().then((defs) => {
      const kits = [...defs.kits.values()].filter((k) => k.toolEntry && k.id !== PREVIEW_KIT).sort((a, b) => a.name.localeCompare(b.name));
      kitSel.append(...kits.map((k) => new Option(k.name, String(k.id))));
      show();
    });
    show();
    return box;
  }
  /** What the held weapon's skin is made from now (null: none to show). */
  function warPaintKey(e: Entity): string | null {
    const weapon = e.held ? warPaintWeaponOf(e.held) : null;
    const p = e.held ? e.warPaints?.get(e.held.id) : undefined;
    return weapon && p ? `${p.kit}|${weapon}|${p.wear}|${e.team === 1 ? "BLU" : "RED"}|${p.seed}` : null;
  }
  /** Gives the held weapon its war paint's skin (made when it changed), or its own texture back. */
  async function refreshWarPaint(e: Entity) {
    const key = warPaintKey(e);
    // (the first-person hands' weapon wears it too)
    const vmToo = (tex: THREE.Texture | null) => { if (viewer?.viewmodelShown && viewer.firstPersonActor === e.actor) viewer.viewmodelActor().setHeldSkin(tex); };
    if ((e.warPaintSkin?.key ?? null) === key) {
      e.actor.setHeldSkin(e.warPaintSkin?.tex ?? null);
      vmToo(e.warPaintSkin?.tex ?? null);
      return;
    }
    const mine = (e.warPaintToken = (e.warPaintToken ?? 0) + 1);
    let tex: THREE.Texture | null = null;
    const paint = e.held ? e.warPaints?.get(e.held.id) : undefined;
    if (key && e.held && paint) {
      try {
        const weapon = warPaintWeaponOf(e.held)!;
        tex = await (await warPaintCompositor()).composite(weapon, paint, e.team === 1 ? "BLU" : "RED", seedOf(paint.seed));
      } catch (err) {
        console.warn("could not paint the weapon:", err);
      }
    }
    if (mine !== e.warPaintToken || !entities.includes(e)) {
      (tex?.userData.dispose as (() => void) | undefined)?.();
      return;
    }
    const old = e.warPaintSkin;
    e.warPaintSkin = key && tex ? { key, tex } : null;
    e.actor.setHeldSkin(tex);
    vmToo(tex);
    if (old) {
      viewer?.mats.forgetSkin(old.tex);
      (old.tex.userData.dispose as (() => void) | undefined)?.();
    }
    if (e === selected) void warPaintUi.refresh();
  }
  const warPaintHooks: Parameters<typeof createWarPaintUi>[1] = {
    current: () => ({ weapon: selected?.held ? warPaintWeaponOf(selected.held) : null, paint: (selected?.held && selected.warPaints?.get(selected.held.id)) || null }),
    kits: async (weapon) => {
      const { paintkitGrades: grades, paintkitCollections: collections } = await loadItemDb();
      const defs = await warPaintDefs();
      return [...defs.kits.values()].filter((k) => k.weapons[weapon] && k.id !== PREVIEW_KIT).map((k) => ({ id: k.id, name: k.name, grade: defs.custom?.has(k.id) ? null : gradeOf(grades, k.id, weapon), collection: defs.custom?.has(k.id) ? null : collectionOf(collections, k.id, weapon), custom: defs.custom?.get(k.id)?.kind })).sort((a, b) => a.name.localeCompare(b.name));
    },
    set: (paint) => {
      const e = selected;
      if (!e) return;
      if (!e?.held) return;
      e.warPaints ??= new Map();
      if (paint) e.warPaints.set(e.held.id, paint);
      else e.warPaints.delete(e.held.id);
      void refreshWarPaint(e);
      compiler.weaponChanged();
    },
  };
  const warPaintUi = createWarPaintUi(document.getElementById("warPaint") ?? document.createElement("div"), warPaintHooks);
  /**
   * The held weapon's options (its war paint, its killstreak, the Festivizer) in a popup of their own, opened by a click on the weapon's
   * card in the Weapons panel (under the card) or on the weapon in the view (in the view's bottom left corner, out of the model's way).
   */
  const weaponPop = document.getElementById("weaponPop");
  const weaponPopTitle = document.getElementById("weaponPopTitle");
  if (weaponPop) document.body.append(weaponPop); // (fixed to the window, out of the dock's scrolling)
  let weaponPopFor: number | null = null;
  const closeWeaponPop = () => {
    if (!weaponPop || weaponPop.hidden) return;
    weaponPop.hidden = true;
    weaponPopFor = null;
    undockWeaponPop();
  };
  /** The weapon's options are in the Properties panel (the weapon picked in the outliner or the view), not a popup. */
  let weaponPopDocked = false;
  function undockWeaponPop() {
    if (!weaponPop || !weaponPopDocked) return;
    weaponPopDocked = false;
    weaponPop.classList.remove("docked");
    document.body.append(weaponPop);
  }
  /**
   * The held weapon whose options (killstreak, Festivizer, backpack, unusual) the panel shows: none while the popup is open for another
   * weapon (a worn one, the Cozy Camper: it must not show the held SMG's Festivizer as its own).
   */
  const optionsHeld = (): ItemInfo | null => { const h = selected?.held ?? null; return h && (weaponPopFor === null || weaponPopFor === h.id) ? h : null; };
  function openWeaponOptions(weapon: ItemInfo, at: { under: DOMRect } | { corner: DOMRect } | { dock: HTMLElement }) {
    if (!weaponPop) return;
    // (in the Properties panel, or a popup again)
    if ("dock" in at) {
      if (weaponPop.parentElement !== at.dock) at.dock.append(weaponPop);
      weaponPop.classList.add("docked");
      weaponPopDocked = true;
    } else undockWeaponPop();
    const paintable = !!warPaintWeaponOf(weapon);
    const taunt = weapon.slot === "taunt";
    if (!paintable && !taunt && !canKillstreak(weapon) && !weapon.festiveModels?.length && !(weapon.statClockScale && statClockModels.get(weapon.id)) && !canWeaponUnusual(weapon) && weapon.styles.length < 2 && !settings().spellPaints) return closeWeaponPop();
    if (weaponPopTitle) weaponPopTitle.textContent = weapon.displayName;
    // a taunt's popup: its unusual effect
    if (tauntUnusualSection) tauntUnusualSection.hidden = !taunt;
    if (taunt) { if (!unusualCatalog.length) void loadUnusualCatalog(); syncUnusuals(); }
    // (the popup is this weapon's: the held weapon's options show in it only when it is the held one)
    weaponPopFor = weapon.id;
    refreshKillstreak();
    refreshFestive();
    refreshPackOnly();
    refreshWeaponUnusual();
    refreshWeaponSpells();
    refreshWeaponStyle(weapon);
    weaponPop.hidden = false;
    if ("dock" in at) { weaponPop.style.left = weaponPop.style.top = ""; void warPaintUi.refresh(); return; }
    const place = () => {
      if (weaponPop.hidden) return;
      const w = weaponPop.offsetWidth, h = weaponPop.offsetHeight;
      let x: number, y: number;
      if ("corner" in at) {
        x = at.corner.left + 12;
        y = at.corner.bottom - h - 12;
      } else {
        x = at.under.left;
        y = at.under.bottom + 6;
        if (y + h > innerHeight - 8) y = at.under.top - h - 6; // (no room under it: above it)
      }
      weaponPop.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
      weaponPop.style.top = `${Math.max(8, Math.min(y, innerHeight - h - 8))}px`;
    };
    place();
    void warPaintUi.refresh().then(place);
  }
  // a click outside it (but not the click that opens it again) or Escape closes it
  window.addEventListener("pointerdown", (ev) => {
    if (!weaponPop || weaponPop.hidden || weaponPopDocked) return;
    const t = ev.target as HTMLElement;
    if (weaponPop.contains(t) || t.closest?.("#weaponEquipped .equip") || t.closest?.("select")) return;
    // (a click in the view may be on the weapon again: the pick decides, a moment later)
    closeWeaponPop();
  }, true);
  window.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !weaponPopDocked) closeWeaponPop(); }, true);

  const clockClips = new Map<string, Promise<ClipData | null>>();
  /**
   * One loop of what a worn item runs on its own clock all the time, an autoplay or real-time sequence (the Pet RoBro's radar, the
   * Grandmaster's turning pieces, the Hat of Undeniable Wealth and Respect's blinking octopus); null when its model has none that moves.
   */
  async function cosmeticClockClip(path: string): Promise<ClipData | null> {
    let clip = clockClips.get(path);
    if (!clip) {
      clip = (async () => {
        const info = parseAnimInfo(await listSequences(path));
        const seq = clockSequence(info.sequences);
        if (!seq) return null;
        const baked = parseClip(await bakeSequence(path, seq.index, info.poseParams.map((p) => p.default), undefined, false, true));
        return clipMoves(baked) ? baked : null;
      })().catch(() => null);
      clockClips.set(path, clip);
    }
    return clip;
  }

  const sequenceClips = new Map<string, Promise<ClipData | null>>();
  /** A model's own sequence by name, baked (null when it has none of that name): the looping parts an NPC carries, like the Tank's treads. */
  /** The dove of the heroic taunt (its model and its fly cycle), to be let go `attackTime` + 3 seconds into the taunt. */
  async function doveSpec(attackTime: number): Promise<{ data: ModelData; skin: number; clip: ClipData; start: number } | null> {
    const path = "models/props_forest/dove.mdl";
    try {
      let data = models.get(path);
      if (!data) {
        data = parsePayload(await loadModel(path));
        models.set(path, data);
      }
      await ensureMaterials(data, 0);
      const clip = await cosmeticSequenceClip(path, "fly_cycle");
      return clip ? { data, skin: 0, clip, start: attackTime + 3 } : null;
    } catch {
      return null;
    }
  }
  // --- the first-person viewmodel (#54): the class's arms and the weapon held, at the eyes of the character followed in first person ---
  const VM_KEY = "tf2workbench.viewmodel";
  const vm = (() => {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(VM_KEY) ?? "{}") as { on?: boolean; fov?: number; arms?: Record<string, string> }; } catch { return {}; } })();
    return { on: saved.on !== false, fov: typeof saved.fov === "number" ? saved.fov : 54, arms: saved.arms ?? {} as Record<string, string>,
      key: "", token: 0, info: null as ViewmodelInfo | null, hands: "", timer: 0, pending: "", extrasKey: "", attached: true,
      /** The weapon the arms hold is drawn mirrored (its item's flip_viewmodel): kept with them, applied whenever they show again. */
      flipped: false,
      /** When the ball is back (performance.now() ms): it has one from then (CTFBat_Wood's TF_AMMO_GRENADES1). */
      ballReadyAt: 0, ballTimer: 0 };
  })();
  let armsModels: string[] = [];
  /** The Arms list's choices that are not a model: any model (typed), a model file of the user's. */
  const ARMS_ANY = "\u0000any", ARMS_FILE = "\u0000file";
  let vmRowSync = () => {};
  /** The hands' animation state (the Animation panel's, in first person). */
  const vmAnim = newAnimState();
  /** Per class: the loadout slot of each animation set of its weapons (the Buff Banner's ITEM1: secondary), from the items. */
  const vmSetSlots = new Map<string, Map<string, string>>();
  async function learnVmSlots(cls: string) {
    if (vmSetSlots.has(cls)) return;
    const db = await loadItemDb();
    const sets = new Map<string, string>();
    for (const w of db.weapons) {
      if (!itemUsableBy(w, cls)) continue;
      const slot = vmSlotTab(slotForClass(w, cls));
      for (const set of animationSets(w, cls)) if (!sets.has(set.toLowerCase())) sets.set(set.toLowerCase(), slot);
    }
    vmSetSlots.set(cls, sets);
  }
  /** The hands' sequences in tabs by loadout slot, as the weapons that play them are (a slot the class has no animation of is not shown). */
  vmAnim.tabs = {
    list: [["primary", "Primary"], ["secondary", "Secondary"], ["melee", "Melee"], ["pda", "PDA"], ["action", "Utility"], ["other", "Other"]],
    of: (q) => {
      const set = vmActivitySet(q.activity ?? "");
      if (!set) return "other";
      const e = vmEntity();
      return vmSetSlots.get(e ? gameClassOf(e.cls) : "")?.get(set) ?? vmSetGuess(set);
    },
  };
  /** The first-person settings over the Animation panel's list: the hands on or off, their field of view, the arms model. */
  const vmRow = document.createElement("div");
  vmRow.className = "vmRow";
  vmRow.hidden = true;
  vmRow.innerHTML = `<label class="inline-check"><input type="checkbox" data-vm="on" /> Hands</label>
<label class="slider vmFov">FOV <output></output><input type="range" data-vm="fov" min="30" max="120" step="1" /></label>
<label class="vmArms">Arms <select data-vm="arms"><option value="">Class default</option></select></label>
<label class="vmArmsAny" hidden>Model <input data-vm="armsAny" list="vmArmsAll" placeholder="Type a model's path…" spellcheck="false" /><datalist id="vmArmsAll"></datalist></label>`;
  els.anim.search.parentElement!.before(vmRow);
  {
    const on = vmRow.querySelector<HTMLInputElement>('[data-vm="on"]')!, fov = vmRow.querySelector<HTMLInputElement>('[data-vm="fov"]')!, arms = vmRow.querySelector<HTMLSelectElement>('[data-vm="arms"]')!;
    const out = vmRow.querySelector<HTMLOutputElement>(".vmFov output")!;
    const sync = () => { on.checked = vm.on; fov.value = String(vm.fov); out.textContent = `${vm.fov}°`; };
    sync();
    on.onchange = () => { vm.on = on.checked; keepVm(); if (viewer) viewer.viewmodelOn = vm.on; void refreshViewmodel(true); };
    fov.oninput = () => { vm.fov = Number(fov.value); out.textContent = `${vm.fov}°`; if (viewer) viewer.viewmodelFov = vm.fov; };
    fov.onchange = keepVm;
    fov.ondblclick = () => { vm.fov = 54; sync(); if (viewer) viewer.viewmodelFov = 54; keepVm(); };
    // the arms: the class's, or any arms model or old viewmodel there is (a custom one too, from a folder added in Props)
    const fill = () => {
      const cls = (() => { const e = vmEntity(); return e ? gameClassOf(e.cls) : ""; })();
      arms.replaceChildren(new Option("Class default", ""));
      const group = (label: string, list: string[]) => {
        if (!list.length) return;
        const g = document.createElement("optgroup");
        g.label = label;
        for (const p of list) g.append(new Option(p.replace(/^models\//, "").replace(/\.mdl$/, ""), p));
        arms.append(g);
      };
      group("Arms", armsModels.filter((p) => /_arms\.mdl$/i.test(p)));
      group("Old viewmodels", armsModels.filter((p) => /\/v_models\//i.test(p)));
      // (a model chosen another way: any model, or a file of the user's)
      const own = vm.arms[cls];
      if (own && !armsModels.includes(own)) group("Chosen", [own]);
      const other = document.createElement("optgroup");
      other.label = "Another model";
      other.append(new Option("Any model…", ARMS_ANY), new Option("Model file…", ARMS_FILE));
      arms.append(other);
      arms.value = own ?? "";
    };
    const anyRow = vmRow.querySelector<HTMLLabelElement>(".vmArmsAny")!, anyInput = anyRow.querySelector<HTMLInputElement>("input")!, anyList = anyRow.querySelector<HTMLDataListElement>("datalist")!;
    /** Every model there is (the game's and every mounted one's), for "Any model…". */
    let allModels: string[] = [];
    const useArms = (path: string) => {
      const e = vmEntity();
      if (!e) return;
      vm.arms[gameClassOf(e.cls)] = path;
      keepVm();
      fill();
      void refreshViewmodel(true);
    };
    arms.onfocus = () => {
      if (armsModels.length) return fill();
      void listModels().then((all) => { armsModels = all.map((m) => m.path).filter((p) => /_arms\.mdl$|\/v_models\//i.test(p)).sort(); fill(); }).catch(() => {});
    };
    anyInput.onchange = () => {
      const want = anyInput.value.trim().replace(/\\/g, "/").toLowerCase();
      const path = allModels.find((p) => p.toLowerCase() === want || p.toLowerCase() === `models/${want}` || p.toLowerCase() === `${want}.mdl` || p.toLowerCase() === `models/${want}.mdl`);
      if (!path) { anyInput.setCustomValidity("No model has that path"); anyInput.reportValidity(); return; }
      anyInput.setCustomValidity("");
      anyRow.hidden = true;
      useArms(path);
    };
    arms.onchange = () => {
      const e = vmEntity();
      if (!e) return;
      const cls = gameClassOf(e.cls);
      // any model there is: typed with its path, suggested from the list of all of them
      if (arms.value === ARMS_ANY) {
        arms.value = vm.arms[cls] ?? "";
        anyRow.hidden = false;
        anyInput.value = "";
        anyInput.focus();
        if (!allModels.length) void listModels().then((all) => { allModels = all.map((m) => m.path).sort(); anyList.replaceChildren(...allModels.map((p) => new Option(p.replace(/^models\//, ""), p.replace(/^models\//, "")))); }).catch(() => {});
        return;
      }
      // a model file of the user's: the folder it is in (the one holding its models folder) is mounted, as Props' Add folder does
      if (arms.value === ARMS_FILE) {
        arms.value = vm.arms[cls] ?? "";
        void (async () => {
          const picked = await open({ multiple: false, directory: false, filters: [{ name: "Model", extensions: ["mdl"] }] });
          if (typeof picked !== "string") return;
          const parts = picked.replace(/\\/g, "/").split("/");
          const at = parts.map((p) => p.toLowerCase()).lastIndexOf("models");
          if (at < 1) { window.alert("The model has to be inside a models folder (as an addon's are: <addon>/models/...), with its .vvd and .vtx files beside it."); return; }
          try {
            await addCustomContent(parts.slice(0, at).join("/"));
            document.dispatchEvent(new CustomEvent("workbench:custom-content-changed", { detail: {} }));
          } catch (error) { window.alert(`Could not use the model: ${error instanceof Error ? error.message : String(error)}`); return; }
          armsModels = [];
          allModels = [];
          useArms(parts.slice(at).join("/").toLowerCase());
        })();
        return;
      }
      if (arms.value) vm.arms[cls] = arms.value; else delete vm.arms[cls];
      keepVm();
      void refreshViewmodel(true);
    };
    vmRowSync = () => { sync(); fill(); };
  }
  function keepVm() { try { localStorage.setItem(VM_KEY, JSON.stringify({ on: vm.on, fov: vm.fov, arms: vm.arms })); } catch { /* not kept */ } }
  /** The character the view follows in first person (the one whose hands show). */
  const vmEntity = () => { const a = viewer?.firstPersonActor; return a ? entities.find((x) => x.actor === a && !isBuildingCls(x.cls)) ?? null : null; };
  /** Puts the followed character's arms and weapon into the viewmodel (again only when something it shows changed). */
  async function refreshViewmodel(force = false) {
    const v = viewer;
    if (!v) return;
    v.viewmodelOn = vm.on;
    v.viewmodelFov = vm.fov;
    const e = vmEntity();
    // (no arms shown: nothing mirrored; the arms are made again when they show, so the weapon's mirroring comes back with them)
    if (!e || !vm.on) { v.clearViewmodelEffects(); vm.extrasKey = ""; vm.key = ""; v.viewmodelFlipped = false; v.viewmodelSwapping = false; return; }
    const cls = gameClassOf(e.cls);
    const held = e.held && itemUsableBy(e.held, cls) && e.held.slot !== "taunt" ? e.held : null;
    // (a zombie's melee out: his own first-person model, v_infected_<class>, as GiveZombieWeapon gives him; any other weapon on the class's arms)
    const own = held && heldUnseen(e, held) && !e.weaponHidden ? robotOf(e.cls)?.viewmodel ?? null : null;
    const key = JSON.stringify([cls, held?.id ?? null, e.team, vm.arms[cls] ?? null, e.equippedArm?.id ?? null, own?.hands ?? null]);
    // (the same arms and weapon: only what goes on the weapon may have changed)
    // (the same arms and weapon: only what goes on the weapon may have changed; mirrored as they were)
    if (key === vm.key && !force) { v.viewmodelFlipped = vm.flipped; await vmExtras(e, held, vm.token); return; }
    vm.key = key;
    const token = ++vm.token;
    const profile = held ? await getWeaponProfile(held.id, cls, e.team).catch(() => null) : null;
    if (token !== vm.token) return;
    const info: ViewmodelInfo | null = own ? { hands: own.hands, attached: false, sequences: own.sequences } : profile?.viewmodel ?? null;
    // (the Gunslinger equipped, out or not: every weapon on its arms, as CTFWeaponBase::GetViewModel picks the hand model by it)
    const armHands = cls === "engineer" && e.equippedArm && info?.attached !== false ? "models/weapons/c_models/c_engineer_gunslinger.mdl" : null;
    const hands = own?.hands ?? vm.arms[cls] ?? armHands ?? info?.hands ?? `models/weapons/c_models/c_${cls === "demoman" ? "demo" : cls}_arms.mdl`;
    try {
      // (his own model is in the map that packs it)
      const packedIn = own ? robotOf(e.cls)?.map : undefined;
      if (packedIn) await mountMap(packedIn);
      let data = models.get(hands);
      if (!data) { data = parsePayload(await loadModel(hands)); models.set(hands, data); }
      await ensureMaterials(data, e.team);
      if (token !== vm.token) return;
      const actor = v.viewmodelActor();
      actor.setSkin(e.team);
      // (the new arms are hidden until they hold the new weapon in its draw; mirrored or not as that weapon is, from the same moment)
      v.viewmodelSwapping = true;
      vm.flipped = !!profile?.flipViewmodel;
      v.viewmodelFlipped = vm.flipped;
      v.setViewmodelModel(data, materials);
      // (the Short Circuit out: the arms' own right hand put away, its own taking its place: CTFMechanicalArm::UpdateBodygroups sets the
      // viewmodel's body group 1 to 1 while it is the active weapon)
      const rightArm = data.bodyParts[1]?.name;
      if (rightArm) actor.setBodygroups({ [rightArm.toLowerCase()]: profile?.weaponClass === "tf_weapon_mechanical_arm" ? 1 : 0 });
      // the weapon on the arms, with what goes with it (see vmExtras)
      vm.extrasKey = "";
      vm.attached = info?.attached ?? true;
      await vmExtras(e, held, token);
      if (token !== vm.token) return;
      vm.info = info;
      vm.hands = hands;
      // the hands' sequences in the Animation panel's state of their own (in tabs by slot); the weapon drawn
      await learnVmSlots(cls).catch(() => undefined);
      await anim.attach(actor, vmAnim, hands);
      if (token !== vm.token) return;
      // the hand's grip as the weapon has it, as on the character: the arms' all-class melee sequences layer r_handposes by r_hand_grip
      // (0 the Saxxy's grip, the all-class weapons'; the others the breads'), so left at its middle the hand held a loaf's grip and
      // the weapon hung off it on every class whose arms have that layer
      const grip: Record<string, number> = { r_arm: 0, r_hand_grip: 0, ...(held?.poseParams ?? {}) };
      vmAnim.info?.poseParams.forEach((p, i) => {
        const val = grip[p.name.toLowerCase()];
        if (val !== undefined) vmAnim.encoded[i] = encodeParam(val, p.start, p.end);
      });
      // (a sequence picked in the panel that brought this weapon goes on playing; else the weapon is drawn)
      const pending = vm.pending;
      vm.pending = "";
      if (!pending || !anim.selectByName(actor, vmAnim, [pending])) await viewmodelPlay("draw");
    } catch (err) {
      console.error("viewmodel", hands, err);
    } finally {
      // (the newest change shows its arms once done; one overtaken leaves that to the newer)
      if (token === vm.token) v.viewmodelSwapping = false;
    }
  }
  /**
   * The weapon on the viewmodel's arms (bonemerged, as on the character), unless the arms are its own model, with everything it has on
   * the character: its extra models (attachments), its Festivizer's lights, its war paint, its killstreak sheen and its unusual effect.
   * Made again only when one of them changed.
   */
  async function vmExtras(e: Entity, held: ItemInfo | null, token: number) {
    const v = viewer;
    if (!v) return;
    const cls = gameClassOf(e.cls);
    const k = held ? e.killstreaks?.get(held.id) : undefined;
    const effect = held ? e.weaponUnusuals?.get(held.id) : undefined;
    const festive = !!held && !!e.festive?.has(held.id);
    const statClock = !!held?.statClockScale && !!e.statClock?.has(held.id);
    // (the ball, while the bat has one: CTFBat_Wood::AddBallChild, bonemerged on the arms, BLU's skin 1)
    const ballInfo = held ? (await getWeaponProfile(held.id, cls, e.team).catch(() => null))?.viewmodel?.ball ?? null : null;
    const ballShown = !!ballInfo && performance.now() >= vm.ballReadyAt;
    const key = JSON.stringify([held?.id ?? null, vm.attached, e.team, festive, statClock, k ?? null, effect ?? null, warPaintKey(e), v.viewmodelShown, ballShown]);
    if (key === vm.extrasKey) return;
    vm.extrasKey = key;
    const load = async (path: string, skin: number) => {
      let d = models.get(path);
      if (!d) { d = parsePayload(await loadModel(path)); models.set(path, d); }
      await ensureMaterials(d, skin < d.skinCount ? skin : 0);
      return d;
    };
    const list: CosmeticSpec[] = [];
    try {
      const weaponPath = held && vm.attached ? held.vmModel ?? itemModelFor(held, cls, 0) : null;
      if (held && weaponPath) {
        const skin = itemSkinFor(held, e.team, 0) ?? e.team;
        // (its bones the arms do not have are posed by its own first sequence, as the game's bone merge poses them from the weapon's
        // sequence: the AWPer Hand's bolt, which its idle puts elsewhere than its bind pose does; as on the character, see cosmeticIdleClip)
        const handsBones = new Set((v.viewmodelActor().particleModel?.bones ?? []).map((b) => b.name.toLowerCase()));
        const weaponData = await load(weaponPath, skin);
        const own = handsBones.size && weaponData.bones.some((b) => !handsBones.has(b.name.toLowerCase())) ? await weaponIdleClip(weaponPath) : null;
        list.push({ data: weaponData, paint: null, skin, clip: own, idle: !!own, itemId: held.id, weapon: true });
        for (const extra of held.vmExtraModels ?? []) list.push({ data: await load(extra, skin), paint: null, skin, clip: null, itemId: held.id });
        if (festive) for (const lights of held.festiveModels ?? []) list.push({ data: await load(lights, skin), paint: null, skin, clip: null, itemId: held.id });
        // its Strange counter, as on the character (the game puts one on the viewmodel's weapon too: CTFWeaponBase::AddStatTrakModel)
        const hands = v.viewmodelActor().boneNames;
        if (statClock && statClockAt(weaponData, hands)) {
          const clockSkin = e.team === 1 ? 1 : 0;
          const module = await load(STAT_CLOCK_MODEL, clockSkin);
          const at = statClockAt(weaponData, hands, module, held.statClockScale);
          if (at) list.push({ data: module, paint: null, skin: clockSkin, clip: null, itemId: held.id, followAttachment: at });
        }
        if (ballInfo && ballShown) { const ballSkin = e.team === 1 ? 1 : 0; list.push({ data: await load(ballInfo.model, ballSkin), paint: null, skin: ballSkin, clip: null, itemId: held.id }); }
      }
    } catch (err) {
      console.error("viewmodel weapon", err);
    }
    if (token !== vm.token) return;
    const actor = v.viewmodelActor();
    actor.setCosmetics(list);
    if (statClock) showStatClockCounts(e);
    actor.setHeldSkin(held && e.warPaintSkin && e.warPaintSkin.key === warPaintKey(e) ? e.warPaintSkin.tex : null);
    const tint = k ? sheenTint(k.sheen, e.team) : null;
    actor.setSheen(tint && k && held ? { tint, index: /australium/i.test(held.name) ? 1 : 0, wait: sheenWait(k), ...(k.speed ? { speed: k.speed } : {}) } : null);
    // its unusual effect, while the hands show (the effects are not tied to the model's being drawn)
    if (effect && held && v.viewmodelShown) await v.setUnusuals(actor, { ...blankUnusuals(), weaponEffect: effect, weaponItem: held.id, weaponSuffix: held.particleSuffix ?? "" }).catch(() => {});
    else v.clearViewmodelEffects();
  }
  /**
   * A sequence of the hands picked in the Animation panel comes with a weapon that plays it, as a character's do: the activity it is of
   * (ACT_<set>_VM_...) says the weapon's animation set; the one held stays if it is of that set, else the class's stock one of it is taken.
   */
  async function vmHoldFor(sequence: string) {
    const e = vmEntity();
    const q = vmAnim.info?.sequences.find((s) => s.name === sequence);
    const set = /^ACT_(.+?)_(?:VM_|RELOAD_)/i.exec(q?.activity ?? "")?.[1]?.toLowerCase();
    if (!e || !set) return;
    const cls = gameClassOf(e.cls);
    if (e.held && itemUsableBy(e.held, cls) && animationSets(e.held, cls).some((x) => x.toLowerCase() === set)) return;
    const db = await loadItemDb();
    const stock = weaponForSequence(db.weapons, `stand_${set}`, cls);
    if (!stock || stock.id === e.held?.id) return;
    vm.pending = sequence; // (the hands keep playing it once the weapon is on them)
    e.held = stock;
    e.autoHeld = true;
    if (e === selected) weapons.load(stock);
    await applyLoadout(e, e.applied);
  }
  /**
   * The viewmodel plays an action of its weapon once (through the Animation panel, which shows the hands' sequences in first person), then
   * idles: a reload's start runs into its loop. A sequence picked in the panel stays (see the panel's onPicked).
   */
  /** The viewmodel sequence's sounds waiting their time (stopped when it plays another). */
  const vmSoundTimers: number[] = [];
  /**
   * The sounds a viewmodel sequence's animation events play as it does (C_BaseAnimating::FireEvent on the viewmodel: AE_CL_PLAYSOUND, a
   * sound script entry; AE_WPN_PLAYWPNSOUND, one of the weapon's script sounds): the reload's clicks and clatter heard in first person.
   */
  async function viewmodelSounds(path: string, seq: number, token: number, live: () => boolean = () => token === vm.token, hands: Actor | null = null): Promise<number> {
    if (!path || seq < 0) return 0;
    const key = `${path}|${seq}`;
    let lookup = eventCache.get(key);
    if (!lookup) eventCache.set(key, (lookup = sequenceEvents(path, seq).catch(() => null)));
    const own = await lookup;
    if (!own || !live()) return 0;
    let count = 0;
    const kinds: Record<string, string> = { SINGLE: "single_shot", DOUBLE: "double_shot", BURST: "burst", RELOAD: "reload", EMPTY: "empty", MELEE_MISS: "melee_miss", MELEE_HIT: "melee_hit", MELEE_HIT_WORLD: "melee_hit_world", SPECIAL1: "special1", SPECIAL2: "special2", SPECIAL3: "special3" };
    for (const ev of own.events) {
      const name = ev.options.trim();
      if (!name) continue;
      // (AE_CL_BODYGROUP_SET_VALUE_CMODEL_WPN: CEconEntity passes it on to the weapon's model on the hands, which sets that body group:
      // the grenade the Demoman pushes into the drum)
      if (ev.name === "AE_CL_BODYGROUP_SET_VALUE_CMODEL_WPN" && hands) {
        const [group, value] = name.split(/\s+/);
        vmSoundTimers.push(window.setTimeout(() => { if (live()) hands.setHeldBodygroup(group, Number(value) || 0); }, Math.max(0, ev.time) * 1000));
        continue;
      }
      const fire = ev.name === "AE_CL_PLAYSOUND" ? () => void playSoundEntry(name)
        : ev.name === "AE_WPN_PLAYWPNSOUND" && kinds[name.toUpperCase()] ? () => void weaponSounds?.play(kinds[name.toUpperCase()])
        : null;
      if (fire) { count++; vmSoundTimers.push(window.setTimeout(() => { if (live()) fire(); }, Math.max(0, ev.time) * 1000)); }
    }
    return count;
  }
  /** A reload whose viewmodel sequence sounds nothing: its world reload instead, so it is never silent. */
  function reloadFallback(action: string, played: number) {
    if (played === 0 && (action === "reload" || action === "reloadStart")) void weaponSounds?.play("reload");
  }
  /** The hands' sequence names to their numbers, by model. */
  const vmSequenceIndex = new Map<string, Promise<Map<string, number>>>();
  let thirdPersonVm = 0;
  /**
   * In third person the player's viewmodel goes on animating unseen, and its sound events still play (C_BaseViewModel fires them
   * whether it is drawn or not): the reload heard from behind as from the eyes. `held`: the weapon's viewmodel and the class's arms.
   */
  async function thirdPersonViewmodelSounds(cls: string, info: ViewmodelInfo | undefined, action: string) {
    const name = info?.sequences[action as keyof ViewmodelInfo["sequences"]];
    if (!info || !name) return;
    const hands = vm.arms[cls] ?? info.hands ?? `models/weapons/c_models/c_${cls === "demoman" ? "demo" : cls}_arms.mdl`;
    let lookup = vmSequenceIndex.get(hands);
    if (!lookup) vmSequenceIndex.set(hands, (lookup = listSequences(hands).then((l) => new Map(parseAnimInfo(l).sequences.map((q) => [q.name.toLowerCase(), q.index] as [string, number]))).catch(() => new Map<string, number>())));
    const index = (await lookup).get(name.toLowerCase());
    if (index === undefined) { reloadFallback(action, 0); return; }
    for (const t of vmSoundTimers.splice(0)) clearTimeout(t);
    const token = ++thirdPersonVm;
    reloadFallback(action, await viewmodelSounds(hands, index, token, () => token === thirdPersonVm));
  }

  /** Whether the held bat has its ball (the Sandman, the Wrap Assassin): not between a throw and the next one coming. */
  const hasBall = () => !!vm.info?.ball && performance.now() >= vm.ballReadyAt;
  async function viewmodelPlay(action: keyof ViewmodelInfo["sequences"] | "inspect" | "inspectHold" | "throw" | "grab" | "spinLoop" | "fireLoop" | "fireHold") {
    const v = viewer;
    if (!v || !vm.hands || !vmAnim.info) return;
    // (with the ball in hand, the arms' sequences that hold it: CTFBat_Wood::SendWeaponAnim's ACT_VM_*_SPECIAL)
    const seqs: Partial<Record<string, string>> = { ...(vm.info?.sequences ?? {}), ...(hasBall() || action === "throw" ? vm.info?.ball?.sequences ?? {} : {}) };
    const a = v.viewmodelActor();
    const token = vm.token;
    const seqOf = (name?: string) => (name ? vmAnim.info?.sequences.find((q) => q.name.toLowerCase() === name.toLowerCase()) : undefined);
    const play = (name: string | undefined, loop: boolean) => {
      const q = seqOf(name);
      if (!q) return null;
      // (the new sequence starts from its first frame when its clip is in: the clip playing until then is not sent back to its own
      // first frame meanwhile, which showed a frame of the idle between two shots)
      anim.select(a, vmAnim, q.index);
      a.playback.loopAll = loop;
      a.playback.playing = true;
      return q;
    };
    clearTimeout(vm.timer);
    for (const t of vmSoundTimers.splice(0)) clearTimeout(t);
    // (CTFWeaponBase::AbortReload: anything but the reload's own sequences puts its reload body group away, the grenade not yet in)
    if (action !== "reload" && action !== "reloadStart" && action !== "reloadEnd") a.setHeldBodygroup("reload", 0);
    // the minigun's spin (CTFMinigun): spinning and firing loop until the next is played; the wind-up holds its last frame until then
    if (action === "spinLoop" || action === "fireLoop") {
      const name = action === "fireLoop" ? seqs.fire : seqs.fire2;
      if (play(name, true)) void viewmodelSounds(vmAnim.modelPath, seqOf(name)!.index, token, undefined, a);
      return;
    }
    // (the flamethrower's fire, ft_fire, sent once as the fire starts and not looped: held on its last frame while the fire is held, as
    // the weapon calls no WeaponIdle until it is let go)
    if (action === "fireHold") {
      const q = play(seqs.fire, false);
      if (q) { a.playback.loopAll = false; void viewmodelSounds(vmAnim.modelPath, q.index, token, undefined, a); }
      return;
    }
    if (action === "spinUp") {
      const q = play(seqs.spinUp, false);
      if (q) { a.playback.loopAll = false; void viewmodelSounds(vmAnim.modelPath, q.index, token, undefined, a); }
      return;
    }
    // (inspectHold: brought up to look at, and held there, its inspect idle looping, until something else is played)
    const inspecting = action === "inspect" || action === "inspectHold";
    const q = action === "idle" ? null : play(inspecting ? seqs.inspectStart : seqs[action as keyof ViewmodelInfo["sequences"]], false);
    // (after a throw the ball is gone: the bat's own idle)
    if (action === "throw") Object.assign(seqs, vm.info?.sequences ?? {});
    if (!q) { play(seqs.idle, true); return; }
    void viewmodelSounds(vmAnim.modelPath, q.index, token, undefined, a).then((n) => reloadFallback(action, n));
    // (a shell-by-shell reload, a scattergun's: each shell's reload holds its last frame until the next shell's or the reload's end comes,
    // as the weapon sends ACT_VM_RELOAD per shell and ACT_RELOAD_FINISH at the end; going back to the idle between two shells flickered)
    if (action === "reload" && seqs.reloadStart && seqs.reloadEnd) return;
    // (the Grappling Hook's starts run into their loops: ACT_GRAPPLE_FIRE_START into FIRE_IDLE, PULL_START into PULL_IDLE, held until the
    // weapon sends another, as its SendWeaponAnim does once the start's timer is up)
    // (the Huntsman's pull runs into its drawn loop, ACT_ITEM2_VM_IDLE_2, and its strain into its own, ACT_ITEM2_VM_IDLE_3: WeaponIdle
    // sends ACT_VM_IDLE as each ends, which CTFCompoundBow::SendWeaponAnim makes these while it is drawn)
    const grappleLoop = action === "fire" && seqs.fireIdle ? seqs.fireIdle : action === "pullStart" && seqs.pullIdle ? seqs.pullIdle
      : action === "charge" && seqs.chargeIdle ? seqs.chargeIdle : action === "chargeStrain" && seqs.chargeStrainIdle ? seqs.chargeStrainIdle : undefined;
    const next = grappleLoop ?? (inspecting ? seqs.inspectIdle : action === "reloadStart" ? seqs.reload : seqs.idle);
    vm.timer = window.setTimeout(() => {
      if (token !== vm.token) return;
      if (action === "inspectHold" && next) { play(next, true); return; }
      if (action === "inspect" && next) { play(next, true); vm.timer = window.setTimeout(() => void viewmodelPlay("inspectEnd"), 2500); }
      else play(next ?? seqs.idle, next === seqs.idle || next === grappleLoop);
    }, (Math.max(1, q.frames - 1) / Math.max(1, q.fps)) * 1000);
  }


  async function cosmeticSequenceClip(path: string, name: string): Promise<ClipData | null> {
    const key = `${path}|${name}`;
    let clip = sequenceClips.get(key);
    if (!clip) {
      clip = (async () => {
        const info = parseAnimInfo(await listSequences(path));
        const seq = info.sequences.find((s) => s.name.toLowerCase() === name && s.frames > 1);
        return seq ? await bakeClip(path, seq.index, info.poseParams.map((p) => p.default)) : null;
      })().catch(() => null);
      sequenceClips.set(key, clip);
    }
    return clip;
  }

  const activityClips = new Map<string, Promise<ClipData | null>>();
  /** A worn item's sequence of an activity (`playback_activity`), baked; null when its model has none. */
  async function cosmeticActivityClip(path: string, activity: string, still = false): Promise<ClipData | null> {
    const key = `${path}|${activity}|${still}`;
    let clip = activityClips.get(key);
    if (!clip) {
      clip = (async () => {
        const info = parseAnimInfo(await listSequences(path));
        const seq = activitySequence(info.sequences, activity);
        return seq && (still || seq.frames > 1) ? await bakeClip(path, seq.index, info.poseParams.map((p) => p.default)) : null;
      })().catch(() => null);
      activityClips.set(key, clip);
    }
    return clip;
  }

  /**
   * The view's eye under water or out of it (CUnderWaterView, the engine's dsp_water, C_BasePlayer::SetPlayerUnderwater's
   * "Player.AmbientUnderWater"): the water's overlay over the picture, everything heard muffled, the ambience looping while under.
   */
  let underwaterAmbience: Promise<{ stop(): void } | null> | null = null;
  function eyeUnderwater(under: { overlay: string | null } | null) {
    if (viewer) viewer.underwaterOverlay = under?.overlay ?? null;
    if (!!under === !!underwaterAmbience) return;
    setUnderwaterSound(!!under);
    if (under) underwaterAmbience = startSoundEntry("Player.AmbientUnderWater", 1, true);
    else { const playing = underwaterAmbience; underwaterAmbience = null; void playing?.then((s) => s?.stop()); }
  }

  /** A flag's `idle` sequence, which it plays while carried (CCaptureFlag: "idle" held, "spin" on the ground); null when it has none. */
  async function flagIdleClip(path: string): Promise<ClipData | null> {
    try {
      const info = parseAnimInfo(await listSequences(path));
      const seq = info.sequences.find((s) => s.name.toLowerCase() === "idle") ?? info.sequences[0];
      return seq ? await bakeClip(path, seq.index, info.poseParams.map((p) => p.default)) : null;
    } catch { return null; }
  }

  /** The first frame of a worn item's own first sequence, for the item's bones that the class does not have (null when it has none). */
  const idleClips = new Map<string, Promise<ClipData | null>>();
  /** A model's first sequence at its start (cached): what poses the bones of a weapon on the viewmodel's arms that the arms do not have. */
  async function weaponIdleClip(path: string): Promise<ClipData | null> {
    const key = `vm|${path}`;
    let clip = idleClips.get(key);
    if (!clip) {
      clip = (async () => {
        const info = parseAnimInfo(await listSequences(path));
        if (!info.sequences.length) return null;
        return await bakeClip(path, info.sequences[0].index, info.poseParams.map((p) => p.default));
      })().catch(() => null);
      idleClips.set(key, clip);
    }
    return clip;
  }
  async function cosmeticIdleClip(path: string, cls: string): Promise<ClipData | null> {
    const classBones = new Set((models.get(classPath(cls))?.bones ?? []).map((b) => b.name.toLowerCase()));
    if (classBones.size === 0) return null;
    const key = `${cls}|${path}`;
    let clip = idleClips.get(key);
    if (!clip) {
      clip = (async () => {
        let data = models.get(path);
        if (!data) {
          data = parsePayload(await loadModel(path));
          models.set(path, data);
        }
        if (!data.bones.some((b) => !classBones.has(b.name.toLowerCase()))) return null;
        const info = parseAnimInfo(await listSequences(path));
        if (!info.sequences.length) return null;
        return await bakeClip(path, info.sequences[0].index, info.poseParams.map((p) => p.default));
      })().catch(() => null);
      idleClips.set(key, clip);
    }
    return clip;
  }

  /**
   * Poses a character for the held weapon. The hand grip and arm pose parameters start at 0 as they do on a game entity
   * (not at the engine default, the middle of their range, which leaves the hand half open) unless the weapon sets its
   * own (`player_poseparam`). The idle sequence (stand_primary / stand_secondary / stand_melee ...) is switched to as
   * well when that setting is on.
   */
  /** What a character is playing: the sequence, where in it, whether it runs, and the pose parameters. */
  function animationOf(e: Entity): SavedAnimation {
    const pb = e.actor.playback;
    return { modelPath: e.anim.modelPath, seqName: e.anim.seqName, encoded: [...e.anim.encoded], time: pb.time, playing: pb.playing };
  }
  /** Puts a kept animation back on a character (by the sequence's name, the model may have been attached again since). */
  async function restoreAnimation(e: Entity, saved: SavedAnimation) {
    if (!entities.includes(e) || e.actor.isPosing || e.actor.holdsPose || e.anim.modelPath !== saved.modelPath) return;
    if (saved.encoded.length === e.anim.encoded.length) e.anim.encoded.splice(0, saved.encoded.length, ...saved.encoded);
    if (!saved.seqName || !anim.selectByName(e.actor, e.anim, [saved.seqName])) return;
    await e.anim.pending;
    if (e.anim.seqName !== saved.seqName) return;
    e.actor.playback.time = saved.time;
    e.actor.playback.playing = saved.playing;
    e.actor.changed = true;
    if (e === selected) anim.show(e.anim, e.actor);
  }

  function playWeaponAnimation(e: Entity, weapon: ItemInfo | null) {
    const cls = gameClassOf(e.cls);
    if (!weapon || !itemUsableBy(weapon, cls)) return;
    if (e.autoHeld && weapon === e.held) return; // (held for the sequence picked, which keeps playing)
    if ((weapon.workshop && weapon.slot === "taunt") || e.anim.targetPath) return;
    // A taunt plays its own animation (always, it is the point of picking one) instead of a weapon idle.
    const taunt = weapon.slot === "taunt" ? tauntSequence(weapon.tauntScenes[cls] ?? "", cls, anim.sequenceNames(e.anim), itemModelFor(weapon, cls) ?? undefined) : null;
    const names = taunt ? [taunt] : settings().autoWeaponAnimation ? weaponIdleSequences(weapon, cls) : null;
    anim.applyHeld(e.actor, e.anim, names, { r_arm: 0, r_hand_grip: 0, ...weapon.poseParams });
  }
  /** What picking a weapon in the Weapons panel does (the held one changed by hand): also what the compiler's "Preview on" does. */
  let weaponPicked: (weapon: ItemInfo | null, picked: boolean) => Promise<void> | void = () => {};
  const weapons = createWeaponsUi(els.weapons, {
    gameClass: () => gameClassOf(selected?.cls ?? ""),
    inspect: (weapon) => void inspectItem(weapon, true),
    unusualOf: () => (selected ? unusualName("taunt", selected) : null),
    options: (weapon, card) => {
      if (weaponPopFor === weapon.id && !weaponPop?.hidden) closeWeaponPop();
      else openWeaponOptions(weapon, { under: card });
    },
    otherHand: (weapon) => {
      // a pose with a weapon in each hand (the Medic's Bonesaw and Medi Gun): one of the other hand's slot goes there, the held one stays
      const e = selected;
      if (!e?.leftHeld) return false;
      const cls = gameClassOf(e.cls);
      const slot = slotForClass(weapon, cls);
      if (slot !== slotForClass(e.leftHeld, cls) || (e.held && slotForClass(e.held, cls) === slot)) return false;
      e.leftHeld = weapon;
      void applyLoadout(e, e.applied);
      return true;
    },
    otherHeld: () => selected?.leftHeld ?? null,
    otherHandAway: () => {
      const e = selected;
      if (!e) return;
      e.leftHeld = null;
      void applyLoadout(e, e.applied);
    },
    wornChanged: () => {
      const e = selected;
      if (!e) return;
      e.autoWorn = undefined; // (worn weapons changed by hand stay as they are)
      e.wornWeapons = weapons.getWorn();
      void applyLoadout(e, e.applied);
      // (a worn action item, a canteen or the Duck Badge, is the one action item: a hook held or a canteen worn as a cosmetic comes off)
      const action = e.wornWeapons.find((w) => w.slot === "action");
      if (action) oneActionItem(e, action);
    },
    changed: (weaponPicked = (weapon, picked) => {
      const e = selected;
      if (!picked || !e) return; // class switches reapply the loadout through the cosmetics browser
      // (the hook is the one action item: a canteen or a badge on comes off, once the pick is done)
      if (weapon && weapon.slot === "action" && !weapon.worn) setTimeout(() => { if (entities.includes(e)) oneActionItem(e, weapon); }, 0);
      e.autoHeld = false; // a weapon picked (or put away) by hand: the stock stand-in of a sequence is over
      const wasTaunt = e.held?.slot === "taunt";
      // a taunt is picked: what the character was playing is kept, to go back to when the taunt is put away
      if (weapon?.slot === "taunt" && !wasTaunt && !e.actor.isPosing && !e.actor.holdsPose) e.beforeTaunt = animationOf(e);
      // (and the weapon it held: a taunt that takes out a weapon of that slot takes out this one, see tauntWeaponFor)
      if (weapon?.slot === "taunt" && !wasTaunt) e.weaponBeforeTaunt = e.held;
      e.held = weapons.getHeld();
      rememberSlotWeapon(e, e.held);
      // (a partner taunt put away: its partner stops too; a partner that picks something else is on his own again)
      if (e.tauntPartner && e.tauntPartner.held?.id !== e.held?.id) endPartnerTaunt(e);
      if (e.partnerOf) { if (e.partnerOf.tauntPartner === e) e.partnerOf.tauntPartner = undefined; e.partnerOf = undefined; }
      // (the Gunslinger is his arm in the loadout, as in the game: equipped, it stays while the pistol or another weapon is out; another
      // melee picked takes it off)
      if (weapon && isArmWeapon(weapon)) e.equippedArm = weapon;
      else if (weapon && e.equippedArm && slotForClass(weapon, gameClassOf(e.cls)) === "melee") e.equippedArm = null;
      if (e.held?.id !== weaponPopFor) closeWeaponPop();
      const loaded = applyLoadout(e, e.applied);
      void warPaintUi.refresh();
      compiler.weaponChanged();
      // in pose mode (or on a held pose) the weapon changes in the hands without touching the pose: no idle sequence is switched to; nor
      // in a promo shot being edited, whose pose (a selection screen's, a competitive one) is part of the shot (a taunt still plays)
      // nor on one of the program's own poses (the TF2 website pose, a main menu pose: special poses, numbered below the bind pose's -1),
      // or an unofficial one (AndyO's: a pose set's frame is a pose for a weapon), which keeps holding whatever weapon is given to it
      const specialPose = (e.anim.seq < -1 || !!e.anim.info?.sequences.find((s) => s.index === e.anim.seq)?.unofficial) && weapon?.slot !== "taunt";
      const keepsPose = e.actor.isPosing || e.actor.holdsPose || specialPose || (!!promoEditing?.ents.includes(e) && weapon?.slot !== "taunt");
      if (!keepsPose) playWeaponAnimation(e, weapon);
      if (weapon?.slot !== "taunt") {
        const before = e.beforeTaunt;
        e.beforeTaunt = undefined;
        // the taunt was put away (not swapped for a weapon, which plays its own idle): the animation from before it comes back
        if (wasTaunt && !weapon && before) void loaded.then(() => restoreAnimation(e, before));
      }
      // (a partner taunt: the character next to him joins in)
      if (weapon?.slot === "taunt") void loaded.then(() => startPartnerTaunt(e));
      return loaded;
    }),
  });
  /** The characters a cosmetic pick goes to: the selected ones (never a building: it wears nothing). */
  const cosmeticTargets = () => {
    const chosen = propsKind === "character" ? entities.filter((e) => multi.has(e.id)) : selected ? [selected] : [];
    return chosen.filter((e) => !isBuildingCls(e.cls));
  };
  const itemsUi = createItemsUi(els.items, {
    gameClass: () => gameClassOf(selected?.cls ?? ""),
    // a cosmetic's popup: the unusual effect over it
    unusualOf: (item) => (selected && selected.unusuals.hatItem === item ? unusualName("hat", selected) : null),
    itemSection: (item) => {
      const worn = selected?.applied.find((x) => x.item.id === item)?.item;
      if (!selected || !worn) return null;
      // (the item whose card is open is the Attributes panel's too)
      if (attrItem !== item) { attrItem = item; qcFinder.focusItem(item); syncPanePickers(); }
      const parts: HTMLElement[] = [];
      if (isWarPaintCosmetic(worn)) parts.push(cosmeticWarPaintSection(selected, worn));
      if (worn.id === SPIRIT_OF_GIVING) parts.push(giftsGivenSection(selected));
      if (hatUnusualSection && isHat(worn)) {
        unusualHatFor = item;
        hatUnusualSection.hidden = false;
        if (!unusualCatalog.length) void loadUnusualCatalog();
        syncUnusuals();
        parts.push(hatUnusualSection);
      }
      if (!parts.length) return null;
      if (parts.length === 1) return parts[0];
      const box = document.createElement("div");
      box.append(...parts);
      return box;
    },
    itemSpells: (item) => (selected && selected.applied.some((x) => x.item.id === item) ? cosmeticSpellSection(selected, item) : null),
    classes: () => {
      const classes = [...new Set(cosmeticTargets().map((e) => gameClassOf(e.cls)))];
      return classes.length ? classes : [gameClassOf(selected?.cls ?? "")];
    },
    restyled: (changes) => {
      for (const e of cosmeticTargets()) {
        if (e === selected) continue;
        let touched = false;
        const loadout = e.items.loadout.map((w) => {
          const change = changes.find((c) => c.item === w.item.id);
          if (!change) return w;
          touched = true;
          const next: Equipped = { ...w, ...("paint" in change ? { paint: change.paint ?? null } : {}), ...(change.style !== undefined ? { style: change.style } : {}), ...(change.hidden !== undefined ? { hidden: change.hidden } : {}) };
          if (change.skin === null) delete next.skin; else if (change.skin !== undefined) next.skin = change.skin;
          if (change.pose === null) delete next.pose; else if (change.pose !== undefined) next.pose = change.pose;
          return next;
        });
        if (!touched) continue;
        e.items = { ...e.items, loadout };
        const cls = gameClassOf(e.cls);
        void applyLoadout(e, loadout.filter((w) => itemUsableBy(w.item, cls)));
      }
    },
    locked: () => (promoEditing && selected && promoEditing.ents.includes(selected) ? promoEditing.locked : []),
    refused: (item, because) => {
      const note = promoEditing?.bar.querySelector(".promoEditNote");
      if (!note) return;
      note.textContent = because
        ? `${item.displayName} was not put on: it would take off ${because.displayName}, the item being promoted (they share an equip region).`
        : `${item.displayName} stays on: it is the item being promoted.`;
      note.classList.add("warn");
    },
    cleared: () => {
      for (const e of cosmeticTargets()) {
        if (e === selected) continue;
        e.items = { loadout: [], activeId: null };
        void applyLoadout(e, []);
      }
    },
    toggled: (item, equip) => {
      for (const e of cosmeticTargets()) {
        if (e === selected) continue;
        const cls = gameClassOf(e.cls);
        e.items = itemsUi.toggleFor(e.items, item, equip, cls);
        void applyLoadout(e, e.items.loadout.filter((x) => itemUsableBy(x.item, cls)));
        if (equip && isCanteen(e, item)) oneActionItem(e, item);
      }
      // (a canteen put on is the action item: the one before comes off; after the panel has finished putting it on)
      const e = selected;
      if (equip && e && isCanteen(e, item)) setTimeout(() => { if (entities.includes(e)) oneActionItem(e, item); }, 0);
    },
    apply: (loadout) => (selected ? applyLoadout(selected, loadout) : Promise.resolve()),
    inspect: (item) => void inspectItem(item, false),
    detach: (item) => { if (selected) void detachItem(selected, item); },
    sendToBoard: (item) => ({ label: "Send to promo board", icon: "send", children: boardChoices((target) => void sendItemToBoard(item, target)) }),
    workshopStyles: (item, x, y) => openItemStyles(itemStylesHost, item.name, { x, y }),
    allowOverlap: () => settings().allowOverlappingCosmetics,
    temporary: () => (compilerPreview && selected && selected === compilerTarget && compilerPreview.cls === selected.cls ? { name: compilerPreview.name, paintable: compilerPreview.paintable, paint: compilerPaint } : null),
    paintTemporary: (paint) => {
      compilerPaint = paint;
    },
    removeTemporary: () => showCompilerItem(null),
  });
  refreshUnusualCards = () => { itemsUi.refreshEquipped(); weapons.refreshEquipped(); };
  // (Voices From Below on what a character wears: what he says at 0.8 its pitch; his scenes', voice lines' and taunts' voices)
  setVoicePitchOf((owner) => {
    const m = /^(?:face|voice|tauntfx)(\d+)$/.exec(owner);
    const e = m ? entities.find((x) => x.id === Number(m[1])) : undefined;
    if (!e) return 1;
    const worn = [...e.applied.filter((x) => !x.hidden).map((x) => x.item.id), ...e.wornWeapons.map((w) => w.id), ...(e.held ? [e.held.id] : [])];
    // (C_TFPlayer: Voices From Below's 0.8, else the voice pitch scale: a Zombie Infection zombie's 0.7, ZOMBIE_PLAYER_ATTRIBS)
    // (a Hale's 0: his class voice is not heard, VSH's "voice pitch scale" 0)
    if (robotOf(e.cls)?.hale) return 0;
    if (wornSpells(e.spells, worn).voice) return 0.8;
    return robotOf(e.cls)?.zombie ? 0.7 : 1;
  });

  const buttons = new Map<string, HTMLButtonElement>();
  for (const [label, mdl] of CLASSES) {
    const b = document.createElement("button");
    b.className = "classBtn";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.onclick = () => pick(mdl);
    els.classes.appendChild(b);
    buttons.set(mdl, b);
  }

  // HWM model: the merc's high-detail head (models/player/hwm, made for SFM), for the selected merc
  const hwmToggle = document.createElement("button");
  hwmToggle.id = "hwmModel";
  hwmToggle.className = "hwmToggle";
  hwmToggle.textContent = "HWM model";
  hwmToggle.title = "Draw this merc with its HWM model (models/player/hwm): the high-detail head with more face flexes, made for SFM";
  hwmToggle.setAttribute("aria-pressed", "false");
  els.classes.after(hwmToggle);
  hwmToggle.onclick = () => {
    const e = selected;
    if (!e || !CLASSES.some(([, m]) => m === e.cls)) return;
    stopPlay();
    // the same character in other clothes: what it plays stays as it is (the sequence, the moment, playing or paused, a pose being edited)
    const pb = e.actor.playback;
    // (taken once, moved on by the time the new model took to load: the animation goes on without a step back)
    const clock = { time: pb.time, speed: pb.speed, loopAll: pb.loopAll, playing: pb.playing }, at = performance.now();
    let resumed = false;
    const resume = () => {
      if (resumed) return null;
      resumed = true;
      return { ...clock, time: clock.time + (clock.playing ? ((performance.now() - at) / 1000) * clock.speed : 0) };
    };
    const custom = e.actor.snapshotCustomPose();
    const pose = custom ? { bones: e.actor.boneNames, pos: custom.pos, quat: custom.quat, ...(custom.scale ? { scale: custom.scale } : {}), editing: e.actor.isPosing } : undefined;
    e.hwm = !e.hwm;
    e.poseHwm = false;
    markSelected();
    void show(e, e.cls, { seq: e.anim.seq, seqName: e.anim.seqName, encoded: e.anim.encoded.slice(), playback: resume, pose });
  };

  // A body of its own for a merc (any model: a workshop character), shown with an × to go back to the class's; and, on a prop, the class
  // whose cosmetics it is to wear (it becomes a merc of that class with the prop's model as its body)
  const bodyRow = document.createElement("div");
  bodyRow.className = "customBody";
  const bodyName = document.createElement("span");
  const bodyClear = document.createElement("button");
  bodyClear.textContent = "×";
  bodyClear.title = "Draw this merc with its class's own model again";
  bodyRow.append("Custom body: ", bodyName, bodyClear);
  hwmToggle.after(bodyRow);
  bodyClear.onclick = () => {
    const e = selected;
    if (!e?.body) return;
    stopPlay();
    e.body = undefined;
    markSelected();
    void show(e, e.cls, { seq: e.anim.seq, seqName: e.anim.seqName, encoded: e.anim.encoded.slice(), playback: () => e.actor.playback });
  };
  const wearRow = document.createElement("label");
  wearRow.className = "customBody wearAs";
  wearRow.title = "Wear the cosmetics and weapons of a class on this model: it becomes a merc of that class with this model as its body. The items follow its bones by name, so a model made on the class's skeleton (a workshop character) wears them as the class does";
  const wearSelect = document.createElement("select");
  wearRow.append("Wear cosmetics as ", wearSelect);
  document.getElementById("propSkins")?.after(wearRow);
  wearSelect.onchange = () => {
    const e = selected;
    const cls = wearSelect.value;
    wearSelect.value = "";
    if (!e || !cls || !isBuildingCls(e.cls)) return;
    wearCosmeticsAs(e, cls);
  };
  /** Makes a prop a merc of a class, with the prop's model as its body: it wears that class's cosmetics and weapons. */
  function wearCosmeticsAs(e: Entity, cls: string) {
    stopPlay();
    e.body = classPath(e.cls);
    e.hwm = false;
    // (a merc now: no longer attached as a prop)
    if (e.attachedTo !== undefined) attachProp(e, null);
    e.cls = cls;
    markSelected();
    renderEntities();
    renderBuildingPanel();
    applyProps();
    void show(e, cls);
  }

  function markSelected() {
    for (const [mdl, b] of buttons) b.classList.toggle("on", mdl === selected?.cls);
    const merc = !!selected && CLASSES.some(([, m]) => m === selected!.cls);
    bodyRow.hidden = !merc || !selected?.body;
    if (merc && selected?.body) {
      bodyName.textContent = selected.body.replace(/^models\//, "").replace(/\.mdl$/, "");
      bodyName.title = selected.body;
    }
    // a prop (or an NPC; not a building) can wear a class's cosmetics; the class its name says (buffpyro: the Pyro) comes first
    const prop = !!selected && isBuildingCls(selected.cls) && !buildingOf(selected.cls);
    wearRow.hidden = !prop;
    if (prop) {
      const name = selected!.cls.toLowerCase();
      const guess = CLASSES.find(([, m, game]) => name.includes(m) || name.includes(game))?.[1];
      wearSelect.replaceChildren(new Option("— a class —", ""), ...CLASSES.map(([label, m]) => new Option(m === guess ? `${label} (its name)` : label, m)));
      wearSelect.value = "";
    }
    hwmToggle.hidden = !merc || !!selected?.body;
    hwmToggle.classList.toggle("on", merc && !!selected!.hwm);
    hwmToggle.setAttribute("aria-pressed", String(merc && !!selected!.hwm));
    syncPropExtras();
  }

  // --- a prop's paint, and attaching it to a character ---------------------------------------------------------------------

  /** Whether a prop is a model of its own (not a building or a character), which can be painted and attached. */
  const isPropEntity = (e: Entity | null): boolean => !!e && isBuildingCls(e.cls) && !buildingOf(e.cls);
  /** The material paths a model draws with, in every skin. */
  const modelMaterials = (data: ModelData) => data.bodyParts.flatMap((bp) => bp.models.flatMap((m) => m.meshes.flatMap((x) => x.materials.length ? x.materials : [x.material])));
  /** Whether a model has a material a paint colours (an ItemTintColor or PlayerColor proxy, as TF2's cosmetics and Garry's Mod's tintable models have). */
  function tintable(data: ModelData | undefined): boolean {
    if (!data) return false;
    return modelMaterials(data).some((path) => (materials.get(path)?.proxies ?? []).some((x) => x.name === "itemtintcolor" || x.name === "playercolor"));
  }
  const tintRgb = (e: Entity) => (e.tint === undefined ? null : unpackRgb(e.tint));
  /**
   * The colour a tintable model has unpainted (0xRRGGBB): its material's $colortint_base, as "{r g b}" (0-255) or "[r g b]" (0-1); Garry's
   * Mod's default player colour for a PlayerColor material. Null when it names none.
   */
  function defaultTint(data: ModelData | undefined): number | null {
    if (!data) return null;
    for (const path of modelMaterials(data)) {
      const m = materials.get(path);
      if (!m) continue;
      const raw = m.params["$colortint_base"];
      if (raw) {
        const nums = raw.replace(/[[\]{}]/g, " ").trim().split(/\s+/).map(Number).filter((n) => Number.isFinite(n));
        if (nums.length >= 3) {
          const unit = raw.trim().startsWith("[");
          const c = nums.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(unit ? n * 255 : n))));
          return (c[0] << 16) | (c[1] << 8) | c[2];
        }
      }
      if ((m.proxies ?? []).some((x) => x.name === "playercolor")) return (Math.round(0.24 * 255) << 16) | (Math.round(0.34 * 255) << 8) | Math.round(0.41 * 255);
    }
    return null;
  }
  /** The bones two models share by name (a port of a TF2 cosmetic has the class's). */
  function sharedBones(a: ModelData | undefined, b: ModelData | undefined): number {
    if (!a || !b) return 0;
    const names = new Set(b.bones.map((x) => x.name.toLowerCase()));
    return a.bones.filter((x) => names.has(x.name.toLowerCase()) && x.name.toLowerCase() !== "static_prop").length;
  }
  const hostOf = (e: Entity) => (e.attachedTo === undefined ? undefined : entities.find((x) => x.id === e.attachedTo));
  /** The model a character or prop is drawn with (its skeleton). */
  const modelOfEntity = (h: Entity) => models.get(isPropEntity(h) ? classPath(h.cls) : modelPath(h));
  /**
   * What a prop can be attached to: anything else with an armature (a character, another game's player model, a prop with bones). One it
   * shares bones with (a character) takes it bonemerged, as a worn item; any other holds it on one of its bones.
   */
  function attachHosts(prop: Entity): { host: Entity; merge: boolean; shared: number }[] {
    const data = models.get(classPath(prop.cls));
    return entities
      .filter((h) => h !== prop && h.attachedTo === undefined && (modelOfEntity(h)?.bones.length ?? 0) > 1)
      .map((h) => { const shared = isPropEntity(h) ? 0 : sharedBones(data, modelOfEntity(h)); return { host: h, merge: shared > 0, shared }; });
  }
  /** What a prop can be put on before it exists (the props panel's right-click): anything in the scene with an armature that is not itself
   * attached: characters, buildings, and imported models with bones (another game's player model, an NPC...). */
  function attachableHosts(): Entity[] {
    return entities.filter((h) => h.attachedTo === undefined && ((!isPropEntity(h) && !isBuildingCls(h.cls)) || (modelOfEntity(h)?.bones.length ?? 0) > 1));
  }
  /** The bone a prop goes on by default: the head (Source's bip_head, ValveBiped.Bip01_Head1...), or the first. */
  function defaultAttachBone(h: Entity): string {
    const bones = modelOfEntity(h)?.bones ?? [];
    return (bones.find((b) => /^(bip_head|valvebiped\.bip01_head1)$/i.test(b.name)) ?? bones.find((b) => /head/i.test(b.name)) ?? bones[0])?.name ?? "";
  }

  const paintRow = document.createElement("div");
  paintRow.className = "propExtra";
  paintRow.title = "Paint this prop: its materials are tintable, as a TF2 cosmetic's are (ItemTintColor, or Garry's Mod's player colour)";
  const paintSelect = document.createElement("select");
  const paintColor = document.createElement("input");
  paintColor.type = "color";
  paintColor.title = "A colour of your own";
  const paintReset = document.createElement("button");
  paintReset.textContent = "Reset";
  paintReset.title = "Back to the model's own colour (its $colortint_base)";
  paintRow.append("Paint ", paintSelect, paintColor, paintReset);
  const attachRow = document.createElement("div");
  attachRow.className = "propExtra";
  attachRow.title = "Attach this prop to a character: its bones follow the character's bones of the same names, as a worn item's do (Garry's Mod and SFM ports of TF2 cosmetics have the class's bones)";
  const attachSelect = document.createElement("select");
  const detachButton = document.createElement("button");
  detachButton.textContent = "Detach";
  // (held on a bone, not bonemerged: which bone)
  const attachBoneSelect = document.createElement("select");
  attachBoneSelect.title = "The bone it is held on (it keeps its place on it)";
  attachRow.append("Attach to ", attachSelect, attachBoneSelect, detachButton);
  const propSkinsBox = document.getElementById("propSkins");
  propSkinsBox?.after(paintRow, attachRow);
  let paintNames: { name: string; rgb: number }[] = [];
  void loadItemDb().then((db) => {
    // (the paints as the backpack names them, once each: a team paint's RED colour is the one a prop takes)
    const seen = new Set<number>();
    paintNames = [...db.paints.values()].filter((p) => p.rgb > 0 && !p.spell && !seen.has(p.rgb) && seen.add(p.rgb)).map((p) => ({ name: p.displayName || p.name, rgb: p.rgb })).sort((a, b) => a.name.localeCompare(b.name));
    syncPropExtras();
  }).catch(() => undefined);

  /** Shows a selected prop's paint and what it is attached to (only what applies to it). */
  function syncPropExtras() {
    const e = selected;
    const prop = e && isPropEntity(e) ? e : null;
    const data = prop ? models.get(classPath(prop.cls)) : undefined;
    paintRow.hidden = !prop || !tintable(data);
    if (prop && !paintRow.hidden) {
      const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
      const named = paintNames.find((p) => p.rgb === prop.tint);
      const base = defaultTint(data);
      const custom = prop.tint !== undefined && !named ? `Custom colour (${hex(prop.tint).toUpperCase()})` : "Custom colour";
      paintSelect.replaceChildren(new Option(`Default (${base === null ? "none" : hex(base).toUpperCase()})`, ""), ...paintNames.map((p) => new Option(p.name, String(p.rgb))), new Option(custom, "custom"));
      paintSelect.value = prop.tint === undefined ? "" : named ? String(named.rgb) : "custom";
      paintColor.value = hex(prop.tint ?? base ?? 0x7d4071);
      paintReset.disabled = prop.tint === undefined;
    }
    // what it can go on: anything with an armature (bonemerged on a character it shares bones with, else held on a bone)
    const hosts = prop ? attachHosts(prop) : [];
    attachRow.hidden = !prop || (!hosts.length && prop.attachedTo === undefined);
    if (prop && !attachRow.hidden) {
      const host = hostOf(prop);
      attachSelect.replaceChildren(new Option(host ? entityTitle(host) : "— something with bones —", host ? String(host.id) : ""), ...hosts.filter((h) => h.host !== host).map((h) => new Option(`${entityTitle(h.host)} (${h.merge ? `${h.shared} bones shared` : "on a bone"})`, String(h.host.id))));
      attachSelect.value = host ? String(host.id) : "";
      detachButton.hidden = !host;
      attachBoneSelect.hidden = !host || !prop.attachBone;
      if (host && prop.attachBone) {
        attachBoneSelect.replaceChildren(...(modelOfEntity(host)?.bones ?? []).map((b) => new Option(b.name, b.name)));
        attachBoneSelect.value = prop.attachBone;
      }
    }
  }
  const setPropTint = (e: Entity, tint: number | undefined) => {
    e.tint = tint;
    e.actor.setBodyPaint(tintRgb(e));
    const host = hostOf(e);
    if (host) refreshAttachments(host);
  };
  paintSelect.onchange = () => {
    const e = selected;
    if (!e || !isPropEntity(e)) return;
    if (paintSelect.value === "custom") { paintColor.click(); return; }
    setPropTint(e, paintSelect.value === "" ? undefined : Number(paintSelect.value));
    syncPropExtras();
  };
  paintReset.onclick = () => {
    const e = selected;
    if (!e || !isPropEntity(e)) return;
    setPropTint(e, undefined);
    syncPropExtras();
  };
  paintColor.oninput = () => {
    const e = selected;
    if (!e || !isPropEntity(e)) return;
    setPropTint(e, parseInt(paintColor.value.slice(1), 16));
    syncPropExtras();
  };
  attachBoneSelect.onchange = () => {
    const e = selected, host = e ? hostOf(e) : undefined;
    if (e && host && e.attachBone && attachBoneSelect.value !== e.attachBone) attachProp(e, host, attachBoneSelect.value);
  };
  attachSelect.onchange = () => {
    const e = selected;
    const host = entities.find((h) => String(h.id) === attachSelect.value);
    if (!e || !isPropEntity(e) || !host || host.id === e.attachedTo) return;
    // (one it shares no bones with holds it on a bone: its head by default)
    const merge = attachHosts(e).find((h) => h.host === host)?.merge ?? false;
    if (!merge) { attachProp(e, host, defaultAttachBone(host)); return; }
    attachProp(e, host);
  };
  detachButton.onclick = () => { if (selected && isPropEntity(selected)) attachProp(selected, null); };

  /** Attaches a prop to a character (or takes it off, with null): it is drawn on the character, its own copy hidden. */
  function attachProp(prop: Entity, host: Entity | null, bone?: string) {
    const before = hostOf(prop);
    const wasRigid = !!prop.attachBone;
    prop.attachedTo = host?.id;
    prop.attachBone = undefined;
    prop.attachLocal = undefined;
    // (on one bone: where it is now, it does not jump; it follows the bone from now)
    if (host && bone) {
      const frame = attachFrame({ to: host.id, bone });
      if (frame) {
        prop.attachBone = bone;
        prop.attachLocal = frame.invert().multiply(placementMatrix(prop.actor));
        startBoneAttachments();
      } else prop.attachedTo = undefined;
    }
    applyListVisibility();
    if (before && !wasRigid) refreshAttachments(before);
    if (host && !prop.attachBone) refreshAttachments(host);
    renderEntities();
    syncPropExtras();
  }
  /** Where a character or prop is: its place and turn (yaw, then pitch, then roll) as one matrix in the view. */
  function placementMatrix(a: Actor): THREE.Matrix4 {
    return new THREE.Matrix4().compose(a.offset.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(a.pitch, a.yaw, a.roll, "YXZ")), new THREE.Vector3(1, 1, 1));
  }
  /** The props held on a bone follow it, every frame, while there are any. */
  let boneAttachLoop = 0;
  function startBoneAttachments() {
    if (boneAttachLoop) return;
    const step = () => {
      const held = entities.filter((p) => p.attachBone && p.attachLocal && p.attachedTo !== undefined);
      if (!held.length) { boneAttachLoop = 0; return; }
      const p3 = new THREE.Vector3(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), eul = new THREE.Euler();
      for (const p of held) {
        const frame = attachFrame({ to: p.attachedTo!, bone: p.attachBone! });
        if (!frame) continue;
        frame.multiply(p.attachLocal!).decompose(p3, q, s3);
        eul.setFromQuaternion(q, "YXZ");
        const a = p.actor;
        const near = (x: number, y: number) => Math.abs(x - y) < 1e-4;
        if (near(a.offset.x, p3.x) && near(a.offset.y, p3.y) && near(a.offset.z, p3.z) && near(a.yaw, eul.y) && near(a.pitch, eul.x) && near(a.roll, eul.z)) continue;
        a.setPlacement(p3.x, p3.y, p3.z, eul.y);
        a.setTilt(eul.x, eul.z);
      }
      boneAttachLoop = requestAnimationFrame(step);
    };
    boneAttachLoop = requestAnimationFrame(step);
  }
  /** Puts a character's attached props on it again (with its worn items, or a boss's own attached models). */
  function refreshAttachments(host: Entity) {
    void applyLoadout(host, isBuildingCls(host.cls) ? [] : host.applied ?? []);
  }
  /** The models of the props attached to a character, bonemerged onto it like worn items, each in its skin and paint. */
  async function attachedSpecs(host: Entity): Promise<CosmeticSpec[]> {
    const out: CosmeticSpec[] = [];
    for (const p of entities.filter((x) => x.attachedTo === host.id && isPropEntity(x) && !x.attachBone)) {
      const path = classPath(p.cls);
      let data = models.get(path);
      if (!data) {
        try { data = parsePayload(await loadModel(path)); models.set(path, data); } catch { continue; }
      }
      const skin = p.team < data.skinCount ? p.team : 0;
      await ensureMaterials(data, skin);
      out.push({ data, paint: tintRgb(p), skin, clip: null });
    }
    return out;
  }

  /** The weapons and taunts by id (for the weapon a class held, brought back without waiting for the item list). */
  const heldById = new Map<number, ItemInfo>();
  void loadItemDb().then((db) => { for (const w of [...db.weapons, ...db.taunts]) heldById.set(w.id, w); }).catch(() => {});
  function pick(mdl: string) {
    const e = selected;
    if (!e) return;
    // in Play mode the player goes on playing as the class picked, seen as before (from its eyes, behind it): Play starts again with it
    const replay = !!play?.active && playActor === e.actor && !isBuildingCls(mdl) ? playReturn : undefined;
    stopPlay(replay !== undefined);
    // the weapon held as the class left is remembered for it, and the one held as the class picked comes back
    const was = gameClassOf(e.cls), next = gameClassOf(mdl);
    if (was !== next && !isBuildingCls(e.cls)) (e.heldByClass ??= new Map()).set(was, e.held?.id ?? null);
    const back = e.heldByClass?.has(next) ? e.heldByClass.get(next) ?? null : undefined;
    if (back !== undefined && back !== (e.held?.id ?? null)) e.held = back === null ? null : heldById.get(back) ?? e.held;
    // a class not played before takes its own weapon (the one held does not come with it unless the class can use it: a Frying Pan)
    const fresh = back === undefined && !isBuildingCls(mdl) && (!e.held || !itemUsableBy(e.held, next));
    if (fresh) e.held = null;
    e.cls = mdl;
    weapons.load(e.held);
    void warPaintUi.refresh();
    // the item under construction is per class: the last class's model comes off before this one loads
    if (compilerOn && e === selected) { showCompilerItem(null); compiler.selectionChanged(); }
    markSelected();
    renderEntities();
    renderBuildingPanel();
    viewer?.setBuildingFx(e.actor, null, e.fx);
    void show(e, mdl).then(async () => {
      if (fresh && e.cls === mdl) giveIdleWeapon(e);
      if (replay === undefined || selected !== e || e.cls !== mdl || play?.active) return;
      await startPlay();
      // (leaving Play later goes back to the view from before the first start)
      if (play?.active) playReturn = replay;
    });
  }

  /** The scoreboard class icons of the install (materials/hud/leaderboard_class_*), drawn once the TF2 folder is indexed. */
  let iconsLoaded = false;
  async function loadIcons() {
    if (iconsLoaded) return;
    iconsLoaded = true;
    await Promise.all(
      CLASSES.map(async ([, mdl]) => {
        try {
          const tex = parseMaterial(await loadMaterial(`materials/hud/leaderboard_class_${mdl}.vmt`)).textures.base;
          if (!tex) return;
          const canvas = document.createElement("canvas");
          canvas.width = tex.width;
          canvas.height = tex.height;
          canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(tex.rgba), tex.width, tex.height), 0, 0);
          const img = new Image();
          img.src = canvas.toDataURL();
          img.draggable = false;
          const b = buttons.get(mdl)!;
          b.replaceChildren(img);
        } catch {
          buttons.get(mdl)!.textContent = mdl.slice(0, 3); // icon missing: fall back to a short label
        }
      }),
    );
  }

  /** Loads the materials of a class model in the team's skin, and in the zombie family of it when the character wears a soul. */
  /** The skin family a character's body is drawn in: its team's, or the one its kind always has (a Hale's 0, m_nForcedSkin). */
  /** The skin family of an entity's own model: a robot's own, a mini-sentry's own pair after the team's, else its team's. */
  const bodySkin = (e: Entity) => {
    const building = buildingOf(e.cls);
    return building ? buildingSkin(building, e.team) : robotOf(e.cls)?.skin ?? e.team;
  };
  async function ensureClassMaterials(e: Entity, data: ModelData) {
    await ensureMaterials(data, bodySkin(e));
    // a disguise mask's family, in every body group's models (the mask is a body group of its own)
    const mask = gameClassOf(e.cls) === "spy" && e.spyMask ? spyMaskFamily(e.spyMask) : null;
    if (mask !== null) {
      const wanted = new Set<string>();
      for (const bp of data.bodyParts) for (const model of bp.models) for (const m of model.meshes) if (m.indices.length) wanted.add(m.materials[e.team + mask] ?? m.materials[e.team] ?? m.material);
      await loadMaterials(wanted);
    }
    const zombie = e.zombie ? zombieFamily(data.skinCount, e.team) : null;
    // (and its invulnerable family, two on: what an ÜberCharge draws a zombie in, C_TFPlayer::GetSkin's + 2)
    if (zombie !== null) { await ensureMaterials(data, zombie); await ensureMaterials(data, zombie + 2); }
  }

  /** Source's ERROR model (models/error.mdl), loaded once, for a model that cannot be: null when even it cannot be read. */
  async function errorModel(): Promise<ModelData | null> {
    let data = models.get(ERROR_MODEL);
    if (!data) {
      try {
        data = parsePayload(await loadModel(ERROR_MODEL));
        models.set(ERROR_MODEL, data);
      } catch {
        return null;
      }
    }
    return data;
  }

  /** Loads the materials the model uses in the given team skin (families a model lacks fall back to RED). */
  async function ensureMaterials(data: ModelData, skin: number) {
    const wanted = new Set<string>();
    // (every bodygroup's choices, not only the first: one switched on later, as the flare gun's loaded flare is, has its materials too)
    for (const bp of data.bodyParts)
      for (const model of bp.models) for (const m of model.meshes) if (m.indices.length) wanted.add(m.materials[skin] ?? m.material);
    await loadMaterials(wanted);
    return wanted;
  }

  /**
   * An HWM head's material (models/player/<class>/hwm/..._head...) with the class's own head texture as its colour: Valve's HWM head
   * textures have the mouth's inside painted out (the Scout's and the Spy's teeth and tongue black, the others' darkened), and both heads
   * use the very same texture layout. The HWM material keeps its own other maps (its phong mask, exponent, wrinkle maps).
   */
  async function withStockHead(path: string, material: MaterialData): Promise<MaterialData> {
    const m = /^materials\/models\/player\/([^/]+)\/hwm\/([^/]*head[^/]*\.vmt)$/i.exec(path);
    if (!m) return material;
    try {
      const stock = parseMaterial(await loadMaterial(`materials/models/player/${m[1]}/${m[2]}`));
      if (!stock.textures.base) return material;
      return { ...material, params: { ...material.params, $basetexture: stock.params.$basetexture ?? material.params.$basetexture }, textures: { ...material.textures, base: stock.textures.base } };
    } catch {
      return material; // (no stock material of that name: the HWM one as it is)
    }
  }

  async function loadMaterials(paths: Iterable<string>) {
    await Promise.all(
      [...paths]
        .filter((p) => !materials.has(p))
        .map(async (p) => {
          try {
            // (with the edits made to it in the Textures panel in an earlier run)
            materials.set(p, await restoreMaterialEdits(p, await withStockHead(p, parseMaterial(await loadMaterial(p)))));
          } catch (err) {
            materials.set(p, null);
            materialErrors.set(p, String(err));
          }
        }),
    );
  }

  /** Loads the materials of the class models that body groups switch on (a character loads those of the default models only). */
  async function ensureGroupMaterials(e: Entity, groups: Record<string, number>) {
    const data = models.get(modelPath(e));
    if (!data) return;
    const wanted = new Set<string>();
    for (const bp of data.bodyParts) {
      const index = groups[bp.name.toLowerCase()] ?? 0;
      if (index === 0) continue;
      const mask = gameClassOf(e.cls) === "spy" && e.spyMask ? spyMaskFamily(e.spyMask) : null;
      for (const m of bp.models[index]?.meshes ?? []) if (m.indices.length) wanted.add(m.materials[(e.zombie ? zombieFamily(m.materials.length, e.team) : null) ?? e.team + (mask ?? 0)] ?? m.materials[e.team] ?? m.material);
    }
    await loadMaterials(wanted);
  }

  // --- the workshop importer's zips: reloaded without a restart ---------------------------------------------------------

  let workshopStamp: string | null = null;
  let refreshRun: Promise<void> | null = null;

  /** Rescans tf/workshop/import_source and reloads whatever came from it: the catalog, the models, materials and icons, and every character that wears one. */
  /**
   * Reloads the workshop cosmetics. One reload runs at a time: a call made while one runs waits for it and then reloads again, since
   * a zip may have been mounted after that one read the list (dropping a zip focuses the window, which starts a reload of its own).
   */
  /** `changed`: the zips are known to have changed (dropped on the app): what was loaded from them is forgotten even if the stamp says otherwise. */
  function refreshWorkshopItems(quiet = false, changed = false): Promise<void> {
    const before = refreshRun;
    const run = (async () => {
      await before;
      await reloadWorkshopItems(quiet, changed);
    })();
    refreshRun = run;
    void run.finally(() => { if (refreshRun === run) refreshRun = null; });
    return run;
  }

  /**
   * What the importer's items (and nothing else) were loaded from: their models (at every LOD), the materials of those models and their
   * icons, plus the app's own compiled copies of workshop taunts. Not by path: Valve's community items live under models/workshop and
   * backpack/workshop too, and are not to be forgotten (they would be drawn again, grey while their icons come back).
   */
  function workshopLoaded(db: ItemDb) {
    const modelPaths = new Set<string>(), images = new Set<string>();
    for (const i of [...db.items, ...db.weapons, ...db.taunts]) {
      if (!i.workshop) continue;
      for (const s of [i, ...i.styles]) {
        if (s.model) modelPaths.add(s.model);
        for (const m of Object.values(s.perClass)) modelPaths.add(m);
        if (s.image) images.add(s.image);
      }
      for (const m of i.extraModels ?? []) modelPaths.add(m);
    }
    const compiled = (k: string) => k.toLowerCase().startsWith("models/workshop/workbench/");
    const model = (k: string) => compiled(k) || modelPaths.has(k) || [...modelPaths].some((p) => k.startsWith(p + "@"));
    // the materials: of the models as loaded (the name a mesh asks for and the path the material answers with can differ in case and prefix)
    const norm = (p: string) => p.toLowerCase().replace(/^materials\//, "").replace(/\.vmt$/, "");
    const materialNames = new Set<string>();
    for (const [k, data] of models) {
      if (!model(k)) continue;
      for (const bp of data.bodyParts) for (const mdl of bp.models) for (const m of mdl.meshes) { materialNames.add(norm(m.material)); for (const x of m.materials ?? []) materialNames.add(norm(x)); }
    }
    return { model, material: (p: string) => materialNames.has(norm(p)), image: (p: string) => images.has(p) };
  }

  async function reloadWorkshopItems(quiet: boolean, changed: boolean) {
    els.items.refresh.disabled = true;
    try {
      const loaded = workshopLoaded(await loadItemDb());
      await refreshWorkshopCommand();
      importedTaunts.clear();
      const stampWas = workshopStamp;
      workshopStamp = await workshopStampCommand().catch(() => workshopStamp);
      // what was loaded from the zips is forgotten only when they changed: a style linked in the Styles panel changes no file, and
      // nothing is to be drawn again for it
      if (changed || stampWas === null || workshopStamp !== stampWas) {
        for (const k of [...models.keys()]) if (loaded.model(k)) models.delete(k);
        for (const k of [...materials.keys()]) if (loaded.material(k)) materials.delete(k);
        for (const k of [...materialErrors.keys()]) if (loaded.material(k)) materialErrors.delete(k);
        viewer?.mats.purge(loaded.material);
        purgeIcons(loaded.image);
      }
      const db = await reloadItemDb();
      // (the compiler's Taunt list shows what is in the folder now)
      window.dispatchEvent(new CustomEvent(WORKSHOP_RELOADED_EVENT));
      const fresh = new Map([...db.items, ...db.taunts].filter((i) => i.workshop).map((i) => [i.id, i]));
      // every character's loadout: workshop items are swapped for their reloaded definitions, and dropped when their zip is gone
      const remap = (list: Equipped[]) => list.filter((x) => !x.item.workshop || fresh.has(x.item.id)).map((x) => (x.item.workshop ? { ...x, item: fresh.get(x.item.id)! } : x));
      if (selected) saveUi(selected);
      for (const e of entities) {
        e.items = { loadout: remap(e.items.loadout), activeId: e.items.activeId };
        e.applied = remap(e.applied);
        if (e.held?.workshop) e.held = fresh.get(e.held.id) ?? null;
      }
      weapons.reloadCatalog(db);
      await itemsUi.reloadCatalog();
      if (selected) restoreUi(selected);
      for (const e of entities) void applyLoadout(e, e.applied);
      if (!quiet) {
        els.items.count.textContent = `Workshop items reloaded: ${fresh.size}.`;
        window.setTimeout(() => (els.items.count.textContent = ""), 4000);
      }
    } catch (err) {
      els.items.count.textContent = `Could not reload the workshop cosmetics: ${String(err)}`;
    } finally {
      els.items.refresh.disabled = false;
    }
  }
  els.items.refresh.onclick = () => void refreshWorkshopItems();
  // which workshop items are styles of another: by their names, and linked by hand in the Styles panel of an item (the right-click menu);
  // a change reads the catalog again
  const itemStylesHost = {
    items: async () => { await loadItemDb(); return workshopItemsAsZipped(); },
    changed: () => refreshWorkshopItems(true),
    startPick: (accept: (item: ItemInfo) => boolean, pick: (item: ItemInfo) => void) => itemsUi.startPick(accept, pick),
    endPick: () => itemsUi.endPick(),
  };
  // drop a workshop item .zip anywhere on the app to mount it in place (read-only, this session) and show it under the Workshop filter
  // (the places that take a file of their own, the compiler's file rows say, keep theirs: the nearest one under the pointer gets it)
  const dropZone = document.getElementById("view");
  const busyHost = document.getElementById("canvasWrap");
  if (dropZone && busyHost) {
    dropZone.setAttribute("data-file-drop", "");
    dropZone.classList.add("appDrop");
    dropZone.addEventListener(FILE_DROP_EVENT, (ev) => {
      // an addon .vpk (a Left 4 Dead 2 addon, a TF2 custom .vpk): mounted over the games, its models put in the scene in a folder of its own
      const vpks = (ev as CustomEvent<FileDropDetail>).detail.paths.filter((p) => p.toLowerCase().endsWith(".vpk"));
      if (vpks.length) void addDroppedVpks(vpks);
      const zips = (ev as CustomEvent<FileDropDetail>).detail.paths.filter((p) => p.toLowerCase().endsWith(".zip"));
      if (!zips.length) return;
      // shown at once over the view, so the drop is seen to be taken while the zip mounts and the catalog reloads
      const names = zips.map((z) => z.replace(/\\/g, "/").split("/").pop()!);
      const busy = document.createElement("div");
      busy.className = "dropBusy";
      busy.setAttribute("role", "status");
      busy.innerHTML = '<div class="dropBusyCard"><span class="dropBusySpin"></span><span></span></div>';
      const busyText = (text: string) => ((busy.querySelector(".dropBusyCard > span:last-child") as HTMLElement).textContent = text);
      busyText(`Loading ${names.length === 1 ? names[0] : `${names.length} zips`}…`);
      busyHost.appendChild(busy);
      const done = () => busy.remove();
      void (async () => {
        const say = (text: string) => { els.items.count.textContent = text; window.setTimeout(() => { if (els.items.count.textContent === text) els.items.count.textContent = ""; }, 8000); };
        const tell = (message: string) => {
          done();
          const back = document.createElement("div");
          back.className = "sceneDialogBack";
          back.innerHTML = '<div class="sceneDialog" role="dialog" aria-modal="true"><p></p><div class="btns"><button class="primary">OK</button></div></div>';
          (back.querySelector("p") as HTMLElement).textContent = message;
          (back.querySelector("button") as HTMLButtonElement).onclick = () => back.remove();
          document.body.appendChild(back);
        };
        try {
          els.items.count.textContent = `Mounting ${zips.length} zip${zips.length === 1 ? "" : "s"}…`;
          const before = await loadItemDb();
          const had = new Set([...before.items, ...before.taunts].filter((i) => i.workshop).map((i) => i.id));
          await mountItemZips(zips); // (the refresh that follows mounts them, once for all)
          await refreshWorkshopItems(true, true);
          const db = await loadItemDb();
          const added = [...db.items, ...db.taunts].filter((i) => i.workshop && !had.has(i.id));
          let item = added[0] as ItemInfo | undefined;
          let already = false;
          if (!item) {
            // the zip was already mounted (e.g. it is already in import_source): find its item by the zip's base name in the model path
            const stems = zips.map((z) => z.replace(/\\/g, "/").split("/").pop()!.replace(/\.zip$/i, "").toLowerCase()).filter(Boolean);
            const hits = (i: ItemInfo) => [i.model ?? "", ...Object.values(i.perClass)].some((p) => stems.some((s) => p.toLowerCase().includes(`/${s}/`)));
            item = [...db.items, ...db.taunts].find((i) => i.workshop && hits(i));
            already = !!item;
          }
          if (!item) { tell("Mounted the zip, but no workshop cosmetic matched it. Does it have a manifest and the usual models/materials layout?"); return; }
          const found = item;
          const more = added.length > 1 ? ` (and ${added.length - 1} more)` : "";
          const verb = already ? "Already in your workshop:" : "Mounted";
          const game = selected ? gameClassOf(selected.cls) : null;
          const canHere = !!game && itemUsableBy(found, game); // the loaded class can already wear it (an all-class item): no switch needed
          const targetCls = CLASSES.find((c) => itemUsableBy(found, c[2]))?.[1];
          const scope = () => document.querySelector<HTMLButtonElement>('#itemScopes [data-scope="workshop"]')?.click();
          const equipHere = async () => { // the loaded class can wear it: put it on the character that is loaded
            const e = selected; if (!e) return;
            const g = gameClassOf(e.cls);
            e.items = itemsUi.toggleFor(e.items, found, true, g);
            e.applied = e.items.loadout.filter((x) => itemUsableBy(x.item, g));
            await applyLoadout(e, e.applied);
            itemsUi.load(e.items);
            scope();
          };
          // switch this scene to the item's class and put it on, alone: the tab starts over, so what the old class wore goes (all-class items too)
          const switchAndEquip = async (mdl: string) => {
            const e = selected; if (!e) return;
            stopPlay();
            if (compilerOn) { showCompilerItem(null); compiler.selectionChanged(); }
            const g = gameClassOf(mdl);
            e.items = itemsUi.toggleFor({ loadout: [], activeId: null }, found, true, g);
            const wear = e.items.loadout.filter((x) => itemUsableBy(x.item, g));
            // the item panel re-applies its own list when the class changes: give it the new one first, or it puts the old loadout back
            itemsUi.load(e.items);
            await show(e, mdl); // loads the new class model (so the cosmetic has a skeleton to bind to) before applying
            await applyLoadout(e, wear);
            restoreUi(e);
            renderEntities();
            scope();
          };
          // "set up" = a scene with work worth keeping (cosmetics on, or several characters); a fresh single character is not
          const setUp = !!selected && !selected.actor.inspectOnly && (selected.items.loadout.length > 0 || entities.length > 1);
          if (canHere) { busyText(`Putting on “${found.displayName}”…`); await equipHere(); tell(`Equipped “${found.displayName}”${more} on the loaded character.`); return; }
          if (!targetCls) { scope(); tell(`${verb} “${found.displayName}”${more}, now under the Workshop filter.`); return; }
          if (!setUp) { busyText(`Switching class for “${found.displayName}”…`); await switchAndEquip(targetCls); tell(`Switched class and equipped “${found.displayName}”${more}.`); return; }
          // the scene is set up and the item is for another class: putting it on would switch this scene, so ask first
          const back = document.createElement("div");
          back.className = "sceneDialogBack";
          back.innerHTML = '<div class="sceneDialog" role="dialog" aria-modal="true"><p></p><div class="btns"><button>Cancel</button><button>Replace this tab</button><button class="primary">Open in a new tab</button></div></div>';
          (back.querySelector("p") as HTMLElement).textContent = `“${found.displayName}”${more} is for a different class, so putting it on would switch this scene. What would you like to do?`;
          const [cancel, replace, newTab] = Array.from(back.querySelectorAll("button")) as HTMLButtonElement[];
          const close = () => back.remove();
          cancel.onclick = () => { close(); scope(); say(`${verb} “${found.displayName}”${more}, under the Workshop filter.`); };
          replace.onclick = () => { close(); busyText(`Switching class for “${found.displayName}”…`); busyHost.appendChild(busy); void (async () => { await switchAndEquip(targetCls!); tell(`Switched class and equipped “${found.displayName}”${more}.`); })(); };
          newTab.onclick = () => { close(); void inspectItem(found, false); say(`${verb} “${found.displayName}”${more}, opened in a new tab.`); };
          done();
          document.body.appendChild(back);
        } catch (err) {
          tell(`Could not mount the zip: ${String(err)}`);
        } finally {
          done(); // a choice that still has loading to do (Replace this tab) puts the card back up
        }
      })();
    });
  }
  // a zip added to, changed in or taken from tf/workshop/import_source (the game's importer writing one, a file copied in): reloaded
  // as it happens, without leaving the app; looked at every couple of seconds while the window shows, and when coming back to it
  let stampCheck: Promise<void> | null = null;
  const checkWorkshop = () => {
    if (stampCheck || refreshRun || document.hidden || play?.active) return;
    stampCheck = workshopStampCommand().then(
      (stamp) => {
        if (workshopStamp === null) workshopStamp = stamp;
        else if (stamp !== workshopStamp) void refreshWorkshopItems(true);
      },
      () => {},
    ).finally(() => { stampCheck = null; });
  };
  window.addEventListener("focus", checkWorkshop);
  document.addEventListener("visibilitychange", checkWorkshop);
  window.setInterval(checkWorkshop, 2000);
  void workshopStampCommand().then((s) => (workshopStamp ??= s), () => {});

  /** Creates the 3D view (once) with the current light, shadow and field of view settings. */
  // The view mode buttons in the top left corner of the 3D view: how the surfaces are shown (shaded / diffuse / grayscale, one of
  // them) and the wireframe drawn over them. The shading choice is remembered.
  const modeButtons = {
    shaded: document.getElementById("modeShaded") as HTMLButtonElement,
    diffuse: document.getElementById("modeDiffuse") as HTMLButtonElement,
    gray: document.getElementById("modeGray") as HTMLButtonElement,
  };
  const modeWire = document.getElementById("modeWire") as HTMLButtonElement;
  modeButtons.shaded.innerHTML = svgIcon("sun");
  modeButtons.diffuse.innerHTML = svgIcon("image");
  modeButtons.gray.innerHTML = svgIcon("contrast");
  modeWire.innerHTML = svgIcon("box");
  let shading: "shaded" | "diffuse" | "gray" = "shaded";
  try {
    const saved = localStorage.getItem("tf2workbench.shading");
    if (saved === "diffuse" || saved === "gray") shading = saved;
  } catch {
    // storage unavailable: start shaded
  }
  function applyShading(mode: "shaded" | "diffuse" | "gray") {
    shading = mode;
    viewer?.setShading(mode);
    for (const [k, b] of Object.entries(modeButtons)) b.classList.toggle("on", k === mode);
    try {
      localStorage.setItem("tf2workbench.shading", mode);
    } catch {
      // not remembered
    }
  }
  for (const [k, b] of Object.entries(modeButtons)) b.onclick = () => applyShading(k as "shaded" | "diffuse" | "gray");
  modeWire.onclick = () => {
    els.wire.checked = !els.wire.checked;
    els.wire.onchange?.(new Event("change"));
  };
  const syncWireButton = () => modeWire.classList.toggle("on", els.wire.checked);
  for (const [k, b] of Object.entries(modeButtons)) b.classList.toggle("on", k === shading);

  // The gizmo buttons in the top right corner of the 3D view while posing: the move arrows, the rotation rings and the ring about the
  // line of sight can each be shown or hidden (all of them, or just the rotation). The choice is remembered.
  const gizmoBox = document.getElementById("gizmoParts") as HTMLElement;
  // a click on the tools or the header buttons of the view does not keep the keyboard: W, E, R, Q and the other keys go on working
  for (const id of ["viewToolbar", "viewHeader"]) document.getElementById(id)?.addEventListener("click", () => (document.activeElement as HTMLElement | null)?.blur());
  const gizmoButtons = {
    move: document.getElementById("gizMove") as HTMLButtonElement,
    rotate: document.getElementById("gizRotate") as HTMLButtonElement,
    scale: document.getElementById("gizScale") as HTMLButtonElement,
    view: document.getElementById("gizView") as HTMLButtonElement,
  };
  gizmoButtons.move.innerHTML = svgIcon("move");
  gizmoButtons.rotate.innerHTML = svgIcon("rotate3d");
  gizmoButtons.view.innerHTML = svgIcon("circleDot");
  // by default only the view ring (with its dot) shows
  gizmoButtons.scale.innerHTML = svgIcon("scaling");
  // the orientation of every gizmo ("Normal" in Blender): the button after the four tools, remembered
  const orientButton = document.getElementById("gizOrient") as HTMLButtonElement;
  orientButton.innerHTML = svgIcon("axis3d");
  let gizmoLocal = true;
  try {
    gizmoLocal = localStorage.getItem("tf2workbench.gizmoLocal") !== "0";
  } catch {
    // storage unavailable: gizmos turn with what they edit
  }
  function applyGizmoOrientation() {
    orientButton.classList.toggle("on", gizmoLocal);
    orientButton.title = gizmoLocal ? "Gizmo orientation: local, the gizmos turn with what they edit (click for the scene's axes)" : "Gizmo orientation: the scene's axes (click for local, turning with what they edit)";
    viewer?.setGizmoSpace(gizmoLocal);
  }
  orientButton.onclick = () => {
    gizmoLocal = !gizmoLocal;
    try {
      localStorage.setItem("tf2workbench.gizmoLocal", gizmoLocal ? "1" : "0");
    } catch {
      // not remembered
    }
    applyGizmoOrientation();
  };
  applyGizmoOrientation();
  let gizmoParts = { move: false, rotate: false, scale: false, view: true };
  let characterGizmoParts = { move: true, rotate: false, scale: false, view: false };
  /** The tools of a gizmo that a click on empty space took away: they come back with the next thing that is selected. */
  let armedParts: typeof characterGizmoParts | null = null;
  try {
    const saved = JSON.parse(localStorage.getItem("tf2workbench.gizmoParts2") ?? "null");
    if (saved && typeof saved === "object") gizmoParts = { move: saved.move === true, rotate: saved.rotate === true, scale: saved.scale === true, view: saved.view !== false };
  } catch {
    // storage unavailable: the defaults
  }
  function applyGizmoParts() {
    const cameraEditing = !!viewer?.cameras.editing;
    const lightEditing = !cameraEditing && !!viewer?.lightGizmos.active;
    const parts = cameraEditing ? viewer!.cameras.parts : lightEditing ? viewer!.lightGizmos.parts : gizmoEntity && !selected?.actor.isPosing ? characterGizmoParts : gizmoParts;
    // with nothing being edited by a gizmo, no tool is lit (the buttons bring a gizmo up)
    const active = cameraEditing || lightEditing || (!!gizmoEntity && !selected?.actor.isPosing) || !!selected?.actor.isPosing;
    // after a click on empty space the tools stay lit: the gizmo comes back with the next selection
    const shown = !active && armedParts ? armedParts : parts;
    for (const [k, b] of Object.entries(gizmoButtons)) b.classList.toggle("on", (active || !!armedParts) && shown[k as keyof typeof shown]);
    gizmoButtons.scale.disabled = cameraEditing;
    gizmoButtons.rotate.disabled = lightEditing && !viewer!.lightGizmos.rotatable;
    gizmoButtons.view.disabled = lightEditing && !viewer!.lightGizmos.rotatable;
    viewer?.rig.setGizmoParts(gizmoParts);
    viewer?.blenderRig.setGizmoParts(gizmoParts);
    viewer?.setEntityGizmoParts(characterGizmoParts);
    try {
      localStorage.setItem("tf2workbench.gizmoParts2", JSON.stringify(gizmoParts));
    } catch {
      // not remembered
    }
  }
  for (const [k, b] of Object.entries(gizmoButtons)) {
    b.onclick = () => {
      const key = k as keyof typeof gizmoParts;
      if (viewer?.cameras.editing) {
        if (key === "scale") return;
        const parts = viewer.cameras.parts;
        viewer.cameras.setParts({ ...parts, [key]: !parts[key] });
      } else if (viewer?.lightGizmos.active) {
        if ((key === "rotate" || key === "view") && !viewer.lightGizmos.rotatable) return;
        viewer.lightGizmos.setParts({ ...viewer.lightGizmos.parts, [key]: !viewer.lightGizmos.parts[key] });
      } else if (gizmoEntity && !selected?.actor.isPosing) characterGizmoParts = { ...characterGizmoParts, [key]: !characterGizmoParts[key] };
      else if (!selected?.actor.isPosing) {
        // no gizmo is up: a tool button brings up the gizmo of the selected character with that tool, as the W, E and R keys do
        const e = selected;
        if (!e || key === "view") return;
        if (gizmoEntity !== e) toggleGizmo(e);
        selectGizmoTool(key);
        return;
      } else gizmoParts = { ...gizmoParts, [key]: !gizmoParts[key] };
      applyGizmoParts();
    };
    b.classList.toggle("on", gizmoParts[k as keyof typeof gizmoParts]);
  }

  /** W / E / R: the gizmo of the thing being edited (a character, a camera, a light, a pose control) becomes the move, rotate or scale gizmo. */
  function selectGizmoTool(tool: "move" | "rotate" | "scale") {
    const only = <T extends { move: boolean; rotate: boolean; scale: boolean }>(p: T): T => ({ ...p, move: tool === "move", rotate: tool === "rotate", scale: tool === "scale" });
    if (viewer?.cameras.editing) {
      if (tool === "scale") return;
      viewer.cameras.setParts(only(viewer.cameras.parts));
    } else if (viewer?.lightGizmos.active) {
      if (tool === "rotate" && !viewer.lightGizmos.rotatable) return;
      viewer.lightGizmos.setParts(only(viewer.lightGizmos.parts));
    } else if (gizmoEntity && !selected?.actor.isPosing) characterGizmoParts = only(characterGizmoParts);
    else gizmoParts = only(gizmoParts);
    applyGizmoParts();
  }
  window.addEventListener("keydown", (ev) => {
    const tool = gizmoKey(ev);
    const target = ev.target as HTMLElement | null;
    if (!tool || ev.repeat || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active) return;
    if (viewer?.cameras.editing || viewer?.lightGizmos.active || selected?.actor.isPosing) {
      if (gizmoBox.hidden) return;
      selectGizmoTool(tool);
    } else {
      // on a character: the key brings its gizmo up (the selected character's), and the same key again puts it away
      const e = selected;
      if (!e) return;
      const others = (["move", "rotate", "scale"] as const).some((k) => k !== tool && characterGizmoParts[k]);
      if (gizmoEntity === e && characterGizmoParts[tool] && !others) toggleGizmo(e);
      else {
        if (gizmoEntity !== e) toggleGizmo(e);
        selectGizmoTool(tool);
      }
    }
    ev.preventDefault();
  });

  // The sound button next to the view modes: the voice lines' mute, which is remembered. Lit while muted, so a silent view is no surprise.
  const hudMute = document.getElementById("hudMute") as HTMLButtonElement | null;
  const syncMuteButton = () => {
    const muted = voiceMuted();
    if (hudMute) {
      hudMute.innerHTML = svgIcon(muted ? "volumeX" : "volume2");
      hudMute.classList.toggle("on", muted);
      hudMute.setAttribute("aria-pressed", String(muted));
      hudMute.title = muted ? "Sound is off: click to turn it on" : "Sound: click to mute; the slider under it sets the volume";
    }
  };
  syncMuteButton();
  if (hudMute) hudMute.onclick = () => { setVoiceMuted(!voiceMuted()); syncMuteButton(); renderFaceUi(); };
  // its volume: a slider that opens under it while the pointer is on it (the wheel on the button turns it too)
  if (hudMute) {
    const pop = document.createElement("div");
    pop.className = "volumePop";
    pop.hidden = true;
    pop.innerHTML = `<input type="range" min="0" max="100" step="1" aria-label="Volume" /><output></output>`;
    document.body.append(pop);
    const range = pop.querySelector("input")!, out = pop.querySelector("output")!;
    const sync = () => { const v = Math.round(soundVolume() * 100); range.value = String(v); out.textContent = `${v}%`; };
    const set = (v: number) => {
      setSoundVolume(v / 100);
      // (turning it up unmutes)
      if (v > 0 && voiceMuted()) { setVoiceMuted(false); syncMuteButton(); renderFaceUi(); }
      sync();
    };
    range.oninput = () => set(Number(range.value));
    let hide: number | undefined;
    const open = () => {
      clearTimeout(hide);
      sync();
      const r = hudMute.getBoundingClientRect();
      pop.hidden = false;
      pop.style.left = `${Math.round(r.left + r.width / 2 - pop.offsetWidth / 2)}px`;
      pop.style.top = `${Math.round(r.bottom + 6)}px`;
    };
    const close = () => { clearTimeout(hide); hide = window.setTimeout(() => { pop.hidden = true; }, 250); };
    for (const el of [hudMute, pop]) { el.addEventListener("pointerenter", open); el.addEventListener("pointerleave", close); }
    hudMute.addEventListener("wheel", (ev) => { ev.preventDefault(); open(); set(Math.round(soundVolume() * 100) + (ev.deltaY < 0 ? 5 : -5)); }, { passive: false });
  }

  // The floor grid button in the corner of the 3D view; the choice is remembered.
  const hudGrid = document.getElementById("hudGrid") as HTMLButtonElement;
  const ICON_GRID = svgIcon("grid3x3");
  let gridOn = false;
  try {
    gridOn = localStorage.getItem("tf2workbench.grid") === "1";
  } catch {
    // storage unavailable: the grid starts hidden
  }
  hudGrid.innerHTML = ICON_GRID;
  hudGrid.classList.toggle("on", gridOn);
  hudGrid.onclick = () => {
    gridOn = !gridOn;
    if (viewer) viewer.gridVisible = gridOn;
    hudGrid.classList.toggle("on", gridOn);
    try {
      localStorage.setItem("tf2workbench.grid", gridOn ? "1" : "0");
    } catch {
      // not remembered
    }
  };

  // The selection outline button beside the floor grid: an outline around the selected characters, lights and cameras; remembered, on by default.
  const hudOutline = document.getElementById("hudOutline") as HTMLButtonElement;
  hudOutline.innerHTML = svgIcon("squareDashed");
  let outlineOn = false;
  try {
    outlineOn = localStorage.getItem("tf2workbench.selectionOutline") === "1";
  } catch {
    // storage unavailable: the outline stays hidden
  }
  hudOutline.classList.toggle("on", outlineOn);
  hudOutline.setAttribute("aria-pressed", String(outlineOn));
  hudOutline.onclick = () => {
    outlineOn = !outlineOn;
    viewer?.setSelectionOutline(outlineOn);
    hudOutline.classList.toggle("on", outlineOn);
    hudOutline.setAttribute("aria-pressed", String(outlineOn));
    try {
      localStorage.setItem("tf2workbench.selectionOutline", outlineOn ? "1" : "0");
    } catch {
      // not remembered
    }
  };

  // The ground plane button (the switch of the World panel's Ground section; saved with the scene like the rest of it)
  const hudGround = document.getElementById("hudGround") as HTMLButtonElement;
  hudGround.innerHTML = svgIcon("landPlot");
  hudGround.classList.toggle("on", ground.enabled);
  hudGround.setAttribute("aria-pressed", String(ground.enabled));
  hudGround.onclick = () => setGroundState({ ...ground, enabled: !ground.enabled }, "user");

  // The light indicators button beside the floor grid: whether the lights show in the view (and can be clicked); remembered, on by default.
  const hudLights = document.getElementById("hudLights") as HTMLButtonElement;
  hudLights.innerHTML = svgIcon("lightbulb");
  let lightsOn = true;
  try {
    lightsOn = localStorage.getItem("tf2workbench.lightIndicators") !== "0";
  } catch {
    // storage unavailable: the indicators show
  }
  hudLights.classList.toggle("on", lightsOn);
  hudLights.onclick = () => {
    lightsOn = !lightsOn;
    if (viewer) viewer.lightIndicators = lightsOn;
    hudLights.classList.toggle("on", lightsOn);
    try {
      localStorage.setItem("tf2workbench.lightIndicators", lightsOn ? "1" : "0");
    } catch {
      // not remembered
    }
  };

  let pendingDamage:boolean|null=null,damageGeneration=0;let damageSave=Promise.resolve();
  /** Apply viewer preferences initially and whenever settings change. */
  function applyViewSettings(v: Viewer) {
    const s = settings();
    v.setWireStyle(s.wireColor, s.wireOpacity);
    v.setGridStyle(s.gridColor, s.gridOpacity);
    // the default glow colour is the highlight of the interface, so it follows the theme; a colour chosen in Settings stays
    v.setFlashColor(s.flashColor.toLowerCase() === "#e08a3c" ? accentHex() : s.flashColor);
    v.setSelectionOpacity(s.selectionOpacity);
    v.setCameraSmoothing(s.cameraSmoothing);
    v.setOrbitInertia(s.orbitInertia);
    v.studioLightsOnMap = s.studioLightsOnMap;
    v.cameras.restoreViewOnExit = s.restoreViewportOnCameraExit;
    v.setScrollStrength(s.scrollStrength);
    v.setBehindCamera(s.behindDistance, s.behindHeight, s.behindFov);
    // (65 was the default when it was counted across the view: the game's 90 now, counted as the game counts it)
    if (s.firstPersonFov === 65) void updateSetting("firstPersonFov", 90).catch(() => {});
    v.setFirstPersonFov(s.firstPersonFov === 65 ? 90 : s.firstPersonFov);
    if ((v.following?.mode === "behind" || v.following?.mode === "first") && Math.round(v.fovSetting) !== +els.fov.value) { els.fov.value = String(Math.round(v.fovSetting)); syncFov(); }
    v.setNavButtons();
    v.setHitReactions(pendingDamage ?? s.playHitReactions);
  }
  onSettingsChange(() => {
    if (viewer) applyViewSettings(viewer);
  });

  /** Called before a camera is viewed or edited: whatever else holds the pointer lets go. */
  function prepareCamera() {
    if (play?.active) stopPlay();
    if (selected?.actor.isPosing) exitPosing();
    gizmoEntity = null;
    viewer?.setActorGizmo(null);
  }
  const renderCameraUi = createCameraUi(document.getElementById("camerasPane")!, () => ensureViewer().cameras, prepareCamera);

  function ensureViewer(): Viewer {
    if (!viewer) {
      viewer = new Viewer(els.wrap, () => [models, materials]);
      // (the hat or taunt effect dragged with its gizmo: its place kept, the panel's fields following)
      viewer.onEffectPlaced = (actor, kind, offset, rotation) => { const t = entities.find((x) => x.actor === actor); if (t) setEffectPlace(t, kind, offset, rotation, false); };
      // a particle gizmo's drag is one step of Ctrl+Z (an effect's place, the QC attachment finder's attachment)
      let dragFrom: { which: "effect"; e: Entity; kind: "hat" | "taunt"; offset: [number, number, number]; rotation: [number, number, number] } | { which: "probe"; position: [number, number, number]; rotation: [number, number, number] } | { which: "placed"; id: string; position: [number, number, number]; rotation: [number, number, number] } | null = null;
      // a placed effect moved with its gizmo: it follows at once (one undo step for the drag, below)
      viewer.placedEffects.frameOf = (f) => (f.attach ? attachFrame(f.attach) : null);
      viewer.onPlacedEffectMoved = (id, position, rotation) => {
        const f = fxById(id);
        if (!f) return;
        Object.assign(f, fxLocal(f.attach, position, rotation));
        viewer?.placedEffects.sync(sceneFx);
      };
      const effectPlace = (e: Entity, kind: "hat" | "taunt") => {
        const [ko, kr] = placeKeys(kind);
        return { offset: [...(e.unusuals[ko] ?? [0, 0, 0])] as [number, number, number], rotation: [...(e.unusuals[kr] ?? [0, 0, 0])] as [number, number, number] };
      };
      const same = (a: number[], b: number[]) => a.every((n, i) => n === b[i]);
      viewer.onGizmoDrag = (which, dragging) => {
        if (dragging) {
          const e = effectGizmoOn ? entities.find((x) => x.id === effectGizmoOn!.id) : undefined;
          if (which === "effect" && e && effectGizmoOn) dragFrom = { which, e, kind: effectGizmoOn.kind, ...effectPlace(e, effectGizmoOn.kind) };
          else if (which === "probe") dragFrom = { which, ...qcFinder.place() };
          else if (which === "placed") { const f = fxById(propsFx); if (f) dragFrom = { which, id: f.id, position: [...f.position], rotation: [...f.rotation] }; }
          return;
        }
        const from = dragFrom;
        dragFrom = null;
        if (!from || from.which !== which) return;
        if (from.which === "placed") {
          const f = fxById(from.id);
          if (!f || (same(from.position, f.position) && same(from.rotation, f.rotation))) return;
          const to = { position: [...f.position] as [number, number, number], rotation: [...f.rotation] as [number, number, number] };
          editHistory.push({ label: "Move the effect", undo: () => editFx(from.id, { position: from.position, rotation: from.rotation }, null), redo: () => editFx(from.id, to, null) });
          return;
        }
        if (from.which === "effect") {
          const { e, kind } = from, to = effectPlace(e, kind);
          if (same(from.offset, to.offset) && same(from.rotation, to.rotation)) return;
          editHistory.push({
            label: kind === "hat" ? "Move the unusual effect" : "Move the taunt effect",
            undo: () => { if (entities.includes(e)) setEffectPlace(e, kind, from.offset, from.rotation); },
            redo: () => { if (entities.includes(e)) setEffectPlace(e, kind, to.offset, to.rotation); },
          });
        } else {
          const to = qcFinder.place();
          if (same(from.position, to.position) && same(from.rotation, to.rotation)) return;
          editHistory.push({ label: "Move the attachment", undo: () => qcFinder.restore(from.position, from.rotation), redo: () => qcFinder.restore(to.position, to.rotation) });
        }
      };
      // (only the other team is hurt, as mp_friendlyfire 0 has it; Play mode's Friendly fire setting lets teammates be hurt too)
      viewer.canHurt = (attacker, victim) => {
        if (settings().playFriendlyFire) return true;
        const a = entities.find((x) => x.actor === attacker), b = entities.find((x) => x.actor === victim);
        return !a || !b || a.team !== b.team;
      };
      // (the hats and the like that fall off a player who dies)
      void loadItemDb().then((db) => { if (viewer) viewer.droppingItems = new Set(db.items.filter((i) => i.drops).map((i) => i.id)); }).catch(() => {});
      // (and the weapon in his hand: CTFPlayer::DropAmmoPack drops it unless its script says DontDrop: the PDAs, the watches, the
      // sappers and builders, the action items: the weapons of the pda, pda2, building and action slots)
      if (viewer) viewer.droppingWeapon = (actor) => {
        const x = entities.find((n) => n.actor === actor);
        const held = x?.held;
        if (!x || !held || held.worn || !CLASSES.some(([, , g]) => g === gameClassOf(x.cls))) return null;
        if (["pda", "pda2", "building", "action"].includes(held.slot.toLowerCase())) return null;
        return held.id;
      };
      viewer.setSelectionOutline(document.getElementById("hudOutline")?.classList.contains("on") ?? true);
      // a prop dragged out of the browser, or an entry of the Add menu, dropped on the view is put where it is dropped; while it is
      // dragged over the view a see-through ghost of it shows where that is
      const ghost = new PlacementGhost();
      viewer.scene.add(ghost.group);
      /** What is being dragged (read when the drag starts: a drag's data cannot be read while it moves). */
      let dragged: { model: string; onLowest: boolean; scale?: number } | null = null;
      const dragModel = (dt: DataTransfer): { model: string; onLowest: boolean; scale?: number } | null => {
        const prop = dt.getData(PROP_DRAG_TYPE);
        if (prop) return { model: prop, onLowest: true };
        const add = dt.getData(ADD_DRAG_TYPE);
        if (add === "character") return { model: classPath(addedClass()), onLowest: false };
        if (add.startsWith("building:")) return { model: classPath(buildingKeyCls(add.slice(9) as BuildingKey)), onLowest: false, scale: add === "building:minisentry" ? MINI_SENTRY_SCALE : 1 };
        if (add.startsWith("robot:") && ROBOTS[add.slice(6)]) return { model: classPath(add.slice(6)), onLowest: false, scale: ROBOTS[add.slice(6)].giant ? GIANT_SCALE : 1 };
        const boss = add.startsWith("boss:") ? BOSSES[add.slice(5)] : undefined;
        if (boss) {
          if (boss.map) void mountMap(boss.map).catch(() => undefined);
          return { model: `models/${boss.model}.mdl`, onLowest: !!boss.floats, scale: boss.scale ?? 1 };
        }
        return null;
      };
      // (an effect dragged out of the Particles panel: the effect itself plays where it would be put, its ghost)
      let draggedFx: string | null = null;
      const hideFxGhost = () => { if (fxGhost) { fxGhost = null; syncFx(); } };
      document.addEventListener("dragstart", (ev) => {
        dragged = ev.dataTransfer ? dragModel(ev.dataTransfer) : null;
        draggedFx = ev.dataTransfer?.getData(EFFECT_DRAG_TYPE) || null;
      });
      document.addEventListener("dragend", () => { dragged = null; draggedFx = null; ghost.hide(); hideFxGhost(); });
      const ours = (dt: DataTransfer | null) => !!dt && (dt.types.includes(PROP_DRAG_TYPE) || dt.types.includes(ADD_DRAG_TYPE) || dt.types.includes(EFFECT_DRAG_TYPE));
      els.wrap.addEventListener("dragover", (ev) => {
        if (!ours(ev.dataTransfer)) return;
        ev.preventDefault();
        ev.dataTransfer!.dropEffect = "copy";
        const point = viewer?.floorPointAt(ev.clientX, ev.clientY) ?? null;
        if (draggedFx) {
          // (a marker on the ground where it goes, and the effect itself playing there)
          ghost.showMarker(point);
          if (!point || sceneFx.length >= MAX_PLACED_EFFECTS) { hideFxGhost(); return; }
          const position: [number, number, number] = [+point.x.toFixed(2), +point.y.toFixed(2), +point.z.toFixed(2)];
          const same = fxGhost?.system === draggedFx;
          fxGhost = { id: FX_GHOST, name: draggedFx, system: draggedFx, position, rotation: [0, 0, 0], scale: 1, speed: 1, loop: true };
          // (moved: only its place changes, it keeps playing)
          if (same) viewer?.placedEffects.sync([...sceneFx, fxGhost]); else syncFx();
          return;
        }
        void ghost.show(dragged?.model ?? null, point, dragged?.onLowest, dragged?.scale);
      });
      els.wrap.addEventListener("dragleave", (ev) => {
        if (!els.wrap.contains(ev.relatedTarget as Node | null)) { ghost.hide(); hideFxGhost(); }
      });
      els.wrap.addEventListener("drop", (ev) => {
        ghost.hide();
        const at = { clientX: ev.clientX, clientY: ev.clientY };
        const fx = ev.dataTransfer?.getData(EFFECT_DRAG_TYPE);
        if (fx) {
          ev.preventDefault();
          const where = fxGhost?.position;
          fxGhost = null;
          const point = viewer?.floorPointAt(ev.clientX, ev.clientY);
          placeEffect(fx, where ?? (point ? [point.x, point.y, point.z] : undefined));
          return;
        }
        const path = ev.dataTransfer?.getData(PROP_DRAG_TYPE);
        if (path) {
          ev.preventDefault();
          void addProp(path, at);
          return;
        }
        const add = ev.dataTransfer?.getData(ADD_DRAG_TYPE);
        if (!add) return;
        ev.preventDefault();
        if (add === "character") void addEntity(false, true, false, at);
        else if (add.startsWith("building:")) void addBuilding(add.slice(9) as BuildingKey, at);
        else if (add.startsWith("robot:") && ROBOTS[add.slice(6)]) void addRobot(add.slice(6), at);
        else if (add.startsWith("boss:") && BOSSES[add.slice(5)]) void addBoss(add.slice(5), at);
      });
      const boxButton = document.getElementById("boxSelect") as HTMLButtonElement;
      boxButton.innerHTML = svgIcon("squareDashedMousePointer");
      boxTool = createBoxSelect<Actor>({
        canvas: viewer.renderer.domElement,
        wrap: els.wrap,
        button: boxButton,
        inBox: (box) => viewer!.boxHits(box),
        atPoint: (x, y) => viewer!.pointHits(x, y),
        apply: applyBox,
        allowed: () => !play?.active && !viewer?.rig.active && !viewer?.modalActive && !viewer?.gizmoHot,
      });
      // dev builds: a handle for inspecting the scene from the console
      if (import.meta.env.DEV) (window as unknown as { __workbench: unknown }).__workbench = { viewer, entities, models };
      faceRig = new FaceRig(viewer, viewer.renderer.domElement, viewer.scene, els.wrap, { get: (n) => flex.get(n), set: (list) => flex.setMany(list) });
      faceRig.mirror = faceMirrorBox.checked;
      viewer.faceRig = faceRig;
      syncFaceRig();
      viewer.onConditionsChanged = (actor) => { if (selected?.actor === actor) renderConditions(); };
      viewer.cameras.onChange = () => {
        renderCameraUi();
        renderEntities();
        applyGizmoParts();
      };
      void loadUnusualCatalog();
      viewer.onUnusualError = (actor, error) => {
        const entity = entities.find((e) => e.actor === actor);
        if (!entity) return;
        entity.unusualError = `Could not preview effects: ${String(error)}. Try Restart effects.`;
        if (entity === selected) syncUnusuals();
        console.error("Native unusual effect", error);
      };
      viewer.gridVisible = gridOn;
      viewer.lightIndicators = lightsOn;
      const nav = createNavGizmo(els.wrap, {
        camera: viewer.camera,
        viewDir: () => viewer?.viewDir() ?? new THREE.Vector3(0, 0, 1),
        snapTo: (dir) => viewer?.snapView(dir),
        orbitBy: (dx, dy) => viewer?.orbitBy(dx, dy),
        zoomBy: (f) => viewer?.zoomBy(f),
        panBy: (dx, dy) => viewer?.panBy(dx, dy),
        toggleProjection: () => viewer?.toggleProjection(),
        isOrthographic: () => viewer?.camera.isOrthographicCamera ?? false,
        cameraCount: () => viewer?.cameras.cameras.length ?? 0,
        cameraActive: () => !!viewer?.cameras.active,

        toggleCamera: () => {
          const rig = viewer?.cameras;
          if (rig?.active) lookThroughCamera(rig.active, false);
          else { const id = lastCamera(); if (id) lookThroughCamera(id, false); }
        },
      });
      viewer.onPostRender = nav.update;
      viewer.rig.setGizmoParts(gizmoParts);
      viewer.blenderRig.setGizmoParts(gizmoParts);
      viewer.setEntityGizmoParts(characterGizmoParts);
      viewer.setGizmoSpace(gizmoLocal);
      viewer.setShading(shading);
      viewer.setVisDev(visDev);
      applyViewSettings(viewer);
      viewer.onLightChange = l => { syncSliders(l); applyGizmoParts(); };
      viewer.onPointLightChange = (l) => {
        setPointControls(l);
        applyPoint();
      };
      viewer.onFrame = anim.onFrame;
      viewer.onTransformHints = showTransformHints;
      viewer.onPoseEnded = syncPoseUi;
      viewer.rig.onSelect = () => syncPoseUi();
      viewer.rig.onEdit = () => {
        els.pose.hud.undo.disabled = !selected?.actor.canUndo;
        els.pose.hud.redo.disabled = !selected?.actor.canRedo;
      };
      viewer.blenderRig.onSelect = () => syncPoseUi();
      viewer.blenderRig.onEdit = () => {
        els.pose.hud.undo.disabled = !selected?.actor.canUndo;
        els.pose.hud.redo.disabled = !selected?.actor.canRedo;
        rigControls?.refresh();
      };
      viewer.blenderRig.onModal = (text) => {
        els.pose.hud.status.textContent = text ?? "";
        if (text === null) syncPoseUi();
      };
      viewer.rig.onModal = (text) => {
        // the G / R transform's hint, over the view (nothing when it ends)
        els.pose.hud.status.textContent = text ?? "";
        if (text === null) syncPoseUi();
      };
      viewer.rig.eyeAngles = () => ({ upDown: flex.get("eyes_updown"), rightLeft: flex.get("eyes_rightleft") });
      viewer.rig.onEyeAim = (upDown, rightLeft) => {
        flex.set("eyes_updown", upDown);
        flex.set("eyes_rightleft", rightLeft);
      };
      // a click on a camera or a light in the view: the gizmo goes to it
      viewer.onPickTarget = ({ kind, id }, additive) => {
        nothingSelected = false;
        if (additive) { shiftPick({ kind, id }); return; }
        multi = new Set();
        selLights = new Set(kind === "light" ? [id] : []);
        selCameras = new Set(kind === "camera" ? [id] : []);
        propsKind = kind;
        if (kind === "camera") {
          propsCamera = id;
          renderCameraUi.select(id);
        }
        gizmoToTarget(kind, id);
        renderEntities();
      };
      // the "Following" chip: shown while the view keeps on a character (double click or "."), with a button to let go
      const followChip = document.getElementById("viewFollow");
      if (followChip) {
        followChip.querySelector<HTMLButtonElement>(".followStop")!.onclick = () => viewer?.stopFollowing();
        const modeBtn = followChip.querySelector<HTMLButtonElement>(".followMode")!;
        modeBtn.onclick = () => viewer?.setFollowMode(nextFollowMode(viewer.following?.mode, !!play?.active));
        // in first person the animation panel shows the hands' animations (and their settings above them); back to the character's after
        viewer.onViewmodelShown = (shown) => {
          vmRowSync();
          void refreshViewmodel(); // (its weapon's effect on or off with it)
          if (shown) anim.show(vmAnim, viewer!.viewmodelActor());
          else if (selected) anim.show(selected.anim, selected.actor);
        };
        viewer.onFollowChange = (actor, mode) => {
          // (in Play mode: how the player is followed, for the next time)
          if (play && (!actor || actor === playActor)) {
            playFollowMode = actor && mode !== "static" ? mode : null;
            try { localStorage.setItem("tf2workbench.playFollow", playFollowMode ?? ""); } catch { /* not kept */ }
          }
          const e = actor ? entities.find((x) => x.actor === actor) : null;
          // (only in Play mode: outside it, following is the view's own business, with the outliner's label for it)
          followChip.hidden = !e || (!play && mode !== "first");
          // (the first-person settings are there all the while the view is in first person: the hands can be put back from them)
          vmRow.hidden = !e || mode !== "first";
          if (!vmRow.hidden) vmRowSync();
          void refreshViewmodel();
          if (e) followChip.querySelector(".followName")!.textContent = e.name || classLabelOf(e.cls);
          modeBtn.textContent = mode === "first" ? "First person" : mode === "behind" ? "Third person" : "Static";
          // (the field of view slider: the camera behind a character has its own, the view's comes back after it)
          els.fov.value = String(Math.round(viewer!.fovSetting));
          syncFov();
          modeBtn.title = mode === "first" ? "First-person camera: the character's own eyes, looking where it aims in Play mode. Click: keep the camera turned as it is instead (static)" : mode === "behind" ? "Third-person camera behind the character. Click: the character's own eyes instead (first person)" : "The camera keeps its angle and moves with the character. Click: follow in third person instead (behind it)";
          renderEntities(); // (the outliner's follow label)
          syncPlayHints();
        };
      }
      viewer.onPick = (actor, hit, additive, at) => {
        const e = entities.find((x) => x.actor === actor);
        if (additive) {
          if (e) shiftPick({ kind: "character", id: String(e.id) });
          return;
        }
        const before = pickedMapProp;
        pickMapProp(null);
        if (before === null) lastPropClick = null;
        if (!e) {
          deselectAll();
          // a prop of the map: outlined, as what the view's right-click menu can make movable; clicked again in the same place, the
          // prop behind it (one prop in the way of another: each click goes one further, then back to the front one)
          if (at) {
            const under = mapPropsAt(at.x, at.y);
            const again = lastPropClick && Math.hypot(at.x - lastPropClick.x, at.y - lastPropClick.y) <= 6 ? under.indexOf(lastPropClick.n) : -1;
            const n = again >= 0 ? under[(again + 1) % under.length] : (under[0] ?? null);
            lastPropClick = n === null ? null : { x: at.x, y: at.y, n };
            pickMapProp(n);
          }
          return;
        }
        if (e) {
          selectEntity(e);
          // the gizmo goes to the character that was clicked, from the character, camera or light that had it (nothing shows if nothing had it)
          if (gizmoWanted()) {
            gizmoOnCharacter(e);
            restoreArmed();
            renderEntities();
          }
          viewer?.flash(e.actor, hit?.item ?? null); // show which one was hit (a cosmetic on its own when that is what was clicked)
          // (a cosmetic or weapon clicked is selected itself: the properties show its settings, its row in the outliner is lit)
          const clicked = hit?.item != null ? outlinerItems(e).find((it) => Number(it.id) === hit.item) : undefined;
          if (clicked) selectOutlinerItem(e.id, clicked, false);
          // the Textures panel shows what was clicked: the cosmetic, or the character itself
          refreshTextures();
          texPreview?.focus(hit?.item != null ? `item:${hit.item}` : "character");
          // a click on a cosmetic opens its paint chart, in the view's bottom left corner (out of the way of the model and its menus)
          // (the held weapon: its options, its war paint, killstreak and Festivizer)
          // (one that is now selected has them in its properties instead)
          if (clicked) { /* its options are in the Properties panel */ }
          else if (hit?.item != null && hit.item === e.held?.id) openWeaponOptions(e.held, { corner: els.wrap.getBoundingClientRect() });
          else if (hit?.item != null) itemsUi.openPaint(hit.item, hit.x + 10, hit.y + 10, false, els.wrap.getBoundingClientRect());
        }
      };
      applySliders();
      applyPoint();
      viewer.setFov(+els.fov.value);
      // (the field of view slider edits the camera behind a followed character's own while it is in use: that is a setting)
      viewer.onBehindFov = (d) => { if (d !== settings().behindFov) void updateSetting("behindFov", d).catch(() => {}); };
      viewer.onFirstFov = (d) => { if (d !== settings().firstPersonFov) void updateSetting("firstPersonFov", d).catch(() => {}); };
      pushPost();
      void applySky().catch(() => {});
      void applyReflection().catch(() => {});
      viewer.setGround(ground);
      viewer.setWeather(weather);
      viewer.setBackdropColor(bgInput.value);
      viewer.setWorldBackdrop(worldBackdrop);
      viewer.setSpacing(+els.entities.spacing.value);
      viewer.setWireframe(els.wire.checked);
      viewer.setJiggle(els.jiggle.checked);
      renderCameraUi();
    }
    return viewer;
  }

  /** Loads a character's class model and starts its default animation. */
  async function show(e: Entity, cls: string, preset?: AnimPreset) {
    e.cls = cls;
    // (a zombie's model is packed in a map: mounted first, a scene with one opened too)
    const packedIn = robotOf(cls)?.map;
    if (packedIn) await mountMap(packedIn).catch((err) => { els.info.textContent = `${classLabelOf(cls)} is in maps/${packedIn}.bsp, which could not be read:\n${String(err)}`; });
    warmPlay(e);
    // the height of its eyes, as the game has it (the first-person camera's: still, whatever the body does)
    e.actor.viewHeight = isBuildingCls(cls) ? null : CLASS_VIEW_HEIGHT[gameClassOf(cls)] ?? null;
    // the Spy smokes by default: a character that becomes a Spy lights the cigarette (once for the class: it can be put out in the effects)
    const game = gameClassOf(cls);
    const becameSpy = game === "spy" && e.classSeen !== "spy";
    e.classSeen = game;
    if (becameSpy && !e.actor.conditions.cig) {
      ensureViewer().setConditions(e.actor, { ...e.actor.conditions, cig: true });
      void syncConditions(e);
      void applyUnusuals(e);
    }
    // an effect of one class (the Spy's cigarette) ends when the character becomes another
    const left = CONDITION_KEYS.filter((k) => e.actor.conditions[k] && CONDITION_CLASS[k] && CONDITION_CLASS[k] !== gameClassOf(cls));
    if (left.length && viewer) {
      viewer.setConditions(e.actor, { ...e.actor.conditions, ...Object.fromEntries(left.map((k) => [k, false])) });
      void syncConditions(e);
      if (left.includes("cig")) void applyUnusuals(e);
    }
    if (e === selected) renderConditions(); // some effects are the toggles of one class
    // (an NPC's own standing sequence first: the general default would put a model with an "idle" of one frame, the seal, in that)
    if (isBuildingCls(cls)) preset = { ...preset, seqName: preset?.seqName ?? (bossOf(cls)?.sequence || defaultBuildingSequence(cls) || "") };
    if (!preset && e.actor.inspectOnly) preset = { seqName: "ref" }; // an item opened alone stays in the reference pose on every class
    const token = ++e.showToken;
    const path = modelPath(e, cls);
    let data = models.get(path);
    let missingModel = false;
    if (!data) {
      if (e === selected) els.info.textContent = `Loading ${path}…`;
      try {
        // a boss only a map has (Saxton Hale) is read from that map's packed files
        const map = bossOf(cls)?.map ?? objectiveMapOf(path);
        if (map) await mountMap(map);
        data = parsePayload(await loadModel(path));
        models.set(path, data);
      } catch (err) {
        if (e === selected) els.info.textContent = `Failed to load ${path}:\n${String(err)}\nDrawn as the ERROR model in its place.`;
        // the engine's ERROR model in its place, as the game draws a model it cannot find (not kept under the path: tried again next time)
        const error = await errorModel();
        if (!error) return;
        data = error;
        missingModel = true;
      }
    }
    // a merc with a body of its own still has its class's model at hand: the items are fitted, posed and grouped by the class's skeleton
    const classModel = classPath(cls);
    if (e.body && classModel !== path && !models.has(classModel)) {
      try { models.set(classModel, parsePayload(await loadModel(classModel))); } catch { /* (the body alone is drawn) */ }
    }
    await ensureClassMaterials(e, data);
    await ensureGroupMaterials(e, { ...e.bodyItems, ...Object.fromEntries(e.bodyManual) }); // the models body groups switch on, from a restored scene
    if (token !== e.showToken || !entities.includes(e)) return; // a newer selection superseded this one
    const v = ensureViewer();
    try {
      e.actor.setSkin(bodySkin(e));
      e.actor.setBodyPaint(tintRgb(e));
      v.setModel(e.actor, data, materials);
      void applyClassLod(e);
      void syncConditions(e);
      void v.setModelEffects(e.actor, true, robotOf(e.cls)?.wears ?? []); // (its keyvalues' particles: a zombie's eye flares)
      if (e === selected) flex.attach(data);
      else e.actor.setFlexControllers(flexGlobalsFor(data, e.flex));
    } catch (err) {
      console.error(err);
      els.anim.frameLabel.textContent = `render error: ${err instanceof Error ? err.stack ?? err.message : String(err)}`;
      return;
    }
    // a prop that has several skins says which it wears in the outliner (known now that the model is)
    if (skinsOf(e) > 1) renderEntities();
    if (e === selected) {
      if (!missingModel) els.info.textContent = "";
      syncSkins();
      syncPropExtras();
      renderBodygroups();
      bodyPicker?.sync();
      refreshTextures();
    }
    // the item being built is shown on the model that is now there
    if (compilerOn && e === selected) compiler.selectionChanged();
    // A fresh class starts on its default sequence; a held weapon then picks its own.
    await anim.attach(e.actor, e.anim, missingModel ? ERROR_MODEL : path, preset ? { seq: preset.seq, seqName: preset.seqName, encoded: preset.encoded } : undefined);
    if (token !== e.showToken || !entities.includes(e)) return;
    // the clock goes on where it was at once (not after the loadout below: frames of the sequence's start would show in between)
    const resumed = preset?.playback?.();
    if (resumed) Object.assign(e.actor.playback, { time: resumed.time, speed: resumed.speed, loopAll: resumed.loopAll, playing: resumed.playing });
    if (isBuildingCls(e.cls)) {
      // no loadout, weapon or unusuals; a restored scene resumes its clock
      const from = preset?.playback?.();
      if (from) Object.assign(e.actor.playback, { time: from.time, speed: from.speed, loopAll: from.loopAll, playing: from.playing });
      applyBuildingFx(e, !preset?.playback);
      // what the game attaches to a boss, and the weapon an NPC holds for its sequence
      if (bossOf(e.cls)?.attached || npcWeaponOf(e) || e.npcWeapon) void applyLoadout(e, []);
      if (e === selected) {
        anim.show(e.anim, e.actor);
        renderBuildingPanel();
      }
      return;
    }
    // Loadouts can attach a Workshop taunt animation. Restore custom poses only
    // after that work finishes, so a later bake cannot replace the saved pose.
    if (e === selected) {
      await itemsUi.onClassChanged();
      if (token !== e.showToken || !entities.includes(e)) return;
      if (e === selected) await weapons.onClassChanged();
    } else {
      await applyLoadout(e, e.applied);
    }
    if (token !== e.showToken || !entities.includes(e)) return;
    if (!preset) {
      playWeaponAnimation(e, e.held);
      await applyUnusuals(e);
      return;
    }
    // a copy runs in step with the original; a restored scene resumes its clock
    const from = preset.playback?.();
    if (from) {
      const to = e.actor.playback;
      to.time = from.time;
      to.speed = from.speed;
      to.loopAll = from.loopAll;
      to.playing = from.playing;
    }
    if (e.actor.inspectOnly && !from) e.actor.playback.playing = false; // an item opened alone starts paused
    const posed = preset.pose ? posedFromScene(e, preset.pose) : undefined;
    if (posed) {
      // Background actors keep their pose without taking over the visible rig.
      if (preset.pose?.editing !== false && e === selected) v.usePose(e.actor, posed);
      else {
        e.actor.usePose(posed);
        if (preset.pose?.editing === false) e.actor.endPose();
      }
    }
    if (e === selected) {
      anim.show(e.anim, e.actor);
      syncPoseUi();
    }
    await applyUnusuals(e);
  }

  // --- the list of characters ----------------------------------------------------------------------------------

  /**
   * A character has one action item (the action slot holds one: a canteen, the Duck Badge, the Secret Diary, the ConTracker, or the
   * Grappling Hook): `keep` is the one just put on; any other comes off (a worn one, a held one, a workshop canteen worn as a cosmetic).
   */
  function oneActionItem(e: Entity, keep: ItemInfo) {
    const cls = gameClassOf(e.cls);
    const shown = e === selected && !uiStale;
    let items = shown ? itemsUi.getState() : e.items;
    let worn = shown ? weapons.getWorn() : e.wornWeapons;
    let held = shown ? weapons.getHeld() : e.held;
    let changed = false;
    for (const x of items.loadout) if (isCanteen(e, x.item) && x.item.id !== keep.id) { items = itemsUi.toggleFor(items, x.item, false, cls); changed = true; }
    const kept = worn.filter((w) => w.slot !== "action" || w.id === keep.id);
    if (kept.length !== worn.length) { worn = kept; changed = true; }
    if (held && held.slot === "action" && held.id !== keep.id) { held = null; changed = true; }
    if (!changed) return;
    e.items = items;
    e.wornWeapons = worn;
    e.held = held;
    if (shown) { itemsUi.load(items); weapons.loadWorn(worn); weapons.load(held); }
    void applyLoadout(e, items.loadout.filter((x) => itemUsableBy(x.item, cls)));
  }

  /** Saves what the panels show into the character they were editing. */
  /**
   * The panels (the items, the weapons, the face) still show another character than the selected one: a quiet switch between promo
   * scenes left them as they were (see promoQuiet), to be brought up to date when a scene is shown (syncStaleUi).
   */
  let uiStale = false;
  /**
   * Keeps what the panels show as the character's own. Not while they are stale: they show another character then (the one of the scene
   * left), and its items would be written into this one (a scene saved by the autosave in the middle of a promo, which dressed a BLU
   * Heavy in what a line-up's Heavy wore): the character's own state stands.
   */
  function saveUi(e: Entity) {
    if (uiStale && e === selected) return;
    e.items = itemsUi.getState();
    e.held = weapons.getHeld();
    e.wornWeapons = weapons.getWorn();
    e.flex = e.face?.showing() && e.heldFlex ? e.heldFlex : flex.state();
  }

  // --- body groups: which model each part of the character shows ---------------------------------------------------

  const bodyBox = document.getElementById("bodyGroups") as HTMLElement | null;
  const bodyReset = document.getElementById("bodyReset") as HTMLButtonElement | null;
  const bodyAll = document.getElementById("bodyAll") as HTMLButtonElement | null;
  const bodyNone = document.getElementById("bodyNone") as HTMLButtonElement | null;

  /** One drop-down per body part that has more than one model, showing what is set (by hand, else by a cosmetic, else the default). */
  /**
   * The character's parts, one list: each part that can be drawn or not (a checkbox), with the model's own switch beside it when the
   * part is one of the model's bodygroups (the stepper: which of its models shows). The model's bodygroups are the left column, in bold,
   * and the parts that are only drawn or not (the hide groups) the right one.
   */
  /** Whether a model (a prop's, an NPC's, a building's) has bodygroups to switch: a part with more than one model. */
  function hasModelBodygroups(e: Entity | null): boolean {
    const data = e ? models.get(classPath(e.cls)) : null;
    return !!data?.bodyParts.some((bp) => bp.models.length > 1);
  }

  function renderBodygroups() {
    if (iconTab && activeTab === iconTab) renderIconParts(); // the studio's own list of the parts
    if (!bodyBox) return;
    // (a prop's or an NPC's: shown once its model, which may have come since the panel was drawn, has bodygroups)
    const block = document.getElementById("bodyBlock");
    if (block && selected && isBuildingCls(selected.cls)) block.hidden = !hasModelBodygroups(selected);
    bodyBox.replaceChildren();
    const e = selected;
    const data = e ? models.get(modelPath(e)) : null;
    const parts = new Map((data?.bodyParts ?? []).filter((bp) => bp.models.length > 1).map((bp) => [bp.name.toLowerCase(), bp] as const));
    const groups = e?.actor.bodyGroups ?? [];
    if (bodyReset) bodyReset.disabled = !e || e.bodyManual.size === 0;
    for (const b of [bodyAll, bodyNone]) if (b) b.disabled = !e || groups.length === 0;
    if (!e || !data || (parts.size === 0 && groups.length === 0)) {
      const none = document.createElement("div");
      none.className = "dim hint";
      none.textContent = data ? "This model has no bodygroups." : "";
      bodyBox.appendChild(none);
      return;
    }
    const column = (title: string) => {
      const col = document.createElement("div");
      col.className = "bgCol";
      col.title = title;
      return col;
    };
    const left = column("The model's own bodygroups: which of their models shows (the arrows), and whether they are drawn"), right = column("The parts of the body that can be hidden");
    const shown = e.actor.visibleRegions;
    const all = () => new Set(shown.has("*") ? groups.map((g) => g.id) : shown);
    const row = (into: HTMLElement, text: string, title: string, group: BodyGroup | null, bp: { name: string; models: unknown[] } | null, bold: boolean) => {
      const label = document.createElement("label");
      label.className = "bgRow" + (bold ? " valve" : "");
      label.title = title;
      if (group) {
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = shown.has("*") || shown.has(group.id);
        check.onchange = () => {
          const next = all();
          if (check.checked) next.add(group.id); else next.delete(group.id);
          e.actor.setVisibleRegions(next);
          renderBodygroups();
        };
        label.appendChild(check);
      } else {
        const pad = document.createElement("span");
        pad.className = "bgPad";
        label.appendChild(pad);
      }
      label.append(text);
      const cell = document.createElement("div");
      if (bp) {
        const key = bp.name.toLowerCase();
        const count = bp.models.length;
        const manual = e.bodyManual.get(key);
        const current = Math.min(Math.max(0, manual ?? e.bodyItems[key] ?? e.bodyItems[bp.name] ?? 0), count - 1);
        cell.className = "stepper" + (manual !== undefined ? " manual" : "");
        cell.title = `Which of its ${count} models shows: ${manual !== undefined ? "set by hand" : key in e.bodyItems ? "set by a cosmetic" : "the default"}`;
        const step = (by: number) => {
          e.bodyManual.set(key, (current + by + count) % count);
          applyBodygroups(e);
          renderBodygroups();
        };
        const arrow = (text: string, by: number) => {
          const b = document.createElement("button");
          b.textContent = text;
          b.onclick = () => step(by);
          return b;
        };
        const value = document.createElement("span");
        value.textContent = String(current);
        cell.append(arrow("‹", -1), value, arrow("›", 1));
      }
      into.append(label, cell);
    };
    // the model's own bodygroups first (the parts of the same name, then the switches that are no part), then a line, then the rest
    const valve = groups.filter((g) => parts.has(g.id));
    for (const g of valve) row(left, g.label, g.id, g, parts.get(g.id)!, true);
    for (const bp of parts.values()) if (!valve.some((g) => g.id === bp.name.toLowerCase())) row(left, bp.name.replace(/_/g, " "), bp.name, null, bp, true);
    const rest = groups.filter((g) => !parts.has(g.id));
    for (const g of rest) row(right, g.label, g.id, g, null, false);
    // a model with only one kind has the one column, the whole width
    bodyBox.classList.toggle("twoCols", parts.size > 0 && rest.length > 0);
    if (parts.size) bodyBox.appendChild(left);
    if (rest.length) bodyBox.appendChild(right);
    // a Spy's disguise mask: the face of a class on it, as a disguised Spy's teammates see him
    if (gameClassOf(e.cls) === "spy") {
      const row = document.createElement("label");
      row.className = "spyMaskRow bgMask";
      row.title = "The disguise mask on the Spy's face, showing the class he is disguised as (as his own team sees him)";
      const name = document.createElement("span");
      name.textContent = "Mask";
      const pick = document.createElement("select");
      pick.append(new Option("None", ""), ...SPY_MASKS.map((c) => new Option(c[0].toUpperCase() + c.slice(1), c)));
      pick.value = e.spyMask ?? "";
      pick.onchange = () => {
        for (const t of entities.filter((x) => x === e || (multi.has(x.id) && gameClassOf(x.cls) === "spy"))) {
          t.spyMask = pick.value || null;
          void applyLoadout(t, t.applied);
        }
      };
      row.append(name, pick);
      bodyBox.appendChild(row);
    }
  }

  async function applyBodygroups(e: Entity) {
    const merged = { ...e.bodyItems, ...Object.fromEntries(e.bodyManual) };
    await ensureGroupMaterials(e, merged); // the model a group switches on may bring materials that are not loaded yet
    e.actor.setBodygroups(merged);
  }
  if (bodyAll) bodyAll.onclick = () => { const e = selected; if (!e) return; e.actor.setVisibleRegions(new Set(e.actor.bodyGroups.map((g) => g.id))); e.actor.setHandMaskState(undefined); renderBodygroups(); };
  if (bodyNone) bodyNone.onclick = () => { const e = selected; if (!e) return; e.actor.setVisibleRegions(new Set()); renderBodygroups(); };
  if (bodyReset) {
    bodyReset.onclick = () => {
      const e = selected;
      if (!e) return;
      e.bodyManual.clear();
      applyBodygroups(e);
      renderBodygroups();
    };
  }

  // --- jiggle bones: a read-only look at the spring physics of a loaded model's jiggle bones, for studying -----------------------

  const jiggleBlock = document.getElementById("jiggleBlock") as HTMLElement | null;
  const jiggleList = document.getElementById("jiggleList") as HTMLElement | null;
  /** The jiggle bone whose visualizers and parameters are shown (by name, as the worn cosmetics name it); null when none is open. */
  let selectedJiggle: string | null = null;

  function clearJiggleDrawing() {
    viewer?.setBoneHelper(null, null);
    viewer?.setBoneAimHandle(null);
    viewer?.setBoneGizmo(null);
  }

  const degStr = (radians: number) => `${Math.round((radians * 180 / Math.PI) * 100) / 100}°`;
  const numStr = (v: number) => String(Math.round(v * 1000) / 1000);

  /** The read-only parameter readout under an open jiggle bone. Angles are shown in degrees; the solver-ignored fields are fenced off. */
  function jiggleDetails(params: JiggleParams): HTMLElement {
    const s = paramsToSetup(params);
    const wrap = document.createElement("div");
    wrap.className = "jiggleDetails";
    const row = (label: string, value: string, title?: string) => {
      const r = document.createElement("div");
      r.className = "cosRow";
      const a = document.createElement("span");
      a.textContent = label;
      const b = document.createElement("span");
      b.textContent = value;
      if (title) b.title = title;
      r.append(a, b);
      wrap.appendChild(r);
    };
    const head = (t: string) => {
      const h = document.createElement("div");
      h.className = "jiggleSub";
      h.textContent = t;
      wrap.appendChild(h);
    };
    row("Type", s.mode === "flexible" ? "Flexible" : "Rigid");
    row("Length", numStr(s.length));
    row("Tip mass", numStr(s.tipMass));
    if (s.mode === "flexible") {
      head("Flex");
      row("Yaw stiffness / damping", `${numStr(s.yawStiffness)} / ${numStr(s.yawDamping)}`);
      row("Pitch stiffness / damping", `${numStr(s.pitchStiffness)} / ${numStr(s.pitchDamping)}`);
      row("Length", s.allowLengthFlex ? `flex (along ${numStr(s.alongStiffness)} / ${numStr(s.alongDamping)})` : "fixed");
    }
    if (s.yaw.on || s.pitch.on || s.angle.on) {
      head("Constraints");
      if (s.yaw.on) row("Yaw range", `${degStr(params.minYaw)} … ${degStr(params.maxYaw)}`);
      if (s.pitch.on) row("Pitch range", `${degStr(params.minPitch)} … ${degStr(params.maxPitch)}`);
      if (s.angle.on) row("Angle limit", degStr(params.angleLimit));
    }
    if (s.baseSpring.on) {
      const b = s.baseSpring;
      head("Base spring");
      row("Mass / stiffness / damping", `${numStr(b.mass)} / ${numStr(b.stiffness)} / ${numStr(b.damping)}`);
      row("Left min / max", `${numStr(b.left.min)} … ${numStr(b.left.max)}`);
      row("Up min / max", `${numStr(b.up.min)} … ${numStr(b.up.max)}`);
      row("Forward min / max", `${numStr(b.forward.min)} … ${numStr(b.forward.max)}`);
    }
    if (s.boing.on) {
      const b = s.boing;
      head("Boing");
      row("Impact speed / angle", `${numStr(b.impactSpeed)} / ${numStr(b.impactAngle)}°`);
      row("Damping / frequency / amplitude", `${numStr(b.dampingRate)} / ${numStr(b.frequency)} / ${numStr(b.amplitude)}`);
    }
    // the four the Source solver never reads (the original MDL reader skipped them): kept apart so they don't read as live physics
    if (s.yaw.on || s.pitch.on) {
      head("Stored, not simulated");
      if (s.yaw.on) row("Yaw friction / bounce", `${numStr(s.yaw.friction)} / ${numStr(s.yaw.bounce)}`, "Carried in the model but ignored by the jiggle solver");
      if (s.pitch.on) row("Pitch friction / bounce", `${numStr(s.pitch.friction)} / ${numStr(s.pitch.bounce)}`, "Carried in the model but ignored by the jiggle solver");
    }
    return wrap;
  }

  /** Lists the selected character's jiggle bones and draws the open one's axes, spring and constraints (no editing gizmo). */
  function renderJiggles() {
    if (!jiggleBlock || !jiggleList) return;
    // the compiler drives the viewer's bone helper itself; stay out of its way while it is open
    if (compilerOn) return;
    const e = selected;
    const bones = e && propsKind === "character" && !isBuildingCls(e.cls) ? e.actor.simulatedJiggleBones() : [];
    if (selectedJiggle && !bones.some((b) => b.name === selectedJiggle)) selectedJiggle = null;
    jiggleBlock.hidden = bones.length === 0;
    jiggleList.replaceChildren();
    const open = bones.find((b) => b.name === selectedJiggle);
    if (open && e) {
      // the white-tip handle shows only while the bone is overridden (posed by hand); dragging it aims the bone, clamped to its limits, so
      // the handle stops at the cone. The helper (axes/limits) stays on the fixed goal as the reference, and drops its own rest tip so the
      // draggable handle is the only white sphere.
      const overridden = e.actor.boneOverridden(open.name);
      viewer?.setBoneHelper({ bone: open.name, setup: paramsToSetup(open.params), hideTip: overridden }, e.actor);
      viewer?.setBoneAimHandle(overridden ? {
        bone: open.name, actor: e.actor, length: paramsToSetup(open.params).length,
        onAim: (dir) => e.actor.setBoneAim(open.name, turnTowards(dir)),
      } : null);
    } else clearJiggleDrawing();
    if (bones.length) {
      const hint = document.createElement("div");
      hint.className = "dim hint";
      hint.textContent = "Select a bone to see its spring and limits. Tick “Override rotation (pose)” to pose it by hand: drag the white handle at the tip, and the aim stays within the bone’s limits. Play an animation to watch it jiggle and hit those limits on its own.";
      jiggleList.appendChild(hint);
    }
    for (const bone of bones) {
      const row = document.createElement("button");
      row.className = "jiggleRow" + (bone.name === selectedJiggle ? " on" : "");
      row.textContent = bone.name;
      row.title = bone.name;
      row.onclick = () => {
        selectedJiggle = selectedJiggle === bone.name ? null : bone.name;
        renderJiggles();
      };
      jiggleList.appendChild(row);
      if (bone.name === selectedJiggle) {
        jiggleList.appendChild(jiggleDetails(bone.params));
        const overridden = !!e && e.actor.boneOverridden(bone.name);
        const label = document.createElement("label");
        label.className = "jiggleOverride";
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = overridden;
        box.onchange = () => {
          if (!e) return;
          e.actor.setBoneOverride(bone.name, box.checked);
          renderJiggles();
        };
        label.append(box, document.createTextNode(" Override rotation (pose)"));
        jiggleList.appendChild(label);
        if (overridden) {
          const reset = document.createElement("button");
          reset.className = "jiggleReset";
          reset.textContent = "Reset aim";
          reset.title = "Return the bone to its rest orientation (still overridden)";
          reset.onclick = () => { e?.actor.setBoneAim(bone.name, null); renderJiggles(); };
          jiggleList.appendChild(reset);
        }
      }
    }
  }

  // --- effects: the conditions that change how a character looks (Jarate, Ubercharge, fire, ...) -------------------------------

  const condBox = document.getElementById("conditions") as HTMLElement | null;
  const condReset = document.getElementById("condReset") as HTMLButtonElement | null;

  /** One toggle per condition for the selected character; what the character is in right now (by hand or by Play mode) is what shows. */
  function renderConditions() {
    if (!condBox) return;
    condBox.replaceChildren();
    const e = selected;
    if (condReset) condReset.disabled = !e || !anyCondition(e.actor.conditions);
    if (!e) return;
    for (const key of CONDITION_KEYS) {
      const only = CONDITION_CLASS[key];
      if (only && gameClassOf(e.cls) !== only && !e.actor.conditions[key]) continue;
      const b = document.createElement("button");
      b.textContent = CONDITION_LABELS[key];
      b.classList.toggle("on", e.actor.conditions[key]);
      b.setAttribute("aria-pressed", String(e.actor.conditions[key]));
      b.onclick = () => setCondition(e, key, !e.actor.conditions[key]);
      condBox.appendChild(b);
    }
    // how far a cloaked Spy is gone: half way shows his outline, all the way leaves nothing
    if (e.actor.conditions.cloak) {
      const row = document.createElement("label");
      row.className = "cloakAmount";
      row.title = "How far the character is cloaked: the middle goes first, the outline last";
      const name = document.createElement("span");
      name.textContent = "Cloak";
      const range = document.createElement("input");
      range.type = "range";
      range.min = "0";
      range.max = "100";
      range.value = String(Math.round(e.actor.cloakAmount * 100));
      const value = document.createElement("span");
      value.className = "dim";
      value.textContent = `${range.value}%`;
      range.oninput = () => {
        value.textContent = `${range.value}%`;
        for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.actor.conditions.cloak))) t.actor.setCloakAmount(Number(range.value) / 100);
      };
      row.append(name, range, value);
      condBox.appendChild(row);
    }
  }

  /** Loads the Ubercharge materials when a character needs them, and starts or stops the particles of its conditions. */
  async function syncConditions(e: Entity) {
    const v = viewer;
    if (!v) return;
    if (e.actor.conditions.uber) {
      const paths = [0, 1].map((team) => `materials/${uberMaterialPath(team)}.vmt`);
      await loadMaterials(paths);
      if (!entities.includes(e)) return;
      e.actor.setUberMaterials(materials.get(paths[0]) ?? null, materials.get(paths[1]) ?? null);
    }
    v.syncConditionParticles(e.actor);
  }

  function setCondition(e: Entity, key: ConditionKey, on: boolean) {
    const v = ensureViewer();
    v.setConditions(e.actor, { ...e.actor.conditions, [key]: on });
    void syncConditions(e);
    if (key === "cig") void applyUnusuals(e); // the cigarette plays with the effects of what he wears
    if (e === selected) renderConditions();
  }
  if (condReset) {
    condReset.onclick = () => {
      const e = selected;
      if (!e) return;
      ensureViewer().setConditions(e.actor, parseConditions(null));
      void applyUnusuals(e);
      renderConditions();
    };
  }

  // --- level of detail: the selected character and everything it wears, at LOD 0, 1, 2 ... ---------------------------------------------

  const lodBox = document.getElementById("lodBar") as HTMLElement | null;
  /** Models read at a LOD other than 0, by path and LOD (the model at its own last LOD when it has fewer). */
  async function modelAtLod(path: string, lod: number): Promise<ModelData> {
    if (lod <= 0) { const base = models.get(path); if (base) return base; }
    const key = `${path}@${lod}`;
    let data = models.get(key);
    if (!data) {
      data = parsePayload(await loadModel(path, lod));
      models.set(key, data);
    }
    return data;
  }

  /** Draws the class of a character at its LOD (the cosmetics follow through applyLoadout). */
  /** studiohwdata_t::GetLODForMetric: the last LOD whose switch point the metric has reached. */
  const lodForMetric = (sw: number[] | undefined, metric: number) => {
    if (!sw || sw.length < 2) return 0;
    for (let i = 0; i < sw.length - 1; i++) if (sw[i + 1] > metric) return i;
    return sw.length - 1;
  };
  /** The LOD a model of a character is drawn at: by its own switch points for the character's distance (the World panel's LODs), else the one picked. */
  const lodOfModel = (e: Entity, base: ModelData | null | undefined) =>
    els.worldLods.checked && e.lodMetric != null ? lodForMetric(base?.lodSwitch, e.lodMetric) : e.lod;
  const classLodOf = (e: Entity) => lodOfModel(e, models.get(modelPath(e)));

  async function applyClassLod(e: Entity) {
    const path = modelPath(e);
    const lod = classLodOf(e);
    if (lod <= 0) { e.actor.setClassLod(null); if (e === selected) renderLod(); return; }
    try {
      const data = await modelAtLod(path, lod);
      await ensureClassMaterials(e, data);
      await ensureGroupMaterials(e, { ...e.bodyItems, ...Object.fromEntries(e.bodyManual) });
      if (classLodOf(e) === lod && entities.includes(e)) e.actor.setClassLod(data);
    } catch (err) {
      console.error("Could not read the LOD of", path, err);
    }
    if (e === selected) renderLod();
  }

  async function setEntityLod(e: Entity, lod: number) {
    if (e.lod === lod) return;
    e.lod = lod;
    renderLod();
    await applyClassLod(e);
    // the item being built shows its own LOD too
    if (compilerOn && e === selected) compiler.selectionChanged();
    await applyLoadout(e, e.applied);
  }

  /** The LOD buttons: as many as the selected class has (an item being built has three). */
  function renderLod() {
    if (!lodBox) return;
    lodBox.replaceChildren();
    const e = selected;
    const base = e ? models.get(modelPath(e)) : null;
    if (!e || !base) { lodBox.hidden = true; return; }
    const count = Math.max(base.lodCount, compilerOn ? 3 : 1);
    lodBox.hidden = count < 2;
    if (count < 2) return;
    const title = document.createElement("div");
    title.className = "lodTitle";
    title.textContent = "LOD";
    title.title = "Level of detail";
    const buttons = document.createElement("div");
    buttons.className = "lodButtons";
    for (let i = 0; i < count; i++) {
      const b = document.createElement("button");
      b.textContent = String(i);
      b.classList.toggle("on", Math.min(e.lod, count - 1) === i);
      b.title = i === 0 ? "The full model" : `LOD ${i}: what the game draws at a distance; the cosmetics follow`;
      b.onclick = () => void setEntityLod(e, i);
      buttons.appendChild(b);
    }
    lodBox.append(title, buttons);
  }

  // The character parts picker: which parts of the selected character are drawn.
  const bodyTools = document.getElementById("viewTools");
  const bodyPicker = bodyTools
    ? createBodyPicker(bodyTools, {
        get: () => selected?.actor.visibleRegions ?? new Set<string>(),
        groups: () => selected?.actor.bodyGroups ?? [],
        set: (parts) => selected?.actor.setVisibleRegions(parts),
        // the view's Hide triangles: whatever is under the shape, the merc's or a worn item's (each kept as the icon maker keeps them)
        beginSelect: () => (selected && viewer ? viewer.beginSelect(selected.actor, "all") : null),
        viewStamp: () => (viewer ? viewer.camera.matrixWorld.elements.join(",") + "," + viewer.camera.fov + "," + viewer.camera.aspect : ""),
        hasBoxMask: () => !!selected && (selected.actor.hasHandMask || selected.actor.hasItemMask),
        clearBoxMask: () => { selected?.actor.setHandMaskState(undefined); selected?.actor.clearItemMask(); },
      }, false)
    : null;

  // --- the textures of the character and its worn cosmetics (every map of each material) under the body groups; any can be replaced ---
  const texHost = document.getElementById("texView");
  const textureOverrides = new TextureOverrides((path, slot, data) => viewer?.mats.replaceTexture(path, slot, data));
  textureOverrides.onChange(() => { refreshTextures(); rememberMaterialEdits(); });
  /** The edits of the session, kept for the next start (see materialEditsStore.ts). */
  let savedEdits = loadMaterialEdits();
  /** The materials whose saved edits were looked at this run (the others' saved edits are kept as they are until they are loaded). */
  const restoredEdits = new Set<string>();
  function rememberMaterialEdits() {
    const untouched = (path: string) => !restoredEdits.has(path.toLowerCase());
    savedEdits = {
      textures: [
        ...savedEdits.textures.filter((t) => untouched(t.path)),
        ...textureOverrides.entries().map(([path, slot]) => ({ path, slot, file: textureOverrides.file(path, slot) ?? "" })).filter((t) => t.file),
      ],
      vmts: [...savedEdits.vmts.filter((v) => untouched(v.path)), ...vmtEdits.paths().map((path) => ({ path, text: vmtEdits.text(path) ?? "" }))],
    };
    saveMaterialEdits(savedEdits);
    markEditedItems();
  }
  /** The items wearing an edited material get their "!" (also the ones whose saved edits are not loaded this run). */
  function markEditedItems() {
    editedItems.setEdited([...savedEdits.textures.map((t) => t.path), ...savedEdits.vmts.map((v) => v.path)]);
  }
  markEditedItems();
  /**
   * Puts a material's saved edits back as it is loaded: its edited VMT, then its replaced maps (each image read again from where it was
   * picked). An edit that cannot be made any more (the file is gone, the text no longer parses) is left out and forgotten.
   */
  async function restoreMaterialEdits(path: string, data: MaterialData): Promise<MaterialData> {
    const saved = editsFor(savedEdits, path);
    if (!saved.vmt && !saved.textures.length) return data;
    restoredEdits.add(path.toLowerCase());
    let current = data;
    if (saved.vmt !== null) {
      try {
        const edited = parseMaterial(await materialFromText(path, saved.vmt));
        vmtEdits.set(path, saved.vmt, data, await gameVmtText(path));
        current = edited;
      } catch (error) { console.warn(`saved VMT of ${path} not used:`, error); }
    }
    for (const { slot, file } of saved.textures) {
      if (!current.textures[slot]) continue;
      try { textureOverrides.replace(current, slot, await decodeReplacement(await readTextureFile(file), file), file); }
      catch (error) { console.warn(`saved ${slot} of ${path} not used:`, error); }
    }
    return current;
  }
  const vmtEdits = new VmtEdits();
  const vmtTexts = new Map<string, Promise<string>>();
  // --- worn items' models swapped for the user's own files (the Textures panel's Model row, see modelSwaps.ts) ---
  let modelSwaps = loadModelSwaps();
  /** Each picked file as read (by file): a compiled model as it is, or a source model, fitted to each class that wears it. */
  const swapSources = new Map<string, Promise<{ compiled: ModelData } | { imported: ImportedModel }>>();
  /** The model drawn in place of a game model, for one class (by swapKey). */
  const swapBuilt = new Map<string, ModelData>();
  const swapKey = (path: string, cls: string) => `${path.toLowerCase()}|${cls}`;
  const swapOf = (path: string) => modelSwaps.find((s) => s.path.toLowerCase() === path.toLowerCase());
  function readSwap(file: string) {
    let source = swapSources.get(file);
    if (!source) {
      source = (async () => isCompiledModel(file)
        ? { compiled: parsePayload(await loadModelFile(file)) }
        : { imported: importModel(file, await readSourceFile(file)) })();
      source.catch(() => swapSources.delete(file));
      swapSources.set(file, source);
    }
    return source;
  }
  /** What a worn item's model is drawn as for a class when it is swapped (null: the game's). A swap whose file cannot be read is shown as the game's. */
  async function swappedModel(path: string, cls: string, original: ModelData): Promise<ModelData | null> {
    const swap = swapOf(path);
    if (!swap) return null;
    const key = swapKey(path, cls);
    const built = swapBuilt.get(key);
    if (built) return built;
    try {
      const source = await readSwap(swap.file);
      let data: ModelData;
      // (under the game's path: what is looked up of a worn model by its path, its body groups and the like, still finds it)
      if ("compiled" in source) data = { ...source.compiled, path };
      else {
        // fitted to the wearer's skeleton as the compiler's preview is, and worn in the item's own materials (its textures, its paint)
        const classData = models.get(classPath(cls));
        if (!classData) return null;
        data = buildPreviewModel(source.imported, classData, path, (m) => swapMaterials(original, m)).data;
      }
      if (swapOf(path) !== swap) return null; // (reset or swapped again meanwhile)
      swapBuilt.set(key, data);
      return data;
    } catch (error) {
      els.items.count.textContent = `Model swap not used (${swap.file}): ${error instanceof Error ? error.message : String(error)}`;
      return null;
    }
  }
  /** The model path of a worn item of the selected character ("item:<id>"), as it is drawn now. */
  function wornModelPath(id: string): string | null {
    const e = selected;
    if (!e || !id.startsWith("item:")) return null;
    const itemId = Number(id.slice(5));
    const worn = e.applied.find((w) => w.item.id === itemId);
    if (worn) return itemModelFor(worn.item, gameClassOf(e.cls), worn.style);
    // the held weapon: its model as drawn (a swap keeps the game's path)
    return e.actor.drawnModels().find((s) => s.itemId === itemId && !s.prop)?.data.path ?? null;
  }
  /** Draws again every character that wears a model, after its swap changed. */
  function redrawWearers(path: string) {
    const want = path.toLowerCase();
    for (const [k] of swapBuilt) if (k.startsWith(`${want}|`)) swapBuilt.delete(k);
    for (const e of entities) {
      const cls = gameClassOf(e.cls);
      if (e.applied.some((w) => itemModelFor(w.item, cls, w.style)?.toLowerCase() === want) || e.actor.drawnModels().some((s) => s.data.path.toLowerCase() === want)) void applyLoadout(e, e.applied);
    }
  }
  const modelSwapHooks = {
    file: (id: string) => { const path = wornModelPath(id); return path ? swapOf(path)?.file.split(/[\\/]/).pop() ?? null : null; },
    async replace(id: string) {
      const path = wornModelPath(id);
      if (!path) return false;
      const picked = await open({ multiple: false, directory: false, filters: [{ name: "Model", extensions: SWAP_EXTENSIONS }] });
      if (typeof picked !== "string") return false;
      swapSources.delete(picked); // (read again: it may have been rebuilt since)
      try { await readSwap(picked); }
      catch (error) {
        els.items.count.textContent = `Could not use ${picked}: ${error instanceof Error ? error.message : String(error)}`;
        return false;
      }
      modelSwaps = [...modelSwaps.filter((s) => s.path.toLowerCase() !== path.toLowerCase()), { path, file: picked }];
      saveModelSwaps(modelSwaps);
      redrawWearers(path);
      return true;
    },
    reset(id: string) {
      const path = wornModelPath(id);
      if (!path || !swapOf(path)) return;
      modelSwaps = modelSwaps.filter((s) => s.path.toLowerCase() !== path.toLowerCase());
      saveModelSwaps(modelSwaps);
      redrawWearers(path);
    },
  };
  const texPreview = texHost ? createTexturePreview(texHost, {
    model: modelSwapHooks,
    async replace(path, slot) {
      const material = materials.get(path);
      if (!material?.textures[slot]) return false;
      const picked = await open({ multiple: false, directory: false, filters: [{ name: "Image", extensions: REPLACEMENT_EXTENSIONS }] });
      if (typeof picked !== "string") return false;
      try {
        const image = await decodeReplacement(await readTextureFile(picked), picked);
        restoredEdits.add(path.toLowerCase());
        textureOverrides.replace(material, slot, image, picked); // (the whole path: it is read again at the next start)
        return true;
      } catch (error) {
        els.items.count.textContent = `Could not use ${picked}: ${error instanceof Error ? error.message : String(error)}`;
        return false;
      }
    },
    reset(path, slot) { restoredEdits.add(path.toLowerCase()); const material = materials.get(path); if (material) textureOverrides.reset(material, slot); },
    resetAll() {
      // (every saved replacement goes, also of the materials not loaded this run)
      savedEdits = { ...savedEdits, textures: [] };
      textureOverrides.resetAll((path) => materials.get(path));
      rememberMaterialEdits();
    },
    file: (path, slot) => textureOverrides.file(path, slot)?.split(/[\\/]/).pop() ?? null,
    count: () => textureOverrides.size,
    vmt: {
      async text(path) {
        return vmtEdits.text(path) ?? await gameVmtText(path);
      },
      async apply(path, text) {
        const current = materials.get(path);
        if (!current) return "the material is not loaded";
        let data: MaterialData;
        try { data = parseMaterial(await materialFromText(path, text)); }
        catch (error) { return error instanceof Error ? error.message : String(error); }
        vmtEdits.set(path, text, current, await gameVmtText(path));
        putMaterial(path, data);
        restoredEdits.add(path.toLowerCase());
        rememberMaterialEdits();
        return data.errors.length ? data.errors.join("; ") : null;
      },
      async reset(path) {
        const original = vmtEdits.take(path);
        if (original) putMaterial(path, original);
        restoredEdits.add(path.toLowerCase());
        rememberMaterialEdits();
        return gameVmtText(path);
      },
      edited: (path) => vmtEdits.edited(path),
    },
  }) : null;
  /** The game's own text of a material's VMT (read once). */
  function gameVmtText(path: string): Promise<string> {
    let text = vmtTexts.get(path.toLowerCase());
    if (!text) {
      text = readMaterialText(path);
      text.catch(() => vmtTexts.delete(path.toLowerCase()));
      vmtTexts.set(path.toLowerCase(), text);
    }
    return text;
  }
  /** Draws a material with new data everywhere it is drawn (an edited VMT, or the game's back): every character's meshes made from it. */
  function putMaterial(path: string, data: MaterialData) {
    // (the textures a replacement put in the old data go with the new one, so a replaced map stays replaced)
    for (const [p, slot] of textureOverrides.entries()) if (p.toLowerCase() === path.toLowerCase()) { const current = materials.get(path)?.textures[slot]; if (current && data.textures[slot]) data.textures[slot] = current; }
    materials.set(path, data);
    viewer?.mats.purge((p) => p.toLowerCase() === path.toLowerCase());
    for (const e of entities) e.actor.replaceMaterial(path, data);
    refreshTextures();
  }

  /** What a character or prop is called in lists: its own name, its class, or its model's file name. */
  function entityTitle(e: Entity): string {
    if (e.name) return e.name;
    const label = CLASSES.find(([, m]) => m === e.cls)?.[0];
    return label ?? e.cls.split(/[\\/]/).pop()?.replace(/\.mdl$/i, "") ?? e.cls;
  }

  function refreshTextures() {
    if (!texPreview) return;
    const items: PreviewItem[] = [];
    const counts: { name: string; tris: number; verts: number }[] = [];
    // every model in the scene: the selected character's first (its own, then what it wears and holds), then the other characters' and props'
    const listed = new Set<string>();
    const order = selected ? [selected, ...entities.filter((x) => x !== selected)] : [...entities];
    for (const e of order) {
      const own = e === selected;
      const prefix = own ? "" : `${entityTitle(e)} · `;
      // one model: its counts (the selected character's), and its materials with their textures and UVs; a model drawn the same way twice is listed once
      const add = (label: string, data: ModelData, materialOf: (m: ModelData["bodyParts"][number]["models"][number]["meshes"][number]) => string, lookup: (path: string) => MaterialData | null | undefined, id?: string, learn?: number) => {
        const firstPath = materialOf(data.bodyParts[0]?.models[0]?.meshes[0] ?? ({ material: "", materials: [] } as never));
        const key = `${data.path}|${firstPath}`;
        if (!own && listed.has(key)) return;
        listed.add(key);
        let tris = 0, verts = 0;
        for (const bp of data.bodyParts) for (const m of bp.models[0]?.meshes ?? []) {
          tris += m.indices.length / 3;
          verts += m.positions.length / 3;
        }
        if (own) counts.push({ name: label, tris, verts });
        label = prefix + label;
        id = own ? id : `ent:${entities.indexOf(e)}:${id ?? label}`;
        const seen = new Set<string>();
        const list: PreviewItem["materials"] = [];
        for (const bp of data.bodyParts) {
          for (const m of bp.models[0]?.meshes ?? []) {
            const p = materialOf(m);
            if (!m.indices.length) continue;
            const mat = lookup(p);
            if (!mat) continue;
            let entry = seen.has(p) ? list.find((x) => x.path === p) : undefined;
            if (!entry) {
              seen.add(p);
              entry = { path: p, textures: { ...mat.textures }, meshes: [] };
              list.push(entry);
            }
            entry.meshes.push({ uvs: m.uvs, indices: m.indices });
          }
        }
        if (list.length) items.push({ label, materials: list, id });
        if (learn !== undefined) editedItems.learn(learn, list.map((x) => x.path));
      };
      // the character itself (its skin of the team it is on, or its zombie skin)
      // (by the character's own class name: the Demoman's model is demo.mdl, not the game class's demoman.mdl)
      const classData = models.get(modelPath(e));
      if (classData) {
        const skin = e.zombie ? zombieFamily(classData.skinCount, e.team) ?? e.team : e.team;
        const kind = CLASSES.some(([, m]) => m === e.cls) ? "character" : isBuildingCls(e.cls) ? "building" : "prop";
        add(`${entityTitle(e)} (${kind})`, classData, (m) => m.materials[skin] ?? m.material, (p) => materials.get(p), "character");
      }
      // what it wears and holds, as drawn (cosmetics and their extra parts, the weapon, a taunt's prop), with the item each is of
      const named = new Map<number, ItemInfo>();
      for (const w of e.applied) named.set(w.item.id, w.item);
      if (e.held) named.set(e.held.id, e.held);
      const seenItem = new Set<number>();
      const preview = compilerPreview;
      for (const spec of e.actor.drawnModels()) {
        const file = spec.data.path.split(/[\\/]/).pop()?.replace(/\.mdl$/i, "") ?? "model";
        const materialOf = (m: ModelData["bodyParts"][number]["models"][number]["meshes"][number]) => spec.material ?? m.materials[spec.skin] ?? m.material;
        if (spec.itemId === TEMPORARY_ITEM && preview) {
          // the item being built in the compiler, while this character wears it (its materials are its own, not the game's)
          add(preview.name || "Compiler item", spec.data, materialOf, (p) => preview.materials.get(p) ?? materials.get(p));
          continue;
        }
        const item = spec.itemId !== undefined ? named.get(spec.itemId) : undefined;
        const part = spec.itemId !== undefined && seenItem.has(spec.itemId);
        if (spec.itemId !== undefined) seenItem.add(spec.itemId);
        const name = spec.prop ? `${item?.displayName ?? file} (taunt prop)` : item ? `${item.displayName}${part ? ` (${file})` : spec.weapon ? " (weapon)" : ""}` : file;
        // (an item's first model is the one its Model row swaps)
        add(name, spec.data, materialOf, (p) => materials.get(p), item && !part && !spec.prop ? `item:${item.id}` : `model:${spec.data.path}`, item?.id);
      }
    }
    texPreview.show(items);
    showCosmeticStats(counts);
  }

  /** The triangle and vertex counts of the worn cosmetics (the first model of each of their body parts), one line each and a total. */
  function showCosmeticStats(counts: { name: string; tris: number; verts: number }[]) {
    const box = document.getElementById("cosmeticStats");
    if (!box) return;
    box.replaceChildren();
    if (counts.length === 0) return;
    const head = document.createElement("h3");
    head.textContent = "Cosmetics";
    box.appendChild(head);
    const n = (v: number) => Math.round(v).toLocaleString();
    for (const c of counts) {
      const row = document.createElement("div");
      row.className = "cosRow";
      const name = document.createElement("span");
      name.textContent = c.name;
      name.title = c.name;
      const value = document.createElement("span");
      value.textContent = `${n(c.tris)} tris`;
      value.title = `${n(c.verts)} vertices`;
      row.append(name, value);
      box.appendChild(row);
    }
    if (counts.length > 1) {
      const row = document.createElement("div");
      row.className = "cosRow total";
      const name = document.createElement("span");
      name.textContent = "Total";
      const value = document.createElement("span");
      value.textContent = `${n(counts.reduce((t, c) => t + c.tris, 0))} tris`;
      value.title = `${n(counts.reduce((t, c) => t + c.verts, 0))} vertices`;
      row.append(name, value);
      box.appendChild(row);
    }
  }

  /** Makes the panels show a character. */
  function restoreUi(e: Entity) {
    // (a character a pose brought, selected, is one the scene keeps: see holdForSequence)
    e.posePartnerAuto = false;
    if (compilerOn) compiler.selectionChanged();
    syncUnusuals();
    renderBodygroups();
    renderLod();
    renderConditions();
    renderJiggles();
    bodyPicker?.sync();
    void warPaintUi.refresh();
    compiler.weaponChanged();
    itemsUi.load(e.items);
    weapons.loadWorn(e.wornWeapons);
    weapons.load(e.held);
    flex.restore(e.flex, models.get(modelPath(e)) ?? null);
    e.heldFlex = undefined;
    e.face?.invalidate(); // a paused scene face is shown on the sliders again
    if (eyesFollow) eyesFollow.checked = e.actor.followsCamera;
    renderBuildingPanel();
    anim.show(e.anim, e.actor);
    renderFaceUi();
    syncPoseUi();
    markSelected();
    markTeams();
    refreshTextures();
  }

  /** A character that was just added is the whole selection (not added to what was selected). */
  function soleSelection(e: Entity) {
    nothingSelected = false;
    propsKind = "character";
    multi = new Set([e.id]);
    selLights = new Set();
    selCameras = new Set();
  }

  // --- the killstreak of the held weapon (the Weapons panel's Sheen, Killstreaker and streak; see killstreak.ts) ---
  const ksRow = document.getElementById("weaponKillstreak");
  const ksSheen = document.getElementById("ksSheen") as HTMLSelectElement | null;
  const ksEffect = document.getElementById("ksEffect") as HTMLSelectElement | null;
  const ksHigh = document.getElementById("ksHigh") as HTMLInputElement | null;
  const ksSpeed = document.getElementById("ksSpeed") as HTMLInputElement | null;
  const ksSpeedValue = document.getElementById("ksSpeedValue");
  if (ksSheen && ksEffect) {
    ksSheen.append(new Option("None", "0"), ...SHEENS.map((s) => new Option(s.name, String(s.id))));
    ksEffect.append(new Option("None", "0"), ...KILLSTREAKERS.map((k) => new Option(k.name, String(k.id))));
  }
  /** What the held weapon's killstreak makes of its materials: the sheen, in the team's colour, from the weapon's own model. */
  function syncSheen(e: Entity, weapon: ItemInfo | null) {
    const k = weapon ? e.killstreaks?.get(weapon.id) : undefined;
    const tint = k ? sheenTint(k.sheen, e.team) : null;
    e.actor.setSheen(tint && k ? { tint, index: /australium/i.test(weapon!.name) ? 1 : 0, wait: sheenWait(k), ...(k.speed ? { speed: k.speed } : {}) } : null);
    if (viewer?.firstPersonActor === e.actor) void refreshViewmodel(); // (and the first-person weapon's)
  }
  /** Whether a weapon can have a killstreak: a weapon of a slot that fires or swings (not a taunt, a PDA, a watch or a building). */
  const canKillstreak = (w: ItemInfo | null | undefined) => !!w && ["primary", "secondary", "melee"].includes(w.slot);
  function refreshKillstreak() {
    if (!ksRow || !ksSheen || !ksEffect || !ksHigh) return;
    const e = selected, weapon = optionsHeld();
    ksRow.hidden = !canKillstreak(weapon);
    if (ksRow.hidden) return;
    const k = e!.killstreaks?.get(weapon!.id) ?? NO_KILLSTREAK;
    ksSheen.value = String(k.sheen);
    ksEffect.value = String(k.effect);
    ksEffect.disabled = !k.sheen; // (a Professional Killstreak has a sheen too)
    ksHigh.checked = k.high;
    ksHigh.disabled = !k.sheen;
    if (ksSpeed && ksSpeedValue) {
      ksSpeed.value = String(Math.round((k.speed ?? 1) * 100));
      ksSpeedValue.textContent = `${ksSpeed.value}%`;
      ksSpeed.disabled = !k.sheen;
    }
  }
  const changeKillstreak = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon || !ksSheen || !ksEffect || !ksHigh) return;
    const sheen = Number(ksSheen.value);
    const speed = ksSpeed ? Number(ksSpeed.value) / 100 : 1;
    const next: Killstreak = { sheen, effect: sheen ? Number(ksEffect.value) : 0, high: !!sheen && ksHigh.checked, ...(sheen && speed !== 1 ? { speed } : {}) };
    // every selected character holding that weapon, as the other weapon edits go
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      t.killstreaks ??= new Map();
      if (hasKillstreak(next)) t.killstreaks.set(weapon.id, next); else t.killstreaks.delete(weapon.id);
      syncSheen(t, weapon);
      void applyUnusuals(t);
    }
    refreshKillstreak();
  };
  if (ksSheen && ksEffect && ksHigh) ksSheen.onchange = ksEffect.onchange = ksHigh.onchange = changeKillstreak;
  // (the speed changes the sheen as it is dragged; the eye effect does not need to start again for it)
  if (ksSpeed) ksSpeed.oninput = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    if (ksSpeedValue) ksSpeedValue.textContent = `${ksSpeed.value}%`;
    const speed = Number(ksSpeed.value) / 100;
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      const k = t.killstreaks?.get(weapon.id);
      if (!k) continue;
      const next = { ...k };
      if (speed === 1) delete next.speed; else next.speed = speed;
      t.killstreaks!.set(weapon.id, next);
      syncSheen(t, weapon);
    }
  };

  // --- the "Hide weapon, keep backpack" switch: shown while the held weapon has a backpack of its own (issue #58) ---
  const packOnlyRow = document.getElementById("weaponPackOnly");
  const packOnlyBox = packOnlyRow?.querySelector("input") ?? null;
  function refreshPackOnly() {
    if (!packOnlyRow || !packOnlyBox) return;
    const weapon = optionsHeld();
    const can = !!weapon && packModels(weapon).length > 0;
    packOnlyRow.hidden = !can;
    packOnlyBox.checked = can && !!selected!.packOnly?.has(weapon!.id);
  }
  if (packOnlyBox) packOnlyBox.onchange = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    const on = packOnlyBox.checked;
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      t.packOnly ??= new Set();
      if (on) t.packOnly.add(weapon.id); else t.packOnly.delete(weapon.id);
      void applyLoadout(t, t.applied);
    }
  };
  // --- the held weapon's unusual effect (next to its war paint): the game's weapon effects, each made for the kind of weapon ---
  const weaponUnusualSection = document.getElementById("weaponUnusualSection");
  const weaponUnusualPicker = document.getElementById("unusualWeapon") as HTMLSelectElement | null;
  const weaponUnusualClear = document.getElementById("unusualWeaponClear") as HTMLButtonElement | null;
  /** Whether a weapon can show an unusual effect: a held weapon of a class's (not a taunt, a building or a wearable). */
  function canWeaponUnusual(weapon: ItemInfo) {
    return ["primary", "secondary", "melee", "pda", "pda2"].includes(weapon.slot);
  }
  function refreshWeaponUnusual() {
    if (!weaponUnusualSection || !weaponUnusualPicker) return;
    const weapon = optionsHeld();
    const can = !!weapon && canWeaponUnusual(weapon);
    weaponUnusualSection.hidden = !can;
    if (!can) return;
    if (!unusualCatalog.length) void loadUnusualCatalog().then(() => refreshWeaponUnusual());
    const effects = unusualCatalog.filter((x) => x.kind === "weapon").sort((a, b) => a.id - b.id);
    const value = String(selected!.weaponUnusuals?.get(weapon!.id) ?? "");
    if (weaponUnusualPicker.options.length !== effects.length + 1) {
      weaponUnusualPicker.replaceChildren(new Option("None", ""), ...effects.map((x) => {
        const o = new Option(x.name, String(x.id));
        o.disabled = !x.file;
        o.title = x.file ? `#${x.id}` : "Its particles are not installed";
        return o;
      }));
    }
    weaponUnusualPicker.value = value;
    if (weaponUnusualClear) weaponUnusualClear.disabled = !value;
  }
  const setWeaponUnusual = (value: string) => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      t.weaponUnusuals ??= new Map();
      if (value) t.weaponUnusuals.set(weapon.id, Number(value)); else t.weaponUnusuals.delete(weapon.id);
      void applyUnusuals(t);
    }
    refreshWeaponUnusual();
  };
  if (weaponUnusualPicker) weaponUnusualPicker.onchange = () => setWeaponUnusual(weaponUnusualPicker.value);
  if (weaponUnusualClear) weaponUnusualClear.onclick = () => setWeaponUnusual("");

  // --- a weapon's style (the Neon Annihilator whole or broken, a canteen's power-up, the ConTracker's), in its options ---
  const weaponStyleSection = document.getElementById("weaponStyleSection");
  const weaponStylePicker = document.getElementById("weaponStyle") as HTMLSelectElement | null;
  let weaponStyleItem: ItemInfo | null = null;
  function refreshWeaponStyle(weapon: ItemInfo | null) {
    weaponStyleItem = weapon;
    if (!weaponStyleSection || !weaponStylePicker) return;
    const styles = weapon?.styles ?? [];
    weaponStyleSection.hidden = styles.length < 2;
    if (styles.length < 2) return;
    weaponStylePicker.replaceChildren(...styles.map((s, i) => new Option(s.name || `Style ${i + 1}`, String(i))));
    weaponStylePicker.value = String(selected?.weaponStyles?.get(weapon!.id) ?? 0);
  }
  if (weaponStylePicker) weaponStylePicker.onchange = () => {
    const e = selected, w = weaponStyleItem;
    if (!e || !w) return;
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && (x.held?.id === w.id || x.wornWeapons.some((y) => y.id === w.id))))) {
      t.weaponStyles ??= new Map();
      t.weaponStyles.set(w.id, Number(weaponStylePicker.value));
      void applyLoadout(t, t.applied);
    }
  };

  // --- the Attachment section of the weapon's options: the Festivizer and the Strange counter, each while the held weapon can take it ---
  const attachSection = document.getElementById("weaponAttachSection");
  const festiveRow = document.getElementById("weaponFestive");
  const festiveBox = festiveRow?.querySelector("input") ?? null;
  const statClockRow = document.getElementById("weaponStatClock");
  const statClockBox = statClockRow?.querySelector<HTMLInputElement>("input[type=checkbox]") ?? null;
  const statClockCount = document.getElementById("statClockCount") as HTMLInputElement | null;
  function refreshFestive() {
    if (!festiveRow || !festiveBox) return;
    const weapon = optionsHeld();
    const can = !!weapon && weapon.slot !== "taunt" && !!weapon.festiveModels?.length;
    festiveRow.hidden = !can;
    festiveBox.checked = can && !!selected!.festive?.has(weapon!.id);
    // (a Stat Clock goes on what is made for one: weapon_stattrak_module_scale)
    const clock = !!weapon && weapon.slot !== "taunt" && !!weapon.statClockScale && statClockModels.get(weapon.id) === true;
    const count = clock ? selected!.statClock?.get(weapon!.id) : undefined;
    if (statClockRow) statClockRow.hidden = !clock;
    if (statClockBox) statClockBox.checked = count !== undefined;
    if (statClockCount) { statClockCount.disabled = count === undefined; if (count !== undefined && document.activeElement !== statClockCount) statClockCount.value = String(count); }
    if (attachSection) attachSection.hidden = !can && !clock;
  }
  /** The weapon's count, as typed (whole, 0 to 999999). */
  const typedCount = () => Math.max(0, Math.min(999999, Math.floor(Number(statClockCount?.value) || 0)));
  if (statClockBox) statClockBox.onchange = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    const on = statClockBox.checked;
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      t.statClock ??= new Map();
      if (on) t.statClock.set(weapon.id, typedCount()); else t.statClock.delete(weapon.id);
      void applyLoadout(t, t.applied);
    }
    refreshFestive();
  };
  if (statClockCount) statClockCount.oninput = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    const count = typedCount();
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      if (!t.statClock?.has(weapon.id)) continue;
      t.statClock.set(weapon.id, count);
      showStatClockCounts(t);
    }
  };
  if (festiveBox) festiveBox.onchange = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    const on = festiveBox.checked;
    // every selected character holding that weapon, as the other weapon edits go
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) {
      t.festive ??= new Set();
      if (on) t.festive.add(weapon.id); else t.festive.delete(weapon.id);
      void applyLoadout(t, t.applied);
    }
  };

  // --- the Halloween spells of the held weapon (offered with the spell paints: Settings, General) ---
  const spellSection = document.getElementById("weaponSpellSection");
  const spellBoxes = {
    pumpkin: document.querySelector<HTMLInputElement>("#weaponSpellPumpkin input"),
    fire: document.querySelector<HTMLInputElement>("#weaponSpellFire input"),
    ghosts: document.querySelector<HTMLInputElement>("#weaponSpellGhosts input"),
  };
  let spellToken = 0;
  function refreshWeaponSpells() {
    if (!spellSection) return;
    const e = selected, weapon = optionsHeld();
    const token = ++spellToken;
    const spells = weapon && e ? e.spells?.get(weapon.id) : undefined;
    // (a spell that is on is shown even with the setting off, so it can be taken away)
    const offered = !!weapon && !!e && weapon.slot !== "taunt" && (settings().spellPaints || !!spells);
    spellSection.hidden = !offered;
    if (!offered) return;
    for (const [k, box] of Object.entries(spellBoxes)) if (box) box.checked = !!spells?.[k as "pumpkin" | "fire" | "ghosts"];
    // (Pumpkin Bombs on what fires rockets or grenades, Halloween Fire on a flamethrower: as its play data says)
    const row = (id: string, on: boolean) => { const el = document.getElementById(id); if (el) el.hidden = !on; };
    row("weaponSpellPumpkin", !!spells?.pumpkin);
    row("weaponSpellFire", !!spells?.fire);
    void weaponProfileOf(weapon!.id, gameClassOf(e!.cls), e!.team).then((profile) => {
      if (token !== spellToken) return;
      const can = weaponSpellsFor(profile);
      row("weaponSpellPumpkin", can.pumpkin || !!spells?.pumpkin);
      row("weaponSpellFire", can.fire || !!spells?.fire);
    }).catch(() => undefined);
  }
  for (const [k, box] of Object.entries(spellBoxes)) if (box) box.onchange = () => {
    const e = selected, weapon = e?.held;
    if (!e || !weapon) return;
    const key = k as "pumpkin" | "fire" | "ghosts";
    // every selected character holding that weapon, as the other weapon edits go
    for (const t of entities.filter((x) => x === e || (multi.has(x.id) && x.held?.id === weapon.id))) setItemSpell(t, weapon.id, key, box.checked || undefined);
  };
  /**
   * A cosmetic's Halloween spells in its popup (offered with the spell paints, or when it has one): its footprints (each step leaves them,
   * CTFPlayer's footstep code: SpawnHalloweenSpellFootsteps) and Voices From Below (his voice at 0.8 its pitch, C_TFPlayer's
   * halloween_voice_modulation). They count for whoever wears it, as the game hooks them over everything worn.
   */
  function cosmeticSpellSection(e: Entity, item: number): HTMLElement | null {
    const spells = e.spells?.get(item);
    if (!settings().spellPaints && !spells?.footsteps && !spells?.voice) return null;
    const box = document.createElement("div");
    box.className = "cosmeticSpells";
    box.title = "This cosmetic's Halloween spells, as the game shows them during Halloween";
    // (a row each: the footprints' picker with its label, then Voices From Below's switch)
    const prints = document.createElement("label");
    prints.className = "spellRow";
    const printsName = document.createElement("span");
    printsName.textContent = "Footprints";
    const pick = document.createElement("select");
    pick.setAttribute("aria-label", "Footprints spell");
    pick.add(new Option("None", ""));
    for (const f of FOOTPRINTS) pick.add(new Option(f.name.replace(/ Footprints$/, ""), String(f.value)));
    pick.value = spells?.footsteps ? String(spells.footsteps) : "";
    pick.onchange = () => {
      for (const t of cosmeticTargets().filter((x) => x.applied.some((w) => w.item.id === item))) setItemSpell(t, item, "footsteps", pick.value ? Number(pick.value) : undefined);
    };
    prints.append(printsName, pick);
    const voice = document.createElement("label");
    voice.className = "spellRow spellCheck";
    voice.title = "Voices From Below: his voice deeper (at 0.8 of its pitch)";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = !!spells?.voice;
    check.onchange = () => {
      for (const t of cosmeticTargets().filter((x) => x.applied.some((w) => w.item.id === item))) setItemSpell(t, item, "voice", check.checked || undefined);
    };
    const voiceName = document.createElement("span");
    voiceName.textContent = "Voices From Below";
    voice.append(check, voiceName);
    box.append(prints, voice);
    return box;
  }
  /** Sets (or with undefined takes away) one of an item's spells (Play mode takes them up when it next starts). */
  function setItemSpell<K extends keyof ItemSpells>(e: Entity, item: number, key: K, value: ItemSpells[K] | undefined) {
    const next: ItemSpells = { ...(e.spells?.get(item) ?? {}) };
    if (value === undefined || value === false) delete next[key]; else next[key] = value;
    e.spells ??= new Map();
    if (Object.keys(next).length) e.spells.set(item, next); else e.spells.delete(item);
    if (!e.spells.size) e.spells = undefined;
  }

  function selectEntity(e: Entity, keepMulti = false) {
    nothingSelected = false;
    warmPlay(e);
    if (propsKind !== "character") propsKind = "character";
    if (!keepMulti) {
      multi = new Set([e.id]);
      selLights = new Set();
      selCameras = new Set();
    }
    if (selected === e) {
      renderEntities();
      return;
    }
    stopPlay();
    if (selected) saveUi(selected);
    selected = e;
    // a different character: forget the open jiggle bone so its drawing does not carry over
    selectedJiggle = null;
    viewer?.select(e.actor);
    restoreUi(e);
    refreshKillstreak();
    refreshFestive();
    refreshPackOnly();
    refreshWeaponSpells();
    if (e.held?.id !== weaponPopFor) closeWeaponPop();
    renderEntities();
  }

  const entityById = (id: number) => entities.find((e) => e.id === id);
  const entityLabel = (e: Entity) => e.name || `${entities.indexOf(e) + 1}  ${classLabelOf(e.cls)}`;

  // --- properties: the panel under the outliner shows what the selected character, light or camera has ---------------------------

  type PropsKind = "character" | "light" | "camera" | "effect" | "rig" | "map" | "particle" | "item";
  let propsKind: PropsKind = "character";
  /** The cosmetic or weapon of the selected character the properties show (picked under him in the outliner). */
  let propsItem: number | null = null;
  /**
   * The properties of a cosmetic or weapon: its name and what it is on, then its settings (what the Attributes panel was: its unusual
   * effects, its QC attachment, how it behaves, custom effects).
   */
  const itemProps = (() => {
    const el = document.createElement("div");
    el.className = "itemProps";
    el.hidden = true;
    el.innerHTML = `<div class="itemPropsHead"><span class="itemPropsIcon"></span><div><div class="itemPropsName"></div><div class="itemPropsOn dim"></div></div></div><div class="itemPropsOptions"></div>`;
    const options = el.querySelector<HTMLElement>(".itemPropsOptions")!;
    const pane = document.getElementById("particlesPane");
    if (pane) {
      pane.hidden = false;
      pane.classList.add("inProps");
      el.append(pane);
    }
    const show = () => {
      const e = selected, id = propsItem;
      const worn = e && id !== null ? [...e.items.loadout.map((x) => x.item), ...(e.held ? [e.held] : []), ...e.wornWeapons].find((it) => it.id === id) : undefined;
      el.querySelector(".itemPropsName")!.textContent = worn?.displayName ?? "";
      el.querySelector(".itemPropsOn")!.textContent = e ? `${worn && (worn === e.held || e.wornWeapons.includes(worn)) ? "Weapon" : "Cosmetic"} of ${entityTitle(e)}` : "";
      const image = worn ? itemImageFor(worn) : null;
      const icon = el.querySelector<HTMLElement>(".itemPropsIcon")!;
      icon.style.backgroundImage = "";
      if (image) void itemIcon(image).then((url) => { if (url && propsItem === id) icon.style.backgroundImage = `url("${url}")`; });
      // (a hidden one is not worn: it has no effects or attachment to set until it is shown)
      const usable = !!e && id !== null && attrItems(e).some((it) => it.id === id);
      if (pane) pane.hidden = !usable;
      // its own options, the same ones as its popup (not copies): a cosmetic's paint chart (paint, team skin, style, war paint ...), a
      // weapon's options (war paint, killstreak, unusual effect, Festivizer, spells); the hat and taunt effect pickers are a cosmetic's
      const weapon = !!e && !!worn && (worn === e.held || e.wornWeapons.includes(worn));
      document.getElementById("attrUnusualSection")?.toggleAttribute("hidden", weapon);
      if (weapon && worn) {
        itemsUi.dockPaint(null, options);
        // (open as a popup, from its card: it stays one until it is closed)
        const popup = !!weaponPop && !weaponPop.hidden && !weaponPopDocked;
        if (!popup && (!weaponPopDocked || weaponPopFor !== worn.id || weaponPop?.hidden)) openWeaponOptions(worn, { dock: options });
      } else {
        if (weaponPopDocked) closeWeaponPop();
        if (worn && id !== null && usable) itemsUi.dockPaint(id, options); else itemsUi.dockPaint(null, options);
        // (its chart has the hat's unusual effect picker when it is a hat: the section's own one is not shown twice)
        const hatRow = document.getElementById("unusualHatPane")?.closest(".particlePickers > div") as HTMLElement | null;
        if (hatRow) hatRow.hidden = !!worn && usable && isHat(worn);
      }
    };
    /** Its options go back to being popups (the properties show something else). */
    const hide = () => { if (weaponPopDocked) closeWeaponPop(); itemsUi.dockPaint(null, options); };
    return { el, show, hide };
  })();
  /** Who the cosmetic picks go to, and their classes, as last shown by the browser. */
  let lastTargetKey = "";
  /** The ids of the selected characters (several with Shift or Ctrl in the outliner); always holds the selected one. */
  let multi = new Set<number>();
  /** Nothing is selected (a click on empty space): no outline, no highlight, no gizmo. The last character stays the one the other panels (animation, cosmetics) work on. */
  let nothingSelected = false;
  /** The selected lights and cameras (they can be selected together with characters). */
  let selLights = new Set<string>();
  let selCameras = new Set<string>();
  // --- particle effects placed in the scene by hand (Add → Effect…): outliner rows of their own, a gizmo, a few settings ---
  /** The scene's placed effects, in outliner order. */
  let sceneFx: PlacedEffect[] = [];
  let selFx = new Set<string>();
  /** The placed effect the properties show. */
  let propsFx = "";
  let nextFx = 1;
  /** The game's particle systems (asked for once, by the effect browser). */
  let fxNames: Promise<[string, string][]> | null = null;
  window.addEventListener("tf2wb-content-changed", () => { fxNames = null; }, { capture: true });
  const fxById = (id: string) => sceneFx.find((f) => f.id === id);
  /** The effect being dragged in from the Particles panel, played where it would be dropped (not in the scene yet). */
  const FX_GHOST = "fxGhost";
  let fxGhost: PlacedEffect | null = null;
  /** The simulations follow the list (and the gizmo the one the properties show). */
  function syncFx() {
    viewer?.placedEffects.sync(fxGhost ? [...sceneFx, fxGhost] : sceneFx);
    syncFxGizmo();
  }
  function syncFxGizmo() {
    const on = !nothingSelected && propsKind === "particle" ? fxById(propsFx) ?? null : null;
    viewer?.setPlacedEffectGizmo(on);
  }
  /** The scene has no placed effects (a new scene, another tab). */
  function clearSceneFx() {
    sceneFx = [];
    selFx = new Set();
    syncFx();
  }
  /** Changes a placed effect, as one step of Ctrl+Z (`label`: what it says), or without one. */
  function editFx(id: string, patch: Partial<PlacedEffect>, label: string | null) {
    const f = fxById(id);
    if (!f) return;
    const before: Partial<PlacedEffect> = Object.fromEntries(Object.keys(patch).map((k) => [k, f[k as keyof PlacedEffect]]));
    Object.assign(f, patch);
    syncFx();
    renderEntities();
    if (label) editHistory.push({ label, undo: () => editFx(id, before, null), redo: () => editFx(id, patch, null) });
  }
  /** Where the bone a placed effect is on is in the view now (its character's or prop's), or null when that is gone. */
  function attachFrame(a: { to: number; bone: string }): THREE.Matrix4 | null {
    const host = entityById(a.to);
    const bones = host?.actor.particleModel?.bones;
    if (!host || !bones) return null;
    const bone = Math.max(0, bones.findIndex((b) => b.name.toLowerCase() === a.bone.toLowerCase()));
    const frame = host.actor.particleBoneFrame(bone);
    return frame ? host.actor.particleRootFrame().multiply(frame) : null;
  }
  /** A place and turn in the view as an effect keeps them: its bone's own when it is on one. */
  function fxLocal(attach: PlacedEffect["attach"], position: [number, number, number], rotation: [number, number, number]): { position: [number, number, number]; rotation: [number, number, number] } {
    if (!attach) return { position, rotation };
    const frame = attachFrame(attach);
    if (!frame) return { position, rotation };
    const world = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rotation.map((d) => (d * Math.PI) / 180) as [number, number, number]))), new THREE.Vector3(1, 1, 1));
    const local = frame.invert().multiply(world);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    local.decompose(p, q, sc);
    const e = new THREE.Euler().setFromQuaternion(q);
    const deg = (v: number) => +((v * 180) / Math.PI).toFixed(2);
    return { position: p.toArray().map((v) => +v.toFixed(2)) as [number, number, number], rotation: [deg(e.x), deg(e.y), deg(e.z)] };
  }
  /** Puts a placed effect on a character's or prop's bone (where it is now: it does not jump), or takes it off (null). */
  function attachEffect(id: string, to: { host: number; bone: string } | null) {
    const f = fxById(id), world = viewer?.placedEffects.worldOf(id);
    if (!f || !world) return;
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    world.decompose(p, q, sc);
    const e = new THREE.Euler().setFromQuaternion(q);
    const deg = (v: number) => +((v * 180) / Math.PI).toFixed(2);
    const position = p.toArray().map((v) => +v.toFixed(2)) as [number, number, number], rotation: [number, number, number] = [deg(e.x), deg(e.y), deg(e.z)];
    const attach = to ? { to: to.host, bone: to.bone } : undefined;
    const host = to ? entityById(to.host) : undefined;
    editFx(id, { attach, ...fxLocal(attach, position, rotation) }, to ? `Attach the effect to ${host ? entityTitle(host) : "it"}` : "Detach the effect");
  }
  /** The right-click of a placed effect in the outliner: on a character or prop (its body, or its head), or off what it is on. */
  function effectMenu(id: string): { label: string; run: () => void; disabled?: boolean }[] {
    const f = fxById(id);
    if (!f) return [];
    const on = f.attach ? entityById(f.attach.to) : undefined;
    const items: { label: string; run: () => void; disabled?: boolean }[] = [];
    for (const h of entities) {
      const bones = h.actor.particleModel?.bones ?? [];
      if (!bones.length) continue;
      const root = bones.find((b) => b.parent < 0)?.name ?? bones[0].name;
      const head = bones.find((b) => /^bip_head$/i.test(b.name))?.name;
      const isOn = (bone: string) => f.attach?.to === h.id && f.attach.bone.toLowerCase() === bone.toLowerCase();
      items.push({ label: `Attach to ${entityTitle(h)}`, run: () => attachEffect(id, { host: h.id, bone: root }), disabled: isOn(root) });
      if (head) items.push({ label: `Attach to ${entityTitle(h)}'s head`, run: () => attachEffect(id, { host: h.id, bone: head }), disabled: isOn(head) });
    }
    if (!items.length) items.push({ label: "Attach to (nothing in the scene)", run: () => {}, disabled: true });
    if (on) items.push({ label: `Detach from ${entityTitle(on)}`, run: () => attachEffect(id, null) });
    return items;
  }
  /** Asks for an effect in the browser (`current`: the one it has now). */
  function browseEffects(current?: string, ok?: string, title?: string) {
    return openEffectBrowser({
      systems: () => (fxNames ??= particleSystemNames().catch((err) => { fxNames = null; throw err; })),
      thumbs: ensureViewer().particleThumbs,
      ...(current ? { current } : {}),
      ...(ok ? { ok } : {}),
      ...(title ? { title } : {}),
    });
  }
  /** Add → Effect…: an effect picked in the browser, put where the view looks (on the floor of it), selected. */
  async function addEffectFromMenu() {
    if (sceneFx.length >= MAX_PLACED_EFFECTS) { els.info.textContent = `At most ${MAX_PLACED_EFFECTS} placed effects run at a time: delete one to add another.`; return; }
    const system = await browseEffects();
    if (system) placeEffect(system);
  }
  /** Puts an effect in the scene where the view looks (or at `point`, where it was dropped), selected. */
  function placeEffect(system: string, point?: [number, number, number]) {
    if (sceneFx.length >= MAX_PLACED_EFFECTS) { els.info.textContent = `At most ${MAX_PLACED_EFFECTS} placed effects run at a time: delete one to add another.`; return; }
    const v = ensureViewer();
    const at = point ? new THREE.Vector3(...point) : v.controls.target.clone();
    const id = `fx${nextFx++}`;
    const folder = hierarchy().activeGroup();
    const effect: PlacedEffect = { id, name: system, system, position: [+at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2)], rotation: [0, 0, 0], scale: 1, speed: 1, loop: true, ...(folder ? { group: folder } : {}) };
    sceneFx.push(effect);
    nothingSelected = false;
    multi = new Set();
    selLights = new Set();
    selCameras = new Set();
    selectPicks([{ kind: "particle", id }], { kind: "particle", id });
    syncFx();
    recordAdd("Add effect", [{ kind: "particle", id }]);
  }
  /** The properties of the placed effect selected: its system, place, size, speed, looping, and a restart. */
  const fxPanel = (() => {
    const el = document.createElement("div");
    el.className = "placedEffectProps";
    el.hidden = true;
    el.innerHTML = `<div class="peSystem"><code></code><button type="button" data-act="change" title="Pick another effect in the browser">Change…</button></div>
      <div class="peAttach hint" hidden><span></span> <button type="button" data-act="detach" title="Let it go: it stays where it is, on nothing">Detach</button></div>
      <div class="peRow" title="How big it is drawn (1: as made)"><span>Size</span><input type="range" min="0.1" max="5" step="0.05" data-f="scale-range" /><input type="number" class="text" min="0.01" max="50" step="0.05" data-f="scale" /></div>
      <div class="peRow" title="How fast it runs (1: as made)"><span>Speed</span><input type="range" min="0" max="4" step="0.05" data-f="speed-range" /><input type="number" class="text" min="0" max="10" step="0.05" data-f="speed" /></div>
      <label class="check" title="Starts again once it has died out (a one-shot effect played over and over)"><input type="checkbox" data-f="loop" /> Loop</label>
      <div class="peTimeline" title="Its run from its start: drag to pick the moment it is held at (it pauses there)">
        <div class="peTimeHead"><span>Timeline</span><span class="peTimeText dim"></span></div>
        <input type="range" min="0" max="4" step="0.001" value="0" data-f="time" aria-label="Moment of the effect" />
        <div class="peButtons"><button type="button" data-act="restart" class="playIconBtn" title="Back to its start: it starts again from nothing" aria-label="Back to its start">${svgIcon("skipBack")}</button><button type="button" data-act="back" class="playIconBtn" title="One frame back (1/30 s)" aria-label="One frame back">${svgIcon("frameBack")}</button><button type="button" data-act="pause"></button><button type="button" data-act="fwd" class="playIconBtn" title="One frame on (1/30 s)" aria-label="One frame on">${svgIcon("frameForward")}</button></div>
      </div>
      <div class="peProblem hint" hidden></div>`;
    const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
    const transform = createTransformFields({
      position: (value) => editFx(propsFx, { position: [...value] as [number, number, number] }, "Move the effect"),
      rotation: (value) => editFx(propsFx, { rotation: [...value] as [number, number, number] }, "Turn the effect"),
    }, { columns: ["position", "rotation"], positionTitle: "Where it is (Source units, the view's axes)", rotationTitle: "Its turn, degrees" });
    el.insertBefore(transform.el, q(".peRow"));
    const num = (input: HTMLInputElement, min: number, max: number) => Math.max(min, Math.min(max, Number(input.value) || 0));
    q<HTMLInputElement>('[data-f="scale-range"]').oninput = (ev) => editFx(propsFx, { scale: num(ev.target as HTMLInputElement, 0.01, 50) }, null);
    q<HTMLInputElement>('[data-f="scale-range"]').onchange = (ev) => editFx(propsFx, { scale: num(ev.target as HTMLInputElement, 0.01, 50) }, "Resize the effect");
    q<HTMLInputElement>('[data-f="scale"]').onchange = (ev) => editFx(propsFx, { scale: num(ev.target as HTMLInputElement, 0.01, 50) }, "Resize the effect");
    q<HTMLInputElement>('[data-f="speed-range"]').oninput = (ev) => editFx(propsFx, { speed: num(ev.target as HTMLInputElement, 0, 10) }, null);
    q<HTMLInputElement>('[data-f="speed-range"]').onchange = (ev) => editFx(propsFx, { speed: num(ev.target as HTMLInputElement, 0, 10) }, "Change the effect's speed");
    q<HTMLInputElement>('[data-f="speed"]').onchange = (ev) => editFx(propsFx, { speed: num(ev.target as HTMLInputElement, 0, 10) }, "Change the effect's speed");
    q<HTMLInputElement>('[data-f="loop"]').onchange = (ev) => editFx(propsFx, { loop: (ev.target as HTMLInputElement).checked }, "Loop the effect");
    // (the timeline: paused, it holds at the moment picked; played, it goes on from there)
    const fxNow = (id: string) => viewer?.placedEffects.time(id) ?? null;
    q<HTMLButtonElement>('[data-act="pause"]').onclick = () => {
      const f = fxById(propsFx);
      if (!f) return;
      if (f.paused) editFx(f.id, { paused: false }, "Play the effect");
      else editFx(f.id, { paused: true, holdAt: +(fxNow(f.id)?.now ?? 0).toFixed(3) }, "Pause the effect");
      show();
    };
    const stepFrame = (by: number) => {
      const f = fxById(propsFx);
      if (!f) return;
      const now = f.paused && f.holdAt !== undefined ? f.holdAt : fxNow(f.id)?.now ?? 0;
      editFx(f.id, { paused: true, holdAt: +Math.max(0, now + by).toFixed(3) }, "Step the effect");
      show();
    };
    q<HTMLButtonElement>('[data-act="back"]').onclick = () => stepFrame(-1 / 30);
    q<HTMLButtonElement>('[data-act="fwd"]').onclick = () => stepFrame(1 / 30);
    const timeRange = q<HTMLInputElement>('[data-f="time"]');
    let scrubFrom: { id: string; paused?: boolean; holdAt?: number } | null = null;
    timeRange.oninput = () => {
      const f = fxById(propsFx);
      if (!f) return;
      scrubFrom ??= { id: f.id, paused: f.paused, holdAt: f.holdAt };
      editFx(f.id, { paused: true, holdAt: +Number(timeRange.value).toFixed(3) }, null);
      show();
    };
    timeRange.onchange = () => {
      const from = scrubFrom, f = from ? fxById(from.id) : undefined;
      scrubFrom = null;
      if (!from || !f) return;
      const to = { paused: f.paused, holdAt: f.holdAt }, back = { paused: from.paused, holdAt: from.holdAt };
      editHistory.push({ label: "Pick the effect's frame", undo: () => editFx(from.id, back, null), redo: () => editFx(from.id, to, null) });
    };
    // (while it plays the timeline follows it)
    window.setInterval(() => { if (!el.hidden && el.isConnected && propsFx && !scrubFrom) showTime(); }, 100);
    // (back to its start: held there when it is paused, started again from nothing when it plays)
    q<HTMLButtonElement>('[data-act="restart"]').onclick = () => {
      const f = fxById(propsFx);
      if (f?.paused) { editFx(f.id, { holdAt: 0 }, "Back to the effect's start"); show(); }
      else viewer?.placedEffects.restart(propsFx);
    };
    q<HTMLButtonElement>('[data-act="detach"]').onclick = () => attachEffect(propsFx, null);
    q<HTMLButtonElement>('[data-act="change"]').onclick = async () => {
      const f = fxById(propsFx);
      if (!f) return;
      const system = await browseEffects(f.system, "Use", "Change the effect");
      // (a name still its system's follows it)
      if (system && fxById(f.id)) editFx(f.id, { system, ...(f.name === f.system ? { name: system } : {}) }, "Change the effect");
    };
    const show = () => {
      const f = fxById(propsFx);
      if (!f) return;
      q("code").textContent = f.system;
      transform.set({ position: [...f.position], rotation: [...f.rotation] });
      for (const [k, v] of [["scale", f.scale], ["speed", f.speed]] as const) {
        const box = q<HTMLInputElement>(`[data-f="${k}"]`), range = q<HTMLInputElement>(`[data-f="${k}-range"]`);
        if (document.activeElement !== box) box.value = String(v);
        if (document.activeElement !== range) range.value = String(v);
      }
      q<HTMLInputElement>('[data-f="loop"]').checked = f.loop;
      const host = f.attach ? entityById(f.attach.to) : undefined;
      q(".peAttach").hidden = !f.attach;
      q(".peAttach span").textContent = f.attach ? `On ${host ? entityTitle(host) : "something gone"} (${f.attach.bone}): its place and turn are the bone's own` : "";
      showTime();
      const problem = viewer?.placedEffects.problem(f.id);
      q(".peProblem").hidden = !problem;
      q(".peProblem").textContent = problem ?? "";
    };
    function showTime() {
      const f = fxById(propsFx);
      if (!f) return;
      const t = fxNow(f.id);
      const now = f.paused && f.holdAt !== undefined ? f.holdAt : t?.now ?? 0;
      // (its length once a run of it has ended; before that, room past where it is)
      const length = t?.length ?? Math.max(4, Math.ceil(now + 1));
      timeRange.max = String(Math.max(length, now));
      if (document.activeElement !== timeRange || !scrubFrom) timeRange.value = String(now);
      q(".peTimeText").textContent = `${now.toFixed(2)} s / ${t?.length != null ? `${t.length.toFixed(2)} s` : "…"}  ·  frame ${Math.round(now * 30)}`;
      setPlayButton(q<HTMLButtonElement>('[data-act="pause"]'), !f.paused);
    }
    return { el, show };
  })();
  /** The camera whose settings the panel shows. */
  let propsCamera = "";
  /** The three-point light rig (its folder's id) whose controller the panel shows. */
  let propsRig = "";
  /** The rig's controller, in the properties panel (beside a light's settings). */
  const rigPanel = createLightRigPanel({
    get: () => groups.find((g) => g.id === propsRig)?.rig ?? null,
    set: (rig, final) => {
      rigEditBefore ??= rigState();
      groups = groups.map((g) => (g.id === propsRig ? { ...g, rig } : g));
      applyRig(propsRig);
      if (final) {
        const before = rigEditBefore, after = rigState();
        rigEditBefore = null;
        editHistory.push({ label: "Three-point light", undo: () => restoreRigState(before), redo: () => restoreRigState(after) });
      }
    },
    // (the scene's ambient, not the rig's: the Light tab shows the same)
    ambient: {
      get: () => { const l = viewer?.getLight(); return { level: l?.ambient ?? 0.3, color: l?.ambientColor ?? "#ffffff" }; },
      set: (level, color, final) => {
        rigEditBefore ??= rigState();
        const v = ensureViewer(), l = v.getLight();
        v.setLight({ ...l, ambient: level, ambientColor: color });
        lightingUi?.sync();
        if (final) {
          const before = rigEditBefore, after = rigState();
          rigEditBefore = null;
          editHistory.push({ label: "Ambient light", undo: () => restoreRigState(before), redo: () => restoreRigState(after) });
        }
      },
    },
  });
  document.getElementById("propLight")!.after(rigPanel.el);
  rigPanel.el.hidden = true;

  // --- the map's settings: its row in the outliner shows them (mapPanel.ts); the scene's, saved with it ---------------------------
  let mapSettings: MapSettings = structuredClone(DEFAULT_MAP_SETTINGS);
  let mapEditBefore: MapSettings | null = null;
  /** The map's settings kept from one map to the next (the panel's Keep), remembered between sessions. */
  let mapSettingsKept = (() => { try { return localStorage.getItem("tf2workbench.mapSettingsKeep") === "1"; } catch { return false; } })();
  const mapPanel = createMapPanel({
    get: () => mapSettings,
    set: (next, final) => {
      mapEditBefore ??= structuredClone(mapSettings);
      mapSettings = next;
      applyMapSettings();
      if (final) {
        const before = mapEditBefore, after = structuredClone(next);
        mapEditBefore = null;
        editHistory.push({ label: "Map settings", undo: () => setMapSettings(before), redo: () => setMapSettings(after) });
      }
    },
    keep: {
      get: () => mapSettingsKept,
      set: (on) => { mapSettingsKept = on; try { localStorage.setItem("tf2workbench.mapSettingsKeep", on ? "1" : "0"); } catch { /* this session only */ } },
    },
    info: () => (worldMap && !isPromoTab(activeTab) ? { name: mapLabel(worldMap.name), fog: worldMap.mapFog, fogControllers: worldMap.fogControllers.map((c) => c.name), fogStart: worldMap.fogStart, hasDoors: worldMap.hasDoors, spawns: worldMap.spawns, pyrolandSupported: pyrolandSupported(worldMap.name) } : null),
    viewSpawn: (n) => viewSpawn(n),
    moveToSpawn: (n) => moveToSpawn(n),
    canMove: () => entities.some((e) => multi.has(e.id)),
  });
  rigPanel.el.after(mapPanel.el);
  mapPanel.el.hidden = true;
  /** A change of the map's settings from outside the panel (the light bulb of its row): one step to undo. */
  function changeMapSettings(next: MapSettings) {
    const before = structuredClone(mapSettings), after = structuredClone(next);
    setMapSettings(after);
    editHistory.push({ label: "Map settings", undo: () => setMapSettings(before), redo: () => setMapSettings(after) });
  }
  function setMapSettings(next: MapSettings) {
    mapSettings = structuredClone(next);
    applyMapSettings();
    mapPanel.refresh();
  }
  /** Every post-processing effect hidden at once (the Post tab's Hide all): the map's colour correction too. */
  let postAllHidden = (() => { try { return localStorage.getItem("tf2workbench.postAllHidden") === "1"; } catch { return false; } })();
  /** The map's settings that differ from the game's, as a scene saves them (undefined: none). */
  function mapSettingsSaved(): Partial<MapSettings> | undefined {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(mapSettings)) if (JSON.stringify(v) !== JSON.stringify(DEFAULT_MAP_SETTINGS[k as keyof MapSettings])) out[k] = v;
    return Object.keys(out).length ? (out as Partial<MapSettings>) : undefined;
  }
  /** Gives the map and the view the map's settings (again once the map has loaded). */
  function applyMapSettings() {
    const v = viewer, map = worldMap, s = mapSettings;
    // (a map not lit by its baked light does not light the characters either: the scene's lights do, the map's and theirs alike)
    if (v) {
      v.mapLight = s.characters !== "own";
      v.mapLightMixed = s.characters === "mixed";
      v.mapNeedsRig = s.world === "unlit";
      // (lit by the map alone they go with it: as bright as the unlit map's stage; mixed, as much of it as they keep)
      v.mapLightScale = (s.characters === "mixed" ? s.lightScale : 1) * (s.world === "unlit" ? s.unlitBrightness : 1);
    }
    if (map) {
      map.setWorldLight(s.world, s.unlitBrightness);
      map.setExposureBias(s.exposure);
      v?.setSkyExposure(map.skyExposure);
      const f = s.customFog;
      const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number];
      // (the map's own: the fog controller picked, by its name or "#<number>" for one without)
      const picked = s.fogController === null ? -1 : map.fogControllers.findIndex((c, i) => (c.name || `#${i}`) === s.fogController);
      map.setFogOverride(s.fog === "map" ? undefined : s.fog === "off" || !f ? null : { color: rgb(f.color), start: f.start, end: Math.max(f.end, f.start + 1), max: f.max }, picked >= 0 ? picked : undefined);
      map.setDoorMode(s.doors);
      map.setPropFade(s.propFade);
      map.setPropVis(s.propVis);
      map.setWorldVis(s.worldVis);
      map.setSoldierStatue(s.soldierStatue);
    }
    if (v) v.colorCorrection = map && s.colorCorrection ? (eye) => (postAllHidden ? null : map.colorCorrection(eye)) : null;
    // Pyroland: on a map the game supports, or forced on another
    if (map) learnPyrolandMaps();
    const pyro = !!map && s.pyroland && (pyrolandSupported(map.name) || s.pyrolandForce);
    map?.setPyroland(pyro);
    if (pyro !== pyrolandOn) { pyrolandOn = pyro; void applySky(); }
    // (and Pyrovision's look over the view: its painted frame and depth of field)
    if (v) { v.pyroland = pyro; v.pyroBorder = s.pyroBorder !== false; }
    applyHoliday();
    syncMapRow();
  }
  /** The World panel's holiday, on the map's kits (and ropes): Pyrovision's look comes with the Pyroland setting, on any map. */
  function applyHoliday() {
    const s = mapSettings;
    worldMap?.setHoliday(els.worldHoliday.value as Holiday, !!worldMap && s.pyroland);
    // (and the gibs: Pyrovision's silly ones, the birthday's party ones, as the local player sees them)
    viewer?.setGibVision(!!worldMap && s.pyroland, els.worldHoliday.value === "birthday");
  }
  /** Looks at a spawn point of the map: from behind and above where a character stands on it, as it faces. */
  function viewSpawn(n: number) {
    const at = worldMap?.spawnPlacement(n);
    if (!at || !viewer) return;
    const target = at.position.clone().add(new THREE.Vector3(0, 48, 0));
    const forward = new THREE.Vector3(Math.sin(at.yaw), 0, Math.cos(at.yaw));
    viewer.glideView(target.clone().addScaledVector(forward, -200).add(new THREE.Vector3(0, 40, 0)), target);
  }
  /** Puts the selected characters on the map's spawn points: the first on this one, the next on the team's next ones. */
  function moveToSpawn(n: number) {
    const map = worldMap, v = viewer;
    const spawns = map?.spawns ?? [];
    const team = spawns[n]?.team;
    const chosen = entities.filter((e) => multi.has(e.id));
    if (!map || !v || team === undefined || !chosen.length) return;
    const order = spawns.map((_, i) => (n + i) % spawns.length).filter((i) => spawns[i].team === team);
    const before = chosen.map((e) => ({ e, x: e.actor.offset.x, y: e.actor.offset.y, z: e.actor.offset.z, yaw: e.actor.yaw }));
    const place = (list: { e: Entity; x: number; y: number; z: number; yaw: number }[]) => {
      for (const p of list) {
        v.placeActorAt(p.e.actor, p.x, p.y, p.z);
        p.e.actor.setPlacement(p.x, p.y, p.z, p.yaw);
      }
      syncTransform();
    };
    const after = chosen.flatMap((e, k) => {
      const at = map.spawnPlacement(order[k % order.length]);
      return at ? [{ e, x: at.position.x, y: at.position.y, z: at.position.z, yaw: at.yaw }] : [];
    });
    place(after);
    editHistory.push({ label: "Move to spawn point", undo: () => place(before), redo: () => place(after) });
  }
  /** What a change of a rig is undone to: the lights and the folders (where the rigs' settings are) as they were before it. */
  let rigEditBefore: { light: ReturnType<Viewer["getLight"]>; groups: HierarchyGroup[] } | null = null;
  const rigState = () => ({ light: ensureViewer().getLight(), groups: structuredClone(groups) });
  function restoreRigState(s: { light: ReturnType<Viewer["getLight"]>; groups: HierarchyGroup[] }) {
    ensureViewer().setLight(s.light);
    lightingUi?.sync();
    groups = structuredClone(s.groups);
    rigPanel.refresh();
    renderEntities();
  }

  /** The id of the post-processing effect whose settings the panel shows. */
  let propsEffect = "";
  /** The post-processing effects of the scene (a new scene has the ground shadow). */
  let postItems: PostItem[] = [{ id: "post-1", kind: "shadow", state: { ...DEFAULT_SHADOW } }];
  const propsEl = (id: string) => document.getElementById(id)!;
  const RAD = Math.PI / 180;
  const LIGHT_UNIT_RANGE = 250;
  const characterTransform = createTransformFields({
    position: ([x, y, z]) => {
      const e = selected;
      if (e) ensureViewer().placeActor(e.actor, x, y, z, e.actor.yaw);
    },
    rotation: ([pitch, yaw, roll]) => {
      const e = selected;
      if (!e) return;
      const a = e.actor;
      ensureViewer().placeActor(a, a.offset.x, a.offset.y, a.offset.z, yaw * RAD);
      a.setTilt(pitch * RAD, roll * RAD);
    },
    scale: ([x, y, z]) => {
      const e = selected;
      if (!e) return;
      const a = e.actor;
      a.setScale(new THREE.Vector3(x, y, z));
      ensureViewer().placeActor(a, a.offset.x, a.offset.y, a.offset.z, a.yaw); // the gizmo takes the new size
    },
  });
  const lightTransform = createTransformFields({
    position: (value) => lightingUi?.edit((l) => { l.position = value; }),
    rotation: ([elevation, azimuth]) => lightingUi?.edit((l) => {
      l.elevation = Math.max(-90, Math.min(90, elevation));
      l.azimuth = ((azimuth % 360) + 360) % 360;
    }),
    // the size of a point or spot light is its radius: 1 is the radius a new light has
    scale: (value) => lightingUi?.edit((l) => {
      if (l.type === "directional") return;
      const now = l.range / LIGHT_UNIT_RANGE;
      const next = value.find((v) => Math.abs(v - now) > 1e-6) ?? value[0];
      l.range = Math.min(5000, Math.max(1, next * LIGHT_UNIT_RANGE));
    }),
  });
  let cameraTransformEl: HTMLElement | null = null;

  /** Looks through a camera (making it the picked one), or comes back out when the view already is through it. */
  /** Looks through a camera, or leaves its view; with `select` the camera is also selected (the outliner button), without it the selection stays as it is (the camera button of the view). */
  function lookThroughCamera(id: string, select = true) {
    const rig = ensureViewer().cameras;
    if (select) {
      nothingSelected = false;
      propsKind = "camera";
      propsCamera = id;
      renderCameraUi.select(id);
      selCameras = new Set([...selCameras, id]);
    }
    if (rig.active === id) rig.exit();
    else {
      prepareCamera();
      rig.view(id);
    }
    renderEntities();
  }

  /** The camera that the camera button of the view goes to: the last one that was picked, else the last one there is. */
  function lastCamera(): string | null {
    const cameras = viewer?.cameras.cameras ?? [];
    return cameras.find((c) => c.id === propsCamera)?.id ?? cameras.at(-1)?.id ?? null;
  }

  /** Puts the values of the selected thing into the location and rotation fields. */
  function syncTransform() {
    if (propsKind === "character") {
      const a = selected?.actor;
      characterTransform.set(a ? { position: [a.offset.x, a.offset.y, a.offset.z], rotation: [a.pitch / RAD, a.yaw / RAD, a.roll / RAD], scale: a.scale.toArray() } : { position: null, rotation: null });
    } else if (propsKind === "light") {
      const l = lightingUi?.selected();
      lightTransform.set(l
        ? { position: l.type === "directional" ? null : [...l.position], rotation: l.type === "point" ? null : [l.elevation, l.azimuth, 0], rotationAxes: [true, true, false], scale: l.type === "directional" ? null : [l.range / LIGHT_UNIT_RANGE, l.range / LIGHT_UNIT_RANGE, l.range / LIGHT_UNIT_RANGE] }
        : { position: null, rotation: null });
    }
  }

  /** Shows the part of the panel for what is selected. */
  function applyProps() {
    const building = !!selected && isBuildingCls(selected.cls);
    propsEl("propChar").hidden = nothingSelected || propsKind !== "character";
    propsEl("propLight").hidden = nothingSelected || propsKind !== "light";
    rigPanel.el.hidden = nothingSelected || propsKind !== "rig";
    mapPanel.el.hidden = nothingSelected || propsKind !== "map";
    if (!mapPanel.el.hidden) mapPanel.refresh();
    if (!rigPanel.el.hidden) rigPanel.refresh();
    propsEl("propCamera").hidden = nothingSelected || propsKind !== "camera";
    if (!fxPanel.el.parentElement) propsEl("propEmpty").parentElement?.append(fxPanel.el);
    if (!itemProps.el.parentElement) propsEl("propEmpty").parentElement?.append(itemProps.el);
    itemProps.el.hidden = nothingSelected || propsKind !== "item" || propsItem === null;
    if (!itemProps.el.hidden) itemProps.show(); else itemProps.hide();
    // (the QC finder's attachment and particle are in the view only while it is shown)
    qcFinder.setActive(!itemProps.el.hidden && !document.getElementById("particlesPane")?.hidden);
    fxPanel.el.hidden = nothingSelected || propsKind !== "particle";
    if (!fxPanel.el.hidden) fxPanel.show();
    syncFxGizmo();
    propsEl("propEffect").hidden = propsKind !== "effect";
    const effectKind = postItems.find((i) => i.id === propsEffect)?.kind;
    for (const section of propsEl("propEffect").querySelectorAll<HTMLElement>("[data-effect]")) section.hidden = section.dataset.effect !== effectKind;
    propsEl("propEmpty").hidden = !nothingSelected || propsKind === "effect";
    characterTransform.el.hidden = nothingSelected || propsKind !== "character";
    lightTransform.el.hidden = nothingSelected || propsKind !== "light";
    if (cameraTransformEl) cameraTransformEl.hidden = nothingSelected || propsKind !== "camera";
    // a building, a prop or an NPC has no class or effects; its bodygroups show when its model has some (see renderBodygroups)
    for (const id of ["classBlock", "effectsBlock"]) propsEl(id).hidden = building;
    propsEl("bodyBlock").hidden = building && !hasModelBodygroups(selected);
    els.focusFace.hidden = building;
    syncTransform();
  }

  function setPropsKind(kind: PropsKind) {
    propsKind = kind;
    renderEntities();
  }

  setInterval(() => {
    if (!propsEl("view").hidden) syncTransform();
    if (!fxPanel.el.hidden) fxPanel.show();
  }, 200);

  {
    // the camera settings and transform live in the properties panel; the list that came with them is the outliner now
    const root = document.getElementById("camerasPane")!;
    cameraTransformEl = root.querySelector<HTMLElement>(".cameraTransforms")!;
    propsEl("propTransform").append(characterTransform.el, lightTransform.el, cameraTransformEl);
    propsEl("propCamera").append(root.querySelector(".cameraSettings")!, ...root.querySelectorAll(".cameraNavigation"), root.querySelector("[data-status]")!);
  }

  /** Moves whatever gizmo is showing (a character's, a light's, a camera's) to this light or camera. */
  function gizmoToTarget(kind: "light" | "camera", id: string) {
    gizmoEntity = null;
    viewer?.setActorGizmo(null);
    if (kind === "camera") {
      viewer?.hideLightMarker();
      // (editing a camera with its gizmo leaves the view: while the view is through a camera, picking one only selects it)
      if (viewer?.cameras.active) viewer.cameras.stopEditing();
      else viewer?.cameras.edit(id, viewer.cameras.parts.rotate && !viewer.cameras.parts.move ? "rotate" : "translate", false);
    } else {
      viewer?.cameras.stopEditing();
      viewer?.selectLight(id);
    }
    applyGizmoParts();
  }

  /** Makes these characters, lights and cameras the selection; `primary` is the one the properties show. */
  function selectPicks(picks: Pick[], primary: Pick, blink: Pick[] = []) {
    nothingSelected = false;
    const before = new Set(currentPicks().map(pickKey));
    const beforePrimary = currentPrimary();
    const gizmoHad = gizmoWanted();
    const chars = picks.filter((p) => p.kind === "character").map((p) => Number(p.id)).filter((id) => entityById(id));
    multi = new Set(chars);
    selLights = new Set(picks.filter((p) => p.kind === "light").map((p) => p.id));
    selCameras = new Set(picks.filter((p) => p.kind === "camera").map((p) => p.id));
    selFx = new Set(picks.filter((p) => p.kind === "particle").map((p) => p.id));
    if (primary.kind === "particle") {
      // (its own gizmo: the others go)
      propsKind = "particle";
      propsFx = primary.id;
      gizmoEntity = null;
      viewer?.setActorGizmo(null);
      viewer?.cameras.stopEditing();
      viewer?.hideLightMarker();
      renderEntities();
      return;
    }
    if (primary.kind === "character") {
      const e = entityById(Number(primary.id));
      if (!e) return;
      selectEntity(e, true);
      multi.add(e.id);
    } else if (primary.kind === "light") {
      propsKind = "light";
      lightingUi?.select(primary.id);
    } else {
      propsKind = "camera";
      propsCamera = primary.id;
      renderCameraUi.select(primary.id);
    }
    // A gizmo that was showing goes to the selection, and selecting a light brings its gizmo up. With a character in the selection the
    // gizmo is that character's, and it carries the lights and cameras that are selected too (otherwise a light selected along with
    // characters would have a gizmo of its own that moves only the light).
    if (gizmoHad || primary.kind === "light") {
      const lead = primary.kind === "character" ? entityById(Number(primary.id)) : entities.find((e) => multi.has(e.id));
      if (lead) gizmoOnCharacter(lead);
      else if (primary.kind !== "character") gizmoToTarget(primary.kind, primary.id);
      restoreArmed();
    }
    renderEntities();
    // what was newly selected (and the thing that became the primary) blinks; a box asks for all it covered to blink
    const fresh = [...picks.filter((p) => !before.has(pickKey(p))), ...(!beforePrimary || pickKey(beforePrimary) !== pickKey(primary) ? [primary] : []), ...blink];
    const seen = new Set<string>();
    const blinking = fresh.filter((p) => !seen.has(pickKey(p)) && seen.add(pickKey(p)));
    const actors = blinking.flatMap((p) => { const e = p.kind === "character" ? entityById(Number(p.id)) : undefined; return e ? [e.actor] : []; });
    if (actors.length) viewer?.flash(actors);
    const markers = blinking.filter((p) => p.kind === "light" || p.kind === "camera").map((p) => ({ kind: p.kind as "light" | "camera", id: p.id }));
    if (markers.length) viewer?.flashMarkers(markers);
  }

  /** What Ctrl + C (or Copy in the outliner) took: characters, lights and cameras, pasted as copies. */
  let clipboard: Pick[] = [];
  let pasting = false;
  /** Adds a copy of everything on the clipboard, and selects the copies. */
  async function pasteClipboard() {
    if (pasting || !clipboard.length) return;
    pasting = true;
    try {
      const v = ensureViewer();
      const made: Pick[] = [];
      for (const p of clipboard) {
        if (p.kind === "character") {
          const e = entityById(Number(p.id));
          if (!e) continue;
          selectEntity(e);
          const before = new Set(entities.map((x) => x.id));
          await addEntity(true, false, settings().pasteInPlace);
          const fresh = entities.find((x) => !before.has(x.id));
          if (fresh) made.push({ kind: "character", id: String(fresh.id) });
        } else if (p.kind === "light") {
          for (const id of lightingUi?.duplicate([p.id]) ?? []) made.push({ kind: "light", id });
        } else if (p.kind === "camera") {
          const copy = v.cameras.duplicate(p.id);
          if (copy) made.push({ kind: "camera", id: copy.id });
        } else if (p.kind === "particle") {
          const f = fxById(p.id);
          if (!f || sceneFx.length >= MAX_PLACED_EFFECTS) continue;
          const copy: PlacedEffect = { ...structuredClone(f), id: `fx${nextFx++}`, name: f.name.endsWith(" copy") ? f.name : `${f.name} copy` };
          sceneFx.splice(sceneFx.indexOf(f) + 1, 0, copy);
          made.push({ kind: "particle", id: copy.id });
        }
      }
      syncFx();
      if (made.length) selectPicks(made, made[made.length - 1]);
      renderEntities();
      recordAdd("Paste", made);
    } finally { pasting = false; }
  }
  window.addEventListener("keydown", (ev) => {
    if (ev.defaultPrevented) return;
    const copy = hotkeyMatches("edit.copy", ev);
    if (!copy && !hotkeyMatches("edit.paste", ev)) return;
    const target = ev.target as HTMLElement | null;
    if (target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    // text that is selected somewhere is the browser's to copy
    if (copy && (window.getSelection()?.toString().length ?? 0) > 0) return;
    if (document.getElementById("view")?.hidden || play?.active || viewer?.cameras.editing || selected?.actor.isPosing) return;
    ev.preventDefault();
    if (copy) { if (!nothingSelected) clipboard = currentPicks().map((p) => ({ ...p })); }
    else void pasteClipboard();
  });

  // --- undo of what the scene is made of -------------------------------------------------------------------

  /** A thing taken out of the scene, with all it takes to put it back. */
  type Captured =
    | { kind: "character"; id: number; index: number; data: SceneEntity; history: PlacementHistory | null }
    | { kind: "light"; id: string; index: number; light: RigLight }
    | { kind: "camera"; id: string; index: number; camera: SceneCamera }
    | { kind: "particle"; id: string; index: number; effect: PlacedEffect };

  function capturePick(p: Pick): Captured | null {
    if (p.kind === "character") {
      const e = entityById(Number(p.id));
      if (!e) return null;
      return { kind: "character", id: e.id, index: entities.indexOf(e), data: serializeEntity(e), history: ensureViewer().takePlacementHistory(e.actor) };
    }
    if (p.kind === "light") {
      const c = lightingUi?.capture(p.id);
      return c ? { kind: "light", id: p.id, index: c.index, light: c.light } : null;
    }
    if (p.kind === "particle") {
      const f = fxById(p.id);
      return f ? { kind: "particle", id: f.id, index: sceneFx.indexOf(f), effect: structuredClone(f) } : null;
    }
    const c = ensureViewer().cameras.capture(p.id);
    return c ? { kind: "camera", id: p.id, index: c.index, camera: c.camera } : null;
  }
  const stillThere = (c: Captured) =>
    c.kind === "character" ? !!entityById(c.id) : c.kind === "light" ? currentLights().lights.some((l) => l.id === c.id) : c.kind === "particle" ? !!fxById(c.id) : !!viewer?.cameras.cameras.some((x) => x.id === c.id);
  const capturePicks = (picks: Pick[]) => picks.flatMap((p) => { const c = capturePick(p); return c ? [c] : []; });

  /** Takes things out again (the redo of a deletion; undo of an addition). */
  function removeCaptured(caps: Captured[]) {
    for (const c of caps) if (c.kind === "character") { const e = entityById(c.id); if (e) removeEntity(e); }
    for (const c of caps.filter((x) => x.kind === "light").reverse()) lightingUi?.remove(c.id);
    for (const c of caps) if (c.kind === "camera") ensureViewer().cameras.remove(c.id);
    if (caps.some((c) => c.kind === "particle")) { sceneFx = sceneFx.filter((f) => !caps.some((c) => c.kind === "particle" && c.id === f.id)); syncFx(); }
    renderEntities();
  }

  /** Puts things back where they were: characters get their model, pose and place again (and the history of their placement). */
  async function reinstate(caps: Captured[]) {
    const v = ensureViewer();
    const chars = caps.filter((c): c is Extract<Captured, { kind: "character" }> => c.kind === "character").sort((a, b) => a.index - b.index);
    if (chars.length) {
      const { byId, paints } = await itemLookups();
      for (const c of chars) {
        if (entityById(c.id)) continue;
        const e = buildEntity(c.data, byId, paints, c.id);
        entities.splice(Math.min(c.index, entities.length), 0, e);
        nextEntity = Math.max(nextEntity, e.id + 1);
        renderEntities();
        await showSaved(e, c.data);
        if (c.history) v.givePlacementHistory(e.actor, c.history);
      }
    }
    for (const c of caps) if (c.kind === "light") lightingUi?.insert(c.light, c.index);
    for (const c of caps) if (c.kind === "camera") v.cameras.insert(c.camera, c.index);
    for (const c of caps) if (c.kind === "particle" && !fxById(c.id)) sceneFx.splice(Math.min(c.index, sceneFx.length), 0, structuredClone(c.effect));
    if (caps.some((c) => c.kind === "particle")) syncFx();
    const picks = caps.filter((c) => stillThere(c)).map((c): Pick => ({ kind: c.kind, id: String(c.id) }));
    renderEntities();
    if (picks.length) selectPicks(picks, picks[picks.length - 1]);
    v.charactersChanged();
  }

  /** What the outliner shows of the things in it, that edits of the outliner change (the folders, the order, the names ...). */
  interface Structure {
    groups: HierarchyGroup[];
    order: number[];
    chars: Map<number, { name?: string; hidden: boolean; group?: string }>;
    lights: Map<string, { name: string; enabled: boolean; group?: string }>;
    cameras: Map<string, { name: string; group?: string }>;
    effects: Map<string, { name: string; hidden: boolean; group?: string }>;
    effectOrder: string[];
  }
  function structure(): Structure {
    return {
      groups: groups.map((g) => ({ ...g })),
      order: entities.map((e) => e.id),
      chars: new Map(entities.map((e) => [e.id, { name: e.name, hidden: !!e.hidden, group: e.group }])),
      lights: new Map(currentLights().lights.map((l) => [l.id, { name: l.name, enabled: l.enabled !== false, group: l.group }])),
      cameras: new Map((viewer?.cameras.cameras ?? []).map((c) => [c.id, { name: c.name, group: c.group }])),
      effects: new Map(sceneFx.map((f) => [f.id, { name: f.name, hidden: !!f.hidden, group: f.group }])),
      effectOrder: sceneFx.map((f) => f.id),
    };
  }
  /** Puts what is still in the scene the way a snapshot has it. */
  function applyStructure(s: Structure) {
    groups = s.groups.map((g) => ({ ...g }));
    for (const e of entities) {
      const was = s.chars.get(e.id);
      if (was) { e.name = was.name; e.hidden = was.hidden; e.group = was.group; }
    }
    const rank = new Map(s.order.map((id, i) => [id, i]));
    entities.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
    for (const l of currentLights().lights) {
      const was = s.lights.get(l.id);
      if (!was) continue;
      if (l.name !== was.name) lightingUi?.rename(l.id, was.name);
      if ((l.enabled !== false) !== was.enabled) lightingUi?.setEnabled(l.id, was.enabled);
      if (l.group !== was.group) lightingUi?.setGroup([l.id], was.group);
    }
    const rig = viewer?.cameras;
    if (rig) {
      for (const c of rig.cameras) {
        const was = s.cameras.get(c.id);
        if (!was) continue;
        c.name = was.name;
        if (was.group) c.group = was.group; else delete c.group;
      }
      rig.refresh();
    }
    for (const f of sceneFx) {
      const was = s.effects.get(f.id);
      if (!was) continue;
      f.name = was.name;
      f.hidden = was.hidden || undefined;
      if (was.group) f.group = was.group; else delete f.group;
    }
    const fxRank = new Map(s.effectOrder.map((id, i) => [id, i]));
    sceneFx.sort((a, b) => (fxRank.get(a.id) ?? 1e9) - (fxRank.get(b.id) ?? 1e9));
    syncFx();
    renderEntities();
  }

  /** Records an edit that something else did: its undo puts the snapshot back, its redo puts the snapshot of after back. */
  function recordStructure(label: string, before: Structure) {
    const after = structure();
    editHistory.push({ label, undo: () => applyStructure(before), redo: () => applyStructure(after) });
  }

  /** Records what was added (the undo takes it out again, the redo puts it back as it was). */
  function recordAdd(label: string, picks: Pick[]) {
    if (!picks.length) return;
    let caps: Captured[] = []; // taken when it is undone: by then the model is loaded
    editHistory.push({
      label,
      undo: () => { caps = capturePicks(picks); removeCaptured(caps); },
      redo: () => reinstate(caps),
    });
  }

  /** The hooks of the outliner, with every edit they make recorded for undo. */
  function withUndo(raw: HierarchyHooks): HierarchyHooks {
    const edit = <A extends unknown[]>(label: string | ((...a: A) => string), fn: (...a: A) => void) => (...a: A) => {
      const before = structure();
      fn(...a);
      recordStructure(typeof label === "string" ? label : label(...a), before);
    };
    /** A deletion: what goes is captured, the undo puts it back and then the folders as they were; the redo deletes it again. */
    const deletion = (label: string, picks: Pick[], run: () => void) => {
      const before = structure();
      const caps = capturePicks(picks);
      run();
      const gone = caps.filter((c) => !stillThere(c));
      if (!gone.length && JSON.stringify(before.groups) === JSON.stringify(groups)) return;
      const after = structure();
      editHistory.push({
        label,
        undo: async () => { await reinstate(gone); applyStructure(before); },
        redo: () => { run(); applyStructure(after); },
      });
    };
    const named = (picks: Pick[]) => (picks.length === 1 ? { character: "model", light: "light", camera: "camera", particle: "effect" }[picks[0].kind] : "items");
    return {
      ...raw,
      rename: edit((p) => `Rename ${p.kind}`, raw.rename),
      setOff: edit((picks, off) => (off ? "Hide" : "Show") + " " + named(picks), raw.setOff),
      move: edit("Move", raw.move),
      renameGroup: edit("Rename folder", raw.renameGroup),
      toggleGroupHidden: edit("Hide folder", raw.toggleGroupHidden),
      nestGroup: edit("Move folder", raw.nestGroup),
      newGroup: (parent) => {
        const before = structure();
        const id = raw.newGroup(parent);
        recordStructure("Add folder", before);
        return id;
      },
      remove: (picks) => deletion("Delete " + named(picks), picks, () => raw.remove(picks)),
      removeGroup: (id, withContents) => {
        const inside = withDescendants(groups, id);
        const picks: Pick[] = withContents
          ? [
              ...entities.filter((e) => e.group && inside.has(e.group)).map((e): Pick => ({ kind: "character", id: String(e.id) })),
              ...currentLights().lights.filter((l) => l.group && inside.has(l.group)).map((l): Pick => ({ kind: "light", id: l.id })),
              ...(viewer?.cameras.cameras ?? []).filter((c) => c.group && inside.has(c.group)).map((c): Pick => ({ kind: "camera", id: c.id })),
              ...sceneFx.filter((f) => f.group && inside.has(f.group)).map((f): Pick => ({ kind: "particle", id: f.id })),
            ]
          : [];
        deletion("Delete folder", picks, () => raw.removeGroup(id, withContents));
      },
    };
  }

  let hierarchyView: ReturnType<typeof createHierarchy> | null = null;
  let outlinerHooks: HierarchyHooks | null = null;
  const hierarchy = () => (hierarchyView ??= createHierarchy(els.entities.list, (outlinerHooks = withUndo({
    select: selectPicks,
    rename: (pick, name) => {
      if (pick.kind === "character") {
        const e = entityById(Number(pick.id));
        if (e) e.name = name || undefined;
        renderEntities();
      } else if (!name) return;
      else if (pick.kind === "light") lightingUi?.rename(pick.id, name);
      else if (pick.kind === "particle") { const f = fxById(pick.id); if (f) f.name = name; renderEntities(); }
      else {
        const rig = ensureViewer().cameras;
        const camera = rig.cameras.find((c) => c.id === pick.id);
        if (camera) camera.name = name;
        rig.refresh();
      }
    },
    setOff: (picks, off) => {
      let changed = false;
      for (const p of picks) {
        if (p.kind !== "character") continue;
        const e = entityById(Number(p.id));
        if (e) { e.hidden = off; changed = true; }
      }
      for (const p of picks) if (p.kind === "light") lightingUi?.setEnabled(p.id, !off);
      for (const p of picks) { const f = p.kind === "particle" ? fxById(p.id) : undefined; if (f) { f.hidden = off || undefined; changed = true; } }
      if (picks.some((p) => p.kind === "particle")) syncFx();
      if (changed) renderEntities();
    },
    toggleFog: (id) => {
      const e = entityById(id);
      if (e) e.actor.fogged = !e.actor.fogged;
      renderEntities();
    },
    effectMenu: (id) => effectMenu(id),
    selectItem: (character, item) => selectOutlinerItem(character, item),
    setItemOff: (character, item, off) => setOutlinerItemOff(character, item, off),
    removeItem: (character, item) => removeOutlinerItem(character, item),
    attachMenu: (id) => {
      const e = entityById(id);
      if (!e || !isPropEntity(e)) return [];
      const host = hostOf(e);
      const hosts = attachHosts(e).filter((h) => h.host !== host);
      return [
        // (bonemerged on one it shares bones with; held on the head (or first) bone of any other with an armature)
        ...hosts.map((h) => ({ label: h.merge ? `Attach to ${entityTitle(h.host)}` : `Attach to ${entityTitle(h.host)} (${defaultAttachBone(h.host)})`, run: () => (h.merge ? attachProp(e, h.host) : attachProp(e, h.host, defaultAttachBone(h.host))) })),
        ...(host ? [{ label: `Detach from ${entityTitle(host)}`, run: () => attachProp(e, null) }] : []),
        ...(!host && !hosts.length ? [{ label: "Attach to (nothing with bones in the scene)", run: () => {}, disabled: true }] : []),
      ];
    },
    clearParticles: (id) => {
      const e = entityById(id);
      if (e) viewer?.clearWeaponEffects(e.actor);
      renderEntities();
    },
    lookThrough: (id) => lookThroughCamera(id),
    // the follow label: follows the character (the way the last one was followed) or lets go; the follow hotkey switches the way
    cycleFollow: (id) => {
      const e = entities.find((x) => x.id === id);
      if (!e || !viewer) return;
      if (viewer.following?.actor === e.actor) viewer.stopFollowing();
      else viewer.focusActor(e.actor);
    },
    remove: (picks) => {
      for (const p of picks) {
        if (p.kind !== "character") continue;
        const e = entityById(Number(p.id));
        if (e) removeEntity(e);
      }
      // lights are numbered by their place in the list: the last ones go first, so the numbers of the others stay
      const lightIds = picks.filter((p) => p.kind === "light").map((p) => p.id).sort((a, b) => Number(b.replace(/\D/g, "")) - Number(a.replace(/\D/g, "")));
      for (const id of lightIds) lightingUi?.remove(id);
      for (const p of picks) if (p.kind === "camera") ensureViewer().cameras.remove(p.id);
      if (picks.some((p) => p.kind === "particle")) {
        sceneFx = sceneFx.filter((f) => !picks.some((p) => p.kind === "particle" && p.id === f.id));
        syncFx();
        renderEntities();
      }
    },
    copy: (picks) => { clipboard = picks.map((p) => ({ ...p })); },
    paste: () => void pasteClipboard(),
    canPaste: () => clipboard.length > 0,
    focus: (id) => {
      const e = entityById(id);
      if (!e) return;
      selectEntity(e);
      viewer?.focusActor(e.actor);
    },
    setTag: (id, tag) => {
      const e = entityById(id);
      if (!e) return;
      e.tag = tag ?? undefined;
      renderEntities();
    },
    frame: (id) => {
      const e = entityById(id);
      if (!e) return;
      selectEntity(e);
      viewer?.focusBody(true);
    },
    move: (picks, group, anchor) => {
      const ids = picks.filter((p) => p.kind === "character").map((p) => Number(p.id));
      const moved = entities.filter((e) => ids.includes(e.id));
      for (const e of moved) e.group = group;
      const target = anchor ? entityById(anchor.id) : undefined;
      if (target && !moved.includes(target)) {
        // in the list the moved characters keep their order and sit right before (or after) the one they were dropped on
        const rest = entities.filter((e) => !moved.includes(e));
        rest.splice(rest.indexOf(target) + (anchor!.after ? 1 : 0), 0, ...moved);
        entities.splice(0, entities.length, ...rest);
      }
      const lightIds = picks.filter((p) => p.kind === "light").map((p) => p.id);
      if (lightIds.length) lightingUi?.setGroup(lightIds, group);
      for (const f of sceneFx) if (picks.some((p) => p.kind === "particle" && p.id === f.id)) { if (group) f.group = group; else delete f.group; }
      const cameraIds = picks.filter((p) => p.kind === "camera").map((p) => p.id);
      if (cameraIds.length) {
        const rig = ensureViewer().cameras;
        for (const c of rig.cameras) if (cameraIds.includes(c.id)) { if (group) c.group = group; else delete c.group; }
        rig.refresh();
      }
      renderEntities();
    },
    selectRig: (id) => selectRig(id),
    mapOff: (off) => {
      if (!worldMap) return;
      worldMap.group.visible = !off;
      // (a hidden map is silent)
      if (off && viewer) worldSounds?.update(viewer.camera, false);
      syncMapRow();
    },
    // (on: the map lights the scene as the game, its baked light on the map and the characters; off: the characters by your lights)
    mapLight: (on) => changeMapSettings(on ? { ...mapSettings, characters: "map", world: "baked" } : { ...mapSettings, characters: "own" }),
    selectMap: () => {
      // (the characters selected stay so: the map's spawn points can take them)
      nothingSelected = false;
      selLights = new Set();
      selCameras = new Set();
      propsKind = "map";
      mapPanel.refresh();
      renderEntities();
    },
    mapRemove: () => removeWorldMap(),
    newGroup: (parent) => {
      const id = crypto.randomUUID();
      groups = [...groups, { id, name: newGroupName(groups), ...(parent ? { parent } : {}) }];
      renderEntities();
      return id;
    },
    renameGroup: (id, name) => {
      groups = groups.map((g) => (g.id === id ? { ...g, name } : g));
      renderEntities();
    },
    toggleGroupHidden: (id) => {
      const now = !groups.find((g) => g.id === id)?.hidden;
      groups = groups.map((g) => (g.id === id ? { ...g, hidden: now } : g));
      // hiding a folder also turns the lights in it (and in the folders inside it) off; showing it turns them on
      const inside = withDescendants(groups, id);
      for (const l of currentLights().lights) if (l.group && inside.has(l.group)) lightingUi?.setEnabled(l.id, !now);
      renderEntities();
    },
    removeGroup: (id, withContents) => {
      const gone = groups.find((g) => g.id === id);
      if (!gone) return;
      const inside = withDescendants(groups, id);
      const lights = currentLights().lights;
      const cameras = viewer?.cameras;
      if (withContents) {
        for (const e of [...entities]) if (e.group && inside.has(e.group)) removeEntity(e);
        // lights are numbered by their place in the list: the last ones go first, so the numbers of the others stay
        for (const l of lights.filter((x) => x.group && inside.has(x.group)).sort((a, b) => Number(b.id.replace(/\D/g, "")) - Number(a.id.replace(/\D/g, "")))) lightingUi?.remove(l.id);
        if (cameras) for (const c of [...cameras.cameras]) if (c.group && inside.has(c.group)) cameras.remove(c.id);
        sceneFx = sceneFx.filter((f) => !(f.group && inside.has(f.group)));
        syncFx();
        groups = groups.filter((g) => !inside.has(g.id));
        // a character that could not be removed (the last one) stays, out of the folder
        for (const e of entities) if (e.group && inside.has(e.group)) e.group = gone.parent;
      } else {
        groups = groups.filter((g) => g.id !== id).map((g) => {
          if (g.parent !== id) return g;
          const { parent: _gone, ...rest } = g;
          return gone.parent ? { ...rest, parent: gone.parent } : rest;
        });
        for (const e of entities) if (e.group === id) e.group = gone.parent;
        for (const f of sceneFx) if (f.group === id) { if (gone.parent) f.group = gone.parent; else delete f.group; }
        const loose = lights.filter((l) => l.group === id).map((l) => l.id);
        if (loose.length) lightingUi?.setGroup(loose, gone.parent);
        if (cameras) {
          for (const c of cameras.cameras) if (c.group === id) { if (gone.parent) c.group = gone.parent; else delete c.group; }
          cameras.refresh();
        }
      }
      renderEntities();
    },
    nestGroup: (id, parent, before) => {
      if (isInside(groups, parent, id)) return;
      const moved = groups.find((g) => g.id === id);
      if (!moved) return;
      const rest = groups.filter((g) => g.id !== id);
      const at = before ? rest.findIndex((g) => g.id === before) : -1;
      const placed = { ...moved, parent };
      if (!parent) delete placed.parent;
      rest.splice(at < 0 ? rest.length : at, 0, placed);
      groups = rest;
      renderEntities();
    },
  }))));

  // Delete in the viewport takes out what is selected, as it does in the outliner (which handles its own key when it has the focus)
  window.addEventListener("keydown", (ev) => {
    if (ev.defaultPrevented || !hotkeyMatches("outliner.delete", ev)) return;
    const target = ev.target as HTMLElement | null;
    if (target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active || viewer?.cameras.editing || viewer?.modalActive || selected?.actor.isPosing || nothingSelected) return;
    const picks = currentPicks();
    if (!picks.length) return;
    ev.preventDefault();
    hierarchy();
    outlinerHooks?.remove(picks);
  });

  const pickKey = (p: Pick) => `${p.kind}:${p.id}`;
  /** Everything that is selected now. */
  function currentPicks(): Pick[] {
    return [
      ...entities.filter((e) => multi.has(e.id)).map((e): Pick => ({ kind: "character", id: String(e.id) })),
      ...[...selLights].map((id): Pick => ({ kind: "light", id })),
      ...[...selCameras].map((id): Pick => ({ kind: "camera", id })),
      ...[...selFx].map((id): Pick => ({ kind: "particle", id })),
    ];
  }
  /** The selected thing that the properties show. */
  function currentPrimary(): Pick | null {
    if (propsKind === "character") return selected ? { kind: "character", id: String(selected.id) } : null;
    if (propsKind === "light") return { kind: "light", id: currentLights().rig.selected ?? "" };
    if (propsKind === "effect" || propsKind === "rig" || propsKind === "map") return null;
    if (propsKind === "particle") return { kind: "particle", id: propsFx };
    return { kind: "camera", id: propsCamera };
  }
  /** Frames the selected thing that the properties show (a character, a light, a camera, the whole map); false: nothing to frame. */
  function focusPrimary(): boolean {
    const pick = currentPrimary(), v = viewer;
    if (v && !nothingSelected && propsKind === "map") {
      const box = worldMap?.viewBounds();
      if (!box) return false;
      v.focusMap(box);
      return true;
    }
    if (!pick || !v) return false;
    if (pick.kind === "character") {
      const e = entityById(Number(pick.id));
      if (!e?.actor.hasModel) return false;
      v.focusActor(e.actor);
      return true;
    }
    if (pick.kind === "particle") {
      const f = fxById(pick.id);
      if (!f) return false;
      v.focusPoint(new THREE.Vector3().fromArray(f.position), 60 * f.scale);
      return true;
    }
    const at = pick.kind === "light" ? v.lightGizmos.placeOfId(pick.id) : v.cameras.cameras.find((c) => c.id === pick.id)?.position;
    if (!at) return false;
    v.focusPoint(Array.isArray(at) ? new THREE.Vector3().fromArray(at) : at, 30);
    return true;
  }
  /** What a box (or a click) of the box select tool covers becomes the selection, is added to it, or is taken from it. */
  function applyBox(hits: BoxHits<Actor>, mode: BoxMode) {
    const hitPicks: Pick[] = [
      ...hits.actors.flatMap((a) => { const e = entities.find((x) => x.actor === a); return e ? [{ kind: "character", id: String(e.id) } as Pick] : []; }),
      ...hits.lights.map((id): Pick => ({ kind: "light", id })),
      ...hits.cameras.map((id): Pick => ({ kind: "camera", id })),
    ];
    const next = combine(currentPicks(), hitPicks, mode, pickKey);
    if (!next.length) {
      // a box (or a click) over nothing clears the selection; taking away everything that was selected leaves it as it is
      if (mode === "replace") deselectAll();
      return;
    }
    const was = currentPrimary();
    const primary = (was && next.find((p) => pickKey(p) === pickKey(was))) || next[next.length - 1];
    selectPicks(next, primary, mode === "subtract" ? [] : hitPicks);
  }
  /** A click on empty space: nothing stays selected (the gizmo goes too). */
  function deselectAll() {
    if (viewer?.cameras.active || viewer?.rig.active || play?.active) return;
    // the gizmo goes with the selection, but its tools stay: they come back with the next thing that is selected
    const camEdit = !!viewer?.cameras.editing, lightEdit = !camEdit && !!viewer?.lightGizmos.active;
    if (camEdit) armedParts = { ...viewer!.cameras.parts };
    else if (lightEdit) armedParts = { ...viewer!.lightGizmos.parts };
    else if (gizmoEntity && !selected?.actor.isPosing) armedParts = { ...characterGizmoParts };
    nothingSelected = true;
    multi = new Set();
    selLights = new Set();
    selCameras = new Set();
    selFx = new Set();
    gizmoEntity = null;
    viewer?.setActorGizmo(null);
    viewer?.cameras.stopEditing();
    viewer?.hideLightMarker();
    applyGizmoParts();
    renderEntities();
  }

  /** Shift + click in the view: the thing clicked joins the selection (or leaves it when it was in, as long as something stays selected). */
  function shiftPick(pick: Pick) {
    const current = currentPicks();
    const has = current.some((p) => pickKey(p) === pickKey(pick));
    const next = has ? current.filter((p) => pickKey(p) !== pickKey(pick)) : [...current, pick];
    if (!next.length) return;
    const was = currentPrimary();
    const primary = has ? (was && next.find((p) => pickKey(p) === pickKey(was))) || next[next.length - 1] : pick;
    selectPicks(next, primary, has ? [] : [pick]);
  }
  let boxTool: ReturnType<typeof createBoxSelect<Actor>> | null = null;
  window.addEventListener("keydown", (ev) => {
    if (!hotkeyMatches("select.box", ev) || ev.repeat || ev.defaultPrevented) return;
    const target = ev.target as HTMLElement | null;
    if (target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active) return;
    boxTool?.quick();
    ev.preventDefault();
  });

  /** Whether a gizmo is showing, on a character, a light or a camera. */
  const gizmoShowing = () => !!gizmoEntity || !!viewer?.cameras.editing || !!viewer?.lightGizmos.active;
  /** Whether a gizmo is up, or was taken away by a click on empty space (it comes back with the next selection). */
  const gizmoWanted = () => gizmoShowing() || !!armedParts;
  /** The gizmo is back on something: it has the tools it had before the click on empty space. */
  function restoreArmed() {
    if (!armedParts) return;
    if (gizmoEntity && !selected?.actor.isPosing) characterGizmoParts = { ...armedParts };
    armedParts = null;
    applyGizmoParts();
  }

  /** Puts the gizmo on this character (from another character, a light or a camera, or from nowhere). */
  function gizmoOnCharacter(e: Entity) {
    if (gizmoEntity === e || e.actor.isPosing) return;
    const cameraHadIt = !!viewer?.cameras.editing, lightHadIt = !!viewer?.lightGizmos.active;
    if (cameraHadIt) viewer?.cameras.stopEditing();
    if (lightHadIt) viewer?.hideLightMarker();
    // a gizmo that comes from a light, a camera or nowhere starts with the move arrows; one that comes from another character keeps its tools
    if (cameraHadIt || lightHadIt || !gizmoEntity) characterGizmoParts = { move: true, rotate: false, scale: false, view: false };
    gizmoEntity = e;
    viewer?.setActorGizmo(e.actor);
    applyGizmoParts();
  }

  /** The pictures of the models in the outliner (a prop's, an NPC's, a building's), by model path: made once, as the props browser's. */
  const modelPictures = new Map<string, string | null>();
  /** The picture of an entity's model for its outliner row ("" until it is made, or when it cannot be). */
  function modelPicture(e: Entity): string {
    const path = classPath(e.cls);
    if (!modelPictures.has(path)) {
      modelPictures.set(path, null);
      void propThumbnail(path).then((url) => {
        modelPictures.set(path, url);
        if (url && entities.some((x) => classPath(x.cls) === path)) renderEntities();
      }).catch(() => undefined);
    }
    return modelPictures.get(path) ?? "";
  }

  /** Shows or hides each character in the view, as its eye and its groups say. */
  function applyListVisibility() {
    // (a prop attached to a character is drawn on it: its own copy is hidden)
    for (const e of entities) e.actor.setListHidden(entityHidden(groups, { group: e.group, hidden: e.hidden }) || (!!hostOf(e) && !e.attachBone));
  }

  /** The lights as the lighting tab lists them (the fixed ones in Simple mode, the added ones in Advanced). */
  function currentLights() {
    const value = viewer?.getLight() ?? pendingLight;
    const rig = parseLightingRig(value.rig, value);
    return { rig, lights: rig.lights };
  }

  function renderEntities() {
    const { rig: lightRig, lights } = currentLights();
    const cameraRig = viewer?.cameras;
    multi = new Set([...multi].filter((id) => entityById(id)));
    selLights = new Set([...selLights].filter((id) => lights.some((l) => l.id === id)));
    selCameras = new Set([...selCameras].filter((id) => cameraRig?.cameras.some((c) => c.id === id)));
    selFx = new Set([...selFx].filter((id) => fxById(id)));
    if (propsKind === "particle" && !fxById(propsFx)) { propsKind = "character"; nothingSelected = true; }
    if (!nothingSelected && propsKind === "particle") selFx.add(propsFx);
    // the character or camera the properties show is selected. A light is not added here from the light list's own idea of its selected
    // light: while a pick is being made that can still be the previous one, which then stayed selected as well. Whatever selects a light
    // puts it in selLights itself.
    if (!nothingSelected) {
      if (propsKind === "character" && selected) multi.add(selected.id);
      if (propsKind === "camera" && cameraRig?.cameras.some((c) => c.id === propsCamera)) selCameras.add(propsCamera);
    }
    const targetKey = cosmeticTargets().map((e) => `${e.id}:${gameClassOf(e.cls)}`).join();
    if (targetKey !== lastTargetKey) {
      lastTargetKey = targetKey;
      itemsUi.targetsChanged();
    }
    viewer?.setSelectionHighlight(entities.filter((e) => multi.has(e.id)).map((e) => e.actor), [...selLights], [...selCameras]);
    const group = !!gizmoEntity && multi.has(gizmoEntity.id);
    viewer?.setGizmoGroup(group ? entities.filter((e) => multi.has(e.id) && e !== gizmoEntity).map((e) => e.actor) : [], group ? [...selLights] : [], group ? [...selCameras] : []);
    applyListVisibility();
    applyProps();
    const nodes: OutlinerNode[] = [
      ...entities.map((e): OutlinerNode => ({
        kind: "character",
        id: String(e.id),
        label: entityLabel(e),
        keywords: [classLabelOf(e.cls), e.held?.displayName, ...e.items.loadout.map((x) => x.item.displayName), ...e.wornWeapons.map((w) => w.displayName)].filter(Boolean).join(" · "),
        items: outlinerItems(e),
        group: e.group,
        selected: multi.has(e.id),
        off: e.hidden,
        removable: true,
        // a prop is on no team: it wears a skin, and says so only when it has more than one
        ...(skinsOf(e) === 0 ? { team: e.team } : skinsOf(e) > 1 ? { skin: e.team } : {}),
        // (a robot has its class's icon; a prop, an NPC or a building the picture of its model)
        icon: buttons.get(robotOf(e.cls) ? CLASSES.find(([, , g]) => g === gameClassOf(e.cls))?.[1] ?? e.cls : e.cls)?.querySelector("img")?.src || modelPicture(e),
        ...(e.tag ? { tag: e.tag } : {}),
        fogged: e.actor.fogged,
        follow: viewer?.following?.actor === e.actor ? viewer.following.mode : null,
        canClearParticles: !!viewer?.hasFrozenWeaponEffects(e.actor),
      })),
      ...lights.map((l): OutlinerNode => ({ kind: "light", id: l.id, label: l.name, sub: l.type, keywords: l.type, group: l.group, selected: selLights.has(l.id), off: !l.enabled, removable: true })),
      ...(cameraRig?.cameras ?? []).map((c): OutlinerNode => ({ kind: "camera", id: c.id, label: c.name, sub: c.ratio, keywords: c.ratio, group: c.group, selected: selCameras.has(c.id), off: false, removable: true, viewing: cameraRig?.active === c.id })),
      ...sceneFx.map((f): OutlinerNode => ({ kind: "particle", id: f.id, label: f.name, sub: f.name === f.system ? "effect" : f.system, keywords: `effect particle ${f.system}`, group: f.group, selected: selFx.has(f.id), off: !!f.hidden, removable: true })),
    ];
    const primary: Pick | null = nothingSelected || propsKind === "effect" || propsKind === "rig" || propsKind === "map" || propsKind === "item" ? null : propsKind === "particle" ? { kind: "particle", id: propsFx } : propsKind === "character" ? (selected ? { kind: "character", id: String(selected.id) } : null) : propsKind === "light" ? { kind: "light", id: lightRig.selected ?? "" } : { kind: "camera", id: propsCamera };
    hierarchy().render(nodes, groups, primary, !nothingSelected && propsKind === "rig" ? propsRig : undefined);
    syncMapRow();
  }

  /** The pictures of the items the outliner shows under the characters (by image path; null: none), read once each. */
  const outlinerIcons = new Map<string, string | null>();
  const outlinerIcon = (item: ItemInfo, style = 0): string | undefined => {
    const image = itemImageFor(item, style);
    if (!image) return undefined;
    if (!outlinerIcons.has(image)) {
      outlinerIcons.set(image, null);
      void itemIcon(image).then((url) => { outlinerIcons.set(image, url); if (url) renderEntities(); }).catch(() => undefined);
    }
    return outlinerIcons.get(image) ?? undefined;
  };
  /** The outliner drawn again at the next frame (what a character wears changed: once for many changes). */
  let outlinerQueued = false;
  function queueOutliner() {
    if (outlinerQueued) return;
    outlinerQueued = true;
    requestAnimationFrame(() => { outlinerQueued = false; if (hierarchyView) renderEntities(); });
  }
  /** Whether an item of a character is the one the properties show. */
  const isPropsItem = (e: Entity, id: number) => !nothingSelected && propsKind === "item" && selected === e && propsItem === id;
  /** What a character wears and holds, as the outliner's rows under it: the cosmetics (in loadout order), then the weapons. */
  function outlinerItems(e: Entity): OutlinerItem[] {
    if (isPropEntity(e) || isBuildingCls(e.cls)) return [];
    const cls = gameClassOf(e.cls);
    // (the selected character's loadout is the Cosmetics panel's, kept in it until another is selected)
    let loadout = e.items.loadout;
    if (e === selected) { try { loadout = itemsUi.getState().loadout; } catch { /* the panel is not made yet */ } }
    const cosmetics = loadout.filter((x) => itemUsableBy(x.item, cls)).map((x): OutlinerItem => ({
      id: String(x.item.id), label: x.item.displayName, kind: "cosmetic", sub: x.item.slot && x.item.slot !== "misc" ? x.item.slot : "cosmetic",
      icon: outlinerIcon(x.item, x.style), off: !!x.hidden, hideable: true, removable: true, ...(isPropsItem(e, x.item.id) ? { selected: true } : {}),
    }));
    const weapons: OutlinerItem[] = [
      ...(e.held ? [{ id: String(e.held.id), label: e.held.displayName, kind: "weapon" as const, sub: e.held.slot, icon: outlinerIcon(e.held), off: !!e.weaponHidden, hideable: e.held.slot !== "taunt", removable: false, held: true, ...(isPropsItem(e, e.held.id) ? { selected: true } : {}) }] : []),
      // (the Gunslinger equipped while another weapon is out: his arm, taken off with its ×)
      ...(e.equippedArm && e.equippedArm !== e.held && itemUsableBy(e.equippedArm, cls) ? [{ id: String(e.equippedArm.id), label: e.equippedArm.displayName, kind: "weapon" as const, sub: "arm", icon: outlinerIcon(e.equippedArm), off: false, hideable: false, removable: true, ...(isPropsItem(e, e.equippedArm.id) ? { selected: true } : {}) }] : []),
      ...e.wornWeapons.filter((w) => w !== e.held && itemUsableBy(w, cls)).map((w): OutlinerItem => ({ id: String(w.id), label: w.displayName, kind: "weapon", sub: w.slot, icon: outlinerIcon(w), off: false, hideable: false, removable: false, ...(isPropsItem(e, w.id) ? { selected: true } : {}) })),
    ];
    return [...cosmetics, ...weapons];
  }
  /** An item row of the outliner picked: its character selected, its card (Cosmetics or Weapons) shown, the Attributes on it. */
  function selectOutlinerItem(character: number, item: OutlinerItem, reveal = true) {
    const e = entityById(character);
    if (!e) return;
    const pick: Pick = { kind: "character", id: String(character) };
    if (selected !== e || (propsKind !== "character" && propsKind !== "item")) selectPicks([pick], pick);
    const id = Number(item.id);
    // (the properties show it: its settings, what the Attributes panel was; its card flashes where it is shown)
    propsItem = id;
    propsKind = "item";
    if (item.kind === "cosmetic") requestAnimationFrame(() => itemsUi.reveal(id));
    if (attrItems(e).some((it) => it.id === id) && attrItem !== id) { attrItem = id; qcFinder.focusItem(id); }
    if (reveal) document.dispatchEvent(new CustomEvent("workbench:reveal-panel", { detail: "properties" }));
    syncPanePickers();
    renderEntities();
  }
  function setOutlinerItemOff(character: number, item: OutlinerItem, off: boolean) {
    const e = entityById(character);
    if (!e) return;
    if (item.kind === "weapon") {
      if (!item.held) return;
      e.weaponHidden = off || undefined;
      void applyLoadout(e, e.applied);
      renderEntities();
      return;
    }
    // (a cosmetic: as its card's eye, on the character it is on)
    if (selected !== e) { const pick: Pick = { kind: "character", id: String(character) }; selectPicks([pick], pick); }
    itemsUi.setHidden(Number(item.id), off);
    renderEntities();
  }
  function removeOutlinerItem(character: number, item: OutlinerItem) {
    const e = entityById(character);
    if (!e) return;
    if (item.kind === "weapon") {
      if (e.equippedArm && String(e.equippedArm.id) === item.id && e.held?.id !== e.equippedArm.id) { e.equippedArm = null; void applyLoadout(e, e.applied); renderEntities(); }
      return;
    }
    if (selected !== e) { const pick: Pick = { kind: "character", id: String(character) }; selectPicks([pick], pick); }
    itemsUi.remove(Number(item.id));
    renderEntities();
  }

  /** Turns a character's gizmo on, or off when it is already on; only one gizmo shows at a time. */
  function toggleGizmo(e: Entity) {
    armedParts = null;
    if (selected?.actor.isPosing) exitPosing();
    gizmoEntity = gizmoEntity === e ? null : e;
    if (gizmoEntity) characterGizmoParts = { move: true, rotate: false, scale: false, view: false };
    applyGizmoParts();
    viewer?.setActorGizmo(gizmoEntity?.actor ?? null);
    renderEntities();
  }

  /** Adds a character next to the others, of the selected one's class and team, and selects it. */
  /** `inPlace`: the copy takes the place, turn and size of the one it copies (a paste), instead of a free spot in the row. */
  /** The class a new character has: the selected one's when that is a merc, else a Soldier. */
  function addedClass(): string {
    return selected && CLASSES.some(([, m]) => m === selected!.cls) ? selected.cls : DEFAULT_CLASS;
  }

  /** With `at` (a point of the view, where an entry of the Add menu was dropped) the character stands on the floor there. */
  async function addEntity(copy = false, record = true, inPlace = false, at?: { clientX: number; clientY: number }) {
    const v = ensureViewer();
    const base = selected;
    if (base) saveUi(base);
    const copiedPose = copy && base ? base.actor.snapshotCustomPose() : null;
    const pose = copiedPose && base ? { ...copiedPose, bones: base.actor.boneNames, editing: base.actor.isPosing } : undefined;
    // a character is a merc: of the selected one's class, unless that is no merc (an NPC, a building, a prop), when it is a Soldier;
    // Ctrl copies whatever is selected
    const merc = base && (copy || CLASSES.some(([, m]) => m === base.cls)) ? base : null;
    const e = newEntity(v.addActor(), merc?.cls ?? DEFAULT_CLASS, merc?.team ?? 0);
    // dropped: where the marker showed it, on the map's surface when there is one (the floor's height, not 0); added from the menu on a
    // map: on the map's floor in front
    const dropAt = at ? v.floorPointAt(at.clientX, at.clientY) : v.mapShown ? v.floorInFront() : null;
    if (dropAt) v.placeActorAt(e.actor, dropAt.x, dropAt.y, dropAt.z);
    e.group = hierarchy().activeGroup() ?? (copy ? base?.group : undefined);
    if (copy && base) e.actor.setScale(base.actor.scale);
    if (base?.hwm && e.cls === base.cls) e.hwm = true; // (a new merc of the selected one's class is drawn the same)
    if (base?.body && e.cls === base.cls) e.body = base.body;
    if (copy && base) e.actor.setEyesFollowCamera(base.actor.followsCamera);
    if (copy && base && inPlace) v.copyPlacement(base.actor, e.actor);
    // Ctrl + Add: a copy with the same cosmetics, paints, styles, weapon, expression and animation
    const source = copy && base ? base : undefined;
    if (source) {
      e.unusuals = { ...source.unusuals };
      e.items = { loadout: source.items.loadout.map((x) => ({ ...x })), activeId: source.items.activeId };
      e.held = source.held;
      e.wornWeapons = source.wornWeapons.slice();
      e.equippedArm = source.equippedArm ?? null;
      if (source.slotWeapons) e.slotWeapons = new Map(source.slotWeapons);
      if (source.festive) e.festive = new Set(source.festive);
      if (source.statClock) e.statClock = new Map(source.statClock);
      if (source.giftsGiven !== undefined) e.giftsGiven = source.giftsGiven;
      e.classSeen = source.classSeen;
      if (source.itemAttrs) e.itemAttrs = new Map([...source.itemAttrs].map(([id, a]) => [id, { ...a }]));
      if (source.spells) e.spells = new Map([...source.spells].map(([id, sp]) => [id, { ...sp }]));
      if (source.weaponStyles) e.weaponStyles = new Map(source.weaponStyles);
      if (source.packOnly) e.packOnly = new Set(source.packOnly);
      if (source.warPaints) e.warPaints = new Map([...source.warPaints].map(([id, p]) => [id, { ...p }]));
      if (source.weaponUnusuals) e.weaponUnusuals = new Map(source.weaponUnusuals);
      if (source.killstreaks) e.killstreaks = new Map(source.killstreaks);
      e.flex = new Map(source.flex);
      e.fx = { ...source.fx };
    }
    entities.push(e);
    selected = e;
    soleSelection(e);
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    if (record) recordAdd(copy ? "Copy model" : "Add model", [{ kind: "character", id: String(e.id) }]);
    await show(e, e.cls, source ? { seq: source.anim.seq, seqName: source.anim.seqName, encoded: source.anim.encoded.slice(), playback: () => source.actor.playback, pose } : undefined);
    if (!source) giveIdleWeapon(e); // (a new merc with the weapon of the idle it stands in)
    v.charactersChanged(); // the camera stays where it is
  }

  /**
   * Adds the nine classes in a row, left to right as in the game's group pictures (Pyro, Engineer, Spy, Heavy, Sniper, Scout, Soldier,
   * Demoman, Medic), in the team of the selected character, each starting in the same sequence: the reference pose, a competitive
   * win idle (with the stock weapon it is made for in hand) or loss idle (empty handed), or holding its stock primary, secondary or melee weapon in its idle.
   */
  async function addAllClasses(start: ClassesStart) {
    if (start === "website") return addPoseSet(WEBSITE_LINEUP, "TF2 website lineup");
    if (start === "team") return addMeetTheTeam();
    if (start === "mainmenu") {
      // the main menu poses side by side as the other poses of all classes are (the Spy with his revolver)
      const order = CLASSES.map(([, mdl]) => mdl);
      const set = MAIN_MENU_POSES.filter((c) => !c.variant || c.variant === "revolver").sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls));
      const gap = ensureViewer().getSpacing();
      return addPoseSet(set.map((c, i) => ({ ...c, at: [0, (i - (set.length - 1) / 2) * gap] as [number, number] })), "Main menu poses");
    }
    const v = ensureViewer();
    if (selected) saveUi(selected);
    const allGroup = spawnGroup("All classes");
    // (the competitive win idles are made for a weapon of each class, see COMPETITIVE_SLOT; the losers stand empty handed)
    const slot = (mdl: string) => (start === "ref" || start === "loser" ? null : start === "menu" ? MENU_SLOT[mdl] ?? "primary" : start === "winner" ? COMPETITIVE_SLOT[mdl] ?? "primary" : start);
    const db = start !== "ref" && start !== "loser" ? await loadItemDb().catch(() => null) : null;
    const team = selected && !isBuildingCls(selected.cls) ? selected.team : 0;
    const made: Entity[] = [];
    for (const mdl of ALL_CLASSES_ORDER) {
      const e = newEntity(v.addActor(), mdl, team);
      e.group = allGroup;
      const game = gameClassOf(mdl);
      const want = slot(mdl);
      if (db && want) e.held = db.weapons.find((w) => w.baseItem && itemUsableBy(w, game) && slotForClass(w, game) === want) ?? null;
      entities.push(e);
      made.push(e);
    }
    // in a row through the middle of the floor, the first on the left as the view looks at it; behind the characters already there
    const gap = v.getSpacing();
    const others = entities.filter((e) => !made.includes(e));
    // (the view's frame: x across, y up, z toward the camera)
    const depth = others.length ? Math.min(0, ...others.map((e) => e.actor.offset.z)) - ROW_BEHIND : 0;
    made.forEach((e, i) => v.placeActor(e.actor, (i - (made.length - 1) / 2) * gap, 0, depth, 0));
    markTeams();
    renderEntities();
    recordAdd("Add all classes", made.map((e) => ({ kind: "character" as const, id: String(e.id) })));
    const seqName = start === "ref" ? "ref" : start === "winner" ? "competitive_winnerstate_idle" : start === "loser" ? "competitive_loserstate_idle" : start === "menu" ? "SelectionMenu_Idle" : undefined;
    // (one class at a time: each loads its model and materials)
    for (const e of made) await show(e, e.cls, seqName ? { seqName } : undefined);
    // (into an empty scene: the first of them is the one the panels work on)
    if (!selected && made[0] && entities.includes(made[0])) selectEntity(made[0]);
    // the camera on all of them (not when the view looks through a camera of the scene)
    if (!v.cameras.active) v.focusAll(true);
    else v.charactersChanged();
  }

  /**
   * Adds the classes of a set of poses (the TF2 website's group picture, Valve's SFM session of it; the main menu pictures, AndyO's):
   * each in its pose with its weapon, in its place in the row, in a folder of their own (`title`), behind the characters already in the
   * scene. The poses are held (as a pose applied from the library is), so they can be edited in pose mode.
   */
  async function addPoseSet(lineup: LineupClass[], title: string) {
    const v = ensureViewer();
    if (selected) saveUi(selected);
    const folder = spawnGroup(title);
    const db = await loadItemDb().catch(() => null);
    const team = selected && !isBuildingCls(selected.cls) ? selected.team : 0;
    const made: [Entity, LineupClass][] = [];
    for (const entry of lineup) {
      const e = newEntity(v.addActor(), entry.cls, team);
      e.group = folder;
      e.held = (entry.weapon !== null && db?.weapons.find((w) => w.id === entry.weapon)) || null;
      entities.push(e);
      made.push([e, entry]);
    }
    // where each stands (the view's frame: x across, y up, z toward the camera; Source's y is across and x toward the camera)
    const others = entities.filter((e) => !made.some(([m]) => m === e));
    const depth = others.length ? Math.min(0, ...others.map((e) => e.actor.offset.z)) - ROW_BEHIND - Math.max(...lineup.map((c) => c.at[0])) : 0;
    for (const [e, entry] of made) v.placeActor(e.actor, entry.at[1], 0, depth + entry.at[0], 0);
    markTeams();
    renderEntities();
    recordAdd(`Add the ${title}`, made.map(([e]) => ({ kind: "character" as const, id: String(e.id) })));
    for (const [e, entry] of made) {
      await show(e, e.cls, { seqName: "ref" });
      if (!entities.includes(e)) continue;
      const base = e.actor.snapshotPose() ?? e.actor.bindPose();
      if (!base) continue;
      const { pose } = lineupPose(entry, e.actor.boneNames, base);
      e.actor.usePose(pose);
      e.actor.endPose();
    }
    if (!selected && made[0] && entities.includes(made[0][0])) selectEntity(made[0][0]);
    if (selected) { anim.show(selected.anim, selected.actor); syncPoseUi(); }
    if (!v.cameras.active) v.focusAll(true);
    else v.charactersChanged();
  }

  /**
   * Adds the nine mercs of the Meet the Team line-up (accurate_class_lineup.dmx), each where the session has him (MEET_THE_TEAM), in
   * his own "Meet the Team" pose, which brings his weapon, his face and his HWM model; in a folder of their own, behind the characters
   * already in the scene.
   */
  async function addMeetTheTeam() {
    const v = ensureViewer();
    if (selected) saveUi(selected);
    const folder = spawnGroup("Meet the Team");
    const team = selected && !isBuildingCls(selected.cls) ? selected.team : 0;
    const made: Entity[] = [];
    const others = entities.slice();
    const depth = others.length ? Math.min(0, ...others.map((e) => e.actor.offset.z)) - ROW_BEHIND - Math.max(...MEET_THE_TEAM.map((c) => c.toward)) : 0;
    for (const spot of MEET_THE_TEAM) {
      const e = newEntity(v.addActor(), spot.cls, team);
      e.group = folder;
      // (the HWM model for the face, as the pose would switch it on: off again with it)
      e.hwm = true;
      e.poseHwm = true;
      entities.push(e);
      made.push(e);
      v.placeActor(e.actor, spot.across, 0, depth + spot.toward, spot.yaw * RAD);
    }
    markTeams();
    renderEntities();
    recordAdd("Add the Meet the Team line-up", made.map((e) => ({ kind: "character" as const, id: String(e.id) })));
    for (const e of made) {
      await show(e, e.cls, { seqName: "Meet the Team" });
      if (entities.includes(e)) await holdForSequence(e, "Meet the Team");
    }
    if (!selected && made[0] && entities.includes(made[0])) selectEntity(made[0]);
    if (selected) { anim.show(selected.anim, selected.actor); syncPoseUi(); }
    if (!v.cameras.active) v.focusAll(true);
    else v.charactersChanged();
  }

  /**
   * Where a Strange counter goes on a weapon bonemerged to a model with the given bones: the module's root at the weapon's
   * c_weapon_stattrack bone, scaled about it by the weapon's size for it, the rest under its root as modelled, held by the model's
   * weapon_bone (as the weapon is). Null when either has no such bone. (Without the module: whether it can go on at all.)
   */
  function statClockAt(weapon: ModelData, boneNames: string[], module?: ModelData, scale = 1): { bone: number; local: THREE.Matrix4 } | null {
    const wb = weapon.bones.findIndex((b) => b.name.toLowerCase() === "weapon_bone");
    const st = weapon.bones.findIndex((b) => b.name.toLowerCase() === "c_weapon_stattrack");
    const bone = boneNames.findIndex((n) => n.toLowerCase() === "weapon_bone");
    if (wb < 0 || st < 0 || bone < 0) return null;
    if (!module) return { bone, local: new THREE.Matrix4() };
    const rig = new Rig(weapon.bones);
    const root = Math.max(0, module.bones.findIndex((b) => b.parent < 0));
    const local = rig.bindWorld[wb].clone().invert().multiply(rig.bindWorld[st]).multiply(new THREE.Matrix4().makeScale(scale, scale, scale)).multiply(new Rig(module.bones).bindWorld[root].clone().invert());
    return { bone, local };
  }

  /**
   * Shows each Strange counter's count on its dials (StatTrakDigit, see setStatTrakCount), on the character and on its first-person
   * hands. A dial's material is made the model's own the first time, as it is otherwise shared by every model that uses it, and each
   * counter shows its own count.
   */
  function showStatClockCounts(e: Entity) {
    if (!e.statClock?.size) return;
    const actors = [e.actor];
    if (viewer && vm.on && vmEntity() === e) actors.push(viewer.viewmodelActor());
    for (const [id, count] of e.statClock) {
      for (const { mesh } of actors.flatMap((a) => a.cosmeticMeshes(id))) {
        let m = mesh.material as THREE.ShaderMaterial;
        if (!m?.userData?.statDigit) continue;
        if (m.userData.shared) {
          // (its digits' textures are not copied: they stay the shared material's)
          const digit = m.userData.statDigit;
          delete m.userData.statDigit;
          const own = m.clone();
          m.userData.statDigit = digit;
          own.userData = { ...own.userData, statDigit: digit, shared: false };
          mesh.material = own;
          m = own;
        }
        setStatTrakCount(m, count);
      }
    }
  }

  /** A new folder in the outliner for what one command adds (inside the folder being worked in, if any); its id. */
  function spawnGroup(name: string): string {
    const parent = hierarchy().activeGroup();
    const id = crypto.randomUUID();
    const taken = new Set(groups.map((g) => g.name));
    let label = name;
    for (let n = 2; taken.has(label); n++) label = `${name} ${n}`;
    groups = [...groups, { id, name: label, ...(parent ? { parent } : {}) }];
    return id;
  }

  /** The layout of Add > Heads (as last set). */
  function headsLayout(): HeadsLayout {
    const fallback: HeadsLayout = { spacing: 15, rowGap: 13, random: false };
    try { return { ...fallback, ...JSON.parse(localStorage.getItem(HEADS_KEY) ?? "{}") }; } catch { return fallback; }
  }

  /**
   * Adds the nine classes as heads only (the rest of each body hidden; the Medic and the Sniper keep their glasses, no class hat), five
   * in a row with four below between them, in the game's order or a random one, in a folder of their own; then a panel to space them.
   */
  async function addHeads() {
    const v = ensureViewer();
    if (selected) saveUi(selected);
    const team = selected && !isBuildingCls(selected.cls) ? selected.team : 0;
    const folder = spawnGroup("Heads");
    const made: Entity[] = [];
    for (const mdl of HEADS_ORDER) {
      const e = newEntity(v.addActor(), mdl, team);
      e.group = folder;
      entities.push(e);
      made.push(e);
    }
    markTeams();
    renderEntities();
    recordAdd("Add heads", made.map((e) => ({ kind: "character" as const, id: String(e.id) })));
    for (const e of made) {
      await show(e, e.cls, { seqName: "ref" });
      e.actor.setVisibleRegions(e.actor.bodyGroups.filter((g) => HEAD_PARTS.includes(g.id)).map((g) => g.id));
      // (the Spy's cigarette is hidden: its smoke goes out too)
      if (e.actor.conditions.cig) { v.setConditions(e.actor, { ...e.actor.conditions, cig: false }); void syncConditions(e); void applyUnusuals(e); }
    }
    const live = made.filter((e) => entities.includes(e));
    if (!live.length) return;
    // behind the characters already there; each head's middle (where it is over its feet) measured once, to line the heads up by
    const others = entities.filter((e) => !made.includes(e));
    const depth = others.length ? Math.min(0, ...others.map((e) => e.actor.offset.z)) - ROW_BEHIND : 0;
    const heads = new Map<Entity, THREE.Vector3>();
    for (const e of live) {
      v.placeActor(e.actor, 0, 0, depth, 0);
      const face = e.actor.facePoint();
      heads.set(e, face ? face.sub(e.actor.offset.clone()) : new THREE.Vector3(0, 70, 0));
    }
    let order = live.slice();
    const lay = (o: HeadsLayout) => {
      order.forEach((e, i) => {
        const top = i < 5, k = top ? i : i - 5;
        // (the top row's middle head is in the middle; the four below sit between them, a little nearer the camera)
        const x = top ? (k - 2) * o.spacing : (k - 1.5) * o.spacing;
        const y = 72 + (top ? o.rowGap : 0), z = depth + (top ? 0 : 8);
        const d = heads.get(e)!;
        v.placeActor(e.actor, x - d.x, y - d.y, z - d.z, 0);
      });
      v.charactersChanged();
    };
    const shuffle = () => {
      order = live.slice();
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    };
    let o = headsLayout();
    if (o.random) shuffle();
    lay(o);
    if (!selected || !entities.includes(selected)) selectEntity(live[0]);
    if (!v.cameras.active) v.focusAll(true);
    headsPanel(o, (next, reshuffle) => {
      o = next;
      try { localStorage.setItem(HEADS_KEY, JSON.stringify(o)); } catch { /* not remembered */ }
      if (reshuffle) { if (o.random) shuffle(); else order = live.slice(); }
      order = order.filter((e) => entities.includes(e));
      lay(o);
    });
  }

  /** The panel over the view after Add > Heads: the spacing, the gap between the rows, the order (and another random one). */
  function headsPanel(start: HeadsLayout, changed: (o: HeadsLayout, reshuffle: boolean) => void) {
    document.querySelector(".headsPop")?.remove();
    const o = { ...start };
    const pop = document.createElement("div");
    pop.className = "promoCharsPop headsPop";
    const wrap = els.wrap.getBoundingClientRect();
    pop.style.left = `${Math.round(wrap.left + 12)}px`;
    pop.style.top = `${Math.round(wrap.top + 12)}px`;
    const title = document.createElement("h4");
    title.textContent = "Heads";
    const slider = (label: string, min: number, max: number, get: () => number, set: (v: number) => void, tip: string) => {
      const row = document.createElement("label");
      row.className = "slider";
      row.title = tip;
      const out = document.createElement("output");
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(min); input.max = String(max); input.step = "1";
      input.value = String(get());
      out.textContent = input.value;
      input.oninput = () => { set(+input.value); out.textContent = input.value; changed({ ...o }, false); };
      row.append(label, out, input);
      return row;
    };
    const orderRow = document.createElement("div");
    orderRow.className = "row";
    const seg = document.createElement("div");
    seg.className = "seg";
    const again = document.createElement("button");
    again.type = "button";
    again.textContent = "Shuffle";
    again.title = "Another random order";
    again.onclick = () => changed({ ...o }, true);
    const drawSeg = () => {
      seg.replaceChildren(...([[false, "Game order"], [true, "Random"]] as const).map(([v, text]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.className = o.random === v ? "on" : "";
        b.onclick = () => { if (o.random === v) return; o.random = v; drawSeg(); changed({ ...o }, true); };
        return b;
      }));
      again.hidden = !o.random;
    };
    drawSeg();
    orderRow.append(seg, again);
    const done = document.createElement("button");
    done.type = "button";
    done.className = "primary";
    done.textContent = "Done";
    const close = () => { pop.remove(); window.removeEventListener("keydown", esc, true); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && document.body.contains(pop)) { e.stopPropagation(); close(); } };
    done.onclick = close;
    pop.append(
      title,
      slider("Spacing", 8, 80, () => o.spacing, (v) => (o.spacing = v), "How far apart the heads of a row are"),
      slider("Row gap", 0, 80, () => o.rowGap, (v) => (o.rowGap = v), "How far above the bottom row the top row is"),
      orderRow,
      done,
    );
    document.body.append(pop);
    window.addEventListener("keydown", esc, true);
  }

  function removeEntity(e: Entity) {
    if (!entities.includes(e)) return;
    // (the character being played: Play mode ends first, its controller let go of before its actor leaves the view)
    if (play && e.actor === playActor) stopPlay();
    clearTauntFx(e);
    clearFace(e);
    const i = entities.indexOf(e);
    entities.splice(i, 1);
    queueMicrotask(refreshTextures); // (its models leave the Textures panel)
    // a prop leaves the character it was on; a character's attached props are drawn where they stand again
    const host = hostOf(e);
    if (host) refreshAttachments(host);
    const dropped = entities.filter((p) => p.attachedTo === e.id);
    for (const p of dropped) { p.attachedTo = undefined; p.attachBone = undefined; p.attachLocal = undefined; }
    if (dropped.length) applyListVisibility();
    if (gizmoEntity === e) {
      gizmoEntity = null;
    }
    viewer?.removeActor(e.actor);
    multi.delete(e.id);
    if (selected === e) {
      // the next character takes its place; the last one gone leaves the scene without any (Add brings one back)
      selected = entities[Math.min(i, entities.length - 1)] ?? null;
      if (selected) {
        viewer?.select(selected.actor);
        restoreUi(selected);
      } else {
        viewer?.select(null);
        nothingSelected = true;
        multi = new Set();
      }
    }
    renderEntities();
    viewer?.charactersChanged();
  }
  // --- posing ------------------------------------------------------------------------------------------------

  const P = els.pose;
  const H = P.hud;
  /** The panel of a Blender rig (desktop, personal use). */
  let rigControls: RigControls | null = null;
  rigControls = createRigControls({ slot: H.rigSlot, button: H.rigButton, setMode: (on) => H.setRigMode(on), viewer: () => viewer, actor: () => selected?.actor ?? null, cls: () => selected?.cls ?? "", changed: () => { els.pose.hud.undo.disabled = !selected?.actor.canUndo; els.pose.hud.redo.disabled = !selected?.actor.canRedo; } });
  /** The class whose poses the library shows now (it follows the selected character). */
  let libraryClass = "";

  /** Brings the pose controls over the view and the rig in line with the selected character. */
  function syncPoseUi() {
    const v = viewer;
    const e = selected;
    if (!v || !e) return;
    const posing = e.actor.isPosing;
    if (posing && v.rig.actor !== e.actor) v.rig.setActor(e.actor);
    if (!posing && v.rig.actor) v.rig.setActor(null);
    if (posing) v.rig.setGroups(activeGroups());
    H.root.hidden = !posing;
    rigControls?.sync(posing);
    v.setActorGizmo(posing ? null : gizmoEntity?.actor ?? null);
    applyGizmoParts();
    if (posing) H.keepMapInside();
    H.undo.disabled = !posing || !e.actor.canUndo;
    H.redo.disabled = !posing || !e.actor.canRedo;
    H.resetBone.disabled = !posing || !v.rig.selected;
    H.resetAll.disabled = !posing;
    H.mirror.disabled = !posing;
    H.eye.disabled = !posing || !v.rig.defs.length;
    H.eye.checked = posing && v.rig.eyeAim;
    renderMap();
    if (!posing) P.status.textContent = "";
    if (libraryClass !== e.cls) {
      libraryClass = e.cls;
      renderLibrary();
    }
    syncHandPoseUi();
  }

  // --- the body map: which control a part of the figure selects ---

  const ARM_PARTS = ["shoulder", "upperArm", "forearm", "hand"];
  const groupOfRegion = (key: string) => {
    if (key === "head" || key === "neck" || key === "pelvis" || key === "chest") return "spine";
    if (key.startsWith("spine")) return activeGroups().includes("spinebones") ? "spinebones" : "spine";
    if (key.startsWith("poleArm") || ARM_PARTS.some((p) => key.startsWith(p))) return "arm";
    return "leg";
  };

  /** The rig control a map region stands for. A limb in IK has one target for its upper part, forearm and hand (and a pole dot). */
  function controlFor(key: string): string | null {
    if (key === "head" || key === "neck" || key === "pelvis") return key;
    // the spine bands: each is its own bone while the spine bones are shown, else any of them picks the one Spine control
    if (key.startsWith("spine")) return activeGroups().includes("spinebones") ? key : "spineAll";
    if (key.startsWith("pole")) return key;
    const side = key.slice(-1);
    const part = key.slice(0, -1);
    if (part === "shoulder") return `collar${side}`;
    const limbId = `${ARM_PARTS.includes(part) ? "arm" : "leg"}${side}`;
    if (viewer?.rig.limbs().find((l) => l.id === limbId)?.enabled) return `ik${limbId[0].toUpperCase()}${limbId.slice(1)}`;
    const fk: Record<string, string> = { upperArm: "upperArm", forearm: "lowerArm", hand: "hand", thigh: "hip", shin: "knee", foot: "foot" };
    return fk[part] ? `${fk[part]}${side}` : null;
  }

  function pickRegion(key: string) {
    const v = viewer;
    const id = controlFor(key);
    if (!v || !id || !selected?.actor.isPosing) return;
    // a part whose controls are hidden turns its group on first
    const group = groupButtons.find((b) => b.dataset.group === groupOfRegion(key));
    if (group && !group.classList.contains("on")) {
      group.classList.add("on");
      v.rig.setGroups(activeGroups());
    }
    v.rig.select(v.rig.selected === id ? null : id);
  }

  function renderMap() {
    const v = viewer;
    const posing = !!selected?.actor.isPosing;
    const limbs = new Map<string, boolean>((v?.rig.limbs() ?? []).map((l) => [l.id, l.enabled]));
    for (const [limb, g] of H.limbSwitch) {
      const exists = limbs.has(limb);
      const ik = limbs.get(limb) ?? false;
      g.style.display = posing && exists ? "" : "none";
      g.classList.toggle("on", ik);
      const text = g.querySelector("text");
      if (text) text.textContent = ik ? "IK" : "FK";
      g.querySelector("title")?.remove();
      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = ik ? "In IK: a target and a pole drive this limb (click to switch back to FK, the bones keep their pose)" : "In FK: you turn its bones (click to switch to IK)";
      g.appendChild(title);
      const pole = H.poleDot.get(limb);
      if (pole) pole.style.display = posing && ik ? "" : "none";
    }
    const sel = v?.rig.selected ?? null;
    for (const [key, el] of H.regions) el.classList.toggle("sel", !!sel && controlFor(key) === sel);
  }
  for (const [key, el] of H.regions) el.onclick = () => pickRegion(key);
  // while the spine bones are hidden the four bands are one control: hovering one lights them all
  for (const [key, el] of H.regions) {
    if (!key.startsWith("spine")) continue;
    el.onpointerenter = () => {
      if (activeGroups().includes("spinebones")) return;
      for (const [k, other] of H.regions) if (k.startsWith("spine")) other.classList.add("hov");
    };
    el.onpointerleave = () => {
      for (const [k, other] of H.regions) if (k.startsWith("spine")) other.classList.remove("hov");
    };
  }
  for (const [limb, g] of H.limbSwitch) {
    g.onclick = () => {
      const v = viewer;
      const now = v?.rig.limbs().find((l) => l.id === limb)?.enabled ?? false;
      v?.rig.setLimbIk(limb as LimbId, !now);
      syncPoseUi();
    };
  }

  /** The side of the hand the selected control belongs to (an arm control, an arm's IK target or pole, or a finger control). */
  function handSideOfSelection(): "L" | "R" | null {
    const sel = viewer?.rig.selected;
    if (!sel) return null;
    const m = /^(collar|upperArm|lowerArm|hand|ikArm|poleArm)(L|R)$/.exec(sel);
    if (m) return m[2] as "L" | "R";
    return viewer?.rig.defs.find((d) => d.id === sel)?.finger?.side ?? null;
  }

  const controlLabel = (id: string) => {
    const d = viewer?.rig.defs.find((x) => x.id === id);
    return d ? `${d.side === "C" ? "" : d.side + " "}${d.label}` : id;
  };
  void controlLabel;

  const groupButtons = [...H.groups.querySelectorAll<HTMLButtonElement>("button")];
  const activeGroups = () => groupButtons.filter((b) => b.classList.contains("on")).map((b) => b.dataset.group!);

  function startPosing() {
    const v = viewer;
    const e = selected;
    if (!v || !e) return;
    stopPlay();
    if (!v.startPose(e.actor)) {
      P.status.textContent = "This character has no model to pose yet.";
      return;
    }
    syncPoseUi();
  }

  function exitPosing() {
    const v = viewer;
    const e = selected;
    if (!v || !e) return;
    v.stopPose();
    v.rig.forget(e.actor);
    e.actor.endPose(); // the pose stays on the character (paused) until the play button brings a sequence back
    syncPoseUi();
  }

  /** The play button on a custom pose: drops the pose and plays the selected sequence again. */
  function resumeSequence() {
    const e = selected;
    if (!e) return;
    viewer?.clearWeaponEffects(e.actor);renderEntities();
    if (e.actor.isPosing) {
      viewer?.stopPose();
      viewer?.rig.forget(e.actor);
      e.actor.endPose(false);
      syncPoseUi();
    }
    // a pose left in mid-air by play mode: the character comes back down to the floor it jumped from
    const air = leftAirborne.get(e.actor);
    if (air && Math.abs(e.actor.offset.y - air.y) < 1e-3) {
      const o = e.actor.offset;
      if (viewer?.isPlaced(e.actor)) viewer.placeActor(e.actor, o.x, air.ground, o.z, e.actor.yaw);
      else e.actor.setPlacement(o.x, air.ground, o.z, e.actor.yaw);
    }
    leftAirborne.delete(e.actor);
    anim.refresh(e.actor, e.anim);
    e.actor.playback.playing = true;
  }

  // --- play mode: steering the character like in the game ---------------------------------------------------------

  let play: PlayController | null = null;
  /** The sounds of the weapon the player holds in Play mode. */
  let weaponSounds: WeaponSounds | null = null;
  let playActor: Actor | null = null;
  /** The weapon last taken for each slot while playing (else the class's stock one). */
  const playPicks = new Map<PlaySlot, ItemInfo>();
  // Play actions and damage controls at the bottom left of the viewport.
  const actionBar = document.getElementById("viewActions") as HTMLElement;
  const playHint = document.getElementById("viewPlayHint") as HTMLElement;
  let damageLabel:HTMLSpanElement|null=null;
  /** The keys shown on the play bar that are hotkeys: their bindings, kept up to date (see syncHud). */
  const hotkeyTags: { kbd: HTMLElement; ids: HotkeyId[] }[] = [];
  function addDamageAction(a:typeof PLAY_DAMAGE_ACTIONS[number]){
    const b=document.createElement("button"),label=document.createElement("span");b.innerHTML=`<kbd>${a.key}</kbd>`;label.textContent=a.label;b.appendChild(label);
    hotkeyTags.push({kbd:b.querySelector("kbd")!,ids:[a.hotkey]});
    b.title=a.label;b.onclick=()=>{play?.damage(a.id);b.blur();};actionBar.appendChild(b);
    if(a.id==="toggleDamage")damageLabel=label;
  }
  PLAY_DAMAGE_ACTIONS.slice(0,2).forEach(addDamageAction);
  for (const a of PLAY_ACTIONS) {
    const b = document.createElement("button");
    b.innerHTML = `<kbd>${a.key}</kbd>${a.label}`;
    if (a.hotkey) hotkeyTags.push({ kbd: b.querySelector("kbd")!, ids: [a.hotkey] });
    b.title = a.label;
    b.onclick = () => {
      play?.trigger(a.id);
      b.blur(); // so Space (jump) does not press the button again
    };
    actionBar.appendChild(b);
  }

  PLAY_DAMAGE_ACTIONS.slice(2).forEach(addDamageAction);
  // (and the keys with no button: the weapons, the voice menus, inspect, taunt, noclip, the view, the class)
  for (const k of PLAY_KEYS) {
    const tag = document.createElement("span");
    tag.className = "playKey";
    const kbd = document.createElement("kbd");
    kbd.textContent = k.key;
    // (a rebindable hotkey shows its binding: see syncHud)
    if (k.hotkeys) hotkeyTags.push({ kbd, ids: k.hotkeys });
    tag.appendChild(kbd);
    tag.append(k.label);
    actionBar.appendChild(tag);
  }

  /** A character left in mid-air by play mode: where it hangs, and the floor it jumped from. */
  const leftAirborne = new WeakMap<Actor, { y: number; ground: number }>();

  const heldSlotOf = (e: Entity): PlaySlot | null => {
    const w = e.held;
    const cls = gameClassOf(e.cls);
    if (!w || !itemUsableBy(w, cls)) return null;
    if (w.slot === "taunt") return "taunt";
    return playCategory(w, cls);
  };
  /** Play mode's slot of a weapon: its loadout category, the PASS Time JACK's the action slot it is in the game (listed under Objective). */
  const playCategory = (w: ItemInfo, cls: string): PlaySlot | null => {
    const c = loadoutCategory(w, cls);
    return c === "objective" ? (w.slot === OBJECTIVE_SLOT ? null : "action") : c;
  };

  const weaponProfiles = new Map<string,Promise<WeaponProfile>>();
  // what the weapon in the hand is doing besides shooting (a charge, a heal, the seconds until a thrown one is back); ammunition is not shown, it never runs out
  const ammoLabel = document.createElement("span");
  ammoLabel.className = "playStatus"; actionBar.appendChild(ammoLabel);
  const loadWeaponShell = async (path:string) => {
    let model=models.get(path);
    if(!model) {model=parsePayload(await loadModel(path));models.set(path,model);}
    await ensureMaterials(model,0);await ensureMaterials(model,1);return {model,materials};
  };

  /** Play mode's taunt picker (G held), over the view. */
  const tauntPicker = new TauntPicker(els.wrap);
  /** Play mode's stock weapon of each slot a class has (the PDA slot: its main PDA). */
  function playDefaults(db: ItemDb, cls: string): Map<PlaySlot, ItemInfo> {
    const bySlot = new Map<PlaySlot, ItemInfo[]>();
    for (const w of db.weapons) {
      if (!itemUsableBy(w, cls)) continue;
      const slot = playCategory(w, cls);
      if (!slot) continue;
      bySlot.set(slot, [...(bySlot.get(slot) ?? []), w]);
    }
    const defaults = new Map<PlaySlot, ItemInfo>();
    for (const slot of PLAY_SLOTS) {
      const stock = bySlot.get(slot)?.filter((w) => w.baseItem);
      if (stock?.length) {
        // The PDA category combines several game slots: prefer the class's main PDA.
        const rank = (w: ItemInfo) => slot === "pda" ? ["pda", "pda2", "building"].indexOf(slotForClass(w, cls)) : 0;
        defaults.set(slot, stock.sort((a, b) => rank(a) - rank(b) || a.id - b.id)[0]);
      }
    }
    return defaults;
  }
  /** A weapon's play data for a class and team, asked once (kept, as a promise: callers together share the one request). */
  function weaponProfileOf(id: number, cls: string, team: number): Promise<WeaponProfile> {
    const key = `${id}:${cls}:${team}`;
    let promise = weaponProfiles.get(key);
    if (!promise) { promise = getWeaponProfile(id, cls, team).catch((error) => { weaponProfiles.delete(key); throw error; }); weaponProfiles.set(key, promise); }
    return promise;
  }
  /**
   * Asks for the play data of a character's weapons (its class's stock ones, the one it holds) and has play mode's own shaders compiled
   * while nothing else is going on, so play mode starts at once: it waits for the data.
   */
  const preloaded = new Set<string>();
  async function preloadWeapon(w: ItemInfo, cls: string, team: number, profile: WeaponProfile) {
    const key = `${w.id}|${cls}|${team}`;
    if (preloaded.has(key)) return;
    preloaded.add(key);
    const quiet = <T,>(p: Promise<T>) => p.catch(() => undefined);
    const path = itemModelFor(w, cls, 0);
    const jobs: Promise<unknown>[] = [];
    if (path) jobs.push(quiet((async () => {
      let data = models.get(path);
      if (!data) { data = parsePayload(await loadModel(path)); models.set(path, data); }
      await ensureMaterials(data, team < data.skinCount ? team : 0);
    })()));
    if (profile.sounds) jobs.push(quiet(new WeaponSounds(profile.sounds).load()));
    for (const shell of [profile.brass, profile.projectile?.model]) if (shell) jobs.push(quiet(loadWeaponShell(shell)));
    for (const system of [profile.muzzle, profile.tracer, profile.projectile?.trail, profile.projectile?.impact, profile.projectile?.impactAir]) {
      if (system) jobs.push(quiet(particleSystemFile(visionParticle(system)).then((file) => loadDefinitions(file))));
    }
    // the hands it is held in first person
    const hands = profile.viewmodel?.hands;
    if (hands) jobs.push(quiet((async () => { if (!models.get(hands)) models.set(hands, parsePayload(await loadModel(hands))); await ensureMaterials(models.get(hands)!, team); })()));
    await Promise.all(jobs);
  }
  function warmPlay(e: Entity) {
    const run = () => void loadItemDb().then((db) => {
      if (isBuildingCls(e.cls) || !entities.includes(e)) return;
      const cls = gameClassOf(e.cls);
      const weapons = [...playDefaults(db, cls).values(), ...(e.held && e.held.slot !== "taunt" ? [e.held] : [])];
      // each weapon read ahead, so taking it out in Play mode loads nothing: its script, its model and materials, its sounds, its shell and
      // projectile models, the particle systems its effects start
      for (const w of weapons) void weaponProfileOf(w.id, cls, e.team).then((profile) => preloadWeapon(w, cls, e.team, profile)).catch(() => {});
      viewer?.warmPlayShaders();
    }).catch(() => {});
    if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 3000 }); else setTimeout(run, 500);
  }
  /**
   * Each character's most health in the game, by class and what it has on (its held and worn weapons, its cosmetics): the class's
   * health_max with the items' add_maxhealth. Asked of the game's scripts once for each such loadout.
   */
  const maxHealths = new Map<string, Promise<number>>();
  const knownMaxHealth = new Map<string, number>();
  function healthKey(e: Entity) {
    const cls = gameClassOf(e.cls);
    if (!CLASSES.some(([, , g]) => g === cls)) return null;
    const ids = [e.held?.id, ...e.wornWeapons.map((w) => w.id), ...e.applied.map((x) => x.item.id)].filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
    return { cls, ids, key: `${cls}|${ids.join(",")}` };
  }
  /**
   * A Hale's health (setup_stat_refresh.nut's CalcBossMaxHealth, by the other players there are: here the other class characters):
   * 1000 against fewer than two, n²·45 + 2800·min(1, 0.3 + n/10) to 23, then 2000 more each, in hundreds.
   */
  function haleMaxHealth(e: Entity): number | null {
    if (!robotOf(e.cls)?.hale) return null;
    const n = entities.filter((x) => x !== e && !isBuildingCls(x.cls) && !robotOf(x.cls)?.hale).length;
    if (n < 2) return 1000;
    const raw = n <= 23 ? n * n * 45 + 2800 * Math.min(1, 0.3 + n / 10) : 26600 + 2000 * (n - 23);
    return Math.floor(raw / 100) * 100;
  }
  function learnMaxHealth(e: Entity) {
    const hale = haleMaxHealth(e);
    if (hale !== null) return Promise.resolve(hale);
    const k = healthKey(e);
    if (!k) return Promise.resolve(null);
    let p = maxHealths.get(k.key);
    if (!p) { p = maxHealth(k.cls, k.ids).then((n) => { knownMaxHealth.set(k.key, n); return n; }); maxHealths.set(k.key, p); p.catch(() => maxHealths.delete(k.key)); }
    return p.catch(() => null);
  }
  function maxHealthOfActor(actor: Actor): number | null {
    const e = entities.find((x) => x.actor === actor);
    const hale = e ? haleMaxHealth(e) : null;
    if (hale !== null) return hale;
    const k = e ? healthKey(e) : null;
    if (!e || !k) return null;
    const n = knownMaxHealth.get(k.key);
    if (n === undefined) void learnMaxHealth(e);
    return n ?? null;
  }
  /**
   * A character's flinch for a hit (CTFPlayer::PlayFlinch): the gesture of where it was struck (ACT_MP_GESTURE_FLINCH_HEAD, _LEFTARM,
   * _RIGHTARM, _LEFTLEG, _RIGHTLEG; the chest's for the rest), played over what it is doing; a model without that gesture does not flinch,
   * as in the game.
   */
  const flinchClips = new Map<string, Promise<ClipData | null>>();
  function flinchClip(x: Entity, region: string): Promise<ClipData | null> | null {
    const info = x.anim.info, path = x.anim.modelPath;
    if (!info || !path) return null;
    const seq = info.sequences.find((s) => s.activity?.toUpperCase() === `ACT_MP_GESTURE_FLINCH_${region}`);
    if (!seq) return null;
    const key = `${path}|${seq.index}`;
    let clip = flinchClips.get(key);
    if (!clip) { clip = bakeClip(path, seq.index, info.poseParams.map((p) => p.default)).then(deltaClip).catch(() => null); flinchClips.set(key, clip); }
    return clip;
  }
  /** Reads a character's flinches ahead (each a clip to bake: a hit before it is in would not flinch). */
  function warmFlinches(x: Entity) { for (const r of ["HEAD", "CHEST", "LEFTARM", "RIGHTARM", "LEFTLEG", "RIGHTLEG"]) void flinchClip(x, r); }
  async function playFlinch(x: Entity, group = 0) {
    const region = ({ 1: "HEAD", 4: "LEFTARM", 5: "RIGHTARM", 6: "LEFTLEG", 7: "RIGHTLEG" } as Record<number, string>)[group] ?? "CHEST";
    // (a hit while it is still read: its flinch plays when it is in, if he is still standing)
    const delta = await flinchClip(x, region);
    if (delta && delta.numBones === x.actor.boneCount && !viewer?.isDamaged(x.actor)) x.actor.playFlinch(delta);
  }
  /**
   * A character's pain where it stands (CTFPlayer::PainSound): what its class says for TLK_PLAYER_ATTACKER_PAIN (the louder line the game
   * plays to the one who hurt it, which the view is), its sound as loud as its sound level carries it to the camera. Its length (s).
   */
  async function hurtLine(x: Entity): Promise<number> {
    if (robotOf(x.cls)?.hale) return 0; // (his voice is silent)
    const label = CLASSES.find(([, , g]) => g === gameClassOf(x.cls))?.[0] ?? "";
    const criteria: [string, string][] = [["damagecritical", "1"], ["playerclass", label], ["OnRedTeam", x.team === 0 ? "1" : "0"], ["disguised", "0"], ["cloaked", "0"], ["invulnerable", "0"]];
    const r = (await speakConcept("TLK_PLAYER_ATTACKER_PAIN", criteria).catch(() => null)) ?? (await speakConcept("TLK_PLAYER_PAIN", criteria).catch(() => null));
    if (!r || r.kind !== "scene") return 0;
    const scene = await loadSceneCached(r.value).catch(() => null);
    const v = viewer;
    if (!scene || !v) return r.duration;
    const at = x.actor.offset.clone();
    for (const ev of scene.events.filter((ev) => ev.kind === "speak")) {
      const sound = scene.sounds[ev.params.toLowerCase()];
      if (sound) window.setTimeout(() => void startSoundEntry(sound.name, (lvl) => soundGain(lvl, v.camera.position.distanceTo(at))), Math.max(0, ev.start) * 1000);
    }
    return r.duration;
  }
  // --- the canteens in Play: charged at the start, used with the action key (CTFPowerupBottle::Use), as they were picked afterwards ---
  /** The canteens the character wears (its cosmetics' and its worn weapons'), each with its style read and set. */
  function wornCanteens(e: Entity): { item: ItemInfo; get: () => number; set: (n: number) => void }[] {
    const out: { item: ItemInfo; get: () => number; set: (n: number) => void }[] = [];
    // (one made a canteen by hand with no looks of its own shows its charge by its skin, see canteenSkin)
    for (const x of e.items.loadout) if (isCanteen(e, x.item) && !x.hidden) {
      out.push({ item: x.item, get: () => x.style, set: (n) => { x.style = n; for (const a of e.applied) if (a.item.id === x.item.id) a.style = n; } });
    }
    for (const w of e.wornWeapons) if (isCanteen(e, w)) {
      out.push({ item: w, get: () => e.weaponStyles?.get(w.id) ?? 0, set: (n) => { (e.weaponStyles ??= new Map()).set(w.id, n); } });
    }
    return out;
  }
  /** Play's canteens: the character playing, each canteen's charged style (by item id) and the ones used since Play started. */
  let canteenPlay: { e: Entity; charged: Map<number, number>; used: Set<number> } | null = null;
  /** Its look charged: the "Charged" style, or (the Power Up Canteen, a style for each power-up) the one picked, else the first filled. */
  const chargedStyle = (item: ItemInfo, now: number) => {
    const named = item.styles.findIndex((s) => /^charged$/i.test(s.name));
    return named >= 0 ? named : now > 0 ? now : 1;
  };
  /** The style a worn item is drawn in: a canteen in Play its charged one until it is used, then its used-up one (0); else as picked. */
  function canteenStyle(e: Entity, item: ItemInfo, picked: number): number {
    const play = canteenPlay;
    if (!play || play.e !== e || item.styles.length < 2 || !play.charged.has(item.id)) return picked;
    return play.used.has(item.id) ? 0 : play.charged.get(item.id)!;
  }
  /** The skin a canteen with no looks of its own is drawn in, in Play: BLU's charged, RED's used (undefined: as it would be). */
  function canteenSkin(e: Entity, item: ItemInfo): number | undefined {
    const play = canteenPlay;
    if (!play || play.e !== e || item.styles.length >= 2 || !play.charged.has(item.id)) return undefined;
    return play.used.has(item.id) ? 0 : 1;
  }
  /** Whether an item works as a canteen: as set in the Attributes panel, else as it is (the canteens, a workshop item named one). */
  function isCanteen(e: Entity, item: ItemInfo): boolean {
    return e.itemAttrs?.get(item.id)?.canteen ?? !!item.canteen;
  }
  async function chargeCanteens(e: Entity) {
    const list = wornCanteens(e);
    canteenPlay = { e, charged: new Map(list.map((c) => [c.item.id, chargedStyle(c.item, c.get())])), used: new Set() };
    if (list.length) await applyLoadout(e, e.applied);
  }
  /**
   * The action key: a charged canteen worn is drunk (MVM.PlayerUsedPowerup) and its look is used up; pressed again on a used one, it is
   * charged again (to show it off again without leaving Play).
   */
  function useCanteen(e: Entity) {
    const play = canteenPlay;
    if (!play || play.e !== e) return;
    const mine = wornCanteens(e).filter((c) => play.charged.has(c.item.id) && play.charged.get(c.item.id) !== 0);
    // (one is used each time, as the game's action slot holds one)
    const next = mine.find((c) => !play.used.has(c.item.id));
    if (next) {
      play.used.add(next.item.id);
      void playSoundEntry("MVM.PlayerUsedPowerup", 1);
    } else if (mine.length) play.used.clear();
    else return;
    void applyLoadout(e, e.applied);
  }
  /** When a noise maker can be used again (performance.now() ms), by character. */
  const noiseReady = new WeakMap<Entity, number>();
  /**
   * The action key with a noise maker worn (the Duck Badge): one of its sounds at random, then not again until it has played and its
   * delay has passed (CTFPlayer::DoNoiseMaker; the sound's own length taken as a second here). False: none is worn.
   */
  function useNoiseMaker(e: Entity): boolean {
    const cls = gameClassOf(e.cls);
    const maker = e.wornWeapons.find((w) => w.noiseSounds?.length && itemUsableBy(w, cls));
    if (!maker) return false;
    const now = performance.now();
    if (now < (noiseReady.get(e) ?? 0)) return true;
    const sounds = maker.noiseSounds!;
    void playSoundEntry(sounds[Math.floor(Math.random() * sounds.length)], 1);
    noiseReady.set(e, now + (1 + (maker.noiseDelay ?? 1)) * 1000);
    return true;
  }
  function restoreCanteens() {
    const play = canteenPlay;
    canteenPlay = null;
    if (play && entities.includes(play.e) && play.charged.size) void applyLoadout(play.e, play.e.applied);
  }

  async function startPlay(opts: { tauntFromStart?: boolean } = {}) {
    const v = viewer;
    v?.setConditionsPaused(false);
    const e = selected;
    if (!v || !e || play?.active || !e.anim.info) return;
    // (a scene camera looked through stays the view: play mode does not move the camera, so the shot can be watched as it is played)
    v.cameras.stopEditing();
    // (the dead come back, unless the bots are kept dead: then the player alone does)
    cancelBotRespawns();
    if (settings().playKeepBotsDead) v.reviveActor(e.actor); else v.resetHitReactions();
    v.clearWeaponEffects(e.actor);renderEntities();
    // (the map's hazards think anew, and the teams come back on their first spawn points)
    worldMap?.resetHurts();lastSpawn.clear();cancelRespawn();
    // (everyone's health, known before the first hit)
    v.maxHealthOf = maxHealthOfActor;
    await Promise.all(entities.map((x) => learnMaxHealth(x)));
    if (e.actor.isPosing) exitPosing();
    const db = await loadItemDb();
    if (selected !== e || play?.active) return;
    const cls = gameClassOf(e.cls);
    const defaults = playDefaults(db, cls);
    // (a Hale has his fists alone: TF_COND_CANNOT_SWITCH_FROM_MELEE)
    if (robotOf(e.cls)?.hale) for (const s of [...defaults.keys()]) if (s !== "melee") defaults.delete(s);
    // (the action slot holds one item: a canteen or a badge worn is it, so the stock Grappling Hook is not there to take out)
    if (e.wornWeapons.some((w) => w.slot === "action" && itemUsableBy(w, cls)) || e.items.loadout.some((x) => isCanteen(e, x.item) && !x.hidden && itemUsableBy(x.item, cls))) { defaults.delete("action"); playPicks.delete("action"); }
    // the taunt the character has on stays: it is one more slot to scroll to (clicking in it plays the taunt, G from any)
    // (let: the taunt picker, G held, puts another on)
    let taunt = e.held?.slot === "taunt" && itemUsableBy(e.held, cls) ? e.held : null;
    let tauntWeapon = taunt && tauntWeaponSlotOf(taunt) ? await tauntWeaponFor(e, tauntWeaponSlotOf(taunt)!, cls) : null;
    if (selected !== e || play?.active) return;
    const available: PlaySlot[] = [...PLAY_SLOTS.filter((s) => defaults.has(s)), ...(taunt ? ["taunt" as const] : [])];
    playPicks.clear();
    const held = heldSlotOf(e);
    if (held && e.held) playPicks.set(held, e.held);
    const profiles = new Map<number,WeaponProfile>();
    const profileErrors = new Map<number,string>();
    // (a taunt has no weapon script: its item class is no_entity)
    await Promise.all([...new Map([...defaults.values(),...playPicks.values()].filter(w=>w.slot!=="taunt").map(w=>[w.id,w])).values()].map(async w=> {
      // (with its Halloween spells: Pumpkin Bombs' explosions, Halloween Fire's flames)
      try {profiles.set(w.id,withSpells(await weaponProfileOf(w.id,cls,e.team),e.spells?.get(w.id),e.team));} catch(error) {console.error(error);profileErrors.set(w.id,String(error));}
    }));
    if (selected!==e || play?.active) return;
    // (every weapon it can take out read ahead: see preloadWeapon)
    for (const w of [...defaults.values(),...playPicks.values()]) { const p=profiles.get(w.id); if (p) void preloadWeapon(w, cls, e.team, p); }
    let weaponReady=false, weaponGeneration=0;
    // (how far the held weapon got in being made ready to fire: told in the status line when it is fired before it is)
    let weaponStage="not started", notReadyShown=0;
    let wasFiring=false;
    // a projectile's burst: as loud as it is near (the game's explosions carry far: quieter from 1500 units, gone by 6000)
    // (what happens to the projectiles, in the status line while playing: to find out why they do not show)
    const onProjectile=(ev:Event)=>{ if(play?.active && settings().playWeaponReports) { const m=`Projectile: ${(ev as CustomEvent<string>).detail}`; els.info.textContent=m; playNotice(m); } };
    window.removeEventListener("tf2wb-projectile",(window as unknown as {__tf2wbProjectile?:EventListener}).__tf2wbProjectile ?? (()=>{}));
    (window as unknown as {__tf2wbProjectile?:EventListener}).__tf2wbProjectile=onProjectile;
    window.addEventListener("tf2wb-projectile",onProjectile);
    // (each weapon's burst sound, kept apart from the held weapon's sounds: a rocket fired before switching still bursts with its own)
    const burstSounds=new Map<number,WeaponSounds>();
    const flareHitSound=new WeaponSounds({ explode: "TFPlayer.FlareImpact" });
    // a flare's: on the world its weapon's ExplosionSound (Default.FlareImpact), on a character TFPlayer.FlareImpact (CTFProjectile_Flare)
    v.onFlareImpact=(actor,position,prof,character)=>{
      if(actor!==e.actor) return;
      if(!character) return v.onWeaponExplosion(actor,position,prof);
      const d=position.distanceTo(v.camera.position),volume=Math.max(0,Math.min(1,1-(d-1500)/4500));
      void flareHitSound.load().then(()=>flareHitSound.play("explode",volume));
    };
    v.onWeaponExplosion=(actor,position,prof)=>{
      if(actor!==e.actor) return;
      // its own blast pushes the player (a rocket or sticky jump), as the weapon that fired it has it
      const pr=prof.projectile;
      if(pr && play?.active && (pr.damageRadius ?? 0)>0) play.blast(position,{damage:pr.damage ?? 90,radius:pr.damageRadius ?? 146,rocket:pr.kind==="rocket" || pr.kind==="energy",demo:pr.kind==="grenade" || pr.kind==="sticky" || pr.kind==="cannon"});
      const d=position.distanceTo(v.camera.position);
      const volume=Math.max(0,Math.min(1,1-(d-1500)/4500));
      let burst=burstSounds.get(prof.itemId);
      if(!burst && prof.sounds?.explode) { burst=new WeaponSounds({ explode: prof.sounds.explode }); burstSounds.set(prof.itemId,burst); }
      if(burst) void burst.load().then(()=>burst!.play("explode",volume));
      // (caught in his own blast: hurt, CTFPlayer::PainSound; a blast's damage reaches him while he is inside its radius)
      if(pr && play?.active && (pr.damageRadius ?? 0)>0) {
        const centre=e.actor.offset.clone().add(new THREE.Vector3(0,41,0));
        if(position.distanceTo(centre)<=(pr.damageRadius ?? 0)) painSound();
      }
    };
    // what the player says, as CTFPlayer::SpeakConceptIfAllowed has it: the talker rules' response to a concept and his criteria (his
    // class, the held weapon's slot, his team, the contexts his recent lines applied), its scene on his face
    const speech={ contexts:new Map<string,{value:string;until:number}>(), sceneUntil:0, fireNext:0, painNext:0 };
    const speechCriteria=(extra:[string,string][]=[]):[string,string][]=>{
      const now=performance.now();
      const label=CLASSES.find(([, , g])=>g===gameClassOf(e.cls))?.[0] ?? "";
      const slot=e.held?.slot ?? "";
      const mode=slot==="pda" || slot==="pda2" ? "pda" : slot==="building" ? "building" : ["primary","secondary","melee"].includes(slot) ? slot : "";
      // (the extras first: the first value of a key is the one matched)
      const out:[string,string][]=[...extra,["playerclass",label],["OnRedTeam",e.team===0 ? "1" : "0"],["disguised","0"],["cloaked","0"],["invulnerable","0"],["playerhealthfrac","1.000"],["healthfrac","1.000"]];
      if(mode) out.push(["weaponmode",mode]);
      for(const [k,c] of speech.contexts) if(c.until>now) out.push([k,c.value]);
      return out;
    };
    const speak=async(concept:string,extra:[string,string][]=[]):Promise<number>=>{
      if(!label()) return 0;
      const r=await speakConcept(concept,speechCriteria(extra)).catch(()=>null);
      if(!r || r.kind!=="scene" || !play?.active) return 0;
      // (ApplyContext "Name:value:seconds")
      for(const c of r.contexts) { const [k,val,secs]=c.split(":"); if(k) speech.contexts.set(k,{value:val ?? "1",until:performance.now()+(Number(secs) || 0)*1000}); }
      await playSceneOn(e,r.value,r.duration);
      return r.duration;
    };
    const label=()=>CLASSES.some(([, , g])=>g===gameClassOf(e.cls));
    // (Pyroland turned on or off while playing: the weapon in hand's particles made again, as Pyrovision swaps them: its rainbow flame)
    v.onPyrovisionChange=()=>{
      const profile=e.held ? profiles.get(e.held.id) : undefined;
      if(!play?.active || !profile) return;
      void v.prepareWeaponEffects(e.actor,profile,loadWeaponShell,floor).catch(error=>console.error(error));
    };
    /** CTFPlayer::SpeakWeaponFire: the attack expression at most every 5 s (then for as long as it lasts), not over a line being said. */
    const speakWeaponFire=()=>{
      const now=performance.now();
      if(now<speech.fireNext || now<speech.sceneUntil) return;
      speech.fireNext=now+5000;
      void speak("TLK_FIREWEAPON").then(d=>{ if(d>0) speech.fireNext=performance.now()+d*1000; });
    };
    /** CTFPlayer::PainSound: TLK_PLAYER_PAIN (damagecritical:1, as it is asked), not again until it has been said. */
    const painSound=()=>{
      const now=performance.now();
      if(now<speech.painNext) return;
      speech.painNext=now+1000;
      void speak("TLK_PLAYER_PAIN",[["damagecritical","1"]]).then(d=>{ speech.painNext=performance.now()+d*1000; speech.sceneUntil=Math.max(speech.sceneUntil,speech.painNext); });
    };
    /** CTFPlayer::DeathSound: the class's death sound for how he died (a blast: its explosion death). */
    const deathSound=(how:"generic"|"melee"|"explosion")=>{
      if(robotOf(e.cls)?.hale) return; // (a voice sound: his is silent)
      void deathSoundsOf(gameClassOf(e.cls)).then(s=>{ if(s && play?.active) void playSoundEntry(s[how]); });
    };
    // other characters hurt (CTFPlayer::OnTakeDamage_Alive): the flinch of where they were hit and their pain (PainSound), where they are
    const painNext=new Map<Actor,number>();
    // (every class character's flinches read before the first hit, so none comes late or is missed)
    for(const x of entities) if(CLASSES.some(([, , g])=>g===gameClassOf(x.cls))) warmFlinches(x);
    v.onCharacterHurt=(actor,_amount,hit)=>{
      // (the player flinches too, and his view is kicked: ApplyPunchImpulseX(-2), PlayFlinch, on any damage but DMG_GENERIC)
      if(actor===e.actor) { void playFlinch(e,hit.group); play?.punchView(2); return; }
      const other=entities.find(x=>x.actor===actor);
      if(!other || !CLASSES.some(([, , g])=>g===gameClassOf(other.cls))) return;
      void playFlinch(other,hit.group);
      // (the burning's pain is the fire's own loop, not a line: none for afterburn; and not again until the last one has been said)
      if(hit.burn) return;
      const now=performance.now();
      if(now<(painNext.get(actor) ?? 0)) return;
      painNext.set(actor,now+1000);
      void hurtLine(other).then(d=>painNext.set(actor,performance.now()+d*1000));
    };
    // the player's hits and kills on others: the game's hit sound (tf_dingalingaling) and kill sound (tf_dingalingaling_lasthit), on by
    // default here; each on the player, at tf_dingaling_volume 0.75 and pitch 100 (CHudAccountPanel::FireGameEvent's player_hurt): a kill
    // plays the kill sound alone, when that is on, else the hit sound
    // Versus Saxton Hale's lines (bosses/generic/voice_lines), said by the Hale the player is to everyone (PlayAnnouncerVO): his
    // map's own `saxton_hale.<line>`, from its level sounds (the three Hale maps' are each their own Hale's)
    const hale=robotOf(e.cls)?.hale ? robotOf(e.cls)! : null;
    const haleSay=(line:string)=>{ if(hale?.map && play?.active) { haleLineAt=performance.now(); void startSoundEntry(`${hale.map}|saxton_hale.${line}`,1,false,{local:true}); } };
    let haleLineAt=-Infinity;
    // (round_start.nut: two seconds into the setup, a long one three times in ten (long_setup_lines), else the usual)
    if(hale) window.setTimeout(()=>{ if(play?.active && playActor===e.actor) haleSay(Math.random()<0.3 ? "round_start_long" : "round_start"); },2000);
    /** kill.nut: a kill, no line within 5 s of the last, one in three: half the time the class's own, else a generic one; builing_destroyed: one in four, a dispenser's own one time in five. */
    const haleKill=(victim:Entity|undefined)=>{
      if(!hale || !victim || performance.now()-haleLineAt<5000) return;
      const building=buildingOf(victim.cls);
      if(building) { if(Math.random()<0.25) haleSay(building.kind==="dispenser" && Math.random()<0.2 ? "kill_dispenser" : "kill_building"); return; }
      // (a player's: not another boss's, nor an NPC's)
      if(isBuildingCls(victim.cls) || robotOf(victim.cls)?.hale || Math.random()>=1/3) return;
      haleSay(Math.random()<0.5 ? "kill_generic" : `kill_${gameClassOf(victim.cls)}`);
    };
    // (jarated.nut: each second while the Jarate has more than 6 s left, its first 4 of 10, one in six, not again within 10 s)
    let urineSince=-1, urineTick=0;
    const haleJarated=(now:number)=>{
      const urine=!!e.actor.conditions.urine;
      if(!urine) { urineSince=-1; return; }
      if(urineSince<0) { urineSince=now; urineTick=now; }
      if(now-urineSince>4000 || now-urineTick<1000) return;
      urineTick=now;
      if(now-haleLineAt>=10000 && Math.random()<1/6) haleSay("jarated");
    };
    // a heavy zombie's footfalls (DoHeavyFootsteps: the Horsemann's, a step per 85 units covered, 0.35 to 0.9 s apart, not standing still)
    const heavyZombie=robotOf(e.cls)?.zombie && gameClassOf(e.cls)==="heavy";
    let lastAt:{x:number;z:number;t:number}|null=null, nextFootfall=0;
    const zombieFootfalls=(x:number,z:number,now:number)=>{
      if(!heavyZombie) return;
      const last=lastAt; lastAt={x,z,t:now};
      if(!last || now<=last.t) return;
      const speed=Math.hypot(x-last.x,z-last.z)/((now-last.t)/1000);
      if(speed<10) { nextFootfall=0; return; }
      if(now<nextFootfall) return;
      nextFootfall=now+THREE.MathUtils.clamp(85/speed,0.35,0.9)*1000;
      void startSoundEntry("Halloween.HeadlessBossFootfalls",1,false,{local:true});
    };
    v.onDamageDealt=(actor,_amount,killed)=>{
      if(actor===e.actor || !play?.active) return;
      if(killed) haleKill(entities.find(x=>x.actor===actor));
      // (Exorcism on the weapon he holds: whoever it kills leaves ghosts, 32 units over where he stood: CTFPlayer's halloween_death_ghosts)
      if(killed && e.held && e.spells?.get(e.held.id)?.ghosts) v.spellBurst(actor.particleTeam===1 ? "halloween_player_death_blue" : "halloween_player_death",{frame:actor.particleRootFrame().multiply(new THREE.Matrix4().makeTranslation(0,0,32))},4);
      const s=settings();
      const name=killed && s.playKillSounds ? hitSoundEntry(true,s.playKillSoundEffect) : s.playHitSounds ? hitSoundEntry(false,s.playHitSoundEffect) : null;
      if(name) void startSoundEntry(name,()=>0.75);
    };
    // other characters killed: their death sound where they fall, as loud as the script's sound level carries it to the camera
    v.onCharacterDown=(actor,how)=>{
      if(actor===e.actor) { scheduleRespawn(e); return; }
      scheduleBotRespawn(actor);
      const other=entities.find(x=>x.actor===actor);
      if(!other || !CLASSES.some(([, , g])=>g===gameClassOf(other.cls))) return;
      const at=actor.offset.clone();
      void deathSoundsOf(gameClassOf(other.cls)).then(s=>{ if(s) void startSoundEntry(s[how],(lvl)=>soundGain(lvl,v.camera.position.distanceTo(at))); });
    };
    let floor=e.actor.offset.y;
    e.armOutsidePlay = e.equippedArm ?? null;
    const takeWeapon = (slot: PlaySlot, item?: ItemInfo) => {
      const w = item ?? playPicks.get(slot) ?? (slot === "taunt" ? taunt : defaults.get(slot));
      if (!w) return;
      // (the Engineer's PDAs follow what is in his hands: see engyPda below)
      engy?.switched(w);
      if (!item) playPicks.set(slot, w);
      // (the Gunslinger equipped in his melee slot is his arm, whatever is out)
      const melee = playPicks.get("melee") ?? defaults.get("melee");
      e.equippedArm = melee && isArmWeapon(melee) ? melee : null;
      const generation=++weaponGeneration; weaponReady=false; weaponStage="putting on the loadout"; v.retireWeaponEffects(e.actor);
      // its sounds (the one put away is silenced)
      weaponSounds?.dispose(); weaponSounds=null; wasFiring=false;
      const soundsOf=w.slot!=="taunt" ? profiles.get(w.id)?.sounds : undefined;
      if(soundsOf) {
        const sounds=weaponSounds=new WeaponSounds(soundsOf);
        // (a flamethrower's pilot light hisses while it is held)
        void sounds.load().then(()=>{if(weaponSounds===sounds && profiles.get(w.id)?.weaponClass==="tf_weapon_flamethrower") void sounds.loop("special2",true);});
      }
      ammoLabel.textContent="";
      e.held = w;
      weapons.load(w);
      // the hand grip and arm parameters of the weapon go into the animation parameters the player mode builds on
      const { info, encoded } = e.anim;
      const values: Record<string, number> = { r_arm: 0, r_hand_grip: 0, ...w.poseParams };
      info?.poseParams.forEach((p, i) => {
        const val = values[p.name.toLowerCase()];
        if (val !== undefined) encoded[i] = encodeParam(val, p.start, p.end);
      });
      void applyLoadout(e, e.applied).then(async()=> {
        if (generation!==weaponGeneration || !play?.active) return;
        const profile=profiles.get(w.id);
        clearNativeParticleProblem();
        weaponStage=profile ? "making its effects" : `no weapon script (${profileErrors.get(w.id) ?? "not read"})`;
        if (profile) await v.prepareWeaponEffects(e.actor,profile,loadWeaponShell,floor,(stage)=>{ if(generation===weaponGeneration) weaponStage=stage; });
        // (the weapon fires and its projectiles fly without the particle helper: only its particles are missing, and it says why)
        const problem = nativeParticleProblem();
        if (problem && generation === weaponGeneration) els.info.textContent = `Weapon particles are off: ${problem}`;
        if (generation===weaponGeneration && play?.active) weaponReady=true;
      }).catch(error=> {
        if (generation!==weaponGeneration || !play?.active) return;
        weaponReady=true; weaponStage=`failed: ${String(error)}`; els.info.textContent=`Weapon effects: ${String(error)}`; console.error(error);
      });
    };
    // the Engineer's PDAs (engyPda.ts): the Construction PDA's build menu (1-4 pick, 0 cancels), its blueprint in the toolbox's place (the
    // attack places it, the alt-fire turns it; then the wrench, as CTFWeaponBuilder::SwitchOwnersWeaponToLast), the building put up over
    // its build time, his line for it (TLK_BUILDING_OBJECT, objtype); 5 takes out the Destruction PDA, whose menu blows one up
    const makeEngyPda = () => {
      const stock = (slot: string) => db.weapons.filter((w) => itemUsableBy(w, cls) && w.baseItem && slotForClass(w, cls) === slot).sort((a, b) => a.id - b.id)[0];
      const buildPda = stock("pda"), destroyPda = stock("pda2"), toolbox = stock("building");
      for (const w of [destroyPda, toolbox]) if (w && !profiles.has(w.id)) void weaponProfileOf(w.id, cls, e.team).then((p) => { profiles.set(w.id, p); }).catch(() => undefined);
      const pictures = new Map<string, Promise<string | null>>();
      const menu = new EngyPdaMenu(els.wrap, (tex) => {
        let p = pictures.get(tex);
        if (!p) {
          p = loadTextureFrames(tex, 1).then((buf) => {
            const t = parseTextureFrames(buf)[0];
            if (!t) return null;
            const c = document.createElement("canvas");
            c.width = t.width; c.height = t.height;
            c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(t.rgba), t.width, t.height), 0, 0);
            return c.toDataURL();
          }).catch(() => null);
          pictures.set(tex, p);
        }
        return p;
      });
      let metal = ENGINEER_METAL;
      /** His buildings, by the menu's place (sentry, dispenser, entrance, exit). */
      const built: (Entity | null)[] = [null, null, null, null];
      /** The blueprint out: which, its entity (once read), its turn (steps of 90 asked, degrees now), where it would go. */
      let placing: { index: number; blueprint: Entity | null; steps: number; turn: number; at: { x: number; y: number; z: number; valid: boolean } | null; shownValid: boolean | null; sequences: { idle?: string; reject?: string } } | null = null;
      /** The slot he had out before a PDA (lastinv: 0 goes back to it). */
      let before: PlaySlot | null = null;
      const timers = new Set<number>();
      let frame = 0;
      const held = () => e.held;
      const isBuildPda = (w: ItemInfo | null | undefined) => !!w && !!buildPda && w.id === buildPda.id;
      const isDestroyPda = (w: ItemInfo | null | undefined) => !!w && !!destroyPda && w.id === destroyPda.id;
      const alive = (x: Entity | null) => !!x && entities.includes(x);
      const states = (kind: "build" | "demolish") => BUILD_OBJECTS.map((o, i): MenuItemState => {
        const has = alive(built[i]);
        if (kind === "demolish") return has ? "active" : "unavailable";
        return has ? "built" : metal < o.cost ? "afford" : "active";
      });
      const refresh = () => {
        const w = held();
        const kind = placing || !play?.active ? null : isBuildPda(w) ? "build" : isDestroyPda(w) ? "demolish" : null;
        menu.show(kind, kind ? states(kind) : [], metal);
      };
      const deny = () => void startSoundEntry("Player.DenyWeaponSelection", 1);
      const lastinv = () => {
        const back = before && before !== "pda" && available.includes(before) ? before : available.find((s) => s !== "pda") ?? null;
        if (back) takeWeapon(back);
      };
      const dropBlueprint = () => {
        if (placing?.blueprint) removeEntity(placing.blueprint);
        placing = null;
      };
      const ground: GroundRay = (x, z, fromY, length) => {
        if (v.worldRaycast && v.mapShown) {
          const hit = v.worldRaycast(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0), length);
          return hit ? { y: hit.point.y, up: hit.normal.y } : null;
        }
        return fromY >= floor && fromY - length <= floor ? { y: floor, up: 1 } : null;
      };
      const ceiling = (x: number, y: number, z: number, height: number) => !!(v.worldRaycast && v.mapShown && v.worldRaycast(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 1, 0), height));
      /** The blueprint follows where he looks, every frame it is out. */
      const tick = () => {
        frame = 0;
        if (!placing || !play?.active) return;
        frame = requestAnimationFrame(tick);
        const p = placing, obj = BUILD_OBJECTS[p.index];
        p.turn = approachAngle(90 * p.steps, p.turn, BUILD_ROTATION_SPEED / 60);
        const yaw = play.lookYaw;
        const at = placeBlueprint(obj, e.actor.offset, yaw, ground, ceiling);
        // (not on another building of his)
        if (at.valid && built.some((b) => alive(b) && Math.hypot(b!.actor.offset.x - at.x, b!.actor.offset.z - at.z) < 40)) at.valid = false;
        p.at = at;
        const bp = p.blueprint;
        if (!bp) return;
        bp.actor.setPlacement(at.x, at.y, at.z, yaw + THREE.MathUtils.degToRad(p.turn));
        // (the blueprint's own sequences: placing where it may, rejecting where not; the sentry shows its range where it may)
        if (p.shownValid !== at.valid) {
          p.shownValid = at.valid;
          const name = at.valid ? p.sequences.idle : p.sequences.reject;
          if (name) anim.selectByName(bp.actor, bp.anim, [name]);
          if (obj.kind === "sentry") { bp.bodyManual.set("sentry1_range", at.valid ? 1 : 0); void applyBodygroups(bp); }
        }
      };
      const sequenceByActivity = async (path: string, activity: string) => {
        const info = parseAnimInfo(await listSequences(path));
        return info.sequences.find((s) => s.activity?.toUpperCase() === activity)?.name;
      };
      const startPlacing = async (index: number) => {
        const obj = BUILD_OBJECTS[index];
        if (!toolbox) return;
        placing = { index, blueprint: null, steps: 0, turn: 0, at: null, shownValid: null, sequences: {} };
        const p = placing;
        refresh();
        takeWeapon("pda", toolbox);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
        const cls = obj.blueprint.replace(/^models\//, "").replace(/\.mdl$/, "");
        const [idle, reject] = await Promise.all([sequenceByActivity(obj.blueprint, "ACT_OBJ_PLACING"), sequenceByActivity(obj.blueprint, "ACT_OBJ_IDLE")]).catch(() => [undefined, undefined]);
        if (placing !== p) return;
        p.sequences = { idle, reject };
        const bp = newEntity(v.addActor(), cls, e.team);
        entities.push(bp);
        p.blueprint = bp;
        renderEntities();
        await show(bp, cls, { seqName: idle });
        if (placing !== p) { removeEntity(bp); return; }
        p.shownValid = null;
      };
      const place = async () => {
        const p = placing;
        if (!p?.at) return;
        const obj = BUILD_OBJECTS[p.index], at = p.at, yaw = play!.lookYaw + THREE.MathUtils.degToRad(p.turn);
        if (!at.valid || metal < obj.cost || alive(built[p.index])) { deny(); return; }
        metal -= obj.cost;
        dropBlueprint();
        // his line for it (CBaseObject::StartPlacement → SpeakConceptIfAllowed MP_CONCEPT_BUILDING_OBJECT, "objtype:...")
        void speak("TLK_BUILDING_OBJECT", [["objtype", obj.objtype]]).then((d) => { speech.sceneUntil = Math.max(speech.sceneUntil, performance.now() + d * 1000); });
        // then the wrench in his hands (the builder switches him to it)
        if (available.includes("melee")) takeWeapon("melee"); else lastinv();
        // the building, going up: its building model, its construction sequence (ACT_OBJ_ASSEMBLING) at half rate (SetPlaybackRate(0.5))
        const cls = buildingCls(obj.kind, 1, "building", obj.mode);
        const b = newEntity(v.addActor(), cls, e.team);
        entities.push(b);
        built[p.index] = b;
        b.actor.setPlacement(at.x, at.y, at.z, yaw);
        renderEntities();
        const assemble = await sequenceByActivity(classPath(cls), "ACT_OBJ_ASSEMBLING").catch(() => undefined);
        await show(b, cls, { seqName: assemble, playback: () => ({ time: 0, speed: 0.5, loopAll: false, playing: true }) });
        if (!alive(b)) return;
        b.actor.setPlacement(at.x, at.y, at.z, yaw);
        v.charactersChanged();
        // finished after its build time (BuildTime): its finished model, and the sound it makes going active (UpgradeSound)
        const timer = window.setTimeout(() => {
          timers.delete(timer);
          if (!alive(b) || buildingOf(b.cls)?.stage !== "building") return;
          setBuilding(b, 1, "finished");
          const where = b.actor.offset.clone().add(new THREE.Vector3(0, 30, 0));
          void startSoundEntry(obj.builtSound, (lvl) => soundGain(lvl, v.camera.position.distanceTo(where)));
        }, obj.buildTime * 1000);
        timers.add(timer);
        refresh();
      };
      /** Blows up one of his buildings (the destroy command: DetonateObject, its ExplodeSound; he says nothing of it). */
      const demolish = (index: number) => {
        const b = built[index];
        if (!alive(b)) { deny(); return false; }
        const where = b!.actor.offset.clone().add(new THREE.Vector3(0, 30, 0));
        void startSoundEntry(BUILD_OBJECTS[index].explodeSound, (lvl) => soundGain(lvl, v.camera.position.distanceTo(where)));
        removeEntity(b!);
        built[index] = null;
        return true;
      };
      return {
        /** What he has in his hands changed: the blueprint goes when the toolbox does, the menus show for the PDAs. */
        switched(w: ItemInfo) {
          const from = held();
          if (!isBuildPda(from) && !isDestroyPda(from) && !(toolbox && from?.id === toolbox.id)) before = heldSlotOf(e) === "taunt" ? null : heldSlotOf(e);
          if (placing && !(toolbox && w.id === toolbox.id)) dropBlueprint();
          queueMicrotask(refresh);
        },
        host: {
          key: (digit: number) => {
            const w = held();
            // (4 with the blueprint or the Destruction PDA out: the Construction PDA again, as the game's slot4)
            if (digit === 4 && buildPda && (placing || isDestroyPda(w))) { takeWeapon("pda", buildPda); return true; }
            if (placing) return false;
            if (isBuildPda(w)) {
              if (digit === 0) { lastinv(); return true; }
              if (digit >= 5) return true; // (the menu eats 5 to 9)
              const i = digit - 1, s = states("build")[i];
              if (s !== "active") { deny(); return true; }
              void startPlacing(i);
              return true;
            }
            if (isDestroyPda(w)) {
              if (digit === 0) { lastinv(); return true; }
              if (digit >= 5) return true;
              if (demolish(digit - 1)) lastinv();
              refresh();
              return true;
            }
            // (5: the Destruction PDA, as the game's slot5)
            if (digit === 5 && destroyPda) { takeWeapon("pda", destroyPda); return true; }
            return false;
          },
          primary: () => {
            if (placing) { void place(); return true; }
            const w = held();
            return isBuildPda(w) || isDestroyPda(w);
          },
          secondary: () => {
            if (!placing) return false;
            placing.steps += 1;
            return true;
          },
        },
        stop() {
          cancelAnimationFrame(frame);
          for (const t of timers) clearTimeout(t);
          timers.clear();
          // (buildings going up when Play mode stops are put up at once; the blueprint goes)
          for (const b of built) if (alive(b) && buildingOf(b!.cls)?.stage === "building") setBuilding(b!, 1, "finished");
          dropBlueprint();
          menu.dispose();
        },
      };
    };
    const engy = cls === "engineer" ? makeEngyPda() : null;
    engyStop = engy ? () => engy.stop() : null;
    // the Grappling Hook (see grapple.ts, play.ts): what its hook strikes and pulls toward, its sounds (CTFGrapplingHook, its projectile, the
    // client's reel loop while latched), its hook and cable (grappleVisual.ts)
    const isGrapple = (w: ItemInfo | undefined) => !!w && profiles.get(w.id)?.weaponClass === "tf_weapon_grapplinghook";
    const makeGrapple = () => {
      const visual = new GrappleVisual();
      v.scene.add(visual.group);
      const prepare = () => {
        const map = worldMap;
        void visual.prepare(e.team, loadWeaponShell, v.mats, async (name) => {
          const pic = map ? await map.materialPicture(name) : null;
          return pic ? { texture: pic.texture, height: pic.height } : null;
        });
        // (its cable's holiday lights: Pyrovision's fluff, or Christmas's bulbs, as the map's ropes carry)
        if (map) void map.holidayLights().then((l) => { visual.setLights(l.style, l.bulb, l.fluff); visual.setExposure(map.exposure); });
      };
      if ([...defaults.values(), ...playPicks.values()].some(isGrapple)) prepare();
      let reel: Promise<{ stop(): void } | null> | null = null, flesh: Promise<{ stop(): void } | null> | null = null;
      const stopLoop = (loop: Promise<{ stop(): void } | null> | null) => void loop?.then((h) => h?.stop());
      const host: NonNullable<PlayHost["grapple"]> = {
        // (an arrow passes through its own team: the hook strikes the other team's characters, not buildings)
        character: (start, end) => {
          const hit = v.characterAlong(e.actor, start, end, (a) => { const t = entities.find((x) => x.actor === a); return !t || isBuildingCls(t.cls) || t.team === e.team; });
          const t = hit ? entities.find((x) => x.actor === hit.actor) : undefined;
          return hit && t ? { id: t.id, at: hit.point } : null;
        },
        place: (id) => { const t = entities.find((x) => x.id === id); return t && !v.isDamaged(t.actor) ? v.characterPlace(t.actor) : null; },
        event: (what) => {
          if (what === "deny") void playSoundEntry("Player.DenyWeaponSelection", 1);
          else if (what === "shoot") { prepare(); void playSoundEntry("WeaponGrapplingHook.Shoot", 1); }
          else if (what === "latchWorld" || what === "latchPlayer") {
            void playSoundEntry(what === "latchPlayer" ? "WeaponGrapplingHook.ImpactFlesh" : "WeaponGrapplingHook.ImpactDefault", 1);
            if (what === "latchPlayer") { stopLoop(flesh); flesh = startSoundEntry("WeaponGrapplingHook.ImpactFleshLoop", 1, true); }
            // (UpdateHookSound: the reel while latched)
            stopLoop(reel); reel = startSoundEntry("WeaponGrapplingHook.ReelStart", 1, true);
          } else if (what === "removed") {
            stopLoop(flesh); flesh = null;
            if (reel) { stopLoop(reel); reel = null; void playSoundEntry("WeaponGrapplingHook.ReelStop", 1); }
          }
        },
        show: (hook) => visual.show(hook, hook ? v.weaponMuzzle(e.actor) : null),
        actionIsGrapple: () => isGrapple(playPicks.get("action") ?? defaults.get("action")),
      };
      return { host, stop: () => { stopLoop(reel); stopLoop(flesh); reel = flesh = null; visual.dispose(); } };
    };
    const grapple = makeGrapple();
    grappleStop = grapple.stop;
    // starting again from a pose left in mid-air: the floor is where the jump began, not where the character hangs
    const air = leftAirborne.get(e.actor);
    if (air && Math.abs(e.actor.offset.y - air.y) < 1e-3) e.actor.setPlacement(e.actor.offset.x, air.ground, e.actor.offset.z, e.actor.yaw);
    leftAirborne.delete(e.actor);
    floor=e.actor.offset.y;
    const controlsEnabled = v.controls.enabled;
    // a taunt playing when play mode starts goes on from where it is (its clip, the Animation panel's, is the taunt's)
    const pb = e.actor.playback;
    let tauntName = taunt ? tauntSequence(taunt.tauntScenes[cls] ?? "", cls, anim.sequenceNames(e.anim), itemModelFor(taunt, cls) ?? undefined)?.toLowerCase() : undefined;
    const tauntShown = !!taunt && !!pb.clip && !e.actor.isPosing && !e.actor.holdsPose && (!!e.anim.targetPath || (!!tauntName && e.anim.seqName.toLowerCase() === tauntName));
    let tauntBaked: ClipData | null = tauntShown ? pb.clip : null;
    const tauntFrom = tauntShown && pb.clip ? pb.time % Math.max(1e-6, (pb.clip.frames - 1) / pb.clip.fps) : 0;
    /**
     * A scene of the taunt for play mode: the sequence its scene plays (else `fallback`), baked as the Animation panel bakes it (the same
     * taunt in and out of play mode), and the loop the scene makes, in seconds of that sequence.
     */
    const tauntPart = async (scenePath: string | undefined, fallback?: string, baked?: ClipData | null): Promise<TauntPart | null> => {
      const scene = scenePath ? await loadSceneCached(scenePath) : null;
      const event = scene?.events.find((x) => x.kind === "sequence");
      const names = [event?.params, fallback].filter((n): n is string => !!n).map((n) => n.toLowerCase());
      const seq = e.anim.info?.sequences.find((s) => names.includes(s.name.toLowerCase()));
      if (!seq || !e.anim.modelPath) return null;
      const clip = baked ?? (await bakeClip(e.anim.modelPath, seq.index, e.anim.encoded.slice(), e.anim.targetPath));
      // (how long the scene runs: its last event's end)
      const duration = scene?.events.length ? Math.max(...scene.events.map((x) => Math.max(x.start, x.end))) : undefined;
      // (the sequence's own events that let the player move during the taunt and stop him: CTFPlayer::HandleAnimEvent)
      const own = await sequenceEvents(e.anim.modelPath, seq.index).catch(() => null);
      const moveEvents = (own?.events ?? []).filter((x) => x.name === "AE_TAUNT_ENABLE_MOVE" || x.name === "AE_TAUNT_DISABLE_MOVE").map((x) => ({ time: x.time, enable: x.name === "AE_TAUNT_ENABLE_MOVE" }));
      const part: TauntPart = { clip, sequence: seq.name, loop: sceneLoop(scene), scene: scene ? scenePath : undefined, duration, moveEvents };
      if ((taunt?.tauntMove || (taunt && loadBehavior(taunt.name)?.move)) && scenePath) void bakeTauntBlend(part, seq.index);
      return part;
    };
    /**
     * A moving taunt's part at the ends of move_x and move_y (TauntBlend), baked in the background (the taunt starts without it, then leans
     * once it is in): the axes that change the sequence, and their corners when both do.
     */
    const bakeTauntBlend = async (part: TauntPart, seq: number) => {
      const params = e.anim.info?.poseParams ?? [], path = e.anim.modelPath;
      const ix = params.findIndex((p) => p.name === "move_x"), iy = params.findIndex((p) => p.name === "move_y");
      if (!path || (ix < 0 && iy < 0)) return;
      const enc = (i: number, v: number) => (params[i].end - params[i].start ? (v - params[i].start) / (params[i].end - params[i].start) : 0.5);
      const bake = (x: number, y: number) => {
        const p = e.anim.encoded.slice();
        if (ix >= 0) p[ix] = enc(ix, x);
        if (iy >= 0) p[iy] = enc(iy, y);
        return bakeClip(path, seq, p, e.anim.targetPath).catch(() => null);
      };
      const base = await bake(0, 0);
      const differs = (c: ClipData | null) => !!c && !!base && c.quat.length === base.quat.length && c.quat.some((q, i) => Math.abs(q - base.quat[i]) > 1e-3);
      const axis = async (i: number, at: (v: number) => [number, number]): Promise<[ClipData, ClipData] | null> => {
        if (i < 0) return null;
        const [lo, hi] = await Promise.all([bake(...at(-1)), bake(...at(1))]);
        return lo && hi && (differs(lo) || differs(hi)) ? [lo, hi] : null;
      };
      const [x, y] = await Promise.all([axis(ix, (v) => [v, 0]), axis(iy, (v) => [0, v])]);
      let xy: [ClipData, ClipData, ClipData, ClipData] | null = null;
      if (x && y) {
        const c = await Promise.all([bake(-1, -1), bake(1, -1), bake(-1, 1), bake(1, 1)]);
        if (c.every((k): k is ClipData => !!k)) xy = c as [ClipData, ClipData, ClipData, ClipData];
      }
      part.blend = x || y ? { x, y, xy } : null;
    };
    /** The loop a scene makes, in seconds of the sequence it plays (at `at` it goes back to `to`). */
    function sceneLoop(scene: SceneData | null): { to: number; at: number } | null {
      const offset = scene?.events.find((x) => x.kind === "sequence")?.start ?? 0;
      const loopEvent = scene?.events.find((x) => x.kind === "loop");
      const to = loopEvent ? Number(loopEvent.params) - offset : NaN, at = loopEvent ? loopEvent.start - offset : NaN;
      return at > to && to >= 0 ? { to, at } : null;
    }
    let tauntPlan: Promise<TauntPlan | null> | null = null;
    const makeTauntPlan = async (): Promise<TauntPlan | null> => {
      if (!taunt) return null;
      const main = await tauntPart(taunt.tauntScenePaths?.[cls], tauntName, tauntBaked);
      if (!main) return null;
      tauntBaked = main.clip;
      const propScenePath = taunt.tauntPropScenePaths?.[cls];
      const [outro, propScene, remaps] = await Promise.all([
        tauntPart(taunt.tauntOutroPaths?.[cls]),
        propScenePath ? loadSceneCached(propScenePath) : null,
        Promise.all((taunt.tauntRemaps ?? []).map(async (r) => ({ button: r.button, pressed: await tauntPart(r.pressed[cls]), released: await tauntPart(r.released[cls]) }))),
      ]);
      // (a tf_taunt_prop plays its own scene, with its own loop: the Engineer's chair loops a stretch of its own)
      const plan: TauntPlan = { main, outro, remaps: remaps.filter((r) => r.pressed), move: taunt.tauntMove ?? null, long: !!taunt.tauntLong, minTime: taunt.tauntMinTime ?? 2, ...(propScene ? { propLoop: sceneLoop(propScene) } : {}) };
      // (its maker's frame ranges over its one animation, set in the compiler's Taunt side: its intro, loop, flairs and outro)
      // (and how it behaves, as its maker set it there over its schema's: press and hold, moving)
      return behaviorPlan(segmentPlan(plan, main, loadSegments(taunt.name, cls)) ?? plan, loadBehavior(taunt.name));
    };
    /** The other players standing (not buildings, nor the dead), their feet in the view and of which team: see playerHulls.ts. */
    const otherPlayers = () => entities
      .filter((x) => x !== e && !isBuildingCls(x.cls) && !x.hidden && !x.actor.hiddenInList && !v.isDamaged(x.actor))
      .map((x) => {
        const feet = new THREE.Vector3().setFromMatrixPosition(x.actor.particleRootFrame());
        return { feet: { x: feet.x, y: feet.y, z: feet.z }, height: 82, enemy: x.team !== e.team };
      });
    play = new PlayController({
      actor: e.actor,
      anim: e.anim,
      gameClass: cls,
      team: () => e.team,
      collide: (x, y, z, vx, vz) => {
        const at = v.collidePlayer(new THREE.Vector3(x, y, z), new THREE.Vector3(vx, 0, vz));
        // (no map: an enemy's hull still stops him, put back out of it the shorter way; a teammate's he walks through)
        const p = at ?? new THREE.Vector3(x, y, z);
        let moved = !!at;
        for (const o of otherPlayers()) {
          if (!o.enemy) continue;
          const dx = p.x - o.feet.x, dz = p.z - o.feet.z;
          if (Math.abs(dx) >= 48 || Math.abs(dz) >= 48 || p.y >= o.feet.y + o.height || o.feet.y >= p.y + 82) continue;
          if (48 - Math.abs(dx) < 48 - Math.abs(dz)) p.x = o.feet.x + Math.sign(dx || 1) * 48; else p.z = o.feet.z + Math.sign(dz || 1) * 48;
          moved = true;
        }
        return moved ? { x: p.x, z: p.z } : null;
      },
      others: () => otherPlayers(),
      ground: (x, y, z) => v.groundAt(x, y, z),
      world: worldForPlay,
      setHeldHidden: (hidden) => e.actor.setHeldHidden(hidden),
      onMeal: (event, profile) => {
        const c = profile.consumable;
        if (event.type === "drink") { v.drinkSplash(e.actor); if (c?.buff) v.addTimedCondition(e.actor, c.buff as ConditionKey, c.buffSeconds); }
        else if (event.type === "bite" && event.n === 1 && c?.firstBiteBuff) v.addTimedCondition(e.actor, c.firstBiteBuff as ConditionKey, c.buffSeconds);
        else if (event.type === "drop") v.fireWeapon(e.actor, event.direction);
      },
      surface: v.renderer.domElement,
      // (with the taunt out: the stand of the weapon it takes out, else of the one held before it, as the game taunts over the weapon out)
      weaponSets: () => {
        const w = e.held?.slot === "taunt" ? tauntWeapon ?? (e.weaponBeforeTaunt && itemUsableBy(e.weaponBeforeTaunt, cls) ? e.weaponBeforeTaunt : defaults.get(available[0])) : e.held;
        return w && w.slot !== "taunt" ? setsOf(weaponIdleSequences(w, cls)) : [];
      },
      tauntPlan: () => (tauntPlan ??= makeTauntPlan()),
      // the held weapon's own taunt (scripts/talker/tf.txt's rules, by the weapon): a weapon they do not name has its slot's stock one's
      weaponTauntPlan: async () => {
        const w = e.held && e.held.slot !== "taunt" ? e.held : null;
        if (!w) return null;
        const rules = Object.entries(TAUNT_WEAPONS[cls] ?? {});
        const of = (id: number | undefined) => (id === undefined ? undefined : rules.find(([, ids]) => ids.includes(id))?.[0]);
        const slot = heldSlotOf(e);
        const name = of(w.id) ?? of(slot && slot !== "taunt" ? defaults.get(slot)?.id : undefined);
        const main = name ? await tauntPart(undefined, name) : null;
        return main ? { main, outro: null, remaps: [], move: null } : null;
      },
      orbitCamera: (dx, dy) => v.orbitFollowed(dx, dy),
      panCamera: (dx, dy) => v.panFollowed(dx, dy),
      // G held: the class's taunts to pick from; the one picked goes on in the taunt's slot (in the hands, when the taunt is out) and plays
      tauntPicker: {
        open: () => {
          // (your imported taunts first, as in the Weapons panel's Taunt list)
          const taunts = db.taunts.filter((w) => itemUsableBy(w, cls)).sort((a, b) => Number(!!b.workshop) - Number(!!a.workshop));
          if (!taunts.length) return false;
          tauntPicker.open(taunts.map((w) => ({ id: w.id, name: w.displayName, image: itemImageFor(w), workshop: !!w.workshop })), taunt?.id ?? null);
          return true;
        },
        move: (dx, dy) => tauntPicker.move(dx, dy),
        wheel: (steps) => tauntPicker.wheel(steps),
        type: (key) => tauntPicker.type(key),
        close: async (pick) => {
          const chosen = tauntPicker.close();
          const item = pick && chosen ? db.taunts.find((w) => w.id === chosen.id) : undefined;
          if (!item || !play?.active) return false;
          rememberTaunt(item.id);
          if (item.id === taunt?.id) return true;
          const weapon = tauntWeaponSlotOf(item) ? await tauntWeaponFor(e, tauntWeaponSlotOf(item)!, cls) : null;
          if (!play?.active) return false;
          taunt = item;
          tauntWeapon = weapon;
          tauntName = tauntSequence(item.tauntScenes[cls] ?? "", cls, anim.sequenceNames(e.anim), itemModelFor(item, cls) ?? undefined)?.toLowerCase();
          tauntBaked = null;
          tauntPlan = null;
          if (!available.includes("taunt")) available.push("taunt");
          playPicks.set("taunt", item);
          // (out now: the new one in the hands; else G takes it out)
          if (heldSlotOf(e) === "taunt") takeWeapon("taunt");
          return true;
        },
      },
      onTauntPart: (sequence, part) => {
        e.playTauntSeq = sequence;
        e.playTauntPart = sequence && part ? { kind: part.kind, scene: part.scene, own: !part.weapon, offset: part.offset ?? 0 } : null;
        if (part?.begins) playTauntItemSounds(e, part.weapon ? null : taunt);
        // (over: its sound loop stops; with no outro to take its channel over, everything it started does, rather than loop on unheard of)
        else if (!sequence) stopTauntItemSounds(e, !taunt?.tauntOutroPaths?.[cls]);
        else if (part?.kind === "outro") void tauntOutroSounds(e, sequence);
        void refreshTauntFx(e);
        void refreshFace(e);
      },
      showTaunt: (clip, time, propTime, mix) => {
        const a = e.actor;
        a.clipMix = clip && mix ? { ...mix, base: clip } : null;
        if (!clip) { a.setPropTime(null); return; }
        a.playback.clip = clip;
        a.playback.playing = false;
        a.playback.time = time;
        a.setPropTime(propTime ?? time);
        a.poseBones();
      },
      slots: () => available,
      heldSlot: () => heldSlotOf(e),
      switchSlot: (slot) => takeWeapon(slot),
      ...(engy ? { pda: engy.host } : {}),
      grapple: grapple.host,
      onGameSound: (name) => void playSoundEntry(name, 1),
      useCanteen: () => { if (!useNoiseMaker(e)) useCanteen(e); },
      onViewmodel: (action) => {
        if (viewer?.firstPersonActor === e.actor) void viewmodelPlay(action);
        else if (action !== "inspect") { const p = e.held ? profiles.get(e.held.id) : undefined; void thirdPersonViewmodelSounds(gameClassOf(e.cls), p?.viewmodel, action); }
      },
      weaponReady: () => {
        if (!weaponReady && settings().playWeaponReports && play?.primaryHeld && performance.now()-notReadyShown>500) { notReadyShown=performance.now(); { const m=`Weapon not ready to fire: ${weaponStage}`; els.info.textContent=m; playNotice(m); } }
        return weaponReady;
      },
      weaponProfile: () => {
        const p = e.held ? profiles.get(e.held.id) ?? null : null;
        if (!p && e.held && settings().playWeaponReports && play?.primaryHeld && performance.now()-notReadyShown>500) { notReadyShown=performance.now(); { const m=`Weapon can't fire: no weapon script for ${e.held.name ?? e.held.id} (${profileErrors.get(e.held.id) ?? "not read"})`; els.info.textContent=m; playNotice(m); } }
        return p;
      },
      isDamaged:()=>v.isDamaged(e.actor),
      onDeadClick:()=>deadClick(),
      onDamage:(action,direction)=>{
        if(action==="ragdoll") { deathSound("generic"); v.selfRagdoll(e.actor,direction,floor); }
        else if(action==="explode") { deathSound("explosion"); v.selfExplode(e.actor,direction,floor,loadWeaponShell); }
        else if(action==="resetDamage")v.resetHitReactions();
        else {
          const enabled=!v.damageEnabled,generation=++damageGeneration;pendingDamage=enabled;v.setHitReactions(enabled);
          damageSave=damageSave.catch(()=>{}).then(()=>updateSetting("playHitReactions",enabled)).then(()=>{if(generation===damageGeneration)pendingDamage=null;}).catch(error=>{els.info.textContent=`Could not save damage setting: ${String(error)}`;});
        }
        syncHud();
      },
      onMelee: (direction,profile) => {
        speakWeaponFire();
        // (a Hale's fists: "damage bonus" 3, "melee range multiplier" 1.2, "melee bounds multiplier" 1.1)
        if(hale) profile={...profile,...(profile.melee ? {melee:{...profile.melee,range:profile.melee.range*1.2,hull:profile.melee.hull*1.1}} : {}),...(profile.hurt ? {hurt:{...profile.hurt,damage:profile.hurt.damage*3}} : {})};
        const struck=v.meleeWeapon(e.actor,direction,profile);
        if(struck) void weaponSounds?.play(struck==="flesh" ? "melee_hit" : "melee_hit_world");
      },
      onFootstep: (step) => {
        // (what the feet stand on: its surface's step sounds, as loud as its game material says; with no map, the floor is concrete)
        const map = worldMap;
        let surface: MapSurface | undefined;
        if (map) {
          const dir = step.to.clone().sub(step.from);
          const hit = map.raycast(step.from, dir.clone().normalize(), dir.length());
          if (!hit) return;
          surface = hit.surface;
        }
        // what is worn changes the steps (CALL_ATTRIB_HOOK_INT over everything equipped): a footstep set takes the step's place
        // (GetOverrideStepSound: the Ball-Kicking Boots' cleats, the Sprinting Cephalopod's squelch), and jingles are added to it
        // (OnEmitFootstepSound: the bells, 0.3 as loud for the player himself, none while cloaked)
        const worn = [...e.applied.filter((x) => !x.hidden).map((x) => x.item), ...e.wornWeapons, ...(e.held && !e.weaponHidden ? [e.held] : [])];
        const set = worn.reduce((n, it) => (e.itemAttrs?.get(it.id)?.footsteps ?? it.footsteps) || n, 0);
        const jingle = worn.reduce((n, it) => n + (e.itemAttrs?.get(it.id)?.jingle ?? it.jingle ?? 0), 0);
        const cloaked = !!(e.actor.conditions as { cloak?: boolean }).cloak;
        // (a footprints spell: each step leaves its prints where he stands, in its colour, not while he is cloaked: SpawnHalloweenSpellFootsteps)
        const prints = wornSpells(e.spells, worn.map((it) => it.id)).footsteps;
        if (prints && !cloaked) viewer?.spellBurst(footprintSystem(prints), { frame: e.actor.particleRootFrame() }, 2, prints === 2 ? undefined : footprintColor(prints, e.team));
        // (in water, its own surface's steps at its own volume: PlayStepSound's "wade" to the waist, "water" to the feet)
        void (step.surface ? surfaceNamed(step.surface) : map ? surfaceOf(surface) : surfaceNamed("concrete")).then((info) => {
          const volume = step.volume ?? stepVolume(info.material, step.walking) * (step.ducked ? 0.65 : 1);
          void playSoundEntry(overrideStepSound(step.right ? info.stepRight : info.stepLeft, set), volume);
          if (jingle > 0 && !cloaked) void playSoundEntry(jingle === 1 ? "xmas.jingle" : "xmas.jingle_higher", 0.3 * volume);
        });
      },
      // the water: its sounds (the game's sound entries) and the dive's and emerge's particles where the player is
      onWater: (event) => {
        if (event === "splash") void playSoundEntry("Physics.WaterSplash", 1);
        else if (event === "wade") void playSoundEntry("Player.Wade", 1);
        else if (event === "swim") void playSoundEntry("Player.Swim", 1);
        else void viewer?.waterEffect(e.actor, event === "dive" ? "water_playerdive" : "water_playeremerge");
      },
      onWeaponSound: (kind,on) => {
        // (a reload in first person: the viewmodel's own sound events, as the game's client leaves the world reload to the others, but for
        // the weapons that play it themselves: ShouldPlayClientReloadSound, the pistols, the flare guns and the ray guns)
        if(kind==="reload" && (viewer?.firstPersonActor===e.actor ? !!vm.hands : !!(e.held && profiles.get(e.held.id)?.viewmodel?.sequences.reload))) {
          const cls=e.held ? profiles.get(e.held.id)?.weaponClass ?? "" : "";
          if(!/^tf_weapon_(pistol|handgun_scout|flaregun|particle_cannon|raygun|drg_pomson|flaregun_revenge)/.test(cls)) return;
        }
        // (a crit's shot or swing sounds its BURST instead: CTFWeaponBaseGun::PlayWeaponShootSound, CTFWeaponBaseMelee::PlaySwingSound; a
        // crit boost makes every attack one)
        const crit=e.actor.conditions.crit && (kind==="single_shot" || kind==="melee_miss") && !!weaponSounds?.has("burst");
        if(on===undefined) void weaponSounds?.play(crit ? "burst" : kind); else void weaponSounds?.loop(kind,on);
      },
      viewPunch: () => settings().playViewPunch !== false,
      onShot: (direction,charge) => { v.fireWeapon(e.actor,direction,charge,play?.heldProfile()?.hurt?.kind==="sniper" ? play.sniperShot() : undefined,{minigunSpin:play?.minigunSpin()}); speakWeaponFire(); },
      voiceMenu: (menu) => { void showVoiceMenu(menu); },
      onVoiceCommand: (menu,item) => {
        void (voiceMenuList ??= voiceMenus().catch(()=>[])).then(menus=>{
          const cmd=menus[menu]?.[item];
          if(!cmd?.concept || !play?.active) return;
          play.voiceGesture(cmd.activity);
          void speak(cmd.concept).then(d=>{ speech.sceneUntil=performance.now()+d*1000; });
        });
      },
      onHealing: (direction,attack)=>v.healWeapon(e.actor,direction,attack),
      onSecondary: direction => {
        if(cls==="demoman") v.detonateWeapon(e.actor,direction);
        // the Sandman's / Wrap Assassin's ball thrown (CTFBat_Wood::SecondaryAttack): the throw, the ball let go 0.1 s on
        // (tf_scout_bat_launch_delay) with its sound (SPECIAL2), gone from the hand until a new one comes (10 s) and is grabbed
        const ball=vm.info?.ball;
        if(ball && hasBall() && e.held && viewer?.firstPersonActor===e.actor) {
          void viewmodelPlay("throw");
          window.setTimeout(()=>{
            vm.ballReadyAt=performance.now()+ball.recharge*1000;
            void weaponSounds?.play("special2");
            void vmExtras(e,e.held,vm.token);
            clearTimeout(vm.ballTimer);
            vm.ballTimer=window.setTimeout(()=>{ if(!play?.active) return; void vmExtras(e,e.held,vm.token).then(()=>viewmodelPlay("grab")); },ball.recharge*1000+20);
          },100);
        }
      },
      onFiring: firing => {
        v.setWeaponFiring(e.actor,firing);
        // a weapon that fires on and on sounds as a loop while it does: the minigun's fire, the flamethrower's flame (started by its burst)
        const profile=e.held ? profiles.get(e.held.id) : undefined;
        if(profile?.continuous && firing!==wasFiring) {
          wasFiring=firing;
          if(profile.weaponClass==="tf_weapon_flamethrower") {
            // the flamethrower: its burst as the flame starts, the flame's loop while it burns (the pilot light quiet meanwhile, as the
            // game's weapon channel has one at a time), its wind down as it stops and the pilot light again
            if(firing) weaponSounds?.startFlame(e.actor.conditions.crit); else weaponSounds?.stopFlame();
          } else void weaponSounds?.loop(weaponSounds?.has("double_shot") ? "double_shot" : "special1",firing);
        }
      },
      onAirblast: () => v.airblastWeapon(e.actor),
      // the sniper rifle's zoom (CTFWeaponBaseGun::ZoomIn: the player's FOV to 20 over 0.1 s, the viewmodel put away) and, from his eyes, the
      // scope and its charge meter (CHudScope, CHudScopeCharge: the Classic's own scope, the Sydney Sleeper's own numbers)
      onScope: (zoomed, charge) => {
        v.setZoomFov(zoomed ? 20 : null);
        v.zoomHidesViewmodel = zoomed;
        const cls = e.held ? profiles.get(e.held.id)?.weaponClass ?? "" : "";
        (sniperScope ??= new SniperScope(v.renderer.domElement)).update(zoomed && v.following?.actor === e.actor && v.following.mode === "first" && !settings().playHideGameUi, charge, cls === "tf_weapon_sniperrifle_classic", e.held?.id === 230);
        // the bell as the charge is full (CTFSniperRifle::ItemPostFrame: TFPlayer.ReCharged, once until it is spent; tf_sniper_fullcharge_bell)
        if (zoomed && charge >= 1) {
          if (!bellRung) { bellRung = true; if (settings().playSniperBell) void playSoundEntry("TFPlayer.ReCharged"); }
        } else bellRung = false;
      },
      zoomSensitivity: () => v.zoomSensitivity(),
      // a taunt from the player's eyes: the game's taunt camera, out behind him while it plays and back into his eyes after
      onTauntCamera: (on) => {
        if (v.following?.actor === e.actor) v.setTauntCamera(on);
        // (taunt_handler.nut: a Hale's High Five! and Schadenfreude have his own line)
        const id = e.held?.slot === "taunt" ? e.held.id : null;
        if (on && hale && (id === 167 || id === 463)) haleSay(id === 167 ? "high5" : "laugh");
      },
      turnTauntCamera: (yaw, pitch) => v.turnTauntCamera(yaw, pitch),
      // (as what the game mode made him: a robot stays a robot, a zombie a zombie; a Hale stays himself)
      switchClass: (index) => { const c = CLASSES[index]; const to = c && sameKindAs(e.cls, c[2], c[1]); if (to && selected === e && e.cls !== to) pick(to); },
      onAmmo: text => {ammoLabel.textContent=text;},
      // the arrow on the floor in front of the character shows which way it faces (from a still view: behind it or in its eyes, the
      // view itself does)
      // (MovespeedTrait: 1.4 times as fast at full health, up to 2.6 times as he loses it)
      speedScale: () => {
        if (!hale) return 1;
        const max = maxHealthOfActor(e.actor) ?? 1000, health = Math.max(0, v.healthOf(e.actor));
        return Math.max(1.4, 1.4 + ((max - health) * 1.2) / max);
      },
      onFrame: (x, z, yaw) => {
        const now = performance.now();
        haleJarated(now);
        if (!v.isDamaged(e.actor)) zombieFootfalls(x, z, now);
        // (CTFPlayerShared::UpdateCritBoostEffect: crit boosted with a weapon out, and not cloaked, the player hears the hum)
        syncCritHum(e.actor.conditions.crit && !!e.held && !e.actor.conditions.cloak);
        // in the player's eyes the view is the game's: the viewport's tools are put away (the keys' guide and Esc stay)
        els.wrap.classList.toggle("fpClean", v.following?.actor === e.actor && v.following.mode === "first");
        const mode = v.following?.actor === e.actor ? v.following.mode : null;
        // the held weapon's crosshair in the middle of the view, in his eyes, zoomed in too (CHudTFCrosshair: not while taunting)
        const xhair = mode === "first" && !v.inTauntCamera && !v.isDamaged(e.actor) && !settings().playHideGameUi && e.held ? profiles.get(e.held.id)?.crosshair ?? null : null;
        setCrosshair(xhair, [v.renderer.domElement.clientWidth, v.renderer.domElement.clientHeight]);
        if (mode === "behind" || mode === "first" || !settings().playFacingArrow) { v.setFacingMarker(null); return; }
        const reach = v.frameRadius;
        v.setFacingMarker({ x: x + Math.sin(yaw) * reach * 0.95, z: z + Math.cos(yaw) * reach * 0.95, yaw, size: reach * 0.32 });
      },
      onExit: stopPlay,
      onInputCapture: (active) => { v.controls.enabled = active ? false : controlsEnabled; },
      onInputError: (message) => { els.info.textContent = message; },
      // (automated checks drive play mode without the OS mouse: the native capture needs the window in front, see verify-run)
      captureMouse: (window as { __playCaptureMouse?: CaptureMouse }).__playCaptureMouse,
    });
    playActor = e.actor;
    v.deathCamActor = e.actor;
    // the view as it was, to come back to; the player followed as it was last in Play mode (in its eyes, or behind it), or as the view
    // followed it already
    const before = v.following;
    playReturn = { view: v.viewState(), follow: before ? { actor: before.actor, mode: before.mode } : null };
    const mode = before?.actor === e.actor && before.mode !== "static" ? before.mode : playFollowMode;
    if (mode && mode !== "static") v.focusActor(e.actor, mode);
    e.actor.setPropTime(null); // (the taunt's prop is out only while it plays)
    if (!held && available.length > 0) takeWeapon(available[0]);
    else if (e.held) takeWeapon(held!);
    play.start();
    // (the canteens worn start charged, to be used: shown off, each play from the start)
    void chargeCanteens(e);
    syncFollowChip();
    if (opts.tauntFromStart && heldSlotOf(e) === "taunt") void play.startTaunt(false);
    else if (tauntBaked) void play.startTaunt(false, tauntFrom, true);
    else if (heldSlotOf(e) === "taunt") void play.startTaunt(false); // (its slot is the taunt playing)
    void v.startProps(); // the props with collision fall, are shoved and push back until play mode ends
    syncHud();
  }

  /** The follow chip shows only in Play mode, while the view follows someone. */
  function syncFollowChip() {
    const chip = document.getElementById("viewFollow");
    if (chip) chip.hidden = !play || !viewer?.following;
    syncPlayHints();
  }
  /**
   * Play mode's keys in the view's top bar: Alt turns the camera (following the static way), C switches the following camera (says to
   * what), Alt + C lets go; none out of play mode.
   */
  function syncPlayHints() {
    const v = viewer;
    if (!v) return;
    if (!play?.active) { v.setPlayHints(null); return; }
    const keys = (id: Parameters<typeof binding>[0]) => displayBinding(binding(id)).split(" + ");
    const f = v.following;
    const next = !f || f.mode === "first" ? "Static" : f.mode === "static" ? "Third person" : "First person";
    // (C first, its label as wide as its widest; what comes and goes, last)
    const out: TransformHint[] = [{ keys: keys("view.followMode"), label: next, widths: ["Third person", "First person", "Static"] }];
    if (f) out.push({ keys: keys("view.stopFollow"), label: "Stop following" });
    if (f?.mode === "static") out.push({ keys: ["Alt"], label: "Rotate camera" }, { keys: ["MMB"], label: "Pan camera" });
    v.setPlayHints(out);
  }

  // --- the map's hazards and spawn points for the player ---------------------------------------------------------------------

  /** The spawn point each team came back on last (g_pLastSpawnPoints): the next player of the team tries the ones after it first. */
  const lastSpawn = new Map<number, number>();
  let respawnTimer = 0;
  function cancelRespawn() { clearInterval(respawnTimer); respawnTimer = 0; }
  /** The bots killed in Play mode, each back where it was placed after the Bot respawn time (none with Keep bots dead). */
  const botRespawns = new Map<Actor, number>();
  function cancelBotRespawns() { for (const t of botRespawns.values()) clearTimeout(t); botRespawns.clear(); }
  function scheduleBotRespawn(actor: Actor) {
    clearTimeout(botRespawns.get(actor));
    botRespawns.delete(actor);
    const s = settings();
    if (s.playKeepBotsDead) return;
    const seconds = Math.max(0, Number(s.playBotRespawn ?? 10) || 0);
    botRespawns.set(actor, window.setTimeout(() => {
      botRespawns.delete(actor);
      const v = viewer;
      if (!v || !play?.active || actor === playActor || !v.isDamaged(actor) || settings().playKeepBotsDead) return;
      v.reviveActor(actor);
      renderEntities();
    }, seconds * 1000));
  }
  /**
   * The player is dead: on a map with spawn points it comes back on one of its team's once the game would let it (GetMinTimeWhenPlayer
   * MaySpawn), the time left shown as the game's HUD says it ("Respawn in: 10 seconds").
   */
  /**
   * The player is dead: he comes back by himself after the respawn time (Settings, Play; not with Keep player dead), and, with Click to
   * respawn, on a click once two seconds have gone (Garry's Mod: GM:PlayerDeathThink's NextSpawnTime, the death plus 2, then any attack).
   * The time left and the click are said over the view.
   */
  let deadClickAt = Infinity, deadFor: Entity | null = null;
  function scheduleRespawn(e: Entity) {
    cancelRespawn();
    const s = settings();
    const actor = e.actor, auto = !s.playKeepPlayerDead, due = performance.now() + Math.max(0, Number(s.playRespawn ?? 3) || 0) * 1000;
    deadFor = e;
    deadClickAt = s.playClickRespawn ? performance.now() + 2000 : Infinity;
    let said = "";
    const tick = () => {
      if (!play?.active || playActor !== actor || !viewer?.isDamaged(actor)) { cancelRespawn(); return; }
      const now = performance.now(), left = Math.ceil((due - now) / 1000);
      if (auto && left <= 0) { cancelRespawn(); respawn(e); return; }
      const click = now >= deadClickAt ? "Click to respawn" : "";
      const text = auto ? `Respawn in: ${left} second${left === 1 ? "" : "s"}${click ? ` (${click.toLowerCase()})` : ""}` : click;
      if (text !== said) { said = text; if (text) playNotice(text); }
    };
    respawnTimer = window.setInterval(tick, 100);
    tick();
  }
  /** A click while dead (see scheduleRespawn): back at once, once he may. */
  function deadClick() {
    const e = deadFor;
    if (!e || performance.now() < deadClickAt || !play?.active || playActor !== e.actor || !viewer?.isDamaged(e.actor)) return;
    cancelRespawn();
    respawn(e);
  }
  /** The spawn point a dead player comes back on (CTFPlayer::EntSelectSpawnPoint): his team's next free one, else another start. */
  function spawnFor(map: MapScene, e: Entity) {
    const v = viewer;
    const team = e.team === 1 ? 3 : 2;
    const others = entities.filter((x) => x !== e && !v?.isDamaged(x.actor)).map((x) => x.actor.offset);
    let n = pickSpawn(map.spawns, team, gameClassOf(e.cls), lastSpawn.get(team) ?? null, (i) => map.spawnOccupied(i, others));
    // (another game's map, without team spawns: its own starts, read as either team's: Left 4 Dead 2's survivor positions)
    n ??= pickSpawn(map.spawns, 0, gameClassOf(e.cls), lastSpawn.get(team) ?? null, (i) => map.spawnOccupied(i, others));
    // (none the game would use: one of its team's all the same, else any; the game would put it at the world's origin)
    n ??= map.spawns.findIndex((s) => s.team === team);
    if (n < 0) n = 0;
    lastSpawn.set(team, n);
    return map.spawnPlacement(n);
  }
  /** Puts the dead player back on its team's next free spawn point (CTFPlayer::EntSelectSpawnPoint), alive and whole. */
  function respawn(e: Entity) {
    const v = viewer, map = worldMap, p = play;
    if (!v || !p?.active || playActor !== e.actor) return;
    // (no map, or one without spawn points, or none that can be stood on: back where he fell)
    const at = map?.spawns.length ? spawnFor(map, e) : null;
    if (!map || !at) {
      v.reviveActor(e.actor);
      const el = document.getElementById("playNotice");
      if (el) el.hidden = true;
      syncHud();
      return;
    }
    v.reviveActor(e.actor);
    v.placeActorAt(e.actor, at.position.x, at.position.y, at.position.z);
    p.respawnAt(at.position.x, at.position.y, at.position.z, at.yaw);
    map.resetHurts();
    const el = document.getElementById("playNotice");
    if (el) el.hidden = true;
    syncHud();
  }
  /**
   * Each frame on a map in Play mode: the trigger_hurts the living player is in hurt it (CTriggerHurt: half their damage a second, every
   * half second from the touch; through an ÜberCharge), and kill it when its health runs out.
   */
  /**
   * The Soldier statue speaking (CEntitySoldierStatue::StatueThink): once a second, to the player standing still within 250 units of it
   * and in its sight, Soldier.Statue, then not again for 12 to 17 seconds.
   */
  let statueThink = 0, statueSpeak = 0;
  function playStatue(map: MapScene, now: number) {
    if (now < statueThink) return;
    statueThink = now + 1000;
    const v = viewer, e = entities.find((x) => x.actor === playActor);
    const at = map.soldierStatueAt();
    if (!v || !e || !at || !play?.active || now < statueSpeak || v.isDamaged(e.actor)) return;
    const live = play.liveState();
    if (!live || Math.hypot(live.velocity.x, live.velocity.y, live.velocity.z) > 0.1) return;
    const feet = new THREE.Vector3(live.feet.x, live.feet.y, live.feet.z);
    if (feet.distanceToSquared(at) >= 62500) return;
    const eye = feet.clone().add(new THREE.Vector3(0, 64, 0)), target = at.clone().add(new THREE.Vector3(0, 48, 0));
    const hit = v.worldTrace?.(eye, target, 0);
    if (hit && hit.point.distanceTo(target) > 40) return;
    statueSpeak = now + 12000 + Math.random() * 5000;
    void startSoundEntry("Soldier.Statue", (lvl) => soundGain(lvl, v.camera.position.distanceTo(at)));
  }
  /**
   * The resupply lockers (func_regenerate, CRegenerateZone::Touch): the living player in a zone of his team's (or of both), not taunting,
   * at most every three seconds (TF_REGENERATE_NEXT_USE_TIME), is resupplied (CTFPlayer::Regenerate): his health back to his most (an
   * overheal kept), the fire, Jarate, Mad Milk and Bonk taken off him, every weapon full, its sound (Regenerate.Touch, to him alone);
   * and the locker opens.
   */
  let nextRegen = 0;
  function playRegen(map: MapScene, now: number) {
    const v = viewer, e = entities.find((x) => x.actor === playActor);
    if (!v || !e || !play?.active || !map.hasRegens || now < nextRegen || play.isTaunting || v.isDamaged(e.actor)) return;
    const live = play.liveState();
    const feet = live ? new THREE.Vector3(live.feet.x, live.feet.y, live.feet.z) : e.actor.offset.clone();
    if (!map.regenPlayer(feet, live?.ducked ?? false, e.team === 1 ? 3 : 2)) return;
    nextRegen = now + 3000;
    v.refillHealth(e.actor);
    const c = e.actor.conditions;
    if (c.burning || c.urine || c.milk || c.phase) {
      v.setConditions(e.actor, { ...c, burning: false, urine: false, milk: false, phase: false });
      void syncConditions(e);
      if (e === selected) renderConditions();
    }
    play.resupply();
    void playSoundEntry("Regenerate.Touch");
    syncHud();
  }
  function playHazards(map: MapScene, now: number) {
    const v = viewer, e = entities.find((x) => x.actor === playActor);
    if (!v || !e || !play?.active || !map.hasHurts || !v.damageEnabled || v.isDamaged(e.actor)) return;
    const live = play.liveState();
    const feet = live ? new THREE.Vector3(live.feet.x, live.feet.y, live.feet.z) : e.actor.offset.clone();
    for (const hit of map.hurtPlayer(now / 1000, feet, live?.ducked ?? false, e.team === 1 ? 3 : 2)) {
      // (the body goes on as the player was moving: falling down the pit)
      const velocity = live ? new THREE.Vector3(live.velocity.x, live.velocity.y, live.velocity.z).applyMatrix4(VIEW_TO_SOURCE) : undefined;
      const killed = v.hurtActor(e.actor, hit.damage, { kind: "generic", direction: hit.direction, force: new THREE.Vector3(), floor: e.actor.offset.y, blood: false, throughUber: true, velocity });
      if (killed) { void deathSoundsOf(gameClassOf(e.cls)).then((d) => { if (d && play?.active) void playSoundEntry(d.generic); }); break; }
    }
  }

  /** Leaves play mode: the character stays where it stands and keeps its pose (held, like after leaving pose mode). */
  /** The view before Play mode, to come back to when it ends. */
  let playReturn: { view: ReturnType<Viewer["viewState"]>; follow: { actor: Actor; mode: FollowMode } | null } | null = null;
  /** How the player was followed last in Play mode (first person, behind, or not), for the next time. */
  let playFollowMode: FollowMode | null = (() => { try { const m = localStorage.getItem("tf2workbench.playFollow"); return m === "first" || m === "behind" ? m : null; } catch { return null; } })();
  /** Ends Play mode; `keepView`: the camera stays as it is (in the player's eyes, behind it), for Play to start again at once. */
  /** Puts away the Engineer's PDAs of the Play mode that runs (see startPlay). */
  let engyStop: (() => void) | null = null;
  /** Takes away the Grappling Hook's hook, cable and sounds of the Play mode that runs. */
  let grappleStop: (() => void) | null = null;
  /** The sniper rifle's scope over the view (see sniperScope.ts). */
  let sniperScope: SniperScope | null = null;
  /** Whether the full-charge bell has rung since the charge was last spent. */
  let bellRung = false;
  /** The crit boost's hum the player hears (UpdateCritBoostEffect's Weapon_General.CritPower, to the local player only). */
  let critHum: Promise<{ stop(): void } | null> | null = null;
  function syncCritHum(on: boolean) {
    if (on && !critHum) critHum = startSoundEntry("Weapon_General.CritPower", 1, "cue");
    else if (!on && critHum) { const h = critHum; critHum = null; void h.then((x) => x?.stop()); }
  }
  function stopPlay(keepView = false) {
    setCrosshair(null, [1, 1]);
    // (how long leaving takes, step by step, and the first frames after: told in the status line when it is slow, to find the pause)
    const t0 = performance.now(); let lastLap = t0; const laps: [string, number][] = [];
    const lap = (what: string) => { const now = performance.now(); laps.push([what, now - lastLap]); lastLap = now; };
    cancelRespawn();
    cancelBotRespawns();
    if (viewer) viewer.onPyrovisionChange = null;
    engyStop?.();
    engyStop = null;
    void showVoiceMenu(null);
    weaponSounds?.dispose();
    weaponSounds = null;
    lap("voice menu and weapon sounds");
    const p = play;
    const e = entities.find((x) => x.actor === playActor) ?? null;
    if (!p) return;
    play = null;
    playActor = null;
    if (viewer) viewer.deathCamActor = null;
    // the view stays as it is: in the player's eyes it stays in them; the camera behind him (Play mode's own) lets go of him where it is.
    // (It used to go back to the view before Play mode, which jumped the camera somewhere else on leaving.)
    const followed = viewer?.following;
    if (followed && followed.mode === "behind" && !keepView) viewer?.stopFollowing();
    playReturn = null;
    syncFollowChip();
    viewer?.stopProps();
    lap("view and props");
    viewer?.setFacingMarker(null);viewer?.freezeHitReactions();viewer?.setConditionsPaused(true);
    const pose = e?.actor.snapshotPose() ?? null;
    lap("pose");
    if(e) viewer?.freezeWeaponEffects(e.actor);
    lap("weapon effects");
    p.stop();
    // (the canteens back as they were picked)
    restoreCanteens();
    // (after the controller let go of its hook: its sounds, model and cable go)
    grappleStop?.();
    grappleStop = null;
    syncCritHum(false);
    sniperScope?.update(false, 0);
    viewer?.setZoomFov(null);
    if (viewer) viewer.zoomHidesViewmodel = false;
    lap("play controls");
    // (a taunt Play mode was playing: its sounds and face go back to the Animation panel's)
    if (e) { e.actor.clipMix = null; stopTauntItemSounds(e, true); }
    if (e?.playTauntSeq) { e.playTauntSeq = null; e.playTauntPart = null; void refreshTauntFx(e); void refreshFace(e); }
    lap("taunt");
    e?.actor.clearPropTime();
    lap("prop time");
    // (Play mode's equipped melee: outside it, the arm he had before is his again)
    if (e) {
      const arm = e.armOutsidePlay ?? null;
      e.armOutsidePlay = undefined;
      if ((e.equippedArm ?? null) !== arm) { e.equippedArm = arm; void applyLoadout(e, e.applied); }
    }
    lap("Gunslinger");
    ammoLabel.textContent="";
    if (e && viewer) {
      const a = e.actor;
      viewer.placeActor(a, a.offset.x, a.offset.y, a.offset.z, a.yaw);
      if (a.offset.y > p.origin.y + 1e-3) leftAirborne.set(a, { y: a.offset.y, ground: p.origin.y });
      if (pose) {
        a.usePose(pose);
        a.endPose(); // held as a custom pose (no rig): the play button brings a sequence back
        syncPoseUi();
      } else {
        anim.refresh(e.actor, e.anim);
        playWeaponAnimation(e, e.held);
      }
    }
    lap("placing the character");
    syncHud();
    lap("the HUD");
    renderEntities();
    lap("the scene list and panels");
    reportSlowStop(t0, laps);
  }
  /** When Esc was last pressed in Play mode (performance.now()): how long it took for leaving to begin. */
  let playEscAt = 0;
  window.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && play?.active) playEscAt = performance.now(); }, true);
  /**
   * Says what took long in leaving Play mode, when it all took over half a second: the wait from Esc to leaving, each step of leaving,
   * and the frames over the next 3 seconds (their longest gap, and when), on screen and in the console.
   */
  function reportSlowStop(t0: number, laps: [string, number][]) {
    const fromEsc = playEscAt && t0 - playEscAt < 10000 ? t0 - playEscAt : 0;
    playEscAt = 0;
    const end = performance.now();
    let last = end, longest = 0, longestAt = 0;
    const watch = (now: number) => {
      const gap = now - last;
      if (gap > longest) { longest = gap; longestAt = now - end; }
      last = now;
      if (now - end < 3000) { requestAnimationFrame(watch); return; }
      const total = fromEsc + (end - t0) + Math.max(0, longest - 33);
      if (total < 500) return;
      const parts = [...(fromEsc >= 50 ? [["from Esc to leaving", fromEsc] as [string, number]] : []), ...laps.filter(([, ms]) => ms >= 50)];
      const text = `Leaving Play mode was slow: ${parts.map(([w, ms]) => `${w} ${Math.round(ms)} ms`).join(", ") || "its steps were quick"}; the longest frame after it ${Math.round(longest)} ms, ${Math.round(longestAt)} ms in`;
      console.warn(text);
      els.info.textContent = text;
      playNotice(text);
    };
    requestAnimationFrame(watch);
  }

  // The buttons in the corner of the 3D view: play / pause and pose mode on / off for the selected character.
  const hudPlay = document.getElementById("hudPlay") as HTMLButtonElement;
  const hudPose = document.getElementById("hudPose") as HTMLButtonElement;
  const hudGame = document.getElementById("hudGame") as HTMLButtonElement;
  const hudFly = document.getElementById("hudFly") as HTMLButtonElement;
  const flyHint = document.getElementById("viewFlyHint") as HTMLElement;
  hudFly.innerHTML = svgIcon("drone");
  const ICON_GAME = svgIcon("gamepad2");
  const ICON_PLAY = svgIcon("play");
  const ICON_PAUSE = svgIcon("pause");
  const ICON_POSE = svgIcon("personStanding");
  let hudState = "";
  function syncHud() {
    let clearedParticles=false;
    for(const e of entities) if(viewer?.hasFrozenWeaponEffects(e.actor) && e.actor.playback.playing && !e.actor.holdsPose && !e.actor.isPosing) {
      viewer.clearWeaponEffects(e.actor);clearedParticles=true;
    }
    if(clearedParticles) renderEntities();
    const actor = selected?.actor;
    const posing = !!actor?.isPosing;
    const playing = !!actor?.playback.playing && !posing;
    if (play && play.active && actor !== playActor) stopPlay();
    // whatever ended the held mid-air pose (a sequence picked from the list, a new class ...): back down to the floor
    const air = actor ? leftAirborne.get(actor) : undefined;
    if (actor && air && !play?.active && !actor.holdsPose && !actor.isPosing) {
      if (Math.abs(actor.offset.y - air.y) < 1e-3) {
        const o = actor.offset;
        if (viewer?.isPlaced(actor)) viewer.placeActor(actor, o.x, air.ground, o.z, actor.yaw);
        else actor.setPlacement(o.x, air.ground, o.z, actor.yaw);
      }
      leftAirborne.delete(actor);
    }
    if(damageLabel)damageLabel.textContent=`Damage ${viewer?.damageEnabled ?? settings().playHitReactions ? "on" : "off"}`;
    const gaming = !!play?.active;
    viewer?.setActorGizmo(gaming || posing ? null : gizmoEntity?.actor ?? null);
    gizmoBox.hidden = gaming;
    actionBar.hidden = !gaming;
    playHint.hidden = !gaming;
    els.wrap.classList.toggle("playMode", gaming);
    if (!gaming) els.wrap.classList.remove("fpClean");
    const state = `${playing}|${posing}|${!!actor?.playback.clip}|${gaming}|${!!actor?.holdsPose}`;
    const flying = !!viewer?.flying;
    hudFly.classList.toggle("on", flying);
    hudFly.disabled = gaming;
    const flyKey = displayBinding(binding("view.fly"));
    hudFly.title = flying ? `Leave fly mode (Esc${flyKey ? ` or ${flyKey}` : ""})` : `Fly mode${flyKey ? ` (${flyKey})` : ""}: fly the camera like noclip in the game. WASD moves, the mouse aims, Q / E down / up, Shift faster, Ctrl slower, the wheel sets the speed, Esc${flyKey ? ` or ${flyKey}` : ""} exits`;
    const flyKbd = flyHint.querySelector("kbd");
    if (flyKbd) flyKbd.textContent = flyKey ? `Esc / ${flyKey}` : "Esc";
    flyHint.hidden = !flying;
    if (state === hudState) return;
    hudState = state;
    hudPlay.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    hudPlay.title = playing ? "Pause the animation (Space)" : posing || actor?.holdsPose ? "Drop the custom pose and play the sequence (Space)" : "Play the animation (Space). Ctrl+click plays or pauses every character at once";
    hudPlay.disabled = !actor || gaming || !actor.playback.clip;
    hudPose.innerHTML = ICON_POSE;
    hudPose.classList.toggle("on", posing);
    hudPose.title = posing ? "Exit pose mode: the pose stays until you press play" : "Enter pose mode: freezes the current frame into an editable pose";
    hudPose.disabled = !actor || gaming || (!posing && !actor.hasModel);
    hudGame.innerHTML = ICON_GAME;
    hudGame.classList.toggle("on", gaming);
    const modeKey = binding("play.mode") ? ` (${displayBinding(binding("play.mode"))})` : "";
    hudGame.title = gaming ? `Leave play mode${modeKey}` : `Play mode${modeKey}`;
    hudGame.disabled = !actor || posing || !actor.playback.clip;
    for (const t of hotkeyTags) {
      // (a run of keys next to each other, as 1 2 3 4 or F1 … F9: the first and the last)
      const names = t.ids.map((id) => displayBinding(binding(id)));
      const text = names.length > 4 ? `${names[0]}–${names[names.length - 1]}` : names.join(" ");
      if (t.kbd.textContent !== text) t.kbd.textContent = text;
    }
    const exitKbd = playHint.querySelector("kbd");
    const exitText = displayBinding(binding("play.exit"));
    if (exitKbd && exitKbd.textContent !== exitText) exitKbd.textContent = exitText;
  }
  hudFly.onclick = () => {
    if (!viewer || play?.active) return;
    if (viewer.flying) viewer.stopFly();
    else viewer.startFly(() => { hudFly.blur(); syncHud(); });
    syncHud();
  };
  hudGame.onclick = () => {
    if (viewer?.flying) viewer.stopFly();
    if (play?.active) stopPlay();
    else void startPlay();
    syncHud();
  };
  hudPlay.onclick = (event) => {
    if (event.ctrlKey || event.metaKey) {
      // Ctrl+click: every character plays or pauses together (the Animation tab's button does it)
      els.anim.play.dispatchEvent(new MouseEvent("click", { ctrlKey: event.ctrlKey, metaKey: event.metaKey }));
      syncHud();
      return;
    }
    if (selected?.actor.isPosing || selected?.actor.holdsPose) {
      resumeSequence();
      syncHud();
      return;
    }
    els.anim.play.click(); // the same button as the Animation tab: it also keeps its label in step
    syncHud();
  };
  const animationPlay=els.anim.play.onclick;
  els.anim.play.onclick=ev=> {
    if(ev.ctrlKey || ev.metaKey) animationPlay?.call(els.anim.play,ev);
    else if(selected?.actor.isPosing || selected?.actor.holdsPose) resumeSequence();
    else animationPlay?.call(els.anim.play,ev);
    if(selected?.actor.playback.playing) {viewer?.clearWeaponEffects(selected.actor);renderEntities();}
    syncHud();
  };
  hudPose.onclick = () => {
    if (selected?.actor.isPosing) exitPosing();
    else startPosing();
    syncHud();
  };
  window.setInterval(syncHud, 120);
  window.addEventListener("keydown", ev => {
    const target = ev.target as HTMLElement | null;
    if (!hotkeyMatches("view.focus", ev) || play?.active || ev.repeat || ev.defaultPrevented || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active || !viewer) return;
    // (the pointer elsewhere, over the outliner say: the thing selected in it)
    if (viewer.pointerInView ? viewer.focusAtPointer() : focusPrimary()) ev.preventDefault();
  });
  // . (Frame selected): the camera zoomed in on the selected character, following it
  window.addEventListener("keydown", ev => {
    const target = ev.target as HTMLElement | null;
    if (!hotkeyMatches("view.focusSelected", ev) || ev.repeat || ev.defaultPrevented || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active || !selected || !viewer) return;
    viewer.focusActor(selected.actor);
    ev.preventDefault();
  });
  // T: the followed character's camera: static, third person, first person (following no one: the selected character, static)
  window.addEventListener("keydown", ev => {
    const target = ev.target as HTMLElement | null;
    // (in play mode the play button keeps the focus: it does not stop the key)
    const playing = !!play?.active && !!playActor;
    if (!hotkeyMatches("view.followMode", ev) || ev.repeat || ev.defaultPrevented || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) || (!playing && target?.tagName === "BUTTON")) return;
    if (document.getElementById("view")?.hidden || !viewer) return;
    const who = playing ? playActor : selected?.actor ?? null;
    const now = viewer.following;
    if (now && (!playing || now.actor === who)) viewer.setFollowMode(nextFollowMode(now.mode, playing));
    // (static: the view stays as it is, it moves along with the character from here; in play mode, from behind it)
    else if (who) viewer.focusActor(who, playing ? "behind" : "static", playing);
    else return;
    ev.preventDefault();
  });
  // Alt + T (play mode only): lets go of the character the camera follows
  window.addEventListener("keydown", ev => {
    if (!hotkeyMatches("view.stopFollow", ev) || ev.repeat || !play?.active || !viewer?.following) return;
    viewer.stopFollowing();
    ev.preventDefault();
  });
  // P: play mode on and off (as the play mode button)
  window.addEventListener("keydown", ev => {
    const target = ev.target as HTMLElement | null;
    if (!hotkeyMatches("play.mode", ev) || ev.repeat || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || !viewer) return;
    if (!play?.active && hudGame.disabled) return;
    ev.preventDefault();
    hudGame.click();
  });
  // Z: fly mode (the flight itself takes the key to leave it)
  window.addEventListener("keydown", ev => {
    const target = ev.target as HTMLElement | null;
    if (!hotkeyMatches("view.fly", ev) || ev.repeat || ev.defaultPrevented || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active || viewer?.flying || hudFly.disabled) return;
    ev.preventDefault();
    hudFly.click();
  });
  // A: the camera back on all the characters (when the pointer is over the view)
  window.addEventListener("keydown", ev => {
    const target = ev.target as HTMLElement | null;
    if (!hotkeyMatches("view.focusAll", ev) || ev.repeat || ev.defaultPrevented || target?.isContentEditable || (target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden || play?.active || !viewer?.pointerInside) return;
    viewer.focusAll(true);
    ev.preventDefault();
  });
  window.addEventListener("keydown", (ev) => {
    const target = ev.target as HTMLElement | null;
    const all = hotkeyMatches("play.toggleAll", ev);
    if ((!all && !hotkeyMatches("play.toggle", ev)) || (target && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
    if (document.getElementById("view")?.hidden) return;
    if (play?.active || hudPlay.disabled) return;
    ev.preventDefault();
    // everyone: the Ctrl + click of the play button
    if (all) hudPlay.dispatchEvent(new MouseEvent("click", { ctrlKey: true }));
    else hudPlay.click();
  });
  syncHud();

  /** After the pose was changed by something other than the rig's own controls. */
  function poseChangedElsewhere() {
    viewer?.rig.afterExternalChange();
    if (viewer?.blenderRig.active) viewer.blenderRig.afterExternalChange();
    syncPoseUi();
  }
  H.undo.onclick = () => {
    selected?.actor.undoPose();
    poseChangedElsewhere();
  };
  H.redo.onclick = () => {
    selected?.actor.redoPose();
    poseChangedElsewhere();
  };
  H.resetBone.onclick = () => {
    const bone = viewer?.rig.selectedBone ?? -1;
    if (bone >= 0) selected?.actor.resetBone(bone);
    else viewer?.rig.resetSelected("rotation");
    poseChangedElsewhere();
  };
  H.resetAll.onclick = () => {
    selected?.actor.resetPose();
    poseChangedElsewhere();
  };
  H.show.onchange = () => viewer?.rig.setShown(H.show.checked);
  H.mirror.onchange = () => {
    if (viewer) viewer.rig.mirror = H.mirror.checked;
  };
  H.eye.onchange = () => {
    viewer?.rig.setEyeAim(H.eye.checked);
    syncPoseUi();
  };
  for (const b of groupButtons) {
    b.onclick = () => {
      b.classList.toggle("on");
      viewer?.rig.setGroups(activeGroups());
      syncPoseUi();
    };
  }
  window.addEventListener("keydown", (ev) => {
    const t = ev.target as HTMLElement | null;
    if (!selected?.actor.isPosing || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (hotkeyMatches("edit.undo", ev)) {
      selected.actor.undoPose();
    } else if (redoMatches(ev)) {
      selected.actor.redoPose();
    } else {
      return;
    }
    ev.preventDefault();
    poseChangedElsewhere();
  });

  // The pose library: files in the app's config folder, outside the game's.
  // --- the pose library: a browser of thumbnails, whole poses and hand poses --------------------------------------------------

  interface LibraryEntry {
    name: string;
    file: PoseFile;
  }
  let library: LibraryEntry[] = [];
  let libraryFilter: "" | "pose" | "hand" = "";
  /** A capture is being saved: the buttons stay off until it is. */
  let capturing = false;

  async function refreshLibrary() {
    let raw: [string, string][] = [];
    try {
      raw = await readPoses();
    } catch (err) {
      P.library.textContent = `Could not read the pose library: ${String(err)}`;
      return;
    }
    library = [];
    for (const [name, text] of raw) {
      try {
        library.push({ name, file: parsePoseFile(text) });
      } catch {
        // not a pose file of ours (something else in the folder): left out
      }
    }
    renderLibrary();
  }

  // a pose without a picture shows a figure (a hand pose a hand), drawn in the colour of the tiles' own empty state
  const figure = (name: IconName) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#5b6475" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${LUCIDE[name]}</svg>`)}`;
  const PLACEHOLDER_THUMB = figure("personStanding");
  const HAND_PLACEHOLDER = figure("hand");
  /** The look (thumbnails or list, and their size) is the one of the other browsers, kept for this one. */
  createBrowserView(P.foot, P.library, "poses");

  function renderLibrary() {
    P.library.innerHTML = "";
    // A pose fits the skeleton it was made on (a Medic pose does not suit a Soldier, and hands differ from class to class), so the library
    // shows what was made for the selected character's class.
    const cls = selected?.cls ?? "";
    const mine = library.filter((e) => !e.file.model || e.file.model === cls);
    const query = P.search.value.trim().toLowerCase();
    const shown = mine.filter((e) => (!libraryFilter || e.file.kind === libraryFilter) && (!query || e.name.toLowerCase().includes(query)));
    P.count.textContent = `${shown.length} of ${mine.length} ${mine.length === 1 ? "pose" : "poses"}`;
    if (shown.length === 0) {
      P.library.innerHTML = '<div class="dim hint">' + (mine.length === 0 ? "No saved poses." : "No matches.") + "</div>";
      return;
    }
    for (const { name, file } of shown) {
      const hand = file.kind === "hand";
      const tile = makeTile({
        title: hand ? `${name}\nHand pose (captured from the ${file.hand === "L" ? "left" : "right"} hand): click to put it on the hand whose arm or fingers are selected` : `${name}\nClick to put this pose on the selected character`,
        quality: hand ? "#d4a64a" : "#7d8696",
        on: false,
        name,
        sub: hand ? `${file.hand ?? "R"} hand` : "Pose",
      });
      tile.classList.add("poseTile");
      if (hand) tile.dataset.hand = "1";
      setTileImage(tile, file.thumb || (hand ? HAND_PLACEHOLDER : PLACEHOLDER_THUMB));
      if (!file.thumb) tile.classList.add("none");
      const del = document.createElement("button");
      del.className = "poseDel";
      del.textContent = "✕";
      del.title = "Delete this pose";
      del.onclick = async (ev) => {
        ev.stopPropagation();
        await deletePoseFile(name).catch(() => {});
        void refreshLibrary();
      };
      tile.appendChild(del);
      tile.onclick = () => void applySavedPose(name, file);
      P.library.appendChild(tile);
    }
    syncHandPoseUi();
  }
  P.search.oninput = renderLibrary;

  /**
   * Hand poses belong to a hand, and the hand is the one whose arm control (or finger) is selected in pose mode: capturing reads it, and a
   * hand pose goes onto it. With none selected the capture button is off and the hand poses in the library are dimmed.
   */
  function syncHandPoseUi() {
    const e = selected;
    const side = e?.actor.isPosing ? handSideOfSelection() : null;
    const usable = !!side && !!e?.actor.hasFingers(side);
    P.saveHand.disabled = capturing || !usable;
    P.saveHand.title = usable
      ? `Save the fingers of the ${side === "L" ? "left" : "right"} hand as they are now, with a thumbnail`
      : "Select a hand in pose mode (any control of an arm, or a finger) to save its fingers: the hand poses go onto the hand that is selected";
    for (const tile of P.library.querySelectorAll<HTMLElement>(".poseTile[data-hand]")) tile.classList.toggle("unavailable", !usable);
  }

  const uniqueName = (base: string) => {
    const taken = new Set(library.map((e) => e.name.toLowerCase()));
    for (let i = 1; ; i++) if (!taken.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
  };

  /** Saves the selected character's whole pose (or just the fingers of a hand) with a thumbnail. */
  async function capturePose(kind: "pose" | "hand") {
    const v = viewer;
    const e = selected;
    if (!v || !e) return;
    const pose = e.actor.pose ?? e.actor.snapshotPose();
    if (!pose) {
      P.status.textContent = "This character has no animation to take a pose from: pick a sequence first.";
      return;
    }
    const side = handSideOfSelection();
    if (kind === "hand") {
      if (!side) { P.status.textContent = "Select a hand first (any control of an arm, or a finger): its fingers are what is saved."; return; }
      if (!e.actor.hasFingers(side)) { P.status.textContent = `This character has no ${side === "L" ? "left" : "right"} fingers to capture.`; return; }
    }
    const name = P.name.value.trim() || uniqueName(kind === "hand" ? "Hand" : `${classLabelOf(e.cls)} pose`);
    if (library.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
      P.status.textContent = `There is already a pose called '${name}'.`;
      return;
    }
    capturing = true;
    P.save.disabled = true; syncHandPoseUi();
    try {
      let focus: { center: THREE.Vector3; radius: number } | null = null;
      if (kind === "hand" && side) {
        const i = e.actor.boneNames.findIndex((n) => n.toLowerCase() === `bip_hand_${side.toLowerCase()}`);
        const worlds = e.actor.boneWorlds;
        const model = e.actor.modelMatrix;
        if (i >= 0 && worlds && model) focus = { center: new THREE.Vector3().setFromMatrixPosition(worlds[i]).applyMatrix4(model), radius: 11 };
      }
      const thumb = await v.thumbnail(e.actor, focus, 144, kind === "hand" ? 144 : 180);
      const seq = e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.name ?? null;
      const file = kind === "hand" && side ? toHandFile(e.cls, e.actor.boneNames, pose, side, thumb) : toPoseFile(e.cls, e.actor.boneNames, pose, { sequence: seq, frame: 0 }, thumb, e.held && itemUsableBy(e.held, gameClassOf(e.cls)) ? e.held.id : null);
      await savePoseFile(name, JSON.stringify(file));
      P.status.textContent = `Saved '${name}' (${Math.max(1, Math.round(JSON.stringify(file).length / 1024))} KB).`;
      P.name.value = "";
      await refreshLibrary();
    } catch (err) {
      P.status.textContent = `Could not save the pose: ${String(err)}`;
    } finally {
      capturing = false;
      P.save.disabled = false; syncHandPoseUi();
    }
  }

  async function applySavedPose(name: string, file: PoseFile) {
    const v = viewer;
    const e = selected;
    if (!v || !e) return;
    try {
      let weaponNote = "";
      const names = e.actor.boneNames;
      const base = e.actor.pose ?? e.actor.snapshotPose();
      if (!base) {
        P.status.textContent = "This character has no animation to start from: pick a sequence first.";
        return;
      }
      if (file.kind === "hand") {
        const side = handSideOfSelection();
        if (!side || !e.actor.isPosing) {
          P.status.textContent = "Select a hand first (any control of an arm, or a finger): the hand pose goes onto that hand.";
          return;
        }
        const { pose, changed } = applyHandFile(file, names, base, side);
        if (changed === 0) {
          P.status.textContent = "This character has no finger bones that fit that hand pose.";
          return;
        }
        v.usePose(e.actor, pose);
      } else {
        const { pose, matched } = poseForSkeleton(file, names, base);
        if (matched < names.length / 2) {
          P.status.textContent = `'${name}' was made for a different skeleton (only ${matched} of ${names.length} bones match).`;
          return;
        }
        v.usePose(e.actor, pose);
        // a pose saved with its weapon brings it back, or puts the hands empty when it was saved without one
        if (file.weapon !== undefined) {
          const db = await loadItemDb();
          const wanted = file.weapon === null ? null : [...db.weapons, ...db.taunts, ...db.items].find((it) => it.id === file.weapon) ?? null;
          if (file.weapon === null || (wanted && itemUsableBy(wanted, gameClassOf(e.cls)))) {
            e.held = wanted;
            weapons.load(wanted);
            await applyLoadout(e, e.applied);
            weaponNote = wanted ? ` with ${wanted.displayName}` : " without a weapon";
          }
        }
      }
      poseChangedElsewhere();
      P.status.textContent = `Applied '${name}'${weaponNote}.`;
    } catch (err) {
      P.status.textContent = `Could not apply the pose: ${String(err)}`;
    }
  }
  P.save.onclick = () => void capturePose("pose");
  P.saveHand.onclick = () => void capturePose("hand");
  for (const b of P.filter.querySelectorAll<HTMLButtonElement>("button")) {
    b.onclick = () => {
      libraryFilter = (b.dataset.f ?? "") as "" | "pose" | "hand";
      P.filter.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      renderLibrary();
    };
  }
  P.folder.onclick = () => {
    openPosesFolder().then(
      (path) => (P.status.textContent = `Poses are files in ${path}: copy them in or out to share them.`),
      (err) => (P.status.textContent = `Could not open the folder: ${String(err)}`),
    );
  };

  void refreshLibrary();

  // --- screenshots ---------------------------------------------------------------------------------------------

  async function takeScreenshot() {
    const v = viewer;
    if (!v) return;
    const status = els.capture.status;
    els.capture.shot.disabled = true;
    status.textContent = "Rendering…";
    try {
      const { blob, width, height } = await v.capture(settings().screenshotScale, settings().screenshotTransparent);
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, "0");
      const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
      const path = await save({ defaultPath: `loadout-${stamp}.png`, filters: [{ name: "PNG image", extensions: ["png"] }] });
      if (!path) {
        status.textContent = "";
        return;
      }
      await writeBinaryFile(path, new Uint8Array(await blob.arrayBuffer()));
      status.textContent = `Saved ${width}×${height}: ${path}`;
    } catch (err) {
      status.textContent = `Screenshot failed: ${String(err)}`;
    } finally {
      els.capture.shot.disabled = false;
    }
  }
  els.capture.shot.onclick = () => void takeScreenshot();

  /** A Photoshop file of the view (or of the active camera's picture), with the effects of the post-processing stack on layers of their own. */
  async function exportLayeredPsd() {
    const v = viewer;
    if (!v) return;
    const status = els.capture.status;
    els.capture.psd.disabled = els.capture.shot.disabled = true;
    status.textContent = "Rendering the layers…";
    try {
      const shot = await v.capture(settings().screenshotScale, settings().screenshotTransparent, { layers: true });
      if (!shot.layers?.length || !shot.merged) throw new Error("nothing was rendered");
      status.textContent = "Writing the PSD…";
      const bytes = new Uint8Array(buildPsd(shot.width, shot.height, shot.merged, shot.layers));
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, "0");
      const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
      const path = await save({ defaultPath: `loadout-${stamp}.psd`, filters: [{ name: "Photoshop document", extensions: ["psd"] }] });
      if (!path) { status.textContent = ""; return; }
      await writeBinaryFile(path, bytes);
      status.textContent = `Saved ${shot.width}×${shot.height}, ${shot.layers.length} layers: ${path}`;
    } catch (err) {
      status.textContent = `Layered export failed: ${String(err)}`;
    } finally {
      els.capture.psd.disabled = els.capture.shot.disabled = false;
    }
  }
  els.capture.psd.onclick = () => void exportLayeredPsd();

  // --- videos ---------------------------------------------------------------------------------------------------

  /** Renders a video of the view (or a turntable) and writes it where the user says. The file is asked for first, so no time is lost on a render that has nowhere to go. */
  async function recordVideoToFile(options: VideoOptions, signal: AbortSignal, report: (text: string) => void) {
    const v = viewer;
    if (!v) throw new Error("There is no view to record");
    const d = new Date();
    const p2 = (n: number) => String(n).padStart(2, "0");
    const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
    const base = `${options.source === "turntable" ? "turntable" : options.source === "play" ? "play" : "loadout"}-${stamp}`;
    // a PNG sequence goes into a folder, as <base>_0001.png, <base>_0002.png, …
    const sequence = options.format === "png";
    const picked = sequence
      ? await open({ directory: true, title: "Folder for the PNG frames" })
      : await save({ defaultPath: `${base}.${options.format}`, filters: [{ name: options.format.toUpperCase(), extensions: [options.format] }] });
    const path = typeof picked === "string" ? picked : null;
    if (!path) { report(""); return; }
    const sep = path.includes("\\") ? "\\" : "/";
    const framePath = (i: number) => `${path.replace(/[\\/]+$/, "")}${sep}${base}_${String(i + 1).padStart(4, "0")}.png`;
    const buttons = [els.capture.shot, els.capture.psd];
    buttons.forEach((b) => (b.disabled = true));
    const playing = options.source === "play";
    try {
      // play mode: armed until play mode starts (the video starts with play, nothing before it)
      if (playing && !play?.active) {
        report("Ready: recording starts when you enter play mode (the gamepad button).");
        while (!play?.active) {
          if (signal.aborted) throw new Error("Cancelled");
          await new Promise((r) => requestAnimationFrame(r));
        }
      }
      const started = performance.now();
      const result = await recordVideo(v, options, (p) => {
        const seconds = (performance.now() - started) / 1000;
        report(p.phase !== "rendering" ? (options.format === "gif" ? "Optimizing the GIF…" : "Finishing the file…")
          : playing ? `● Recording ${(p.done / options.fps).toFixed(1)} of ${options.seconds} s (leave play mode to stop)` : `Rendering frame ${p.done} of ${p.total}… ${seconds.toFixed(0)} s`);
      }, signal, sequence ? (i, png) => writeBinaryFile(framePath(i), png) : undefined, playing ? () => !play?.active : undefined, report);
      if (sequence) {
        report(`Saved ${result.frames} frames, ${result.width}×${result.height}: ${framePath(0)} …`);
        return;
      }
      await writeBinaryFile(path, result.bytes);
      const mb = result.bytes.length / 1048576;
      report(`Saved ${result.width}×${result.height}, ${result.frames} frames, ${mb >= 1 ? mb.toFixed(2) + " MB" : Math.round(result.bytes.length / 1024) + " KB"}${result.note ? ` (to fit 2 MB: ${result.note})` : ""}: ${path}`);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  }
  els.capture.video.onclick = () => toggleVideoPanel(els.capture.video, {
    baseSize: () => viewer?.captureBaseSize() ?? { w: 1280, h: 720 },
    record: recordVideoToFile,
  });

  // --- the paint chart: the inspected cosmetic in every paint, drawn live from the view's camera into an editor window ----------------

  /**
   * Opens the paint chart editor for the selected character's paintable cosmetic (the active one, else the first; an Inspect scene's
   * item). Every picture is the item as the view's camera sees it, so
   * orbiting, panning or zooming the view moves them all at once; the editor lays them out and saves the PNG.
   */
  /**
   * The pictures of a paint chart of an item a character wears: unpainted first (when asked), then every paint; a team paint once per
   * team in that team's skin (or only in the character's team).
   */
  async function paintCells(e: Entity, worn: Equipped, unpainted: boolean | "both", teams: "both" | "own"): Promise<ChartCell[]> {
    const db = await loadItemDb();
    const skinOf = (team: number) => itemSkinFor(worn.item, team, worn.style) ?? team;
    // both skins' materials, so a BLU picture is drawn in the BLU skin
    for (const path of [itemModelFor(worn.item, gameClassOf(e.cls), worn.style), ...(worn.item.extraModels ?? [])]) {
      const data = path ? models.get(path) : undefined;
      if (data) for (const t of [0, 1]) await ensureMaterials(data, skinOf(t));
    }
    // the character and the rest of what it wears are drawn in the cell's team too: both skins' materials are there
    const classData = models.get(modelPath(e));
    if (classData) for (const t of [0, 1]) await ensureMaterials(classData, t);
    for (const w of e.applied) {
      for (const path of [itemModelFor(w.item, gameClassOf(e.cls), w.style), ...(w.item.extraModels ?? [])]) {
        const data = path ? models.get(path) : undefined;
        if (data) for (const t of [0, 1]) await ensureMaterials(data, t);
      }
    }
    const own = skinOf(e.team);
    const out: ChartCell[] = [];
    if (unpainted === "both") out.push({ label: "Unpainted (RED)", paint: null, skin: skinOf(0), team: 0 }, { label: "Unpainted (BLU)", paint: null, skin: skinOf(1), team: 1 });
    else if (unpainted) out.push({ label: "Unpainted", paint: null, skin: own, team: e.team });
    for (const p of db.paints as PaintInfo[]) {
      if (p.rgb2 !== null && p.rgb2 !== p.rgb) {
        if (teams === "both") out.push({ label: `${p.displayName} (RED)`, paint: unpackRgb(p.rgb), skin: skinOf(0), team: 0 }, { label: `${p.displayName} (BLU)`, paint: unpackRgb(p.rgb2), skin: skinOf(1), team: 1 });
        else out.push({ label: p.displayName, paint: unpackRgb(e.team === 1 ? p.rgb2 : p.rgb), skin: own, team: e.team });
      } else out.push({ label: p.displayName, paint: unpackRgb(p.rgb), skin: own, team: e.team });
    }
    return out;
  }

  function makePaintChart() {
    const v = viewer, e = selected;
    const status = els.capture.status;
    const paintable = e?.items.loadout.filter((x) => x.item.paintable) ?? [];
    const worn = paintable.find((x) => x.item.id === e?.items.activeId) ?? paintable[0];
    if (!v || !e || !worn) {
      status.textContent = "Paint chart: the selected character wears nothing paintable. Put on a paintable cosmetic (or Inspect one) first.";
      return;
    }
    // the head can be shown with the item while the chart is open (an inspected hat often shows no character at all); the scene's
    // own parts come back when it closes
    const regions = [...e.actor.visibleRegions];
    const headIds = e.actor.bodyGroups.filter((g) => g.category === "head").map((g) => g.id);
    const headHidden = !regions.includes("*") && headIds.some((id) => !regions.includes(id));
    let headAdded = false;
    const showHead = (on: boolean) => {
      if (on === headAdded) return;
      headAdded = on;
      e.actor.setVisibleRegions(on ? [...new Set([...regions, ...headIds])] : regions);
    };
    openPaintChart({
      title: `${worn.item.displayName}: paint chart`,
      team: e.team === 1 ? "BLU" : "RED",
      cells: ({ unpainted, teams }) => paintCells(e, worn, unpainted, teams),
      render: (cells, o, w, h) => v.renderPaintChart(e.actor, cells, o, w, h, worn.item.id),
      viewStamp: () => v.cameraStamp(),
      showHead: headHidden ? showHead : undefined,
      save: async (blob) => {
        const path = await save({ defaultPath: `${worn.item.displayName.replace(/[^\w\- ]+/g, "")} paints.png`, filters: [{ name: "PNG image", extensions: ["png"] }] });
        if (!path) return;
        await writeBinaryFile(path, new Uint8Array(await blob.arrayBuffer()));
        status.textContent = `Saved paint chart: ${path}`;
      },
      closed: () => { showHead(false); v.releasePaintChart(); },
    });
  }

  // --- random loadouts: cosmetics (and poses) rolled by the rules of the Random loadout window, for one character or a row of them ------

  /** The characters the last roll added beside the selected one (by id); a roll with fewer characters takes them out again. */
  let rolledExtras: number[] = [];
  /** A random pose is stopped on a frame where the character is this much taller than wide on screen (or as near to it as it gets). */
  const COMFORT_SHAPE: [number, number] = [1.4, 2.8];
  /** A pose's pelvis-to-head line is at most this far from upright (cos 37°): sitting and a bow are poses, falling over is not. */
  const UPRIGHT_MIN = 0.8;
  /** A frame whose limbs and spine are on average less than this many degrees from the reference pose is that pose (or a blend into it). */
  const BIND_MIN_DEGREES = 14;
  /** A held weapon whose bone is farther than this from both hands (model units) is not held in that frame: the animation let go of it. */
  const WEAPON_LET_GO = 12;

  const pickOne = <T,>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

  /**
   * Stops the character's animation on a frame where it keeps a comfortable shape on screen (a random one of those, for variety), and
   * stands upright. False when no frame tried stands (it then stops on the best shaped of them).
   */
  function settlePose(e: Entity): { stands: boolean; dropped: boolean } {
    const v = viewer, pb = e.actor.playback, clip = pb.clip;
    if (!v || !clip || clip.frames <= 1) return { stands: true, dropped: false };
    const span = (clip.frames - 1) / clip.fps;
    // a taunt is only itself outside the blends over the weapon's stand pose at its start and end: a frame in them is not a pose
    const window = e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.window;
    const [from, to] = window && blendingTaunts() ? [span * window[0], span * window[1]] : [0, span];
    const tries = 14;
    const scored: { t: number; off: number; dropped: boolean }[] = [];
    for (let i = 0; i < tries; i++) {
      const t = from + ((to - from) * (i + Math.random())) / tries;
      pb.time = t;
      e.actor.poseBones();
      // a frame that tips the character over is not a pose, nor one still (mostly) in the skeleton's raw reference pose (some taunts
      // start in it and blend out of it, and the reference pose is turned to lie along the floor)
      const up = e.actor.uprightness(), fromBind = e.actor.distanceFromBind();
      const lying = (up !== null && up < UPRIGHT_MIN) || (fromBind !== null && fromBind < BIND_MIN_DEGREES);
      // a weapon held, but not in the hands in this frame (dropped by the feet): a frame where it is in them is better
      const reach = e.held ? e.actor.weaponReach() : null;
      const dropped = reach !== null && reach > WEAPON_LET_GO;
      const shape = v.screenShape(e.actor);
      if (shape === null) continue;
      const [lo, hi] = COMFORT_SHAPE;
      scored.push({ t, dropped, off: (lying ? 100 : 0) + (dropped ? 10 : 0) + (shape < lo ? Math.log(lo / shape) : shape > hi ? Math.log(shape / hi) : 0) });
    }
    if (!scored.length) return { stands: true, dropped: false };
    const best = Math.min(...scored.map((s) => s.off));
    const pick = pickOne(scored.filter((s) => s.off <= best + 1e-6))!;
    pb.time = pick.t;
    pb.playing = false;
    e.actor.poseBones();
    return { stands: best < 100, dropped: pick.dropped };
  }

  /**
   * A random face on the flex sliders (see rollFace). Replaces what the sliders held.
   */
  async function rollFlexes(e: Entity) {
    const shapes = Object.values((await mouthShapesOf(e))?.normal ?? {});
    setRolledFlexes(e, rollFace(controllersOf(e), shapes));
  }

  /** What a random roll does to the face once the pose is settled: a face of the animation's own (a taunt's scene) stays, the rest gets a random one. */
  async function randomFace(e: Entity) {
    await e.facePending;
    if (!e.face) await rollFlexes(e);
    else if (e.rolledFlex) clearRolledFlexes(e); // the face of the scene is not over the last roll's
  }

  /** The face the character shows now as flex values (the scene's at the paused moment, else the sliders'), for a shot to keep. */
  function currentFace(e: Entity): Record<string, number> | undefined {
    const values = e.face ? new Map(e.face.face(e.face.setup.clock(e.actor.playback))) : e.flex;
    const out = Object.fromEntries([...values].filter(([, v]) => Math.abs(v) > 0.001));
    return Object.keys(out).length ? out : undefined;
  }

  /** What a random roll picks its poses from, for the class of `e` (the class model's animations once it is loaded). */
  async function poseSource(e: Entity, props: boolean): Promise<PoseSource> {
    const db = await loadItemDb();
    return { game: gameClassOf(e.cls), taunts: db.taunts, weapons: db.weapons, sequences: e.anim.info?.sequences ?? [], poseParams: e.anim.info?.poseParams ?? [], props };
  }

  function setRolledFlexes(e: Entity, values: Map<string, number>) {
    e.flex = values;
    e.poseFlex = undefined;
    e.heldFlex = undefined;
    e.rolledFlex = values.size > 0;
    if (e === selected) flex.restore(values, models.get(modelPath(e)) ?? null);
    e.actor.setFlexControllers(flexBase(e));
    e.face?.invalidate();
  }
  const clearRolledFlexes = (e: Entity) => setRolledFlexes(e, new Map());

  /** Rolls the scene: the selected character and the ones beside it, each with its own loadout (and pose). Resolves to a report. */
  async function rollScene(s: RollSettings): Promise<string> {
    const v = viewer, base = selected;
    if (!v || !base || isBuildingCls(base.cls)) return "Select a character first.";
    if (play?.active) stopPlay();
    const db = await loadItemDb();
    const conflicts = (a: ItemInfo, b: ItemInfo) => a.equipRegions.some((ra) => b.equipRegions.some((rb) => ra === rb || db.equipConflicts[ra]?.includes(rb) || db.equipConflicts[rb]?.includes(ra)));
    const named = s.rules.filter((r) => r.mode === "include" && r.kind === "item").map((r) => db.items.find((i) => String(i.id) === r.value)).filter((i): i is ItemInfo => !!i);
    const wears = (item: ItemInfo, game: string) => itemUsableBy(item, game) && itemModelFor(item, game) !== null;
    const fitsClass = (game: string) => named.every((item) => wears(item, game));
    const label = (mdl: string) => CLASSES.find((c) => c[1] === mdl)?.[0] ?? mdl;
    const classes = CLASSES.filter((c) => fitsClass(c[2]));
    if (s.classes === "same" && !fitsClass(gameClassOf(base.cls))) return `${named.find((i) => !wears(i, gameClassOf(base.cls)))?.displayName} is not for the ${label(base.cls)}. Switch class, or roll a random class each.`;
    if (!classes.length) return "No class can wear every item the rules name.";
    saveUi(base);
    // the cast: the selected character, the ones the last roll added (still in the scene), and new ones up to the number asked for
    const extras = rolledExtras.map((id) => entities.find((e) => e.id === id)).filter((e): e is Entity => !!e && e !== base);
    while (extras.length > s.copies - 1) removeEntity(extras.pop()!);
    while (extras.length < s.copies - 1) {
      const e = newEntity(v.addActor(), base.cls, base.team);
      e.hwm = base.hwm;
      e.body = base.body;
      e.tint = base.tint;
      e.tag = base.tag;
      e.group = base.group;
      e.actor.setScale(base.actor.scale);
      e.held = base.held;
      entities.push(e);
      extras.push(e);
    }
    rolledExtras = extras.map((e) => e.id);
    v.select(base.actor); // adding a character selects it in the view; the selected one stays selected
    renderEntities();
    const cast = [base, ...extras];
    const used = new Set<string>();
    let worn = "";
    for (const e of cast) {
      // a new character has no model yet: it gets its class below whatever the roll says
      const fresh = !e.actor.hasModel;
      const mdl = s.classes === "same" ? base.cls : pickOne(classes)![1];
      const game = gameClassOf(mdl);
      const pool = db.items.filter((i) => i.slot !== "taunt" && wears(i, game) && !(settings().hideRobotItems && isRobotOnlyItem(i)));
      const rolled = rollLoadout(pool, db.paints, conflicts, s.rules, s);
      if ("failed" in rolled) {
        const r = rolled.failed;
        const what = r.kind === "medal" ? "a medal" : r.kind === "item" ? db.items.find((i) => String(i.id) === r.value)?.displayName ?? "that item" : regionLabel(r.value).toLowerCase();
        return `Nothing the ${label(mdl)} can wear meets “must include ${what}” with the other rules.`;
      }
      const loadout: Equipped[] = rolled.items.map((x) => ({ item: x.item, paint: x.paint, style: x.style }));
      // the pose: a taunt is held (it plays its own animation); an animation drops a held taunt
      const free = !e.actor.isPosing && !e.actor.holdsPose;
      const kind = !free ? "keep" : s.pose === "mix" ? (Math.random() < 0.5 ? "taunt" : "anim") : s.pose;
      let taunt: ItemInfo | null = null;
      if (kind === "taunt") {
        const chosen = choosePose("taunt", { game, taunts: db.taunts, weapons: [], sequences: [], poseParams: [], props: true }, used);
        if (chosen?.kind === "taunt") { taunt = chosen.taunt; used.add(chosen.id); e.held = taunt; }
      } else if (kind === "anim" && e.held?.slot === "taunt") e.held = null;
      e.items = { loadout, activeId: loadout.at(-1)?.item.id ?? null };
      e.applied = loadout;
      if (e === selected) {
        // the panels re-apply their own lists when the class changes: they get the new ones first
        itemsUi.load(e.items);
        weapons.load(e.held);
      }
      if (fresh || e.cls !== mdl) await show(e, mdl); // loads the class (the loadout goes on with it)
      else await applyLoadout(e, loadout);
      if (kind === "taunt" && taunt) playWeaponAnimation(e, taunt);
      else if (kind === "anim" && e.anim.info) {
        // a weapon animation (standing or running with one), with a weapon of that animation in the hands and its pose parameters rolled
        const chosen = choosePose("anim", { ...(await poseSource(e, true)), game }, used);
        if (chosen?.kind === "anim") {
          used.add(chosen.id);
          e.held = chosen.weapon;
          if (e === selected) weapons.load(e.held);
          await applyLoadout(e, loadout);
          anim.applyHeld(e.actor, e.anim, [chosen.seq.name], chosen.params);
        }
      }
      if (kind !== "keep") {
        await e.anim.pending;
        settlePose(e);
        if (s.flex) await randomFace(e);
      }
      if (e === base) worn = loadout.map((x) => x.item.displayName).join(", ") || "nothing";
    }
    if (selected) restoreUi(selected);
    renderEntities();
    v.focusAll();
    return cast.length > 1 ? `Rolled ${cast.length} characters. The selected one wears: ${worn}.` : `Wearing: ${worn}.`;
  }

  els.capture.randomLoadout.onclick = () =>
    openRandomLoadout({
      className: () => CLASSES.find((c) => c[1] === selected?.cls)?.[0] ?? "",
      catalog: async () => {
        const db = await loadItemDb();
        const pool = db.items.filter((i) => i.slot !== "taunt");
        const regions = [...new Set(pool.flatMap((i) => i.equipRegions))].sort();
        return { regions, items: [...pool].sort((a, b) => a.displayName.localeCompare(b.displayName)) };
      },
      roll: rollScene,
    });

  // --- scene faces: the scene that goes with an animation (a taunt's) drives the face (its expressions, and the mouth of what it says) ---

  const SCENE_FACES_KEY = "tf2workbench.sceneFaces";
  let sceneFaces = (() => { try { return localStorage.getItem(SCENE_FACES_KEY) !== "0"; } catch { return true; } })();
  const sceneCache = new Map<string, Promise<SceneData | null>>();
  const loadSceneCached = (path: string) => {
    const key = path.toLowerCase();
    let p = sceneCache.get(key);
    if (!p) sceneCache.set(key, (p = loadScene(key).catch(() => null)));
    return p;
  };
  /** Which taunt scene plays a sequence, by class and sequence name (null: none does). */
  const playingCache = new Map<string, Promise<string | null>>();
  const lipCache = new Map<string, Promise<LipSync | null>>();
  const lipOf = (wave: string) => {
    let p = lipCache.get(wave);
    if (!p) lipCache.set(wave, (p = lipSync(wave).catch(() => null)));
    return p;
  };
  const phonemeCache = new Map<string, Promise<Partial<Record<"plain" | "hwm", PhonemeClasses>> | null>>();
  /** The character's own controller values (the sliders). */
  const flexBase = (e: Entity) => flexGlobalsFor(models.get(modelPath(e)) ?? null, e === selected ? flex.state() : e.flex);
  const controllersOf = (e: Entity) => new Set((models.get(modelPath(e))?.flexControllers ?? []).map((c) => c.name.toLowerCase()));
  /** The mouth shapes for a character: of the class's two sets, the one that drives the controllers its model has. */
  async function mouthShapesOf(e: Entity): Promise<PhonemeClasses | null> {
    const game = gameClassOf(e.cls);
    let p = phonemeCache.get(game);
    if (!p) phonemeCache.set(game, (p = phonemeClasses(game).catch(() => null)));
    const have = controllersOf(e);
    const fit = (set: PhonemeClasses) => new Set(Object.values(set.normal ?? {}).flat().map(([c]) => c.toLowerCase()).filter((c) => have.has(c))).size;
    return Object.values((await p) ?? {}).sort((a, b) => fit(b) - fit(a)).find((set) => fit(set) > 0) ?? null;
  }
  /**
   * The line a sound plays for a character: the one picked for it, else the first of the sound's pool. The game picks one at random each
   * time; a scene here stays the same every time it plays.
   */
  const waveFor = (e: Entity, sound: { name: string; waves: string[] }) => sound.waves[Math.min(e.voicePicks?.get(sound.name.toLowerCase()) ?? 0, sound.waves.length - 1)];

  /** Paused, the sliders show the face the scene gives (so it can be edited and reset); null puts the character's own values back. */
  function showFace(e: Entity, values: FlexGlobals | null) {
    const data = models.get(modelPath(e)) ?? null;
    if (!values) {
      if (e === selected && e.heldFlex) flex.restore(e.heldFlex, data);
      e.heldFlex = undefined;
      return;
    }
    if (e !== selected) return;
    e.heldFlex ??= flex.state();
    flex.restore(values, data);
  }

  function clearFace(e: Entity) {
    e.faceToken = (e.faceToken ?? 0) + 1;
    if (!e.face) return;
    showFace(e, null); // a face shown on the sliders while paused gives them back
    e.face.dispose();
    e.face = null;
    e.actor.faceDriver = null;
    e.actor.setFlexControllers(flexBase(e));
    if (e === selected) renderFaceUi();
  }

  /**
   * Looks up the scene of what the character plays and puts it on the face, in step with the animation: its expressions and flex
   * animations, and the lines its speak events say (heard, for the selected character, with their mouth shapes from the game's phoneme
   * data). The scene is the held taunt item's own (items_game names it), else the class's scene of the sequence's name
   * (`scenes/player/heavy/low/taunt05.vcd`, how the stock weapon taunts' scenes are filed), else the scene of whichever taunt item plays
   * this sequence (a taunt's animation picked from the list); in each case only one that plays this very sequence.
   */
  function refreshFace(e: Entity): Promise<void> {
    return (e.facePending = refreshFaceNow(e));
  }
  async function refreshFaceNow(e: Entity) {
    if (e.faceVoiceLine) return;
    const token = (e.faceToken = (e.faceToken ?? 0) + 1);
    const game = gameClassOf(e.cls);
    const seqName = e.playTauntSeq ?? e.anim.seqName;
    if (!sceneFaces || isBuildingCls(e.cls) || !seqName || (!e.playTauntSeq && e.anim.seq < 0)) { clearFace(e); return; }
    const plays = (s: SceneData | null) => !!s?.events.some((ev) => ev.kind === "sequence" && ev.params.toLowerCase() === seqName.toLowerCase());
    const own = e.playTauntPart?.scene ?? (e.held?.slot === "taunt" ? e.held.tauntScenePaths?.[game] : undefined);
    let scene = own ? await loadSceneCached(own) : null;
    if (!plays(scene)) scene = await loadSceneCached(`scenes/player/${game}/low/${seqName}.vcd`);
    if (!plays(scene)) {
      const db = await loadItemDb();
      const paths = [...new Set(db.taunts.map((t) => t.tauntScenePaths?.[game]).filter((p): p is string => !!p))];
      // (asked once per class and sequence: the answer reads every taunt scene of the class, and most sequences are not a taunt's)
      const key = `${game}|${seqName.toLowerCase()}`;
      let lookup = playingCache.get(key);
      if (!lookup) playingCache.set(key, (lookup = paths.length ? scenePlaying(paths, seqName).catch(() => null) : Promise.resolve(null)));
      const path = await lookup;
      scene = path ? await loadSceneCached(path) : null;
    }
    if (token !== e.faceToken) return;
    if (!scene || !plays(scene) || !scene.events.some((ev) => ["expression", "flexanimation", "speak"].includes(ev.kind))) { clearFace(e); return; }
    const sc = scene;
    // the scene's time where the sequence starts in it (the face lines up with the body)
    const at = sc.events.find((ev) => ev.kind === "sequence" && ev.params.toLowerCase() === seqName.toLowerCase())?.start ?? 0;
    const speaks = sc.events.filter((ev) => ev.kind === "speak").map((ev) => ({ start: ev.start, sound: sc.sounds[ev.params.toLowerCase()] })).filter((s) => s.sound?.waves.length);
    const [classes, lines] = await Promise.all([
      mouthShapesOf(e),
      Promise.all(speaks.map(async (s) => {
        const wave = waveFor(e, s.sound);
        const [buffer, lip] = await Promise.all([loadVoice(wave), lipOf(wave)]);
        return { start: s.start, wave, buffer, lip, channel: s.sound.channel || undefined } satisfies FaceLine;
      })),
    ]);
    if (token !== e.faceToken) return;
    e.face?.dispose();
    const driver = new FaceDriver({
      owner: `face${e.id}`,
      scene: sc,
      lines,
      classes,
      controllers: controllersOf(e),
      base: () => flexBase(e),
      // (a part cut out of a longer animation: its clip starts that far into the sequence, see tauntSegments.ts)
      clock: (pb) => (pb.clip ? pb.frame() / pb.clip.fps : 0) + at + (e.playTauntSeq ? e.playTauntPart?.offset ?? 0 : 0),
      audible: (pb) => (pb.playing || !!e.playTauntSeq) && !!pb.clip && e === selected && !e.hidden,
      running: (pb) => pb.playing || !!e.playTauntSeq,
      show: (values) => showFace(e, values),
      // (Play mode's taunt says its lines as the game's scene does: once each, not again when it loops)
      fire: !!e.playTauntSeq,
    });
    e.face = driver;
    e.faceSounds = speaks.map((s) => s.sound);
    e.actor.faceDriver = (pb) => driver.run(pb);
    if (e === selected) renderFaceUi();
  }

  /**
   * The taunt item's own sounds as the game plays them when the taunt begins (CTFPlayer::Taunt): its "taunt success sound", emitted once that
   * many seconds in (a wave with a cue point loops on from it, as the engine loops it: the Bumper Car's engine), and its "taunt success sound
   * loop", until the outro or the end (StopTauntSoundLoop). The sounds of the taunt played before go.
   */
  function playTauntItemSounds(e: Entity, taunt: ItemInfo | null) {
    stopTauntItemSounds(e, true);
    if (!taunt?.tauntSounds?.length) return;
    const list = (e.playTauntSounds = taunt.tauntSounds.map((s) => ({ name: s.name, looping: !!s.looping, channel: "", timer: 0, handle: null as { stop(): void } | null, stopped: false })));
    void soundsNamed(list.map((x) => x.name)).then((entries) => { for (const x of list) x.channel = entries[x.name.toLowerCase()]?.channel ?? ""; });
    for (const [i, x] of list.entries()) {
      x.timer = window.setTimeout(() => {
        if (x.stopped) return;
        void startSoundEntry(x.name, 1, "cue").then((h) => { if (x.stopped) h?.stop(); else x.handle = h; });
      }, Math.max(0, taunt.tauntSounds[i].offset) * 1000);
    }
  }

  /** Stops the taunt item's sounds: its sound loops (the taunt ended: StopTauntSoundLoop), or `all` of them (Play mode ends, another taunt starts). */
  function stopTauntItemSounds(e: Entity, all: boolean) {
    for (const x of e.playTauntSounds ?? []) {
      if (!all && !x.looping) continue;
      x.stopped = true;
      clearTimeout(x.timer);
      x.handle?.stop();
    }
    if (all) e.playTauntSounds = [];
  }

  /**
   * The taunt's outro begins (CTFPlayer::PlayTauntOutroScene): its sound loop stops, and a sound its sequence plays on the channel of the success
   * sound takes that channel over when it plays (the engine plays one sound per entity channel, CHAN_STATIC and CHAN_AUTO aside): the Bumper
   * Car's quit cuts its engine.
   */
  async function tauntOutroSounds(e: Entity, sequence: string) {
    stopTauntItemSounds(e, false);
    const seq = e.anim.info?.sequences.find((s) => s.name.toLowerCase() === sequence.toLowerCase());
    if (!seq || !e.anim.modelPath) return;
    const own = await sequenceEvents(e.anim.modelPath, seq.index).catch(() => null);
    const plays = (own?.events ?? []).filter((ev) => ev.name === "AE_CL_PLAYSOUND" && !!ev.options);
    // (the sound scripts' channels: the sequence's own list of its sounds has their waves only)
    const entries = await soundsNamed(plays.map((ev) => ev.options));
    for (const ev of plays) {
      const channel = entries[ev.options.toLowerCase()]?.channel ?? "";
      if (!channel || channel === "CHAN_STATIC" || channel === "CHAN_AUTO") continue;
      for (const x of e.playTauntSounds ?? []) {
        if (x.looping || x.stopped || x.channel !== channel) continue;
        window.setTimeout(() => { x.stopped = true; clearTimeout(x.timer); x.handle?.stop(); }, ev.time * 1000);
      }
    }
  }

  function clearTauntFx(e: Entity) {
    e.tauntFxToken = (e.tauntFxToken ?? 0) + 1;
    e.tauntFx?.dispose();
    e.tauntFx = null;
    e.actor.fxDriver = null;
  }

  const eventCache = new Map<string, Promise<{ events: AnimEvent[]; sounds: Record<string, SoundEntry> } | null>>();
  const soundCache = new Map<string, Promise<SoundEntry | null>>();
  /** Sound script entries by name (looked up once each), keyed by the lower case name. */
  async function soundsNamed(names: string[]): Promise<Record<string, SoundEntry>> {
    const missing = names.filter((n) => !soundCache.has(n.toLowerCase()));
    if (missing.length) {
      const asked = soundEntries(missing).catch(() => ({} as Record<string, SoundEntry>));
      for (const n of missing) soundCache.set(n.toLowerCase(), asked.then((all) => all[n.toLowerCase()] ?? null));
    }
    const out: Record<string, SoundEntry> = {};
    for (const n of names) { const entry = await soundCache.get(n.toLowerCase()); if (entry) out[n.toLowerCase()] = entry; }
    return out;
  }

  /**
   * Looks up what the animation now playing sounds like and shows besides moving, and keeps it in step with it (see tauntFx.ts): the
   * sequence's sound and particle events, and, when it is the held taunt's, the taunt's sounds and attack and the worn items' taunt sounds.
   * Sounds are heard for the selected character, as its lines are.
   */
  async function refreshTauntFx(e: Entity) {
    clearTauntFx(e);
    const token = e.tauntFxToken!;
    // (in Play mode, the taunt it plays)
    const playSeq = e.playTauntSeq ? e.anim.info?.sequences.find((s) => s.name.toLowerCase() === e.playTauntSeq!.toLowerCase()) : undefined;
    const path = e.anim.modelPath, seq = playSeq ? playSeq.index : e.anim.seq, seqName = (playSeq ? playSeq.name : e.anim.seqName).toLowerCase();
    // (the held taunt's sequence, as its scene names it: the Yeti Smash's yeti_taunt plays taunt_yeti)
    const heldName = e.held?.slot === "taunt" ? tauntSequence(e.held.tauntScenes[gameClassOf(e.cls)] ?? "", gameClassOf(e.cls), anim.sequenceNames(e.anim), itemModelFor(e.held, gameClassOf(e.cls)) ?? undefined)?.toLowerCase() : undefined;
    // (in Play mode, any part of the held taunt: its attack's and outro's scenes play other sequences)
    const heldTaunt = (!!heldName && heldName === seqName) || (!!playSeq && !!e.playTauntPart?.own && e.held?.slot === "taunt");
    // a taunt: the held taunt's sequence, or one picked from the list (the class models name theirs taunt...)
    e.actor.setTaunting(seq >= 0 && (heldTaunt || seqName.startsWith("taunt") || seqName.startsWith("layer_taunt")));
    if (!viewer || isBuildingCls(e.cls) || !path || seq < 0) return;
    const key = `${path}|${seq}`;
    let lookup = eventCache.get(key);
    if (!lookup) eventCache.set(key, (lookup = sequenceEvents(path, seq).catch(() => null)));
    const own = await lookup;
    if (token !== e.tauntFxToken) return;
    const held = e.held?.slot === "taunt" ? e.held : null;
    // (Play mode plays the taunt item's own sounds from when the taunt begins, not on its sequence's clock: see playTauntItemSounds; its
    // attack's sound goes with its main scene)
    const taunt = held && heldTaunt ? (playSeq ? { ...held, tauntSounds: [], ...(e.playTauntPart?.kind === "main" ? {} : { tauntAttack: undefined }) } : held) : null;
    const taunting = !!taunt || seqName.startsWith("taunt");
    const worn = e.applied.map((x) => x.item).filter((it) => it.slot !== "taunt" && (it.tauntSounds?.length ?? 0) > 0);
    const entries = { ...(own?.sounds ?? {}), ...(taunting ? await soundsNamed(tauntSoundNames(taunt, worn)) : {}) };
    if (token !== e.tauntFxToken) return;
    // a class taunt played with its weapon puts it away where the taunt does (the guitar smashed)
    const weaponTaunt = !taunt && !!e.held && tauntWeaponIds(gameClassOf(e.cls), seqName).includes(e.held.id);
    const plan = planTauntFx(own?.events ?? [], entries, taunt, worn, taunting, weaponTaunt);
    // (an imported taunt's own particles, as its maker set them on the compiler's Taunt side: from frames of its animation)
    if (taunt?.workshop) {
      const fps = e.anim.info?.sequences.find((q) => q.index === seq)?.fps || 30;
      for (const p of loadBehavior(taunt.name)?.particles ?? []) {
        if (p.system.trim()) plan.particles.push({ start: p.frame / fps, system: p.system.trim(), attachment: p.at.trim() || null, follow: p.follow, bone: true, timeScale: p.timeScale });
      }
    }
    if (!plan.sounds.length && !plan.particles.length && !plan.invisible.length && !plan.propHidden.length && !plan.weaponHidden.length) return;
    viewer.warmTauntParticles(plan.particles.map((p) => p.system));
    const buffers = await Promise.all(plan.sounds.map((s) => loadVoice(waveFor(e, s))));
    if (token !== e.tauntFxToken) return;
    const v = viewer;
    const driver = new TauntFxDriver(`tauntfx${e.id}`, plan, buffers,
      (pb) => (pb.playing || !!e.playTauntSeq) && !!pb.clip && e === selected && !e.hidden,
      (running) => v.setTauntParticles(e.actor, e.hidden ? [] : running),
      (body, prop, weapon) => e.actor.setTauntHidden(body, prop, weapon),
      // (Play mode's taunt fires its sequence's sounds as the game does: once each, not again when its scene loops back)
      !!playSeq,
      playSeq ? e.playTauntPart?.offset ?? 0 : 0);
    e.tauntFx = driver;
    e.actor.fxDriver = (pb) => driver.run(pb);
  }

  /** The face row under the animation controls: the scene face switch, the sound switch, the choice of line and the keep button. */
  function renderFaceUi() {
    const f = els.face;
    const e = selected;
    f.scene.checked = sceneFaces;
    f.mute.textContent = voiceMuted() ? "🔇 Sound off" : "🔊 Sound on";
    f.mute.setAttribute("aria-pressed", String(!voiceMuted()));
    syncMuteButton();
    f.keep.disabled = !e?.face;
    // a sound of several lines: which one this character says
    const pools = (e?.face ? e.faceSounds ?? [] : []).filter((s, i, all) => s.waves.length > 1 && all.findIndex((x) => x.name === s.name) === i);
    f.pick.hidden = !pools.length;
    f.pick.innerHTML = "";
    for (const s of pools) {
      const group = document.createElement("optgroup");
      group.label = s.name;
      s.waves.forEach((w, i) => {
        const o = new Option(w.split("/").pop()!.replace(/\.(mp3|wav)$/i, ""), `${s.name.toLowerCase()}|${i}`);
        o.selected = (e?.voicePicks?.get(s.name.toLowerCase()) ?? 0) === i;
        group.appendChild(o);
      });
      f.pick.appendChild(group);
    }
    f.info.textContent = e?.faceVoiceLine ? `Voice line: ${e.faceVoiceLine}` : e?.face ? "Face from the taunt's scene" : "";
  }

  els.face.scene.onchange = () => {
    sceneFaces = els.face.scene.checked;
    try { localStorage.setItem(SCENE_FACES_KEY, sceneFaces ? "1" : "0"); } catch { /* not kept */ }
    for (const e of entities) void refreshFace(e);
  };
  els.face.mute.onclick = () => { setVoiceMuted(!voiceMuted()); renderFaceUi(); };
  els.face.pick.onchange = () => {
    const e = selected;
    if (!e) return;
    const [name, index] = els.face.pick.value.split("|");
    (e.voicePicks ??= new Map()).set(name, Number(index));
    void refreshFace(e);
  };
  // the face of this moment goes onto the flex sliders, where it stays when the animation changes
  els.face.keep.onclick = () => {
    const e = selected;
    if (!e?.face) return;
    const values = new Map(e.face.face(e.face.setup.clock(e.actor.playback)));
    e.flex = values;
    e.poseFlex = undefined;
    e.heldFlex = undefined;
    e.face.release();
    flex.restore(values, models.get(modelPath(e)) ?? null);
  };


  // the voice line browser: a line on the selected character's face, on a timeline of its own
  let voiceEntity: Entity | null = null;
  let voiceClock = { time: 0, playing: false, since: 0 };
  const voiceTime = () => (voiceClock.playing ? voiceClock.time + (performance.now() - voiceClock.since) / 1000 : voiceClock.time);

  /** Counts the lines put on: a line still loading when another is picked is dropped. */
  let voicePick = 0;

  /** Counts the scenes Play mode puts on a face (a later one replaces one still playing). */
  let playScene = 0;
  /**
   * A response's scene on a character in Play mode, as the game's InstancedScriptedScene plays it: its lines spoken and its face moving
   * from the start, the face let go when it ends.
   */
  async function playSceneOn(e: Entity, path: string, duration: number) {
    if (selected !== e) return;
    const token = ++playScene;
    await playVoiceLine({ group: "", scene: path, sound: { name: "", waves: [] }, duration });
    if (token !== playScene || voiceEntity !== e) return;
    voiceClock = { time: 0, playing: true, since: performance.now() };
    e.face?.invalidate();
    window.setTimeout(() => { if (token === playScene && voiceEntity === e) void playVoiceLine(null); }, (duration + 0.3) * 1000);
  }
  /** The voice command menus, read once. */
  let voiceMenuList: Promise<{ concept: string; label: string; activity: string }[][]> | null = null;
  /** The voice command menu over the view (as the game's: its items numbered), or none. */
  async function showVoiceMenu(menu: number | null) {
    let el = document.getElementById("voiceMenu");
    if (menu === null) { if (el) el.hidden = true; return; }
    const menus = await (voiceMenuList ??= voiceMenus().catch(() => []));
    const items = menus[menu] ?? [];
    if (!el) {
      el = document.createElement("div");
      el.id = "voiceMenu";
      el.style.cssText = "position:fixed;left:24px;top:50%;transform:translateY(-50%);z-index:9999;padding:10px 14px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff;font:14px/1.6 'TF2 Build',sans-serif;pointer-events:none;min-width:180px";
      document.body.appendChild(el);
    }
    el.replaceChildren(...items.map((it, i) => { const row = document.createElement("div"); row.textContent = `${i + 1}. ${it.label}`; return row; }));
    const close = document.createElement("div");
    close.textContent = "0. Cancel";
    close.style.opacity = "0.7";
    el.append(close);
    // (at the left of the 3D view, halfway down, as the game's)
    const view = viewer?.renderer.domElement.getBoundingClientRect();
    if (view) { el.style.left = `${view.left + 24}px`; el.style.top = `${view.top + view.height / 2}px`; }
    el.hidden = false;
  }
  /** A class's death sounds, by class. */
  const deathSounds = new Map<string, Promise<{ generic: string; crit: string; melee: string; explosion: string } | null>>();
  const deathSoundsOf = (cls: string) => {
    let p = deathSounds.get(cls);
    if (!p) deathSounds.set(cls, (p = classDeathSounds(cls).catch(() => null)));
    return p;
  };

  async function playVoiceLine(line: VoiceLine | null): Promise<number> {
    const token = ++voicePick;
    const prev = voiceEntity;
    voiceEntity = null;
    if (prev) {
      prev.faceVoiceLine = undefined;
      clearFace(prev);
      void refreshFace(prev);
    }
    const e = selected;
    if (!line || !e || (isBuildingCls(e.cls) && !bossOf(e.cls))) return 0;
    // an NPC's line has no scene: its sound, said from the start
    const scene = line.scene
      ? await loadSceneCached(line.scene)
      : { path: "", events: [], ramp: [], expressions: {}, sounds: { [line.sound.name.toLowerCase()]: line.sound } };
    if (!scene) return 0;
    const speaks = line.scene
      ? scene.events.filter((ev) => ev.kind === "speak").map((ev) => ({ start: ev.start, sound: scene.sounds[ev.params.toLowerCase()] })).filter((s) => s.sound?.waves.length)
      : [{ start: 0, sound: line.sound }];
    // a robot says the line's robot waves (the scene names the class's sound)
    if (robotOf(e.cls) && !robotOf(e.cls)!.zombie) for (const s of speaks) if (s.sound.name.toLowerCase() === line.sound.name.toLowerCase()) s.sound = line.sound;
    const [classes, lines] = await Promise.all([
      mouthShapesOf(e),
      Promise.all(speaks.map(async (s) => {
        const wave = waveFor(e, s.sound);
        const [buffer, lip] = await Promise.all([loadVoice(wave), lipOf(wave)]);
        return { start: s.start, wave, buffer, lip, channel: ("channel" in s.sound ? s.sound.channel : undefined) || "CHAN_VOICE" } satisfies FaceLine;
      })),
    ]);
    if (selected !== e || token !== voicePick) return 0;
    clearFace(e); // also drops a scene face still loading
    e.faceVoiceLine = line.sound.waves[0]?.split("/").pop()?.replace(/\.(mp3|wav)$/i, "") ?? line.sound.name;
    voiceEntity = e;
    voiceClock = { time: 0, playing: false, since: performance.now() };
    const driver = new FaceDriver({
      owner: `voice${e.id}`,
      scene,
      lines,
      classes,
      controllers: controllersOf(e),
      base: () => flexBase(e),
      clock: () => voiceTime(),
      audible: () => voiceClock.playing,
      running: () => voiceClock.playing,
      show: (values) => showFace(e, values),
    });
    e.face = driver;
    e.faceSounds = speaks.map((s) => s.sound);
    e.actor.faceDriver = (pb) => driver.run(pb);
    renderFaceUi();
    const soundEnd = Math.max(0, ...lines.map((l) => l.start + (l.buffer?.duration ?? 0)));
    return Math.max(line.duration, soundEnd);
  }

  els.face.lines.onclick = () =>
    openVoiceLines({
      // (the key the lines are asked for with: a class, a robot's class and voice, or an NPC)
      character: () => {
        const e = selected;
        if (!e) return null;
        const boss = bossOf(e.cls);
        const bossKey = boss && Object.keys(BOSSES).find((k) => BOSSES[k] === boss);
        if (bossKey) return BOSSES[bossKey].voice ? { label: boss.label, game: `npc:${bossKey}` } : null;
        if (isBuildingCls(e.cls)) return null;
        // (a Hale's lines are his own NPC's)
        const npc = robotOf(e.cls)?.npc;
        if (npc && BOSSES[npc]?.voice) return { label: BOSSES[npc].label, game: `npc:${npc}` };
        const robot = robotOf(e.cls)?.zombie ? null : robotOf(e.cls);
        return { label: classLabelOf(e.cls), game: robot ? `${robot.gameClass}|${robot.giant ? "mght" : "norm"}` : gameClassOf(e.cls) };
      },
      lines: async (game) => {
        if (game.startsWith("npc:")) {
          const boss = BOSSES[game.slice(4)];
          if (boss.map) await mountMap(boss.map);
          return boss.voice ? npcVoiceLines(boss.voice) : [];
        }
        const [cls, robot] = game.split("|") as [string, "norm" | "mght" | undefined];
        return voiceLines(cls, robot);
      },
      play: playVoiceLine,
      seek: (time, playing) => {
        voiceClock = { time, playing, since: performance.now() };
        voiceEntity?.face?.invalidate();
      },
      position: () => ({ time: voiceTime(), playing: voiceClock.playing }),
      keepFace: () => {
        const e = voiceEntity;
        if (!e?.face) return;
        const values = new Map(e.face.face(voiceTime()));
        e.flex = values;
        e.poseFlex = undefined;
        e.heldFlex = undefined;
        e.face.release();
        if (e === selected) flex.restore(values, models.get(modelPath(e)) ?? null);
      },
    });

  // --- promo images: a set of cosmetics, pictured in a scene tab of its own (see promo.ts) ------------------------------------------

  const nextFrames = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

  /** A picture of one character, alone, transparent: framed from `dir` by a camera of its own (the view's light follows it there). */
  /**
   * Moves a framing camera so that what is seen of the characters (their silhouette in a small picture through it) is centred in the frame and
   * fills `fill` of it, in its tighter direction: a few rounds, each measuring the silhouette and correcting for it.
   */
  async function fitSilhouette(v: Viewer, cam: THREE.PerspectiveCamera, actors: Actor[], fill: number, aspect: number, fov: number, rounds: number, mx: number, my: number) {
    // seen with the margin round the slot too, so what reaches past the slot is measured whole (a silhouette cut off at the slot would look smaller than it is)
    const wideAspect = (aspect * (1 + 2 * mx)) / (1 + 2 * my);
    const wideFov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (1 + 2 * my)) * 180) / Math.PI;
    const SW = 384, SH = Math.max(32, Math.round(SW / wideAspect));
    const target = cam.userData.target as THREE.Vector3;
    cam.fov = wideFov;
    cam.aspect = wideAspect;
    cam.updateProjectionMatrix();
    try {
      for (let k = 0; k < rounds; k++) {
        // (the characters alone: the smoke or the effect round one is not what a picture is framed on)
        const small = (await v.withoutParticles(() => v.capture(1, true, { camera: cam, only: actors, size: { w: SW, h: SH }, canvas: true }))).canvas!;
        const { width, height } = small;
        const data = small.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height).data;
        let x0 = width, y0 = height, x1 = -1, y1 = -1;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) return;
        const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
        // the silhouette's middle, off the frame's, in the frame's own units (-1..1): the camera slides that way (in its own plane)
        const nx = ((x0 + x1 + 1) / 2 - width / 2) / (width / 2), ny = ((y0 + y1 + 1) / 2 - height / 2) / (height / 2);
        const dist = cam.position.distanceTo(target);
        const halfH = dist * Math.tan((wideFov * Math.PI) / 360), halfW = halfH * wideAspect;
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
        const shift = right.multiplyScalar(nx * halfW).addScaledVector(up, -ny * halfH);
        const back = cam.position.clone().sub(target).normalize();
        target.add(shift);
        // as near as the slot's tighter direction allows (the slot is the middle of what is seen)
        const slotW = width / (1 + 2 * mx), slotH = height / (1 + 2 * my);
        const scale = Math.min((fill * slotW) / cw, (fill * slotH) / ch);
        cam.position.copy(target).addScaledVector(back, dist / scale);
        cam.near = Math.max(0.1, dist / scale / 100);
        cam.far = (dist / scale) * 20;
        cam.lookAt(target);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
      }
    } finally {
      cam.fov = fov;
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
  }

  /**
   * A picture of one character, alone, transparent: framed for a slot of w × h from `dir` (the view's light follows it there), and taken
   * with {@link PROMO_MARGIN} more room round the slot, so what reaches past the character (a long weapon) is not cut off at the slot's
   * edge but spills over it (see {@link marginBox}).
   */
  async function promoShot(who: Entity | Entity[], dir: THREE.Vector3, w: number, h: number, fill: number, scaleDistance?: number, pan?: { fov?: number; panX?: number; panY?: number; light?: { azimuth: number; elevation: number }; particles?: { seed: number; time: number }; studio?: StudioLight; spreadPoint?: [number, number]; parts?: boolean; frame?: { distance: number; target: [number, number, number]; fill: number }; holdFrame?: boolean; roll?: number }, margin = true, effects?: ShotEffects, bounds?: THREE.Box3, quick = false, steady = false): Promise<HTMLCanvasElement> {
    const v = ensureViewer();
    const actors = (Array.isArray(who) ? who : [who]).map((x) => x.actor);
    const fov = pan?.fov ?? PROMO_FOV;
    await bodyMasksLoaded(); // the parts an item shown alone hides are hidden by a mask texture (before the character is looked at to fit it)
    // `steady` (a look through the camera as it is dragged): the framing the shot last had, the camera only going round it (fitted again at
    // each step, the item alone shook as its outline changed); a zoom brings it nearer by as much
    // (auto framing off: the framing it keeps, else the one it last had, kept from now on)
    const kept = pan?.holdFrame ? (pan.frame ? { distance: pan.frame.distance, target: new THREE.Vector3(...pan.frame.target), fill: pan.frame.fill } : framedAt.get(pan)) : undefined;
    if (kept && pan && !pan.frame) pan.frame = { distance: kept.distance, target: kept.target.toArray() as [number, number, number], fill: kept.fill };
    const held = kept ?? (steady && pan ? framedAt.get(pan) : undefined);
    let cam: THREE.PerspectiveCamera;
    if (held) {
      cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 5000);
      const distance = (held.distance * held.fill) / fill;
      cam.position.copy(held.target).addScaledVector(dir.clone().normalize(), distance);
      cam.near = Math.max(0.1, distance / 100);
      cam.far = distance * 20;
      cam.lookAt(held.target);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      cam.userData.target = held.target.clone();
    } else {
      cam = v.framingCamera(actors, dir, w / h, fill, fov, scaleDistance !== undefined ? scaleDistance / fill : undefined, bounds);
      // a shot of its own scale and of the characters (not one sharing its scale with others, nor a framed item) is fitted to what is seen of them,
      // not to their bounding box (which is always roomier than they are)
      if (scaleDistance === undefined && !bounds) await fitSilhouette(v, cam, actors, fill, w / h, fov, quick ? 1 : 2, PROMO_MARGIN.x, PROMO_MARGIN.y);
      if (pan) {
        framedAt.set(pan, { distance: cam.position.distanceTo(cam.userData.target as THREE.Vector3), target: (cam.userData.target as THREE.Vector3).clone(), fill });
        if (pan.holdFrame) pan.frame = { distance: framedAt.get(pan)!.distance, target: (cam.userData.target as THREE.Vector3).toArray() as [number, number, number], fill };
      }
    }
    const target = slideCamera(cam, w / h, fov, pan);
    // (a held framing taken from a scene camera that leans: leaning as it does)
    if (held && pan?.roll) { cam.lookAt(target); cam.rotateZ((pan.roll * Math.PI) / 180); cam.updateMatrixWorld(true); }
    v.restoreCamera(cam.position.toArray() as [number, number, number], target.toArray() as [number, number, number]);
    // the same camera, seeing the margin round the slot too: a taller view (the slot keeps its size in it) and a wider one
    const mx = margin ? PROMO_MARGIN.x : 0, my = margin ? PROMO_MARGIN.y : 0;
    const W = Math.round(w * (1 + 2 * mx)), H = Math.round(h * (1 + 2 * my));
    cam.fov = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (1 + 2 * my)) * 180) / Math.PI;
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    // (a live look, drawn again as it is dragged, does not wait two frames each time: it is taken at once)
    if (!quick) await nextFrames();
    // the point of the picture the shadows fan out from or converge to (see ShotSpec.spreadPoint), on this shot's floor: where its camera
    // sees that point of its image; one beyond the horizon is far off along the floor that way (where the shadows meet at the horizon)
    let spreadPoint: [number, number] | undefined;
    if (pan?.spreadPoint) {
      cam.updateMatrixWorld(true);
      const floorY = actors[0]?.offset.y ?? 0;
      const ray = new THREE.Vector3(pan.spreadPoint[0] * 2 - 1, 1 - pan.spreadPoint[1] * 2, 0.5).unproject(cam).sub(cam.position).normalize();
      const t = ray.y < -1e-4 ? (floorY - cam.position.y) / ray.y : Infinity;
      const flat = new THREE.Vector2(ray.x, ray.z).normalize();
      const along = Math.min(t * Math.hypot(ray.x, ray.z), 20000);
      spreadPoint = [cam.position.x + flat.x * along, cam.position.z + flat.y * along];
    }
    const shadow = effects?.shadow.on ? { enabled: true, azimuth: effects.shadow.azimuth, length: effects.shadow.length, blur: effects.shadow.blur, opacity: effects.shadow.opacity, spread: effects.shadow.spread, taper: effects.shadow.taper, spreadPoint } : undefined;
    const look = !!effects?.look;
    // the particle effects at a set moment of theirs (the shot is the same each time it is taken), held still while it is taken
    if (pan?.particles) for (const a of actors) await v.restartEffects(a, pan.particles.seed, pan.particles.time);
    // a thumbnail's studio light: its rig in place of the scene's lights (fixed where the shot's camera sees them), and its occlusion
    const studio = pan?.studio?.on ? parseStudio(pan.studio) : null;
    const ao = studio ? studioAo(studio) : undefined;
    const lit = <T>(job: () => Promise<T>) => (studio ? withStudioLight(studio, cam.quaternion, job) : withShotLight(pan?.light, job));
    try {
      return await lit(async () => {
        // (with the view's look, the shot is taken without its shadow, which is taken apart below: the board tints and blends it)
        const shot = await v.capture(1, true, { camera: cam, only: actors, size: { w: W, h: H }, canvas: true, groundShadow: look ? undefined : shadow, look, ao });
        // the parts of the character, for a fade mask that keeps some of them whole (not for a drag's quick step: the full one follows)
        if (pan?.parts && !quick) partsOf.set(shot.canvas!, v.partsPicture(actors, cam, shot.canvas!.width, shot.canvas!.height));
        // with effects, the shot again without them: the character alone, for its bounds and clicks
        if (shadow || look) {
          const plain = await v.capture(1, true, { camera: cam, only: actors, size: { w: W, h: H }, canvas: true });
          solidOf.set(shot.canvas!, plain.canvas!);
          // the shadow on its own: what the shot has over the plain one (with the look, from a shot of its own without the look, the
          // look's glow and bloom not being told from a shadow)
          if (shadow && !look) shadowOf.set(shot.canvas!, shadowLayer(shot.canvas!, plain.canvas!));
          else if (shadow) {
            const shaded = await v.capture(1, true, { camera: cam, only: actors, size: { w: W, h: H }, canvas: true, groundShadow: shadow, ao });
            shadowOf.set(shot.canvas!, shadowLayer(shaded.canvas!, plain.canvas!));
            shadowApart.add(shot.canvas!);
          }
        }
        // with particles in the shot (smoke, a hat's effect), the character alone too: its bounds and clicks are not those of the smoke
        if (v.hasParticles(actors)) {
          const alone = await v.withoutParticles(() => v.capture(1, true, { camera: cam, only: actors, size: { w: W, h: H }, canvas: true }));
          // (kept apart from the shot without its shadow, which is drawn over the shadow and keeps the effects: a thumbnail's)
          boundsOf.set(shot.canvas!, alone.canvas!);
        }
        return shot.canvas!;
      });
    } finally {
      if (pan?.particles) for (const a of actors) v.holdEffects(a, false);
    }
  }

  /** Where the view's directional light comes from (degrees): the selected one when it is directional, else the first, else the plain light. */
  function viewLightDirection(): { azimuth: number; elevation: number } {
    const l = ensureViewer().getLight();
    const d = l.rig ? (l.rig.lights.find((x) => x.id === l.rig!.selected && x.type === "directional") ?? l.rig.lights.find((x) => x.type === "directional")) : null;
    return d ? { azimuth: d.azimuth, elevation: d.elevation } : { azimuth: l.azimuth, elevation: l.elevation };
  }

  /** Runs `job` with the directional light turned to where a shot wants it (a light of its own), the view's light put back after. */
  async function withShotLight<T>(light: { azimuth: number; elevation: number } | undefined, job: () => Promise<T>): Promise<T> {
    if (!light) return job();
    const v = ensureViewer();
    const was = v.getLight();
    const l = v.getLight();
    const d = l.rig ? (l.rig.lights.find((x) => x.id === l.rig!.selected && x.type === "directional") ?? l.rig.lights.find((x) => x.type === "directional")) : null;
    if (d) { d.azimuth = light.azimuth; d.elevation = light.elevation; }
    else if (!l.rig) { l.azimuth = light.azimuth; l.elevation = light.elevation; }
    v.setLight(l);
    try {
      return await job();
    } finally {
      v.setLight(was);
    }
  }

  /** The framing each shot (its spec) was last taken with: where its camera looked and from how far, at what zoom (see promoShot's `steady`). */
  const framedAt = new WeakMap<object, { distance: number; target: THREE.Vector3; fill: number }>();

  /**
   * Lights the view with a studio light instead of its own while `job` runs: the rig's three lights (fixed in the world where `camera`
   * sees them; turning with the view without one) and its ambient. Its own lights, ambient and all, come back after.
   */
  async function withStudioLight<T>(studio: StudioLight, camera: THREE.Quaternion | undefined, job: () => Promise<T>): Promise<T> {
    const v = ensureViewer();
    const was = v.getLight();
    v.setLight(studioLightState(studio, camera));
    try {
      return await job();
    } finally {
      v.setLight(was);
    }
  }
  /** The view's light as a studio light makes it (see {@link withStudioLight}). */
  function studioLightState(studio: StudioLight, camera?: THREE.Quaternion): LightState {
    const l = ensureViewer().getLight();
    const rig = l.rig ?? parseLightingRig(undefined, l);
    return { ...l, ambient: studio.ambient, ambientColor: "#ffffff", rig: { ...rig, marker: false, selected: null, lights: studioRigLights(studio, camera) } };
  }

  /**
   * Slides a framing camera sideways and up by its aim's pan (shares of half its frame), the camera and the point it looks at together;
   * returns that point.
   */
  function slideCamera(cam: THREE.PerspectiveCamera, aspect: number, fov: number, pan?: { panX?: number; panY?: number }): THREE.Vector3 {
    const target = (cam.userData.target as THREE.Vector3).clone();
    const px = pan?.panX ?? 0, py = pan?.panY ?? 0;
    if (!px && !py) return target;
    const half = Math.tan((fov * Math.PI) / 360) * cam.position.distanceTo(target);
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    // the frame moves the other way to the subject: a pan to the right slides the camera left of it
    const shift = right.multiplyScalar(-px * half * aspect).addScaledVector(up, -py * half);
    cam.position.add(shift);
    target.add(shift);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    return target;
  }

  /** The room a promo shot is taken with round its slot, as a share of the slot's width and height on each side. */
  const PROMO_MARGIN = { x: 0.4, y: 0.12 };
  /** The box a shot taken with the margin is drawn into, for a slot (the slot sits in the middle of it, as in the shot). */
  const marginBox = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
    [x - w * PROMO_MARGIN.x, y - h * PROMO_MARGIN.y, w * (1 + 2 * PROMO_MARGIN.x), h * (1 + 2 * PROMO_MARGIN.y)];

  /** Dresses a character of the promo scene and poses it: a weapon's idle (holding it), or the reference pose. */
  async function promoDress(e: Entity, loadout: Equipped[], weapon: ItemInfo | null, regions: string[] | null, team = 0, hidden?: string[]) {
    const game = gameClassOf(e.cls);
    if (e.team !== team) {
      // the team: the class's own skin now, the cosmetics' with the loadout below
      e.team = team;
      markTeams();
      const data = models.get(modelPath(e));
      if (data) await ensureClassMaterials(e, data);
    }
    e.items = { loadout, activeId: loadout.at(-1)?.item.id ?? null };
    e.applied = loadout.filter((x) => itemUsableBy(x.item, game));
    e.held = weapon;
    e.actor.setInspectOnly(regions !== null);
    // a whole character shows every part of its body (the parts by name: a "show all" would leave the head's own materials out)
    const all = e.actor.bodyGroups.map((g) => g.id);
    const shown = regions ?? (all.length ? all : ["*"]);
    // (less the parts hidden by hand)
    e.actor.setVisibleRegions(hidden?.length ? (shown.includes("*") ? all : shown).filter((id) => !hidden.includes(id)) : shown);
    if (e === selected && !promoQuiet) { itemsUi.load(e.items); weapons.load(e.held); }
    else if (e === selected) uiStale = true;
    // a Spy smokes in a promo unless what he wears covers his head (the smoke would float out of the mask); the loadout plays it
    if (game === "spy") {
      const cig = !coversSpyHead(e.applied);
      if (e.actor.conditions.cig !== cig) ensureViewer().setConditions(e.actor, { ...e.actor.conditions, cig });
    }
    await applyLoadout(e, e.applied);
    const idle = weapon ? weaponIdleSequences(weapon, game) : [];
    if (!(idle.length && anim.selectByName(e.actor, e.anim, idle))) anim.selectByName(e.actor, e.anim, ["ref"]);
    await e.anim.pending;
    e.actor.playback.playing = false;
    e.actor.playback.time = 0;
    e.actor.poseBones();
  }

  /** How many characters a promo's loadout picture lines up (each in its own loadout with the item). */
  const PROMO_LINEUP = 4;
  /** A promo's styles picture shows at most this many styles side by side (and makes a paint chart of each). */
  const MAX_PROMO_STYLES = 4;
  /** The paints that show styles that differ only in their textures: a grey, Mann Co. Orange or A Deep Commitment to Purple. */
  const STYLE_PAINTS = [0x7e7e7e, 0xcf7336, 0x7d4071];
  const stylePaint = (paints: PaintInfo[]): PaintInfo | null => {
    const choices = paints.filter((p) => STYLE_PAINTS.includes(p.rgb));
    return choices[Math.floor(Math.random() * choices.length)] ?? null;
  };

  /**
   * The promo's scene tabs, one per role (RED, BLU, the item alone, each character of the line-up): a shot's character is alone in a
   * scene of its own, which is kept to take the shot again. A role's scene is made when it is first needed, and again if its tab was
   * closed.
   */
  interface PromoSession {
    /** The board's folder among the kept boards (see promoStore.ts). */
    id: string;
    /** The set's items as named (the board's title). */
    title: string;
    /** The items of the set (they stay on a shot edited in 3D). */
    ids: Set<number>;
    /** The class of the promo (a model path): what a role's scene is made with. */
    cls: string;
    /** The role scenes, by role. */
    roles: Map<number, SceneTab>;
    /** What each role was last dressed in (its character is built anew each time its scene comes to the front, as the scene saved it). */
    dressed: Map<number, string>;
    /** What a composition's characters were last laid out for (by role). */
    laidOut: Map<number, string>;
    /** The board tab, once the pictures are taken. */
    board: SceneTab | null;
    /** The pictures, as the board has them (written to the board's folder when they change). */
    pictures: PromoPicture[];
    /** The images written to the folder so far. */
    written: Written;
    saveTimer: number;
    saving: Promise<void>;
  }
  const newSession = (title: string, ids: Iterable<number>, cls: string, id = `b${Date.now().toString(36)}`): PromoSession =>
    ({ id, title, ids: new Set(ids), cls, roles: new Map(), dressed: new Map(), laidOut: new Map(), board: null, pictures: [], written: new Map(), saveTimer: 0, saving: Promise.resolve() });

  /** Writes a board a moment after it changed (one write at a time; a change during a write writes again after it). */
  function scheduleSave(s: PromoSession) {
    window.clearTimeout(s.saveTimer);
    s.saveTimer = window.setTimeout(() => void saveBoardNow(s), 1500);
  }
  /** Writes a promo board now (after any write already under way). */
  function saveBoardNow(s: PromoSession): Promise<void> {
    window.clearTimeout(s.saveTimer);
    s.saveTimer = 0;
    s.saving = s.saving.then(async () => {
      if (!s.board || !sessions.has(s)) return;
      try {
        await saveBoard(s.id, { name: s.board.name, title: s.title, set: [...s.ids], cls: s.cls, pictures: s.pictures }, s.written);
      } catch (err) {
        console.warn("could not keep the promo board:", err);
      }
    });
    return s.saving;
  }

  /** Puts a board of pictures in the strip as a tab (shown when `show`). */
  function openBoard(mine: PromoSession, name: string, pictures: PromoPicture[], show: boolean): SceneTab | null {
    const page = document.getElementById("promoPage");
    if (!page) return null;
    const root = document.createElement("div");
    root.className = "promoBoardRoot";
    root.hidden = !show;
    page.appendChild(root);
    mine.pictures = pictures;
    const { dispose, receive } = showBoard(root, mine.title, pictures, hostFor(mine));
    const tab: SceneTab = { id: nextTabId++, name, scene: null, base: "", dirty: false, board: { root, session: mine, dispose, receive } };
    mine.board = tab;
    tabs.push(tab);
    if (show) showBoardTab(tab);
    else renderTabs();
    const thumb = root.querySelector<HTMLCanvasElement>(".promoThumb canvas");
    if (thumb) tab.preview = thumb.toDataURL("image/jpeg", 0.8);
    return tab;
  }

  /** The boards kept from before come back into the strip (not in front), with their promos to take shots again. */
  async function restoreBoards() {
    let boards: Awaited<ReturnType<typeof loadBoards>> = [];
    try {
      boards = await loadBoards();
    } catch (err) {
      console.warn("could not read the kept promo boards:", err);
    }
    for (const b of boards) {
      const mine = newSession(b.saved.title, b.saved.set, b.saved.cls, b.id);
      mine.written = b.written;
      sessions.add(mine);
      openBoard(mine, b.saved.name, b.pictures, false);
    }
  }
  const sessions = new Set<PromoSession>();
  /** The promo being worked on: set by the board whose shot is taken (again), or the set being generated. */
  let session: PromoSession | null = null;
  const promo = () => {
    if (!session) throw new Error("no promo is being made: generate a set first");
    return session;
  };
  /** The tab to go back to when the Viewer shows (the scene that was open before a shot was taken again). */
  let promoHome: SceneTab | null = null;
  /**
   * While shots are taken the view is not looked at: a switch between promo scenes then leaves the panels (the items, the outliner,
   * the sliders) as they were, which is most of a switch's cost; they are brought up to date once a scene is shown.
   */
  let promoQuiet = false;
  function syncStaleUi() {
    if (!uiStale) return;
    uiStale = false;
    if (selected) restoreUi(selected);
    renderEntities();
  }
  const PROMO_ROLE_NAMES = ["RED", "BLU", "Item alone"];
  /** The role of a composition's scene (the characters of a line-up in one): its characters' own roles only key what they wear. */
  const GROUP_ROLE = 100;
  /** The role of a composition's first character (the others follow it): what each was last dressed in is kept by it. */
  const GROUP_FIRST_ROLE = 3;
  const roleName = (role: number) => (role === GROUP_ROLE ? "Line-up" : PROMO_ROLE_NAMES[role] ?? `Line-up ${role - PROMO_ROLE_NAMES.length + 1}`);
  const isPromoTab = (t: SceneTab | null) => !!t && [...sessions].some((s) => [...s.roles.values()].includes(t));

  /**
   * Makes a role's scene the open one and gives its character (the one character of that scene). Only a scene that is not a promo one
   * is remembered as home, to come back to. Throws when the view is busy with something else and the switch cannot be made.
   */
  async function enterRole(role: number, count = 1): Promise<Entity> {
    const mdl = promo().cls;
    let tab = promo().roles.get(role);
    if (!tab || !(tab.parked || tab === activeTab)) {
      if (!isPromoTab(activeTab)) promoHome = activeTab;
      const before = activeTab;
      await openTab(null, `Promo · ${roleName(role)}`, undefined, async () => {
        const v = ensureViewer();
        v.cameras.restore(null);
        for (const e of [...entities]) v.removeActor(e.actor);
        entities.length = 0;
        groups = [];
        gizmoEntity = null;
        v.setActorGizmo(null);
        for (let i = 0; i < count; i++) {
          const e = newEntity(v.addActor(), mdl, role === 1 ? 1 : 0);
          e.name = count > 1 ? `${roleName(role)} ${i + 1}` : roleName(role);
          entities.push(e);
          selected = e;
          v.select(e.actor);
          e.applied = [];
          if (!promoQuiet) {
            itemsUi.load(e.items);
            weapons.load(e.held);
          }
          await show(e, mdl, { seqName: "ref" });
          if (promoQuiet) uiStale = true;
          else {
            restoreUi(e);
            renderEntities();
          }
        }
      });
      tab = activeTab ?? undefined;
      if (!tab || tab === before) throw new Error("could not open the character's scene (the view is busy)");
      baseEnv.set(tab, currentEnv());
      promo().roles.set(role, tab);
      syncWorldForTab(); // (a promo scene now: the map of the scene it was opened from is not in it)
      promo().dressed.delete(role);
      promo().laidOut.delete(role);
      hidePromoTab(tab);
    } else if (activeTab !== tab) {
      if (!isPromoTab(activeTab)) promoHome = activeTab;
      await switchTab(tab);
      if (activeTab !== tab) throw new Error("could not switch to the character's scene (the view is busy)");
    }
    const e = entities[0];
    if (!e) throw new Error("the character's scene is empty");
    return e;
  }

  /**
   * A promo scene is a workspace, not a scene of yours: it is not in the tab strip, except while a shot is edited in it in 3D. (It is
   * still the open scene while a shot is taken, but the view is not looked at then.)
   */
  function showPromoTab(tab: SceneTab) {
    if (!tabs.includes(tab)) tabs.push(tab);
    renderTabs();
  }
  function hidePromoTab(tab: SceneTab | undefined) {
    const at = tab ? tabs.indexOf(tab) : -1;
    if (at >= 0) tabs.splice(at, 1);
    renderTabs();
  }
  /** A promo scene closed from the strip (while it showed) is gone: its role's scene is made again when next needed. */
  function forgetPromoTab(tab: SceneTab) {
    for (const s of sessions) for (const [role, t] of s.roles) if (t === tab) { s.roles.delete(role); s.laidOut.delete(role); }
  }

  /** The scene that was open before a shot was taken again comes back (the Viewer is shown again, not to edit a promo shot in it). */
  async function leavePromoScene() {
    if (promoEditing) return;
    const home = promoHome;
    promoHome = null;
    if (home && isPromoTab(activeTab) && tabs.includes(home)) await switchTab(home);
  }

  /** Lets a promo go (its board was closed): its role scenes are closed and disposed of; a scene of yours stays open, or a fresh one. */
  async function disposeSession(s: PromoSession) {
    await leavePromoScene();
    if (activeTab && [...s.roles.values()].includes(activeTab)) {
      const other = tabs.find((t) => !isPromoTab(t) && !t.board);
      if (other) await switchTab(other);
      else await openTab(null);
    }
    for (const t of s.roles.values()) {
      const at = tabs.indexOf(t);
      if (at >= 0) tabs.splice(at, 1);
      if (t !== activeTab) disposeParked(t);
    }
    s.roles.clear();
    sessions.delete(s);
    if (session === s) session = null;
    renderTabs();
  }

  // --- the boards: a promo's pictures as a tab of the strip, shown in the view's place while it is the tab in front -------------
  /** The board that shows in place of the 3D view, or none. */
  let activeBoard: SceneTab | null = null;
  function showBoardTab(tab: SceneTab) {
    if (!tab.board) return;
    activeBoard = tab;
    for (const t of tabs) if (t.board) t.board.root.hidden = t !== tab;
    const page = document.getElementById("promoPage"), view = document.getElementById("view");
    if (page) page.hidden = false;
    if (view) view.hidden = true;
    renderTabs();
  }
  /** The 3D view again (the scene in front is the one whose characters are loaded). */
  function hideBoardTab() {
    activeBoard = null;
    const page = document.getElementById("promoPage"), view = document.getElementById("view");
    if (page) page.hidden = true;
    if (view) view.hidden = false;
    renderTabs();
  }
  async function closeBoardTab(tab: SceneTab) {
    const b = tab.board;
    if (!b || tabBusy) return;
    if (settings().confirmCloseScene) {
      const { choice, stopAsking } = await askClose(tab);
      if (stopAsking) void updateSetting("confirmCloseScene", false);
      if (choice === "cancel") return;
    }
    const at = tabs.indexOf(tab);
    if (at >= 0) tabs.splice(at, 1);
    if (activeBoard === tab) hideBoardTab();
    b.dispose();
    b.root.remove();
    tab.board = undefined;
    window.clearTimeout(b.session.saveTimer);
    await disposeSession(b.session);
    void b.session.saving.then(() => forgetBoard(b.session.id)).catch((err) => console.warn("could not forget the promo board:", err));
    renderTabs();
  }

  /** A shot's class: its own, else the board's. */
  const clsOf = (spec: { cls?: string }) => spec.cls ?? promo().cls;
  /** Makes a character the class a shot (or a chart) wants: the model swapped in place (it is dressed again after). */
  async function ensureClass(e: Entity, spec: { role: number; cls?: string }) {
    const cls = clsOf(spec);
    if (e.cls === cls) return;
    await show(e, cls, { seqName: "ref" });
    promo().dressed.delete(spec.role);
  }
  /** A role's character (its scene entered), of the class the shot wants. */
  async function roleEntity(spec: { role: number; cls?: string }): Promise<Entity> {
    const e = await enterRole(spec.role);
    await ensureClass(e, spec);
    return e;
  }

  /** Dresses a shot's character as its spec says (unless it already is), turned by the shot's Turn (see {@link shotDirection}). */
  async function dressForShot(spec: ShotSpec): Promise<Entity> {
    const e = await dressEntity(await roleEntity(spec), spec);
    turnForShot(spec, e);
    return e;
  }
  /** Turns a shot's character by its Turn (its camera stays at the front: see {@link shotDirection}). */
  function turnForShot(spec: ShotSpec, e: Entity) {
    const a = e.actor, yaw = (-spec.yaw * Math.PI) / 180;
    if (Math.abs(a.yaw - yaw) > 1e-6) ensureViewer().placeActor(a, a.offset.x, a.offset.y, a.offset.z, yaw);
  }

  /**
   * Where a shot's camera looks from. A character's shot is always taken from the front, the character turned by its Turn instead
   * ({@link dressForShot}): the light and the ground shadow lie in the world, so every shot of the set has them the same way round on
   * the picture (RED and BLU side by side, their shadows parallel). A line-up's camera goes round its row.
   */
  const shotDirection = (spec: ShotSpec) => new THREE.Vector3(...aimDirection(spec.group ? spec : { yaw: 0, pitch: spec.pitch }));

  /** Dresses a character as a shot's spec says (it is built anew only when the spec's key changes): what it wears and holds, and how it stands. */
  async function dressEntity(e: Entity, spec: ShotSpec): Promise<Entity> {
    await ensureClass(e, spec);
    const db = await loadItemDb();
    const byId = new Map([...db.items, ...db.weapons, ...db.taunts].map((i) => [i.id, i] as const));
    const paints = new Map([...db.paints, ...spellPaints()].map((p) => [p.id, p] as const));
    const loadout: Equipped[] = spec.loadout.flatMap((x) => {
      const item = byId.get(x.item);
      return item ? [{ item, paint: x.paint !== null ? paints.get(x.paint) ?? null : null, style: x.style, ...(x.hidden ? { hidden: true } : {}), ...(x.pose ? { pose: x.pose } : {}) }] : [];
    });
    const dress = dressKey(spec);
    if (promo().dressed.get(spec.role) !== dress) {
      // the bodygroups set by hand in this shot, over what its cosmetics set (as the Bodygroups of the character's properties)
      e.bodyManual = new Map(Object.entries(spec.bodygroups ?? {}));
      e.weaponHidden = !!spec.weaponHidden;
      // the war paint it was sent with, on that weapon (its skin is made before the shot is taken)
      const wp = spec.warPaint;
      e.warPaints = wp ? new Map([[wp.weapon, { kit: wp.kit, wear: wp.wear, seed: wp.seed }]]) : undefined;
      e.festive = spec.festive !== undefined ? new Set([spec.festive]) : undefined; // (and its festive lights)
      // its unusual effects (as given in 3D): put on with what it wears
      e.unusuals = spec.unusuals ? parseUnusualSettings(spec.unusuals) : blankUnusuals();
      e.weaponUnusuals = spec.weaponUnusuals ? new Map(Object.entries(spec.weaponUnusuals).map(([id, v]) => [Number(id), v])) : undefined;
      await promoDress(e, loadout, spec.weapon !== null ? byId.get(spec.weapon) ?? null : null, shotRegions(spec), teamOf(spec), spec.hiddenRegions);
      await refreshWarPaint(e);
      // the triangles hidden by hand in 3D, of the body and of what it wears; a Spy's smoke as it was set there
      e.actor.setHandMaskState(spec.bodyTris);
      e.actor.setItemMaskState(spec.itemTris);
      if (spec.cig !== undefined && gameClassOf(e.cls) === "spy" && e.actor.conditions.cig !== spec.cig) {
        ensureViewer().setConditions(e.actor, { ...e.actor.conditions, cig: spec.cig });
        void syncConditions(e);
        // (the smoke is one of the character's particle effects: they are made again without it, or with it)
        await applyUnusuals(e);
      }
      // the pose it holds, when it is not the weapon's idle
      if (spec.pose) {
        e.actor.usePose({ pos: Float32Array.from(spec.pose.pos), quat: Float32Array.from(spec.pose.quat), scale: spec.pose.scale ? Float32Array.from(spec.pose.scale) : undefined });
        e.actor.endPose(true);
        e.actor.poseBones();
      }
      // the face it makes (the sliders hold it: a scene face of the animation is gone with the animation)
      e.flex = new Map(Object.entries(spec.flex ?? {}));
      e.poseFlex = undefined;
      e.heldFlex = undefined;
      e.rolledFlex = false;
      if (e === selected) flex.restore(e.flex, models.get(modelPath(e)) ?? null);
      e.actor.setFlexControllers(flexBase(e));
      promo().dressed.set(spec.role, dress);
    }
    // the eyes: as set in 3D, else into the camera (as the game's model panels have them)
    e.actor.setEyesFollowCamera(spec.eyesFollow ?? true);
    // a shot is a still: its character holds the frame it is on (playing, it would move between one look through the camera and the next)
    e.actor.playback.playing = false;
    return e;
  }

  /** The characters of a composition in its scene (made when first needed), one for each of its specs. */
  async function enterGroup(spec: ShotSpec): Promise<Entity[]> {
    const count = spec.group!.length;
    await enterRole(spec.role, count);
    // a group of another size than the scene's last: characters added or taken away at the end (the others stay as they are)
    if (entities.length !== count) {
      const v = ensureViewer();
      const had = entities.length;
      while (entities.length > count) v.removeActor(entities.pop()!.actor);
      while (entities.length < count) {
        const child = spec.group![entities.length];
        const e = newEntity(v.addActor(), clsOf(child), teamOf(child));
        e.name = `${roleName(spec.role)} ${entities.length + 1}`;
        e.applied = [];
        entities.push(e);
        await show(e, e.cls, { seqName: "ref" });
      }
      if (selected && !entities.includes(selected)) selected = entities[0];
      for (const child of spec.group!.slice(Math.min(had, count))) promo().dressed.delete(child.role);
      promo().laidOut.delete(spec.role);
      if (promoQuiet) uiStale = true;
      else renderEntities();
    }
    return entities.slice(0, count);
  }

  /**
   * A composition as its spec says: every character dressed and posed, and standing in a row (each turned by its `turn`, side by side with a
   * gap between what each takes up, the whole row centred on the middle).
   */
  async function dressGroup(spec: ShotSpec): Promise<Entity[]> {
    const ents = await enterGroup(spec);
    for (const [i, child] of spec.group!.entries()) await dressEntity(ents[i], child);
    // laid out again only when what stands there changed (a look drawn again as the camera is dragged changes nothing of it)
    const key = JSON.stringify([spec.spacing ?? null, ...spec.group!.map((c) => [dressKey(c), c.place ?? null, c.turn ?? 0])]);
    if (promo().laidOut.get(spec.role) !== key) {
      layoutGroup(spec, ents);
      promo().laidOut.set(spec.role, key);
    }
    return ents;
  }

  function layoutGroup(spec: ShotSpec, ents: Entity[]) {
    const v = ensureViewer();
    // every character placed by hand in 3D: they stand where they were put
    if (spec.group!.every((c) => c.place)) {
      ents.forEach((e, i) => { const p = spec.group![i].place!; v.placeActor(e.actor, p.x, p.y, p.z, p.yaw); });
      return;
    }
    // side by side, the same distance from each other, the row centred on the middle; the first stands at the left of the picture (the view's
    // x runs to the left)
    ents.forEach((e, i) => v.placeActor(e.actor, ((ents.length - 1) / 2 - i) * (spec.spacing ?? LINEUP_SPACING), 0, ents.length === 4 ? LINEUP_DEPTH[i] : 0, ((spec.group![i].turn ?? 0) * Math.PI) / 180));
  }
  /** The four of a line-up stand in a shallow arc: the outer two a little back (z) and turned in (the turn, in degrees about Y: the Rotation Y of the properties). */
  const LINEUP_DEPTH = [-4, 0, 0, -4];
  const LINEUP_TURN = [14, 5, -5, -14];

  /** A shot's team: its own, else by its role (the BLU role is BLU). */
  const teamOf = (spec: ShotSpec) => spec.team ?? (spec.role === 1 ? 1 : 0);
  /** What a shot's character wears, holds, its team and how it stands, as a key (the character is dressed again only when it changes). */
  const dressKey = (spec: ShotSpec) =>
    JSON.stringify([spec.cls ?? null, spec.loadout.map((x) => [x.item, x.paint, x.style, !!x.hidden, x.pose ?? null]), spec.weapon, !!spec.weaponHidden, spec.warPaint ?? null, spec.festive ?? null, shotRegions(spec), spec.hiddenRegions ?? null, spec.bodyTris ?? null, spec.itemTris ?? null, spec.unusuals ?? null, spec.weaponUnusuals ?? null, spec.cig ?? null, spec.bodygroups ?? null, teamOf(spec), spec.pose ? spec.pose.quat.slice(0, 64).map((q) => Math.round(q * 1e4)) : null, spec.flex ?? null]);

  /**
   * Gives a shot a random pose, as the random loadouts do: a taunt (held) or an animation, half the time each, stopped on a frame where
   * the character keeps a comfortable shape on screen. `avoid` keeps the others of a line-up from doing the same.
   */
  /** The taunts (that play on the character alone: a prop of their own would be left out of the picture) and animations a shot's character can be posed from. */
  async function shotPoses(spec: ShotSpec) {
    const db = await loadItemDb();
    const e = await roleEntity(spec);
    const game = gameClassOf(e.cls);
    const taunts = db.taunts.filter((t) => !t.workshop && itemUsableBy(t, game) && t.tauntScenes[game] !== undefined && !t.tauntPropScenes[game] && !NOT_ROLLED_TAUNT.test(t.tauntScenes[game]));
    const sequences = (e?.anim.info?.sequences ?? []).filter((q) => q.frames > 1 && !NOT_A_POSE.test(q.name) && !isJunkSequence(q.name));
    return { taunts, sequences };
  }

  /** A random taunt or animation for a shot (`avoid`: ones the shots beside it already have), stopped on a frame that frames well, with a random face. */
  async function rollShotPose(spec: ShotSpec, avoid: Set<string> = new Set(), tries = 3, on?: Entity): Promise<void> {
    if (spec.group) return rollGroupPoses(spec);
    const e = on ?? await roleEntity(spec);
    // (the taunts that play on the character alone: a prop of their own would be left out of the picture)
    const source = await poseSource(e, false);
    const first = Math.random() < 0.5 ? "taunt" : "anim";
    const choice = choosePose(first, source, avoid) ?? choosePose(first === "taunt" ? "anim" : "taunt", source, avoid);
    if (!choice) return;
    avoid.add(choice.id);
    // one that never stands up (a lying taunt, or one whose frames are all the raw reference pose): another, a few times
    if (!(await poseShot(spec, choice.id, -1, choice, e)) && tries > 0) await rollShotPose(spec, avoid, tries - 1, e);
  }

  /** New random poses for the characters of a composition (each its own, none the same as another). */
  async function rollGroupPoses(spec: ShotSpec) {
    const ents = await enterGroup(spec);
    const avoid = new Set<string>();
    for (const [i, child] of spec.group!.entries()) {
      delete child.place; // other poses take up other room: the row is laid out again
      await rollShotPose(child, avoid, 3, ents[i]);
    }
    spec.randomPose = true;
  }

  // --- a thumbnail on the character: framed on the item, in a pose that shows it -----------------------------------------------------

  /** Where on the body an item is worn, by its equip regions: on the head, on the legs and feet, else on the body. */
  function thumbnailZone(regions: readonly string[]): "head" | "legs" | "body" {
    if (regions.some((r) => /^(hat|whole_head|face|glasses|lenses|beard|ears|head_skin|.*head_replacement)$/.test(r))) return "head";
    if (regions.length && regions.every((r) => /feet|pants|shoe|sock|legs/.test(r))) return "legs";
    return "body";
  }
  /**
   * Where a thumbnail's camera looks from for each zone, and how much of the picture what it frames fills: the head at eye level, three
   * quarters on; the body from below, looking up at it; the legs from about knee height. The character runs on past the picture's edges.
   */
  const THUMB_AIM = { head: { yaw: 25, pitch: 4, fill: 0.94 }, body: { yaw: 22, pitch: -14, fill: 0.92 }, legs: { yaw: 18, pitch: 2, fill: 0.8 } } as const;
  /**
   * The bones of each zone of a thumbnail on the character, and how far round them it is framed (units: below, above and to each side).
   * The head's reaches down past the chin: a head shot is of the face (and the hat on it), the shoulders only at the bottom edge.
   */
  const ZONE_BONES = {
    head: { bones: ["bip_head"], pad: 6, below: -7, above: 7 },
    body: { bones: ["bip_pelvis", "bip_neck"], pad: 9, below: -4, above: 2 },
    legs: { bones: ["bip_knee_L", "bip_knee_R", "bip_foot_L", "bip_foot_R"], pad: 4, below: -3, above: 3 },
  } as const;
  /** The thumbnail of an item on the character, from the Item alone one (`alone`: its regions are kept for going back to it). */
  function thumbnailSpec(item: ItemInfo, alone: ShotSpec): ShotSpec {
    const zone = thumbnailZone(item.equipRegions);
    return { ...alone, regions: null, aloneRegions: alone.regions ?? undefined, focus: item.id, focusZone: zone, ...THUMB_AIM[zone] };
  }
  /**
   * What a thumbnail on the character frames: what shows of its item as it is posed, seen from the shot's side (an item's model can reach
   * well past that: a boot's leg inside the trousers), as a flat box at the item's depth; and the part of the body it is worn on (see
   * `focusZone`). Undefined for any other shot.
   */
  function focusBounds(e: Entity, spec: ShotSpec): THREE.Box3 | undefined {
    if (spec.focus === undefined) return undefined;
    const v = ensureViewer();
    const model = v.itemBounds(e.actor, spec.focus);
    if (model.isEmpty()) return undefined;
    const wide = v.framingCamera([e.actor], shotDirection(spec), 1, 0.95, spec.fov ?? PROMO_FOV);
    const { rect } = v.itemCoverage(e.actor, spec.focus, wide, 160);
    let box = model;
    if (rect) {
      const depth = model.getCenter(new THREE.Vector3()).project(wide).z;
      box = new THREE.Box3().setFromPoints([[rect.x0, rect.y0], [rect.x1, rect.y0], [rect.x0, rect.y1], [rect.x1, rect.y1]].map(([x, y]) => new THREE.Vector3(x, y, depth).unproject(wide)));
    }
    // the part of the body: round the bones of it, a little wider than they are (the head bone is at the base of the skull: the head is
    // mostly above it)
    const zone = ZONE_BONES[spec.focusZone ?? "body"];
    const middle = new THREE.Vector3();
    let found = 0;
    for (const name of zone.bones) {
      const p = e.actor.boneWorldPoint(name);
      if (!p) continue;
      box.union(new THREE.Box3(p.clone().add(new THREE.Vector3(-zone.pad, zone.below, -zone.pad)), p.clone().add(new THREE.Vector3(zone.pad, zone.above, zone.pad))));
      middle.add(p);
      found++;
    }
    // the character in the middle across, as a thumbnail has it (not the item's box, which a brim or a cape pulls to one side): the box
    // grown to the same width each side of the middle of the part of the body (the camera is at the front: across is the world's x)
    if (found) {
      const cx = middle.x / found, half = Math.max(cx - box.min.x, box.max.x - cx);
      box.min.x = cx - half;
      box.max.x = cx + half;
    }
    return box;
  }

  /**
   * A thumbnail's pose: several random taunts (two in three: their poses have the most character) and animations, each at the frame of it
   * that shows the item best, and one of the best of them kept: what counts is how much of the item nothing is in front of (an arm, a
   * weapon), then how much of the picture it takes.
   */
  async function rollThumbnailPose(spec: ShotSpec, tries = 8): Promise<void> {
    const e = await roleEntity(spec);
    await dressEntity(e, { ...spec, pose: undefined });
    const source = await poseSource(e, false);
    const avoid = new Set<string>();
    const found: { score: number; keep: { pose: ShotSpec["pose"]; poseOf: ShotSpec["poseOf"]; weapon: ShotSpec["weapon"]; flex: ShotSpec["flex"] } }[] = [];
    for (let i = 0; i < tries; i++) {
      const first = i % 3 === 2 ? "anim" : "taunt";
      const choice = choosePose(first, source, avoid) ?? choosePose(first === "taunt" ? "anim" : "taunt", source, avoid);
      if (!choice) break;
      avoid.add(choice.id);
      if (!(await poseShot(spec, choice.id, -1, choice, e))) continue;
      // (a taunt that shows a model of its own, a prop or a costume, would be in the picture with the item)
      if (choice.kind === "taunt" && ensureViewer().itemBounds(e.actor, choice.taunt.id).isEmpty() === false) continue;
      const score = await bestThumbnailFrame(spec, e);
      // (a taunt's pose has more character than a stance's: a little more, so that of two that show the item as well, it wins; more for an
      // item on the head, whose picture is better without a weapon held up beside the face)
      if (score !== null) found.push({ score: score + (choice.kind === "taunt" ? (spec.focusZone === "head" ? 0.12 : 0.04) : 0), keep: { pose: spec.pose, poseOf: spec.poseOf, weapon: spec.weapon, flex: spec.flex } });
    }
    if (!found.length) return;
    // one of the best few, so that New pose gives another
    const top = Math.max(...found.map((f) => f.score));
    Object.assign(spec, pickOne(found.filter((f) => f.score >= top - 0.06))!.keep);
    spec.randomPose = true;
    promo().dressed.delete(spec.role);
  }

  /**
   * The frame of the animation playing that shows a thumbnail's item best (the one it is at, and a few others of it): kept on the spec as
   * its pose; its score (see {@link rollThumbnailPose}), or null when no frame of it stands.
   */
  async function bestThumbnailFrame(spec: ShotSpec, e: Entity): Promise<number | null> {
    const v = ensureViewer(), pb = e.actor.playback, clip = pb.clip;
    turnForShot(spec, e);
    const span = clip && clip.frames > 1 ? (clip.frames - 1) / clip.fps : 0;
    const window = e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.window;
    const [from, to] = window && blendingTaunts() ? [span * window[0], span * window[1]] : [0, span];
    const times = [pb.time, ...(span > 0 ? Array.from({ length: 6 }, (_, i) => from + ((to - from) * (i + Math.random())) / 6) : [])];
    let best: { t: number; score: number } | null = null;
    for (const t of times) {
      pb.time = t;
      e.actor.poseBones();
      const up = e.actor.uprightness(), fromBind = e.actor.distanceFromBind();
      if ((up !== null && up < UPRIGHT_MIN) || (fromBind !== null && fromBind < BIND_MIN_DEGREES)) continue;
      if (e.held && (e.actor.weaponReach() ?? 0) > WEAPON_LET_GO) continue;
      const box = focusBounds(e, spec);
      if (!box) continue;
      const cam = v.framingCamera([e.actor], shotDirection(spec), spec.w / spec.h, spec.fill, spec.fov ?? PROMO_FOV, undefined, box);
      const { seen, area } = v.itemCoverage(e.actor, spec.focus!, cam);
      // (an item on the head is shown with the face: a hand in front of it spoils the picture as much as one in front of the item, and so
      // does a face turned to the side or away; on the body, a little of that too)
      const facing = faceTowardCamera(e, cam);
      const head = spec.focusZone === "head";
      const score = seen + 0.2 * Math.min(1, area / 0.3) - (head && handOverFace(e, cam) ? 0.5 : 0)
        + (facing === null ? 0 : (head ? 0.4 : 0.1) * facing - (head && facing < 0.45 ? 0.6 : 0));
      if (!best || score > best.score) best = { t, score };
    }
    if (!best) return null;
    pb.time = best.t;
    pb.playing = false;
    e.actor.poseBones();
    if (spec.poseOf) spec.poseOf = { ...spec.poseOf, at: span > 0 ? Math.max(0, Math.min(1, best.t / span)) : 0 };
    const pose = e.actor.snapshotPose();
    spec.pose = pose ? { pos: Array.from(pose.pos), quat: Array.from(pose.quat), scale: pose.scale ? Array.from(pose.scale) : undefined } : undefined;
    return best.score;
  }

  /** How straight the face looks at `cam`: 1 into it, 0 to the side, below 0 away (null without the eyes' attachment). */
  function faceTowardCamera(e: Entity, cam: THREE.PerspectiveCamera): number | null {
    const face = e.actor.faceDirection(), head = e.actor.boneWorldPoint("bip_head");
    if (!face || !head) return null;
    return face.dot(cam.position.clone().sub(head).normalize());
  }

  /** Whether a hand is in front of the face as `cam` sees it: on it, in the picture, and nearer the camera than it. */
  function handOverFace(e: Entity, cam: THREE.PerspectiveCamera): boolean {
    const head = e.actor.boneWorldPoint("bip_head");
    if (!head) return false;
    // (the face is a little above the head bone, which is at the base of the skull, and about as wide as 9 units each way)
    const face = head.clone().add(new THREE.Vector3(0, 5, 0));
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const c = face.clone().project(cam), edge = face.clone().addScaledVector(right, 9).project(cam);
    const radius = Math.abs(edge.x - c.x);
    const toCamera = cam.position.distanceTo(face);
    return ["bip_hand_L", "bip_hand_R"].some((name) => {
      const hand = e.actor.boneWorldPoint(name);
      if (!hand) return false;
      const p = hand.clone().project(cam);
      return Math.hypot(p.x - c.x, p.y - c.y) < radius * 1.1 && cam.position.distanceTo(hand) < toCamera;
    });
  }

  /** A thumbnail's framing: on the character (framed on the item, posed to show it) or the item alone (as the icons are, standing still). */
  async function setThumbnailFraming(spec: ShotSpec, mode: "character" | "item") {
    const db = await loadItemDb();
    const item = db.items.find((i) => i.id === spec.loadout[0]?.item);
    if (!item) return;
    if (mode === "character") {
      Object.assign(spec, thumbnailSpec(item, { ...spec, regions: spec.aloneRegions ?? spec.regions }));
      await rollThumbnailPose(spec);
    } else {
      Object.assign(spec, { regions: spec.aloneRegions ?? spec.regions, focus: undefined, focusZone: undefined, pose: undefined, poseOf: undefined, flex: undefined, weapon: null, randomPose: undefined, yaw: 24, pitch: 13, fill: 0.92 });
    }
    promo().dressed.delete(spec.role);
  }

  /** Poses a shot's character from a taunt ("t<id>") or an animation ("s<name>") at `at` (0..1; below 0: a frame that frames well). */
  async function poseShot(spec: ShotSpec, id: string, at: number, choice?: PoseChoice, on?: Entity): Promise<boolean> {
    const db = await loadItemDb();
    const e = on ? await dressEntity(on, { ...spec, pose: undefined }) : await dressForShot({ ...spec, pose: undefined });
    const game = gameClassOf(e.cls);
    if (id.startsWith("t")) {
      const taunt = db.taunts.find((t) => String(t.id) === id.slice(1));
      if (!taunt) return false;
      if (e.held?.id !== taunt.id) await promoDress(e, e.items.loadout, taunt, shotRegions(spec), teamOf(spec), spec.hiddenRegions);
      playWeaponAnimation(e, taunt);
      spec.weapon = taunt.id;
    } else {
      const seq = e.anim.info?.sequences.find((q) => q.name === id.slice(1));
      if (!seq) return false;
      // what the animation is played holding: the weapon a roll picked for it (or the shot already holds, played again at another moment),
      // else the class's stock weapon of the slot its name says (stand_MELEE, run_PRIMARY), or nothing when it names none (the class's own
      // idles, taunts, menus)
      const again = !choice && spec.poseOf?.id === id ? spec.weapon : null;
      const slot = /primary|secondary|melee|pda|building/i.exec(seq.name)?.[0].toLowerCase();
      const held = choice?.kind === "anim" ? choice.weapon
        : (again !== null ? db.weapons.find((w) => w.id === again) : null) ?? (slot ? db.weapons.find((w) => w.baseItem && itemUsableBy(w, game) && slotForClass(w, game) === slot) ?? null : null);
      if ((held?.id ?? null) !== (e.held?.id ?? null)) await promoDress(e, e.items.loadout, held, shotRegions(spec), teamOf(spec), spec.hiddenRegions);
      spec.weapon = held?.id ?? null;
      const params = choice?.kind === "anim" ? choice.params : !choice && spec.poseOf?.id === id ? spec.poseOf.params : undefined;
      if (params) {
        anim.applyHeld(e.actor, e.anim, [seq.name], params);
        spec.poseOf = { id, at: spec.poseOf?.at ?? 0, params };
      } else anim.select(e.actor, e.anim, seq.index);
    }
    await e.anim.pending;
    const pb = e.actor.playback, clip = pb.clip;
    const span = clip && clip.frames > 1 ? (clip.frames - 1) / clip.fps : 0;
    let stands = true, dropped = false;
    if (at < 0) ({ stands, dropped } = settlePose(e));
    // a frame on the timeline that has let go of the weapon too
    else if (e.held) dropped = (e.actor.weaponReach() ?? 0) > WEAPON_LET_GO;
    else if (clip) {
      pb.time = span * Math.max(0, Math.min(1, at));
      pb.playing = false;
      e.actor.poseBones();
    }
    spec.poseOf = { id, at: span > 0 ? Math.max(0, Math.min(1, pb.time / span)) : 0, params: choice?.kind === "anim" || (!choice && spec.poseOf?.id === id) ? spec.poseOf?.params : undefined };
    // a random roll gives the face too (a taunt's own scene face stays), kept with the shot
    if (choice) {
      await randomFace(e);
      spec.flex = currentFace(e);
    }
    const pose = e.actor.snapshotPose();
    spec.pose = pose ? { pos: Array.from(pose.pos), quat: Array.from(pose.quat), scale: pose.scale ? Array.from(pose.scale) : undefined } : undefined;
    spec.randomPose = true;
    // a weapon the pose is not holding (every frame tried let go of it) is not in the picture: it would hang by the feet
    if (dropped && !id.startsWith("t")) spec.weapon = null;
    promo().dressed.delete(spec.role); // dressed again from the spec, the pose held
    return stands;
  }

  /** The sequence each character edited in 3D was put back on (see {@link replayPose}): when it still plays that, the shot keeps its source. */
  const replayed = new WeakMap<Entity, string>();

  /**
   * In the 3D view a shot's pose is the taunt or animation it was taken from, paused on its frame, not a still copy of it: the Animation
   * tab shows it, and its timeline moves it from there. A pose made by hand (no source) stays as it is.
   */
  async function replayPose(part: ShotSpec, e: Entity) {
    const of = part.poseOf;
    if (!of) return;
    const db = await loadItemDb();
    if (of.id.startsWith("t")) {
      const taunt = db.taunts.find((t) => String(t.id) === of.id.slice(1));
      if (!taunt) return;
      if (e.held?.id !== taunt.id) await promoDress(e, e.items.loadout, taunt, shotRegions(part), teamOf(part), part.hiddenRegions);
      playWeaponAnimation(e, taunt);
    } else {
      const seq = e.anim.info?.sequences.find((q) => q.name === of.id.slice(1));
      if (!seq) return;
      if (of.params) anim.applyHeld(e.actor, e.anim, [seq.name], of.params);
      else anim.select(e.actor, e.anim, seq.index);
    }
    await e.anim.pending;
    const pb = e.actor.playback, clip = pb.clip;
    if (!clip) return;
    pb.time = clip.frames > 1 ? ((clip.frames - 1) / clip.fps) * Math.max(0, Math.min(1, of.at)) : 0;
    pb.playing = false;
    e.actor.poseBones();
    replayed.set(e, e.anim.seqName);
  }

  /** What a character edited in 3D is posed from now: the source it was put back on, another sequence picked there, or nothing (a pose made by hand). */
  function poseSourceAfterEdit(part: ShotSpec, e: Entity): ShotSpec["poseOf"] {
    if (e.actor.isPosing || e.actor.holdsPose || !e.anim.seqName) return undefined;
    const pb = e.actor.playback, clip = pb.clip;
    // (the frame shown, not the time played: a taunt that has looped has played past its end, and its time would read as the last frame)
    const at = clip && clip.frames > 1 ? Math.max(0, Math.min(1, pb.frame() / (clip.frames - 1))) : 0;
    if (part.poseOf && replayed.get(e) === e.anim.seqName) return { ...part.poseOf, at };
    const seq = e.anim.info?.sequences.find((q) => q.name === e.anim.seqName);
    return seq && seq.frames > 1 ? { id: `s${seq.name}`, at } : undefined;
  }

  /** The promo shot being edited in the 3D view, and what to do when the board is shown again. */
  let promoEditing: { spec: ShotSpec; /** the characters edited: the shot's one, or a composition's all */ ents: Entity[]; done: (set: boolean) => void; bar: HTMLElement; locked: number[];
    /** a thumbnail's studio light shows in the view while it is edited: the view's own light and occlusion, to put back */ lightWas?: { light: LightState; ao: AoState };
    /** the scene's lights and effects as the edit began: changed by the edit, they become the shot's own */ envWas?: string;
    /** a line-up's camera, there while it is edited (and how it was, to tell whether it was moved) */ shotCamera?: { id: string; was: string } } | null = null;

  /**
   * The aim of a shot that looks through a camera, exactly: which way it looks (its Turn and Tilt), how it leans, and its framing held
   * (auto framing off), going round a point as far ahead of it as `center` is (where the board's Turn and Tilt turn it about).
   */
  function aimOfCamera(position: THREE.Vector3, quaternion: THREE.Quaternion, center: THREE.Vector3, fill: number): { yaw: number; pitch: number; roll?: number; frame: NonNullable<ShotSpec["frame"]>; holdFrame: true; panX?: number; panY?: number } {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();
    const back = forward.clone().negate();
    const upright = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), forward, new THREE.Vector3(0, 1, 0)));
    const lean = upright.invert().multiply(quaternion);
    const roll = ((((2 * Math.atan2(lean.z, lean.w) * 180) / Math.PI + 180) % 360) + 360) % 360 - 180;
    const ahead = center.clone().sub(position).dot(forward);
    const distance = ahead > 1 ? ahead : 100;
    return {
      yaw: (Math.atan2(back.x, back.z) * 180) / Math.PI,
      pitch: (Math.asin(Math.max(-1, Math.min(1, back.y))) * 180) / Math.PI,
      roll: Math.abs(roll) > 1e-3 ? roll : undefined,
      holdFrame: true,
      frame: { distance, target: position.clone().addScaledVector(forward, distance).toArray() as [number, number, number], fill },
      panX: undefined, panY: undefined,
    };
  }
  /** The middle of characters, at the height of their chests (what a camera aimed at them goes round). */
  const middleOf = (ents: Entity[]) => ents.reduce((m, e) => m.add(e.actor.offset), new THREE.Vector3()).divideScalar(Math.max(1, ents.length)).add(new THREE.Vector3(0, 40, 0));

  /**
   * A line-up's camera as the picture has it (the slot's frame, without the margin round it): its held framing, else the one it was last
   * taken with, else fitted to the characters as they stand.
   */
  function groupShotCamera(spec: ShotSpec, ents: Entity[]): THREE.PerspectiveCamera {
    const v = ensureViewer(), aspect = spec.w / spec.h, lens = spec.fov ?? PROMO_FOV, dir = shotDirection(spec);
    const held = spec.holdFrame && spec.frame ? { distance: spec.frame.distance, target: new THREE.Vector3(...spec.frame.target), fill: spec.frame.fill } : framedAt.get(spec);
    let cam: THREE.PerspectiveCamera;
    if (held) {
      cam = new THREE.PerspectiveCamera(lens, aspect, 0.1, 5000);
      cam.position.copy(held.target).addScaledVector(dir.clone().normalize(), (held.distance * held.fill) / spec.fill);
      cam.lookAt(held.target);
      cam.updateMatrixWorld(true);
      cam.userData.target = held.target.clone();
    } else cam = v.framingCamera(ents.map((x) => x.actor), dir, aspect, spec.fill, lens, spec.scaleDistance !== undefined ? spec.scaleDistance / spec.fill : undefined);
    const target = slideCamera(cam, aspect, lens, spec);
    cam.lookAt(target);
    if (held && spec.roll) cam.rotateZ((spec.roll * Math.PI) / 180);
    cam.updateMatrixWorld(true);
    return cam;
  }

  /** The temporary camera of a line-up edited in 3D: the picture's own, looked through (the view moving it), taken back when done. */
  function addShotCamera(spec: ShotSpec, ents: Entity[]): { id: string; was: string } | undefined {
    const rig = ensureViewer().cameras;
    const cam = groupShotCamera(spec, ents);
    const aspect = spec.w / spec.h;
    const data: SceneCamera = {
      id: crypto.randomUUID(), name: "Shot camera", position: cam.position.toArray() as [number, number, number], quaternion: cam.quaternion.toArray() as [number, number, number, number],
      fov: spec.fov ?? PROMO_FOV, ratio: nearestRatio(aspect), height: 1080, aspect, navigateView: true,
    };
    rig.insert(data, rig.cameras.length);
    rig.view(data.id);
    return { id: data.id, was: JSON.stringify([data.position, data.quaternion, data.fov]) };
  }

  /**
   * Puts the view's camera where the shot's is: the view has the picture's lens (as tall a view as the picture's, whatever the shape of the
   * view) and stands where the picture's frame, whole, fits in it: as far as the picture's camera, or farther when the view is narrower than
   * the picture.
   */
  function frameEditView(spec: ShotSpec, ents: Entity[]) {
    const v = ensureViewer();
    const aspect = Math.max(0.1, v.camera.aspect);
    const lens = spec.fov ?? PROMO_FOV;
    v.setFov((2 * Math.atan(Math.tan((lens * Math.PI) / 360) * aspect) * 180) / Math.PI);
    const cam = v.framingCamera(ents.map((x) => x.actor), shotDirection(spec), spec.w / spec.h, spec.fill, lens, spec.scaleDistance !== undefined ? spec.scaleDistance / spec.fill : undefined, spec.group ? undefined : focusBounds(ents[0], spec));
    const target = slideCamera(cam, spec.w / spec.h, lens, spec);
    const away = cam.position.clone().sub(target).multiplyScalar(Math.max(1, spec.w / spec.h / aspect));
    v.restoreCamera(target.clone().add(away).toArray() as [number, number, number], target.toArray() as [number, number, number]);
  }

  /** Opens a shot's character in the 3D view as the shot has it (see BoardHost.editIn3D). */
  function editShotIn3D(spec: ShotSpec): Promise<boolean> {
    return inPromoScene(async () => {
      const ents = spec.group ? await dressGroup(spec) : [await dressForShot(spec)];
      for (const [i, x] of ents.entries()) await replayPose(spec.group ? spec.group[i] : spec, x);
      const e = ents[0];
      // the slider of the row's spacing shows how far apart they stand
      if (spec.group && ents.length > 1) {
        const gap = Math.round(Math.min(+els.entities.spacing.max, Math.max(+els.entities.spacing.min, Math.abs(ents[1].actor.offset.x - ents[0].actor.offset.x))));
        els.entities.spacing.value = String(gap);
        const out = els.entities.spacing.parentElement?.querySelector("output");
        if (out) out.textContent = String(gap);
        ensureViewer().setSpacing(gap);
      }
      useEnv(envFor(spec)); // its own lights and effects, to change
      if (activeTab) showPromoTab(activeTab); // its scene is in the strip while it is edited
      syncStaleUi(); // the panels show this character before anything reads them back
      const v = ensureViewer();
      selectEntity(e);
      v.select(e.actor);
      restoreUi(e);
      renderEntities();
      return ents;
    }).then((ents) => new Promise<boolean>((resolve) => {
      const bar = document.createElement("div");
      bar.className = "promoEditBar";
      bar.innerHTML = `<span class="promoEditNote">${spec.group ? "Editing a line-up: click a character to change anything about it (weapon, pose, cosmetics, where it stands). You look through the picture's camera (Shot camera): moving the view moves it; leave it to move about freely. The promoted item stays on." : "Editing a promo shot: change anything about this character (weapon, pose, cosmetics), and the angle of the view. The promoted item stays on."}</span><button class="promoEditCancel">Cancel</button><button class="primary promoEditDone">Back to the promo board</button>`;
      document.getElementById("canvasWrap")?.appendChild(bar);
      // the promoted items it wears stay on (a line-up's one, a main picture's set)
      const locked = spec.loadout.map((x) => x.item).filter((id) => promo().ids.has(id) || id === spec.reroll?.item);
      // a thumbnail is seen in its studio light (the rig turning with the view, which is the shot's camera) and with its occlusion
      let lightWas: { light: LightState; ao: AoState } | undefined;
      if (spec.studio?.on) {
        const v = ensureViewer(), studio = parseStudio(spec.studio);
        lightWas = { light: v.getLight(), ao: v.getAo() };
        v.setLight(studioLightState(studio));
        v.setAo(studioAo(studio));
      }
      promoEditing = { spec, ents, done: resolve, bar, locked, lightWas, envWas: JSON.stringify(currentEnv()) };
      const ed = promoEditing;
      (bar.querySelector(".promoEditDone") as HTMLButtonElement).onclick = () => finishShotEdit(true);
      (bar.querySelector(".promoEditCancel") as HTMLButtonElement).onclick = () => finishShotEdit(false);
      hideBoardTab(); // the role's scene shows, in the board's place
      // the view looks at it as the shot does, once the view shows (its shape is its own then): a line-up through its camera
      void nextFrames().then(() => {
        if (promoEditing !== ed) return;
        if (spec.group) ed.shotCamera = addShotCamera(spec, ents);
        else frameEditView(spec, ents);
      });
    }));
  }

  /**
   * Ends editing a promo shot in 3D: with `set`, the shot takes the character as it is now and the view's angle; then the board
   * (`backToBoard` false: the scene is being left for another, the view stays).
   */
  function finishShotEdit(set: boolean, backToBoard = true) {
    const ed = promoEditing;
    if (!ed) return;
    promoEditing = null;
    ed.bar.remove();
    // the shot camera of a line-up: as it is now, then gone (it was only there to be edited)
    const rig = viewer?.cameras;
    const shotCam = ed.shotCamera && rig?.cameras.find((c) => c.id === ed.shotCamera!.id);
    const camMoved = !!shotCam && JSON.stringify([shotCam.position, shotCam.quaternion, shotCam.fov]) !== ed.shotCamera!.was;
    const shotCamData = shotCam ? structuredClone(shotCam) : null;
    if (ed.shotCamera) rig?.remove(ed.shotCamera.id);
    // the lights and effects changed while it was edited: this shot's own from now on (no other shot of the scene gets them); a thumbnail
    // in its studio light keeps only the effects (the light in the view is the studio's)
    if (set && ed.envWas !== undefined) {
      const now = currentEnv();
      if (JSON.stringify(now) !== ed.envWas) {
        const was = JSON.parse(ed.envWas) as ShotEnv;
        ed.spec.env = ed.lightWas ? { ...was, light: structuredClone(ed.lightWas.light), post: now.post } : now;
      }
    }
    if (ed.lightWas) { ensureViewer().setLight(ed.lightWas.light); ensureViewer().setAo(ed.lightWas.ao); }
    viewer?.setFov(+els.fov.value); // the view's own lens again
    hidePromoTab(promo().roles.get(ed.spec.role));
    const { spec, ents } = ed;
    // characters added in the view, or taken out: the shot becomes a composition of those there now (or a shot of the one left)
    const live = entities.filter((x) => !isBuildingCls(x.cls));
    if (set && live.length && (live.length !== ents.length || live.some((x) => !ents.includes(x)))) {
      regroupShot(spec, ents, live);
      if (shotCamData && spec.group) takeShotCamera(spec, shotCamData, live);
    } else if (set && ents.every((e) => entities.includes(e))) {
      if (selected && ents.includes(selected)) saveUi(selected);
      // a composition takes each of its characters, a shot its one
      for (const [i, e] of ents.entries()) {
        const part = spec.group ? spec.group[i] : spec;
        takePart(part, e);
        if (spec.group) {
          promo().dressed.set(part.role, dressKey(part));
          part.place = { x: e.actor.offset.x, y: e.actor.offset.y, z: e.actor.offset.z, yaw: e.actor.yaw };
        }
      }
      // the angle the view looks from (a line-up's camera is the picture's own: moving about it in the view only looks)
      if (!spec.group) {
        const v = ensureViewer();
        const cam = v.getCamera();
        const d = new THREE.Vector3(...cam.position).sub(new THREE.Vector3(...cam.target)).normalize();
        // (a character's shot is taken from the front with the character turned: its Turn is the angle between the two)
        spec.yaw = Math.round((Math.atan2(d.x, d.z) * 180) / Math.PI - (ents[0].actor.yaw * 180) / Math.PI);
        spec.yaw = ((((spec.yaw + 180) % 360) + 360) % 360) - 180;
        spec.pitch = Math.round((Math.asin(Math.max(-1, Math.min(1, d.y))) * 180) / Math.PI);
      }
      if (spec.group && shotCamData && camMoved) takeShotCamera(spec, shotCamData, ents);
      promo().dressed.set(spec.role, dressKey(spec)); // it already is as the spec says
    } else {
      // what was changed in the view is not the shot: it is dressed (and, in a composition, stands) again from its spec
      for (const part of spec.group ?? [spec]) promo().dressed.delete(part.role);
      promo().laidOut.delete(spec.role);
    }
    if (backToBoard && session?.board) showBoardTab(session.board);
    ed.done(set);
  }

  /** A line-up takes its camera as edited in 3D: where it stands, where it looks, how it leans and its lens (the slot keeps its shape). */
  function takeShotCamera(spec: ShotSpec, cam: SceneCamera, ents: Entity[]) {
    Object.assign(spec, aimOfCamera(new THREE.Vector3(...cam.position), new THREE.Quaternion(...cam.quaternion), middleOf(ents), spec.fill), { fov: cam.fov });
    delete spec.scaleDistance;
  }

  /** A character of a shot as it is in the view now: its class, team, loadout, weapon, bodygroups, pose and face. */
  /** The parts of a character's body hidden by hand: those a shot of it would show (`regions`, or all of it) that are not shown now. */
  function hiddenRegionsOf(e: Entity, regions: string[] | null): string[] | undefined {
    const all = e.actor.bodyGroups.map((g) => g.id), now = e.actor.visibleRegions;
    const hidden = now.has("*") ? [] : (regions ?? all).filter((id) => id !== "*" && all.includes(id) && !now.has(id));
    return hidden.length ? hidden : undefined;
  }

  /** What was done to a character by hand in 3D that a shot of it keeps: the triangles hidden (body, items), a Spy's smoke on or off. */
  function keepHandMade(part: ShotSpec, e: Entity) {
    part.bodyTris = e.actor.handMaskState;
    part.itemTris = e.actor.itemMaskState;
    part.cig = gameClassOf(e.cls) === "spy" ? !!e.actor.conditions.cig : undefined;
  }

  /** The war paint of the weapon a character holds, as a shot keeps it (none: undefined). */
  function warPaintSpecOf(e: Entity): ShotSpec["warPaint"] {
    const p = e.held ? e.warPaints?.get(e.held.id) : undefined;
    return e.held && p ? { weapon: e.held.id, kit: p.kit, wear: p.wear, seed: p.seed } : undefined;
  }

  function takePart(part: ShotSpec, e: Entity) {
    const game = gameClassOf(e.cls);
    part.loadout = e.items.loadout.filter((x) => itemUsableBy(x.item, game)).map((x) => ({ item: x.item.id, name: x.item.displayName, paintable: x.item.paintable, paint: x.paint?.id ?? null, style: x.style, ...(x.hidden ? { hidden: true } : {}), ...(x.pose ? { pose: x.pose } : {}) }));
    part.weapon = e.held?.id ?? null;
    part.warPaint = warPaintSpecOf(e);
    part.festive = e.held && e.festive?.has(e.held.id) ? e.held.id : undefined;
    part.team = e.team;
    part.cls = e.cls === promo().cls ? undefined : e.cls; // a class picked in 3D
    part.bodygroups = e.bodyManual.size ? Object.fromEntries(e.bodyManual) : undefined;
    // the unusual effects given to it (a hat's, a taunt's, a weapon's), kept with the shot
    const u = e.unusuals;
    part.unusuals = u.silver || u.arctic || u.hatEffect || u.tauntEffect ? { ...u } : undefined;
    part.weaponUnusuals = e.weaponUnusuals?.size ? Object.fromEntries(e.weaponUnusuals) : undefined;
    part.hiddenRegions = hiddenRegionsOf(e, part.regions);
    keepHandMade(part, e);
    // the pose it shows now: a custom one, or the frame of what it plays (and that, as its source: the board's Pose list and timeline)
    part.poseOf = poseSourceAfterEdit(part, e);
    if (e.actor.isPosing) e.actor.endPose(true);
    const pose = e.actor.snapshotCustomPose() ?? e.actor.snapshotPose();
    part.pose = pose ? { pos: Array.from(pose.pos), quat: Array.from(pose.quat), scale: pose.scale ? Array.from(pose.scale) : undefined } : undefined;
    part.flex = currentFace(e);
    part.eyesFollow = e.actor.followsCamera;
  }

  /**
   * A shot edited in 3D with characters added or taken out: it becomes a composition of the characters there now, each standing where it
   * was put and seen from the view's angle; or, with one left, a shot of that one alone. The scene it was edited in goes back to as many
   * characters as its own shots have.
   */
  function regroupShot(spec: ShotSpec, ents: Entity[], live: Entity[]) {
    if (selected && live.includes(selected)) saveUi(selected);
    const cam = ensureViewer().getCamera();
    const d = new THREE.Vector3(...cam.position).sub(new THREE.Vector3(...cam.target)).normalize();
    const turn = (deg: number) => Math.round(((((deg + 180) % 360) + 360) % 360) - 180);
    const viewYaw = (Math.atan2(d.x, d.z) * 180) / Math.PI;
    const pitch = Math.round((Math.asin(Math.max(-1, Math.min(1, d.y))) * 180) / Math.PI);
    const was = spec.group ?? [spec];
    const parts = live.map((e): ShotSpec => {
      const k = ents.indexOf(e);
      const part: ShotSpec = k >= 0 ? structuredClone(was[k]) : { role: 0, loadout: [], weapon: null, regions: null, yaw: 0, pitch: 0, fill: 1, w: 1, h: 1 };
      takePart(part, e);
      part.place = { x: e.actor.offset.x, y: e.actor.offset.y, z: e.actor.offset.z, yaw: e.actor.yaw };
      return part;
    });
    for (const part of was) promo().dressed.delete(part.role);
    promo().dressed.delete(spec.role);
    promo().laidOut.delete(spec.role);
    // (the edited scene of a lone shot keeps its one character: the others added there were for this shot)
    if (!spec.group) {
      const v = ensureViewer();
      const keep = live.find((x) => ents.includes(x)) ?? live[0];
      for (const x of [...entities]) if (x !== keep && !isBuildingCls(x.cls)) { v.removeActor(x.actor); entities.splice(entities.indexOf(x), 1); }
      if (selected && !entities.includes(selected)) selected = keep;
    }
    const s = spec as Partial<ShotSpec>;
    delete s.frame; delete s.holdFrame; delete s.focus; delete s.scaleDistance;
    if (parts.length === 1) {
      // a shot of the one left: its camera at the front, the character turned by the angle it was seen from
      const part = parts[0], e = live[0];
      delete s.group; delete s.spacing;
      Object.assign(spec, part, { w: spec.w, h: spec.h, fill: spec.fill, fov: spec.fov, effects: spec.effects, studio: spec.studio, particles: spec.particles });
      delete s.place; delete s.turn;
      spec.role = teamOf(part);
      spec.yaw = turn(viewYaw - (e.actor.yaw * 180) / Math.PI);
      spec.pitch = pitch;
      return;
    }
    spec.group = parts.map((part, i) => ({ ...part, role: GROUP_FIRST_ROLE + i, yaw: 0, pitch: 0, w: 1, h: 1, turn: 0 }));
    for (const part of spec.group) promo().dressed.delete(part.role);
    promo().laidOut.delete(GROUP_ROLE);
    spec.role = GROUP_ROLE;
    spec.loadout = [];
    spec.weapon = null;
    spec.regions = null;
    spec.yaw = turn(viewYaw);
    spec.pitch = pitch;
    spec.fov ??= 25;
    for (const k of ["pose", "poseOf", "flex", "eyesFollow", "bodygroups", "cls", "team", "place", "turn"] as const) delete s[k];
  }

  /** Takes a shot as its spec says, on its character of the open promo scene. */
  /** Takes a shot as its spec says; `live` (a step of a drag): quick and at half size, taken again in full once it is let go. */
  async function takeShot(spec: ShotSpec, live = false): Promise<HTMLCanvasElement> {
    const e = spec.group ? await dressGroup(spec) : await dressForShot(spec);
    // its particle effects at a moment of their own (a shot made before this had none: it gets one now)
    spec.particles ??= { seed: Math.floor(Math.random() * 0x7fffffff), time: 2 };
    // a larger rendering of the same framing (the same aspect and camera): the layer draws it at the same size, sharper
    const res = (spec.resolution ?? 1) * (live ? 0.5 : 1);
    // (an item shown alone casts no shadow: it would float over one)
    spec.effects ??= structuredClone(boardShotEffects());
    // its scene's lights and effects: its own (changed when it was edited), else the scene's as it was made with the board's look
    useEnv(envFor(spec));
    // (nor does a shot whose own shadow is off: one that fades out, say)
    const effects = spec.effects && (shotRegions(spec) || spec.noShadow) ? { ...spec.effects, shadow: { ...spec.effects.shadow, on: false } } : spec.effects;
    // (a drag's step keeps the framing the shot last had, as the camera window does: not fitted again, nor measured)
    return promoShot(e, shotDirection(spec), Math.round(spec.w * res), Math.round(spec.h * res), spec.fill, spec.scaleDistance, spec, true, effects, Array.isArray(e) || live ? undefined : focusBounds(e, spec), live, live);
  }

  /** The open scene's lights and effects, as a shot keeps them. */
  function currentEnv(): ShotEnv {
    const v = ensureViewer();
    return structuredClone({ light: v.getLight(), pointLight: v.getPointLight(), post: capturePost() as Record<string, unknown> });
  }
  /** The lights and effects of the scene you look at in the 3D view (while a promo scene is open, the one you came from). */
  function viewEnv(): ShotEnv {
    const home = isPromoTab(activeTab) ? promoHome?.scene : null;
    if (!home) return currentEnv();
    return structuredClone({ light: home.light, pointLight: home.pointLight, post: viewPost() });
  }
  /** Each promo scene's lights and effects as it was made (what a shot without its own has). */
  const baseEnv = new WeakMap<SceneTab, ShotEnv>();
  /** The lights and effects a shot is taken in (its scene is the open one): its own, else its scene's first ones, with the board's look. */
  function envFor(spec: ShotSpec): ShotEnv | null {
    return envOf(spec, activeTab);
  }
  /** The lights and effects a shot is taken in, its scene being `tab` (see {@link envFor}). */
  function envOf(spec: ShotSpec, tab: SceneTab | null | undefined): ShotEnv | null {
    if (spec.env) return spec.env;
    const base = tab ? baseEnv.get(tab) : undefined;
    const look = spec.effects?.look ? spec.effects.post : undefined;
    if (!base) return look ? { ...currentEnv(), post: look } : null;
    return look ? { ...base, post: look } : base;
  }
  /** The open scene has these lights and effects (changed only where they differ: a shot after another of the same scene costs nothing). */
  function useEnv(env: ShotEnv | null) {
    if (!env) return;
    const now = currentEnv();
    if (JSON.stringify(now.light) !== JSON.stringify(env.light) || JSON.stringify(now.pointLight) !== JSON.stringify(env.pointLight)) {
      applyLights(structuredClone(env.light) as LightState, structuredClone(env.pointLight) as PointLightState);
    }
    if (JSON.stringify(now.post) !== JSON.stringify({ ...now.post, ...env.post })) setPostItems(postItemsOf(structuredClone(env.post) as PostSource));
  }

  /** The effects of the scene you look at in the 3D view (while a shot is taken, the scene you came from). */
  function viewPost(): Record<string, unknown> {
    const home = isPromoTab(activeTab) ? promoHome?.scene : null;
    if (!home) return capturePost();
    const { shadows, fogs, rimLights, aos, shadow, fog, rimLight, ao, look } = home;
    return structuredClone({ shadows, fogs, rimLights, aos, shadow, fog, rimLight, ao, look }) as Record<string, unknown>;
  }

  /**
   * Gives shots one scale: each is measured (how far its camera stands to frame it), and all take the farthest, so every character is
   * as large as the others and none is cut off.
   */
  async function sameScale(specs: ShotSpec[], byHeight = false) {
    for (const spec of specs) await measureShot(spec, byHeight);
    shareScale(specs);
  }

  /** How far each shot's camera stood to frame its character when it was measured (see {@link measureShot}). */
  const measured = new WeakMap<ShotSpec, number>();

  /**
   * Measures a shot: how far its camera stands to frame its character as the spec dresses and poses it (`byHeight`: only the height
   * counts, so a wide pose does not make the others small: it reaches past its slot instead). Done in the character's scene while it is
   * open for something else, so that {@link shareScale} needs no visit of its own.
   */
  async function measureShot(spec: ShotSpec, byHeight = false) {
    const e = spec.group ? await dressGroup(spec) : [await dressForShot(spec)];
    const v = ensureViewer();
    const aspect = (spec.w / spec.h) * (byHeight ? 6 : 1);
    const cam = v.framingCamera(e.map((x) => x.actor), shotDirection(spec), aspect, spec.fill);
    measured.set(spec, (cam.userData.distance as number) * spec.fill);
  }

  /** Gives measured shots one scale: all take the farthest camera, so every character is as large as the others and none is cut off. */
  function shareScale(specs: ShotSpec[]) {
    const far = Math.max(0, ...specs.map((s) => measured.get(s) ?? 0));
    for (const spec of specs) spec.scaleDistance = far;
  }

  /** Takes a paint chart as its spec says (1920 × 1080, transparent), the view's camera framing the item for the chart's square pictures. */
  async function takeChart(spec: ChartSpec): Promise<{ canvas: HTMLCanvasElement; cells: ChartCellRect[] }> {
    const db = await loadItemDb();
    const item = db.items.find((i) => i.id === spec.item);
    if (!item) throw new Error("the promo has no such item");
    const e = await roleEntity(spec);
    const o = (spec.options ??= structuredClone(DEFAULT_CHART)); // (a board made before the chart had settings)
    const worn: Equipped = { item, paint: null, style: spec.style };
    await dressForChart(spec);
    const v = ensureViewer();
    // framed on the item, not the character wearing it: turned, it stays in its cells (a chart of before starts over at the default zoom)
    if (spec.framed !== "item") { spec.framed = "item"; spec.fill = 0.9; spec.panX = 0; spec.panY = 0; }
    // the chart is drawn through the view's camera: it gets the promo's own field of view for the time, so it is the same every time it
    // is taken (the view's is the scene's, which the promo scene brings back when it is opened again)
    const aspect = o.cellAspect;
    const cam = v.framingCamera([e.actor], new THREE.Vector3(...aimDirection(spec)), aspect, spec.fill, PROMO_FOV, undefined, chartBounds(e, spec));
    const target = slideCamera(cam, aspect, PROMO_FOV, spec);
    v.restoreCamera(cam.position.toArray() as [number, number, number], target.toArray() as [number, number, number]);
    await bodyMasksLoaded();
    await nextFrames();
    const W = 1920, H = 1080;
    const unpainted = o.unpainted === "both" ? "both" : o.unpainted === true || o.unpainted === "red";
    const cells = (await paintCells(e, worn, unpainted, o.teams)).filter((c) => !o.removed.includes(c.label));
    const opts: PaintChartOpts = { cols: o.cols, gapX: o.gapX, gapY: o.gapY, padding: o.padding, align: o.align, background: null, width: W, height: H, cellAspect: o.cellAspect, cosmeticOnly: o.cosmeticOnly, fade: o.fade };
    // laid out at the picture's size, rendered at `resolution` times it (the layer draws it at the same size, sharper)
    const res = spec.resolution ?? 1;
    const RW = Math.round(W * res), RH = Math.round(H * res);
    const fov = v.camera.fov;
    v.camera.fov = PROMO_FOV;
    v.camera.updateProjectionMatrix();
    let image: ImageData;
    try {
      image = await withShotLight(spec.light, async () => v.renderPaintChart(e.actor, cells, opts, RW, RH, item.id));
    } finally {
      v.camera.fov = fov;
      v.camera.updateProjectionMatrix();
      v.releasePaintChart();
    }
    const chart = document.createElement("canvas");
    chart.width = RW;
    chart.height = RH;
    chart.getContext("2d")!.putImageData(image, 0, 0);
    // where each paint is, for the board to point at (to take one out)
    const layout = layoutChart(cells.length, o.cellAspect, { width: W, height: H, gapX: o.gapX, gapY: o.gapY, padding: o.padding, cols: o.cols, align: o.align });
    return { canvas: chart, cells: cells.map((c, i) => ({ label: c.label, x: layout.rects[i].x / W, y: layout.rects[i].y / H, w: layout.rects[i].w / W, h: layout.rects[i].h / H })) };
  }

  /** What a chart frames: its item (the whole character when it shows none of it, or for a chart made before). */
  function chartBounds(e: Entity, spec: ChartSpec): THREE.Box3 | undefined {
    if (spec.framed !== "item") return undefined;
    const box = ensureViewer().itemBounds(e.actor, spec.item);
    return box.isEmpty() ? undefined : box;
  }

  /** Dresses the promo scene's character of a chart in its item (unless it already is); the character. */
  async function dressForChart(spec: ChartSpec): Promise<Entity> {
    const db = await loadItemDb();
    const item = db.items.find((i) => i.id === spec.item);
    if (!item) throw new Error("the promo has no such item");
    const e = await roleEntity(spec);
    const regions = defaultBodyGroupsFor(e.cls, item.equipRegions);
    const dress = JSON.stringify([[[item.id, null, spec.style]], null, regions, spec.hiddenRegions ?? null, spec.bodyTris ?? null, spec.itemTris ?? null]);
    if (promo().dressed.get(spec.role) !== dress) {
      await promoDress(e, [{ item, paint: null, style: spec.style }], null, regions, 0, spec.hiddenRegions); // a chart is of RED (its cells say which team)
      // the triangles hidden by hand in 3D (Edit in 3D), of the wearer and of the item
      e.actor.setHandMaskState(spec.bodyTris);
      e.actor.setItemMaskState(spec.itemTris);
      promo().dressed.set(spec.role, dress);
    }
    return e;
  }

  /** A paint chart's item open in the 3D view, to hide parts of it or of its wearer (box, lasso, brush, body parts); null when none is. */
  let chartEditing: { spec: ChartSpec; e: Entity; bar: HTMLElement; done: (set: boolean) => void } | null = null;
  function editChartIn3D(spec: ChartSpec): Promise<boolean> {
    return inPromoScene(async () => {
      const e = await dressForChart(spec);
      if (activeTab) showPromoTab(activeTab);
      syncStaleUi();
      const v = ensureViewer();
      selectEntity(e);
      v.select(e.actor);
      restoreUi(e);
      renderEntities();
      return e;
    }).then((e) => new Promise<boolean>((resolve) => {
      const bar = document.createElement("div");
      bar.className = "promoEditBar";
      bar.innerHTML = `<span class="promoEditNote">Paint chart: hide parts of the item or its wearer.</span><button class="promoEditCancel">Cancel</button><button class="primary promoEditDone">Back to the promo board</button>`;
      document.getElementById("canvasWrap")?.appendChild(bar);
      chartEditing = { spec, e, bar, done: resolve };
      (bar.querySelector(".promoEditDone") as HTMLButtonElement).onclick = () => finishChartEdit(true);
      (bar.querySelector(".promoEditCancel") as HTMLButtonElement).onclick = () => finishChartEdit(false);
      hideBoardTab();
      void nextFrames().then(() => {
        const v = ensureViewer();
        const cam = v.framingCamera([e.actor], new THREE.Vector3(...aimDirection(spec)), v.camera.aspect, spec.fill, PROMO_FOV, undefined, chartBounds(e, spec));
        const target = slideCamera(cam, v.camera.aspect, PROMO_FOV, spec);
        v.restoreCamera(cam.position.toArray() as [number, number, number], target.toArray() as [number, number, number]);
      });
    }));
  }
  function finishChartEdit(set: boolean, backToBoard = true) {
    const ed = chartEditing;
    if (!ed) return;
    chartEditing = null;
    ed.bar.remove();
    const { spec, e } = ed;
    if (set && entities.includes(e)) {
      const item = e.items.loadout.find((x) => x.item.id === spec.item)?.item;
      spec.bodyTris = e.actor.handMaskState;
      spec.itemTris = e.actor.itemMaskState;
      spec.hiddenRegions = hiddenRegionsOf(e, item ? defaultBodyGroupsFor(e.cls, item.equipRegions) : null);
    }
    promo().dressed.delete(spec.role); // dressed again from the spec when the chart is taken
    hidePromoTab(promo().roles.get(spec.role));
    if (backToBoard && session?.board) showBoardTab(session.board);
    ed.done(set);
  }

  /** One thing at a time in the promo scene (a shot taken, a look through a camera): they dress its characters and move the view. */
  let promoBusy: Promise<unknown> = Promise.resolve();
  /** How many jobs wait for (or are in) the promo scene, and the timer that brings your scene back once none are left. */
  let promoJobs = 0, homeTimer = 0;
  function inPromoScene<T>(job: () => Promise<T>): Promise<T> {
    const mine = session; // the promo the caller works on (its board set it), kept for when the job runs
    promoJobs++;
    clearTimeout(homeTimer);
    const run = promoBusy.then(async () => {
      session = mine;
      promoQuiet = true;
      try {
        return await job();
      } finally {
        promoQuiet = false;
      }
    }).finally(() => {
      // a shot taken while no board is in front (one brought back at startup, a send from the view): once the promo work is done the 3D
      // view shows your scene again, not the promo's (whose view has no right-click menu and whose tab is hidden)
      if (--promoJobs === 0) homeTimer = window.setTimeout(() => {
        if (promoJobs || activeBoard || promoEditing) return;
        promoBusy = promoBusy.then(() => leavePromoScene()).catch(() => {});
      }, 400);
    });
    promoBusy = run.catch(() => {});
    return run;
  }

  /** A new random loadout for a line-up shot: its item kept, two others it can be worn with, unpainted. */
  async function rerollShot(spec: ShotSpec, on?: Entity) {
    if (spec.group) {
      const ents = await enterGroup(spec);
      for (const [i, child] of spec.group.entries()) {
        delete child.place;
        await rerollShot(child, ents[i]);
      }
      return;
    }
    if (!spec.reroll) return;
    const db = await loadItemDb();
    const e = on ?? await roleEntity(spec);
    const game = gameClassOf(e.cls);
    const conflicts = (a: ItemInfo, b: ItemInfo) => a.equipRegions.some((ra) => b.equipRegions.some((rb) => ra === rb || db.equipConflicts[ra]?.includes(rb) || db.equipConflicts[rb]?.includes(ra)));
    // the others are the game's own cosmetics; the item kept is in it too, a workshop one included (the set being promoted often is)
    const pool = db.items.filter((i) => i.slot !== "taunt" && (!i.workshop || i.id === spec.reroll!.item) && itemUsableBy(i, game) && itemModelFor(i, game) !== null && !(settings().hideRobotItems && isRobotOnlyItem(i)));
    const rules: LoadoutRule[] = [{ mode: "include", kind: "item", value: String(spec.reroll.item) }, { mode: "exclude", kind: "medal", value: "" }];
    const rolled = rollLoadout(pool, db.paints, conflicts, rules, { count: 3, paintChance: 0, styles: false, workshop: false });
    if ("items" in rolled) spec.loadout = rolled.items.map((x) => ({ item: x.item.id, name: x.item.displayName, paintable: x.item.paintable, paint: null, style: 0 }));
  }

  async function generatePromo(set: ItemInfo[], game: string, say: (text: string) => void, only?: "lineup"): Promise<string> {
    const mdl = CLASSES.find((c) => c[2] === game)?.[1];
    if (!mdl) return "No such class.";
    const db = await loadItemDb();
    // the class's stock weapon, held in its idle: the first of primary, secondary, melee it has
    const stock = db.weapons.filter((w) => w.baseItem && itemUsableBy(w, game));
    const weapon = ["primary", "secondary", "melee"].map((slot) => stock.find((w) => slotForClass(w, game) === slot)).find((w) => !!w) ?? null;
    say("Setting up the promo scenes…");
    // the pictures are taken in scene tabs of their own, one per character (made as the shots need them), kept to take shots again;
    // the scene you had comes back. The view is covered meanwhile: the scenes coming and going are not a thing to watch.
    const busy = document.createElement("div");
    busy.className = "dropBusy promoBusy";
    busy.setAttribute("role", "status");
    busy.innerHTML = '<div class="dropBusyCard"><span class="dropBusySpin"></span><span></span></div>';
    const busyText = busy.querySelector(".dropBusyCard > span:last-child") as HTMLElement;
    const tell = (text: string) => { busyText.textContent = `Generating the promo pictures… ${text}`; say(text); };
    document.body.appendChild(busy);
    let pictures: PromoPicture[] = [];
    const mine = newSession(set.map((i) => i.displayName).join(" · "), set.map((i) => i.id), mdl);
    sessions.add(mine);
    session = mine;
    let made = false;
    try {
      const home = activeTab;
      promoQuiet = true;
      try {
        pictures = await takePromo(set, mdl, game, tell, weapon, db, only);
      } finally {
        promoQuiet = false;
        promoHome = null;
        if (home && tabs.includes(home)) await switchTab(home);
        syncStaleUi();
      }
      // the board: a tab of the strip beside the scenes, shown in the view's place, and kept between runs
      if (!openBoard(mine, `Promo: ${set.map((i) => i.displayName).join(", ")}`, pictures, true)) return "There is nowhere to show the board.";
      made = true;
      scheduleSave(mine);
      return `${pictures.length} pictures are on the board.`;
    } finally {
      busy.remove();
      if (!made) void disposeSession(mine);
    }
  }

  /** Writing a board's pictures, and taking its shots again: each call is for the board's own promo. */
  const hostFor = (mine: PromoSession): BoardHost => {
    const h = promoBoardHost;
    const bound = {} as Record<string, unknown>;
    for (const k of Object.keys(h) as (keyof BoardHost)[]) bound[k] = (...args: unknown[]) => { session = mine; return (h[k] as (...a: unknown[]) => unknown)(...args); };
    return bound as unknown as BoardHost;
  };
  /**
   * A page as sharp as it is drawn at `k` times its size: each shot taken again large enough where its image is smaller than it is drawn
   * (its framing held: the same shot, more pixels), each text drawn again as large. Its other layers are as they are (a backdrop texture,
   * a picture from a file). The page itself is not changed; nothing is taken again when it is sharp enough already.
   */
  async function sharpPage(p: PromoPicture, k: number): Promise<PromoPicture> {
    const sharper = new Map<HTMLCanvasElement, HTMLCanvasElement>();
    for (const l of p.layers) {
      if (sharper.has(l.image) || l.hidden) continue;
      const r = layerRect(l), want = (r.w * k) / Math.max(1, l.image.width);
      if (want <= 1.05) continue;
      if (l.shot) {
        const copy = await stillCopy(l.shot);
        copy.resolution = Math.min(4, (l.shot.resolution ?? 1) * want);
        sharper.set(l.image, await inPromoScene(() => takeShot(copy)));
      } else if (l.text) {
        sharper.set(l.image, await renderText(l.text, (l.image.width / Math.max(1, l.box.w)) * want));
      }
    }
    return sharper.size ? { ...p, layers: p.layers.map((l) => (sharper.has(l.image) ? { ...l, image: sharper.get(l.image)! } : l)) } : p;
  }

  /** A copy of a shot that is taken exactly as it is now (its framing held: one fitted anew can come out a little different), to change. */
  async function stillCopy(spec: ShotSpec): Promise<ShotSpec> {
    const copy = structuredClone(spec);
    if (spec.holdFrame && spec.frame) return copy;
    if (!framedAt.get(spec)) await inPromoScene(() => takeShot(spec));
    const f = framedAt.get(spec);
    if (f) { copy.holdFrame = true; copy.frame = { distance: f.distance, target: f.target.toArray() as [number, number, number], fill: f.fill }; }
    return copy;
  }

  /** A picture made smaller to w × h, halving it while it is more than twice as large (each step a smooth one). */
  function shrinkCanvas(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
    let c = src;
    while (c.width / 2 >= w && c.height / 2 >= h) {
      const half = document.createElement("canvas");
      half.width = Math.round(c.width / 2);
      half.height = Math.round(c.height / 2);
      const hc = half.getContext("2d")!;
      hc.imageSmoothingQuality = "high";
      hc.drawImage(c, 0, 0, half.width, half.height);
      c = half;
    }
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const ctx = out.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(c, 0, 0, w, h);
    return out;
  }

  const promoBoardHost: BoardHost = {
    async exportAll(pictures, look, o, say) {
      const format = o.format;
      const testTo = (window as unknown as { __exportTo?: string }).__exportTo; // (a test's folder: no window asks)
      const sizeNameOf = (k: number) => EXPORT_SIZES.find(([s]) => Math.abs(s - k) < 1e-3)?.[1] ?? `×${k}`;
      // every picture in one Photoshop file (asks for the file), each as sharp as the size it is drawn at
      if (format === "psd-one") {
        const name = `${(pictures[0]?.name ?? "promo").replace(/[\\/:*?"<>|]+/g, "_")} (all).psd`;
        const path = testTo ? `${testTo}${testTo.includes("\\") ? "\\" : "/"}${name}` : await save({ title: "The promo Photoshop file", defaultPath: name, filters: [{ name: "Photoshop", extensions: ["psd"] }] });
        if (!path) return "Cancelled.";
        const pages: PromoPicture[] = [];
        let first: HTMLCanvasElement | undefined;
        for (const [i, p] of pictures.entries()) {
          say(`Drawing ${i + 1} of ${pictures.length}: ${p.name}…`);
          const page = await sharpPage(p, o.render);
          pages.push(page);
          if (i === 0 && o.render > o.out) {
            const drawn = document.createElement("canvas");
            renderPicture(drawn, page, look, o.render);
            first = shrinkCanvas(drawn, Math.round(p.w * o.out), Math.round(p.h * o.out));
          }
        }
        say("Writing the Photoshop file…");
        await writeBinaryFile(path, await boardPsd(pages, look, o.out, first));
        if (!testTo) void revealFile(path).catch(() => {});
        return `Saved ${pictures.length} pictures in one Photoshop file (${sizeNameOf(o.out)}${o.render > o.out ? `, drawn at ${sizeNameOf(o.render)}` : ""}), ${path}.`;
      }
      const picked = testTo ?? (await open({ directory: true, title: format === "psd" ? "Folder for the promo Photoshop files" : "Folder for the promo pictures" }));
      const dir = typeof picked === "string" ? picked : null;
      if (!dir) return "Cancelled.";
      const sep = dir.includes("\\") ? "\\" : "/";
      for (const [i, p] of pictures.entries()) {
        say(`Exporting ${i + 1} of ${pictures.length}: ${p.name}…`);
        // its shots and texts as sharp as the size it is drawn at, then drawn, and made smaller to the size of the file
        const page = await sharpPage(p, o.render);
        const w = Math.round(p.w * o.out), h = Math.round(p.h * o.out);
        let merged: HTMLCanvasElement | undefined;
        if (format !== "psd" || o.render > o.out) {
          const drawn = document.createElement("canvas");
          renderPicture(drawn, page, look, o.render);
          merged = drawn.width === w && drawn.height === h ? drawn : shrinkCanvas(drawn, w, h);
        }
        let bytes: Uint8Array;
        if (format === "psd") bytes = await picturePsd(page, look, o.out, merged);
        else {
          let out = merged!;
          if (format === "jpg") {
            // (a JPG has no transparency: the cut corners are black)
            const flat = document.createElement("canvas");
            flat.width = w;
            flat.height = h;
            const ctx = flat.getContext("2d")!;
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(out, 0, 0);
            out = flat;
          }
          const blob = await new Promise<Blob | null>((r) => out.toBlob(r, format === "jpg" ? "image/jpeg" : "image/png", 0.93));
          if (!blob) throw new Error(`could not encode ${p.name}`);
          bytes = new Uint8Array(await blob.arrayBuffer());
        }
        await writeBinaryFile(`${dir}${sep}${p.name}.${format}`, bytes);
      }
      // the board's settings beside them (no pixels): how each picture was made and changed, to make it again or learn from
      const board = {
        look,
        pictures: pictures.map((p) => ({
          item: p.item, name: p.name, kind: p.kind, w: p.w, h: p.h, backdrop: p.backdrop, strokeAt: p.strokeAt,
          layers: p.layers.map((l) => ({ name: l.name, box: l.box, scale: l.scale, dx: l.dx, dy: l.dy, rotation: l.rotation ?? 0, hidden: l.hidden, shared: l.shared, link: l.link, shot: l.shot ? { ...l.shot, pose: l.shot.pose ? "(bones)" : undefined } : undefined, chart: l.chart, text: l.text })),
        })),
      };
      await writeBinaryFile(`${dir}${sep}promo-board.json`, new TextEncoder().encode(JSON.stringify(board, null, 1)));
      if (!testTo) void revealFile(dir).catch(() => {}); // the folder, to look at what was made
      const size = EXPORT_SIZES.find(([k]) => Math.abs(k - o.out) < 1e-3)?.[1] ?? `×${o.out}`, drawnAt = EXPORT_SIZES.find(([k]) => Math.abs(k - o.render) < 1e-3)?.[1] ?? `×${o.render}`;
      return `Saved ${pictures.length} ${format === "psd" ? "Photoshop files" : format.toUpperCase()} (${size}${o.render > o.out ? `, drawn at ${drawnAt}` : ""}) to ${dir}.`;
    },
    viewLook: () => viewPost(),
    shotEnv: (spec) => {
      const env = envOf(spec, promo().roles.get(spec.role));
      return env ? structuredClone(env) : null;
    },
    retake: (l, live) => inPromoScene(async () => {
      // (a layer rasterized while its shot was being taken keeps its pixels: what was taken is dropped)
      const shot = l.shot, chart = l.chart;
      if (shot) {
        const image = await takeShot(shot, live);
        if (l.shot === shot) l.image = image;
      } else if (chart) {
        const taken = await takeChart(chart);
        if (l.chart === chart) { l.image = taken.canvas; l.cells = taken.cells; }
      }
    }),
    // a quick look through a layer's camera, small: the shot's slot, or one picture of a chart
    cameraView: (l, w, h, steady) => inPromoScene(async () => {
      if (l.shot) {
        const e = l.shot.group ? await dressGroup(l.shot) : await dressForShot(l.shot);
        // (held steady, its framing is the one it had: what a thumbnail frames is not measured again either)
        return promoShot(e, shotDirection(l.shot), w, h, l.shot.fill, l.shot.scaleDistance, l.shot, false, undefined, Array.isArray(e) || steady ? undefined : focusBounds(e, l.shot), true, steady);
      }
      const spec = l.chart!;
      const e = await dressForChart(spec);
      return promoShot(e, new THREE.Vector3(...aimDirection(spec)), w, h, spec.fill, undefined, spec, false, undefined, chartBounds(e, spec), false, steady);
    }),
    reroll: (spec) => inPromoScene(() => rerollShot(spec)),
    repose: (spec) => inPromoScene(() => (spec.focus !== undefined ? rollThumbnailPose(spec) : rollShotPose(spec))),
    framing: (spec, mode) => inPromoScene(() => setThumbnailFraming(spec, mode)),
    poses: (spec) => inPromoScene(async () => {
      const { taunts, sequences } = await shotPoses(spec);
      return { taunts: taunts.map((t) => ({ id: `t${t.id}`, label: t.displayName })).sort((a, b) => a.label.localeCompare(b.label)), sequences: sequences.map((q) => ({ id: `s${q.name}`, label: q.name })) };
    }),
    setPose: (spec, id, at) => inPromoScene(async () => { await poseShot(spec, id, at); }),
    bodygroups: (spec) => inPromoScene(async () => {
      const e = await dressForShot(spec);
      const parts = models.get(modelPath(e))?.bodyParts.filter((bp) => bp.models.length > 1) ?? [];
      return parts.map((bp) => {
        const key = bp.name.toLowerCase();
        const byItems = e.bodyItems[key] ?? e.bodyItems[bp.name];
        return { name: key, count: bp.models.length, byItems: byItems === undefined ? null : byItems };
      });
    }),
    editIn3D: (l) => (l.shot ? editShotIn3D(l.shot) : l.chart ? editChartIn3D(l.chart) : Promise.resolve(false)),
    paints: async () => (await loadItemDb()).paints.map((p) => ({ id: p.id, name: p.displayName })),
    itemName: async (id) => {
      const db = await loadItemDb();
      return [...db.weapons, ...db.taunts, ...db.items].find((i) => i.id === id)?.displayName ?? "";
    },
    lightDirection: viewLightDirection,
    changed: () => { if (session) scheduleSave(session); },
    newSet: () => els.capture.promo.click(),
    shotName: (spec) => shotName(spec),
    chartItems: async () => {
      const db = await loadItemDb();
      // what the characters of the open scenes wear (not the promo's own scenes)
      const worn = new Set<number>();
      for (const t of tabs) {
        if (t.board || isPromoTab(t)) continue;
        for (const en of t.scene?.entities ?? []) for (const w of en.loadout) worn.add(w.item);
      }
      const info = (i: ItemInfo) => ({ id: i.id, name: i.displayName, styles: i.styles.length > 1 ? i.styles.map((st, k) => st.name || `Style ${k + 1}`) : [] });
      return {
        scene: db.items.filter((i) => i.paintable && worn.has(i.id)).sort((a, b) => a.displayName.localeCompare(b.displayName)).map(info),
        workshop: db.items.filter((i) => i.paintable && i.workshop).sort(newestFirst).map(info),
      };
    },
    async paintAnimation(p, look, o, say) {
      const db = await loadItemDb();
      // the shots to paint: those wearing something paintable, each once (the instances of a shared shot are one image)
      const shots = new Map<HTMLCanvasElement, ShotSpec>();
      for (const l of p.layers) if (l.shot && !shots.has(l.image) && (l.shot.group ?? [l.shot]).some((c) => c.loadout.some((x) => x.paintable))) shots.set(l.image, l.shot);
      if (!shots.size) return "Nothing on this page can be painted.";
      // its pictures: unpainted first, then each paint; with the teams, each on RED then on BLU
      const teams: (0 | 1 | null)[] = o.teams ? [0, 1] : [null];
      const tag = (t: 0 | 1 | null) => (t === null ? "" : t ? " (BLU)" : " (RED)");
      const steps: { label: string; paint: number | null; team: 0 | 1 | null }[] = [];
      if (o.unpainted) for (const t of teams) steps.push({ label: `Unpainted${tag(t)}`, paint: null, team: t });
      // (only the team paints have a BLU picture: the others look the same on either team, so are shown once, on the page's own team)
      for (const paint of db.paints) {
        const teamPaint = paint.rgb2 != null && paint.rgb2 !== paint.rgb;
        for (const t of teamPaint ? teams : [null]) steps.push({ label: `${paint.displayName}${tag(t)}`, paint: paint.id, team: t });
      }
      const slug = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "page";
      const base = `${slug(p.item ?? p.name)}_paints`;
      let path = "", dir = "";
      // (dev builds: a test names where it goes, the save window is not opened)
      const testTo = import.meta.env.DEV ? (window as unknown as { __paintAnimTo?: string }).__paintAnimTo : undefined;
      if (testTo) { if (o.format === "png") dir = testTo; else path = testTo; } else if (o.format === "png") {
        const picked = await open({ directory: true, title: "Folder for the paint pictures" });
        if (typeof picked !== "string") return "Cancelled.";
        dir = picked.replace(/[\\/]+$/, "");
      } else {
        const picked = await save({ defaultPath: `${base}.${o.format}`, filters: [o.format === "gif" ? { name: "GIF", extensions: ["gif"] } : { name: "MP4 video", extensions: ["mp4"] }] });
        if (!picked) return "Cancelled.";
        path = picked;
      }
      const sep = dir.includes("\\") ? "\\" : "/";
      const w = Math.max(2, Math.round(p.w * o.scale) & ~1), h = Math.max(2, Math.round(p.h * o.scale) & ~1);
      const writer = await createStillsWriter(o.format, w, h, o.hold, (i, png) => writeBinaryFile(`${dir}${sep}${base}_${String(i + 1).padStart(3, "0")}_${slug(steps[i].label)}.png`, png),
        { maxBytes: o.format === "gif" && o.fit2mb ? 2_000_000 : undefined, say });
      const drawn = document.createElement("canvas"), frame = document.createElement("canvas");
      let fileSize = 0;
      frame.width = w;
      frame.height = h;
      try {
        // every paint seen alike: each shot keeps the framing it has now (one fitted anew would shift a little with each paint)
        const framing = new Map<ShotSpec, ShotSpec["frame"]>();
        for (const spec of shots.values()) {
          if (spec.holdFrame && spec.frame) continue;
          if (!framedAt.get(spec)) await inPromoScene(() => takeShot(spec));
          const f = framedAt.get(spec);
          if (f) framing.set(spec, { distance: f.distance, target: f.target.toArray() as [number, number, number], fill: f.fill });
        }
        for (const [i, step] of steps.entries()) {
          say(`Paint animation: ${i + 1} of ${steps.length}, ${step.label}…`);
          const images = new Map<HTMLCanvasElement, HTMLCanvasElement>();
          for (const [image, spec] of shots) {
            const copy = structuredClone(spec);
            const f = framing.get(spec);
            if (f) { copy.holdFrame = true; copy.frame = f; }
            // everything paintable its characters wear in this paint; with the teams, the characters in this team's skin
            for (const part of copy.group ?? [copy]) {
              part.loadout = part.loadout.map((x) => (x.paintable ? { ...x, paint: step.paint } : x));
              if (step.team !== null) part.team = step.team;
            }
            images.set(image, await inPromoScene(() => takeShot(copy)));
          }
          const page: PromoPicture = { ...p, layers: p.layers.map((l) => (images.has(l.image) ? { ...l, image: images.get(l.image)! } : l)) };
          renderPicture(drawn, page, look, o.scale);
          const ctx = frame.getContext("2d")!;
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(drawn, 0, 0);
          await writer.add(frame);
        }
        say("Paint animation: encoding…");
        await new Promise((r) => setTimeout(r, 20));
        const bytes = await writer.finish();
        fileSize = bytes.length;
        if (o.format !== "png") await writeBinaryFile(path, bytes);
      } finally {
        writer.close();
      }
      if (!testTo) void revealFile(o.format === "png" ? dir : path).catch(() => {});
      return o.format === "png"
        ? `Saved ${steps.length} paint pictures (${w} × ${h}) to ${dir}.`
        : `Saved the paint animation (${steps.length} paints, ${writer.made.width} × ${writer.made.height}, ${(fileSize / 1e6).toFixed(2)} MB${writer.made.note ? `; to fit 2 MB: ${writer.made.note}` : ""}): ${path}`;
    },
    newChart: (itemId, style) => inPromoScene(async () => {
      const db = await loadItemDb();
      const item = db.items.find((i) => i.id === itemId);
      if (!item) throw new Error("no such item");
      // worn by the board's class when it can be, else by the first class that can wear it
      const board = promo().cls;
      const mdl = itemUsableBy(item, gameClassOf(board)) ? board : CLASSES.find(([, m]) => !isBuildingCls(m) && itemUsableBy(item, gameClassOf(m)))?.[1];
      if (!mdl) throw new Error(`no class can wear ${item.displayName}`);
      const spec: ChartSpec = { role: 2, cls: mdl === board ? undefined : mdl, item: item.id, style, yaw: 24, pitch: 13, fill: 0.9, options: structuredClone(DEFAULT_CHART) };
      const taken = await takeChart(spec);
      return { layer: { ...layer("Paints", taken.canvas, 0, 0, 1920, 1080), chart: spec, cells: taken.cells }, item: item.displayName };
    }),
    classes: () => CLASSES.filter(([, mdl]) => !isBuildingCls(mdl)).map(([label, mdl]) => ({ label, cls: mdl })),
    boardClass: () => promo().cls,
    newShot: (chars, x, y, w, h) => inPromoScene(async () => {
      const db = await loadItemDb();
      const character = (c: { cls: string; team: 0 | 1 }, role: number): ShotSpec => {
        const weapon = stockWeapon(db, gameClassOf(c.cls));
        return { role, cls: c.cls === promo().cls ? undefined : c.cls, team: c.team, loadout: [], weapon: weapon?.id ?? null, regions: null, yaw: c.team ? -37 : 22, pitch: 0, fov: 25, fill: 1, w: Math.round(w), h: Math.round(h), randomPose: true };
      };
      let spec: ShotSpec;
      if (chars.length === 1) {
        spec = character(chars[0], chars[0].team);
      } else {
        // one scene: they stand in a row, turned a little toward the middle, the camera in front
        const turns = chars.length === 2 ? [8, -8] : chars.length === 3 ? [10, 0, -10] : LINEUP_TURN;
        // (the row's first stands at the right of the picture: the list, read left to right, is the picture's order)
        const group = [...chars].reverse().map((c, i) => ({ ...character(c, GROUP_FIRST_ROLE + i), yaw: 0, pitch: 0, w: 1, h: 1, turn: turns[i] ?? 0 }));
        spec = { role: GROUP_ROLE, loadout: [], weapon: null, regions: null, yaw: 0, pitch: 0, fov: 25, fill: 1, w: Math.round(w), h: Math.round(h), group, randomPose: true };
      }
      const l: PromoLayer = { ...layer(shotName(spec), await takeShot(spec), ...marginBox(x, y, w, h)), shot: spec };
      measureContent(l);
      return l;
    }),
  };

  /** A hand-made shot's name: its class and team, or a group's classes as the picture has them, left to right. */
  function shotName(spec: ShotSpec): string {
    const label = (c: ShotSpec) => CLASSES.find(([, mdl]) => mdl === clsOf(c))?.[0] ?? clsOf(c);
    return spec.group ? [...spec.group].reverse().map(label).join(", ") : `${label(spec)} (${teamOf(spec) ? "BLU" : "RED"})`;
  }

  /** The class's stock weapon, held in its idle: the first of primary, secondary, melee it has. */
  function stockWeapon(db: Awaited<ReturnType<typeof loadItemDb>>, game: string) {
    const stock = db.weapons.filter((w) => w.baseItem && itemUsableBy(w, game));
    return ["primary", "secondary", "melee"].map((slot) => stock.find((w) => slotForClass(w, game) === slot)).find((w) => !!w) ?? null;
  }

  /** A board of one blank page (the board's backdrop and border, nothing on it), for the selected character's class, to fill by hand. */
  function newBlankBoard(show = true): PromoSession | null {
    const cls = selected && !isBuildingCls(selected.cls) ? selected.cls : DEFAULT_CLASS;
    const mine = newSession("Custom board", [], cls);
    sessions.add(mine);
    const pictures: PromoPicture[] = [{ name: "Page_1", kind: "Page 1", w: 1920, h: 1080, layers: [], texts: [], backdrop: null }];
    if (!openBoard(mine, "Promo: Custom board", pictures, show)) { sessions.delete(mine); return null; }
    scheduleSave(mine);
    return mine;
  }

  // --- sending what the 3D view shows to a board ----------------------------------------------------------------------------------------

  /** The characters a send to a board takes: the selected ones (not the buildings and props, which a shot cannot hold; nor the hidden). */
  function sendTargets(): Entity[] {
    if (nothingSelected) return [];
    const chosen = entities.filter((e) => multi.has(e.id));
    return (chosen.length ? chosen : selected ? [selected] : []).filter((e) => !isBuildingCls(e.cls) && !e.hidden);
  }

  /**
   * Characters of the 3D view as a shot of a board, a copy of them as they are now: each one's class, team, cosmetics (paints, styles),
   * weapon, bodygroups, pose (the frame it shows: its animation and the moment of it are kept as the pose's source), face and eyes; two
   * or more in one scene, each standing where it stands, seen from the view's angle through its lens.
   */
  function shotOfView(ents: Entity[]): { spec: ShotSpec; aspect?: number } {
    if (selected) saveUi(selected);
    const v = ensureViewer();
    const through = v.cameras.activeCamera;
    const cam = v.getCamera();
    const d = new THREE.Vector3(...cam.position).sub(new THREE.Vector3(...cam.target)).normalize();
    const turn = (deg: number) => Math.round(((((deg + 180) % 360) + 360) % 360) - 180);
    const viewYaw = (Math.atan2(d.x, d.z) * 180) / Math.PI;
    const pitch = Math.round((Math.asin(Math.max(-1, Math.min(1, d.y))) * 180) / Math.PI);
    const fov = Math.round(Math.max(10, Math.min(90, v.camera.fov)));
    const part = (e: Entity): ShotSpec => {
      const game = gameClassOf(e.cls);
      const p: ShotSpec = {
        role: 0, cls: e.cls, team: e.team, weapon: e.held?.id ?? null, warPaint: warPaintSpecOf(e), festive: e.held && e.festive?.has(e.held.id) ? e.held.id : undefined, regions: null, yaw: 0, pitch: 0, fill: 1, w: 1, h: 1,
        loadout: e.items.loadout.filter((x) => itemUsableBy(x.item, game)).map((x) => ({ item: x.item.id, name: x.item.displayName, paintable: x.item.paintable, paint: x.paint?.id ?? null, style: x.style, ...(x.hidden ? { hidden: true } : {}), ...(x.pose ? { pose: x.pose } : {}) })), // (an item hidden with its eye comes as a hidden model of the shot: Models shows it again)
      };
      if (e.bodyManual.size) p.bodygroups = Object.fromEntries(e.bodyManual);
      p.hiddenRegions = hiddenRegionsOf(e, null); // (the parts of the body hidden in the view: a head alone, say)
      keepHandMade(p, e);
      p.poseOf = poseSourceAfterEdit(p, e);
      const pose = e.actor.snapshotCustomPose() ?? e.actor.snapshotPose();
      if (pose) p.pose = { pos: Array.from(pose.pos), quat: Array.from(pose.quat), scale: pose.scale ? Array.from(pose.scale) : undefined };
      p.flex = currentFace(e);
      p.eyesFollow = e.actor.followsCamera;
      return p;
    };
    const group = () => ents.map((e, i): ShotSpec => ({ ...part(e), role: GROUP_FIRST_ROLE + i, turn: 0, place: { x: e.actor.offset.x, y: e.actor.offset.y, z: e.actor.offset.z, yaw: e.actor.yaw } }));
    if (through) {
      // seen through a camera: the shot is that camera's (where it stands and looks, how it leans, its lens), its slot shaped as its frame,
      // the characters standing where they stand (one alone too)
      const size = cameraSize(through);
      const aim = aimOfCamera(new THREE.Vector3(...through.position), new THREE.Quaternion(...through.quaternion), middleOf(ents), 1);
      return { spec: { role: GROUP_ROLE, loadout: [], weapon: null, regions: null, fill: 1, w: 1, h: 1, ...aim, fov: through.fov, group: group() }, aspect: size.w / size.h };
    }
    if (ents.length === 1) {
      // one alone: its camera at the front, the character turned by the angle the view sees it from
      const e = ents[0], p = part(e);
      return { spec: { ...p, role: teamOf(p), yaw: turn(viewYaw - (e.actor.yaw * 180) / Math.PI), pitch, fov, fill: 0.95 } };
    }
    return { spec: { role: GROUP_ROLE, loadout: [], weapon: null, regions: null, yaw: turn(viewYaw), pitch, fov, fill: 1, w: 1, h: 1, group: group() } };
  }

  /** Sends the selected characters to a board (a new one with `target` null) as a new shot on the picture it shows, and shows the board. */
  async function sendToBoard(target: PromoSession | null) {
    const ents = sendTargets();
    if (!ents.length) return;
    const { spec, aspect: camAspect } = shotOfView(ents);
    // the lights and effects of the scene it is sent from (its promo scene has the ones it was made with)
    spec.env = viewEnv();
    const aspect = camAspect ?? Math.max(0.3, ensureViewer().camera.aspect);
    const mine = target ?? newBlankBoard(false);
    const tab = mine?.board;
    if (!mine || !tab?.board) return;
    showBoardTab(tab);
    await tab.board.receive((p) => {
      // its slot: as tall as the picture; a group as wide as the view shows it, one alone as a character's
      // (through a camera: exactly its frame's shape, as big as the picture holds)
      let h = Math.round(p.h * 0.98);
      const w = Math.round(Math.min(p.w - 20, spec.group ? h * aspect : h * 0.66));
      if (camAspect) h = Math.round(Math.min(h, w / camAspect));
      spec.w = w;
      spec.h = h;
      session = mine;
      return inPromoScene(async () => ({ ...layer(shotName(spec), await takeShot(spec), ...marginBox((p.w - w) / 2, (p.h - h) / 2, w, h)), shot: spec }));
    }, ents.length > 1 ? "the characters" : "the character");
  }

  /** The boards something can be sent to, as a sub-menu: the open ones, then a new one (`send` gets null for that). */
  function boardChoices(send: (target: PromoSession | null) => void): MenuItem[] {
    const boards = tabs.filter((t) => t.board && sessions.has(t.board.session));
    return [
      // (boards of the same name are told apart by their place in the strip)
      ...boards.map((t) => {
        const same = boards.filter((x) => x.name === t.name);
        return { label: same.length > 1 ? `${t.name} (${same.indexOf(t) + 1})` : t.name, run: () => send(t.board!.session) };
      }),
      { label: "New board", icon: "plus" as const, separator: boards.length > 0, run: () => send(null) },
    ];
  }

  /**
   * Sends a cosmetic to a board (a new one with `target` null) as a picture of it alone, as the promo's Item alone shots are: worn by the
   * selected character's class when it can be (with the paint and style it has on it), else by the first class that can wear it.
   */
  /** The 3D view's field of view (the horizontal angle seen, through a camera or not) as a shot of this aspect's vertical one. */
  function viewFovFor(aspect: number): number {
    const cam = ensureViewer().camera;
    return Math.round(verticalFov(horizontalFov(cam.fov, cam.aspect), aspect) * 100) / 100;
  }

  async function sendItemToBoard(item: ItemInfo, target: PromoSession | null) {
    const e = selected && !isBuildingCls(selected.cls) && itemUsableBy(item, gameClassOf(selected.cls)) ? selected : null;
    const cls = e?.cls ?? CLASSES.find(([, m]) => !isBuildingCls(m) && itemUsableBy(item, gameClassOf(m)))?.[1];
    if (!cls) return;
    const on = e?.items.loadout.find((x) => x.item.id === item.id);
    const team = e?.team ?? 0;
    const env = viewEnv();
    const mine = target ?? newBlankBoard(false);
    const tab = mine?.board;
    if (!mine || !tab?.board) return;
    showBoardTab(tab);
    await tab.board.receive((p) => {
      // its slot: as tall as the picture, as wide as the promo's Item alone pictures are for their height
      const h = Math.round(p.h * 0.9), w = Math.round(Math.min(p.w - 20, (h * 760) / 980));
      session = mine;
      const spec: ShotSpec = {
        role: 2, cls: cls === promo().cls ? undefined : cls, team,
        loadout: [{ item: item.id, name: item.displayName, paintable: item.paintable, paint: on?.paint?.id ?? null, style: on?.style ?? 0 }],
        weapon: null, regions: defaultBodyGroupsFor(cls, item.equipRegions), yaw: 24, pitch: 13, fill: 1, w, h,
        // the lens of the 3D view as you see it (its horizontal angle, which the board's slider shows, the same over the shot's width)
        fov: viewFovFor(w / h),
        env,
      };
      return inPromoScene(async () => {
        // (centred on what is seen of it, as the promo's own Item alone pictures are)
        const l: PromoLayer = { ...layer(item.displayName, await takeShot(spec), ...marginBox((p.w - w) / 2, (p.h - h) / 2, w, h)), shot: spec, centre: true };
        measureContent(l);
        return l;
      });
    }, item.displayName);
  }

  /** The view's right-click menu. */
  /**
   * The view menu's Animation: plays a sequence on the selected characters (each that has it). Quick picks first (the reference pose and
   * the weapon stances side by side), then the recent picks, and lists of their own: the poses (the program's, the competitive and menu
   * ones, AndyO's), the taunts, the movement and every sequence (a long one with a search box).
   */
  function animationMenu(ents: Entity[]): MenuItem {
    const icon = "user" as const;
    const withAnim = ents.filter((e) => e.anim.info);
    if (!withAnim.length) return { label: "Animation", icon, hint: ents.length ? "loading…" : "select characters first", disabled: true };
    // every sequence of the characters by name (as one: a name in more than one of them is one entry, played on each that has it)
    const byName = new Map<string, { name: string; looping: boolean; frames: number; special?: string; unofficial?: boolean; hidden?: boolean; count: number }>();
    for (const e of withAnim) for (const s of e.anim.info!.sequences) {
      const key = s.name.toLowerCase();
      const had = byName.get(key);
      if (had) had.count++;
      else byName.set(key, { name: s.name, looping: s.looping, frames: s.frames, special: s.special, unofficial: s.unofficial, hidden: s.hidden, count: 1 });
    }
    const all = withAnim.length;
    const playing = all === 1 ? withAnim[0].anim.seqName.toLowerCase() : "";
    const play = (name: string) => {
      for (const e of withAnim) {
        const seq = e.anim.info!.sequences.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (seq) anim.pick(e.actor, e.anim, seq.index);
      }
    };
    // (on some of the characters only: says on how many)
    const share = (count: number) => (count < all ? `${count} of ${all}` : undefined);
    const entry = (name: string, label = name, extra: Partial<MenuItem> = {}): MenuItem | null => {
      const s = byName.get(name.toLowerCase());
      if (!s) return null;
      const hint = [share(s.count), s.looping ? "↻" : s.frames > 1 ? `${s.frames}f` : ""].filter(Boolean).join("  ");
      return { label, hint: hint || undefined, ...(playing === s.name.toLowerCase() ? { checked: true } : {}), run: () => play(s.name), ...extra };
    };
    const chip = (name: string, label: string): MenuItem => {
      const s = byName.get(name.toLowerCase());
      return s
        ? { label, hint: share(s.count) ?? s.name, checked: playing === s.name.toLowerCase(), run: () => play(s.name) }
        : { label, hint: `No ${label.toLowerCase()} stance`, disabled: true };
    };
    const items: MenuItem[] = [{ label: "", chips: [chip("ref", "Ref"), chip("stand_PRIMARY", "Primary"), chip("stand_SECONDARY", "Secondary"), chip("stand_MELEE", "Melee")] }];
    // the poses: the program's (the TF2 website pose, the main menu ones), the game's competitive and class menu ones, AndyO's
    const poses = [
      ...[...byName.values()].filter((s) => s.special).map((s) => entry(s.name)),
      entry("competitive_winnerstate_idle", "Competitive: winner"),
      entry("competitive_loserstate_idle", "Competitive: loser"),
      entry("selectionMenu_Idle", "Class select menu"),
      entry("stand_LOSER", "Humiliated (loser)"),
      // (not a set whose poses are listed one by one, its whole left out; nor a set's layer copy)
      ...[...byName.values()].filter((s) => s.unofficial && !s.hidden && !s.name.endsWith(" (layer)")).map((s) => entry(s.name)),
    ].filter((x): x is MenuItem => !!x);
    // the favourites: a sequence at a frame each, held paused there; the bookmark on the title adds the one the character shown plays now
    const active = selected && withAnim.includes(selected) ? selected : withAnim[0];
    const pb = active.actor.playback;
    const canAdd = active.anim.seq !== -1 && !!pb.clip && !!active.anim.seqName;
    const addAction = {
      icon: "bookmark" as const,
      title: canAdd ? `Add ${active.anim.seqName} at frame ${Math.round(pb.frame())} to the favourites` : "Play a sequence to add it to the favourites",
      disabled: !canAdd,
      run: () => {
        addFavorite({ name: active.anim.seqName, frame: pb.frame() });
        return animationMenu(ents).children;
      },
    };
    const favorites = favoriteSequences().flatMap((f): MenuItem[] => {
      const s = byName.get(f.name.toLowerCase());
      if (!s) return [];
      const at = s.frames > 1 ? String(Math.round(f.frame)) : "";
      const hint = [share(s.count), at].filter(Boolean).join("  ");
      return [{
        label: s.name, icon: "bookmarkCheck", hint: hint || undefined, removeTitle: "Remove from the favourites", remove: () => { removeFavorite(f); return animationMenu(ents).children; },
        run: () => {
          for (const e of withAnim) {
            const seq = e.anim.info!.sequences.find((q) => q.name.toLowerCase() === s.name.toLowerCase());
            if (seq) anim.pickAt(e.actor, e.anim, seq.index, f.frame);
          }
        },
      }];
    });
    if (!favorites.length) favorites.push({ label: "Bookmark a pose to keep it here", disabled: true });
    Object.assign(favorites[0], { section: "Favorites", sectionAction: addAction, separator: true });
    items.push(...favorites);
    const recent = recentSequences().map((n) => entry(n)).filter((x): x is MenuItem => !!x);
    recent.forEach((p, i) => { if (i === 0) Object.assign(p, { section: "Recent", separator: true }); });
    items.push(...recent);
    // the lists: every sequence of use (not the junk, nor the layer copies), the taunts and the movement among them
    const usable = [...byName.values()].filter((s) => !s.special && !s.unofficial && !isJunkSequence(s.name) && !/^layer_|_layer$/i.test(s.name));
    const list = (filter: (n: string) => boolean) => usable.filter((s) => filter(s.name.toLowerCase())).map((s) => entry(s.name)!);
    const taunts = list((n) => n.includes("taunt") || /^(disco_fever|secondrate_sorcery)/.test(n));
    const movement = list((n) => /^(stand|crouch|run|crouch_walk|airwalk|a_jump|jump_?(start|float)|jumpstart|jumpfloat|swim)/.test(n) || n.includes("deployed"));
    const sub = (label: string, children: MenuItem[], subIcon: MenuItem["icon"], first = false): MenuItem =>
      ({ label, icon: subIcon, hint: String(children.length), disabled: !children.length, ...(children.length ? { children } : {}), ...(first ? { separator: true } : {}) });
    items.push(sub("Poses", poses, "star", true), sub("Taunts", taunts, "play"), sub("Movement", movement, "move"), sub("All sequences", list(() => true), "list"));
    return { label: ents.length > 1 ? `Animation for ${ents.length} characters` : "Animation", icon, separator: false, children: items };
  }

  /** The prop of the map that was clicked last (outlined as the selection is), or null; and where it was clicked. */
  let pickedMapProp: number | null = null;
  let lastPropClick: { x: number; y: number; n: number } | null = null;
  function pickMapProp(n: number | null) {
    if (n === pickedMapProp) return;
    pickedMapProp = n;
    viewer?.setMapPropHighlight(n !== null && worldMap ? worldMap.propOutlineParts(n) : []);
  }
  /** The props of the map under a point of the view (client coordinates), nearest first. */
  function mapPropsAt(x: number, y: number): number[] {
    const ray = worldMap ? viewer?.rayAt(x, y) : null;
    return ray && worldMap ? worldMap.propsAt(ray) : [];
  }

  function viewMenu(x: number, y: number) {
    const ents = sendTargets();
    const pickHint = ents.length === 1 ? undefined : ents.length ? "select one character" : "select a character first";
    // the prop clicked (outlined) when it is under the pointer (one behind another, picked by clicking again), else the front one;
    // right-clicked, it is outlined too: what the menu's "Make this prop movable" is about
    const under = mapPropsAt(x, y);
    const mapProp = pickedMapProp !== null && under.includes(pickedMapProp) ? pickedMapProp : (under[0] ?? null);
    if (mapProp !== null) pickMapProp(mapProp);
    const mapPropModel = mapProp !== null ? worldMap?.propPlacement(mapProp)?.model : undefined;
    // a prop of the scene under the pointer (one put in, or one of the map's made movable): whether Play mode moves it
    const hitActor = viewer?.actorAt(x, y) ?? null;
    const sceneProp = hitActor ? entities.find((p) => p.actor === hitActor && isPropEntity(p)) ?? null : null;
    const propName = (model: string) => model.replace(/^models\//, "").replace(/\.mdl$/, "");
    openMenu({ x, y }, [
      animationMenu(ents),
      ...(sceneProp
        ? [{
            label: sceneProp.actor.physics ? "Stop being a physics prop" : "Make physics prop",
            icon: "move" as const,
            hint: sceneProp.actor.physics ? "stands still in Play mode" : "falls and is knocked about in Play mode",
            separator: true,
            run: () => setPropPhysics(sceneProp, !sceneProp.actor.physics),
          }]
        : mapProp !== null && mapPropModel
          ? [
              { label: "Make this prop movable", icon: "move" as const, hint: propName(mapPropModel), separator: true, run: () => void moveMapProp(mapProp) },
              { label: "Make physics prop", icon: "move" as const, hint: propName(mapPropModel), run: () => void moveMapProp(mapProp).then((p) => { if (p) setPropPhysics(p, true); }) },
            ]
          : []),
      {
        label: ents.length > 1 ? `Random face for ${ents.length} characters` : "Random face",
        icon: "shuffle",
        hint: ents.length ? undefined : "select characters first",
        disabled: !ents.length,
        // (as Roll random loadouts gives a face: a random one on the flex sliders, each character its own)
        run: () => void Promise.all(ents.map((e) => rollFlexes(e))),
      },
      {
        label: "Preview in game",
        icon: "gamepad2",
        children: [
          // TF2's item test map, or any map TF2 loads by its name (the scene's checked)
          { label: "itemtest", hint: pickHint, disabled: ents.length !== 1, run: () => void previewEntityInGame(ents[0], "itemtest") },
          {
            label: "Map",
            icon: ICON.map,
            hint: pickHint,
            disabled: ents.length !== 1,
            children: ents.length === 1 ? mapList((name) => void previewEntityInGame(ents[0], mapLabel(name).replace(/\.bsp$/i, "")), true) : undefined,
            deepSearch: true,
          },
          // (the preview's binds and camera settings are the game's own, kept in its config: given back, and its files deleted)
          { label: "Clean up TF2", icon: "trash2", hint: "binds back, files deleted", separator: true, run: () => void cleanUpPreview() },
        ],
      },
      {
        label: ents.length > 1 ? `Send ${ents.length} characters to promo board` : "Send to promo board",
        icon: "forward",
        hint: ents.length ? undefined : "select characters first",
        disabled: !ents.length,
        children: ents.length ? boardChoices((target) => void sendToBoard(target)) : undefined,
      },
    ]);
  }

  async function cleanUpPreview() {
    const status = els.capture.status;
    try {
      await cleanUpInGame();
      status.textContent = "TF2 cleaned up: your binds and camera settings are back, the preview's files deleted";
    } catch (err) {
      status.textContent = `Clean up TF2: ${String(err)}`;
    }
  }

  /**
   * The character's cosmetics worn in TF2 on a map (see ingame.rs): the class, team, paints, styles, unusual effect and bodygroups it shows
   * here, on the player and on a bot in front of them. A workshop item is made as a stand-in of the game's (a cosmetic hiding the same
   * parts of the class, with nothing else of its own) wearing its model.
   */
  async function previewEntityInGame(e: Entity, map: string) {
    const status = els.capture.status;
    const game = gameClassOf(e.cls);
    const classNumber = ["", "scout", "sniper", "soldier", "demoman", "medic", "heavy", "pyro", "spy", "engineer"].indexOf(game);
    if (classNumber < 1) {
      status.textContent = "Only the game's classes can be previewed in game";
      return;
    }
    // A workshop item is worn as one of the game's cosmetics that hides the same parts of the class (the client works the bodygroups out
    // of the items' definitions: C_TFPlayer::RecalcBodygroupsIfDirty) and is drawn with the skin it shows here for the team (the client
    // takes a wearable's skin from its definition too, its style's or team's, the entity's own not counted: CEconItemView::GetSkin; one
    // with none, the model's first); failing both, the Employee Badge A.
    const db = await loadItemDb();
    const hides = (groups: Record<string, number>) => Object.entries(groups).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).sort().join(",");
    const standIn = (item: ItemInfo, style: number, skin: number) => {
      const want = hides({ ...item.bodygroups, ...item.styles[style]?.bodygroups });
      // (and nothing else of its own: no zombie skin, material or particles)
      const plain = (it: ItemInfo) => !it.workshop && it.id < AUSTRALIUM && it.slot !== "taunt" && !it.worn && !it.skinOverride && !it.materialOverride && !it.particles?.length;
      const same = db.items.filter((it) => plain(it) && itemUsableBy(it, game) && hides({ ...it.bodygroups, ...it.styles[0]?.bodygroups }) === want);
      return (same.find((it) => (itemSkinFor(it, e.team, 0) ?? 0) === skin) ?? same[0])?.id ?? 164;
    };
    const items: InGameItem[] = [];
    for (const worn of e.applied) {
      const item = worn.item;
      if (worn.hidden || item.slot === "taunt" || item.worn) continue;
      const model = itemModelFor(item, game, worn.style);
      if (!model) continue;
      const paint = worn.paint && !worn.paint.spell ? worn.paint : null;
      const skin = worn.skin ?? itemSkinFor(item, e.team, worn.style) ?? e.team;
      items.push({
        def: item.workshop ? standIn(item, worn.style, skin) : item.id >= PYROLAND_LOOK ? item.id - PYROLAND_LOOK : item.id,
        model,
        paint: paint?.rgb ?? 0,
        paint2: paint ? paint.rgb2 ?? paint.rgb : 0,
        unusual: e.unusuals.hatItem === item.id ? e.unusuals.hatEffect ?? 0 : 0,
      });
    }
    // the weapons worn (a shield, the Razorback): worn as the game's cosmetics are
    for (const w of e.wornWeapons) {
      const style = e.weaponStyles?.get(w.id) ?? 0;
      const model = itemUsableBy(w, game) ? itemModelFor(w, game, style) : null;
      if (model) items.push({ def: w.workshop ? standIn(w, style, itemSkinFor(w, e.team, style) ?? e.team) : w.id, model, paint: 0, paint2: 0, unusual: 0 });
    }
    const bodygroups = Object.entries({ ...e.bodyItems, ...Object.fromEntries(e.bodyManual) });
    status.textContent = "Starting TF2…";
    try {
      const done = await previewInGame({ map, class: classNumber, team: e.team === 1 ? 3 : 2, items, weapon: await inGameWeapon(e, game), bodygroups });
      status.textContent = done === "updated" ? `Updated in TF2 (${map})` : done === "sent" ? `Sent to TF2: ${map}` : `Starting TF2 on ${map} (it takes a moment)`;
    } catch (err) {
      status.textContent = `Preview in game: ${String(err)}`;
    }
  }

  /**
   * The weapon held, as the game makes it: its definition (an Australium is its weapon with the Australium's attribute; a workshop
   * weapon, the class's stock weapon of its slot wearing its model).
   */
  async function inGameWeapon(e: Entity, game: string): Promise<InGameWeapon | null> {
    const held = e.held;
    if (!held || held.slot === "taunt" || !itemUsableBy(held, game)) return null;
    const model = itemModelFor(held, game, e.weaponStyles?.get(held.id) ?? 0);
    if (!held.workshop) {
      const australium = held.id >= AUSTRALIUM && held.id < PYROLAND_LOOK;
      return { def: australium ? held.id - AUSTRALIUM : held.id, model: "", australium };
    }
    const db = await loadItemDb();
    const slot = slotForClass(held, game);
    const stock = db.weapons.find((w) => w.baseItem && itemUsableBy(w, game) && slotForClass(w, game) === slot);
    // (one with no model of its own, the Heavy's Fists, has nothing to wear it on: the all-class Frying Pan, which every class holds)
    const FRYING_PAN = 264;
    const def = stock && !itemModelFor(stock, game) && slot === "melee" ? FRYING_PAN : stock?.id;
    return def !== undefined && model ? { def, model, australium: false } : null;
  }

  /** The pictures of a promo set, taken in the promo scene that is open (its characters by role: RED, BLU, the item alone, the line-up). */
  async function takePromo(set: ItemInfo[], mdl: string, game: string, say: (text: string) => void, weapon: ItemInfo | null, db: Awaited<ReturnType<typeof loadItemDb>>, only?: "lineup"): Promise<PromoPicture[]> {
    const RED = 0, BLU = 1, SOLO = 2, LINEUP = 3;
    /** Only the line-ups (a test of them: the rest of the pictures are skipped). */
    const full = only !== "lineup";
    const W = 1920, H = 1080;
    const slug = (s: string) => s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "item";
    const out: PromoPicture[] = [];
    const picture = (item: ItemInfo, name: string, kind: string, w: number, h: number, layers: PromoLayer[], texts: PromoText[] = []) => out.push({ item: item.displayName, name, kind, w, h, layers, texts, backdrop: null });
    const worn = (item: ItemInfo, paint: PaintInfo | null = null, style = 0) => ({ item: item.id, name: item.displayName, paintable: item.paintable, paint: paint?.id ?? null, style });
    // a shot's layer: its slot, grown by the margin it was taken with (aligned in the middle: the slot is where the shot puts it)
    const shot = async (name: string, spec: ShotSpec, x: number, y: number, w: number, h: number, centre = false) => {
      const l: PromoLayer = { ...layer(name, await takeShot(spec), ...marginBox(x, y, w, h)), shot: spec, centre };
      measureContent(l);
      return l;
    };
    const FRONT = { yaw: 24, pitch: 13 };

    // Each character has a scene of its own, and every visit to one is a scene switch: the work is ordered by character, not by item.
    // RED and BLU, then every item's own pictures (all of the one character wearing it alone), then the line-ups, their characters
    // dressed, posed and measured for every item in one visit each, and pictured for every item in another.
    say("Picturing the set…");
    const setWorn = set.map((i) => worn(i));
    const redSpec: ShotSpec = { role: RED, loadout: setWorn, weapon: weapon?.id ?? null, regions: null, yaw: 22, pitch: 4, fill: 1, w: 700, h: 1064 };
    const bluSpec: ShotSpec = { ...redSpec, role: BLU, loadout: set.map((i) => worn(i)), yaw: -37 };
    // one scale by their heights, as the line-ups: they stand as tall as the picture, a long weapon reaching past its slot
    if (full) await sameScale([redSpec, bluSpec], true);
    const redImage = full ? await takeShot(redSpec) : document.createElement("canvas"), bluImage = full ? await takeShot(bluSpec) : document.createElement("canvas");

    /** A line-up to picture: the item's, and its composition (the characters in one scene). */
    interface Lineup { item: ItemInfo; name: string; spec: ShotSpec }
    const lineups: Lineup[] = [];
    for (const item of set) {
      const name = slug(item.displayName);
      const regions = defaultBodyGroupsFor(mdl, item.equipRegions);
      // a line-up: each character wears the item and two random others it can be worn with, unpainted; all of them stand in one scene and are
      // pictured together (each turned a little, the camera in front of the row)
      const characters = Array.from({ length: PROMO_LINEUP }, (_, i): ShotSpec => ({ role: LINEUP + i, loadout: [worn(item)], weapon: weapon?.id ?? null, regions: null, yaw: 0, pitch: 0, fill: 1, w: 1, h: 1, turn: LINEUP_TURN[i] ?? 0, reroll: { item: item.id } }));
      const spec: ShotSpec = { role: GROUP_ROLE, loadout: [], weapon: null, regions: null, yaw: 0, pitch: 0, fov: 25, fill: 1, w: W - 20, h: H - 16, group: characters, reroll: { item: item.id }, randomPose: true };
      lineups.push({ item, name, spec });
      if (!full) continue;
      const aloneSpec = (w: number, h: number, fill: number, extra: Partial<ShotSpec> = {}): ShotSpec => ({ role: SOLO, loadout: [worn(item)], weapon: null, regions, ...FRONT, fill, w, h, ...extra });

      say(`${item.displayName}: main picture…`);
      // RED and BLU are one shot each, shared by every main picture
      picture(item, `${name}_main`, "Main", W, H, [
        // (BLU first: RED is drawn over it)
        { ...layer("BLU", bluImage, ...marginBox(400, 8, 700, 1064)), shot: bluSpec, link: "blu", shared: true },
        { ...layer("RED", redImage, ...marginBox(10, 8, 700, 1064)), shot: redSpec, link: "red", shared: true },
        await shot(item.displayName, aloneSpec(760, 980, 1, { fov: 20 }), 1140, 50, 760, 980, true), // (a longer lens: it deforms the item less)
      ]);

      say(`${item.displayName}: thumbnail…`);
      // the thumbnail: the character wearing it, framed on it, in a pose that shows it, lit as a thumbnail is (a three-point studio light,
      // with ambient occlusion); Item alone, its other framing, is a choice of its panel
      const thumb = thumbnailSpec(item, aloneSpec(512, 512, 0.92, { studio: structuredClone(DEFAULT_STUDIO) }));
      await rollThumbnailPose(thumb);
      picture(item, `${name}_thumb`, "Thumbnail", 512, 512, [await shot(item.displayName, thumb, 0, 0, 512, 512, true)]); // (centred only as Item alone)

      // the styles side by side, and a paint chart of each (of the item itself when it has one look)
      const styles = item.styles.length > 1 ? item.styles.slice(0, MAX_PROMO_STYLES) : [];
      const styleName = (i: number) => item.styles[i]?.name || `Style ${i + 1}`;
      if (styles.length) {
        say(`${item.displayName}: styles…`);
        // styles of one model and the same parts differ in their textures only, which unpainted can look alike: they are shown painted
        const shapes = new Set(styles.map((st, i) => `${itemModelFor(item, game, i)}|${JSON.stringify(st.bodygroups ?? {})}`));
        const paint = shapes.size === 1 && item.paintable ? stylePaint(db.paints) : null;
        const cellW = Math.floor((W - 80) / styles.length);
        const layers: PromoLayer[] = [], names: PromoLayer[] = [];
        const specs = styles.map((_, i) => aloneSpec(cellW, 920, 0.95, { loadout: [worn(item, paint, i)] }));
        await sameScale(specs);
        const caption = (text: string, cx: number, maxWidth: number) => textLayer(text, { ...DEFAULT_TEXT, text, font: "resource/tf2build.ttf", weight: 400, size: 64, shadow: true, color: "#ffffff" }, cx, 1010, maxWidth);
        for (let i = 0; i < styles.length; i++) {
          const x = 40 + i * cellW;
          layers.push(await shot(styleName(i), specs[i], x, 40, cellW, 920, true));
          // each style's name under it (set smaller when it is long), or, with many styles, one line for all: their names would not fit
          if (styles.length <= 3) names.push(await caption(styleName(i), x + cellW / 2, cellW - 24));
        }
        if (styles.length > 3) names.push(await caption(`${styles.length} styles to choose from`, W / 2, W - 80));
        picture(item, `${name}_styles`, "Styles", W, H, [...layers, ...names]);
      }
      if (item.paintable) {
        for (let i = 0; i < Math.max(1, styles.length); i++) {
          say(`${item.displayName}: paint chart${styles.length ? ` (${styleName(i)})` : ""}…`);
          const spec: ChartSpec = { role: SOLO, item: item.id, style: i, ...FRONT, fill: 0.9, options: structuredClone(DEFAULT_CHART) };
          const taken = await takeChart(spec);
          picture(item, styles.length ? `${name}_paints_${slug(styleName(i))}` : `${name}_paints`, styles.length ? `Paint chart: ${styleName(i)}` : "Paint chart", W, H, [{ ...layer("Paints", taken.canvas, 0, 0, W, H), chart: spec, cells: taken.cells }]);
        }
      }

    }

    // the line-ups: each item's four characters are dressed and posed in the one scene, and pictured together
    for (const lu of lineups) {
      say(`${lu.item.displayName}: loadouts…`);
      await rerollShot(lu.spec);
      await rollShotPose(lu.spec);
      picture(lu.item, `${lu.name}_loadout`, "Loadouts", W, H, [await shot("Line-up", lu.spec, 10, 8, W - 20, H - 16)]);
    }
    return out;
  }

  // dev builds: makes a promo from code (a test of it need not click through the window): `__promoDev.generate(["Bill's Hat"], "lineup")`
  if (import.meta.env.DEV) {
    (window as unknown as { __promoDev: unknown }).__promoDev = {
      /** The open board saved as a board file and opened again as another (a test of board files): the file's size and the pages' layers. */
      boardFileRoundTrip: async () => {
        const t = activeBoard;
        if (!t?.board) return null;
        const s = t.board.session;
        const text = await boardFileText({ name: t.name, title: s.title, set: [...s.ids], cls: s.cls, pictures: s.pictures });
        await openBoardText(text, "test");
        const now = activeBoard?.board?.session;
        return { bytes: text.length, other: now !== s, before: s.pictures.map((p) => p.layers.map((l) => `${l.name} ${l.image.width}x${l.image.height}`)), after: now?.pictures.map((p) => p.layers.map((l) => `${l.name} ${l.image.width}x${l.image.height}`)), shotA: JSON.stringify(s.pictures[0]?.layers[0]?.shot), shotB: JSON.stringify(now?.pictures[0]?.layers[0]?.shot) };
      },
      /** The specs of the open promo's shots (a test of what a shot keeps). */
      specs: () => (session?.pictures ?? []).flatMap((p) => p.layers.filter((l) => l.shot).map((l) => l.shot)),
      /** The size of each shot's image of the open promo (a test of what a drag takes live and what it takes in full). */
      sizes: () => (session?.pictures ?? []).flatMap((p) => p.layers.filter((l) => l.shot).map((l) => `${p.kind}/${l.name}: ${l.image.width}×${l.image.height}`)),
      /** How much of its slot each shot of the open promo fills: the silhouette's width and height, as shares of the slot's (a test of the framing). */
      fill: () => (session?.pictures ?? []).flatMap((p) => p.layers.filter((l) => l.shot).map((l) => {
        const solid = solidForBounds(l.image);
        const { width, height } = solid;
        const data = solid.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height).data;
        let x0 = width, y0 = height, x1 = -1, y1 = -1;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        const slotW = width / (1 + 2 * PROMO_MARGIN.x), slotH = height / (1 + 2 * PROMO_MARGIN.y);
        return { picture: p.kind, layer: l.name, widthShare: +((x1 - x0 + 1) / slotW).toFixed(2), heightShare: +((y1 - y0 + 1) / slotH).toFixed(2) };
      })),
      /** The paintable cosmetics of a class that sit on a region (`shirt`, `whole_head`, ...): names to make a promo of. */
      items: async (game: string, region: string) => (await loadItemDb()).items.filter((i) => i.paintable && !i.workshop && itemUsableBy(i, game) && i.equipRegions.includes(region)).map((i) => i.displayName).slice(0, 12),
      /** Dresses the selected character in these cosmetics (by name, with a style each: `[["Eyequarium", 1]]`), unpainted. */
      wear: async (list: [string, number?][]) => {
        const db = await loadItemDb();
        const loadout = list.flatMap(([name, style]) => { const item = db.items.find((i) => i.displayName === name); return item ? [{ item, paint: null, style: style ?? 0 } as Equipped] : []; });
        await promoDress(selected!, loadout, null, null, selected!.team);
        return loadout.length;
      },
      /** The cosmetics that have effects of their own and more than one style (a test of the two together). */
      styledEffects: async () => (await loadItemDb()).items.filter((i) => (i.particles ?? []).length && i.styles.length > 1).map((i) => ({ name: i.displayName, styles: i.styles.length, particles: i.particles, classes: ["scout","soldier","pyro","demoman","heavy","engineer","medic","sniper","spy"].filter((g) => itemUsableBy(i, g)) })).slice(0, 200),
      /** Every cosmetic (not a medal, not a taunt) a class can wear that has a model for it, as names (workshop ones too when asked). */
      allItems: async (game: string, workshop = false) => (await loadItemDb()).items.filter((i) => i.slot !== "taunt" && !i.medal && (workshop || !i.workshop) && itemUsableBy(i, game) && itemModelFor(i, game) !== null).map((i) => i.displayName),
      /** The sequences of a model (name, frames, fps, loops): what its own animations are. */
      sequences: async (path: string) => parseAnimInfo(await listSequences(path)).sequences,
      generate: async (names: string[], only?: "lineup") => {
        const db = await loadItemDb();
        const set = names.map((n) => db.items.find((i) => i.displayName === n)).filter((i): i is ItemInfo => !!i);
        return generatePromo(set, selected ? gameClassOf(selected.cls) : "scout", () => {}, only);
      },
    };
  }

  els.capture.promo.onclick = () =>
    openPromo({
      catalog: async () => {
        const db = await loadItemDb();
        return db.items.filter((i) => i.slot !== "taunt").sort((a, b) => a.displayName.localeCompare(b.displayName));
      },
      preferredClass: () => (selected && !isBuildingCls(selected.cls) ? gameClassOf(selected.cls) : null),
      currentSet: () => {
        const e = selected;
        if (!e || isBuildingCls(e.cls)) return [];
        if (e === selected) saveUi(e);
        const game = gameClassOf(e.cls);
        return e.items.loadout.filter((x) => x.item.slot !== "taunt" && itemUsableBy(x.item, game)).map((x) => x.item.id);
      },
      classesFor: (set) => CLASSES.filter((c) => set.every((i) => itemUsableBy(i, c[2]) && itemModelFor(i, c[2]) !== null)).map((c) => ({ label: c[0], game: c[2] })),
      generate: generatePromo,
    });

  // --- scenes --------------------------------------------------------------------------------------------------

  /** Everything needed to rebuild the scene: the characters and the view. Null before there is a viewer. */
  function serializeScene(): SceneFile | null {
    const v = viewer;
    if (!v || !selected || entities.length === 0) return null;
    saveUi(selected);
    // the prop being compiled is shown in the scene but is not part of it
    const savable = entities.filter((e) => e !== propPreview);
    return {
      app: "tf2-workbench",
      version: 1,
      spacing: v.getSpacing(),
      fov: viewer?.viewFov ?? +els.fov.value,
      camera: v.getCamera(),
      cameras: v.cameras.snapshot(),
      viewportProjection: v.cameras.editorProjection(),
      light: v.getLight(),
      pointLight: v.getPointLight(),
      ...capturePost(),
      sky: { ...(skyBeforeMap ?? sky) },
      ...(worldMap ? { map: worldMap.name, ...(worldMap.hiddenPropList.length ? { mapMoved: worldMap.hiddenPropList } : {}), ...(mapSettingsSaved() ? { mapSettings: mapSettingsSaved() } : {}) } : {}),
      reflection: { ...reflection },
      ground: { ...ground },
      ...(weather.kind !== "none" ? { weather: { ...weather } } : {}),
      background: bgInput.value,
      ...(worldBackdrop ? { backdrop: worldBackdrop } : {}),
      wireframe: els.wire.checked,
      jiggle: els.jiggle.checked,
      lods: els.worldLods.checked,
      ...(els.worldHoliday.value !== "none" ? { holiday: els.worldHoliday.value as Holiday } : {}),
      selected: Math.max(0, savable.indexOf(selected)),
      ...(groups.length ? { groups: groups.map((g) => ({ ...g })) } : {}),
      ...(sceneFx.length ? { effects: sceneFx.map((f) => {
        const copy = structuredClone(f);
        // (what it is on: by its place in the list, as the file keeps the characters)
        if (copy.attach) { const at = savable.findIndex((x) => x.id === copy.attach!.to); if (at < 0) delete copy.attach; else copy.attach = { to: at, bone: copy.attach.bone }; }
        return copy;
      }) } : {}),
      // (what a prop is attached to: by its id while the app runs, in the file by the character's place in the list)
      entities: savable.map(serializeEntity).map(({ attachedTo, ...s }, i) => {
        const at = attachedTo === undefined ? -1 : savable.findIndex((x) => x.id === attachedTo);
        // (what a pose brought and that is still the pose's: by the place of the one that brought it)
        const e = savable[i], host = e.posePartnerAuto ? savable.findIndex((x) => x.posePartner === e || x.poseProp === e) : -1;
        const pose = host < 0 ? {} : { poseOfIndex: host, poseRole: savable[host].poseProp === e ? `prop:${e.posePropOf ?? ""}` : "partner" };
        return at < 0 ? { ...s, ...pose } : { ...s, attachIndex: at, ...pose };
      }),
    };
  }

  /** A character (or prop, or building) as the scene file keeps it. */
  function serializeEntity(e: Entity): SceneEntity {
    const v = ensureViewer();
      const pb = e.actor.playback;
      const reaction=v.reactionSceneState(e.actor);
      const pose = reaction ? reaction.pose : e.actor.snapshotCustomPose();
      return {
        cls: e.cls,
        ...(e.hwm ? { hwm: true } : {}),
        ...(e.body ? { body: e.body } : {}),
        ...(e.tint !== undefined ? { tint: e.tint } : {}),
        ...(e.attachedTo !== undefined ? { attachedTo: e.attachedTo } : {}),
        ...(e.attachedTo !== undefined && e.attachBone && e.attachLocal ? { attachBone: e.attachBone, attachLocal: e.attachLocal.toArray().map((v) => +v.toFixed(5)) } : {}),
        ...(e.tag ? { tag: e.tag } : {}),
        team: e.team,
        ...(e.name ? { name: e.name } : {}),
        ...(e.group ? { group: e.group } : {}),
        ...(e.hidden ? { hidden: true } : {}),
        ...(e.actor.physics !== undefined ? { physics: e.actor.physics } : {}),
        placement: { x: e.actor.offset.x, y: e.actor.offset.y, z: e.actor.offset.z, yaw: e.actor.yaw, ...(e.actor.pitch !== 0 ? { pitch: e.actor.pitch } : {}), ...(e.actor.roll !== 0 ? { roll: e.actor.roll } : {}), scale: e.actor.scale.toArray() as [number, number, number], placed: v.isPlaced(e.actor) },
        loadout: e.items.loadout.map((l) => ({ item: l.item.id, paint: l.paint?.id ?? null, style: l.style, ...(l.hidden ? { hidden: true } : {}), ...(l.skin !== undefined ? { skin: l.skin } : {}), ...(l.pose ? { pose: l.pose } : {}) })),
        activeItem: e.items.activeId,
        held: e.held?.id ?? null,
        ...(e.wornWeapons.length ? { wornWeapons: e.wornWeapons.map((w) => w.id) } : {}),
        ...(e.equippedArm ? { arm: e.equippedArm.id } : {}),
        ...(e.slotWeapons?.size ? { slotWeapons: [...e.slotWeapons.values()].map((w) => w.id) } : {}),
        ...(e.killstreaks?.size ? { killstreaks: Object.fromEntries([...e.killstreaks].map(([id, k]) => [String(id), k])) } : {}),
        // (a weapon showing the compiler's preview is kept with the paint it had)
        ...(e.warPaints?.size ? { warPaints: Object.fromEntries([...e.warPaints].flatMap(([id, p]) => {
          const kept = p.kit === PREVIEW_KIT ? (previewOn?.e === e && previewOn.weaponId === id ? previewOn.before : undefined) : p;
          return kept ? [[id, { ...kept }]] : [];
        })) } : {}),
        ...(e.weaponUnusuals?.size ? { weaponUnusuals: Object.fromEntries(e.weaponUnusuals) } : {}),
        ...(e.heldByClass?.size ? { heldByClass: Object.fromEntries(e.heldByClass) } : {}),
        ...(e.festive?.size ? { festive: [...e.festive] } : {}),
        ...(e.statClock?.size ? { statClock: Object.fromEntries(e.statClock) } : {}),
        ...(e.giftsGiven !== undefined ? { giftsGiven: e.giftsGiven } : {}),
        ...(e.itemAttrs?.size ? { itemAttrs: Object.fromEntries(e.itemAttrs) } : {}),
        ...(e.spells?.size ? { spells: Object.fromEntries(e.spells) } : {}),
        ...(e.weaponStyles?.size ? { weaponStyles: Object.fromEntries(e.weaponStyles) } : {}),
        ...(e.packOnly?.size ? { packOnly: [...e.packOnly] } : {}),
        ...(isBuildingCls(e.cls) ? { building: { ...e.fx } } : {}),
        flex: Object.fromEntries(e.flex),
        anim: { sequence: e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.name ?? null, encoded: e.anim.encoded },
        pose: pose ? { bones: e.actor.boneNames, pos: Array.from(pose.pos), quat: Array.from(pose.quat), ...(pose.scale ? { scale: Array.from(pose.scale) } : {}), editing: e.actor.isPosing } : undefined,
        unusuals: { ...e.unusuals },
        weaponParticles: v.snapshotWeaponEffects(e.actor),
        playback: { time: reaction?.time ?? pb.time, speed: pb.speed, loopAll: pb.loopAll, playing: reaction?.playing ?? pb.playing },
        inspectOnly: e.actor.inspectOnly || undefined,
        bodygroups: e.bodyManual.size ? Object.fromEntries(e.bodyManual) : undefined,
        lod: e.lod > 0 ? e.lod : undefined,
        conditions: anyCondition(e.actor.conditions) ? { ...e.actor.conditions } : undefined,
        ...(e.actor.conditions.cloak ? { cloak: e.actor.cloakAmount } : {}),
        ...(e.spyMask ? { spyMask: e.spyMask } : {}),
        gray: e.actor.gray || undefined,
        ...(e.actor.grayColor.some((c) => c !== 115) ? { grayColor: [...e.actor.grayColor] } : {}),
        ...(e.actor.grayBump ? { grayBump: true } : {}),
        bodyShown: e.actor.partsHidden ? [...e.actor.visibleRegions] : undefined,
        bodyMaskVersion: 1,
        bodyTris: e.actor.handMaskState,
        itemTris: e.actor.itemMaskState,
        fogged: e.actor.fogged ? undefined : false,
        // (written either way: on is the default now, and a scene saved with it off keeps it off)
        eyesFollowCamera: e.actor.followsCamera,
      };
  }

  /** Puts these lights in the scene, in place of the ones it has. */
  function applyLights(light: LightState | undefined, pointLight: PointLightState | undefined) {
    const v = ensureViewer();
    if (light) {
      syncSliders(light);
      applySliders();
    }
    if (pointLight) {
      setPointControls(pointLight);
      applyPoint();
      if (pointLight.enabled && !light?.rig) {
        const p=pointLight;
        const rig=pendingLight.rig!;
        const main=rig.lights[0]??{...newRigLight("light-0","directional"),azimuth:pendingLight.azimuth,elevation:pendingLight.elevation,intensity:pendingLight.intensity,color:pendingLight.color};
        if(pendingLight.followCamera)main.followCamera=true;else delete main.followCamera;
        const point={...newRigLight("light-1","point",v.legacyPointPosition()),enabled:p.enabled,range:p.range*v.sceneRadius,falloff:p.falloff,intensity:p.intensity,color:p.color};
        rig.lights=[main,point];rig.selected=point.id;
        v.setLight(pendingLight);lightingUi?.sync();
      }
    }
  }

  /** The items and paints of the game by id: what a saved character is made from. */
  async function itemLookups() {
    const db = await loadItemDb();
    const byId = new Map<number, ItemInfo>();
    for (const it of [...db.items, ...db.weapons, ...db.taunts]) byId.set(it.id, it);
    return { byId, paints: new Map([...db.paints, ...spellPaints()].map((p) => [p.id, p])) };
  }

  /** A character, prop or building as a saved scene has it (its model is shown by `showSaved`). */
  function buildEntity(s: SceneEntity, byId: Map<number, ItemInfo>, paints: Map<number, PaintInfo>, id?: number): Entity {
    const v = ensureViewer();
    const e = newEntity(v.addActor(), s.cls, s.team, id);
      e.hwm = s.hwm === true;
      e.body = typeof s.body === "string" && /^models\/[^\\:]+\.mdl$/i.test(s.body) && !s.body.split("/").includes("..") ? s.body.toLowerCase() : undefined;
      e.tint = typeof s.tint === "number" && Number.isInteger(s.tint) && s.tint >= 0 && s.tint <= 0xffffff ? s.tint : undefined;
      e.attachedTo = typeof s.attachedTo === "number" ? s.attachedTo : undefined;
      if (typeof s.attachBone === "string" && Array.isArray(s.attachLocal) && s.attachLocal.length === 16 && s.attachLocal.every((v) => typeof v === "number")) {
        e.attachBone = s.attachBone;
        e.attachLocal = new THREE.Matrix4().fromArray(s.attachLocal);
      }
      e.tag = typeof s.tag === "string" && /^#[0-9a-f]{6}$/i.test(s.tag) ? s.tag.toLowerCase() : undefined;
      e.name = s.name;
      e.group = s.group;
      e.hidden = s.hidden === true;
      e.actor.physics = s.physics;
      e.unusuals = parseUnusualSettings(s.unusuals);
      e.actor.setInspectOnly(s.inspectOnly === true);
      e.actor.setHandMaskState(s.bodyTris);
      e.actor.setItemMaskState(s.itemTris);
      e.actor.fogged = s.fogged !== false;
      e.actor.setEyesFollowCamera(s.eyesFollowCamera === true);
      if (s.bodyShown) e.actor.setVisibleRegions(s.bodyShown, s.bodyMaskVersion !== 1);
      else if (s.inspectOnly) e.actor.setVisibleRegions([]); // scenes saved before the parts picker showed no body
      if (typeof s.cloak === "number") e.actor.setCloakAmount(s.cloak);
      if (s.conditions) e.actor.setConditions(s.conditions); // the materials follow when the model shows; syncConditions starts the rest
      // (a saved Spy has had his class: his cigarette is as it was saved, not lit again as for a character that has just become a Spy)
      e.classSeen = gameClassOf(e.cls);
      if (s.grayColor || s.grayBump) e.actor.setGrayLook(s.grayColor ?? [115, 115, 115], !!s.grayBump);
      if (s.gray) e.actor.setGray(true);
      e.lod = s.lod ?? 0;
      e.bodyManual = new Map(Object.entries(s.bodygroups ?? {}));
      e.actor.setBodygroups(Object.fromEntries(e.bodyManual));
      const loadout: Equipped[] = s.loadout.flatMap((l) => {
        const item = byId.get(l.item);
        return item ? [{ item, paint: l.paint !== null ? paints.get(l.paint) ?? null : null, style: l.style, ...(l.hidden ? { hidden: true } : {}), ...(l.skin !== undefined ? { skin: l.skin } : {}), ...(l.pose ? { pose: l.pose } : {}) }] : [];
      });
      e.items = { loadout, activeId: loadout.some((x) => x.item.id === s.activeItem) ? s.activeItem : loadout.at(-1)?.item.id ?? null };
      e.held = s.held !== null ? byId.get(s.held) ?? null : null;
      e.wornWeapons = (s.wornWeapons ?? []).map((id) => byId.get(id)).filter((w): w is ItemInfo => !!w);
      e.equippedArm = s.arm !== undefined ? byId.get(s.arm) ?? null : null;
      e.slotWeapons = undefined;
      for (const id of s.slotWeapons ?? []) rememberSlotWeapon(e, byId.get(id));
      rememberSlotWeapon(e, e.held);
      e.killstreaks = s.killstreaks ? new Map(Object.entries(s.killstreaks).map(([id, k]) => [Number(id), k])) : undefined;
      e.spyMask = s.spyMask ?? null;
      e.warPaints = new Map(Object.entries(s.warPaints ?? {}).map(([id, p]) => [Number(id), { ...p }]));
      e.weaponUnusuals = s.weaponUnusuals ? new Map(Object.entries(s.weaponUnusuals).map(([id, v]) => [Number(id), v])) : undefined;
      // (a scene from before each weapon kept its own: its one war paint was the held weapon's)
      if (s.warPaint && e.held && !e.warPaints.has(e.held.id)) e.warPaints.set(e.held.id, { ...s.warPaint });
      e.heldByClass = new Map(Object.entries(s.heldByClass ?? {}));
      e.festive = s.festive?.length ? new Set(s.festive) : undefined;
      e.statClock = s.statClock ? new Map(Object.entries(s.statClock).map(([id, v]) => [Number(id), v])) : undefined;
      e.giftsGiven = s.giftsGiven;
      e.itemAttrs = s.itemAttrs ? new Map(Object.entries(s.itemAttrs).map(([id, a]) => [Number(id), { ...a }])) : undefined;
      e.spells = parseSpells(s.spells);
      e.weaponStyles = s.weaponStyles ? new Map(Object.entries(s.weaponStyles).map(([id, v]) => [Number(id), v])) : undefined;
      e.packOnly = s.packOnly?.length ? new Set(s.packOnly) : undefined;
      if (s.building) e.fx = { ...s.building };
      e.flex = new Map(Object.entries(s.flex));
      e.poseFlex = undefined;
      const cls = gameClassOf(e.cls);
      e.applied = loadout.filter((x) => itemUsableBy(x.item, cls));
      if (s.placement.placed) v.placeActor(e.actor, s.placement.x, s.placement.y, s.placement.z, s.placement.yaw);
      e.actor.setTilt(s.placement.pitch ?? 0, s.placement.roll ?? 0);
      e.actor.setScale(new THREE.Vector3(...(s.placement.scale ?? [1, 1, 1])));
    return e;
  }

  /** Shows the model of a character built from a saved one, with the animation, pose and effects it had. */
  function showSaved(e: Entity, s: SceneEntity): Promise<void> {
    const v = ensureViewer();
    const pose = s.pose ? { pos: Float32Array.from(s.pose.pos), quat: Float32Array.from(s.pose.quat), ...(s.pose.scale ? { scale: Float32Array.from(s.pose.scale) } : {}), bones: s.pose.bones, editing: s.pose.editing } : undefined;
    return show(e, e.cls, {
      seqName: s.anim.sequence ?? undefined,
      encoded: s.anim.encoded,
      playback: () => s.playback,
      pose,
    }).then(async () => {
      if (s.weaponParticles) await v.restoreWeaponEffects(e.actor, s.weaponParticles, loadWeaponShell);
    });
  }

  /** Replaces the scene with a saved one. */
  async function applyScene(scene: SceneFile) {
    editHistory.clear(); // what was done to the scene that is replaced cannot be undone in the new one
    const v = ensureViewer();
    v.cameras.restore(null);
    const { byId, paints } = await itemLookups();

    for (const e of [...entities]) v.removeActor(e.actor);
    entities.length = 0;
    groups = parseGroups(scene.groups);
    sceneFx = (scene.effects ?? []).map((f) => structuredClone(f));
    selFx = new Set();
    nextFx = Math.max(1, ...sceneFx.map((f) => Number(f.id.replace(/\D/g, "")) + 1).filter(Number.isFinite));
    syncFx();
    selected = null;
    gizmoEntity = null;
    v.setActorGizmo(null);

    els.entities.spacing.value = String(scene.spacing);
    els.entities.spacing.oninput?.(new Event("input"));
    els.fov.value = String(scene.fov);
    els.fov.oninput?.(new Event("input"));
    applyLights(scene.light, scene.pointLight);
    setPostItems(postItemsOf(scene));
    // (the scene's sky is the one from before its map: a map that goes now does not give back the last one's)
    skyBeforeMap = null;
    if (!scene.map) removeWorldMap();
    mapSettings = { ...structuredClone(DEFAULT_MAP_SETTINGS), ...(scene.mapSettings ?? {}) };
    applyMapSettings();
    void setSkyState(scene.sky ?? DEFAULT_SKY).catch(() => {}).then(() => {
      if (scene.map) void loadWorldMap(scene.map, scene.mapMoved ?? []);
    });
    void setReflectionState(scene.reflection ?? DEFAULT_REFLECTION).catch(() => {});
    setGroundState(scene.ground ?? DEFAULT_GROUND);
    setWeatherState(scene.weather ?? DEFAULT_WEATHER);
    setBackgroundColor(scene.background ?? DEFAULT_BACKGROUND);
    // (a picture is loaded before it is painted)
    worldBackdrop = scene.backdrop ?? null;
    void loadBackdropPictures([worldBackdrop]).then(() => { if (worldBackdrop === (scene.backdrop ?? null)) viewer?.setWorldBackdrop(worldBackdrop); });
    worldPicker.refresh();
    els.wire.checked = scene.wireframe;
    v.setWireframe(scene.wireframe);
    syncWireButton();
    els.jiggle.checked = scene.jiggle;
    if (els.worldLods.checked !== !!scene.lods) { els.worldLods.checked = !!scene.lods; els.worldLods.onchange?.(new Event("change")); }
    els.worldHoliday.value = scene.holiday ?? "none";
    applyHoliday();
    v.setJiggle(scene.jiggle);

    for (const s of scene.entities) entities.push(buildEntity(s, byId, paints));
    // (a placed effect on a character or prop: by its place in the file's list, now by its id)
    for (const f of sceneFx) if (f.attach) { const host = entities[f.attach.to]; if (host) f.attach = { to: host.id, bone: f.attach.bone }; else delete f.attach; }
    syncFx();
    scene.entities.forEach((s, i) => {
      const host = typeof s.attachIndex === "number" ? entities[s.attachIndex] : undefined;
      if (host && host !== entities[i]) entities[i].attachedTo = host.id;
      // (what a pose brought goes on being the pose's)
      const of = typeof s.poseOfIndex === "number" ? entities[s.poseOfIndex] : undefined;
      if (of && of !== entities[i] && typeof s.poseRole === "string") {
        const e = entities[i];
        e.posePartnerAuto = true;
        if (s.poseRole === "partner") { of.posePartner = e; e.posePartner = of; }
        else if (s.poseRole.startsWith("prop:")) { of.poseProp = e; e.posePropOf = s.poseRole.slice(5); }
      }
    });
    // (a scene saved without characters has none)
    selected = entities[scene.selected] ?? entities[0] ?? null;
    v.select(selected?.actor ?? null);
    if (selected) restoreUi(selected);
    uiStale = false;
    renderEntities();
    v.restoreCamera(scene.camera.position, scene.camera.target);
    v.restoreProjection(scene.viewportProjection);
    v.cameras.restore(scene.cameras);
    await Promise.all(entities.map((e, i) => showSaved(e, scene.entities[i])));
    // the attached props go on their characters once everything is there
    applyListVisibility();
    for (const host of entities) if (entities.some((p) => p.attachedTo === host.id && !p.attachBone)) refreshAttachments(host);
    if (entities.some((p) => p.attachBone)) startBoneAttachments();
    renderEntities();
  }

  /** A scene's saved pose as a pose of this character's skeleton (bones matched by name). */
  function posedFromScene(e: Entity, p: { bones: string[]; pos: Float32Array; quat: Float32Array; scale?: Float32Array }): PoseData | undefined {
    const data = models.get(modelPath(e));
    if (!data) return undefined;
    const names = data.bones.map((b) => b.name);
    const blank = e.actor.snapshotPose() ?? e.actor.bindPose();
    if (!blank) return undefined;
    return poseForSkeleton({ app: "tf2-workbench", kind: "pose", version: 1, model: e.cls, bones: p.bones, pos: Array.from(p.pos), quat: Array.from(p.quat), ...(p.scale ? { scale: Array.from(p.scale) } : {}) }, names, blank).pose;
  }

  const sceneFilters = [{ name: "TF2 Workbench scene", extensions: ["json"] }];
  const boardFilters = [{ name: "TF2 Workbench promo board", extensions: ["json"] }];

  // --- scene tabs: several open scenes share the one viewer; the ones in the background are kept as saved scenes ------------

  interface SceneTab {
    id: number;
    name: string;
    /** The scene as left when the tab was last in front (the open tab's live state is read from the viewer instead). */
    scene: SceneFile | null;
    /** The scene (without the camera) as it was opened or saved, to tell when it has been modified. */
    base: string;
    dirty: boolean;
    path?: string;
    /** A small picture of the view as the tab was left, shown when the pointer rests on the tab (none until it has been in front). */
    preview?: string;
    /**
     * A promo scene in the background keeps its character as it is (parked, out of the view) instead of being built again from its
     * saved scene when it comes back: a switch to it is then a moment's work. Such a scene shares the lights and look of the scene that
     * is open.
     */
    parked?: { entities: Entity[]; groups: HierarchyGroup[]; selected: Entity | null; effects?: PlacedEffect[] };
    /** A promo board (a set's pictures) in place of a scene: shown in the view's place while it is the tab in front. */
    board?: { root: HTMLElement; session: PromoSession; dispose: () => void; receive: ShownBoard["receive"] };
  }
  const tabs: SceneTab[] = [];
  let activeTab: SceneTab | null = null;
  let nextTabId = 1;
  let tabBusy = false;
  const fingerprint = (scene: SceneFile) => JSON.stringify({ ...scene, camera: null });
  const tabStrip = document.getElementById("sceneTabs");
  const strip = tabStrip
    ? createSceneTabs(tabStrip, {
        select: (id) => {
          const t = tabs.find((x) => x.id === id);
          if (!t) return;
          if (t.board) showBoardTab(t);
          else {
            if (activeBoard) hideBoardTab();
            void switchTab(t);
          }
        },
        close: (id) => {
          const t = tabs.find((x) => x.id === id);
          if (t?.board) void closeBoardTab(t);
          else void closeTab(t);
        },
        add: () => void openTab(null),
        rename: (id, name) => {
          const t = tabs.find((x) => x.id === id);
          if (t) t.name = name;
          if (t?.board) scheduleSave(t.board.session);
          renderTabs();
        },
      })
    : null;
  function renderTabs() {
    strip?.render(tabs.map((t) => ({ id: t.id, name: t.name, dirty: t.dirty, preview: t.preview })), (activeBoard ?? activeTab)?.id ?? -1);
    syncIconMode();
  }

  /** Parks the open promo scene's characters: out of the view, kept as they are, to be put back when the scene comes to the front. */
  function parkActive() {
    const t = activeTab;
    const v = ensureViewer();
    if (!t) return;
    for (const e of entities) v.detachActor(e.actor);
    t.parked = { entities: [...entities], groups, selected, effects: sceneFx };
    clearSceneFx();
    entities.length = 0;
    groups = [];
    selected = null;
    gizmoEntity = null;
    v.setActorGizmo(null);
  }

  /** Puts a parked scene's characters back in the view, in place of what is there (which is taken out and disposed of). */
  function unpark(tab: SceneTab) {
    const p = tab.parked;
    if (!p) return;
    tab.parked = undefined;
    const v = ensureViewer();
    editHistory.clear();
    for (const e of [...entities]) v.removeActor(e.actor);
    entities.length = 0;
    gizmoEntity = null;
    v.setActorGizmo(null);
    for (const e of p.entities) {
      v.attachActor(e.actor);
      entities.push(e);
      void applyUnusuals(e);
    }
    groups = p.groups;
    sceneFx = p.effects ?? [];
    syncFx();
    selected = p.selected && entities.includes(p.selected) ? p.selected : entities[0] ?? null;
    if (selected) v.select(selected.actor);
    if (promoQuiet) uiStale = true;
    else {
      if (selected) restoreUi(selected);
      renderEntities();
    }
  }

  /** Disposes of a closed tab's parked characters. */
  function disposeParked(tab: SceneTab) {
    const p = tab.parked;
    if (!p) return;
    tab.parked = undefined;
    for (const e of p.entities) e.actor.dispose();
  }

  /** Stores the open tab's live scene into it. */
  function captureActive() {
    if (!activeTab) return;
    const scene = serializeScene();
    if (!scene) return;
    activeTab.scene = scene;
    activeTab.dirty = fingerprint(scene) !== activeTab.base;
  }

  /** Keeps a picture of the view in the open tab before another scene takes its place. */
  function snapshotActive() {
    if (activeTab && viewer) activeTab.preview = viewer.viewSnapshot() ?? activeTab.preview;
  }

  /** Play and pose modes do not carry over between scenes: a pose in progress is held as a custom pose before the scene is stored. */
  function settleForSwitch() {
    if (promoEditing) finishShotEdit(false, false); // a promo shot edited in 3D is of this scene: the edit is dropped (the board stays as it was)
    if (chartEditing) finishChartEdit(false, false);
    closePaintChart(); // the chart is of a cosmetic of this scene
    rolledExtras = []; // the characters a roll added are this scene's
    stopVoices();
    closeVoiceLines(); // its line is on a character of this scene
    if (play?.active) stopPlay();
    for (const e of entities) if (e.actor.isPosing) e.actor.endPose();
    syncPoseUi();
  }

  /** Replaces the scene by a fresh one with a Soldier (the viewer settings stay as they are). */
  async function applyBlank() {
    clearSceneFx();
    viewer?.clearDecals();
    const v = ensureViewer();
    v.cameras.restore(null);
    setPostItems([{ id: "post-1", kind: "shadow", state: { ...DEFAULT_SHADOW } }]); // a new scene starts with the ground shadow and without fog
    void setSkyState(DEFAULT_SKY);
    void setReflectionState(DEFAULT_REFLECTION).catch(() => {});
    setGroundState(DEFAULT_GROUND);
    setWeatherState(DEFAULT_WEATHER);
    for (const e of [...entities]) v.removeActor(e.actor);
    entities.length = 0;
    groups = [];
    selected = null;
    gizmoEntity = null;
    v.setActorGizmo(null);
    const e = newEntity(v.addActor(), DEFAULT_CLASS, 0);
    entities.push(e);
    selected = e;
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    await show(e, e.cls);
    v.focusBody();
    giveIdleWeapon(e);
  }

  /**
   * A character spawned empty handed takes the stock weapon of the idle it stands in (stand_PRIMARY: the Soldier's Rocket Launcher, the
   * Engineer's Shotgun), once the items are read.
   */
  function giveIdleWeapon(e: Entity) {
    if (isBuildingCls(e.cls) || e.held) return;
    void loadItemDb().then(async (db) => {
      if (!entities.includes(e) || e.held || isBuildingCls(e.cls)) return;
      const seqName = e.anim.seqName || "stand_PRIMARY";
      // (a zombie or a Hale has his melee out: his fists)
      const robot = robotOf(e.cls), g = gameClassOf(e.cls);
      const stock = robot?.zombie || robot?.hale ? db.weapons.find((w) => w.baseItem && itemUsableBy(w, g) && slotForClass(w, g) === "melee")
        : weaponForSequence(db.weapons, /^stand_/i.test(seqName) ? seqName : "stand_PRIMARY", g);
      if (!stock) return;
      e.held = stock;
      e.autoHeld = true;
      if (e === selected) weapons.load(stock);
      await applyLoadout(e, e.applied);
    }).catch(() => {});
  }

  /** The world settings of a new scene: the lights, the background, the field of view, the spacing and the view switches at their defaults (the scene itself is made by applyBlank). */
  function resetWorldToDefaults() {
    pendingLight = { ...DEFAULT_LIGHT, rig: defaultLightingRig(DEFAULT_LIGHT) };
    syncSliders(pendingLight);
    applySliders();
    lightingUi?.sync();
    setPointControls(DEFAULT_POINT_LIGHT);
    applyPoint();
    setBackgroundColor(DEFAULT_BACKGROUND);
    worldBackdrop = null;
    viewer?.setWorldBackdrop(null);
    worldPicker.refresh();
    for (const input of [els.fov, els.entities.spacing]) {
      input.value = input.defaultValue;
      input.oninput?.(new Event("input"));
    }
    els.jiggle.checked = els.jiggle.defaultChecked;
    if (els.worldLods.checked) { els.worldLods.checked = false; els.worldLods.onchange?.(new Event("change")); }
    els.worldHoliday.value = "none";
    applyHoliday();
    els.jiggle.onchange?.(new Event("change"));
    els.wire.checked = false;
    viewer?.setWireframe(false);
    syncWireButton();
  }

  /** A new tab with a copy of the scene that is open. */
  async function newSceneCopy() {
    if (!activeTab) return;
    captureActive();
    const scene = serializeScene();
    if (!scene) return;
    await openTab(parseScene(JSON.stringify(scene)), `${activeTab.name} copy`);
  }

  /** A new tab with the default scene: a Soldier, the default lights, background, sky, ground and post-processing, no cameras. */
  async function newSceneDefault() {
    await openTab(null, undefined, undefined, async () => {
      await applyBlank();
      resetWorldToDefaults();
    });
  }

  /** "Scene N" with the lowest N no open tab uses. */
  function defaultName() {
    let n = 1;
    while (tabs.some((t) => t.name === `Scene ${n}`)) n++;
    return `Scene ${n}`;
  }

  function freshTab(name?: string): SceneTab {
    const id = nextTabId++;
    return { id, name: name ?? defaultName(), scene: null, base: "", dirty: false };
  }

  /** Stores the live scene as the open tab's scene and its unmodified state. */
  function markClean(tab: SceneTab) {
    const now = serializeScene();
    if (!now) return;
    tab.scene = now;
    tab.base = fingerprint(now);
    tab.dirty = false;
  }

  /** A new scene with just this cosmetic or weapon (on the class that can use it, the current one when possible), framed in the view. */
  async function inspectItem(item: ItemInfo, weapon: boolean) {
    const current = selected;
    const usable = (cls: string) => itemUsableBy(item, gameClassOf(cls));
    const cls = current && usable(current.cls) ? current.cls : CLASSES.find((c) => itemUsableBy(item, c[2]))?.[1] ?? current?.cls ?? DEFAULT_CLASS;
    const team = current?.team ?? 0;
    await openTab(null, item.displayName, undefined, async () => {
      const v = ensureViewer();
      v.cameras.restore(null);
      for (const e of [...entities]) v.removeActor(e.actor);
      entities.length = 0;
      groups = [];
      selected = null;
      gizmoEntity = null;
      v.setActorGizmo(null);
      const e = newEntity(v.addActor(), cls, team);
      e.actor.setVisibleRegions(weapon ? [] : defaultBodyGroupsFor(cls, item.equipRegions));
      e.actor.setInspectOnly(true);
      const equipped: Equipped[] = weapon ? [] : [{ item, paint: null, style: 0 }];
      e.items = { loadout: equipped, activeId: weapon ? null : item.id };
      e.held = weapon ? item : null;
      e.applied = equipped;
      entities.push(e);
      selected = e;
      v.select(e.actor);
      restoreUi(e);
      renderEntities();
      await show(e, cls, { seqName: "ref" }); // the reference pose
      await applyLoadout(e, e.applied); // the cosmetics are in before the camera frames them
      v.focusInspect();
    });
  }

  // --- the backpack icon studio ---------------------------------------------------------------------------------------------

  const iconFrame = document.getElementById("iconFrame") as HTMLElement;
  const iconBar = document.getElementById("iconBar") as HTMLElement;
  const iconStatus = document.getElementById("iconStatus") as HTMLElement;
  const iconPanel = document.getElementById("iconPanel") as HTMLElement;

  // The fades of the top and the bottom of the picture: their switches and shapes, remembered, with a band in the frame for each that
  // shows where and how it eases out.
  const FADE_KEY = "tf2workbench.iconFade";
  type FadeEdgeState = { on: boolean; height: number; curve: number };
  const iconFade: Record<"top" | "bottom", FadeEdgeState> = { top: { on: false, height: 40, curve: 1.5 }, bottom: { on: true, height: 60, curve: 1.5 } };
  try {
    const saved = JSON.parse(localStorage.getItem(FADE_KEY) ?? "null");
    const read = (into: FadeEdgeState, s: unknown) => {
      if (!s || typeof s !== "object") return;
      const o = s as Partial<FadeEdgeState>;
      into.on = o.on !== false;
      if (Number.isFinite(o.height)) into.height = o.height!;
      if (Number.isFinite(o.curve)) into.curve = o.curve!;
    };
    // (saved before the top had a fade: the one fade was the bottom's)
    if (saved && typeof saved === "object" && ("top" in saved || "bottom" in saved)) { read(iconFade.top, saved.top); read(iconFade.bottom, saved.bottom); }
    else read(iconFade.bottom, saved);
  } catch {
    // storage unavailable: the defaults
  }
  const SAFE_ROWS = ICON_SAFE_ROWS.end - ICON_SAFE_ROWS.start;
  const fadeEdges = (["top", "bottom"] as const).map((edge) => {
    const box = iconPanel.querySelector<HTMLElement>(`.iconFadeEdge[data-edge="${edge}"]`)!;
    return {
      edge,
      box,
      on: box.querySelector<HTMLInputElement>('input[data-k="on"]')!,
      height: Array.from(box.querySelectorAll<HTMLInputElement>('input[data-k="height"]')),
      curve: Array.from(box.querySelectorAll<HTMLInputElement>('input[data-k="curve"]')),
      band: iconFrame.querySelector<HTMLElement>(`.iconFadeBand[data-edge="${edge}"]`)!,
    };
  });
  const edgeFade = (s: FadeEdgeState) => (s.on && s.height > 0 ? { height: s.height, curve: s.curve } : null);
  /** The fades to apply to the picture (null: none). */
  const currentFade = (): IconFade | null => {
    const top = edgeFade(iconFade.top), bottom = edgeFade(iconFade.bottom);
    return top || bottom ? { top, bottom } : null;
  };
  function showIconFade() {
    for (const f of fadeEdges) {
      const s = iconFade[f.edge];
      f.on.checked = s.on;
      for (const input of f.height) input.value = String(s.height);
      for (const input of f.curve) input.value = String(s.curve);
      for (const input of [...f.height, ...f.curve]) input.disabled = !s.on;
      f.box.classList.toggle("off", !s.on);
      // the band: how much of the picture this edge's fade leaves at each of its rows, as darkness over the black behind it
      const fade = edgeFade(s);
      f.band.hidden = !fade;
      if (!fade) continue;
      const rows = Math.min(s.height, SAFE_ROWS);
      const first = f.edge === "top" ? ICON_SAFE_ROWS.start : ICON_SAFE_ROWS.end - rows;
      f.band.style.top = `${(first / 512) * 100}%`;
      f.band.style.height = `${(rows / 512) * 100}%`;
      const alone: IconFade = f.edge === "top" ? { top: fade, bottom: null } : { top: null, bottom: fade };
      const stops = Array.from({ length: 9 }, (_, i) => `rgba(0,0,0,${(1 - fadeAmount(first + (rows * i) / 8, alone)).toFixed(3)}) ${(i / 8) * 100}%`);
      f.band.style.background = `linear-gradient(to bottom, ${stops.join(", ")})`;
    }
  }
  function saveIconFade() {
    showIconFade();
    try {
      localStorage.setItem(FADE_KEY, JSON.stringify(iconFade));
    } catch {
      // not remembered
    }
  }
  for (const f of fadeEdges) {
    const s = iconFade[f.edge];
    f.on.onchange = () => { s.on = f.on.checked; saveIconFade(); };
    for (const key of ["height", "curve"] as const) {
      for (const input of f[key]) {
        input.oninput = () => {
          const v = Number(input.value);
          if (!Number.isFinite(v)) return;
          s[key] = key === "height" ? Math.max(0, Math.min(SAFE_ROWS, v)) : Math.max(0.1, Math.min(8, v));
          // the slider and the number box follow each other (not the one being typed in)
          for (const other of f[key]) if (other !== input) other.value = String(s[key]);
          saveIconFade();
        };
      }
    }
  }

  // The field of view icons are taken with: remembered, 5 degrees at first (a long lens, as the game's icons are flat).
  const FOV_KEY = "tf2workbench.iconFov";
  let iconFov = ICON_FOV;
  try {
    const saved = Number(localStorage.getItem(FOV_KEY) ?? NaN);
    if (Number.isFinite(saved) && saved >= 1 && saved <= 90) iconFov = saved;
  } catch {
    // the default
  }
  const fovInputs = [document.getElementById("iconFov"), document.getElementById("iconFovNumber")] as HTMLInputElement[];
  const fovReset = document.getElementById("iconFovReset") as HTMLButtonElement;
  function setIconFov(deg: number, from?: HTMLInputElement) {
    iconFov = Math.max(1, Math.min(90, Math.round(deg * 10) / 10));
    for (const input of fovInputs) if (input !== from) input.value = String(iconFov);
    fovReset.disabled = iconFov === ICON_FOV;
    if (iconTab && activeTab === iconTab) viewer?.setFixedVerticalFov(iconFov, true); // (the item keeps its size in the frame)
    try {
      localStorage.setItem(FOV_KEY, String(iconFov));
    } catch {
      // not remembered
    }
  }
  for (const input of fovInputs) input.oninput = () => { const v = Number(input.value); if (Number.isFinite(v) && v > 0) setIconFov(v, input); };
  fovReset.onclick = () => setIconFov(ICON_FOV);

  // The parts of the character drawn in the icon (the same switches as the properties panel's Bodygroups), always in sight here.
  const iconParts = document.getElementById("iconParts") as HTMLElement;
  const iconPartButtons = ["iconPartsAuto", "iconPartsAll", "iconPartsNone"].map((id) => document.getElementById(id) as HTMLButtonElement);
  function setIconParts(parts: Iterable<string>) {
    const e = selected;
    if (!e) return;
    e.actor.setVisibleRegions(new Set(parts));
    renderBodygroups(); // (and the studio's list)
  }
  function renderIconParts() {
    iconParts.replaceChildren();
    const e = selected;
    const groups = e?.actor.bodyGroups ?? [];
    for (const b of iconPartButtons) b.disabled = groups.length === 0;
    if (!e || groups.length === 0) {
      const none = document.createElement("div");
      none.className = "dim hint";
      none.textContent = "This character has no parts to hide.";
      iconParts.appendChild(none);
      return;
    }
    const shown = e.actor.visibleRegions;
    const all = shown.has("*");
    for (const g of groups) {
      const row = document.createElement("label");
      row.className = "iconPart";
      row.title = g.id;
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = all || shown.has(g.id);
      check.onchange = () => {
        const next = new Set(all ? groups.map((x) => x.id) : shown);
        if (check.checked) next.add(g.id); else next.delete(g.id);
        setIconParts(next);
      };
      row.append(check, g.label);
      iconParts.appendChild(row);
    }
  }
  // Hiding by hand: the box, lasso and brush over the view, on the item's triangles or the merc's.
  let hideTarget: "items" | "body" = "items";
  const hideTargetButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#iconHideTarget button"));
  const hideToolButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#iconHideTools button"));
  const hideReset = document.getElementById("iconHideReset") as HTMLButtonElement;
  const brushRow = document.getElementById("iconBrushRow") as HTMLElement;
  const brushInputs = [document.getElementById("iconBrush"), document.getElementById("iconBrushNumber")] as HTMLInputElement[];
  const hideView = document.getElementById("viewTools")?.parentElement ?? els.wrap;
  const hideTools = createHideTools(hideView, {
    beginSelect: () => (selected && viewer ? viewer.beginSelect(selected.actor, hideTarget) : null),
    viewStamp: () => (viewer ? viewer.camera.matrixWorld.elements.join(",") + "," + viewer.camera.fov + "," + viewer.camera.aspect : ""),
    toolChanged: (tool) => {
      for (const b of hideToolButtons) b.classList.toggle("on", b.dataset.tool === tool);
      brushRow.hidden = tool !== "brush";
    },
    stroked: () => syncHideReset(),
  });
  function syncHideReset() {
    const a = selected?.actor;
    hideReset.disabled = !a || !(hideTarget === "items" ? a.hasItemMask : a.hasHandMask);
  }
  for (const b of hideTargetButtons) {
    b.onclick = () => {
      hideTarget = b.dataset.t === "body" ? "body" : "items";
      for (const x of hideTargetButtons) x.classList.toggle("on", x === b);
      syncHideReset();
    };
  }
  for (const b of hideToolButtons) b.onclick = () => hideTools.setTool(hideTools.tool === b.dataset.tool ? null : (b.dataset.tool as HideTool));
  for (const input of brushInputs) {
    input.oninput = () => {
      const v = Number(input.value);
      if (!Number.isFinite(v) || v <= 0) return;
      hideTools.setBrushSize(v);
      for (const other of brushInputs) if (other !== input) other.value = String(v);
    };
  }
  hideReset.onclick = () => {
    const a = selected?.actor;
    if (!a) return;
    if (hideTarget === "items") a.clearItemMask();
    else a.setHandMaskState(undefined);
    syncHideReset();
  };

  // Auto: what the item's equip region shows, as when the studio opened
  iconPartButtons[0].onclick = () => { if (selected) setIconParts(defaultBodyGroupsFor(selected.cls, [compiler.session.data.region])); };
  iconPartButtons[1].onclick = () => { selected?.actor.setHandMaskState(undefined); setIconParts((selected?.actor.bodyGroups ?? []).map((g) => g.id)); };
  iconPartButtons[2].onclick = () => setIconParts([]);

  function setIconStatus(text: string, bad = false) {
    iconStatus.textContent = text;
    iconStatus.classList.toggle("err", bad);
    iconStatus.title = text;
  }

  /** The studio's view: black behind, the chosen vertical field of view (5 degrees at first) (the square the view's full height shows), no grid or markers. */
  function enterIconMode(v: Viewer) {
    iconSaved = { grid: gridOn, indicators: lightsOn };
    v.setBackground(0x000000);
    v.setFixedVerticalFov(iconFov, true); // (the camera framed the item at the view's own field of view: it keeps its size)
    v.gridVisible = false;
    v.lightIndicators = false;
    els.wrap.classList.add("iconStudio");
    iconFrame.hidden = false;
    iconBar.hidden = false;
    iconPanel.hidden = false;
    showIconFade();
    setIconFov(iconFov);
    renderIconParts();
    syncHideReset();
    setIconStatus("");
  }

  function exitIconMode() {
    iconTab = null;
    const v = viewer;
    if (v) {
      v.setBackground(null);
      v.setFixedVerticalFov(null);
      v.gridVisible = iconSaved.grid;
      v.lightIndicators = iconSaved.indicators;
    }
    els.wrap.classList.remove("iconStudio");
    iconFrame.hidden = true;
    iconBar.hidden = true;
    iconPanel.hidden = true;
    hideTools.setTool(null);
    if (compilerOn) compiler.selectionChanged();
  }

  /** The studio ends when another scene is open. */
  function syncIconMode() {
    if (iconTab && activeTab !== iconTab) exitIconMode();
  }

  /**
   * Opens the compiler's item alone in a scene of its own (like inspecting an item), with the studio's view: a square frame of 512x512
   * with the rows the picture must stay between, 5 degrees of field of view (or the one chosen), black behind, the lights at their defaults and no
   * post-processing.
   */
  async function openIconStudio() {
    if (iconTab && activeTab === iconTab) return;
    const current = selected;
    if (!current || !compilerPreview) return;
    const { cls, team } = current;
    iconOrigin = activeTab;
    await openTab(null, `${compiler.session.data.name.trim() || "item"} icon`, undefined, async () => {
      iconTab = activeTab;
      const v = ensureViewer();
      v.cameras.restore(null);
      for (const e of [...entities]) v.removeActor(e.actor);
      entities.length = 0;
      groups = [];
      selected = null;
      gizmoEntity = null;
      v.setActorGizmo(null);
      pendingLight = { ...DEFAULT_LIGHT, rig: defaultLightingRig(DEFAULT_LIGHT) };
      syncSliders(pendingLight);
      applySliders();
      lightingUi?.sync();
      setPointControls(DEFAULT_POINT_LIGHT);
      applyPoint();
      setPostItems([]);
      void setSkyState(DEFAULT_SKY);
      void setReflectionState(DEFAULT_REFLECTION).catch(() => {});
      // no ground plane in an icon
      setGroundState(DEFAULT_GROUND, "off");
      els.wire.checked = false;
      v.setWireframe(false);
      syncWireButton();
      const e = newEntity(v.addActor(), cls, team);
      // the parts of the character the body parts system shows for the item's equip region (the head for a hat), as when an item is inspected; the
      // item's Hides chips still apply and the parts picker hides the rest
      e.actor.setVisibleRegions(defaultBodyGroupsFor(cls, [compiler.session.data.region]));
      e.actor.setInspectOnly(true);
      e.items = { loadout: [], activeId: null };
      e.held = null;
      e.applied = [];
      entities.push(e);
      selected = e;
      v.select(e.actor);
      restoreUi(e);
      renderEntities();
      showCompilerItem(compilerPreview); // the item goes onto this character
      await show(e, cls, { seqName: "ref" });
      // no cigarette smoke in a backpack icon: a Spy puts it out here
      if (e.actor.conditions.cig) {
        v.setConditions(e.actor, { ...e.actor.conditions, cig: false });
        void syncConditions(e);
        void applyUnusuals(e);
      }
      await compiler.updatePreviewNow();
      await applyLoadout(e, e.applied); // the item is in before the camera frames it
      v.focusInspect();
      enterIconMode(v);
    });
  }

  /** Closes the studio and goes back to the scene it was opened from (no questions: nothing in it is worth saving). */
  async function closeIconStudio() {
    const tab = iconTab;
    if (!tab || tabBusy || activeTab !== tab) return;
    tabBusy = true;
    try {
      settleForSwitch();
      const at = tabs.indexOf(tab);
      tabs.splice(at, 1);
      const next = iconOrigin && tabs.includes(iconOrigin) && iconOrigin.scene ? iconOrigin : tabs[at - 1] ?? tabs[at];
      if (next?.scene) {
        activeTab = next;
        renderTabs(); // the studio's view settings are put back here
        await applyScene(next.scene);
        syncPoseUi();
      } else {
        const fresh = freshTab();
        tabs.push(fresh);
        activeTab = fresh;
        await applyBlank();
        syncPoseUi();
        markClean(fresh);
      }
    } finally {
      tabBusy = false;
      renderTabs();
    }
  }

  /** Renders the icon, saves it as <name>_icon.tga and puts it in the compiler's icon slot. */
  async function createIcon() {
    const v = viewer, e = selected;
    if (!v || !e || !iconTab) return;
    const name = compiler.session.itemName;
    if (!name) { setIconStatus("Name the item first: the icon is saved as <name>_icon.tga.", true); return; }
    setIconStatus("Rendering…");
    try {
      const rgba = await v.captureIcon(e.actor);
      // what is outside the safe rows is cut away; the bottom eases out when the fade is on
      maskIcon(rgba, currentFade());
      const bytes = encodeTga(rgba, 512, 512);
      const problem = iconProblem(decodeTga(bytes));
      const path = await saveItemIcon(name, bytes);
      await compiler.session.setIcon(path);
      compiler.render();
      const file = path.replace(/\\/g, "/").split("/").pop();
      if (problem) { setIconStatus(`Saved ${file}, but it ${problem}. Reframe and try again.`, true); return; }
      // the icon is made and in its slot: back to the scene the item is being built in
      await closeIconStudio();
    } catch (error) {
      setIconStatus(String(error), true);
    }
  }
  (document.getElementById("iconCreate") as HTMLButtonElement).onclick = () => void createIcon();

  async function openTab(scene: SceneFile | null, name?: string, path?: string, build?: () => Promise<void>) {
    if (tabBusy) return;
    tabBusy = true;
    try {
      settleForSwitch();
      captureActive();
      if (isPromoTab(activeTab)) parkActive();
      else snapshotActive();
      const tab = freshTab(name);
      tab.path = path;
      tabs.push(tab);
      activeTab = tab;
      // (the placed effects are the scene's: a new one starts without the last one's, nor the blood and holes it was left with)
      clearSceneFx();
      viewer?.clearDecals();
      if (scene) await applyScene(scene);
      else if (build) await build();
      else await applyBlank();
      syncPoseUi();
      markClean(tab);
    } finally {
      tabBusy = false;
      syncWorldForTab();
      renderTabs();
    }
  }

  async function switchTab(tab: SceneTab | undefined) {
    if (!tab || tab === activeTab || tabBusy || !tab.scene) return;
    tabBusy = true;
    try {
      settleForSwitch();
      captureActive();
      // a promo scene is parked, not rebuilt: its character waits out of the view, and comes back as it was in a moment
      if (isPromoTab(activeTab)) parkActive();
      else snapshotActive();
      activeTab = tab;
      renderTabs();
      if (tab.parked) unpark(tab);
      else await applyScene(tab.scene);
      syncPoseUi();
    } finally {
      tabBusy = false;
      syncWorldForTab();
      renderTabs();
    }
  }

  /** Asks what to do with a scene that is being closed; resolves to the choice and whether to stop asking. */
  function askClose(tab: SceneTab): Promise<{ choice: "save" | "discard" | "cancel"; stopAsking: boolean }> {
    return new Promise((resolve) => {
      const back = document.createElement("div");
      back.className = "sceneDialogBack";
      back.innerHTML = `<div class="sceneDialog" role="dialog" aria-modal="true"><p></p>
        <label class="ask"><input type="checkbox" /> Do not ask again (can be changed in Settings)</label>
        <div class="btns"><button data-c="cancel">Cancel</button><button data-c="discard">${tab.dirty ? "Do not save" : "Close"}</button>${tab.dirty ? '<button data-c="save" class="primary">Save…</button>' : ""}</div></div>`;
      const text = back.querySelector("p") as HTMLElement;
      text.textContent = tab.dirty ? `"${tab.name}" has changes that are not saved to a file. Close it?` : `Close "${tab.name}"?`;
      const box = back.querySelector("input") as HTMLInputElement;
      const done = (choice: "save" | "discard" | "cancel") => {
        document.removeEventListener("keydown", onKey, true);
        back.remove();
        resolve({ choice, stopAsking: box.checked && choice !== "cancel" });
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") {
          ev.stopPropagation();
          done("cancel");
        }
      };
      document.addEventListener("keydown", onKey, true);
      back.onclick = (ev) => {
        const c = (ev.target as HTMLElement).closest<HTMLElement>("button")?.dataset.c;
        if (c) done(c as "save" | "discard" | "cancel");
        else if (ev.target === back) done("cancel");
      };
      document.body.appendChild(back);
      (back.querySelector("button[data-c=cancel]") as HTMLElement).focus();
    });
  }

  async function closeTab(tab: SceneTab | undefined) {
    if (!tab || tabBusy) return;
    if (tab === activeTab) captureActive();
    if (settings().confirmCloseScene) {
      const { choice, stopAsking } = await askClose(tab);
      if (stopAsking) void updateSetting("confirmCloseScene", false);
      if (choice === "cancel") return;
      if (choice === "save") {
        if (tab !== activeTab) await switchTab(tab);
        await saveSceneToFile();
        if (tab.dirty) return; // the save was cancelled or failed
      }
    }
    const at = tabs.indexOf(tab);
    forgetPromoTab(tab);
    if (tab !== activeTab) {
      tabs.splice(at, 1);
      disposeParked(tab);
      renderTabs();
      return;
    }
    tabBusy = true;
    try {
      settleForSwitch();
      tabs.splice(at, 1);
      const next = tabs.slice(at).find((t) => !t.board) ?? tabs.slice(0, at).reverse().find((t) => !t.board);
      if (next?.scene) {
        activeTab = next;
        renderTabs();
        if (next.parked) unpark(next);
        else await applyScene(next.scene);
        syncPoseUi();
      } else {
        // closing the only scene leaves a fresh one
        const fresh = freshTab();
        tabs.push(fresh);
        activeTab = fresh;
        await applyBlank();
        syncPoseUi();
        markClean(fresh);
      }
    } finally {
      tabBusy = false;
      renderTabs();
    }
  }

  const baseName = (path: string) => path.replace(/^.*[\\/]/, "").replace(/\.json$/i, "");

  async function saveSceneToFile() {
    settleForSwitch();
    const scene = serializeScene();
    if (!scene) return;
    try {
      const path = await save({ defaultPath: `${activeTab?.name ?? "scene"}.json`, filters: sceneFilters });
      if (!path) return;
      await writeTextFile(path, JSON.stringify(scene, null, 2));
      if (activeTab) {
        activeTab.path = path;
        activeTab.name = baseName(path);
        activeTab.scene = scene;
        activeTab.base = fingerprint(scene);
        activeTab.dirty = false;
        renderTabs();
      }
      els.capture.status.textContent = `Saved scene: ${path}`;
    } catch (err) {
      els.capture.status.textContent = `Could not save the scene: ${String(err)}`;
    }
  }

  /** A scene file opens in a tab of its own. */
  async function loadSceneFromFile() {
    try {
      const path = await open({ multiple: false, filters: sceneFilters });
      if (typeof path !== "string") return;
      const scene = parseScene(await readTextFile(path));
      await openTab(scene, baseName(path), path);
      els.capture.status.textContent = `Loaded scene: ${path}`;
    } catch (err) {
      els.capture.status.textContent = `Could not load the scene: ${String(err)}`;
    }
  }
  /** A promo board in a file of its own (name.board.json): its pages, layers, shots and images, to open again or pass on. */
  async function saveBoardToFile(tab: SceneTab) {
    const b = tab.board;
    if (!b) return;
    try {
      const picked = await save({ defaultPath: `${tab.name.replace(/^Promo:\s*/, "").replace(/[\\/:*?"<>|]+/g, "_") || "board"}.board.json`, filters: boardFilters });
      if (!picked) return;
      const path = /\.board\.json$/i.test(picked) ? picked : picked.replace(/(\.json)?$/i, ".board.json");
      const s = b.session;
      await writeTextFile(path, await boardFileText({ name: tab.name, title: s.title, set: [...s.ids], cls: s.cls, pictures: s.pictures }));
      els.capture.status.textContent = `Saved promo board: ${path}`;
    } catch (err) {
      els.capture.status.textContent = `Could not save the promo board: ${String(err)}`;
    }
  }

  /** The text of a board file as a board of its own, in a tab, shown (`fallback`: its name when the file has none). */
  async function openBoardText(text: string, fallback: string) {
    const { saved, pictures } = await readBoardFile(text);
    const mine = newSession(saved.title, saved.set, saved.cls);
    sessions.add(mine);
    if (!openBoard(mine, saved.name || `Promo: ${fallback}`, pictures, true)) { sessions.delete(mine); throw new Error("the board could not be shown"); }
    scheduleSave(mine); // (kept in the app's folder like any board from now on)
  }

  /** A board file opens as a board of its own, in a tab, shown. */
  async function loadBoardFromFile() {
    try {
      const path = await open({ multiple: false, filters: boardFilters });
      if (typeof path !== "string") return;
      await openBoardText(await readTextFile(path), path.replace(/^.*[\\/]/, "").replace(/\.board\.json$/i, ""));
      els.capture.status.textContent = `Opened promo board: ${path}`;
    } catch (err) {
      els.capture.status.textContent = `Could not open the promo board: ${String(err)}`;
    }
  }

  /** The lights, or the post-processing effects, of the scene in a file of their own (name.l.json, name.p.json). */
  async function saveScenePart(part: ScenePart) {
    settleForSwitch();
    if (!viewer || !entities.length) return;
    const head = { app: "tf2-workbench", kind: part, version: 1 } as const;
    const post = capturePost();
    const file = part === "lights"
      ? { ...head, light: viewer.getLight(), pointLight: viewer.getPointLight() }
      : { ...head, shadows: post.shadows, fogs: post.fogs, rimLights: post.rimLights, aos: post.aos, look: post.look };
    try {
      const picked = await save({ defaultPath: `${activeTab?.name ?? "scene"}${PART_SUFFIX[part]}`, filters: partFilter(part) });
      if (!picked) return;
      const path = partPath(picked, part);
      await writeTextFile(path, JSON.stringify(file, null, 2));
      els.capture.status.textContent = `Saved ${PART_LABEL[part]}: ${path}`;
    } catch (err) {
      els.capture.status.textContent = `Could not save the ${PART_LABEL[part]}: ${String(err)}`;
    }
  }

  /** The lights, or the post-processing effects, of a file take the place of the ones the scene has. */
  async function loadScenePart(part: ScenePart) {
    if (!viewer || !entities.length) { els.capture.status.textContent = `Open a scene before loading ${PART_LABEL[part]}.`; return; }
    try {
      const path = await open({ multiple: false, filters: partFilter(part) });
      if (typeof path !== "string") return;
      const text = await readTextFile(path);
      if (part === "lights") {
        const lights = parseLightsFile(text);
        applyLights(lights.light, lights.pointLight);
      } else setPostItems(postItemsOf(parsePostFile(text) as PostSource));
      els.capture.status.textContent = `Loaded ${PART_LABEL[part]}: ${path}`;
    } catch (err) {
      els.capture.status.textContent = `Could not load the ${PART_LABEL[part]}: ${String(err)}`;
    }
  }
  if (import.meta.env.DEV) (window as unknown as { __workbenchScene: unknown }).__workbenchScene = { serializeScene, applyScene, applyLights, postItemsOf, setPostItems, capturePost, saveScenePart, loadScenePart, loadShell: (path: string) => loadWeaponShell(path), recordVideo: (o: VideoOptions) => recordVideo(viewer!, o, () => {}, new AbortController().signal) };

  els.capture.paintChart.onclick = () => makePaintChart();
  /**
   * Reload models: what was read from the files (models, materials, textures, animations) is forgotten and the scene is built again from
   * them as they are now, as it is (a model edited and compiled again shows without restarting the program).
   */
  let reloading = false;
  async function reloadModels() {
    if (reloading) return;
    reloading = true;
    const scene = serializeScene();
    els.info.textContent = "Reloading the models…";
    try {
      await refreshCustomContent().catch(() => false);
      await forgetReadFiles();
      models.clear();
      materials.clear();
      materialErrors.clear();
      forgetClips();
      for (const cache of [clockClips, sequenceClips, activityClips, idleClips, flinchClips, vmSequenceIndex, swapSources]) cache.clear();
      swapBuilt.clear();
      viewer?.mats.textures.clear();
      if (scene) await applyScene(scene);
      els.info.textContent = "Models reloaded.";
    } catch (err) {
      els.info.textContent = `Could not reload the models: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      reloading = false;
    }
  }
  els.capture.menu.onclick = () => openMenu(els.capture.menu, [
    { label: "Reload models", hint: "edited files", run: () => void reloadModels() },
    { label: "New scene", separator: true, children: [
      { label: "Copy", hint: "of this scene", run: () => void newSceneCopy() },
      { label: "Default", hint: undefined, run: () => void newSceneDefault() },
    ] },
    { label: "New promo board", hint: undefined, run: () => newBlankBoard() },
    (() => {
      const boards = tabs.filter((t) => t.board && sessions.has(t.board.session));
      return {
        label: "Save promo board", hint: boards.length ? undefined : "none open", disabled: !boards.length,
        children: boards.length ? boards.map((t) => {
          const same = boards.filter((x) => x.name === t.name);
          return { label: same.length > 1 ? `${t.name} (${same.indexOf(t) + 1})` : t.name, hint: ".board.json", run: () => void saveBoardToFile(t) };
        }) : undefined,
      };
    })(),
    { label: "Open promo board…", hint: ".board.json", run: () => void loadBoardFromFile() },
    { label: "Save scene", children: [
      { label: "All", hint: ".json", run: () => void saveSceneToFile() },
      { label: "Lights", hint: PART_SUFFIX.lights, run: () => void saveScenePart("lights") },
      { label: "Post-processing", hint: PART_SUFFIX.post, run: () => void saveScenePart("post") },
    ] },
    { label: "Load scene", children: [
      { label: "All", hint: ".json", run: () => void loadSceneFromFile() },
      { label: "Lights", hint: PART_SUFFIX.lights, run: () => void loadScenePart("lights") },
      { label: "Post-processing", hint: PART_SUFFIX.post, run: () => void loadScenePart("post") },
    ] },
  ]);

  /** All open scenes are stored as the session shortly after they change, to come back at the next start. */
  let lastSession = "";
  let autosave = 0;
  let previewDue = false;
  function startAutosave() {
    if (autosave) return;
    autosave = window.setInterval(() => void autosaveTick(), 2000);
  }
  /**
   * Stores the open scenes as the session when they changed (`force`: now, even with the view busy, as the app closes). A promo's own
   * scenes (a role's character, dressed for its shots) are not part of it: they are made again from the board, and one not yet captured
   * stopped every save until it was.
   */
  async function autosaveTick(force = false): Promise<void> {
    {
      if (tabBusy && !force) return;
      const before = activeTab?.dirty;
      captureActive();
      if (activeTab?.dirty !== before) renderTabs();
      const scenes = tabs.filter((t) => !t.board && !isPromoTab(t)); // (a promo board is kept on its own, and its scenes with it)
      // (a scene still being made has nothing to keep yet: the session waits for it rather than leave it out)
      if (!scenes.length || scenes.some((t) => !t.scene)) return;
      const session = {
        app: "tf2-workbench",
        tabs: scenes.map((t) => ({ name: t.name, path: t.path ?? null, base: t.base, scene: t.scene })),
        active: Math.max(0, activeTab ? scenes.indexOf(activeTab) : 0),
      };
      // compared without the pictures; the open tab's picture is taken a tick after the scene last changed (what is loading has had time to show)
      const text = JSON.stringify(session);
      if (text === lastSession) {
        if (!previewDue && !force) return;
        previewDue = false;
        snapshotActive();
      } else {
        lastSession = text;
        previewDue = true;
      }
      const withPreviews = { ...session, tabs: session.tabs.map((s, i) => ({ ...s, preview: scenes[i].preview ?? null })) };
      await saveSession(JSON.stringify(withPreviews)).catch(() => {});
    }
  }

  /** Everything not yet written goes now: the session and the promo boards (as the app closes). */
  async function flushSaves() {
    lastSession = "";
    await Promise.all([autosaveTick(true), ...[...sessions].filter((x) => x.board).map((x) => saveBoardNow(x))]);
  }
  // closing the window writes what the timers had not yet (a change made in the last seconds was lost); a write that hangs does not keep
  // the window open
  void getCurrentWindow().onCloseRequested(async () => {
    await Promise.race([flushSaves(), new Promise((r) => window.setTimeout(r, 4000))]);
  }).catch(() => { /* not in the app */ });

  /** The tabs as the last session left them (or its single scene, from before there were tabs). */
  async function restoreSession(text: string) {
    const raw = JSON.parse(text);
    if (!Array.isArray(raw.tabs)) {
      const t = freshTab();
      tabs.push(t);
      activeTab = t;
      await applyScene(parseScene(text));
      markClean(t);
      return;
    }
    const restored: { tab: SceneTab; scene: SceneFile }[] = [];
    for (const r of raw.tabs) {
      try {
        const scene = parseScene(JSON.stringify(r.scene));
        const tab = freshTab(typeof r.name === "string" ? r.name : undefined);
        tab.scene = scene;
        // the baseline it was saved with is kept, so the modified mark survives a restart
        tab.base = typeof r.base === "string" ? r.base : fingerprint(scene);
        tab.dirty = fingerprint(scene) !== tab.base;
        if (typeof r.path === "string") tab.path = r.path;
        if (typeof r.preview === "string" && r.preview.startsWith("data:image/")) tab.preview = r.preview;
        restored.push({ tab, scene });
      } catch (err) {
        console.warn("skipped a stored scene:", err);
      }
    }
    if (!restored.length) return;
    const front = restored[Math.min(Math.max(0, Number(raw.active) || 0), restored.length - 1)];
    for (const r of restored) tabs.push(r.tab);
    activeTab = front.tab;
    await applyScene(front.scene);
  }

  /** The scene starts as the last session left it, or with one Soldier. */
  async function startFirstEntity() {
    const v = ensureViewer();
    await loadSettings();
    if (settings().restoreLastScene) {
      try {
        const text = await loadSession();
        if (text) await restoreSession(text);
      } catch (err) {
        console.warn("could not restore the last scene:", err);
      }
    }
    await restoreBoards();
    if (entities.length === 0) {
      const e = newEntity(v.addActor(), DEFAULT_CLASS, 0);
      entities.push(e);
      selected = e;
      restoreUi(e);
      renderEntities();
      await show(e, e.cls);
      giveIdleWeapon(e);
    }
    if (!activeTab) {
      // (before the boards brought back: a scene comes first in the strip)
      activeTab = freshTab();
      for (const t of tabs.filter((x) => !x.board)) tabs.splice(tabs.indexOf(t), 1);
      tabs.unshift(activeTab);
      markClean(activeTab);
    }
    // there is always a custom board beside the scene (an empty one when none was kept), so its Add menu is there to be found
    if (![...sessions].some((x) => x.board && x.ids.size === 0)) newBlankBoard(false);
    renderTabs();
    startAutosave();
  }

  // The Add menu of the outliner: a character, a buildable, a light or a camera
  const ICON = {
    character: "userRound", buildable: "wrench", prop: "box", light: "lightbulb", camera: "video", sun: "sun", point: "circleDot", spot: "flashlight",
    area: "rectangleHorizontal", folder: "folder", classes: "users", heads: "scanFace", map: "map", npc: "bot", effect: "sparkles",
  } as const satisfies Record<string, IconName>;
  const propsRoot = document.getElementById("propsPane");
  if (propsRoot) createPropPanel(propsRoot, {
    add: (path, at) => void addProp(path, at),
    characters: () => attachableHosts().map((h) => ({ id: h.id, name: entityTitle(h) })),
    attach: (path, id) => void addAttachedProp(path, id),
  });
  /** The props browser as a window (Add → Prop…): the Props panel's, made once and kept; a prop picked closes it. */
  let propWindow: HTMLElement | null = null;
  let closePropWindow: (() => void) | null = null;
  function openPropBrowser() {
    if (!propWindow) {
      propWindow = document.createElement("div");
      propWindow.className = "propPane propWindow";
      createPropPanel(propWindow, {
        add: (path) => { closePropWindow?.(); void addProp(path); },
        characters: () => attachableHosts().map((h) => ({ id: h.id, name: entityTitle(h) })),
        attach: (path, id) => { closePropWindow?.(); void addAttachedProp(path, id); },
      });
    }
    const pane = propWindow;
    void modal((card, done) => {
      closePropWindow = () => done(null);
      card.classList.add("effectBrowser", "propBrowser");
      const title = document.createElement("h3");
      title.textContent = "Add a prop";
      const foot = document.createElement("div");
      foot.className = "effectBrowserFoot";
      const hint = document.createElement("span");
      hint.className = "dim hint effectStatus";
      hint.textContent = "Double-click a prop (or pick it and press Add) to put it where the view looks";
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      close.onclick = () => done(null);
      foot.append(hint, close);
      pane.hidden = false;
      card.append(title, pane, foot);
      return pane.querySelector<HTMLInputElement>(".propSearch");
    }).then(() => { closePropWindow = null; pane.remove(); });
  }
  const effectsRoot = document.getElementById("effectsPane");
  if (effectsRoot) createEffectPanel(effectsRoot, {
    systems: () => (fxNames ??= particleSystemNames().catch((err) => { fxNames = null; throw err; })),
    thumbs: () => ensureViewer().particleThumbs,
    add: (system) => placeEffect(system),
  });
  /** A prop put on a character at once (the props panel's right-click): added, then attached, as the Properties panel's Attach to does. */
  async function addAttachedProp(path: string, hostId: number) {
    const host = entities.find((h) => h.id === hostId);
    if (!host) return;
    await addProp(path);
    const prop = selected;
    if (!prop || !isPropEntity(prop) || !entities.includes(host)) return;
    const data = models.get(classPath(prop.cls));
    // bones in common: bonemerged, as a worn item; none: held on the host's head bone (the Properties panel's bone list changes it)
    if (!isPropEntity(host) && sharedBones(data, modelOfEntity(host)) > 0) attachProp(prop, host);
    else attachProp(prop, host, defaultAttachBone(host));
  }
  // the view's right-click menu: on a right click (a right-drag that moves the camera opens nothing), in a scene of the user's own (not
  // a promo's scene, nor a shot being edited in 3D)
  let rightDown: { x: number; y: number } | null = null;
  els.wrap.addEventListener("pointerdown", (e) => { if (e.button === 2) rightDown = { x: e.clientX, y: e.clientY }; }, true);
  els.wrap.addEventListener("contextmenu", (e) => {
    const at = rightDown;
    rightDown = null;
    if (!viewer || e.target !== viewer.renderer.domElement) return;
    if (!at || Math.hypot(e.clientX - at.x, e.clientY - at.y) > 4) return;
    if (promoEditing || isPromoTab(activeTab) || activeBoard) return;
    e.preventDefault();
    viewMenu(e.clientX, e.clientY);
  });
  /** The map's row in the outliner (its name, whether it is hidden, what it is loading). */
  let mapStatus = "";
  function syncMapRow() {
    // (a promo's scene, a shot edited in 3D: the map of your scene is not in it, nor in its list)
    hierarchy().setMap(worldMap && !isPromoTab(activeTab) ? { name: mapLabel(worldMap.name), off: !worldMap.group.visible, ...(mapSettings.characters === "own" ? { unlit: true } : {}), ...(!nothingSelected && propsKind === "map" ? { selected: true } : {}), ...(mapStatus ? { status: mapStatus } : {}) } : null);
  }
  /** Loads a map into the scene in place of the one there (its sky with it); a spawn point of it is where the characters stand. */
  /** The sounds of the map in the scene (null: none). */
  let worldSounds: MapSounds | null = null;
  async function loadWorldMap(name: string, moved: number[] = []) {
    const v = viewer;
    if (!v) return;
    if (worldMap?.name === name) {
      for (const n of worldMap.hiddenPropList) if (!moved.includes(n)) worldMap.setPropHidden(n, false);
      for (const n of moved) worldMap.setPropHidden(n, true);
      return;
    }
    removeWorldMap();
    // (the map's textures as the game files keep them, when the GPU takes them so)
    MapScene.compressedTextures = v.renderer.extensions.has("WEBGL_compressed_texture_s3tc") && v.renderer.extensions.has("WEBGL_compressed_texture_s3tc_srgb");
    const map = new MapScene(name);
    // (the scene's lights, for the map lit by them)
    map.useSceneLights(v.rigUniforms());
    worldMap = map;
    // its sounds around the camera, while the sound is on
    worldSounds?.dispose();
    const sounds = new MapSounds(name, (p) => new THREE.Vector3(...p).applyMatrix4(map.group.matrix), (from, to) => {
      const d = to.clone().sub(from);
      const len = d.length();
      if (len < 1) return false;
      const hit = map.raycast(from, d.normalize(), len);
      return !!hit && hit.distance < len - 16;
    }, (entity) => map.entityAt(entity));
    worldSounds = sounds;
    v.setWorld(map.group, 1e5, map.skyboxDraw);
    v.setSkyExposure(1);
    v.worldRaycast = (o, d, max, shot) => map.raycast(o, d, max, false, shot);
    v.mapPhysicsProps = () => map.physicsBodies();
    // GetColorForSurface: the surface's reflectivity, by the light where it was struck (its ambient cube's side facing out of the surface,
    // gamma-corrected), for the debris a bullet knocks off it
    const impactLight = new Map<string, Promise<MapLightAt | null>>();
    v.surfaceColor = async (point, normal, surface) => {
      const refl = surface?.material ? map.reflectivity(surface.material) : null;
      if (!refl) return null;
      const at = point.clone().applyMatrix4(SOURCE_TO_VIEWER), out = at.clone().add(normal.clone().transformDirection(SOURCE_TO_VIEWER));
      const p = map.toMap(at), n = map.toMap(out).sub(p).normalize();
      // (the light asked once per 16 units: a minigun's bullets land in the same few places)
      const q = [p.x + n.x * 2, p.y + n.y * 2, p.z + n.z * 2].map((v) => Math.round(v / 16) * 16) as [number, number, number];
      const key = q.join(",");
      let asked = impactLight.get(key);
      if (!asked) { asked = mapLightAt(map.name, [q]).then((r) => r?.[0] ?? null); impactLight.set(key, asked); if (impactLight.size > 512) impactLight.delete(impactLight.keys().next().value!); }
      const light = await asked;
      if (!light) return null;
      const c = light.cube, w = [n.x * n.x, n.y * n.y, n.z * n.z];
      const side = (axis: number) => c[axis * 2 + ((axis === 0 ? n.x : axis === 1 ? n.y : n.z) >= 0 ? 0 : 1)];
      const diffuse = [0, 1, 2].map((ch) => w[0] * side(0)[ch] + w[1] * side(1)[ch] + w[2] * side(2)[ch]);
      return [0, 1, 2].map((ch) => Math.min(1, Math.pow(Math.max(0, diffuse[ch]), 1 / 2.2) * refl[ch])) as [number, number, number];
    };
    v.doorOffset = (i) => map.doorOffset(i);
    // (a door's sounds: SNDLVL_NORM, 75 dB, as loud as the camera's distance from the door makes it when it starts)
    map.onDoorSound = (name, at, loop) => {
      const cam = v.camera.position;
      const distance = cam ? cam.distanceTo(at) : 0;
      return startSoundEntry(name, (soundlevel) => soundGain(soundlevel, distance), loop);
    };
    // every frame: the eye for its reflections, the characters' shadow on its floors, and (now and then) its light where each stands
    let lightAsked = 0;
    const lightAt = new Map<Actor, THREE.Vector3>();
    // the game's auto exposure, from the pictures drawn (a few times a second); the characters' light is asked again when it has moved
    let measured = 0, litExposure = 0, doorsAt = 0;
    v.onWorldFrame = (camera, shadows) => {
      if (worldMap !== map || isPromoTab(activeTab)) { eyeUnderwater(null); return; }
      const t = performance.now();
      // the doors: open while a character is in a trigger that opens them
      // (the players: the characters, not the buildings and props; each its team, as the doors' trigger filters ask)
      map.updateDoors(doorsAt ? Math.min(0.1, (t - doorsAt) / 1000) : 0, entities.filter((e) => !isBuildingCls(e.cls) && !e.hidden).map((e) => ({ id: e.id, feet: e.actor.offset, team: e.team === 1 ? 3 as const : 2 as const })));
      doorsAt = t;
      // the pits and saws: the player in one is hurt, and killed
      playHazards(map, t);
      playRegen(map, t);
      playStatue(map, t);
      if (t - measured > 100 && map.exposure) {
        const lum = v.measureLuminance();
        if (lum && map.adaptExposure(lum, measured ? (t - measured) / 1000 : 0.1)) v.setSkyExposure(map.skyExposure);
        measured = t;
        if (litExposure && Math.abs(map.exposure / litExposure - 1) > 0.05) lightAt.clear();
      }
      map.setEye(camera);
      // the eye under the map's water: its overlay, the sound muffled, the underwater ambience
      eyeUnderwater(map.underwater);
      const own = v.sceneLight;
      map.setSceneLight(own.ambient, own.dir, own.color, v.rigCount);
      map.tick(performance.now());
      sounds.update(camera, !voiceMuted());
      map.renderShadow(shadows ? v.shadowCasterBounds() : null, (c, t) => v.drawShadowCasters(c, t));
      const now = performance.now();
      if (now - lightAsked < 250 || !map.exposure || !v.mapLight) return;
      // each character lit where it stands (at its middle), as the game lights each model: asked again when it has moved
      const asked: { actor: Actor; at: THREE.Vector3 }[] = [];
      for (const e of entities) {
        const at = e.actor.offset.clone();
        at.y += e.actor.bindHeight * 0.5;
        const before = lightAt.get(e.actor);
        if (before && before.distanceTo(at) < 4) continue;
        asked.push({ actor: e.actor, at });
      }
      // the viewmodel: lit where the eyes are (its origin), as the game lights it
      if (v.viewmodelShown && v.firstPersonActor) {
        const vmActor = v.viewmodelActor(), at = v.camera.position.clone();
        const before = lightAt.get(vmActor);
        if (!before || before.distanceTo(at) >= 4) asked.push({ actor: vmActor, at });
      }
      if (!asked.length) return;
      lightAsked = now;
      for (const { actor, at } of asked) lightAt.set(actor, at);
      litExposure = map.exposure;
      void mapLightAt(name, asked.map(({ at }) => { const p = map.toMap(at); return [p.x, p.y, p.z] as [number, number, number]; })).then((r) => {
        if (worldMap !== map || !r) return;
        // the map's cube faces (+X -X +Y -Y +Z -Z, z up) as the view's (+X -X +Y -Y +Z -Z, y up)
        const order = [2, 3, 4, 5, 0, 1];
        asked.forEach(({ actor }, k) => {
          const at = r[k];
          if (!at) return;
          const cube = order.map((i) => new THREE.Vector3(...(at.cube[i] ?? [0, 0, 0])).multiplyScalar(map.exposure));
          const keyDir = at.key ? MapScene.toView(at.key.dir).normalize() : null;
          const keyColor = at.key ? new THREE.Vector3(...at.key.color).multiplyScalar(map.exposure) : new THREE.Vector3();
          const light = { cube, keyDir, keyColor };
          v.setActorWorldLight(actor, light);
          // (and the light of what is not a character, the selected one's)
          if (actor === (selected?.actor ?? asked[0].actor)) v.setWorldLight(light);
        });
      }).catch(() => undefined);
    };
    mapStatus = "loading";
    syncMapRow();
    try {
      // (the TF logo turns over the view while the map loads)
      await viewLoads.track(map.load((text) => {
        if (worldMap !== map) return;
        els.info.textContent = text;
        mapStatus = text ? text.replace(`${name}: `, "").replace(/^Reading .*/, "reading") : "";
        syncMapRow();
      }));
      // (a newer map's load has the status now: this one, superseded, leaves it alone)
      if (worldMap !== map) return;
      mapStatus = "";
      syncMapRow();
      applyMapSettings();
      mapPanel.refresh();
      for (const n of moved) map.setPropHidden(n, true);
      v.setWorld(map.group, Math.max(20000, map.extent * 1.5), map.skyboxDraw);
      // the map's own particle systems (info_particle_system that start active)
      v.mapParticles?.dispose();
      v.mapParticles = null;
      if (map.particles.length) {
        const mp = new MapParticles(map.particleParent, map.skyParticleParent);
        v.mapParticles = mp;
        void mp.load(map.particles, null).catch((err) => console.warn("map particles", err));
      }
      // the world a player walks in, as the game's (read once the map is placed; until then Play uses the floor's raycasts)
      void mapCollision(name).then((buffer) => {
        if (worldMap !== map || !buffer?.byteLength) return;
        const collision = new WorldCollision(buffer);
        // (and its water, which a player swims in)
        collision.setWater(map.water);
        // (the doors: in the way where they are, closed or open, as they move)
        collision.movers = map.doorSolids().filter((d) => d.tris.length >= 9).map((d) => ({ collision: WorldCollision.fromTriangles(d.tris), offset: d.offset }));
        worldSolid = { map, collision };
        // (what flies meets it too: rockets burst on its walls, grenades bounce off them, bullets stop at them)
        v.worldTrace = (start, end, radius) => {
          const w = worldForPlay();
          if (!w) return null;
          const tr = w.collision.trace(w.toMap(start), w.toMap(end), [-radius, -radius, -radius], [radius, radius, radius]);
          if (tr.startSolid) return { point: start.clone(), normal: end.clone().sub(start).normalize().negate(), startSolid: true };
          if (tr.fraction >= 1) return null;
          const p = w.fromMap(tr.end), n = w.dirFromMap(tr.normal);
          return { point: new THREE.Vector3(p.x, p.y, p.z), normal: new THREE.Vector3(n.x, n.y, n.z) };
        };
      }).catch((err) => console.warn("map collision", err));
      syncWorldForTab();
      if (map.sky) {
        skyBeforeMap ??= { ...sky };
        // (as the engine does, an HDR sky that cannot be read is shown from its LDR pictures, `sky_x_hdr` as `sky_x`; a sky that cannot
        // be read at all, another game's in a format the program does not read or not installed, leaves the map: the sky stays as it was)
        const names = [map.sky, ...(/_hdr$/i.test(map.sky) ? [map.sky.replace(/_hdr$/i, "")] : [])];
        let skyErr: unknown = null;
        for (const skyName of names) {
          try { await setSkyState({ ...sky, name: skyName }); skyErr = null; break; }
          catch (err) { skyErr ??= err; }
        }
        if (skyErr) {
          console.warn("map sky", skyErr);
          if (skyBeforeMap) { const back = skyBeforeMap; await setSkyState(back).catch(() => undefined); }
          if (worldMap === map) els.info.textContent = `${mapLabel(name)}: its sky ${map.sky} could not be read (${String(skyErr)})`;
        }
      }
    } catch (err) {
      if (worldMap === map) {
        removeWorldMap();
        els.info.textContent = `Could not load ${name}: ${String(err)}`;
      }
    }
  }
  /**
   * A promo's scenes (its shots' characters) are drawn without the map of the scene you had open: it is taken out of the view while one
   * of them is open (kept loaded, it comes back with your scene), and the characters are not lit by it.
   */
  function syncWorldForTab() {
    if (!worldMap || !viewer) return;
    const promoNow = isPromoTab(activeTab);
    viewer.showWorld(!promoNow);
    if (promoNow) viewer.setWorldLight(null);
    syncMapRow();
  }
  /** Takes the map out of the scene (and gives back the sky from before it). */
  function removeWorldMap() {
    if (!worldMap) return;
    worldSounds?.dispose();
    worldSounds = null;
    pickMapProp(null);
    viewer?.mapParticles?.dispose();
    if (viewer) viewer.mapParticles = null;
    worldMap.dispose();
    worldMap = null;
    worldSolid = null;
    if (viewer) viewer.worldTrace = null;
    mapStatus = "";
    viewer?.setWorld(null);
    if (viewer) { viewer.pyroland = false; viewer.colorCorrection = null; }
    eyeUnderwater(null);
    viewer?.setSkyExposure(1);
    viewer?.setWorldLight(null);
    if (viewer) { viewer.worldRaycast = null; viewer.doorOffset = null; viewer.surfaceColor = null; viewer.mapPhysicsProps = null; }
    if (propsKind === "map") propsKind = "character";
    syncMapRow();
    if (skyBeforeMap) {
      const before = skyBeforeMap;
      skyBeforeMap = null;
      void setSkyState(before).catch(() => {});
    }
  }
  /** The Add menu's Map entry: the game's maps by game mode (see mapList), and taking the map out. */
  function mapMenu(): MenuItem {
    const children = mapList((name) => {
      // (another map starts as the game shows it, or with the settings kept: all but its fog controller, which is the old map's own)
      if (worldMap?.name !== name) setMapSettings(mapSettingsKept ? { ...mapSettings, fogController: null } : DEFAULT_MAP_SETTINGS);
      void loadWorldMap(name);
    });
    // (the list read again: a map downloaded since, from the workshop or a server, is in it)
    if (mapNames) children.unshift({ label: "Refresh the list", hint: undefined, run: () => { mapNamesLoading = null; mapNames = null; void fetchMapNames(); } });
    if (worldMap) {
      if (children[0]) children[0] = { ...children[0], separator: true };
      children.unshift({ label: `Remove ${mapLabel(worldMap.name)}`, run: () => removeWorldMap() });
      // (read again from its file, its settings kept: a map compiled again since, or one whose content changed)
      const name = worldMap.name;
      children.unshift({ label: `Reload ${mapLabel(name)}`, run: () => {
        const moved = worldMap?.name === name ? [...worldMap.hiddenPropList] : [];
        removeWorldMap();
        void loadWorldMap(name, moved);
      } });
    }
    return { label: "Map", icon: ICON.map, hint: worldMap ? mapLabel(worldMap.name) : undefined, separator: true, children, deepSearch: true };
  }
  /**
   * The maps as menu entries, by game mode (the part of the name before the first "_"), the scene's checked: the game's own, then the
   * custom ones (a server's downloads, the custom folders'), the workshop's, Source Filmmaker's and the other Source games'. `inGame`: only
   * the ones TF2 itself loads by their name (its own, and the custom folders' and downloads').
   */
  function mapList(pick: (name: string) => void, inGame = false): MenuItem[] {
    void fetchMapNames();
    // the game's own maps by their mode (cp, koth, ...); the custom ones (a server's downloads, the custom folders') and the workshop's
    // in groups of their own, each by mode too
    const official = new Map<string, string[]>(), custom = new Map<string, string[]>(), workshop = new Map<string, string[]>(), sfm = new Map<string, string[]>();
    // the other Source games' maps, by game (its install folder, and its content folder when the install has several: hl2, episodic, ...)
    const games = new Map<string, Map<string, string[]>>();
    const gameKey = (name: string): string => {
      // (a Garry's Mod addon's map goes with Garry's Mod's own, under its game)
      if (name.startsWith("gmod/")) { const own = (mapNames ?? []).find((n) => /^game\/GarrysMod\//i.test(n)); return own ? gameKey(own) : "GarrysMod"; }
      const [, install, dir] = name.split("/");
      const dirs = new Set((mapNames ?? []).filter((n) => n.startsWith(`game/${install}/`)).map((n) => n.split("/")[2]));
      return dirs.size > 1 ? `${install} · ${dir}` : install;
    };
    for (const name of mapNames ?? []) {
      const kind = mapKind(name);
      if (inGame && kind !== "game" && kind !== "custom") continue;
      if (kind === "other") {
        const key = gameKey(name);
        const into = games.get(key) ?? new Map<string, string[]>();
        games.set(key, into);
        const base = mapLabel(name);
        const mode = base.includes("_") ? base.slice(0, base.indexOf("_")) : "other";
        into.set(mode, [...(into.get(mode) ?? []), name]);
        continue;
      }
      const into = kind === "sfm" ? sfm : kind === "workshop" ? workshop : kind === "custom" ? custom : official;
      const base = mapLabel(name);
      const mode = base.includes("_") ? base.slice(0, base.indexOf("_")) : "other";
      into.set(mode, [...(into.get(mode) ?? []), name]);
    }
    // (a folder shows a map's picture only when it is one map's: a single map, or versions of one map, Half-Life 2's d2_coast_01 … 12 or
    // cp_foo_b1 and cp_foo_rc2; then the first of them that has a picture)
    const folderThumb = (names: string[]) => {
      if (!names.length || (names.length > 1 && new Set(names.map(mapStem)).size > 1)) return undefined;
      return async () => {
        for (const name of names.slice(0, 12)) {
          const url = await mapThumb(name).catch(() => null);
          if (url) return url;
        }
        return null;
      };
    };
    const mapEntry = (name: string): MenuItem => ({ label: mapLabel(name), hint: mapSource(name), checked: worldMap?.name === name, run: () => pick(name), preview: () => mapThumb(name) });
    // (a map's versions or parts are a folder of their own, in its place: Half-Life 2's d2_coast_01 … 12 under "d2_coast")
    const variantGroups = (names: string[]): MenuItem[] => {
      const byStem = new Map<string, string[]>();
      for (const n of names) byStem.set(mapStem(n), [...(byStem.get(mapStem(n)) ?? []), n]);
      const out: MenuItem[] = [];
      const done = new Set<string>();
      for (const n of names) {
        const stem = mapStem(n);
        const group = byStem.get(stem)!;
        if (group.length < 2 || byStem.size === 1) { out.push(mapEntry(n)); continue; }
        if (done.has(stem)) continue;
        done.add(stem);
        out.push({ label: stem, hint: String(group.length), preview: folderThumb(group), children: group.map(mapEntry) });
      }
      return out;
    };
    const sortedNames = (groups: Map<string, string[]>) => [...groups].sort(([a], [b]) => a.localeCompare(b)).flatMap(([, names]) => names);
    const modes = (groups: Map<string, string[]>): MenuItem[] =>
      [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([mode, names]) => ({
        label: mode,
        hint: String(names.length),
        preview: folderThumb(names),
        children: variantGroups(names),
      }));
    const count = (groups: Map<string, string[]>) => String([...groups.values()].reduce((n, l) => n + l.length, 0));
    // (itemtest, the game's map for looking at items, first)
    const itemtest = (mapNames ?? []).find((n) => n.toLowerCase() === "itemtest");
    for (const [mode, names] of official) {
      const rest = names.filter((n) => n !== itemtest);
      if (rest.length) official.set(mode, rest); else official.delete(mode);
    }
    return mapNames
      ? [
          ...(itemtest ? [{ label: "itemtest", hint: mapSource(itemtest), checked: worldMap?.name === itemtest, run: () => pick(itemtest), preview: () => mapThumb(itemtest) }] : []),
          ...modes(official),
          ...(custom.size ? [{ label: "Custom", hint: count(custom), separator: true, imageLater: mapIcon("tf2"), preview: folderThumb(sortedNames(custom)), children: modes(custom) }] : []),
          ...(workshop.size ? [{ label: "Workshop", hint: count(workshop), separator: !custom.size, imageLater: mapIcon("tf2"), preview: folderThumb(sortedNames(workshop)), children: modes(workshop) }] : []),
          ...(sfm.size ? [{ label: "Source Filmmaker workshop", hint: count(sfm), separator: !custom.size && !workshop.size, imageLater: mapIcon("sfm"), preview: folderThumb(sortedNames(sfm)), children: modes(sfm) }] : []),
          ...(games.size ? [{
            label: "Other games", hint: String([...games.values()].reduce((n, g) => n + Number(count(g)), 0)), separator: !custom.size && !workshop.size && !sfm.size,
            children: [...games].sort(([a], [b]) => a.localeCompare(b)).map(([game, groups]) => ({ label: game, hint: count(groups), imageLater: mapGameIcon(sortedNames(groups)[0]), preview: folderThumb(sortedNames(groups)), children: modes(groups) })),
          }] : []),
        ]
      : [{ label: "Reading the maps folder…", disabled: true }];
  }
  /**
   * The app icons of the games the map menu lists (`tf2`, `sfm`, `maps:<install>/<content folder>` for another game's), as picture URLs:
   * read once each, the menu drawn with them the next time it opens (undefined until then, or when the game has none).
   */
  const mapIcons = new Map<string, Promise<string | null>>();
  function mapIcon(key: string): () => Promise<string | null> {
    return () => {
      let p = mapIcons.get(key);
      if (!p) {
        p = gameIcon(key).then((buf) => URL.createObjectURL(new Blob([buf], { type: "image/x-icon" })), () => null);
        mapIcons.set(key, p);
      }
      return p;
    };
  }
  /** The app icon of the game a map of another game is of (by its name, `game/<install>/<content folder>/<map>`). */
  function mapGameIcon(name: string | undefined): () => Promise<string | null> {
    if (name?.startsWith("gmod/")) return mapIcon("maps:GarrysMod/garrysmod");
    const [, install, dir] = name?.split("/") ?? [];
    return install && dir ? mapIcon(`maps:${install}/${dir}`) : async () => null;
  }
  /** A map's name without its version or part (`d2_coast_01`, `cp_foo_rc2`, `pl_bar_b4a`, `koth_baz_final`: `d2_coast`, `cp_foo` …). */
  function mapStem(name: string): string {
    let stem = mapLabel(name).toLowerCase().replace(/\.bsp$/, "").replace(/\.ugc\d+$/, "");
    const tail = /[_-](?:v\d+[a-z]?|rc\d*[a-z]?|b\d+[a-z]?|a\d+[a-z]?|beta\d*|alpha\d*|final\d*|fix(?:ed)?\d*|\d+[a-z]?|[a-z])$/;
    for (let i = 0; i < 4 && tail.test(stem); i++) stem = stem.replace(tail, "");
    return stem;
  }
  /**
   * A map's picture, as the game's map vote and Casual menu show it (materials/vgui/maps/menu_thumb_<map>, the game's or a custom
   * folder's, cropped to 4:3 as the vote's clip shows it): a picture's URL, null when it has none. Read once.
   */
  const mapThumbs = new Map<string, Promise<string | null>>();
  function mapThumb(name: string): Promise<string | null> {
    const kind = mapKind(name);
    const key = mapLabel(name).toLowerCase().replace(/\.bsp$/, "");
    const cacheKey = kind === "game" || kind === "custom" ? key : name;
    let thumb = mapThumbs.get(cacheKey);
    if (!thumb) {
      // the picture the game's menus show: TF2's map vote thumbnail (vgui/maps/menu_thumb_<map>), Left 4 Dead 2's chapter picture
      // (vgui/maps/<map>, as its mission files name them); else another game's own (Garry's Mod's maps/thumb) or the Workshop's
      const fromGame = kind === "game" || kind === "custom" || kind === "other";
      const textures = !fromGame ? [] : kind === "other" ? [`vgui/maps/menu_thumb_${key}`, `vgui/maps/${key}`] : [`vgui/maps/menu_thumb_${key}`];
      thumb = (async () => {
        for (const t of textures) {
          const url = await textureThumb(t).catch(() => null);
          if (url) return url;
        }
        if (kind === "game" || kind === "custom") return null;
        const buf = await mapThumbnail(name).catch(() => null);
        if (!buf || !buf.byteLength) return null;
        const bytes = new Uint8Array(buf);
        return URL.createObjectURL(new Blob([bytes], { type: bytes[0] === 0x89 ? "image/png" : "image/jpeg" }));
      })();
      mapThumbs.set(cacheKey, thumb);
    }
    return thumb;
  }
  /** A menu picture of the game's as a data URL: a square TF2 thumbnail is shown as the game shows it, its top three quarters. */
  async function textureThumb(path: string): Promise<string | null> {
    const f = parseTextureFrames(await loadTextureFrames(path, 1))[0];
    if (!f) return null;
    // (the map vote's MapImageClip is as wide as the picture and 0.75 of that tall, with the picture at its top; the rest of the texture
    // is padding. A picture that is not square, Left 4 Dead 2's 2:1 chapter pictures, is shown whole)
    const canvas = document.createElement("canvas");
    canvas.width = f.width;
    canvas.height = f.width === f.height ? Math.round(f.width * 0.75) : f.height;
    const g = canvas.getContext("2d");
    if (!g) return null;
    g.putImageData(new ImageData(new Uint8ClampedArray(f.rgba), f.width, f.height), 0, 0);
    return canvas.toDataURL("image/png");
  }
  /** A map's own name (the last part of a custom or workshop map's path). */
  function mapLabel(name: string): string { return name.split("/").pop() ?? name; }
  /** Where a map comes from: the game's, a custom one (a server's download, a custom folder's) or the workshop's. */
  function mapKind(name: string): "game" | "custom" | "workshop" | "sfm" | "other" {
    // (another game's, and a Garry's Mod addon's: listed with Garry's Mod's own maps)
    if (name.startsWith("game/") || name.startsWith("gmod/")) return "other";
    if (name.startsWith("sfm/") || name.startsWith("sfm-workshop/")) return "sfm";
    return name.startsWith("maps/workshop/") || name.startsWith("steam-workshop/") ? "workshop" : name.includes("/") ? "custom" : "game";
  }
  /** A short note of where a custom or workshop map is (the custom folder, "download", the workshop item). */
  function mapSource(name: string): string | undefined {
    const p = name.split("/");
    if (p[0] === "download") return "download";
    if (p[0] === "game") return p[1];
    if (p[0] === "gmod") return "workshop";
    if (p[0] === "sfm-workshop") return p[1];
    if (p[0] === "custom") return p[1];
    if (p[0] === "steam-workshop" || (p[0] === "maps" && p.length > 3)) return p[p.length - 2];
    return undefined;
  }
  /** An entry of the Add menu's NPCs: the NPC added (or dragged onto the view). */
  const bossItem = (key: keyof typeof BOSSES) => ({ label: BOSSES[key].label, drag: { type: ADD_DRAG_TYPE, data: `boss:${key}` }, run: () => void addBoss(key) });
  els.entities.add.onclick = async () => {
    // (Left 4 Dead 2's characters only when the game is mounted: its own content, not an addon of it)
    const l4d2 = (await listCustomContent().catch(() => [])).some((m) => m.game && (m.name === L4D2_GAME || m.name.startsWith(`${L4D2_GAME} · `)));
    openMenu(els.entities.add, [
      // (a folder on its own at the top; then what is put in the scene: the mercs, the NPCs and buildables, props, particles; then lights and cameras)
      { label: "Folder", icon: ICON.folder, run: () => hierarchy().newFolder() },
      { label: "Character", icon: ICON.character, separator: true, hint: "Ctrl: copy", drag: { type: ADD_DRAG_TYPE, data: "character" }, run: ({ ctrl }) => void addEntity(ctrl) },
      {
        label: "All classes",
        icon: ICON.classes,
        children: ALL_CLASSES_STARTS.map(([start, label], i) => ({ label, separator: i === 7, run: () => void addAllClasses(start) })),
      },
      { label: "Heads", icon: ICON.heads, run: () => void addHeads() },
      {
        label: "NPC",
        icon: ICON.npc,
        separator: true,
        children: [
          // by game mode and by season
          {
            label: "Mann vs. Machine",
            children: [
              {
                label: "Robots",
                children: Object.entries(ROBOTS).filter(([, r]) => !r.giant && !r.zombie && !r.hale).map(([key, r]) => ({ label: r.label.replace(/^Robot /, ""), drag: { type: ADD_DRAG_TYPE, data: `robot:${key}` }, run: () => void addRobot(key) })),
              },
              {
                label: "Giants",
                children: Object.entries(ROBOTS).filter(([, r]) => r.giant).map(([key, r]) => ({ label: r.label.replace(/^Giant /, ""), drag: { type: ADD_DRAG_TYPE, data: `robot:${key}` }, run: () => void addRobot(key) })),
              },
              { label: BOSSES.buster.label, separator: true, run: () => void addBoss("buster") },
              { label: BOSSES.tank.label, run: () => void addBoss("tank") },
            ],
          },
          // Zombie Infection's zombies, each class's, rising out of the ground
          { label: "Zombie Infection", children: Object.entries(ROBOTS).filter(([, r]) => r.zombie).map(([key, r]) => ({ label: r.label.replace(/^Zombie /, ""), drag: { type: ADD_DRAG_TYPE, data: `robot:${key}` }, run: () => void addRobot(key) })) },
          // the Hales: Heavies in Versus Saxton Hale's way (see Robot.hale), playable
          { label: "VS Saxton Hale", children: Object.entries(ROBOTS).filter(([, r]) => r.hale).map(([key, r]) => ({ label: r.label, drag: { type: ADD_DRAG_TYPE, data: `robot:${key}` }, run: () => void addRobot(key) })) },
          {
            label: "Halloween",
            children: [
              ...(["hatman", "monoculus", "merasmus", "skeleton", "skeletonKing"] as const).map(bossItem),
              // (the ghost and its hatless variant)
              { label: "Ghosts", children: (["ghost", "ghostNoHat"] as const).map(bossItem) },
              ...(["pumpkinBuster", "davyJones", "salmann", "toastmaster"] as const).map(bossItem),
            ],
          },
          { label: "Christmas", children: (["krampus", "deerPyro"] as const).map(bossItem) },
          { label: "Summer", children: [{ label: "Botlers", children: (["botler", "botlerMedkit"] as const).map(bossItem) }] },
          {
            label: "Animals",
            children: [
              bossItem("chicken"),
              // (the Selbyen seal and its small variant)
              { label: "Selbyen seals", children: (["seal", "sealSmall"] as const).map(bossItem) },
            ],
          },
          // Half-Life 2's characters, from the HL2 content that comes with TF2
          {
            label: "Half-Life 2",
            separator: true,
            children: [
              ...(["characters", "combine", "creatures"] as const).map((part) => ({
                label: { characters: "Characters", combine: "Combine", creatures: "Creatures" }[part],
                children: hl2Keys(part).map((key) => ({ label: BOSSES[key].label, drag: { type: ADD_DRAG_TYPE, data: `boss:${key}` }, run: () => void addBoss(key) })),
              })),
              {
                label: "Citizens",
                children: HL2_CITIZEN_GROUPS.map(({ group, label }) => ({
                  label,
                  children: hl2Keys("citizens", group).map((key) => ({ label: BOSSES[key].label, drag: { type: ADD_DRAG_TYPE, data: `boss:${key}` }, run: () => void addBoss(key) })),
                })),
              },
            ],
          },
          // Left 4 Dead 2's characters, from the game's own content when it is mounted (Content sources)
          ...(l4d2
            ? [{
                label: L4D2_GAME,
                children: (["survivors", "special", "common", "uncommon"] as const).map((part) => ({
                  label: { survivors: "Survivors", special: "Special Infected", common: "Common Infected", uncommon: "Uncommon Infected" }[part],
                  children: l4d2Keys(part).map(bossItem),
                })),
              }]
            : []),
        ],
      },
      {
        label: "Buildable",
        icon: ICON.buildable,
        children: [
          { label: "Dispenser", drag: { type: ADD_DRAG_TYPE, data: "building:dispenser" }, run: () => void addBuilding("dispenser") },
          { label: "Sentry", drag: { type: ADD_DRAG_TYPE, data: "building:sentry" }, run: () => void addBuilding("sentry") },
          { label: "Mini-Sentry", drag: { type: ADD_DRAG_TYPE, data: "building:minisentry" }, run: () => void addBuilding("minisentry") },
          { label: "Teleporter", drag: { type: ADD_DRAG_TYPE, data: "building:teleporter" }, run: () => void addBuilding("teleporter") },
        ],
      },
      { label: "Prop…", icon: ICON.prop, run: () => openPropBrowser() },
      { label: "Particle…", icon: ICON.effect, run: () => void addEffectFromMenu() },
      {
        label: "Light",
        icon: ICON.light,
        separator: true,
        children: [
          { label: "Directional", icon: ICON.sun, run: () => addLightFromMenu("directional") },
          { label: "Point", icon: ICON.point, run: () => addLightFromMenu("point") },
          { label: "Spot", icon: ICON.spot, run: () => addLightFromMenu("spot") },
          { label: "Area", icon: ICON.area, run: () => addLightFromMenu("area") },
          // (it takes three of the scene's lights)
          ...(() => { const room = MAX_LIGHTS - currentLights().lights.length; return [{ label: "Three-point", icon: ICON.sun, separator: true, hint: room >= 3 ? undefined : `needs 3 free lights (${Math.max(0, room)} of ${MAX_LIGHTS} left)`, disabled: room < 3, run: () => addThreePointRig() }]; })(),
        ],
      },
      { label: "Camera", icon: ICON.camera, run: () => addCameraFromView() },
      mapMenu(),
    ]);
  };

  /** Adds a camera from the current view and makes it the selection. */
  function addCameraFromView() {
    nothingSelected = false;
    prepareCamera();
    const made = ensureViewer().cameras.fromView();
    propsKind = "camera";
    propsCamera = made.id;
    multi = new Set();
    selLights = new Set();
    selCameras = new Set([made.id]);
    renderCameraUi.select(made.id);
    const folder = hierarchy().activeGroup();
    if (folder) made.group = folder;
    renderEntities();
    recordAdd("Add camera", [{ kind: "camera", id: made.id }]);
  }

  // --- a three-point light rig: a folder of a key, a fill and a rim light, and its controller in the properties ----------------------

  /**
   * Writes a rig's settings to its lights (the lights in its folder that have a part in it): where each is, how bright, its colour,
   * whether it turns with the view; the key casts the shadows and the rim lights only the edges turned to it (see studioRigLights).
   * Whether each is on stays its own (its eye in the outliner, the folder's).
   */
  function applyRig(id: string) {
    const rig = groups.find((g) => g.id === id)?.rig;
    if (!rig || !lightingUi) return;
    const made = studioRigLights(rig);
    lightingUi.update((lights) => {
      for (const l of lights.lights) {
        if (l.group !== id || !l.rigRole) continue;
        const m = made[STUDIO_ROLES.indexOf(l.rigRole)];
        Object.assign(l, { azimuth: ((m.azimuth % 360) + 360) % 360, elevation: m.elevation, intensity: m.intensity, color: m.color, shadows: m.shadows, shadowSoftness: m.shadowSoftness });
        if (rig.follow) l.followCamera = true; else delete l.followCamera;
        if (m.shadowStrength !== undefined) l.shadowStrength = m.shadowStrength; else delete l.shadowStrength;
        if (m.curve !== undefined) l.curve = m.curve; else delete l.curve;
      }
    });
  }

  /** Shows a rig's controller in the properties (its folder was clicked in the outliner). */
  function selectRig(id: string) {
    if (!groups.some((g) => g.id === id && g.rig)) return;
    nothingSelected = false;
    multi = new Set();
    selLights = new Set();
    selCameras = new Set();
    propsKind = "rig";
    propsRig = id;
    rigPanel.refresh();
    renderEntities();
  }

  /** Adds a three-point light rig: its folder (in the active one), the key, the fill and the rim in it (the other lights turned off), and shows its controller. */
  function addThreePointRig() {
    ensureViewer();
    if (!lightingUi) return;
    if (currentLights().lights.length + 3 > MAX_LIGHTS) return; // (the menu says so)
    const before = structure();
    const id = crypto.randomUUID();
    const parent = hierarchy().activeGroup();
    const taken = new Set(groups.map((g) => g.name));
    let name = "Three-point light";
    for (let n = 2; taken.has(name); n++) name = `Three-point light ${n}`;
    groups = [...groups, { id, name, ...(parent ? { parent } : {}), rig: structuredClone(DEFAULT_SCENE_RIG) }];
    const ids: string[] = [];
    for (let i = 0; i < STUDIO_ROLES.length; i++) {
      lightingUi.add("directional");
      const made = currentLights().lights.at(-1);
      if (made) ids.push(made.id);
    }
    lightingUi.update((lights) => {
      ids.forEach((lightId, i) => {
        const l = lights.lights.find((x) => x.id === lightId);
        if (!l) return;
        l.name = `${STUDIO_LABELS[STUDIO_ROLES[i]]} light`;
        l.rigRole = STUDIO_ROLES[i];
        l.group = id;
      });
    });
    applyRig(id);
    // the rig lights the scene alone: the other lights are turned off (their eyes in the outliner turn them on again)
    for (const l of currentLights().lights) if (!ids.includes(l.id) && l.enabled) lightingUi.setEnabled(l.id, false);
    // (its undo takes the lights out and the folder with them, and turns the others on again; the redo puts them back)
    const picks: Pick[] = ids.map((lightId) => ({ kind: "light", id: lightId }));
    const after = structure();
    let caps: Captured[] = [];
    editHistory.push({
      label: "Add three-point light",
      undo: () => { caps = capturePicks(picks); removeCaptured(caps); applyStructure(before); },
      redo: () => { void reinstate(caps).then(() => applyStructure(after)); },
    });
    selectRig(id);
  }

  /** Adds a light of a type and makes it the selection. */
  function addLightFromMenu(type: "directional" | "point" | "spot" | "area") {
    ensureViewer();
    lightingUi?.add(type);
    const made = currentLights().lights.at(-1);
    const folder = hierarchy().activeGroup();
    if (made && folder) lightingUi?.setGroup([made.id], folder);
    if (made) {
      selectPicks([{ kind: "light", id: made.id }], { kind: "light", id: made.id });
      recordAdd("Add light", [{ kind: "light", id: made.id }]);
    }
  }

  /**
   * Puts a prop model (`models/props_c17/barrel001.mdl`) in the scene, on the floor where it was dropped (a position of the view) or, with
   * none, in front of the camera. It is a character whose "class" is the model's path, as a building is, and the camera stays where it is.
   */
  /**
   * Addon archives dropped on the program: each mounted (kept, as a folder added in Content sources is), and its models put in the scene
   * side by side, in an outliner folder named after it, to place or edit. It replaces nothing: a model the game or another addon has too
   * is put in as the addon's own copy (models/@<addon>/..., with its own materials), the game's staying as it was.
   */
  async function addDroppedVpks(paths: string[]) {
    const MAX = 16;
    for (const path of paths) {
      const file = path.replace(/\\/g, "/").split("/").pop()!;
      try {
        els.info.textContent = `Mounting ${file}…`;
        const mounted = await addCustomContent(path);
        const name = mounted[0]?.name;
        const list = name ? await customContentModels(name) : [];
        // (its models by its own paths where others have them too: a copy of a game's model is the addon's, beside the game's)
        window.dispatchEvent(new Event("tf2wb-content-changed"));
        if (!list.length) { els.info.textContent = `${file}: mounted, but it has no models (its materials are used where the game's are)`; continue; }
        const before = structure();
        const group = crypto.randomUUID();
        groups = [...groups, { id: group, name: name ?? file.replace(/\.vpk$/i, ""), ...(hierarchy().activeGroup() ? { parent: hierarchy().activeGroup()! } : {}) }];
        let x = 0;
        let first: Entity | null = null;
        for (const model of list.slice(0, MAX)) {
          const place = await addProp(model);
          const e = selected;
          if (!e || e.cls !== model.replace(/^models\//i, "").replace(/\.mdl$/i, "")) continue;
          e.group = group;
          first ??= e;
          // side by side: each past the last one's width
          const box = e.actor.modelBox;
          const width = box.isEmpty() ? 32 : box.max.x - box.min.x;
          ensureViewer().placeActorAt(e.actor, place.x + x, place.y, place.z);
          x += Math.max(16, width) + 16;
        }
        recordStructure(`Add ${file}`, before);
        renderEntities();
        if (first) selectEntity(first);
        els.info.textContent = `${file}: mounted as “${name}”, ${Math.min(list.length, MAX)} model${list.length === 1 ? "" : "s"} put in the scene` + (list.length > MAX ? ` (the other ${list.length - MAX} are in the Props panel)` : "");
      } catch (err) {
        els.info.textContent = `${file} could not be mounted: ${String(err)}`;
      }
    }
  }

  async function addProp(path: string, at?: { clientX: number; clientY: number }): Promise<THREE.Vector3> {
    const v = ensureViewer();
    const base = selected;
    if (base) saveUi(base);
    const cls = path.replace(/^models\//i, "").replace(/\.mdl$/i, "");
    const e = newEntity(v.addActor(), cls, 0);
    e.group = hierarchy().activeGroup();
    const place = (at ? v.floorPointAt(at.clientX, at.clientY) : null) ?? v.floorInFront();
    v.placeActorAt(e.actor, place.x, place.y, place.z);
    entities.push(e);
    selected = e;
    soleSelection(e);
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    recordAdd("Add prop", [{ kind: "character", id: String(e.id) }]);
    // (a flag put down plays "spin", as one at home or dropped does: CCaptureFlag's flag status)
    const flag = OBJECTIVE_ITEMS.some((f) => f.model === path.toLowerCase()) || objectiveMapOf(path) !== undefined;
    await show(e, e.cls, flag ? { seqName: "spin" } : undefined);
    // it stands on the floor, wherever the model keeps its origin
    v.placeActorAt(e.actor, place.x, place.y - e.actor.bindMinY, place.z);
    // and then by the pose it plays, not its reference pose: a character crouched in its idle (TF2 Classic's Civilian) is lower than
    // it stands in that, and would hang above the floor
    await settleOnFloor(e, place.y);
    return place;
  }

  /**
   * Makes an item a character wears a prop of its own, where it is on him now: its model placed as he is, posed as the item is on him (its
   * bones as the bonemerge put them), in its skin and paint; the item comes off him (the caller takes it out of his loadout).
   */
  async function detachItem(host: Entity, item: ItemInfo) {
    const worn = host.actor.wornItemPose(item.id);
    const v = viewer;
    if (!worn || !v) return;
    const paint = host.items.loadout.find((x) => x.item.id === item.id)?.paint ?? null;
    saveUi(host);
    const cls = worn.path.replace(/^models\//i, "").replace(/\.mdl$/i, "");
    const e = newEntity(v.addActor(), cls, worn.skin);
    e.group = host.group ?? hierarchy().activeGroup();
    e.name = item.displayName;
    if (paint) e.tint = host.team === 1 && paint.rgb2 !== null ? paint.rgb2 : paint.rgb;
    const a = host.actor;
    e.actor.setScale(a.scale.clone());
    e.actor.setPlacement(a.offset.x, a.offset.y, a.offset.z, a.yaw);
    e.actor.setTilt(a.pitch, a.roll);
    entities.push(e);
    selected = e;
    soleSelection(e);
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    recordAdd("Detach item", [{ kind: "character", id: String(e.id) }]);
    await show(e, e.cls);
    if (!entities.includes(e)) return;
    // (still, posed as it was on him: no animation of its own)
    e.actor.playback.playing = false;
    e.actor.usePose(worn.pose);
    e.actor.setBodyPaint(tintRgb(e));
  }
  /** Puts a character's lowest point, as it is posed now (once its animation has posed it), on the floor at `floorY`. */
  async function settleOnFloor(e: Entity, floorY: number) {
    await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    if (!entities.includes(e) || !viewer) return;
    const box = e.actor.computeBounds(new THREE.Box3());
    if (box.isEmpty() || !Number.isFinite(box.min.y)) return;
    const dy = floorY - box.min.y;
    if (Math.abs(dy) > 0.01) viewer.placeActorAt(e.actor, e.actor.offset.x, e.actor.offset.y + dy, e.actor.offset.z);
  }

  /** Makes a prop of the scene a physics prop in Play mode, or not one (one step to undo). */
  function setPropPhysics(e: Entity, on: boolean) {
    const before = e.actor.physics;
    const set = (value: boolean | undefined) => { e.actor.physics = value; if (play?.active) void viewer?.startProps(); };
    set(on);
    editHistory.push({ label: on ? "Make physics prop" : "Stop physics prop", undo: () => set(before), redo: () => set(on) });
  }

  /** Swaps a prop of the map for a prop of the scene in its place (same model, skin, turn and size), which can be moved; returns it. */
  async function moveMapProp(n: number): Promise<Entity | null> {
    const map = worldMap;
    const info = map?.propPlacement(n);
    if (!map || !info) return null;
    const v = ensureViewer();
    const base = selected;
    if (base) saveUi(base);
    const cls = info.model.replace(/^models\//i, "").replace(/\.mdl$/i, "");
    const e = newEntity(v.addActor(), cls, Math.max(0, info.skin));
    e.group = hierarchy().activeGroup();
    const place = () => {
      e.actor.setScale(new THREE.Vector3(info.scale, info.scale, info.scale));
      v.placeActorAt(e.actor, info.position.x, info.position.y, info.position.z);
      e.actor.setPlacement(info.position.x, info.position.y, info.position.z, info.yaw);
      e.actor.setTilt(info.pitch, info.roll);
    };
    place();
    map.setPropHidden(n, true);
    pickMapProp(null);
    entities.push(e);
    selected = e;
    soleSelection(e);
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    // undone, the map's own prop comes back (deleted, the prop is gone from the map: a way to clear the map's props)
    let caps: Captured[] = [];
    const picks: Pick[] = [{ kind: "character", id: String(e.id) }];
    editHistory.push({
      label: "Make map prop movable",
      undo: () => { caps = capturePicks(picks); removeCaptured(caps); if (worldMap === map) map.setPropHidden(n, false); },
      redo: () => { reinstate(caps); if (worldMap === map) map.setPropHidden(n, true); },
    });
    await show(e, e.cls);
    place();
    return e;
  }

  async function addBuilding(key: BuildingKey, at?: { clientX: number; clientY: number }) {
    const v = ensureViewer();
    const base = selected;
    if (base) saveUi(base);
    const e = newEntity(v.addActor(), buildingKeyCls(key), base?.team ?? 0);
    if (key === "minisentry") e.actor.setScale(new THREE.Vector3(MINI_SENTRY_SCALE, MINI_SENTRY_SCALE, MINI_SENTRY_SCALE));
    // dropped: where the marker showed it, on the map's surface when there is one (the floor's height, not 0); added from the menu on a
    // map: on the map's floor in front
    const dropAt = at ? v.floorPointAt(at.clientX, at.clientY) : v.mapShown ? v.floorInFront() : null;
    if (dropAt) v.placeActorAt(e.actor, dropAt.x, dropAt.y, dropAt.z);
    entities.push(e);
    selected = e;
    soleSelection(e);
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    recordAdd("Add building", [{ kind: "character", id: String(e.id) }]);
    await show(e, e.cls);
    v.charactersChanged();
  }

  /** Puts an MvM robot in the scene: a character of the robot's model (a giant at the miniboss scale), in the selected one's team, with its class's stock primary weapon in hand. */
  async function addRobot(key: string, at?: { clientX: number; clientY: number }) {
    const robot = ROBOTS[key];
    // (a zombie's model is packed in the zi_ maps)
    if (robot.map) {
      try { await mountMap(robot.map); }
      catch (err) { els.info.textContent = `${robot.label} is in maps/${robot.map}.bsp, which could not be read:\n${String(err)}`; return; }
    }
    const v = ensureViewer();
    const base = selected;
    if (base) saveUi(base);
    // the robots are BLU unless a RED one is wanted; the zombies are BLU (Zombie Infection's zombie team)
    const team = robot.zombie || robot.hale ? 1 : base && !isBuildingCls(base.cls) ? base.team : 1;
    const e = newEntity(v.addActor(), key, team);
    // dropped: where the marker showed it, on the map's surface when there is one (the floor's height, not 0); added from the menu on a
    // map: on the map's floor in front
    const dropAt = at ? v.floorPointAt(at.clientX, at.clientY) : v.mapShown ? v.floorInFront() : null;
    if (dropAt) v.placeActorAt(e.actor, dropAt.x, dropAt.y, dropAt.z);
    e.group = hierarchy().activeGroup();
    const size = robot.scale ?? (robot.giant ? GIANT_SCALE : 1);
    if (size !== 1) e.actor.setScale(new THREE.Vector3(size, size, size));
    const db = await loadItemDb().catch(() => null);
    // (the Medic's medigun, the Engineer's wrench, the Spy's knife; a zombie his melee, his zombie fists, unseen)
    const slot = robot.zombie || robot.hale ? "melee" : MENU_SLOT[robot.gameClass] ?? "primary";
    if (db) e.held = db.weapons.find((w) => w.baseItem && itemUsableBy(w, robot.gameClass) && slotForClass(w, robot.gameClass) === slot) ?? null;
    entities.push(e);
    selected = e;
    soleSelection(e);
    v.select(e.actor);
    restoreUi(e);
    renderEntities();
    recordAdd(robot.zombie ? "Add zombie" : robot.hale ? `Add ${robot.label}` : "Add robot", [{ kind: "character", id: String(e.id) }]);
    await show(e, e.cls);
    v.charactersChanged();
    if (robot.zombie) void emergeZombie(e);
  }
  /** A zombie rising out of the ground (see ZOMBIE_EMERGE): its rise once, slowed, then the stand of what it holds. */
  async function emergeZombie(e: Entity) {
    const v = ensureViewer(), rise = ZOMBIE_EMERGE;
    for (const name of rise.sounds) void playSoundEntry(name);
    // (and his evil laugh at his zombie pitch, PlayZombieVO: not the Spy's, who keeps quiet to stay hidden)
    const game = gameClassOf(e.cls);
    if (game !== "spy") void startSoundEntry(`${game[0].toUpperCase()}${game.slice(1)}.LaughEvil`, 1, false, { local: true, rate: 0.7 });
    void v.waterEffect(e.actor, rise.particle, { height: 0, seconds: 3 });
    const seq = e.anim.info?.sequences.find((q) => q.name.toLowerCase() === rise.sequence.toLowerCase());
    if (!seq) return;
    const before = e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.name;
    anim.selectByName(e.actor, e.anim, [rise.sequence]);
    const pb = e.actor.playback;
    pb.speed = rise.rate;
    pb.loopAll = false;
    pb.time = 0;
    pb.playing = true;
    const seconds = seq.frames / Math.max(1, seq.fps) / rise.rate;
    setTimeout(() => {
      if (!entities.includes(e) || e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.name !== seq.name) return;
      e.actor.playback.speed = 1;
      e.actor.playback.loopAll = true;
      anim.selectByName(e.actor, e.anim, [before ?? "Stand_MELEE", "Stand_MELEE"]);
      if (e === selected) anim.show(e.anim, e.actor);
    }, seconds * 1000 + 200);
  }
  /** A zombie's melee is his zombie fists: held, its animations his own, the weapon not drawn (see Robot.zombie). */
  function heldUnseen(e: Entity, weapon: ItemInfo | null): boolean {
    const robot = robotOf(e.cls);
    // (and anything a Hale holds: his fists drawn as nothing, visible_weapon_fix)
    return !!e.weaponHidden || (!!weapon && !!robot?.hale) || (!!weapon && !!robot?.zombie && slotForClass(weapon, gameClassOf(e.cls)) === "melee");
  }

  /** Puts a boss in the scene: a prop of its model, at its size and in its skin, with what the game attaches to it. */
  async function addBoss(key: string, at?: { clientX: number; clientY: number }) {
    const boss = BOSSES[key];
    if (boss.map) {
      try {
        await mountMap(boss.map);
      } catch (err) {
        els.info.textContent = `${boss.label} is in maps/${boss.map}.bsp, which could not be read:\n${String(err)}`;
        return;
      }
    }
    const place = await addProp(`models/${boss.model}.mdl`, at);
    const e = selected;
    if (!e || e.cls !== boss.model) return;
    if (boss.scale) e.actor.setScale(new THREE.Vector3(boss.scale, boss.scale, boss.scale));
    // the game keeps a boss's origin on the ground (its reference pose can reach below it: the Horsemann's, the tank's tracks); one that
    // floats sits on its lowest point, like a prop
    // (on a map: on its floor where it was put)
    ensureViewer().placeActorAt(e.actor, e.actor.offset.x, place.y + (boss.floats ? -e.actor.bindMinY * (boss.scale ?? 1) : 0), e.actor.offset.z);
    if (boss.skin && skinsOf(e) > boss.skin) await setTeam(e, boss.skin);
    if (boss.emerge) void emergeBoss(e, boss);
  }

  /** A boss coming into the world (see Boss.emerge): its rise played once, slowed, then its stand; its sounds and the strike at its feet. */
  async function emergeBoss(e: Entity, boss: (typeof BOSSES)[string]) {
    const v = ensureViewer(), rise = boss.emerge!;
    for (const name of rise.sounds) void playSoundEntry(name);
    if (rise.particle) void v.waterEffect(e.actor, rise.particle, { height: 0, seconds: 3 });
    const seq = e.anim.info?.sequences.find((q) => q.name.toLowerCase() === rise.sequence.toLowerCase());
    if (!seq) return;
    anim.selectByName(e.actor, e.anim, [rise.sequence]);
    const pb = e.actor.playback;
    pb.speed = rise.rate;
    pb.loopAll = false;
    pb.time = 0;
    pb.playing = true;
    // (then its stand, as the player is let go: FinishSpawnEmerge)
    const seconds = seq.frames / Math.max(1, seq.fps) / rise.rate;
    setTimeout(() => {
      if (!entities.includes(e) || e.anim.info?.sequences.find((q) => q.index === e.anim.seq)?.name !== seq.name) return;
      e.actor.playback.speed = 1;
      if (boss.sequence) anim.selectByName(e.actor, e.anim, [boss.sequence]);
      if (e === selected) anim.show(e.anim, e.actor);
    }, seconds * 1000 + 200);
  }

  /** Swaps a building's model for another level or stage, keeping its place, team and animation clock. */
  function setBuilding(e: Entity, level: number, stage: BuildingStage, mode?: TeleporterMode) {
    const info = buildingOf(e.cls);
    if (!info) return;
    const cls = buildingCls(info.kind, level, stage, mode ?? info.mode, info.mini);
    if (cls === e.cls) return;
    const sameModel = classPath(cls) === classPath(e.cls);
    e.cls = cls;
    renderEntities();
    // another level of the same model changes the effects only; a new model starts on its own animation
    if (sameModel) {
      renderBuildingPanel();
      return;
    }
    void show(e, cls, { seqName: defaultBuildingSequence(cls), playback: () => e.actor.playback });
  }

  /** Puts the building's effects (particles, the dispenser's screens, the teleporter's spin and arrow) in line with its state. */
  function applyBuildingFx(e: Entity, settle = false) {
    const info = buildingOf(e.cls);
    if (!viewer) return;
    viewer.setBuildingFx(e.actor, info ? e.cls : null, e.fx, e.team);
    if (!info) return;
    if (info.kind === "teleporter" && info.stage === "finished") {
      // the arrow shows and the blades blur at full speed only while it is charged and connected; idle it stands still
      e.bodyManual.set("teleporter_direction", e.fx.active ? 1 : 0);
      e.bodyManual.set("teleporter_blur", e.fx.active ? 1 : 0);
      void applyBodygroups(e);
      if (settle) e.actor.playback.playing = e.fx.active;
      if (e === selected) renderBodygroups();
    }
    if (info.mini) {
      // the light on top, as the game turns it on for a mini-sentry (unless it was turned off here)
      if (!e.bodyManual.has("mini_sentry_light")) e.bodyManual.set("mini_sentry_light", 1);
      void applyBodygroups(e);
      if (e === selected) renderBodygroups();
    }
    if (info.kind === "sentry" && info.stage === "finished" && settle && e.fx.firing) anim.selectByName(e.actor, e.anim, ["fire"]);
  }

  function setFx(e: Entity, change: Partial<BuildingFx>) {
    const before = e.fx;
    e.fx = { ...e.fx, ...change };
    const info = buildingOf(e.cls);
    applyBuildingFx(e);
    if (info?.kind === "sentry" && "firing" in change && change.firing !== before.firing) {
      // the gun's recoil plays over the running sentry while it fires
      anim.selectByName(e.actor, e.anim, change.firing ? ["fire"] : ["idle_off"]);
    }
    if (info?.kind === "teleporter" && "active" in change) {
      e.actor.playback.playing = e.fx.active;
      anim.show(e.anim, e.actor);
    }
    if (e === selected) renderBuildingPanel();
  }

  /** Level and stage buttons of the selected building. */
  function renderBuildingPanel() {
    const box = els.entities.buildPanel;
    const e = selected;
    const info = e ? buildingOf(e.cls) : null;
    box.hidden = !e || !info;
    box.replaceChildren();
    if (!e || !info) return;
    const levels = BUILDINGS[info.kind].levels.length;
    const row = (label: string, buttons: [string, boolean, () => void][]) => {
      const line = document.createElement("div");
      line.className = "buildRow";
      const name = document.createElement("span");
      name.className = "dim";
      name.textContent = label;
      const group = document.createElement("div");
      group.className = "seg";
      for (const [text, on, click] of buttons) {
        const b = document.createElement("button");
        b.textContent = text;
        b.className = on ? "on" : "";
        b.onclick = click;
        group.appendChild(b);
      }
      line.append(name, group);
      box.appendChild(line);
    };
    if (info.kind === "teleporter") {
      row("Mode", [
        ["Entrance", info.mode === "entrance", () => setBuilding(e, info.level, info.stage, "entrance")],
        ["Exit", info.mode === "exit", () => setBuilding(e, info.level, info.stage, "exit")],
      ]);
    }
    if (!info.mini) row("Level", Array.from({ length: levels }, (_, i): [string, boolean, () => void] => [String(i + 1), info.level === i + 1, () => setBuilding(e, i + 1, info.stage)]));
    row("Model", [
      ["Finished", info.stage === "finished", () => setBuilding(e, info.level, "finished")],
      ["Building", info.stage === "building", () => setBuilding(e, info.level, "building")],
    ]);
    if (info.stage === "building") return; // nothing runs on a building that is being built
    row("Damage", [0, 1, 2, 3, 4].map((n): [string, boolean, () => void] => [String(n), e.fx.damage === n, () => setFx(e, { damage: n })]));
    const toggle = (label: string, title: string, on: boolean, change: (on: boolean) => void) => {
      const line = document.createElement("label");
      line.className = "buildToggle";
      line.title = title;
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = on;
      input.onchange = () => change(input.checked);
      line.append(input, document.createTextNode(` ${label}`));
      box.appendChild(line);
    };
    if (info.kind === "sentry") {
      toggle("Firing", "The gun fires: its recoil plays over the running sentry and a muzzle flash comes out at every shot", e.fx.firing, (on) => setFx(e, { firing: on }));
      toggle("Wrangler shield", "The shield the Wrangler puts around the sentry", e.fx.shield, (on) => setFx(e, { shield: on }));
    } else if (info.kind === "teleporter") {
      toggle("Charged", "Charged and connected: the teleporter spins, glows and shows its direction", e.fx.active, (on) => setFx(e, { active: on }));
    } else if (info.kind === "dispenser") {
      const line = document.createElement("label");
      line.className = "buildRow";
      line.title = "The metal in the dispenser: the arrow of its screens turns to it (the game turns it at 80 degrees a second)";
      const name = document.createElement("span");
      name.className = "dim";
      name.textContent = "Metal";
      const range = document.createElement("input");
      range.type = "range";
      range.min = "0";
      range.max = String(DISPENSER_MAX_METAL);
      range.step = "1";
      range.value = String(e.fx.metal);
      const value = document.createElement("output");
      value.textContent = String(e.fx.metal);
      range.oninput = () => {
        value.textContent = range.value;
        e.fx = { ...e.fx, metal: Number(range.value) };
        applyBuildingFx(e);
      };
      line.append(name, range, value);
      box.appendChild(line);
      toggle("Healing beam", "A beam to the nearest character", e.fx.healing, (on) => setFx(e, { healing: on }));
    }
  }
  els.entities.spacing.oninput = () => {
    const out = els.entities.spacing.parentElement?.querySelector("output");
    if (out) out.textContent = els.entities.spacing.value;
    viewer?.setSpacing(+els.entities.spacing.value);
    // a line-up being edited in 3D: the characters stand this far from each other, in their order (they are placed by hand, so the view's own
    // row spacing leaves them alone)
    if (promoEditing?.spec.group && viewer) {
      const ents = promoEditing.ents, gap = +els.entities.spacing.value;
      ents.forEach((e, i) => viewer!.placeActor(e.actor, ((ents.length - 1) / 2 - i) * gap, e.actor.offset.y, e.actor.offset.z, e.actor.yaw));
    }
  };
  els.entities.spacing.oninput(new Event("input"));

  // --- the post-processing effects: a list of items, each with its own settings; the controls of the properties panel edit the picked one ---
  /** The settings that a new effect of a kind starts with; the copies after the first look different, so that they can be told apart. */
  function newPostState(kind: PostKind, existing: number): PostItem["state"] {
    if (kind === "shadow") return { ...DEFAULT_SHADOW, azimuth: (DEFAULT_SHADOW.azimuth + 120 * existing) % 360 };
    if (kind === "fog") return { ...DEFAULT_FOG, enabled: true };
    if (kind === "ao") return { ...DEFAULT_AO, enabled: true };
    if (isLookKind(kind)) return defaultLook(kind) as unknown as PostItem["state"];
    return { ...DEFAULT_RIM_LIGHT, enabled: true, direction: existing % 2 ? 180 : 0 };
  }
  const isLookKind = (kind: PostKind): kind is LookKind => (LOOK_KINDS as readonly string[]).includes(kind);
  /** The look effects of the list, the first of each kind (they are one of a kind at most). */
  const looksOf = (items: readonly PostItem[]): LookStates => Object.fromEntries(LOOK_KINDS.flatMap((k) => { const s = statesOf<unknown>(items, k)[0]; return s ? [[k, s]] : []; })) as LookStates;
  /** The item that the controls of a kind are showing (the picked one), or null. */
  const editingItem = (kind: PostKind) => { const i = propsKind === "effect" ? postItems.find((p) => p.id === propsEffect) : undefined; return i?.kind === kind ? i : null; };
  /** Every effect hidden at once (Hide all): the view gets none of them, each keeping its settings and its own switch. Kept, not saved with the scene. */
  const postHideAll = propsEl("postHideAll") as HTMLButtonElement | null;
  const showPostHideAll = () => {
    if (!postHideAll) return;
    postHideAll.classList.toggle("on", postAllHidden);
    postHideAll.setAttribute("aria-pressed", String(postAllHidden));
    postHideAll.textContent = postAllHidden ? "Show all" : "Hide all";
    propsEl("postList")?.classList.toggle("postAllHidden", postAllHidden);
  };
  if (postHideAll) postHideAll.onclick = () => {
    postAllHidden = !postAllHidden;
    try { localStorage.setItem("tf2workbench.postAllHidden", postAllHidden ? "1" : "0"); } catch { /* not kept */ }
    showPostHideAll();
    pushPost();
  };
  showPostHideAll();
  /** Hands the effects to the view (none while they are all hidden). */
  function pushPost() {
    const v = viewer;
    if (!v) return;
    if (postAllHidden) {
      v.setShadows([]); v.setFogs([]); v.setRimLights([]); v.setAo({ ...DEFAULT_AO, enabled: false }); v.setLook({});
      return;
    }
    v.setShadows(statesOf<ShadowParams>(postItems, "shadow"));
    v.setFogs(statesOf<FogState>(postItems, "fog"));
    v.setRimLights(statesOf<RimLightState>(postItems, "rim"));
    v.setAo(statesOf<AoState>(postItems, "ao")[0] ?? { ...DEFAULT_AO, enabled: false });
    v.setLook(looksOf(postItems));
  }
  /** Puts the settings of the picked effect on the controls. */
  function loadPostEditor() {
    const item = postItems.find((i) => i.id === propsEffect);
    if (!item) return;
    if (item.kind === "shadow") showShadow(item.state as unknown as ShadowParams);
    else if (item.kind === "fog") showFog(item.state as unknown as FogState);
    else if (item.kind === "ao") showAo(item.state as unknown as AoState);
    else if (isLookKind(item.kind)) lookEditors.show(item.kind, item.state);
    else showRimLight(item.state as unknown as RimLightState);
  }
  function selectPostItem(id: string) {
    propsEffect = id;
    propsKind = "effect";
    loadPostEditor();
    renderEntities();
  }
  /** What a scene file has of the effects (the single ones of older files count when they are on). */
  // (a plain object type: "Pick" is the name of something else in this file)
  type PostSource = { [K in "shadows" | "fogs" | "rimLights" | "aos" | "shadow" | "fog" | "rimLight" | "ao" | "look"]?: SceneFile[K] };
  function postItemsOf(scene: PostSource): PostItem[] {
    const items: PostItem[] = [];
    const add = (kind: PostKind, state: object | undefined) => { if (state) items.push({ id: newPostId(items), kind, state: state as PostItem["state"] }); };
    const shadow = (raw: any): ShadowParams => ({ ...DEFAULT_SHADOW, ...(raw && typeof raw === "object" ? raw : {}) });
    if (scene.shadows) scene.shadows.slice(0, POST_KINDS.shadow.max).forEach((s) => add("shadow", shadow(s)));
    else if (scene.shadow?.enabled) add("shadow", shadow(scene.shadow));
    if (scene.fogs) scene.fogs.slice(0, POST_KINDS.fog.max).forEach((f) => add("fog", parseFog(f)));
    else if (parseFog(scene.fog)?.enabled) add("fog", parseFog(scene.fog));
    if (scene.rimLights) scene.rimLights.slice(0, POST_KINDS.rim.max).forEach((r) => add("rim", parseRimLight(r)));
    else if (scene.rimLight?.enabled) add("rim", parseRimLight(scene.rimLight));
    if (scene.aos) scene.aos.slice(0, POST_KINDS.ao.max).forEach((a) => add("ao", parseAo(a)));
    else if (parseAo(scene.ao)?.enabled) add("ao", parseAo(scene.ao));
    for (const k of LOOK_KINDS) add(k, parseLook(k, scene.look?.[k]));
    return items;
  }
  /** Replaces the effects (a scene was opened or a new one started) and shows them. */
  function setPostItems(items: PostItem[]) {
    postItems = items;
    if (propsKind === "effect" && !postItems.some((i) => i.id === propsEffect)) { propsKind = "character"; renderEntities(); }
    else if (propsKind === "effect") loadPostEditor();
    pushPost();
    postUi.refresh(true);
  }

  /** The effects for a scene file: each list, and the first of each kind in the single fields that older versions read. */
  function capturePost() {
    const first = <S,>(kind: PostKind, fallback: S): S => statesOf<S>(postItems, kind)[0] ?? fallback;
    return {
      shadows: statesOf<ShadowParams>(postItems, "shadow"),
      fogs: statesOf<FogState>(postItems, "fog"),
      rimLights: statesOf<RimLightState>(postItems, "rim"),
      shadow: first<ShadowParams>("shadow", { ...DEFAULT_SHADOW, enabled: false }),
      fog: first<FogState>("fog", { ...DEFAULT_FOG, enabled: false }),
      rimLight: first<RimLightState>("rim", { ...DEFAULT_RIM_LIGHT }),
      ao: first<AoState>("ao", { ...DEFAULT_AO }),
      aos: statesOf<AoState>(postItems, "ao"),
      look: looksOf(postItems) as Record<string, unknown>,
    };
  }

  /** The controls of the picked effect were changed: its settings are what the controls say. */
  function editedPost(kind: PostKind, state: PostItem["state"]) {
    const item = editingItem(kind);
    if (item) item.state = state;
    pushPost();
  }

  /** The settings of the look effects in the properties panel (built from the list in look.ts). */
  const lookEditors = createLookEditors(propsEl("propEffect"), (kind, state) => editedPost(kind, state));

  function applyShadow() {
    const s = els.shadow;
    editedPost("shadow", { enabled: s.on.checked, azimuth: +s.azimuth.value, length: +s.length.value, blur: +s.blur.value, opacity: +s.opacity.value });
    const label = (el: HTMLInputElement, text: string) => {
      const out = el.parentElement?.querySelector("output");
      if (out) out.textContent = text;
    };
    label(s.azimuth, `${s.azimuth.value}°`);
    label(s.length, (+s.length.value).toFixed(2));
    label(s.blur, (+s.blur.value).toFixed(1));
    label(s.opacity, (+s.opacity.value).toFixed(2));
  }
  function showShadow(p: ShadowParams) {
    const s = els.shadow;
    s.on.checked = p.enabled;
    s.azimuth.value = String(p.azimuth);
    s.length.value = String(p.length);
    s.blur.value = String(p.blur);
    s.opacity.value = String(p.opacity);
    applyShadow();
  }
  for (const el of [els.shadow.on, els.shadow.azimuth, els.shadow.length, els.shadow.blur, els.shadow.opacity]) el.oninput = applyShadow;
  els.shadow.reset.onclick = () => {
    const d = DEFAULT_SHADOW;
    els.shadow.azimuth.value = String(d.azimuth);
    els.shadow.length.value = String(d.length);
    els.shadow.blur.value = String(d.blur);
    els.shadow.opacity.value = String(d.opacity);
    applyShadow();
  };
  applyShadow();

  // --- ambient occlusion ---
  function applyAo() {
    const a = els.ao;
    editedPost("ao", { enabled: a.on.checked, strength: +a.strength.value, radius: +a.radius.value, power: +a.power.value, tint: a.tint.value, bleed: +a.bleed.value });
    const label = (el: HTMLInputElement, text: string) => {
      const out = el.parentElement?.querySelector("output");
      if (out) out.textContent = text;
    };
    label(a.strength, (+a.strength.value).toFixed(2));
    label(a.radius, (+a.radius.value).toFixed(2));
    label(a.power, (+a.power.value).toFixed(2));
    label(a.bleed, (+a.bleed.value).toFixed(2));
  }
  function showAo(a: AoState) {
    const e = els.ao;
    e.on.checked = a.enabled;
    e.strength.value = String(a.strength);
    e.radius.value = String(a.radius);
    e.power.value = String(a.power);
    e.tint.value = a.tint;
    e.bleed.value = String(a.bleed);
    applyAo();
  }
  for (const el of [els.ao.on, els.ao.strength, els.ao.radius, els.ao.power, els.ao.tint, els.ao.bleed]) el.oninput = applyAo;
  els.ao.reset.onclick = () => showAo({ ...DEFAULT_AO, enabled: els.ao.on.checked });
  applyAo();

  // --- camera-relative Fresnel rim light ---
  function applyRimLight() {
    const r = els.rimLight;
    editedPost("rim", { enabled: r.on.checked, allAround: r.allAround.checked, color: r.color.value,
      strength: +r.strength.value, width: +r.width.value, direction: +r.direction.value, softness: +r.softness.value,
      painted: r.painted.checked, cutoff: +r.cutoff.value, edgeSoftness: +r.edgeSoftness.value });
    for (const key of ["strength", "width", "direction", "softness", "cutoff", "edgeSoftness"] as const) {
      const input = r[key]; input.parentElement!.querySelector("output")!.textContent = key === "direction" ? `${input.value}°` : (+input.value).toFixed(2);
    }
    r.direction.disabled = r.softness.disabled = r.allAround.checked;
    r.cutoff.parentElement!.hidden = r.edgeSoftness.parentElement!.hidden = !r.painted.checked;
  }
  function showRimLight(value: RimLightState) {
    const r = els.rimLight;
    r.on.checked = value.enabled; r.allAround.checked = value.allAround; r.color.value = value.color;
    r.painted.checked = value.painted;
    for (const key of ["strength", "width", "direction", "softness", "cutoff", "edgeSoftness"] as const) r[key].value = String(value[key]);
    applyRimLight();
  }
  for (const input of [els.rimLight.on, els.rimLight.allAround, els.rimLight.color, els.rimLight.strength, els.rimLight.width, els.rimLight.direction, els.rimLight.softness, els.rimLight.painted, els.rimLight.cutoff, els.rimLight.edgeSoftness]) input.oninput = applyRimLight;
  els.rimLight.reset.onclick = () => showRimLight({ ...DEFAULT_RIM_LIGHT, enabled: els.rimLight.on.checked });
  applyRimLight();

  // --- fog ---
  function applyFog() {
    const f = els.fog;
    editedPost("fog", {
      enabled: f.on.checked, color: f.color.value, top: +f.top.value, bottom: +f.bottom.value, middle: +f.middle.value, softness: +f.softness.value, view: f.view.checked,
      style: f.style.value === "mist" ? "mist" : "gradient", scale: +f.scale.value, speed: +f.speed.value, wind: +f.wind.value, detail: +f.detail.value,
      coverage: +f.coverage.value, shafts: +f.shafts.value, bands: +f.bands.value,
    });
    const mistBox = document.getElementById("fogMistBox");
    if (mistBox) mistBox.hidden = f.style.value !== "mist";
    const label = (el: HTMLInputElement, text: string) => {
      const out = el.parentElement?.querySelector("output");
      if (out) out.textContent = text;
    };
    label(f.top, (+f.top.value).toFixed(2));
    label(f.bottom, (+f.bottom.value).toFixed(2));
    label(f.middle, (+f.middle.value).toFixed(2));
    label(f.softness, (+f.softness.value).toFixed(2));
    label(f.scale, (+f.scale.value).toFixed(2));
    label(f.coverage, (+f.coverage.value).toFixed(2));
    label(f.detail, f.detail.value);
    label(f.speed, (+f.speed.value).toFixed(2));
    label(f.wind, `${f.wind.value}°`);
    label(f.shafts, (+f.shafts.value).toFixed(2));
    label(f.bands, +f.bands.value === 0 ? "smooth" : f.bands.value);
  }
  /** Puts a fog on the controls (and the view). */
  function showFog(f: FogState) {
    const e = els.fog;
    e.on.checked = f.enabled;
    e.color.value = f.color;
    e.top.value = String(f.top);
    e.bottom.value = String(f.bottom);
    e.middle.value = String(f.middle);
    e.softness.value = String(f.softness);
    e.view.checked = f.view === true;
    e.style.value = f.style;
    e.scale.value = String(f.scale);
    e.coverage.value = String(f.coverage);
    e.detail.value = String(f.detail);
    e.speed.value = String(f.speed);
    e.wind.value = String(f.wind);
    e.shafts.value = String(f.shafts);
    e.bands.value = String(f.bands);
    applyFog();
  }
  for (const el of [els.fog.on, els.fog.color, els.fog.top, els.fog.bottom, els.fog.middle, els.fog.softness, els.fog.view, els.fog.scale, els.fog.coverage, els.fog.detail, els.fog.speed, els.fog.wind, els.fog.shafts, els.fog.bands]) el.oninput = applyFog;
  // the mist starts from the colour and the gradient that suit it
  els.fog.style.onchange = () => {
    const mist = els.fog.style.value === "mist";
    showFog({ ...DEFAULT_FOG, ...(mist ? MIST_PRESET : {}), enabled: els.fog.on.checked, view: false });
  };
  els.fog.reset.onclick = () => showFog({ ...DEFAULT_FOG, ...(els.fog.style.value === "mist" ? MIST_PRESET : {}), enabled: els.fog.on.checked });
  applyFog();

  function applyPoint() {
    const p = els.point;
    viewer?.setPointLight({
      enabled: p.on.checked,
      azimuth: +p.azimuth.value,
      elevation: +p.elevation.value,
      distance: +p.distance.value,
      range: +p.range.value,
      falloff: +p.falloff.value,
      intensity: +p.intensity.value,
      color: p.color.value,
    });
    viewer?.setPointLightMarkerVisible(p.marker.checked);
    const label = (el: HTMLInputElement, text: string) => {
      const out = el.parentElement?.querySelector("output");
      if (out) out.textContent = text;
    };
    label(p.azimuth, `${p.azimuth.value}°`);
    label(p.elevation, `${p.elevation.value}°`);
    label(p.distance, (+p.distance.value).toFixed(2));
    label(p.range, (+p.range.value).toFixed(2));
    label(p.falloff, (+p.falloff.value).toFixed(1));
    label(p.intensity, (+p.intensity.value).toFixed(2));
  }
  function setPointControls(l: typeof DEFAULT_POINT_LIGHT) {
    const p = els.point;
    p.on.checked = l.enabled;
    p.azimuth.value = String(Math.round(l.azimuth));
    p.elevation.value = String(Math.round(l.elevation));
    p.distance.value = String(l.distance);
    p.range.value = String(l.range);
    p.falloff.value = String(l.falloff);
    p.intensity.value = String(l.intensity);
    p.color.value = l.color;
  }
  for (const el of Object.values(els.point)) if (el instanceof HTMLInputElement) el.oninput = applyPoint;
  els.point.reset.onclick = () => {
    setPointControls(DEFAULT_POINT_LIGHT);
    applyPoint();
  };
  applyPoint();

  function applySliders() {
    viewer?.setLight({
      rig: pendingLight.rig,
      azimuth: +els.azimuth.value,
      elevation: +els.elevation.value,
      intensity: +els.intensity.value,
      color: els.lightColor.value,
      ambient: +els.ambient.value,
      ambientColor: els.ambientColor.value,
      followCamera: els.follow.checked,
    });
    if (!pendingLight.rig) viewer?.setLightGizmoVisible(els.gizmo.checked);
    updateLabels();
    lightingUi?.sync();
  }

  function syncSliders(l: LightState, refreshUi = true) {
    pendingLight = { ...l, rig: parseLightingRig(l.rig, l) };
    els.azimuth.value = String(Math.round(l.azimuth));
    els.elevation.value = String(Math.round(l.elevation));
    els.intensity.value = String(l.intensity);
    els.lightColor.value = l.color;
    els.ambient.value = String(l.ambient);
    els.ambientColor.value = l.ambientColor;
    els.follow.checked = l.followCamera;
    updateLabels();
    if (refreshUi) lightingUi?.sync();
    renderEntities();
  }

  function updateLabels() {
    const set = (el: HTMLInputElement, text: string) => {
      const out = el.parentElement?.querySelector("output");
      if (out) out.textContent = text;
    };
    set(els.azimuth, `${els.azimuth.value}°`);
    set(els.elevation, `${els.elevation.value}°`);
    set(els.intensity, (+els.intensity.value).toFixed(2));
    set(els.ambient, (+els.ambient.value).toFixed(2));
  }

  function syncFov() {
    const out = els.fov.parentElement?.querySelector("output");
    if (out) out.textContent = `${els.fov.value}°`;
    const pill = document.querySelector<HTMLElement>("#viewFov .fovValue");
    if (pill) pill.textContent = `${els.fov.value}°`;
    document.getElementById("viewFov")?.setAttribute("aria-valuenow", els.fov.value);
  }
  syncFov();
  // the view header's FOV pill: the World panel's Field of view as a number, dragged sideways or scrolled to change, clicked to type
  {
    const pill = document.getElementById("viewFov");
    const setFov = (value: number) => {
      const v = Math.round(Math.min(Math.max(value, +els.fov.min), +els.fov.max));
      if (v === +els.fov.value) return;
      els.fov.value = String(v);
      els.fov.oninput?.(new Event("input"));
    };
    const edit = () => {
      const value = pill!.querySelector<HTMLElement>(".fovValue")!;
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "numeric";
      input.value = els.fov.value;
      value.replaceWith(input);
      input.focus();
      input.select();
      let done = false;
      const finish = (commit: boolean) => {
        if (done) return;
        done = true;
        const typed = parseFloat(input.value);
        input.replaceWith(value);
        // (left empty: the default)
        if (commit) setFov(input.value.trim() === "" ? DEFAULT_FOV_X : Number.isFinite(typed) ? typed : +els.fov.value);
        syncFov();
      };
      input.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      };
      input.onblur = () => finish(true);
      for (const ev of ["pointerdown", "click", "wheel"]) input.addEventListener(ev, (e) => e.stopPropagation());
    };
    if (pill) {
      pill.setAttribute("aria-valuemin", els.fov.min);
      pill.setAttribute("aria-valuemax", els.fov.max);
      let drag: { x: number; from: number; moved: boolean } | null = null;
      pill.onpointerdown = (e) => {
        if (e.button !== 0 || pill.querySelector("input")) return;
        e.preventDefault();
        pill.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, from: +els.fov.value, moved: false };
      };
      pill.onpointermove = (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        if (Math.abs(dx) > 3) drag.moved = true;
        // (a degree every 4 pixels; Shift: finer, a degree every 12)
        if (drag.moved) setFov(drag.from + dx / (e.shiftKey ? 12 : 4));
      };
      pill.onpointerup = () => {
        const clicked = drag && !drag.moved;
        drag = null;
        if (clicked) edit();
      };
      pill.onpointercancel = () => (drag = null);
      // (the header blurs what has the focus on a click: not the box being typed in)
      pill.onclick = (e) => e.stopPropagation();
      pill.addEventListener("wheel", (e) => {
        e.preventDefault();
        if (pill.querySelector("input")) return;
        setFov(+els.fov.value + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 5 : 1));
      }, { passive: false });
      pill.onkeydown = (e) => {
        if (pill.querySelector("input")) return;
        if (e.key === "ArrowUp" || e.key === "ArrowRight") setFov(+els.fov.value + (e.shiftKey ? 5 : 1));
        else if (e.key === "ArrowDown" || e.key === "ArrowLeft") setFov(+els.fov.value - (e.shiftKey ? 5 : 1));
        else if (e.key === "Enter") edit();
        else return;
        e.preventDefault();
        e.stopPropagation();
      };
    }
  }
  /** How many skins a prop has (the skin families of its model); 0 for what is not a prop (a character or a building: they have a team). */
  function skinsOf(e: Entity): number {
    if (!e.actor.sourceBind) return 0;
    return models.get(modelPath(e))?.skinCount ?? 1;
  }
  /** The team buttons of a character, or the skin buttons of a prop that has several skins (a prop with one has neither). */
  function syncSkins() {
    const skins = selected ? skinsOf(selected) : 0;
    const teamBox = els.teams[0].parentElement!;
    const skinBox = document.getElementById("propSkins")!;
    teamBox.hidden = skins > 0;
    skinBox.hidden = skins < 2;
    if (skins < 2) { skinBox.replaceChildren(); return; }
    if (skinBox.children.length !== skins) {
      skinBox.replaceChildren(...Array.from({ length: skins }, (_, i) => {
        const b = document.createElement("button");
        b.className = "team skin";
        b.textContent = `Skin ${i + 1}`;
        b.onclick = () => { if (selected) void setTeam(selected, i); };
        return b;
      }));
    }
    [...skinBox.children].forEach((b, i) => b.classList.toggle("on", i === (selected?.team ?? 0)));
  }
  const grayButton = document.getElementById("teamGray") as HTMLButtonElement | null;
  const grayLook = document.getElementById("grayLook") as HTMLElement | null;
  const grayColor = document.getElementById("grayColor") as HTMLInputElement | null;
  const grayColorReset = document.getElementById("grayColorReset") as HTMLButtonElement | null;
  const grayBump = document.getElementById("grayBump") as HTMLInputElement | null;
  const grayHex = (c: readonly number[]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  function markTeams() {
    els.teams.forEach((b, i) => b.classList.toggle("on", i === (selected?.team ?? 0)));
    const gray = !!selected?.actor.gray;
    grayButton?.classList.toggle("on", gray);
    grayButton?.setAttribute("aria-pressed", String(gray));
    // (the grey's tint and normal mapping: only while it is grey)
    if (grayLook) grayLook.hidden = !gray;
    if (gray && selected) {
      if (grayColor) grayColor.value = grayHex(selected.actor.grayColor);
      if (grayColorReset) grayColorReset.disabled = selected.actor.grayColor.every((c) => c === 115);
      if (grayBump) grayBump.checked = selected.actor.grayBump;
    }
    syncSkins();
  }
  /** Puts a character on a team (0 RED, 1 BLU). */
  async function setTeam(e: Entity, team: number) {
    if (e.team === team) return;
    e.team = team;
    // what a pose brought and that has not been touched since follows: the other character on the other team, the prop in this one
    const partner = e.posePartner, prop = e.poseProp;
    if (partner?.posePartnerAuto && entities.includes(partner)) void setTeam(partner, team === 1 ? 0 : 1);
    if (prop?.posePartnerAuto && entities.includes(prop)) void setTeam(prop, team);
    markTeams();
    renderEntities();
    if (compilerOn && e === selected) compiler.selectionChanged();
    const data = models.get(modelPath(e));
    if (!data || !viewer) return;
    await ensureClassMaterials(e, data);
    await applyLoadout(e, e.applied); // loads the cosmetics' team materials and switches every skin together
    // a prop attached to a character is drawn on it: it is put on again in its new skin
    const host = hostOf(e);
    if (host) refreshAttachments(host);
  }
  els.teams.forEach((b, i) => {
    b.onclick = () => { if (selected) void setTeam(selected, i); };
  });
  const setGrayLook = (color?: [number, number, number], bump?: boolean) => {
    const e = selected;
    if (!e) return;
    e.actor.setGrayLook(color ?? e.actor.grayColor, bump ?? e.actor.grayBump);
    markTeams();
  };
  if (grayColor) grayColor.oninput = () => {
    const n = parseInt(grayColor.value.slice(1), 16);
    setGrayLook([(n >> 16) & 255, (n >> 8) & 255, n & 255]);
  };
  if (grayColorReset) grayColorReset.onclick = () => setGrayLook([115, 115, 115]);
  if (grayBump) grayBump.onchange = () => setGrayLook(undefined, grayBump.checked);
  if (grayButton) grayButton.onclick = () => {
    const e = selected;
    if (!e) return;
    e.actor.setGray(!e.actor.gray);
    markTeams();
  };
  markTeams();
  els.focusFace.onclick = () => viewer?.focusFace(true);
  els.focusBody.onclick = () => viewer?.focusBody(true);
  els.focusAll.onclick = () => viewer?.focusAll(true);
  els.fov.oninput = () => {
    viewer?.setFov(+els.fov.value);
    syncFov();
  };
  els.fov.ondblclick = () => {
    els.fov.value = String(DEFAULT_FOV_X); // double-click resets to the default
    els.fov.oninput?.(new Event("input"));
  };
  els.jiggle.onchange = () => viewer?.setJiggle(els.jiggle.checked);
  // LODs: every character, cosmetic, weapon and prop at the LOD the engine picks for it (CModelRender::ComputeLOD), each by its own
  // model's switch points; looked at a few times a second, a character redrawn when one of its models crosses one
  const relod = async (e: Entity) => {
    if (e.lodBusy) return;
    e.lodBusy = true;
    try { await applyClassLod(e); await applyLoadout(e, e.applied); } finally { e.lodBusy = false; }
  };
  els.worldHoliday.onchange = () => applyHoliday();
  els.worldLods.onchange = () => {
    for (const e of entities) { e.lodSig = ""; e.lodMetric = null; if (!els.worldLods.checked) void relod(e); }
  };
  window.setInterval(() => {
    const v = viewer;
    if (!v || !els.worldLods.checked || document.getElementById("view")?.hidden) return;
    for (const e of entities) {
      if (e.lodBusy) continue;
      const metric = v.lodMetric(e.actor.offset);
      const sig = [lodForMetric(models.get(modelPath(e))?.lodSwitch, metric), ...[...(e.lodItems ?? [])].map((p) => lodForMetric(models.get(p)?.lodSwitch, metric))].join(",");
      if (sig === e.lodSig) continue;
      e.lodSig = sig;
      e.lodMetric = metric;
      void relod(e);
    }
  }, 200);
  els.wire.onchange = () => {
    viewer?.setWireframe(els.wire.checked);
    syncWireButton();
  };
  for (const s of [els.azimuth, els.elevation, els.intensity, els.lightColor, els.ambient, els.ambientColor, els.follow, els.gizmo]) s.oninput = applySliders;
  els.lightReset.onclick = () => {
    syncSliders(DEFAULT_LIGHT);
    applySliders();
  };
  syncSliders(DEFAULT_LIGHT);
  lightingUi = createLightingUi(document.getElementById("lightPane")!, {
    get: () => viewer?.getLight() ?? pendingLight,
    set: value => {
      syncSliders(value,false);
      if (value.rig?.marker) { gizmoEntity = null; viewer?.setActorGizmo(null); viewer?.cameras.stopEditing(); }
      viewer?.setLight(pendingLight);
      applyGizmoParts();
      renderEntities();
    },
    picked: () => {
      nothingSelected = false;
      multi = new Set();
      const chosen = currentLights().rig.selected;
      selLights = new Set(chosen ? [chosen] : []);
      selCameras = new Set();
      setPropsKind("light");
    },
    spawn: () => viewer?.lightSpawnPosition() ?? [60,100,100],
    cameraRotation: () => viewer?.camera.quaternion.clone() ?? new THREE.Quaternion(),
  });
  // the effects of the post-processing panel: the one that is picked has its settings in the properties panel
  const postUi = createPostUi({
    list: propsEl("postList"),
    add: propsEl("postAdd") as HTMLButtonElement,
    items: () => postItems,
    selected: () => (propsKind === "effect" ? propsEffect : null),
    select: (id) => selectPostItem(id),
    toggle: (id, on) => {
      const item = postItems.find((i) => i.id === id);
      if (!item) return;
      item.state.enabled = on;
      if (propsEffect === id) loadPostEditor();
      pushPost();
    },
    remove: (id) => {
      postItems = postItems.filter((i) => i.id !== id);
      if (propsKind === "effect" && propsEffect === id) { propsKind = "character"; renderEntities(); }
      pushPost();
    },
    addKind: (kind) => {
      const item: PostItem = { id: newPostId(postItems), kind, state: newPostState(kind, countOf(postItems, kind)) };
      postItems = [...postItems, item];
      pushPost();
      selectPostItem(item.id);
    },
  });
  setInterval(() => postUi.refresh(), 400);
  // the view settings (field of view, jiggle bones) lead the World panel
  document.querySelector("#lightPane .worldSky")!.before(document.getElementById("worldView")!);
  skyUi = createSkyUi(document.querySelector<HTMLElement>("#lightPane .worldSky")!, {
    get: () => sky,
    set: async (next) => { await setSkyState(next); },
  });
  reflectionUi = createReflectionUi(document.querySelector<HTMLElement>("#lightPane .worldReflection")!, {
    get: () => reflection,
    set: async (next) => { await setReflectionState(next); },
  });
  weatherUi = createWeatherUi(document.querySelector<HTMLElement>("#lightPane .worldWeather")!, {
    get: () => weather,
    set: (next) => setWeatherState(next),
  });
  groundUi = createGroundUi(document.querySelector<HTMLElement>("#lightPane .worldGround")!, {
    get: () => ground,
    set: (next) => setGroundState(next, "user"),
  });
  // the controls of the selected light live in the properties panel
  propsEl("propLight").append(document.getElementById("lightPane")!.querySelector(".lightingControls")!);

  return {
    /** The Compiler tab was opened or left: the item under construction comes onto the selected character, or off it. */
    setCompiler(on: boolean) {
      if (on === compilerOn) return;
      compilerOn = on;
      // the compiler holds everyone still; the viewer gets back what was playing
      if (on && settings().pauseInCompiler) {
        playingBeforeCompiler = new Map(entities.map((e) => [e.actor, e.actor.playback.playing]));
        for (const e of entities) e.actor.playback.playing = false;
      } else if (!on && playingBeforeCompiler) {
        for (const [actor, playing] of playingBeforeCompiler) actor.playback.playing = playing;
        playingBeforeCompiler = null;
      }
      if (playingBeforeCompiler || !on) {
        if (selected) setPlayButton(els.anim.play, selected.actor.playback.playing);
        syncHud();
      }
      if (on) {
        // the compiler drives the viewer's bone helper itself: close the read-only inspector's drawing first
        selectedJiggle = null;
        clearJiggleDrawing();
        void compiler.show();
      } else {
        compiler.hide();
        renderJiggles();
      }
    },
    async onShown() {
      // the board in front, if any, stays in the view's place
      if (activeBoard) showBoardTab(activeBoard);
      else { const page = document.getElementById("promoPage"); if (page) page.hidden = true; }
      if (!els.isIndexed()) { els.info.textContent = "TF2 not indexed yet."; return; }
      await leavePromoScene(); // a shot was taken again in the promo scene: the scene you had comes back
      syncStaleUi(); // a promo scene that stays open (a shot edited in 3D) shows its panels
      void loadIcons();
      if (!viewer) await startFirstEntity();
    },
    async onIndexed() {
      void loadUnusualCatalog();
      void fetchMapNames();
      void loadIcons();
      if (selected) await show(selected, selected.cls);
      else await startFirstEntity();
    },
  };
}
