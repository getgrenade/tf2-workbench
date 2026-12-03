/**
 * Custom war paints: paints that are not the game's, kept in the app's config folder (`warpaints/<folder>/`), each one of two kinds.
 *
 * - An import: what a war paint tool exported (rhgx's war paint viewer, a mod's files): the definitions of its paint kits (the JSON of
 *   each operation, item definition and paint kit, or a whole `proto_defs.vpd`, of which only what differs from the game's is taken) and
 *   its textures. Its paint kits are given ids of their own, so they sit beside the game's paints rather than replacing one.
 * - A copy of a paint (the game's or another custom one) under a name of its own, with some of the textures it paints with swapped.
 *
 * Either way its textures are its own: a paint kit of it is painted with them in place of the game's at the same paths.
 */
import { decodeMessage, DEF_TYPES, encodeMessage, headerDefindex, MESSAGE_OF, readBlocks, readJsonDefinitions, refsIn, remapRefs, shapeOf, type DefKind, type Json } from "./paintKitProto";
import { resolvePaintKit, type PaintKitDefs, type StageNode } from "./warPaints";

/** `paint.json`: what a custom war paint is. */
export interface CustomPaintFile {
  version: 1;
  /** Its name (a copy's paint kit is named so; an import's are named by their own names). */
  name: string;
  kind: "import" | "clone";
  created: number;
  /** A copy: the paint kit it copies. */
  base?: number;
  /** The textures it has in place of the game's: a texture path (or `*<file name>`) → its file in the folder. */
  textures: Record<string, string>;
  /** An import: the names of its paint kits, by their defindex in its files. */
  names?: Record<string, string>;
  /** An import edited: textures of your own over its own (texture path → its file), and its name (one paint kit's) changed. */
  swaps?: Record<string, string>;
  rename?: string;
}

/**
 * What the compiler writes into a compiled war paint's zip (`workbench_warpaint.json`), so that importing the zip again gives back the war
 * paint as it was made, to edit: its name, what it was made from, and where each texture it swapped went in the zip.
 */
export interface CompiledPaintInfo {
  app: "tf2-workbench";
  kind: "warpaint";
  version: 1;
  name: string;
  base: number;
  baseName: string;
  /** How it was exported: as a mod (`replace`: .vtf at the template's paths), for the Workshop (.tga named after it), or `new` (older). */
  mode: "replace" | "workshop" | "new";
  /** The texture path it swapped → its path in the zip's materials (without `materials/` or `.vtf`). */
  textures: Record<string, string>;
  /** For the Workshop: the texture path it swapped → its .tga beside this file. */
  files?: Record<string, string>;
}

/** A compiled war paint's own textures again, from its info and the files it came in (`pkg/...`): texture path → its file. */
export function compiledTextures(info: CompiledPaintInfo, infoFile: string, files: string[]): Record<string, string> {
  const root = infoFile.slice(0, infoFile.lastIndexOf("/") + 1);
  const out: Record<string, string> = {};
  for (const [path, at] of Object.entries(info.files ?? {})) {
    const file = `${root}${at}`.toLowerCase();
    if (files.includes(file)) out[path] = file;
  }
  for (const [path, at] of Object.entries(info.textures)) {
    const file = `${root}materials/${at}.vtf`.toLowerCase();
    if (files.includes(file)) out[path] = file;
  }
  return out;
}

/** A definition of an import, as `defs.json` keeps them. */
export interface CustomDefinition { kind: DefKind; value: Json }

export interface CustomPaint {
  folder: string;
  file: CustomPaintFile;
  defs: CustomDefinition[];
}

const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);
const defindexOf = (v: Json): number | null => (isObject(v.header) && typeof v.header.defindex === "number" ? v.header.defindex : null);

