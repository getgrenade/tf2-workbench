// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import { kitModel } from "../src/viewer/holiday.ts";

test("the kits take the game's models for the holiday and Pyrovision", () => {
  assert.equal(kitModel("medkit_small", "none", false), "models/items/medkit_small.mdl");
  assert.equal(kitModel("ammopack_large", "christmas", false), "models/items/ammopack_large.mdl");
  assert.equal(kitModel("medkit_medium", "birthday", false), "models/items/medkit_medium_bday.mdl");
  assert.equal(kitModel("ammopack_small", "birthday", false), "models/items/ammopack_small_bday.mdl");
  assert.equal(kitModel("medkit_large", "halloween", false), "models/props_halloween/halloween_medkit_large.mdl");
  // (Halloween has no ammo packs of its own)
  assert.equal(kitModel("ammopack_medium", "halloween", false), "models/items/ammopack_medium.mdl");
  // Pyrovision: the birthday's, but Halloween's medkits come first
  assert.equal(kitModel("medkit_small", "none", true), "models/items/medkit_small_bday.mdl");
  assert.equal(kitModel("ammopack_medium", "halloween", true), "models/items/ammopack_medium_bday.mdl");
  assert.equal(kitModel("medkit_small", "halloween", true), "models/props_halloween/halloween_medkit_small.mdl");
});
