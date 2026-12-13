import { pyrovision, visionParticle } from "../vision";
import * as THREE from "three";
import { particleSystemFile, type WeaponProfile } from "../../api";
import type { Actor } from "../actor";
import { SOURCE_TO_VIEWER, Rig } from "../animator";
import { buildGeometry } from "../geometryCache";
import type { ModelData, MaterialData } from "../payload";
import type { SourceMaterials } from "../sourceMaterials";
import { loadDefinitions, loadParticleMaterial, loadParticleModel, type ParticleModelInfo } from "./assets";
import { NativeSimulation, NativeRenderNode } from "./native";
import type { WeaponParticleSnapshot } from "./weaponSnapshot";
import { ParticleDraw } from "./render";
import { ParticleRopeDraw } from "./rope";

import { WeaponProjectiles,projectileReport,type ProjectileInteractions } from "./projectiles";

type Draw = ParticleDraw | ParticleRopeDraw;
export type ShellLoader = (path: string) => Promise<{ model: ModelData; materials: Map<string, MaterialData | null> }>;
const TO_SOURCE = SOURCE_TO_VIEWER.clone().invert();
interface Shell { model?:string; group: THREE.Group; velocity: THREE.Vector3; angular: THREE.Vector3; age: number; settled: boolean; fading: THREE.ShaderMaterial[] }

