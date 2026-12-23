/**
 * The Objective weapons tab: the Intelligence briefcases ("flags") of the game's maps, carried on the back as the game carries them
 * (CCaptureFlag::PickUp: parented to the player's `flag` attachment, no offset, its skin the team's plus TF_FLAG_NUMBEROFSKINS, the brighter
 * picked-up one; its `idle` sequence while held). Each map's flag is its item_teamflag's `flag_model` (models/flag/briefcase.mdl when it
 * names none: TF_FLAG_MODEL); most of the event maps' flags are packed in the map itself, which is mounted to read them.
 */
import type { ItemInfo, ItemStyleInfo } from "./payload";

export const OBJECTIVE_SLOT = "objective";

/** One flag: its model, the map it is packed in (none: in the game's files), the group it is listed under. A carrier holds the other team's. */
interface Flag {
  name: string; model: string; map?: string; group: string;
  /** BLU's own model, when its team's flag is another (Penguin Peak's). */
  blu?: string;
  /**
   * The particles it leaves while carried at a run (the item_teamflag's `flag_paper`, RED's and BLU's, and the PCF that has them): none when
   * the map's `trail_effect` leaves them out (0 none, 3 the colour trail alone) or in Mann vs. Machine (ManageTrailEffects: not in PVE).
   */
  paper?: { red: string; blu: string; file: string };
}

/** TF_FLAG_EFFECT, the papers a flag leaves by default, from particles/flag_particles.pcf. */
const PAPERS = { red: "player_intel_papertrail", blu: "player_intel_papertrail", file: "particles/flag_particles.pcf" };

/** Read from the maps' item_teamflag entities (`flag_model`), in the groups of the wiki's list of flags. */
const FLAGS: Flag[] = [
  { name: "Intelligence", model: "models/flag/briefcase.mdl", group: "Default flags", paper: PAPERS },
  { name: "Flag", model: "models/flag/flag.mdl", group: "Default flags", paper: PAPERS },
  { name: "Invasion Intelligence", model: "models/flag/inv_briefcase.mdl", map: "ctf_2fort_invasion", group: "2Fort Invasion", paper: { red: "alien_intel_trail_mineral", blu: "alien_intel_trail_chem", file: "particles/invasion_2fort_fx.pcf" } },
  { name: "Present Briefcase", model: "models/flag/briefcase_present01.mdl", map: "ctf_snowfall_final", group: "Snowfall", paper: PAPERS },
  { name: "Present", model: "models/props_doublecross_snowy/flag_present.mdl", map: "ctf_doublecross_snowy", group: "Doublefrost", paper: PAPERS },
  { name: "Briefcase Barrel", model: "models/props_crasher/briefcase_barrel_large_back.mdl", map: "ctf_crasher", group: "Crasher" },
  { name: "Coal", model: "models/props_hearth/coal_flag/coal_flag.mdl", map: "ctf_helltrain_event", group: "Helltrain", paper: { red: "player_intel_trail_hearth_red", blu: "player_intel_trail_hearth_blu", file: "particles/map_hearth_event.pcf" } },
  // (each team's flag_model is its own penguin: RED's in a hat, BLU's with the radio and keypad)
  { name: "Penguin", model: "models/flag/penguin_flag_hat.mdl", blu: "models/flag/penguin_flag_keypad.mdl", map: "ctf_penguin_peak", group: "Penguin Peak" },
  { name: "Duffel Bag", model: "models/flag/flag_duffelbag.mdl", map: "ctf_doublecross_event", group: "Devilcross", paper: { red: "duffelbag_trail_parent", blu: "duffelbag_trail_parent", file: "particles/doublecross_event_fx.pcf" } },
  { name: "Megalocase", model: "models/props_pressure/flag/megalocase.mdl", map: "ctf_pressure", group: "Pressure", paper: { red: "player_intel_papertrail_pressure", blu: "player_intel_papertrail_pressure", file: "particles/papertrail_pressure.pcf" } },
  { name: "Treasure Chest", model: "models/props_medieval/treasure_chest01.mdl", map: "ctf_medi_evil", group: "Medi-Evil", paper: PAPERS },
  { name: "Australium", model: "models/props_doomsday/australium_container.mdl", group: "Other", paper: { red: "player_australium_socktrail", blu: "player_australium_socktrail", file: "particles/flag_particles.pcf" } },
  { name: "Ticket Case", model: "models/flag/ticket_case.mdl", group: "Other", paper: PAPERS },
  { name: "Bomb (Mann vs. Machine)", model: "models/props_td/atom_bomb.mdl", group: "Other" },
];

/** Ids of their own (past every item of the game's), stable between runs: kept in saved scenes. */
const FIRST_ID = 2_000_000;

export const OBJECTIVE_ITEMS: ItemInfo[] = FLAGS.map((f, i) => ({
  id: FIRST_ID + i, name: f.name, displayName: f.name, slot: OBJECTIVE_SLOT, worn: true, classes: [], model: f.model, perClass: {}, image: null,
  poseParams: {}, extraModels: [], animSlot: "", classSlots: {}, styles: [], bodygroups: {}, equipRegions: [], paintable: false, skinOverride: false,
  // (not items of the game's schema: the plain grey border, as the PASS Time JACK's)
  medal: false, quality: "normal", typeName: f.group, tauntScenes: {}, tauntPropScenes: {}, workshop: false,
}));

/** The flag of an item of the Objective tab (its map, its group), or undefined. */
export function objectiveFlag(item: ItemInfo): { map?: string; group: string; blu?: string; paper?: Flag["paper"] } | undefined {
  const f = item.slot === OBJECTIVE_SLOT ? FLAGS[item.id - FIRST_ID] : undefined;
  return f ? { map: f.map, group: f.group, blu: f.blu, paper: f.paper } : undefined;
}

/** What each of a flag's six skins is (the entity's m_nSkin: the team, 0 RED 1 BLU 2 neutral, plus TF_FLAG_NUMBEROFSKINS once picked up). */
const FLAG_SKIN_NAMES = ["RED", "BLU", "Neutral", "RED (picked up)", "BLU (picked up)", "Neutral (picked up)"];

/**
 * A flag's styles, one a skin of its model, after a first that is what the game shows on a carrier: the flag he carries is the other team's
 * (a RED player takes BLU's Intelligence), in its picked-up skin when the model has them (4 on a RED carrier, 3 on a BLU one), else that
 * team's own. A model with one skin has no styles.
 */
export function flagStyles(skinCount: number): ItemStyleInfo[] {
  if (skinCount < 2) return [];
  const style = (name: string, red: number, blu: number): ItemStyleInfo => ({ name, model: null, perClass: {}, skinRed: red, skinBlu: blu, image: null, bodygroups: {} });
  const pickedUp = skinCount >= 5;
  return [
    pickedUp ? style("Picked up (enemy team's)", 4, 3) : style("Enemy team's", 1, 0),
    ...Array.from({ length: skinCount }, (_, k) => style(skinCount >= 3 && k < FLAG_SKIN_NAMES.length ? FLAG_SKIN_NAMES[k] : `Skin ${k}`, k, k)),
  ];
}

/** The map a flag model is packed in (to be mounted before it is read), when it is one of a map's own. */
export function objectiveMapOf(model: string): string | undefined {
  const m = model.toLowerCase();
  return FLAGS.find((f) => f.model === m || f.blu === m)?.map;
}
