// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import { floodAreas, portalOutline, type ScreenRect } from "../src/viewer/areas.ts";

// areas 1-2 by portal 5, 2-3 by portal 6, 3-4 by portal 7 (no outlines)
const areas: [number, number, number, number][][] = [[], [[5, 2, 0, 0]], [[5, 1, 0, 0], [6, 3, 0, 0]], [[6, 2, 0, 0], [7, 4, 0, 0]], [[7, 3, 0, 0]]];

test("the areas are reached through open portals only", () => {
  const reached = new Uint8Array(5);
  floodAreas(1, areas, (k) => k !== 6, reached);
  assert.deepEqual([...reached], [0, 1, 1, 0, 0]);
  floodAreas(4, areas, () => true, reached);
  assert.deepEqual([...reached], [0, 1, 1, 1, 1]);
  floodAreas(3, areas, (k) => k === 7, reached);
  assert.deepEqual([...reached], [0, 0, 0, 1, 1]);
});

test("from outside the map every area is", () => {
  const reached = new Uint8Array(5);
  floodAreas(0, areas, () => false, reached);
  assert.deepEqual([...reached], [1, 1, 1, 1, 1]);
});

test("an area is seen only through what of its portals shows on the screen", () => {
  // portal 5 shows on the left half, portal 6 on the right half: through 5, 6 does not show
  const shown: Record<number, ScreenRect> = { 5: [-1, -1, 0, 1], 6: [0.2, -1, 1, 1], 7: [-1, -1, 1, 1] };
  const byFirst = [5, 6, 7];
  const tagged: [number, number, number, number][][] = [[], [[5, 2, 0, 1]], [[5, 1, 0, 1], [6, 3, 1, 1]], [[6, 2, 1, 1], [7, 4, 2, 1]], [[7, 3, 2, 1]]];
  const outline = (first: number, _count: number, within: ScreenRect): ScreenRect | null => {
    const s = shown[byFirst[first]];
    const r: ScreenRect = [Math.max(s[0], within[0]), Math.max(s[1], within[1]), Math.min(s[2], within[2]), Math.min(s[3], within[3])];
    return r[0] < r[2] && r[1] < r[3] ? r : null;
  };
  const reached = new Uint8Array(5);
  floodAreas(1, tagged, () => true, reached, outline);
  assert.deepEqual([...reached], [0, 1, 1, 0, 0]);
  // from area 2, 6 shows on its own
  floodAreas(2, tagged, () => true, reached, outline);
  assert.deepEqual([...reached], [0, 1, 1, 1, 1]);
});

test("a portal's outline on the screen", () => {
  // the identity: clip space is the map's units, w 1 is at the eye... use w = z (a simple perspective: x/z, y/z)
  const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
  const quad = new Float32Array([-1, -1, 10, 1, -1, 10, 1, 1, 10, -1, 1, 10]);
  assert.deepEqual(portalOutline(quad, 0, 4, m, [-1, -1, 1, 1]), [-0.1, -0.1, 0.1, 0.1]);
  // off to the side: not on the screen
  const side = new Float32Array([50, 0, 10, 60, 0, 10, 60, 5, 10]);
  assert.equal(portalOutline(side, 0, 3, m, [-1, -1, 1, 1]), null);
  // behind the eye: all of the rectangle it is looked for in
  const behind = new Float32Array([0, 0, -5, 1, 0, -5, 1, 1, -5]);
  assert.deepEqual(portalOutline(behind, 0, 3, m, [-0.5, -0.5, 0.5, 0.5]), [-0.5, -0.5, 0.5, 0.5]);
});
