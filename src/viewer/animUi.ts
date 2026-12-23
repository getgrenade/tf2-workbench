import { bakeSequence, listSequences } from "../api";
import { setPlayButton, setTransportButton } from "./playButton";
import type { Actor } from "./actor";
import { parseAnimInfo, parseClip, type AnimInfo, type ClipData, type SequenceInfo } from "./payload";
import type { Viewer } from "./viewer";
import { isJunkSequence, isTauntOnlySequence } from "./sequenceFilter";
import { poseToClip, sampleClip } from "./poseRig";
import { lineupPose, type LineupClass } from "./websiteLineup";
import { WEBSITE_LINEUP } from "./websiteLineupData";
import { MAIN_MENU_POSES } from "./mainMenuPosesData";

export interface AnimEls {
  search: HTMLInputElement;
  /** Leaves the sequences that are of no use for showing a character out of the list. */
  junk: HTMLInputElement;
  list: HTMLSelectElement;
  play: HTMLButtonElement;
  rewind: HTMLButtonElement;
  blend: HTMLInputElement;
  speed: HTMLSelectElement;
  loop: HTMLInputElement;
  scrub: HTMLInputElement;
  frameLabel: HTMLElement;
  params: HTMLElement;
  paramsReset: HTMLButtonElement;
  paramsZero: HTMLButtonElement;
}

const BIND_POSE = -1;

/** Keeps marked sequences after the rest without changing the order of either group. */
export function sequenceListOrder<T extends { sortLast?: boolean }>(sequences: readonly T[]): T[] {
  return [...sequences.filter((s) => !s.sortLast), ...sequences.filter((s) => s.sortLast)];
}

/**
 * A pose the program adds to a class's list (the TF2 website pose, the main menu pose): its number in the list (under -1, the bind pose),
 * its name, the pose, and what it is (its tooltip).
 */
export interface SpecialPose {
  index: number;
  name: string;
  entry: LineupClass;
  note: string;
}

/** The poses the program adds to a model's list: a class's (`models/player/medic.mdl`, its HWM model too), else none. */
export function specialPoses(path: string): SpecialPose[] {
  const m = /^models\/player\/(?:hwm\/)?(\w+)\.mdl$/i.exec(path.replace(/\\/g, "/"));
  if (!m) return [];
  const cls = m[1].toLowerCase();
  const out: SpecialPose[] = [];
  const website = WEBSITE_LINEUP.find((c) => c.cls === cls);
  if (website) out.push({ index: -2, name: "TF2 website pose", entry: website, note: "The class's pose in the TF2 website's group picture (Valve's SFM session of it), with its weapon" });
  MAIN_MENU_POSES.filter((c) => c.cls === cls).forEach((entry, i) =>
    out.push({ index: -3 - i, name: entry.variant ? `Main menu pose (${entry.variant})` : "Main menu pose", entry, note: "The class's main menu picture, as AndyO posed it (unofficial), with its weapon" }),
  );
  return out;
}
/** The sequences picked last (by name, newest first), for the view menu's Recent: remembered. */
const RECENT_KEY = "tf2workbench.recentSequences";
const RECENT_SIZE = 6;
export function recentSequences(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch { return []; }
}
function rememberSequence(name: string) {
  if (!name) return;
  const list = [name, ...recentSequences().filter((n) => n.toLowerCase() !== name.toLowerCase())].slice(0, RECENT_SIZE);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* not remembered */ }
}

/** A favourite of the view menu's Animation: a sequence (by name) and the frame it was at, played paused there. Remembered. */
export interface FavoriteSequence { name: string; frame: number }
const FAVORITES_KEY = "tf2workbench.favoriteSequences";
export function favoriteSequences(): FavoriteSequence[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((f) => f && typeof f.name === "string" && Number.isFinite(f.frame)) : [];
  } catch { return []; }
}
const sameFavorite = (a: FavoriteSequence, b: FavoriteSequence) => a.name.toLowerCase() === b.name.toLowerCase() && Math.abs(a.frame - b.frame) < 0.05;
function saveFavorites(list: FavoriteSequence[]) {
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify(list)); } catch { /* not remembered */ }
}
/** Adds a favourite (at the end; one already there is not added twice). */
export function addFavorite(f: FavoriteSequence) {
  const list = favoriteSequences();
  if (!list.some((x) => sameFavorite(x, f))) saveFavorites([...list, { name: f.name, frame: Math.round(f.frame * 10) / 10 }]);
}
export function removeFavorite(f: FavoriteSequence) {
  saveFavorites(favoriteSequences().filter((x) => !sameFavorite(x, f)));
}

