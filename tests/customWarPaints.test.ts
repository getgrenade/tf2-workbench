import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { slotLabels, withStickerShine, buildCustomPaints, carrySwaps, changedDefinitions, compiledTextures, customId, paintOwnTextures, packageTextures, paintTextures, readImport, texturePath, type CustomPaint } from "../src/viewer/customWarPaints";
import { decodeMessage, encodeMessage, headerDefindex, readBlocks, MESSAGE_OF } from "../src/viewer/paintKitProto";
import { parseLocalization, parsePaintKits, resolvePaintKit } from "../src/viewer/warPaints";

const tf = process.env.TF2_TF_DIR;
const vpdPath = tf ? join(tf, "scripts/protodefs/proto_defs.vpd") : "";
const have = () => !!vpdPath && existsSync(vpdPath);
const load = () => {
  const vpd = new Uint8Array(readFileSync(vpdPath));
  const loc = parseLocalization(new Uint8Array(readFileSync(join(tf!, "resource/tf_proto_obj_defs_english.txt"))));
  return { vpd, loc, blocks: readBlocks(vpd), defs: parsePaintKits(vpd, loc, () => undefined) };
};
/** A game paint kit with a rocket launcher of its own (a named weapon slot) and its operation, as JSON. */
function stockPaint(blocks: Map<number, Uint8Array[]>, defs: ReturnType<typeof parsePaintKits>) {
  const kit = [...defs.kits.values()].find((k) => k.weapons.rocketlauncher && k.op !== null && defs.ops.has(k.op))!;
  const def = blocks.get(9)!.find((m) => headerDefindex(m) === kit.id)!;
  const op = blocks.get(7)!.find((m) => headerDefindex(m) === kit.op)!;
  return { kit, def: decodeMessage(MESSAGE_OF.definition, def), op: decodeMessage(MESSAGE_OF.operation, op) };
}

test("texture paths and a package's textures: by their path under materials/, else by file name", () => {
  assert.equal(texturePath("materials\\Patterns/Workshop/Foo.VTF"), "patterns/workshop/foo");
  assert.deepEqual(packageTextures(["pkg/materials/patterns/a.png", "pkg/materials/patterns/a.vtf", "pkg/b.tga", "pkg/x.json", "pkg/sub/materials/c/d.vtf"]),
    { "patterns/a": "pkg/materials/patterns/a.vtf", "*b": "pkg/b.tga", "c/d": "pkg/sub/materials/c/d.vtf" });
});

test("custom ids are the same every time and out of the game's range", () => {
  const a = customId("wp-1", 400, new Set()), b = customId("wp-1", 400, new Set());
  assert.equal(a, b);
  assert.ok(a >= 3e9 && a < 4e9);
  const taken = new Set([a]);
  assert.notEqual(customId("wp-1", 400, taken), a);
});

test("the game's own proto_defs.vpd differs from itself in nothing (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { blocks } = load();
  assert.deepEqual(changedDefinitions(blocks, blocks), []);
});

test("an exported paint (its operation and paint kit as JSON) comes in beside the game's under ids of its own (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { vpd, loc, blocks, defs } = load();
  const s = stockPaint(blocks, defs);
  // (as the viewer exports one: a new defindex for both, its operation the stock one's with a texture swapped)
  const op = structuredClone(s.op);
  (op.header as { defindex: number }).defindex = 123456;
  const def = structuredClone(s.def);
  (def.header as { defindex: number; name: string }).defindex = 123457;
  (def.header as { name?: string }).name = "My Paint";
  def.loc_desctoken = "My_Paint_Token";
  (def.operation_template as { defindex: number }).defindex = 123456;
  const files = [{ name: "my__operation.json", text: JSON.stringify(op, null, "\t") }, { name: "my__definition.json", text: JSON.stringify(def) }];
  const read = readImport(files, blocks, new Map([["My_Paint_Token", "My Lovely Paint"]]));
  assert.deepEqual(read.defs.map((d) => d.kind).sort(), ["definition", "operation"]);
  assert.equal(read.names["123457"], "My Lovely Paint");
  const paint: CustomPaint = { folder: "wp-test", file: { version: 1, name: "pack", kind: "import", created: 0, textures: { "patterns/mine": "pkg/materials/patterns/mine.vtf" }, names: read.names }, defs: read.defs };
  const build = buildCustomPaints([paint]);
  const all = parsePaintKits(vpd, loc, () => undefined, { blocks: build.blocks, names: build.names });
  build.finish(all);
  const mine = [...all.custom!.keys()];
  assert.equal(mine.length, 1);
  const k = all.kits.get(mine[0])!;
  assert.equal(k.name, "My Lovely Paint");
  assert.ok(k.op! >= 3e9 && all.ops.has(k.op!));
  assert.deepEqual(Object.keys(k.weapons).sort(), Object.keys(s.kit.weapons).sort());
  // (it paints as the paint it was made from: the same textures)
  assert.deepEqual(paintTextures(all, k.id, "rocketlauncher"), paintTextures(all, s.kit.id, "rocketlauncher"));
  assert.ok(resolvePaintKit(all, k.id, "rocketlauncher", 3));
  assert.equal(all.textures!.get(k.id)!.get("patterns/mine"), "wp-test/pkg/materials/patterns/mine.vtf");
  // (the game's paint is as it was)
  assert.deepEqual(all.kits.get(s.kit.id), defs.kits.get(s.kit.id));
});

