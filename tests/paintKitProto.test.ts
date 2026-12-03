import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeMessage, encodeMessage, headerDefindex, readBlocks, readJsonDefinitions, remapDefindexes, defindexesIn, MESSAGE_OF, DEF_TYPES } from "../src/viewer/paintKitProto";

const tf = process.env.TF2_TF_DIR;
const vpd = tf ? join(tf, "scripts/protodefs/proto_defs.vpd") : "";

test("every paint kit message of the game's proto_defs.vpd comes back the same through JSON (TF2_TF_DIR)", (t) => {
  if (!vpd || !existsSync(vpd)) return t.skip("no TF2_TF_DIR");
  const blocks = readBlocks(new Uint8Array(readFileSync(vpd)));
  let n = 0;
  for (const [kind, type] of Object.entries(DEF_TYPES) as [keyof typeof DEF_TYPES, number][]) {
    for (const m of blocks.get(type) ?? []) {
      const json = decodeMessage(MESSAGE_OF[kind], m);
      const again = encodeMessage(MESSAGE_OF[kind], JSON.parse(JSON.stringify(json)));
      assert.deepEqual(Buffer.from(again), Buffer.from(m), `${kind} ${headerDefindex(m)}`);
      n++;
    }
  }
  assert.ok(n > 1000, `${n} messages`);
});

test("a modder's JSON files: placeholders shared between them, a trailing comma, enum names, a one-entry repeated field as a bare value", () => {
  const op = `\t{
    "header": { "defindex": ###, "name": "my op" },
    "operation_node": { "stage": { "texture_lookup": { "texture": { "variable": "pattern", "string": "patterns/x" } }, "stage": "texture_lookup" } }
  },`;
  const def = `{ "header": { "defindex": &&&, "name": "my paint" }, "loc_desctoken": "My_Paint",
    "operation_template": { "defindex": ###, "type": "DEF_TYPE_PAINTKIT_OPERATION" },
    "rocketlauncher": { "item_definition_template": { "defindex": 1234, "type": 8 } } }`;
  const read = readJsonDefinitions([{ name: "a__operation.json", text: op }, { name: "a__definition.json", text: def }, { name: "readme.json", text: "{\"x\":1}" }]);
  assert.deepEqual(read.map((r) => r.kind), ["operation", "definition"]);
  const opId = (read[0].value.header as { defindex: number }).defindex;
  assert.equal((read[1].value.operation_template as { defindex: number }).defindex, opId);
  assert.ok(opId >= 900_000_000);
  // (encoded and read back: the oneof's own name dropped, the enum by number)
  const bytes = encodeMessage("CMsgPaintKit_Definition", read[1].value);
  const back = decodeMessage("CMsgPaintKit_Definition", bytes);
  assert.deepEqual(back.operation_template, { defindex: opId, type: 7 });
  assert.equal(headerDefindex(bytes), (read[1].value.header as { defindex: number }).defindex);
  const opBack = decodeMessage("CMsgPaintKit_Operation", encodeMessage("CMsgPaintKit_Operation", read[0].value));
  assert.deepEqual(opBack.operation_node, [{ stage: { texture_lookup: { texture: { variable: "pattern", string: "patterns/x" } } } }]);
  // (remapped: its own ids, the stock item definition it names kept)
  const moved = remapDefindexes(read[1].value, new Map([[opId, 5]]));
  assert.deepEqual([...defindexesIn(moved)].sort((a, b) => a - b), [5, 1234, (read[1].value.header as { defindex: number }).defindex].sort((a, b) => a - b));
});
