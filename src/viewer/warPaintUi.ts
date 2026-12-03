import type { WarPaint } from "./warPaintCompositor";
import { randomSeed, WEARS } from "./warPaints";
import { addGrouped, createSortSelect } from "./browserView";

/** A war paint offered for a weapon: its grade on it, and its collection (the case it came in) and that collection's update. */
export interface WarPaintChoice {
  id: number;
  name: string;
  grade?: { name: string; color: string; rank: number } | null;
  collection?: { name: string; update: string; order: number } | null;
  /** A custom war paint (see customWarPaints.ts): imported, or a copy of another with its own textures. */
  custom?: "import" | "clone";
}

/**
 * The war paints in an order: A–Z; the newest first (by their update, then their number: paint kits are numbered as they were made); in
 * groups by their update or by their case (the newest first), or by their grade (Elite first), each group A–Z.
 */
export type WarPaintOrder = "alpha" | "newest" | "update" | "case" | "grade";
export function orderWarPaints(kits: WarPaintChoice[], order: WarPaintOrder): [label: string, kits: WarPaintChoice[]][] {
  const byName = (a: WarPaintChoice, b: WarPaintChoice) => a.name.localeCompare(b.name) || a.id - b.id;
  const when = (k: WarPaintChoice) => k.collection?.order ?? 0;
  if (order === "alpha") return [["", [...kits].sort(byName)]];
  if (order === "newest") return [["", [...kits].sort((a, b) => when(b) - when(a) || b.id - a.id)]];
  const groupOf = (k: WarPaintChoice) =>
    order === "grade" ? (k.grade ? `${k.grade.name} grade` : "No grade") : order === "update" ? k.collection?.update ?? "Other" : k.collection?.name ?? "No case";
  const rankOf = (k: WarPaintChoice) => (order === "grade" ? (k.grade ? k.grade.rank : -1) : when(k) * 10000 + k.id);
  const groups = new Map<string, WarPaintChoice[]>();
  const rank = new Map<string, number>();
  for (const k of kits) {
    const g = groupOf(k);
    groups.set(g, [...(groups.get(g) ?? []), k]);
    rank.set(g, Math.max(rank.get(g) ?? -Infinity, rankOf(k)));
  }
  return [...groups].sort((a, b) => rank.get(b[0])! - rank.get(a[0])!).map(([g, list]) => [g, list.sort(byName)]);
}

export interface WarPaintHooks {
  /** The held weapon's war paint key (`sniperrifle`, null when it can't be painted) and its war paint. */
  current(): { weapon: string | null; paint: WarPaint | null };
  /** The war paints made for a weapon, by name (they are read from the game's files the first time). */
  kits(weapon: string): Promise<WarPaintChoice[]>;
  /** A war paint chosen (null: none). */
  set(paint: WarPaint | null): void;
  /** Imports war paints from files (a tool's export: .zip, .vpk, definition JSON, proto_defs.vpd); resolves with one to show, or null. */
  importPaints?(): Promise<number | null>;
  /** Makes a copy of a paint with textures of your own (asking how); resolves with the copy, or null. */
  copyPaint?(kit: number): Promise<number | null>;
  /** Changes a copy's name and textures. */
  editCopy?(kit: number): Promise<void>;
  /** Forgets a custom paint (asking first); resolves true when it was. */
  deletePaint?(kit: number): Promise<boolean>;
}

/**
 * The War paint row of the Weapons panel, shown while the held weapon can be painted: the paint (from the game's paint kits for that
 * weapon), its wear and its seed (the one number the game's inspect panel shows; a random one with Random).
 */
