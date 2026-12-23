import { icon as svgIcon, type IconName } from "../icons";
/** A drop-down menu panel with sub-menus that open to the side when you hover (or click) an entry, like the Add menu of 3D editors. */

export interface MenuItem {
  label: string;
  /** SVG path data on an 18 x 18 grid (stroked), shown before the label. */
  icon?: IconName;
  /** A picture shown before the label in place of an icon (a game's app icon): its URL. */
  image?: string;
  /** Such a picture still being read: shown when it comes, while the entry is still shown (null: none). */
  imageLater?: () => Promise<string | null | undefined>;
  /** Dim text after the label. */
  hint?: string;
  /** Sub-menu: opens beside the entry. */
  children?: MenuItem[];
  /** Called when the entry is picked (not for an entry with a sub-menu); `ctrl` says whether Ctrl was held. */
  run?: (mod: { ctrl: boolean }) => void;
  disabled?: boolean;
  /** A thin line before this entry. */
  separator?: boolean;
  /** A small dim title before this entry (after its line), naming the group of entries it starts. */
  section?: string;
  /**
   * A small icon button at the end of the section's title (adds to the group). The menu stays open: when `run` gives a list, it is
   * shown in place of this panel's (the group with what was added).
   */
  sectionAction?: { icon: IconName; title: string; disabled?: boolean; run: () => MenuItem[] | void };
  /**
   * A row of small buttons in place of the entry (quick picks side by side): each is picked as an entry is (its `label`, `run`,
   * `disabled`, `hint` as its tooltip; `checked` lights it up). The entry's own label and run are not used.
   */
  chips?: MenuItem[];
  /** Shows a check mark (true) or an empty place (false) before the label. */
  checked?: boolean;
  /** The menu stays open when the entry is picked (its check mark turns over). */
  keepOpen?: boolean;
  /**
   * A small × at the end of the entry that deletes what it stands for: it calls this (the entry itself is not picked) and closes the
   * menu, or, when it gives a list, keeps the menu open with that list in place of this panel's (the group without what was deleted).
   */
  remove?: () => MenuItem[] | void;
  /** What the × says when the pointer rests on it. */
  removeTitle?: string;
  /**
   * Its sub-menu's search box looks through the entries of all the sub-menus under it (the map list's: the maps, not their game
   * modes), listing what it finds in place of the panel's entries.
   */
  deepSearch?: boolean;
  /** The entry can also be dragged out of the menu (into the view, to put what it adds where it is dropped): the drag carries this. */
  drag?: { type: string; data: string };
  /** A picture shown beside the menu while the pointer rests on the entry (a map's thumbnail): its URL, null when it has none. */
  preview?: () => Promise<string | null>;
}

/** The picture of the entry the pointer rests on (MenuItem.preview), beside its panel. */
let previewBox: HTMLElement | null = null;
let previewAsk = 0;
function hidePreview() { previewAsk++; previewBox?.remove(); previewBox = null; }
async function showPreview(item: MenuItem, row: HTMLElement, panel: HTMLElement) {
  const ask = ++previewAsk;
  const url = await item.preview?.().catch(() => null);
  if (ask !== previewAsk || !url || !row.isConnected) return;
  previewBox?.remove();
  const box = document.createElement("div");
  box.className = "popPreview";
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  // (the picture alone: the entry beside it already names it)
  box.append(img);
  document.body.append(box);
  previewBox = box;
  // (beside the panel, on the side with room, level with the entry; a folder's on the side its entries do not open to, when there is room)
  const p = panel.getBoundingClientRect(), r = row.getBoundingClientRect(), b = box.getBoundingClientRect();
  const right = p.right + 6 + b.width <= window.innerWidth, left = p.left - 6 - b.width >= 4;
  const x = (item.children ? left || !right : !right) ? Math.max(4, p.left - 6 - b.width) : p.right + 6;
  box.style.left = `${x}px`;
  box.style.top = `${Math.max(4, Math.min(window.innerHeight - b.height - 4, r.top + r.height / 2 - b.height / 2))}px`;
}

