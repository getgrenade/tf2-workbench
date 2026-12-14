import { visionSound, visionVoicePitch } from "./vision";
/**
 * What the map's surfaces are made of, as the game knows it, and what they sound like: a face's material's `$surfaceprop` (a prop's: its
 * QC's), its surface property (scripts/surfaceproperties*.txt: its game material letter, its step and bullet impact sounds) and the letter's
 * impact decals (scripts/decals_subrect.txt). For the bullets' holes and impacts and the player's footsteps.
 */
import { impactData, loadMaterial, modelSurfaceprop, soundEntries, type SoundEntry, type SurfaceInfo } from "../api";
import { parseMaterial } from "./payload";
import type { MapSurface } from "./mapScene";
import { audioContext, loadVoice, soundOutput, voiceMuted, waveLoopStart } from "./voicePlayer";

type Tables = { surfaces: Record<string, SurfaceInfo>; decals: Record<string, string[]>; groups?: Record<string, string[]> };
let tables: Promise<Tables> | null = null;
/** The surface and decal tables (read once). */
export function impactTables(): Promise<Tables> {
  tables ??= impactData().catch((err) => {
    console.warn("surface properties", err);
    tables = null;
    return { surfaces: {}, decals: {}, groups: {} };
  });
  return tables;
}

const DEFAULT: SurfaceInfo = { material: "C", stepLeft: "Default.StepLeft", stepRight: "Default.StepRight", bulletImpact: "Default.BulletImpact" };
const props = new Map<string, Promise<string>>();

/** The surface property of a hit's surface (a material's $surfaceprop, a model's QC's), "default" when it has none. */
function surfaceprop(surface: MapSurface | undefined): Promise<string> {
  if (!surface) return Promise.resolve("default");
  if (surface.door) return Promise.resolve("metal");
  const key = surface.model ? `m:${surface.model}` : `t:${surface.material ?? ""}`;
  let p = props.get(key);
  if (!p) {
    p = (surface.model
      ? modelSurfaceprop(surface.model)
      : surface.material
        ? loadMaterial(`materials/${surface.material}.vmt`).then((b) => parseMaterial(b).params["$surfaceprop"] ?? "")
        : Promise.resolve("")
    ).then((s) => s.trim().toLowerCase() || "default").catch(() => "default");
    props.set(key, p);
  }
  return p;
}

/** What a hit's surface is: its game material and sounds (the default surface's when it is not known). */
export async function surfaceOf(surface: MapSurface | undefined): Promise<SurfaceInfo> {
  const [t, name] = await Promise.all([impactTables(), surfaceprop(surface)]);
  return t.surfaces[name] ?? t.surfaces["default"] ?? DEFAULT;
}

/** A game material's surface by its name in scripts/surfaceproperties (`concrete`), else the default one. */
export async function surfaceNamed(name: string): Promise<SurfaceInfo> {
  const t = await impactTables();
  return t.surfaces[name] ?? t.surfaces["default"] ?? DEFAULT;
}

/** The impact decal materials of a game material (none: no decal, as the game leaves none on it). */
export async function impactDecalsOf(material: string): Promise<string[]> {
  return (await impactTables()).decals[material] ?? [];
}

/** A decal group of decals_subrect.txt by its name (the game's code puts "Scorch" by name): its materials. */
export async function decalGroup(name: string): Promise<string[]> {
  return (await impactTables()).groups?.[name.toLowerCase()] ?? [];
}

const entries = new Map<string, Promise<SoundEntry | null>>();
/** Plays a sound script entry once at `volume` (times the entry's own), at its pitch; muted with the program's sounds. */
export async function playSoundEntry(name: string, volume = 1) {
  // (the player's own sounds: through Pyrovision swapped as anyone's, but his voice not made higher)
  await startSoundEntry(name, volume, false, { local: true });
}

/**
 * Starts a sound script entry (or a .wav path) at `volume` (a number, or how loud for its sound level in dB: the script's, as the
 * sound emitter plays a script's own, SNDLVL_NORM for a bare wave); looped when asked. Its stop ends it (as the engine's StopSound).
 */
