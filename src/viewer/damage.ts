import type { HurtInfo } from "../api";

/** SimpleSpline (mathlib): 3x² - 2x³. */
const simpleSpline = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** RemapValClamped. */
export function remapClamped(v: number, a: number, b: number, c: number, d: number) {
  return a === b ? (v >= b ? d : c) : c + (d - c) * clamp01((v - a) / (b - a));
}

/**
 * A hit's damage after the distance and the variance, as CTFGameRules::ApplyOnDamageModifyRules makes it with tf_damage_disablespread on
 * (the game's default): the damage is moved by up to half of itself (tf_damage_range 0.5) by how far the victim is from the attacker against
 * the optimal 512 units (2.5 times that for a sniper rifle), more at close range (not for DMG_NOCLOSEDISTANCEMOD weapons, whose bonus is
 * small), less far away. Rockets get half the close bonus, pipes and stickies a fifth of all of it, the scatterguns one and a half times the
 * close bonus. A crit takes none of it (and is three times the damage).
 */
export function rangeDamage(damage: number, distance: number, hurt: Pick<HurtInfo, "distanceMod" | "noClose" | "variance" | "sniper">, crit = false): number {
  if (crit) return damage * 3;
  let randomDamage = damage * 0.5;
  const spread = 0.1;
  let min = 0.5 - spread;
  if (hurt.distanceMod) {
    const optimal = hurt.sniper ? 512 * 2.5 : 512;
    let center = remapClamped(Math.max(1, distance) / optimal, 0, 2, 1, 0);
    if (hurt.noClose && center > 0.5) center = 0.5 + ((center - 0.5) / 0.5) * 0.15;
    min = Math.max(0, center - spread);
  }
  // (no random spread: the middle of the range)
  const value = min + spread;
  if (hurt.variance === "rocket" && value > 0.5) randomDamage *= 0.5;
  else if (hurt.variance === "pipe" && !hurt.noClose) randomDamage *= 0.2;
  else if (hurt.variance === "scatter" && value > 0.5) randomDamage *= 1.5;
  const variance = -randomDamage + 2 * randomDamage * simpleSpline(clamp01(value));
  return damage + variance;
}

/**
 * A blast's damage at a victim (CTFRadiusDamageInfo::ApplyToEntity): from the full damage at the centre to half of it at the edge
 * (DMG_HALF_FALLOFF), by the nearer of the victim's feet and middle; then the attacker's distance as for any hit.
 */
export function blastDamage(damage: number, fromBlast: number, radius: number, fromAttacker: number, hurt: Pick<HurtInfo, "distanceMod" | "noClose" | "variance" | "sniper">) {
  if (fromBlast > radius) return 0;
  return rangeDamage(remapClamped(fromBlast, 0, radius, damage, damage * 0.5), fromAttacker, hurt);
}

/** The bullet's push on a body it hits (CalculateBulletDamageForce: the ammo's 2400), and a swing's (CalculateMeleeDamageForce with tf_meleeattackforcescale 80: 75 kg × 4 in/s × 80). */
export const BULLET_FORCE = 2400;
export const MELEE_FORCE = 75 * 4 * 80;
/** A blast's push (CalculateExplosiveDamageForce: 75 kg × 4 in/s for each point of damage). */
export const blastForce = (damage: number) => damage * 75 * 4;
/** The damage force the ragdoll keeps (CTFPlayer::OnTakeDamage clamps each axis to ±15000). */
export const FORCE_CLAMP = 15000;
