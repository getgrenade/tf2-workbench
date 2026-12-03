/**
 * A war paint made from another (a copy with textures of its own, see customWarPaints.ts) as files for the game: what goes in the zip the
 * compiler writes. Two ways, as the war paint viewer's export has them:
 *
 * - Replacing the paint it was made from: its textures at that paint's own paths, so the game paints that paint with them. Nothing else
 *   is needed (the game reads textures from tf/custom on a server that allows it, and offline).
 * - As a war paint of its own: its textures under paths of their own, and the game's `proto_defs.vpd` with the paint (a copy of the one it
 *   was made from, its operations and item definitions too, under new defindexes, naming the new textures) added, and its name added to
 *   `tf_proto_obj_defs_english.txt`. The game only reads a changed proto_defs.vpd with the custom_items_games plugin and -insecure.
 */
import { DEF_TYPES, decodeMessage, encodeMessage, headerDefindex, MESSAGE_OF, remapRefs, type DefKind, type Json } from "./paintKitProto";
import { texturePath } from "./customWarPaints";

const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);

/** A `proto_defs.vpd` from its blocks (the inverse of readBlocks: [type u32][count u32] then count × [size u32][message]). */
export function writeBlocks(blocks: Map<number, Uint8Array[]>): Uint8Array {
  let size = 0;
  for (const list of blocks.values()) { size += 8; for (const m of list) size += 4 + m.length; }
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  let o = 0;
  for (const [type, list] of blocks) {
    dv.setUint32(o, type, true); dv.setUint32(o + 4, list.length, true); o += 8;
    for (const m of list) { dv.setUint32(o, m.length, true); out.set(m, o + 4); o += 4 + m.length; }
  }
  return out;
}

/** The localization token of a paint kit's name (its loc_desctoken), as the game's own are. */
export const nameToken = (defindex: number) => `9_${defindex}_field { field_number: 2 }`;

/**
 * Adds a paint kit's paint (a copy of `base` and of everything it is painted with, under new defindexes after the highest there is, its
 * texture paths swapped as `retarget` says) to the game's definitions. Returns the definitions with it, and its defindex.
 */
export function addPaintCopy(stock: Map<number, Uint8Array[]>, base: number, retarget: Map<string, string>): { blocks: Map<number, Uint8Array[]>; kit: number } {
  const byId = new Map<string, Uint8Array>();
  let top = 0;
  for (const [kind, type] of Object.entries(DEF_TYPES) as [DefKind, number][]) {
    for (const m of stock.get(type) ?? []) {
      const id = headerDefindex(m);
      if (id === null) continue;
      byId.set(`${kind}:${id}`, m);
      top = Math.max(top, id);
    }
  }
  const baseBytes = byId.get(`definition:${base}`);
  if (!baseBytes) throw new Error("the paint it is made from is not one of the game's");
  // what it is painted with: the operations and item definitions it names, and the operations those name, over and over
  const take: { kind: DefKind; id: number; value: Json }[] = [];
  const seen = new Set<string>();
  const visit = (kind: DefKind, id: number) => {
    const key = `${kind}:${id}`;
    if (seen.has(key)) return;
    const bytes = byId.get(key);
    if (!bytes) return;
    seen.add(key);
    const value = decodeMessage(MESSAGE_OF[kind], bytes);
    take.push({ kind, id, value });
    const walk = (v: unknown, field: string) => {
      if (Array.isArray(v)) { v.forEach((x) => walk(x, field)); return; }
      if (!isObject(v)) return;
      for (const [k, x] of Object.entries(v)) {
        if (isObject(x) && typeof x.defindex === "number" && k !== "header") {
          if (k === "operation_template") visit("operation", x.defindex);
          else if (k === "item_definition_template") visit("itemDefinition", x.defindex);
        }
        walk(x, k);
      }
    };
    walk(value, "");
  };
  visit("definition", base);
  const ids = new Map<string, number>();
  for (const t of take) ids.set(`${t.kind}:${t.id}`, ++top);
  const kit = ids.get(`definition:${base}`)!;
  // its texture paths: each variable or stage value that names a swapped texture names the new one
  const swap = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(swap);
    if (!isObject(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, (k === "string" || k === "value") && typeof x === "string" && retarget.has(texturePath(x)) ? retarget.get(texturePath(x)) : swap(x)]));
  };
  const blocks = new Map<number, Uint8Array[]>([...stock].map(([t, list]) => [t, [...list]]));
  for (const t of take) {
    const value = swap(remapRefs(t.value, t.kind, ids)) as Json;
    if (t.kind === "definition") {
      value.loc_desctoken = nameToken(kit);
      if (isObject(value.header)) delete value.header.prefab_only;
    }
    const type = DEF_TYPES[t.kind];
    blocks.set(type, [...(blocks.get(type) ?? []), encodeMessage(MESSAGE_OF[t.kind], value)]);
  }
  return { blocks, kit };
}

