import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { WorldCollision, newWorldPlayer, tickPlayer, solidAt, HULL_MAX, DUCK_HULL_MAX, TICK, type Vec3, type WorldInput, type WorldPlayer } from "../src/viewer/worldCollision.ts";

/** A map_collision blob of boxes (each a brush of its six planes) and triangles. */
function blob(boxes: [Vec3, Vec3][], tris: Vec3[][] = []): ArrayBuffer {
  const planes: number[] = [], brushes: number[] = [], sides: number[] = [];
  for (const [lo, hi] of boxes) {
    brushes.push(sides.length, 6);
    for (let k = 0; k < 3; k++) {
      const n = [0, 0, 0];
      n[k] = 1; sides.push(planes.length / 4); planes.push(...n, hi[k]);
      n[k] = -1; sides.push(planes.length / 4); planes.push(...n, -lo[k]);
    }
  }
  const buf = new ArrayBuffer(16 + planes.length * 4 + brushes.length * 4 + sides.length * 4 + tris.length * 36);
  const dv = new DataView(buf);
  let at = 0;
  for (const n of [planes.length / 4, boxes.length, sides.length, tris.length]) { dv.setUint32(at, n, true); at += 4; }
  for (const x of planes) { dv.setFloat32(at, x, true); at += 4; }
  for (const x of brushes) { dv.setUint32(at, x, true); at += 4; }
  for (const x of sides) { dv.setUint32(at, x, true); at += 4; }
  for (const t of tris) for (const v of t) for (const x of v) { dv.setFloat32(at, x, true); at += 4; }
  return buf;
}

const world = new WorldCollision(blob(
  [
    [[-3000, -3000, -64], [3000, 3000, 0]], // the floor
    [[500, -3000, 0], [600, 3000, 400]], // a wall across x = 500
    ...Array.from({ length: 6 }, (_, i) => [[-100, 300 + i * 32, 0], [100, 700, (i + 1) * 16]] as [Vec3, Vec3]), // stairs up along +y
    [[-1000, -100, 70], [-800, 100, 200]], // a low ceiling (room ducked, not standing)
    [[-500, -1000, 100], [-300, -800, 200]], // a ceiling 100 up
    [[-1100, -1700, 0], [-600, -1300, 200]], // the top of the ramp
  ],
  // a ramp of two triangles up along +x (26.6 degrees)
  [
    [[-1500, -1700, 0], [-1100, -1700, 200], [-1100, -1300, 200]],
    [[-1500, -1700, 0], [-1100, -1300, 200], [-1500, -1300, 0]],
  ],
));

const flat = (x: number, y: number): Vec3 => { const l = Math.hypot(x, y); return [x / l, y / l, 0]; };
const input = (dir: Vec3, over: Partial<WorldInput> = {}): WorldInput => ({
  forward: 0, right: 0, crouch: false, jump: false, forwardDir: dir, rightDir: [dir[1], -dir[0], 0], maxSpeed: 300, airJumps: 0, ...over,
});
/** Ticks for `seconds`, checking after each that the player is never in anything solid. */
function run(w: WorldCollision, p: WorldPlayer, seconds: number, i: (t: number) => WorldInput, each?: (p: WorldPlayer) => void) {
  for (let t = 0; t < seconds; t += TICK) {
    tickPlayer(w, p, i(t));
    assert.ok(!solidAt(w, p.pos, p.ducked ? DUCK_HULL_MAX : HULL_MAX), `in solid at ${p.pos.map((x) => x.toFixed(2))}`);
    each?.(p);
  }
}
const start = (x: number, y: number, z = 0.03125) => { const p = newWorldPlayer([x, y, z]); tickPlayer(world, p, input([1, 0, 0])); return p; };

test("standing still, the player does not drift", () => {
  const p = start(0, 0);
  const at = [...p.pos];
  run(world, p, 10, () => input([1, 0, 0]));
  assert.ok(p.onGround);
  assert.deepEqual(p.pos, at);
  assert.deepEqual(p.vel, [0, 0, 0]);
});

test("running into a wall stops at it, not in it", () => {
  const p = start(0, 0);
  run(world, p, 4, () => input([1, 0, 0], { forward: 1 }));
  assert.ok(p.pos[0] <= 500 - 24 && p.pos[0] > 500 - 24 - 0.1, String(p.pos[0]));
  assert.ok(Math.abs(p.pos[1]) < 1e-6, "no sideways slide");
  assert.ok(Math.abs(p.vel[0]) < 1e-6);
});

