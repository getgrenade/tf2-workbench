import test from "node:test";
import assert from "node:assert/strict";
import { lineupPose } from "../src/viewer/websiteLineup.ts";
import { WEBSITE_LINEUP } from "../src/viewer/websiteLineupData.ts";

test("the TF2 website lineup has the nine classes, each with its stock weapon and a pose", () => {
  assert.deepEqual(WEBSITE_LINEUP.map((c) => c.cls).sort(), ["demo", "engineer", "heavy", "medic", "pyro", "scout", "sniper", "soldier", "spy"]);
  // each with its stock weapon as the item list has them (the upgradeable ones): the Sniper Rifle, Fire Axe, Bat, Rocket Launcher, Wrench,
  // Syringe Gun, Minigun, Bottle and Revolver
  assert.deepEqual(Object.fromEntries(WEBSITE_LINEUP.map((c) => [c.cls, c.weapon])), { sniper: 201, pyro: 192, scout: 190, soldier: 205, engineer: 197, medic: 204, heavy: 202, demo: 191, spy: 210 });
  // and the Demoman his grenade pill, in his left hand
  assert.deepEqual(WEBSITE_LINEUP.flatMap((c) => (c.extras ?? []).map((x) => [c.cls, x.model, x.bone])), [["demo", "models/weapons/w_models/w_grenade_grenadelauncher.mdl", "bip_hand_L"]]);
  for (const c of WEBSITE_LINEUP) {
    assert.ok(c.rot.length > 50, c.cls);
    for (const [name, x, y, z, w] of c.rot) assert.ok(Math.abs(Math.hypot(x, y, z, w) - 1) < 1e-3, `${c.cls} ${name}`);
    assert.ok(c.pelvis > 30 && c.pelvis < 55, `${c.cls} pelvis ${c.pelvis}`);
  }
  // left to right as the camera sees them, no two on the same spot
  const across = WEBSITE_LINEUP.map((c) => c.at[1]);
  assert.deepEqual(across, [...across].sort((a, b) => a - b));
});

test("a lineup pose changes the bones it names, stands the pelvis over the origin and keeps the rest", () => {
  const names = ["bip_pelvis", "bip_spine_0", "prop_bone", "weapon_bone"];
  const base = { pos: new Float32Array([-1.6, 0, 47, 0, 5, 0, 1, 2, 3, 4, 5, 6]), quat: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]) };
  const entry = { cls: "x", weapon: null, at: [0, 0] as [number, number], pelvis: 40, rot: [["BIP_SPINE_0", 0, 0, 1, 0] as [string, number, number, number, number]], pos: { weapon_bone: [7, 8, 9] as [number, number, number] } };
  const { pose, matched } = lineupPose(entry, names, base);
  assert.equal(matched, 1);
  assert.deepEqual(Array.from(pose.quat.subarray(4, 8)), [0, 0, 1, 0]);
  assert.deepEqual(Array.from(pose.pos.subarray(0, 3)), [0, 0, 40]);
  assert.deepEqual(Array.from(pose.pos.subarray(6, 9)), [1, 2, 3]);
  assert.deepEqual(Array.from(pose.pos.subarray(9, 12)), [7, 8, 9]);
  assert.equal(base.pos[2], 47); // (the base is left alone)
});