export function createWarPaintUi(host: HTMLElement, hooks: WarPaintHooks) {
  host.classList.add("warPaint");
  const kit = document.createElement("select");
  kit.title = "The war paint on the held weapon (the game's own paint kits for it)";
  const wear = document.createElement("select");
  wear.title = "How worn it is: the scratches and dirt the paint shows";
  WEARS.forEach((w, i) => wear.add(new Option(w, String(i + 1))));
  const seed = document.createElement("input");
  seed.className = "text";
  seed.inputMode = "numeric";
  seed.spellcheck = false;
  seed.placeholder = "Seed";
  seed.title = "The seed (as the game's inspect panel shows it): it decides where the paint's random parts land, so the same seed gives the same skin";
  const random = document.createElement("button");
  random.textContent = "Random";
  random.title = "A random seed";
  const label = (text: string, el: HTMLElement) => {
    const row = document.createElement("label");
    row.className = "warPaintRow";
    const span = document.createElement("span");
    span.textContent = text;
    row.append(span, el);
    return row;
  };
  const seedRow = document.createElement("div");
  seedRow.className = "warPaintSeed";
  seedRow.append(seed, random);
  // the paints' order (A–Z, newest, by update, by case, by grade)
  const sortRow = document.createElement("div");
  sortRow.className = "warPaintSort";
  const sort = createSortSelect(sortRow, "warPaints", [["alpha", "A–Z"], ["newest", "Date added"], ["update", "Update added"], ["case", "Case"], ["grade", "Grade"]] as const, "alpha", () => {
    shownWeapon = null;
    void refresh();
  });
  // the custom war paints: imported ones, and copies of a paint with textures of your own
  const customRow = document.createElement("div");
  customRow.className = "warPaintCustom";
  const button = (text: string, title: string) => { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.title = title; customRow.append(b); return b; };
  const importBtn = button("Import…", "Import war paints made with other tools: a .zip or .vpk of a paint (rhgx's war paint viewer exports these), its definition .json files, a proto_defs.vpd, or textures for the paint chosen now");
  const copyBtn = button("Copy…", "A war paint of your own made from the one chosen: the same paint with textures you pick in place of its own, under a name of its own");
  const editBtn = button("Edit…", "Change this copy's name and textures");
  const deleteBtn = button("Delete", "Forget this custom war paint");
  host.append(label("Paint", kit), label("Sort", sortRow), label("Wear", wear), label("Seed", seedRow), label("Custom", customRow));

  let shownWeapon: string | null = null;
  let token = 0;

  const changed = () => {
    const id = Number(kit.value);
    if (!kit.value || !id) { hooks.set(null); syncEnabled(); return; }
    const digits = seed.value.replace(/\D/g, "");
    if (digits !== seed.value) seed.value = digits;
    hooks.set({ kit: id, wear: Number(wear.value) || 1, seed: digits || "0" });
    syncEnabled();
  };
  /** The closed list shows the chosen paint in its grade's colour too. */
  const tintKit = () => { kit.style.color = kit.selectedOptions[0]?.dataset.color ?? ""; };
  /** Which custom paints are offered (by id: how each was made). */
  const customKinds = new Map<number, "import" | "clone">();
  const syncEnabled = () => {
    const on = !!kit.value;
    wear.disabled = seed.disabled = random.disabled = !on;
    const custom = customKinds.get(Number(kit.value));
    importBtn.hidden = !hooks.importPaints;
    copyBtn.disabled = !on || !hooks.copyPaint;
    editBtn.hidden = custom !== "clone" || !hooks.editCopy;
    deleteBtn.hidden = !custom || !hooks.deletePaint;
  };
  /** After a custom paint was made or changed: the list again, with `id` on the weapon. */
  const show = async (id: number | null) => {
    shownWeapon = null;
    await refresh();
    if (id !== null && [...kit.options].some((o) => o.value === String(id))) {
      kit.value = String(id);
      tintKit();
      changed();
    }
  };
  const busy = async (b: HTMLButtonElement, run: () => Promise<void>) => {
    b.disabled = true;
    try { await run(); } catch (err) { host.title = String(err); console.warn("war paint:", err); } finally { syncEnabled(); }
  };
  importBtn.onclick = () => void busy(importBtn, async () => { const id = await hooks.importPaints?.(); if (id !== undefined && id !== null) await show(id); else await show(null); });
  copyBtn.onclick = () => void busy(copyBtn, async () => { const id = await hooks.copyPaint?.(Number(kit.value)); if (id !== undefined && id !== null) await show(id); });
  editBtn.onclick = () => void busy(editBtn, async () => { const id = Number(kit.value); await hooks.editCopy?.(id); await show(id); });
  deleteBtn.onclick = () => void busy(deleteBtn, async () => { if (await hooks.deletePaint?.(Number(kit.value))) { kit.value = ""; changed(); await show(null); } });
  kit.onchange = () => { tintKit(); changed(); };
  wear.onchange = changed;
  seed.onchange = changed;
  seed.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); changed(); } };
  random.onclick = () => { seed.value = randomSeed(); changed(); };

  /** Shows the held weapon's war paint (hidden when it can't be painted). */
  async function refresh() {
    const { weapon, paint } = hooks.current();
    host.hidden = !weapon;
    if (!weapon) { shownWeapon = null; return; }
    const mine = ++token;
    if (weapon !== shownWeapon) {
      kit.innerHTML = "";
      kit.add(new Option("None", ""));
      kit.disabled = true;
      let kits: Awaited<ReturnType<WarPaintHooks["kits"]>> = [];
      try {
        kits = await hooks.kits(weapon);
      } catch (err) {
        if (mine !== token) return;
        kit.innerHTML = "";
        kit.add(new Option("War paints unavailable", ""));
        kit.title = `Could not read the game's war paints: ${String(err)}`;
        return;
      }
      if (mine !== token) return;
      // the custom ones first, in a group of their own; then the game's, each in the colour of its grade, as the game shows it, in the
      // order chosen
      customKinds.clear();
      for (const k of kits) if (k.custom) customKinds.set(k.id, k.custom);
      const custom = kits.filter((k) => k.custom).sort((a, b) => a.name.localeCompare(b.name));
      const groups = orderWarPaints(kits.filter((k) => !k.custom), sort.order());
      if (custom.length) groups.unshift(["Custom", custom]);
      // (a group label only where there are groups: "Custom" alone above the game's paints when they are not grouped)
      if (custom.length && groups.length === 2 && groups[1][0] === "") groups[1][0] = "Team Fortress 2";
      addGrouped(kit, groups.map(([group, list]) => [group, list.map((k) => {
        const option = new Option(k.name, String(k.id));
        if (k.grade) { option.style.color = k.grade.color; option.dataset.color = k.grade.color; }
        option.title = [k.custom && (k.custom === "clone" ? "Your copy" : "Imported"), k.grade && `${k.grade.name} grade`, k.collection && `${k.collection.name} (${k.collection.update})`].filter(Boolean).join(" · ");
        return option;
      })]));
      kit.disabled = false;
      shownWeapon = weapon;
    }
    kit.value = paint && [...kit.options].some((o) => o.value === String(paint.kit)) ? String(paint.kit) : "";
    tintKit();
    wear.value = String(paint?.wear ?? 1);
    if (document.activeElement !== seed) seed.value = paint?.seed ?? "0";
    syncEnabled();
  }

  return { refresh };
}
