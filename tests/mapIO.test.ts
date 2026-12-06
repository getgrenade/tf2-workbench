import { test } from "node:test";
import assert from "node:assert/strict";
import { MapIO, ioNameMatches, type IoDoorDef, type IoTriggerDef } from "../src/viewer/mapIO";

const door = (over: Partial<IoDoorDef> = {}): IoDoorDef => ({
  name: "gate", linear: false, dir: [0, 0, 1], distance: 100, speed: 100, closedAt: 0, startOpen: false, wait: 4, toggle: false, locked: false,
  touch: false, forceClosed: false, obsoleteOpen: false, openedElsewhere: false, min: [-50, -10, 0], max: [50, 10, 100], outputs: [], ...over,
});
const box = (min: [number, number, number], max: [number, number, number]) => [[[1, 0, 0, max[0]], [-1, 0, 0, -min[0]], [0, 1, 0, max[1]], [0, -1, 0, -min[1]], [0, 0, 1, max[2]], [0, 0, -1, -min[2]]]] as [number, number, number, number][][];
const trigger = (over: Partial<IoTriggerDef> = {}): IoTriggerDef => ({
  name: "", min: [-100, 100, 0], max: [100, 300, 100], brushes: box([-100, 100, 0], [100, 300, 100]), teams: [true, true], disabled: false, wait: 0.2,
  outputs: [{ output: "onstarttouch", target: "gate", input: "open", param: "", delay: 0, times: -1 }, { output: "onendtouchall", target: "gate", input: "close", param: "", delay: 0, times: -1 }], ...over,
});
const run = (io: MapIO, seconds: number, players: Parameters<MapIO["step"]>[1]) => { for (let t = 0; t < seconds; t += 0.05) io.step(0.05, players); };

test("names: exact, or a prefix when it ends in *", () => {
  assert.ok(ioNameMatches("door_red_1", "door_red*"));
  assert.ok(!ioNameMatches("door_blue_1", "door_red*"));
  assert.ok(ioNameMatches("gate", "gate"));
});

test("a trigger opens a door while a player stands in it, and closes it when they all leave", () => {
  const io = new MapIO([door({ toggle: true })], [trigger()], [], []);
  const inside = [{ id: 1, feet: [0, 200, 0] as [number, number, number], team: 2 as const }];
  run(io, 0.5, inside);
  assert.equal(io.doors[0].state, "up");
  run(io, 1.5, inside);
  assert.equal(io.doors[0].state, "top");
  assert.ok(io.isOpen(0));
  run(io, 0.2, []);
  assert.equal(io.doors[0].state, "down");
  run(io, 1.5, []);
  assert.equal(io.doors[0].state, "bottom");
  // (its area portal shuts half a second after it does)
  assert.equal(io.doors[0].pos, 0);
});

test("a trigger filtered to a team ignores the other team", () => {
  const io = new MapIO([door()], [trigger({ teams: [false, true] })], [], []);
  run(io, 0.5, [{ id: 1, feet: [0, 200, 0], team: 2 }]);
  assert.equal(io.doors[0].state, "bottom");
  run(io, 0.5, [{ id: 2, feet: [0, 200, 0], team: 3 }]);
  assert.equal(io.doors[0].state, "up");
});

test("a door closes by itself after its wait, unless toggle or wait -1", () => {
  const io = new MapIO([door({ wait: 1 }), door({ name: "b", wait: -1 })], [], [], [
    { output: "onmapspawn", target: "gate", input: "open", param: "", delay: 0, times: 1 },
    { output: "onmapspawn", target: "b", input: "open", param: "", delay: 0, times: 1 },
  ]);
  run(io, 1.1, []);
  assert.equal(io.doors[0].state, "top");
  run(io, 1.1, []);
  assert.equal(io.doors[0].state, "down");
  assert.equal(io.doors[1].state, "top");
});

test("a locked door ignores Open until unlocked; delayed outputs wait", () => {
  const io = new MapIO([door({ locked: true })], [], [], [
    { output: "onmapspawn", target: "gate", input: "open", param: "", delay: 0, times: 1 },
    { output: "onmapspawn", target: "gate", input: "unlock", param: "", delay: 1, times: 1 },
    { output: "onmapspawn", target: "gate", input: "open", param: "", delay: 1.5, times: 1 },
  ]);
  run(io, 0.5, []);
  assert.equal(io.doors[0].state, "bottom");
  run(io, 1.2, []);
  assert.equal(io.doors[0].state, "up");
});

test("a closing door turns back on a player in its way", () => {
  const io = new MapIO([door({ dir: [1, 0, 0], closedAt: 0, distance: 100, min: [-50, -10, 0], max: [50, 10, 100], toggle: true })], [], [], [
    { output: "onmapspawn", target: "gate", input: "open", param: "", delay: 0, times: 1 },
    { output: "onmapspawn", target: "gate", input: "close", param: "", delay: 2, times: 1 },
  ]);
  const inWay = [{ id: 1, feet: [20, 0, 0] as [number, number, number], team: 2 as const }];
  run(io, 2.3, inWay);
  assert.notEqual(io.doors[0].state, "bottom");
  assert.ok(io.doors[0].pos > 60);
});

test("func_movelinear cycles on its own outputs", () => {
  const io = new MapIO([door({ name: "saw", linear: true, outputs: [
    { output: "onfullyopen", target: "saw", input: "close", param: "", delay: 0, times: -1 },
    { output: "onfullyclosed", target: "saw", input: "open", param: "", delay: 0, times: -1 },
  ] })], [], [], [{ output: "onmapspawn", target: "saw", input: "open", param: "", delay: 0, times: 1 }]);
  run(io, 1.2, []);
  assert.ok(io.doors[0].goal === 0, "turned back at its far end");
  run(io, 1.2, []);
  assert.ok(io.doors[0].goal === 100, "and again at its near end");
});
