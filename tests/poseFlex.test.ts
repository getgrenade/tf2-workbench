import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPoseFaceFlex, clearPoseFaceFlex } from "../src/viewer/poseFlex.ts";

test("existing face edits take precedence over a pose default", () => {
  const current = new Map([["happybig", 0.4], ["smile", 0.7]]);
  const applied = applyPoseFaceFlex(current, "happyBig", 1);
  assert.deepEqual([...applied.values], [...current]);
  assert.equal(applied.override, undefined);
});

test("an unchanged pose default resets when the pose is left", () => {
  const applied = applyPoseFaceFlex(new Map(), "happyBig", 1);
  assert.deepEqual([...applied.values], [["happybig", 1]]);
  assert.ok(applied.override);
  assert.deepEqual([...clearPoseFaceFlex(applied.values, applied.override)], []);
});

test("face edits made while on the pose survive when leaving it", () => {
  const applied = applyPoseFaceFlex(new Map(), "happyBig", 1);
  assert.ok(applied.override);
  applied.override.edited = true;
  const edited = new Map(applied.values);
  edited.set("happybig", 0.5);
  edited.set("eyes_updown", 0.2);
  assert.deepEqual([...clearPoseFaceFlex(edited, applied.override)], [["happybig", 0.5], ["eyes_updown", 0.2]]);
});

test("other face edits survive while the unchanged pose default is removed", () => {
  const applied = applyPoseFaceFlex(new Map(), "happyBig", 1);
  assert.ok(applied.override);
  const edited = new Map(applied.values);
  edited.set("eyes_updown", 0.2);
  assert.deepEqual([...clearPoseFaceFlex(edited, applied.override)], [["eyes_updown", 0.2]]);
});
