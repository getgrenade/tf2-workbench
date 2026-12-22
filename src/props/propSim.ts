import * as THREE from "three";
import { modelPhysics } from "../api";
import type { Actor } from "../viewer/actor";
import { PropWorld, type PropBody } from "./propPhysics";

/**
 * The props of a scene in play mode: each prop that has collision (a .phy file) becomes a box of the physics world, and the box's motion is
 * written back to the prop's model. A prop without collision (a tree, a sign: most of what the game draws as scenery) does not take part. When
 * play mode ends the props go back where the artist put them.
 */

/** Above this many kilograms a prop stays where it is (a dumpster is not pushed about by bullets and walkers). */
const IMMOVABLE_MASS = 2000;

/**
 * The mass of a box (Source units) of wood (VPhysics' "wood" surface: 0.5 g/cm³ — but props are mostly hollow, so a quarter of that), at
 * least 1 kg: for a prop made a physics prop whose model has no collision mass.
 */
export function forcedMass(box: THREE.Box3): number {
  const s = box.getSize(new THREE.Vector3());
  const litres = s.x * s.y * s.z * 0.016387; // (cubic inches)
  return Math.max(1, litres * 0.5 * 0.25);
}

interface Entry {
  actor: Actor;
  /** The middle of the box in the model's own frame (scaled), so that the model's origin can be found from the box's. */
  local: THREE.Vector3;
  origin: { offset: THREE.Vector3; yaw: number; pitch: number; roll: number };
}

const euler = new THREE.Euler(0, 0, 0, "YXZ");
const turned = new THREE.Vector3();

/** A body of something other than a scene prop (a map's physics prop): where it starts, and how its model follows it and goes back. */
export interface OtherBody {
  center: THREE.Vector3;
  quaternion: THREE.Quaternion;
  half: THREE.Vector3;
  /** Its model's collision (its .phy) for its mass. */
  model: string;
  move: (center: THREE.Vector3, q: THREE.Quaternion) => void;
  restore: () => void;
}

export class PropSim {
  readonly world = new PropWorld();
  private readonly entries = new Map<PropBody, Entry>();
  private readonly others = new Map<PropBody, OtherBody>();

  /**
   * The world for the props among `actors` (those that have collision), and `others` (a map's physics props); `ground`: what is under a
   * point, with a map (see PropWorld.ground).
   */
  static async start(actors: Actor[], floor: number, others: OtherBody[] = [], ground: PropWorld["ground"] = null): Promise<PropSim> {
    const sim = new PropSim();
    sim.world.floor = floor;
    sim.world.ground = ground;
    const cache = new Map<string, Promise<{ mass: number; ragdoll: boolean }>>();
    // (a collision of jointed parts is a ragdoll: a character's, an NPC's or a Left 4 Dead survivor's, which the game never makes a
    // prop_physics; it stands where it is and the player bumps into it, as into an NPC)
    const physicsOf = (path: string) => {
      let m = cache.get(path);
      if (!m) {
        m = modelPhysics(path)
          .then((p) => ({ mass: p.solids.reduce((t, s) => t + Math.max(0, s.mass), 0), ragdoll: p.solids.length > 1 && p.joints.length > 0 }))
          .catch(() => ({ mass: 0, ragdoll: false }));
        cache.set(path, m);
      }
      return m;
    };
    const massOf = async (path: string) => (await physicsOf(path)).mass;
    for (const actor of actors) {
      if (!actor.sourceBind || !actor.modelPath || actor.physics === false) continue;
      const box = actor.modelBox;
      if (box.isEmpty()) continue;
      const forced = actor.physics === true;
      // the Engineer's buildings are solid boxes that nothing moves (CBaseObject: SOLID_BBOX, MOVETYPE_NONE); a blueprint being placed is
      // not solid at all
      const buildable = /^models\/buildables\//i.test(actor.modelPath);
      if (buildable && /_blueprint\.mdl$/i.test(actor.modelPath) && !forced) continue;
      const phys = await physicsOf(actor.modelPath);
      let mass = phys.mass;
      const standing = !forced && (phys.ragdoll || buildable);
      if (buildable && !forced && mass <= 0) mass = forcedMass(box);
      // (made a physics prop by hand: one its model gives no mass weighs as much as its box of wood would, and none is too heavy to move)
      if (forced) mass = Math.min(mass > 0 ? mass : forcedMass(box), IMMOVABLE_MASS);
      if (mass <= 0) continue;
      const local = box.getCenter(new THREE.Vector3());
      const q = new THREE.Quaternion().setFromEuler(euler.set(actor.pitch, actor.yaw, actor.roll, "YXZ"));
      const center = local.clone().applyQuaternion(q).add(actor.offset);
      const body = sim.world.add({ center, quaternion: q, half: box.getSize(new THREE.Vector3()).multiplyScalar(0.5), mass: Math.min(mass, 5000), fixed: standing || (!forced && mass > IMMOVABLE_MASS), data: actor });
      sim.entries.set(body, { actor, local, origin: { offset: actor.offset.clone(), yaw: actor.yaw, pitch: actor.pitch, roll: actor.roll } });
    }
    for (const o of others) {
      const mass = await massOf(o.model);
      if (mass <= 0) continue;
      const body = sim.world.add({ center: o.center, quaternion: o.quaternion, half: o.half, mass: Math.min(mass, 5000), fixed: mass > IMMOVABLE_MASS, data: o });
      sim.others.set(body, o);
    }
    return sim;
  }

  get size() { return this.entries.size + this.others.size; }

  /** Advances the world and moves the models of the bodies that moved. */
  step(dt: number) {
    this.world.step(dt);
    for (const body of this.world.consumeMoved()) {
      const other = this.others.get(body);
      if (other) { other.move(body.p, body.q); continue; }
      const entry = this.entries.get(body);
      if (!entry) continue;
      euler.setFromQuaternion(body.q, "YXZ");
      turned.copy(entry.local).applyQuaternion(body.q);
      entry.actor.setPlacement(body.p.x - turned.x, body.p.y - turned.y, body.p.z - turned.z, euler.y);
      entry.actor.setTilt(euler.x, euler.z);
    }
  }

  /** Puts every prop back where the artist put it. */
  restore() {
    for (const o of this.others.values()) o.restore();
    for (const { actor, origin } of this.entries.values()) {
      actor.setPlacement(origin.offset.x, origin.offset.y, origin.offset.z, origin.yaw);
      actor.setTilt(origin.pitch, origin.roll);
    }
  }
}
