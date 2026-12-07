/**
 * The compiler's Taunt side: a taunt the game's workshop importer built (its .zip: the animation's DMX and QCI, its scenes, sounds and prop)
 * brought in and tried as the game plays it. The zip is mounted read-only for the session, its animation compiled with TF2's own
 * studiomdl (see workshop.rs), its scenes read as the item test reads them; then it is played on a character of each of its classes, in the
 * Animation panel or in Play mode, where it plays as a retail taunt does (its loop, its outro, its remapped buttons, its movement, its
 * sounds), on the map loaded or one picked here.
 */
import { FILE_DROP_EVENT, type FileDropDetail } from "../fileDrop";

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
  /** The zip it came from (its file name), when known. */
  zip: string | null;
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
  /** Mounts zips and says which taunts they brought (with what is wrong with each). */
  importZips(paths: string[]): Promise<{ taunts: ImportedTaunt[]; message: string }>;
  /** The workshop taunts mounted now (the importer's own folder's and the ones brought in). */
  list(): Promise<ImportedTaunt[]>;
  classIcon(cls: string): string;
  classLabel(cls: string): string;
  maps(): Promise<string[]>;
  currentMap(): string | null;
  /** Puts the taunt on a character of the class and plays it in the Animation panel. */
  preview(id: number, cls: string): Promise<void>;
  /** As preview, then into Play mode (on `map` when one is given) and the taunt started, as G and a pick would. */
  play(id: number, cls: string, map: string | null): Promise<void>;
}

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string; title?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c) el.append(c);
  return el;
}

