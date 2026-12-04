import * as THREE from "three";
import type { SpreadInfo } from "../api";

/**
 * Where the bullets of a shot go, as the game fires them (tf_fx_shared.cpp FX_FireBullets, CTFWeaponBaseGun::GetWeaponSpread and its
 * CTFMinigun and CTFRevolver overrides). Source units: x forward, y left, z up.
 */

// 10, square (the first and last pellets down the middle), at half scale
const FIXED_PELLETS: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1], [0.85, -0.85], [0.85, 0.85], [-0.85, -0.85], [-0.85, 0.85], [0, 0]];
// 15, a rectangle, with +/- 0.07 of noise
const FIXED_PELLETS_WIDE: [number, number][] = [
  [0, 0], [-0.5, 0], [-1, 0], [0.5, 0], [1, 0],
  [0, 0.5], [-0.5, 0.5], [-1, 0.5], [0.5, 0.5], [1, 0.5],
  [0, -0.5], [-0.5, -0.5], [-1, -0.5], [0.5, -0.5], [1, -0.5],
];

const TF_MINIGUN_PENALTY_PERIOD = 1;
const remapClamped = (v: number, a: number, b: number, c: number, d: number) => {
  if (a === b) return v >= b ? d : c;
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return c + (d - c) * t;
};

/** What the gun's state adds to its spread when it fires (all in seconds). */
export interface SpreadState {
  /** Since the weapon last fired (m_flLastFireTime; Infinity: never). */
  sinceLastShot: number;
  /** The shots it has fired in a row before this one (m_iConsecutiveShots). */
  consecutive: number;
  /** The wearer's health over his most (for panic_attack_negative). */
  healthFraction: number;
  /** A minigun: how long it has spun up past the time it needs (wind-up less 0.75 s) or fired, whichever is longer. */
  minigunSpin?: number;
  /** The game's tf_use_fixed_weaponspreads (or a match that uses it): every buckshot weapon fires its pellets in the fixed pattern. */
  fixedSpreads?: boolean;
}

/** CTFWeaponBaseGun::GetWeaponSpread with the minigun's and the revolver's: how wide the shot is now. */
export function weaponSpread(info: SpreadInfo, state: SpreadState): number {
  let spread = info.spread;
  if (info.lowHealth !== 1) spread *= remapClamped(state.healthFraction, 0.2, 0.9, info.lowHealth, 1);
  if (info.consecutive && state.consecutive) spread *= remapClamped(state.consecutive, 1, 5, 1.125, 1.5);
  // CTFMinigun: half as wide again at first, narrowing to its own over TF_MINIGUN_PENALTY_PERIOD
  if (info.minigun && state.minigunSpin !== undefined && state.minigunSpin < TF_MINIGUN_PENALTY_PERIOD)
    spread *= remapClamped(state.minigunSpin, 0, TF_MINIGUN_PENALTY_PERIOD, 1.5, 1);
  // CTFRevolver (the Ambassador): dead on a second after its last shot, the whole spread within half of one
  if (info.recovers) spread = remapClamped(state.sinceLastShot, 1, 0.5, 0, spread);
  return spread;
}

/**
 * The direction of each bullet (FX_FireBullets): the aim plus x of the spread to the right and y of it up, x and y each the sum of two
 * random numbers within +/- 0.5 (so most land near the middle), or the fixed pattern's place. The first bullet goes dead on (scaled by
 * mult_spread_scale_first_shot, none by default) when a single-bullet gun has rested 1.25 s, or a multi-pellet one 0.25 s.
 */
export function bulletDirections(forward: THREE.Vector3, bullets: number, info: SpreadInfo, state: SpreadState, random: () => number = Math.random): THREE.Vector3[] {
  const spread = weaponSpread(info, state);
  const aim = forward.clone().normalize();
  // AngleVectors: right is level (no roll), up is across the two
  const right = Math.abs(aim.z) > 0.9999 ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(aim.y, -aim.x, 0).normalize();
  const up = right.clone().cross(aim).normalize();
  const fixed = info.buckshot && bullets > 1 && (info.fixed || !!state.fixedSpreads);
  const between = (a: number, b: number) => a + (b - a) * random();
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < bullets; i++) {
    let x = 0, y = 0;
    if (fixed) {
      if (bullets >= 15) {
        const [px, py] = FIXED_PELLETS_WIDE[i % FIXED_PELLETS_WIDE.length];
        x = px + between(-0.07, 0.07); y = py + between(-0.07, 0.07);
      } else {
        const [px, py] = FIXED_PELLETS[i % FIXED_PELLETS.length];
        x = px * 0.5; y = py * 0.5;
      }
    } else {
      let variance = 0.5;
      if (i === 0 && ((bullets > 1 && state.sinceLastShot > 0.25) || (bullets === 1 && state.sinceLastShot > 1.25))) variance = info.firstShot;
      if (variance !== 0) {
        x = between(-variance, variance) + between(-variance, variance);
        y = between(-variance, variance) + between(-variance, variance);
      }
    }
    out.push(aim.clone().addScaledVector(right, x * spread).addScaledVector(up, y * spread).normalize());
  }
  return out;
}
