/**
 * A taunt made as one animation with its parts one after another (an intro, a loop, flairs, an outro), told apart by frame ranges the
 * taunt's maker gives (the compiler's Taunt side): played in Play mode as the game plays a taunt made of those scenes. The intro runs into
 * the loop, which goes on until the taunt is stopped; then the outro plays. The attack plays Flair 1 and the alt-fire Flair 2 (as the
 * importer's IN_ATTACK / IN_ATTACK2 remaps do), each going back to the loop after it.
 */
import type { ClipData } from "./payload";
import type { TauntBlend, TauntPart, TauntPlan } from "./play";

export type SegmentName = "intro" | "loop" | "flair1" | "flair2" | "outro";
/** Frame ranges, first and last frame (both played), of the animation's frames as it was made (its fps). */
export type TauntSegments = Partial<Record<SegmentName, [number, number]>>;

export const SEGMENT_NAMES: readonly SegmentName[] = ["intro", "loop", "flair1", "flair2", "outro"];
export const SEGMENT_LABELS: Record<SegmentName, string> = { intro: "Intro", loop: "Loop", flair1: "Flair 1", flair2: "Flair 2", outro: "Outro" };

/** Whether any range is set. */
export const hasSegments = (s: TauntSegments | null | undefined): s is TauntSegments => !!s && SEGMENT_NAMES.some((n) => !!s[n]);

/** Frames `from`..`to` (both, clamped to the clip) of a clip, as a clip of their own. */
export function sliceClip(clip: ClipData, from: number, to: number): ClipData {
  const last = clip.frames - 1;
  const a = Math.max(0, Math.min(last, Math.round(from))), b = Math.max(a, Math.min(last, Math.round(to)));
  const n = clip.numBones;
  return {
    fps: clip.fps, looping: false, frames: b - a + 1, numBones: n,
    pos: clip.pos.slice(a * n * 3, (b + 1) * n * 3),
    quat: clip.quat.slice(a * n * 4, (b + 1) * n * 4),
    ...(clip.scale ? { scale: clip.scale.slice(a * n * 3, (b + 1) * n * 3) } : {}),
  };
}

/** A part made of frames `from`..`to` of a whole one: its clip, its move events and blend (once baked) moved with it, `offset` its start. */
function slicePart(whole: TauntPart, from: number, to: number, loop: { to: number; at: number } | null): TauntPart {
  const fps = whole.clip.fps || 30;
  const clip = sliceClip(whole.clip, from, to);
  const start = from / fps, length = (clip.frames - 1) / fps;
  const part: TauntPart = {
    clip, sequence: whole.sequence, loop, scene: whole.scene, offset: (whole.offset ?? 0) + start,
    duration: loop ? loop.to : length,
    moveEvents: (whole.moveEvents ?? []).filter((e) => e.time >= start && e.time <= start + length).map((e) => ({ time: e.time - start, enable: e.enable })),
  };
  // (the whole part's blend comes in when it is baked: sliced then, once)
  let from_: TauntBlend | null | undefined, sliced: TauntBlend | null = null;
  Object.defineProperty(part, "blend", {
    get: () => {
      if (whole.blend !== from_) {
        from_ = whole.blend;
        const s = (c: ClipData) => sliceClip(c, from, to);
        sliced = from_ ? { x: from_.x && [s(from_.x[0]), s(from_.x[1])], y: from_.y && [s(from_.y[0]), s(from_.y[1])], xy: from_.xy && (from_.xy.map(s) as [ClipData, ClipData, ClipData, ClipData]) } : null;
      }
      return sliced;
    },
    configurable: true,
  });
  return part;
}

/**
 * The taunt's plan from its maker's frame ranges over its whole animation (`whole`, the part its scene plays): the intro and the loop as
 * its main part (from the intro's first frame, or the loop's, to the loop's last, going back to the loop's first), the outro, and the
 * flairs on the attack and the alt-fire. A part left out is not played; with no loop the main part plays once. Null: no range is set.
 */
export function segmentPlan(base: TauntPlan, whole: TauntPart, s: TauntSegments | null | undefined): TauntPlan | null {
  if (!hasSegments(s)) return null;
  const fps = whole.clip.fps || 30;
  const first = s.intro?.[0] ?? s.loop?.[0];
  const last = s.loop?.[1] ?? s.intro?.[1];
  const main = first !== undefined && last !== undefined
    ? slicePart(whole, first, last, s.loop ? { to: (s.loop[0] - first) / fps, at: (s.loop[1] - first) / fps } : null)
    : base.main;
  const part = (r?: [number, number]) => (r ? slicePart(whole, r[0], r[1], null) : null);
  const remaps = [
    ...(s.flair1 ? [{ button: "IN_ATTACK", pressed: part(s.flair1), released: null }] : []),
    ...(s.flair2 ? [{ button: "IN_ATTACK2", pressed: part(s.flair2), released: null }] : []),
  ];
  return {
    ...base,
    main,
    outro: s.outro ? part(s.outro) : base.outro,
    remaps: remaps.length ? remaps : base.remaps,
    // (a loop goes on until stopped, as a press-and-hold taunt does)
    long: base.long || !!s.loop,
  };
}

const KEY = "tf2workbench.tauntSegments";
/** The ranges set for a taunt on a class (by the taunt's import name), kept in this browser's storage. */
export function loadSegments(name: string, cls: string): TauntSegments | null {
  try { return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, TauntSegments>)[`${name}|${cls}`] ?? null; } catch { return null; }
}
export function saveSegments(name: string, cls: string, s: TauntSegments | null) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, TauntSegments>;
    if (hasSegments(s)) all[`${name}|${cls}`] = s; else delete all[`${name}|${cls}`];
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* not kept */ }
}