const seconds = (s: number) => `${s.toFixed(2)} s`;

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
  let active = false;

  const say = (text: string, error = false) => { status = text; statusError = error; render(); };

  async function reload() {
    taunts = await host.list();
    if (selectedId !== null && !taunts.some((t) => t.id === selectedId)) selectedId = null;
    selectedId ??= taunts[0]?.id ?? null;
    const t = taunts.find((x) => x.id === selectedId);
    if (t && !t.classes.some((c) => c.cls === selectedClass)) selectedClass = t.classes[0]?.cls ?? null;
    if (!maps.length) maps = await host.maps().catch(() => []);
    render();
  }

  async function bring(paths: string[]) {
    if (busy || !paths.length) return;
    busy = true;
    say(`Mounting ${paths.length === 1 ? paths[0].replace(/\\/g, "/").split("/").pop() : `${paths.length} zips`}…`);
    try {
      const r = await host.importZips(paths);
      busy = false;
      await reload();
      if (r.taunts[0]) { selectedId = r.taunts[0].id; selectedClass = r.taunts[0].classes[0]?.cls ?? null; }
      say(r.message, !r.taunts.length);
    } catch (err) {
      busy = false;
      say(`Could not mount the zip: ${String(err)}`, true);
    }
  }

  async function run(what: "preview" | "play") {
    const t = taunts.find((x) => x.id === selectedId);
    if (!t || !selectedClass || busy) return;
    busy = true;
    say(what === "play" ? `Compiling and starting “${t.displayName}” in Play mode…` : `Compiling “${t.displayName}” for the ${host.classLabel(selectedClass)}…`);
    try {
      if (what === "play") await host.play(t.id, selectedClass, map);
      else await host.preview(t.id, selectedClass);
      busy = false;
      say(what === "play" ? "Playing. G stops the taunt (its outro plays), the attack and the other buttons it remaps play its other scenes; Esc leaves Play mode." : "On the character, playing in the Animation panel.");
    } catch (err) {
      busy = false;
      say(String(err), true);
    }
  }

  function classCard(c: TauntClassCheck) {
    const on = c.cls === selectedClass;
    const b = h("button", { type: "button", className: `tiClass${on ? " on" : ""}${c.found ? "" : " bad"}`, title: c.found ? `The ${host.classLabel(c.cls)}'s scene: ${c.scene}` : `The ${host.classLabel(c.cls)}'s scene is missing from the zip (${c.scene ?? "none named"})` },
      h("img", { src: host.classIcon(c.cls), alt: "", draggable: false }), h("span", { textContent: host.classLabel(c.cls) }));
    b.onclick = () => { selectedClass = c.cls; render(); };
    return b;
  }

  function details(t: ImportedTaunt, c: TauntClassCheck | undefined) {
    const rows: [string, string][] = [];
    rows.push(["Kind", t.long ? `Press and hold (loops until stopped; lasts ${seconds(t.minTime)} at least)` : "Plays once"]);
    if (t.move) rows.push(["Moves", `${t.move.speed} units/s${t.move.forward ? ", always forward" : ""}, turns ${t.move.turn}°/s`]);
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

  function render() {
    const open = h("button", { type: "button", className: "primary", textContent: "Open taunt zip…", disabled: busy, title: "A taunt zip the game's workshop importer built (tf/workshop/import_source): mounted for this session, nothing is copied into the game" });
    open.onclick = () => void host.pickZips().then((p) => { if (p) void bring(p); });
    const drop = h("div", { className: "tiDrop", textContent: "…or drop one here" });
    // (files from the explorer: the window's drop handler gives this element their paths, see fileDrop.ts)
    drop.dataset.fileDrop = "";
    drop.addEventListener(FILE_DROP_EVENT, (ev) => void bring((ev as CustomEvent<FileDropDetail>).detail.paths.filter((p) => p.toLowerCase().endsWith(".zip"))));
    const intro = h("p", { className: "hint", textContent: "Try a taunt you built in the game's importer as it plays in the game: its loop, outro, buttons, movement, sounds and prop, in Play mode on a map." });

    const list = h("div", { className: "tiList" });
    if (!taunts.length) list.append(h("p", { className: "hint", textContent: "No taunt zips yet." }));
    for (const t of taunts) {
      const row = h("button", { type: "button", className: `tiTaunt${t.id === selectedId ? " on" : ""}${t.problems.length ? " warn" : ""}`, title: t.zip ?? t.name },
        h("span", { className: "tiName", textContent: t.displayName }),
        h("span", { className: "tiSub", textContent: t.classes.map((c) => host.classLabel(c.cls)).join(", ") }));
      row.onclick = () => { selectedId = t.id; selectedClass = t.classes[0]?.cls ?? null; render(); };
      list.append(row);
    }

    const t = taunts.find((x) => x.id === selectedId);
    const c = t?.classes.find((x) => x.cls === selectedClass);
    const body: Child[] = [];
    if (t) {
      body.push(h("h4", { textContent: t.displayName }));
      body.push(h("div", { className: "tiClasses" }, ...t.classes.map((x) => classCard(x))));
      if (t.problems.length) body.push(h("ul", { className: "tiProblems" }, ...t.problems.map((p) => h("li", { textContent: p }))));
      body.push(details(t, c));
      const mapSel = h("select", { title: "The map to play it on (the one loaded stays when none is picked)" });
      mapSel.append(h("option", { value: "", textContent: host.currentMap() ? `This map (${host.currentMap()})` : "No map (the studio)" }));
      for (const m of maps) mapSel.append(h("option", { value: m, textContent: m, selected: m === map }));
      mapSel.onchange = () => { map = mapSel.value || null; };
      const preview = h("button", { type: "button", textContent: "Preview", disabled: busy || !c?.found, title: "On a character of this class, in the Animation panel" });
      preview.onclick = () => void run("preview");
      const play = h("button", { type: "button", className: "primary", textContent: "Play in game", disabled: busy || !c?.found, title: "Into Play mode with it, and taunt: as in the game" });
      play.onclick = () => void run("play");
      body.push(h("div", { className: "tiRun" }, h("label", { className: "tiMap" }, "Map ", mapSel), preview, play));
    }
    const note = status ? h("p", { className: `tiStatus${statusError ? " error" : ""}`, textContent: status, role: "status" }) : null;
    element.replaceChildren(...[h("div", { className: "tiHead" }, open, drop), intro, note, list, ...body].filter((x): x is HTMLElement => !!x && typeof x !== "string"));
  }

  return {
    element,
    async show() { active = true; render(); await reload().catch((err) => say(String(err), true)); },
    hide() { active = false; },
    get active() { return active; },
    render,
  };
}
