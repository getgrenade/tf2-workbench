/**
 * The map's properties (its row in the outliner was clicked): how it lights the scene (its light on the characters, and how strongly),
 * its exposure (the game's auto exposure, brighter or darker), its fog (its own, none, or one of yours), its doors
 * (opened by the triggers the characters stand in, as the game, or held open or closed) and its spawn points (look at one, or put
 * the selected characters on it). What it sets is the scene's (saved with it); the host applies it to the map and the view.
 */
import type { MapFog, MapSpawn } from "./mapScene";

export interface MapSettings {
  /**
   * How the map itself is lit: by the light it baked (as the game), or unlit: without it, lit by the scene's own lights (and their
   * shadows) and its ambient, as an unlit map in SFM is lit by the lights put in it.
   */
  world: "baked" | "unlit";
  /** How bright the unlit map's stage is: the scene's ambient and main light on it (1: as on the characters); the rig's lights stay full. */
  unlitBrightness: number;
  /**
   * Who lights the characters: the map, by its light where each stands (as the game lights a model); the scene's own lights (as with no
   * map); or both, the scene's lights over the map's.
   */
  characters: "map" | "own" | "mixed";
  /** Mixed: how much of the map's light the characters keep under the scene's lights (1: all of it). Map alone: as the map is lit. */
  lightScale: number;
  /** The game's auto exposure, this many times brighter (it keeps adapting, within the map's own limits, to what the view sees). */
  exposure: number;
  /** The map's own fog, none, or `customFog`. */
  fog: "map" | "off" | "custom";
  /** The map's own: which of its fog controllers, by name (null: the one the game starts with). */
  fogController: string | null;
  customFog: { color: string; start: number; end: number; max: number } | null;
  /** The doors: opened by the triggers the characters stand in, or held open or closed. */
  doors: "auto" | "open" | "closed";
  /**
   * Pyroland: the map as Pyrovision shows it (its materials' replacements: the pastel colour bars, its sky). The game does it on the maps its cfg/mtp.cfg lists; `pyrolandForce` does it on any other map too.
   */
  pyroland: boolean;
  pyrolandForce: boolean;
  /** Pyrovision's painted border around the view (and its rippling edges), as the game draws it (pyro_vignette; off: none). */
  pyroBorder: boolean;
  /** Props fade out with distance where the map says they do, as in the game (off: every prop drawn, however far). */
  propFade: boolean;
  /** Props drawn only where the map's visibility (its PVS, compiled by vvis) says the view can see them, as in the game (off: all of them). */
  propVis: boolean;
  /** The map's brush faces drawn only where its PVS says the view can see them, as in the game (off: all of them). */
  worldVis: boolean;
  /** The map's colour correction (its color_correction entities' lookups, weighed by where the view is), as in the game (off: none). */
  colorCorrection: boolean;
  /** The Soldier statue (in memory of Rick May) the game puts up on its own maps in the Soldier's holiday: put up here (off: as the rest of the year). */
  soldierStatue: boolean;
}

export const DEFAULT_MAP_SETTINGS: MapSettings = { world: "baked", unlitBrightness: 1, characters: "map", lightScale: 1, exposure: 1, fog: "map", fogController: null, customFog: null, doors: "auto", pyroland: false, pyrolandForce: false, pyroBorder: true, propFade: true, propVis: true, worldVis: true, colorCorrection: true, soldierStatue: false };

/** What the panel shows of the map in the scene (null: none). */
export interface MapPanelInfo {
  name: string;
  /** Its own fog (null: none). */
  fog: MapFog | null;
  /** Its fog controllers (their names; "" for one without) and which one the game starts with. */
  fogControllers: string[];
  fogStart: number | null;
  hasDoors: boolean;
  spawns: MapSpawn[];
  /** Whether the game makes Pyroland of this map (cfg/mtp.cfg). */
  pyrolandSupported: boolean;
}

const hex = (c: number[]) => "#" + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
/** A fog of the map as the panel edits one (the colour as a picker's). */
export const customFogOf = (fog: MapFog | null) => (fog ? { color: hex(fog.color), start: fog.start, end: fog.end, max: fog.max } : { color: "#8c96a0", start: 512, end: 4096, max: 0.6 });

