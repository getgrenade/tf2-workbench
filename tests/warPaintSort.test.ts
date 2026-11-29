import test from "node:test";
import assert from "node:assert/strict";
import { orderWarPaints, type WarPaintChoice } from "../src/viewer/warPaintUi.ts";

const paint = (id: number, name: string, rank: number | null, collection: string, update: string, order: number): WarPaintChoice => ({
  id, name, grade: rank === null ? null : { name: ["Civilian", "Freelance", "Mercenary", "Commando", "Assassin", "Elite"][rank], color: "#fff", rank }, collection: { name: collection, update, order },
});
const kits = [
  paint(300, "Bank Rolled", 5, "Jungle Jackpot Collection", "Jungle Inferno", 201710),
  paint(213, "Smissmas Camo", 2, "Winter 2017 Collection", "Smissmas 2017", 201712),
  paint(235, "Sarsaparilla Sprayed", 4, "Scream Fortress X Collection", "Scream Fortress 2018", 201810),
  paint(102, "Airwolf", 5, "Decorated War Hero Collection", "Jungle Inferno", 201710),
];

test("war paints: A–Z, newest first (by their update), and in groups by update, case and grade", () => {
  assert.deepEqual(orderWarPaints(kits, "alpha")[0][1].map((k) => k.name), ["Airwolf", "Bank Rolled", "Sarsaparilla Sprayed", "Smissmas Camo"]);
  // (the Jungle Jackpot's paints are numbered after later ones, but came with the Jungle Inferno)
  assert.deepEqual(orderWarPaints(kits, "newest")[0][1].map((k) => k.id), [235, 213, 300, 102]);
  assert.deepEqual(orderWarPaints(kits, "update").map(([g, l]) => [g, l.map((k) => k.name)]), [["Scream Fortress 2018", ["Sarsaparilla Sprayed"]], ["Smissmas 2017", ["Smissmas Camo"]], ["Jungle Inferno", ["Airwolf", "Bank Rolled"]]]);
  assert.deepEqual(orderWarPaints(kits, "grade").map(([g]) => g), ["Elite grade", "Assassin grade", "Mercenary grade"]);
  assert.equal(orderWarPaints(kits, "case").length, 4);
});
