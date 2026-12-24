// Run with: npm test -- itemSearch
import assert from "node:assert/strict";
import { test } from "node:test";
import { itemMatches } from "../src/viewer/itemSearch.ts";
import type { ItemInfo } from "../src/viewer/payload.ts";

const robro = { displayName: "RoBro 3000", name: "Pet Robro", typeName: "Robot", description: "The RoBro 3000 doesn't just watch your back in battle!" } as ItemInfo;

test("an item is found by its name, its type or its description", () => {
  assert.equal(itemMatches(robro, "robro"), true);
  assert.equal(itemMatches(robro, "robot"), true);
  assert.equal(itemMatches(robro, "watch your back"), true);
  assert.equal(itemMatches(robro, "robot battle"), true);
  assert.equal(itemMatches(robro, "hat"), false);
});

test("an item is found by a theme: the game's events it belongs to, or words of its name or description", () => {
  const smissmas = { displayName: "Bomber Knight", name: "The Bomber Knight", description: "", events: ["smissmas"] } as unknown as ItemInfo;
  const shako = { displayName: "Stout Shako", name: "Stout Shako", description: "" } as unknown as ItemInfo;
  const ghost = { displayName: "Ghostly Gibus", name: "Ghostly Gibus", description: "" } as unknown as ItemInfo;
  const medal = { displayName: "Tank Medal", name: "Tank Medal", description: "For the battlefield", medal: true } as unknown as ItemInfo;
  assert.equal(itemMatches(smissmas, "christmas"), true);
  assert.equal(itemMatches(smissmas, "xmas"), true);
  assert.equal(itemMatches(smissmas, "halloween"), false);
  assert.equal(itemMatches(shako, "military"), true);
  assert.equal(itemMatches(shako, "military hat"), false);
  assert.equal(itemMatches(ghost, "halloween"), true);
  assert.equal(itemMatches(ghost, "spooky"), true);
  // (a medal is in a theme by its events only: a cup's words say nothing of how it looks)
  assert.equal(itemMatches(medal, "military"), false);
});

test("pets by their item type, promotional items by name, restricted and quickswitch items by their data", () => {
  const buddy = { displayName: "Teddy Roosebelt", name: "Teddy Roosebelt", typeToken: "tf_wearable_pocketbuddy" } as unknown as ItemInfo;
  const bills = { displayName: "Bill's Hat", name: "L4D Hat" } as unknown as ItemInfo;
  const mask = { displayName: "Scout Mask", name: "Scout Mask", slot: "head", equipRegions: ["whole_head"], halloween: true } as unknown as ItemInfo;
  assert.equal(itemMatches(buddy, "pet"), true);
  assert.equal(itemMatches(bills, "promotional"), true);
  assert.equal(itemMatches(bills, "restricted"), false);
  assert.equal(itemMatches(mask, "restricted"), true);
  assert.equal(itemMatches(mask, "quickswitch"), true);
  assert.equal(itemMatches(bills, "quickswitch"), false);
});

test("a graded item is found by its grade, as the game names it", () => {
  const hat = { displayName: "Captain Cardbeard Cutthroat", name: "Captain Cardbeard Cutthroat", typeName: "Hat", quality: "unique", grade: "ancient" } as ItemInfo;
  assert.equal(itemMatches(hat, "elite"), true);
  assert.equal(itemMatches(hat, "elite grade"), true);
  assert.equal(itemMatches(hat, "mercenary"), false);
  assert.equal(itemMatches({ ...hat, grade: "rare" }, "mercenary grade"), true);
  assert.equal(itemMatches({ ...hat, grade: undefined }, "elite"), false);
});

test("a worn weapon that is only its pack (the B.A.S.E. Jumper) is listed for its classes", async () => {
  const { itemUsableBy } = await import("../src/viewer/payload.ts");
  const jumper = { id: 1101, slot: "secondary", classSlots: { demoman: "primary" }, classes: ["soldier", "demoman"], model: null, perClass: {}, styles: [], worn: true, baseItem: false, extraModels: ["models/workshop/weapons/c_models/c_paratooper_pack/c_paratrooper_pack.mdl"] } as never;
  assert.ok(itemUsableBy(jumper, "soldier") && itemUsableBy(jumper, "demoman"));
  assert.ok(!itemUsableBy(jumper, "pyro"));
});

test("taunts list newest released first, not by number; one without a date takes the one before it", async () => {
  const { releasedNewestFirst } = await import("../src/viewer/payload.ts");
  const t = (id: number, released?: string, workshop = false) => ({ id, released, workshop }) as never;
  const taunts = [t(1196, "2018/10/18"), t(30570, "2014/06/17"), t(30621), t(30618, "2015/12/14"), t(1157, "2015/06/01"), t(31660, "2026/12/01"), t(5, undefined, true)];
  const ids = [...taunts].sort(releasedNewestFirst(taunts)).map((x: { id: number }) => x.id);
  assert.deepEqual(ids, [5, 31660, 1196, 30621, 30618, 1157, 30570]);
});