export class WeaponEffects {
  /** Whether it was made as Pyrovision sees it (its particles swapped: see vision.ts). */
  readonly pyrovision = pyrovision();
  readonly group = new THREE.Group();
  private projectiles: WeaponProjectiles | null = null;
  private readonly muzzleSims: NativeSimulation[] = [];
  /** The flamethrower's flame of a critical fire (profile.muzzleCrit), drawn in place of its flame while it is crit boosted. */
  private readonly critMuzzleSims: NativeSimulation[] = [];
  /** The critical shots' tracers (the tracer's _crit system: CTFWeaponBase's pTracerEffectCrit). */
  private readonly critTracers:{sim:NativeSimulation;start:THREE.Matrix4;end:THREE.Vector3|null}[]=[];
  private critTracerNext=0;
  private critFiring=false;
  private readonly chargeSims:NativeSimulation[]=[];
  private readonly sims: NativeSimulation[] = [];
  private readonly draws: Draw[] = [];
  private readonly shells: Shell[] = [];
  private template: THREE.Group | null = null;
  private accumulated = 0;
  private firing = false;
  private time = 0;
  private readonly pendingShells: number[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private disposed = false;
  private frozen = false;
  private shellModel = "";
  private healingTarget:THREE.Vector3|null=null;
  private healingSim:NativeSimulation|null=null;
  private airblastSim:NativeSimulation|null=null;
  /** The flamethrower's compression blast: its puff at the muzzle. */
  airblast() {if(!this.disposed && !this.frozen) this.airblastSim?.emission(1);}
  /** The tracers of a hitscan weapon: a few systems taken in turn, each with the start and the end of the shot it draws (UTIL_ParticleTracer). */
  private readonly tracers:{sim:NativeSimulation;start:THREE.Matrix4;end:THREE.Vector3|null}[]=[];
  private tracerNext=0;
  private splashSim:NativeSimulation|null=null;
  private readonly nodes: { file:string; node:NativeRenderNode }[] = [];
  get isFrozen() {return this.frozen;}
  private constructor(private actor: Actor, readonly profile: WeaponProfile | null, private modelPath: string,
    private attachments: ParticleModelInfo, private floor: number) { this.group.matrixAutoUpdate = false; this.group.name = "Weapon firing effects"; }

  static async create(actor: Actor, profile: WeaponProfile, loadShell: ShellLoader, materials: SourceMaterials, floor: number,bounds?:THREE.Box3,interactions?:ProjectileInteractions,stage:(what:string)=>void=()=>{}): Promise<WeaponEffects> {
    const weapon = actor.particleCosmetic(profile.itemId);
    if (!weapon) throw new Error("Weapon model is not equipped yet");
    stage(`reading the weapon model's attachments (${weapon.path})`);
    const attachments = await loadParticleModel(weapon.path);
    const effect = new WeaponEffects(actor,profile,weapon.path,attachments,floor);
    effect.world = interactions?.world;
    try {
      for (const [system, anchor] of [[visionParticle(profile.muzzle),"muzzle"], [profile.weaponClass === "tf_weapon_minigun" ? "eject_minigunbrass" : "","eject_brass"]]) {
        if (!system || !attachments.attachments.some(a=>a.name.toLowerCase()===anchor)) continue;
        stage(`starting its ${anchor} particles (${system})`);
        const file = await particleSystemFile(system), definitions = await loadDefinitions(file);
        const sim = await NativeSimulation.tryCreate(definitions,()=>effect.fxAttachment(anchor) ?? new THREE.Matrix4(),console.error,file,system,()=>[],0,profile.flame,profile.colors);
        if (!sim) continue;
        effect.sims.push(sim); effect.muzzleSims.push(sim); sim.emission(2);
        for (const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
      }
      if (profile.muzzleCrit && profile.continuous && attachments.attachments.some(a=>a.name.toLowerCase()==="muzzle")) {
        const system=visionParticle(profile.muzzleCrit);
        stage(`starting its critical flame particles (${system})`);
        const file=await particleSystemFile(system).catch(()=>null);
        const sim=file ? await NativeSimulation.tryCreate(await loadDefinitions(file),()=>effect.fxAttachment("muzzle") ?? new THREE.Matrix4(),console.error,file,system,()=>[],0,profile.flame,profile.colors) : null;
        if (file && sim) { effect.sims.push(sim); effect.critMuzzleSims.push(sim); sim.emission(2); for (const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);} }
      }
      if (profile.brass && !profile.continuous && effect.attachment("eject_brass")) {
        stage(`loading its shell (${profile.brass})`);
        await effect.loadShellTemplate(profile.brass,loadShell,materials);
      }
      if(profile.projectile) stage(`making its projectiles (${profile.projectile.kind})`);
      effect.projectiles = await WeaponProjectiles.create(profile,loadShell,materials,floor,async (sim,file) => {
        effect.sims.push(sim);
        for (const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
      },bounds,interactions,stage);
      if(effect.projectiles) effect.group.add(effect.projectiles.group);
      if(profile.weaponClass==="tf_weapon_cannon") {
        for(const [system,anchor] of [["loose_cannon_sparks","cannon_fuse"],["loose_cannon_buildup_smoke3","muzzle"]]) {
          if(!effect.attachment(anchor)) continue;
          const file=await particleSystemFile(system);
          const sim=await NativeSimulation.tryCreate(await loadDefinitions(file),()=>effect.fxAttachment(anchor) ?? new THREE.Matrix4(),console.error,file,system);
          if(!sim) continue;
          effect.sims.push(sim);effect.chargeSims.push(sim);sim.emission(2);
          for(const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
        }
      }
      if(profile.consumable?.splash && effect.attachment("drink_spray")) {
        const system=profile.consumable.splash,file=await particleSystemFile(system).catch(()=>null);
        if(file) {
          const sim=await NativeSimulation.tryCreate(await loadDefinitions(file),()=>effect.fxAttachment("drink_spray") ?? new THREE.Matrix4(),console.error,file,system);
          if(sim) {
            effect.splashSim=sim;effect.sims.push(sim);sim.emission(2);
            for(const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
          }
        }
      }
      // (and the critical shots' own: the tracer's _crit, the team's tracer with "_crit" after it; not the rails')
      for (const [system, into] of [[profile.tracer, effect.tracers], [/_(red|blue)$/.test(profile.tracer ?? "") ? `${profile.tracer}_crit` : "", effect.critTracers]] as const) if(system && profile.hitscan && effect.attachment("muzzle")) {
        // (a tracer that the game's files do not have is left out: not every weapon's name leads to a system)
        const file=await particleSystemFile(system).catch(()=>null);
        if(file) {
          const definitions=await loadDefinitions(file);
          // (enough for a scattergun's pellets: one tracer in every two bullets, FX_FireBullets' m_iTracerFreq)
          for(let i=0;i<8;i++) {
            const tracer={sim:null as unknown as NativeSimulation,start:new THREE.Matrix4(),end:null as THREE.Vector3|null};
            const sim=await NativeSimulation.tryCreate(definitions,()=>tracer.start,console.error,file,system,()=>[],0,[],[],1,()=>[],()=>tracer.end?.toArray() ?? []);
            if(!sim) break;
            tracer.sim=sim;into.push(tracer);effect.sims.push(sim);sim.emission(2);
            for(const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
          }
        }
      }
      // the flamethrower's compression blast: its puff at the muzzle, started by airblast() (none without the particle helper)
      if(profile.weaponClass==="tf_weapon_flamethrower" && effect.attachment("muzzle")) {
        const system="pyro_blast",file=await particleSystemFile(system).catch(()=>null);
        const sim=file ? await NativeSimulation.create(await loadDefinitions(file),()=>effect.fxAttachment("muzzle") ?? new THREE.Matrix4(),console.error,file,system).catch(()=>null) : null;
        if(sim && file) {
          effect.airblastSim=sim;effect.sims.push(sim);sim.emission(2);
          for(const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
        }
      }
      if(profile.healing) {
        const system=profile.healing.system,file=await particleSystemFile(system);
        const sim=await NativeSimulation.tryCreate(await loadDefinitions(file),()=>effect.fxAttachment("muzzle") ?? new THREE.Matrix4(),console.error,file,system,()=>[],0,[],[],1,()=>[],()=>effect.healingTarget?.toArray() ?? []);
        if(sim) {
          effect.healingSim=sim;effect.sims.push(sim);sim.emission(2);
          for(const node of sim.walk()) {effect.nodes.push({file,node});await effect.addDraws(node);}
        }
      }
      actor.attachWorldParticles(effect.group); return effect;
    } catch(error) { effect.dispose(); throw error; }
  }

  private async addDraws(node:NativeRenderNode) {
    for (const [index,renderer] of node.definition.functions.renderers.entries()) {
      const name=renderer.attributes.functionName;
      if(name==="render_screen_velocity_rotate") continue;
      if(!["render_rope","render_animated_sprites","render_sprite_trail"].includes(String(name))) throw new Error(`Unsupported weapon particle renderer: ${name}`);
      const source=await loadParticleMaterial(String(node.definition.attributes.material));
      const draw=name==="render_rope" ? new ParticleRopeDraw(node,source,index) : new ParticleDraw(node,source,index);
      this.draws.push(draw);this.group.add(draw.mesh);
    }
  }

  private async loadShellTemplate(path:string,loadShell:ShellLoader,materials:SourceMaterials) {
        this.shellModel=path;
        const { model, materials: data } = await loadShell(path);
        this.template = new THREE.Group(); const rig = new Rig(model.bones);
        for (const part of model.bodyParts) for (const mesh of part.models[0]?.meshes ?? []) {
          if (!mesh.indices.length) continue;
          const geo = buildGeometry(mesh,true).geo;
          // Shell MDLs use Source bind vertices; bake the bind skin once, shared by every casing.
          const positions = geo.getAttribute("position"), normals = geo.getAttribute("normal");
          const skin = model.bones.map((_,i)=>rig.bindWorld[i].clone().multiply(rig.poseToBone[i]));
          for (let v=0;v<positions.count;v++) { const pos = new THREE.Vector3(), norm = new THREE.Vector3();
            for (let k=0;k<4;k++) { const w=mesh.skinWeights[v*4+k]; if (!w) continue; const matrix=skin[mesh.skinIndices[v*4+k]];
              pos.addScaledVector(new THREE.Vector3().fromBufferAttribute(positions,v).applyMatrix4(matrix),w);
              norm.addScaledVector(new THREE.Vector3().fromBufferAttribute(normals,v).transformDirection(matrix),w);
            } positions.setXYZ(v,pos.x,pos.y,pos.z); normals.setXYZ(v,norm.x,norm.y,norm.z);
          }
          this.geometries.push(geo); this.template.add(new THREE.Mesh(geo,materials.material(data.get(mesh.material) ?? null)));
        }
  }

  freeze() {
    this.frozen=true;this.pendingShells.length=0;
    // Disposing the bridge also rejects any later IPC frame: rendered state stays exact.
    for(const sim of this.sims) sim.dispose();
  }
  snapshot(): WeaponParticleSnapshot | undefined {
    const nodes=this.nodes.filter(({node})=>node.particles.length).map(({file,node})=>({file,name:node.definition.name,time:node.time,dt:node.stepTime,
      particles:node.particles.map(p=>[...p.position.toArray(),...p.color,p.alpha,p.radius,p.rotation,p.born,p.life,p.sequence,p.yaw,
        ...(p.previous ?? p.position).toArray(),p.trailLength ?? 0])}));
    const projectiles=this.projectiles?.snapshot() ?? [];
    if(!nodes.length && !this.shells.length && !projectiles.length) return;
    return {nodes,projectiles,shellModel:this.shellModel,shells:this.shells.map(s=>{s.group.updateMatrix();return {matrix:s.group.matrix.toArray(),age:s.age,...(s.model ? {model:s.model} : {})};})};
  }
  static async restore(actor:Actor,snapshot:WeaponParticleSnapshot,loadShell:ShellLoader,materials:SourceMaterials):Promise<WeaponEffects> {
    const effect=new WeaponEffects(actor,null,"",{attachments:[],hitboxes:[]},0);effect.frozen=true;
    try {
      for(const saved of snapshot.nodes) {
        const definitions=await loadDefinitions(saved.file),definition=definitions.get(saved.name);
        if(!definition) throw new Error(`Saved weapon particle definition missing: ${saved.name}`);
        const node=new NativeRenderNode(definition,Math.max(2,saved.particles.length));
        node.apply({id:0,name:saved.name,capacity:node.capacity,time:saved.time,dt:saved.dt,particles:saved.particles});
        effect.nodes.push({file:saved.file,node});await effect.addDraws(node);
      }
      if(snapshot.shells.length) {
        await effect.loadShellTemplate(snapshot.shellModel,loadShell,materials);
        for(const saved of snapshot.shells) {
          if(saved.model && saved.model!==effect.shellModel) await effect.loadShellTemplate(saved.model,loadShell,materials);
          const group=effect.template!.clone();new THREE.Matrix4().fromArray(saved.matrix).decompose(group.position,group.quaternion,group.scale);
          const shell:Shell={group,model:saved.model,age:saved.age,velocity:new THREE.Vector3(),angular:new THREE.Vector3(),settled:true,fading:[]};
          effect.shells.push(shell);effect.group.add(group);effect.fadeShell(shell);
        }
      }
      if(snapshot.projectiles?.length) {
        effect.projectiles=await WeaponProjectiles.restore(snapshot.projectiles,loadShell,materials);
        effect.group.add(effect.projectiles.group);
      }
      actor.attachWorldParticles(effect.group);return effect;
    } catch(error) {effect.dispose();throw error;}
  }

  /** Where each attachment was when the weapon was last in the hand: an effect that outlives it (a drink's splash, after the can has gone) stays there. */
  private readonly lastFrames = new Map<string, THREE.Matrix4>();
  /**
   * The first-person hands of the view while they show this weapon (null: not seen from its eyes): its muzzle flash, its brass and its
   * tracers then come from their weapon's attachments, as the game draws them from the viewmodel's.
   */
  viewmodel: (() => Actor | null) | null = null;
  /** An attachment of the weapon for its drawn effects: the viewmodel's in first person, the world model's otherwise. */
  private fxAttachment(name: string): THREE.Matrix4 | null {
    const vm = this.viewmodel?.();
    if (vm && this.profile) {
      // the weapon's model on the hands (bonemerged), else the hands' model of its own (a weapon's own v_model): its attachment there.
      // Seen from the eyes the effect is drawn there or not at all, never from the hidden body's weapon (C_BaseCombatWeapon draws the
      // viewmodel's muzzle flash in first person, the world model's for the others).
      let att = this.attachments.attachments.find(a=>a.name.toLowerCase()===name);
      let bone = att ? vm.particleCosmeticBoneFrame(this.profile.itemId,this.modelPath,att.bone) : null;
      if (!bone) {
        const own = vm.particleModel?.path;
        const info = own ? this.vmModelAttachments(own) : null;
        att = info?.attachments.find(a=>a.name.toLowerCase()===name);
        bone = att ? vm.particleBoneFrame(att.bone) : null;
        if (!bone || !att) return null;
      }
      if (bone && att) {
        const m=TO_SOURCE.clone().multiply(vm.particleRootFrame()).multiply(bone).multiply(att.local);
        // (the viewmodel is drawn mirrored and squeezed to its field of view: the frame keeps its place, forward and up, unscaled)
        const forward=new THREE.Vector3().setFromMatrixColumn(m,0).normalize(),up=new THREE.Vector3().setFromMatrixColumn(m,2).normalize();
        const left=up.clone().cross(forward).normalize();up.copy(forward).cross(left).normalize();
        return new THREE.Matrix4().makeBasis(forward,left,up).setPosition(new THREE.Vector3().setFromMatrixPosition(m));
      }
    }
    return this.attachment(name);
  }
  /** The attachments of a model the hands show (read once; null until they are in). */
  private vmModelAttachments(path: string): ParticleModelInfo | null {
    let entry = WeaponEffects.vmAttachments.get(path);
    if (entry === undefined) {
      WeaponEffects.vmAttachments.set(path, (entry = null));
      void loadParticleModel(path).then((info) => WeaponEffects.vmAttachments.set(path, info), () => {});
    }
    return entry;
  }
  private static readonly vmAttachments = new Map<string, ParticleModelInfo | null>();
  private attachment(name: string): THREE.Matrix4 | null {
    if(!this.profile) return null;
    const att = this.attachments.attachments.find(a=>a.name.toLowerCase()===name);
    const bone = att && this.actor.particleCosmeticBoneFrame(this.profile.itemId,this.modelPath,att.bone);
    if(bone && att) {
      const frame=TO_SOURCE.clone().multiply(this.actor.particleRootFrame()).multiply(bone).multiply(att.local);
      this.lastFrames.set(name,frame);
      return frame;
    }
    return this.lastFrames.get(name)?.clone() ?? null;
  }
  /** A shot (crit: a critical one, its projectile's crit trail). */
  shot(direction?:THREE.Vector3,charge=0,crit=false) {
    if (this.disposed || this.frozen || !this.profile) return;
    // (seen from the eyes with nowhere on the hands to flash from: no flash, rather than one from the hidden body's weapon)
    const unseen = !!this.viewmodel?.() && !this.fxAttachment("muzzle");
    if (!this.profile.continuous && !unseen) for (const sim of this.muzzleSims) sim.emission(1);
    const thrown=this.profile.throwable;
    // a weapon without a muzzle (the Crusader's Crossbow) fires from the eye: GetProjectileFireSetup( 23.5 forward, 8 right, 3 down )
    const origin=this.attachment("muzzle") ?? (thrown && direction ? this.throwOrigin(direction) : this.profile.projectile?.kind==="arrow" && direction ? this.eyeOrigin(direction,23.5,8,-3) : this.profile.projectile?.kind==="plate" && direction ? this.eyeOrigin(direction,0,0,-8) : null);
    if(origin && this.projectiles) this.projectiles.shot(origin,direction ?? new THREE.Vector3().setFromMatrixColumn(origin,0),charge,this.profile.charge?.seconds,thrown?.delay ?? 0,crit);
    else if(this.profile.projectile) projectileReport(`${this.profile.projectile.kind}: not fired (${!this.projectiles ? "its projectiles were not made" : "no muzzle attachment on the weapon model"})`);
    if (this.template) for (const delay of this.profile.ejectTimes.length ? this.profile.ejectTimes : [0]) this.pendingShells.push(this.time+delay);
  }
  /** Where a thrown jar starts (CTFJar::TossJarThink): the eye, 16 units ahead, 8 to the right and 6 below. */
  private throwOrigin(direction:THREE.Vector3) {
    return this.eyeOrigin(direction,16,8,-6);
  }
  private eyeOrigin(direction:THREE.Vector3,ahead:number,rightOffset:number,upOffset:number) {
    const root=TO_SOURCE.clone().multiply(this.actor.particleRootFrame()),eye=this.actor.eyeFrame() ?? new THREE.Matrix4().makeTranslation(0,0,68);
    const forward=direction.clone().normalize(),right=new THREE.Vector3(forward.y,-forward.x,0).normalize(),up=right.clone().cross(forward).normalize();
    const position=new THREE.Vector3().setFromMatrixPosition(root.multiply(eye)).addScaledVector(forward,ahead).addScaledVector(right,rightOffset).addScaledVector(up,upOffset);
    return new THREE.Matrix4().makeTranslation(position.x,position.y,position.z);
  }
  /** Draws a tracer from the muzzle to where the shot ended (the next of the tracer systems restarts for it). */
  tracer(direction:THREE.Vector3,hit:THREE.Vector3|null,range:number,crit=false) {
    if(this.disposed || this.frozen || !this.tracers.length) return;
    const list=crit && this.critTracers.length ? this.critTracers : this.tracers;
    const start=this.fxAttachment("muzzle"); if(!start) return;
    const from=new THREE.Vector3().setFromMatrixPosition(start),way=direction.clone().normalize();
    // it ends where the shot did: on what it hit, else on the floor, else far away
    let end=hit ?? from.clone().addScaledVector(way,range);
    if(!hit && way.z<0 && from.z>this.floor) {const t=(from.z-this.floor)/-way.z; if(t<range) end=from.clone().addScaledVector(way,t);}
    const slot=list===this.critTracers ? list[this.critTracerNext++ % list.length] : list[this.tracerNext++ % list.length];
    slot.start.copy(start);slot.end=end;slot.sim.emission(1);
  }
  /** The splash of a drink: the system starts again at the can. */
  splash() { if(!this.disposed && !this.frozen) this.splashSim?.emission(1); }
  get muzzlePosition(){const matrix=this.attachment("muzzle");return matrix ? new THREE.Vector3().setFromMatrixPosition(matrix) : null;}
  /** The muzzle as it is drawn: the viewmodel's seen from the eyes, else the world model's (the game's axes). */
  get drawnMuzzlePosition(){const matrix=this.fxAttachment("muzzle");return matrix ? new THREE.Vector3().setFromMatrixPosition(matrix) : null;}
  setHealingTarget(target:THREE.Vector3|null) {
    const changed=!!target!==!!this.healingTarget;this.healingTarget=target;
    if(changed) this.healingSim?.emission(target ? 3 : 2);
  }
  detonate(direction:THREE.Vector3) {const origin=this.attachment("muzzle");this.projectiles?.detonate(origin ? new THREE.Vector3().setFromMatrixPosition(origin) : new THREE.Vector3().setFromMatrixPosition(this.actor.particleRootFrame()).applyMatrix4(TO_SOURCE),direction);}
  /** Firing or not (crit: a critical fire, the flamethrower's crit flame in place of its flame, swapped as the boost comes and goes). */
  setFiring(firing: boolean, crit = false) {
    if(!firing) this.setHealingTarget(null);
    if ((!this.profile?.continuous && !this.chargeSims.length) || this.disposed || this.frozen) return;
    const critNow = firing && crit && this.critMuzzleSims.length > 0;
    if (this.firing===firing && this.critFiring===critNow) return;
    if (!this.profile?.continuous) { this.firing=firing; for (const sim of this.chargeSims) sim.emission(firing ? 3 : 2); return; }
    this.firing=firing; this.critFiring=critNow;
    for (const sim of this.muzzleSims) sim.emission(firing && !critNow ? 3 : 2);
    for (const sim of this.critMuzzleSims) sim.emission(critNow ? 3 : 2);
  }
  private eject() {
    const matrix=this.fxAttachment("eject_brass"); if (!matrix || !this.template) return;
    if (this.shells.length>=96) this.removeShell(this.shells.shift()!);
    const group=this.template.clone(), e=matrix.elements;
    group.position.setFromMatrixPosition(matrix);
    const forward=new THREE.Vector3(e[0],e[1],e[2]),right=new THREE.Vector3(-e[4],-e[5],-e[6]),up=new THREE.Vector3(e[8],e[9],e[10]);
    const direction=up.clone().negate();
    group.rotation.set(0,Math.atan2(-direction.z,Math.hypot(direction.x,direction.y)),Math.atan2(direction.y,direction.x),"ZYX");
    const random=(a:number,b:number)=>THREE.MathUtils.lerp(a,b,Math.random());
    const velocity=forward.multiplyScalar(random(130,180)).addScaledVector(right,random(-30,30)).addScaledVector(up,random(-30,30));
    const angular=new THREE.Vector3(random(-512,511),random(-255,255),random(-255,255)).multiplyScalar(Math.PI/180);
    this.shells.push({model:this.shellModel,group,velocity,angular,age:0,settled:false,fading:[]}); this.group.add(group);
  }
  /**
   * A casing's frame as C_LocalTempEntity::Frame moves it (FTENT_GRAVITY | FTENT_COLLIDEALL | FTENT_ROTATE): along its velocity, turning;
   * through what it passes (a line, MASK_SOLID: the map's world, else the scene's floor) it stops there and bounces off, half as fast
   * (bounceFactor 1, halved for gravity), its yaw flipped and its angles eased; landing on a floor (normal up over 0.9) falling slower than
   * three frames of gravity it stops for good, lying flat (no pitch or roll) and turning no more. Gravity (sv_gravity 800) only when it
   * met nothing that frame.
   */
  private moveShell(s:Shell,dt:number) {
    const gravity=-dt*800;
    const from=s.group.position.clone();
    s.group.position.addScaledVector(s.velocity,dt);
    s.group.rotation.x+=s.angular.z*dt;s.group.rotation.y+=s.angular.x*dt;s.group.rotation.z+=s.angular.y*dt;
    let hit:{point:THREE.Vector3;normal:THREE.Vector3}|null=null;
    const world=this.world?.();
    if(world) hit=world(from,s.group.position,0);
    else if(s.group.position.z<this.floor && from.z>=this.floor-1e-3) {
      const t=(from.z-this.floor)/Math.max(1e-6,from.z-s.group.position.z);
      hit={point:from.clone().lerp(s.group.position,t),normal:new THREE.Vector3(0,0,1)};
    }
    if(!hit) { s.velocity.z+=gravity; return; }
    s.group.position.copy(hit.point);
    let damp=0.5;
    if(hit.normal.z>0.9 && s.velocity.z<=0 && s.velocity.z>=gravity*3) {
      damp=0;
      s.settled=true;
      s.group.rotation.x=s.group.rotation.y=0;
      s.velocity.set(0,0,0);
      return;
    }
    const proj=s.velocity.dot(hit.normal);
    s.velocity.addScaledVector(hit.normal,-proj*2);
    s.group.rotation.z=-s.group.rotation.z;
    s.velocity.multiplyScalar(damp);
    s.group.rotation.x*=0.9;s.group.rotation.y*=0.9;s.group.rotation.z*=0.9;
  }
  /** The map's solid world, when one is in the scene (see ProjectileInteractions.world): what the casings land on. */
  private world:ProjectileInteractions["world"]|undefined;
  private removeShell(shell: Shell) {shell.group.removeFromParent();for(const material of shell.fading) material.dispose();}
  private fadeShell(s:Shell) {
    if(s.age<10) return;
    if(!s.fading.length) s.group.traverse(object=> {if(object instanceof THREE.Mesh) {
      const material=(object.material as THREE.ShaderMaterial).clone(); material.transparent=true;material.depthWrite=false;object.material=material;s.fading.push(material);
    }});
    for(const material of s.fading) material.uniforms.uOpacity.value=Math.max(0,1-(s.age-10)*.5);
  }
  step(dt:number,camera:THREE.Camera) {
    if (this.disposed) return;
    this.actor.attachWorldParticles(this.group);
    if(this.frozen) {this.group.updateWorldMatrix(true,true);for(const draw of this.draws) draw.update(camera);this.projectiles?.draw(camera);return;}
    this.time+=dt;
    for (let i=this.pendingShells.length-1;i>=0;i--) if (this.pendingShells[i]<=this.time) { this.pendingShells.splice(i,1); this.eject(); }
    this.accumulated+=Math.min(dt,.1);
    while (this.accumulated>=1/60) { this.projectiles?.step(1/60); for(const sim of this.sims) sim.step(1/60); this.accumulated-=1/60; }
    for(let i=this.shells.length-1;i>=0;i--) { const s=this.shells[i]; s.age+=dt;
      if(s.age>=12) {this.removeShell(s);this.shells.splice(i,1);continue;}
      this.fadeShell(s);
      if(!s.settled) this.moveShell(s,dt);
    }
    // the muzzle flash on the muzzle as it moves (walking, turning): its particles are locked to it, and the helper's answer is a moment late
    for(const sim of [...this.muzzleSims,...this.critMuzzleSims]) {
      const drift=sim.drift(_drift),nodes=new Set(sim.walk());
      for(const draw of this.draws) if(nodes.has(draw.simulation as NativeRenderNode)) {draw.mesh.position.copy(drift);draw.mesh.updateMatrix();}
    }
    this.group.updateWorldMatrix(true,true);for(const draw of this.draws) draw.update(camera);this.projectiles?.draw(camera);
  }
  get needsSceneDepth() {return this.draws.some(d=>d.needsSceneDepth);}
  get needsSceneColor() {return this.draws.some(d=>d.needsSceneColor);}
  setSceneDepth(texture:THREE.Texture|null,camera:THREE.Camera,width:number,height:number,color:THREE.Texture|null=null) {for(const draw of this.draws) draw.setSceneDepth(texture,camera,width,height,color);}
  dispose() {this.disposed=true;this.projectiles?.dispose();for(const sim of this.sims) sim.dispose();for(const draw of this.draws) draw.dispose();for(const shell of this.shells) this.removeShell(shell);for(const geo of this.geometries) geo.dispose();this.group.removeFromParent();}
}
const _drift = new THREE.Vector3();
