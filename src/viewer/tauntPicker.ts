import { trimmedItemIcon } from "./itemIcons";

/** A taunt the picker offers: its item id, name and icon (the item's image path, or none). */
export interface TauntChoice {
  id: number;
  name: string;
  image: string | null;
  /** One of your imported taunts: they come first. */
  workshop?: boolean;
}

/** The taunts played in play mode last (item ids, newest first): the picker puts them first. Remembered. */
const RECENT_KEY = "tf2workbench.recentPlayTaunts";
const RECENT_SIZE = 8;
function recentTaunts(): number[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "number") : []; } catch { return []; }
}
export function rememberTaunt(id: number) {
  const list = [id, ...recentTaunts().filter((x) => x !== id)].slice(0, RECENT_SIZE);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* not remembered */ }
}

/**
 * Play mode's taunt picker (G): a grid of the class's taunts over the view. The mouse is play mode's (captured), so the picker has a
 * cursor of its own that the mouse moves; the wheel scrolls, typing narrows the list by name. The taunt under the cursor is the pick.
 */
export class TauntPicker {
  private root: HTMLDivElement | null = null;
  private grid!: HTMLDivElement;
  private filter!: HTMLDivElement;
  private cursor!: HTMLDivElement;
  private tiles: { el: HTMLElement; choice: TauntChoice }[] = [];
  private text = "";
  private x = 0;
  private y = 0;
  private hovered: TauntChoice | null = null;

  constructor(private readonly host: HTMLElement) {}

  get isOpen() { return !!this.root; }

  /** Shows the taunts (`current`: the one on now, marked, with the cursor on it). */
  open(choices: TauntChoice[], current: number | null) {
    this.close();
    const recent = recentTaunts();
    const rank = (c: TauntChoice) => { const i = recent.indexOf(c.id); return i < 0 ? Infinity : i; };
    // (your imported taunts first, then the ones played last, then by name)
    const sorted = [...choices].sort((a, b) => Number(!!b.workshop) - Number(!!a.workshop) || rank(a) - rank(b) || a.name.localeCompare(b.name));
    const root = document.createElement("div");
    root.className = "tauntPicker";
    const head = document.createElement("div");
    head.className = "tauntPickerHead";
    const title = document.createElement("span");
    title.textContent = "Taunts";
    this.filter = document.createElement("div");
    this.filter.className = "tauntPickerFilter";
    const keys = document.createElement("span");
    keys.className = "tauntPickerKeys";
    keys.textContent = "Click to play · G for your weapon's taunt · type to search · Esc to cancel";
    head.append(title, this.filter, keys);
    this.grid = document.createElement("div");
    this.grid.className = "tauntPickerGrid";
    this.tiles = sorted.map((choice) => {
      const el = document.createElement("div");
      el.className = "tauntPickerTile" + (choice.id === current ? " current" : "") + (recent.includes(choice.id) ? " recent" : "");
      const img = document.createElement("div");
      img.className = "tauntPickerImg";
      if (choice.image) void trimmedItemIcon(choice.image).then((url) => { if (url) img.style.backgroundImage = `url("${url}")`; });
      const name = document.createElement("div");
      name.className = "tauntPickerName";
      name.textContent = choice.name;
      el.append(img, name);
      this.grid.append(el);
      return { el, choice };
    });
    this.cursor = document.createElement("div");
    this.cursor.className = "tauntPickerCursor";
    root.append(head, this.grid, this.cursor);
    this.host.append(root);
    this.root = root;
    this.text = "";
    this.syncFilter();
    // the cursor starts on the taunt on now (else the first)
    const start = this.tiles.find((t) => t.choice.id === current)?.el ?? this.tiles[0]?.el;
    start?.scrollIntoView({ block: "nearest" });
    const box = root.getBoundingClientRect();
    const r = start?.getBoundingClientRect();
    this.x = r ? r.left + r.width / 2 - box.left : box.width / 2;
    this.y = r ? r.top + r.height / 2 - box.top : box.height / 2;
    this.place();
  }

  /** Moves the cursor by a mouse movement (pixels). */
  move(dx: number, dy: number) {
    if (!this.root) return;
    const box = this.root.getBoundingClientRect();
    this.x = Math.min(Math.max(this.x + dx, 0), box.width - 1);
    this.y = Math.min(Math.max(this.y + dy, 0), box.height - 1);
    // at the grid's top or bottom edge it scrolls
    const g = this.grid.getBoundingClientRect();
    const at = box.top + this.y;
    if (at > g.bottom - 12) this.grid.scrollTop += Math.max(0, at - (g.bottom - 12));
    else if (at < g.top + 12 && at > g.top - 40) this.grid.scrollTop -= Math.max(0, g.top + 12 - at);
    this.place();
  }

  /** Scrolls the list a row a step. */
  wheel(steps: number) {
    if (!this.root) return;
    const row = this.tiles.find((t) => !t.el.hidden)?.el.getBoundingClientRect().height ?? 80;
    this.grid.scrollTop += steps * (row + 6);
    this.place();
  }

  /** Narrows the list by a typed letter (Backspace takes one off). */
  type(key: string) {
    if (!this.root) return;
    this.text = key === "Backspace" ? this.text.slice(0, -1) : this.text + key;
    this.syncFilter();
    this.place();
  }

  /** Closes the picker; gives the taunt that was under the cursor. */
  close(): TauntChoice | null {
    const picked = this.hovered;
    this.root?.remove();
    this.root = null;
    this.hovered = null;
    this.tiles = [];
    return picked;
  }

  private syncFilter() {
    const words = this.text.toLowerCase().split(/\s+/).filter(Boolean);
    for (const t of this.tiles) t.el.hidden = !words.every((w) => t.choice.name.toLowerCase().includes(w));
    this.filter.textContent = this.text;
    this.filter.hidden = !this.text;
    this.grid.dataset.empty = this.tiles.some((t) => !t.el.hidden) ? "" : `No taunt matches "${this.text}"`;
    // (typing puts the cursor on the first match)
    if (this.text && this.root) {
      const first = this.tiles.find((t) => !t.el.hidden)?.el;
      if (first) {
        this.grid.scrollTop = 0;
        const box = this.root.getBoundingClientRect(), r = first.getBoundingClientRect();
        this.x = r.left + r.width / 2 - box.left;
        this.y = r.top + r.height / 2 - box.top;
      }
    }
  }

  /** Puts the cursor where it is and lights the taunt under it. */
  private place() {
    if (!this.root) return;
    this.cursor.style.transform = `translate(${this.x}px, ${this.y}px)`;
    const box = this.root.getBoundingClientRect();
    const px = box.left + this.x, py = box.top + this.y;
    const g = this.grid.getBoundingClientRect();
    const inGrid = px >= g.left && px <= g.right && py >= g.top && py <= g.bottom;
    let hit: { el: HTMLElement; choice: TauntChoice } | null = null;
    if (inGrid) for (const t of this.tiles) {
      if (t.el.hidden) continue;
      const r = t.el.getBoundingClientRect();
      if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) { hit = t; break; }
    }
    for (const t of this.tiles) t.el.classList.toggle("hover", t === hit);
    this.hovered = hit?.choice ?? null;
  }
}
