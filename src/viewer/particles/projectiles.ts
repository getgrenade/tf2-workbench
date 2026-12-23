import { visionParticle } from "../vision";
import * as THREE from "three";
import type { ProjectileProfile, WeaponProfile } from "../../api";
import { bakeSequence, particleSystemFile } from "../../api";
import { parseClip } from "../payload";
import { Rig } from "../animator";
import { buildGeometry } from "../geometryCache";
import type { SourceMaterials } from "../sourceMaterials";
import type { ShellLoader } from "./weapons";
import { loadDefinitions, loadParticleMaterial, loadParticleModel } from "./assets";
import { NativeSimulation, NativeRenderNode, nativeControlPoint } from "./native";
import { ParticleRopeDraw } from "./rope";
import type { WeaponParticleSnapshot } from "./weaponSnapshot";

export interface ProjectileMotion { position: THREE.Vector3; velocity: THREE.Vector3; rotation: THREE.Quaternion; angular: THREE.Vector3; age: number; active: boolean; settled?:boolean; impactNormal?:THREE.Vector3; /** It burst on a character (who takes no scorch mark). */ hitCharacter?:boolean; /** (a flare) when it struck the world: it sits there burning a moment, then goes out */ impactAge?:number }
/** Source VectorAngles with zero roll, including vertical aim. */
export function projectileRotation(direction:THREE.Vector3) {
  const yaw=Math.atan2(direction.y,direction.x), pitch=-Math.atan2(direction.z,Math.hypot(direction.x,direction.y));
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(0,pitch,yaw,"ZYX"));
}
/** Source x-forward/z-up launch velocity, including grenade up boost and syringe spread. */
export function launchProjectile(profile: ProjectileProfile, position: THREE.Vector3, direction: THREE.Vector3, random = Math.random): ProjectileMotion {
  const forward = direction.clone().normalize();
  if (profile.kind === "syringe") {
    const yaw = Math.atan2(forward.y, forward.x) + (random() * 3 - 1.5) * Math.PI / 180;
    const pitch = Math.asin(forward.z) + (random() * 3 - 1.5) * Math.PI / 180;
    forward.set(Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch));
  }
  const right = new THREE.Vector3(forward.y, -forward.x, 0).normalize(), up = right.clone().cross(forward).normalize();
  const velocity = forward.clone().multiplyScalar(profile.speed);
  // thrown out food (CTFLunchBox::SecondaryAttack): ten degrees above the aim
  if (profile.kind === "plate") velocity.copy(forward).multiplyScalar(Math.cos(10 * Math.PI / 180)).addScaledVector(up, Math.sin(10 * Math.PI / 180)).multiplyScalar(profile.speed);
  if (["grenade","cannon","sticky","jar"].includes(profile.kind)) velocity.addScaledVector(up, 200 + random() * 20 - 10).addScaledVector(right, random() * 20 - 10);
  // CTFCleaver::GetVelocityVector: forward * 10 + up, normalized, at 3000 units/s
  if (profile.kind === "cleaver") velocity.copy(forward).multiplyScalar(10).add(up).normalize().multiplyScalar(profile.speed);
  const rotation = projectileRotation(forward);
  // the jar rolls about its own axis (300 deg/s) and the cleaver tumbles end over end (500 deg/s): their AngularImpulses
  const angular = profile.kind === "jar" ? new THREE.Vector3(300 * Math.PI / 180, 0, 0) : profile.kind === "cleaver" ? new THREE.Vector3(0, 500 * Math.PI / 180, 0) : null;
  return { position: position.clone(), velocity, rotation, angular: angular ?? (profile.spin ? new THREE.Vector3(600, Math.floor(random() * 2401) - 1200, 0).multiplyScalar(Math.PI / 180) : new THREE.Vector3()), age: 0, active: true };
}
const spinRotation = new THREE.Quaternion(), spinEuler = new THREE.Euler();
/** Fixed-step ballistic motion. The viewer uses a floor and scene bounds in place of a Source map/VPhysics world. */
export function stepProjectile(m: ProjectileMotion, profile: ProjectileProfile, dt: number, floor: number, bounds=new THREE.Box3(new THREE.Vector3(-2048,-2048,floor),new THREE.Vector3(2048,2048,floor+2048))) {
  if (!m.active) return;
  m.age += dt;
  if(!m.settled) {
    m.position.addScaledVector(m.velocity, dt); m.position.z -= .5 * profile.gravity * dt * dt;
    m.velocity.z -= profile.gravity * dt;
    if(["syringe","arrow"].includes(profile.kind) && m.velocity.lengthSq()>0) m.rotation.copy(projectileRotation(m.velocity));
    if (profile.spin) m.rotation.multiply(spinRotation.setFromEuler(spinEuler.set(m.angular.x * dt, m.angular.y * dt, m.angular.z * dt)));
    const radius = ["grenade","cannon","sticky","jar","cleaver","plate"].includes(profile.kind) ? 8 : 1;
    for(const axis of ["x","y","z"] as const) {
      const min=axis==="z" ? Math.max(floor,bounds.min.z)+radius : bounds.min[axis]+radius,max=bounds.max[axis]-radius;
      if(m.position[axis]>=min && m.position[axis]<=max) continue;
      const sign=m.position[axis]<min ? 1 : -1;
      m.position[axis]=sign===1 ? min : max;
      m.impactNormal=new THREE.Vector3();m.impactNormal[axis]=sign;
      if(profile.kind==="sticky" || profile.kind==="arrow" || profile.kind==="cleaver") {m.settled=true;m.velocity.set(0,0,0);m.angular.set(0,0,0);}
      else if(profile.kind==="flare") settleFlare(m);
      else if(["grenade","cannon","plate"].includes(profile.kind)) {
        m.velocity.multiplyScalar(.45);m.velocity[axis]=Math.abs(m.velocity[axis])*sign;
        if(m.velocity.lengthSq()<900 && axis==="z" && sign===1) {m.settled=true;m.velocity.set(0,0,0);m.angular.set(0,0,0);}
      } else m.active=false;
      break;
    }
  }
  // a flare that struck the world goes out (with its impact) at the think after its impact time, 0.1 s on (CTFProjectile_Flare::ImpactThink)
  if (m.impactAge !== undefined && m.age >= m.impactAge + .2) m.active = false;
  if (m.age >= profile.lifetime) m.active = false;
}
/** A flare striking the world stops there (CTFProjectile_Flare::Explode: MOVETYPE_FLY, no velocity) and burns a moment before it goes. */
function settleFlare(m: ProjectileMotion) {
  m.settled = true; m.velocity.set(0, 0, 0); m.angular.set(0, 0, 0); m.impactAge = m.age;
}