export function createMapPanel(host: {
  get: () => MapSettings;
  /** A change: `final` once a drag or a typed number ends (the step to undo), not for each step of a slider. */
  set: (s: MapSettings, final: boolean) => void;
  info: () => MapPanelInfo | null;
  /** Whether the settings are kept when another map is loaded (off: each map starts as the game shows it). */
  keep: { get: () => boolean; set: (on: boolean) => void };
  /** Looks at a spawn point (its number in `spawns`), from behind and above where a character stands on it. */
  viewSpawn: (n: number) => void;
  /** Puts the selected characters on a spawn point (none selected: false, and the button says so). */
  moveToSpawn: (n: number) => void;
  canMove: () => boolean;
}) {
  const el = document.createElement("div");
  el.className = "mapPanel";
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text) e.textContent = text;
    return e;
  };
  const change = (edit: (s: MapSettings) => void, final: boolean) => {
    const next = structuredClone(host.get());
    edit(next);
    host.set(next, final);
    refresh();
  };
  const row = (label: string, title: string, ...value: HTMLElement[]) => {
    const r = make("div", "ui-prop");
    const key = make("span", "ui-key", label);
    key.title = title;
    const val = make("div", value.length > 1 ? "ui-val" : "ui-val single");
    val.append(...value);
    r.append(key, val);
    return r;
  };

  /** A slider and its number. */
  const updaters: (() => void)[] = [];
  const slider = (label: string, title: string, min: number, max: number, step: number, read: (s: MapSettings) => number, write: (s: MapSettings, v: number) => void) => {
    const digits = (String(step).split(".")[1] ?? "").length;
    const range = make("input", "ui-range");
    range.type = "range";
    range.min = String(min); range.max = String(max); range.step = String(step);
    const num = make("input", "ui-num");
    num.type = "number";
    num.step = String(step);
    range.oninput = () => { num.value = Number(range.value).toFixed(digits); change((s) => write(s, Number(range.value)), false); };
    range.onchange = () => change((s) => write(s, Number(range.value)), true);
    num.onfocus = () => num.select();
    num.onchange = () => {
      const typed = Number(num.value);
      // (a typed number may go past the slider's ends)
      const v = Number.isFinite(typed) ? Math.max(min, typed) : Number(range.value);
      change((s) => write(s, v), true);
    };
    updaters.push(() => {
      const v = read(host.get());
      range.value = String(v);
      if (document.activeElement !== num) num.value = v.toFixed(digits);
    });
    return row(label, title, range, num);
  };
  /**
   * A number as a small pill (the view's FOV pill): dragged sideways or scrolled to change it (Shift: finer), clicked to type it.
   * `show` writes it, `parse` reads a typed one.
   */
  const pill = (title: string, min: number, max: number, step: number, show: (v: number) => string, parse: (t: string) => number, read: (s: MapSettings) => number, write: (s: MapSettings, v: number) => void) => {
    const el = make("div", "ui-num mapMix");
    el.tabIndex = 0;
    el.title = title;
    el.setAttribute("role", "spinbutton");
    const value = make("span");
    el.append(value);
    const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
    const set = (v: number, final: boolean) => change((s) => write(s, clamp(v)), final);
    updaters.push(() => { value.textContent = show(read(host.get())); });
    let drag: { x: number; from: number; moved: boolean } | null = null;
    el.onpointerdown = (e) => {
      if (e.button !== 0 || el.querySelector("input")) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, from: read(host.get()), moved: false };
    };
    el.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 3) drag.moved = true;
      // (a step every 4 pixels; Shift: every 12)
      if (drag.moved) set(drag.from + (dx / (e.shiftKey ? 12 : 4)) * step, false);
    };
    el.onpointerup = () => {
      const d = drag;
      drag = null;
      if (!d) return;
      if (d.moved) set(read(host.get()), true);
      else edit();
    };
    el.onwheel = (e) => {
      e.preventDefault();
      set(read(host.get()) + (e.deltaY < 0 ? 1 : -1) * step * (e.shiftKey ? 1 : 2), true);
    };
    const edit = () => {
      const input = make("input");
      input.type = "text";
      input.value = show(read(host.get())).replace(/[^\d.\-]/g, "");
      value.replaceWith(input);
      input.focus();
      input.select();
      let done = false;
      const finish = (commit: boolean) => {
        if (done) return;
        done = true;
        input.replaceWith(value);
        const v = parse(input.value);
        if (commit && Number.isFinite(v)) set(v, true);
        else refresh();
      };
      input.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      };
      input.onblur = () => finish(true);
      for (const ev of ["pointerdown", "click", "wheel"]) input.addEventListener(ev, (e) => e.stopPropagation());
    };
    return el;
  };
  /** A segmented choice (joined buttons, only the ends rounded, as the view's modes), one of which is on. */
  const chips = <T extends string>(label: string, title: string, options: [T, string, string][], read: (s: MapSettings) => T, write: (s: MapSettings, v: T) => void) => {
    const box = make("div", "mapChoice");
    const seg = make("div", "mapSeg");
    box.append(seg);
    const buttons = options.map(([value, text, tip]) => {
      const b = make("button", "", text);
      b.type = "button";
      b.title = tip;
      b.onclick = () => change((s) => write(s, value), true);
      seg.append(b);
      return [value, b] as const;
    });
    updaters.push(() => { const v = read(host.get()); for (const [value, b] of buttons) b.classList.toggle("on", value === v); });
    return row(label, title, box);
  };

  // --- the heading: the map's name, and Reset -------------------------------------------------------------------------------
  const head = make("h3");
  const title = make("span", "accTitle", "Map");
  const reset = make("button", "", "Reset");
  reset.type = "button";
  reset.title = "The map as the game shows it: its baked light, auto exposure, fog and doors, not Pyroland";
  reset.onclick = () => { host.set(structuredClone(DEFAULT_MAP_SETTINGS), true); refresh(); };
  const keep = make("button", "", "Keep");
  keep.type = "button";
  keep.title = "Keep these settings when you load another map (off: each map starts as the game shows it)";
  const showKeep = () => keep.classList.toggle("on", host.keep.get());
  keep.onclick = () => { host.keep.set(!host.keep.get()); showKeep(); };
  showKeep();
  const tools = make("span");
  tools.append(keep, reset);
  head.append(title, tools);

  // --- light ------------------------------------------------------------------------------------------------------------------
  const lightRows = [
    chips("World", "How the map itself is lit: by the light it baked (as the game), or unlit, to light it yourself: your lights (and their shadows) and the scene's ambient light it, as an unlit map in SFM", [["baked", "Baked light", "The light the map baked, as the game shows it"], ["unlit", "Unlit", "No baked light: your lights and the scene's ambient light the map, as they light the characters"]], (s) => s.world, (s, v) => (s.world = v)),
    chips("Characters", "Who lights the characters: the map, by its light where each stands (as the game lights a model); your own lights (as with no map); or both", [["map", "Map", "The map's light where each character stands"], ["own", "My lights", "The scene's own lights, as with no map (the map still shows)"], ["mixed", "Mixed", "The map's light where each stands, and your lights over it"]], (s) => s.characters, (s, v) => (s.characters = v)),
  ];
  const [, charactersRow] = lightRows;
  // Mixed: how much of the map's light they keep, a number beside it (as the view's FOV: dragged sideways or scrolled, clicked to type)
  const mixPill = pill("How much of the map's light the characters keep under your lights (100%: all of it). Drag sideways or scroll to change it, click to type", 0, 2, 0.05, (v) => `${Math.round(v * 100)}%`, (t) => parseFloat(t) / 100, (s) => s.lightScale, (s, v) => (s.lightScale = v));
  charactersRow.querySelector(".mapChoice")!.append(mixPill);

  // --- exposure: one slider, the baked map's exposure or the unlit map's brightness ------------------------------------------------
  const exposureRow = slider("Exposure", "How bright the picture is: the game's auto exposure (it still adapts to what the view sees, within the map's own limits), times this", 0.1, 4, 0.05, (s) => s.exposure, (s, v) => (s.exposure = v));
  const brightnessRow = slider("Brightness", "How bright the stage is: the scene's ambient light on the unlit map (1: as on the characters). Your added lights keep their full strength, so a dark stage still lights up where they reach", 0, 3, 0.05, (s) => s.unlitBrightness, (s, v) => (s.unlitBrightness = v));

  // --- fog --------------------------------------------------------------------------------------------------------------------
  const fogMode = chips("Fog", "The map's own fog (from its file), none, or your own", [["map", "Map", "The fog the map has (none, if it has none)"], ["off", "Off", "No fog: the far end of the map as clear as the near"], ["custom", "Custom", "A fog of your own: its colour, where it starts and ends, how thick it gets"]], (s) => s.fog, (s, v) => {
    if (v === "custom" && !s.customFog) s.customFog = customFogOf(host.info()?.fog ?? null);
    s.fog = v;
  });
  // the map's own: which of its fog controllers (maps switch the players between them by where they are: indoors, outdoors ...)
  const controllerSelect = make("select");
  controllerSelect.title = "Which of the map's fogs: maps switch the players between them by where they are (indoors, outdoors, an underworld ...). The game starts with the first";
  controllerSelect.onchange = () => change((s) => (s.fogController = controllerSelect.value || null), true);
  const controllerRow = row("Fog of", "Which of the map's fog controllers", controllerSelect);
  let controllerKey = "";
  updaters.push(() => {
    const info = host.info();
    const names = info?.fogControllers ?? [];
    const key = names.join("|") + "|" + info?.fogStart;
    if (key !== controllerKey) {
      controllerKey = key;
      const label = (n: string, i: number) => n || `Fog ${i + 1}`;
      const start = info?.fogStart ?? null;
      controllerSelect.replaceChildren(
        new Option(start !== null ? `Game start (${label(names[start], start)})` : "Game start", ""),
        ...names.map((n, i) => new Option(label(n, i), n || `#${i}`)),
      );
    }
    controllerSelect.value = host.get().fogController ?? "";
    if (controllerSelect.selectedIndex < 0) controllerSelect.value = "";
  });
  const fogOf = (s: MapSettings) => s.customFog ?? customFogOf(host.info()?.fog ?? null);
  const fogColour = make("input");
  fogColour.type = "color";
  fogColour.title = "The fog's colour";
  fogColour.oninput = () => change((s) => (s.customFog = { ...fogOf(s), color: fogColour.value }), false);
  fogColour.onchange = () => change((s) => (s.customFog = { ...fogOf(s), color: fogColour.value }), true);
  updaters.push(() => { if (document.activeElement !== fogColour) fogColour.value = fogOf(host.get()).color; });
  const fogRows = [
    row("Colour", "The fog's colour", fogColour),
    slider("Start", "How far from the eye the fog starts (map units)", 0, 8000, 16, (s) => fogOf(s).start, (s, v) => (s.customFog = { ...fogOf(s), start: v })),
    slider("End", "How far from the eye it is thickest (map units)", 0, 16000, 16, (s) => fogOf(s).end, (s, v) => (s.customFog = { ...fogOf(s), end: v })),
    slider("Density", "How thick it gets at most (1: nothing shows through)", 0, 1, 0.01, (s) => fogOf(s).max, (s, v) => (s.customFog = { ...fogOf(s), max: v })),
  ];

  // --- doors ------------------------------------------------------------------------------------------------------------------
  const doorsRow = chips("Doors", "The map's doors: opened by the triggers the characters stand in (as the game), or held open or closed", [["auto", "Auto", "A door opens while a character stands in its trigger, as in the game"], ["open", "Open", "Every door held open"], ["closed", "Closed", "Every door held closed"]], (s) => s.doors, (s, v) => (s.doors = v));

  // --- prop fades -------------------------------------------------------------------------------------------------------------
  const propFadeRow = chips("Prop fade", "Props the map sets a fade distance on fade out far from the view and are not drawn past it, as in the game (it saves drawing them)", [["on", "On", "As the game: props fade out past the distance the map sets for them"], ["off", "Off", "Every prop drawn, however far"]], (s) => (s.propFade ? "on" : "off"), (s, v) => (s.propFade = v === "on"));

  const propVisRow = chips("Prop visibility", "Props are drawn only where the map's visibility data (its PVS) and its area portals say the view can see them, as in the game: the ones behind walls, in rooms that cannot be seen from here, are not drawn (from outside the map, all of them are)", [["on", "PVS", "As the game: only props in the parts of the map visible from the view"], ["off", "All", "Every prop drawn, wherever the view is"]], (s) => (s.propVis ? "on" : "off"), (s, v) => (s.propVis = v === "on"));

  const ccRow = chips("Colour correction", "The map's colour correction (its color_correction entities: the colour lookups it grades the picture with, weighed by how near the view is), as in the game", [["on", "On", "As the game: the picture graded by the map's colour correction"], ["off", "Off", "The picture as rendered, ungraded"]], (s) => (s.colorCorrection ? "on" : "off"), (s, v) => (s.colorCorrection = v === "on"));
  const statueRow = chips("Soldier statue", "The statue of the Soldier the game puts up on its own maps in the Soldier's holiday, in memory of Rick May, his voice (he speaks to a player standing still near him). Only on the maps the game puts it on", [["on", "On", "The statue put up where the game puts it"], ["off", "Off", "No statue (as the game the rest of the year)"]], (s) => (s.soldierStatue ? "on" : "off"), (s, v) => (s.soldierStatue = v === "on"));
  const worldVisRow = chips("Brush visibility", "The map's brush faces (walls, floors, terrain) are drawn only where its visibility data (its PVS) says the view can see them, and only in the areas seen through its area portals (a closed door's, a window's past its fade distance, or one off the screen shuts what is behind it), as in the game (from outside the map, all of them are)", [["on", "PVS", "As the game: only the faces in the parts of the map visible from the view"], ["off", "All", "Every face drawn, wherever the view is"]], (s) => (s.worldVis ? "on" : "off"), (s, v) => (s.worldVis = v === "on"));

  // --- Pyroland ---------------------------------------------------------------------------------------------------------------
  const pyroRow = chips("Pyroland", "The map as Pyrovision shows it (the Pyro's view: pastel colours, its own sky), as the game draws it with the Pyrovision Goggles", [["off", "Off", "The map as everyone sees it"], ["on", "On", "The map as Pyrovision shows it"]], (s) => (s.pyroland ? "on" : "off"), (s, v) => (s.pyroland = v === "on"));
  const forceBox = make("input");
  forceBox.type = "checkbox";
  forceBox.onchange = () => change((s) => (s.pyrolandForce = forceBox.checked), true);
  const forceLabel = make("label", "mapForce");
  forceLabel.append(forceBox, document.createTextNode(" Force on unsupported maps"));
  forceLabel.title = "The game only makes Pyroland of the maps it lists (2Fort, Badlands, Dustbowl, Gravel Pit, Viaduct, Hightower, Badwater, Gold Rush, Doomsday). Forced, this map's materials that have a Pyroland look (the game's shared textures) get it too; its own custom textures stay as they are";
  const forceRow = row("", "", forceLabel);
  const borderRow = chips("Border", "Pyrovision's painted border around the view, with its rippling edges, as the game draws it (pyro_vignette)", [["on", "On", "The painted border, as in the game"], ["off", "Off", "No border"]], (s) => (s.pyroBorder ? "on" : "off"), (s, v) => (s.pyroBorder = v === "on"));
  const pyroNote = make("div", "mapNote", "TF2 doesn't make Pyroland of this map.");
  const pyroNoteRow = row("", "", pyroNote);
  updaters.push(() => { forceBox.checked = host.get().pyrolandForce; });

  // --- spawn points -----------------------------------------------------------------------------------------------------------
  const spawnSelect = make("select");
  spawnSelect.title = "The map's spawn points (where the game puts the players of a team)";
  const viewButton = make("button", "", "View");
  viewButton.type = "button";
  viewButton.title = "Look at this spawn point";
  viewButton.onclick = () => host.viewSpawn(Number(spawnSelect.value));
  spawnSelect.onchange = () => host.viewSpawn(Number(spawnSelect.value));
  const moveButton = make("button", "", "Move here");
  moveButton.type = "button";
  moveButton.onclick = () => host.moveToSpawn(Number(spawnSelect.value));
  const spawnButtons = make("div", "mapSpawnButtons");
  spawnButtons.append(viewButton, moveButton);
  const spawnRow = row("Spawn", "The map's spawn points: look at one, or put the selected characters on it", spawnSelect);
  const spawnButtonsRow = row("", "", spawnButtons);
  let spawnKey = "";

  // (a row names itself: the groups are parted by a line, not headed by their one row's name again)
  const spawnGap = make("div", "mapGap");
  // (the settings that belong to the one above them, indented under it with a line down their side: hidden with it)
  const sub = (...rows: HTMLElement[]) => { const g = make("div", "mapSub"); g.append(...rows); return g; };
  const [worldRow, ...otherLightRows] = lightRows;
  el.append(
    head,
    worldRow, sub(exposureRow, brightnessRow), ...otherLightRows,
    make("div", "mapGap"),
    fogMode, sub(controllerRow, ...fogRows), doorsRow, propFadeRow, propVisRow, worldVisRow, ccRow,
    make("div", "mapGap"),
    statueRow,
    make("div", "mapGap"),
    pyroRow, sub(pyroNoteRow, forceRow, borderRow),
    spawnGap, spawnRow, spawnButtonsRow,
  );

  /** Shows the settings as they are now (after an undo, or when the map has loaded). */
  function refresh() {
    const info = host.info();
    el.hidden = !info;
    if (!info) return;
    const s = host.get();
    title.textContent = info.name;
    title.title = `Map: ${info.name}`;
    for (const u of updaters) u();
    mixPill.hidden = s.characters !== "mixed";
    // (the same place: the baked map's exposure, or how brightly the unlit one is lit)
    exposureRow.hidden = s.world !== "baked";
    brightnessRow.hidden = s.world !== "unlit";
    for (const r of fogRows) r.hidden = s.fog !== "custom";
    controllerRow.hidden = s.fog !== "map" || info.fogControllers.length < 2;
    doorsRow.hidden = !info.hasDoors;
    // (an unsupported map: a note, and the choice to force it)
    pyroNoteRow.hidden = forceRow.hidden = info.pyrolandSupported || !s.pyroland;
    borderRow.hidden = !s.pyroland || !(info.pyrolandSupported || s.pyrolandForce);
    const key = info.name + info.spawns.length;
    if (key !== spawnKey) {
      spawnKey = key;
      const count = new Map<number, number>();
      spawnSelect.replaceChildren(...info.spawns.map((sp, i) => {
        const n = (count.get(sp.team) ?? 0) + 1;
        count.set(sp.team, n);
        return new Option(`${sp.team === 2 ? "RED" : sp.team === 3 ? "BLU" : "Any team"} ${n}`, String(i));
      }));
    }
    spawnGap.hidden = spawnRow.hidden = spawnButtonsRow.hidden = !info.spawns.length;
    const can = host.canMove();
    moveButton.disabled = !can;
    moveButton.title = can ? "Put the selected characters on this spawn point, facing as the game faces its players" : "Select a character first (then click the map's row again)";
  }
  return { el, refresh };
}

