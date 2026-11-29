import test from "node:test";
import assert from "node:assert/strict";
import { weaponEffectSystem } from "../src/viewer/particles/effects.ts";

test("a weapon unusual effect is the one made for the weapon, else the base one", () => {
  const defs = new Set(["weapon_unusual_hot_medigun", "weapon_unusual_hot_base"]);
  assert.equal(weaponEffectSystem("weapon_unusual_hot", "medigun", defs), "weapon_unusual_hot_medigun");
  assert.equal(weaponEffectSystem("weapon_unusual_hot", "frying_pan", defs), "weapon_unusual_hot_base");
  assert.equal(weaponEffectSystem("weapon_unusual_hot", "", defs), "weapon_unusual_hot_base");
});
