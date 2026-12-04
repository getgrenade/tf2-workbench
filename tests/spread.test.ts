import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { bulletDirections, weaponSpread } from "../src/viewer/spread.ts";

const scatter = { spread: 0.0675, firstShot: 0, buckshot: true, fixed: false, consecutive: false, lowHealth: 1, recovers: false, minigun: false };
const pistol = { ...scatter, spread: 0.04, buckshot: false };
const rested = { sinceLastShot: Infinity, consecutive: 0, healthFraction: 1 };
const forward = new THREE.Vector3(1, 0, 0);
const offAxis = (d: THREE.Vector3) => Math.hypot(d.y, d.z) / d.x;

test("a rested single-bullet gun fires dead on; a hurried one within its spread", () => {
  assert.equal(offAxis(bulletDirections(forward, 1, pistol, rested)[0]), 0);
  for (let i = 0; i < 200; i++) {
    const [d] = bulletDirections(forward, 1, pistol, { ...rested, sinceLastShot: 0.2 });
    assert.ok(Math.abs(d.y) / d.x <= 0.04 + 1e-9 && Math.abs(d.z) / d.x <= 0.04 + 1e-9);
  }
});

test("the fixed pattern: the first and last pellets down the middle, the rest at half the spread", () => {
  const ways = bulletDirections(forward, 10, scatter, { ...rested, fixedSpreads: true });
  assert.equal(offAxis(ways[0]), 0);
  assert.equal(offAxis(ways[9]), 0);
  assert.ok(Math.abs(ways[1].y / ways[1].x + 0.5 * 0.0675) < 1e-9); // (1, 0): to the right, Source's -y
});

test("the minigun spreads half as wide again at first; the Ambassador comes back to dead on", () => {
  const minigun = { ...pistol, spread: 0.08, minigun: true };
  assert.ok(Math.abs(weaponSpread(minigun, { ...rested, minigunSpin: 0 }) - 0.12) < 1e-9);
  assert.ok(Math.abs(weaponSpread(minigun, { ...rested, minigunSpin: 2 }) - 0.08) < 1e-9);
  const amby = { ...pistol, spread: 0.025, recovers: true };
  assert.equal(weaponSpread(amby, { ...rested, sinceLastShot: 1.2 }), 0);
  assert.ok(Math.abs(weaponSpread(amby, { ...rested, sinceLastShot: 0.4 }) - 0.025) < 1e-9);
});
