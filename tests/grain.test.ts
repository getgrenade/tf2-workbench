import test from "node:test";
import assert from "node:assert/strict";
import { grainSeed, parseLook } from "../src/viewer/look.ts";

test("animated grain changes as many times a second as asked; still grain never does", () => {
  const grain = parseLook("grain", { enabled: true, amount: 0.2, animated: true, speed: 24 })!;
  const seeds = new Set(Array.from({ length: 240 }, (_, i) => grainSeed(grain, (i / 240) * 1000)));
  assert.equal(seeds.size, 24);
  assert.equal(grainSeed({ ...grain, animated: false }, 12345), 0);
  assert.equal(grainSeed({ ...grain, enabled: false }, 12345), 0);
  assert.equal(grainSeed(undefined, 12345), 0);
});

test("grain can be finer than a pixel of a 1080-high picture, and older scenes read as still grain", () => {
  assert.equal(parseLook("grain", { enabled: true, size: 0.1 })!.size, 0.1);
  const old = parseLook("grain", { enabled: true, amount: 0.18, size: 1, shadows: 0.5, colored: false })!;
  assert.equal(old.animated, false);
  assert.equal(old.speed, 24);
});
