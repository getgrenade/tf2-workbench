import { test } from "node:test";
import assert from "node:assert/strict";
import { rangeDamage, blastDamage } from "../src/viewer/damage";

const close = (a: number, b: number, tolerance = 0.6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} ≈ ${b}`);
const rocket = { distanceMod: true, noClose: false, variance: "rocket" as const, sniper: false };
const scatter = { distanceMod: true, noClose: false, variance: "scatter" as const, sniper: false };
const sticky = { distanceMod: false, noClose: true, variance: "pipe" as const, sniper: false };

test("rockets: 112 point blank, 90 at 512 units, 48 far (the wiki's TF2 figures)", () => {
  close(rangeDamage(90, 1, rocket), 112.5);
  close(rangeDamage(90, 512, rocket), 90);
  close(rangeDamage(90, 2000, rocket), 47.5);
});

test("a scattergun's ten pellets: 105 point blank", () => {
  close(rangeDamage(6, 1, scatter) * 10, 105, 1);
});

test("stickies take no distance change; blasts are half at the edge", () => {
  close(rangeDamage(120, 1, sticky), 120);
  close(rangeDamage(120, 3000, sticky), 120);
  close(blastDamage(120, 146, 146, 600, sticky), 60);
  assert.equal(blastDamage(120, 147, 146, 600, sticky), 0);
});

test("crits are three times, with no distance change", () => {
  assert.equal(rangeDamage(90, 2000, rocket, true), 270);
});