test("running into a wall at 45 degrees slides along it", () => {
  const p = start(400, 0);
  run(world, p, 1, () => input(flat(1, 1), { forward: 1 }));
  const y0 = p.pos[1];
  run(world, p, 1, () => input(flat(1, 1), { forward: 1 }));
  assert.ok(p.pos[0] <= 476 && p.pos[0] > 475.9);
  // (the wish is 300 at 45 degrees: along the wall it keeps about 300 * cos 45)
  assert.ok(p.pos[1] - y0 > 200 && p.pos[1] - y0 < 300, String(p.pos[1] - y0));
});

test("walks up stairs of 16 units", () => {
  const p = start(0, 200);
  run(world, p, 1.3, () => input([0, 1, 0], { forward: 1 }));
  assert.ok(p.onGround);
  assert.ok(Math.abs(p.pos[2] - 96) < 0.1, String(p.pos[2]));
});

test("up a ramp and down it again without leaving the ground", () => {
  const p = start(-1700, -1500);
  run(world, p, 3, () => input([1, 0, 0], { forward: 1 }));
  assert.ok(Math.abs(p.pos[2] - 200) < 0.1, String(p.pos));
  let air = 0;
  run(world, p, 3, () => input([-1, 0, 0], { forward: 1 }), (q) => { if (!q.onGround) air++; });
  assert.equal(air, 0);
  assert.ok(p.pos[2] < 0.1);
});

test("a jump into a ceiling stops at it and comes down", () => {
  const p = start(-400, -900);
  let top = 0;
  run(world, p, 2, (t) => input([1, 0, 0], { jump: t === 0 }), (q) => { top = Math.max(top, q.pos[2]); });
  assert.ok(top > 15 && top <= 100 - 82, String(top));
  assert.ok(p.onGround && p.pos[2] < 0.1);
});

test("a jump in the open goes as high as the game's (289 up: about 50 units at TF2's tick)", () => {
  const p = start(0, -1500);
  let top = 0;
  run(world, p, 2, (t) => input([1, 0, 0], { jump: t === 0 }), (q) => { top = Math.max(top, q.pos[2]); });
  assert.ok(top > 49 && top < 52.5, String(top));
});

test("ducked under a low ceiling, the player can not stand up", () => {
  const p = start(-1200, 0);
  run(world, p, 3, () => input([1, 0, 0], { forward: 1, crouch: true }));
  assert.ok(p.pos[0] > -1000 && p.ducked);
  run(world, p, 0.5, () => input([1, 0, 0]));
  assert.ok(p.ducked, "still ducked under the ceiling");
});

