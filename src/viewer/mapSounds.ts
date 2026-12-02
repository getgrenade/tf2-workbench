/**
 * A map's sounds, as the game plays them around the listener (the camera): its ambient_generics (each a sound where it is, fading out
 * by its radius; some heard everywhere) and its soundscapes (the env_soundscape nearest the listener that it can see sets the sounds of
 * the area: its looping waves and, now and then, one of its random ones). Heard while the sound is on.
 */
import * as THREE from "three";
import { mapSounds as fetchMapSounds, type MapSoundsJson } from "../api";
import { audioContext, loadVoice, soundOutput } from "./voicePlayer";

type V3 = [number, number, number];

/** How loud the map's sounds are against the voice lines. */
const MASTER = 0.6;
/** How often the area's soundscape is looked for again (ms), and how long the change fades (s). */
const ZONE_EVERY = 500;
const FADE = 1.5;

/**
 * How loud a sound of a sound level (dB) is at a distance (units), as the engine has it (snd_dma.cpp SND_GetGainFromMult, with
 * snd_refdist 36, snd_refdb 60, snd_gain_max 1, snd_gain_min 0.01): 1/distance from where it is as loud as it is, then compressed near
 * the sound, and fading to nothing past the distance it reaches 0.01 at. A level of 0 is heard everywhere at full.
 */
export function soundGain(soundlevel: number, distance: number): number {
  if (soundlevel <= 0) return 1;
  const distMult = Math.pow(10, 60 / 20) / Math.pow(10, soundlevel / 20) / 36;
  const relative = distance * distMult;
  let gain = relative > 0.1 ? 1 / relative : 10;
  if (gain > 0.5) {
    // (SND_GAIN_COMP_THRESH 0.5; the compression eases off above 90 dB, to 0.8 at 140)
    const level = Math.trunc(20 * Math.log10(Math.pow(10, 60 / 20) / (distMult * 36)));
    const power = level > 90 ? 2.5 + ((Math.min(level, 140) - 90) / 50) * (0.8 - 2.5) : 2.5;
    const y = -1 / (Math.pow(0.5, power) * (0.5 - 1));
    gain = 1 - 1 / (y * Math.pow(gain, power));
  }
  if (gain < 0.01) {
    gain = 0.01 * (2 - relative * 0.01);
    if (gain <= 0) gain = 0.001;
  }
  return gain;
}
/** What a wall between the listener and a sound takes off it (snd_obscured_gain_dB, -2.7 dB). */
const OBSCURED = Math.pow(10, -2.7 / 20);

/** A sound playing at a place of the map: its gain set every frame from how far it is from the listener. */
interface Placed {
  at: THREE.Vector3;
  soundlevel: number;
  volume: number;
  gain: GainNode;
  panner: PannerNode;
  /** Whether a wall stands between it and the listener (looked at now and then), and the part of that heard now. */
  blocked: boolean;
  obscure: number;
  /** Where it is now, for one that moves with an entity (its SourceEntityName): asked every frame. */
  follow?: () => THREE.Vector3 | null;
}

interface Layer {
  gain: GainNode;
  sources: AudioBufferSourceNode[];
  timers: number[];
  alive: boolean;
  placed: Placed[];
}

export class MapSounds {
  private data: MapSoundsJson | null = null;
  private master: GainNode | null = null;
  private started = false;
  private disposed = false;
  private readonly ambientSources: AudioBufferSourceNode[] = [];
  /** The sounds that have a place (the ambient_generics, a soundscape's positional ones). */
  private placed: Placed[] = [];
  private placedAsked = 0;
  /** Map units to the view's (the map's scale). */
  private unit = 1;
  private zone: string | null = null;
  private layer: Layer | null = null;
  private zoneAsked = 0;
  private lastFrame = 0;
  private zonePositions = "";

  /**
   * `toView`: a point of the map (its units, z up) in the view; `blocked`: whether the map's walls stand between two points of the view.
   */
  constructor(
    name: string,
    private readonly toView: (p: V3) => THREE.Vector3,
    private readonly blocked: (from: THREE.Vector3, to: THREE.Vector3) => boolean,
    /** Where a named entity of the map is now in the view (one that moves: on a door or a func_movelinear), null when it is not known. */
    private readonly entityAt: (name: string) => THREE.Vector3 | null = () => null,
  ) {
    this.unit = Math.max(1e-6, toView([1, 0, 0]).distanceTo(toView([0, 0, 0])));
    void fetchMapSounds(name)
      .then((d) => { if (!this.disposed) this.data = d; })
      .catch(() => undefined);
  }

