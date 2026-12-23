import { openMenu, type MenuItem } from "./popMenu";
import { spinWhile } from "../loadingSpinner";
import { editedItems, EDITED_TITLE } from "./editedItems";
import { isRobotOnlyItem, isUnobtainableItem } from "./robotItems";
import { loadItemDb, reloadItemDb } from "./itemCatalog";
import { itemMatches } from "./itemSearch";
import { attachItemTooltip, itemColor, itemTooltipLines } from "./itemTooltip";
import { spellPaints, spellSwatch } from "./spellPaints";
import { onSettingsChange, settings } from "../settingsStore";
import { itemIcon } from "./itemIcons";
import { createBrowserSort, createBrowserView, createRestrictedFilter, makeTile, setTileImage } from "./browserView";
import { itemImageFor, itemUsableBy, newestFirst, styleLabel, type ItemDb, type ItemInfo, type PaintInfo } from "./payload";
import { UNUSUAL_ICON } from "./unusualIcon";

export interface ItemsEls {
  search: HTMLInputElement;
  /** Row of class-scope buttons (`data-scope`: "", "all", "multi" or "solo"). */
  scopes: HTMLElement;
  /** Cycles the sort order. */
  /** Row of equip-region buttons, rebuilt from the items the class can wear. */
  regions: HTMLElement;
  /** Toggle button: show the medals and badges in the list. */
  medals: HTMLButtonElement;
  /** Selects every equipped cosmetic (to paint them all at once). */
  selectAll: HTMLButtonElement;
  /** Reloads the workshop cosmetics (the importer's zips). */
  refresh: HTMLButtonElement;
  list: HTMLElement;
  equipped: HTMLElement;
  count: HTMLElement;
  /** The row under the list, which gets the thumbnails / list button and the size slider. */
  foot: HTMLElement;
  /** Empties the search box. */
  clear: HTMLButtonElement;
  /** Takes off every cosmetic (the locked ones stay on). */
  removeAll: HTMLButtonElement;
}

/** An equipped cosmetic with its (optional) paint can. */
export interface Equipped {
  item: ItemInfo;
  paint: PaintInfo | null;
  /** Index into `item.styles` (0 for items without styles). */
  style: number;
  /** Not worn for the moment (the eye on its card): it stays in the loadout, to be shown again. */
  hidden?: boolean;
  /** Worn in this team's skin (0 RED, 1 BLU) whatever the character's team; absent: the character's. */
  skin?: 0 | 1;
  /** An item with a building pose of its own (the Hotrod): "down" puts it in that pose (the mask over the face); absent: its usual one. */
  pose?: "down";
}

/** The choices of an item's building pose (see Equipped.pose). */
const POSES: { value: Equipped["pose"]; label: string }[] = [
  { value: undefined, label: "Up" },
  { value: "down", label: "Down" },
];
const poseLabel = (pose: Equipped["pose"]) => POSES.find((p) => p.value === pose)!.label;

export interface ItemsHooks {
  /** Game class name of the displayed class (`demoman`, not `demo`). */
  gameClass: () => string;
  /** The game classes of every character that picks apply to (several when characters are selected together). */
  classes?: () => string[];
  /** An item was put on (or taken off) the displayed character: the other selected characters get the same. */
  toggled?: (item: ItemInfo, equip: boolean) => void;
  /** The paint or the style of equipped items was changed on the displayed character: the other selected characters that wear them get the same. */
  restyled?: (changes: { item: number; paint?: PaintInfo | null; style?: number; hidden?: boolean; skin?: 0 | 1 | null; pose?: "down" | null }[]) => void;
  /** Everything was taken off the displayed character: the other selected characters lose theirs too. */
  cleared?: () => void;
  /** Called with the full loadout whenever it changes (items or paints). */
  apply: (loadout: Equipped[]) => Promise<void>;
  /** Whether items that share an equip region may be worn together (a setting; off: equipping one replaces the others). */
  allowOverlap: () => boolean;
  /** The item being built in the compiler while it is worn by the displayed character, or null; it is painted like a cosmetic (to preview paints on it). */
  temporary?: () => { name: string; paintable: boolean; paint: PaintInfo | null } | null;
  /** Takes the temporary item off. */
  removeTemporary?: () => void;
  /** Paints the temporary item (null takes the paint off). */
  paintTemporary?: (paint: PaintInfo | null) => void;
  /** Opens just this item, alone, in a scene of its own. */
  inspect: (item: ItemInfo) => void;
  /** Makes a worn item a model of its own where it is on the character (a prop to move and pose), before it is taken off him. */
  detach?: (item: ItemInfo) => void;
  /** More of one worn cosmetic's popup (its unusual effect), or null. */
  itemSection?: (item: number) => HTMLElement | null;
  /** The Halloween spells of a worn cosmetic besides its paint (its footprints, Voices From Below), put at the end with the spell paints. */
  itemSpells?: (item: number) => HTMLElement | null;
  /** The name of the unusual effect over a worn cosmetic, or null (its card shows the unusual icon). */
  unusualOf?: (item: number) => string | null;
  /** Opens the Styles panel of a workshop item (its styles, and the zips linked to it as styles) at a screen position. */
  workshopStyles?: (item: ItemInfo, x: number, y: number) => void;
  /** The right-click menu's entry that sends an item to a promo board, as a picture of it alone (with its boards to pick from). */
  sendToBoard?: (item: ItemInfo) => MenuItem | null;
  /** Items that must stay on (a promo shot's promoted items): they are not taken off, nor replaced by an item of their region. */
  locked?: () => number[];
  /** An item was not put on (or taken off) because of a locked one (`because`: the locked item it would have replaced). */
  refused?: (item: ItemInfo, because: ItemInfo | null) => void;
}

