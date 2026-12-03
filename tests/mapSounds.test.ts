import { test } from "node:test";
import assert from "node:assert/strict";
import { soundGain } from "../src/viewer/mapSounds";

test("map sounds fade as the engine fades them (SND_GetGainFromMult)", () => {
  // an ambient_generic of radius 1250: ComputeSoundlevel gives 70 dB, about a tenth as loud at its radius, still heard far past it
  const level = Math.trunc(40 + 20 * Math.log10(1250 / 36));
  assert.equal(level, 70);
  assert.ok(soundGain(level, 0) > 0.99);
  assert.ok(Math.abs(soundGain(level, 1250) - 0.091) < 0.002);
  assert.ok(soundGain(level, 6000) > 0.015);
  assert.ok(soundGain(level, 30000) <= 0.001);
  // none: everywhere at full
  assert.equal(soundGain(0, 1e6), 1);
});
