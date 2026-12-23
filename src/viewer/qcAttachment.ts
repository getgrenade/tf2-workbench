/**
 * A model's `$attachment` as a QC writes it, and the frame it puts on its bone: what the QC attachment finder makes.
 *
 * `$attachment "<name>" "<bone>" <x> <y> <z> [rotate <pitch> <yaw> <roll>]`: studiomdl reads the offset in the bone's space (Source
 * axes) and `rotate`'s three numbers as a QAngle (degrees), turned into the attachment's axes by AngleMatrix: yaw about Z, then pitch about
 * Y, then roll about X (the matrix Rz(yaw) * Ry(pitch) * Rx(roll)). The game reads the result as the model's mstudioattachment_t local.
 */
import * as THREE from "three";

export type Vec3 = [number, number, number];

/** A number as a QC holds it: two decimals at most, no trailing zeros, no -0. */
export function qcNumber(n: number): string {
  if (!Number.isFinite(n) || Math.abs(n) < 0.005) return "0";
  return n.toFixed(2).replace(/\.?0+$/, "");
}

/** The `$attachment` line of an attachment (its rotation left off when there is none). Names with quotes in them are not QC names. */
export function qcAttachmentLine(name: string, bone: string, position: Vec3, rotation: Vec3): string {
  const clean = (s: string) => s.trim().replace(/"/g, "");
  const line = `$attachment "${clean(name)}" "${clean(bone)}" ${position.map(qcNumber).join(" ")}`;
  const turn = rotation.map(qcNumber);
  return turn.every((n) => n === "0") ? line : `${line} rotate ${turn.join(" ")}`;
}

/**
 * A `$attachment` line read back (pasted, or written by another tool): its name, bone, offset, `rotate` angles and whether it is
 * `absolute` (its offset then in the model's space, not the bone's: studiomdl turns it into the bone's). Null when it is no such line.
 * (`rigid` changes nothing of where it is; `world_align` is reported, as the finder does not place one.)
 */
export function parseQcAttachmentLine(text: string): { name: string; bone: string; position: Vec3; rotation: Vec3; absolute: boolean; worldAlign: boolean } | null {
  const line = text.split(/\r?\n/).map((l) => l.replace(/\/\/.*$/, "").trim()).find((l) => /^\$attachment\b/i.test(l));
  if (!line) return null;
  const words = [...line.slice("$attachment".length).matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
  if (words.length < 5) return null;
  const nums = (from: number) => words.slice(from, from + 3).map(Number);
  const position = nums(2);
  if (position.length < 3 || position.some((n) => !Number.isFinite(n))) return null;
  let rotation: number[] = [0, 0, 0];
  const rest = words.slice(5).map((w) => w.toLowerCase());
  const r = rest.indexOf("rotate");
  if (r >= 0) {
    rotation = words.slice(5 + r + 1, 5 + r + 4).map(Number);
    if (rotation.length < 3 || rotation.some((n) => !Number.isFinite(n))) return null;
  }
  return { name: words[0], bone: words[1], position: position as Vec3, rotation: rotation as Vec3, absolute: rest.includes("absolute"), worldAlign: rest.includes("world_align") };
}

const euler = new THREE.Euler();
/** The turn of a QAngle (pitch, yaw, roll in degrees), as AngleMatrix makes it. */
export function qangleQuaternion(rotation: Vec3, out = new THREE.Quaternion()): THREE.Quaternion {
  const [pitch, yaw, roll] = rotation.map(THREE.MathUtils.degToRad);
  return out.setFromEuler(euler.set(roll, pitch, yaw, "ZYX"));
}

/** The QAngle (pitch, yaw, roll in degrees) of a turn: the other way from qangleQuaternion. */
export function qangleOf(q: THREE.Quaternion): Vec3 {
  const e = euler.setFromQuaternion(q, "ZYX");
  const deg = (r: number) => { const d = THREE.MathUtils.radToDeg(r); return Math.abs(d) < 1e-6 ? 0 : d; };
  return [deg(e.y), deg(e.z), deg(e.x)];
}

/** An attachment's frame on its bone (its mstudioattachment_t local). */
export function attachmentLocal(position: Vec3, rotation: Vec3, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.compose(new THREE.Vector3(...position), qangleQuaternion(rotation), new THREE.Vector3(1, 1, 1));
}

/** The offset and QAngle of an attachment's local frame (an existing attachment read from a model). */
export function attachmentPlace(local: THREE.Matrix4): { position: Vec3; rotation: Vec3 } {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  local.decompose(p, q, s);
  return { position: [p.x, p.y, p.z], rotation: qangleOf(q) };
}
