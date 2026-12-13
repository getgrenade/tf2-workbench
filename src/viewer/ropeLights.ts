import * as THREE from "three";

type V = [number, number, number];

/**
 * The holiday lights on a map's ropes (c_rope.cpp, tf_fx_christmaslights.cpp): at Christmas, and in Pyrovision, every point a rope is
 * drawn through (its nodes and the points between them) carries one. At Christmas a bulb (effects/christmas_bulb, coloured, turned at
 * random), in Pyrovision a puff of fluff (effects/mtp_fluff, its own colours, upright); each `scale` (r_rope_holiday_light_scale, 0.055)
 * of its picture's size. The colours follow one another along the ropes (red, then the game's "yellow", "green" and "blue", which are
 * blue, green and orange); every fifth rope's lights blink, each its own way. Only those within 2000 units of the eye are drawn, and
 * none in the 3D skybox.
 */
export const HOLIDAY_LIGHT_SCALE = 0.055;
const RANGE = 2000;
const COLORS: V[] = [[255, 0, 0], [2, 110, 197], [117, 193, 8], [255, 151, 29]];

export interface LightPicture { texture: THREE.Texture | null; width: number; height: number }

const vertexShader = /* glsl */ `
attribute vec3 center;
attribute vec4 tint;
attribute float roll;
uniform float uSize;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  vUv = uv;
  vTint = tint;
  // (a sprite parallel to the view, turned by its roll; its size in the map's units, as the map is scaled into the view)
  vec4 view = modelViewMatrix * vec4(center, 1.0);
  float scale = length(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
  float c = cos(roll), s = sin(roll);
  vec2 corner = position.xy * uSize * scale;
  view.xy += vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
  gl_Position = projectionMatrix * view;
  if (tint.a <= 0.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}`;
const fragmentShader = /* glsl */ `
uniform sampler2D tBase;
uniform float uExposure;
uniform float uColored;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  vec4 tex = texture2D(tBase, vUv);
  // (UnlitGeneric, $translucent: the bulb takes the light's colour and alpha, $vertexcolor $vertexalpha; the fluff neither)
  vec4 c = uColored > 0.5 ? tex * vTint : vec4(tex.rgb, tex.a * step(0.001, vTint.a));
  gl_FragColor = vec4(c.rgb * uExposure, c.a);
  #include <colorspace_fragment>
}`;

export class RopeLights {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly centers: Float32Array;
  private readonly tints: THREE.InstancedBufferAttribute;
  private readonly rolls: THREE.InstancedBufferAttribute;
  /** Per light: its rope, its number along the rope (the game's sub-ID: node << 8, then its points), its colour. */
  private readonly rope: Int32Array;
  private readonly sub: Int32Array;
  private readonly colorIndex: Uint8Array;
  private style: 0 | 1 | -1 = -1;
  private pictures: [LightPicture | null, LightPicture | null] = [null, null];

  /**
   * `ropes`: each rope's points (map units) and the number of points between two nodes (its nodes are every `perNode + 1`th); `skyOrigin`:
   * the sky_camera's (none: no skybox), whose ropes have none.
   */
  constructor(ropes: { points: V[]; perNode: number }[], skyOrigin: THREE.Vector3 | null, exposure: THREE.IUniform) {
    const centers: number[] = [], rope: number[] = [], sub: number[] = [];
    ropes.forEach((r, i) => {
      r.points.forEach((p, k) => {
        if (skyOrigin && skyOrigin.distanceToSquared(new THREE.Vector3(...p)) < RANGE * RANGE) return;
        const node = Math.floor(k / (r.perNode + 1)), between = k % (r.perNode + 1);
        centers.push(...p);
        rope.push(i);
        sub.push((node << 8) + between);
      });
    });
    const n = rope.length;
    this.centers = Float32Array.from(centers);
    this.rope = Int32Array.from(rope);
    this.sub = Int32Array.from(sub);
    // (the colours one after another, as the lights are made: g_nHolidayLightColor)
    this.colorIndex = Uint8Array.from({ length: n }, (_, i) => i % COLORS.length);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setAttribute("center", new THREE.InstancedBufferAttribute(this.centers, 3));
    this.tints = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.rolls = new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, () => (Math.random() * 2 - 1) * Math.PI), 1);
    geo.setAttribute("tint", this.tints);
    geo.setAttribute("roll", this.rolls);
    geo.instanceCount = n;
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
      uniforms: { tBase: { value: null }, uSize: { value: 1 }, uColored: { value: 1 }, uExposure: exposure },
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  get count() { return this.rope.length; }

  /** Moves the lights (as many as it was made with: a rope that moves, the Grappling Hook's cable), in its own space. */
  setPoints(points: V[]) {
    const attr = this.mesh.geometry.getAttribute("center") as THREE.InstancedBufferAttribute;
    points.slice(0, this.count).forEach((p, i) => this.centers.set(p, i * 3));
    attr.needsUpdate = true;
  }

  /** The pictures of the two kinds (the bulb, the fluff), once they are read. */
  setPictures(bulb: LightPicture | null, fluff: LightPicture | null) {
    this.pictures = [bulb, fluff];
    this.style = -1;
  }

  /**
   * Shows the lights (style 0: Christmas bulbs, 1: Pyrovision's fluff; null: none) for an eye at `eye` (map units) at time `t` (seconds).
   */
  update(style: 0 | 1 | null, eye: THREE.Vector3, t: number) {
    const picture = style === null ? null : this.pictures[style];
    this.mesh.visible = !!picture?.texture && this.count > 0;
    if (!this.mesh.visible || style === null || !picture) return;
    if (style !== this.style) {
      this.style = style;
      this.material.uniforms.tBase.value = picture.texture;
      this.material.uniforms.uSize.value = Math.max(picture.width, picture.height) * HOLIDAY_LIGHT_SCALE;
      this.material.uniforms.uColored.value = style === 0 ? 1 : 0;
      // (the fluff stands upright: vec3_angle)
      for (let i = 0; i < this.count; i++) this.rolls.setX(i, style === 0 ? (Math.random() * 2 - 1) * Math.PI : 0);
      this.rolls.needsUpdate = true;
    }
    const tint = this.tints.array as Float32Array, c = this.centers;
    const range2 = RANGE * RANGE;
    for (let i = 0; i < this.count; i++) {
      const dx = c[i * 3] - eye.x, dy = c[i * 3 + 1] - eye.y, dz = c[i * 3 + 2] - eye.z;
      let a = dx * dx + dy * dy + dz * dz > range2 ? 0 : 1;
      // (every fifth rope blinks: each colour on and off on its own beat, offset along the rope)
      const ci = this.colorIndex[i];
      if (a > 0 && this.rope[i] % 5 === 0) {
        const cycle = (this.sub[i] + Math.floor(t * 2)) % (ci + COLORS.length + 1);
        a = cycle < COLORS.length ? 1 : 64 / 255;
      }
      const col = COLORS[ci];
      tint[i * 4] = Math.pow(col[0] / 255, 2.2);
      tint[i * 4 + 1] = Math.pow(col[1] / 255, 2.2);
      tint[i * 4 + 2] = Math.pow(col[2] / 255, 2.2);
      tint[i * 4 + 3] = a;
    }
    this.tints.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
