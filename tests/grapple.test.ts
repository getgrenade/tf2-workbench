import { test } from "node:test";
import assert from "node:assert/strict";
import { GRAPPLE, GrapplingHook, grappleMaxSpeed, grappleVelocity, type GrappleEvent, type GrappleWorld, type Vec3 } from "../src/viewer/grapple";

/** A world with one wall at x = 1000 (its normal -x), sky above z = 2000. */
const wall = (opts: { sky?: boolean; x?: number } = {}): GrappleWorld => ({
  trace(a: Vec3, b: Vec3) {
    const x = opts.x ?? 1000;
    if (a[0] < x && b[0] >= x) {
      const f = (x - a[0]) / (b[0] - a[0]);
      return { fraction: f, end: [x, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], normal: [-1, 0, 0], sky: !!opts.sky };
    }
    return { fraction: 1, end: b, normal: [0, 0, 0], sky: false };
  },
});
const TICK = 1 / 66;
const types = (e: GrappleEvent[]) => e.map((x) => x.type === "anim" ? `anim:${x.anim}` : x.type);

test("the pull: straight at the target at 750, all the way if it is nearer than a tick, damped to nothing from 100 to 80 units", () => {
  const v = grappleVelocity([0, 0, 0], [0, 0, 41], { center: [1000, 0, 41], origin: [1000, 0, 41], player: false }, 750, TICK);
  assert.ok(Math.abs(v[0] - 750) < 1e-9 && Math.abs(v[2]) < 1e-9);
  const near = grappleVelocity([0, 0, 0], [0, 0, 41], { center: [5, 0, 41], origin: [500, 0, 0], player: false }, 750, TICK);
  assert.ok(Math.abs(near[0] - 5 / TICK) < 1e-6, "the rest of the way this tick");
  const d90 = grappleVelocity([0, 0, 0], [0, 0, 41], { center: [90, 0, 41], origin: [90, 0, 0], player: false }, 750, TICK);
  // (90² = 8100: (8100 - 6400) / 3600 of 750)
  assert.ok(Math.abs(d90[0] - 750 * (8100 - 6400) / 3600) < 1e-6);
  const d70 = grappleVelocity([0, 0, 0], [0, 0, 41], { center: [70, 0, 41], origin: [70, 0, 0], player: false }, 750, TICK);
  assert.equal(Math.hypot(...d70), 0);
});

test("the pull at a player stops 64 short of him; the Heavy and a Pyro on a player go at 0.7", () => {
  const v = grappleVelocity([0, 0, 0], [0, 0, 41], { center: [64 + 750 * TICK * 0.5, 0, 41], origin: [400, 0, 0], player: true }, 750, TICK);
  assert.ok(Math.abs(v[0] - (750 * TICK * 0.5) / TICK) < 1e-6);
  assert.equal(grappleMaxSpeed("heavy", false), 525);
  assert.equal(grappleMaxSpeed("pyro", true), 525);
  assert.equal(grappleMaxSpeed("pyro", false), 750);
});

test("a shot: only at something within 2000 units that is not sky; a deny once a press otherwise", () => {
  const g = new GrapplingHook();
  const far = wall({ x: 2100 });
  assert.deepEqual(types(g.postFrame(1, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], far)), ["deny", "anim:idle"]);
  assert.deepEqual(types(g.postFrame(1.1, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], far)), [], "held: no second deny");
  assert.deepEqual(types(g.postFrame(1.2, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], wall({ sky: true }))), [], "the sky denies too");
  g.postFrame(1.3, { attack: false, jump: false }, [0, 0, 0], [1, 0, 0], far);
  const shot = g.postFrame(1.4, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], wall());
  assert.deepEqual(types(shot), ["shoot", "anim:fire"]);
  assert.equal(g.nextAttack, 1.4 + GRAPPLE.fireDelay);
});

test("the hook flies at 1500, latches 3 units off the wall; held, the arms pull; let go, it is removed and they end the pull", () => {
  const g = new GrapplingHook(), w = wall();
  g.postFrame(0, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], w);
  let t = 0, latched: GrappleEvent[] = [];
  for (let i = 0; i < 60 && !g.latched; i++) { t += TICK; latched = g.stepHook(t, TICK, w, true); g.postFrame(t, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], w); }
  assert.deepEqual(types(latched), ["latch"]);
  assert.ok(Math.abs(t - 1000 / 1500) < 2 * TICK, `latched after ${t}s`);
  assert.deepEqual(g.hook!.pos, [997, 0, 0]);
  assert.equal(g.activity, "pullStart");
  const released = g.postFrame(t + TICK, { attack: false, jump: false }, [0, 0, 0], [1, 0, 0], w);
  assert.deepEqual(types(released), ["removed", "anim:pullEnd"]);
  assert.equal(g.hook, null);
});

