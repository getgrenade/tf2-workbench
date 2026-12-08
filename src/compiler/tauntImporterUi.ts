/**
 * The compiler's Taunt side: a taunt the game's workshop importer built (its .zip: the animation's DMX and QCI, its scenes, sounds and prop)
 * brought in and tried as the game plays it. The zip is mounted read-only for the session, its animation compiled with TF2's own
 * studiomdl (see workshop.rs), its scenes read as the item test reads them; then it is played on a character of each of its classes, in the
 * Animation panel or in Play mode, where it plays as a retail taunt does (its loop, its outro, its remapped buttons, its movement, its
 * sounds), on the map loaded or one picked here.
 */
import { FILE_DROP_EVENT, type FileDropDetail } from "../fileDrop";
import { particleFromNote, type TauntOwnParticle } from "../viewer/tauntSegments";
import { editsOf, loadBehavior, loadSegments, restoreEdits, sameEdits, saveBehavior, saveSegments, SEGMENT_LABELS, SEGMENT_NAMES, type TauntBehavior, type TauntEdits, type TauntSegments, type TauntWeapon } from "../viewer/tauntSegments";

/** Sent when the workshop zips (tf/workshop/import_source) have been read again. */
export const WORKSHOP_RELOADED_EVENT = "tf2workbench:workshopReloaded";

/** What the importer made of a taunt, for one of its classes. */
export interface TauntClassCheck {
  cls: string;
  /** Its scene (the VCD), whether it was found, and what it plays: the sequence, the loop (seconds), how long it runs. */
  scene: string | null;
  found: boolean;
  sequence: string | null;
  loop: { to: number; at: number } | null;
  length: number | null;
  /** Its outro's scene, and the buttons its other scenes are on (IN_ATTACK...). */
  outro: string | null;
  remaps: string[];
  /** The sounds its scene says. */
  sounds: string[];
  /** It holds a prop (its model). */
  prop: string | null;
}

export interface ImportedTaunt {
  id: number;
  name: string;
  displayName: string;
  /** Its zip's file name (no `.zip`) in tf/workshop/import_source, and when it was written (seconds since 1970). */
  zip: string | null;
  added: number;
  classes: TauntClassCheck[];
  /** Press and hold (a long taunt: it loops until stopped, its outro then) and the least time it lasts. */
  long: boolean;
  minTime: number;
  /** How it moves, when it does (units / degrees a second). */
  move: { speed: number; turn: number; forward: boolean } | null;
  /** What looks wrong, said plainly (the zip's, not the importer's). */
  problems: string[];
}

export interface TauntImporterHost {
  /** Asks for taunt zips (the open dialog); null when none are chosen. */
  pickZips(): Promise<string[] | null>;
  /** Copies zips into tf/workshop/import_source (with the cosmetics) and says which taunts they brought (with what is wrong with each). */
  importZips(paths: string[]): Promise<{ taunts: ImportedTaunt[]; message: string }>;
  /** The workshop taunts in tf/workshop/import_source: the ones brought in here and the ones the game's importer compiled there. */
  list(): Promise<ImportedTaunt[]>;
  /** Deletes a taunt's zip from tf/workshop/import_source (after asking); whether it was. */
  remove(zip: string, name: string): Promise<boolean>;
  /** Shows a taunt's zip in the file explorer. */
  reveal?(zip: string): void;
  classIcon(cls: string): string;
  classLabel(cls: string): string;
  maps(): Promise<string[]>;
  currentMap(): string | null;
  /** Puts the taunt on a character of the class and plays it in the Animation panel. */
  preview(id: number, cls: string): Promise<void>;
  /** As preview, then into Play mode (on `map` when one is given) and the taunt started, as G and a pick would. */
  play(id: number, cls: string, map: string | null): Promise<void>;
  /** The selected character to a class (the taunt picked is for it). */
  showClass(cls: string): void;
  /** Its behavior changed in a way the character shows now (what is in its hands): put on again. */
  refresh?(): void;
  /** Its own particles changed: the character's taunt effects read again. */
  refreshFx?(): void;
  /** The selected character's team (0 RED, 1 BLU), and a switch of it: the taunt's prop shows the team's skin. */
  team(): number | null;
  setTeam(team: number): Promise<void>;
  /** The frames of the taunt's animation and their rate, once it has been compiled for the class (Preview or Play compiles it). */
  frames?(id: number, cls: string): Promise<{ frames: number; fps: number } | null>;
}

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string; title?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c) el.append(c);
  return el;
}

