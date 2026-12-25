/**
 * The sounds and particle effects of what a character plays, on the character's clock. The game makes them in three ways, all read here:
 * - the animation events of the sequence (`C_BaseAnimating::FireEvent`): `AE_CL_PLAYSOUND` plays a sound script entry, `AE_CL_CREATE_PARTICLE_EFFECT`
 *   starts a system at the origin or an attachment (`<system> <attach type> [attachment]`), which runs until the taunt is over;
 * - the taunt item's attributes: `taunt success sound` (and its `loop`, played over and over), each with its offset, and the `taunt attack`
 *   the game's code makes (the Shred Alert's riff and lightning, `CTFPlayer::DoTauntAttack`);
 * - a worn cosmetic's `cosmetic taunt sound`, played while its wearer taunts (the Boombox, the Infernal Orchestrina).
 */
import type { AnimEvent, SoundEntry } from "../api";
import type { Playback } from "./animator";
import type { ItemInfo } from "./payload";
import { CueClock } from "./cueClock";
import { cutOff, exclusiveChannel, fireVoice, stopAll, syncVoice } from "./voicePlayer";

/** A sound of the plan: a sound script entry (its waves) from `start` seconds into the sequence. */
export interface TauntSound {
  start: number;
  name: string;
  waves: string[];
  /** Its entry's channel: a later sound on the same one cuts it off (see exclusiveChannel). */
  channel?: string;
  /** Played over and over until the taunt is over (a taunt's success sound loop). */
  looping: boolean;
}

/** A particle system of the plan, started `start` seconds into the sequence and kept running until it is over. */
export interface TauntParticle {
  start: number;
  system: string;
  /** The attachment of the class model it is at; null: the character's origin. */
  attachment: string | null;
  /** It follows what it is at (`follow_*`), or stays where it started (`start_at_*`). */
  follow: boolean;
  /** `attachment` names a bone of the class model rather than an attachment (a taunt maker's own particle: on prop_bone_3, say). */
  bone?: boolean;
  /** How fast it runs (1 as made). */
  timeScale?: number;
}

/** A stretch of the sequence, in seconds. */
export interface TauntSpan { start: number; end: number }

export interface TauntFxPlan {
  sounds: TauntSound[];
  particles: TauntParticle[];
  /** The equipped taunt's: when its prop (in the weapon's place) is put away (AE_WPN_HIDE ... AE_WPN_UNHIDE, or to the end). */
  propHidden: TauntSpan[];
  /** The equipped taunt's: when the character is invisible (AE_TAUNT_ADD_ATTRIBUTE `taunt_attr_player_invis_percent <amount> <seconds>`). */
  invisible: TauntSpan[];
  /** A class taunt played with its weapon: when the weapon is put away (AE_WPN_HIDE ... AE_WPN_UNHIDE: the guitar smashed at the end). */
  weaponHidden: TauntSpan[];
}

/** The equipped taunt's hiding events (see TauntFxPlan), as `CTFPlayer::FireEvent` and the taunt attribute handle them. */
export function tauntHiding(events: readonly AnimEvent[]): { propHidden: TauntSpan[]; invisible: TauntSpan[] } {
  const propHidden: TauntSpan[] = [], invisible: TauntSpan[] = [];
  let from: number | null = null;
  for (const e of [...events].sort((a, b) => a.time - b.time)) {
    if (e.name === "AE_WPN_HIDE") from ??= e.time;
    else if (e.name === "AE_WPN_UNHIDE" && from !== null) { propHidden.push({ start: from, end: e.time }); from = null; }
    else if (e.name === "AE_TAUNT_ADD_ATTRIBUTE") {
      const m = /taunt_attr_player_invis_percent\s+([\d.]+)\s+([\d.]+)/i.exec(e.options);
      if (m && Number(m[1]) > 0) invisible.push({ start: e.time, end: e.time + Number(m[2]) });
    }
  }
  if (from !== null) propHidden.push({ start: from, end: Infinity });
  return { propHidden, invisible };
}

