import { createAttachmentImporterUi, type AttachmentImporterHost } from "./attachmentImporterUi";
import { createTauntImporterUi, type TauntImporterHost } from "./tauntImporterUi";
import { createWarPaintCompilerUi, type WarPaintCompilerHost } from "./warPaintCompilerUi";
import { icon } from "../icons";
import type { MaterialData, ModelData } from "../viewer/payload";
import { BODYGROUPS, CLASS_EQUIP_REGIONS, EQUIP_REGIONS, PREFABS, TRIANGLE_BUDGET, CompilerSession, blankMaterial, type CompilerMaterial, type SessionIo } from "./session";
import { ENVMAPS, LIGHTWARPS, type MaterialSettings } from "./vmt";
import type { ItemBuildRequest, PropBuildRequest } from "../api";
import { makeBuildRequest } from "./request";
import { accordify } from "../accordion";
import { showContextMenu } from "../viewer/contextMenu";
import { parseImportSession } from "./importSession";
import { defaultJiggle, type JiggleSetup } from "./jiggleBones";
import { aimTurn, turnMatrix, type BoneTurn } from "./boneAxes";
import type { PreviewBone } from "./preview";
import { createProxyEditor } from "./proxyUi";
import { createPropCompilerUi } from "./propCompilerUi";
import { endAligned } from "../pathInput";
import { FILE_DROP_EVENT, type FileDropDetail } from "../fileDrop";
import { acceptedPath } from "../filePaths";
import * as THREE from "three";
import { VISDEV_DEFAULTS, copyVisDev, type VisDevFill, type VisDevSettings } from "../viewer/visDev";
import { stopsEditor } from "../viewer/gradientBar";

/** What the viewer is asked to show of the item: a cosmetic for the selected character and the materials it refers to. */
export interface PreviewApplication {
  /** What the item is called and the class it is shown for: the viewer lists it as a temporary item while the Compiler tab is closed. */
  name: string;
  cls: string;
  data: ModelData;
  materials: Map<string, MaterialData>;
  /** The body groups of the class the item hides (name -> 1), like the ones a cosmetic's schema entry names. */
  bodygroups: Record<string, number>;
  /** A material of it takes paint (its Paintable switch): the viewer lets it be painted like a cosmetic. */
  paintable: boolean;
}

/** What the compiler needs of the viewer it sits in. */
export interface CompilerHost {
  root: HTMLElement;
  /** The panel that slides out over the 3D view beside the left panel: the item's materials. */
  flyout: HTMLElement;
  io: SessionIo;
  /** The selected character: its class folder name ("sniper", "demo"), team and loaded model. */
  selection(): { cls: string; team: number; lod: number; model: ModelData | null } | null;
  /** The classes of the game, in the order of the viewer's class buttons, with the icon of each when it has been loaded. */
  classes(): { id: string; label: string; icon: string }[];
  /** Changes the selected character's class (the item then shows that class's model). */
  selectClass(cls: string): void;
  /** Puts the selected character on a team (0 RED, 1 BLU): the item shows that skin. */
  setTeam(team: number): void;
  /** Shows the selected character, and the item, at a level of detail. */
  setLod(lod: number): void;
  /** Asks for an importer session file (the open dialog, starting in the importer's folder) and returns its text; null when none is chosen. */
  openSession(): Promise<string | null>;
  /** Draws the axes, length and constraints of a bone of the item on the character (null: nothing). */
  setBoneHelper(helper: { bone: string; setup: JiggleSetup | null } | null): void;
  /**
   * A rotation gizmo on a bone of the item that turns the bone's own axes: `turn` is the bone's turn when a drag begins, `onTurn` gets the
   * whole turn (degrees) while it is dragged and `onEnd` says the drag is over. Null takes it away.
   */
  setBoneGizmo(gizmo: { bone: string; turn: () => BoneTurn; onTurn: (turn: BoneTurn) => void; onEnd: () => void } | null): void;
  /** Opens the item alone in a scene of its own, framed square for its backpack icon. */
  openIconStudio(): void;
  setPreview(preview: PreviewApplication | null): void;
  /** The vis dev look of the item (gradient, occlusion, edges and creases made from its geometry) and a change to it. */
  visDev(): VisDevSettings;
  setVisDev(settings: VisDevSettings): void;
  /** The open dialog for a source file; the chosen path, or null. */
  pick(kind: "fbx" | "tga" | "smd", current: string): Promise<string | null>;
  /** Game textures (paths under materials, without folder and extension) whose path contains a text: for the light ramp, reflection and phong warp boxes. */
  searchTextures?(query: string): Promise<string[]>;
  /** The open dialog for a folder (where a prop is written to). Props are of the desktop program only. */
  pickFolder?(current: string): Promise<string | null>;
  /** Shows the prop being compiled in the scene (null takes it away). */
  setPropPreview?(preview: { data: ModelData; materials: Map<string, MaterialData> } | null): void;
  /** Builds the prop into its folder. */
  buildProp?(request: PropBuildRequest): Promise<{ ok: boolean; message: string; path?: string }>;
  /** The War paint side: your own war paints (see warPaintCompilerUi.ts). */
  warPaint?: WarPaintCompilerHost;
  /** The Taunt side: a taunt zip from the game's importer, tried as the game plays it (see tauntImporterUi.ts). */
  taunt?: TauntImporterHost;
  /** The Attachment side: Festivizer replacements, offered under Attachment in the held weapon's options (see attachmentImporterUi.ts). */
  attachment?: AttachmentImporterHost;
  /** The text of a prop session file: the one at the path, or one chosen in the open dialog (null when none is). */
  openPropSession?(path?: string): Promise<string | null>;
  /** Builds the item on the native side and returns what to tell the artist (and the archive's path, to show it). */
  build(request: ItemBuildRequest): Promise<{ ok: boolean; message: string; path?: string }>;
  reveal?(path: string): void;
  /** Writes a copy of a model (`adjusted_<name>.fbx`, `temp_<name>_lod1.fbx`), or of a texture made smaller (`resized_<name>.tga`), beside the original. Desktop only. */
  writeModel?(path: string, bytes: Uint8Array): Promise<void>;
  /** Writes a model file again where it is (an existing .fbx: the armature node taken out of it). Desktop only. */
  rewriteModel?(path: string, bytes: Uint8Array): Promise<void>;
}

const STORAGE_KEY = "tf2workbench.compiler";

/** What the Smart fill switch does, for its tooltip: the naming the compiler looks for. */
const SMART_FILL_RULES = [
  "Picking a file fills the rest from the names of the files beside it:",
  "• Model LOD 0 (hat.fbx): the LODs are hat_lod1.fbx and hat_lod2.fbx (or lod0, lod1, lod2 in the names).",
  "• A model named for a class (sniper_hat.fbx; also scout, soldier, demo or demoman, medic, heavy, pyro, spy, engineer or engie): the other classes' models with the same name (heavy_hat.fbx, spy_hat.fbx...) and their LODs.",
  "• Diffuse texture (hat_diffuse.tga): the normal (hat_normal.tga) and the exponent (hat_expmask.tga).",
  "• A model in a folder named mesh with a folder named texture (or textures) beside it: each material's diffuse texture is the .tga in it named after the material.",
  "Files you picked by hand are never replaced. Switch it off to fill everything yourself.",
].join("\n");

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string; title?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c) el.append(c);
  return el;
}

function appendAll(parent: ParentNode, ...children: Child[]) { for (const c of children) if (c) parent.append(c); }

