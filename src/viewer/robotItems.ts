import type { ItemInfo } from "./payload";

/**
 * Cosmetics made for the robots of Mann vs. Machine and never given to players: the robots' own armor and helmets that Romevision
 * dresses them in (tw_scoutbot_armor, tw_scoutbot_hat, ... in the schema, "Scoutbot Armor"; the Sentry Buster's tw_sentrybuster: every
 * tw_ item is one; the Hardy Laurel, the player's Romevision hat, is not one of them), the lights of the gate bots ("MvM GateBot Light Scout"), the Deflector, the
 * Heavy robots' minigun, and the MvM copies of weapons ("Gloves of Running Urgently MvM", beside the real one). They are in the game's item list but can't be had in game, so the Cosmetics and Weapons lists leave them out
 * unless Settings say otherwise.
 */
export function isRobotOnlyItem(item: Pick<ItemInfo, "name">): boolean {
  return /^tw_/i.test(item.name) || /^mvm gatebot/i.test(item.name) || /^deflector$/i.test(item.name) || / mvm$/i.test(item.name);
}

/**
 * Hats in the game's item list that no one can have: the Mercenary Park, Mannanas and Never Forget caps and the Yeti Park Hardhat (made
 * for Jungle Inferno's contracts and never given out).
 */
const NEVER_GIVEN = new Set(["mercenary park cap", "mannanas cap", "never forget cap", "yeti park hardhat"]);

/** An item that can't be had in game (the robots' own items, the hats never given out): its tile is marked with a "!". */
export function isUnobtainableItem(item: Pick<ItemInfo, "name">): boolean {
  return isRobotOnlyItem(item) || NEVER_GIVEN.has(item.name.toLowerCase());
}

/**
 * The cosmetics made to take a war paint: the Yeti Park Hardhat, the only one (its material has the WeaponSkin proxy). It is painted as
 * the paint's War Paint item is (its paintkit_tool).
 */
export function isWarPaintCosmetic(item: Pick<ItemInfo, "name">): boolean {
  return item.name.toLowerCase() === "yeti park hardhat";
}
