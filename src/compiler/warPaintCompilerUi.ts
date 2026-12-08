/**
 * The War paint side of the compiler: your own war paints (the Workshop group at the top of the war paint list when you paint a weapon).
 * Import the ones made with other tools (rhgx's war paint viewer, mods), or make one from a paint of the game's: its look, with textures of
 * your own in place of its own. One made so can be compiled: a zip of its files where the game reads them.
 */
import { openMenu, type MenuItem } from "../viewer/popMenu";
import { orderWarPaints, type WarPaintChoice } from "../viewer/warPaintUi";
import { addGrouped, createSortSelect } from "../viewer/browserView";
/** A name to search: lowercase, accents and punctuation aside ("high rollers" finds "High Roller's"). */
const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
import { randomSeed } from "../viewer/warPaints";
import { createWearSlider } from "../viewer/wearSlider";
import type { TextureRole } from "../viewer/customWarPaints";

/** A war paint of your own, as the list shows it. */
export interface WorkshopPaint {
  folder: string;
  /** Its paint kit (null: it could not be read, or what it was made from is gone). */
  kit: number | null;
  name: string;
  kind: "import" | "clone";
  /** A made one: the paint it is made from (and its name), and its textures (texture path → its file). */
  base?: number;
  baseName?: string;
  textures: Record<string, string>;
  /** Whether it is made for the held weapon. */
  fits: boolean;
  /** An import: how many war paints it brought. */
  count: number;
}

/** A paint a war paint can be made from: its grade and collection (as the war paint list shows them), or imported. */
export type BaseChoice = WarPaintChoice & { imported: boolean };

export interface WarPaintCompilerHost {
  /** The selected character's held weapon, when it can be painted: its war paint key (`rocketlauncher`) and name. */
  weapon(): { key: string; name: string } | null;
  list(): Promise<WorkshopPaint[]>;
  /** The paints a war paint can be made from for a weapon: the game's, and the imported ones. */
  bases(weapon: string): Promise<BaseChoice[]>;
  textures(kit: number, weapon: string): Promise<{ path: string; role: TextureRole }[]>;
  /** Imports war paints from files (asking which); resolves with what came in, to say. */
  importFiles(): Promise<string | null>;
  /** Keeps a made war paint (new when it has no folder): its name, the paint it is made from, its swaps (a picture's path, null: back to the paint's own). */
  save(draft: { folder?: string; name: string; base: number; own: Record<string, string>; swaps: Map<string, string | null>; from?: string }): Promise<{ folder: string; kit: number | null }>;
  /** Where swaps go when the paint it is made from changes: old texture path → new one (see carrySwaps). */
  carry(from: { path: string; role: TextureRole }[], to: { path: string; role: TextureRole }[], swapped: string[]): Map<string, string>;
  remove(folder: string): Promise<boolean>;
  /** Puts a war paint on the held weapon. */
  equip(kit: number, look?: { wear: number; seed?: string }): void;
  /** The War Paint on the held weapon (its paint kit), or null; and taking it off. */
  equipped(): number | null;
  unequip(): void;
  /** The weapons war paints are made for (one item of each, with the classes that hold it). */
  weapons(): Promise<{ id: number; key: string; name: string; classes: string[] }[]>;
  /** Gives the selected character that weapon to hold (switching to a class that holds it when its own can't). */
  previewOn(id: number, gameClass?: string): Promise<void>;
  /** The weapons a paint is made for (their war paint keys). */
  kitWeapons(kit: number): Promise<string[]>;
  /** A class's icon (its scoreboard icon's URL), or "" when it has not been read. */
  classIcon(gameClass: string): string;
  /** Looks through the selected character's eyes (on), or puts the view back as it was before (off). */
  view(on: boolean): void;
  /** Brings the weapon up in the first-person hands to look at, held in its inspect idle (on), or puts it back (off). */
  inspect(on: boolean): void;
  /** The selected character's team (0 RED, 1 BLU), and a switch of it: a paint with team textures shows the team's. */
  team(): number | null;
  setTeam(team: number): Promise<void>;
  pickImage(): Promise<string | null>;
  /**
   * A small picture of a texture, as an image URL (null when it can't be read): one a paint paints with (`kit`'s own when it has one at
   * that path, else the game's), a made war paint's own (its folder and file), or a picture just picked.
   */
  /**
   * Shows a war paint being made or edited on the held weapon as it is now, its unsaved swaps too (`picked`: a picture's path, null: back
   * to the paint's own), at a wear; null puts back the paint the weapon had before.
   */
  preview(state: { kind: "import" | "clone"; base: number; folder?: string; own: Record<string, string>; swaps: Map<string, string | null>; wear: number; seed?: string } | null): void;
  thumbnail(src: { kit: number; path: string } | { folder: string; file: string } | { picked: string }): Promise<string | null>;
  /** Compiles a made war paint into a zip (asking where); resolves with what was written, or null when not. */
  /**
   * Exports a made War Paint (asking where), resolving with what was written, or null when not:
   * - `workshop`: its textures as .tga, named after it (`Name_Primary.tga`), with instructions saying which texture of the template each
   *   replaces, for Valve to make the game's files from (the Workshop's way);
   * - `mod`: its textures as the game's .vtf at the template's own paths, to put in tf/custom: the template looks like it in the game.
   */
  exportPaint(folder: string, how: "workshop" | "mod"): Promise<{ path: string; message: string } | null>;
  reveal?(path: string): void;
}

