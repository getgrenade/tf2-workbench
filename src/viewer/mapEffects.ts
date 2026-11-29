/**
 * A map's moving and glowing bits the game draws besides its brushes and models: its rotating brushes (func_rotating), its sprites
 * (env_sprite: the glow around a lamp) and its spotlights' beams (point_spotlight), as the game draws them (bmodels.cpp, c_sprite.cpp,
 * point_spotlight.cpp and view_beams.cpp of the Source SDK). All in the map's own units and axes (z up).
 */
import * as THREE from "three";

type V3 = [number, number, number];

export interface MapSpinJson { origin: V3; axis: V3; speed: number }
export interface MapSpriteJson { origin: V3; material: string; scale: number; color: V3; alpha: number; mode: number; fx: number; proxy: number; sky: boolean; spin: number | null }
export interface MapBeamJson { origin: V3; dir: V3; width: number; length: number; color: V3; sky: boolean; spin: number | null }

/**
 * A sprite's picture: its texture, its size (texels, the size the game measures a sprite by) and how its material blends ($additive:
 * added to what is behind, whatever the entity's render mode says).
 */
export interface SpritePicture { texture: THREE.Texture; width: number; height: number; additive: boolean }

// kRenderGlow, kRenderTransAdd, kRenderWorldGlow; kRenderFxNoDissipation
const GLOW = 3, ADD = 5, WORLD_GLOW = 9, NO_DISSIPATION = 14;
/** The beam of a spotlight and the glow where it starts (point_spotlight.cpp SpotlightCreate). */
const BEAM_MATERIAL = "sprites/glow_test02";
const HALO_MATERIAL = "sprites/light_glow03";
const BEAM_BRIGHTNESS = 64 / 255;
const HALO_SCALE = 60;
/** How far from a glow the eye may be at full brightness (StandardGlowBlend); beyond, it fades with the square of the distance. */
const GLOW_DISTANCE = 1200;
/** How many glows are looked for (whether something hides them) each frame. */
const VISIBILITY_PER_FRAME = 8;
/** How fast a glow fades in or out as it is hidden or shown (the game's visibility queries come a frame or so late; per second). */
const VISIBILITY_RATE = 12;

const spriteVertex = /* glsl */ `
  attribute vec2 corner;
  uniform vec2 uHalf;
  uniform float uScreenScale;
  varying vec2 vUv;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // (the map's units in the view's)
    float k = length(modelViewMatrix[0].xyz);
    // a glow (not a world glow) is as big on screen wherever it is: its size grows with the distance (StandardGlowBlend, 200 units)
    float s = uScreenScale > 0.0 ? uScreenScale * max(-mv.z / k, 1.0) / 200.0 : 1.0;
    // (facing the view: vp_parallel)
    mv.xy += corner * uHalf * s * k;
    vUv = vec2(corner.x * 0.5 + 0.5, 0.5 - corner.y * 0.5);
    gl_Position = projectionMatrix * mv;
  }`;

const spriteFragment = /* glsl */ `
  uniform sampler2D tBase;
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform float uExposure;
  uniform bool uAdditive;
  varying vec2 vUv;
  void main() {
    vec4 t = texture2D(tBase, vUv);
    gl_FragColor = uAdditive ? vec4(t.rgb * uColor * uExposure, 1.0) : vec4(t.rgb * uColor * uExposure, t.a * uAlpha);
    #include <colorspace_fragment>
  }`;

const beamVertex = /* glsl */ `
  attribute float along;
  attribute float side;
  uniform vec3 uStart;
  uniform vec3 uDir;
  uniform float uLength;
  uniform float uWidth;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    float k = length(modelViewMatrix[0].xyz);
    vec4 mv = modelViewMatrix * vec4(uStart + uDir * uLength * along, 1.0);
    vec3 dir = (modelViewMatrix * vec4(uDir, 0.0)).xyz;
    // a ribbon facing the eye along the beam (CBeamSegDraw)
    vec3 across = cross(dir, -mv.xyz);
    mv.xyz += normalize(across) * side * uWidth * 0.5 * k;
    vUv = vec2(side * 0.5 + 0.5, along);
    // (shaded out: full where it starts, nothing at its end, between its two points)
    vFade = 1.0 - along;
    gl_Position = projectionMatrix * mv;
  }`;

const beamFragment = /* glsl */ `
  uniform sampler2D tBase;
  uniform vec3 uColor;
  uniform float uExposure;
  varying vec2 vUv;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(texture2D(tBase, vUv).rgb * uColor * vFade * uExposure, 1.0);
    #include <colorspace_fragment>
  }`;

const linear = (c: V3): THREE.Vector3 => new THREE.Vector3(...c.map((v) => Math.pow(v, 2.2)));

interface Spin { group: THREE.Group; origin: THREE.Vector3; axis: THREE.Vector3; speed: number }
interface Glow {
  mesh: THREE.Mesh; material: THREE.ShaderMaterial; origin: THREE.Vector3; spin: number | null; sky: boolean;
  color: THREE.Vector3; alpha: number; mode: number; fx: number; proxy: number; visible: number; target: number;
}
interface Beam {
  mesh: THREE.Mesh; material: THREE.ShaderMaterial; origin: THREE.Vector3; dir: THREE.Vector3; width: number; color: THREE.Vector3;
  spin: number | null; sky: boolean; halo: Glow | null;
}