const within = (spans: readonly TauntSpan[], t: number) => spans.some((s) => t >= s.start && t < s.end);

/** What the game's code does for a taunt attack, where it is no more than a sound and a particle system (`CTFPlayer::DoTauntAttack`). */
const TAUNT_ATTACKS: Record<string, { sound?: string; particle?: Omit<TauntParticle, "start"> }> = {
  // the riff and its lightning, at the player's feet where the taunt started
  TAUNTATK_ALLCLASS_GUITAR_RIFF: { sound: "Taunt.GuitarRiff", particle: { system: "bl_killtaunt", attachment: null, follow: false } },
  // Meet the Medic: the choir and the light from above, on him (the PlayerGodRayEffect message: god_rays, PATTACH_ABSORIGIN_FOLLOW); the
  // doves three seconds later are the program's own (TAUNTATK_MEDIC_RELEASE_DOVES, see tab.ts)
  TAUNTATK_MEDIC_HEROIC_TAUNT: { sound: "Taunt.MedicHeroic", particle: { system: "god_rays", attachment: null, follow: true } },
};

/**
 * What the game's code adds to a class taunt played with its weapon, by class and sequence (CTFPlayer::Taunt sets the attack up by the
 * scene played, CTFPlayer::DoTauntAttack makes it): sounds and particle systems, seconds into the taunt.
 */
const CLASS_TAUNT_ATTACKS: Record<string, { sounds: { name: string; start: number }[]; particles: TauntParticle[] }> = {
  // the Rainblower's Armageddon (taunt_bubbles.vcd): its rainbow at the Pyro's feet when the taunt starts (`pyrotaunt_rainbow_norainbow`
  // on an info_target left where he stood; the rainbow itself in Pyrovision), and 3 s in TE_TFExplosion as the grenade launcher's at a
  // player (ExplosionPlayerEffect ExplosionCore_MidAir, its ExplosionSound)
  "pyro/taunt_bubbles": {
    sounds: [{ name: "Weapon_Grenade_Pipebomb.Explode", start: 3 }],
    particles: [
      { start: 0, system: "pyrotaunt_rainbow_norainbow", attachment: null, follow: false },
      { start: 3, system: "ExplosionCore_MidAir", attachment: null, follow: false },
    ],
  },
};
const classTauntAttack = (gameClass: string, sequence: string) => CLASS_TAUNT_ATTACKS[`${gameClass}/${sequence.toLowerCase()}`];

/** The sound script entries the game's code plays for a class taunt played with its weapon (to be looked up before planning). */
export function classTauntSoundNames(gameClass: string, sequence: string): string[] {
  return classTauntAttack(gameClass, sequence)?.sounds.map((s) => s.name) ?? [];
}

/** The sound script entries a taunt item and the worn items name (to be looked up before planning). */
export function tauntSoundNames(taunt: ItemInfo | null, worn: readonly ItemInfo[]): string[] {
  const names = new Set<string>();
  const attack = taunt?.tauntAttack ? TAUNT_ATTACKS[taunt.tauntAttack] : undefined;
  if (attack?.sound) names.add(attack.sound);
  for (const s of taunt?.tauntSounds ?? []) names.add(s.name);
  for (const item of worn) for (const s of item.tauntSounds ?? []) names.add(s.name);
  return [...names];
}

/** `GetAttachTypeFromString`, the attach types an event can name: at the origin or an attachment, following it or left where it started. */
function attachType(type: string): { origin: boolean; follow: boolean } | null {
  switch (type.toLowerCase()) {
    case "start_at_origin": return { origin: true, follow: false };
    case "follow_origin": return { origin: true, follow: true };
    case "start_at_attachment": return { origin: false, follow: false };
    case "follow_attachment": return { origin: false, follow: true };
    case "follow_rootbone": return { origin: true, follow: true };
    default: return null;
  }
}

