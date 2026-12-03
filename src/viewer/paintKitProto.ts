/**
 * The war paints' protobuf messages (tf_proto_def_messages.proto: CMsgPaintKit_Operation, _ItemDefinition, _Definition) as JSON and back:
 * the JSON is the shape the community's proto_defs dumps and war paint tools write (snake_case field names, a message per object, a
 * oneof as its member's own key, enums by number or by name), and the bytes are what `proto_defs.vpd` holds.
 *
 * Only the paint kit messages and what they are made of are known here; a field the schema does not have is left out.
 */

type Scalar = "u32" | "u64" | "s32" | "s64" | "bool" | "string" | "float" | "double" | "enum";
/** A field: its number, its type (a scalar, or a message by name), and whether it repeats. */
type FieldDef = [number: number, type: Scalar | string, repeated?: boolean];
type MessageDef = Record<string, FieldDef>;

const VAR_FIELD = "CMsgVarField";
const NODE = "CMsgPaintKit_OperationNode";
const ID = "CMsgProtoDefID";

const WEAPON_SLOTS = [
  "paintkit_tool", "flamethrower", "grenadelauncher", "knife", "medigun", "minigun", "pistol", "revolver", "rocketlauncher", "scattergun",
  "shotgun", "smg", "sniperrifle", "stickybomb_launcher", "ubersaw", "wrench", "amputator", "atom_launcher", "back_scratcher", "battleaxe",
  "bazaar_sniper", "blackbox", "claidheamohmor", "crusaders_crossbow", "degreaser", "demo_cannon", "demo_sultan_sword", "detonator",
  "gatling_gun", "holymackerel", "jag", "lochnload", "powerjack", "quadball", "reserve_shooter", "riding_crop", "russian_riot", "scimitar",
  "scorch_shot", "shortstop", "soda_popper", "tele_shotgun", "tomislav", "trenchgun", "winger_pistol",
];

const varFields = (names: string[], first = 1): MessageDef => Object.fromEntries(names.map((n, i) => [n, [first + i, VAR_FIELD] as FieldDef]));

export const SCHEMA: Record<string, MessageDef> = {
  CMsgVariableDefinition: { name: [1, "string"], inherit: [2, "bool"], value: [3, "string"] },
  CMsgProtoDefHeader: { defindex: [1, "u32"], name: [2, "string"], prefabs: [3, ID, true], tags: [4, "string", true], prefab_only: [5, "bool"], variables: [6, "CMsgVariableDefinition", true] },
  [ID]: { defindex: [1, "u32"], type: [2, "enum"] },
  [VAR_FIELD]: { variable: [1, "string"], float: [2, "float"], double: [3, "double"], uint32: [4, "u32"], uint64: [5, "u64"], sint32: [6, "s32"], sint64: [7, "s64"], bool: [8, "bool"], string: [9, "string"] },
  CMsgPaintKit_Operation_TextureStage: varFields(["texture", "texture_red", "texture_blue", "adjust_black", "adjust_offset", "adjust_gamma", "rotation", "translate_u", "translate_v", "scale_uv", "flip_u", "flip_v"]),
  CMsgPaintKit_Operation_CombineStage: { ...varFields(["adjust_black", "adjust_offset", "adjust_gamma", "rotation", "translate_u", "translate_v", "scale_uv", "flip_u", "flip_v"]), operation_node: [11, NODE, true] },
  CMsgPaintKit_Operation_SelectStage: { groups: [1, VAR_FIELD], select: [2, VAR_FIELD, true] },
  CMsgPaintKit_Operation_Sticker: varFields(["base", "weight", "spec"]),
  CMsgPaintKit_Operation_StickerStage: { sticker: [1, "CMsgPaintKit_Operation_Sticker", true], ...varFields(["dest_tl", "dest_tr", "dest_bl", "adjust_black", "adjust_offset", "adjust_gamma"], 2), operation_node: [9, NODE, true] },
  CMsgPaintKit_OperationStage: {
    texture_lookup: [1, "CMsgPaintKit_Operation_TextureStage"], combine_add: [2, "CMsgPaintKit_Operation_CombineStage"], combine_lerp: [3, "CMsgPaintKit_Operation_CombineStage"],
    combine_multiply: [4, "CMsgPaintKit_Operation_CombineStage"], select: [5, "CMsgPaintKit_Operation_SelectStage"], apply_sticker: [6, "CMsgPaintKit_Operation_StickerStage"],
  },
  [NODE]: { stage: [1, "CMsgPaintKit_OperationStage"], operation_template: [2, ID] },
  CMsgPaintKit_Operation: { header: [1, "CMsgProtoDefHeader"], operation_node: [2, NODE, true] },
  CMsgPaintKit_ItemDefinition_Definition: { operation_template: [1, ID], variable: [2, VAR_FIELD, true] },
  CMsgPaintKit_ItemDefinition: { header: [1, "CMsgProtoDefHeader"], item_definition_index: [2, "u32"], variable_template: [3, ID], definition: [4, "CMsgPaintKit_ItemDefinition_Definition", true] },
  CMsgPaintKit_Definition_Item_ItemData: { can_apply_paintkit: [2, "bool"], material_override: [3, "string"], variable: [4, VAR_FIELD, true] },
  CMsgPaintKit_Definition_Item: { item_definition_template: [1, ID], data: [5, "CMsgPaintKit_Definition_Item_ItemData"] },
  CMsgHeaderOnly: { header: [1, "CMsgProtoDefHeader"] },
  CMsgPaintKit_Definition: {
    header: [1, "CMsgProtoDefHeader"], loc_desctoken: [2, "string"], operation_template: [3, ID], has_team_textures: [4, "bool"],
    item: [5, "CMsgPaintKit_Definition_Item", true],
    ...Object.fromEntries(WEAPON_SLOTS.map((w, i) => [w, [6 + i, "CMsgPaintKit_Definition_Item"] as FieldDef])),
  },
};

