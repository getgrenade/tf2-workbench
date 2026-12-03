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
  save(draft: { folder?: string; name: string; base: number; own: Record<string, string>; swaps: Map<string, string | null> }): Promise<{ folder: string; kit: number | null }>;
  /** Where swaps go when the paint it is made from changes: old texture path → new one (see carrySwaps). */
  carry(from: { path: string; role: TextureRole }[], to: { path: string; role: TextureRole }[], swapped: string[]): Map<string, string>;
  remove(folder: string): Promise<boolean>;
  /** Puts a war paint on the held weapon. */
  equip(kit: number, look?: { wear: number; seed?: string }): void;
  /** The weapons war paints are made for (one item of each, with the classes that hold it). */
  weapons(): Promise<{ id: number; key: string; name: string; classes: string[] }[]>;
  /** Gives the selected character that weapon to hold (switching to a class that holds it when its own can't). */
  previewOn(id: number): Promise<void>;
  /** The weapons a paint is made for (their war paint keys). */
  kitWeapons(kit: number): Promise<string[]>;
  /** A class's icon (its scoreboard icon's URL), or "" when it has not been read. */
  classIcon(gameClass: string): string;
  /** Looks through the selected character's eyes (on), or puts the view back as it was before (off). */
  view(on: boolean): void;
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
  compile(folder: string, mode: "replace" | "new"): Promise<{ path: string; message: string } | null>;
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
  let compileMode: "replace" | "new" = "replace";
  let lastBuilt = "";
  /** Whether the war paint being edited shows on the held weapon as it changes, and at which wear. */
  let live = true;
  let wear = 1;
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
      const equip = h("button", { textContent: "Equip", title: weapon ? (p.fits ? `Paint the ${weapon.name} with it` : `Not made for the ${weapon.name}`) : "Hold a weapon that can be painted", disabled: !weapon || !p.fits || p.kit === null });
      equip.onclick = () => { if (p.kit !== null) { host.equip(p.kit); say(`${p.name} is on the ${weapon?.name ?? "weapon"}.`); } };
      const edit = h("button", { textContent: "Edit", title: p.kind === "clone" ? "Change its name and textures, or compile it" : "Change its name, and swap its textures for your own", disabled: p.kind === "import" && !p.fits });
      if (p.kind === "import" && !p.fits) edit.title = weapon ? `Hold a weapon it is made for to edit it (not the ${weapon.name})` : "Hold a weapon it is made for to edit it";
      edit.onclick = () => startDraft(p);
      const remove = h("button", { textContent: "Delete", title: "Forget it" });
      remove.onclick = () => void run(async () => { if (await host.remove(p.folder)) { if (draft?.folder === p.folder) draft = null; await reload(); say(`Deleted ${p.name}.`); } });
      return h("div", { className: "wpRow" + (draft?.folder === p.folder ? " on" : "") },
        h("div", { className: "wpRowText" }, h("span", { className: "wpRowName", textContent: p.name }), h("span", { className: "dim", textContent: sub })),
        equip, edit, remove);
    });
    const importBtn = h("button", { textContent: "Import…", title: "War paints made with other tools: a .zip or .vpk (rhgx's war paint viewer exports these), their definition .json files, a proto_defs.vpd; or textures for the paint on the held weapon", disabled: busy });
    importBtn.onclick = () => void run(async () => { const said = await host.importFiles(); await reload(); if (said) say(said); });
    const newBtn = h("button", { className: "primary", textContent: "New war paint", title: "A war paint of your own: a paint of the game's, with textures of your own", disabled: busy || !weapon });
    newBtn.onclick = () => startDraft();
    return h("div", { className: "cmpSection" },
      h("div", { className: "cmpHead", textContent: "Your war paints" }),
      h("div", { className: "dim hint", textContent: "They are at the top of the war paint list (Workshop) when you paint a weapon. A zip compiled here can be imported again to edit it." }),
      rows.length ? h("div", { className: "wpList" }, ...rows) : h("div", { className: "dim hint", textContent: "None yet: import one, or make one." }),
      h("div", { className: "row2 wpButtons" }, importBtn, newBtn));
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
      if (!d.name.trim() && d.base !== null) d.name = `${bases.find((b) => b.id === d.base)?.name ?? "War paint"} (mine)`;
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
    const saveBtn = h("button", { className: "primary", textContent: d.folder ? "Save" : "Add to your war paints", disabled: busy });
    const syncSave = () => { saveBtn.disabled = busy || !d.name.trim() || d.base === null; };
    syncSave();
    saveBtn.onclick = () => void run(async () => {
      const kept = await host.save({ folder: d.folder, name: d.name.trim(), base: d.base!, own: d.own, swaps: d.swaps });
      d.folder = kept.folder;
      await reload();
      const p = paints.find((x) => x.folder === kept.folder);
      if (p) { d.own = { ...p.textures }; d.swaps.clear(); d.name = p.name; }
      // (the preview gives way to the war paint as kept, on the weapon)
      previewKey = "null";
      host.preview(null);
      if (kept.kit !== null && p?.fits) host.equip(kept.kit, live ? { wear, seed } : undefined);
      say(`Saved ${d.name}${p?.fits ? ": it is on the held weapon" : ""}.`);
    });
    const close = h("button", { textContent: "Close", title: "Back to the list (what is not saved is lost; the weapon gets back the paint it had)" });
    const compileable = d.kind === "clone";
    // seeing it on the held weapon as it changes
    const liveBox = h("input", { type: "checkbox", checked: live });
    liveBox.onchange = () => { live = liveBox.checked; render(); };
    const wearSel = h("select", { title: "How worn it is in the preview", disabled: !live });
    ["Factory New", "Minimal Wear", "Field-Tested", "Well-Worn", "Battle Scarred"].forEach((w, i) => wearSel.append(h("option", { value: String(i + 1), textContent: w, selected: wear === i + 1 })));
    wearSel.onchange = () => { wear = Number(wearSel.value); render(); };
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
    const previewRow = h("div", { className: "wpPreviewRow" },
      h("label", { className: "cmpCheck", title: weapon ? `Paint the ${weapon.name} with it as you change it (saved or not)` : "Hold a weapon it is made for" }, liveBox, " Show on the held weapon"),
      h("div", { className: "wpPreviewControls" }, teams, wearSel, seedBox, roll));
    close.onclick = () => { draft = null; status = ""; render(); };
    const baseImported = d.base !== null && bases.find((b) => b.id === d.base)?.imported;
    const mode = h("select", { title: "What the zip does in the game" });
    mode.append(
      h("option", { value: "replace", textContent: "Replace the paint it is made from", selected: compileMode === "replace" }),
      h("option", { value: "new", textContent: "A war paint of its own (needs a plugin)", selected: compileMode === "new", disabled: !!baseImported }));
    mode.onchange = () => { compileMode = mode.value as "replace" | "new"; render(); };
    const compileBtn = h("button", { textContent: "Compile…", title: unsaved ? "Save it first" : "Write a zip of its files where the game reads them", disabled: busy || unsaved || !d.folder });
    compileBtn.onclick = () => void run(async () => {
      const built = await host.compile(d.folder!, compileMode === "new" && baseImported ? "replace" : compileMode);
      if (built) { lastBuilt = built.path; say(built.message); }
    });
    const reveal = lastBuilt && host.reveal ? h("button", { textContent: "Show the zip", onclick: () => host.reveal!(lastBuilt) }) : null;
    const modeHint = compileMode === "replace"
      ? "Its textures at the paths of the paint it is made from: in the game that paint looks like this one (offline, and on servers that allow custom files). Nothing else is needed."
      : "Its textures under paths of their own, the game's war paint definitions with it added (a new war paint), and its name. The game reads those only with the custom_items_games plugin and -insecure; no item owns the paint, so the tf2warpaints server plugin gives it for testing.";
    return h("div", { className: "cmpSection" },
      h("div", { className: "cmpHead", textContent: d.folder ? `Edit ${paints.find((p) => p.folder === d.folder)?.name ?? d.name}` : "New war paint" }),
      h("div", { className: "cmpRow" }, h("label", { textContent: "Name" }), name),
      d.kind === "import" ? null : h("div", { className: "cmpRow" }, h("label", { textContent: "Find" }), h("div", { className: "wpBaseFind" }, search, sortHost)),
      h("div", { className: "cmpRow" }, h("label", { textContent: d.kind === "import" ? "Paint" : "Made from" }), base),
      previewRow,
      h("div", { className: "cmpHead", textContent: "Textures" }),
      h("div", { className: "wpTexList" }, ...rows),
      h("div", { className: "row2 wpButtons" }, close, saveBtn),
      compileable ? h("div", { className: "cmpHead", textContent: "Compile" }) : null,
      compileable ? h("div", { className: "cmpRow" }, h("label", { textContent: "As" }), mode) : null,
      compileable ? h("div", { className: "dim hint", textContent: modeHint }) : null,
      compileable ? h("div", { className: "row2 wpButtons" }, reveal, compileBtn) : null,
      compileable ? null : h("div", { className: "dim hint", textContent: "An imported war paint is used as it came; your textures are kept over its own. To compile one, make a new war paint from it." }));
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
    // a menu of the weapons by class, as the war paint list is by its groups: each class's own under it (with its icon), then the ones
    // several classes hold, then the ones every class does
    const CLASS_ORDER = ["scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy"];
    const title = (c: string) => (c === "demoman" ? "Demoman" : c === "heavy" ? "Heavy" : c[0].toUpperCase() + c.slice(1));
    const entry = (w: (typeof weaponList)[number]): MenuItem => {
      const fits = !made || made.has(w.key);
      return { label: w.name, hint: fits ? (w.classes.length > 1 && w.classes.length < 9 ? w.classes.map(title).join(", ") : undefined) : "not made for it", disabled: !fits, checked: weapon?.key === w.key, run: () => void host.previewOn(w.id) };
    };
    const groups: MenuItem[] = [];
    for (const c of CLASS_ORDER) {
      const own = weaponList.filter((w) => w.classes.length === 1 && w.classes[0] === c);
      if (own.length) groups.push({ label: title(c), image: host.classIcon(c) || undefined, icon: host.classIcon(c) ? undefined : "userRound", hint: String(own.length), children: own.map(entry) });
    }
    const multi = weaponList.filter((w) => w.classes.length > 1 && w.classes.length < CLASS_ORDER.length);
    const all = weaponList.filter((w) => w.classes.length >= CLASS_ORDER.length);
    if (multi.length) groups.push({ label: "Multi-class", icon: "users", hint: String(multi.length), separator: true, children: multi.map(entry) });
    if (all.length) groups.push({ label: "All classes", icon: "users", hint: String(all.length), separator: !multi.length, children: all.map(entry) });
    const held = weaponList.find((w) => w.key === weapon?.key);
    const heldClass = held?.classes.length === 1 ? held.classes[0] : null;
    const button = h("button", { className: "wpWeaponPick", type: "button", title: "The weapon to see the war paint on: picking one takes it out (on a class that holds it, switching class when the character's own can't)" });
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
      weapon ? null : h("div", { className: "dim hint", textContent: "Pick a weapon to make, preview and equip war paints on." }),
      draft ? editorView(draft) : listView(),
      status ? h("div", { className: "cmpStatus" + (statusError ? " err" : ""), textContent: status }) : null,
      draft ? listView() : null,
    ];
    element.replaceChildren(...parts.filter((p): p is HTMLElement => !!p));
    syncPreview();
  }

  return {
    element,
    async show() { active = true; host.view(true); render(); await reload().catch((err) => say(String(err), true)); },
    hide() { active = false; syncPreview(); host.view(false); },
    /** The selected character or its weapon changed. */
    refresh() { if (active) { host.view(true); basesFor = ""; if (draft) draft.textures = null; void reload().catch((err) => say(String(err), true)); } },
    render,
  };
}