/** A particle event's options (`taunt_yeti_fistslam start_at_attachment effect_hand_R`); null when the game would refuse them too. */
export function parseParticleEvent(options: string, start: number): TauntParticle | null {
  const [system, type, attachment] = options.trim().split(/\s+/);
  if (!system || !type) return null;
  const how = attachType(type);
  if (!how) return null;
  if (how.origin) return { start, system, attachment: null, follow: how.follow };
  if (!attachment || /^\d+$/.test(attachment)) return null; // (a numbered attachment: the class models name theirs)
  return { start, system, attachment, follow: how.follow };
}

/**
 * What a character playing a sequence hears and shows: the sequence's own events, then, when it is a taunt, the taunt item's sounds and
 * attack and the worn items' taunt sounds. `entries` are the sound script entries by lower case name.
 */
export function planTauntFx(events: readonly AnimEvent[], entries: Readonly<Record<string, SoundEntry>>, taunt: ItemInfo | null, worn: readonly ItemInfo[], taunting: boolean, weaponTaunt = false, classTaunt?: { gameClass: string; sequence: string }): TauntFxPlan {
  const plan: TauntFxPlan = { sounds: [], particles: [], ...(taunting && taunt ? tauntHiding(events) : { propHidden: [], invisible: [] }), weaponHidden: weaponTaunt ? tauntHiding(events).propHidden : [] };
  const sound = (name: string, start: number, looping = false) => {
    const entry = entries[name.toLowerCase()];
    const waves = entry?.waves ?? [];
    if (waves.length) plan.sounds.push({ start, name, waves, looping, ...(entry?.channel ? { channel: entry.channel } : {}) });
  };
  for (const e of events) {
    if (e.name === "AE_CL_PLAYSOUND" && e.options) sound(e.options, e.time);
    else if (e.name === "AE_CL_CREATE_PARTICLE_EFFECT") {
      const particle = parseParticleEvent(e.options, e.time);
      if (particle) plan.particles.push(particle);
    }
  }
  if (!taunting) return plan;
  // (a class taunt played with its weapon: what the game's code adds to it, the Rainblower's rainbow and blast)
  const classAttack = weaponTaunt && classTaunt ? classTauntAttack(classTaunt.gameClass, classTaunt.sequence) : undefined;
  if (classAttack) {
    for (const s of classAttack.sounds) sound(s.name, s.start);
    plan.particles.push(...classAttack.particles);
  }
  if (taunt) {
    const attack = taunt.tauntAttack ? TAUNT_ATTACKS[taunt.tauntAttack] : undefined;
    const at = taunt.tauntAttackTime ?? 0;
    if (attack?.sound) sound(attack.sound, at);
    if (attack?.particle) plan.particles.push({ start: at, ...attack.particle });
    for (const s of taunt.tauntSounds ?? []) sound(s.name, s.offset, s.looping);
  }
  for (const item of worn) for (const s of item.tauntSounds ?? []) sound(s.name, s.offset, s.looping);
  return plan;
}

/** A particle system of the plan that runs now; `key` changes each time the sequence starts over, so the system starts again with it. */
export interface RunningParticle extends TauntParticle {
  id: string;
  key: string;
}

/** Where the character's clock is in its sequence: seconds into it, and how many times it started over. */
export function sequenceClock(pb: Playback): { time: number; pass: number } {
  const clip = pb.clip;
  if (!clip || clip.frames <= 1 || clip.fps <= 0) return { time: 0, pass: 0 };
  const span = clip.frames - 1;
  const frames = pb.time * clip.fps;
  const loops = (clip.looping || pb.loopAll) && !pb.activeSceneLoop(); // (a scene's loop does not start it over: what it started goes on)
  return { time: pb.frame() / clip.fps, pass: loops ? Math.floor(frames / span) : 0 };
}

