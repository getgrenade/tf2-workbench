/**
 * A map's ropes, as the game makes them (Source SDK 2013: c_rope.cpp C_RopeKeyframe, rope_physics.cpp CBaseRopePhysics, simple_physics.cpp
 * CSimplePhysics): from each rope's two ends, its nodes start on the line between them and the rope is simulated for 5 seconds so it sags
 * (ROPE_INITIAL_HANG; 50 steps a second, gravity 1500 down, its springs as long as its length plus slack plus ROPESLACK_FUDGEFACTOR over
 * its links, three passes of the springs a step, the held ends put back), then drawn as BuildRope does: a Catmull-Rom spline through the
 * nodes, `subdiv` points between each two, a strip as wide as the rope facing the view, its texture along it at TextureScale, lit by the
 * light where each node is (ComputeLighting).
 */
import * as THREE from "three";
import type { WorldCollision } from "./worldCollision";

export interface MapRopeJson {
  start: [number, number, number];
  end: [number, number, number] | null;
  endLocked: boolean;
  length: number;
  slack: number;
  width: number;
  textureScale: number;
  subdiv: number;
  segments: number;
  material: string;
  collide: boolean;
  barbed: boolean;
}

type V = [number, number, number];
const ROPE_GRAVITY = -1500;
const ROPESLACK_FUDGEFACTOR = -100;
const TIME_STEP = 1 / 50;
const ENERGY = 0.98;
const SPRING_ITERATIONS = 3;

/** CSimplePhysics / CBaseRopePhysics with the keyframe rope's delegate (gravity, the ends held, the world when it collides). */
export function hangRope(r: MapRopeJson, collision: WorldCollision | null, seconds = 5): V[] {
  const n = Math.max(2, Math.min(10, r.segments));
  const a = r.start, b = r.end ?? r.start;
  const pos: V[] = [], prev: V[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p: V = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    pos.push(p);
    prev.push([...p]);
  }
  // RecomputeSprings: (m_RopeLength + m_Slack + ROPESLACK_FUDGEFACTOR) / (nodes - 1), never under 0
  const spring = Math.max(0, (r.length + r.slack + ROPESLACK_FUDGEFACTOR) / (n - 1));
  const springSq = spring * spring;
  const mul = TIME_STEP * TIME_STEP * 0.5;
  const steps = Math.ceil(seconds / TIME_STEP);
  for (let step = 0; step < steps; step++) {
    for (let i = 0; i < n; i++) {
      const p = pos[i], q = prev[i];
      const was: V = [...p];
      p[0] = p[0] + (p[0] - q[0]) * ENERGY;
      p[1] = p[1] + (p[1] - q[1]) * ENERGY;
      p[2] = p[2] + (p[2] - q[2]) * ENERGY + ROPE_GRAVITY * mul;
      prev[i] = was;
    }
    for (let it = 0; it < SPRING_ITERATIONS; it++) {
      for (let i = 0; i < n - 1; i++) {
        const p1 = pos[i], p2 = pos[i + 1];
        const to: V = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
        const distSq = to[0] * to[0] + to[1] * to[1] + to[2] * to[2];
        // (m_flSpringDistSqr; 0 falls back to the per-node lengths, here the same)
        if (distSq > springSq) {
          const k = 1 - spring / Math.sqrt(distSq);
          for (let c = 0; c < 3; c++) { p1[c] -= to[c] * k * 0.5; p2[c] += to[c] * k * 0.5; }
        }
      }
      // the delegate: the world (a 2 unit box, MASK_SOLID_BRUSHONLY), then the held ends
      if (r.collide && collision) {
        for (let i = 0; i < n; i++) {
          for (let k = 0; k < 10; k++) {
            const tr = collision.trace(prev[i], pos[i], [-2, -2, -2], [2, 2, 2]);
            if (tr.fraction === 1) break;
            if (tr.fraction === 0 || tr.allSolid || tr.startSolid) { pos[i] = [...prev[i]]; break; }
            for (let c = 0; c < 3; c++) pos[i][c] -= (pos[i][c] - prev[i][c]) * 0.3;
            const nrm = tr.normal, dist = nrm[0] * tr.end[0] + nrm[1] * tr.end[1] + nrm[2] * tr.end[2];
            const behind = nrm[0] * pos[i][0] + nrm[1] * pos[i][1] + nrm[2] * pos[i][2] - dist;
            for (let c = 0; c < 3; c++) pos[i][c] += nrm[c] * (-behind + 2.2);
            if (k === 9) pos[i] = [...prev[i]];
          }
        }
      }
      pos[0] = [...a];
      if (r.endLocked) pos[n - 1] = [...b];
    }
  }
  return pos;
}

