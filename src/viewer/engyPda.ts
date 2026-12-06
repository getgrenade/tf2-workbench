/**
 * The Engineer's PDAs in Play mode: the Construction PDA's build menu, the Destruction PDA's demolish menu, and where a building's blueprint
 * goes (as the game's are: CHudMenuEngyBuild / CHudMenuEngyDestroy, CTFWeaponBuilder, CBaseObject::CalculatePlacementPos).
 */
import type { BuildingKind, TeleporterMode } from "./buildings";

/** One of the four things the build menu offers, as scripts/objects.txt and the objects' code give them. */
export interface BuildObject {
  kind: BuildingKind;
  mode: TeleporterMode;
  /** The menu's name of it (#TF_Object_Sentry...), and the line under a teleporter's. */
  label: string;
  sub: string;
  /** Metal (Cost) and seconds to build (BuildTime). */
  cost: number;
  buildTime: number;
  /** Its box (SENTRYGUN_MINS / MAXS...: Source units, z up). */
  mins: [number, number, number];
  maxs: [number, number, number];
  /** The blueprint shown while placing it (…_MODEL_PLACEMENT), and the menu's picture of it (hud_menu_*_build: hud/eng_build_*). */
  blueprint: string;
  icon: string;
  /** What the Engineer's lines know it as (GetResponseRulesModifier: objtype). */
  objtype: "sentrygun" | "dispenser" | "teleporter";
  /** Its sounds: exploding (ExplodeSound) and finished (UpgradeSound, played as it goes active at level 1). */
  explodeSound: string;
  builtSound: string;
}

export const BUILD_OBJECTS: BuildObject[] = [
  { kind: "sentry", mode: "entrance", label: "Sentry Gun", sub: "", cost: 130, buildTime: 10, mins: [-20, -20, 0], maxs: [20, 20, 66], blueprint: "models/buildables/sentry1_blueprint.mdl", icon: "hud/eng_build_sentry_blueprint", objtype: "sentrygun", explodeSound: "Building_Sentry.Explode", builtSound: "Building_Sentrygun.Built" },
  { kind: "dispenser", mode: "entrance", label: "Dispenser", sub: "", cost: 100, buildTime: 20, mins: [-20, -20, 0], maxs: [20, 20, 55], blueprint: "models/buildables/dispenser_blueprint.mdl", icon: "hud/eng_build_dispenser_blueprint", objtype: "dispenser", explodeSound: "Building_Dispenser.Explode", builtSound: "Building_Sentrygun.Built" },
  { kind: "teleporter", mode: "entrance", label: "Teleporter", sub: "Entrance", cost: 50, buildTime: 20, mins: [-24, -24, 0], maxs: [24, 24, 12], blueprint: "models/buildables/teleporter_blueprint_enter.mdl", icon: "hud/eng_build_tele_entrance_blueprint", objtype: "teleporter", explodeSound: "Building_Teleporter.Explode", builtSound: "Building_Sentrygun.Built" },
  { kind: "teleporter", mode: "exit", label: "Teleporter", sub: "Exit", cost: 50, buildTime: 20, mins: [-24, -24, 0], maxs: [24, 24, 12], blueprint: "models/buildables/teleporter_blueprint_exit.mdl", icon: "hud/eng_build_tele_exit_blueprint", objtype: "teleporter", explodeSound: "Building_Teleporter.Explode", builtSound: "Building_Sentrygun.Built" },
];

/** The Engineer's metal: what he spawns with and can carry (TF_AMMO_METAL, 200). */
export const ENGINEER_METAL = 200;
/** How fast a blueprint turns to its new heading (tf_obj_build_rotation_speed: degrees a second). */
export const BUILD_ROTATION_SPEED = 250;
/** TF_OBJ_GROUND_CLEARANCE: how far below a corner the ground may be. */
const GROUND_CLEARANCE = 32;
/** The player's hull (VEC_HULL_MIN / MAX: 24 across each way, 82 tall). */
const PLAYER_HALF = 24, PLAYER_HEIGHT = 82;

/** What a ray straight down meets: the height of the surface (view space, y up) and how upright it is (its normal's y). */
export type GroundRay = (x: number, z: number, fromY: number, length: number) => { y: number; up: number } | null;

/**
 * Where the blueprint of `obj` goes for a player standing at `feet` (view space: y up; the game's x forward is the view's z, its y the
 * view's x) looking along `yaw` (the view's: forward is (sin, 0, cos)), as CalculatePlacementPos finds it: in front of him by his radius
 * and its own and 4 more, on the ground found sweeping its footprint down from above his head (the top of its box no lower than his feet,
 * its bottom no higher than his head), every corner over ground no more than 32 units below and no steeper than 0.65 (VerifyCorner).
 * `ceiling` says whether something is in the way going up from a point (null: nothing). Returns where its origin goes and whether it may.
 */
