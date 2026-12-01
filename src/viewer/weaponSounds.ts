/**
 * A weapon's sounds in Play mode, as its script and item name them (see the weapon profile's `sounds`): a shot, a crit, a reload, a
 * melee swing and what it hits, its projectiles' burst; and the loops of the weapons that fire on and on (the minigun's spin and fire, the
 * flamethrower's flame and pilot light). Each sound script entry's waves are taken in turn at random, as the game picks them. Muted with
 * the voices.
 */
import { soundEntries, type SoundEntry } from "../api";
import { audioContext, loadVoice, soundOutput, voiceMuted } from "./voicePlayer";

/** How loud the weapon's sounds are against the voices (the game's weapon channel is near full volume). */
const GAIN = 0.7;

export class WeaponSounds {
  private entries: Record<string, SoundEntry> = {};
  private readonly loops = new Map<string, { source: AudioBufferSourceNode; gain: GainNode }>();
  private disposed = false;
  private readonly out: GainNode;

  /** `sounds`: the weapon profile's sound names by kind (single_shot, burst, reload, melee_miss, special1...). */
  constructor(private readonly sounds: Record<string, string>) {
    this.out = audioContext().createGain();
    this.out.gain.value = GAIN;
    this.out.connect(soundOutput());
  }

  /** Reads its sound script entries and their waves (before the first shot, so it is not late). */
  async load() {
    const names = [...new Set(Object.values(this.sounds))];
    if (!names.length) return;
    this.entries = await soundEntries(names).catch(() => ({}));
    await Promise.all(Object.values(this.entries).flatMap((e) => e.waves.map((w) => loadVoice(w))));
  }

  has(kind: string): boolean {
    return !!this.entry(kind);
  }

  private entry(kind: string): SoundEntry | undefined {
    const name = this.sounds[kind];
    return name ? this.entries[name.toLowerCase()] : undefined;
  }

  /** The one-shot sound on the weapon's channel (CHAN_WEAPON): the next one there stops it, as the engine's channels do. */
  private weaponChannel: AudioBufferSourceNode | null = null;

  /** Plays a sound of the weapon once (`volume`: 0..1, a far explosion's), at its script's volume and pitch. */
  async play(kind: string, volume = 1) {
    const e = this.entry(kind);
    if (!e?.waves.length || voiceMuted() || this.disposed) return;
    const buffer = await loadVoice(e.waves[Math.floor(Math.random() * e.waves.length)]);
    if (!buffer || this.disposed) return;
    const a = audioContext();
    const source = a.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate(e);
    const gain = a.createGain();
    gain.gain.value = volume * (e.volume ?? 1);
    source.connect(gain).connect(this.out);
    if (e.channel === "CHAN_WEAPON") {
      try { this.weaponChannel?.stop(); } catch { /* ended */ }
      this.weaponChannel = source;
    }
    source.start();
  }

  /** Keeps a looping sound of the weapon going (`on`) or stops it. */
  async loop(kind: string, on: boolean) {
    const playing = this.loops.get(kind);
    if (!on || voiceMuted() || this.disposed) {
      if (playing) {
        this.loops.delete(kind);
        try { playing.source.stop(); } catch { /* already */ }
      }
      return;
    }
    if (playing) return;
    const e = this.entry(kind);
    if (!e?.waves.length) return;
    const a = audioContext();
    const source = a.createBufferSource();
    const gain = a.createGain();
    gain.gain.value = e.volume ?? 1;
    source.playbackRate.value = rate(e);
    source.loop = true;
    source.connect(gain).connect(this.out);
    this.loops.set(kind, { source, gain });
    const buffer = await loadVoice(e.waves[0]);
    if (this.loops.get(kind)?.source !== source) return;
    if (!buffer) { this.loops.delete(kind); return; }
    source.buffer = buffer;
    source.start();
  }

  /** Stops its loops (the weapon put away, Play ended). */
  stopLoops() {
    for (const kind of [...this.loops.keys()]) void this.loop(kind, false);
  }

  dispose() {
    this.stopLoops();
    this.disposed = true;
    this.out.disconnect();
  }
}

/** A playback rate within the entry's pitch range (the game picks one each time it plays). */
function rate(e: SoundEntry): number {
  const [lo, hi] = e.pitch ?? [1, 1];
  return lo + Math.random() * (hi - lo);
}
