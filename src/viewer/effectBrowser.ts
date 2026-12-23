/**
 * The effect browser: every particle system of the game's particles/*.pcf, as tiles that each play a short loop of the effect while they
 * are on screen (made a few at a time, see ParticleThumbs), with a search and the file they are in; more tiles come as it is scrolled.
 * It is the Particles panel (createEffectPanel) and the window of Add → Effect… and Change… (openEffectBrowser).
 */
import { modal } from "../dock/layoutDialogs";
import { spinWhile } from "../loadingSpinner";
import type { ParticleLoop, ParticleThumbs } from "./particles/particleThumbs";

/** What a tile dragged out of the browser carries: its system's name (dropped on the view, the effect is put there). */
export const EFFECT_DRAG_TYPE = "application/x-workbench-effect";

/** Tiles shown at first, and how many more come each time the end is scrolled to. */
const PAGE = 96;

export interface EffectGridOptions {
  systems: () => Promise<[string, string][]>;
  thumbs: () => ParticleThumbs | null;
  /** The system picked before (selected at first). */
  current?: string;
  /** A tile was clicked (picked). */
  onPick?: (system: string) => void;
  /** A tile was double-clicked (or Enter on it). */
  onActivate?: (system: string) => void;
}

/** The search, the file filter and the grid of moving tiles. */
const TF2 = "Team Fortress 2";
/** The game a particle file is of: a mounted Source game's (`particles/@<game>/<its path>`), else Team Fortress 2's. */
function gameOf(file: string): string {
  const m = /^particles\/@([^/]+)\//i.exec(file);
  return m ? m[1] : TF2;
}
/** A particle file as the file list shows it: its name, and its game's when it is another game's. */
function fileLabel(file: string): string {
  const m = /^particles\/@([^/]+)\/particles\/(.*)$/i.exec(file);
  return m ? `${m[2]} (${m[1]})` : file.replace(/^particles\//i, "");
}

export function createEffectGrid(opts: EffectGridOptions) {
  // (laid out as the Props panel: a bar (search, game), the files on the left as its folders are, the tiles on the right)
  const el = document.createElement("div");
  el.className = "effectGridWrap";
  const head = document.createElement("div");
  head.className = "propBar";
  const search = document.createElement("input");
  search.type = "search";
  search.className = "text propSearch";
  search.placeholder = "Search effects…";
  search.spellcheck = false;
  /** The particle file whose effects are shown ("": all of them), picked in the files pane as a folder is in the Props panel. */
  const fileSel = { value: "" };
  // (the game an effect is of: Team Fortress 2's, or a mounted Source game's, `particles/@<game>/...`)
  const gameSel = document.createElement("select");
  gameSel.className = "propGame";
  gameSel.title = "Only the effects of one game (Team Fortress 2, or a Source game mounted in Content sources)";
  gameSel.hidden = true;
  head.append(search, gameSel);
  const body = document.createElement("div");
  body.className = "propBody";
  const files = document.createElement("div");
  files.className = "propFolders";
  files.setAttribute("role", "tree");
  const grid = document.createElement("div");
  grid.className = "propGrid effectGrid";
  body.append(files, grid);
  const status = document.createElement("span");
  status.className = "dim hint effectStatus propCount";
  /** The picked effect's file, exactly as the game has it (and its system), for the footer. */
  const path = document.createElement("span");
  path.className = "pickedPath";
  // (scrolled near the end: the next page of tiles comes)
  const more = document.createElement("div");
  more.className = "effectGridMore";
  el.append(head, body);

  let all: [string, string][] = [];
  let loaded = false;
  let shown = PAGE;
  let picked: string | null = opts.current ?? null;
  /** The tiles on screen now, with their loop once it is made. */
  const visible = new Map<HTMLCanvasElement, { system: string; loop?: ParticleLoop }>();
  let closed = false;

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const canvas = entry.target as HTMLCanvasElement;
      const system = canvas.dataset.system!;
      if (!entry.isIntersecting) { visible.delete(canvas); continue; }
      const slot: { system: string; loop?: ParticleLoop } = { system };
      visible.set(canvas, slot);
      const thumbs = opts.thumbs();
      if (!thumbs) continue;
      // (the TF logo turns over the tile until its loop is made, as over a prop's picture)
      const pic = canvas.parentElement ?? canvas;
      void spinWhile(pic, thumbs.get(system, () => !closed && visible.get(canvas) === slot)).then((loop) => {
        if (loop instanceof Error) {
          if (loop.message !== "skipped") { canvas.classList.add("failed"); canvas.title = `${system}: ${loop.message}`; }
          return;
        }
        slot.loop = loop;
      });
    }
  }, { root: grid, rootMargin: "80px" });

  // one clock for all the tiles: each draws the frame of its loop for the time now
  const tick = (now: number) => {
    if (closed) return;
    for (const [canvas, slot] of visible) {
      const loop = slot.loop;
      if (!loop?.frames.length) continue;
      const frame = loop.frames[Math.floor((now / 1000) * loop.fps) % loop.frames.length];
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  /** Where a system is: its .pcf as the game has it (a mounted game's: the path in that game, and which game), then the system's name. */
  const showPath = (system: string | null) => {
    const file = system ? all.find(([n]) => n === system)?.[1] : undefined;
    const m = file ? /^particles\/@([^/]+)\/(.*)$/i.exec(file) : null;
    path.textContent = file ? `${m ? `${m[2]} (${m[1]})` : file} · ${system}` : "";
    path.title = path.textContent;
  };

  const choose = (system: string) => {
    picked = system;
    showPath(system);
    for (const t of grid.querySelectorAll<HTMLElement>(".effectTile")) t.classList.toggle("on", t.dataset.system === system);
    opts.onPick?.(system);
  };

  const tile = (name: string, f: string) => {
    const t = document.createElement("button");
    t.type = "button";
    t.className = "propTile effectTile" + (name === picked ? " on" : "");
    t.dataset.system = name;
    t.title = `${name}\n${fileLabel(f)}`;
    const canvas = document.createElement("canvas");
    canvas.className = "propThumb";
    canvas.width = canvas.height = 112;
    canvas.dataset.system = name;
    const pic = document.createElement("span");
    pic.className = "effectPic";
    pic.append(canvas);
    const label = document.createElement("span");
    label.textContent = name;
    t.append(pic, label);
    // (dragged onto the view: put there, with the effect itself playing where it will be while it is dragged)
    t.draggable = true;
    t.ondragstart = (e) => {
      choose(name);
      e.dataTransfer?.setData(EFFECT_DRAG_TYPE, name);
      e.dataTransfer?.setData("text/plain", name);
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setDragImage(canvas, canvas.clientWidth / 2, canvas.clientHeight / 2); }
    };
    t.onclick = () => choose(name);
    t.ondblclick = () => opts.onActivate?.(name);
    t.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); opts.onActivate?.(name); } };
    observer.observe(canvas);
    return t;
  };

  const matching = () => {
    const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
    const file = fileSel.value, game = gameSel.value;
    return all.filter(([name, f]) => (!file || f === file) && (!game || gameOf(f) === game) && words.every((w) => name.toLowerCase().includes(w)));
  };
  /** The files pane, as the Props panel's folders: back to all of them, which one is open, and the files of the game picked. */
  const fillFiles = () => {
    const ofGame = all.filter(([, f]) => !gameSel.value || gameOf(f) === gameSel.value);
    const counts = new Map<string, number>();
    for (const [, f] of ofGame) counts.set(f, (counts.get(f) ?? 0) + 1);
    if (fileSel.value && !counts.has(fileSel.value)) fileSel.value = "";
    const rows: HTMLElement[] = [];
    const here = document.createElement("div");
    here.className = "propHere";
    if (fileSel.value) {
      const back = document.createElement("button");
      back.className = "propFolder propBack";
      back.textContent = "◀ Back";
      back.title = "Back to every file";
      back.onclick = () => { fileSel.value = ""; shown = PAGE; fillFiles(); render(); };
      here.textContent = fileLabel(fileSel.value);
      here.title = fileSel.value;
      rows.push(back, here);
    } else {
      here.textContent = `particles  (${ofGame.length})`;
      rows.push(here);
      for (const f of [...counts.keys()].sort((a, b) => fileLabel(a).localeCompare(fileLabel(b)))) {
        const b = document.createElement("button");
        b.className = "propFolder";
        b.textContent = `📄 ${fileLabel(f)}  (${counts.get(f)})`;
        b.title = f;
        b.onclick = () => { fileSel.value = f; shown = PAGE; fillFiles(); render(); };
        rows.push(b);
      }
    }
    files.replaceChildren(...rows);
    files.scrollTop = 0;
  };
  const moreObserver = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && !more.hidden) { shown += PAGE; render(true); }
  }, { root: grid, rootMargin: "300px" });
  const render = (append = false) => {
    moreObserver.disconnect();
    const list = matching();
    if (append) {
      // (only the new tiles: the ones there keep their pictures)
      const have = grid.querySelectorAll(".effectTile").length;
      more.remove();
      for (const [name, f] of list.slice(have, shown)) grid.append(tile(name, f));
    } else {
      observer.disconnect();
      visible.clear();
      grid.replaceChildren();
      for (const [name, f] of list.slice(0, shown)) grid.append(tile(name, f));
      grid.scrollTop = 0;
    }
    more.hidden = list.length <= shown;
    grid.append(more);
    if (!more.hidden) moreObserver.observe(more);
    status.textContent = `${list.length} effect${list.length === 1 ? "" : "s"}`;
  };

  search.oninput = () => { shown = PAGE; render(); };
  gameSel.onchange = () => { shown = PAGE; fillFiles(); render(); };

  /** Lists the effects (once). */
  const load = () => {
    if (loaded) return;
    loaded = true;
    status.textContent = "Loading the game's effects…";
    void opts.systems().then((list) => {
      all = list;
      showPath(picked);
      const games = [...new Set(list.map(([, f]) => gameOf(f)).filter((g) => g !== TF2))].sort();
      gameSel.length = 0;
      gameSel.add(new Option("All games", ""));
      gameSel.add(new Option(TF2, TF2));
      for (const g of games) gameSel.add(new Option(g, g));
      gameSel.hidden = !games.length;
      fillFiles();
      render();
    }).catch((err) => {
      loaded = false;
      const text = err instanceof Error ? err.message : String(err);
      // (asked for before the game's files are read, at the start: asked again once they are, a moment later)
      if (/not been indexed/i.test(text) && !closed) {
        status.textContent = "Reading the game's files… the effects are listed once that is done.";
        setTimeout(() => { if (!closed) load(); }, 1500);
        return;
      }
      status.textContent = `Could not list the effects: ${text}`;
    });
  };

  return {
    el,
    /** The bar at the top (search, game): the panel puts its Add button in it, as the Props panel has it. */
    bar: head,
    search,
    status,
    /** The picked effect's file (see showPath): for the footer. */
    path,
    load,
    /** Lists them again, when they were listed (a game's content switched on or off). */
    reload: () => { if (!loaded) return; loaded = false; load(); },
    picked: () => picked,
    dispose: () => { closed = true; observer.disconnect(); moreObserver.disconnect(); },
  };
}

