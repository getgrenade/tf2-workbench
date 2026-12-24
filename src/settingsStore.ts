import { getSettings, setSettings, type Settings } from "./api";
import { setHotkeyOverrides } from "./hotkeys";

/** The values used until the stored settings have loaded (and when they cannot be read). Keep in sync with settings.rs. */
export const DEFAULTS: Settings = {
  matchHlmvColors: true,
  autoWeaponAnimation: true,
  autoStockWeapon: false,
  hideRobotItems: true,
  cameraSmoothing: true,
  orbitInertia: false,
  restoreViewportOnCameraExit: false,
  playHitReactions:true,
  playWeaponReports:false,
  playRespawnWaves:true,
  playBotRespawn:10,
  playRespawn:3,
  playKeepPlayerDead:false,
  playClickRespawn:true,
  playKeepBotsDead:false,
  playFacingArrow:false,
  playFriendlyFire:false,
  customOverrides:false,
  playHideGameUi:false,
  playSniperBell:true,
  playViewPunch:true,
  playHitSounds:true,
  playHitSoundEffect:0,
  playKillSounds:true,
  playKillSoundEffect:0,
  scrollStrength: 1,
  behindDistance: 1.8,
  behindHeight: 0,
  behindFov: 90,
  firstPersonFov: 90,
  restoreLastScene: true,
  confirmCloseScene: true,
  allowOverlappingCosmetics: false,
  pasteInPlace: true,
  pauseInCompiler: true,
  itemTooltips: false,
  spellPaints: false,
  uiBase: "#222226",
  uiScale: 0,
  uiAccent: "#e08a3c",
  uiFont: "",
  uiTemplate: "",
  wireColor: "#b7d2be",
  wireOpacity: 0.1,
  gridColor: "#5fab60",
  gridOpacity: 0.46,
  flashColor: "#4ef320",
  selectionOpacity: 0.85,
  screenshotScale: 2,
  screenshotTransparent: true,
  studioLightsOnMap: false,
  hotkeys: {},
  worldSetups: [],
};

let current: Settings = { ...DEFAULTS };
let loaded: Promise<Settings> | null = null;
const listeners: ((s: Settings) => void)[] = [];

/** Calls `fn` whenever a setting changes (and returns how to stop). */
export function onSettingsChange(fn: (s: Settings) => void): () => void {
  listeners.push(fn);
  return () => listeners.splice(listeners.indexOf(fn), 1);
}

/** Loads the stored settings once; later calls return the same promise. */
export function loadSettings(): Promise<Settings> {
  loaded ??= getSettings()
    .then((s) => {
      current = { ...DEFAULTS, ...s };
      // (once: the third-person camera back to the new defaults, about TF2's own distance and field of view; a narrowed field of view, which
      // the World slider sets while following, made it look far too close)
      try {
        if (!localStorage.getItem("tf2workbench.behindDefaults2")) {
          localStorage.setItem("tf2workbench.behindDefaults2", "1");
          const patch = { behindDistance: DEFAULTS.behindDistance, behindHeight: DEFAULTS.behindHeight, behindFov: DEFAULTS.behindFov };
          current = { ...current, ...patch };
          void setSettings(current).catch(() => {});
        }
      } catch { /* not kept */ }
      setHotkeyOverrides(current.hotkeys);
      return current;
    })
    .catch(() => current);
  return loaded;
}

/** The current settings, synchronously (the defaults until `loadSettings` has resolved). */
export const settings = (): Settings => current;

/** Changes one setting and stores them all. */
export async function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): Promise<void> {
  await loadSettings();
  const next = { ...current, [key]: value };
  await setSettings(next);
  current = next;
  setHotkeyOverrides(current.hotkeys);
  for (const fn of listeners) fn(current);
}

/** Changes several settings at once, with one write. */
export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  await loadSettings();
  const next = { ...current, ...patch };
  await setSettings(next);
  current = next;
  setHotkeyOverrides(current.hotkeys);
  for (const fn of listeners) fn(current);
}