/**
 * The game's localization file with a paint kit's name added (or replaced): UTF-16 with its byte order mark, as the game's is; the rest of
 * the file as it was.
 */
export function addPaintName(file: Uint8Array, defindex: number, name: string): Uint8Array {
  const utf16 = file[0] === 0xff && file[1] === 0xfe;
  const text = new TextDecoder(utf16 ? "utf-16le" : "utf-8").decode(utf16 ? file.subarray(2) : file);
  const token = nameToken(defindex);
  const entry = `"${token}"\t\t"${name.replace(/"/g, '\\"').replace(/[\r\n]+/g, " ")}"`;
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const existing = new RegExp(`^[ \\t]*"${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[ \\t]*"(?:[^"\\\\]|\\\\.)*"[ \\t]*$`, "m");
  let out: string;
  if (existing.test(text)) out = text.replace(existing, entry);
  else {
    // (inside the Tokens block: before the last brace but one, the last closing "lang")
    const last = text.lastIndexOf("}"), tokens = last < 0 ? -1 : text.lastIndexOf("}", last - 1);
    if (tokens < 0) throw new Error("the game's localization file has no Tokens block");
    out = `${text.slice(0, tokens)}${entry}${nl}${text.slice(tokens)}`;
  }
  if (!utf16) return new TextEncoder().encode(out);
  const units = new Uint16Array(out.length + 1);
  units[0] = 0xfeff;
  for (let i = 0; i < out.length; i++) units[i + 1] = out.charCodeAt(i);
  return new Uint8Array(units.buffer);
}

/** A name fit for a folder or a file (lowercase letters, digits and underscores). */
export const slugOf = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "war_paint";

/** The README that goes with a compiled war paint: what is in it and where it goes. */
export function packReadme(o: { name: string; base: string; mode: "replace" | "new"; slug: string; textures: string[]; kit?: number }): string {
  const lines = [o.name, "=".repeat(o.name.length), "", `A war paint made from ${o.base} in TF2 Workbench.`, ""];
  lines.push("INSTALL", "-------", `Put the ${o.slug} folder into Team Fortress 2/tf/custom/.`, "");
  if (o.mode === "replace") {
    lines.push(`It paints ${o.base} with these textures in place of its own, wherever the game lets custom files load (offline, and servers`);
    lines.push("that do not enforce sv_pure).", "");
  } else {
    lines.push("REQUIRED: CUSTOM DEFINITIONS PLUGIN", "-----------------------------------");
    lines.push("This pack has a changed scripts/protodefs/proto_defs.vpd, which TF2 refuses unless its check is bypassed:");
    lines.push("1. Install custom_items_games: https://github.com/ficool2/custom_items_games/releases/latest");
    lines.push("2. Add -insecure to TF2's launch options.");
    lines.push(`The paint is war paint ${o.kit}. No item owns it: the tf2warpaints server plugin (https://github.com/Mince1844/tf2warpaints)`);
    lines.push("gives it to players for testing.", "");
    lines.push("It also replaces resource/tf_proto_obj_defs_english.txt (the war paints' names, with this one's added): take it out after");
    lines.push("a game update that changes that file, and compile the paint again.", "");
  }
  lines.push("CONTENTS", "--------", ...o.textures.map((t) => `materials/${t}.vtf`));
  return lines.join("\r\n") + "\r\n";
}