/** `loop`: true loops it (from its wave's cue point when it has one); "cue": only a wave with a cue point loops (as the engine plays any sound). */
export async function startSoundEntry(name: string, volume: number | ((soundlevel: number) => number) = 1, loop: boolean | "cue" = false, opts: { local?: boolean; rate?: number } = {}): Promise<{ stop(): void } | null> {
  if (!name || voiceMuted() || (typeof volume === "number" && volume <= 0) || (opts.rate ?? 1) <= 0) return null;
  // (as Pyrovision hears it: its own sounds, and the laughs for the pains)
  name = visionSound(name);
  let p = entries.get(name.toLowerCase());
  if (!p) {
    p = soundEntries([name]).then((r) => r[name.toLowerCase()] ?? null).catch(() => null);
    entries.set(name.toLowerCase(), p);
  }
  // (a bare wave, as a door's noise may name one)
  const e: SoundEntry | null = /\.(wav|mp3)$/i.test(name) ? { name, waves: [name.replace(/\\/g, "/")], volume: 1, soundlevel: 75 } : await p;
  if (!e?.waves.length) return null;
  const wave = visionSound(e.waves[Math.floor(Math.random() * e.waves.length)]);
  const buffer = await loadVoice(wave);
  if (!buffer || voiceMuted()) return null;
  const a = audioContext();
  const source = a.createBufferSource();
  source.buffer = buffer;
  const [lo, hi] = e.pitch ?? [1, 1];
  // (`rate`: the speaker's voice pitch, as C_TFPlayer's voice pitch scale)
  source.playbackRate.value = (lo + Math.random() * (hi - lo)) * visionVoicePitch(wave, !!opts.local) * (opts.rate ?? 1);
  const gain = a.createGain();
  const level = typeof volume === "number" ? volume : volume(e.soundlevel ?? 75);
  if (level <= 0) return null;
  gain.gain.value = level * (e.volume ?? 1);
  // (looped, from the wave's cue point when it has one, as the engine loops it: a start, then its loop)
  const loopStart = loop ? waveLoopStart.get(buffer) : undefined;
  source.loop = loop === true || loopStart !== undefined;
  if (loopStart !== undefined && loopStart < buffer.duration) { source.loopStart = loopStart; source.loopEnd = buffer.duration; }
  source.connect(gain).connect(soundOutput());
  source.start();
  return { stop: () => { try { source.stop(); } catch { /* ended */ } } };
}

/**
 * How loud a step is on a game material (CBasePlayer::UpdateStepSound): walking or running; the engine's 65% more when crouched is the
 * caller's.
 */
export function stepVolume(material: string, walking: boolean): number {
  switch (material) {
    case "D": return walking ? 0.25 : 0.55;
    case "V": return walking ? 0.4 : 0.7;
    default: return walking ? 0.2 : 0.5;
  }
}

/**
 * The step sound a footstep set of a worn item plays instead (CTFPlayer::GetOverrideStepSound): the soccer cleats (1) and the octopus (9) on
 * the default, dirt and concrete steps; the robots' and the chest's (2 to 8) on every step. Any other step stays as it is.
 */
export function overrideStepSound(base: string, set: number): string {
  const surface = /^(default|dirt|concrete)\.step(left|right)$/i.exec(base);
  switch (set) {
    case 1: return surface ? `${surface[1].toLowerCase() === "dirt" ? "cleats_dirt" : "cleats_conc"}.Step${surface[2].toLowerCase() === "left" ? "Left" : "Right"}` : base;
    case 9: return surface ? "Octopus.StepCommon" : base;
    case 2: return "MVM.GiantHeavyStep";
    case 3: return "MVM.GiantSoldierStep";
    case 4: return "MVM.GiantDemomanStep";
    case 5: return "MVM.GiantScoutStep";
    case 6: return "MVM.GiantPyroStep";
    case 7: return "MVM.SentryBusterStep";
    case 8: return "Chest.Step";
    default: return base;
  }
}

/** g_HitSounds and g_LastHitSounds (tf_hud_account.cpp), as tf_dingalingaling_effect / tf_dingalingaling_last_effect number them. */
export const HIT_SOUND_NAMES = ["Default", "Electro", "Notes", "Percussion", "Retro", "Space", "Beepo", "Vortex", "Squasher"] as const;
/** The sound script entry of a hit sound (or a kill sound, `kill`) by its number (the first one past the list). */
export function hitSoundEntry(kill: boolean, effect: number): string {
  const n = HIT_SOUND_NAMES[effect] ?? HIT_SOUND_NAMES[0];
  return `Player.${kill ? "Kill" : "Hit"}Sound${n === "Default" ? "DefaultDing" : n}`;
}
