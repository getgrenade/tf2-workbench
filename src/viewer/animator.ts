import * as THREE from "three";
import type { BoneData, ClipData } from "./payload";

/** Source space (x forward, y left, z up) to viewer space (x left, y up, z forward). */
export const SOURCE_TO_VIEWER = new THREE.Matrix4().set(
  0, 1, 0, 0,
  0, 0, 1, 0,
  1, 0, 0, 0,
  0, 0, 0, 1,
);

const _dq = new THREE.Quaternion();
const _identity = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _local = new THREE.Matrix4();

/** Bone hierarchy with bind matrices; computes bone-to-world matrices (Source space) from poses. */
export class Rig {
  readonly parents: number[];
  /** World -> bone at bind time (the skeleton's inverse bind matrices). */
  readonly poseToBone: THREE.Matrix4[];
  /** Bone -> world in the bind pose (inverse of `poseToBone`). */
  readonly bindWorld: THREE.Matrix4[];
  /** Current bone -> world. */
  readonly boneWorld: THREE.Matrix4[];

  constructor(bones: BoneData[]) {
    this.parents = bones.map((b) => b.parent);
    this.poseToBone = bones.map((b) => {
      const m = b.poseToBone;
      return new THREE.Matrix4().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
    });
    this.bindWorld = this.poseToBone.map((m) => m.clone().invert());
    this.boneWorld = this.bindWorld.map((m) => m.clone());
  }

  setBindPose() {
    this.boneWorld.forEach((m, i) => m.copy(this.bindWorld[i]));
  }

  /**
   * Poses the rig from a clip at fractional `frame`, interpolating positions linearly and
   * orientations spherically (the engine interpolates between frames the same way).
   */
  /**
   * `overlay`: a gesture's movement on top (a delta clip, see `deltaClip`: each bone's turn and move from the gesture's first frame), at
   * its frame and weight: the flinch of a hit over whatever the character is playing, as the game's gesture slot layers it.
   */
  poseFromClip(clip: ClipData, frame: number, overlay?: { clip: ClipData; frame: number; weight: number } | null) {
    const last = clip.frames - 1;
    const f = Math.min(Math.max(frame, 0), last);
    const i0 = Math.floor(f);
    const i1 = Math.min(i0 + 1, last);
    const s = f - i0;
    const nb = clip.numBones;
    if (nb !== this.boneWorld.length) return; // clip was baked for a different skeleton
    for (let b = 0; b < nb; b++) {
      const a = (i0 * nb + b) * 3;
      const c = (i1 * nb + b) * 3;
      _p.set(
        clip.pos[a] + (clip.pos[c] - clip.pos[a]) * s,
        clip.pos[a + 1] + (clip.pos[c + 1] - clip.pos[a + 1]) * s,
        clip.pos[a + 2] + (clip.pos[c + 2] - clip.pos[a + 2]) * s,
      );
      const qa = (i0 * nb + b) * 4;
      const qc = (i1 * nb + b) * 4;
      _q.set(clip.quat[qa], clip.quat[qa + 1], clip.quat[qa + 2], clip.quat[qa + 3]);
      if (s > 0 && i1 !== i0) {
        _qb.set(clip.quat[qc], clip.quat[qc + 1], clip.quat[qc + 2], clip.quat[qc + 3]);
        _q.slerp(_qb, s);
      }
      if (overlay && overlay.clip.numBones === nb && overlay.weight > 0) {
        const o = overlay.clip, of = Math.min(Math.max(overlay.frame, 0), o.frames - 1), o0 = Math.floor(of), o1 = Math.min(o0 + 1, o.frames - 1), os = of - o0;
        const pa = (o0 * nb + b) * 3, pc = (o1 * nb + b) * 3, w = overlay.weight;
        _p.x += (o.pos[pa] + (o.pos[pc] - o.pos[pa]) * os) * w;
        _p.y += (o.pos[pa + 1] + (o.pos[pc + 1] - o.pos[pa + 1]) * os) * w;
        _p.z += (o.pos[pa + 2] + (o.pos[pc + 2] - o.pos[pa + 2]) * os) * w;
        const qa2 = (o0 * nb + b) * 4, qc2 = (o1 * nb + b) * 4;
        _dq.set(o.quat[qa2], o.quat[qa2 + 1], o.quat[qa2 + 2], o.quat[qa2 + 3]);
        if (os > 0 && o1 !== o0) _dq.slerp(_qb.set(o.quat[qc2], o.quat[qc2 + 1], o.quat[qc2 + 2], o.quat[qc2 + 3]), os);
        if (w < 1) _dq.slerp(_identity, 1 - w);
        _q.multiply(_dq);
      }
      if (clip.scale) _one.set(clip.scale[a] + (clip.scale[c] - clip.scale[a]) * s, clip.scale[a+1] + (clip.scale[c+1] - clip.scale[a+1]) * s, clip.scale[a+2] + (clip.scale[c+2] - clip.scale[a+2]) * s);
      else _one.set(1, 1, 1);
      _local.compose(_p, _q, _one);
      const parent = this.parents[b];
      if (parent < 0) this.boneWorld[b].copy(_local);
      else this.boneWorld[b].multiplyMatrices(this.boneWorld[parent], _local);
    }
  }
}

/** Playback state for a baked clip. */
export class Playback {
  clip: ClipData | null = null;
  /** Seconds since the start of the clip (before speed scaling). */
  time = 0;
  playing = true;
  speed = 1;
  /** Restart non-looping sequences when they finish. */
  loopAll = true;

  /** Current frame (fractional). */
  frame(): number {
    const c = this.clip;
    if (!c || c.frames <= 1) return 0;
    const span = c.frames - 1;
    const f = this.time * c.fps;
    if (c.looping || this.loopAll) return ((f % span) + span) % span;
    return Math.min(Math.max(f, 0), span);
  }

  setFrame(frame: number) {
    if (this.clip) this.time = frame / this.clip.fps;
  }

  advance(dt: number) {
    if (this.clip && this.playing) this.time += dt * this.speed;
  }
}

/**
 * A gesture as the movement it adds (a delta clip): each frame's bones turned and moved from where its first frame has them. Played over
 * another pose (Rig.poseFromClip's overlay), it moves that pose as the gesture moves from its start, whatever it was baked over.
 */
export function deltaClip(clip: ClipData): ClipData {
  const nb = clip.numBones, pos = new Float32Array(clip.pos.length), quat = new Float32Array(clip.quat.length);
  const q0 = new THREE.Quaternion(), q = new THREE.Quaternion();
  for (let f = 0; f < clip.frames; f++) for (let b = 0; b < nb; b++) {
    const p = (f * nb + b) * 3, p0 = b * 3;
    for (let k = 0; k < 3; k++) pos[p + k] = clip.pos[p + k] - clip.pos[p0 + k];
    const r = (f * nb + b) * 4, r0 = b * 4;
    q0.set(clip.quat[r0], clip.quat[r0 + 1], clip.quat[r0 + 2], clip.quat[r0 + 3]).invert();
    q.set(clip.quat[r], clip.quat[r + 1], clip.quat[r + 2], clip.quat[r + 3]);
    q0.multiply(q).toArray(quat, r);
  }
  return { fps: clip.fps, looping: false, frames: clip.frames, numBones: nb, pos, quat };
}
