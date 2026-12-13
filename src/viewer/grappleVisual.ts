/**
 * What the Grappling Hook shows (C_TFProjectile_GrapplingHook, c_tf_projectile_arrow.cpp): its hook, models/weapons/c_models/c_grapple_proj,
 * flying along its way, then stuck facing into the surface it struck (CheckSkyboxImpact's VectorAngles(-normal)) or riding the character it
 * is in; and its cable, a C_RopeKeyframe of two nodes (so a straight line) two units wide from the weapon's muzzle to the hook, its
 * material cable/cable_red or cable/cable_blue by the team.
 */
import * as THREE from "three";
import { SOURCE_TO_VIEWER } from "./animator";
import { projectileModel, projectileRotation } from "./particles/projectiles";
import type { ShellLoader } from "./particles/weapons";
import type { SourceMaterials } from "./sourceMaterials";
import { RopeLights, type LightPicture } from "./ropeLights";

const VIEWER_TO_SOURCE = SOURCE_TO_VIEWER.clone().invert();
export const GRAPPLE_HOOK_MODEL = "models/weapons/c_models/c_grapple_proj/c_grapple_proj.mdl";
/** C_RopeKeyframe::Create's width for the hook's cable, and the keyframe rope's texture scale. */
const CABLE_WIDTH = 2;
const TEXTURE_SCALE = 4;

const vertexShader = /* glsl */ `
attribute float side;
uniform vec3 uStart;
uniform vec3 uEnd;
uniform float uWidth;
varying vec2 vUv;
void main() {
  vec3 along = uEnd - uStart;
  vec3 world = mix(uStart, uEnd, uv.y);
  vec3 toEye = normalize(cameraPosition - world);
  vec3 across = cross(normalize(along), toEye);
  float l = length(across);
  across = l > 1e-5 ? across / l : vec3(0.0, 1.0, 0.0);
  world += across * side * uWidth * 0.5;
  vUv = vec2(uv.x, uv.y * length(along));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const fragmentShader = /* glsl */ `