/** A texture path as the paints name them: lowercase, `/`, no `materials/`, no extension. */
export function texturePath(path: string): string {
  return path.toLowerCase().replace(/\\/g, "/").replace(/^\/+/, "").replace(/^materials\//, "").replace(/\.(tga|vtf|psd|png|jpe?g)$/, "");
}
const IMAGE = /\.(vtf|png|jpe?g|tga)$/i;

/**
 * The textures of an import, from its files: one under `materials/` by its path, any other by its file name alone (a package that does not
 * keep the game's folders, matched as the war paint viewer does).
 */
export function packageTextures(files: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of files.filter((f) => IMAGE.test(f))) {
    const rel = f.replace(/^pkg\//, "");
    const at = rel.split("/").indexOf("materials");
    // (a .vtf over a picture of the same name: the game reads the .vtf)
    const key = at >= 0 ? texturePath(rel.split("/").slice(at + 1).join("/")) : `*${texturePath(rel.split("/").pop()!)}`;
    if (!out[key] || /\.vtf$/i.test(f)) out[key] = f;
  }
  return out;
}

/**
 * What of a `proto_defs.vpd` differs from the game's: its definitions that are new or not the same as the game's of the same defindex,
 * and the paint kits that use any of those (an existing paint whose operation was changed in place), as JSON.
 */
export function changedDefinitions(stock: Map<number, Uint8Array[]>, theirs: Map<number, Uint8Array[]>): CustomDefinition[] {
  const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
  const changed: CustomDefinition[] = [];
  const changedIds = new Set<string>();
  const unchanged = new Map<string, { kind: DefKind; bytes: Uint8Array }>();
  for (const [kind, type] of Object.entries(DEF_TYPES) as [DefKind, number][]) {
    const mine = new Map<number, Uint8Array>();
    for (const m of stock.get(type) ?? []) { const id = headerDefindex(m); if (id !== null) mine.set(id, m); }
    for (const m of theirs.get(type) ?? []) {
      const id = headerDefindex(m);
      if (id === null) continue;
      const before = mine.get(id);
      if (before && same(before, m)) { unchanged.set(`${kind}:${id}`, { kind, bytes: m }); continue; }
      changed.push({ kind, value: decodeMessage(MESSAGE_OF[kind], m) });
      changedIds.add(`${kind}:${id}`);
    }
  }
  if (!changedIds.size) return changed;
  // (the definitions that name a changed one, over and over until none more: a paint kit of a changed operation is changed too)
  const refs = new Map<string, { def: CustomDefinition; refs: Set<string> }>();
  for (let grew = true; grew;) {
    grew = false;
    for (const [key, { kind, bytes }] of unchanged) {
      if (changedIds.has(key)) continue;
      let r = refs.get(key);
      if (!r) { const def = { kind, value: decodeMessage(MESSAGE_OF[kind], bytes) }; r = { def, refs: refsIn(def.value, kind) }; r.refs.delete(key); refs.set(key, r); }
      if ([...r.refs].some((x) => changedIds.has(x))) { changed.push(r.def); changedIds.add(key); grew = true; }
    }
  }
  return changed;
}

/** A custom paint kit's id: the same for the same paint and defindex every time (scenes keep it), out of the game's way (3e9 and up). */
export function customId(folder: string, original: number | string, taken: Set<number>): number {
  let h = 0x811c9dc5;
  for (const c of `${folder}:${original}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  let id = 3_000_000_000 + (h % 1_000_000_000);
  while (taken.has(id)) id = id + 1 >= 4_000_000_000 ? 3_000_000_000 : id + 1;
  taken.add(id);
  return id;
}

/** What the custom paints add to the game's definitions: messages (by block type) and names, to read with them (parsePaintKits). */
export interface CustomBuild {
  blocks: Map<number, Uint8Array[]>;
  names: Map<number, string>;
  /** After reading: puts the copies, the textures and which kits are custom into the definitions read. */
  finish(defs: PaintKitDefs): void;
}

/** Brings the custom paints' definitions into the game's: each import's under ids of its own, the copies as copies of their paint kits. */
export function buildCustomPaints(paints: CustomPaint[], localization = new Map<string, string>()): CustomBuild {
  const blocks = new Map<number, Uint8Array[]>();
  const names = new Map<number, string>();
  const taken = new Set<number>();
  const kitsOf = new Map<string, number[]>();
  for (const p of paints.filter((p) => p.file.kind === "import")) {
    // (by kind and defindex: an operation and a paint kit may share a number; the paint kit's keeps the plain id scenes saved)
    const own = new Map<string, number>();
    for (const d of p.defs) {
      const id = defindexOf(d.value);
      if (id !== null && !own.has(`${d.kind}:${id}`)) own.set(`${d.kind}:${id}`, customId(p.folder, d.kind === "definition" ? id : `${d.kind}:${id}`, taken));
    }
    const kits: number[] = [];
    // (an import of one paint kit takes the name it was given when edited)
    const single = p.defs.filter((d) => d.kind === "definition").length === 1;
    for (const d of p.defs) {
      const id = defindexOf(d.value);
      if (id === null) continue;
      const value = remapRefs(d.value, d.kind, own);
      try {
        const bytes = encodeMessage(MESSAGE_OF[d.kind], value);
        const type = DEF_TYPES[d.kind];
        blocks.set(type, [...(blocks.get(type) ?? []), bytes]);
      } catch { continue; }
      if (d.kind === "definition") {
        const kit = own.get(`definition:${id}`)!;
        kits.push(kit);
        // (its name: as the import named it, else the game's for its token, its own in the file, the import's)
        const header = isObject(d.value.header) && typeof d.value.header.name === "string" ? d.value.header.name : "";
        const token = typeof d.value.loc_desctoken === "string" ? localization.get(d.value.loc_desctoken.replace(/^#/, "")) : undefined;
        names.set(kit, (single && p.file.rename) || p.file.names?.[String(id)] || token || header || p.file.name);
      }
    }
    kitsOf.set(p.folder, kits);
  }
  return {
    blocks,
    names,
    finish(defs) {
      defs.textures ??= new Map();
      defs.custom ??= new Map();
      const where = (p: CustomPaint) => new Map(Object.entries({ ...p.file.textures, ...(p.file.swaps ?? {}) }).map(([k, f]) => [k, `${p.folder}/${f}`]));
      for (const p of paints) {
        if (p.file.kind === "import") {
          const textures = where(p);
          for (const id of kitsOf.get(p.folder) ?? []) {
            if (!defs.kits.has(id)) continue;
            defs.textures.set(id, textures);
            defs.custom.set(id, { folder: p.folder, kind: "import" });
          }
          continue;
        }
        const base = p.file.base === undefined ? undefined : defs.kits.get(p.file.base);
        if (!base) continue;
        const id = customId(p.folder, "copy", taken);
        defs.kits.set(id, { ...base, id, name: p.file.name });
        // (a copy of a custom paint keeps that one's textures, under its own)
        defs.textures.set(id, new Map([...(defs.textures.get(base.id) ?? []), ...where(p)]));
        defs.custom.set(id, { folder: p.folder, kind: "clone" });
      }
    },
  };
}

/** What a texture is to a paint (shown beside it when swapping it). */
export type TextureRole = "pattern" | "sticker" | "sticker spec" | "mask";

/**
 * The textures a paint kit paints a weapon with, at every wear and for both teams (its variables resolved as the compositor resolves them):
 * the ones its copies can swap.
 */
export function paintTextures(defs: PaintKitDefs, kit: number, weapon: string): { path: string; role: TextureRole; spec?: string }[] {
  const found = new Map<string, TextureRole>();
  /** Each sticker's shine (its spec map: named, or the sticker's own name with _spec). */
  const specs = new Map<string, string>();
  const add = (p: string, role: TextureRole) => { const k = texturePath(p); if (k && !found.has(k)) found.set(k, role); };
  for (let wear = 1; wear <= 5; wear++) {
    const r = resolvePaintKit(defs, kit, weapon, wear);
    if (!r) continue;
    const value = (s: string | undefined) => { let x = s ?? ""; for (let g = 0; x.startsWith("$") && g < 8; g++) x = r.vars[x.slice(1)] ?? ""; return x; };
    const seen = new Set<number>();
    const walk = (n: StageNode) => {
      if (n[0] === "@") { if (seen.has(n[1])) return; seen.add(n[1]); for (const c of defs.ops.get(n[1])?.nodes ?? []) walk(c); return; }
      if (n[0] === "T") { for (const f of ["texture", "texture_red", "texture_blue"]) if (n[1][f]) add(value(n[1][f]), "pattern"); return; }
      if (n[0] === "sel") { add(value(n[1]), "mask"); return; }
      if (n[0] === "stk") {
        for (const s of n[2]) {
          const base = value(s.base);
          if (base) {
            const spec = s.spec ? value(s.spec) : base.replace(/(\.[a-z]+)?$/i, "_spec");
            add(base, "sticker");
            add(spec, "sticker spec");
            if (!specs.has(texturePath(base))) specs.set(texturePath(base), texturePath(spec));
          }
        }
        n[3].forEach(walk);
        return;
      }
      n[2].forEach(walk);
    };
    for (const n of defs.ops.get(r.op)?.nodes ?? []) walk(n);
  }
  return [...found].map(([path, role]) => (specs.has(path) ? { path, role, spec: specs.get(path) } : { path, role }));
}

/**
 * A war paint's textures with each swapped sticker's shine made from that sticker's own alpha (`<file>#alpha`), as a sticker of yours
 * carries its shine: its spec map is not a picture of its own to swap.
 */
export function withStickerShine(own: Record<string, string>, textures: { path: string; role: TextureRole; spec?: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, f] of Object.entries(own)) if (!f.endsWith("#alpha")) out[k] = f;
  for (const t of textures) if (t.role === "sticker" && t.spec && out[t.path]) out[t.spec] = `${out[t.path]}#alpha`;
  return out;
}

/** The textures nearly every paint of a weapon paints with (its wear's scratches, dirt and blood), by the definitions and the weapon. */
const commonCache = new WeakMap<PaintKitDefs, Map<string, Set<string>>>();
function commonTextures(defs: PaintKitDefs, weapon: string): Set<string> {
  let byWeapon = commonCache.get(defs);
  if (!byWeapon) commonCache.set(defs, (byWeapon = new Map()));
  let out = byWeapon.get(weapon);
  if (out) return out;
  const count = new Map<string, number>();
  let n = 0;
  for (const k of defs.kits.values()) {
    if (!k.weapons[weapon] || defs.custom?.has(k.id) || k.id >= 3e9) continue;
    n++;
    for (const t of paintTextures(defs, k.id, weapon)) count.set(t.path, (count.get(t.path) ?? 0) + 1);
  }
  out = new Set([...count].filter(([, c]) => n >= 4 && c >= n * 0.9).map(([p]) => p));
  byWeapon.set(weapon, out);
  return out;
}

/**
 * The textures that are a paint's own on a weapon: the ones a war paint of yours can swap. Not the weapon's (its ambient occlusion, its
 * albedo, its wear blend and the masks of its parts, all under `models/`), nor those of the wear that every paint has (the scratches, the
 * dirt, the blood).
 */
export function paintOwnTextures(defs: PaintKitDefs, kit: number, weapon: string): { path: string; role: TextureRole }[] {
  const common = commonTextures(defs, weapon);
  return paintTextures(defs, kit, weapon).filter((t) => t.role !== "mask" && t.role !== "sticker spec" && !t.path.startsWith("models/") && !common.has(t.path));
}

/** What kind of texture of a paint one is, to match it with the same kind of another paint's: its colour swatches apart from its patterns. */
function slotOf(t: { path: string; role: TextureRole }): string {
  return t.role === "pattern" ? (/(^|\/)solid_/.test(t.path) ? "colour" : "pattern") : t.role;
}

/**
 * What each of a paint's own textures is called when a War Paint of yours goes to the Workshop: its patterns Primary, Secondary,
 * Tertiary (then Pattern4...), its colour swatches Color, Color2..., its stickers Sticker, Sticker2... (in the order the paint uses them).
 */
export function slotLabels(textures: { path: string; role: TextureRole }[]): Map<string, string> {
  const out = new Map<string, string>();
  const count = new Map<string, number>();
  const PATTERNS = ["Primary", "Secondary", "Tertiary"];
  for (const t of textures) {
    const slot = slotOf(t);
    const n = (count.get(slot) ?? 0) + 1;
    count.set(slot, n);
    const label = slot === "pattern" ? PATTERNS[n - 1] ?? `Pattern${n}` : slot === "colour" ? `Color${n > 1 ? n : ""}` : slot === "sticker" ? `Sticker${n > 1 ? n : ""}` : `${slot.replace(/\W+/g, "")}${n}`;
    out.set(t.path, label);
  }
  return out;
}

/**
 * Where swaps go when a war paint is made from another paint instead: a texture the new paint has too stays; any other goes to the new
 * paint's texture of the same kind at the same place among them (its first pattern to the other's first pattern, and so on).
 */
export function carrySwaps(from: { path: string; role: TextureRole }[], to: { path: string; role: TextureRole }[], swapped: string[]): Map<string, string> {
  const out = new Map<string, string>();
  const taken = new Set<string>();
  for (const p of swapped) if (to.some((t) => t.path === p)) { out.set(p, p); taken.add(p); }
  for (const p of swapped) {
    if (out.has(p)) continue;
    const old = from.find((t) => t.path === p);
    if (!old) continue;
    const slot = slotOf(old);
    const index = from.filter((t) => slotOf(t) === slot).indexOf(old);
    const choices = to.filter((t) => slotOf(t) === slot && !taken.has(t.path));
    const target = choices[Math.min(index, choices.length - 1)];
    if (target) { out.set(p, target.path); taken.add(target.path); }
  }
  return out;
}

/**
 * The definitions of an import's files: its JSON files (each a definition) and its `proto_defs.vpd`s (what of each differs from the game's
 * `stock` one), with names for its paint kits (`localization`: its own tf_proto_obj_defs file, then the game's).
 */
export function readImport(files: { name: string; text?: string; bytes?: Uint8Array }[], stock: Map<number, Uint8Array[]>, localization: Map<string, string>): { defs: CustomDefinition[]; names: Record<string, string> } {
  const defs: CustomDefinition[] = readJsonDefinitions(files.filter((f) => /\.json$/i.test(f.name) && f.text !== undefined).map((f) => ({ name: f.name, text: f.text! }))).map(({ kind, value }) => ({ kind, value }));
  for (const f of files.filter((f) => /\.vpd$/i.test(f.name) && f.bytes)) defs.push(...changedDefinitions(stock, readBlocks(f.bytes!)));
  // (one definition per defindex: the last read)
  const byId = new Map<string, CustomDefinition>();
  for (const d of defs) { const id = defindexOf(d.value); if (id !== null && shapeOf(d.value) !== null) byId.set(`${d.kind}:${id}`, d); }
  const names: Record<string, string> = {};
  for (const d of byId.values()) {
    if (d.kind !== "definition") continue;
    const id = defindexOf(d.value)!;
    const token = typeof d.value.loc_desctoken === "string" ? d.value.loc_desctoken.replace(/^#/, "") : "";
    const header = isObject(d.value.header) && typeof d.value.header.name === "string" ? d.value.header.name : "";
    const name = (token && localization.get(token)) || header || token;
    if (name) names[String(id)] = name;
  }
  // (the prefabs the game keeps for its own paints are not paints)
  return { defs: [...byId.values()].filter((d) => !(d.kind === "definition" && isObject(d.value.header) && d.value.header.prefab_only)), names };
}
