import { test } from "node:test";
import assert from "node:assert/strict";
import { ROBOTS, sameKindAs } from "../src/viewer/npcs";
import { modelEffects } from "../src/viewer/particles/assets";

test("switching class keeps what the game mode made the player", () => {
  assert.equal(sameKindAs("soldier", "scout", "scout"), "scout");
  assert.equal(sameKindAs("zombie_soldier", "demoman", "demo"), "zombie_demo");
  assert.equal(sameKindAs("bot_heavy", "spy", "spy"), "bot_spy");
  assert.equal(sameKindAs("bot_heavy_giant", "scout", "scout"), "bot_scout_giant");
  // (no giant Engineer: his robot)
  assert.equal(sameKindAs("bot_heavy_giant", "engineer", "engineer"), "bot_engineer");
  // (a Hale is a Heavy only)
  assert.equal(sameKindAs("hale_saxton", "scout", "scout"), null);
});

test("the Hales are Heavies of their maps, with their own arms", () => {
  for (const [key, map] of [["hale_saxton", "vsh_nucleus"], ["hale_santa", "vsh_maul"], ["hale_hell", "vsh_outburst"]] as const) {
    const r = ROBOTS[key];
    assert.equal(r.gameClass, "heavy");
    assert.equal(r.map, map);
    assert.equal(r.scale, 1.2);
    assert.match(r.viewmodel!.hands, /c_(saxton|santa|hell)_hale_arms\.mdl$/);
  }
});

test("a model's keyvalue particles on its root bone", () => {
  const fx = modelEffects(`particles {\n"effect" {\n"name" "vsh_body_trail" "attachment_type" "follow_attachment" "attachment_point" "vsh_trail"  }\n"effect" {\n"name" "vsh_body_aura" "attachment_type" "follow_rootbone" "attachment_point" "dummy"  }\n }\n}`);
  assert.deepEqual(fx, [
    { name: "vsh_body_trail", attachment: "vsh_trail", follow: true },
    { name: "vsh_body_aura", attachment: null, follow: true, root: true },
  ]);
});