/**
 * How a taunt behaves, set by its maker in the compiler's Taunt side over what its item schema says (the game's taunt attributes): press
 * and hold (TAUNT_LONG: it loops until stopped, `minTime` at the least), and moving while taunting (`taunt move speed`, `taunt turn speed`,
 * their acceleration times, `taunt force move forward`). A field left out keeps the schema's.
 */
export interface TauntBehavior {
  long?: boolean;
  minTime?: number;
  /** Null: it does not move (whatever the schema says). */
  move?: { speed: number; turn: number; moveAccel: number; turnAccel: number; forward: boolean } | null;
  /**
   * What is in the hands (CTFWeaponBase::GetWorldModelIndex): its own prop, the game's way when it has one ("prop"); or a weapon taunt, no
   * prop, the weapon out instead, moved by the taunt's weapon bone: the one held before taunting ("held", what the game shows for a taunt
   * with no prop), or the weapon of a slot, taken out for it as `taunt force weapon slot` does ("primary", "secondary", "melee").
   */
  weapon?: TauntWeapon;
  /** Particle systems of its own, started at frames of its animation (the Taunt importer's Particles). */
  particles?: TauntOwnParticle[];
  /** The classes its prop is not put in the hands of (a prop made for one class only): as a taunt with no prop, there. */
  noProp?: string[];
  /**
   * A partner taunt (`is_partner_taunt`): played next to another character, that one joins in, put where the game puts a partner (in
   * front of the one taunting, `taunt_separation_forward_distance` ahead and `taunt_separation_right_distance` to the right, facing him)
   * and playing the same taunt, or for its class the sequence given in `receiver` (the partner's part).
   */
  partner?: TauntPartner;
}

export interface TauntPartner { forward: number; right: number; receiver?: Record<string, string> }
/** How far a character may be to join a partner taunt (the game's tf_highfive_max_range). */
export const PARTNER_RANGE = 150;

/**
 * A particle system a taunt's maker says goes with it: started `frame` frames into its animation, running `timeScale` times as fast, at
 * an attachment or bone of the class model (`at`; none: the character's origin), following it or left where it started.
 */
export interface TauntOwnParticle { system: string; frame: number; timeScale: number; at: string; follow: boolean }

export type TauntWeapon = "prop" | "held" | "primary" | "secondary" | "melee";

/** Everything set for a taunt here (its behavior, and its parts on each class), as it is now: what Revert changes goes back to. */
export interface TauntEdits { behavior: TauntBehavior | null; segments: Record<string, TauntSegments> }
export function editsOf(name: string): TauntEdits {
  const segments: Record<string, TauntSegments> = {};
  try {
    for (const [key, s] of Object.entries(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, TauntSegments>)) {
      const at = key.lastIndexOf("|");
      if (key.slice(0, at) === name) segments[key.slice(at + 1)] = s;
    }
  } catch { /* none */ }
  return { behavior: loadBehavior(name), segments };
}
/** Puts back what editsOf gave: the behavior, and the parts on each class (those set since are let go). */
export function restoreEdits(name: string, edits: TauntEdits) {
  saveBehavior(name, edits.behavior);
  const now = editsOf(name).segments;
  for (const cls of new Set([...Object.keys(now), ...Object.keys(edits.segments)])) saveSegments(name, cls, edits.segments[cls] ?? null);
}
export const sameEdits = (a: TauntEdits, b: TauntEdits) => JSON.stringify([a.behavior ?? {}, Object.entries(a.segments).sort()]) === JSON.stringify([b.behavior ?? {}, Object.entries(b.segments).sort()]);

const BEHAVIOR_KEY = "tf2workbench.tauntBehavior";
export function loadBehavior(name: string): TauntBehavior | null {
  try { return (JSON.parse(localStorage.getItem(BEHAVIOR_KEY) ?? "{}") as Record<string, TauntBehavior>)[name] ?? null; } catch { return null; }
}
export function saveBehavior(name: string, b: TauntBehavior | null) {
  try {
    const all = JSON.parse(localStorage.getItem(BEHAVIOR_KEY) ?? "{}") as Record<string, TauntBehavior>;
    if (b && Object.keys(b).length) all[name] = b; else delete all[name];
    localStorage.setItem(BEHAVIOR_KEY, JSON.stringify(all));
  } catch { /* not kept */ }
}

/** The plan with the maker's behavior over the schema's. */
export function behaviorPlan(plan: TauntPlan, b: TauntBehavior | null | undefined): TauntPlan {
  if (!b) return plan;
  const move = b.move !== undefined ? (b.move && (b.move.speed > 0 || b.move.turn > 0) ? { ...b.move } : null) : plan.move;
  // (made to move here, and its animation has no AE_TAUNT_ENABLE_MOVE, which is what lets the game move a taunting player
  // (CTFPlayer::HandleAnimEvent): it may move from the start of its loop, or from its start when it has none)
  const main = move && b.move && !plan.main.moveEvents?.some((e) => e.enable)
    ? { ...plan.main, moveEvents: [...(plan.main.moveEvents ?? []), { time: plan.main.loop?.to ?? 0, enable: true }] }
    : plan.main;
  return {
    ...plan,
    main,
    ...(b.long !== undefined ? { long: b.long } : {}),
    ...(b.minTime !== undefined ? { minTime: b.minTime } : {}),
    ...(b.move !== undefined ? { move } : {}),
  };
}
