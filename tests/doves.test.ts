import assert from "node:assert/strict";
import { test } from "node:test";
import { doveAt, doveFlight } from "../src/viewer/actor.ts";

test("the heroic taunt's doves fly off as the game's do, the same way each time", () => {
  const flights = Array.from({ length: 10 }, (_, i) => doveFlight(i));
  assert.deepEqual(doveFlight(3), flights[3]);
  for (const f of flights) {
    assert.ok(f.z >= 10.5 && f.z <= 40.5 && f.speed >= 200 && f.speed <= 500 && f.glide >= 0.25 && f.glide <= 1);
    const start = doveAt(f, 0), later = doveAt(f, 2);
    assert.equal(start.scale, 0.1);
    assert.equal(later.scale, 1);
    // gone a speed's worth of its way, and climbing
    const far = Math.hypot(later.x, later.y, later.z - f.z);
    assert.ok(far > f.speed * 1.5 && far <= f.speed * 2 + 1, `${far}`);
    assert.ok(later.z > start.z && later.pitch < 0);
  }
  // not all the same way
  assert.ok(new Set(flights.map((f) => Math.round(f.angle * 10))).size > 5);
});