export interface ProjectileInteractions {hit:(start:THREE.Vector3,end:THREE.Vector3)=>THREE.Vector3|null;/** An arrow's own test: it also leaves the arrow in whatever it strikes (given the flying arrow, to copy). */arrow?:(start:THREE.Vector3,end:THREE.Vector3,direction:THREE.Vector3,model:THREE.Object3D)=>THREE.Vector3|null;explosion:(position:THREE.Vector3,radius:number)=>void;/** A scorch mark where it burst (UTIL_DecalTrace "Scorch"): the point and the surface's normal. */scorch?:(point:THREE.Vector3,normal:THREE.Vector3)=>void;/** The map's solid world, when one is in the scene: where a box (half-size `radius`) swept from start to end first meets it, with the surface's normal (null: it does not). Its floor and walls are then the projectile's, in place of the scene's floor and bounds. */world?:()=>((start:THREE.Vector3,end:THREE.Vector3,radius:number)=>{point:THREE.Vector3;normal:THREE.Vector3}|null)|null;/** A jar burst at this point; everything within the radius gets wet. */splash?:(position:THREE.Vector3,radius:number)=>void;/** A flare went out where it struck the world, or on a character (for its sound). */flare?:(position:THREE.Vector3,character:boolean)=>void}
interface Slot { group: THREE.Group; matrix: THREE.Matrix4; motion: ProjectileMotion | null; action: number; stopped: number; model: string; team: number; profile?:ProjectileProfile; /** a critical shot's: its crit trail's start (1) and end (2), as action is the trail's */ critAction?:number; crit?:boolean; pulseAction?:number; pulsed?:boolean; trailStopped?:boolean; /** why it ended (for the report) */ ended?: string }
const UNIT_SCALE = new THREE.Vector3(1, 1, 1);
/** No floor or walls of the scene's own (a map's world takes their place). */
const OPEN = new THREE.Box3(new THREE.Vector3(-1e9, -1e9, -1e9), new THREE.Vector3(1e9, 1e9, 1e9));
/** What happens to the projectiles, told for finding out why they do not show (a shot, and how each one ended): see the tab's status. */
/**
 * A projectile's crit effect, by its kind and team (projectile.team 1: BLU): rockets and arrows (healing bolts too) critical_rocket_*,
 * grenades and the Loose Cannon's balls critical_grenade_*, stickies critical_pipe_* (C_TFProjectile_Rocket, C_TFProjectile_Arrow,
 * C_TFGrenadePipebombProjectile::CreateTrails), beside the trail; the syringes' crit trail (CTFProjectile_Syringe) and the Bison's and the
 * Pomson's (the energy rings) in place of it. Null: none (the jars, the cleaver, the food, the Cow Mangler's).
 */