uniform sampler2D tBase;
uniform float uHasBase;
uniform float uTexScale;
varying vec2 vUv;
void main() {
  // (the rope's texture along it: 4 / TextureScale texels an inch, over the texture's height)
  vec4 tex = uHasBase > 0.5 ? texture2D(tBase, vec2(vUv.x, vUv.y * uTexScale)) : vec4(0.15, 0.15, 0.15, 1.0);
  if (tex.a < 0.5) discard;
  gl_FragColor = vec4(tex.rgb, 1.0);
  #include <colorspace_fragment>
}`;

export class GrappleVisual {
  readonly group = new THREE.Group();
  /** The hook in the game's axes (the projectiles' models are made in them). */
  private readonly sourceSpace = new THREE.Group();
  private hook: THREE.Object3D | null = null;
  private readonly cable: THREE.Mesh;
  private readonly cableMaterial: THREE.ShaderMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private loading: Promise<void> | null = null;
  private team = -1;
  private disposed = false;
  /**
   * The holiday lights on the cable, as on every rope of the map (c_rope.cpp: at Christmas, and in Pyrovision, a light at each point it is
   * drawn through: its 5 nodes, C_RopeKeyframe::Create's numSegments, and rope_subdiv's 2 points between each two).
   */
  private readonly lights: RopeLights;
  private lightStyle: 0 | 1 | null = null;
  private readonly exposure = { value: 1 };
  private static readonly LIGHT_POINTS = 5 + 4 * 2;
  /** The lights the cable carries (style 0 bulbs, 1 Pyrovision's fluff; null none), and their pictures. */
  setLights(style: 0 | 1 | null, bulb: LightPicture | null, fluff: LightPicture | null) {
    this.lightStyle = style;
    this.lights.setPictures(bulb, fluff);
  }
  /** The view's exposure (the lights are drawn as bright as the map's). */
  setExposure(value: number) { this.exposure.value = value; }

  constructor() {
    this.group.name = "Grappling hook";
    this.sourceSpace.matrixAutoUpdate = false;
    this.sourceSpace.matrix.copy(SOURCE_TO_VIEWER);
    this.group.add(this.sourceSpace);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(new Array(12).fill(0), 3));
    geo.setAttribute("side", new THREE.Float32BufferAttribute([-1, 1, -1, 1], 1));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.geometries.push(geo);
    this.cableMaterial = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, side: THREE.DoubleSide,
      uniforms: { uStart: { value: new THREE.Vector3() }, uEnd: { value: new THREE.Vector3() }, uWidth: { value: CABLE_WIDTH }, tBase: { value: null }, uHasBase: { value: 0 }, uTexScale: { value: 4 / TEXTURE_SCALE / 32 } },
    });
    this.cable = new THREE.Mesh(geo, this.cableMaterial);
    this.cable.frustumCulled = false;
    this.cable.visible = false;
    this.group.add(this.cable);
    this.lights = new RopeLights([{ points: Array.from({ length: GrappleVisual.LIGHT_POINTS }, () => [0, 0, 0] as [number, number, number]), perNode: 2 }], null, this.exposure);
    this.group.add(this.lights.mesh);
    this.group.visible = false;
  }

  /**
   * Its model and cable for a team (0 RED, 1 BLU): the hook from the game's files, the cable's texture from `cable` (null: a dark line).
   */
  prepare(team: number, load: ShellLoader, materials: SourceMaterials, cable: (name: string) => Promise<{ texture: THREE.Texture | null; height: number } | null>): Promise<void> {
    if (team === this.team && this.loading) return this.loading;
    this.team = team;
    this.loading = (async () => {
      const [model, picture] = await Promise.all([
        projectileModel(GRAPPLE_HOOK_MODEL, team, load, materials, this.geometries).catch(() => null),
        cable(team === 1 ? "cable/cable_blue" : "cable/cable_red").catch(() => null),
      ]);
      if (this.disposed || team !== this.team) return;
      if (this.hook) this.sourceSpace.remove(this.hook);
      this.hook = model;
      if (model) { model.visible = false; this.sourceSpace.add(model); }
      this.cableMaterial.uniforms.tBase.value = picture?.texture ?? null;
      this.cableMaterial.uniforms.uHasBase.value = picture?.texture ? 1 : 0;
      this.cableMaterial.uniforms.uTexScale.value = 4 / TEXTURE_SCALE / Math.max(1, picture?.height ?? 32);
    })();
    return this.loading;
  }

  /** Where the hook is this frame (view space: its place, its way, the surface's normal it is stuck in) and the muzzle; null: no hook. */
  show(hook: { at: THREE.Vector3; dir: THREE.Vector3; normal: THREE.Vector3 | null } | null, muzzle: THREE.Vector3 | null) {
    this.group.visible = !!hook;
    if (!hook) return;
    if (this.hook) {
      const at = hook.at.clone().applyMatrix4(VIEWER_TO_SOURCE);
      // (stuck in the world it faces into it; flying, or in a character, along its way)
      const facing = (hook.normal ? hook.normal.clone().negate() : hook.dir.clone()).transformDirection(VIEWER_TO_SOURCE);
      this.hook.position.copy(at);
      this.hook.quaternion.copy(projectileRotation(facing));
      this.hook.visible = true;
    }
    this.cable.visible = !!muzzle;
    if (muzzle) {
      this.cableMaterial.uniforms.uStart.value.copy(muzzle);
      this.cableMaterial.uniforms.uEnd.value.copy(hook.at);
      const n = GrappleVisual.LIGHT_POINTS;
      this.lights.setPoints(Array.from({ length: n }, (_, i) => muzzle.clone().lerp(hook.at, i / (n - 1)).toArray() as [number, number, number]));
    }
    this.lights.update(muzzle ? this.lightStyle : null, muzzle ?? hook.at, performance.now() / 1000);
  }

  dispose() {
    this.disposed = true;
    this.group.removeFromParent();
    for (const g of this.geometries) g.dispose();
    this.cableMaterial.dispose();
    this.lights.dispose();
  }
}