/** The browser as a window (Add → Effect…, Change…): resolves with the effect picked, or null. */
export function openEffectBrowser(opts: {
  systems: () => Promise<[string, string][]>;
  thumbs: ParticleThumbs;
  title?: string;
  /** The system picked before (selected when the browser opens). */
  current?: string;
  ok?: string;
}): Promise<string | null> {
  return modal((card, done) => {
    card.classList.add("effectBrowser");
    const title = document.createElement("h3");
    title.textContent = opts.title ?? "Add an effect";
    const foot = document.createElement("div");
    foot.className = "effectBrowserFoot";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "primary";
    add.textContent = opts.ok ?? "Add";
    add.disabled = !opts.current;
    const finish = (value: string | null) => { grid.dispose(); done(value); };
    const grid = createEffectGrid({
      systems: opts.systems,
      thumbs: () => opts.thumbs,
      ...(opts.current ? { current: opts.current } : {}),
      onPick: () => { add.disabled = false; },
      onActivate: (system) => finish(system),
    });
    foot.append(grid.status, grid.path, cancel, add);
    card.append(title, grid.el, foot);
    cancel.onclick = () => finish(null);
    add.onclick = () => { const p = grid.picked(); if (p) finish(p); };
    grid.load();
    return grid.search;
  }) as Promise<string | null>;
}

