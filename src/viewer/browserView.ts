import { EDITED_TITLE } from "./editedItems";
import { icon } from "../icons";

/** The thumbnails / list switch and the size slider of the cosmetics and weapons browsers, and the tiles they draw. */

export type BrowserMode = "grid" | "list";

interface BrowserLook {
  mode: BrowserMode;
  /** Width of a thumbnail in pixels; in the list it sets the height of a row. */
  size: number;
}

export const MIN_SIZE = 64;
export const MAX_SIZE = 180;
export const DEFAULT_SIZE = 88;
/** From this thumbnail width on, the thumbnails carry the item's name. */
export const NAMED_FROM = 104;

/** Reads a saved look; anything unusable gives the default one. */
export function parseLook(text: string | null): BrowserLook {
  try {
    const raw = text ? JSON.parse(text) : null;
    const size = Number(raw?.size);
    return {
      mode: raw?.mode === "list" ? "list" : "grid",
      size: Number.isFinite(size) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size))) : DEFAULT_SIZE,
    };
  } catch {
    return { mode: "grid", size: DEFAULT_SIZE };
  }
}

const GRID_ICON = icon("layoutGrid");
const LIST_ICON = icon("list");

/**
 * Puts a mode button and a size slider at the start of `bar`, and makes `list` follow them. The choice is kept per browser
 * (`key`) between runs.
 */
export function createBrowserView(bar: HTMLElement, list: HTMLElement, key: string) {
  const storeKey = `tf2workbench.browser.${key}`;
  let look: BrowserLook;
  try {
    look = parseLook(localStorage.getItem(storeKey));
  } catch {
    look = parseLook(null);
  }
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "iconBtn viewToggle";
  const size = document.createElement("input");
  size.type = "range";
  size.className = "viewSize";
  size.min = String(MIN_SIZE);
  size.max = String(MAX_SIZE);
  size.step = "4";
  size.setAttribute("aria-label", "Size");
  size.title = "Size of the thumbnails (the height of the rows in the list)";
  const apply = () => {
    list.dataset.view = look.mode;
    list.style.setProperty("--tile", `${look.size}px`);
    if (look.mode === "grid" && look.size >= NAMED_FROM) list.dataset.names = "";
    else delete list.dataset.names;
    toggle.innerHTML = look.mode === "grid" ? LIST_ICON : GRID_ICON;
    toggle.title = look.mode === "grid" ? "Show a list" : "Show thumbnails";
    toggle.setAttribute("aria-label", toggle.title);
    size.value = String(look.size);
    try {
      localStorage.setItem(storeKey, JSON.stringify(look));
    } catch {
      /* the choice just is not kept */
    }
  };
  toggle.onclick = () => {
    look = { ...look, mode: look.mode === "grid" ? "list" : "grid" };
    apply();
  };
  size.oninput = () => {
    look = { ...look, size: Number(size.value) };
    apply();
  };
  bar.prepend(toggle, size);
  apply();
  return { mode: () => look.mode };
}

export type BrowserSort = "newest" | "alpha";

const NEWEST_ICON = icon("clock");
const ALPHA_ICON = icon("arrowDownAZ");

/**
 * A button at the start of `bar` that switches the order of a browser between newest first and A–Z; its icon shows the order the
 * list has now. The choice is kept per browser (`key`) between runs, and `changed` is called when it changes.
 */
