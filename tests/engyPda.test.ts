// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import { approachAngle, BUILD_OBJECTS, placeBlueprint, type GroundRay } from "../src/viewer/engyPda.ts";

const flat = (y: number): GroundRay => (_x, _z, fromY, length) => (fromY >= y && fromY - length <= y ? { y, up: 1 } : null);
const sentry = BUILD_OBJECTS[0], tele = BUILD_OBJECTS[2];

test("a blueprint goes in front of him by his radius, its own and 4 more, on the ground", () => {
  const at = placeBlueprint(sentry, { x: 0, y: 0, z: 0 }, 0, flat(0));
  // (sqrt(20^2 + 20^2) + sqrt(24^2 + 24^2) + 4 forward: +z at yaw 0)
  assert.ok(Math.abs(at.z - (Math.hypot(20, 20) + Math.hypot(24, 24) + 4)) < 1e-6);
  assert.equal(at.x, 0);
  assert.equal(at.y, 0);
  assert.equal(at.valid, true);
  const side = placeBlueprint(tele, { x: 0, y: 0, z: 0 }, Math.PI / 2, flat(0));
  assert.ok(side.x > 70 && Math.abs(side.z) < 1e-6);
});

test("no ground, too steep, or ground too far under a corner: it may not go there", () => {
  assert.equal(placeBlueprint(sentry, { x: 0, y: 0, z: 0 }, 0, () => null).valid, false);
  const steep: GroundRay = (_x, _z, fromY, length) => (fromY >= 0 && fromY - length <= 0 ? { y: 0, up: 0.5 } : null);
  assert.equal(placeBlueprint(sentry, { x: 0, y: 0, z: 0 }, 0, steep).valid, false);
  // (a ledge: the near half of it over ground 40 units lower than the far half)
  const ledge: GroundRay = (_x, z, fromY, length) => { const y = z > 58 ? 0 : -40; return fromY >= y && fromY - length <= y ? { y, up: 1 } : null; };
  assert.equal(placeBlueprint(sentry, { x: 0, y: 0, z: 0 }, 0, ledge).valid, false);
});

test("a blueprint turns toward its heading at its speed, the short way round", () => {
  assert.equal(approachAngle(90, 0, 250 / 60), 250 / 60);
  assert.equal(approachAngle(90, 89, 10), 90);
  assert.equal(approachAngle(-90, 0, 5), -5);
  assert.equal(approachAngle(270, 0, 5), -5);
});
