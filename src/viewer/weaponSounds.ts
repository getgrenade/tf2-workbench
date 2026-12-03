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
  private loading: Promise<void> | null = null;
  load(): Promise<void> {
    return (this.loading ??= this.read());
  }
  private async read() {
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
    this.oneShots.add(source);
    source.onended = () => { this.oneShots.delete(source); };
    source.start();
  }

  /**
   * The flamethrower's flame starts (CTFFlameThrower::StartFlame): the pilot light stops; its start sound (SINGLE) plays and fades out
   * over 3.5 s while the flame's loop (SPECIAL1, BURST when crit) fades in.
   */
  startFlame(crit = false) {
    if (this.loops.has("flame:start") || this.loops.has("flame:loop")) return;
    void this.loop("special2", false);
    void this.loop("single_shot", true, { key: "flame:start", repeat: false, from: 1, to: 0, seconds: 3.5 });
    void this.loop(crit && this.has("burst") ? "burst" : "special1", true, { key: "flame:loop", from: 0, to: 1, seconds: 3.5 });
  }
  /**
   * The flame stops (CTFFlameThrower::StopFlame, then StartPilotLight): its wind-down (SPECIAL3) when it was burning, its start and loop
   * sounds ended (not left to play out), and the pilot light's loop (SPECIAL2) again.
   */
  stopFlame() {
    const burning = this.loops.has("flame:start") || this.loops.has("flame:loop");
    if (burning) void this.play("special3");
    void this.loop("", false, { key: "flame:start" });
    void this.loop("", false, { key: "flame:loop" });
    void this.loop("special2", true);
  }

  /**
   * Keeps a looping sound of the weapon going (`on`) or stops it. Options: the key it is kept under (its kind), whether it repeats, and
   * a fade of its volume (`from` to `to` over `seconds`, the game's sound envelope).
   */
  async loop(kind: string, on: boolean, opts: { key?: string; repeat?: boolean; from?: number; to?: number; seconds?: number } = {}) {
    const key = opts.key ?? kind;
    const playing = this.loops.get(key);
    if (!on || voiceMuted() || this.disposed) {
      if (playing) {
        this.loops.delete(key);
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
    const volume = e.volume ?? 1;
    gain.gain.value = volume * (opts.from ?? 1);
    source.playbackRate.value = rate(e);
    source.loop = opts.repeat ?? true;
    source.connect(gain).connect(this.out);
    this.loops.set(key, { source, gain });
    const buffer = await loadVoice(e.waves[Math.floor(Math.random() * e.waves.length)]);
    if (this.loops.get(key)?.source !== source) return;
    if (!buffer) { this.loops.delete(key); return; }
    source.buffer = buffer;
    if (!source.loop) source.onended = () => { if (this.loops.get(key)?.source === source) this.loops.delete(key); };
    if (opts.seconds && opts.to !== undefined) {
      gain.gain.setValueAtTime(volume * (opts.from ?? 1), a.currentTime);
      gain.gain.linearRampToValueAtTime(volume * opts.to, a.currentTime + opts.seconds);
    }
    source.start();
  }

  /** Stops its loops (the weapon put away, Play ended). */
  stopLoops() {
    for (const key of [...this.loops.keys()]) void this.loop("", false, { key });
  }

  /** The one-shot sounds still playing (a rocket's flight or burst, a reload's last clatter). */
  private readonly oneShots = new Set<AudioBufferSourceNode>();

  /**
   * The weapon put away: its loops stop (the engine stops a weapon's looping sounds with it), but what it already set off plays on: a
   * rocket in the air still bursts where it lands, as the sound is the projectile's or the world's, not the weapon's.
   */
  dispose() {
    this.stopLoops();
    this.disposed = true;
    if (!this.oneShots.size) { this.out.disconnect(); return; }
    for (const s of this.oneShots) s.addEventListener("ended", () => { if (!this.oneShots.size) this.out.disconnect(); });
  }
}

/** A playback rate within the entry's pitch range (the game picks one each time it plays). */
function rate(e: SoundEntry): number {
  const [lo, hi] = e.pitch ?? [1, 1];
  return lo + Math.random() * (hi - lo);
}