/** The kinds of definition in `proto_defs.vpd` (ProtoDefTypes), with the message each is. */
export const DEF_TYPES = { operation: 7, itemDefinition: 8, definition: 9 } as const;
export type DefKind = keyof typeof DEF_TYPES;
export const MESSAGE_OF: Record<DefKind, string> = { operation: "CMsgPaintKit_Operation", itemDefinition: "CMsgPaintKit_ItemDefinition", definition: "CMsgPaintKit_Definition" };
const ENUMS: Record<string, number> = {
  DEF_TYPE_QUEST_MAP_NODE: 0, DEF_TYPE_QUEST_THEME: 2, DEF_TYPE_QUEST_MAP_REGION: 3, DEF_TYPE_QUEST: 4, DEF_TYPE_QUEST_OBJECTIVE: 5,
  DEF_TYPE_PAINTKIT_VARIABLES: 6, DEF_TYPE_PAINTKIT_OPERATION: 7, DEF_TYPE_PAINTKIT_ITEM_DEFINITION: 8, DEF_TYPE_PAINTKIT_DEFINITION: 9,
  DEF_TYPE_HEADER_ONLY: 10, DEF_TYPE_QUEST_MAP_STORE_ITEM: 11, DEF_TYPE_QUEST_MAP_STAR_TYPE: 12,
};

export type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);

// ---------------- encoding ----------------

class Writer {
  private chunks: number[] = [];
  varint(v: bigint | number) {
    let n = BigInt.asUintN(64, BigInt(v));
    do { let b = Number(n & 0x7fn); n >>= 7n; if (n) b |= 0x80; this.chunks.push(b); } while (n);
  }
  tag(field: number, wire: number) { this.varint(field * 8 + wire); }
  bytes(b: Uint8Array) { this.varint(b.length); for (const x of b) this.chunks.push(x); }
  raw(b: Uint8Array) { for (const x of b) this.chunks.push(x); }
  out() { return new Uint8Array(this.chunks); }
}
const UTF8 = new TextEncoder();
const int = (v: unknown): bigint => {
  if (typeof v === "bigint") return v;
  if (typeof v === "boolean") return v ? 1n : 0n;
  const s = String(v ?? "0").trim();
  try { return BigInt(/^-?\d+$/.test(s) ? s : Math.trunc(Number(s) || 0)); } catch { return 0n; }
};