export function critTrail(profile: { weaponClass: string; projectile?: ProjectileProfile | null }): { system: string; replaces: boolean } | null {
  const p = profile.projectile;
  if (!p) return null;
  const blue = p.team === 1;
  switch (p.kind) {
    case "rocket": case "arrow": return { system: blue ? "critical_rocket_blue" : "critical_rocket_red", replaces: false };
    case "grenade": case "cannon": return { system: blue ? "critical_grenade_blue" : "critical_grenade_red", replaces: false };
    case "sticky": return { system: blue ? "critical_pipe_blue" : "critical_pipe_red", replaces: false };
    case "syringe": return { system: blue ? "nailtrails_medic_blue_crit" : "nailtrails_medic_red_crit", replaces: true };
    // the flares' crit trail in place of theirs (GetFlareTrailParticleName; the Manmelter's has none of its own)
    case "flare": return /_(red|blue)$/.test(p.trail) ? { system: p.trail.replace(/_(red|blue)$/, "_crit_$1"), replaces: true } : null;
    case "energy":
      if (profile.weaponClass === "tf_weapon_raygun") return { system: "drg_bison_projectile_crit", replaces: true };
      if (profile.weaponClass === "tf_weapon_drg_pomson") return { system: "drg_pomson_projectile_crit", replaces: true };
      return null;
    default: return null;
  }
}
export function projectileReport(text: string) {
  try { window.dispatchEvent(new CustomEvent("tf2wb-projectile", { detail: text })); } catch { /* no window */ }
}

/**
 * A projectile's model as the game draws it: its mesh posed by its first sequence (the authored turn into its flight's axes), its team's
 * skin; `geometries` collects what is made, for disposing.
 */
export async function projectileModel(path: string, team: number, load: ShellLoader, materials: SourceMaterials, geometries: THREE.BufferGeometry[]) {
  const { model, materials: data } = await load(path), rig = new Rig(model.bones), group = new THREE.Group(); group.userData.rig = rig;
  // Entity angles rotate the posed MDL, not its raw VVD bind mesh. Projectile
  // idle sequences contain the authored basis change (and syringe offset).
  if(model.bones.length) rig.poseFromClip(parseClip(await bakeSequence(path,0,[])),0);
  const skin = model.bones.map((_, i) => rig.boneWorld[i].clone().multiply(rig.poseToBone[i]));
  for (const part of model.bodyParts) for (const mesh of part.models[0]?.meshes ?? []) {
    if (!mesh.indices.length) continue;
    const geo = buildGeometry(mesh, true).geo, positions = geo.getAttribute("position"), normals = geo.getAttribute("normal"), tangents = geo.getAttribute("tangent");
    for (let v = 0; v < positions.count; v++) {
      const pos = new THREE.Vector3(), normal = new THREE.Vector3(), tangent = new THREE.Vector3();
      for (let k = 0; k < 4; k++) {
        const weight = mesh.skinWeights[v * 4 + k]; if (!weight) continue;
        const matrix = skin[mesh.skinIndices[v * 4 + k]];
        pos.addScaledVector(new THREE.Vector3().fromBufferAttribute(positions, v).applyMatrix4(matrix), weight);
        normal.addScaledVector(new THREE.Vector3().fromBufferAttribute(normals, v).transformDirection(matrix), weight);
        tangent.addScaledVector(new THREE.Vector3().fromBufferAttribute(tangents, v).transformDirection(matrix), weight);
      }
      positions.setXYZ(v, pos.x, pos.y, pos.z); normals.setXYZ(v, normal.x, normal.y, normal.z); tangents.setXYZ(v, tangent.x, tangent.y, tangent.z);
    }
    geometries.push(geo);
    const rendered = new THREE.Mesh(geo, materials.material(data.get(mesh.materials[team] ?? mesh.material) ?? null));
    rendered.material.userData.noShadow = true; group.add(rendered);
  }
  return group;
}

