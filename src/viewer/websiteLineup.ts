import type { PoseData } from "./poseRig";

/**
 * A class of the TF2 website's lineup (Valve's group picture of the nine, posed in SFM), as Add > All classes > TF2 website lineup
 * puts it in the scene.
 */
export interface LineupClass {
  /** The class model (`scout`). */
  cls: string;
  /** The stock weapon it holds (an item id). */
  weapon: number | null;
  /** Where it stands in the row, in Source units from the middle: forward toward the camera (x), and across to its right (y). */
  at: [number, number];
  /** The height of its pelvis over the floor. */
  pelvis: number;
  /** The local rotation (x y z w) of each bone it poses, by name; the rest keep the reference pose's. */
  rot: [string, number, number, number, number][];
  /** The local positions it changes besides the pelvis (the weapon's grip). */
  pos: Record<string, [number, number, number]>;
  /**
   * What it holds besides its weapon (the Demoman's grenade pill): a model following one of its bones, `offset` taking the model's space
   * into the bone's (a column-major 4x4).
   */
  extras?: { model: string; bone: string; offset: number[] }[];
}

/**
 * A lineup class's pose on a skeleton: `base` (the reference pose) with the class's bone rotations, its pelvis over the place it
 * stands at its height, and the weapon's grip; bones are matched by name. The root bone (the pelvis) is in the model's Source frame.
 */
export function lineupPose(entry: LineupClass, boneNames: string[], base: PoseData): { pose: PoseData; matched: number } {
  const pos = base.pos.slice();
  const quat = base.quat.slice();
  const index = new Map(boneNames.map((n, i) => [n.toLowerCase(), i]));
  let matched = 0;
  for (const [name, x, y, z, w] of entry.rot) {
    const b = index.get(name.toLowerCase());
    if (b === undefined) continue;
    quat.set([x, y, z, w], b * 4);
    matched++;
  }
  for (const [name, p] of Object.entries(entry.pos)) {
    const b = index.get(name.toLowerCase());
    if (b !== undefined) pos.set(p, b * 3);
  }
  // the pelvis (the root bone) stands over the character's origin, at its height
  const pelvis = index.get("bip_pelvis");
  if (pelvis !== undefined) pos.set([0, 0, entry.pelvis], pelvis * 3);
  return { pose: { pos, quat, ...(base.scale ? { scale: base.scale.slice() } : {}) }, matched };
}
