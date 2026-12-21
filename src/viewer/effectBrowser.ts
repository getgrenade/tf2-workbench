/**
 * The effect browser (Add → Effect…): every particle system of the game's particles/*.pcf, as tiles that each play a short loop of the
 * effect while they are on screen (made a few at a time, see ParticleThumbs), with a search and the file they are in. Picking one (double
 * click, or Add) gives its name back.
 */
import { modal } from "../dock/layoutDialogs";
import type { ParticleLoop, ParticleThumbs } from "./particles/particleThumbs";

/** Tiles shown at first, and how many more each "Show more" adds. */
const PAGE = 96;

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
    const head = document.createElement("div");
    head.className = "effectBrowserHead";
    const title = document.createElement("h3");
    title.textContent = opts.title ?? "Add an effect";
    const search = document.createElement("input");
    search.type = "search";
    search.className = "text";
    search.placeholder = "Search the effects by name…";
    search.spellcheck = false;
    const fileSel = document.createElement("select");
    fileSel.title = "Only the effects of one particle file";
    fileSel.add(new Option("All files", ""));
    head.append(title, search, fileSel);
    const grid = document.createElement("div");
    grid.className = "effectGrid";
    const foot = document.createElement("div");
    foot.className = "effectBrowserFoot";
    const status = document.createElement("span");
    status.className = "dim hint";
    const more = document.createElement("button");
    more.type = "button";
    more.textContent = "Show more";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const add = document.createElement("button");
    add.type = "button";
    add.className = "primary";
    add.textContent = opts.ok ?? "Add";
    add.disabled = true;
    foot.append(status, more, cancel, add);
    card.append(head, grid, foot);

    let all: [string, string][] = [];
    let shown = PAGE;
    let picked: string | null = opts.current ?? null;
    /** The tiles on screen now, with their loop once it is made. */
    const visible = new Map<HTMLCanvasElement, { system: string; loop?: ParticleLoop }>();
    let closed = false;
    const finish = (value: string | null) => { closed = true; observer.disconnect(); done(value); };

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const canvas = entry.target as HTMLCanvasElement;
        const system = canvas.dataset.system!;
        if (!entry.isIntersecting) { visible.delete(canvas); continue; }
        const slot: { system: string; loop?: ParticleLoop } = { system };
        visible.set(canvas, slot);
        void opts.thumbs.get(system, () => !closed && visible.get(canvas) === slot).then((loop) => {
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

    const choose = (system: string) => {
      picked = system;
      for (const t of grid.querySelectorAll<HTMLElement>(".effectTile")) t.classList.toggle("on", t.dataset.system === system);
      add.disabled = false;
      status.textContent = system;
    };

    const render = () => {
      observer.disconnect();
      visible.clear();
      grid.replaceChildren();
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const file = fileSel.value;
      const list = all.filter(([name, f]) => (!file || f === file) && words.every((w) => name.toLowerCase().includes(w)));
      for (const [name, f] of list.slice(0, shown)) {
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "effectTile" + (name === picked ? " on" : "");
        tile.dataset.system = name;
        tile.title = `${name}\n${f}`;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 112;
        canvas.dataset.system = name;
        const label = document.createElement("span");
        label.textContent = name;
        tile.append(canvas, label);
        tile.onclick = () => choose(name);
        tile.ondblclick = () => finish(name);
        grid.append(tile);
        observer.observe(canvas);
      }
      more.hidden = list.length <= shown;
      if (!picked) status.textContent = `${list.length} effect${list.length === 1 ? "" : "s"}`;
    };

    search.oninput = () => { shown = PAGE; render(); };
    fileSel.onchange = () => { shown = PAGE; render(); };
    more.onclick = () => { shown += PAGE; render(); };
    cancel.onclick = () => finish(null);
    add.onclick = () => { if (picked) finish(picked); };
    status.textContent = "Loading the game's effects…";
    void opts.systems().then((list) => {
      all = list;
      const files = [...new Set(list.map(([, f]) => f))].sort();
      for (const f of files) fileSel.add(new Option(f.replace(/^particles\//i, ""), f));
      if (picked) { search.value = ""; status.textContent = picked; add.disabled = false; }
      render();
    }).catch((err) => { status.textContent = `Could not list the effects: ${err instanceof Error ? err.message : String(err)}`; });
    return search;
  }) as Promise<string | null>;
}