/** The particle systems of the plan that run at a moment of the sequence: those started by then, until it is over. */
export function runningParticles(plan: TauntFxPlan, time: number, pass: number): RunningParticle[] {
  return plan.particles
    .map((p, i) => ({ ...p, id: `${i}:${p.system}`, key: `${pass}` }))
    .filter((p) => time >= p.start);
}

/**
 * Runs a plan on a character's clock every frame: keeps its sounds playing in step (heard while `audible`) and tells `particles` which systems
 * run whenever that changes.
 */
export class TauntFxDriver {
  private lastParticles = "";
  private lastHidden = "";
  constructor(
    readonly owner: string,
    readonly plan: TauntFxPlan,
    private readonly buffers: (AudioBuffer | null)[],
    private readonly audible: (pb: Playback) => boolean,
    private readonly particles: (running: RunningParticle[]) => void,
    private readonly hiding: (body: boolean, prop: boolean, weapon: boolean) => void = () => {},
    /** Its sounds are fired as the game fires a sequence's sound events (Play mode's taunts: see CueClock), not kept in step with the clock. */
    private readonly fire = false,
    /** Where in its sequence the clip starts (seconds: a part cut out of a longer animation, see tauntSegments.ts). */
    private readonly offset = 0,
  ) {}
  private readonly cues = new CueClock();
  private readonly loops: { stop(): void }[] = [];
  /** The plan's looping sounds already started (fired once, see run). */
  private readonly looped = new Set<number>();

  /** Whether the plan hides anything (else it needs no driver for that). */
  get hides(): boolean { return this.plan.invisible.length > 0 || this.plan.propHidden.length > 0 || this.plan.weaponHidden.length > 0; }

  run(pb: Playback) {
    const clock = sequenceClock(pb);
    const time = clock.time + this.offset, pass = clock.pass;
    const audible = this.audible(pb);
    if (this.fire) {
      for (const { i, offset } of this.cues.step(time, this.plan.sounds.map((s) => s.start))) {
        const buffer = this.buffers[i], s = this.plan.sounds[i];
        // (a loop is started once and goes on: not again each time the taunt's own animation starts over, PlayTauntSoundLoop)
        if (s.looping && this.looped.has(i)) continue;
        const fired = buffer && audible ? fireVoice(buffer, offset, s.looping, exclusiveChannel(s.channel) ? `${this.owner}|${s.channel}` : undefined, s.channel === "CHAN_VOICE" ? this.owner : undefined) : null;
        if (fired && s.looping) { this.loops.push(fired); this.looped.add(i); }
      }
    } else {
      const cut = cutOff(this.plan.sounds, time);
      // (how long it has been playing: through the animation's loops and its scene's)
      const total = Math.max(0, pb.time) + this.offset;
      this.plan.sounds.forEach((s, i) => {
        const buffer = this.buffers[i];
        if (!buffer) return;
        // (a loop runs on through the animation's own loops: the time since it started, not since the animation last started over)
        const offset = (s.looping ? total : time) - s.start;
        syncVoice(this.owner, String(i), buffer, offset, audible && (s.looping || !cut[i]), s.channel === "CHAN_VOICE", s.looping);
      });
    }
    if (this.hides) {
      const body = within(this.plan.invisible, time), prop = within(this.plan.propHidden, time), weapon = within(this.plan.weaponHidden, time);
      const hidden = `${body}|${prop}|${weapon}`;
      if (hidden !== this.lastHidden) { this.lastHidden = hidden; this.hiding(body, prop, weapon); }
    }
    const running = runningParticles(this.plan, time, pass);
    const signature = running.map((p) => `${p.id}@${p.key}`).join("|");
    if (signature === this.lastParticles) return;
    this.lastParticles = signature;
    this.particles(running);
  }

  dispose() {
    stopAll(this.owner);
    for (const l of this.loops.splice(0)) l.stop();
    this.looped.clear();
    if (this.lastParticles) this.particles([]);
    this.lastParticles = "";
    if (this.lastHidden) this.hiding(false, false, false);
    this.lastHidden = "";
  }
}
