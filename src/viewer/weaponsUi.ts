import { editedItems } from "./editedItems";
import { spinWhile } from "../loadingSpinner";
import { isRobotOnlyItem, isUnobtainableItem } from "./robotItems";
import { onSettingsChange, settings } from "../settingsStore";
import { showContextMenu } from "./contextMenu";
import { itemIcon, trimmedItemIcon } from "./itemIcons";
import { createBrowserSort, createBrowserView, makeTile, setTileImage } from "./browserView";
import { loadItemDb } from "./itemCatalog";
import { attachItemTooltip, itemTooltipLines } from "./itemTooltip";
import { itemImageFor, schemaId, itemUsableBy, releasedNewestFirst, slotForClass, loadoutCategory, type ItemDb, type ItemInfo } from "./payload";

import { UNUSUAL_ICON } from "./unusualIcon";
import { OBJECTIVE_SLOT, objectiveFlag } from "./objectiveItems";
import { propThumbnail } from "../props/propThumbs";
import { PROP_DRAG_TYPE } from "../props/propPanel";
import { mountMap } from "../api";

export interface WeaponsEls {
  search: HTMLInputElement;
  /** Row of category buttons (`data-slot`: "" for all, else a category). */
  slots: HTMLElement;
  list: HTMLElement;
  count: HTMLElement;
  /** Empties the search box. */
  clear: HTMLButtonElement;
  /** What the character holds (its weapon or taunt), as a card like the worn cosmetics' (in front of them, in the cosmetics' row). */
  equipped: HTMLElement;
  /** The row under the list, which gets the thumbnails / list button and the size slider. */
  foot: HTMLElement;
}

export interface WeaponsHooks {
  /** Game class name of the displayed class (`demoman`, not `demo`). */
  gameClass: () => string;
  /**
   * Called whenever the held weapon (as shown for the current class) changes. `picked` is true when the user chose it,
   * false for a refresh caused by something else such as a class switch.
   */
  changed: (held: ItemInfo | null, picked: boolean) => void;
  /**
   * A weapon picked for the other hand of a pose that holds one there (the Medic's Medi Gun besides his Bonesaw): true when it went
   * there (one of that hand's slot), so the held weapon stays.
   */
  otherHand?: (weapon: ItemInfo) => boolean;
  /** What the other hand holds, shown as a card besides the held weapon's (its ✕ puts it away: `otherHandAway`). */
  otherHeld?: () => ItemInfo | null;
  otherHandAway?: () => void;
  /** The worn weapons (a shield, the Razorback: on besides the held one, one a slot) were changed by the user. */
  wornChanged?: (worn: ItemInfo[]) => void;
  /** Opens just this weapon, alone, in a scene of its own. */
  inspect: (weapon: ItemInfo) => void;
  /** Its card was clicked: its options (war paint, killstreak, Festivizer) open under the card, or close. */
  options: (weapon: ItemInfo, card: DOMRect) => void;
  /** The name of the held taunt's unusual effect, or null (its card shows the unusual icon). */
  unusualOf?: (item: ItemInfo) => string | null;
}

/** Border colours by item quality, same as the cosmetics browser. */
const QUALITY_COLOR: Record<string, string> = {
  unique: "#ffd700",
  vintage: "#476291",
  genuine: "#4d7455",
  strange: "#cf6a32",
  unusual: "#8650ac",
  haunted: "#38f3ab",
  collectors: "#aa0000",
  community: "#70b04a",
  selfmade: "#70b04a",
  valve: "#a50f79",
  normal: "#b2b2b2",
  decorated: "#7d6d00",
};

/** Text made safe to put in HTML. */
const escapeText = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const SLOT_ORDER: Record<string, number> = { primary: 0, secondary: 1, melee: 2, pda: 3, action: 4 };

/** Where the "Hide multi-class" switch is kept between sessions. */
const ONE_CLASS_KEY = "tf2workbench.weaponsOneClass";

/** Where the "Hide reskins" switch is kept between sessions. */
const NO_RESKINS_KEY = "tf2workbench.weaponsNoReskins";

/** An item more than one class has: an all-class taunt or weapon (no classes listed) or one listed for several (the Shotgun, the Frying Pan). */
export const isMultiClass = (item: ItemInfo) => item.classes.length !== 1;

