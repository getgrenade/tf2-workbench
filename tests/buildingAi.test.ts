import { test } from "node:test";
import assert from "node:assert/strict";
import { SentryTurret, SENTRY_THINK, teleporterDirection, teleporterSpin } from "../src/viewer/buildingAi";

test("a searching sentry sweeps 50 degrees either side of where it faces, pinging at each end", () => {
  const t = new SentryTurret(false, () => 0.9);
  let min = 0, max = 0, pings = 0, first = -1;
  for (let i = 0; i < 400; i++) {
    if (t.think()) { pings++; if (first < 0) first = i; }
    const yaw = t.pose().aim_yaw;
    min = Math.min(min, yaw); max = Math.max(max, yaw);
  }
  assert.equal(Math.round(min), -50);
  assert.equal(Math.round(max), 50);
  assert.ok(pings >= 4, `pings ${pings}`);
  // the first turn (50 degrees, speeding up to 60 a second) takes about a second and a half
  assert.ok(first * SENTRY_THINK > 0.8 && first * SENTRY_THINK < 2.5, `first ping after ${first * SENTRY_THINK}s`);
});

test("a mini-sentry turns faster", () => {
  const time = (mini: boolean) => { const t = new SentryTurret(mini, () => 0.9); let i = 0; while (!t.think() && i < 1000) i++; return i; };
  assert.ok(time(true) < time(false));
});

test("now and then a sentry looks a little up or down", () => {
  const rolls = [0.1, 0.0];
  const t = new SentryTurret(false, () => rolls.shift() ?? 0.9);
  let i = 0; while (!t.think() && i < 1000) i++;
  assert.equal(t.goal.x, -10);
});

test("a teleporter spins up over two seconds once ready, and down over four", () => {
  let r = 0;
  for (let i = 0; i < 20; i++) r = teleporterSpin(r, true, true, 0.1);
  assert.ok(Math.abs(r - 1) < 1e-9);
  for (let i = 0; i < 20; i++) r = teleporterSpin(r, false, true, 0.1);
  assert.ok(Math.abs(r - 0.5) < 1e-9);
  assert.equal(teleporterSpin(0, false, false, 0.1), 0);
});

test("a teleporter's arrow: straight ahead is 180, to its left 90 (anglemod(-yaw + 180))", () => {
  assert.equal(Math.round(Math.abs(teleporterDirection(0, 1))), 180);
  assert.equal(Math.round(teleporterDirection(1, 0)), 90);
  assert.equal(Math.round(teleporterDirection(0, -1)), 0);
});

test("a sentry's aim target gives the pose parameters it would aim with, and back", async () => {
  const { sentryAimAt, sentryAimDirection, sentryEyeHeight } = await import("../src/viewer/buildingAi");
  assert.equal(sentryEyeHeight(1, false), 32);
  assert.equal(sentryEyeHeight(3, true), 32);
  assert.equal(sentryEyeHeight(3, false), 46);
  const eye = { x: 0, y: 0, z: 32 };
  // straight ahead, to its right (aim_yaw positive, as the server sets -yaw), and up
  assert.deepEqual(sentryAimAt(eye, { x: 100, y: 0, z: 32 }), { aim_yaw: 0, aim_pitch: 0 });
  assert.ok(Math.abs(sentryAimAt(eye, { x: 0, y: -100, z: 32 }).aim_yaw - 90) < 1e-9);
  assert.ok(Math.abs(sentryAimAt(eye, { x: 100, y: 0, z: 132 }).aim_pitch - 45) < 1e-9);
  const a = sentryAimAt(eye, { x: 30, y: 40, z: 60 }), d = sentryAimDirection(a), len = Math.hypot(30, 40, 28);
  assert.ok(Math.abs(d[0] - 30 / len) < 1e-9 && Math.abs(d[1] - 40 / len) < 1e-9 && Math.abs(d[2] - 28 / len) < 1e-9);
});