export class MapEffects {
  private readonly spins: Spin[] = [];
  private readonly glows: Glow[] = [];
  private readonly beams: Beam[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.ShaderMaterial[] = [];
  private next = 0;

  /**
   * `world` and `skybox`: the groups (map units) they go in; `exposure`: the map's exposure uniform; `hidden(from, to)`: whether
   * something solid stands between two points of the map (its units).
   */
  constructor(
    private readonly world: THREE.Object3D,
    private readonly skybox: THREE.Object3D,
    private readonly exposure: { value: number },
    private readonly hidden: (from: THREE.Vector3, to: THREE.Vector3) => boolean,
  ) {}

  /** The rotating brushes: a group each, turning around its origin (what goes in it turns with it). */
  setSpins(spins: MapSpinJson[]) {
    for (const s of spins) {
      const group = new THREE.Group();
      group.matrixAutoUpdate = false;
      this.world.add(group);
      this.spins.push({ group, origin: new THREE.Vector3(...s.origin), axis: new THREE.Vector3(...s.axis).normalize(), speed: s.speed });
    }
  }

  /** The group of a rotating brush (null: none). */
  spinGroup(n: number | null | undefined): THREE.Group | null {
    return n == null ? null : this.spins[n]?.group ?? null;
  }

  /** The sprites and the beams, once their pictures are read (`picture`: a material's base texture, null when it has none). */
  async load(sprites: MapSpriteJson[], beams: MapBeamJson[], picture: (material: string) => Promise<SpritePicture | null>) {
    const pictures = new Map<string, Promise<SpritePicture | null>>();
    const get = (m: string) => {
      const key = m.replace(/^materials\//, "").replace(/\.vmt$/, "");
      let p = pictures.get(key);
      if (!p) pictures.set(key, (p = picture(key).catch(() => null)));
      return p;
    };
    for (const s of sprites) {
      const pic = await get(s.material);
      if (!pic) continue;
      this.glows.push(this.glow(pic, s.origin, linear(s.color), s.alpha, s.mode, s.fx, s.proxy, s.sky, s.spin, s.scale));
    }
    const beamPic = beams.length ? await get(BEAM_MATERIAL) : null;
    const haloPic = beams.length ? await get(HALO_MATERIAL) : null;
    if (!beamPic) return;
    for (const b of beams) {
      const geo = new THREE.BufferGeometry();
      // (two points along it, each with its two sides)
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
      geo.setAttribute("along", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 1]), 1));
      geo.setAttribute("side", new THREE.BufferAttribute(new Float32Array([-1, 1, -1, 1]), 1));
      geo.setIndex([0, 2, 1, 1, 2, 3]);
      this.geometries.push(geo);
      const color = linear(b.color).multiplyScalar(BEAM_BRIGHTNESS);
      const material = new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: {
          tBase: { value: beamPic.texture },
          uColor: { value: color.clone() },
          uExposure: this.exposure,
          // (from its origin to twice its length, shaded out to nothing at the end: CPointSpotlight's efficient beam)
          uStart: { value: new THREE.Vector3(...b.origin) },
          uDir: { value: new THREE.Vector3(...b.dir).normalize() },
          uLength: { value: 2 * b.length },
          uWidth: { value: b.width },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.materials.push(material);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      (b.sky ? this.skybox : this.spinGroup(b.spin) ?? this.world).add(mesh);
      // (its size in the map, set each frame: DrawHalo)
      const halo = haloPic && !b.sky ? this.glow(haloPic, b.origin, linear(b.color), 1, WORLD_GLOW, 0, 2, false, b.spin, 1) : null;
      if (halo) this.glows.push(halo);
      this.beams.push({ mesh, material, origin: new THREE.Vector3(...b.origin), dir: new THREE.Vector3(...b.dir).normalize(), width: b.width, color, spin: b.spin, sky: b.sky, halo });
    }
  }