/** First match wins; classes differ in which weapon slot they idle with (the Spy has no primary). */
const DEFAULT_SEQUENCES = ["stand_primary", "stand_secondary", "stand_melee"];

/**
 * The standing idle of a model of another game (a Left 4 Dead survivor's Idle_Standing_*, a Garry's Mod player model's idle_all_01, a
 * Half-Life 2 citizen's idle): a looping animation of more than one frame whose activity is an idle (ACT_IDLE, ACT_MP_STAND_IDLE...), or
 * else whose name is; none (the model's reference pose) when it has none.
 */
export function idleSequence(sequences: SequenceInfo[]): SequenceInfo | undefined {
  const moving = sequences.filter((s) => s.looping && s.frames > 1 && !s.hidden);
  const byActivity = (re: RegExp) => moving.find((s) => re.test(s.activity ?? ""));
  const byName = (re: RegExp) => moving.find((s) => re.test(s.name));
  return byActivity(/^ACT_IDLE$/i) ?? byActivity(/^ACT_(MP_STAND_IDLE|IDLE_STANDING|IDLE_RELAXED|IDLE_ANGRY|IDLE)/i) ?? byName(/^idle_standing/i) ?? byName(/^idle(_all)?(_0?1)?$/i) ?? byName(/^idle/i);
}

/** The animation selection of one character (its playback clock lives in the actor). */
export interface AnimState {
  modelPath: string;
  targetPath?: string;
  info: AnimInfo | null;
  seq: number;
  /** Encoded (0..1) pose parameter values. */
  encoded: number[];
  /** Bumped by every bake request; an older bake finishing late is dropped. */
  token: number;
  seqName: string;
  /** The latest bake (resolves when its clip is playing, or was superseded); for whoever has to wait for the pose. */
  pending?: Promise<void>;
  /**
   * Tabs of its own for the list in place of Gameplay / Taunt / Pose (the first-person hands': one per loadout slot), in order, with the
   * tab of each sequence. A tab no sequence is in is not shown.
   */
  tabs?: { list: readonly (readonly [string, string])[]; of: (s: AnimInfo["sequences"][number]) => string };
}

export const newAnimState = (): AnimState => ({ modelPath: "", info: null, seq: BIND_POSE, encoded: [], token: 0, seqName: "" });

/** Baked clips are immutable, so characters playing the same sequence (and a re-picked one) share them. */
const CLIP_CACHE_SIZE = 64;
const clipCache = new Map<string, ClipData>();
/** The animations baked so far forgotten (Reload models: baked again from the files as they are now). */
export function forgetClips() { clipCache.clear(); }

/** Whether taunts are baked over the weapon pose (as the game plays them) or alone. Remembered. */
let blendTaunts = true;
try { blendTaunts = localStorage.getItem("tf2workbench.blendTaunts") !== "0"; } catch { /* the default */ }
export const blendingTaunts = () => blendTaunts;

export async function bakeClip(path: string, seq: number, params: number[], targetPath?: string): Promise<ClipData> {
  const key = `${path}|${targetPath ?? ""}|${blendTaunts ? "b" : "a"}|${seq}|${params.map((p) => p.toFixed(4)).join(",")}`;
  const hit = clipCache.get(key);
  if (hit) {
    clipCache.delete(key); // refresh its place in the LRU order
    clipCache.set(key, hit);
    return hit;
  }
  const clip = parseClip(await bakeSequence(path, seq, params, targetPath, blendTaunts));
  clipCache.set(key, clip);
  if (clipCache.size > CLIP_CACHE_SIZE) clipCache.delete(clipCache.keys().next().value!);
  return clip;
}

