import { visionParticle } from "./vision";
import type { MaterialEffects, Rgb } from "./proxies";

/**
 * The player conditions that change how a character looks (tf_player_shared.cpp, c_tf_player.cpp). Each can be switched on by hand
 * (the Effects toggles) and some happen by themselves in Play mode: a Jarate burst soaks, a flamethrower sets alight.
 */
export const CONDITION_KEYS = ["uber", "urine", "milk", "burning", "crit", "phase", "cig", "cloak"] as const;
export type ConditionKey = (typeof CONDITION_KEYS)[number];
export type Conditions = Record<ConditionKey, boolean>;

export const NO_CONDITIONS: Readonly<Conditions> = { uber: false, urine: false, milk: false, burning: false, crit: false, phase: false, cig: false, cloak: false };
export const CONDITION_LABELS: Record<ConditionKey, string> = { uber: "Ubercharge", urine: "Jarate", milk: "Mad Milk", burning: "On fire", crit: "Crit boost", phase: "Bonk", cig: "Cig smoke", cloak: "Cloak" };

/** How long the conditions that Play mode applies last: jars add TF_COND_URINE / TF_COND_MAD_MILK for 10 s (JarExplode); fire lasts TF_BURNING_FLAME_LIFE. */
/** The conditions only one class has: the toggle of another class is not offered (unless it is on, so it can be turned off). */
export const CONDITION_CLASS: Partial<Record<ConditionKey, string>> = { cig: "spy" };

/** How far a character is cloaked by default when the Cloak effect is switched on (0 seen, 1 gone): half way, the outline still showing.
 * (Only the Spy cloaks in game, but every class's materials have the cloak pass, so any of them can be shown cloaked.) */
export const DEFAULT_CLOAK = 0.5;
/** CInvisProxy (tf_proxyentity.cpp): the tint of what is seen through a cloaking Spy, by team. */
const CLOAK_TINT: Record<"red" | "blue", Rgb> = { red: [1, 0.5, 0.4], blue: [0.4, 0.5, 1] };

export const CONDITION_SECONDS: Partial<Record<ConditionKey, number>> = { urine: 10, milk: 10, burning: 10, crit: 8, phase: 8 };

export const anyCondition = (c: Readonly<Conditions>) => CONDITION_KEYS.some((k) => c[k]);

/** A saved or typed object as conditions (unknown keys and non-booleans are dropped). */
export function parseConditions(raw: unknown): Conditions {
  const out = { ...NO_CONDITIONS };
  if (raw && typeof raw === "object") for (const k of CONDITION_KEYS) if ((raw as Record<string, unknown>)[k] === true) out[k] = true;
  return out;
}

const BLUE = 1;
/** CProxyUrineLevel: the colour that multiplies the skin ($color2 = $yellow). */
const YELLOW: Record<"red" | "blue", Rgb> = { red: [6, 9, 2], blue: [7, 5, 1] };
/** CProxyModelGlowColor: the crit boost glow of a weapon. */
const CRIT_GLOW: Record<"red" | "blue", Rgb> = { red: [80, 8, 5], blue: [5, 20, 80] };

/** What the player proxies read for a character in this state (undefined: nothing, so the ordinary shared materials are used). */
export function materialEffects(c: Readonly<Conditions>, team: number, cloak = DEFAULT_CLOAK, health = 1): MaterialEffects | undefined {
  const side = team === BLUE ? "blue" : "red";
  const fx: MaterialEffects = {};
  // a cloaking Spy (TF_COND_STEALTHED): every material's cloak pass at this $cloakfactor (see uCloak in sourceShader.ts)
  if (c.cloak && cloak > 0) { fx.cloak = Math.min(1, cloak); fx.cloakTint = CLOAK_TINT[side]; }
  if (c.urine) fx.yellow = YELLOW[side];
  if (c.crit) fx.glow = CRIT_GLOW[side];
  if (c.burning) fx.burn = 1; // BurnLevel at its peak: the fire layer on the skin is fully in
  // (hurt: what the Health proxy reads, on his body and what he wears; to the hundredth, as a material is made for each value)
  if (health < 1) fx.health = Math.max(0, Math.round(health * 100) / 100);
  return Object.keys(fx).length ? fx : undefined;
}

/** The material that replaces every other on an invulnerable character (C_TFPlayer::InitInvulnerableMaterial). */
export const uberMaterialPath = (team: number) => `models/effects/invulnfx_${team === BLUE ? "blue" : "red"}`;

/** A particle system a condition runs: on the character, or on the weapon it holds. */
export interface ConditionParticle {
  system: string;
  weapon: boolean;
  /** Starts at this attachment of the character's model, not at its body. */
  attachment?: string;
}

/**
 * The particle systems that run on a character in this state: Jarate and milk drip (OnAddUrine, OnAddMadMilk), fire burns
 * (OnAddBurning), and a crit boost sparks around the weapon (UpdateCritBoostEffect: critgun_weaponmodel_red/blu on the weapon).
 */
export function conditionParticles(c: Readonly<Conditions>, team: number): ConditionParticle[] {
  const systems: ConditionParticle[] = [];
  if (c.urine) systems.push({ system: "peejar_drips", weapon: false });
  if (c.milk) systems.push({ system: "peejar_drips_milk", weapon: false });
  // (through Pyrovision, the rainbow's sparkles: TranslateEffectForVisionFilter)
  if (c.burning) systems.push({ system: visionParticle(team === BLUE ? "burningplayer_blue" : "burningplayer_red"), weapon: false });
  if (c.crit) systems.push({ system: team === BLUE ? "critgun_weaponmodel_blu" : "critgun_weaponmodel_red", weapon: true });
  // a Bonked Scout (TF_COND_PHASE): the warp haze while he stands still (UpdatePhaseEffects)
  if (c.phase) systems.push({ system: "warp_version", weapon: false });
  // (the Spy's cigarette, `cig`, is not a lane: its smoke and the glow of the cherry play as the effects of what he wears do, at the
  // "cig_smoke" attachment of his model, so that they run on the fallback simulator too; see `cigaretteEffects`)
  return systems;
}

/** The Spy's cigarette (`cig`): the smoke and the glow of the cherry, at the "cig_smoke" attachment of his model. */
export function cigaretteEffects(c: Readonly<Conditions>): { item: null; system: string; attachment: string }[] {
  return c.cig ? [{ item: null, system: "cig_smoke", attachment: "cig_smoke" }, { item: null, system: "cig_burn", attachment: "cig_smoke" }] : [];
}

/**
 * Whether what a Spy wears covers his head (a mask, a hood, a head of its own: the `whole_head` or `face` equip regions, or an item
 * that hides his head's model): the promo pictures leave his cigarette's smoke out then, as it would float out of the mask.
 */
export function coversSpyHead(worn: readonly { item: { equipRegions: readonly string[]; bodygroups?: Record<string, number>; styles?: readonly { bodygroups?: Record<string, number> }[] }; style?: number }[]): boolean {
  return worn.some(({ item, style }) =>
    item.equipRegions.some((r) => r === "whole_head" || r === "face") || !!item.bodygroups?.head || !!item.styles?.[style ?? 0]?.bodygroups?.head);
}