  /** Every frame: the listener where the camera is; the sounds on or off (`on`: the sound is on and the map is shown). */
  update(camera: THREE.Camera, on: boolean) {
    if (this.disposed || !this.data) return;
    if (!on && !this.started) return;
    const ctx = audioContext();
    if (!this.master) {
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(soundOutput());
    }
    this.master.gain.setTargetAtTime(on ? MASTER : 0, ctx.currentTime, 0.2);
    if (!on) return;
    if (!this.started) {
      this.started = true;
      this.startAmbients();
    }
    // the listener: where the camera is, looking where it looks
    camera.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const fwd = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
    const l = ctx.listener;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z;
      l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
    const now = performance.now();
    // the sounds with a place: as loud as the engine has them at the distance (and a little less behind a wall)
    const traceWalls = now - this.placedAsked > ZONE_EVERY;
    if (traceWalls) this.placedAsked = now;
    const dt = Math.min(0.1, this.lastFrame ? (now - this.lastFrame) / 1000 : 0);
    this.lastFrame = now;
    for (const s of this.placed) {
      const here = s.follow?.();
      if (here) {
        s.at.copy(here);
        if (s.panner.positionX) { s.panner.positionX.value = here.x; s.panner.positionY.value = here.y; s.panner.positionZ.value = here.z; }
        else s.panner.setPosition(here.x, here.y, here.z);
      }
      if (traceWalls) s.blocked = this.blocked(p, s.at);
      // (the engine eases the obscured gain in and out over about a second)
      s.obscure += ((s.blocked ? OBSCURED : 1) - s.obscure) * Math.min(1, dt * 2);
      s.gain.gain.value = s.volume * soundGain(s.soundlevel, p.distanceTo(s.at) / this.unit) * s.obscure;
    }
    if (now - this.zoneAsked > ZONE_EVERY) {
      this.zoneAsked = now;
      const zone = this.zoneAt(p);
      if (zone >= 0 && zone !== this.current) {
        this.current = zone;
        const z = this.data!.zones[zone];
        // (a soundscape of the same name at another place: its positional sounds move there)
        const where = JSON.stringify(z.positions ?? []);
        if (z.soundscape !== this.zone || where !== this.zonePositions) {
          this.zonePositions = where;
          this.playSoundscape(z.soundscape, z.positions ?? []);
        }
      }
    }
  }

  /** The env_soundscape whose sounds play (its index in the zones), and whether the listener is still in its reach. */
  private current = -1;
  /**
   * The soundscape of the area at `p`, as CEnvSoundscape::UpdateForPlayer picks it: the one playing stays while the listener is in its
   * radius (a radius of 0 or less reaches everywhere) unless a nearer one that sees the listener (no brush between) reaches him; out of
   * its reach, any that reaches and sees him takes over; none: the one playing goes on.
   */
  private zoneAt(p: THREE.Vector3): number {
    const zones = this.data?.zones ?? [];
    const reaches = (z: (typeof zones)[number], d: number) => z.radius <= 0 || d <= z.radius * this.unit;
    let pick = this.current;
    let inRange = false, distance = 0;
    if (pick >= 0 && zones[pick]) {
      const at = this.toView(zones[pick].origin);
      distance = at.distanceTo(p);
      // (still in range only while it sees the listener too: UpdateForPlayer traces from it for the one playing as well)
      inRange = reaches(zones[pick], distance) && !this.blocked(at, p);
    }
    zones.forEach((z, i) => {
      if (i === pick) return;
      const at = this.toView(z.origin);
      const d = at.distanceTo(p);
      if ((inRange && d > distance) || !reaches(z, d)) return;
      if (this.blocked(at, p)) return;
      pick = i; inRange = true; distance = d;
    });
    return pick;
  }

  /** The ambient_generics: each looping where it is (or everywhere), fading out by its radius. */
  private startAmbients() {
    const ctx = audioContext();
    for (const a of this.data?.ambients ?? []) {
      // (one that starts silent waits for the game to turn it on; one that does not loop plays when something triggers it)
      if (a.silent || !a.looped) continue;
      void loadVoice(a.waves[0]).then((buffer) => {
        if (!buffer || this.disposed || !this.master) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.playbackRate.value = a.pitch;
        const gain = ctx.createGain();
        gain.gain.value = a.volume;
        src.connect(gain);
        if (a.everywhere || !(a.soundlevel > 0)) gain.connect(this.master);
        else {
          // (from its source entity when it has one: CAmbientGeneric::SendSound plays it at that entity, wherever it has gone)
          const source = a.source;
          const placed = this.place(gain, (source && this.entityAt(source)) || this.toView(a.origin), a.soundlevel ?? 0, a.volume, this.master);
          if (source) placed.follow = () => this.entityAt(source);
        }
        // (each starts at a place of its own: the same wave in two places does not play in step)
        src.start(0, Math.random() * buffer.duration);
        this.ambientSources.push(src);
      });
    }
  }

