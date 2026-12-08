// Run with: node --test "tests/*.test.ts"
import assert from "node:assert/strict";
import { test } from "node:test";
import { segmentPlan, sliceClip } from "../src/viewer/tauntSegments.ts";

const clip = (frames: number, bones = 2) => ({
  fps: 30, looping: true, frames, numBones: bones,
  pos: Float32Array.from({ length: frames * bones * 3 }, (_, i) => Math.floor(i / (bones * 3))),
  quat: Float32Array.from({ length: frames * bones * 4 }, (_, i) => Math.floor(i / (bones * 4))),
});

test("a slice keeps its frames, both ends, and clamps to the clip", () => {
  const s = sliceClip(clip(10), 2, 4);
  assert.equal(s.frames, 3);
  assert.equal(s.looping, false);
  assert.equal(s.pos[0], 2);
  assert.equal(s.quat[s.quat.length - 1], 4);
  assert.equal(sliceClip(clip(10), 8, 50).frames, 2);
});

test("the user's ranges make an intro into a loop, flairs on the attacks, and an outro", () => {
  const whole = { clip: clip(826), sequence: "t", loop: null, moveEvents: [{ time: 100 / 30, enable: true }] };
  const base = { main: whole, outro: null, remaps: [], move: null };
  const p = segmentPlan(base as never, whole as never, { intro: [0, 67], loop: [68, 495], flair1: [496, 629], flair2: [630, 764], outro: [765, 825] })!;
  assert.equal(p.main.clip.frames, 496);
  assert.deepEqual(p.main.loop, { to: 68 / 30, at: 495 / 30 });
  assert.equal(p.long, true);
  assert.equal(p.remaps.length, 2);
  assert.equal(p.remaps[0].button, "IN_ATTACK");
  assert.equal(p.remaps[1].pressed!.clip.frames, 135);
  assert.equal(p.remaps[1].pressed!.offset, 630 / 30);
  assert.equal(p.outro!.clip.frames, 61);
  assert.equal(p.main.moveEvents!.length, 1);
  assert.equal(p.outro!.moveEvents!.length, 0);
  assert.equal(segmentPlan(base as never, whole as never, {}), null);
});

import { modelEffects } from "../src/viewer/particles/assets.ts";
test("a gib's keyvalues start its trail of blood", () => {
  const kv = 'mdlkeyvalue\n{\nparticles {\n"effect" {\n"name" "blood_trail_red_01_goop" "attachment_type" "follow_attachment" "attachment_point" "bloodpoint"  }\n }\nprop_data {\n }\n}';
  assert.deepEqual(modelEffects(kv), [{ name: "blood_trail_red_01_goop", attachment: "bloodpoint", follow: true }]);
});

import { behaviorPlan } from "../src/viewer/tauntSegments.ts";
test("a taunt made to move here may move once its loop starts, with no move event of its own", () => {
  const main = { clip: {} as never, sequence: "x", loop: { to: 1.5, at: 4 }, duration: 5, moveEvents: [] };
  const plan = { main, outro: null, remaps: [], move: null, long: true, minTime: 2 } as never;
  const moved = behaviorPlan(plan, { move: { speed: 100, turn: 70, moveAccel: 0, turnAccel: 0, forward: false } });
  assert.deepEqual(moved.main.moveEvents, [{ time: 1.5, enable: true }]);
  assert.equal(moved.move?.speed, 100);
  // (one whose animation enables moving keeps its own moment)
  const own = behaviorPlan({ ...(plan as object), main: { ...main, moveEvents: [{ time: 3, enable: true }] } } as never, { move: { speed: 100, turn: 70, moveAccel: 0, turnAccel: 0, forward: false } });
  assert.deepEqual(own.main.moveEvents, [{ time: 3, enable: true }]);
  // (not made to move: nothing added)
  assert.deepEqual(behaviorPlan(plan, { long: false }).main.moveEvents, []);
});
