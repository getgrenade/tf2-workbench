import test from "node:test";
import assert from "node:assert/strict";
import { setPyrovision, visionParticle, visionSound, visionVoicePitch } from "../src/viewer/vision";

test("Pyrovision swaps particles and sounds as TranslateEffectForVisionFilter does", () => {
  setPyrovision(false);
  assert.equal(visionParticle("blood_impact_red_01"), "blood_impact_red_01");
  // (the Rainblower keeps its rainbow out of Pyrovision too, unlike the game: asked for)
  assert.equal(visionParticle("flamethrower_rainbow_new_flame"), "flamethrower_rainbow_new_flame");
  assert.equal(visionSound("vo/scout_PainSharp01.mp3"), "vo/scout_PainSharp01.mp3");
  assert.equal(visionSound("Weapon_Rainblower.Fire"), "Weapon_FlameThrower.Fire");
  assert.equal(visionVoicePitch("vo/scout_PainSharp01.mp3", false), 1);
  setPyrovision(true);
  assert.equal(visionParticle("blood_spray_red_01"), "pyrovision_blood");
  assert.equal(visionParticle("burningplayer_red"), "burningplayer_rainbow_red");
  assert.equal(visionParticle("rockettrail"), "pyrovision_rockettrail");
  assert.equal(visionParticle("new_flame"), "flamethrower_rainbow_new_flame");
  assert.equal(visionSound("vo/scout_PainSharp01.mp3"), "vo/scout_LaughShort01.mp3");
  assert.equal(visionSound(")vo/heavy_PainSevere02.mp3"), "vo/heavy_LaughHappy02.mp3");
  assert.equal(visionVoicePitch("vo/scout_LaughShort01.mp3", false), 1.3);
  assert.equal(visionVoicePitch("vo/scout_LaughShort01.mp3", true), 1);
  assert.equal(visionVoicePitch("weapons/shotgun_shoot.wav", false), 1);
  setPyrovision(false);
});