const MAX_ROWS = 600;

/** The id the item being built in the compiler goes by while it is worn (no item of the game or the workshop has it): what a click on it picks. */
export const TEMPORARY_ITEM = -1;

const SORTS = {
  newest: newestFirst,
  alpha: (a: ItemInfo, b: ItemInfo) => a.displayName.localeCompare(b.displayName),
};

const isSolo = (i: ItemInfo) => i.classes.length === 1;

const CLASS_LABEL: Record<string, string> = { scout: "Scout", soldier: "Soldier", pyro: "Pyro", demoman: "Demoman", heavyweapons: "Heavy", engineer: "Engineer", medic: "Medic", sniper: "Sniper", spy: "Spy" };

/** "whole_head" -> "Whole head". */
const regionLabel = (r: string) => (r.charAt(0).toUpperCase() + r.slice(1)).replace(/_/g, " ");

const hex = (packed: number) => `#${packed.toString(16).padStart(6, "0")}`;

/** The fill of a paint's swatch: its colour, or for a team paint (Team Spirit ...) RED and BLU split along the diagonal. */
function paintFill(paint: PaintInfo): string {
  if (paint.spell !== undefined) return spellSwatch(paint.spell);
  if (paint.rgb2 === undefined || paint.rgb2 === null || paint.rgb2 === paint.rgb) return hex(paint.rgb);
  return `linear-gradient(to top right, ${hex(paint.rgb)} 50%, ${hex(paint.rgb2)} 50%)`;
}
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Cosmetics browser: filter by class / slot / text, click to equip, conflicts resolved by equip region.
 * Each equipped paintable item takes its own paint from the palette (the paint cans of items_game.txt).
 */