export function createBrowserSort(bar: HTMLElement, key: string, fallback: BrowserSort, changed: () => void) {
  const storeKey = `tf2workbench.browser.${key}.sort`;
  let order: BrowserSort = fallback;
  try {
    const saved = localStorage.getItem(storeKey);
    if (saved === "newest" || saved === "alpha") order = saved;
  } catch {
    /* the default stays */
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "iconBtn sortToggle";
  const apply = () => {
    button.innerHTML = order === "newest" ? NEWEST_ICON : ALPHA_ICON;
    button.title = order === "newest" ? "Newest first (click for A–Z)" : "A–Z (click for newest first)";
    button.setAttribute("aria-label", button.title);
    try {
      localStorage.setItem(storeKey, order);
    } catch {
      /* the choice just is not kept */
    }
  };
  button.onclick = () => {
    order = order === "newest" ? "alpha" : "newest";
    apply();
    changed();
  };
  bar.prepend(button);
  apply();
  return { order: () => order, button };
}

/**
 * A "Sort by" menu for a list (the war paints, the unusual effects): its orders, the one shown first, kept between sessions as the
 * browsers' sort is.
 */
export function createSortSelect<T extends string>(host: HTMLElement, key: string, orders: readonly (readonly [T, string])[], fallback: T, changed: () => void) {
  const storeKey = `tf2workbench.browser.${key}.sortBy`;
  const select = document.createElement("select");
  select.className = "sortBy";
  select.title = "Sort by";
  for (const [value, label] of orders) select.add(new Option(label, value));
  let order: T = fallback;
  try {
    const saved = localStorage.getItem(storeKey);
    if (saved && orders.some(([v]) => v === saved)) order = saved as T;
  } catch {
    /* the default stays */
  }
  select.value = order;
  select.onchange = () => {
    order = select.value as T;
    try {
      localStorage.setItem(storeKey, order);
    } catch {
      /* the choice just is not kept */
    }
    changed();
  };
  host.append(select);
  return { order: () => order, element: select };
}

/**
 * Fills a `<select>` with options in groups (`<optgroup>` labels), in the order given; an empty label leaves its options out of a group.
 */
export function addGrouped(select: HTMLSelectElement, groups: [label: string, options: HTMLOptionElement[]][]) {
  for (const [label, options] of groups) {
    if (!label) { options.forEach((o) => select.add(o)); continue; }
    const group = document.createElement("optgroup");
    group.label = label;
    group.append(...options);
    select.append(group);
  }
}

/** One item of a browser: a picture, its name and a line under it (the list shows both; thumbnails show the name when large). */
/** The marks of an item only usable sometimes: worn only at Halloween or a full moon, seen only in Pyroland (the Mann-ual's icons). */
const HALLOWEEN_ICON = new URL("../assets/halloween.webp", import.meta.url).href;
const PYROLAND_ICON = new URL("../assets/pyroland.webp", import.meta.url).href;
export const isRestricted = (item: { halloween?: boolean; pyroland?: boolean }) => !!(item.halloween || item.pyroland);

/**
 * The restricted items' filter of a list (Halloween and Pyroland items): all, without them, or only them; kept between sessions, one
 * setting for every list. `shows(item)` says whether an item passes it.
 */
export function createRestrictedFilter(host: HTMLElement, changed: () => void) {
  const key = "tf2workbench.browser.restricted";
  const select = document.createElement("select");
  select.className = "restrictedFilter";
  select.title = "The items only worn at Halloween or a full moon, and those only seen in Pyroland";
  for (const [value, label] of [["all", "Restricted: include"], ["hide", "Restricted: hide"], ["only", "Restricted: only"]]) select.add(new Option(label, value));
  try { select.value = localStorage.getItem(key) ?? "all"; } catch { /* all */ }
  if (!select.value) select.value = "all";
  select.onchange = () => {
    try { localStorage.setItem(key, select.value); } catch { /* not kept */ }
    for (const other of document.querySelectorAll<HTMLSelectElement>("select.restrictedFilter")) other.value = select.value;
    changed();
  };
  host.append(select);
  return { shows: (item: { halloween?: boolean; pyroland?: boolean }) => select.value === "all" || (select.value === "only") === isRestricted(item) };
}

export function makeTile(opts: { title: string; quality: string; on: boolean; name: string; sub: string; paintable?: boolean; edited?: boolean; halloween?: boolean; pyroland?: boolean; unobtainable?: boolean }): HTMLElement {
  const tile = document.createElement("div");
  tile.className = "tile" + (opts.on ? " on" : "");
  tile.style.setProperty("--q", opts.quality);
  tile.title = opts.title;
  const img = document.createElement("span");
  img.className = "tileImg";
  const name = document.createElement("span");
  name.className = "tileName";
  name.textContent = opts.name;
  const sub = document.createElement("span");
  sub.className = "tileSub";
  sub.textContent = opts.sub;
  tile.append(img, name, sub);
  if (opts.paintable) {
    const paint = document.createElement("i");
    paint.className = "tilePaint";
    paint.title = "Paintable";
    tile.append(paint);
  }
  if (opts.halloween || opts.pyroland || opts.unobtainable) {
    const marks = document.createElement("span");
    marks.className = "tileMarks";
    // (where the restricted icons go: an item no one can have in game)
    if (opts.unobtainable) {
      const bang = document.createElement("span");
      bang.className = "tileUnobtainable";
      bang.textContent = "!";
      bang.title = "Unobtainable: can't be had in game";
      marks.append(bang);
    }
    for (const [on, icon, title] of [[opts.halloween, HALLOWEEN_ICON, "Halloween / Full Moon restricted"], [opts.pyroland, PYROLAND_ICON, "Only seen in Pyroland"]] as const) {
      if (!on) continue;
      const img = document.createElement("img");
      img.src = icon;
      img.alt = "";
      img.title = title;
      marks.append(img);
    }
    tile.append(marks);
  }
  if (opts.edited) {
    const mark = document.createElement("i");
    mark.className = "tileEdited";
    mark.textContent = "!";
    mark.title = EDITED_TITLE;
    tile.append(mark);
  }
  return tile;
}

/** Shows the loaded picture on a tile. */
export function setTileImage(tile: HTMLElement, url: string) {
  const img = tile.querySelector<HTMLElement>(".tileImg");
  if (img) img.style.backgroundImage = `url(${url})`;
}