/** g_RopeSubdivs / g_BarbedSubdivs: the (t, t², t³) of the points between two nodes. */
function subdivs(r: MapRopeJson): V[] {
  if (r.barbed) return [[1.5, 1.5 ** 2, 1.5 ** 3], [-0.5, 0.25, -0.125], [0.5, 0.25, 0.125]];
  const s = Math.min(Math.max(0, r.subdiv), 7);
  return Array.from({ length: s }, (_, i) => { const t = (i + 1) / (s + 1); return [t, t * t, t * t * t] as V; });
}

/** BuildRope's points: each node, then the spline's points toward the next (Catmull_Rom_Spline_Matrix / Catmull_Rom_Eval). */
export function ropePoints(nodes: V[], r: MapRopeJson): V[] {
  const sub = subdivs(r);
  const out: V[] = [];
  const last = nodes.length - 1;
  let prevNode = 0;
  for (let i = 0; i < nodes.length; i++) {
    out.push([...nodes[i]]);
    if (i >= last) continue;
    let next = i + 1, nextNext = i + 2;
    if (next >= nodes.length) next = nextNext = last;
    else if (nextNext >= nodes.length) nextNext = last;
    const p1 = nodes[prevNode], p2 = nodes[i], p3 = nodes[next], p4 = nodes[nextNext];
    const t3 = [0, 1, 2].map((c) => 0.5 * (-p1[c] + 3 * p2[c] - 3 * p3[c] + p4[c]));
    const t2 = [0, 1, 2].map((c) => 0.5 * (2 * p1[c] - 5 * p2[c] + 4 * p3[c] - p4[c]));
    const t1 = [0, 1, 2].map((c) => 0.5 * (-p1[c] + p3[c]));
    for (const t of sub) out.push([0, 1, 2].map((c) => p2[c] + t[0] * t1[c] + t[1] * t2[c] + t[2] * t3[c]) as V);
    prevNode = i;
  }
  return out;
}

const vertexShader = /* glsl */ `
attribute vec3 tangent3;
attribute float side;
attribute vec3 light;
uniform float uWidth;
varying vec2 vUv;
varying vec3 vLight;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 along = normalize(mat3(modelMatrix) * tangent3);
  vec3 toEye = normalize(cameraPosition - world.xyz);
  vec3 across = cross(along, toEye);
  float l = length(across);
  across = l > 1e-5 ? across / l : vec3(0.0, 1.0, 0.0);
  // (the width in the map's units, as the map is scaled into the view)
  float scale = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  world.xyz += across * side * uWidth * 0.5 * scale;
  vUv = uv;
  vLight = light;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const fragmentShader = /* glsl */ `
uniform sampler2D tBase;
uniform float uHasBase;
uniform float uExposure;
varying vec2 vUv;
varying vec3 vLight;
void main() {
  vec4 tex = uHasBase > 0.5 ? texture2D(tBase, vUv) : vec4(0.2, 0.2, 0.2, 1.0);
  if (tex.a < 0.5) discard;
  gl_FragColor = vec4(tex.rgb * vLight * uExposure, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * The mesh of a rope: two vertices a point (either side of it), their texture coordinate along it as BuildRope counts it (4 / TextureScale
 * texels an inch over the rope's whole length, over the texture's height) and the light at it (between the nodes' lights).
 */
export function ropeMesh(r: MapRopeJson, points: V[], nodeLight: V[], material: { texture: THREE.Texture | null; height: number }, exposure: THREE.IUniform): THREE.Mesh {
  const subCount = r.barbed ? 3 : Math.min(Math.max(0, r.subdiv), 7);
  const nodes = nodeLight.length;
  const totalPoints = (nodes - 1) * subCount + 1;
  const total = (4 / r.textureScale) * (r.length + r.slack + ROPESLACK_FUDGEFACTOR);
  const inc = total / totalPoints / Math.max(1, material.height);
  const pos: number[] = [], tan: number[] = [], side: number[] = [], uv: number[] = [], light: number[] = [];
  const idx: number[] = [];
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    // (the light between the nodes, as BuildRope steps it)
    const f = (i / Math.max(1, points.length - 1)) * (nodes - 1), n0 = Math.floor(f), n1 = Math.min(nodes - 1, n0 + 1), k = f - n0;
    const c = [0, 1, 2].map((ch) => nodeLight[n0][ch] * (1 - k) + nodeLight[n1][ch] * k);
    for (const s of [-1, 1]) {
      pos.push(...p); tan.push(...t); side.push(s); uv.push(s < 0 ? 0 : 1, i * inc); light.push(...c);
    }
    if (i > 0) { const o = (i - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("tangent3", new THREE.Float32BufferAttribute(tan, 3));
  geo.setAttribute("side", new THREE.Float32BufferAttribute(side, 1));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("light", new THREE.Float32BufferAttribute(light, 3));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += r.width;
  const mat = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side: THREE.DoubleSide,
    uniforms: { tBase: { value: material.texture }, uHasBase: { value: material.texture ? 1 : 0 }, uWidth: { value: r.width }, uExposure: exposure },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "Rope";
  mesh.frustumCulled = true;
  return mesh;
}
