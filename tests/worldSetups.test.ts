import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WORLD_SETUP, readWorldSetup, readWorldSetups, withWorldSetup, withoutWorldSetup } from "../src/viewer/worldSetups.ts";

test("world setups: saved by name, replaced by the same name, deleted, and the Default never among them", () => {
  const night = { ...DEFAULT_WORLD_SETUP, background: "#000000", holiday: "halloween" as const };
  let list = withWorldSetup([], "Night", night)!;
  assert.deepEqual(list.map((e) => e.name), ["Night"]);
  list = withWorldSetup(list, "night", { ...night, pyroland: true })!;
  assert.equal(list.length, 1);
  assert.equal(list[0].name, "Night");
  assert.equal(list[0].setup.pyroland, true);
  assert.equal(withWorldSetup(list, "default", night), null);
  assert.deepEqual(withoutWorldSetup(list, "NIGHT"), []);
  // (what was stored: unnamed, repeated or "Default" entries dropped; what a setup lacks, the default's)
  const read = readWorldSetups([{ name: "Default", setup: {} }, { name: "A", setup: { holiday: "christmas" } }, { name: "a", setup: {} }, { setup: {} }]);
  assert.deepEqual(read.map((e) => e.name), ["A"]);
  assert.equal(read[0].setup.holiday, "christmas");
  assert.equal(read[0].setup.pyroBorder, true);
  assert.equal(readWorldSetup({ holiday: "easter" }).holiday, "none");
});