export function createItemsUi(els: ItemsEls, hooks: ItemsHooks) {
  let db: ItemDb | null = null;
  /** Everything the user equipped, in equip order. Items the current class cannot wear are kept (hidden) so they return when switching back. */
  let loadout: Equipped[] = [];
  /** The item that palette clicks paint. */
  let activeId: number | null = null;
  let iconObserver: IntersectionObserver | null = null;
  let scope = "solo";
  /** Pick mode (the Styles panel): the list shows the workshop items, and a click on one that `accept` allows calls `pick` instead of putting it on. */
  let picking: { accept: (item: ItemInfo) => boolean; pick: (item: ItemInfo) => void } | null = null;
  /**
   * The characters the picks go to are of different classes: only items all of them can wear are listed (the Class scope is All-class
   * meanwhile; the Workshop one stays, listing the workshop items all of them can wear).
   */
  const mixedClasses = () => (hooks.classes?.() ?? []).length > 1;
  const activeScope = () => (mixedClasses() && scope === "solo" ? "shared" : scope);
  let region = "";
  let showMedals = false;
  // (the robots' own cosmetics come and go with their setting)
  onSettingsChange(() => { if (db) renderList(); });
  createBrowserView(els.foot, els.list, "cosmetics");
  const sorter = createBrowserSort(els.foot, "cosmetics", "newest", () => renderList());
  const restricted = createRestrictedFilter(els.foot, () => renderList());
  const scopeButtons = [...els.scopes.querySelectorAll<HTMLButtonElement>("button")];

  async function ensureDb() {
    if (db) return;
    try {
      db = await loadItemDb();
    } catch (e) {
      els.count.textContent = `could not load items_game.txt: ${String(e)}`;
    }
  }

  /** Whether two equipped items occupy conflicting equip regions (items_game `equip_conflicts`). */
  function conflicts(a: ItemInfo, b: ItemInfo): boolean {
    const table = db?.equipConflicts ?? {};
    for (const ra of a.equipRegions) {
      for (const rb of b.equipRegions) {
        if (ra === rb || table[ra]?.includes(rb) || table[rb]?.includes(ra)) return true;
      }
    }
    return false;
  }

  /** The part of the loadout that the displayed class can wear. */
  const visible = () => {
    const cls = hooks.gameClass();
    return loadout.filter((e) => itemUsableBy(e.item, cls));
  };

  function changed() {
    renderEquipped();
    renderPaintMenu();
    renderList();
    void hooks.apply(visible());
  }

  /** The right-click menu of an item: inspect it, send it to a promo board; a workshop item's styles too. */
  const itemMenu = (item: ItemInfo, x: number, y: number): MenuItem[] => {
    const send = hooks.sendToBoard?.(item);
    return [
      { label: "Inspect", run: () => hooks.inspect(item) },
      ...(item.workshop && hooks.workshopStyles ? [{ label: "Styles…", run: () => hooks.workshopStyles!(item, x, y) }] : []),
      ...(send ? [{ ...send, separator: true }] : []),
    ];
  };

  function renderEquipped() {
    els.equipped.innerHTML = "";
    const shown = visible();
    closeStyleMenu();
    for (const e of shown) {
      const card = document.createElement("div");
      card.className = "equip" + (selection.has(e.item.id) ? " active" : "") + (e.hidden ? " off" : "");
      card.dataset.item = String(e.item.id);
      const dot = e.paint ? `<i class="dot" style="background:${paintFill(e.paint)}" title="${escapeHtml(e.paint.displayName)}"></i>` : "";
      // the eye: the item is taken off for the moment and stays in the loadout (the ✕ takes it out)
      const eye = `<b class="eye" title="${e.hidden ? "Show it again" : "Hide it (it stays in the loadout)"}">${e.hidden ? "◌" : "●"}</b>`;
      const mark = editedItems.has(e.item.id) ? `<i class="tileEdited" title="${escapeHtml(EDITED_TITLE)}">!</i>` : "";
      const effect = hooks.unusualOf?.(e.item.id) ?? null;
      const star = effect ? `<img class="unusualBadge" src="${UNUSUAL_ICON}" alt="" title="${escapeHtml(`Unusual effect: ${effect}`)}">` : "";
      card.innerHTML = `<div class="equipIcon">${dot}${eye}${mark}${star}<b class="x" title="Remove">✕</b></div><div class="equipName">${escapeHtml(e.item.displayName)}</div>`;
      const cardHint = e.item.paintable ? "Click to pick a paint (Shift + click selects several)" : "Cannot be painted";
      card.title = cardHint;
      attachItemTooltip(card, () => itemTooltipLines(e.item, { paint: e.paint, hint: cardHint }));
      const image = itemImageFor(e.item, e.style);
      if (image) {
        const icon = card.querySelector<HTMLElement>(".equipIcon")!;
        void spinWhile(icon, itemIcon(image)).then((url) => {
          if (url && card.isConnected) icon.style.backgroundImage = `url(${url})`;
        });
      }
      if (e.item.styles.length > 1) {
        const btn = document.createElement("button");
        btn.className = "styleBtn";
        btn.textContent = `${styleLabel(e.item, e.style)} ▾`;
        btn.title = "Change style";
        btn.onclick = (ev) => {
          ev.stopPropagation();
          openStyleMenu(btn, e);
        };
        card.appendChild(btn);
      }
      if (e.item.buildActivity) {
        // the Hotrod: its mask up or down over the Engineer's face
        const btn = document.createElement("button");
        btn.className = "styleBtn";
        btn.textContent = `Pose: ${poseLabel(e.pose)} ▾`;
        btn.title = "Change pose";
        btn.onclick = (ev) => {
          ev.stopPropagation();
          openPoseMenu(btn, e);
        };
        card.appendChild(btn);
      }
      card.oncontextmenu = (ev) => {
        ev.preventDefault();
        // (a worn item can come off as a model of its own, a prop where it was on him: it is taken out of the loadout)
        const detach: MenuItem[] = hooks.detach && !e.hidden ? [{ label: "Detach as a prop", hint: "a model of its own", run: () => {
          hooks.detach!(e.item);
          loadout = loadout.filter((x) => x.item.id !== e.item.id);
          selection.delete(e.item.id);
          if (activeId === e.item.id) activeId = visible().at(-1)?.item.id ?? null;
          changed();
        } }] : [];
        openMenu({ x: ev.clientX, y: ev.clientY }, [...itemMenu(e.item, ev.clientX, ev.clientY), ...detach.map((d, i) => (i === 0 ? { ...d, separator: true } : d))]);
      };
      card.onclick = (ev) => {
        if ((ev.target as HTMLElement).classList.contains("x")) {
          loadout = loadout.filter((x) => x.item.id !== e.item.id);
          selection.delete(e.item.id);
          if (activeId === e.item.id) activeId = visible().at(-1)?.item.id ?? null;
          changed();
        } else if ((ev.target as HTMLElement).classList.contains("eye")) {
          const hidden = !e.hidden;
          loadout = loadout.map((x) => (x.item.id === e.item.id ? { ...x, hidden } : x));
          changed();
          hooks.restyled?.([{ item: e.item.id, hidden }]);
        } else {
          // click an equipped item to paint it: its paint chart opens under it; Shift + click adds it to (or takes it out of) the selection
          const r = card.getBoundingClientRect();
          openPaintMenu(e.item.id, r.left, r.bottom + 4, ev.shiftKey);
        }
      };
      els.equipped.appendChild(card);
    }
    const temp = hooks.temporary?.();
    if (temp) {
      const card = document.createElement("div");
      card.className = "equip temp" + (selection.has(TEMPORARY_ITEM) ? " active" : "");
      const dot = temp.paint ? `<i class="dot" style="background:${paintFill(temp.paint)}" title="${escapeHtml(temp.paint.displayName)}"></i>` : "";
      card.innerHTML = `<div class="equipIcon">${dot}<b class="x" title="Remove">✕</b></div><div class="equipName">${escapeHtml(temp.name)}</div><div class="equipName dim">temporary</div>`;
      card.title = `The item from the Compiler tab; it stays until removed here or the compiler item is emptied. ${temp.paintable ? "Click to pick a paint (Shift + click selects several)" : "Cannot be painted: no material of it is Paintable"}`;
      card.onclick = (ev) => {
        if ((ev.target as HTMLElement).classList.contains("x")) { hooks.removeTemporary?.(); return; }
        const r = card.getBoundingClientRect();
        openPaintMenu(TEMPORARY_ITEM, r.left, r.bottom + 4, ev.shiftKey);
      };
      els.equipped.appendChild(card);
    }
  }

  let styleMenu: HTMLElement | null = null;

  function closeStyleMenu() {
    styleMenu?.remove();
    styleMenu = null;
  }

  /** The dropdown for choosing an equipped item's style, anchored under its button. */
  function openStyleMenu(anchor: HTMLElement, e: Equipped) {
    const wasOpenFor = styleMenu?.dataset.item;
    closeStyleMenu();
    if (wasOpenFor === String(e.item.id)) return;
    const menu = document.createElement("div");
    menu.className = "styleMenu";
    menu.dataset.item = String(e.item.id);
    e.item.styles.forEach((_, i) => {
      const row = document.createElement("div");
      row.className = "styleOpt" + (i === e.style ? " on" : "");
      row.textContent = styleLabel(e.item, i);
      row.onclick = (ev) => {
        ev.stopPropagation();
        e.style = i;
        closeStyleMenu();
        changed();
        hooks.restyled?.([{ item: e.item.id, style: i }]);
      };
      menu.appendChild(row);
    });
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - 170))}px`;
    menu.style.top = `${r.bottom + 2}px`;
    document.body.appendChild(menu);
    styleMenu = menu;
  }
  /** The dropdown for an item's building pose (see Equipped.pose), in the style menu's place. */
  function openPoseMenu(anchor: HTMLElement, e: Equipped) {
    const wasOpenFor = styleMenu?.dataset.item;
    closeStyleMenu();
    if (wasOpenFor === `pose${e.item.id}`) return;
    const menu = document.createElement("div");
    menu.className = "styleMenu";
    menu.dataset.item = `pose${e.item.id}`;
    for (const p of POSES) {
      const row = document.createElement("div");
      row.className = "styleOpt" + (p.value === e.pose ? " on" : "");
      row.textContent = p.label;
      row.onclick = (ev) => {
        ev.stopPropagation();
        if (p.value) e.pose = p.value; else delete e.pose;
        closeStyleMenu();
        changed();
        hooks.restyled?.([{ item: e.item.id, pose: p.value ?? null }]);
      };
      menu.appendChild(row);
    }
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - 170))}px`;
    menu.style.top = `${r.bottom + 2}px`;
    document.body.appendChild(menu);
    styleMenu = menu;
  }
  window.addEventListener("click", closeStyleMenu);

  // --- the paint menu: a chart of paints that opens on the item that was clicked (in the list on the right or on the model) ---
  // Several equipped items can be selected (Shift + click on their cards); a paint picked in the chart is then applied to all of them.
  // Clicking anywhere else closes the chart and clears the selection.
  let paintMenu: HTMLElement | null = null;
  const selection = new Set<number>();
  let paintOpenedAt = 0;
  /** The chart is in the Properties panel (the item picked in the outliner or the view), not a popup: a click elsewhere leaves it. */
  let paintDocked: number | null = null;

  function closePaintMenu() {
    const had = paintMenu !== null || selection.size > 0;
    paintMenu?.remove();
    paintMenu = null;
    paintDocked = null;
    selection.clear();
    if (had) renderEquipped();
  }
  window.addEventListener("click", (ev) => {
    if (!paintMenu || paintDocked !== null || performance.now() - paintOpenedAt < 80 || paintMenu.contains(ev.target as Node)) return;
    closePaintMenu();
  });
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && paintDocked === null) closePaintMenu();
  });
  /** The chart of one item put in `host` (the Properties panel), with everything its popup has: its paint, team skin, style, war paint ... */
  function dockPaintMenu(itemId: number, host: HTMLElement) {
    if (paintDocked === itemId && paintMenu?.parentElement === host) return;
    // (a chart open as a popup, from a card, stays: the panel has it again once it is closed)
    if (paintMenu && paintDocked === null) return;
    closeStyleMenu();
    closePaintMenu();
    if (!paintTargets().some((e) => e.item.id === itemId)) return;
    const menu = document.createElement("div");
    menu.className = "paintMenu docked";
    host.appendChild(menu);
    paintMenu = menu;
    paintDocked = itemId;
    selection.add(itemId);
    renderPaintMenu();
    renderEquipped();
  }

  /**
   * Opens the paint chart for an equipped item near a screen position (nothing when the item is not equipped). With `extend` the item
   * is added to the selection (or taken out of it when it is in it) and the chart stays where it is.
   */
  /** `corner`: the chart goes in the bottom left corner of that box (the 3D view's), whatever `x` and `y` say. */
  function openPaintMenu(itemId: number, x: number, y: number, extend = false, corner?: DOMRect) {
    if (!paintTargets().some((e) => e.item.id === itemId)) return;
    closeStyleMenu();
    activeId = itemId;
    if (extend && paintMenu) {
      if (selection.has(itemId)) selection.delete(itemId);
      else selection.add(itemId);
      paintOpenedAt = performance.now();
      renderEquipped();
      renderPaintMenu();
      return;
    }
    closePaintMenu();
    selection.add(itemId);
    showPaintMenu(x, y, corner);
  }

  /** What the chart can paint: the worn cosmetics, and the temporary compiler item as one more (under TEMPORARY_ITEM; its paint is kept by the hooks). */
  function paintTargets(): { item: Pick<ItemInfo, "id" | "displayName" | "paintable">; paint: PaintInfo | null }[] {
    const temp = hooks.temporary?.();
    return temp ? [...visible(), { item: { id: TEMPORARY_ITEM, displayName: temp.name, paintable: temp.paintable }, paint: temp.paint }] : visible();
  }

  /** Selects every equipped cosmetic and opens the paint chart for all of them. */
  function selectAllEquipped(x: number, y: number) {
    const all = paintTargets();
    if (all.length === 0) return;
    closeStyleMenu();
    closePaintMenu();
    for (const e of all) selection.add(e.item.id);
    showPaintMenu(x, y);
  }

  function showPaintMenu(x: number, y: number, corner?: DOMRect) {
    const menu = document.createElement("div");
    menu.className = "paintMenu";
    document.body.appendChild(menu);
    paintMenu = menu;
    paintOpenedAt = performance.now();
    renderPaintMenu();
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    if (corner) { x = corner.left + 12; y = corner.bottom - h - 12; }
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - w - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - h - 4))}px`;
    renderEquipped();
  }

  function renderPaintMenu() {
    const menu = paintMenu;
    const chosen = paintTargets().filter((e) => selection.has(e.item.id));
    if (!menu || chosen.length === 0) {
      closePaintMenu();
      return;
    }
    const paintable = chosen.filter((e) => e.item.paintable);
    menu.innerHTML = "";
    const title = document.createElement("div");
    title.className = "paintTitle";
    const names = chosen.length === 1 ? chosen[0].item.displayName : `${chosen.length} cosmetics`;
    const same = paintable.length > 0 && paintable.every((e) => (e.paint?.id ?? null) === (paintable[0].paint?.id ?? null));
    title.textContent =
      paintable.length === 0
        ? `${names} cannot be painted.`
        : `Paint for ${names}: ${same ? (paintable[0].paint ? paintable[0].paint.displayName : "none") : "mixed"}`;
    menu.appendChild(title);
    // the team skin it is worn in: the character's, or RED or BLU whatever the team (a BLU cosmetic on a RED character)
    // (the item being built in the compiler is worn in the character's team)
    const wearing = chosen.filter((e): e is Equipped => e.item.id !== TEMPORARY_ITEM);
    const skinRow = document.createElement("div");
    skinRow.className = "paintSkin";
    const label = document.createElement("span");
    label.textContent = "Team skin";
    skinRow.appendChild(label);
    const skinOf = (e: Equipped) => e.skin ?? null;
    const sameSkin = wearing.every((e) => skinOf(e) === skinOf(wearing[0]));
    for (const [value, name, tip] of [[null, "Auto", "The character's team"], [0, "RED", "RED's skin whatever the team"], [1, "BLU", "BLU's skin whatever the team"]] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = name;
      b.title = tip;
      b.className = sameSkin && skinOf(wearing[0]) === value ? "on" : "";
      b.onclick = () => {
        for (const e of wearing) { if (value === null) delete e.skin; else e.skin = value; }
        changed();
        hooks.restyled?.(wearing.map((e) => ({ item: e.item.id, skin: value })));
      };
      skinRow.appendChild(b);
    }
    if (wearing.length) menu.appendChild(skinRow);
    const extra = chosen.length === 1 && wearing.length === 1 ? hooks.itemSection?.(wearing[0].item.id) ?? null : null;
    if (extra) menu.appendChild(extra);
    // (its Halloween spells, at the end: under the spell paints, else under a heading of their own)
    const itemSpells = chosen.length === 1 && wearing.length === 1 ? hooks.itemSpells?.(wearing[0].item.id) ?? null : null;
    const spellHead = document.createElement("div");
    spellHead.className = "paintSpellHead";
    spellHead.textContent = "Halloween spells";
    const endSpells = (withHead: boolean) => { if (itemSpells) { if (withHead) menu.appendChild(spellHead); menu.appendChild(itemSpells); } };
    if (paintable.length === 0) return endSpells(true);
    const palette = document.createElement("div");
    palette.className = "palette";
    const swatch = (paint: PaintInfo | null) => {
      const b = document.createElement("button");
      b.className = "swatch" + (paint === null ? " none" : "") + (paint?.spell !== undefined ? " spell" : "") + (same && (paintable[0].paint?.id ?? null) === (paint?.id ?? null) ? " sel" : "");
      if (paint) b.style.background = paintFill(paint);
      b.title = paint ? (paint.spell !== undefined ? `Halloween spell: ${paint.displayName} (its colour moves)` : paint.displayName) : "No paint";
      b.textContent = paint ? "" : "✕";
      b.onclick = () => {
        for (const e of paintable) e.paint = paint;
        if (paintable.some((e) => e.item.id === TEMPORARY_ITEM)) hooks.paintTemporary?.(paint);
        changed();
        const worn = paintable.filter((e) => e.item.id !== TEMPORARY_ITEM);
        if (worn.length) hooks.restyled?.(worn.map((e) => ({ item: e.item.id, paint })));
      };
      return b;
    };
    palette.appendChild(swatch(null));
    for (const p of db?.paints ?? []) palette.appendChild(swatch(p));
    // Fill complete rows: the widest column count (6..14) that divides the swatches evenly, so no row is left half empty.
    const total = palette.childElementCount;
    let cols = 12;
    for (let c = 14; c >= 6; c--) {
      if (total % c === 0) {
        cols = c;
        break;
      }
    }
    palette.style.display = "grid";
    palette.style.gridTemplateColumns = `repeat(${cols}, 18px)`;
    palette.style.gap = "4px";
    palette.style.justifyContent = "center";
    menu.style.width = `${cols * 22 + 14}px`;
    menu.appendChild(palette);
    // the Halloween spell paints, apart from the paint cans: their colour moves through a cycle (when offered: Settings, General)
    if (!settings().spellPaints) return endSpells(true);
    const spells = document.createElement("div");
    spells.className = "palette spells";
    for (const p of spellPaints()) spells.appendChild(swatch(p));
    menu.append(spellHead, spells);
    endSpells(false);
  }

  function renderList() {
    els.list.innerHTML = "";
    if (!db) return;
    const cls = hooks.gameClass();
    scopeButtons[0].textContent = CLASS_LABEL[cls] ?? cls;
    const all = hooks.classes?.() ?? [cls];
    const mixed = all.length > 1;
    const shownScope = picking ? "workshop" : activeScope();
    els.list.classList.toggle("picking", picking !== null);
    scopeButtons.forEach((b) => {
      b.classList.toggle("on", (b.dataset.scope ?? "solo") === shownScope);
      b.disabled = (mixed && (b.dataset.scope ?? "solo") === "solo") || picking !== null;
      b.dataset.tip ??= b.title;
      b.title = mixed && (b.dataset.scope ?? "solo") === "solo" ? "Characters of different classes are selected: only items all of them can wear" : b.dataset.tip;
    });
    const q = els.search.value.trim().toLowerCase();
    const hideRobots = settings().hideRobotItems;
    const base = db.items.filter((i) => all.every((c) => itemUsableBy(i, c)) && (showMedals || !i.medal) && !(hideRobots && isRobotOnlyItem(i)) && (shownScope === "workshop" ? i.workshop : !i.workshop && (shownScope === "solo" ? isSolo(i) : !isSolo(i))));
    renderRegions(base);
    const matches = base
      .filter((i) => (!region || i.equipRegions.includes(region)) && (!q || itemMatches(i, q)) && restricted.shows(i))
      .sort(SORTS[sorter.order()]);
    iconObserver?.disconnect();
    iconObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const tile = e.target as HTMLElement;
          iconObserver?.unobserve(tile);
          const image = tile.dataset.image;
          if (!image) continue;
          void spinWhile(tile, itemIcon(image)).then((url) => {
            if (url && tile.isConnected) setTileImage(tile, url);
          });
        }
      },
      { root: els.list, rootMargin: "200px" },
    );
    const equipped = new Set(visible().map((e) => e.item.id));
    for (const it of matches.slice(0, MAX_ROWS)) {
      const tile = makeTile({
        title: `${it.displayName}\n${it.name} (#${it.id}) · ${it.slot}`,
        quality: itemColor(it),
        on: equipped.has(it.id),
        name: it.displayName,
        sub: it.slot,
        paintable: it.paintable,
        edited: editedItems.has(it.id),
        halloween: it.halloween,
        pyroland: it.pyroland,
        unobtainable: isUnobtainableItem(it),
      });
      if (picking) {
        const ok = picking.accept(it);
        tile.classList.toggle("pickable", ok);
        tile.classList.toggle("unpickable", !ok);
        tile.title = ok ? `Make ${it.displayName} a style of the item` : "Cannot be a style: it is a style already, or has styles of its own";
      } else attachItemTooltip(tile, () => itemTooltipLines(it)); // the game's look: name in its quality's colour, level and type, description
      tile.onclick = () => { if (picking) { if (picking.accept(it)) picking.pick(it); } else toggle(it); };
      tile.oncontextmenu = (ev) => {
        ev.preventDefault();
        openMenu({ x: ev.clientX, y: ev.clientY }, itemMenu(it, ev.clientX, ev.clientY));
      };
      if (it.image) {
        tile.dataset.image = it.image;
        iconObserver.observe(tile);
      }
      els.list.appendChild(tile);
    }
    els.count.textContent = mixed ? `${all.length} classes selected: items for all of them` : matches.length > MAX_ROWS ? `${MAX_ROWS} of ${matches.length} shown, refine the search` : "";
  }

  /** Rebuilds the region buttons from the regions present in `items` (so each shows a count and none is empty). */
  function renderRegions(items: ItemInfo[]) {
    const counts = new Map<string, number>();
    for (const i of items) for (const r of i.equipRegions) counts.set(r, (counts.get(r) ?? 0) + 1);
    if (region && !counts.has(region)) region = "";
    els.regions.innerHTML = "";
    const add = (value: string, text: string, title: string) => {
      const b = document.createElement("button");
      b.className = value === region ? "on" : "";
      b.textContent = text;
      b.title = title;
      b.onclick = () => {
        region = value;
        renderList();
      };
      els.regions.appendChild(b);
    };
    add("", "Any", "No region filter");
    for (const [r, n] of [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) add(r, `${regionLabel(r)} ${n}`, `Equip region: ${r}`);
  }

  /** A loadout with an item put on (or taken off) for a class: the same rule for every character an item is picked for. */
  function withItem(base: Equipped[], item: ItemInfo, equip: boolean, cls: string): Equipped[] {
    if (!equip) return base.filter((e) => e.item.id !== item.id);
    // Only items this class wears can conflict; hidden ones of other classes stay.
    const keep = hooks.allowOverlap() ? base : base.filter((e) => !itemUsableBy(e.item, cls) || !conflicts(e.item, item));
    return [...keep.filter((e) => e.item.id !== item.id), { item, paint: null, style: 0 }];
  }

  function toggle(item: ItemInfo) {
    const cls = hooks.gameClass();
    const equip = !visible().some((e) => e.item.id === item.id);
    // a locked item stays on: not taken off, not replaced by one that shares its region
    const locked = hooks.locked?.() ?? [];
    if (locked.length) {
      if (!equip && locked.includes(item.id)) { hooks.refused?.(item, null); return; }
      const blocker = equip && !hooks.allowOverlap() ? loadout.find((e) => locked.includes(e.item.id) && e.item.id !== item.id && itemUsableBy(e.item, cls) && conflicts(e.item, item)) : undefined;
      if (blocker) { hooks.refused?.(item, blocker.item); return; }
    }
    loadout = withItem(loadout, item, equip, cls);
    if (!equip) {
      if (activeId === item.id) activeId = visible().at(-1)?.item.id ?? null;
    } else activeId = item.id;
    changed();
    hooks.toggled?.(item, equip);
  }

  els.search.oninput = renderList;
  for (const b of scopeButtons) {
    b.onclick = () => {
      // (with characters of different classes, All-class and Workshop can be switched between; Class is off)
      if (mixedClasses() && (b.dataset.scope ?? "solo") === "solo") return;
      scope = b.dataset.scope ?? "solo";
      renderList();
    };
  }
  els.medals.onclick = () => {
    showMedals = !showMedals;
    els.medals.classList.toggle("on", showMedals);
    els.medals.setAttribute("aria-pressed", String(showMedals));
    renderList();
  };
  els.selectAll.onclick = () => {
    const r = els.selectAll.getBoundingClientRect();
    selectAllEquipped(r.left, r.bottom + 4);
  };
  els.clear.onclick = () => {
    els.search.value = "";
    renderList();
    els.search.focus();
  };
  els.removeAll.onclick = () => {
    // the locked items stay on
    const locked = hooks.locked?.() ?? [];
    loadout = loadout.filter((e) => locked.includes(e.item.id));
    activeId = null;
    changed();
    hooks.cleared?.();
  };

  // (the "!" of the edited items follows the Textures panel)
  editedItems.onChange(() => { renderList(); renderEquipped(); });
  return {
    /** The loadout of another character with an item put on or taken off, by the rule the browser uses (nothing is shown). */
    toggleFor(state: { loadout: Equipped[]; activeId: number | null }, item: ItemInfo, equip: boolean, cls: string) {
      const next = withItem(state.loadout, item, equip, cls);
      return { loadout: next, activeId: equip ? item.id : state.activeId === item.id ? next.filter((e) => itemUsableBy(e.item, cls)).at(-1)?.item.id ?? null : state.activeId };
    },
    /** The characters the picks go to changed (a selection of several, of one class or of several): the list follows. */
    targetsChanged: renderList,
    /** Pick mode: the list shows the workshop items, and a click on one that `accept` allows calls `pick` instead of putting it on. */
    startPick(accept: (item: ItemInfo) => boolean, pick: (item: ItemInfo) => void) {
      picking = { accept, pick };
      renderList();
    },
    /** Pick mode is over: the list is the browser again. */
    endPick() {
      if (!picking) return;
      picking = null;
      renderList();
    },
    /** Reads the catalog again (the workshop zips changed): the list shows the new items. */
    async reloadCatalog() {
      db = null;
      db = await reloadItemDb();
      renderList();
    },
    /** What a character wears: the loadout and the item the palette paints. */
    /** Redraws the equipped list (the temporary item came or went). */
    refreshEquipped: renderEquipped,
    /** The item's chart in the Properties panel (null: taken away when it is the one there). */
    dockPaint(itemId: number | null, host: HTMLElement) {
      if (itemId === null) { if (paintDocked !== null) closePaintMenu(); return; }
      dockPaintMenu(itemId, host);
    },
    /** An equipped item hidden or shown, as its card's eye does (the outliner's eye on its row). */
    setHidden(id: number, hidden: boolean) {
      if (!loadout.some((x) => x.item.id === id)) return;
      loadout = loadout.map((x) => (x.item.id === id ? { ...x, hidden } : x));
      changed();
      hooks.restyled?.([{ item: id, hidden }]);
    },
    /** An equipped item taken off, as its card's × does (the outliner's × on its row). */
    remove(id: number) {
      if (!loadout.some((x) => x.item.id === id)) return;
      loadout = loadout.filter((x) => x.item.id !== id);
      selection.delete(id);
      if (activeId === id) activeId = visible().at(-1)?.item.id ?? null;
      changed();
    },
    /** An equipped item's card scrolled to and flashed (picked in the outliner). */
    reveal(id: number) {
      const card = els.equipped.querySelector<HTMLElement>(`.equip[data-item="${id}"]`);
      if (!card) return;
      card.scrollIntoView({ block: "nearest" });
      card.classList.remove("flash");
      void card.offsetWidth;
      card.classList.add("flash");
    },
    getState: () => ({ loadout, activeId }),
    /** Opens the paint chart for an equipped item at a screen position, or in a box's bottom left corner (a click on the model). */
    openPaint: openPaintMenu,
    /** Shows another character's loadout (class, team and model are already theirs, nothing is applied). */
    load(state: { loadout: Equipped[]; activeId: number | null }) {
      loadout = state.loadout;
      activeId = state.activeId;
      closeStyleMenu();
      closePaintMenu();
      renderEquipped();
      renderList();
    },
    /** Call when the displayed class changes (or first shows): refreshes the list and reapplies the loadout. */
    async onClassChanged() {
      await ensureDb();
      const cls = hooks.gameClass();
      // Items equipped for different classes can now overlap in an equip region: the later one wins.
      const kept: Equipped[] = [];
      for (const e of [...loadout].reverse()) {
        if (!hooks.allowOverlap() && itemUsableBy(e.item, cls) && kept.some((k) => itemUsableBy(k.item, cls) && conflicts(k.item, e.item))) continue;
        kept.unshift(e);
      }
      loadout = kept;
      const shown = visible();
      if (!shown.some((e) => e.item.id === activeId)) activeId = shown.at(-1)?.item.id ?? null;
      renderEquipped();
      renderPaintMenu();
      renderList();
      await hooks.apply(visible());
    },
  };
}