export function placeBlueprint(obj: BuildObject, feet: { x: number; y: number; z: number }, yaw: number, ground: GroundRay, ceiling?: (x: number, y: number, z: number, height: number) => boolean): { x: number; y: number; z: number; valid: boolean } {
  const rx = Math.max(Math.abs(obj.mins[0]), Math.abs(obj.maxs[0])), ry = Math.max(Math.abs(obj.mins[1]), Math.abs(obj.maxs[1]));
  const distance = Math.hypot(rx, ry) + Math.hypot(PLAYER_HALF, PLAYER_HALF) + 4;
  const centerY = feet.y + PLAYER_HEIGHT / 2;
  const x = feet.x + Math.sin(yaw) * distance, z = feet.z + Math.cos(yaw) * distance;
  const height = obj.maxs[2] - obj.mins[2];
  const hx = (obj.maxs[1] - obj.mins[1]) / 2, hz = (obj.maxs[0] - obj.mins[0]) / 2;
  const top = centerY + PLAYER_HEIGHT / 2 + height, bottom = centerY - PLAYER_HEIGHT / 2 - height;
  // (the footprint swept down: the highest surface under any of it is where its bottom stops)
  const probes: [number, number][] = [[0, 0], [-hx, -hz], [hx, hz], [hx, -hz], [-hx, hz], [0, -hz], [0, hz], [-hx, 0], [hx, 0]];
  let groundY = -Infinity;
  for (const [dx, dz] of probes) {
    const hit = ground(x + dx, z + dz, top, top - bottom);
    if (hit && hit.y > groundY) groundY = hit.y;
  }
  const fallback = { x, y: feet.y, z, valid: false };
  if (!Number.isFinite(groundY)) return fallback;
  // (room for it above the ground found)
  if (top - groundY < height || ceiling?.(x, groundY + 0.5, z, height)) return { x, y: groundY, z, valid: false };
  // every corner on ground close under it, not too steep
  for (const [dx, dz] of probes.slice(1, 5)) {
    const hit = ground(x + dx, z + dz, groundY + 2, GROUND_CLEARANCE);
    if (!hit || hit.up < 0.65) return { x, y: groundY, z, valid: false };
  }
  return { x, y: groundY, z, valid: true };
}

/** Turns `current` toward `target` (degrees) by at most `step` (ApproachAngle). */
export function approachAngle(target: number, current: number, step: number): number {
  let d = ((target - current) % 360 + 540) % 360 - 180;
  if (d > step) d = step;
  else if (d < -step) d = -step;
  return current + d;
}

export type MenuItemState = "active" | "built" | "afford" | "unavailable";

/** A picture of the game's (a VTF under materials/), as a data URL, or null when it cannot be read. */
export type PictureLoader = (texture: string) => Promise<string | null>;

/**
 * The build and demolish menus, drawn after the game's (resource/ui/build_menu/hudmenuengybuild.res: a dark panel 450 x 170 with the title
 * and its icon, a divider, four items of 100 x 124, each the object's name, its metal cost, its picture and its number key).
 */
export class EngyPdaMenu {
  readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly titleIcon: HTMLImageElement;
  private readonly hint: HTMLElement;
  private readonly items: { root: HTMLElement; picture: HTMLImageElement; cost: HTMLElement; state: HTMLElement }[] = [];
  private readonly metal: HTMLElement;
  private shownKind: "build" | "demolish" | null = null;

  private readonly picture: PictureLoader;

  constructor(parent: HTMLElement, picture: PictureLoader) {
    this.picture = picture;
    this.el = document.createElement("div");
    this.el.className = "engyPda";
    this.el.hidden = true;
    const head = document.createElement("div");
    head.className = "engyPdaHead";
    this.titleIcon = document.createElement("img");
    this.titleIcon.className = "engyPdaTitleIcon";
    this.titleIcon.alt = "";
    this.title = document.createElement("div");
    this.title.className = "engyPdaTitle";
    this.hint = document.createElement("div");
    this.hint.className = "engyPdaHint";
    head.append(this.titleIcon, this.title, this.hint);
    const row = document.createElement("div");
    row.className = "engyPdaItems";
    BUILD_OBJECTS.forEach((obj, i) => {
      const root = document.createElement("div");
      root.className = "engyPdaItem";
      const name = document.createElement("div");
      name.className = "engyPdaName";
      name.textContent = obj.label;
      const card = document.createElement("div");
      card.className = "engyPdaCard";
      const cost = document.createElement("div");
      cost.className = "engyPdaCost";
      const sub = document.createElement("div");
      sub.className = "engyPdaSub";
      sub.textContent = obj.sub;
      const pic = document.createElement("img");
      pic.className = "engyPdaPicture";
      pic.alt = "";
      const state = document.createElement("div");
      state.className = "engyPdaState";
      const key = document.createElement("div");
      key.className = "engyPdaKey";
      key.textContent = String(i + 1);
      card.append(cost, sub, pic, state, key);
      root.append(name, card);
      row.append(root);
      this.items.push({ root, picture: pic, cost, state });
      void picture(obj.icon).then((url) => { if (url) pic.src = url; });
    });
    this.metal = document.createElement("div");
    this.metal.className = "engyPdaMetal";
    this.el.append(head, row, this.metal);
    parent.append(this.el);
  }

  /**
   * Shows the build menu (each item active, already built, or too dear) or the demolish menu (each one there is to blow up, or not built),
   * with the metal there is; null hides it.
   */
  show(kind: "build" | "demolish" | null, states: MenuItemState[] = [], metal = 0) {
    this.el.hidden = !kind;
    if (!kind) { this.shownKind = null; return; }
    if (kind !== this.shownKind) {
      this.shownKind = kind;
      this.title.textContent = kind === "build" ? "Build" : "Demolish";
      this.hint.textContent = "Hit '0' to Cancel";
      void this.picture(kind === "build" ? "hud/ico_build" : "hud/ico_demolish").then((url) => { if (url && this.shownKind === kind) this.titleIcon.src = url; });
    }
    this.items.forEach((it, i) => {
      const s = states[i] ?? "active";
      it.root.dataset.state = s;
      it.cost.textContent = kind === "build" ? String(BUILD_OBJECTS[i].cost) : "";
      it.state.textContent = kind === "build"
        ? s === "built" ? "Already Built" : s === "afford" ? "Not Enough\nMetal" : s === "unavailable" ? "Not Available" : ""
        : s === "unavailable" ? "Not Built" : "";
    });
    this.metal.textContent = `Metal: ${metal}`;
  }

  get shown(): "build" | "demolish" | null {
    return this.shownKind;
  }

  dispose() {
    this.el.remove();
  }
}