  private glow(pic: SpritePicture, origin: V3, color: THREE.Vector3, alpha: number, mode: number, fx: number, proxy: number, sky: boolean, spin: number | null, scale: number): Glow {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([...origin, ...origin, ...origin, ...origin]), 3));
    geo.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2));
    geo.setIndex([0, 1, 2, 2, 1, 3]);
    this.geometries.push(geo);
    const glowing = mode === GLOW || mode === WORLD_GLOW;
    const additive = glowing || mode === ADD || pic.additive;
    const material = new THREE.ShaderMaterial({
      vertexShader: spriteVertex,
      fragmentShader: spriteFragment,
      uniforms: {
        tBase: { value: pic.texture },
        uColor: { value: color.clone() },
        uAlpha: { value: alpha },
        uExposure: this.exposure,
        uAdditive: { value: additive },
        // (half its size: its picture's, times its scale)
        uHalf: { value: new THREE.Vector2(pic.width / 2 * scale, pic.height / 2 * scale) },
        uScreenScale: { value: mode === GLOW ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      // (a glow is drawn over what is in front of it, faded by how much of it is seen: its own test below)
      depthTest: !glowing,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    this.materials.push(material);
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    (sky ? this.skybox : this.spinGroup(spin) ?? this.world).add(mesh);
    return { mesh, material, origin: new THREE.Vector3(...origin), spin, sky, color, alpha, mode, fx, proxy, visible: 0, target: 1 };
  }

  private readonly at = new THREE.Vector3();
  private readonly dirNow = new THREE.Vector3();
  private readonly toEye = new THREE.Vector3();

  /** Every frame: the brushes turned to the time `t` (seconds), the glows and beams faded for the eye (`eye`: map units; dt seconds). */
  tick(t: number, dt: number, eye: THREE.Vector3) {
    for (const s of this.spins) {
      const q = new THREE.Matrix4().makeRotationAxis(s.axis, THREE.MathUtils.degToRad(s.speed * t));
      s.group.matrix.makeTranslation(s.origin.x, s.origin.y, s.origin.z).multiply(q).multiply(new THREE.Matrix4().makeTranslation(-s.origin.x, -s.origin.y, -s.origin.z));
      s.group.updateMatrixWorld(true);
    }
    // (where a thing on a rotating brush is now)
    const place = (p: THREE.Vector3, spin: number | null, out: THREE.Vector3) => {
      out.copy(p);
      const s = spin == null ? null : this.spins[spin];
      if (s) out.applyMatrix4(s.group.matrix);
      return out;
    };
    // whether something hides a few glows each frame (as the game asks how much of a small spot around one is seen)
    for (let k = 0; k < Math.min(VISIBILITY_PER_FRAME, this.glows.length); k++) {
      const g = this.glows[this.next++ % this.glows.length];
      if (g.sky) { g.target = 1; continue; }
      place(g.origin, g.spin, this.at);
      const d = this.at.distanceTo(eye);
      // (stopping short of it: the lamp around a lamp's glow does not hide it)
      const margin = Math.max(g.proxy * 2, 8);
      g.target = d <= margin ? 1 : this.hidden(eye, this.toEye.copy(this.at).sub(eye).multiplyScalar((d - margin) / d).add(eye)) ? 0 : 1;
    }
    const step = Math.min(1, dt * VISIBILITY_RATE);
    for (const g of this.glows) {
      g.visible += (g.target - g.visible) * step;
      if (!(g.mode === GLOW || g.mode === WORLD_GLOW)) continue;
      // (StandardGlowBlend: seen, and full within 1200 units, fading beyond)
      const d = place(g.origin, g.spin, this.at).distanceTo(eye);
      const fade = g.fx === NO_DISSIPATION || g.sky ? 1 : Math.min(1, (GLOW_DISTANCE * GLOW_DISTANCE) / Math.max(d * d, 1));
      const blend = g.visible * fade * (g.fx === NO_DISSIPATION ? g.alpha : 1);
      (g.material.uniforms.uColor.value as THREE.Vector3).copy(g.color).multiplyScalar(blend);
      g.mesh.visible = blend > 0.001;
    }
    for (const b of this.beams) {
      const start = place(b.origin, b.spin, this.at);
      this.dirNow.copy(b.dir);
      const s = b.spin == null ? null : this.spins[b.spin];
      if (s) this.dirNow.transformDirection(s.group.matrix);
      // how near the eye is to its line: it fades out as the eye comes into it (DrawBeamWithHalo)
      this.toEye.copy(eye).sub(start);
      const along = this.toEye.dot(this.dirNow);
      const distToLine = Math.sqrt(Math.max(0, this.toEye.lengthSq() - along * along));
      const threshold = b.width * 4;
      const dotScale = distToLine < threshold ? THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(distToLine, threshold, b.width, 1, 0), 0, 1) : 1;
      // (its material's lampbeam proxy: faint seen from above or below, $alpha = 1 - |z| toward it)
      const lampbeam = this.toEye.lengthSq() > 0 ? 1 - Math.abs(this.toEye.z) / this.toEye.length() : 1;
      (b.material.uniforms.uColor.value as THREE.Vector3).copy(b.color).multiplyScalar(dotScale * lampbeam);
      if (!b.halo) continue;
      // its halo: as bright as the eye looks into the beam, bigger nearer its line
      const facing = this.toEye.lengthSq() > 0 ? along / this.toEye.length() : 0;
      const fade = facing < 0 ? 0 : facing * 2;
      const colorFade = THREE.MathUtils.clamp(fade * fade, 0, 1);
      const scale = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(distToLine, threshold, b.width * 0.5, 1, 2), 1, 2) * HALO_SCALE;
      const h = b.halo;
      (h.material.uniforms.uColor.value as THREE.Vector3).copy(h.color).multiplyScalar(colorFade * h.visible);
      (h.material.uniforms.uHalf.value as THREE.Vector2).set(scale, scale);
      h.mesh.visible = colorFade * h.visible > 0.001;
    }
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