export class WeaponProjectiles {
  readonly group = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly slots: Slot[] = [];
  private trailAttachment = new THREE.Matrix4();
  private time = 0;
  private readonly trails=new Map<Slot,{node:NativeRenderNode;draw:ParticleRopeDraw;material:string}>();
  private readonly impacts = new Map<string, {matrix:THREE.Matrix4;action:number}[]>();
  /** Throws that wait for their moment (a jar leaves the hand 0.1 s into the animation). */
  private readonly pending: {at:number;origin:THREE.Matrix4;direction:THREE.Vector3;crit?:boolean}[] = [];
  private constructor(private readonly profile: ProjectileProfile, private readonly floor: number,private readonly bounds?:THREE.Box3,private readonly interactions?:ProjectileInteractions) {}
  /**
   * The step's path against the map's world: a rocket (and every other that bursts) stops where it strikes and bursts there, a sticky, an
   * arrow or a cleaver stays in it, a grenade (a cannonball, a plate) bounces off losing most of its speed and comes to rest on a floor.
   * True when it met the world.
   */
  private hitWorld(m:ProjectileMotion,profile:ProjectileProfile,world:(start:THREE.Vector3,end:THREE.Vector3,radius:number)=>{point:THREE.Vector3;normal:THREE.Vector3}|null,start:THREE.Vector3) {
    const bouncy=["grenade","cannon","plate"].includes(profile.kind);
    const hit=world(start,m.position,bouncy || ["sticky","jar","cleaver"].includes(profile.kind) ? 2 : 1);
    if(!hit) return false;
    m.position.copy(hit.point);m.impactNormal=hit.normal.clone();
    if(["sticky","arrow","cleaver"].includes(profile.kind)) {m.settled=true;m.velocity.set(0,0,0);m.angular.set(0,0,0);}
    else if(profile.kind==="flare") settleFlare(m);
    else if(bouncy) {
      const into=m.velocity.dot(hit.normal);
      m.velocity.addScaledVector(hit.normal,-2*into).multiplyScalar(.45);
      // (off the surface a little, so the next step does not start in it)
      m.position.addScaledVector(hit.normal,.1);
      if(m.velocity.lengthSq()<900 && hit.normal.z>.7) {m.settled=true;m.velocity.set(0,0,0);m.angular.set(0,0,0);}
    }
    else m.active=false;
    return true;
  }
  static async create(profile: WeaponProfile, load: ShellLoader, materials: SourceMaterials, floor: number, register: (sim: NativeSimulation, file: string) => Promise<void>,bounds?:THREE.Box3,interactions?:ProjectileInteractions,stage:(what:string)=>void=()=>{}) {
    if (!profile.projectile) return null;
    const result = new WeaponProjectiles(profile.projectile, floor,bounds,interactions);
    // (each step says what it is doing; a particle system that takes too long is left out, so the projectile still flies)
    const kind = profile.projectile.kind;
    const particles = async (label: string, make: () => Promise<void>) => {
      stage(`making its projectiles (${kind}): ${label}`);
      const timedOut = await Promise.race([make().then(() => false), new Promise<boolean>((r) => setTimeout(() => r(true), 10000))]);
      if (timedOut) projectileReport(`${kind}: ${label} took over 10 s, left out`);
    };
    try {
      stage(`making its projectiles (${kind}): loading its model ${profile.projectile.model || "(none)"}`);
      const template = profile.projectile.model ? await result.model(profile.projectile.model, profile.projectile.team, load, materials) : new THREE.Group();
      if (profile.projectile.kind === "rocket") {
        stage(`making its projectiles (${kind}): reading its model's attachments`);
        const info = await loadParticleModel(profile.projectile.model), rig = template.userData.rig as Rig;
        const attachment = info.attachments.find(a => a.name.toLowerCase() === "trail");
        if (attachment && rig.boneWorld[attachment.bone]) result.trailAttachment.copy(rig.boneWorld[attachment.bone]).multiply(attachment.local);
      }
      delete template.userData.rig;
      const count = 32;
      for (let i = 0; i < count; i++) {
        const group = template.clone(); group.visible = false; group.scale.setScalar(profile.projectile.scale ?? 1); group.updateMatrix();
        result.group.add(group);
        result.slots.push({ group, matrix: new THREE.Matrix4(), motion: null, action: 0, stopped: -Infinity, model: profile.projectile.model, team: profile.projectile.team });
      }
      if(profile.projectile.spriteTrail) { stage(`making its projectiles (${kind}): its sprite trail`); for(const slot of result.slots) await result.addSpriteTrail(slot,profile.projectile.spriteTrail); }
      // (as Pyrovision sees them: TranslateEffectForVisionFilter, the soap bubbles for the smoke)
      const system = visionParticle(profile.projectile.trail);
      if (system) await particles(`its trail particles (${system})`, async () => {
        const file = await particleSystemFile(system), definitions = await loadDefinitions(file);
        const sim = await NativeSimulation.tryCreate(definitions, () => new THREE.Matrix4(), console.error, file, system, () => [], 0, [], /^tf_weapon_(raygun|drg_pomson)$/.test(profile.weaponClass) ? [...(profile.colors ?? []).slice(3), ...(profile.colors ?? []).slice(0,3)] : profile.colors, count, () => result.slots.map(slot => {
          const row = [...nativeControlPoint(slot.matrix), slot.action]; slot.action = 0; return row;
        }));
        // (without the particle helper the projectile flies without its trail)
        if (sim) await register(sim, file);
      });
      for(const name of new Set([profile.projectile.impact,profile.projectile.impactAir].filter((s):s is string=>!!s))) await particles(`its burst particles (${name})`, async () => {
        const seen=visionParticle(name),file=await particleSystemFile(seen), definitions=await loadDefinitions(file);
        const slots=Array.from({length:8},()=>({matrix:new THREE.Matrix4(),action:0}));result.impacts.set(name,slots);
        const sim=await NativeSimulation.tryCreate(definitions,()=>new THREE.Matrix4(),console.error,file,seen,()=>[],0,[],profile.colors,slots.length,
          ()=>slots.map(slot=>{const row=[...nativeControlPoint(slot.matrix),slot.action];slot.action=0;return row;}));
        if(sim) await register(sim,file);
      });
      // a critical shot's own trail (each projectile's crit effect: C_TFProjectile_Rocket's and the arrows' critical_rocket_*, the
      // grenades' critical_grenade_*, the stickies' critical_pipe_*), beside its trail; or, for the syringes and the Bison's and the
      // Pomson's bolts, in place of it
      const crit=critTrail(profile);
      if(crit) await particles(`its critical trail (${crit.system})`, async () => {
        const system=visionParticle(crit.system),file=await particleSystemFile(system);
        const sim=await NativeSimulation.tryCreate(await loadDefinitions(file),()=>new THREE.Matrix4(),console.error,file,system,()=>[],0,[],profile.colors,count,
          ()=>result.slots.map(slot=>{const row=[...nativeControlPoint(slot.matrix),slot.critAction ?? 0];slot.critAction=0;return row;}));
        if(sim) { result.critReplaces=crit.replaces; result.hasCrit=true; await register(sim,file); }
      });
      if(profile.projectile.kind==="sticky") await particles("its pulse particles", async () => {
        const name=profile.projectile!.team ? "stickybomb_pulse_blue" : "stickybomb_pulse_red",file=await particleSystemFile(name);
        const sim=await NativeSimulation.tryCreate(await loadDefinitions(file),()=>new THREE.Matrix4(),console.error,file,name,()=>[],0,[],[],count,
          ()=>result.slots.map(slot=>{const row=[...nativeControlPoint(slot.matrix),slot.pulseAction ?? 0];slot.pulseAction=0;return row;}));
        if(sim) await register(sim,file);
      });
      return result;
    } catch (error) { result.dispose(); throw error; }
  }
  private async model(path: string, team: number, load: ShellLoader, materials: SourceMaterials) {
    return projectileModel(path, team, load, materials, this.geometries);
  }
  private async addSpriteTrail(slot:Slot,material:string,saved?:{time:number;points:number[][]}) {
    const source=await loadParticleMaterial(material);
    const definition={name:"SourceSpriteTrail",attributes:{},children:[],functions:{renderers:[{type:"DmeParticleOperator",name:"render_rope",attributes:{functionName:"render_rope",subdivision_count:1,texel_size:96/(source.texture.image.height || 1)}}]}};
    const node=new NativeRenderNode(definition,32),draw=new ParticleRopeDraw(node,source);
    if(saved) {node.time=saved.time;for(const p of saved.points) node.particles.push({position:new THREE.Vector3(p[0],p[1],p[2]),born:p[3],life:.3,radius:3,alpha:Math.max(0,1-(node.time-p[3])/.3),color:[1,1,1],rotation:0,sequence:0,yaw:0});}
    this.trails.set(slot,{node,draw,material});this.group.add(draw.mesh);
  }
  draw(camera:THREE.Camera){for(const trail of this.trails.values()) trail.draw.update(camera);}
  /** Whether its crit trail is in (see critTrail), and whether it takes the place of its trail. */
  private hasCrit=false;
  private critReplaces=false;
  shot(origin: THREE.Matrix4, direction: THREE.Vector3,charge=0,chargeSeconds=1,delay=0,crit=false) {
    if(delay>0) {this.pending.push({at:this.time+delay,origin:origin.clone(),direction:direction.clone(),crit});return;}
    const fraction=Math.min(1,charge/Math.max(.01,chargeSeconds));
    const profile={...this.profile,speed:THREE.MathUtils.lerp(this.profile.speed,this.profile.speedMax ?? this.profile.speed,fraction),gravity:THREE.MathUtils.lerp(this.profile.gravity,this.profile.gravityMin ?? this.profile.gravity,fraction)};
    if(profile.kind==="cannon") profile.lifetime=Math.max(.01,profile.lifetime-charge);
    if(profile.kind==="sticky") {const active=this.slots.filter(s=>s.motion);if(active.length>=(profile.maxActive ?? 8)) this.remove(active.reduce((a,b)=>a.motion!.age>b.motion!.age?a:b),true); }
    const slot = this.slots.find(s => !s.motion && this.time - s.stopped >= 1) ?? this.slots.reduce((old, next) => (old.motion?.age ?? Infinity) >= (next.motion?.age ?? Infinity) ? old : next);
    slot.profile=profile;slot.pulsed=slot.trailStopped=false;
    slot.motion = launchProjectile(profile, new THREE.Vector3().setFromMatrixPosition(origin), direction);
    this.trails.get(slot)?.node.particles.splice(0);
    slot.crit=crit && this.hasCrit;
    slot.group.visible = true; slot.action = slot.crit && this.critReplaces ? 0 : 1; if(slot.crit) slot.critAction=1; this.sync(slot);
    let meshes = 0; slot.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    const p = slot.motion.position;
    projectileReport(`${profile.kind} fired at (${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}), speed ${profile.speed}, ${meshes} mesh${meshes === 1 ? "" : "es"}${this.group.parent ? "" : ", not in the scene"}`);
  }
  private sync(slot: Slot) {
    const motion = slot.motion; if (!motion) return;
    slot.group.position.copy(motion.position); slot.group.quaternion.copy(motion.rotation); slot.group.updateMatrix();
    // (the trail's control point has no scale: the healing bolt is drawn three times as big, its trail is not)
    slot.matrix.compose(motion.position, motion.rotation, UNIT_SCALE).multiply(this.trailAttachment);
  }
  /** Where a projectile was before this sub-step (the segment its hit test sweeps); one vector for all of them, they are tested one at a time. */
  private readonly stepStart = new THREE.Vector3();
  step(dt: number) {
    this.time += dt;
    while(this.pending.length && this.pending[0].at<=this.time+1e-9) {const throwing=this.pending.shift()!;this.shot(throwing.origin,throwing.direction,0,1,0,throwing.crit);}
    for(const [slot,trail] of this.trails) {
      trail.node.time=this.time;
      if(slot.motion && !slot.motion.settled && slot.motion.age<3) {trail.node.particles.push({position:slot.motion.position.clone(),born:this.time,life:.3,radius:3,alpha:1,color:[1,1,1],rotation:0,sequence:0,yaw:0});}
      while(trail.node.particles.length && (this.time-trail.node.particles[0].born>=.3 || trail.node.particles.length>32)) trail.node.particles.shift();
      for(const p of trail.node.particles) p.alpha=Math.max(0,1-(this.time-p.born)/.3);
    }
    for (const slot of this.slots) {
      const motion = slot.motion; if (!motion) continue;
      let remaining = Math.min(dt, .1);
      const world=this.interactions?.world?.() ?? null;
      while (remaining > 1e-8 && motion.active) { const h = Math.min(1 / 120, remaining); const start=this.stepStart.copy(motion.position);const wasSettled=!!motion.settled;
        const wasActive = motion.active;
        stepProjectile(motion, slot.profile ?? this.profile, h, world ? -1e9 : this.floor,world ? OPEN : this.bounds);
        if (wasActive && !motion.active) slot.ended = motion.age >= (slot.profile ?? this.profile).lifetime ? "its lifetime ran out" : world ? "it left the map" : "it met the scene's floor or bounds";
        if(world && !wasSettled && this.hitWorld(motion,slot.profile ?? this.profile,world,start)) { if (!motion.active) slot.ended = "it hit the map"; remaining -= h;continue;}
        const hit=motion.settled || this.profile.kind==="sticky" ? null : this.profile.kind==="arrow" && this.interactions?.arrow ? this.interactions.arrow(start,motion.position,motion.velocity,slot.group) : this.interactions?.hit(start,motion.position) ?? null;
        if(hit){motion.position.copy(hit);motion.impactNormal=motion.velocity.clone().negate().normalize();motion.hitCharacter=true;motion.active=false;slot.ended="it hit a character or prop";}
        remaining -= h; }
      this.sync(slot);
      if(this.profile.kind==="sticky") {
        if(motion.settled && !slot.trailStopped) {slot.action=2;if(slot.crit)slot.critAction=2;slot.trailStopped=true;}
        if(motion.age>=(this.profile.armTime ?? .8) && !slot.pulsed) {slot.pulseAction=1;slot.pulsed=true;}
      }
      if (!motion.active) this.remove(slot,this.profile.kind!=="arrow" && this.profile.kind!=="syringe");
    }
  }
  /**
   * Where a burst leaves its scorch mark, as the game puts it (UTIL_DecalTrace "Scorch"; never on a player): a rocket's on what it struck
   * (CTFBaseRocket::Explode: none when it burst in the air or on a character); a grenade's, a sticky's or a cannonball's where a line 32
   * units down from 8 above it meets something (CTFWeaponBaseGrenadeProj::Detonate), so one stuck to a wall high up leaves none.
   */
  private scorchAt(motion:ProjectileMotion):{point:THREE.Vector3;normal:THREE.Vector3}|null {
    if(this.profile.kind==="rocket") return motion.impactNormal && !motion.hitCharacter ? {point:motion.position.clone(),normal:motion.impactNormal.clone()} : null;
    const from=motion.position.clone().add(new THREE.Vector3(0,0,8)),to=from.clone().add(new THREE.Vector3(0,0,-32));
    const world=this.interactions?.world?.() ?? null;
    if(world) return world(from,to,0);
    // (no map: the scene's floor)
    return to.z<=this.floor && from.z>=this.floor ? {point:new THREE.Vector3(from.x,from.y,this.floor),normal:new THREE.Vector3(0,0,1)} : null;
  }
  detonate(origin:THREE.Vector3,direction:THREE.Vector3) {
    if(this.profile.kind!=="sticky") return;
    for(const slot of this.slots) if(slot.motion && slot.motion.age>=(this.profile.armTime ?? .8)) {
      const offset=slot.motion.position.clone().sub(origin);
      if(this.profile.detonateMode===1 && offset.length()>146 && offset.normalize().dot(direction)<.975) continue;
      this.remove(slot,true);
    }
  }
  private remove(slot:Slot,explode:boolean) {
    const motion=slot.motion;if(!motion) return;
    if(explode) {
      if(["rocket","grenade","cannon","sticky"].includes(this.profile.kind)){
        this.interactions?.explosion(motion.position.clone(),this.profile.damageRadius ?? 146);
        const mark=this.scorchAt(motion);
        if(mark)this.interactions?.scorch?.(mark.point,mark.normal);
      }
      else if(this.profile.kind==="jar")this.interactions?.splash?.(motion.position.clone(),this.profile.damageRadius ?? 200);
      else if(this.profile.kind==="flare" && slot.ended!=="its lifetime ran out")this.interactions?.flare?.(motion.position.clone(),!!motion.hitCharacter);
      const name=motion.impactNormal ? this.profile.impact : this.profile.impactAir;
      // (a flare that hits a character is just gone: its impact effect is the world's only, CTFProjectile_Flare::Explode)
      const impacts=this.profile.kind==="flare" && motion.hitCharacter ? null : (name && this.impacts.get(name)) || (this.profile.impact && this.impacts.get(this.profile.impact));
      if(impacts) {
        const impact=impacts.shift()!;impacts.push(impact);
        impact.matrix.makeRotationFromQuaternion(projectileRotation(motion.impactNormal ?? new THREE.Vector3(1,0,0))).setPosition(motion.position);impact.action=1;
      }
    }
    projectileReport(`${this.profile.kind} ended after ${motion.age.toFixed(2)} s at (${motion.position.x.toFixed(0)}, ${motion.position.y.toFixed(0)}, ${motion.position.z.toFixed(0)}): ${slot.ended ?? (explode ? "detonated" : "removed")}`);
    slot.ended = undefined;
    slot.group.visible=false;slot.motion=null;slot.action=2;slot.pulseAction=2;if(slot.crit){slot.critAction=2;slot.crit=false;}slot.stopped=this.time;
  }
  snapshot() {
    return this.slots.filter(s => s.motion && s.group.visible && s.model).map(s => ({ model: s.model, team: s.team, matrix: s.group.matrix.toArray(), age: s.motion!.age,...(this.trails.has(s) ? {trail:{material:this.trails.get(s)!.material,time:this.trails.get(s)!.node.time,points:this.trails.get(s)!.node.particles.map(p=>[...p.position.toArray(),p.born])}} : {}) }));
  }
  static async restore(saved: NonNullable<WeaponParticleSnapshot["projectiles"]>, load: ShellLoader, materials: SourceMaterials) {
    const result = new WeaponProjectiles({ kind: "rocket", model: "", trail: "", speed: 0, gravity: 0, lifetime: 0, spin: false, team: 0 }, 0);
    const templates = new Map<string, THREE.Group>();
    try {
      for (const item of saved) {
        const key = `${item.model}:${item.team}`;
        let template = templates.get(key); if (!template) { template = await result.model(item.model, item.team, load, materials); templates.set(key, template); }
        delete template.userData.rig;
        const group = template.clone(); new THREE.Matrix4().fromArray(item.matrix).decompose(group.position, group.quaternion, group.scale);
        group.updateMatrix();
        result.group.add(group);
        result.slots.push({ group, matrix: new THREE.Matrix4(), action: 0, stopped: 0, model: item.model, team: item.team, motion: { position: group.position.clone(), rotation: group.quaternion.clone(), velocity: new THREE.Vector3(), angular: new THREE.Vector3(), age: item.age, active: true } });
        if(item.trail) await result.addSpriteTrail(result.slots[result.slots.length-1],item.trail.material,item.trail);
      }
      return result;
    } catch (error) { result.dispose(); throw error; }
  }
  dispose() {for(const trail of this.trails.values()) trail.draw.dispose(); this.group.removeFromParent(); for (const geo of this.geometries) geo.dispose(); }
}
