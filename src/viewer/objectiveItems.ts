/**
 * The Objective weapons tab: the Intelligence briefcases ("flags") of the game's maps, carried on the back as the game carries them
 * (CCaptureFlag::PickUp: parented to the player's `flag` attachment, no offset, its skin the team's plus TF_FLAG_NUMBEROFSKINS, the brighter
 * picked-up one; its `idle` sequence while held). Each map's flag is its item_teamflag's `flag_model` (models/flag/briefcase.mdl when it
 * names none: TF_FLAG_MODEL); most of the event maps' flags are packed in the map itself, which is mounted to read them.
 */
import type { ItemInfo, ItemStyleInfo } from "./payload";

export const OBJECTIVE_SLOT = "objective";

/** One flag: its model, the map it is packed in (none: in the game's files), the group it is listed under. */
interface Flag { name: string; model: string; map?: string; group: string }

/** Read from the maps' item_teamflag entities (`flag_model`), in the groups of the wiki's list of flags. */
const FLAGS: Flag[] = [
  { name: "Intelligence", model: "models/flag/briefcase.mdl", group: "Default flags" },
  { name: "Flag", model: "models/flag/flag.mdl", group: "Default flags" },
  { name: "Invasion Intelligence", model: "models/flag/inv_briefcase.mdl", map: "ctf_2fort_invasion", group: "2Fort Invasion" },
  { name: "Present Briefcase", model: "models/flag/briefcase_present01.mdl", map: "ctf_snowfall_final", group: "Snowfall" },
  { name: "Present", model: "models/props_doublecross_snowy/flag_present.mdl", map: "ctf_doublecross_snowy", group: "Doublefrost" },
  { name: "Briefcase Barrel", model: "models/props_crasher/briefcase_barrel_large_back.mdl", map: "ctf_crasher", group: "Crasher" },
  { name: "Coal", model: "models/props_hearth/coal_flag/coal_flag.mdl", map: "ctf_helltrain_event", group: "Helltrain" },
  { name: "Penguin (RED)", model: "models/flag/penguin_flag_hat.mdl", map: "ctf_penguin_peak", group: "Penguin Peak" },
  { name: "Penguin (BLU)", model: "models/flag/penguin_flag_keypad.mdl", map: "ctf_penguin_peak", group: "Penguin Peak" },
  { name: "Duffel Bag", model: "models/flag/flag_duffelbag.mdl", map: "ctf_doublecross_event", group: "Devilcross" },
  { name: "Megalocase", model: "models/props_pressure/flag/megalocase.mdl", map: "ctf_pressure", group: "Pressure" },
  { name: "Treasure Chest", model: "models/props_medieval/treasure_chest01.mdl", map: "ctf_medi_evil", group: "Medi-Evil" },
  { name: "Australium", model: "models/props_doomsday/australium_container.mdl", group: "Other" },
  { name: "Ticket Case", model: "models/flag/ticket_case.mdl", group: "Other" },
  { name: "Bomb (Mann vs. Machine)", model: "models/props_td/atom_bomb.mdl", group: "Other" },
];

/** Ids of their own (past every item of the game's), stable between runs: kept in saved scenes. */
const FIRST_ID = 2_000_000;

export const OBJECTIVE_ITEMS: ItemInfo[] = FLAGS.map((f, i) => ({
  id: FIRST_ID + i, name: f.name, displayName: f.name, slot: OBJECTIVE_SLOT, worn: true, classes: [], model: f.model, perClass: {}, image: null,
  poseParams: {}, extraModels: [], animSlot: "", classSlots: {}, styles: [], bodygroups: {}, equipRegions: [], paintable: false, skinOverride: false,
  medal: false, quality: "unique", typeName: f.group, tauntScenes: {}, tauntPropScenes: {}, workshop: false,
}));

/** The flag of an item of the Objective tab (its map, its group), or undefined. */
export function objectiveFlag(item: ItemInfo): { map?: string; group: string } | undefined {
  const f = item.slot === OBJECTIVE_SLOT ? FLAGS[item.id - FIRST_ID] : undefined;
  return f ? { map: f.map, group: f.group } : undefined;
}

/** What each of a flag's six skins is (the entity's m_nSkin: the team, 0 RED 1 BLU 2 neutral, plus TF_FLAG_NUMBEROFSKINS once picked up). */
const FLAG_SKIN_NAMES = ["RED", "BLU", "Neutral", "RED (picked up)", "BLU (picked up)", "Neutral (picked up)"];

/**
 * A flag's styles, one a skin of its model, after a first that is what the game shows on a carrier: the team's picked-up skin when the model
 * has them (3 RED, 4 BLU), else the team's own. A model with one skin has no styles.
 */
export function flagStyles(skinCount: number): ItemStyleInfo[] {
  if (skinCount < 2) return [];
  const style = (name: string, red: number, blu: number): ItemStyleInfo => ({ name, model: null, perClass: {}, skinRed: red, skinBlu: blu, image: null, bodygroups: {} });
  const pickedUp = skinCount >= 5;
  return [
    pickedUp ? style("Picked up (team)", 3, 4) : style("Team", 0, 1),
    ...Array.from({ length: skinCount }, (_, k) => style(skinCount >= 3 && k < FLAG_SKIN_NAMES.length ? FLAG_SKIN_NAMES[k] : `Skin ${k}`, k, k)),
  ];
}
