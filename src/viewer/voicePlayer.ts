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
  /** The rate it plays at (its owner's voice pitch). */
  rate: number;
}

/**
 * The pitch an owner's voice is played at (1 as recorded): a character with Voices From Below speaks at 0.8 (C_TFPlayer's
 * halloween_voice_modulation, `pitch *= 0.8f` on what it says). Set by the tab, which knows whose owner is whose.
 */
let voicePitchOf: (owner: string) => number = () => 1;
export function setVoicePitchOf(of: (owner: string) => number) { voicePitchOf = of; }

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
export function syncVoice(owner: string, slot: string, buffer: AudioBuffer, offset: number, run: boolean, voice = false, loop = false) {
  const key = `${owner}|${slot}`;
  // (a voice at another pitch plays longer or shorter: `offset` is the clock's, the sound's own position is offset * rate)
  const rate = voice ? voicePitchOf(owner) : 1;
  // (a looping one goes on from its wave's cue point, the whole wave when it has none, as long as it runs: `offset` is how long it has
  // played, past its end too; it is kept as one sound looping, not started again at each end)
  const cue = loop ? Math.min(waveLoopStart.get(buffer) ?? 0, Math.max(0, buffer.duration - 0.05)) : undefined;
  // (a voice at pitch 0 is not heard: the engine ignores a sound started at pitch 0, as a Hale's class voice is)
  if (!run || muted || rate <= 0 || offset < 0 || (cue === undefined && offset * rate >= buffer.duration - 0.02)) {
    stop(key);
    return;
  }
  const a = audio();
  const p = playing.get(key);
  if (p && p.rate === rate && Math.abs(a.currentTime - p.zero - offset) < DRIFT) return;
  stop(key);
  const source = a.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(soundOutput());
  let at = offset * rate;
  if (cue !== undefined) {
    source.loop = true;
    source.loopStart = cue;
    source.loopEnd = buffer.duration;
    if (at >= buffer.duration) at = cue + ((at - cue) % Math.max(1e-3, buffer.duration - cue));
  }
  source.start(0, at);
  const entry = { source, zero: a.currentTime - offset, rate };
  source.onended = () => { if (playing.get(key) === entry) playing.delete(key); };
  playing.set(key, entry);
}

/**
 * Plays a sound once from `offset` seconds into it and leaves it to play out, as the game's fired sound events are (nothing to keep in step).
 * `loop`: it goes on from its cue point when the wave has one (the engine loops such a wave), until stopped. Null when muted or past its end.
 */
export function fireVoice(buffer: AudioBuffer, offset: number, loop = false, channel?: string, voiceOf?: string): { stop(): void } | null {
  const cue = loop ? waveLoopStart.get(buffer) : undefined;
  // (a sound on an entity's channel stops the one playing on it, as the engine's channels do: CHAN_STATIC and CHAN_AUTO play on top)
  if (channel) { firedOn.get(channel)?.(); firedOn.delete(channel); }
  if (muted || offset < 0 || (cue === undefined && offset >= buffer.duration - 0.02)) return null;
  const a = audio();
  const source = a.createBufferSource();
  source.buffer = buffer;
  // (`voiceOf`: the owner whose voice it is, at his voice's pitch)
  if (voiceOf) { const rate = voicePitchOf(voiceOf); if (rate <= 0) return null; source.playbackRate.value = rate; }
  if (cue !== undefined && cue < buffer.duration) { source.loop = true; source.loopStart = cue; source.loopEnd = buffer.duration; }
  source.connect(soundOutput());
  source.start(0, cue !== undefined && offset >= buffer.duration ? cue + ((offset - cue) % Math.max(1e-3, buffer.duration - cue)) : offset);
  const stopIt = () => { try { source.stop(); } catch { /* ended */ } };
  if (channel) { firedOn.set(channel, stopIt); source.onended = () => { if (firedOn.get(channel) === stopIt) firedOn.delete(channel); }; }
  return { stop: stopIt };
}

/** The fired sound playing on each entity's channel (`<owner>|CHAN_VOICE`): the next one on it stops it. */
const firedOn = new Map<string, () => void>();

/**
 * Whether a channel cuts off what played on it before (CHAN_VOICE, CHAN_WEAPON, CHAN_BODY...): the engine plays one sound at a time on such
 * a channel of an entity; CHAN_STATIC and CHAN_AUTO (and a script that names none) play any number on top of each other.
 */
export const exclusiveChannel = (channel: string | undefined): boolean => !!channel && channel !== "CHAN_STATIC" && channel !== "CHAN_AUTO";

/**
 * Of sounds started at their times on an entity, those cut off by a time (by a later one on the same channel that has started by then,
 * see exclusiveChannel): a sound kept in step with a clock is silent once cut.
 */
export function cutOff(sounds: readonly { start: number; channel?: string }[], time: number): boolean[] {
  return sounds.map((s, i) => exclusiveChannel(s.channel) && sounds.some((o, j) => j !== i && o.channel === s.channel && (o.start > s.start || (o.start === s.start && j > i)) && o.start <= time));
}