/** The map's settings as a scene file keeps them (only what differs from the game's), checked: what is not a setting is left out. */
export function parseMapSettings(raw: unknown): Partial<MapSettings> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
  const one = <T extends string>(v: unknown, options: readonly T[]) => (options.includes(v as T) ? (v as T) : undefined);
  const out: Partial<MapSettings> = {};
  const world = one(r.world, ["baked", "unlit"] as const);
  if (world) out.world = world;
  const characters = one(r.characters, ["map", "own", "mixed"] as const);
  if (characters) out.characters = characters;
  const unlitBrightness = num(r.unlitBrightness, 0, 10);
  if (unlitBrightness !== undefined) out.unlitBrightness = unlitBrightness;
  const lightScale = num(r.lightScale, 0, 10);
  if (lightScale !== undefined) out.lightScale = lightScale;
  const exposure = num(r.exposure, 0.01, 50);
  if (exposure !== undefined) out.exposure = exposure;
  const fog = one(r.fog, ["map", "off", "custom"] as const);
  if (fog) out.fog = fog;
  if (typeof r.fogController === "string" && r.fogController) out.fogController = r.fogController.slice(0, 200);
  const f = r.customFog as Record<string, unknown> | null | undefined;
  if (f && typeof f === "object" && typeof f.color === "string" && /^#[0-9a-f]{6}$/i.test(f.color)) {
    const start = num(f.start, 0, 1e6), end = num(f.end, 0, 1e6), max = num(f.max, 0, 1);
    if (start !== undefined && end !== undefined && max !== undefined) out.customFog = { color: f.color.toLowerCase(), start, end, max };
  }
  const doors = one(r.doors, ["auto", "open", "closed"] as const);
  if (doors) out.doors = doors;
  if (typeof r.pyroland === "boolean") out.pyroland = r.pyroland;
  if (typeof r.pyrolandForce === "boolean") out.pyrolandForce = r.pyrolandForce;
  if (typeof r.pyroBorder === "boolean") out.pyroBorder = r.pyroBorder;
  if (typeof r.propFade === "boolean") out.propFade = r.propFade;
  if (typeof r.propVis === "boolean") out.propVis = r.propVis;
  if (typeof r.worldVis === "boolean") out.worldVis = r.worldVis;
  if (typeof r.colorCorrection === "boolean") out.colorCorrection = r.colorCorrection;
  if (typeof r.soldierStatue === "boolean") out.soldierStatue = r.soldierStatue;
  return Object.keys(out).length ? out : undefined;
}