test("a whole proto_defs.vpd with one paint's operation changed in place: that operation and the paints using it come in as new ones (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { vpd, loc, blocks, defs } = load();
  const s = stockPaint(blocks, defs);
  const op = structuredClone(s.op);
  (op.header as { variables?: { name: string; value: string }[] }).variables = [{ name: "workbench_test", value: "1" }];
  const theirs = new Map(blocks);
  theirs.set(7, blocks.get(7)!.map((m) => (headerDefindex(m) === s.kit.op ? encodeMessage(MESSAGE_OF.operation, op) : m)));
  const changed = changedDefinitions(blocks, theirs);
  assert.ok(changed.some((d) => d.kind === "operation"));
  const users = [...defs.kits.values()].filter((k) => k.op === s.kit.op).length;
  assert.ok(changed.filter((d) => d.kind === "definition").length >= users);
  const read = readImport([], blocks, loc);
  assert.equal(read.defs.length, 0);
  const build = buildCustomPaints([{ folder: "wp-vpd", file: { version: 1, name: "mod", kind: "import", created: 0, textures: {} }, defs: changed }], loc);
  const all = parsePaintKits(vpd, loc, () => undefined, { blocks: build.blocks, names: build.names });
  build.finish(all);
  const copy = [...all.custom!.keys()].map((id) => all.kits.get(id)!).find((k) => k.name === s.kit.name)!;
  assert.ok(copy && copy.id !== s.kit.id);
  assert.ok(all.ops.get(copy.op!)!.vars.some(([n]) => n === "workbench_test"));
  assert.ok(!all.ops.get(s.kit.op!)!.vars.some(([n]) => n === "workbench_test"));
});

test("a copy of a paint under its own name, with a texture swapped (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { vpd, loc, blocks, defs } = load();
  const s = stockPaint(blocks, defs);
  const first = paintTextures(defs, s.kit.id, "rocketlauncher").find((x) => x.role === "pattern")!;
  const build = buildCustomPaints([{ folder: "wp-copy", file: { version: 1, name: "Night Owl but Blue", kind: "clone", created: 0, base: s.kit.id, textures: { [first.path]: "tex/1.png" } }, defs: [] }]);
  const all = parsePaintKits(vpd, loc, () => undefined, { blocks: build.blocks, names: build.names });
  build.finish(all);
  const [id] = [...all.custom!.keys()];
  assert.equal(all.kits.get(id)!.name, "Night Owl but Blue");
  assert.deepEqual(all.kits.get(id)!.weapons, s.kit.weapons);
  assert.equal(all.textures!.get(id)!.get(first.path), "wp-copy/tex/1.png");
  assert.equal(all.custom!.get(id)!.kind, "clone");
});

test("a compiled war paint's zip gives back its own textures: each swapped path, from where the zip has it", () => {
  const info = { app: "tf2-workbench" as const, kind: "warpaint" as const, version: 1 as const, name: "Mine", base: 400, baseName: "Night Owl", mode: "new" as const,
    textures: { "patterns/workshop/owl": "patterns/workbench/mine/owl", "patterns/gone": "patterns/workbench/mine/gone" } };
  assert.deepEqual(compiledTextures(info, "pkg/mine/workbench_warpaint.json", ["pkg/mine/materials/patterns/workbench/mine/owl.vtf", "pkg/mine/readme.txt"]),
    { "patterns/workshop/owl": "pkg/mine/materials/patterns/workbench/mine/owl.vtf" });
});