const seconds = (s: number) => `${s.toFixed(2)} s`;
/** A name to search: lowercase, accents and punctuation aside. */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function createTauntImporterUi(host: TauntImporterHost) {
  const element = h("div", { className: "cmpTaunt" });
  let taunts: ImportedTaunt[] = [];
  let selectedId: number | null = null;
  let selectedClass: string | null = null;
  let maps: string[] = [];
  let map: string | null = null;
  let status = "";
  let statusError = false;
  let busy = false;
  /** The taunt open for editing (its behavior and frame parts), by id. */
  let editingId: number | null = null;
  /** What was set for the taunt being edited when Edit was pressed: Revert changes goes back to it. */
  let editStart: TauntEdits | null = null;
  let active = false;
  let search = "";
  /** Whether Your Taunts is unfolded (remembered), and the list's order (remembered: A–Z, newest first, by class). */
  let listOpen = (() => { try { return localStorage.getItem("tf2workbench.tauntListOpen") !== "0"; } catch { return true; } })();
  type Order = "alpha" | "newest" | "class";
  let order: Order = (() => { try { const v = localStorage.getItem("tf2workbench.tauntListOrder"); return v === "newest" || v === "class" ? v : "alpha"; } catch { return "alpha" as Order; } })();

  const say = (text: string, error = false) => { status = text; statusError = error; render(); };

  // the folder changed (a zip the game's importer wrote, one copied in or deleted): the list as it is now
  window.addEventListener(WORKSHOP_RELOADED_EVENT, () => { if (active && !busy) void reload().catch(() => {}); });

  async function reload() {
    taunts = await host.list();
    if (selectedId !== null && !taunts.some((t) => t.id === selectedId)) selectedId = null;
    const t = taunts.find((x) => x.id === selectedId);
    if (t && !t.classes.some((c) => c.cls === selectedClass)) selectedClass = t.classes[0]?.cls ?? null;
    if (!maps.length) maps = await host.maps().catch(() => []);
    render();
  }

  /** Runs one thing at a time, the panel showing it is busy. */
  async function run(what: () => Promise<void>) {
    if (busy) return;
    busy = true;
    render();
    try { await what(); } catch (err) { busy = false; say(String(err), true); return; }
    busy = false;
    render();
  }

  const bring = (paths: string[]) => run(async () => {
    if (!paths.length) return;
    say(`Copying ${paths.length === 1 ? paths[0].replace(/\\/g, "/").split("/").pop() : `${paths.length} zips`} into tf/workshop/import_source…`);
    const r = await host.importZips(paths);
    await reload();
    if (r.taunts[0]) { selectedId = r.taunts[0].id; selectedClass = r.taunts[0].classes[0]?.cls ?? null; listOpen = true; }
    say(r.message, !r.taunts.length);
  });

  const tryIt = (t: ImportedTaunt, what: "preview" | "play") => run(async () => {
    selectedId = t.id;
    if (!t.classes.some((c) => c.cls === selectedClass)) selectedClass = t.classes.find((c) => c.found)?.cls ?? t.classes[0]?.cls ?? null;
    const cls = selectedClass;
    if (!cls) throw new Error("It is for no class.");
    say(what === "play" ? `Compiling and starting “${t.displayName}” in Play mode…` : `Compiling “${t.displayName}” for the ${host.classLabel(cls)}…`);
    if (what === "play") await host.play(t.id, cls, map);
    else await host.preview(t.id, cls);
    say(what === "play" ? "Playing. G stops the taunt (its outro plays), the attack and the other buttons it remaps play its other scenes; Esc leaves Play mode." : "Playing on the character here, and in the Animation panel.");
  });

  function sorted(): ImportedTaunt[] {
    const q = fold(search);
    const shown = taunts.filter((t) => !q || fold(`${t.displayName} ${t.zip ?? ""}`).includes(q));
    const byName = (a: ImportedTaunt, b: ImportedTaunt) => a.displayName.localeCompare(b.displayName);
    if (order === "newest") return shown.sort((a, b) => b.added - a.added || byName(a, b));
    if (order === "class") return shown.sort((a, b) => host.classLabel(a.classes[0]?.cls ?? "").localeCompare(host.classLabel(b.classes[0]?.cls ?? "")) || byName(a, b));
    return shown.sort(byName);
  }

  /** Your Taunts: a box of their own that folds away, as Your War Paints is, its rows outlined as the workshop's items are. */
  function listView(): HTMLElement {
    const rows = sorted().map((t) => {
      const sub = [t.classes.map((c) => host.classLabel(c.cls)).join(", "), t.zip ? `${t.zip}.zip` : null, t.problems.length ? `⚠ ${t.problems.length} to look at` : null].filter(Boolean).join(" · ");
      const canPlay = t.classes.some((c) => c.found);
      const preview = h("button", { textContent: "Play", title: "Plays it on a character of its class, here", disabled: busy || !canPlay });
      preview.onclick = () => void tryIt(t, "preview");
      const edit = h("button", { textContent: editingId === t.id ? "Done" : "Edit", className: editingId === t.id ? "on" : "", title: "Edit how it behaves and its parts (frames)", disabled: busy });
      edit.onclick = () => {
        if (editingId === t.id) { editingId = null; render(); return; }
        editingId = t.id; selectedId = t.id; editStart = editsOf(t.name);
        if (!t.classes.some((c) => c.cls === selectedClass)) selectedClass = t.classes.find((c) => c.found)?.cls ?? t.classes[0]?.cls ?? null;
        if (selectedClass) host.showClass(selectedClass);
        render();
      };
      const more: Child[] = [edit];
      if (t.zip && host.reveal) { const b = h("button", { textContent: "Show zip", title: "Its zip in tf/workshop/import_source" }); b.onclick = () => host.reveal!(t.zip!); more.push(b); }
      if (t.zip) {
        const remove = h("button", { textContent: "Delete", title: "Deletes its zip from tf/workshop/import_source", disabled: busy });
        remove.onclick = () => void run(async () => { if (await host.remove(t.zip!, t.displayName)) { if (selectedId === t.id) selectedId = null; await reload(); say(`Deleted ${t.displayName}.`); } });
        more.push(remove);
      }
      const text = h("div", { className: "wpRowText", title: "Show what it plays" }, h("span", { className: "wpRowName", textContent: t.displayName }), h("span", { className: "dim", textContent: sub }));
      text.onclick = () => {
        if (selectedId === t.id) { selectedId = null; render(); return; }
        selectedId = t.id;
        if (!t.classes.some((c) => c.cls === selectedClass)) selectedClass = t.classes.find((c) => c.found)?.cls ?? t.classes[0]?.cls ?? null;
        // (the character takes the taunt's class, as picking it does)
        if (selectedClass) host.showClass(selectedClass);
        render();
      };
      const row = h("div", { className: "wpRow tiRow" + (selectedId === t.id ? " on" : "") + (t.problems.length ? " warn" : "") }, text, preview, ...more);
      return row;
    });
    const importBtn = h("button", { className: "primary", textContent: "Import…", title: "A taunt zip the game's workshop importer built: copied into tf/workshop/import_source, beside your cosmetics", disabled: busy });
    importBtn.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); void host.pickZips().then((p) => { if (p) void bring(p); }); };
    const box = h("details", { className: "wpBox", open: listOpen });
    box.ontoggle = () => { listOpen = box.open; try { localStorage.setItem("tf2workbench.tauntListOpen", listOpen ? "1" : "0"); } catch { /* not kept */ } };
    // (zips from the explorer dropped on the box come in: the window's drop handler gives it their paths, see fileDrop.ts)
    box.dataset.fileDrop = "";
    box.addEventListener(FILE_DROP_EVENT, (ev) => void bring((ev as CustomEvent<FileDropDetail>).detail.paths.filter((p) => p.toLowerCase().endsWith(".zip"))));
    const find = h("input", { className: "text", type: "search", value: search, placeholder: "Search taunts", spellcheck: false });
    find.oninput = () => { search = find.value; const at = find.selectionStart; render(); const again = element.querySelector<HTMLInputElement>(".tiFind input"); again?.focus(); if (again && at !== null) again.setSelectionRange(at, at); };
    const sort = h("select", { className: "sortBy", title: "Sort by" });
    for (const [v, label] of [["alpha", "A–Z"], ["newest", "Date added"], ["class", "Class"]] as const) sort.add(new Option(label, v, false, v === order));
    sort.onchange = () => { order = sort.value as Order; try { localStorage.setItem("tf2workbench.tauntListOrder", order); } catch { /* not kept */ } render(); };
    box.append(
      h("summary", { className: "wpBoxHead" }, h("span", { className: "wpBoxTitle", textContent: "Your Taunts" }), h("span", { className: "wpBoxCount", textContent: String(taunts.length) }), h("span", { className: "wpButtons" }, importBtn)),
      h("div", { className: "wpBoxBody" },
        h("div", { className: "dim hint", textContent: "Taunt zips from the game's importer, kept in tf/workshop/import_source with your cosmetics (the ones the importer compiled there are here too). Import one, or drop it here; then Play it here, or try it in Play mode from its details." }),
        taunts.length ? h("div", { className: "cmpRow tiFind" }, h("label", { textContent: "Find" }), h("div", { className: "wpBaseFind" }, find, sort)) : null,
        rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: taunts.length ? "None match." : "None yet: import one." })));
    return box;
  }

  function details(t: ImportedTaunt, c: TauntClassCheck | undefined) {
    const rows: [string, string][] = [];
    // (as its maker set it here, over its schema's)
    const b = loadBehavior(t.name) ?? {};
    const long = b.long ?? t.long, minTime = b.minTime ?? t.minTime, move = b.move !== undefined ? b.move : t.move;
    rows.push(["Kind", long ? `Press and hold (loops until stopped; lasts ${seconds(minTime)} at least)` : "Plays once"]);
    if (move) rows.push(["Moves", `${move.speed} units/s${move.forward ? ", always forward" : ""}, turns ${move.turn}°/s`]);
    if (c) {
      rows.push(["Scene", c.scene ?? "—"]);
      rows.push(["Sequence", c.sequence ?? "—"]);
      if (c.length !== null) rows.push(["Length", seconds(c.length)]);
      rows.push(["Loop", c.loop ? `${seconds(c.loop.to)} → back from ${seconds(c.loop.at)}` : "none"]);
      rows.push(["Outro", c.outro ?? "none"]);
      if (c.remaps.length) rows.push(["Buttons", c.remaps.map((r) => r.replace(/^IN_/, "").toLowerCase()).join(", ")]);
      rows.push(["Sounds", c.sounds.length ? c.sounds.join(", ") : "none in its scene"]);
      rows.push(["Prop", c.prop ?? "none"]);
    }
    return h("dl", { className: "tiFacts" }, ...rows.flatMap(([k, v]) => [h("dt", { textContent: k }), h("dd", { textContent: v, title: v })]));
  }

  /** The taunt picked in the list: its classes, what each plays, what looks wrong, and where to play it. */
  function detailView(t: ImportedTaunt): HTMLElement {
    const c = t.classes.find((x) => x.cls === selectedClass);
    const chips = t.classes.map((x) => {
      const b = h("button", { type: "button", className: `tiClass${x.cls === selectedClass ? " on" : ""}${x.found ? "" : " bad"}`, title: x.found ? `The ${host.classLabel(x.cls)}'s scene: ${x.scene}` : `The ${host.classLabel(x.cls)}'s scene is missing from the zip (${x.scene ?? "none named"})` },
        h("img", { src: host.classIcon(x.cls), alt: "", draggable: false }), h("span", { textContent: host.classLabel(x.cls) }));
      b.onclick = () => { selectedClass = x.cls; host.showClass(x.cls); render(); };
      return b;
    });
    const mapSel = h("select", { title: "The map to play it on (the one loaded stays when none is picked)" });
    mapSel.append(h("option", { value: "", textContent: host.currentMap() ? `This map (${host.currentMap()})` : "No map (the studio)" }));
    for (const m of maps) mapSel.append(h("option", { value: m, textContent: m, selected: m === map }));
    mapSel.onchange = () => { map = mapSel.value || null; };
    // the team: the character's, which its prop shows (its BLU skin), as the War Paint side switches it
    const team = host.team();
    const teamBtn = (value: number, text: string) => {
      const b = h("button", { textContent: text, className: "wpTeam" + (team === value ? " on" : "") + (value ? " blu" : " red"), title: `Put the character on ${text}`, disabled: team === null });
      b.onclick = () => { if (team !== value) void host.setTeam(value).then(() => render()); };
      return b;
    };
    return h("div", { className: "cmpSection tiDetail" },
      h("div", { className: "cmpHead", textContent: t.displayName }),
      h("div", { className: "tiClasses" }, ...chips),
      h("div", { className: "cmpRow" }, h("label", { textContent: "Team" }), h("div", { className: "wpTeams", role: "group" }, teamBtn(0, "RED"), teamBtn(1, "BLU"))),
      t.problems.length ? h("ul", { className: "tiProblems" }, ...t.problems.map((p) => h("li", { textContent: p }))) : null,
      details(t, c),
      editingId === t.id ? behaviorView(t) : null,
      editingId === t.id ? particlesView(t) : null,
      editingId === t.id && c ? segmentsView(t, c.cls) : null,
      editingId === t.id ? null : (() => { const b = h("button", { textContent: "Edit behavior and parts…" }); b.onclick = () => { editingId = t.id; editStart = editsOf(t.name); render(); }; return h("div", { className: "row2 wpButtons" }, b); })(),
      h("div", { className: "cmpRow" }, h("label", { textContent: "Map" }), mapSel),
      // (Play mode: walking around and taunting as in the game, on the map picked; only when asked for)
      (() => {
        const b = h("button", { textContent: "Try in Play mode", title: "Into Play mode with it and taunt, as in the game: G stops it, the attack plays its flairs, Esc leaves", disabled: busy || !t.classes.some((x) => x.found) });
        b.onclick = () => void tryIt(t, "play");
        return h("div", { className: "row2 wpButtons" }, b);
      })());
  }

  /**
   * How it behaves (over what its item schema says, as the game's taunt attributes would set it): press and hold or once, how long it
   * lasts at the least, and moving while taunting. Kept for the taunt; Play plays it so.
   */
  function behaviorView(t: ImportedTaunt): HTMLElement {
    const b: TauntBehavior = loadBehavior(t.name) ?? {};
    const set = (change: (x: TauntBehavior) => void) => { const now = loadBehavior(t.name) ?? {}; change(now); saveBehavior(t.name, now); render(); };
    const long = b.long ?? t.long;
    const kind = h("select", {});
    kind.add(new Option("Plays once", "once", false, !long));
    kind.add(new Option("Press and hold (loops until stopped)", "long", false, long));
    kind.onchange = () => set((x) => { x.long = kind.value === "long"; if (x.long === t.long) delete x.long; });
    const num = (value: number, step: string, onSet: (v: number) => void, title: string) => {
      const i = h("input", { className: "text tiFrame", type: "number", min: "0", step, value: String(value), title });
      i.onchange = () => { const v = Number(i.value); if (Number.isFinite(v) && v >= 0) onSet(v); };
      return i;
    };
    const minTime = num(b.minTime ?? t.minTime, "0.1", (v) => set((x) => { x.minTime = v; }), "Seconds it lasts at the least once stopped (taunt_min_time, 2 by default)");
    const move = b.move !== undefined ? b.move : t.move ? { speed: t.move.speed, turn: t.move.turn, moveAccel: 0, turnAccel: 0, forward: t.move.forward, ...(t.move as object) } : null;
    const moves = h("input", { type: "checkbox", checked: !!move });
    moves.onchange = () => set((x) => { x.move = moves.checked ? { speed: 100, turn: 70, moveAccel: 0, turnAccel: 0, forward: false } : null; });
    const field = (key: "speed" | "turn" | "moveAccel" | "turnAccel", step: string, title: string) =>
      num(move?.[key] ?? 0, step, (v) => set((x) => { x.move = { ...(move ?? { speed: 0, turn: 0, moveAccel: 0, turnAccel: 0, forward: false }), [key]: v }; }), title);
    const forward = h("input", { type: "checkbox", checked: !!move?.forward, disabled: !move });
    forward.onchange = () => set((x) => { x.move = { ...(move ?? { speed: 0, turn: 0, moveAccel: 0, turnAccel: 0, forward: false }), forward: forward.checked }; });
    const reset = h("button", { textContent: "Reset", title: "As its item schema has it", disabled: !Object.keys(b).length });
    reset.onclick = () => { const was = b.weapon; saveBehavior(t.name, null); if (was) host.refresh?.(); render(); };
    // what is in its hands: its prop, or a weapon (a weapon taunt)
    const hasProp = t.classes.some((c) => c.prop);
    const hands: TauntWeapon = b.weapon ?? (hasProp ? "prop" : "held");
    const weapon = h("select", { title: "What is in the hands while it plays: its prop, or (a weapon taunt) a weapon, which its weapon bone moves" });
    weapon.add(new Option(hasProp ? "Its prop" : "Its prop (it has none)", "prop", false, hands === "prop"));
    weapon.add(new Option("The weapon held before (weapon taunt)", "held", false, hands === "held"));
    weapon.add(new Option("Primary weapon (weapon taunt)", "primary", false, hands === "primary"));
    weapon.add(new Option("Secondary weapon (weapon taunt)", "secondary", false, hands === "secondary"));
    weapon.add(new Option("Melee weapon (weapon taunt)", "melee", false, hands === "melee"));
    weapon.onchange = () => { set((x) => { x.weapon = weapon.value as TauntWeapon; if (x.weapon === (hasProp ? "prop" : "held")) delete x.weapon; }); host.refresh?.(); };
    // everything set while editing it let go: its behavior and parts as they were when Edit was pressed
    const start = editStart;
    const revert = h("button", { textContent: "Revert changes", title: "Back to how it was when you pressed Edit (its behavior and its parts)", disabled: !start || sameEdits(start, editsOf(t.name)) });
    revert.onclick = () => { if (!start) return; const weaponBefore = loadBehavior(t.name)?.weapon; restoreEdits(t.name, start); if (weaponBefore !== start.behavior?.weapon) host.refresh?.(); render(); };
    const row = (label: string, ...c: Child[]) => h("div", { className: "cmpRow" }, h("label", { textContent: label }), ...c);
    return h("div", { className: "cmpSection tiSegs" },
      h("div", { className: "cmpHead", textContent: "Behavior" }),
      row("Kind", kind),
      row("In the hands", weapon),
      long ? row("Lasts at least", minTime, h("span", { className: "dim", textContent: " s" })) : null,
      h("label", { className: "cmpCheck" }, moves, " Moves while taunting (W/S move, A/D turn)"),
      move ? row("Speed", field("speed", "5", "Units per second (taunt_move_speed)"), h("span", { className: "dim", textContent: " u/s" })) : null,
      move ? row("Turn", field("turn", "5", "Degrees per second (taunt_turn_speed)"), h("span", { className: "dim", textContent: " °/s" })) : null,
      move ? row("Speed up", field("moveAccel", "0.1", "Seconds to full speed (taunt_move_acceleration_time)"), h("span", { className: "dim", textContent: " s" })) : null,
      move ? row("Turn up", field("turnAccel", "0.1", "Seconds to full turning speed (taunt_turn_acceleration_time)"), h("span", { className: "dim", textContent: " s" })) : null,
      move ? h("label", { className: "cmpCheck" }, forward, " Always forward (taunt_force_move_forward)") : null,
      h("div", { className: "row2 wpButtons" }, revert, reset));
  }

  /**
   * Particle systems of its own (what a maker's note asks of the game's developers: "pompson_impact_sparks, time scale 2, from frame 40,
   * on prop_bone_3"): each started at a frame of its animation, at an attachment or bone of the class model, as fast as asked. Kept with
   * its behavior; Play and Preview show them.
   */
  function particlesView(t: ImportedTaunt): HTMLElement {
    const list: TauntOwnParticle[] = loadBehavior(t.name)?.particles ?? [];
    const save = (next: TauntOwnParticle[]) => {
      const b = loadBehavior(t.name) ?? {};
      if (next.length) b.particles = next; else delete b.particles;
      saveBehavior(t.name, b);
      host.refreshFx?.();
      render();
    };
    const rows = list.map((p, i) => {
      const change = (patch: Partial<TauntOwnParticle>) => save(list.map((q, j) => (j === i ? { ...q, ...patch } : q)));
      const system = h("input", { className: "text", value: p.system, placeholder: "system", title: "The particle system's name (as in the game's .pcf files)" });
      system.onchange = () => change({ system: system.value.trim() });
      const frame = h("input", { className: "text tiFrame", type: "number", min: "0", step: "1", value: String(p.frame), title: "The frame of its animation it starts at" });
      frame.onchange = () => change({ frame: Math.max(0, Math.round(Number(frame.value) || 0)) });
      const scale = h("input", { className: "text tiFrame", type: "number", min: "0.05", step: "0.1", value: String(p.timeScale), title: "How fast it runs: 1 as made, 2 twice as fast" });
      scale.onchange = () => change({ timeScale: Math.max(0.05, Number(scale.value) || 1) });
      const at = h("input", { className: "text", value: p.at, placeholder: "origin", title: "An attachment or bone of the class model it is at (prop_bone_3...); empty: the character's feet" });
      at.onchange = () => change({ at: at.value.trim() });
      const follow = h("input", { type: "checkbox", checked: p.follow, title: "It moves with what it is at; off: it stays where it started" });
      follow.onchange = () => change({ follow: follow.checked });
      const del = h("button", { textContent: "✕", title: "Take it away" });
      del.onclick = () => save(list.filter((_, j) => j !== i));
      return h("div", { className: "tiParticle" },
        system,
        h("div", { className: "tiParticleRow" },
          h("label", { textContent: "Frame" }), frame,
          h("label", { textContent: "Speed" }), scale,
          h("label", { textContent: "At" }), at,
          h("label", { className: "cmpCheck", title: follow.title }, follow, " Follow"),
          del));
    });
    const add = h("button", { textContent: "Add particle" });
    add.onclick = () => save([...list, { system: "", frame: 0, timeScale: 1, at: "", follow: true }]);
    // a note's particle read into a row: the maker's words, as their friends write them
    const note = h("textarea", { className: "text tiNote", rows: 2, placeholder: "Paste a note: pompson_impact_sparks, time scale 2, starting at frame 40, connected to prop_bone_3" });
    const fromNote = h("button", { textContent: "Add from note", title: "Reads the system, frame, time scale and bone out of the note" });
    fromNote.onclick = () => {
      const found = note.value.split(/\n\s*\n|;/).map((part) => particleFromNote(part)).filter((p): p is TauntOwnParticle => !!p);
      if (!found.length) { say("No particle system in that note."); return; }
      save([...list, ...found]);
      say(`Added ${found.map((p) => p.system).join(", ")}.`);
    };
    return h("div", { className: "cmpSection tiSegs" },
      h("div", { className: "cmpHead", textContent: "Particles" }),
      h("div", { className: "dim hint", textContent: "Particle systems of its own, started at a frame of its animation (its frames as it was made), on an attachment or bone of the class model." }),
      ...rows,
      h("div", { className: "row2 wpButtons" }, add),
      note,
      h("div", { className: "row2 wpButtons" }, fromNote));
  }

  /** Frames of the animation known for a taunt and class (once compiled), by key. */
  const frameInfo = new Map<string, { frames: number; fps: number } | null>();
  /**
   * Its parts as frame ranges of its one animation (an intro, a loop, two flairs, an outro: see tauntSegments.ts), kept for the taunt and
   * class: Play then plays them as the game plays a taunt made of those scenes. Empty boxes: the part is not used.
   */
  function segmentsView(t: ImportedTaunt, cls: string): HTMLElement {
    const key = `${t.id}|${cls}`;
    if (!frameInfo.has(key) && host.frames) {
      frameInfo.set(key, null);
      void host.frames(t.id, cls).then((f) => { frameInfo.set(key, f); if (f && active) render(); }).catch(() => {});
    }
    const info = frameInfo.get(key) ?? null;
    const seg: TauntSegments = loadSegments(t.name, cls) ?? {};
    const problems: string[] = [];
    const rows = SEGMENT_NAMES.map((n) => {
      const r = seg[n];
      const box = (i: 0 | 1) => {
        const input = h("input", { className: "text tiFrame", type: "number", min: "0", step: "1", value: r ? String(r[i]) : "", placeholder: i ? "last" : "first" });
        input.onchange = () => {
          const now = loadSegments(t.name, cls) ?? {};
          const cur = now[n] ?? [NaN, NaN];
          const v = input.value.trim() === "" ? NaN : Math.max(0, Math.round(Number(input.value)));
          const next: [number, number] = i ? [cur[0], v] : [v, cur[1]];
          if (Number.isNaN(next[0]) && Number.isNaN(next[1])) delete now[n];
          else now[n] = [Number.isNaN(next[0]) ? (Number.isNaN(next[1]) ? 0 : next[1]) : next[0], Number.isNaN(next[1]) ? next[0] : next[1]];
          saveSegments(t.name, cls, now);
          render();
        };
        return input;
      };
      if (r && r[1] < r[0]) problems.push(`${SEGMENT_LABELS[n]} ends before it starts.`);
      if (r && info && r[1] >= info.frames) problems.push(`${SEGMENT_LABELS[n]} runs past the last frame (${info.frames - 1}).`);
      return h("div", { className: "tiSeg" }, h("label", { textContent: SEGMENT_LABELS[n] }), box(0), h("span", { className: "dim", textContent: "–" }), box(1));
    });
    if ((seg.flair1 || seg.flair2) && !seg.loop) problems.push("The flairs play from the loop: give it one.");
    if (seg.outro && !seg.loop) problems.push("Without a loop the taunt plays once and ends: the outro plays when it is stopped before that.");
    const clear = h("button", { textContent: "Clear", title: "Play it as its scene has it", disabled: !Object.keys(seg).length });
    clear.onclick = () => { saveSegments(t.name, cls, null); render(); };
    const about = info ? `${info.frames} frames (0–${info.frames - 1}) at ${info.fps} fps.` : "Its frames are known once it is compiled (Preview).";
    return h("div", { className: "cmpSection tiSegs" },
      h("div", { className: "cmpHead", textContent: `Parts (${host.classLabel(cls)})` }),
      h("div", { className: "dim hint", textContent: `Frames of its animation, first and last. In Play: the intro runs into the loop until G stops it, then the outro; the attack plays Flair 1, the alt-fire Flair 2, each back to the loop. ${about}` }),
      ...rows,
      problems.length ? h("ul", { className: "tiProblems" }, ...problems.map((p) => h("li", { textContent: p }))) : null,
      h("div", { className: "row2 wpButtons" }, clear));
  }

  function render() {
    const t = taunts.find((x) => x.id === selectedId);
    const note = status ? h("div", { className: `cmpStatus${statusError ? " err" : ""}`, textContent: status, role: "status" }) : null;
    element.replaceChildren(...[listView(), note, t ? detailView(t) : null].filter((x): x is HTMLElement => !!x));
  }

  return {
    element,
    async show() { active = true; render(); await reload().catch((err) => say(String(err), true)); },
    hide() { active = false; },
    get active() { return active; },
    render,
  };
}
