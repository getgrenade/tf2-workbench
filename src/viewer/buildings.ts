/**
 * The engineer's buildings as scene objects. A building is a character whose "class" is a model under models/buildables: its
 * `cls` is the model's path below `models/` (`buildables/sentry2`), where a player class is a bare name (`soldier`).
 *
 * The game swaps the model of a building as it is built and upgraded (tf_obj_dispenser.cpp, tf_obj_sentrygun.cpp,
 * tf_obj_teleporter.cpp): the finished building of each level has one model, and the one that is being built or upgraded to
 * that level another (`GetFinishedModel` / `GetBuildingModel`).
 */

import { robotOf } from "./npcs";

export type BuildingKind = "dispenser" | "sentry" | "teleporter";
/** Finished: the building at rest. Building: the model the game shows while it is built or upgraded to the level. */
export type BuildingStage = "finished" | "building";

/** A teleporter is an entrance or an exit: the same model, other effects (and the direction arrow). */
export type TeleporterMode = "entrance" | "exit";

export interface BuildingInfo {
  kind: BuildingKind;
  level: number;
  stage: BuildingStage;
  /** Teleporters only. */
  mode: TeleporterMode;
  /** A mini-sentry. */
  mini: boolean;
}

/** What the Buildable menu adds: a building, or the mini-sentry. */
export type BuildingKey = BuildingKind | "minisentry";

/** The mini-sentry's size (MINI_SENTRY_SCALE). */
export const MINI_SENTRY_SCALE = 0.75;

interface Level {
  finished: string;
  building: string;
}

export const BUILDINGS: Record<BuildingKind, { label: string; levels: Level[] }> = {
  dispenser: {
    label: "Dispenser",
    levels: [
      { finished: "buildables/dispenser_light", building: "buildables/dispenser" },
      { finished: "buildables/dispenser_lvl2_light", building: "buildables/dispenser_lvl2" },
      { finished: "buildables/dispenser_lvl3_light", building: "buildables/dispenser_lvl3" },
    ],
  },
  sentry: {
    label: "Sentry",
    levels: [
      { finished: "buildables/sentry1", building: "buildables/sentry1_heavy" },
      { finished: "buildables/sentry2", building: "buildables/sentry2_heavy" },
      { finished: "buildables/sentry3", building: "buildables/sentry3_heavy" },
    ],
  },
  // one model for the three levels (the level changes the effects): the level and the mode ride in the `cls` after a #
  teleporter: {
    label: "Teleporter",
    levels: Array.from({ length: 3 }, () => ({ finished: "buildables/teleporter_light", building: "buildables/teleporter" })),
  },
};

/**
 * The `cls` of a building at a level and stage. The Gunslinger's mini-sentry is the level 1 sentry's models, kept at level 1
 * (tf_obj_sentrygun.cpp, MakeMiniBuilding): its `cls` has `#mini` after the model.
 */
export function buildingCls(kind: BuildingKind, level: number, stage: BuildingStage = "finished", mode: TeleporterMode = "entrance", mini = false): string {
  const levels = BUILDINGS[kind].levels;
  const n = mini ? 1 : Math.min(Math.max(level, 1), levels.length);
  const l = levels[n - 1];
  const model = stage === "building" ? l.building : l.finished;
  if (kind === "sentry" && mini) return `${model}#mini`;
  return kind === "teleporter" ? `${model}#${mode}${n}` : model;
}

/** The `cls` a Buildable menu entry adds. */
export const buildingKeyCls = (key: BuildingKey) => (key === "minisentry" ? buildingCls("sentry", 1, "finished", "entrance", true) : buildingCls(key, 1));

/** The skin of a building in a team: a mini-sentry has its own pair after the team's (CBaseObject::StartBuilding). */
export const buildingSkin = (info: BuildingInfo, team: number) => (info.mini ? team + 2 : team);

/** A `cls` holding a path is a building (or another prop); a bare name is a player class. */
/** The player classes' `cls` (their models' names under models/player). */
const PLAYER_CLASSES = new Set(["scout", "soldier", "pyro", "demo", "heavy", "engineer", "medic", "sniper", "spy"]);

/**
 * Whether a `cls` is a model of its own (a building, a prop, an NPC) and not a player class or a robot. A model straight under
 * models/ (`alyx`: the Half-Life 2 characters, a workshop model kept there) has no folder in its name, but is still no class.
 */
export const isBuildingCls = (cls: string) => cls.includes("/") || !(PLAYER_CLASSES.has(cls) || robotOf(cls));

/** The model path of an entity's `cls`: a class under models/player, a robot under models/bots (see npcs.ts), a building at its own path. */
export const classPath = (cls: string) => (isBuildingCls(cls) ? `models/${cls.split("#")[0]}.mdl` : `models/${robotOf(cls)?.model ?? `player/${cls}`}.mdl`);

/** What a `cls` is as a building; null for a class or a model that is none of the table's. */
export function buildingOf(cls: string): BuildingInfo | null {
  const [model, extra = ""] = cls.split("#");
  const tele = /^(entrance|exit)([123])$/.exec(extra);
  for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) {
    const levels = BUILDINGS[kind].levels;
    for (const [i, l] of levels.entries()) {
      const stage = l.finished === model ? "finished" : l.building === model ? "building" : null;
      if (!stage) continue;
      if (kind === "teleporter") return { kind, level: tele ? Number(tele[2]) : 1, stage, mode: tele ? (tele[1] as TeleporterMode) : "entrance", mini: false };
      return { kind, level: i + 1, stage, mode: "entrance", mini: kind === "sentry" && extra === "mini" };
    }
  }
  return null;
}

/** The sequence a building starts on: what it plays when it is running, or its build / upgrade animation. */
export function defaultBuildingSequence(cls: string): string {
  const b = buildingOf(cls);
  if (!b) return "";
  // always a sequence of the model, never the bind pose: the effects are anchored on the posed (Source space) skeleton
  // going up: its construction (ACT_OBJ_ASSEMBLING, build) at level 1, its upgrade (ACT_OBJ_UPGRADING, upgrade) after; a teleporter has the one
  if (b.stage === "building") return b.level > 1 && b.kind !== "teleporter" ? "upgrade" : "build";
  return b.kind === "sentry" ? "idle_off" : b.kind === "teleporter" ? "running" : "ref";
}

export function buildingLabel(info: BuildingInfo): string {
  if (info.mini) return "Mini-Sentry";
  const { label, levels } = BUILDINGS[info.kind];
  const name = info.kind === "teleporter" ? `${label} ${info.mode === "exit" ? "exit" : "entrance"}` : label;
  return levels.length > 1 ? `${name} L${info.level}` : name;
}
