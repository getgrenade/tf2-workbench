import test from "node:test";
import assert from "node:assert/strict";
import { proportional } from "../src/viewer/scaleLink.ts";

test("a linked scale takes every axis by the one that changed", () => {
  assert.deepEqual(proportional([1, 2, 1], [1, 4, 1]), [2, 4, 2]);
  assert.deepEqual(proportional([2, 2, 2], [2, 2, 2]), [2, 2, 2]);
  assert.deepEqual(proportional([1, 1, 1], [0.5, 1.1, 1]), [0.5, 0.5, 0.5]);
});
