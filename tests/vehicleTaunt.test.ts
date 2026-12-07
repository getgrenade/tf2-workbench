import { test } from "node:test";
import assert from "node:assert/strict";
import { simpleSpline, tauntMoveStep, tauntPoseValue, tauntSpeedStep, tauntTurnStep } from "../src/viewer/playLogic";
import { CueClock } from "../src/viewer/cueClock";
import { tauntMix, type TauntBlend } from "../src/viewer/play";
import type { ClipData } from "../src/viewer/payload";

// The Victory Lap's items_game attributes: turn speed 60, turn acceleration time 0.2.
const TURN = 60, TURN_ACCEL = 0.2, DT = 1 / 66;

test("the taunt turns only while a strafe key is held, eased in over its acceleration time", () => {
  let speed = 0, yaw = 0;
  for (let i = 0; i < 66; i++) { const r = tauntTurnStep(speed, -1, TURN, TURN_ACCEL, DT); speed = r.turnSpeed; yaw += r.degrees; }
  assert.equal(speed, TURN);
  // a second of left: full speed after 0.2 s, eased in (less than 60 degrees, more than 60 * 0.8)
  assert.ok(yaw > 48 && yaw < 60, `${yaw}`);
  // let go: the view stops turning at once (the speed falls off unused)
  const r = tauntTurnStep(speed, 0, TURN, TURN_ACCEL, DT);
  assert.equal(r.degrees, 0);
  assert.ok(r.turnSpeed < TURN);
  // right turns the other way
  assert.ok(tauntTurnStep(TURN, 1, TURN, TURN_ACCEL, DT).degrees < 0);
  // no acceleration time: full speed at once
  assert.equal(tauntTurnStep(0, -1, TURN, 0, DT).degrees, TURN * DT);
});

test("move_y leans toward the way the taunt turns and eases back to 0", () => {
  let v = 0;
  for (let i = 0; i < 6; i++) v = tauntMoveStep(v, 1, TURN_ACCEL, 0.05);
  assert.equal(v, 1);
  v = tauntMoveStep(v, 0, TURN_ACCEL, 0.05);
  assert.ok(Math.abs(v - 0.75) < 1e-9);
  for (let i = 0; i < 10; i++) v = tauntMoveStep(v, 0, TURN_ACCEL, 0.05);
  assert.equal(v, 0);
  // the other way, through 0
  v = tauntMoveStep(0.5, -1, TURN_ACCEL, 0.1);
  assert.ok(Math.abs(v - 0) < 1e-9);
  assert.ok(tauntMoveStep(v, -1, TURN_ACCEL, 0.1) < 0);
  // no acceleration time: as the game's code has it, a step of +1 whichever way
  assert.equal(tauntMoveStep(0, -1, 0, DT), 1);
  // the pose parameter is SimpleSpline of it, signed
  assert.equal(tauntPoseValue(-0.5), -simpleSpline(0.5));
  assert.equal(tauntPoseValue(1), 1);
});

const clip = (n: number): ClipData => ({ frames: 2, fps: 30, numBones: 1, pos: new Float32Array(6).fill(n), quat: new Float32Array(8) } as unknown as ClipData);

test("a blend mixes in the side the parameter is on, by how far", () => {
  const [xl, xr, yl, yr] = [clip(1), clip(2), clip(3), clip(4)];
  const corners = [clip(5), clip(6), clip(7), clip(8)] as [ClipData, ClipData, ClipData, ClipData];
  const blend: TauntBlend = { x: [xl, xr], y: [yl, yr], xy: corners };
  assert.equal(tauntMix(blend, 0, 0), null);
  const turnLeft = tauntMix(blend, 0, 0.6)!;
  assert.equal(turnLeft.y, yr);
  assert.equal(turnLeft.wy, 0.6);
  assert.equal(turnLeft.wx, 0);
  const backRight = tauntMix(blend, -0.5, -1)!;
  assert.equal(backRight.x, xl);
  assert.equal(backRight.y, yl);
  assert.equal(backRight.xy, corners[0]);
  // only move_y changes the Bumper Car's sequences
  const yOnly = tauntMix({ x: null, y: [yl, yr], xy: null }, 1, -1)!;
  assert.equal(yOnly.x, null);
  assert.equal(yOnly.wx, 0);
  assert.equal(yOnly.y, yl);
});

test("cues fire once as the clock passes them, and not again before where the scene loops back to", () => {
  // the Victory Lap's scene: its spawn sound at 0, the landing at 0.99, a loop at 3.45 back to 1.722, and a sound at 2.5 inside the loop
  const starts = [0, 0.99, 2.5];
  const c = new CueClock();
  const fired: number[] = [];
  const at = (t: number) => { for (const f of c.step(t, starts)) fired.push(f.i); };
  for (let t = 0; t <= 3.45; t += 0.05) at(t);
  assert.deepEqual(fired, [0, 1, 2]);
  // looped back
  at(1.722);
  for (let t = 1.75; t <= 3.45; t += 0.05) at(t);
  assert.deepEqual(fired, [0, 1, 2, 2]);
  // a paused clock fires nothing
  at(3.45); at(3.45);
  assert.deepEqual(fired, [0, 1, 2, 2]);
  // the first look fires what began by then, with how far into it
  const late = new CueClock().step(1, starts);
  assert.deepEqual(late.map((f) => f.i), [0, 1]);
  assert.ok(Math.abs(late[1].offset - 0.01) < 1e-9);
});

test("the taunt's forward move builds up eased over its acceleration time and falls off when let go", () => {
  // the Victory Lap: 200 units a second, 0.3 s to it
  let speed = 0, move = 0;
  for (let i = 0; i < 10; i++) ({ speed, forwardMove: move } = tauntSpeedStep(speed, 1, 200, 0.3, 0.015));
  assert.ok(Math.abs(speed - 100) < 1e-9);
  assert.ok(Math.abs(move - 100) < 1e-9, `${move}`); // SimpleSpline(0.5) = 0.5
  ({ speed, forwardMove: move } = tauntSpeedStep(200, -1, 200, 0.3, 0.015));
  assert.equal(move, -200);
  // let go: no move this step (the movement's friction slows him), the speed falls off
  const r = tauntSpeedStep(200, 0, 200, 0.3, 0.015);
  assert.equal(r.forwardMove, 0);
  assert.ok(r.speed < 200);
  assert.equal(tauntSpeedStep(0, 1, 65, 0, 0.015).forwardMove, 65);
});