/**
 * Weapon browser: the weapons the displayed class can use, as an icon grid filtered by slot and text. A character
 * holds a single weapon, so picking one replaces the previous one whatever its slot; picking the held one again
 * puts it away. A weapon that is worn (a shield, the Razorback, the Gunboats) goes on besides the held one instead, one a slot (another
 * of its slot takes its place; picked again, it comes off). A weapon the new class cannot use is hidden but remembered, like cosmetics.
 */
export function createWeaponsUi(els: WeaponsEls, hooks: WeaponsHooks) {
  let db: ItemDb | null = null;
  let held: ItemInfo | null = null;
  /** The worn weapons, one a slot (as picked, whatever the class). */
  let worn: ItemInfo[] = [];
  let iconObserver: IntersectionObserver | null = null;
  /** Selected category button: a weapon category or "taunt". */
  let category = "primary";
  /** Only the items of the displayed class alone: the multi-class taunts and weapons are hidden. */
  let oneClass = false;
  /** Only the weapons themselves: the reskins (another weapon in a different look) are hidden. */
  let noReskins = false;
  try {
    oneClass = localStorage.getItem(ONE_CLASS_KEY) === "1";
    noReskins = localStorage.getItem(NO_RESKINS_KEY) === "1";
  } catch {
    // storage unavailable: everything shows
  }

  // (the robots' own weapons come and go with their setting)
  onSettingsChange(() => { if (db) render(); });
  const shownHeld = () => (held && itemUsableBy(held, hooks.gameClass()) ? held : null);
  const shownWorn = () => worn.filter((w) => itemUsableBy(w, hooks.gameClass()));

  function render() {
    els.list.innerHTML = "";
    iconObserver?.disconnect();
    if (!db) return;
    const cls = hooks.gameClass();
    // (the PDA tab only for a class with PDA items: the Engineer and the Spy; on it with another class, his primaries instead)
    const pdaButton = els.slots.querySelector<HTMLButtonElement>('button[data-slot="pda"]');
    if (pdaButton) {
      pdaButton.hidden = !db.weapons.some((w) => itemUsableBy(w, cls) && loadoutCategory(w, cls) === "pda");
      if (pdaButton.hidden && category === "pda") {
        category = "primary";
        for (const b of els.slots.querySelectorAll<HTMLButtonElement>("button")) b.classList.toggle("on", b.dataset.slot === "primary");
      }
    }
    // (letters and digits only, both sides: "base jumper" finds The B.A.S.E. Jumper)
    const fold = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const q = fold(els.search.value);
    const slot = category;
    // newest first (a workshop taunt by its zip's date, the game's by item id), or by name
    const byName = (a: ItemInfo, b: ItemInfo) => a.displayName.localeCompare(b.displayName);
    const order = sorter.order() === "newest" ? releasedNewestFirst(db.weapons) : byName;
    // (the stock weapon of a slot at its top, whichever the order: a workshop import of one stays with the imports)
    const stockFirst = (a: ItemInfo, b: ItemInfo) => Number(!!b.baseItem && !b.workshop) - Number(!!a.baseItem && !a.workshop);
    // (the taunts keep their own order, newest released first unless A–Z is picked: the toggle shown is the tab's)
    sorter.button.hidden = category === "taunt";
    tauntSorter.button.hidden = category !== "taunt";
    // (the Objective tab's flags are everyone's: Hide multi-class leaves them; they are found by their map's name too)
    const textMatch = (w: ItemInfo) => (!oneClass || !isMultiClass(w) || w.slot === OBJECTIVE_SLOT) && (!noReskins || !w.reskin) && (!q || fold(w.displayName).includes(q) || fold(w.name).includes(q) || fold(w.typeName ?? "").includes(q) && w.slot === OBJECTIVE_SLOT);
    const matches = (category === "taunt"
      // (your imported taunts first, as your War Paints are above the game's; each group in the order picked)
      ? db.taunts.filter((t) => itemUsableBy(t, cls) && textMatch(t)).sort(tauntSorter.order() === "newest" ? releasedNewestFirst(db.taunts) : (a, b) => Number(!!b.workshop) - Number(!!a.workshop) || byName(a, b))
      : db.weapons
      .filter((w) => itemUsableBy(w, cls) && loadoutCategory(w, cls) === slot && textMatch(w) && !(settings().hideRobotItems && isRobotOnlyItem(w)))
            // (the flags in the order of their groups, as the wiki lists them; the JACK's Halloween ball right after the JACK)
            .sort((a, b) => category === OBJECTIVE_SLOT ? schemaId(a.id) - schemaId(b.id) || a.id - b.id : (SLOT_ORDER[loadoutCategory(a, cls)] ?? 9) - (SLOT_ORDER[loadoutCategory(b, cls)] ?? 9) || stockFirst(a, b) || order(a, b)));

    iconObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const tile = e.target as HTMLElement;
          iconObserver?.unobserve(tile);
          const image = tile.dataset.image;
          // (a flag has no backpack icon: a picture of its model, from the map it is packed in when it is one of a map's own)
          const model = tile.dataset.model;
          if (model) {
            const map = tile.dataset.map;
            void spinWhile(tile, (map ? mountMap(map).catch(() => undefined) : Promise.resolve()).then(() => propThumbnail(model))).then((url) => {
              if (url && tile.isConnected) setTileImage(tile, url);
            });
            continue;
          }
          if (!image) continue;
          void spinWhile(tile, tile.classList.contains("tauntTile") ? trimmedItemIcon(image) : itemIcon(image)).then((url) => {
            if (url && tile.isConnected) setTileImage(tile, url);
          });
        }
      },
      { root: els.list, rootMargin: "200px" },
    );
    const current = shownHeld();
    const wornNow = shownWorn();
    for (const w of matches) {
      const tile = makeTile({
        title: `${w.displayName}\n${w.name} (#${w.id}) · ${slotForClass(w, cls)}${w.workshop ? " · Workshop import" : ""}`,
        // (a stock weapon in Normal's grey, as the loadout shows it: the schema's "Upgradeable" copies of them are Unique)
        quality: w.workshop ? "#70b04a" : w.baseItem ? QUALITY_COLOR.normal : QUALITY_COLOR[w.quality] ?? QUALITY_COLOR.unique,
        on: current?.id === w.id || wornNow.some((x) => x.id === w.id) || hooks.otherHeld?.()?.id === w.id,
        name: w.displayName,
        sub: category === "taunt" ? "taunt" : w.slot === OBJECTIVE_SLOT ? w.typeName ?? "objective" : w.worn ? `${slotForClass(w, cls)} · worn` : slotForClass(w, cls),
        edited: editedItems.has(w.id),
        halloween: w.halloween,
        pyroland: w.pyroland,
        unobtainable: isUnobtainableItem(w),
      });
      if (category === "taunt") tile.classList.add("tauntTile");
      tile.onclick = () => pick(w);
      attachItemTooltip(tile, () => itemTooltipLines(w));
      if (category !== "taunt") {
        tile.oncontextmenu = (ev) => {
          ev.preventDefault();
          showContextMenu(ev.clientX, ev.clientY, [{ label: "Inspect", run: () => hooks.inspect(w) }]);
        };
      }
      const image = itemImageFor(w);
      const flag = objectiveFlag(w);
      if (flag && w.model) {
        tile.dataset.model = w.model;
        // (dragged into the view, it is put down there as a prop: see the view's drop)
        const model = w.model;
        tile.draggable = true;
        tile.ondragstart = (ev) => { ev.dataTransfer?.setData(PROP_DRAG_TYPE, model); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "copy"; };
        if (flag.map) tile.dataset.map = flag.map;
        iconObserver.observe(tile);
      } else if (image) {
        tile.dataset.image = image;
        iconObserver.observe(tile);
      }
      els.list.appendChild(tile);
    }
    const hidden = [oneClass && "multi-class", noReskins && category !== "taunt" && "reskins"].filter(Boolean);
    const hiddenNote = () => (hidden.length ? ` (${hidden.join(", ")} hidden)` : "");
    els.count.textContent = `${matches.length} ${category === "taunt" ? "taunt" : category === OBJECTIVE_SLOT ? "flag" : "weapon"}${matches.length === 1 ? "" : "s"}${hiddenNote()}`;
    renderEquipped();
  }

  /** The held weapon or taunt at the top, as the worn cosmetics are shown: a card with its icon, its ✕ takes it away. */
  function renderEquipped() {
    els.equipped.innerHTML = "";
    // the worn weapons, each a card with its ✕
    for (const w of shownWorn()) {
      const card = document.createElement("div");
      card.className = "equip held worn";
      card.innerHTML = `<div class="equipIcon"><b class="x" title="Take it off">✕</b></div><div class="equipName">${escapeText(w.displayName)}</div>`;
      card.title = `${w.displayName} (${slotForClass(w, hooks.gameClass())}, worn)`;
      const image = itemImageFor(w);
      const flag = objectiveFlag(w);
      if (flag && w.model) {
        const icon = card.querySelector<HTMLElement>(".equipIcon")!, model = w.model;
        void spinWhile(icon, (flag.map ? mountMap(flag.map).catch(() => undefined) : Promise.resolve()).then(() => propThumbnail(model))).then((url) => { if (url && card.isConnected) icon.style.backgroundImage = `url(${url})`; });
      } else if (image) {
        const icon = card.querySelector<HTMLElement>(".equipIcon")!;
        void spinWhile(icon, itemIcon(image)).then((url) => { if (url && card.isConnected) icon.style.backgroundImage = `url(${url})`; });
      }
      // (a click on it opens its options: a canteen's power-up, the ConTracker's style)
      card.onclick = (ev) => { if ((ev.target as HTMLElement).classList.contains("x")) pick(w); else hooks.options(w, card.getBoundingClientRect()); };
      card.oncontextmenu = (ev) => {
        ev.preventDefault();
        showContextMenu(ev.clientX, ev.clientY, [{ label: "Inspect", run: () => hooks.inspect(w) }]);
      };
      els.equipped.appendChild(card);
    }
    // what the other hand holds (a pose's second weapon), a card with its ✕
    const other = hooks.otherHeld?.() ?? null;
    if (other) {
      const card = document.createElement("div");
      card.className = "equip held worn";
      card.innerHTML = `<div class="equipIcon"><b class="x" title="Put it away">✕</b></div><div class="equipName">${escapeText(other.displayName)}</div>`;
      card.title = `${other.displayName} (in the other hand: pick another of its slot to change it)`;
      const image = itemImageFor(other);
      if (image) {
        const icon = card.querySelector<HTMLElement>(".equipIcon")!;
        void spinWhile(icon, itemIcon(image)).then((url) => { if (url && card.isConnected) icon.style.backgroundImage = `url(${url})`; });
      }
      card.onclick = (ev) => { if ((ev.target as HTMLElement).classList.contains("x")) { hooks.otherHandAway?.(); render(); } };
      els.equipped.appendChild(card);
    }
    const current = shownHeld();
    if (!current) return;
    const card = document.createElement("div");
    card.className = "equip held";
    const effect = current.slot === "taunt" ? hooks.unusualOf?.(current) ?? null : null;
    const star = effect ? `<img class="unusualBadge" src="${UNUSUAL_ICON}" alt="" title="${escapeText(`Unusual effect: ${effect}`)}">` : "";
    card.innerHTML = `<div class="equipIcon">${star}<b class="x" title="Put it away">✕</b></div><div class="equipName">${escapeText(current.displayName)}</div>`;
    card.title = `${current.displayName} (${current.slot === "taunt" ? "taunt" : slotForClass(current, hooks.gameClass())})`;
    const image = itemImageFor(current);
    if (image) {
      const icon = card.querySelector<HTMLElement>(".equipIcon")!;
      void spinWhile(icon, current.slot === "taunt" ? trimmedItemIcon(image) : itemIcon(image)).then((url) => { if (url && card.isConnected) icon.style.backgroundImage = `url(${url})`; });
    }
    card.onclick = (ev) => {
      if ((ev.target as HTMLElement).classList.contains("x")) putAway();
      else hooks.options(current, card.getBoundingClientRect());
    };
    if (current.slot !== "taunt") {
      card.oncontextmenu = (ev) => {
        ev.preventDefault();
        showContextMenu(ev.clientX, ev.clientY, [{ label: "Inspect", run: () => hooks.inspect(current) }]);
      };
    }
    els.equipped.appendChild(card);
  }

  function putAway() {
    held = null;
    render();
    hooks.changed(null, true);
  }

  function pick(w: ItemInfo) {
    if (!w.worn && w.slot !== "taunt" && hooks.otherHand?.(w)) { render(); return; }
    if (w.worn) {
      // worn besides the held weapon: one a slot (picked again, it comes off)
      const cls = hooks.gameClass();
      const on = worn.some((x) => x.id === w.id);
      worn = worn.filter((x) => x.id !== w.id && !(itemUsableBy(x, cls) && slotForClass(x, cls) === slotForClass(w, cls)));
      if (!on) worn.push(w);
      render();
      hooks.wornChanged?.(shownWorn());
      return;
    }
    held = held?.id === w.id ? null : w;
    render();
    hooks.changed(shownHeld(), true);
  }

  createBrowserView(els.foot, els.list, "weapons");
  const sorter = createBrowserSort(els.foot, "weapons.released", "newest", () => render());
  const tauntSorter = createBrowserSort(els.foot, "taunts", "newest", () => render());
  tauntSorter.button.hidden = true;
  els.search.oninput = render;
  // Hide multi-class: the all-class taunts and the weapons several classes share leave the list
  const oneClassBtn = document.createElement("button");
  oneClassBtn.className = "weaponsOneClass";
  oneClassBtn.textContent = "Hide multi-class";
  oneClassBtn.title = "Hide the taunts and weapons more than one class has (the all-class taunts, the Shotgun, the Frying Pan…): only this class's own";
  const markOneClass = () => {
    oneClassBtn.classList.toggle("on", oneClass);
    oneClassBtn.setAttribute("aria-pressed", String(oneClass));
  };
  markOneClass();
  oneClassBtn.onclick = () => {
    oneClass = !oneClass;
    try {
      localStorage.setItem(ONE_CLASS_KEY, oneClass ? "1" : "0");
    } catch {
      // storage unavailable: it lasts this session
    }
    markOneClass();
    render();
  };
  els.clear.before(oneClassBtn);
  // Hide reskins: the weapons that are another one in a different look (the Festive, Botkiller and Australium weapons, the pans) leave the list
  const noReskinsBtn = document.createElement("button");
  noReskinsBtn.className = "weaponsOneClass";
  noReskinsBtn.textContent = "Hide reskins";
  noReskinsBtn.title = "Hide the weapons that are another weapon in a different look (Festive, Botkiller and Australium weapons, the Frying Pan…)";
  const markNoReskins = () => {
    noReskinsBtn.classList.toggle("on", noReskins);
    noReskinsBtn.setAttribute("aria-pressed", String(noReskins));
  };
  markNoReskins();
  noReskinsBtn.onclick = () => {
    noReskins = !noReskins;
    try {
      localStorage.setItem(NO_RESKINS_KEY, noReskins ? "1" : "0");
    } catch {
      // storage unavailable: it lasts this session
    }
    markNoReskins();
    render();
  };
  oneClassBtn.after(noReskinsBtn);
  const buttons = [...els.slots.querySelectorAll<HTMLButtonElement>("button")];
  for (const b of buttons) {
    b.onclick = () => {
      category = b.dataset.slot ?? "primary";
      buttons.forEach((x) => x.classList.toggle("on", x === b));
      render();
    };
  }
  els.clear.onclick = () => {
    els.search.value = "";
    render();
    els.search.focus();
  };

  editedItems.onChange(() => render());
  return {
    reloadCatalog(next: ItemDb) { db = next; render(); },
    /** Redraws the held item's card (its unusual icon). */
    refreshEquipped: () => renderEquipped(),
    /** The held item as picked, even when the displayed class cannot use it. */
    getHeld: () => held,
    /** Shows another character's held item (nothing is applied). */
    load(item: ItemInfo | null) {
      held = item;
      render();
    },
    /** The held weapon if the displayed class can use it, else null. */
    held: shownHeld,
    /** The worn weapons as picked, whatever the class. */
    getWorn: () => worn.slice(),
    /** Shows another character's worn weapons (nothing is applied). */
    loadWorn(items: ItemInfo[]) {
      worn = items.slice();
      render();
    },
    /** Call when the displayed class changes (or first shows). */
    async onClassChanged() {
      if (!db) {
        try {
          db = await loadItemDb();
        } catch (e) {
          els.count.textContent = `could not load items_game.txt: ${String(e)}`;
          return;
        }
      }
      render();
      hooks.changed(shownHeld(), false);
    },
  };
}
