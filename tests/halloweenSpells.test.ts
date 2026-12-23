import { test } from "node:test";
import assert from "node:assert/strict";
import { footprintColor, parseSpells, withSpells, wornSpells } from "../src/viewer/halloweenSpells";
import type { WeaponProfile } from "../src/api";

const rocket = { itemId: 18, weaponClass: "tf_weapon_rocketlauncher", muzzle: "", brass: "", ejectTimes: [], continuous: false, clipSize: 4, reserve: 20, ammoPerShot: 1, fireDelay: 0.8, reloadSingly: true, reloadStart: 0, reloadTime: 0.8, reloadEnd: 0,
  projectile: { kind: "rocket", model: "", trail: "rockettrail", speed: 1100, gravity: 0, lifetime: 10, spin: false, team: 0, impact: "ExplosionCore_wall", impactAir: "ExplosionCore_MidAir" } } as WeaponProfile;

test("Pumpkin Bombs: a rocket explodes in pumpkins and trails the Halloween trail", () => {
  const p = withSpells(rocket, { pumpkin: true }, 0);
  assert.equal(p.projectile?.impact, "halloween_explosion");
  assert.equal(p.projectile?.impactAir, "halloween_explosion");
  assert.equal(p.projectile?.trail, "halloween_rockettrail");
  assert.equal(rocket.projectile?.trail, "rockettrail");
  // (no spell: the same profile)
  assert.equal(withSpells(rocket, undefined, 0), rocket);
});

test("Halloween Fire: a flamethrower's flames are the green ones, its crit flames the team's", () => {
  const flamer = { ...rocket, weaponClass: "tf_weapon_flamethrower", projectile: null, muzzle: "new_flame", muzzleCrit: "new_flame_crit_red" } as WeaponProfile;
  const p = withSpells(flamer, { fire: true }, 1);
  assert.equal(p.muzzle, "flamethrower_halloween_new_flame");
  assert.equal(p.muzzleCrit, "flamethrower_halloween_crit_blue_new_flame");
  assert.equal(p.spells?.fire, true);
  // (not on a rocket launcher)
  assert.equal(withSpells(rocket, { fire: true }, 0).muzzle, "");
});

test("footprints and voices come from what is worn; footprint colours as the game's", () => {
  const spells = new Map([[1, { footsteps: 8421376 }], [2, { voice: true }], [3, { footsteps: 2 }]]);
  assert.deepEqual(wornSpells(spells, [3, 1]), { footsteps: 2, voice: false });
  assert.deepEqual(wornSpells(spells, [1, 2]), { footsteps: 8421376, voice: true });
  assert.deepEqual(footprintColor(1, 1), [2192591 >> 16 & 255, 2192591 >> 8 & 255, 2192591 & 255].map((v) => v / 255));
  assert.deepEqual(parseSpells({ "18": { pumpkin: true, junk: 1 }, x: {}, "5": {} }), new Map([[18, { pumpkin: true }]]));
});
