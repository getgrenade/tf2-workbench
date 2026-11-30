import assert from "node:assert/strict";
import { test } from "node:test";
import { fadeCells } from "../src/viewer/viewer.ts";

test("a chart's pictures fade out toward their edges", () => {
  const w = 20, h = 20, px = new Uint8ClampedArray(w * h * 4).fill(255);
  fadeCells(px, w, [{ x: 0, y: 0, w: 20, h: 20 }], 0.25, null);
  const a = (x: number, y: number) => px[(y * w + x) * 4 + 3];
  assert.ok(a(0, 10) < 30); // the edge: nearly gone
  assert.equal(a(10, 10), 255); // the middle: whole
  assert.ok(a(3, 10) > a(1, 10));
});