test("a jump while latched lets go at once and holds the next shot off by the fire delay", () => {
  const g = new GrapplingHook(), w = wall();
  g.postFrame(0, { attack: true, jump: false }, [900, 0, 0], [1, 0, 0], w);
  for (let i = 1; i < 10 && !g.latched; i++) g.stepHook(i * TICK, TICK, w, true);
  assert.ok(g.latched);
  const ev = g.postFrame(1, { attack: true, jump: true }, [900, 0, 0], [1, 0, 0], w);
  assert.ok(types(ev).includes("removed"));
  assert.equal(g.nextAttack, 1 + GRAPPLE.fireDelay);
  assert.deepEqual(types(g.postFrame(1.2, { attack: true, jump: false }, [900, 0, 0], [1, 0, 0], w)).filter((x) => x === "shoot"), [], "not before the delay");
  assert.deepEqual(types(g.postFrame(1.6, { attack: true, jump: false }, [900, 0, 0], [1, 0, 0], w)).filter((x) => x === "shoot"), ["shoot"]);
});

test("into the sky the hook fades out in a second; held, the weapon fires again once it is gone", () => {
  const g = new GrapplingHook();
  // (the aim finds a wall, but the hook meets sky first)
  const w: GrappleWorld = { trace: (a, b) => (b[0] >= 500 && a[0] < 500 ? { fraction: (500 - a[0]) / (b[0] - a[0]), end: [500, 0, 0], normal: [-1, 0, 0], sky: a[0] > 0 } : { fraction: 1, end: b, normal: [0, 0, 0], sky: false }) };
  g.postFrame(0, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], w);
  let t = 0;
  for (let i = 0; i < 30; i++) { t += TICK; g.stepHook(t, TICK, w, true); }
  assert.ok(g.hook && g.hook.fading !== null && !g.latched);
  for (let i = 0; i < 70; i++) { t += TICK; g.stepHook(t, TICK, w, true); }
  assert.equal(g.hook, null);
});

test("a hook in a player stays when let go of (until the next shot), and goes when he dies; holstered, it stays too", () => {
  const g = new GrapplingHook();
  let alive = true;
  const w: GrappleWorld = { ...wall(), character: (a, b) => (a[0] < 300 && b[0] >= 300 ? { id: 7, at: [300, 0, 0] } : null), alive: () => alive };
  g.postFrame(0, { attack: true, jump: false }, [0, 0, 0], [1, 0, 0], w);
  let t = 0;
  for (let i = 0; i < 20 && !g.latched; i++) { t += TICK; g.stepHook(t, TICK, w, true); }
  assert.deepEqual(g.latched, { kind: "player", id: 7 });
  g.postFrame(t, { attack: false, jump: false }, [0, 0, 0], [1, 0, 0], w);
  assert.ok(g.hook, "kept");
  assert.equal(g.releasedAfterLatched, true);
  g.holster();
  assert.ok(g.hook, "kept holstered");
  alive = false;
  t += 0.2;
  assert.deepEqual(types(g.stepHook(t, TICK, w, true)), ["removed"]);
});

import { waveCueSeconds } from "../src/viewer/waveCue";
test("a wave's cue point is where its loop starts (the reel's start, then its loop)", () => {
  const wav = (cue: number | null) => {
    const chunks: number[][] = [];
    const u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const str = (t: string) => [...t].map((c) => c.charCodeAt(0));
    chunks.push([...str("fmt "), ...u32(16), 1, 0, 2, 0, ...u32(44100), ...u32(44100 * 4), 4, 0, 16, 0]);
    chunks.push([...str("data"), ...u32(8), 0, 0, 0, 0, 0, 0, 0, 0]);
    if (cue !== null) chunks.push([...str("cue "), ...u32(28), ...u32(1), ...u32(1), ...u32(cue), ...str("data"), ...u32(0), ...u32(0), ...u32(cue)]);
    const body = chunks.flat();
    return new Uint8Array([...str("RIFF"), ...u32(4 + body.length), ...str("WAVE"), ...body]).buffer;
  };
  assert.ok(Math.abs(waveCueSeconds(wav(40788))! - 40788 / 44100) < 1e-9);
  assert.equal(waveCueSeconds(wav(null)), null);
  assert.equal(waveCueSeconds(new ArrayBuffer(4)), null);
});
