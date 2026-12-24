import type { Backdrop } from "./promo";
import type { Holiday } from "./mapScene";
import { DEFAULT_GROUND, type GroundState } from "./groundPlane";
import { DEFAULT_REFLECTION, type ReflectionState } from "./reflectionState";
import { DEFAULT_SKY, type SkyState } from "./skybox";
import { DEFAULT_WEATHER, type WeatherState } from "./weather";

/**
 * How the world around the characters looks, as the World panel sets it: what is behind them (a colour, a gradient or a picture), the sky,
 * the reflections, the ground, the weather, the holiday and Pyroland. The characters, the camera and the lights are not part of it.
 */
export interface WorldSetup {
  background: string;
  backdrop: Backdrop | null;
  sky: SkyState;
  reflection: ReflectionState;
  ground: GroundState;
  weather: WeatherState;
  holiday: Holiday;
  pyroland: boolean;
  pyroBorder: boolean;
  pyrolandForce: boolean;
}

/** A world setup kept under a name (in the app's settings, the same in every scene). */
export interface NamedWorldSetup {
  name: string;
  setup: WorldSetup;
}

/** The name of the one that cannot be deleted: the world a new scene starts with. */
export const DEFAULT_WORLD_SETUP_NAME = "Default";

export const DEFAULT_WORLD_SETUP: WorldSetup = {
  background: "#404040",
  backdrop: null,
  sky: { ...DEFAULT_SKY },
  reflection: { ...DEFAULT_REFLECTION },
  ground: { ...DEFAULT_GROUND },
  weather: { ...DEFAULT_WEATHER },
  holiday: "none",
  pyroland: false,
  pyroBorder: true,
  pyrolandForce: false,
};

/** A setup as it was stored (an older one, or one edited by hand): what it lacks, the default's. */
export function readWorldSetup(raw: unknown): WorldSetup {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<WorldSetup>;
  const d = DEFAULT_WORLD_SETUP;
  return {
    background: typeof r.background === "string" ? r.background : d.background,
    backdrop: r.backdrop && typeof r.backdrop === "object" ? r.backdrop : null,
    sky: { ...d.sky, ...(r.sky ?? {}) },
    reflection: { ...d.reflection, ...(r.reflection ?? {}) },
    ground: { ...d.ground, ...(r.ground ?? {}) },
    weather: { ...d.weather, ...(r.weather ?? {}) },
    holiday: r.holiday === "birthday" || r.holiday === "halloween" || r.holiday === "christmas" ? r.holiday : "none",
    pyroland: r.pyroland === true,
    pyroBorder: r.pyroBorder !== false,
    pyrolandForce: r.pyrolandForce === true,
  };
}

/** The stored list, cleaned: a name each (not the default's), the first of any repeated name kept. */
export function readWorldSetups(raw: unknown): NamedWorldSetup[] {
  const out: NamedWorldSetup[] = [];
  const seen = new Set([DEFAULT_WORLD_SETUP_NAME.toLowerCase()]);
  for (const entry of Array.isArray(raw) ? raw : []) {
    const name = typeof entry?.name === "string" ? entry.name.trim() : "";
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, setup: readWorldSetup(entry.setup) });
  }
  return out;
}

/** The list with `setup` saved under `name`: in place of one of that name (any case), else added at the end. Null: a name it cannot take. */
export function withWorldSetup(list: readonly NamedWorldSetup[], name: string, setup: WorldSetup): NamedWorldSetup[] | null {
  const title = name.trim();
  if (!title || title.toLowerCase() === DEFAULT_WORLD_SETUP_NAME.toLowerCase()) return null;
  const at = list.findIndex((e) => e.name.toLowerCase() === title.toLowerCase());
  const entry = { name: at >= 0 ? list[at].name : title, setup: structuredClone(setup) };
  return at >= 0 ? list.map((e, i) => (i === at ? entry : e)) : [...list, entry];
}

/** The list without the one of that name (the default is not in it, so it cannot go). */
export function withoutWorldSetup(list: readonly NamedWorldSetup[], name: string): NamedWorldSetup[] {
  return list.filter((e) => e.name.toLowerCase() !== name.toLowerCase());
}
