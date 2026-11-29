import test from "node:test";
import assert from "node:assert/strict";
import { MAIN_MENU_POSES } from "../src/viewer/mainMenuPosesData.ts";
import { specialPoses } from "../src/viewer/animUi.ts";

test("AndyO's main menu poses: every class, the Spy with his revolver and with his knife, each with its weapon", () => {
  assert.deepEqual(
    MAIN_MENU_POSES.map((c) => [c.cls, c.variant ?? "", c.weapon]),
    [["scout", "", 190], ["soldier", "", null], ["pyro", "", 192], ["demo", "", 191], ["heavy", "", null], ["engineer", "", 197], ["medic", "", null], ["sniper", "", 201], ["spy", "revolver", 210], ["spy", "knife", 194]],
  );
  for (const c of MAIN_MENU_POSES) {
    assert.ok(c.rot.length > 50, c.cls);
    for (const [name, x, y, z, w] of c.rot) assert.ok(Math.abs(Math.hypot(x, y, z, w) - 1) < 1e-3, `${c.cls} ${name}`);
    assert.ok(c.pelvis > 30 && c.pelvis < 55, `${c.cls} pelvis ${c.pelvis}`);
  }
});

test("a class's list ends with its website pose and its main menu pose(s), each its own number", () => {
  assert.deepEqual(specialPoses("models/player/medic.mdl").map((p) => [p.index, p.name]), [[-2, "TF2 website pose"], [-3, "Main menu pose"]]);
  assert.deepEqual(specialPoses("models/player/hwm/spy.mdl").map((p) => [p.index, p.name]), [[-2, "TF2 website pose"], [-3, "Main menu pose (revolver)"], [-4, "Main menu pose (knife)"]]);
  assert.deepEqual(specialPoses("models/bots/heavy/bot_heavy.mdl"), []);
});