/** A message as protobuf bytes, from its JSON (fields in their numbers' order, as protobuf writers put them). */
export function encodeMessage(type: string, value: Json): Uint8Array {
  const def = SCHEMA[type];
  if (!def) throw new Error(`no schema for ${type}`);
  const w = new Writer();
  const entries = Object.entries(def).filter(([name]) => value[name] !== undefined && value[name] !== null).sort((a, b) => a[1][0] - b[1][0]);
  for (const [name, [num, ftype, repeated]] of entries) {
    const raw = value[name];
    const list = repeated ? (Array.isArray(raw) ? raw : [raw]) : [Array.isArray(raw) ? raw[raw.length - 1] : raw];
    for (const v of list) {
      if (v === undefined || v === null) continue;
      switch (ftype) {
        case "u32": case "u64": w.tag(num, 0); w.varint(int(v)); break;
        case "enum": w.tag(num, 0); w.varint(typeof v === "string" && v in ENUMS ? ENUMS[v] : int(v)); break;
        case "s32": case "s64": { const n = int(v); w.tag(num, 0); w.varint(n >= 0n ? n * 2n : -n * 2n - 1n); break; }
        case "bool": w.tag(num, 0); w.varint(v === true || v === "true" || v === 1 || v === "1" ? 1 : 0); break;
        case "string": w.tag(num, 2); w.bytes(UTF8.encode(String(v))); break;
        case "float": { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, Number(v), true); w.tag(num, 5); w.raw(b); break; }
        case "double": { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, Number(v), true); w.tag(num, 1); w.raw(b); break; }
        default:
          // (a message: an object; anything else in its place, such as protobufjs's name of the oneof member set, is not one)
          if (isObject(v)) { w.tag(num, 2); w.bytes(encodeMessage(ftype, v)); }
      }
    }
  }
  return w.out();
}

// ---------------- decoding ----------------

const UTF8D = new TextDecoder();

/** A message's JSON from its bytes (repeated fields as arrays; numbers as numbers, a 64-bit one past 2^53 as text). */
export function decodeMessage(type: string, b: Uint8Array): Json {
  const def = SCHEMA[type];
  if (!def) throw new Error(`no schema for ${type}`);
  const byNumber = new Map(Object.entries(def).map(([name, f]) => [f[0], [name, f] as const]));
  const out: Json = {};
  let o = 0;
  const varint = (): bigint => {
    let r = 0n, s = 0n, c: number;
    do { c = b[o++]; r |= BigInt(c & 127) << s; s += 7n; } while (c >= 128 && o < b.length);
    return r;
  };
  const num = (n: bigint) => (n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n.toString());
  while (o < b.length) {
    const key = Number(varint()), field = Math.floor(key / 8), wire = key & 7;
    let value: unknown;
    let len = 0;
    if (wire === 0) value = varint();
    else if (wire === 2) { len = Number(varint()); value = b.subarray(o, o + len); o += len; }
    else if (wire === 5) { value = b.subarray(o, o + 4); o += 4; }
    else if (wire === 1) { value = b.subarray(o, o + 8); o += 8; }
    else throw new Error(`proto_defs: wire type ${wire}`);
    const known = byNumber.get(field);
    if (!known) continue;
    const [name, [, ftype, repeated]] = known;
    let v: unknown;
    switch (ftype) {
      case "u32": case "u64": case "enum": v = num(value as bigint); break;
      case "s32": case "s64": { const n = value as bigint; v = num(n & 1n ? -(n >> 1n) - 1n : n >> 1n); break; }
      case "bool": v = (value as bigint) !== 0n; break;
      case "string": v = UTF8D.decode(value as Uint8Array); break;
      case "float": { const x = value as Uint8Array; v = new DataView(x.buffer, x.byteOffset, 4).getFloat32(0, true); break; }
      case "double": { const x = value as Uint8Array; v = new DataView(x.buffer, x.byteOffset, 8).getFloat64(0, true); break; }
      default: v = decodeMessage(ftype, value as Uint8Array);
    }
    if (repeated) ((out[name] ??= []) as unknown[]).push(v);
    else out[name] = v;
  }
  return out;
}

// ---------------- proto_defs.vpd ----------------

/** The blocks of a `proto_defs.vpd`: [type u32][count u32] then count × [size u32][message]. */
export function readBlocks(buffer: Uint8Array): Map<number, Uint8Array[]> {
  const dv = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const blocks = new Map<number, Uint8Array[]>();
  for (let o = 0; o + 8 <= buffer.length;) {
    const type = dv.getUint32(o, true), n = dv.getUint32(o + 4, true);
    o += 8;
    const list = blocks.get(type) ?? [];
    for (let i = 0; i < n && o + 4 <= buffer.length; i++) { const s = dv.getUint32(o, true); list.push(buffer.subarray(o + 4, o + 4 + s)); o += 4 + s; }
    blocks.set(type, list);
  }
  return blocks;
}