export function createCompilerUi(host: CompilerHost) {
  const session = new CompilerSession(host.io);
  if (import.meta.env.DEV) (window as unknown as { __compilerSession: unknown }).__compilerSession = session;
  let active = false;
  let loaded = false;
  let timer = 0;
  let poll = 0;
  let building = false;
  let status = "";
  let builtPath = "";
  /** An archive of this name exists and the artist was told; the next Build replaces it. */
  let customBones: string[] = [];
  /** The item's own bones from the last preview (the bones of the model the class does not have), and the one being set up. */
  let itemBones: PreviewBone[] = [];
  let selectedBone = "";
  /** Whether the selected bone has its rotation gizmo in the view: off until asked, so dragging the view cannot turn a bone by mistake. */
  let turnWithGizmo = false;
  /** What the materials panel shows: one of the (at most two) materials, or the jiggle bones. Remembered. */
  type FlyoutTab = "material0" | "material1" | "bones" | "visdev";
  let flyoutTab: FlyoutTab = "material0";
  try {
    const saved = localStorage.getItem("tf2workbench.compilerFlyoutTab");
    if (saved === "bones" || saved === "material1" || saved === "visdev") flyoutTab = saved;
  } catch { /* the first material */ }
  /** A jiggle setup copied from a bone, to paste onto others. */
  let copiedJiggle: JiggleSetup | null = null;
  const root = host.root;
  const flyout = host.flyout;

  // the compiler builds cosmetics, and (in the desktop program) props: one switch at the top says which
  type Mode = "cosmetic" | "prop" | "warpaint" | "taunt" | "attachment";
  let mode: Mode = "cosmetic";
  const propsAvailable = !!host.pickFolder && !!host.setPropPreview && !!host.buildProp && !!host.openPropSession;
  const warPaintUi = host.warPaint ? createWarPaintCompilerUi(host.warPaint) : null;
  const tauntUi = host.taunt ? createTauntImporterUi(host.taunt) : null;
  const attachUi = host.attachment ? createAttachmentImporterUi(host.attachment) : null;
  try {
    const saved = localStorage.getItem("tf2workbench.compilerMode");
    if (propsAvailable && saved === "prop") mode = "prop";
    if (warPaintUi && saved === "warpaint") mode = "warpaint";
    if (tauntUi && saved === "taunt") mode = "taunt";
    if (attachUi && saved === "attachment") mode = "attachment";
  } catch { /* the cosmetic side */ }
  const propUi = propsAvailable
    ? createPropCompilerUi({ io: host.io, pick: (kind, current) => host.pick(kind, current), pickFolder: (current) => host.pickFolder!(current), setPreview: (p) => host.setPropPreview!(p), build: (request) => host.buildProp!(request), openSession: (path) => host.openPropSession!(path), reveal: host.reveal ? (path) => host.reveal!(path) : undefined })
    : null;
  /** The switch between the two sides, as the first thing of the panel. */
  function modeSwitch(): HTMLElement | null {
    if (!propsAvailable && !warPaintUi && !tauntUi && !attachUi) return null;
    const make = (value: Mode, text: string, title: string) => h("button", { textContent: text, title, className: mode === value ? "on" : "", onclick: () => setMode(value) });
    return h("div", { className: "cmpTabs cmpMode", role: "tablist" },
      make("cosmetic", "Cosmetic", "An item for a character: hats, glasses, shirts"),
      propsAvailable ? make("prop", "Prop", "A model for a map: a crate, a barrel, a lamp") : null,
      warPaintUi ? make("warpaint", "War Paint", "War Paints of your own: imported from other tools, or made from one of the game's with your own textures") : null,
      tauntUi ? make("taunt", "Taunt", "A taunt zip from the game's workshop importer, played as the game plays it: in Play mode, on a map") : null,
      attachUi ? make("attachment", "Attachment", "Weapon attachments of your own: Festivizer replacements, offered under Attachment in the held weapon's options") : null);
  }
  function setMode(next: Mode) {
    if (next === mode) return;
    mode = next;
    try { localStorage.setItem("tf2workbench.compilerMode", mode); } catch { /* not remembered */ }
    window.clearTimeout(timer);
    if (mode !== "prop") propUi?.hide();
    if (mode !== "warpaint") warPaintUi?.hide();
    if (mode !== "taunt") tauntUi?.hide();
    if (mode !== "attachment") attachUi?.hide();
    if (mode === "prop" || mode === "warpaint" || mode === "taunt" || mode === "attachment") {
      // the item comes off the character (and the prop comes into the scene)
      host.setPreview(null);
      host.setBoneHelper(null);
      host.setBoneGizmo(null);
      render();
      if (mode === "prop") void propUi?.show();
      else if (mode === "taunt") void tauntUi?.show();
      else if (mode === "attachment") void attachUi?.show();
      else void warPaintUi?.show();
    } else {
      render();
      schedule();
    }
  }
  /** The prop side: its own panel, and its materials in the panel over the view, as the cosmetic side has them. */
  function renderProp() {
    flyout.style.display = "";
    root.replaceChildren(...[modeSwitch(), propUi!.element].filter((c): c is HTMLElement => !!c));
    flyout.replaceChildren(propUi!.flyout);
    propUi!.render();
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) session.restore(JSON.parse(saved), host.selection()?.cls);
  } catch { /* a first run, or storage is not available */ }

  const save = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(session.toJSON())); } catch { /* the session just is not remembered */ } };

  // --- the pieces ---------------------------------------------------------------------------------------------------

  /** A file row: a label, the path, and buttons to browse for another and to clear it. */
  function fileRow(label: string, path: string, kind: "fbx" | "tga", set: (path: string) => void, note = "", problem = "", compact = false) {
    const input = h("input", { className: "text", type: "text", value: path, placeholder: kind === "fbx" ? "model (.fbx, .smd, .dmx)" : "texture (.tga)", spellcheck: false });
    input.onchange = () => set(input.value.trim());
    endAligned(input);
    const browse = h("button", { textContent: "…", title: `Choose a .${kind} file` });
    browse.onclick = async () => { const chosen = await host.pick(kind, path); if (chosen) set(chosen); };
    const clear = h("button", { textContent: "×", title: "Remove", disabled: !path });
    clear.onclick = () => set("");
    const row = h("div", { className: "cmpRow" },
      h("label", { textContent: label }), h("div", { className: "row2" }, input, browse, compact ? null : clear),
      note ? h("div", { className: "dim hint" + (problem ? " err" : ""), textContent: note }) : null);
    // a file dragged from the file explorer onto the row
    row.dataset.fileDrop = kind;
    row.addEventListener(FILE_DROP_EVENT, (e) => { const dropped = acceptedPath(kind, (e as CustomEvent<FileDropDetail>).detail.paths); if (dropped) set(dropped); });
    return row;
  }

  function checkbox(label: string, checked: boolean, change: (on: boolean) => void, title = "") {
    const input = h("input", { type: "checkbox", checked });
    input.onchange = () => change(input.checked);
    return h("label", { className: "cmpCheck", title }, input, ` ${label}`);
  }

  /** A small button that puts settings back to their defaults. */
  function resetButton(title: string, run: () => void) {
    const b = h("button", { type: "button", className: "cmpReset", title });
    b.setAttribute("aria-label", title);
    b.innerHTML = icon("rotateCcw");
    b.onclick = run;
    return b;
  }

  /**
   * A slider with a box to type the number in (which may go past the slider's end); the mouse wheel over either moves it, as every slider's
   * does (see sliderWheel.ts). Changes are not redrawn through `render`: that would rebuild the slider under the pointer in the middle of a drag.
   */
  function slider(label: string, value: number, min: number, max: number, step: number, change: (v: number) => void) {
    const decimals = (String(step).split(".")[1] ?? "").length;
    const range = h("input", { className: "ui-range", type: "range", min: String(min), max: String(max), step: String(step), value: String(value) });
    const box = h("input", { className: "ui-num", type: "number", min: String(min), step: String(step), value: value.toFixed(decimals) });
    range.oninput = () => { box.value = Number(range.value).toFixed(decimals); change(Number(range.value)); };
    box.onfocus = () => box.select();
    box.onchange = () => {
      const typed = Number(box.value);
      const v = Number.isFinite(typed) ? Math.max(min, typed) : Number(range.value);
      box.value = v.toFixed(decimals); range.value = String(v);
      change(v);
    };
    const controls = h("div", { className: "ui-val" }, range, box);
    return h("div", { className: "ui-prop" }, h("span", { className: "ui-key", textContent: label }), controls);
  }

  /** The Vis dev switch beside the team and LOD of the preview: on or off, and a right click (or the flyout tab) for its settings. */
  function visDevToggle() {
    const v = host.visDev();
    const b = h("button", { type: "button", className: "cmpVisDev" + (v.on ? " on" : ""), textContent: "Vis dev", title: "Shade the item as a first texturing pass would: darker underneath, occlusion, lighter edges and darker creases, all made from the model (no UVs). Right click for its settings." });
    b.onclick = () => { host.setVisDev({ ...host.visDev(), on: !host.visDev().on }); render(); };
    b.oncontextmenu = (event) => { event.preventDefault(); flyoutTab = "visdev"; try { localStorage.setItem("tf2workbench.compilerFlyoutTab", "visdev"); } catch { /* not remembered */ } render(); };
    return b;
  }

  /** Which stop of the vis dev fill's gradient is selected. */
  let visDevStop = 0;
  /** The flyout's Vis dev tab: its switch, the shading, the cavity and the fill. */
  function visDevSection() {
    const v = host.visDev();
    const set = (patch: Partial<VisDevSettings>) => host.setVisDev({ ...host.visDev(), ...patch });
    const reset = resetButton("Back to the default settings", () => { host.setVisDev({ ...copyVisDev(VISDEV_DEFAULTS), on: host.visDev().on }); visDevStop = 0; render(); });
    const head = (text: string) => h("div", { className: "cmpVisDevHead", textContent: text });
    const seg = <T extends string>(options: [T, string, string][], current: T, pick: (value: T) => void) => h("div", { className: "cmpSeg cmpVisDevSeg" }, ...options.map(([value, label, title]) => {
      const b = h("button", { type: "button", textContent: label, title, className: value === current ? "on" : "" });
      b.onclick = () => { pick(value); render(); };
      return b;
    }));
    const body = h("div", { className: "cmpVisDevBody" + (v.on ? "" : " off") },
      head("Shading"),
      slider("Gradient", v.gradient, 0, 1, 0.01, (x) => set({ gradient: x })),
      slider("Occlusion", v.ao, 0, 1, 0.01, (x) => set({ ao: x })),
      slider("AO distance", v.aoDistance, 0.5, 30, 0.5, (x) => set({ aoDistance: x })),
      head("Cavity"),
      slider("Ridge", v.ridge, 0, 1, 0.01, (x) => set({ ridge: x })),
      slider("Valley", v.valley, 0, 1, 0.01, (x) => set({ valley: x })),
      slider("Width (px)", v.cavityWidth, 0.5, 5, 0.1, (x) => set({ cavityWidth: x })),
      head("Fill"),
      seg<VisDevFill>([
        ["off", "Off", "The item's own colour"],
        ["colour", "Colour", "One colour over the whole item"],
        ["linear", "Linear", "A gradient across the item's bounds, the way the tilt and turn point"],
        ["radial", "Radial", "A gradient out from a point of the item"],
        ["normal", "Normal", "A gradient by the way the surface faces (the world space normal), as the shading gradient"],
      ], v.fill, (fill) => set({ fill })));
    if (v.fill !== "off") {
      body.append(
        slider("Amount", v.fillAmount, 0, 1, 0.01, (x) => set({ fillAmount: x })),
        h("div", { className: "ui-prop" }, h("span", { className: "ui-key", textContent: "Blend" }),
          seg<"replace" | "multiply">([["replace", "Replace", "The fill takes the colour's place"], ["multiply", "Multiply", "The fill tints the colour (the texture shows through)"]], v.fillMultiply ? "multiply" : "replace", (b) => set({ fillMultiply: b === "multiply" }))));
    }
    if (v.fill === "colour") {
      const pick = h("input", { type: "color", className: "cmpPicker", value: v.fillColour });
      pick.oninput = () => set({ fillColour: pick.value });
      body.append(h("div", { className: "ui-prop" }, h("span", { className: "ui-key", textContent: "Colour" }), pick));
    } else if (v.fill !== "off") {
      const stops = v.stops.map((x) => ({ ...x }));
      const editor = stopsEditor({
        stops, softness: () => host.visDev().softness, selected: visDevStop,
        commit: (_live, selected) => { visDevStop = selected; set({ stops: stops.map((x) => ({ ...x })) }); },
        render: () => render(),
      });
      body.append(h("div", { className: "cmpVisDevStops" }, ...editor.parts),
        slider("Softness", v.softness, 0, 1, 0.01, (x) => { set({ softness: x }); editor.drawBar(); }));
      if (v.fill === "radial") {
        body.append(
          slider("Centre X", v.cx, 0, 1, 0.01, (x) => set({ cx: x })),
          slider("Centre Y", v.cy, 0, 1, 0.01, (x) => set({ cy: x })),
          slider("Centre Z", v.cz, 0, 1, 0.01, (x) => set({ cz: x })),
          slider("Size", v.radius, 0.05, 2, 0.01, (x) => set({ radius: x })));
      } else {
        body.append(
          slider("Tilt", v.tilt, 0, 180, 1, (x) => set({ tilt: x })),
          slider("Turn", v.turn, 0, 360, 1, (x) => set({ turn: x })));
      }
    }
    return h("div", { className: "cmpVisDevPane" },
      h("div", { className: "cmpCheckRow" }, checkbox("Show vis dev", v.on, (on) => { set({ on }); render(); }, "Layer the shading and fill over the item's colour"), reset),
      body,
      h("div", { className: "dim hint", textContent: "Experimental. Made from the model, not UVs. Occlusion is worked out per vertex (like Blender's AO); the cavity per pixel on screen (like Blender's Workbench cavity). Linear and Radial fills follow the item's bounds; Tilt 0 runs bottom to top." }));
  }

  /** A control that only matters while its switch is on stays in its place, dimmed, so the two materials line up row by row. */
  function gate<T extends HTMLElement>(on: boolean, el: T): T { el.classList.toggle("off", !on); return el; }

  /** A colour picker for a 0-255 colour. */
  function colorInput(value: readonly number[], change: (v: [number, number, number]) => void, title = "") {
    const hex = "#" + value.map((c) => Math.min(255, Math.max(0, Math.round(c))).toString(16).padStart(2, "0")).join("");
    const input = h("input", { className: "cmpPicker", type: "color", value: hex, title });
    input.onchange = () => change([1, 3, 5].map((k) => parseInt(input.value.slice(k, k + 2), 16)) as [number, number, number]);
    return input;
  }

  function colorRow(label: string, value: readonly number[], change: (v: [number, number, number]) => void) {
    return h("label", { className: "cmpNum" }, h("span", { textContent: label }), colorInput(value, change));
  }

  function select<T extends string>(label: string, value: T, options: { value: T; label: string }[], change: (v: T) => void) {
    const el = h("select", {});
    for (const o of options) el.append(h("option", { value: o.value, textContent: o.label, selected: o.value === value }));
    el.onchange = () => change(el.value as T);
    return h("label", { className: "cmpNum" }, h("span", { textContent: label }), el);
  }

  let datalistId = 0;
  /**
   * A game texture setting: the importer's presets, or any texture of the game by its path (typing searches the game's files). The path is what
   * goes into the material; the preview loads it from the game when it can.
   */
  function gameTexture(label: string, value: string, presets: { name: string; path: string }[], hint: string, change: (v: string) => void, title = "") {
    const OTHER = "\u0000other";
    const preset = presets.some((p) => p.path === value);
    const sel = h("select", {});
    for (const p of presets) sel.append(h("option", { value: p.path, textContent: p.name, selected: preset && p.path === value }));
    sel.append(h("option", { value: OTHER, textContent: "other game texture...", selected: !preset }));
    const id = `cmpGame${++datalistId}`;
    const list = h("datalist", { id });
    const input = h("input", { className: "text", type: "text", value: preset ? "" : value, placeholder: `path, e.g. ${hint}`, spellcheck: false, hidden: preset });
    input.setAttribute("list", id);
    let timer = 0;
    const search = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const found = await host.searchTextures?.(input.value.trim() || hint).catch(() => []) ?? [];
        list.replaceChildren(...found.slice(0, 60).map((f) => h("option", { value: f })));
      }, 200);
    };
    input.oninput = search;
    input.onfocus = search;
    // a path as the material wants it: forward slashes, no materials/ folder, no extension (a VMT has no escapes, so a backslash would be kept as typed)
    input.onchange = () => {
      const path = input.value.trim().replace(/\\/g, "/").replace(/^\/+/, "").replace(/^materials\//i, "").replace(/\.(vtf|vmt)$/i, "");
      input.value = path;
      change(path);
    };
    sel.onchange = () => {
      if (sel.value === OTHER) { input.hidden = false; input.focus(); } else { input.hidden = true; change(sel.value); }
    };
    return h("div", {}, h("label", { className: "cmpNum", title }, h("span", { textContent: label }), sel), input, list);
  }

  const foldedParts = new Set<string>();
  /** A part of a material's panel that folds. */
  function fold(title: string, key: string, body: HTMLElement) {
    // (kept while the app runs, for every material alike; the settings are open every time the app starts)
    let closed = foldedParts.has(key);
    const head = h("button", { type: "button", className: "cmpFoldHead" + (closed ? " closed" : ""), textContent: title });
    head.setAttribute("aria-expanded", String(!closed));
    body.hidden = closed;
    head.onclick = () => {
      closed = !closed;
      head.classList.toggle("closed", closed);
      head.setAttribute("aria-expanded", String(!closed));
      body.hidden = closed;
      if (closed) foldedParts.add(key); else foldedParts.delete(key);
    };
    return h("div", { className: "cmpFold" }, head, body);
  }

  function materialSettings(m: CompilerMaterial, name: string) {
    const s = m.settings;
    const team = session.data.teamColors;
    const set = (patch: Partial<MaterialSettings>) => { Object.assign(m.settings, patch); changed(false); };
    /** For the sliders: the setting changes, the preview follows, the pane is not rebuilt. */
    const live = (patch: Partial<MaterialSettings>) => { Object.assign(m.settings, patch); quiet(); };
    const settings = h("div", { className: "cmpSettingsBody" });
    appendAll(settings,
      gameTexture("Light ramp", s.lightwarp, LIGHTWARPS, "lightwarp", (v) => set({ lightwarp: v }), "The gradient that shades the item. Any gradient texture of the game works by its path."),
      slider("Phong exponent", s.phongExponent, 0, 150, 1, (v) => live({ phongExponent: v })),
      slider("Phong boost", s.phongBoost, 0, 10, 0.05, (v) => live({ phongBoost: v })),
      checkbox("Rim light", s.rimLight, (v) => set({ rimLight: v })),
      slider("Rim exponent", s.rimExponent, 0, 20, 1, (v) => live({ rimExponent: v })),
      slider("Rim boost", s.rimBoost, 0, 10, 0.1, (v) => live({ rimBoost: v })),
      checkbox("Rim mask", s.rimMask, (v) => set({ rimMask: v })),
      checkbox("Half-lambert", s.halfLambert, (v) => set({ halfLambert: v })),
      checkbox("Phong mask in the diffuse texture's alpha", s.baseAlphaPhongMask, (v) => set({ baseAlphaPhongMask: v })),
      // the colour of the item before it is painted sits beside the switch (RED, and BLU for a team-coloured item)
      h("div", { className: "cmpCheckRow" },
        checkbox("Paintable", s.paintable, (v) => set({ paintable: v }), "The item takes paint (Team Spirit and the others) where the diffuse texture's alpha allows"),
        gate(s.paintable, colorInput(s.colorTintBase, (v) => set({ colorTintBase: v }), team ? "Colour before paint, RED" : "Colour before paint")),
        team ? gate(s.paintable, colorInput((m.blueTint ?? s).colorTintBase, (v) => { m.blueTint = { colorTintBase: v, selfIllumTint: (m.blueTint ?? s).selfIllumTint }; changed(false); }, "Colour before paint, BLU")) : null),
      gate(s.paintable, slider("Paint blend", s.blendTintColorOverBase, 0, 1, 0.01, (v) => live({ blendTintColorOverBase: Math.min(1, v) }))),
      checkbox("Translucent", s.translucent, (v) => set({ translucent: v })),
      gate(s.translucent, checkbox("Alpha test", s.alphaTest, (v) => set({ alphaTest: v }))),
      checkbox("Additive", s.additive, (v) => set({ additive: v })),
      checkbox("Self-illumination", s.selfIllum, (v) => set({ selfIllum: v })),
      gate(s.selfIllum, colorRow(team ? "Glow colour RED" : "Glow colour", s.selfIllumTint, (v) => set({ selfIllumTint: v }))),
      team ? gate(s.selfIllum, colorRow("Glow colour BLU", (m.blueTint ?? s).selfIllumTint, (v) => { m.blueTint = { colorTintBase: (m.blueTint ?? s).colorTintBase, selfIllumTint: v }; changed(false); })) : null,
      gameTexture("Reflection", s.envmap, ENVMAPS, "cube", (v) => set({ envmap: v }), "A cubemap of the game, by its path"),
      gate(!!s.envmap, select("Reflection mask", s.envmapMask, [
        { value: "", label: "none" }, { value: "$basealphaenvmapmask", label: "diffuse alpha" }, { value: "$normalmapalphaenvmapmask", label: "normal map alpha" },
      ], (v) => set({ envmapMask: v }))),
      gate(!!s.envmap, colorRow("Reflection tint", s.envmapTint, (v) => set({ envmapTint: v }))),
    );
    const advanced = h("div", { className: "cmpSettingsBody" });
    // (the tint from the diffuse texture is masked by the exponent texture's green channel: without one it does nothing)
    const exponentTexture = !!session.data.materials[name]?.phongexponent;
    appendAll(advanced,
      h("div", { className: "cmpCheckRow" },
        checkbox("Phong albedo tint", s.phongAlbedoTint, (v) => set({ phongAlbedoTint: v }), exponentTexture
          ? "$phongalbedotint: the highlight takes the colour of the diffuse texture where the exponent texture's green channel says so"
          : "$phongalbedotint: the highlight takes the colour of the diffuse texture where the exponent texture's green channel says so. This material has no exponent texture, so it does nothing."),
        resetButton("Reset fresnel to 0.25, 0.5, 1", () => set({ phongFresnel: [0.25, 0.5, 1] }))),
      // (the game's own items go well past the importer's [.25 .5 1]: the Business Casual's grazing range is 8)
      slider("Fresnel low", s.phongFresnel[0], 0, 10, 0.05, (v) => live({ phongFresnel: [v, s.phongFresnel[1], s.phongFresnel[2]] })),
      slider("Fresnel mid", s.phongFresnel[1], 0, 10, 0.05, (v) => live({ phongFresnel: [s.phongFresnel[0], v, s.phongFresnel[2]] })),
      slider("Fresnel high", s.phongFresnel[2], 0, 10, 0.05, (v) => live({ phongFresnel: [s.phongFresnel[0], s.phongFresnel[1], v] })),
      h("div", { className: "cmpCheckRow" },
        checkbox("Phong tint", !!s.phongTint, (v) => set({ phongTint: v ? [255, 255, 255] : null }), "$phongtint: the colour of the highlight"),
        gate(!!s.phongTint, colorInput(s.phongTint ?? [255, 255, 255], (v) => set({ phongTint: v }), "Highlight colour"))),
      h("div", { className: "cmpCheckRow" },
        checkbox("Paintable phong tint", s.paintablePhongTint, (v) => set({ paintablePhongTint: v }), s.paintable
          ? "The highlight takes the paint: a Multiply proxy writes the painted colour ($color2 * $yellow) into $phongtint, so a painted item shines in its paint"
          : "The highlight takes the paint ($phongtint = $color2 * $yellow). This material is not Paintable, so it does nothing until it is."),
        checkbox("No cull ($nocull)", s.noCull, (v) => set({ noCull: v }), "$nocull: both sides of the faces are drawn (a thin sheet, a balloon, a cape seen from inside)")),
      gameTexture("Phong warp", s.phongWarp, [{ name: "none", path: "" }], "warp", (v) => set({ phongWarp: v }), "$phongwarptexture: a game texture that shapes and colours the highlight"),
      gate(!!s.envmap, slider("Refl. fresnel", s.envmapFresnel, 0, 1, 0.05, (v) => live({ envmapFresnel: v }))),
      gate(!!s.envmap, slider("Refl. contrast", s.envmapContrast, 0, 1, 0.05, (v) => live({ envmapContrast: v }))),
      gate(!!s.envmap, slider("Refl. saturation", s.envmapSaturation, 0, 2, 0.05, (v) => live({ envmapSaturation: v }))));
    // the proxies the artist adds (a pulsing glow, a scrolling texture): kept with the material, run by the preview, written into the VMT
    const proxies = createProxyEditor({
      proxies: () => m.settings.customProxies ?? [],
      commit: (next, rebuild) => { m.settings.customProxies = next; if (rebuild) changed(false); else quiet(); },
      selfIllum: () => m.settings.selfIllum,
    });
    const count = m.settings.customProxies?.length ?? 0;
    return h("div", { className: "cmpSettings" }, fold("Settings", "settings", settings), fold("Advanced settings", "advanced", advanced), fold(count ? `Proxies (${count})` : "Proxies", "proxies", proxies));
  }

  // --- the jiggle bones -------------------------------------------------------------------------------------------------

  const mat = (bone: PreviewBone) => new THREE.Matrix4().fromArray(bone.world);
  const depthOf = (bone: PreviewBone) => { let d = 0; for (let p = bone.parent; p && d < 32; d++) { const up = itemBones.find((b) => b.name === p); if (!up) break; p = up.parent; } return d; };
  const childOf = (bone: PreviewBone) => itemBones.find((b) => b.parent === bone.name);
  /** The length a new setup starts with: the distance to the bone's first child, else a short one. */
  const autoLength = (bone: PreviewBone) => {
    const child = childOf(bone);
    if (!child) return 10;
    const d = new THREE.Vector3().setFromMatrixPosition(mat(child)).distanceTo(new THREE.Vector3().setFromMatrixPosition(mat(bone)));
    return Math.max(1, Math.round(d * 10) / 10);
  };

  /** The bones the model brings, to give them spring physics and the axes it needs; a selected bone shows its axes and constraints on the character. */
  function bonesSection(): HTMLElement[] {
    if (!itemBones.length) {
      return [h("div", { className: "dim hint", textContent: "The bones of the model that the class does not have (a tail, a tassel, a cloth strip) appear here, to give them spring physics." })];
    }
    const list = h("div", { className: "cmpBoneList" });
    for (const bone of itemBones) {
      const row = h("div", { className: "cmpBone" + (bone.name === selectedBone ? " on" : ""), title: bone.parent ? `Child of ${bone.parent}` : "" });
      row.style.paddingLeft = `${6 + depthOf(bone) * 14}px`;
      const toggle = checkbox("", !!session.data.jiggles[bone.name], (on) => {
        if (on) session.data.jiggles[bone.name] = defaultJiggle(autoLength(bone)); else delete session.data.jiggles[bone.name];
        selectedBone = bone.name;
        changed(false);
      }, "Spring physics on this bone");
      const name = h("span", { className: "cmpBoneName", textContent: bone.name });
      row.onclick = (event) => { if ((event.target as HTMLElement).closest("input, label")) return; selectedBone = bone.name; render(); void updatePreview(); };
      row.oncontextmenu = (event) => {
        event.preventDefault();
        selectedBone = bone.name;
        const mine = session.data.jiggles[bone.name];
        const entries: { label: string; run: () => void }[] = [];
        if (mine) entries.push({ label: "Copy jiggle", run: () => { copiedJiggle = structuredClone(mine); } });
        if (copiedJiggle) entries.push({ label: "Paste jiggle", run: () => pasteJiggle([bone]) });
        const others = itemBones.filter((b) => b.name !== bone.name && session.data.jiggles[b.name]);
        if (mine && others.length) entries.push({ label: `Copy to the other ${others.length} jiggle bone${others.length === 1 ? "" : "s"}`, run: () => { copiedJiggle = structuredClone(mine); pasteJiggle(others); } });
        if (mine) entries.push({ label: "Remove jiggle", run: () => { delete session.data.jiggles[bone.name]; changed(false); } });
        if (!entries.length) entries.push({ label: "Tick the bone to give it jiggle", run: () => { session.data.jiggles[bone.name] = defaultJiggle(autoLength(bone)); changed(false); } });
        render();
        showContextMenu(event.clientX, event.clientY, entries);
      };
      row.append(toggle, name, session.data.turns[bone.name] ? h("span", { className: "cmpChip", textContent: "axes", title: "Its axes are turned" }) : "");
      list.append(row);
    }
    const out: HTMLElement[] = [list];
    if (host.writeModel && Object.keys(session.data.turns).length) {
      const exportCopy = h("button", { textContent: "Export adjusted FBX", title: "Write a copy of each model file of the item, with the turned axes in it, beside the original as adjusted_<name>.fbx; the item then uses those files (the importer builds from the FBX, so it gets the axes too)" });
      exportCopy.onclick = () => void exportAdjusted();
      out.push(h("div", { className: "row2" }, exportCopy));
    }
    const bone = itemBones.find((b) => b.name === selectedBone);
    if (bone) out.push(boneEditor(bone));
    return out;
  }

  /** Takes the armature node out of the item's FBX files, in place. */
  async function removeArmatures() {
    if (!host.rewriteModel) return;
    try {
      const { written, skipped } = await session.removeArmatures((path, bytes) => host.rewriteModel!(path, bytes));
      status = [written.length ? `Wrote ${written.length} file${written.length === 1 ? "" : "s"} without the extra bone.` : "", ...skipped.map((s) => `${s.path.split(/[\\/]/).pop()} was left as it is: ${s.reason}.`)].filter(Boolean).join(" ");
    } catch (error) {
      status = error instanceof Error ? error.message : String(error);
    }
    changed(true);
  }

  /** Writes the item's models as adjusted_*.fbx beside the originals, with the turned axes in them, and points the item at the copies. */
  async function exportAdjusted() {
    if (!host.writeModel) return;
    try {
      const done = await session.exportAdjusted((path, bytes) => host.writeModel!(path, bytes));
      status = done.length ? `Wrote ${done.length} file${done.length === 1 ? "" : "s"} (adjusted_*.fbx beside the originals). The item uses them now, with the axes in them.` : "No model file to write.";
    } catch (error) {
      status = error instanceof Error ? error.message : String(error);
    }
    changed(true);
  }

  /** Puts the copied jiggle on bones: all of it but the length, which belongs to the bone (a bone that has none yet gets the length of its own span). */
  function pasteJiggle(bones: PreviewBone[]) {
    const source = copiedJiggle;
    if (!source) return;
    for (const bone of bones) {
      const length = session.data.jiggles[bone.name]?.length ?? autoLength(bone);
      session.data.jiggles[bone.name] = { ...structuredClone(source), length };
    }
    changed(false);
  }

  /** Everything about one bone: its axes, then its spring. */
  function boneEditor(bone: PreviewBone): HTMLElement {
    const box = h("div", { className: "cmpBoneEditor" });
    const quietly = () => quiet();
    // the axes: turned with the gizmo on the bone in the view
    const current = session.data.turns[bone.name];
    const child = childOf(bone);
    const aim = h("button", { textContent: "Aim Z at the child", disabled: !child, title: child ? "Turn the axes so Z points along the bone to its child" : "The bone has no child to aim at" });
    aim.onclick = () => {
      if (!child) return;
      // the turn is of the bone's own axes as the file has them: start from the model's bone, not the one already turned
      const original = mat(bone);
      const t = session.data.turns[bone.name];
      if (t) original.multiply(turnMatrix(t).invert());
      const aimed = aimTurn(original, new THREE.Vector3().setFromMatrixPosition(mat(child)));
      if (aimed.every((x) => x === 0)) delete session.data.turns[bone.name]; else session.data.turns[bone.name] = aimed;
      changed(false);
    };
    const gizmo = h("button", { textContent: turnWithGizmo ? "Done turning" : "Rotate axes", className: turnWithGizmo ? "on" : "", title: "Show a rotation gizmo on the bone in the view; its rings turn the bone's own axes" });
    gizmo.onclick = () => { turnWithGizmo = !turnWithGizmo; render(); };
    const reset = h("button", { textContent: "Reset axes", disabled: !current });
    reset.onclick = () => { delete session.data.turns[bone.name]; changed(false); };
    box.append(
      h("h4", {}, `${bone.name}: axes`),
      h("div", { className: "dim hint", textContent: "Z points along the bone, yaw swings it around Y, pitch around X. Press Rotate axes, then drag the rings on the bone in the view to turn its axes (the bone stays where it is) so they lie the way the numbers below mean them." }),
      h("div", { className: "row2" }, gizmo, aim, reset),
      current ? h("div", { className: "dim hint", textContent: `Turned ${current.map((v) => `${v}°`).join(", ")} about X, Y, Z` }) : "",
    );
    // the spring
    const setup = session.data.jiggles[bone.name];
    if (!setup) {
      box.append(h("div", { className: "dim hint", textContent: "Tick the box in the list to give this bone spring physics." }));
      return box;
    }
    const num = (label: string, value: number, min: number, max: number, step: number, set: (s: JiggleSetup, v: number) => void) => slider(label, value, min, max, step, (v) => { set(setup, v); quietly(); });
    const mode = select("Kind", setup.mode, [{ value: "flexible" as const, label: "Flexible (springs)" }, { value: "rigid" as const, label: "Rigid (constraints only)" }], (v) => { setup.mode = v; changed(false); });
    const flexible = setup.mode === "flexible";
    const constraint = (label: string, c: JiggleSetup["yaw"]) => [
      checkbox(label, c.on, (on) => { c.on = on; changed(false); }),
      gate(c.on, num("Min", c.min, -180, 180, 1, (_s, v) => { c.min = v; })),
      gate(c.on, num("Max", c.max, -180, 180, 1, (_s, v) => { c.max = v; })),
      gate(c.on, num("Friction", c.friction, 0, 10, 0.05, (_s, v) => { c.friction = v; })),
      gate(c.on, num("Bounce", c.bounce, 0, 1, 0.01, (_s, v) => { c.bounce = v; })),
    ];
    const axis = (label: string, a: JiggleSetup["baseSpring"]["left"]) => [
      num(`${label} min`, a.min, -50, 50, 0.5, (_s, v) => { a.min = v; }),
      num(`${label} max`, a.max, -50, 50, 0.5, (_s, v) => { a.max = v; }),
      num(`${label} friction`, a.friction, 0, 10, 0.05, (_s, v) => { a.friction = v; }),
    ];
    const base = setup.baseSpring, boing = setup.boing;
    appendAll(box,
      h("h4", {}, "Spring"),
      mode,
      num("Length", setup.length, 0, 200, 0.5, (s, v) => { s.length = v; }),
      num("Tip mass", setup.tipMass, 0, 300, 1, (s, v) => { s.tipMass = v; }),
      flexible ? num("Yaw stiffness", setup.yawStiffness, 0, 1000, 1, (s, v) => { s.yawStiffness = v; }) : null,
      flexible ? num("Yaw damping", setup.yawDamping, 0, 10, 0.5, (s, v) => { s.yawDamping = v; }) : null,
      flexible ? num("Pitch stiffness", setup.pitchStiffness, 0, 1000, 1, (s, v) => { s.pitchStiffness = v; }) : null,
      flexible ? num("Pitch damping", setup.pitchDamping, 0, 10, 0.5, (s, v) => { s.pitchDamping = v; }) : null,
      flexible ? checkbox("Allow length flex", setup.allowLengthFlex, (on) => { setup.allowLengthFlex = on; changed(false); }, "The tip may stretch along the bone, with a spring of its own") : null,
      flexible ? gate(setup.allowLengthFlex, num("Along stiffness", setup.alongStiffness, 0, 1000, 1, (s, v) => { s.alongStiffness = v; })) : null,
      flexible ? gate(setup.allowLengthFlex, num("Along damping", setup.alongDamping, 0, 10, 0.5, (s, v) => { s.alongDamping = v; })) : null,
      h("h4", {}, "Constraints"),
      ...constraint("Yaw constraint", setup.yaw),
      ...constraint("Pitch constraint", setup.pitch),
      checkbox("Angle constraint", setup.angle.on, (on) => { setup.angle.on = on; changed(false); }, "The tip stays inside a cone around Z"),
      gate(setup.angle.on, num("Limit", setup.angle.limit, 0, 180, 1, (s, v) => { s.angle.limit = v; })),
      h("h4", {}, "Base spring"),
      checkbox("Has base spring", base.on, (on) => { base.on = on; changed(false); }, "The bone itself springs in its parent's space"),
      gate(base.on, num("Mass", base.mass, 0, 100, 0.5, (_s, v) => { base.mass = v; })),
      gate(base.on, num("Stiffness", base.stiffness, 0, 1000, 1, (_s, v) => { base.stiffness = v; })),
      gate(base.on, num("Damping", base.damping, 0, 10, 0.5, (_s, v) => { base.damping = v; })),
      ...[axis("Left", base.left), axis("Up", base.up), axis("Forward", base.forward)].flat().map((el) => gate(base.on, el)),
      h("h4", {}, "Boing"),
      checkbox("Is boing", boing.on, (on) => { boing.on = on; changed(false); }, "Squash and stretch when the bone is jolted"),
      gate(boing.on, num("Impact speed", boing.impactSpeed, 0, 500, 1, (_s, v) => { boing.impactSpeed = v; })),
      gate(boing.on, num("Impact angle", boing.impactAngle, 0, 180, 1, (_s, v) => { boing.impactAngle = v; })),
      gate(boing.on, num("Damping rate", boing.dampingRate, 0, 2, 0.01, (_s, v) => { boing.dampingRate = v; })),
      gate(boing.on, num("Frequency", boing.frequency, 0, 100, 0.5, (_s, v) => { boing.frequency = v; })),
      gate(boing.on, num("Amplitude", boing.amplitude, 0, 2, 0.01, (_s, v) => { boing.amplitude = v; })),
    );
    return box;
  }

  // --- the pane ------------------------------------------------------------------------------------------------------

  /** Rebuilds the pane. `restructure` is false for changes (a number typed) that must not move the field the artist is in. */
  function render() {
    // (the War paint side has no panel over the view: the view's tools stay at its edge, with no handle for a panel)
    flyout.parentElement?.classList.toggle("noFlyout", (mode === "warpaint" && !!warPaintUi) || (mode === "taunt" && !!tauntUi) || (mode === "attachment" && !!attachUi));
    if (mode === "attachment" && attachUi) {
      flyout.style.display = "none";
      flyout.replaceChildren();
      root.replaceChildren(...[modeSwitch(), attachUi.element].filter((c): c is HTMLElement => !!c));
      attachUi.render();
      return;
    }
    if (mode === "taunt" && tauntUi) {
      flyout.style.display = "none";
      flyout.replaceChildren();
      root.replaceChildren(...[modeSwitch(), tauntUi.element].filter((c): c is HTMLElement => !!c));
      tauntUi.render();
      return;
    }
    if (mode === "prop" && propUi) { renderProp(); return; }
    if (mode === "warpaint" && warPaintUi) {
      flyout.style.display = "none";
      flyout.replaceChildren();
      root.replaceChildren(...[modeSwitch(), warPaintUi.element].filter((c): c is HTMLElement => !!c));
      warPaintUi.render();
      return;
    }
    flyout.style.display = "";
    const d = session.data;
    const sel = host.selection();
    const issues = session.issues(customBones);
    const issue = (key: string) => issues.find((i) => i.key === key || i.key.startsWith(key + ":"));
    const note = (key: string) => issue(key)?.text ?? "";

    const name = h("input", { className: "text", type: "text", value: d.name, placeholder: "item name (a_cowboyhat)", spellcheck: false });
    name.onchange = () => { d.name = name.value; changed(true); };
    const prefab = h("select", {});
    for (const p of PREFABS) prefab.append(h("option", { value: p, textContent: p === "hat" ? "Hat" : "Misc", selected: d.prefab === p }));
    prefab.onchange = () => { d.prefab = prefab.value as typeof d.prefab; changed(false); };
    const region = h("select", {});
    region.onchange = () => { d.region = region.value; changed(false); };
    const teamSwitch = checkbox("Team colours", d.teamColors, (on) => { session.setTeamColors(on); changed(true); }, "A RED and a BLU skin: each material gets a BLU diffuse texture and its own tints; the other textures are shared");
    const smartFill = checkbox("Smart fill", d.smartFill, (on) => { d.smartFill = on; changed(false); }, SMART_FILL_RULES);
    const strict = checkbox("Strict importer", d.strictImporter, (on) => { void session.setStrictImporter(on); }, "Read the models exactly as the game's item importer does, so what would go wrong there goes wrong here too: the axis settings of an FBX are ignored (a model exported with the wrong up axis comes out turned, as in the game), and Blender's armature node is a bone of the item. Off: the axes are read from the file and the armature node is left out.");
    const tempLods = checkbox("Temporary LODs", d.tempLods, (on) => { d.tempLods = on; changed(true); }, "LOD 1 and LOD 2 that have no file are made from LOD 0: lighter copies that fit the triangle budgets and keep every material, with the skin of LOD 0. To try the item in the game before the real LODs are made; they are built into the item like real ones.");
    const bodygroups = h("div", { className: "chips" });
    for (const b of BODYGROUPS) {
      const chip = h("span", { className: "chip" + (d.bodygroups.includes(b) ? " active" : ""), textContent: b.replace(/_/g, " "), title: `Hides the ${b.replace(/_/g, " ")} of the class` });
      chip.onclick = () => { d.bodygroups = d.bodygroups.includes(b) ? d.bodygroups.filter((x) => x !== b) : [...d.bodygroups, b]; changed(false); };
      bodygroups.append(chip);
    }

    // the class being edited is the selected character's: its models are the ones the rows below hold
    const cls = sel?.cls ?? session.primaryClass() ?? "sniper";
    // the class regions offered are those of the shown class and of every class with a model (and the item's own, whatever it is)
    const regionClasses = new Set([cls, ...session.classesWithModels()]);
    const regions = [...EQUIP_REGIONS, ...Object.entries(CLASS_EQUIP_REGIONS).flatMap(([c, list]) => (regionClasses.has(c) ? list : []))];
    if (d.region && !regions.includes(d.region)) regions.push(d.region);
    for (const r of regions) region.append(h("option", { value: r, textContent: r, selected: d.region === r }));
    const files = session.lods(cls);
    const lods = [0, 1, 2].map((i) => {
      const model = session.model(cls, i);
      const budget = TRIANGLE_BUDGET[i];
      const info = model
        ? `${session.isTemp(cls, i) ? "temporary: " : ""}${model.triangles} triangles of ${budget}, ${model.vertices} vertices, ${model.materials.length} material${model.materials.length === 1 ? "" : "s"}`
        : files[i] ? "" : i === 0 ? (session.isMulticlass() || !session.classesWithModels().length ? "required" : `optional: leave empty for a ${cls} without the item`) : "optional";
      const key = `lod${i}:${cls}`;
      const bad = !!note(key) || session.failures.has(files[i]);
      return fileRow(`LOD ${i}`, files[i], "fbx", (p) => void session.setLod(cls, i, p).then(() => changed(true)), note(key) || (session.failures.get(files[i]) ?? info), bad ? "x" : "");
    });
    const lodGrid = h("div", { className: "cmpLods" }, ...lods);

    // what the preview shows: the team (the item's skin) and the level of detail, next to the model they affect
    const segment = (labels: string[], current: number, pick: (i: number) => void, classes: string[] = []) => h("div", { className: "cmpSeg" }, ...labels.map((label, i) => {
      const b = h("button", { textContent: label, className: (classes[i] ?? "") + (current === i ? " on" : ""), disabled: !sel });
      b.onclick = () => pick(i);
      return b;
    }));
    const viewRow = h("div", { className: "cmpView" },
      h("span", { className: "dim", textContent: "Show on" }), segment(["RED", "BLU"], sel?.team ?? 0, (t) => host.setTeam(t), ["red", "blu"]),
      h("span", { className: "dim", textContent: "LOD" }), segment(["0", "1", "2"], Math.min(sel?.lod ?? 0, 2), (i) => host.setLod(i)),
      visDevToggle());
    const withModels = new Set(session.classesWithModels());
    const picker = h("div", { className: "cmpClasses" });
    for (const c of host.classes()) {
      const b = h("button", { className: "classBtn" + (c.id === cls ? " on" : "") + (withModels.has(c.id) ? " has" : ""), title: withModels.has(c.id) ? `${c.label}: has a model` : c.label });
      if (c.icon) b.append(h("img", { src: c.icon, draggable: false })); else b.textContent = c.id.slice(0, 3);
      if (withModels.has(c.id)) b.append(h("span", { className: "cmpDot" }));
      b.onclick = () => host.selectClass(c.id);
      picker.append(b);
    }
    const classHint = session.isMulticlass()
      ? `All-class item: ${session.classesWithModels().length} classes, each with its own model (${session.itemName}_<class>) and the same textures.`
      : withModels.size ? "Add a model for another class to make this an all-class item." : "";

    /** The BLU diffuse texture of a team-coloured material; empty means BLU uses the RED one. */
    const blueRow = (n: string, m: CompilerMaterial) => {
      const problem = issues.find((i) => i.key === `material:${n}:blueColor`)?.text;
      const info = problem ?? session.failures.get(m.blueColor) ?? "";
      return fileRow("Diffuse BLU", m.blueColor, "tga", (p) => void session.setBlueColor(n, p).then(() => changed(true)), info, problem || session.failures.has(m.blueColor) ? "x" : "");
    };
    const names = session.materialNames();
    const materials = names.length
      ? names.map((n, index) => {
        const m = (d.materials[n] ??= blankMaterial());
        const row = (label: string, kind: "color" | "normal" | "phongexponent" | "illum") => {
          const problem = issues.find((i) => i.key === `material:${n}:${kind}`)?.text;
          const info = problem ?? session.failures.get(m[kind]) ?? "";
          return fileRow(label, m[kind], "tga", (p) => void session.setTexture(n, kind, p).then(() => changed(true)), info, problem || session.failures.has(m[kind]) ? "x" : "");
        };
        // a row per material: its textures on the left, its settings on the right
        return h("div", { className: "cmpMaterial" },
          h("div", { className: "cmpName", textContent: `${n}${index ? ` (${index + 1})` : ""}`, title: "A material of the model" }),
          h("div", { className: "cmpTextures" },
            row(d.teamColors ? "Diffuse RED" : "Diffuse", "color"),
            d.teamColors ? blueRow(n, m) : null,
            row("Normal", "normal"),
            row("Exponent", "phongexponent"),
            gate(m.settings.selfIllum, row("Glow mask", "illum"))),
          materialSettings(m, n));
      })
      : [h("div", { className: "dim hint", textContent: "The materials of the model appear here once it is added." })];
    // a second material's tab is there (greyed out) when the item has one material, so the tabs always look the same
    if (flyoutTab === "material1" && names.length < 2) flyoutTab = "material0";
    const materialGrid = h("div", { className: "cmpMaterials" }, materials[flyoutTab === "material1" ? 1 : 0]);

    const iconNote = issue("icon")?.text ?? session.failures.get(d.icon) ?? (session.icon ? "" : "512x512 with alpha; the picture inside the safe zone");
    const setIcon = (p: string) => void session.setIcon(p).then(() => changed(false));
    const iconBrowse = h("button", { textContent: "…", title: d.icon ? `${d.icon}
Choose another .tga` : "Choose the backpack icon (.tga)" });
    iconBrowse.onclick = async () => { const chosen = await host.pick("tga", d.icon); if (chosen) setIcon(chosen); };
    const iconClear = h("button", { textContent: "×", title: "Remove", disabled: !d.icon });
    iconClear.onclick = () => setIcon("");
    const iconProblem = !!issue("icon") || session.failures.has(d.icon);
    // the icon can be made from the item itself: it is shown alone, framed square, in a scene of its own
    const generate = h("button", { className: "cmpIconGen", textContent: "Generate icon", disabled: !sel?.model || !session.primaryClass(), title: "Open the item alone, framed for its backpack icon, and render it" });
    generate.onclick = () => host.openIconStudio();
    const thumb = h("canvas", { className: "cmpThumb", width: 96, height: 96, title: d.icon });
    if (session.icon) {
      const { image } = session.icon;
      const c = h("canvas", { width: image.width, height: image.height });
      c.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.width, image.height), 0, 0);
      const g = thumb.getContext("2d");
      g?.drawImage(c, 0, 0, 96, 96);
    }

    const list = h("ul", { className: "cmpIssues" });
    const missing = session.failedPaths().length;
    if (missing) {
      const drop = h("button", { textContent: `Remove the ${missing} file${missing === 1 ? "" : "s"} that could not be read`, title: "Take the missing or unreadable files out of the item" });
      drop.onclick = () => { session.dropFailed(); changed(true); };
      list.append(h("li", {}, drop));
    }
    const armatures = session.armatureFiles();
    if (armatures.length && host.rewriteModel) {
      const fix = h("button", { textContent: `Remove the extra bone from ${armatures.length} file${armatures.length === 1 ? "" : "s"}`, title: "Writes the FBX again where it is, without the armature node (the file is replaced: keep a copy of it if you want the original)" });
      fix.onclick = () => void removeArmatures();
      list.append(h("li", {}, fix));
    }
    if (issues.length === 0) list.append(h("li", { className: "ok", textContent: "Ready to build." }));
    for (const i of issues) list.append(h("li", { className: i.level, textContent: i.text }));
    const errors = issues.filter((i) => i.level === "error").length;
    const build = h("button", { className: "cmpBuild", textContent: building ? "Building…" : "Build", disabled: building || errors > 0 || !sel, title: errors ? "Fix what is listed first" : "Compile the item into a .zip the game and the workshop tool can use" });
    build.onclick = () => void runBuild();
    const reset = h("button", { textContent: "New", title: "Start a new item" });
    reset.onclick = () => { session.restore(null); status = ""; customBones = []; void afterChange(true); };
    const openSession = h("button", { textContent: "Open", title: "Open an item from its importer session file (import_source/<name>.txt): its models, textures, material settings and icon" });
    openSession.onclick = () => void openFromFile();

    root.replaceChildren(
      ...(propsAvailable ? [modeSwitch()!] : []),
      h("h3", { className: "first" }, "Item ", openSession, reset),
      name,
      h("div", { className: "cmpTop" },
        h("div", { className: "cmpTopMain" },
          h("label", { className: "cmpNum" }, h("span", { textContent: "Type" }), prefab),
          h("label", { className: "cmpNum" }, h("span", { textContent: "Equip region" }), region),
          teamSwitch,
          smartFill,
          tempLods,
          strict,
          select("Compression", d.compression, [{ value: "none", label: "None" }, { value: "dxt", label: "DXT" }], (v) => { d.compression = v; changed(false); }),
          h("label", { textContent: "Hides" }), bodygroups),
        h("div", { className: "cmpIcon" },
          h("label", { textContent: "Icon" }), thumb,
          h("div", { className: "row2" }, iconBrowse, iconClear),
          generate,
          iconNote ? h("div", { className: "dim hint" + (iconProblem ? " err" : ""), textContent: iconNote }) : null)),
      h("h3", {}, "Model"), picker, viewRow, lodGrid,
      classHint ? h("div", { className: "dim hint", textContent: classHint }) : "",
      sel ? h("div", { className: "dim hint", textContent: `Shown on the selected ${sel.cls}. ${customBones.length ? `Own bones: ${customBones.join(", ")}.` : ""}` }) : h("div", { className: "dim hint", textContent: "Select a character to see the item on it." }),
      h("h3", {}, "Check"), list,
      h("div", { className: "row2" }, build, status ? h("span", { className: "dim hint", textContent: status }) : null,
        builtPath && host.reveal ? (() => { const show = h("button", { textContent: "Show", title: "Show the archive in the folder" }); show.onclick = () => host.reveal?.(builtPath); return show; })() : null),
    );
    // the panel over the 3D view has two menus: the materials and the jiggle bones
    const choose = (tab: FlyoutTab) => {
      flyoutTab = tab;
      try { localStorage.setItem("tf2workbench.compilerFlyoutTab", tab); } catch { /* not remembered */ }
      render();
    };
    const jiggling = Object.keys(session.data.jiggles).length;
    const materialTab = (i: 0 | 1) => h("button", {
      textContent: `Material ${i + 1}`, title: names[i] ?? (i ? "The item has one material" : "No material yet"),
      className: flyoutTab === `material${i}` ? "on" : "", disabled: i === 1 && names.length < 2, onclick: () => choose(`material${i}`),
    });
    const tabs = h("div", { className: "cmpTabs even", role: "tablist" },
      materialTab(0), materialTab(1),
      h("button", { textContent: jiggling ? `Jiggles (${jiggling})` : "Jiggles", className: flyoutTab === "bones" ? "on" : "", onclick: () => choose("bones") }),
      h("button", { textContent: "Vis dev", title: "A quick look at the item with baked-looking shading made from its shape, no UV bakes", className: flyoutTab === "visdev" ? "on" : "", onclick: () => choose("visdev") }));
    flyout.replaceChildren(tabs, flyoutTab === "bones" ? h("div", { className: "cmpBones" }, ...bonesSection()) : flyoutTab === "visdev" ? visDevSection() : materialGrid);
    accordify(root, "compiler");
    // the bone being set up is drawn on the character while its menu is open
    host.setBoneHelper(flyoutTab === "bones" && selectedBone ? { bone: selectedBone, setup: session.data.jiggles[selectedBone] ?? null } : null);
    const bone = selectedBone;
    host.setBoneGizmo(flyoutTab === "bones" && bone && turnWithGizmo ? {
      bone,
      turn: () => session.data.turns[bone] ?? [0, 0, 0],
      onTurn: (turn) => { if (turn.every((v) => v === 0)) delete session.data.turns[bone]; else session.data.turns[bone] = turn; quiet(); },
      onEnd: () => render(),
    } : null);
  }

  /** Loads an item from an importer session file the artist picks: what it names is read from disk like files picked by hand. */
  async function openFromFile() {
    try {
      const text = await host.openSession();
      if (text === null) return;
      session.restore(parseImportSession(text));
      customBones = []; status = ""; builtPath = "";
      await session.preferOriginals();
      await session.loadAll();
      changed(true);
      const first = session.classesWithModels()[0];
      if (first && host.selection()?.cls !== first) host.selectClass(first);
      void updatePreview();
    } catch (error) {
      status = error instanceof Error ? error.message : String(error);
      render();
    }
  }

  /** Something the artist changed: remember it, show it, and check it. */
  function changed(restructure: boolean) {
    save();
    void restructure;
    status = ""; // what the last build said is about what was there then
    schedule();
    render();
  }

  /** A change that needs the preview but not a rebuilt pane (a slider being dragged). */
  function quiet() {
    save();
    schedule();
  }
  async function afterChange(restructure: boolean) { changed(restructure); }

  /** Rebuilds the preview shortly after the last change (typing a number should not rebuild the mesh on each key). */
  function schedule() {
    if (!active || mode !== "cosmetic") return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void updatePreview(), 120);
  }

  async function updatePreview() {
    if (!active || mode !== "cosmetic") return;
    const sel = host.selection();
    if (!sel?.model) { host.setPreview(null); return; }
    try {
      const preview = await session.preview(sel.model, sel.cls, sel.lod);
      if (!active) return;
      const bones = preview?.customBones ?? [];
      const skeleton = preview?.skeleton ?? [];
      const same = bones.join() === customBones.join() && skeleton.map((b) => b.name).join() === itemBones.map((b) => b.name).join();
      customBones = bones;
      itemBones = skeleton;
      if (selectedBone && !skeleton.some((b) => b.name === selectedBone)) selectedBone = "";
      host.setBoneHelper(flyoutTab === "bones" && selectedBone ? { bone: selectedBone, setup: session.data.jiggles[selectedBone] ?? null } : null);
      host.setPreview(preview ? { name: session.data.name.trim() || session.itemName || "New item", cls: sel.cls, data: preview.data, materials: preview.materials, bodygroups: preview.bodygroups, paintable: Object.values(session.data.materials).some((m) => m.settings.paintable) } : null);
      if (!same) render();
    } catch (error) {
      console.error("Item preview failed", error);
      status = String(error);
      render();
    }
  }

  async function runBuild() {
    if (building) return;
    building = true; status = ""; builtPath = "";
    render();
    try {
      const sel = host.selection();
      if (!sel) throw new Error("Select a character first.");
      // the temporary LODs are files too, so that the session file of the item can be opened again
      if (host.writeModel) await session.writeTempLods((path, bytes) => host.writeModel!(path, bytes));
      // a texture too big for the importer is built from a copy that fits, made again now from the texture as it is (the item keeps the original)
      const swap = host.writeModel ? await session.writeResized((path, bytes) => host.writeModel!(path, bytes)) : new Map<string, string>();
      const result = await host.build(makeBuildRequest(session, sel.cls, swap));
      status = result.message;
      builtPath = result.ok ? result.path ?? "" : "";
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      status = text;
    } finally {
      building = false;
      render();
    }
  }

  async function checkFiles() {
    if (!active || mode !== "cosmetic") return;
    try { if (await session.refresh()) { changed(false); } } catch (error) { console.error(error); }
  }

  return {
    session,
    /** The Compiler tab was opened. */
    async show() {
      active = true;
      render();
      if (mode === "prop") { void propUi?.show(); return; }
      if (mode === "warpaint") { void warPaintUi?.show(); return; }
      if (mode === "taunt") { void tauntUi?.show(); return; }
      if (mode === "attachment") { void attachUi?.show(); return; }
      if (!loaded) { loaded = true; await session.loadAll(); render(); }
      await updatePreview();
      window.clearInterval(poll);
      poll = window.setInterval(() => void checkFiles(), 1500);
    },
    /** The tab was left: the item comes off the character. */
    hide() {
      active = false;
      propUi?.hide();
      warPaintUi?.hide();
      tauntUi?.hide();
      attachUi?.hide();
      window.clearTimeout(timer);
      window.clearInterval(poll);
      // the item stays on the character: the viewer lists it as a temporary item
    },
    /** The selected character (or its class, or its team) changed. */
    selectionChanged() { if (!active) return; if (mode === "prop") propUi?.refresh(); else if (mode === "warpaint") warPaintUi?.refresh(); else if (mode === "taunt") tauntUi?.render(); else if (mode === "attachment") attachUi?.render(); else { render(); schedule(); } },
    /** The selected character's held weapon changed (what the War paint side makes paints for). */
    weaponChanged() { if (active && mode === "warpaint") warPaintUi?.refresh(); if (active && mode === "attachment") attachUi?.render(); },
    /** Brings the preview up to date now (the item is on the selected character when this returns). */
    async updatePreviewNow() { window.clearTimeout(timer); await updatePreview(); },
    render,
  };
}