type Child = Node | string | null | false | undefined;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { className?: string; title?: string } = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  for (const c of children) if (c) el.append(c);
  return el;
}

const ROLE: Record<TextureRole, string> = { pattern: "Pattern", sticker: "Sticker", "sticker spec": "Sticker shine", mask: "Weapon mask" };

/** What is being made or changed: a war paint of your own. */
interface Draft {
  folder?: string;
  /** An imported war paint being edited (its textures swapped over its own; it is not compiled), or one made here. */
  kind: "import" | "clone";
  name: string;
  base: number | null;
  /** Its own textures so far (path → its file), and the pictures picked since it was last kept (path → a picture, null: the paint's own). */
  own: Record<string, string>;
  swaps: Map<string, string | null>;
  textures: { path: string; role: TextureRole }[] | null;
}

export function createWarPaintCompilerUi(host: WarPaintCompilerHost) {
  /** The pictures of the textures, by what they are of (read once each). */
  const thumbs = new Map<string, Promise<string | null>>();
  const thumbOf = (src: Parameters<WarPaintCompilerHost["thumbnail"]>[0]) => {
    const key = JSON.stringify(src);
    let p = thumbs.get(key);
    if (!p) { p = host.thumbnail(src).catch(() => null); thumbs.set(key, p); }
    return p;
  };
  /** A texture's picture in a box (a checkerboard behind what is see-through), filled in once it has been read. */
  const thumb = (src: Parameters<WarPaintCompilerHost["thumbnail"]>[0], title: string) => {
    const box = h("div", { className: "wpThumb", title });
    void thumbOf(src).then((url) => {
      if (url) box.append(h("img", { src: url, alt: "", draggable: false }));
      else box.classList.add("missing");
    });
    return box;
  };
  const element = h("div", { className: "cmpWarPaint" });
  let active = false;
  let paints: WorkshopPaint[] = [];
  /** Whether Your War Paints is unfolded (remembered). */
  let listOpen = (() => { try { return localStorage.getItem("tf2workbench.warPaintListOpen") !== "0"; } catch { return true; } })();
  let weaponList: { id: number; key: string; name: string; classes: string[] }[] = [];
  /** The weapons the paint being made is made for (null: any). */
  let draftWeapons: { base: number; keys: string[] } | null = null;
  let bases: BaseChoice[] = [];
  /** What the paints to make one from are searched for (their names, punctuation and accents aside). */
  let baseSearch = "";
  let basesFor = "";
  let draft: Draft | null = null;
  let status = "";
  let statusError = false;
  let busy = false;

  let lastBuilt = "";
  /** Whether the war paint being edited shows on the held weapon as it changes, and at which wear. */
  let live = true;
  let wear = 1;
  /** Whether the weapon is held up in its inspect idle. */
  let inspecting = false;
  /** The seed the preview is painted with (the weapon's own until one is typed or rolled). */
  let seed: string | undefined;
  let previewKey = "null";
  /** Shows the war paint being edited on the held weapon when anything about it changed (put back when there is none, or live is off). */
  function syncPreview() {
    const d = draft;
    const on = active && live && d && d.base !== null && host.weapon();
    const key = on ? JSON.stringify([d.kind, d.base, d.folder, d.own, [...d.swaps], wear, seed]) : "null";
    if (key === previewKey) return;
    previewKey = key;
    host.preview(on ? { kind: d.kind, base: d.base!, folder: d.folder, own: d.own, swaps: new Map(d.swaps), wear, seed } : null);
  }

  const say = (text: string, error = false) => { status = text; statusError = error; render(); };
  async function run(what: () => Promise<void>) {
    if (busy) return;
    busy = true;
    render();
    try { await what(); } catch (err) { say(err instanceof Error ? err.message : String(err), true); } finally { busy = false; render(); }
  }

  async function reload() {
    if (!weaponList.length) weaponList = await host.weapons().catch(() => []);
    paints = await host.list();
    // (the war paints were read again: the preview is shown anew)
    previewKey = "reload";
    const weapon = host.weapon();
    if (weapon && weapon.key !== basesFor) { bases = await host.bases(weapon.key); basesFor = weapon.key; }
    if (draft?.base !== null && draft && weapon && !draft.textures) draft.textures = await host.textures(draft.base!, weapon.key);
    render();
  }

  function startDraft(paint?: WorkshopPaint) {
    const weapon = host.weapon();
    draft = paint
      ? { folder: paint.folder, kind: paint.kind, name: paint.name, base: (paint.kind === "import" ? paint.kit : paint.base) ?? null, own: { ...paint.textures }, swaps: new Map(), textures: null }
      : { kind: "clone", name: "", base: null, own: {}, swaps: new Map(), textures: null };
    lastBuilt = "";
    status = "";
    if (draft.base !== null && weapon) void host.textures(draft.base, weapon.key).then((t) => { if (draft) { draft.textures = t; render(); } });
    render();
  }

  function listView(): HTMLElement {
    const weapon = host.weapon();
    const rows = paints.map((p) => {
      const sub = p.kind === "import" ? `Imported${p.count > 1 ? ` · ${p.count} war paints` : ""}` : `Made from ${p.baseName ?? "a paint that is gone"}`;
      const on = p.kit !== null && host.equipped() === p.kit;
      const equip = h("button", { textContent: on ? "Unequip" : "Equip", title: on ? `Take it off the ${weapon?.name ?? "weapon"}` : weapon ? (p.fits ? `Paint the ${weapon.name} with it` : `Not made for the ${weapon.name}`) : "Hold a weapon that can be painted", disabled: !on && (!weapon || !p.fits || p.kit === null) });
      equip.onclick = () => {
        if (on) { host.unequip(); say(`${p.name} is off the ${weapon?.name ?? "weapon"}.`); }
        else if (p.kit !== null) { host.equip(p.kit); say(`${p.name} is on the ${weapon?.name ?? "weapon"}.`); }
      };
      const edit = h("button", { textContent: "Edit", title: p.kind === "clone" ? "Change its name and textures, or export it" : "Change its name, and swap its textures for your own", disabled: p.kind === "import" && !p.fits });
      if (p.kind === "import" && !p.fits) edit.title = weapon ? `Hold a weapon it is made for to edit it (not the ${weapon.name})` : "Hold a weapon it is made for to edit it";
      edit.onclick = () => startDraft(p);
      const exportBtn = h("button", { textContent: "Export ▾", title: p.kind === "clone" ? "Export it: for the Workshop (.tga named after it, with instructions), or as a mod (.vtf for tf/custom)" : "Export it for the Workshop (.tga named after it, with instructions)", disabled: busy });
      exportBtn.onclick = () => openMenu(exportBtn, [
        { label: "Export for Workshop…", hint: ".tga + instructions", run: () => void run(async () => { const built = await host.exportPaint(p.folder, "workshop"); if (built) { lastBuilt = built.path; say(built.message); } }) },
        // (a custom coded paint is not one of the game's: no mod of it)
        ...(p.kind === "clone" ? [{ label: "Export as Mod…", hint: ".vtf for tf/custom", run: () => void run(async () => { const built = await host.exportPaint(p.folder, "mod"); if (built) { lastBuilt = built.path; say(built.message); } }) }] : []),
      ]);
      const remove = h("button", { textContent: "Delete", title: "Forget it" });
      remove.onclick = () => void run(async () => { if (await host.remove(p.folder)) { if (draft?.folder === p.folder) draft = null; await reload(); say(`Deleted ${p.name}.`); } });
      return h("div", { className: "wpRow" + (draft?.folder === p.folder ? " on" : "") },
        h("div", { className: "wpRowText" }, h("span", { className: "wpRowName", textContent: p.name }), h("span", { className: "dim", textContent: sub })),
        equip, edit, exportBtn, remove);
    });
    const importBtn = h("button", { textContent: "Import…", title: "War Paints made with other tools: a .zip or .vpk (rhgx's War Paint viewer exports these), their definition .json files, a proto_defs.vpd; or textures for the paint on the held weapon", disabled: busy });
    importBtn.onclick = () => void run(async () => { const said = await host.importFiles(); await reload(); if (said) say(said); });
    const newBtn = h("button", { className: "primary", textContent: "New War Paint", title: "A War Paint of your own: a paint of the game's, with textures of your own", disabled: busy || !weapon });
    newBtn.onclick = () => startDraft();
    // a box of their own, outlined as the workshop's items are (Community quality), that folds away: its title with what adds to it,
    // then what is in it
    for (const b of [importBtn, newBtn]) {
      const run = b.onclick;
      // (a button in the box's title does its own thing, not fold the box)
      b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); run?.call(b, ev); };
    }
    const box = h("details", { className: "wpBox", open: listOpen });
    box.ontoggle = () => { listOpen = box.open; try { localStorage.setItem("tf2workbench.warPaintListOpen", listOpen ? "1" : "0"); } catch { /* not kept */ } };
    box.append(
      h("summary", { className: "wpBoxHead" }, h("span", { className: "wpBoxTitle", textContent: "Your War Paints" }), h("span", { className: "wpBoxCount", textContent: String(paints.length) }), h("span", { className: "wpButtons" }, importBtn, newBtn)),
      h("div", { className: "wpBoxBody" },
        h("div", { className: "dim hint", textContent: "They are at the top of the War Paint list (Workshop) when you paint a weapon. A zip exported here can be imported again to edit it." }),
        rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: "None yet: import one, or make one." })));
    return box;
  }

  function editorView(d: Draft): HTMLElement {
    const weapon = host.weapon();
    const name = h("input", { className: "text", type: "text", value: d.name, placeholder: "its name", spellcheck: false, maxLength: 60 });
    name.oninput = () => { d.name = name.value; syncSave(); };
    const base = h("select", { disabled: d.kind === "import", title: "The paint whose look it has (its patterns, stickers and how they are laid out). Choosing another keeps your textures: each goes to the new paint's texture of the same kind (its first pattern to the other's first pattern)" });
    /** The paints offered: the imported ones first, then the game's war paints in their grades' colours, in the order chosen, as searched. */
    const fill = () => {
      base.replaceChildren(h("option", { value: "", textContent: weapon ? "Choose a paint…" : "Hold a weapon that can be painted" }));
      const words = plain(baseSearch).split(" ").filter(Boolean);
      const shown = bases.filter((b) => b.id === d.base || words.every((w) => plain(`${b.name} ${b.collection?.name ?? ""}`).includes(w)));
      const groups = orderWarPaints(shown.filter((b) => !b.imported), sort.order());
      const imported = shown.filter((b) => b.imported).sort((a, b) => a.name.localeCompare(b.name));
      if (imported.length) groups.unshift(["Workshop", imported]);
      if (imported.length && groups.length === 2 && groups[1][0] === "") groups[1][0] = "Team Fortress 2";
      addGrouped(base, groups.map(([group, list]) => [group, list.map((b) => {
        const option = new Option(b.name, String(b.id), false, b.id === d.base);
        if (b.grade) { option.style.color = b.grade.color; option.dataset.color = b.grade.color; }
        option.title = [b.grade && `${b.grade.name} grade`, b.collection && `${b.collection.name} (${b.collection.update})`].filter(Boolean).join(" · ");
        return option;
      })]));
      if (words.length && !shown.length) base.append(h("option", { value: "", textContent: "No paint has that name", disabled: true }));
      if (d.kind === "import") base.replaceChildren(h("option", { value: String(d.base ?? ""), textContent: "Imported: its own textures, with yours over them", selected: true }));
      else if (d.folder && d.base !== null && !bases.some((b) => b.id === d.base)) base.append(h("option", { value: String(d.base), textContent: paints.find((p) => p.folder === d.folder)?.baseName ?? "(not made for the held weapon)", selected: true }));
      base.style.color = base.selectedOptions[0]?.dataset.color ?? "";
    };
    // its order (A–Z, newest, by update, by case, by grade: the war paint list's) and a search box
    const sortHost = h("div", { className: "wpBaseSort" });
    const sort = createSortSelect(sortHost, "warPaintBases", [["alpha", "A–Z"], ["newest", "Date added"], ["update", "Update added"], ["case", "Case"], ["grade", "Grade"]] as const, "alpha", fill);
    const search = h("input", { className: "text", type: "search", value: baseSearch, placeholder: "Search paints", spellcheck: false, disabled: d.kind === "import" });
    search.oninput = () => { baseSearch = search.value; fill(); };
    fill();
    base.onchange = () => {
      const before = d.textures ?? [];
      d.base = base.value ? Number(base.value) : null;
      // (a new one is named after its template until it is named)
      const template = (id: number | null) => `New War Paint (${bases.find((b) => b.id === id)?.name ?? "War Paint"} Template)`;
      if (d.base !== null && (!d.name.trim() || /^New War Paint \(.* Template\)$/.test(d.name))) d.name = template(d.base);
      if (d.base === null || !weapon) { d.textures = null; render(); return; }
      const next = d.base;
      void host.textures(next, weapon.key).then((t) => {
        if (draft !== d || d.base !== next) return;
        // your textures go with you: each to the new paint's texture of the same kind
        const swapped = [...new Set([...Object.keys(d.own).filter((p) => d.swaps.get(p) !== null), ...[...d.swaps].filter(([, v]) => v !== null).map(([k]) => k)])];
        const moved = host.carry(before, t, swapped);
        const own: Record<string, string> = {};
        for (const [p, f] of Object.entries(d.own)) { const to = moved.get(p); if (to && d.swaps.get(p) !== null) own[to] = f; }
        const swaps = new Map<string, string | null>();
        for (const [p, v] of d.swaps) { const to = moved.get(p); if (v !== null && to) swaps.set(to, v); }
        const lost = swapped.length - moved.size;
        d.own = own;
        d.swaps = swaps;
        d.textures = t;
        status = lost > 0 ? `${lost} of your textures had nowhere to go: the new paint has fewer of that kind.` : "";
        statusError = false;
        render();
      });
      d.textures = null;
      render();
    };
    /** The paint before or after the one picked (in the list as it is shown: its order and search), as if picked from it. */
    const step = (by: -1 | 1) => {
      const b = h("button", { className: "wpStep", textContent: by < 0 ? "▲" : "▼", title: by < 0 ? "The paint above it in the list" : "The paint below it in the list", disabled: busy });
      b.onclick = () => {
        const options = [...base.options].filter((o) => o.value && !o.disabled);
        if (!options.length) return;
        const at = options.findIndex((o) => o.value === base.value);
        const next = options[at < 0 ? (by > 0 ? 0 : options.length - 1) : Math.min(options.length - 1, Math.max(0, at + by))];
        if (!next || next.value === base.value) return;
        base.value = next.value;
        base.onchange?.(new Event("change"));
      };
      return b;
    };
    const rows: HTMLElement[] = [];
    if (d.base !== null && !d.textures) rows.push(h("div", { className: "dim hint", textContent: weapon ? "Reading its textures…" : "Hold a weapon it is made for to see its textures." }));
    for (const t of d.textures ?? []) {
      const picked = d.swaps.get(t.path);
      const shown = picked === undefined ? d.own[t.path]?.split("/").pop() ?? null : picked === null ? null : picked.split(/[\\/]/).pop()!;
      // its picture: what the paint will use (the picture just picked, its own kept one, or the paint's), marked when it is not the paint's
      const pending = picked !== undefined && (picked !== null || !!d.own[t.path]);
      const src = picked ? { picked } : picked === undefined && d.own[t.path] && d.folder ? { folder: d.folder, file: d.own[t.path] } : { kit: d.base!, path: t.path };
      const pic = thumb(src, shown ? `${shown} in place of ${t.path}` : t.path);
      if (shown) pic.append(h("span", { className: "wpMark", textContent: pending ? "Swapped · not saved" : "Replaced", title: pending ? "Swapped: save to keep it" : "Its texture is your own" }));
      else if (pending) pic.append(h("span", { className: "wpMark reverted", textContent: "Reverted · not saved" }));
      const swap = h("button", { textContent: "Swap…", title: "A picture of your own (.png, .jpg, .tga, .vtf) in its place" });
      swap.onclick = async () => { const f = await host.pickImage(); if (f) { d.swaps.set(t.path, f); render(); } };
      const revert = h("button", { textContent: "Revert", title: d.kind === "import" ? "Back to its own" : "Back to the paint's own", disabled: !shown });
      revert.onclick = () => { d.swaps.set(t.path, null); render(); };
      rows.push(h("div", { className: "wpTex" + (shown ? " swapped" : "") }, pic,
        h("div", { className: "wpTexWhat" }, h("span", { className: "dim", textContent: ROLE[t.role] }), h("span", { className: "wpTexPath", textContent: t.path, title: t.path })),
        h("span", { className: "wpTexNow" + (shown ? "" : " dim"), textContent: shown ?? (d.kind === "import" ? "its own" : "the paint's own") }), swap, revert));
    }
    if (d.textures && !d.textures.length) rows.push(h("div", { className: "dim hint", textContent: "This paint uses no textures on the held weapon." }));
    const saved = paints.find((p) => p.folder === d.folder);
    const unsaved = !d.folder || d.swaps.size > 0 || d.name.trim() !== (saved?.name ?? "") || (d.kind === "clone" && d.base !== (saved?.base ?? null)) || JSON.stringify(d.own) !== JSON.stringify(saved?.textures ?? {});
    const saveBtn = h("button", { className: "primary", textContent: "Save", title: "Keep it in your War Paints: it is at the top of the War Paint list (Workshop) to apply to your weapons, as workshop cosmetics are", disabled: busy });
    const saveNewBtn = d.folder && d.kind === "clone" ? h("button", { textContent: "Save as new", title: "Keep it as another War Paint of yours: this one stays as it was saved", disabled: busy }) : null;
    const exportBtns: HTMLButtonElement[] = [];
    const syncSave = () => { saveBtn.disabled = busy || !d.name.trim() || d.base === null; if (saveNewBtn) saveNewBtn.disabled = saveBtn.disabled; for (const b of exportBtns) b.disabled = saveBtn.disabled || d.kind !== "clone"; };
    /** Keeps the War Paint as it is now (added to the Workbench, or its changes kept). */
    const keep = async (asNew = false) => {
      // (as new: another War Paint, its own textures copied from this one's; named apart from it when the name was not changed)
      const name = asNew && d.name.trim() === (saved?.name ?? "") ? `${d.name.trim()} (copy)` : d.name.trim();
      const kept = await host.save({ folder: asNew ? undefined : d.folder, from: asNew ? d.folder : undefined, name, base: d.base!, own: d.own, swaps: d.swaps });
      d.folder = kept.folder;
      await reload();
      const p = paints.find((x) => x.folder === kept.folder);
      if (p) { d.own = { ...p.textures }; d.swaps.clear(); d.name = p.name; }
      // (the preview gives way to the war paint as kept, on the weapon)
      previewKey = "null";
      host.preview(null);
      if (kept.kit !== null && p?.fits) host.equip(kept.kit, live ? { wear, seed } : undefined);
      return p;
    };
    saveBtn.onclick = () => void run(async () => {
      const p = await keep();
      say(`Saved ${d.name}${p?.fits ? ": it is on the held weapon" : ""}.`);
    });
    if (saveNewBtn) saveNewBtn.onclick = () => void run(async () => {
      const p = await keep(true);
      say(`Saved ${d.name} as a new War Paint${p?.fits ? ": it is on the held weapon" : ""}.`);
    });
    /** An export, of the War Paint as it is now (kept first when it has changes). */
    const exportAs = (how: "workshop" | "mod", text: string, title: string) => {
      const b = h("button", { textContent: text, title });
      b.onclick = () => void run(async () => {
        if (unsaved) await keep();
        const built = await host.exportPaint(d.folder!, how);
        if (built) { lastBuilt = built.path; say(built.message); }
      });
      exportBtns.push(b);
      return b;
    };
    const workshopBtn = exportAs("workshop", "Export for Workshop…", "Its textures as .tga named after it (Name_Primary.tga, Name_Sticker.tga), with instructions saying which texture of the template each replaces: what Valve makes the game's files from");
    const modBtn = exportAs("mod", "Export as Mod…", "Its textures as the game's .vtf at the template's own paths, in a folder to put in tf/custom: the template looks like it in the game (offline, and on servers that allow custom files)");
    syncSave();
    const close = h("button", { textContent: "Close", title: "Back to the list (what is not saved is lost; the weapon gets back the paint it had)" });
    const compileable = d.kind === "clone";
    // seeing it on the held weapon as it changes
    const liveBox = h("input", { type: "checkbox", checked: live });
    liveBox.onchange = () => { live = liveBox.checked; render(); };
    // (a slider of the game's five wears, as its inspect panel has)
    const wearSel = createWearSlider(wear, "How worn it is in the preview");
    wearSel.disabled = !live;
    wearSel.addEventListener("change", () => { wear = Number(wearSel.value); render(); });
    // the seed: where the paint's random parts land (as the game's inspect panel shows it), typed or rolled
    const seedBox = h("input", { className: "text wpSeed", type: "text", inputMode: "numeric", value: seed ?? "", placeholder: "Seed", spellcheck: false, disabled: !live, title: "The seed: it decides where the paint's random parts land (the weapon's own when empty)" });
    seedBox.onchange = () => { const digits = seedBox.value.replace(/\D/g, ""); seed = digits || undefined; render(); };
    const roll = h("button", { textContent: "Random", title: "A random seed", disabled: !live });
    roll.onclick = () => { seed = randomSeed(); render(); };
    // the team: the character's, which the paint shows (its BLU textures, for a paint that has them)
    const team = host.team();
    const teamBtn = (value: number, text: string) => {
      const b = h("button", { textContent: text, className: "wpTeam" + (team === value ? " on" : "") + (value ? " blu" : " red"), title: `Put the character on ${text}`, disabled: team === null });
      b.onclick = () => { if (team !== value) void host.setTeam(value).then(() => render()); };
      return b;
    };
    const teams = h("div", { className: "wpTeams", role: "group" }, teamBtn(0, "RED"), teamBtn(1, "BLU"));
    // inspecting: the weapon brought up to the eyes and held there (the game's inspect), to see the paint close
    const inspectBtn = h("button", { textContent: inspecting ? "Stop inspecting" : "Inspect", className: inspecting ? "on" : "", title: "Bring the weapon up to look at it, as the game's inspect key does, and hold it there", disabled: !weapon });
    inspectBtn.onclick = () => { inspecting = !inspecting; host.inspect(inspecting); render(); };
    const previewRow = h("div", { className: "wpPreviewRow" },
      h("label", { className: "cmpCheck", title: weapon ? `Paint the ${weapon.name} with it as you change it (saved or not)` : "Hold a weapon it is made for" }, liveBox, " Show on the held weapon"),
      // (its team and wear on one line, its seed and what to do on the next: each control the same height, lined up)
      h("div", { className: "wpPreviewLine" }, teams, wearSel),
      h("div", { className: "wpPreviewLine" }, seedBox, roll, inspectBtn));
    close.onclick = () => { draft = null; status = ""; render(); };
    // its changes since it was last saved let go (a new one: back to empty), the preview with them
    const revert = h("button", { textContent: "Revert changes", title: d.folder ? "Back to it as it was last saved" : "Back to an empty new War Paint", disabled: busy || !unsaved });
    revert.onclick = () => {
      const was = d.folder ? paints.find((p) => p.folder === d.folder) : undefined;
      startDraft(was);
      say(d.folder ? "Back to it as it was saved." : "Started over.");
    };
    const reveal = lastBuilt && host.reveal ? h("button", { textContent: "Show the zip", onclick: () => host.reveal!(lastBuilt) }) : null;
    return h("div", { className: "cmpSection" },
      h("div", { className: "cmpHead", textContent: d.folder ? `Edit ${paints.find((p) => p.folder === d.folder)?.name ?? d.name}` : "New War Paint" }),
      h("div", { className: "cmpRow" }, h("label", { textContent: "Name" }), name),
      d.kind === "import" ? null : h("div", { className: "cmpRow" }, h("label", { textContent: "Find" }), h("div", { className: "wpBaseFind" }, search, sortHost)),
      h("div", { className: "cmpRow" }, h("label", { textContent: d.kind === "import" ? "Paint" : "Made from" }),
        d.kind === "import" ? base : h("div", { className: "wpBaseStep" }, base, step(-1), step(1))),
      previewRow,
      h("div", { className: "cmpHead", textContent: "Textures" }),
      h("div", { className: "wpTexList" }, ...rows),
      h("div", { className: "row2 wpButtons" }, close, revert, saveNewBtn, saveBtn),
      compileable ? h("div", { className: "row2 wpButtons" }, reveal, workshopBtn, modBtn) : null,
      compileable ? null : h("div", { className: "dim hint", textContent: "An imported War Paint is used as it came; your textures are kept over its own. To export one, make a new War Paint from it." }));
  }

  /** "Preview on": the weapon the character holds (switching to it, and to a class that holds it, when another is picked). */
  function previewOnRow(): HTMLElement {
    const weapon = host.weapon();
    const d = draft;
    if (d?.base !== null && d && draftWeapons?.base !== d.base) {
      const base = d.base!;
      draftWeapons = { base, keys: [] };
      void host.kitWeapons(base).then((keys) => { if (draftWeapons?.base === base) { draftWeapons.keys = keys; render(); } });
    }
    const made = d?.base !== null && d && draftWeapons?.base === d.base && draftWeapons.keys.length ? new Set(draftWeapons.keys) : null;
    // a menu of the weapons by class, as the war paint list is by its groups: under each class (with its icon), every weapon it holds
    // (a weapon several classes hold is under each of them)
    const CLASS_ORDER = ["scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy"];
    const title = (c: string) => c[0].toUpperCase() + c.slice(1);
    const entry = (w: (typeof weaponList)[number]): MenuItem => {
      const fits = !made || made.has(w.key);
      return { label: w.name, hint: fits ? undefined : "not made for it", disabled: !fits, checked: weapon?.key === w.key, run: () => void host.previewOn(w.id) };
    };
    const groups: MenuItem[] = [];
    for (const c of CLASS_ORDER) {
      const own = weaponList.filter((w) => w.classes.includes(c));
      if (own.length) groups.push({ label: title(c), image: host.classIcon(c) || undefined, icon: host.classIcon(c) ? undefined : "userRound", hint: String(own.length), children: own.map((w) => ({ ...entry(w), run: () => void host.previewOn(w.id, c) })) });
    }
    const held = weaponList.find((w) => w.key === weapon?.key);
    const heldClass = held?.classes.length === 1 ? held.classes[0] : null;
    const button = h("button", { className: "wpWeaponPick", type: "button", title: "The weapon to see the War Paint on: picking one takes it out (on a class that holds it, switching class when the character's own can't)" });
    if (heldClass && host.classIcon(heldClass)) button.append(h("img", { src: host.classIcon(heldClass), alt: "", draggable: false }));
    button.append(h("span", { textContent: weapon?.name ?? "Choose a weapon…" }), h("span", { className: "wpCaret", textContent: "▾" }));
    button.onclick = () => openMenu(button, groups);
    return h("div", { className: "cmpRow" }, h("label", { textContent: "Preview on" }), button);
  }

  function render() {
    if (!active) return;
    const weapon = host.weapon();
    const parts: (HTMLElement | null)[] = [
      previewOnRow(),
      weapon ? null : h("div", { className: "dim hint", textContent: "Pick a weapon to make, preview and equip War Paints on." }),
      // your War Paints, then the one being made or edited (under them), then what was last said
      listView(),
      draft ? editorView(draft) : null,
      status ? h("div", { className: "cmpStatus" + (statusError ? " err" : ""), textContent: status }) : null,
    ];
    element.replaceChildren(...parts.filter((p): p is HTMLElement => !!p));
    syncPreview();
  }

  return {
    element,
    async show() { active = true; host.view(true); render(); await reload().catch((err) => say(String(err), true)); },
    hide() { active = false; syncPreview(); if (inspecting) { inspecting = false; host.inspect(false); } host.view(false); },
    /** The selected character or its weapon changed. */
    refresh() { if (active) { host.view(true); basesFor = ""; if (draft) draft.textures = null; void reload().catch((err) => say(String(err), true)); } },
    render,
  };
}
