import assert from "node:assert/strict";
import { test } from "node:test";
import { tauntWeaponIds } from "../src/viewer/tauntWeapons.ts";

test("a class taunt comes with a weapon that plays it, the stock one first", () => {
  assert.equal(tauntWeaponIds("engineer", "taunt02")[0], 22); // the pistol
  assert.equal(tauntWeaponIds("engineer", "taunt03")[0], 7); // the wrench
  assert.deepEqual(tauntWeaponIds("engineer", "taunt07"), [141, 1004]); // the Frontier Justice (its guitar)
  assert.equal(tauntWeaponIds("soldier", "TAUNT01")[0], 18); // the rocket launcher
  assert.equal(tauntWeaponIds("scout", "taunt03")[0], 0); // the bat
  assert.deepEqual(tauntWeaponIds("spy", "taunt_laugh"), []);
});
