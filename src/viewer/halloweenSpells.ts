import type { WeaponProfile } from "../api";

/**
 * The Halloween spells besides the paints (the "SPELL: ..." attributes, items_game.txt), as the game draws them while its Halloween
 * holiday is on (TF_IsHolidayActive( kHoliday_HalloweenOrFullMoon )): here whenever an item has one, offered with the spell paints
 * (Settings, General: Halloween spells).
 *
 * - On a weapon: `pumpkin` (halloween_pumpkin_explosions: Pumpkin Bombs, Squash Rockets, Gourd Grenades, Sentry Quad-Pumpkins), `fire`
 *   (halloween_green_flames: Halloween Fire, Spectral Flame), `ghosts` (halloween_death_ghosts: Exorcism).
 * - On a cosmetic: `footsteps` (halloween_footstep_type: the footprints, an RGB colour, 1 the team's, 2 the Headless Horseshoes) and
 *   `voice` (halloween_voice_modulation: Voices From Below).
 */
export interface ItemSpells {
  pumpkin?: boolean;
  fire?: boolean;
  ghosts?: boolean;
  footsteps?: number;
  voice?: boolean;
}

/** The footprint spells by their attribute value (C_TFPlayer::SpawnHalloweenSpellFootsteps: 1 the team's colour, 2 the HHH's hoofprints). */
export const FOOTPRINTS: { value: number; name: string }[] = [
  { value: 1, name: "Team Spirit Footprints" },
  { value: 8421376, name: "Gangreen Footprints" },
  { value: 3100495, name: "Corpse Gray Footprints" },
  { value: 5322826, name: "Violent Violet Footprints" },
  { value: 13595446, name: "Rotten Orange Footprints" },
  { value: 8208497, name: "Bruised Purple Footprints" },
  { value: 2, name: "Headless Horseshoes" },
];

/** The footprints' colour (control point 1, 0..1 each) for a footstep type and team (kHalloweenSpell_RGB_Red / _Blue for the team's). */
export function footprintColor(type: number, team: number): [number, number, number] {
  const rgb = type === 1 ? (team === 1 ? 2192591 : 12073019) : type;
  return [((rgb >> 16) & 0xff) / 255, ((rgb >> 8) & 0xff) / 255, (rgb & 0xff) / 255];
}

/** The footprint particle system of a footstep type (the HHH's hoofprints have their own colour). */
export const footprintSystem = (type: number) => (type === 2 ? "halloween_boss_foot_impact" : "halloween_boss_foot_impact_customcolor");

/** Whether a weapon (by its play data) can take a spell: Pumpkin Bombs on what fires rockets or grenades, Halloween Fire on a flamethrower. */
export function weaponSpellsFor(profile: Pick<WeaponProfile, "weaponClass" | "projectile"> | null | undefined): { pumpkin: boolean; fire: boolean } {
  const kind = profile?.projectile?.kind;
  return {
    pumpkin: kind === "rocket" || kind === "grenade" || kind === "sticky" || kind === "cannon",
    fire: profile?.weaponClass === "tf_weapon_flamethrower",
  };
}

/**
 * A weapon's play data with its spells: Pumpkin Bombs explode in "halloween_explosion" (CTFWeaponBaseRocket / CTFWeaponBaseGrenadeProj::Explode)
 * and a rocket trails "halloween_rockettrail" (C_TFProjectile_Rocket::CreateTrails); Halloween Fire's flame is
 * "flamethrower_halloween_new_flame", its crit flame the team's (CTFFlameThrower::FlameEffectName, FlameCritEffectName).
 */
export function withSpells(profile: WeaponProfile, spells: ItemSpells | undefined, team: number): WeaponProfile {
  if (!spells || !(spells.pumpkin || spells.fire || spells.ghosts)) return profile;
  const can = weaponSpellsFor(profile);
  const out: WeaponProfile = { ...profile, spells: { ...spells } };
  if (spells.pumpkin && can.pumpkin && profile.projectile) {
    out.projectile = {
      ...profile.projectile,
      impact: "halloween_explosion",
      impactAir: "halloween_explosion",
      ...(profile.projectile.kind === "rocket" ? { trail: "halloween_rockettrail" } : {}),
    };
  }
  if (spells.fire && can.fire) {
    out.muzzle = "flamethrower_halloween_new_flame";
    out.muzzleCrit = team === 1 ? "flamethrower_halloween_crit_blue_new_flame" : "flamethrower_halloween_crit_red_new_flame";
  }
  return out;
}

/** What spells come of what a character wears (CALL_ATTRIB_HOOK_INT over everything equipped): the first footprints found, and the voice. */
export function wornSpells(spells: ReadonlyMap<number, ItemSpells> | undefined, worn: readonly number[]): { footsteps: number; voice: boolean } {
  let footsteps = 0, voice = false;
  for (const id of worn) {
    const s = spells?.get(id);
    if (!s) continue;
    if (!footsteps && s.footsteps) footsteps = s.footsteps;
    if (s.voice) voice = true;
  }
  return { footsteps, voice };
}

/** Spells as saved in a scene (by item id); unknown or empty ones are dropped. */
export function parseSpells(raw: unknown): Map<number, ItemSpells> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out = new Map<number, ItemSpells>();
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d+$/.test(id) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>, s: ItemSpells = {};
    if (o.pumpkin === true) s.pumpkin = true;
    if (o.fire === true) s.fire = true;
    if (o.ghosts === true) s.ghosts = true;
    if (typeof o.footsteps === "number" && Number.isFinite(o.footsteps) && o.footsteps > 0) s.footsteps = o.footsteps;
    if (o.voice === true) s.voice = true;
    if (Object.keys(s).length) out.set(Number(id), s);
  }
  return out.size ? out : undefined;
}
