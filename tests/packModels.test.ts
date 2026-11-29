import test from "node:test";
import assert from "node:assert/strict";
import { packModels } from "../src/viewer/payload.ts";

test("a held weapon's backpack is told from its attached parts", () => {
  assert.deepEqual(packModels({ extraModels: ["models/weapons/c_models/c_buffpack/c_buffpack.mdl"] }), ["models/weapons/c_models/c_buffpack/c_buffpack.mdl"]);
  assert.deepEqual(packModels({ extraModels: ["models/workshop/weapons/c_models/c_medigun_defense/c_medigun_defensepack.mdl"] }).length, 1);
  assert.deepEqual(packModels({ extraModels: ["models/weapons/c_models/c_proto_backpack/c_proto_backpack.mdl"] }).length, 1);
  assert.deepEqual(packModels({ extraModels: ["models/weapons/c_models/c_flamethrower/c_flamethrower_pilotlight.mdl"] }), []);
  assert.deepEqual(packModels({ extraModels: ["models/player/items/mvm_loot/medic/fob_h_medigun.mdl"] }), []);
});