/** A message's own defindex (its header's): every definition has its header first. */
export function headerDefindex(message: Uint8Array): number | null {
  const d = decodeMessage("CMsgHeaderOnly", message).header;
  return isObject(d) && typeof d.defindex === "number" ? d.defindex : null;
}

// ---------------- the JSON files modders publish ----------------

/** Placeholder defindexes (`###`, `&&&`) in place of numbers get ids up here, the same token the same id in every file of one import. */
const SYNTHETIC = 900_000_000;
const DEFINDEX = /"defindex"\s*:\s*([^,}\]\s]+)/g;

/**
 * The definitions of an import's JSON files: each file one message (pasted from a dump: leading indentation and a trailing comma are
 * fine, placeholders for defindexes too), told apart by its shape (an operation has operation_node; a paint kit, a weapon slot naming an
 * item_definition_template; an item definition, item_definition_index and definition). Files that are none of these are left out.
 */
export function readJsonDefinitions(files: { name: string; text: string }[]): { kind: DefKind; value: Json; name: string }[] {
  const ids = new Map<string, number>();
  let next = SYNTHETIC;
  const out: { kind: DefKind; value: Json; name: string }[] = [];
  for (const f of files) {
    let text = f.text.replace(/^﻿/, "").trim().replace(/,\s*$/, "");
    text = text.replace(DEFINDEX, (whole, token: string) => {
      if (/^\d+$/.test(token)) return whole;
      if (!ids.has(token)) ids.set(token, ++next);
      return `"defindex": ${ids.get(token)}`;
    });
    let value: unknown;
    try { value = JSON.parse(text); } catch { continue; }
    if (!isObject(value)) continue;
    const kind = shapeOf(value);
    if (kind) out.push({ kind, value, name: f.name });
  }
  return out;
}

export function shapeOf(value: Json): DefKind | null {
  const node = value.operation_node;
  if (Array.isArray(node) ? node.length > 0 : isObject(node)) return "operation";
  if (!isObject(value.header) || value.header.defindex === undefined) return null;
  const slot = (v: unknown) => isObject(v) && "item_definition_template" in v;
  if (Object.values(value).some((v) => (Array.isArray(v) ? v.some(slot) : slot(v)))) return "definition";
  if (value.item_definition_index !== undefined && value.definition !== undefined) return "itemDefinition";
  return null;
}

/** Every defindex a definition names (its own and those it refers to), by walking it. */
export function defindexesIn(value: unknown, into = new Set<number>()): Set<number> {
  if (Array.isArray(value)) for (const v of value) defindexesIn(v, into);
  else if (isObject(value)) for (const [k, v] of Object.entries(value)) {
    if (k === "defindex" && typeof v === "number") into.add(v);
    else defindexesIn(v, into);
  }
  return into;
}

/**
 * A copy of a definition (of `kind`) with the defindexes `map` has (by `<kind>:<defindex>`: an operation and a paint kit may share a number)
 * replaced by their new ones: its own (its header's, and its prefabs'), and the operations and item definitions it names.
 */
export function remapRefs<T>(value: T, kind: DefKind, map: Map<string, number> | ((key: string) => number | undefined)): T {
  const lookup = typeof map === "function" ? map : (key: string) => map.get(key);
  const kindOf = (key: string, inHeader: boolean): DefKind | null =>
    key === "operation_template" ? "operation" : key === "item_definition_template" ? "itemDefinition" : key === "header" || (inHeader && key === "prefabs") ? kind : null;
  const walk = (v: unknown, as: DefKind | null, inHeader: boolean): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, as, inHeader));
    if (!isObject(v)) return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => {
      if (k === "defindex" && typeof x === "number" && as) return [k, lookup(`${as}:${x}`) ?? x];
      const next = kindOf(k, inHeader);
      return [k, walk(x, next, inHeader || k === "header")];
    }));
  };
  return walk(value, null, false) as T;
}

/** The definitions a definition (of `kind`) names, by `<kind>:<defindex>` (its own too, and its prefabs). */
export function refsIn(value: unknown, kind: DefKind): Set<string> {
  const out = new Set<string>();
  remapRefs(value, kind, (key) => { out.add(key); return undefined; });
  return out;
}

/** A copy of a definition with each defindex `map` has replaced by its new one. */
export function remapDefindexes<T>(value: T, map: Map<number, number>): T {
  if (Array.isArray(value)) return value.map((v) => remapDefindexes(v, map)) as T;
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "defindex" && typeof v === "number" ? map.get(v) ?? v : remapDefindexes(v, map)])) as T;
  return value;
}