const OPEN_DELAY = 140;
/** A menu with more entries than this has a search box at its top (a few hundred addons). */
const SEARCH_AT = 24;

/** Opens the menu under `anchor` (or at a point). It closes on a pick, a click outside, Escape, a scroll or a window change. */
export function openMenu(anchor: HTMLElement | { x: number; y: number }, items: MenuItem[]) {
  document.querySelector(".popMenuRoot")?.dispatchEvent(new Event("popmenu-close"));
  const levels: HTMLElement[] = [];
  const root = document.createElement("div");
  root.className = "popMenuRoot";
  document.body.append(root);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const close = () => {
    clearTimeout(timer);
    hidePreview();
    root.remove();
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", close);
    window.removeEventListener("resize", close);
    window.removeEventListener("wheel", onWheel, true);
  };
  root.addEventListener("popmenu-close", close);
  const onDown = (e: PointerEvent) => {
    if (!levels.some((l) => l.contains(e.target as Node)) && !(anchor instanceof HTMLElement && anchor.contains(e.target as Node))) close();
  };
  const onWheel = (e: WheelEvent) => {
    if (!levels.some((l) => l.contains(e.target as Node))) close();
  };

  /** The entries under `list` that have no sub-menu, each with where it is (the labels of the sub-menus it is in) as its hint when it has none. */
  const leaves = (list: MenuItem[], path: string[] = []): MenuItem[] =>
    list.flatMap((item) => item.children
      ? leaves(item.children, [...path, item.label])
      : item.chips || item.disabled ? [] : [{ ...item, separator: false, section: undefined, hint: item.hint ?? (path.slice(0, -1).join(" · ") || undefined) }]);

  /**
   * Shows the panel for `list` at depth `depth` (closing the deeper ones), beside `side` or at the point. `deep`: its search looks through
   * its sub-menus' entries (see MenuItem.deepSearch); `query`: what is typed in it, the entries found shown.
   */
  const show = (list: MenuItem[], depth: number, place: { x: number; y: number; flipX?: number }, deep = false, query = "") => {
    for (const deeper of levels.splice(depth)) deeper.remove();
    const panel = document.createElement("div");
    panel.className = "popMenu";
    panel.setAttribute("role", "menu");
    panel.dataset.depth = String(depth);
    const all = deep ? leaves(list) : list;
    let shown = list;
    if (all.length > SEARCH_AT) {
      // a long list: a box that narrows it to the entries whose name holds what is typed
      const search = document.createElement("input");
      search.className = "text popSearch";
      search.placeholder = `Search ${all.length}…`;
      search.spellcheck = false;
      search.value = query;
      const wordsOf = (v: string) => v.toLowerCase().split(/\s+/).filter(Boolean);
      search.oninput = () => {
        const words = wordsOf(search.value);
        if (deep) {
          // (the panel again, with the entries found under it, or its own when the box is emptied)
          show(list, depth, { x: parseFloat(panel.style.left), y: parseFloat(panel.style.top) }, true, search.value);
          return;
        }
        for (const row of panel.querySelectorAll<HTMLElement>(".popItem")) row.hidden = !words.every((w) => (row.dataset.label ?? "").includes(w));
        for (const line of panel.querySelectorAll<HTMLElement>(".popSep")) line.hidden = words.length > 0;
      };
      panel.append(search);
      const words = wordsOf(query);
      if (deep && words.length) {
        const found = all.filter((item) => words.every((w) => item.label.toLowerCase().includes(w)));
        shown = found.length ? found.slice(0, 500) : [{ label: "No matches", disabled: true }];
      }
      if (query) requestAnimationFrame(() => { search.focus({ preventScroll: true }); search.setSelectionRange(search.value.length, search.value.length); });
    }
    for (const item of shown) {
      if (item.separator) {
        const line = document.createElement("div");
        line.className = "popSep";
        panel.append(line);
      }
      if (item.section) {
        const title = document.createElement("div");
        title.className = "popSection";
        const text = document.createElement("span");
        text.textContent = item.section;
        title.append(text);
        const action = item.sectionAction;
        if (action) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "popSectionBtn";
          b.title = action.title;
          b.setAttribute("aria-label", action.title);
          b.innerHTML = svgIcon(action.icon);
          b.disabled = !!action.disabled;
          b.onclick = (e) => {
            e.stopPropagation();
            const next = action.run();
            if (next) show(next, depth, { x: parseFloat(panel.style.left), y: parseFloat(panel.style.top) });
          };
          title.append(b);
        }
        panel.append(title);
      }
      if (item.chips) {
        const row = document.createElement("div");
        row.className = "popChips";
        for (const chip of item.chips) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "popItem popChip" + (chip.checked ? " on" : "");
          b.setAttribute("role", "menuitem");
          b.dataset.label = chip.label.toLowerCase();
          b.textContent = chip.label;
          if (chip.hint) b.title = chip.hint;
          b.disabled = !!chip.disabled;
          b.onpointerenter = () => {
            clearTimeout(timer);
            b.focus({ preventScroll: true });
            for (const sibling of panel.querySelectorAll(".popItem.open")) sibling.classList.remove("open");
            for (const deeper of levels.splice(depth + 1)) deeper.remove();
          };
          b.onclick = (e) => { close(); chip.run?.({ ctrl: e.ctrlKey || e.metaKey }); };
          row.append(b);
        }
        panel.append(row);
        continue;
      }
      const row = document.createElement("button");
      row.type = "button";
      row.className = "popItem" + (item.children ? " hasChildren" : "");
      row.setAttribute("role", "menuitem");
      row.dataset.label = item.label.toLowerCase();
      row.disabled = !!item.disabled;
      const icon = document.createElement("span");
      icon.className = "popIcon";
      const mark = () => {
        if (item.checked !== undefined) icon.innerHTML = item.checked ? svgIcon("check") : "";
        else if (item.image) {
          const img = document.createElement("img");
          img.src = item.image;
          img.alt = "";
          img.draggable = false;
          icon.replaceChildren(img);
        } else if (item.icon) icon.innerHTML = svgIcon(item.icon);
      };
      mark();
      if (!item.image && item.checked === undefined && item.imageLater) {
        void item.imageLater().then((url) => {
          if (!url || !row.isConnected) return;
          const img = document.createElement("img");
          img.src = url;
          img.alt = "";
          img.draggable = false;
          icon.replaceChildren(img);
        }).catch(() => undefined);
      }
      const label = document.createElement("span");
      label.className = "popLabel";
      label.textContent = item.label;
      row.append(icon, label);
      if (item.hint) {
        const hint = document.createElement("span");
        hint.className = "popHint";
        hint.textContent = item.hint;
        row.append(hint);
      }
      if (item.children) {
        const arrow = document.createElement("span");
        arrow.className = "popArrow";
        arrow.textContent = "▸";
        row.append(arrow);
      }
      if (item.remove) {
        const x = document.createElement("span");
        x.className = "popRemove";
        x.setAttribute("role", "button");
        x.setAttribute("aria-label", item.removeTitle ?? "Delete");
        x.title = item.removeTitle ?? "Delete";
        x.textContent = "×";
        const removeNow = () => {
          const next = item.remove!();
          if (next) show(next, depth, { x: parseFloat(panel.style.left), y: parseFloat(panel.style.top) });
          else close();
        };
        x.onclick = (e) => { e.stopPropagation(); e.preventDefault(); removeNow(); };
        row.append(x);
        // Delete on the entry asks the same
        row.addEventListener("keydown", (e) => { if (e.key === "Delete") { e.preventDefault(); e.stopPropagation(); removeNow(); } });
      }
      const openChildren = () => {
        for (const sibling of panel.querySelectorAll(".popItem.open")) sibling.classList.remove("open");
        if (!item.children) {
          for (const deeper of levels.splice(depth + 1)) deeper.remove();
          return;
        }
        row.classList.add("open");
        const r = row.getBoundingClientRect();
        show(item.children, depth + 1, { x: r.right - 2, y: r.top - 5, flipX: r.left + 2 }, !!item.deepSearch);
      };
      row.onpointerenter = () => {
        clearTimeout(timer);
        row.focus({ preventScroll: true });
        timer = setTimeout(openChildren, item.children ? OPEN_DELAY : 0);
        if (item.preview) void showPreview(item, row, panel); else hidePreview();
      };
      if (item.preview) row.addEventListener("pointerleave", hidePreview);
      if (item.drag && !item.disabled) {
        const drag = item.drag;
        row.draggable = true;
        row.classList.add("draggable");
        row.addEventListener("dragstart", (e) => {
          clearTimeout(timer);
          e.dataTransfer?.setData(drag.type, drag.data);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "copy";
          // the menu steps aside while the entry is dragged (it is closed when the drag ends: the drag needs its entry until then)
          requestAnimationFrame(() => { for (const l of levels) l.style.visibility = "hidden"; });
        });
        row.addEventListener("dragend", () => close());
      }
      row.onclick = (e) => {
        if (item.children) {
          openChildren();
          return;
        }
        if (item.keepOpen) {
          if (item.checked !== undefined) item.checked = !item.checked;
          mark();
          item.run?.({ ctrl: e.ctrlKey || e.metaKey });
          return;
        }
        close();
        item.run?.({ ctrl: e.ctrlKey || e.metaKey });
      };
      panel.append(row);
    }
    root.append(panel);
    levels.push(panel);
    const box = panel.getBoundingClientRect();
    let x = place.x;
    if (x + box.width > innerWidth - 4) x = place.flipX !== undefined ? place.flipX - box.width : innerWidth - box.width - 4;
    panel.style.left = `${Math.max(4, x)}px`;
    panel.style.top = `${Math.max(4, Math.min(place.y, innerHeight - box.height - 4))}px`;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      if (levels.length > 1) {
        levels.pop()!.remove();
        levels[levels.length - 1].querySelector<HTMLElement>(".popItem.open")?.classList.remove("open");
      } else close();
      return;
    }
    const panel = levels[levels.length - 1];
    const rows = [...panel.querySelectorAll<HTMLButtonElement>(".popItem:not(:disabled):not([hidden])")];
    // typing in a list that has a search box types into it
    const search = panel.querySelector<HTMLInputElement>(".popSearch");
    if (search && document.activeElement !== search && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      search.focus({ preventScroll: true });
      return;
    }
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const down = e.key === "ArrowDown";
      rows[at < 0 ? (down ? 0 : rows.length - 1) : (at + (down ? 1 : -1) + rows.length) % rows.length]?.focus();
    } else if (e.key === "ArrowRight" && rows[at]?.classList.contains("hasChildren")) {
      rows[at].click();
      levels[levels.length - 1].querySelector<HTMLElement>(".popItem")?.focus();
    } else if (e.key === "ArrowLeft" && levels.length > 1) {
      levels.pop()!.remove();
      const parent = levels[levels.length - 1].querySelector<HTMLElement>(".popItem.open");
      parent?.classList.remove("open");
      parent?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const at = anchor instanceof HTMLElement ? (() => { const r = anchor.getBoundingClientRect(); return { x: r.left, y: r.bottom + 3 }; })() : anchor;
  show(items, 0, at);
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", close);
  window.addEventListener("resize", close);
  window.addEventListener("wheel", onWheel, true);
  levels[0].querySelector<HTMLElement>(".popItem")?.focus({ preventScroll: true });
}