/** The Particles panel: the same browser, docked; Add (or a double click) puts the effect in the scene. */
export function createEffectPanel(root: HTMLElement, host: { systems: () => Promise<[string, string][]>; thumbs: () => ParticleThumbs | null; add: (system: string) => void }) {
  root.classList.add("effectPanel", "propPane");
  const add = document.createElement("button");
  add.type = "button";
  add.className = "propAdd";
  add.textContent = "Add";
  add.title = "Put the picked effect in the scene where the view looks (or double-click it)";
  add.disabled = true;
  const grid = createEffectGrid({
    systems: host.systems,
    thumbs: host.thumbs,
    onPick: () => { add.disabled = false; },
    onActivate: (system) => host.add(system),
  });
  add.onclick = () => { const p = grid.picked(); if (p) host.add(p); };
  grid.bar.append(add);
  const foot = document.createElement("div");
  foot.className = "itemFoot";
  foot.append(grid.status, grid.path);
  root.append(grid.el, foot);
  // (a Source game's content switched on or off in Content sources: its particles come or go)
  window.addEventListener("tf2wb-content-changed", () => grid.reload());
  // (listed when the panel is first seen: the list is not wanted before)
  const seen = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { grid.load(); seen.disconnect(); } });
  seen.observe(root);
}
