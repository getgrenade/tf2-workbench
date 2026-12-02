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

import { deltaClip } from "../src/viewer/animator";
test("a gesture as a delta: nothing at its first frame, its turn and move from there after", () => {
  const q = [0, 0, Math.sin(0.25), Math.cos(0.25)];
  const clip = { fps: 30, looping: false, frames: 2, numBones: 1, pos: new Float32Array([1, 2, 3, 1, 2, 5]), quat: new Float32Array([0, 0, 0, 1, ...q]) };
  const d = deltaClip(clip);
  assert.deepEqual([...d.pos], [0, 0, 0, 0, 0, 2]);
  close(d.quat[3], 1, 1e-6);
  close(d.quat[6], q[2], 1e-6);
});

import { selectiveColor, defaultLook } from "../src/viewer/look";
test("Selective colour as Photoshop's: the reds of (180, 100, 50) move by up to 80 (max - mid); +70 cyan takes red as low as it goes", () => {
  const base = { ...defaultLook("selective"), method: "absolute" as const };
  const px: [number, number, number] = [180 / 255, 100 / 255, 50 / 255];
  // (no change: the same colour)
  assert.deepEqual(selectiveColor(px, base).map((v) => Math.round(v * 255)), [180, 100, 50]);
  const at = (cyan: number) => Math.round(selectiveColor(px, { ...base, reds_c: cyan })[0] * 255);
  close(at(70), 180 - 80 * (180 / 255) * 0.99, 1.5);
  assert.equal(at(100), at(71), "past +70 the red cannot go lower: it is at its limit");
  close(at(-30), 180 + 80 * 0.3, 1.5);
  assert.equal(at(-100), at(-30), "past -30 it is at its upper limit");
  // the blues do not touch a pixel whose highest channel is red
  assert.deepEqual(selectiveColor(px, { ...base, blues_c: 100 }).map((v) => Math.round(v * 255)), [180, 100, 50]);
});
