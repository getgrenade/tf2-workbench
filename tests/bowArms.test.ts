import { test } from "node:test";
import assert from "node:assert/strict";
import { bowArmsStep, type BowArms } from "../src/viewer/playLogic";

/** The arms' sequences started over a run of frames: (seconds drawn or null, an arrow let go this frame). */
function run(frames: [number | null, boolean][]) {
  let state: BowArms = "rest";
  const played: string[] = [];
  for (const [drawn, fired] of frames) { const n = bowArmsStep(state, drawn, fired); state = n.state; if (n.play) played.push(n.play); }
  return played;
}

test("the Huntsman's arms: the pull as it is drawn, nothing more while held, the strain past 5 s", () => {
  assert.deepEqual(run([[null, false], [0, false], [0.5, false], [4.9, false]]), ["charge"]);
  assert.deepEqual(run([[0, false], [5, false], [6, false]]), ["charge", "chargeStrain"]);
});

test("let go with a shot: nothing of the bow's own (the fire plays); let down without one: the dry fire", () => {
  assert.deepEqual(run([[0, false], [1, false], [null, true], [null, false]]), ["charge"]);
  assert.deepEqual(run([[0, false], [1, false], [null, false], [null, false]]), ["charge", "dryfire"]);
  assert.deepEqual(run([[0, false], [6, false], [null, false]]), ["charge", "chargeStrain", "dryfire"]);
  assert.deepEqual(run([[0, false], [null, true], [0, false]]), ["charge", "charge"], "drawn again");
});