test("an imported paint edited: its name, and your textures over its own (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { vpd, loc, blocks, defs } = load();
  const s = stockPaint(blocks, defs);
  const op = structuredClone(s.op); (op.header as { defindex: number }).defindex = 777001;
  const def = structuredClone(s.def); (def.header as { defindex: number }).defindex = 777002; (def.operation_template as { defindex: number }).defindex = 777001;
  const read = readImport([{ name: "a.json", text: JSON.stringify(op) }, { name: "b.json", text: JSON.stringify(def) }], blocks, loc);
  const build = buildCustomPaints([{ folder: "wp-ed", file: { version: 1, name: "Renamed", rename: "Renamed", kind: "import", created: 0, names: read.names,
    textures: { "patterns/a": "pkg/materials/patterns/a.vtf", "patterns/b": "pkg/materials/patterns/b.vtf" }, swaps: { "patterns/b": "tex/1.png" } }, defs: read.defs }], loc);
  const all = parsePaintKits(vpd, loc, () => undefined, { blocks: build.blocks, names: build.names });
  build.finish(all);
  const [id] = [...all.custom!.keys()];
  assert.equal(all.kits.get(id)!.name, "Renamed");
  assert.deepEqual(Object.fromEntries(all.textures!.get(id)!), { "patterns/a": "wp-ed/pkg/materials/patterns/a.vtf", "patterns/b": "wp-ed/tex/1.png" });
});

test("a paint's own textures leave out the weapon's and the wear's every paint has (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { defs } = load();
  const owl = [...defs.kits.values()].find((k) => /Night Owl/.test(k.name) && k.weapons.rocketlauncher)!;
  const own = paintOwnTextures(defs, owl.id, "rocketlauncher").map((x) => x.path);
  assert.ok(own.includes("patterns/camo/geometric"));
  assert.ok(own.includes("patterns/solid_charcoal"));
  for (const p of own) assert.ok(!p.startsWith("models/") && !/paint_(scratches|dirt|blood)|blank_white/.test(p), p);
});

test("swaps carry over to another paint: the same texture stays, others go to the same kind at the same place", () => {
  const from = [{ path: "patterns/solid_a", role: "pattern" as const }, { path: "patterns/camo/x", role: "pattern" as const }, { path: "patterns/camo/y", role: "pattern" as const }, { path: "patterns/stickers/s", role: "sticker" as const }];
  const to = [{ path: "patterns/solid_b", role: "pattern" as const }, { path: "patterns/flowers/z", role: "pattern" as const }, { path: "patterns/stickers/s", role: "sticker" as const }];
  const moved = carrySwaps(from, to, ["patterns/camo/x", "patterns/camo/y", "patterns/solid_a", "patterns/stickers/s"]);
  assert.deepEqual(Object.fromEntries(moved), { "patterns/stickers/s": "patterns/stickers/s", "patterns/camo/x": "patterns/flowers/z", "patterns/solid_a": "patterns/solid_b" });
});

test("a swapped sticker shines by its own alpha: its spec map is the sticker's file's alpha, and comes off with it", () => {
  const textures = [{ path: "patterns/stickers/a", role: "sticker" as const, spec: "patterns/stickers/a_spec" }, { path: "patterns/camo/x", role: "pattern" as const }];
  assert.deepEqual(withStickerShine({ "patterns/stickers/a": "tex/1.tga", "patterns/camo/x": "tex/2.png" }, textures),
    { "patterns/stickers/a": "tex/1.tga", "patterns/camo/x": "tex/2.png", "patterns/stickers/a_spec": "tex/1.tga#alpha" });
  assert.deepEqual(withStickerShine({ "patterns/camo/x": "tex/2.png", "patterns/stickers/a_spec": "tex/1.tga#alpha" }, textures), { "patterns/camo/x": "tex/2.png" });
});

test("war paints are told from decorated weapons: the ones with a paintkit_tool (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const { vpd, loc } = load();
  // (a collection's paint kit names its weapon as an item: 15000 is the Night Owl Sniper Rifle)
  const defs = parsePaintKits(vpd, loc, (id) => (id === 15000 ? "sniperrifle" : undefined));
  assert.equal([...defs.kits.values()].find((k) => k.name === "Night Owl")?.tool, false);
  assert.ok([...defs.kits.values()].some((k) => /Mk\.II$/.test(k.name) && k.tool));
});

test("a War Paint's textures for the Workshop are named by what they are to the template", () => {
  const labels = slotLabels([
    { path: "patterns/solid_a", role: "pattern" }, { path: "patterns/camo/x", role: "pattern" }, { path: "patterns/camo/y", role: "pattern" },
    { path: "patterns/stickers/s", role: "sticker" }, { path: "patterns/solid_b", role: "pattern" }, { path: "patterns/camo/z", role: "pattern" }, { path: "patterns/camo/w", role: "pattern" },
  ]);
  assert.deepEqual(Object.fromEntries(labels), { "patterns/solid_a": "Color", "patterns/camo/x": "Primary", "patterns/camo/y": "Secondary", "patterns/stickers/s": "Sticker", "patterns/solid_b": "Color2", "patterns/camo/z": "Tertiary", "patterns/camo/w": "Pattern4" });
});
