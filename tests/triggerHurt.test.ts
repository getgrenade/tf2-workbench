import { test } from "node:test";
import assert from "node:assert/strict";
import { TriggerHurts, boxInBrush, boxTouches, pickSpawn, playerHull, respawnDelay, type HurtJson, type SpawnJson } from "../src/viewer/triggerHurt";

/** A box brush from -64..64 by -64..64 by -512..0 (the six planes it is inside of). */
const pitPlanes: [number, number, number, number][] = [[1, 0, 0, 64], [-1, 0, 0, 64], [0, 1, 0, 64], [0, -1, 0, 64], [0, 0, 1, 0], [0, 0, -1, 512]];
const pit = (damage = 1000, extra: Partial<HurtJson> = {}): HurtJson => ({ min: [-64, -64, -512], max: [64, 64, 0], brushes: [pitPlanes], damage, damageType: 0, damageCap: 20, doubling: false, noForce: false, teams: [true, true], ...extra });

test("a player hull is inside a brush when it reaches past every plane", () => {
  assert.ok(boxInBrush(...Object.values(playerHull([0, 0, -100], false)) as [never, never], pitPlanes));
  // (standing on top of it, the feet on its top face: not in it)
  const on = playerHull([0, 0, 0], false);
  assert.ok(!boxInBrush(on.min, on.max, pitPlanes));
  // (its feet 1 unit into it)
  const into = playerHull([0, 0, -1], false);
  assert.ok(boxInBrush(into.min, into.max, pitPlanes));
  // (beside it, the hull's edge 1 unit off)
  const beside = playerHull([89, 0, -100], false);
  assert.ok(!boxTouches(beside.min, beside.max, pit()));
  const touching = playerHull([87, 0, -100], false);
  assert.ok(boxTouches(touching.min, touching.max, pit()));
});

test("a slanted brush is told by its planes, not its box", () => {
  // (a wedge: under the plane x + z = 0 within the box)
  const wedge = { min: [-64, -64, -64] as [number, number, number], max: [64, 64, 64] as [number, number, number], brushes: [[[0.7071, 0, 0.7071, 0], [-1, 0, 0, 64], [0, 1, 0, 64], [0, -1, 0, 64], [0, 0, -1, 64]] as [number, number, number, number][]] };
  const above = playerHull([60, 0, 10], false);
  assert.ok(!boxTouches(above.min, above.max, wedge));
  const below = playerHull([-60, 0, -60], true);
  assert.ok(boxTouches(below.min, below.max, wedge));
});

test("a trigger_hurt hurts on touching, then every half second by half its damage a second", () => {
  const hurts = new TriggerHurts([pit(40)]);
  const inside = playerHull([0, 0, -100], false), outside = playerHull([500, 0, 0], false);
  assert.deepEqual(hurts.step(0, outside, 2), []);
  assert.deepEqual(hurts.step(1, inside, 2).map((h) => h.damage), [20]);
  assert.deepEqual(hurts.step(1.2, inside, 2), []);
  assert.deepEqual(hurts.step(1.5, inside, 2).map((h) => h.damage), [20]);
  // (a slow frame: both thinks due are run)
  assert.deepEqual(hurts.step(2.6, inside, 2).map((h) => h.damage), [20, 20]);
  // (out of it: the next think hurts nobody and stops; coming back in hurts at once)
  assert.deepEqual(hurts.step(3.0, outside, 2), []);
  assert.deepEqual(hurts.step(3.1, inside, 2).map((h) => h.damage), [20]);
});

test("a pit's damage kills any class at the first touch, and its filter's team is spared", () => {
  const hurts = new TriggerHurts([pit(9999, { teams: [true, false] })]);
  const inside = playerHull([0, 0, -100], false);
  assert.deepEqual(hurts.step(0, inside, 3), []);
  assert.ok(hurts.step(0, inside, 2)[0].damage >= 450);
});

test("a doubling trigger doubles each time it hurts, up to its cap, and goes back only on a think that hurt nobody 3 s after the last hurt", () => {
  const hurts = new TriggerHurts([pit(10, { doubling: true, damageCap: 35 })]);
  const inside = playerHull([0, 0, -100], false), outside = playerHull([500, 0, 0], false);
  assert.deepEqual([0, 0.5, 1, 1.5].flatMap((t) => hurts.step(t, inside, 2).map((h) => h.damage)), [5, 10, 17.5, 17.5]);
  hurts.step(2, outside, 2);
  assert.deepEqual(hurts.step(2.2, inside, 2).map((h) => h.damage), [17.5]);
  // (the think after leaving comes half a second later, too soon to forgive: HurtAllTouchers' m_flDmgResetTime)
  hurts.step(2.7, outside, 2);
  assert.deepEqual(hurts.step(6, inside, 2).map((h) => h.damage), [17.5]);
});

test("spawning: the team's next free spawn point after the last, for the class when the map says, never a disabled one", () => {
  const spawns: SpawnJson[] = [
    { origin: [0, 0, 0], yaw: 0, team: 2 }, // (at the origin: a bad spawn)
    { origin: [100, 0, 0], yaw: 0, team: 2 },
    { origin: [200, 0, 0], yaw: 0, team: 3 },
    { origin: [300, 0, 0], yaw: 0, team: 2, disabled: true },
    { origin: [400, 0, 0], yaw: 0, team: 2, classes: 1 << 2 }, // (soldiers)
    { origin: [500, 0, 0], yaw: 0, team: 2, summary: true },
  ];
  const free = () => false;
  assert.equal(pickSpawn(spawns, 2, "scout", null, free), 1);
  assert.equal(pickSpawn(spawns, 2, "scout", 1, free), 1);
  assert.equal(pickSpawn(spawns, 2, "soldier", 1, free), 4);
  assert.equal(pickSpawn(spawns, 3, "spy", null, free), 2);
  // (someone stands on the only one: used all the same)
  assert.equal(pickSpawn(spawns, 3, "spy", null, () => true), 2);
  // (the one for the class taken: another)
  assert.equal(pickSpawn(spawns, 2, "soldier", 1, (i) => i === 4), 1);
  assert.equal(pickSpawn([], 2, "scout", null, free), null);
});

test("respawning takes the death and freeze cam, and a respawn wave with respawn times on", () => {
  assert.equal(respawnDelay(false), 6.4);
  assert.equal(respawnDelay(true), 16.4);
});