  /** A sound at a place of the view: turned toward it, its loudness set every frame by its sound level (see update). */
  private place(gain: GainNode, at: THREE.Vector3, soundlevel: number, volume: number, out: AudioNode): Placed {
    const ctx = audioContext();
    const panner = ctx.createPanner();
    panner.panningModel = "equalpower";
    // (the direction only: the distance is the engine's, in the gain)
    panner.distanceModel = "linear";
    panner.rolloffFactor = 0;
    if (panner.positionX) { panner.positionX.value = at.x; panner.positionY.value = at.y; panner.positionZ.value = at.z; }
    else panner.setPosition(at.x, at.y, at.z);
    gain.connect(panner);
    panner.connect(out);
    const placed: Placed = { at, soundlevel, volume, gain, panner, blocked: false, obscure: 1 };
    gain.gain.value = 0;
    this.placed.push(placed);
    return placed;
  }
  private unplace(p: Placed) {
    this.placed = this.placed.filter((x) => x !== p);
    p.panner.disconnect();
  }

  /** Changes the area's sounds to a soundscape's, fading the old ones out; `positions`: where its env_soundscape's positional sounds play. */
  private playSoundscape(name: string, positions: ([number, number, number] | null)[] = []) {
    const ctx = audioContext();
    this.zone = name;
    if (this.layer) this.endLayer(this.layer);
    const scape = this.data?.soundscapes[name];
    if (!scape || !this.master) { this.layer = null; return; }
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, ctx.currentTime, FADE / 3);
    gain.connect(this.master);
    const layer: Layer = { gain, sources: [], timers: [], alive: true, placed: [] };
    this.layer = layer;
    // (a sound at one of the soundscape's positions: there, by its sound level; one at none, or at a position not given: around the listener)
    const where = (i: number | undefined) => (i !== undefined && i >= 0 && positions[i] ? this.toView(positions[i]!) : null);
    for (const l of scape.looping) {
      void loadVoice(l.wave).then((buffer) => {
        if (!buffer || !layer.alive) return;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.playbackRate.value = l.pitch;
        const g = ctx.createGain();
        g.gain.value = l.volume;
        src.connect(g);
        const at = where(l.position);
        if (at && (l.soundlevel ?? 75) > 0) layer.placed.push(this.place(g, at, l.soundlevel ?? 75, l.volume, gain));
        else g.connect(gain);
        src.start(0, Math.random() * buffer.duration);
        layer.sources.push(src);
      });
    }
    const between = (r: [number, number]) => r[0] + Math.random() * (r[1] - r[0]);
    for (const r of scape.random) {
      const next = () => {
        if (!layer.alive) return;
        layer.timers.push(window.setTimeout(() => {
          if (!layer.alive) return;
          const wave = r.waves[Math.floor(Math.random() * r.waves.length)];
          void loadVoice(wave).then((buffer) => {
            if (!buffer || !layer.alive) return;
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.playbackRate.value = between(r.pitch);
            const g = ctx.createGain();
            const volume = between(r.volume);
            g.gain.value = volume;
            src.connect(g);
            const at = where(r.position);
            let placed: Placed | null = null;
            if (at && (r.soundlevel ?? 75) > 0) layer.placed.push(placed = this.place(g, at, r.soundlevel ?? 75, volume, gain));
            else {
              // (somewhere around the listener, as the game places them)
              const pan = ctx.createStereoPanner();
              pan.pan.value = Math.random() * 1.6 - 0.8;
              g.connect(pan).connect(gain);
            }
            src.start();
            layer.sources.push(src);
            src.onended = () => {
              layer.sources = layer.sources.filter((s) => s !== src);
              if (placed) { this.unplace(placed); layer.placed = layer.placed.filter((x) => x !== placed); }
            };
          });
          next();
        }, between(r.time) * 1000));
      };
      next();
    }
  }

  private endLayer(layer: Layer) {
    const ctx = audioContext();
    layer.alive = false;
    for (const t of layer.timers) clearTimeout(t);
    layer.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 3);
    const stop = () => {
      for (const s of layer.sources) { try { s.stop(); } catch { /* already ended */ } }
      for (const p of layer.placed) this.unplace(p);
      layer.gain.disconnect();
    };
    window.setTimeout(stop, FADE * 1000 + 200);
  }

  dispose() {
    this.disposed = true;
    if (this.layer) this.endLayer(this.layer);
    for (const s of this.ambientSources) { try { s.stop(); } catch { /* already ended */ } }
    this.master?.disconnect();
  }
}
