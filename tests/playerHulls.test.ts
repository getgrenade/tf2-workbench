// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import { avoidTeammates, sweepHull } from "../src/viewer/playerHulls.ts";

const HULL_MIN: [number, number, number] = [-24, -24, 0], HULL_MAX: [number, number, number] = [24, 24, 82];

test("an enemy's hull stops a hull walking into it, 48 units apart", () => {
  const hit = sweepHull([0, 0, 0], [100, 0, 0], HULL_MIN, HULL_MAX, { pos: [100, 0, 0], height: 82, enemy: true })!;
  assert.ok(hit);
  assert.ok(Math.abs(hit.fraction * 100 - 52) < 0.1);
  assert.deepEqual(hit.normal, [-1, 0, 0]);
  assert.equal(sweepHull([0, 0, 0], [100, 0, 0], HULL_MIN, HULL_MAX, { pos: [100, 60, 0], height: 82, enemy: true }), null);
  // (over his head: no)
  assert.equal(sweepHull([0, 0, 90], [100, 0, 90], HULL_MIN, HULL_MAX, { pos: [100, 0, 0], height: 82, enemy: true }), null);
});

test("a teammate stood in pushes sideways, the harder the nearer; one apart does not", () => {
  const me = { pos: [0, 0, 0] as [number, number, number], height: 82, enemy: false };
  const near = avoidTeammates(me, [{ pos: [10, 5, 0], height: 82, enemy: false }], [0, 0, 0], [1, 0, 0], [0, -1, 0])!;
  const far = avoidTeammates(me, [{ pos: [40, 5, 0], height: 82, enemy: false }], [0, 0, 0], [1, 0, 0], [0, -1, 0])!;
  assert.ok(Math.abs(near.side) > Math.abs(far.side));
  assert.equal(avoidTeammates(me, [{ pos: [60, 0, 0], height: 82, enemy: false }], [0, 0, 0], [1, 0, 0], [0, -1, 0]), null);
  assert.equal(avoidTeammates(me, [{ pos: [10, 0, 0], height: 82, enemy: true }], [0, 0, 0], [1, 0, 0], [0, -1, 0]), null);
});
