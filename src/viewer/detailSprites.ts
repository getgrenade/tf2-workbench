import * as THREE from "three";

/** A map's detail sprites as its JSON gives them (see map.rs: `details`). */
export interface DetailSpritesJson {
  material: string;
  /** Each sprite of the sheet: its corners in units (ul.x, ul.y, lr.x, lr.y) and its texture coordinates (ul.x, ul.y, lr.x, lr.y). */
  sprites: number[][];
  /** Offset in the blob of the objects, 16 f32 each (origin, angles, sprite, light, orientation, kind, scale, shape angle, size, -). */
  objects: number;
  count: number;
  /** cl_detailfade and cl_detaildist (or an env_detail_controller's less). */
  fade: number;
  dist: number;
}

const vertexShader = /* glsl */ `
  attribute vec2 corner;
  attribute vec3 iOrigin;
  attribute vec3 iRight;
  attribute vec3 iUp;
  attribute vec4 iRect;
  attribute vec4 iTex;
  attribute vec3 iLight;
  attribute float iMode;
  uniform vec3 uCamPos;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform vec2 uFade;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    // (CDetailModel::DrawTypeSprite: from the upper left corner along its right and up; facing the view as its orientation says)
    vec3 dx = iRight, dy = iUp;
    if (iMode > 1.5) {
      vec3 r = vec3(uCamRight.xy, 0.0);
      dx = length(r) > 1e-4 ? normalize(r) : vec3(1.0, 0.0, 0.0);
      dy = vec3(0.0, 0.0, 1.0);
    } else if (iMode > 0.5) {
      dx = uCamRight;
      dy = uCamUp;
    }
    vec3 p = iOrigin + mix(iRect.x, iRect.z, corner.x) * dx + mix(iRect.y, iRect.w, corner.y) * dy;
    vUv = vec2(mix(iTex.x, iTex.z, corner.x), mix(iTex.y, iTex.w, corner.y));
    // (faded out over the last of their distance, by its square: CDetailObjectSystem's flFalloffFactor)
    vec3 d = iOrigin - uCamPos;
    float sq = dot(d, d);
    float alpha = sq > uFade.x ? clamp(1.0 - (sq - uFade.x) / max(uFade.y - uFade.x, 1.0), 0.0, 1.0) : 1.0;
    vColor = vec4(clamp(iLight, 0.0, 1.0), alpha);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tBase;
  uniform float uExposure;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(tBase, vUv);
    float a = t.a * vColor.a;
    if (a < 0.02) discard;
    gl_FragColor = vec4(t.rgb * vColor.rgb * uExposure, a);
    #include <colorspace_fragment>
  }`;

/** AngleVectors' right and up of game angles (pitch, yaw, roll in degrees). */
function rightUp(p: number, y: number, r: number): [number, number, number, number, number, number] {
  const [sp, cp] = [Math.sin((p * Math.PI) / 180), Math.cos((p * Math.PI) / 180)];
  const [sy, cy] = [Math.sin((y * Math.PI) / 180), Math.cos((y * Math.PI) / 180)];
  const [sr, cr] = [Math.sin((r * Math.PI) / 180), Math.cos((r * Math.PI) / 180)];
  return [-sr * sp * cy + cr * sy, -sr * sp * sy - cr * cy, -sr * cp, cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp];
}

/**
 * A map's detail sprites (CDetailObjectSystem): the grass, flowers and the like its detail.vbsp scattered, from one sheet (its detail
 * material: in Pyroland its replacement, the lollipops and flowers), each lit by the light where it stands, facing the view as its
 * orientation says, fading out toward cl_detaildist. Drawn in the map's own space (its group).
 */
export class DetailSprites {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly inv = new THREE.Matrix4();
  private texBase: Float32Array | null = null;

  constructor(json: DetailSpritesJson, buf: ArrayBuffer, blob: number, exposure: { value: number }, parent: THREE.Object3D) {
    const all = new Float32Array(buf, blob + json.objects, json.count * 16);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute("corner", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const origin: number[] = [], right: number[] = [], up: number[] = [], rect: number[] = [], tex: number[] = [], light: number[] = [], mode: number[] = [];
    for (let i = 0; i < json.count; i++) {
      const o = all.subarray(i * 16, i * 16 + 16);
      const s = json.sprites[o[6]];
      if (!s) continue;
      const scale = o[12] || 1, kind = o[11];
      // (a cross is two sprites across each other, a triangle three, turned about the vertical: as their own angles, not facing the view)
      const turns = kind === 2 ? [0, 90] : kind === 3 ? [0, 60, 120] : [0];
      // (each drawn one way or mirrored, at random: m_bFlipped)
      const flip = ((Math.imul(i + 1, 2654435761) >>> 16) & 1) === 1;
      for (const turn of turns) {
        origin.push(o[0], o[1], o[2]);
        right.push(...rightUp(o[3], o[4] + turn, o[5]).slice(0, 3));
        up.push(...rightUp(o[3], o[4] + turn, o[5]).slice(3));
        rect.push(s[0] * scale, s[1] * scale, s[2] * scale, s[3] * scale);
        tex.push(flip ? s[6] : s[4], s[5], flip ? s[4] : s[6], s[7]);
        light.push(o[7], o[8], o[9]);
        mode.push(kind === 1 ? o[10] : 0);
      }
    }
    const inst = (name: string, data: number[], size: number) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size));
    inst("iOrigin", origin, 3);
    inst("iRight", right, 3);
    inst("iUp", up, 3);
    inst("iRect", rect, 4);
    inst("iTex", tex, 4);
    inst("iLight", light, 3);
    inst("iMode", mode, 1);
    geo.instanceCount = mode.length;
    const start = Math.max(0, json.dist - json.fade);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        tBase: { value: null },
        uExposure: exposure,
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 0, 1) },
        uFade: { value: new THREE.Vector2(start * start, json.dist * json.dist) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 1.5;
    this.mesh.onBeforeRender = (_r, _s, camera) => {
      const u = this.material.uniforms;
      this.inv.copy(parent.matrixWorld).invert();
      (u.uCamPos.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inv);
      (u.uCamRight.value as THREE.Vector3).setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(this.inv);
      (u.uCamUp.value as THREE.Vector3).setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(this.inv);
    };
    parent.add(this.mesh);
  }

  /**
   * Its sheet (the detail material's base texture; a wider than high one has its coordinates stretched down, as the game crops it:
   * LevelInitPostEntity's flRatio).
   */
  setTexture(texture: THREE.Texture | null, width: number, height: number) {
    const old = this.material.uniforms.tBase.value as THREE.Texture | null;
    if (old && old !== texture) old.dispose();
    this.material.uniforms.tBase.value = texture;
    const ratio = width / Math.max(1, height);
    const tex = this.mesh.geometry.getAttribute("iTex") as THREE.InstancedBufferAttribute;
    const base = (this.texBase ??= Float32Array.from(tex.array as Float32Array));
    const out = tex.array as Float32Array;
    for (let i = 0; i < out.length; i += 4) {
      out[i] = base[i]; out[i + 2] = base[i + 2];
      out[i + 1] = base[i + 1] * (ratio > 1 ? ratio : 1);
      out[i + 3] = base[i + 3] * (ratio > 1 ? ratio : 1);
    }
    tex.needsUpdate = true;
    this.mesh.visible = !!texture;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.material.uniforms.tBase.value as THREE.Texture | null)?.dispose();
    this.material.dispose();
  }
}
