import assert from "node:assert/strict";
import { test } from "node:test";
import { sequenceListOrder } from "../src/viewer/animUi.ts";

test("sequences marked last stay after the original list order", () => {
  const sequences = [{ name: "first" }, { name: "last", sortLast: true }, { name: "second" }];
  assert.deepEqual(sequenceListOrder(sequences).map((s) => s.name), ["first", "second", "last"]);
});