// a real map, when its blob is at hand (COLLISION_BLOB=path, see tests/player_collision.rs's COLLISION_OUT)
const real = process.env.COLLISION_BLOB;
test("random runs on a real map never end a tick in solid", { skip: !real || !existsSync(real) }, () => {
  const b = readFileSync(real!);
  const w = new WorldCollision(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let runs = 0;
  for (let x = -2000; x <= 2000; x += 500) for (let y = -2000; y <= 2000; y += 500) {
    const down = w.trace([x, y, 900], [x, y, -900], [-24, -24, 0], HULL_MAX);
    if (down.startSolid || down.fraction === 1 || down.normal[2] < 0.7) continue;
    const p = newWorldPlayer(down.end);
    runs++;
    let dir = flat(rnd() - 0.5, rnd() - 0.5);
    run(w, p, 8, (t) => {
      if (rnd() < 0.02) dir = flat(rnd() - 0.5, rnd() - 0.5);
      return input(dir, { forward: 1, right: rnd() < 0.5 ? 1 : 0, jump: rnd() < 0.01, crouch: Math.floor(t) % 4 === 3 });
    });
    // standing still where it ended: no drift
    run(w, p, 1, () => input(dir));
    const at = [...p.pos];
    run(w, p, 3, () => input(dir));
    if (p.onGround) assert.ok(Math.hypot(p.pos[0] - at[0], p.pos[1] - at[1], p.pos[2] - at[2]) < 0.01, `drift at ${at}`);
  }
  assert.ok(runs > 5);
});

test("a rocket at the feet pushes the Soldier up as TF2 does (DamageForce: 450 on the ground, 805 crouched in the air)", async () => {
  const { blastPush } = await import("../src/viewer/worldCollision.ts");
  const p = start(0, -2000);
  assert.ok(blastPush(p, world, [p.pos[0], p.pos[1], p.pos[2]], { damage: 90, radius: 146, rocket: true, demo: false, soldier: true }));
  assert.ok(Math.abs(p.vel[2] - 450) < 1, String(p.vel));
  const q = newWorldPlayer([0, -2000, 300]);
  q.ducked = true; q.onGround = false;
  blastPush(q, world, [q.pos[0], q.pos[1], q.pos[2]], { damage: 90, radius: 146, rocket: true, demo: false, soldier: true });
  assert.ok(Math.abs(q.vel[2] - 805) < 2, String(q.vel));
});

// ---- water (CTFGameMovement::CheckWater, WaterMove, CheckWaterJumpButton, CheckWaterJump)
const pool = (() => {
  // a pit 300 deep under the water's surface at 0, with a ledge at the edge to climb out on
  const w = new WorldCollision(blob([
    [[-3000, -3000, -364], [3000, 3000, -300]], // the pit's floor
    [[400, -3000, -300], [3000, 3000, 0]], // the bank (its top at 0)
  ]));
  const box = (lo: Vec3, hi: Vec3) => [[1, 0, 0, hi[0]], [-1, 0, 0, -lo[0]], [0, 1, 0, hi[1]], [0, -1, 0, -lo[1]], [0, 0, 1, hi[2]], [0, 0, -1, -lo[2]]];
  w.setWater([{ planes: box([-3000, -3000, -300], [400, 3000, -10]), slime: false }]);
  return w;
})();

test("in deep water the player sinks slowly, swims up holding jump, and the water level says how deep he is", () => {
  const p = newWorldPlayer([0, 0, -200]);
  run(pool, p, 1, () => input([1, 0, 0]));
  assert.equal(p.waterLevel, 3);
  assert.ok(p.vel[2] < 0 && p.vel[2] > -80, `sinks slowly: ${p.vel[2]}`);
  const z = p.pos[2];
  run(pool, p, 1.5, () => input([1, 0, 0], { jump: true }));
  assert.ok(p.pos[2] > z + 100, `swam up from ${z} to ${p.pos[2]}`);
  assert.ok(p.waterLevel >= 2 && p.waterLevel <= 3);
});

test("swimming at the bank, the player leaps out onto it", () => {
  const p = newWorldPlayer([300, 0, -60]);
  run(pool, p, 3, () => input([1, 0, 0], { forward: 1, jump: true }));
  assert.ok(p.pos[0] > 400 && p.pos[2] >= -0.1, `out on the bank: ${p.pos.map((x) => x.toFixed(1))}`);
  assert.equal(p.waterLevel, 0);
});

test("hooked (GrapplingHookMove): pulled off the floor up to a point on the wall at 750, the wall stops him; a jump off it adds 375 up", () => {
  const p = start(0, 0);
  const hookAt: Vec3 = [497, 0, 300];
  const hook = { center: hookAt, origin: hookAt, player: false, maxSpeed: 750 };
  tickPlayer(world, p, input([1, 0, 0], { hook }));
  assert.equal(p.onGround, false, "off the ground");
  assert.ok(Math.abs(Math.hypot(...p.vel) - 750) < 15, `at the hook's speed (${Math.hypot(...p.vel)})`);
  run(world, p, 1.5, () => input([1, 0, 0], { hook }));
  // (pulled up to it: within the 80-unit stop of the damping, against the wall)
  const d = Math.hypot(p.pos[0] - hookAt[0], p.pos[1] - hookAt[1], p.pos[2] - hookAt[2]);
  assert.ok(d < 100, `near the hook (${d.toFixed(1)})`);
  assert.ok(p.pos[0] <= 500 - 24 + 0.1, "the wall stops him");
  const vz = p.vel[2];
  tickPlayer(world, p, input([1, 0, 0], { hook, jump: true }));
  assert.ok(p.vel[2] > vz + 300, `jumped off it (${vz.toFixed(1)} -> ${p.vel[2].toFixed(1)})`);
  const heavy = start(0, 0);
  run(world, heavy, 0.3, () => input([1, 0, 0], { hook }));
  const hz = heavy.vel[2];
  tickPlayer(world, heavy, input([1, 0, 0], { hook, jump: true, heavy: true }));
  assert.ok(heavy.vel[2] < hz + 100, "the Heavy has no jump off a hook");
});

test("the sky brushes (the blob's section after its triangles): a trace that stops on one says so", () => {
  const body = new Uint8Array(blob([[[-100, -100, -64], [100, 100, 0]], [[-100, -100, 500], [100, 100, 564]]]));
  const withSky = new Uint8Array(body.length + 8);
  withSky.set(body);
  new DataView(withSky.buffer).setUint32(body.length, 1, true);
  new DataView(withSky.buffer).setUint32(body.length + 4, 1, true);
  const w = new WorldCollision(withSky.buffer);
  const up = w.trace([0, 0, 10], [0, 0, 1000], [0, 0, 0], [0, 0, 0]);
  assert.ok(up.fraction < 1 && up.sky === true, "the ceiling is sky");
  const down = w.trace([0, 0, 10], [0, 0, -1000], [0, 0, 0], [0, 0, 0]);
  assert.ok(down.fraction < 1 && !down.sky, "the floor is not");
  assert.ok(!new WorldCollision(blob([[[-100, -100, -64], [100, 100, 0]]])).trace([0, 0, 10], [0, 0, -100], [0, 0, 0], [0, 0, 0]).sky, "an older blob has none");
});
