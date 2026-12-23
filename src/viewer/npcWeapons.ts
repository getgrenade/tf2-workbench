/**
 * The weapon a character of another game holds for the animation it plays, as its game gives it one: a Half-Life 2 NPC's weapon
 * (its `additionalequipment`: the Combine soldier's pulse rifle, the Metrocop's stun stick) and a Left 4 Dead survivor's held item. Both
 * games pick their animations by the weapon held (the weapon's activity translation: ACT_IDLE becomes ACT_IDLE_SMG1 with an SMG); here
 * the other way round, the sequence's activity (or name) says what is in the hands. The world model is bonemerged onto the character's hand
 * bones as the game does (EF_BONEMERGE): HL2's on ValveBiped.Bip01_R_Hand, Left 4 Dead's on ValveBiped.weapon_bone.
 */

export interface NpcWeapon {
  /** The world model's path (models/....mdl). */
  model: string;
  /** The character's bone a model of none of its bones is held at (a carried gas can). */
  bone: string;
}

const L4D = (m: string) => ({ model: `models/${m}.mdl`, bone: "ValveBiped.weapon_bone" });
const HL2 = (m: string) => ({ model: `models/weapons/${m}.mdl`, bone: "ValveBiped.Bip01_R_Hand" });

/** Left 4 Dead (2)'s held items by the activity's weapon token (ACT_IDLE_PUMPSHOTGUN, ACT_RUN_INJURED_SNIPER_MILITARY...): the longest first. */
const L4D_WEAPONS: [RegExp, NpcWeapon | null][] = [
  [/_PUMPSHOTGUN\b/, L4D("w_models/weapons/w_pumpshotgun_a")],
  [/_SNIPER_MILITARY/, L4D("w_models/weapons/w_sniper_military")],
  [/_SNIPER/, L4D("w_models/weapons/w_sniper_mini14")],
  [/_SHOTGUN\b/, L4D("w_models/weapons/w_autoshot_m4super")],
  [/_SMG\b/, L4D("w_models/weapons/w_smg_uzi")],
  [/_RIFLE\b/, L4D("w_models/weapons/w_rifle_m16a2")],
  [/_ELITES\b/, L4D("w_models/weapons/w_pistol_a_dual")],
  [/_PISTOL\b/, L4D("w_models/weapons/w_pistol_b")],
  [/_GREN\b/, L4D("w_models/weapons/w_eq_pipebomb")],
  [/_FIRSTAIDKIT\b/, L4D("w_models/weapons/w_eq_medkit")],
  [/_GASCAN\b/, L4D("props_junk/gascan001a")],
  [/_O2\b/, L4D("props_equipment/oxygentank01")],
  [/_FRYINGPAN\b/, L4D("weapons/melee/w_frying_pan")],
  [/_CHAINSAW\b/, L4D("weapons/melee/w_chainsaw")],
  [/_GUITAR\b/, L4D("weapons/melee/w_electric_guitar")],
  [/_AXE\b/, L4D("weapons/melee/w_fireaxe")],
  [/_BAT\b/, L4D("weapons/melee/w_bat")],
  // (the mounted machine gun is the map's, not held)
  [/_MINIGUN\b/, null],
];

/** Half-Life 2's NPC weapons by the activity's (ACT_IDLE_ANGRY_SMG1, ACT_RUN_RIFLE: HL2's rifle activities are the SMG's too). */
const HL2_WEAPONS: [RegExp, NpcWeapon][] = [
  [/_AR2\b/, HL2("w_irifle")],
  [/_SMG1\b|_RIFLE\b/, HL2("w_smg1")],
  [/_SHOTGUN\b/, HL2("w_shotgun")],
  [/_PISTOL\b/, HL2("w_pistol")],
  [/_RPG\b/, HL2("w_rocket_launcher")],
  [/_CROSSBOW\b/, HL2("w_crossbow")],
  [/_PHYSGUN\b|_GRAVGUN\b/, HL2("w_physics")],
  [/_REVOLVER\b|_357\b/, HL2("w_357")],
  [/_GRENADE\b/, HL2("w_grenade")],
];

/**
 * NPCs whose plain sequences (ACT_IDLE, ACT_WALK) are animated holding their own weapon: the Combine soldiers' with the pulse rifle
 * (npc_combine_s's default, and its base animations are the AR2's), the Metrocop's baton sequences with the stun stick.
 */
const HL2_OWN: [RegExp, NpcWeapon][] = [
  [/(^|\/)combine_(soldier|soldier_prisonguard|super_soldier)$/, HL2("w_irifle")],
];

/**
 * The weapon for a sequence of a model (its path without models/ and .mdl, its bones' names), or null when the hands are empty in it
 * (an idle_subtle, an unarmed walk), or the model is not of these games.
 */
export function npcWeaponFor(model: string, bones: readonly string[], sequence: { name: string; activity?: string }): NpcWeapon | null {
  const act = (sequence.activity ?? "").toUpperCase();
  const name = sequence.name.toLowerCase();
  const has = (b: string) => bones.some((x) => x.toLowerCase() === b.toLowerCase());
  if (/_UNARMED\b/.test(act) || /unarmed/.test(name)) return null;
  // a Left 4 Dead survivor: the weapon bone it holds its items on
  if (has("ValveBiped.weapon_bone")) {
    for (const [re, w] of L4D_WEAPONS) if (re.test(act)) return w;
    return null;
  }
  if (!has("ValveBiped.Bip01_R_Hand")) return null;
  // (the baton is the Metrocop's own: his batonidle, batonangryidle, walk_hold_baton...)
  if (/baton|stunstick/.test(name) || (/_MELEE\b/.test(act) && /(^|\/)police$/.test(model))) return HL2("w_stunbaton");
  for (const [re, w] of HL2_WEAPONS) if (re.test(act) || re.test(`_${name.toUpperCase()}`)) return w;
  // a plain sequence of an NPC animated with its weapon in the hands
  if (/^ACT_(IDLE|WALK|RUN|CROUCHIDLE|IDLE_ANGRY|WALK_AIM|RUN_AIM)$/.test(act)) for (const [re, w] of HL2_OWN) if (re.test(model)) return w;
  return null;
}
