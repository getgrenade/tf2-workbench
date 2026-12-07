/**
 * The voice lines of scenes: decoded once and played in step with a clock the caller gives (the character's animation). Muting is
 * remembered.
 */
import { readSound } from "../api";
import { waveCueSeconds } from "./waveCue";

const KEY = "tf2workbench.voiceMuted";
/** How far the sound may drift from the clock before it is started again at the right place. */
const DRIFT = 0.12;

let ctx: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
let muted = (() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } })();

export const voiceMuted = () => muted;
export function setVoiceMuted(on: boolean) {
  muted = on;
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* not kept */ }
  if (on) stopAll();
}

/** The audio of the program (shared by the voice lines and a map's sounds). */
export const audioContext = () => audio();

const VOLUME_KEY = "tf2workbench.soundVolume";
/** The program's sound volume (0..1, the sound button's slider); remembered. */
let volume = (() => { try { const v = Number(localStorage.getItem(VOLUME_KEY)); return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; } catch { return 1; } })();
let master: GainNode | null = null;
export const soundVolume = () => volume;
export function setSoundVolume(v: number) {
  volume = Math.min(1, Math.max(0, v));
  try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* not kept */ }
  if (master) master.gain.value = volume;
}
/** Where every sound of the program goes (through the volume): the voices, a map's sounds, the weapons'. */
export function soundOutput(): AudioNode {
  if (!master) {
    const a = audio();
    master = a.createGain();
    master.gain.value = volume;
    // (through the underwater filter: open while the listener is out of water)
    water = a.createBiquadFilter();
    water.type = "lowpass";
    water.frequency.value = 22050;
    master.connect(water).connect(a.destination);
  }
  return master;
}
let water: BiquadFilterNode | null = null;
/**
 * The listener under water or not: everything heard muffled as the engine's underwater DSP (dsp_water, preset 14) muffles it, a low pass,
 * eased in and out.
 */
export function setUnderwaterSound(on: boolean) {
  soundOutput();
  if (!water) return;
  const a = audio();
  water.frequency.cancelScheduledValues(a.currentTime);
  water.frequency.setTargetAtTime(on ? 700 : 22050, a.currentTime, 0.08);
}

function audio(): AudioContext {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** A wave (`vo/heavy_laugh01.mp3`), decoded; null when it cannot be read or decoded. */
/** The loop start of each decoded wave that has one (see waveCueSeconds). */
export const waveLoopStart = new WeakMap<AudioBuffer, number>();

export function loadVoice(wave: string): Promise<AudioBuffer | null> {
  let p = buffers.get(wave);
  if (!p) {
    p = readSound(wave)
      .then(async (bytes) => {
        const cue = waveCueSeconds(bytes);
        const buffer = await audio().decodeAudioData(bytes.slice(0));
        if (cue !== null) waveLoopStart.set(buffer, cue);
        return buffer;
      })
      .catch((err) => {
        console.warn(`could not play ${wave}:`, err);
        return null;
      });
    buffers.set(wave, p);
  }
  return p;
}

interface Playing {
  source: AudioBufferSourceNode;
  /** The audio clock time the sound's start lines up with. */
  zero: number;
}

const playing = new Map<string, Playing>();

function stop(key: string) {
  const p = playing.get(key);
  if (!p) return;
  try { p.source.stop(); } catch { /* already stopped */ }
  playing.delete(key);
}

/** Stops every sound of an owner (or all of them). */
export function stopAll(owner?: string) {
  for (const key of [...playing.keys()]) if (!owner || key.startsWith(`${owner}|`)) stop(key);
}

/**
 * Keeps one sound of `owner` in step with a clock: playing from `offset` seconds into it while `run` (and not muted), stopped otherwise
 * or when the offset is outside the sound. Called every frame; it only (re)starts the sound when it drifted or was not playing.
 */
export function syncVoice(owner: string, slot: string, buffer: AudioBuffer, offset: number, run: boolean) {
  const key = `${owner}|${slot}`;
  if (!run || muted || offset < 0 || offset >= buffer.duration - 0.02) {
    stop(key);
    return;
  }
  const a = audio();
  const p = playing.get(key);
  if (p && Math.abs(a.currentTime - p.zero - offset) < DRIFT) return;
  stop(key);
  const source = a.createBufferSource();
  source.buffer = buffer;
  source.connect(soundOutput());
  source.start(0, offset);
  const entry = { source, zero: a.currentTime - offset };
  source.onended = () => { if (playing.get(key) === entry) playing.delete(key); };
  playing.set(key, entry);
}

/**
 * Plays a sound once from `offset` seconds into it and leaves it to play out, as the game's fired sound events are (nothing to keep in step).
 * `loop`: it goes on from its cue point when the wave has one (the engine loops such a wave), until stopped. Null when muted or past its end.
 */
export function fireVoice(buffer: AudioBuffer, offset: number, loop = false): { stop(): void } | null {
  const cue = loop ? waveLoopStart.get(buffer) : undefined;
  if (muted || offset < 0 || (cue === undefined && offset >= buffer.duration - 0.02)) return null;
  const a = audio();
  const source = a.createBufferSource();
  source.buffer = buffer;
  if (cue !== undefined && cue < buffer.duration) { source.loop = true; source.loopStart = cue; source.loopEnd = buffer.duration; }
  source.connect(soundOutput());
  source.start(0, cue !== undefined && offset >= buffer.duration ? cue + ((offset - cue) % Math.max(1e-3, buffer.duration - cue)) : offset);
  return { stop: () => { try { source.stop(); } catch { /* ended */ } } };
}