/**
 * Sequence browser, playback controls and pose-parameter sliders for the selected character. Sequences are baked by the Rust
 * side (port of the SDK's bone setup) at their native frame rate and played back by the viewer. Each character keeps its own
 * {@link AnimState}; `show` switches the controls over to another one.
 */
export function createAnimUi(els: AnimEls, getViewer: () => Viewer | null, getActor: () => Actor | null, getAllActors: () => Actor[] = () => [], onBlendChange: () => void = () => {}, onPicked: (actor: Actor, sequence: string) => void = () => {}) {
  const infos = new Map<string, AnimInfo>();
  /** The state the controls edit (the selected character's). */
  let cur: AnimState = newAnimState();
  let rebakeTimer: number | undefined;
  let scrubbing = false;

  // --- the list's tabs: Gameplay (the game's sequences), Taunt (with the Secondrate Sorcery, not named a taunt), Pose (the program's and AndyO's poses, the competitive win and lose, the class select menu's) ---
  type AnimTab = "animation" | "taunt" | "pose";
  const tabOf = (s: { name: string; unofficial?: boolean; special?: string }): AnimTab =>
    s.unofficial || s.special || /^(competitive_|selectionmenu_)/i.test(s.name) ? "pose" : /taunt|secondrate_sorcery/i.test(s.name) ? "taunt" : "animation";
  let gameTab: AnimTab = "animation";
  try { const saved = localStorage.getItem("tf2workbench.animTab"); if (saved === "taunt" || saved === "pose") gameTab = saved; } catch { /* the first */ }
  /** The tab picked among a state's own tabs (the hands' slots). */
  let ownTab = "";
  const GAME_TABS = [["animation", "Gameplay"], ["taunt", "Taunt"], ["pose", "Pose"]] as const;
  /** The tab a sequence is in, for the state shown. */
  const tabFor = (s: AnimInfo["sequences"][number]): string => (cur.tabs ? cur.tabs.of(s) : tabOf(s));
  const tabNow = () => (cur.tabs ? ownTab : gameTab);
  const setTab = (id: string) => {
    if (cur.tabs) { ownTab = id; return; }
    gameTab = id as AnimTab;
    try { localStorage.setItem("tf2workbench.animTab", id); } catch { /* not kept */ }
  };
  const tabBar = document.createElement("div");
  tabBar.className = "slotBtns animTabs";
  /** The tab buttons for the state shown: its own tabs that have sequences in them, or Gameplay / Taunt / Pose. */
  const markTabs = () => {
    let list: readonly (readonly [string, string])[] = GAME_TABS;
    if (cur.tabs) {
      const has = new Set(cur.info?.sequences.filter((q) => !hiddenInList(q)).map(tabFor));
      list = cur.tabs.list.filter(([id]) => has.has(id));
      if (!list.some(([id]) => id === ownTab)) ownTab = list[0]?.[0] ?? "";
    }
    const key = list.map(([id]) => id).join();
    if (tabBar.dataset.key !== key) {
      tabBar.dataset.key = key;
      tabBar.replaceChildren(...list.map(([id, label]) => {
        const b = document.createElement("button");
        b.textContent = label;
        b.dataset.tab = id;
        b.onclick = () => { setTab(id); markTabs(); fillList(); };
        return b;
      }));
    }
    for (const b of tabBar.querySelectorAll<HTMLButtonElement>("button")) b.classList.toggle("on", b.dataset.tab === tabNow());
  };
  /** The tab of what the character shown plays (a pose: the Pose tab), so it is picked in the list. */
  const showPlayingTab = () => {
    const playing = cur.info?.sequences.find((s) => s.index === cur.seq);
    if (playing && tabFor(playing) !== tabNow()) setTab(tabFor(playing));
    markTabs();
  };
  els.list.before(tabBar);

  function bake(actor: Actor, state: AnimState, keepTime: boolean): Promise<void> {
    return (state.pending = bakeNow(actor, state, keepTime));
  }

  async function bakeNow(actor: Actor, state: AnimState, keepTime: boolean) {
    const viewer = getViewer();
    if (!viewer) return;
    const shown = state === cur;
    if (state.seq === BIND_POSE) {
      state.token++;
      viewer.setClip(actor, null);
      if (shown) els.frameLabel.textContent = "bind pose";
      return;
    }
    const token = ++state.token;
    state.seqName = state.info?.sequences.find((s) => s.index === state.seq)?.name ?? String(state.seq);
    try {
      const clip = state.seq < BIND_POSE ? await specialPose(actor, state) : await bakeClip(state.modelPath, state.seq, state.encoded, state.targetPath);
      if (token !== state.token) return; // superseded by a newer selection
      viewer.setClip(actor, clip, keepTime);
      if (state === cur) {
        els.scrub.max = String(Math.max(clip.frames - 1, 0));
        els.scrub.disabled = clip.frames <= 1;
      }
    } catch (e) {
      if (state === cur) els.frameLabel.textContent = `failed to bake: ${String(e)}`;
    }
  }

  /** A pose the program adds (the TF2 website pose...) as a clip of one frame: the reference pose with its bone rotations (see lineupPose). */
  async function specialPose(actor: Actor, state: AnimState): Promise<ClipData> {
    const entry = specialPoses(state.modelPath).find((p) => p.index === state.seq)?.entry;
    const ref = state.info?.sequences.find((s) => s.name.toLowerCase() === "ref") ?? state.info?.sequences.find((s) => s.index >= 0);
    if (!entry || !ref) throw new Error("no such pose for this model");
    const base = await bakeClip(state.modelPath, ref.index, state.encoded, state.targetPath);
    const names = actor.boneNames;
    if (names.length !== base.numBones) return base;
    return poseToClip(lineupPose(entry, names, sampleClip(base, 0)).pose);
  }

  /** Sequences the list leaves out (the one playing always stays in). */
  function hiddenInList(s: AnimInfo["sequences"][number]): boolean {
    if (s.index === cur.seq) return false;
    // (the Yeti Smash's: its taunt plays them, they are not picked)
    if (isTauntOnlySequence(s.name)) return true;
    // `layer_*` sequences are the overlay copies of the full-body ones (taunt03 / layer_taunt03): hidden as clutter.
    if (s.name.toLowerCase().startsWith("layer_")) return true;
    // (and an unofficial pose set's layer copy)
    if (s.unofficial && s.name.endsWith(" (layer)")) return true;
    // (and a pose set whose poses are listed one by one, for their weapons: the long, unedited whole of it)
    if (s.unofficial && s.hidden) return true;
    // the junk
    return els.junk.checked && isJunkSequence(s.name);
  }

  function fillList() {
    const { info, seq } = cur;
    els.list.innerHTML = "";
    if (!info) return;
    const q = els.search.value.trim().toLowerCase();
    markTabs();
    if (!cur.tabs && gameTab === "animation") els.list.add(new Option("(bind pose)", String(BIND_POSE)));
    const sequences = info.sequences.filter((s) => tabFor(s) === tabNow() && !hiddenInList(s) && (!q || s.name.toLowerCase().includes(q)));
    for (const s of sequenceListOrder(sequences)) {
      // (a still pose, one of an unofficial set's listed on its own, needs no frame count)
      const label = s.unofficial && s.frames === 1 ? s.name : `${s.name}${s.looping ? " ↻" : ""}  ·  ${s.frames}f`;
      const option = new Option(label, String(s.index));
      // (a pose that is not the game's says where it is from)
      if (s.unofficial || s.special) {
        option.title = s.special ?? (s.note ? `Unofficial: AndyO's poses, one per frame (pick one with the frame slider). ${s.note}` : "Unofficial: not in the game (AndyO's revival of the WAR! update's item preview poses)");
      }
      els.list.add(option);
    }
    const idx = [...els.list.options].findIndex((o) => Number(o.value) === seq);
    // (what plays, in another tab, is not picked here)
    els.list.selectedIndex = idx >= 0 ? idx : !cur.tabs && gameTab === "animation" && seq === BIND_POSE ? 0 : -1;
  }

  function buildParams() {
    els.params.innerHTML = "";
    const { info, encoded } = cur;
    if (!info) return;
    info.poseParams.forEach((p, i) => {
      const row = document.createElement("label");
      row.className = "slider";
      const value = p.start + encoded[i] * (p.end - p.start);
      row.innerHTML = `${p.name} <output>${value.toFixed(2)}</output>`;
      const input = document.createElement("input");
      input.type = "range";
      input.min = String(p.start);
      input.max = String(p.end);
      input.step = String((p.end - p.start) / 200);
      input.value = String(value);
      input.oninput = () => {
        cur.encoded[i] = (Number(input.value) - p.start) / (p.end - p.start);
        row.querySelector("output")!.textContent = Number(input.value).toFixed(2);
        clearTimeout(rebakeTimer);
        const actor = getActor();
        const state = cur;
        if (actor) rebakeTimer = window.setTimeout(() => void bake(actor, state, true), 80);
      };
      row.appendChild(input);
      els.params.appendChild(row);
    });
  }

  function select(actor: Actor, state: AnimState, index: number, keepTime = false) {
    state.seq = index;
    if (state === cur) {
      const before = tabNow();
      showPlayingTab();
      if (tabNow() !== before) fillList();
      const i = [...els.list.options].findIndex((o) => Number(o.value) === index);
      if (i >= 0) els.list.selectedIndex = i;
    }
    void bake(actor, state, keepTime);
  }

  /**
   * Plays the first of the given sequences (case-insensitive names) that the model has. Returns whether one was found;
   * the selection is left alone otherwise.
   */
  function selectByName(actor: Actor, state: AnimState, names: string[]): boolean {
    if (!state.info) return false;
    for (const n of names) {
      const s = state.info.sequences.find((x) => x.name.toLowerCase() === n.toLowerCase());
      if (s) {
        select(actor, state, s.index);
        return true;
      }
    }
    return false;
  }

  /**
   * Poses the character for a held weapon: sets pose parameters by name (real values, case-insensitive; unknown names are
   * ignored), then plays the first of `names` the model has. With no sequence to switch to the current one is rebaked
   * with the new parameters.
   */
  function applyHeld(actor: Actor, state: AnimState, names: string[] | null, pose: Record<string, number>) {
    const { info, encoded } = state;
    if (!info) return;
    info.poseParams.forEach((p, i) => {
      const v = pose[p.name.toLowerCase()];
      if (v === undefined) return;
      encoded[i] = Math.min(Math.max((v - p.start) / (p.end - p.start || 1), 0), 1);
    });
    if (state === cur) buildParams();
    if (!(names && selectByName(actor, state, names))) void bake(actor, state, true);
  }

  /** The playback controls follow the character's own clock. */
  function syncPlayback(actor: Actor | null) {
    const pb = actor?.playback;
    if (!pb) return;
    setPlayButton(els.play, pb.playing);
    els.speed.value = String(pb.speed);
    els.loop.checked = pb.loopAll;
    const frames = pb.clip?.frames ?? 1;
    els.scrub.max = String(Math.max(frames - 1, 0));
    els.scrub.disabled = frames <= 1;
    els.scrub.value = String(pb.clip ? pb.frame() : 0);
    els.frameLabel.textContent = pb.clip ? `${cur.seqName}  ·  frame ${pb.frame().toFixed(1)} / ${frames - 1}` : cur.seq === BIND_POSE ? "bind pose" : "";
  }

  /** Switches the controls to another character's animation state. */
  function show(state: AnimState, actor: Actor | null) {
    cur = state;
    els.search.value = "";
    showPlayingTab();
    fillList();
    buildParams();
    syncPlayback(actor);
  }

  /** Loads the model's sequences into the state and starts the default one, for a freshly (re)loaded model. */
  async function attach(actor: Actor, state: AnimState, path: string, keep?: { seq?: number; seqName?: string; encoded?: number[] }, targetPath?: string) {
    const viewer = getViewer();
    if (!viewer) return;
    const token = ++state.token;
    state.modelPath = path;
    state.targetPath = targetPath;
    state.info = infos.get(path) ?? null;
    if (!state.info) {
      try {
        const info = parseAnimInfo(await listSequences(path));
        if (state.token !== token) return;
        // a class's poses the program adds (of the TF2 website's group picture, of its main menu picture), at the end of its list
        for (const p of specialPoses(path)) info.sequences.push({ index: p.index, name: p.name, frames: 1, fps: 30, looping: false, hidden: false, special: p.note });
        state.info = info;
        infos.set(path, state.info);
      } catch (e) {
        if (state === cur) els.frameLabel.textContent = `no animations: ${String(e)}`;
        return;
      }
    }
    const info = state.info;
    state.encoded = info.poseParams.map((p) => p.default);
    const lower = info.sequences.map((s) => s.name.toLowerCase());
    const wanted = DEFAULT_SEQUENCES.find((n) => lower.includes(n)) ?? lower.find((n) => n.startsWith("stand_"));
    // (another game's character, a Left 4 Dead survivor, a Garry's Mod player model: its standing idle, an animation of more than one
    // frame that loops, by its activity (ACT_IDLE...) or its name)
    const idle = wanted ? undefined : idleSequence(info.sequences);
    const def = wanted ? info.sequences[lower.indexOf(wanted)] : idle;
    state.seq = def ? def.index : BIND_POSE;
    if (keep) {
      // a copy of another character, or a restored scene: play what was playing
      const named = keep.seqName ? lower.indexOf(keep.seqName.toLowerCase()) : -1;
      if (named >= 0) state.seq = info.sequences[named].index;
      else if (keep.seq !== undefined) state.seq = keep.seq;
      // pose parameters only carry over for the same parameter set
      if (keep.encoded && keep.encoded.length === state.encoded.length) state.encoded = keep.encoded.slice();
    }
    actor.playback.playing = true;
    if (state === cur) {
      els.search.value = "";
      fillList();
      buildParams();
      setPlayButton(els.play, true);
    }
    await bake(actor, state, false);
  }

  /** Called by the viewer every frame the selected character's pose changes. */
  function onFrame(frame: number, frames: number) {
    if (scrubbing) return;
    els.scrub.value = String(frame);
    els.frameLabel.textContent = `${cur.seqName}  ·  frame ${frame.toFixed(1)} / ${frames - 1}`;
  }

  els.search.oninput = fillList;
  try { els.junk.checked = localStorage.getItem("tf2workbench.hideJunk") !== "0"; } catch { /* on */ }
  els.junk.onchange = () => {
    try { localStorage.setItem("tf2workbench.hideJunk", els.junk.checked ? "1" : "0"); } catch { /* not remembered */ }
    fillList();
  };
  /**
   * Plays a sequence the user picked (from the list, or the view's menu), not one a weapon or a taunt switched to: it is remembered among
   * the recent ones, and the character may take the weapon it is played with.
   */
  function pick(actor: Actor, state: AnimState, index: number) {
    select(actor, state, index);
    const seq = state.info?.sequences.find((s) => s.index === index);
    // an unofficial pose set is a pose a frame: it waits on its first, for the frame slider, instead of running through them
    if (seq?.note) {
      actor.playback.playing = false;
      actor.playback.time = 0;
      if (state === cur) setPlayButton(els.play, false);
    }
    if (seq) rememberSequence(seq.name);
    onPicked(actor, seq?.name ?? "");
  }
  els.list.onchange = () => {
    const actor = getActor();
    if (actor) pick(actor, cur, Number(els.list.value));
  };
  /** Picks a sequence (as `pick`) and holds it paused at a frame (a favourite: the pose it was saved at). */
  function pickAt(actor: Actor, state: AnimState, index: number, frame: number) {
    pick(actor, state, index);
    void state.pending?.then(() => {
      if (state.seq !== index) return;
      actor.playback.playing = false;
      actor.playback.setFrame(Math.min(frame, Math.max((actor.playback.clip?.frames ?? 1) - 1, 0)));
      if (state === cur) syncPlayback(actor);
    });
  }
  els.play.title = "Play or pause. Ctrl+click plays or pauses every character at once (to start several taunts together).";
  els.play.onclick = (event) => {
    if (event.ctrlKey || event.metaKey) {
      // the whole scene follows the shown character: playing ones pause everyone, a paused one starts everyone
      const play = !getActor()?.playback.playing;
      for (const actor of getAllActors()) if (actor.playback.clip) actor.playback.playing = play;
      setPlayButton(els.play, !!play);
      return;
    }
    const pb = getActor()?.playback;
    if (!pb) return;
    pb.playing = !pb.playing;
    setPlayButton(els.play, pb.playing);
  };
  els.rewind.onclick = (event) => {
    const actors = event.ctrlKey || event.metaKey ? getAllActors() : [getActor()];
    for (const actor of actors) actor?.playback.setFrame(0);
    const pb = getActor()?.playback;
    if (pb?.clip) {
      els.scrub.value = "0";
      els.frameLabel.textContent = `${cur.seqName}  ·  frame 0.0 / ${pb.clip.frames - 1}`;
    }
  };
  // the timeline's buttons, as every timeline has them: to the start, a frame back, play / pause, a frame on
  setTransportButton(els.rewind, "start");
  const frameStep = (by: number, title: string, kind: "back" | "forward") => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = title;
    b.setAttribute("aria-label", title);
    setTransportButton(b, kind);
    b.onclick = () => {
      const pb = getActor()?.playback;
      if (!pb?.clip) return;
      pb.playing = false;
      setPlayButton(els.play, false);
      const f = Math.max(0, Math.min(pb.clip.frames - 1, Math.round(pb.frame()) + by));
      pb.setFrame(f);
      els.scrub.value = String(f);
      els.frameLabel.textContent = `${cur.seqName}  ·  frame ${f.toFixed(1)} / ${pb.clip.frames - 1}`;
    };
    return b;
  };
  const back = frameStep(-1, "One frame back", "back"), forward = frameStep(1, "One frame on", "forward");
  els.play.before(els.rewind, back);
  els.play.after(forward);
  els.blend.checked = blendTaunts;
  els.blend.onchange = () => {
    blendTaunts = els.blend.checked;
    try { localStorage.setItem("tf2workbench.blendTaunts", blendTaunts ? "1" : "0"); } catch { /* not remembered */ }
    onBlendChange();
  };
  els.speed.onchange = () => {
    const pb = getActor()?.playback;
    if (pb) pb.speed = Number(els.speed.value);
  };
  els.loop.onchange = () => {
    const pb = getActor()?.playback;
    if (pb) pb.loopAll = els.loop.checked;
  };
  els.scrub.oninput = () => {
    const pb = getActor()?.playback;
    if (!pb) return;
    scrubbing = true;
    pb.playing = false;
    setPlayButton(els.play, false);
    pb.setFrame(Number(els.scrub.value));
    els.frameLabel.textContent = `frame ${Number(els.scrub.value).toFixed(1)}`;
  };
  els.scrub.onchange = () => (scrubbing = false);
  els.paramsReset.onclick = () => {
    const actor = getActor();
    if (!cur.info || !actor) return;
    cur.encoded = cur.info.poseParams.map((p) => p.default);
    buildParams();
    void bake(actor, cur, true);
  };

  els.paramsZero.onclick = () => {
    const actor = getActor();
    if (!cur.info || !actor) return;
    cur.encoded = cur.info.poseParams.map(() => 0);
    buildParams();
    void bake(actor, cur, true);
  };

  /** Every sequence name of the attached model (including the hidden `layer_` ones). */
  const sequenceNames = (state: AnimState) => state.info?.sequences.map((s) => s.name) ?? [];

  /** Plays the selected sequence again (after posing, which replaced it with a frozen pose). */
  function refresh(actor: Actor, state: AnimState) {
    actor.playback.playing = true;
    if (state === cur) setPlayButton(els.play, true);
    void bake(actor, state, false);
  }

  /** Bakes the character's sequence again, keeping its time (after the taunt blending changed). */
  function rebake(actor: Actor, state: AnimState) {
    if (state.seq !== BIND_POSE && state.info) void bake(actor, state, true);
  }

  return { attach, show, select, pick, pickAt, selectByName, applyHeld, sequenceNames, onFrame, refresh, rebake };
}
