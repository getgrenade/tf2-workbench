import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { addPaintCopy, addPaintName, nameToken, packReadme, slugOf, writeBlocks } from "../src/viewer/warPaintPack";
import { readBlocks } from "../src/viewer/paintKitProto";
import { paintTextures } from "../src/viewer/customWarPaints";
import { parseLocalization, parsePaintKits } from "../src/viewer/warPaints";

const tf = process.env.TF2_TF_DIR;
const have = () => !!tf && existsSync(join(tf, "scripts/protodefs/proto_defs.vpd"));

test("names for folders, and a README per way of compiling", () => {
  assert.equal(slugOf("Night Owl (Blue!)"), "night_owl_blue");
  assert.equal(slugOf("!!!"), "war_paint");
  assert.match(packReadme({ name: "X", base: "Night Owl", mode: "new", slug: "x", textures: ["patterns/a"], kit: 9 }), /custom_items_games/);
  assert.doesNotMatch(packReadme({ name: "X", base: "Night Owl", mode: "replace", slug: "x", textures: ["patterns/a"] }), /custom_items_games/);
});

test("the game's proto_defs.vpd is written back byte for byte, and a copy of a paint added to it paints with its new textures (TF2_TF_DIR)", (t) => {
  if (!have()) return t.skip("no TF2_TF_DIR");
  const vpd = new Uint8Array(readFileSync(join(tf!, "scripts/protodefs/proto_defs.vpd")));
  const blocks = readBlocks(vpd);
  assert.deepEqual(Buffer.from(writeBlocks(blocks)), Buffer.from(vpd));
  const loc = parseLocalization(new Uint8Array(readFileSync(join(tf!, "resource/tf_proto_obj_defs_english.txt"))));
  const defs = parsePaintKits(vpd, loc, () => undefined);
  const base = [...defs.kits.values()].find((k) => k.weapons.rocketlauncher && k.op !== null)!;
  const pattern = paintTextures(defs, base.id, "rocketlauncher").find((x) => x.role === "pattern")!;
  const { blocks: withCopy, kit } = addPaintCopy(blocks, base.id, new Map([[pattern.path, "patterns/workbench/mine/a"]]));
  const named = addPaintName(new Uint8Array(readFileSync(join(tf!, "resource/tf_proto_obj_defs_english.txt"))), kit, "My Copy");
  const loc2 = parseLocalization(named);
  assert.equal(loc2.get(nameToken(kit)), "My Copy");
  assert.equal(loc2.size, loc.size + 1);
  const after = parsePaintKits(writeBlocks(withCopy), loc2, () => undefined);
  const copy = after.kits.get(kit)!;
  assert.ok(copy, "the copy is a paint");
  assert.deepEqual(Object.keys(copy.weapons).sort(), Object.keys(base.weapons).sort());
  const paths = paintTextures(after, kit, "rocketlauncher").map((x) => x.path);
  assert.ok(paths.includes("patterns/workbench/mine/a"));
  assert.ok(!paths.includes(pattern.path));
  // (the paint it was made from is as it was)
  assert.deepEqual(paintTextures(after, base.id, "rocketlauncher"), paintTextures(defs, base.id, "rocketlauncher"));
});
