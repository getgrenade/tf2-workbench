/**
 * The compiler's Taunt side: a taunt the game's workshop importer built (its .zip: the animation's DMX and QCI, its scenes, sounds and prop)
 * brought in and tried as the game plays it. The zip is mounted read-only for the session, its animation compiled with TF2's own
 * studiomdl (see workshop.rs), its scenes read as the item test reads them; then it is played on a character of each of its classes, in the
 * Animation panel or in Play mode, where it plays as a retail taunt does (its loop, its outro, its remapped buttons, its movement, its
 * sounds), on the map loaded or one picked here.
 */
import { FILE_DROP_EVENT, type FileDropDetail } from "../fileDrop";
import type { TauntOwnParticle } from "../viewer/tauntSegments";
import { editsOf, loadBehavior, loadSegments, restoreEdits, sameEdits, saveBehavior, saveSegments, SEGMENT_LABELS, SEGMENT_NAMES, type TauntBehavior, type TauntEdits, type TauntPartner, type TauntSegments, type TauntWeapon } from "../viewer/tauntSegments";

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
  /** Its backpack icon (a data URL), when it has one. */
  icon: string | null;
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
  /** Every particle system of the game, with its .pcf file, by name. */
  particleSystems?(): Promise<[string, string][]>;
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
  const element = h("div", { className: "cmpWarPaint cmpTaunt" });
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
    say("Importing…");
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
    say("Compiling…");
    if (what === "play") await host.play(t.id, cls, map);
    else await host.preview(t.id, cls);
    say(what === "play" ? "G stops it, Esc leaves Play mode." : "");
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
      const sub = [t.zip ? `${t.zip}.zip` : null, t.problems.length ? `⚠ ${t.problems.length}` : null].filter(Boolean).join(" · ");
      const icons = t.classes.map((c) => host.classIcon(c.cls) ? h("img", { src: host.classIcon(c.cls), alt: host.classLabel(c.cls), title: host.classLabel(c.cls), draggable: false }) : h("span", { textContent: host.classLabel(c.cls) }));
      const canPlay = t.classes.some((c) => c.found);
      const preview = h("button", { textContent: "Play", title: "Play it here", disabled: busy || !canPlay });
      preview.onclick = () => void tryIt(t, "preview");
      const edit = h("button", { textContent: editingId === t.id ? "Done" : "Edit", className: editingId === t.id ? "on" : "", title: "Edit behavior, particles and parts", disabled: busy });
      edit.onclick = () => {
        if (editingId === t.id) { editingId = null; render(); return; }
        editingId = t.id; selectedId = t.id; editStart = editsOf(t.name); browsing = null;
        if (!t.classes.some((c) => c.cls === selectedClass)) selectedClass = t.classes.find((c) => c.found)?.cls ?? t.classes[0]?.cls ?? null;
        if (selectedClass) host.showClass(selectedClass);
        render();
      };
      const more: Child[] = [edit];
      if (t.zip && host.reveal) { const b = h("button", { textContent: "Show zip", title: "Show in folder" }); b.onclick = () => host.reveal!(t.zip!); more.push(b); }
      if (t.zip) {
        const remove = h("button", { textContent: "Delete", title: "Delete its zip", disabled: busy });
        remove.onclick = () => void run(async () => { if (await host.remove(t.zip!, t.displayName)) { if (selectedId === t.id) selectedId = null; await reload(); say(`Deleted ${t.displayName}.`); } });
        more.push(remove);
      }
      const text = h("div", { className: "wpRowText", title: "Details" }, h("span", { className: "wpRowName", textContent: t.displayName }), h("span", { className: "dim tiRowSub" }, h("span", { className: "tiRowClasses" }, ...icons), sub));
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
    const importBtn = h("button", { className: "primary", textContent: "Import…", title: "Import a taunt zip (or drop one here)", disabled: busy });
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
        taunts.length ? h("div", { className: "cmpRow tiFind" }, h("label", { textContent: "Find" }), h("div", { className: "wpBaseFind" }, find, sort)) : null,
        rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: taunts.length ? "None match." : "None yet." })));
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
    const mapSel = h("select", { title: "Map for Play mode" });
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
      h("div", { className: "tiHeader" },
        t.icon ? h("img", { className: "tiIcon", src: t.icon, alt: "", draggable: false }) : h("div", { className: "tiIcon none" }),
        h("div", { className: "tiHeaderText" }, h("div", { className: "cmpHead", textContent: t.displayName }), h("div", { className: "tiClasses" }, ...chips))),
      h("div", { className: "cmpRow" }, h("label", { textContent: "Team" }), h("div", { className: "wpTeams", role: "group" }, teamBtn(0, "RED"), teamBtn(1, "BLU"))),
      t.problems.length ? h("ul", { className: "tiProblems" }, ...t.problems.map((p) => h("li", { textContent: p }))) : null,
      details(t, c),
      editingId === t.id ? behaviorView(t) : null,
      editingId === t.id ? particlesView(t) : null,
      editingId === t.id && c ? segmentsView(t, c.cls) : null,
      editingId === t.id ? null : (() => { const b = h("button", { textContent: "Edit…" }); b.onclick = () => { editingId = t.id; editStart = editsOf(t.name); render(); }; return h("div", { className: "row2 wpButtons" }, b); })(),
      h("div", { className: "cmpRow tiPlayRow" }, h("label", { textContent: "Map" }), mapSel),
      // (Play mode: walking around and taunting as in the game, on the map picked; only when asked for)
      (() => {
        const b = h("button", { textContent: "Try in Play mode", title: "G stops it, attack plays flairs, Esc leaves", disabled: busy || !t.classes.some((x) => x.found) });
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
    const reset = h("button", { textContent: "Reset", title: "Back to its schema's", disabled: !Object.keys(b).length });
    reset.onclick = () => { const was = b.weapon; saveBehavior(t.name, null); if (was) host.refresh?.(); render(); };
    // what is in its hands: its prop, or a weapon (a weapon taunt)
    const hasProp = t.classes.some((c) => c.prop);
    const hands: TauntWeapon = b.weapon ?? (hasProp ? "prop" : "held");
    const weapon = h("select", {});
    weapon.add(new Option(hasProp ? "Its prop" : "Its prop (it has none)", "prop", false, hands === "prop"));
    weapon.add(new Option("The weapon held before (weapon taunt)", "held", false, hands === "held"));
    weapon.add(new Option("Primary weapon (weapon taunt)", "primary", false, hands === "primary"));
    weapon.add(new Option("Secondary weapon (weapon taunt)", "secondary", false, hands === "secondary"));
    weapon.add(new Option("Melee weapon (weapon taunt)", "melee", false, hands === "melee"));
    weapon.onchange = () => { set((x) => { x.weapon = weapon.value as TauntWeapon; if (x.weapon === (hasProp ? "prop" : "held")) delete x.weapon; }); host.refresh?.(); };
    // everything set while editing it let go: its behavior and parts as they were when Edit was pressed
    const start = editStart;
    const revert = h("button", { textContent: "Revert changes", title: "Undo changes since Edit", disabled: !start || sameEdits(start, editsOf(t.name)) });
    revert.onclick = () => { if (!start) return; const weaponBefore = loadBehavior(t.name)?.weapon; restoreEdits(t.name, start); if (weaponBefore !== start.behavior?.weapon) host.refresh?.(); render(); };
    const row = (label: string, ...c: Child[]) => h("div", { className: "cmpRow" }, h("label", { textContent: label }), ...c);
    const className = (c: string) => c.charAt(0).toUpperCase() + c.slice(1);
    // its prop on each class that has one: off on a class, that class plays it with no prop (as the game does a taunt with none)
    const propClasses = t.classes.filter((c) => c.prop).map((c) => c.cls);
    const propChecks = hands === "prop" && propClasses.length > 1 ? h("div", { className: "tiPropClasses" }, ...propClasses.map((c) => {
      const box = h("input", { type: "checkbox", checked: !(b.noProp ?? []).includes(c) });
      box.onchange = () => {
        set((x) => {
          const off = new Set(x.noProp ?? []);
          if (box.checked) off.delete(c); else off.add(c);
          if (off.size) x.noProp = [...off]; else delete x.noProp;
        });
        host.refresh?.();
      };
      return h("label", { className: "cmpCheck", title: `Its prop in the ${className(c)}'s hands (off: he plays it with no prop, the weapon held instead)` }, box, ` ${className(c)}`);
    })) : null;
    // a partner taunt: another character next to the one taunting joins in
    const partner: TauntPartner | undefined = b.partner;
    const isPartner = h("input", { type: "checkbox", checked: !!partner });
    isPartner.onchange = () => set((x) => { if (isPartner.checked) x.partner = { forward: 60, right: 0 }; else delete x.partner; });
    const setPartner = (change: (p: TauntPartner) => void) => set((x) => { const p = { ...(x.partner ?? { forward: 60, right: 0 }) }; change(p); x.partner = p; });
    const sep = (key: "forward" | "right", title: string) => {
      const i = h("input", { className: "text tiFrame", type: "number", step: "1", value: String(partner?.[key] ?? 0), title });
      i.onchange = () => { const v = Number(i.value); if (Number.isFinite(v)) setPartner((p) => { p[key] = v; }); };
      return i;
    };
    const receiverRows = partner ? t.classes.filter((c) => c.found).map((c) => {
      const i = h("input", { className: "text", value: partner.receiver?.[c.cls] ?? "", placeholder: c.sequence ? `${c.sequence} (the same)` : "the same sequence", spellcheck: false, title: `The sequence the ${className(c.cls)} plays as the partner (empty: the same one as the one taunting)` });
      i.onchange = () => setPartner((p) => {
        const r = { ...(p.receiver ?? {}) };
        if (i.value.trim()) r[c.cls] = i.value.trim(); else delete r[c.cls];
        if (Object.keys(r).length) p.receiver = r; else delete p.receiver;
      });
      return row(`Partner ${className(c.cls)}`, i);
    }) : [];
    return h("div", { className: "cmpSection tiSegs" },
      h("div", { className: "cmpHead", textContent: "Behavior" }),
      row("Kind", kind),
      row("In the hands", weapon),
      propChecks ? row("Prop on", propChecks) : null,
      h("label", { className: "cmpCheck", title: "Played next to another character (within 150 units), that one joins in: put in front of him, facing him, playing it too" }, isPartner, " Partner taunt (another character next to him joins in)"),
      partner ? row("Partner at", sep("forward", "Units in front of the one taunting (taunt_separation_forward_distance)"), h("span", { className: "dim", textContent: " ahead " }), sep("right", "Units to his right (taunt_separation_right_distance)"), h("span", { className: "dim", textContent: " right" })) : null,
      ...receiverRows,
      long ? row("Lasts at least", minTime, h("span", { className: "dim", textContent: " s" })) : null,
      h("label", { className: "cmpCheck" }, moves, " Moves while taunting (W/S move, A/D turn)"),
      move ? row("Speed", field("speed", "5", "Units per second (taunt_move_speed)"), h("span", { className: "dim", textContent: " u/s" })) : null,
      move ? row("Turn", field("turn", "5", "Degrees per second (taunt_turn_speed)"), h("span", { className: "dim", textContent: " °/s" })) : null,
      move ? row("Speed up", field("moveAccel", "0.1", "Seconds to full speed (taunt_move_acceleration_time)"), h("span", { className: "dim", textContent: " s" })) : null,
      move ? row("Turn up", field("turnAccel", "0.1", "Seconds to full turning speed (taunt_turn_acceleration_time)"), h("span", { className: "dim", textContent: " s" })) : null,
      move ? h("label", { className: "cmpCheck" }, forward, " Always forward (taunt_force_move_forward)") : null,
      h("div", { className: "row2 wpButtons" }, revert, reset));
  }

  /** The game's particle systems (name, .pcf), read once when the Particles box is first opened; a lower-case set of the names. */
  let systems: [string, string][] | null = null;
  let systemSet: Set<string> | null = null;
  let systemsAsked = false;
  const askSystems = () => {
    if (systemsAsked || !host.particleSystems) return;
    systemsAsked = true;
    void host.particleSystems().then((list) => {
      systems = list;
      systemSet = new Set(list.map(([n]) => n.toLowerCase()));
      // (one list of the names for every system box to complete from)
      let dl = document.getElementById("tiParticleNames") as HTMLDataListElement | null;
      if (!dl) { dl = h("datalist", { id: "tiParticleNames" }); document.body.append(dl); }
      dl.replaceChildren(...list.map(([n]) => h("option", { value: n })));
      if (active) render();
    }).catch(() => { systemsAsked = false; });
  };
  /** The names closest to a name that is not a system (a typo: pompson_impact_sparks → pomson_impact_sparks01). */
  const near = new Map<string, string[]>();
  function closest(name: string): string[] {
    const key = name.toLowerCase();
    const known = near.get(key);
    if (known) return known;
    const dist = (a: string, b: string) => {
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
      }
      return prev[b.length];
    };
    const out = (systems ?? [])
      .map(([n]) => [n, dist(key, n.toLowerCase())] as const)
      .filter(([n, d]) => d <= Math.max(3, Math.floor(key.length / 3)) || n.toLowerCase().includes(key))
      .sort((a, b) => a[1] - b[1]).slice(0, 3).map(([n]) => n);
    near.set(key, out);
    return out;
  }
  /** The row whose system is being picked from the list, and the list's search and file. */
  let browsing: number | null = null;
  let browseQuery = "";
  let browseFile = "";
  let focusBrowse = false;
  let particlesOpen = (() => { try { return localStorage.getItem("tf2workbench.tauntParticlesOpen") === "1"; } catch { return false; } })();

  /** A searchable list of the game's particle systems (by name, and by .pcf file); a click picks one. */
  function browser(pick: (system: string) => void): HTMLElement {
    const box = h("div", { className: "tiBrowse" });
    if (!systems) { box.append(h("div", { className: "dim", textContent: "Reading the game's particles…" })); return box; }
    const all = systems;
    const files = [...new Set(all.map(([, f]) => f))].sort();
    const find = h("input", { className: "text", type: "search", value: browseQuery, placeholder: "Search particles", spellcheck: false });
    const file = h("select", {});
    file.add(new Option("All files", ""));
    for (const f of files) file.add(new Option(f.replace(/^particles\//, ""), f, false, f === browseFile));
    const list = h("div", { className: "tiBrowseList" });
    const fill = () => {
      const q = browseQuery.toLowerCase().trim();
      const shown = all.filter(([n, f]) => (!browseFile || f === browseFile) && (!q || n.toLowerCase().includes(q)));
      list.replaceChildren(...shown.slice(0, 300).map(([n, f]) => {
        const b = h("button", { type: "button", className: "tiBrowseItem", title: f }, h("span", { textContent: n }), h("span", { className: "dim", textContent: f.replace(/^particles\//, "") }));
        b.onclick = () => pick(n);
        return b;
      }), ...(shown.length > 300 ? [h("div", { className: "dim", textContent: `${shown.length - 300} more: narrow the search.` })] : shown.length ? [] : [h("div", { className: "dim", textContent: "None match." })]));
    };
    find.oninput = () => { browseQuery = find.value; fill(); };
    file.onchange = () => { browseFile = file.value; fill(); };
    fill();
    box.append(h("div", { className: "tiBrowseHead" }, find, file), list);
    if (focusBrowse) { focusBrowse = false; queueMicrotask(() => find.focus()); }
    return box;
  }

  /** Its own particle systems: each started at a frame of its animation, at a bone or attachment of the class model (prop_bone_3...). */
  function particlesView(t: ImportedTaunt): HTMLElement {
    const list: TauntOwnParticle[] = loadBehavior(t.name)?.particles ?? [];
    if (particlesOpen) askSystems();
    const save = (next: TauntOwnParticle[]) => {
      const b = loadBehavior(t.name) ?? {};
      if (next.length) b.particles = next; else delete b.particles;
      saveBehavior(t.name, b);
      host.refreshFx?.();
      render();
    };
    const rows = list.map((p, i) => {
      const change = (patch: Partial<TauntOwnParticle>) => save(list.map((q, j) => (j === i ? { ...q, ...patch } : q)));
      const system = h("input", { className: "text", value: p.system, placeholder: "Particle system", spellcheck: false });
      system.setAttribute("list", "tiParticleNames");
      system.onchange = () => change({ system: system.value.trim() });
      const browse = h("button", { type: "button", textContent: browsing === i ? "Close" : "Browse…", className: browsing === i ? "on" : "" });
      browse.onclick = () => { browsing = browsing === i ? null : i; focusBrowse = browsing !== null; askSystems(); render(); };
      const frame = h("input", { className: "text tiFrame", type: "number", min: "0", step: "1", value: String(p.frame), title: "Start frame" });
      frame.onchange = () => change({ frame: Math.max(0, Math.round(Number(frame.value) || 0)) });
      const scale = h("input", { className: "text tiFrame", type: "number", min: "0.05", step: "0.1", value: String(p.timeScale), title: "Time scale" });
      scale.onchange = () => change({ timeScale: Math.max(0.05, Number(scale.value) || 1) });
      const at = h("input", { className: "text", value: p.at, placeholder: "origin", spellcheck: false, title: "Bone or attachment (empty: the feet)" });
      at.setAttribute("list", "tiParticleBones");
      at.onchange = () => change({ at: at.value.trim() });
      const follow = h("input", { type: "checkbox", checked: p.follow, title: "Moves with its bone" });
      follow.onchange = () => change({ follow: follow.checked });
      const del = h("button", { textContent: "✕", title: "Remove" });
      del.onclick = () => { if (browsing === i) browsing = null; save(list.filter((_, j) => j !== i)); };
      // a name the game has no system of plays nothing: say so, with the closest ones
      const name = p.system.trim();
      let warn: HTMLElement | null = null;
      if (name && systemSet && !systemSet.has(name.toLowerCase())) {
        const like = closest(name);
        warn = h("div", { className: "tiWarn" }, h("span", { textContent: like.length ? "No such particle. Did you mean " : "No such particle in the game." }),
          ...like.flatMap((n, k) => { const b = h("button", { type: "button", className: "link", textContent: n }); b.onclick = () => change({ system: n }); return [k ? ", " : "", b]; }),
          like.length ? "?" : "");
      }
      return h("div", { className: "tiParticle" },
        h("div", { className: "tiParticleRow" }, system, browse, del),
        warn,
        browsing === i ? browser((n) => { browsing = null; change({ system: n }); }) : null,
        h("div", { className: "tiParticleRow" },
          h("label", { textContent: "Frame" }), frame,
          h("label", { textContent: "Speed" }), scale,
          h("label", { textContent: "At" }), at,
          h("label", { className: "cmpCheck", title: follow.title }, follow, " Follow")));
    });
    const add = h("button", { textContent: "Add particle" });
    add.onclick = () => { browsing = list.length; focusBrowse = true; askSystems(); save([...list, { system: "", frame: 0, timeScale: 1, at: "", follow: true }]); };
    // (the class models' prop bones, which a taunt's prop rides)
    if (!document.getElementById("tiParticleBones")) document.body.append(h("datalist", { id: "tiParticleBones" }, ...["prop_bone", ...[1, 2, 3, 4, 5, 6].map((n) => `prop_bone_${n}`)].map((v) => h("option", { value: v }))));
    const box = h("details", { className: "wpBox tiFold", open: particlesOpen });
    box.ontoggle = () => { if (box.open === particlesOpen) return; particlesOpen = box.open; try { localStorage.setItem("tf2workbench.tauntParticlesOpen", particlesOpen ? "1" : "0"); } catch { /* not kept */ } if (particlesOpen) askSystems(); };
    box.append(
      h("summary", { className: "wpBoxHead" }, h("span", { className: "wpBoxTitle", textContent: "Particles" }), h("span", { className: "wpBoxCount", textContent: String(list.length) })),
      h("div", { className: "wpBoxBody" }, ...rows, h("div", { className: "row2 wpButtons" }, add)));
    return box;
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
    const about = info ? `${info.frames} frames (0–${info.frames - 1}), ${info.fps} fps` : "Play it once to see its frames.";
    return h("div", { className: "cmpSection tiSegs" },
      h("div", { className: "cmpHead", textContent: `Parts (${host.classLabel(cls)})` }),
      h("div", { className: "dim hint", textContent: about }),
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
