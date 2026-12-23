import * as THREE from "three";
import {playerGibs,modelPhysics,modelSurfaceprop,type ModelPhysics,type GibDefinition} from "../api";
import {impactTables,startSoundEntry} from "./surfaces";
import {soundGain} from "./mapSounds";
import type {Actor} from "./actor";
import {SOURCE_TO_VIEWER,Rig} from "./animator";
import {buildGeometry} from "./geometryCache";
import {loadParticleModel,type ParticleModelInfo} from "./particles/assets";
import type {ShellLoader} from "./particles/weapons";
import type {MaterialData,ModelData} from "./payload";
import type {SourceMaterials} from "./sourceMaterials";

import {BloodPool,prepareBlood,type BloodSink} from "./particles/blood";
import {BloodDecals,type DecalSink} from "./particles/decals";
import {ArticulatedRagdoll,SOLVER_PASSES} from "./ragdollPhysics";
import {StuckArrows,arrowSpot,boltPlacement,pinPosition,transformedBox,wallAlong} from "./stuckArrows";
import {BULLET_FORCE,FORCE_CLAMP} from "./damage";
const TO_SOURCE=SOURCE_TO_VIEWER.clone().invert();
export function segmentHit(start:THREE.Vector3,end:THREE.Vector3,boxes:THREE.Box3[]):{point:THREE.Vector3;index:number}|null {
  const delta=end.clone().sub(start),length=delta.length();if(length<1e-8)return null;
  const ray=new THREE.Ray(start,delta.divideScalar(length));let nearest=length+1e-6,result:THREE.Vector3|null=null,index=-1;
  for(const [i,box] of boxes.entries()){const point=box.containsPoint(start)?start.clone():ray.intersectBox(box,new THREE.Vector3());if(point && point.distanceTo(start)<nearest){nearest=point.distanceTo(start);result=point;index=i;}}
  return result ? {point:result,index} : null;
}
const traceRoot=new THREE.Matrix4(),traceFrame=new THREE.Matrix4(),traceMatrix=new THREE.Matrix4(),traceInverse=new THREE.Matrix4();
const traceBounds=new THREE.Box3(),traceExtent=new THREE.Vector3(),traceStart=new THREE.Vector3(),traceEnd=new THREE.Vector3(),tracePoint=new THREE.Vector3(),traceBest=new THREE.Vector3();
const traceRay=new THREE.Ray(),traceDelta=new THREE.Vector3();
const traceHit=new THREE.Vector3(),traceCenter=new THREE.Vector3(),traceClosest=new THREE.Vector3();
/** How far a point is from a segment (no allocation). */
function distanceToSegment(point:THREE.Vector3,start:THREE.Vector3,end:THREE.Vector3){
  traceDelta.subVectors(end,start);
  const lengthSquared=traceDelta.lengthSq(),t=lengthSquared>1e-12?THREE.MathUtils.clamp(traceClosest.subVectors(point,start).dot(traceDelta)/lengthSquared,0,1):0;
  return traceClosest.copy(start).addScaledVector(traceDelta,t).distanceTo(point);
}
/** Whether the segment touches the box, with the point where it first does written to `out`; the one-box case of segmentHit, without allocating. */
function segmentBoxHit(start:THREE.Vector3,end:THREE.Vector3,box:THREE.Box3,out:THREE.Vector3){
  traceDelta.subVectors(end,start);const length=traceDelta.length();if(length<1e-8)return false;
  traceRay.origin.copy(start);traceRay.direction.copy(traceDelta).divideScalar(length);
  const point=box.containsPoint(start)?out.copy(start):traceRay.intersectBox(box,out);
  return !!point && point.distanceTo(start)<length+1e-6;
}
/** CreatePlayerGibs caps its normalized upward-biased impulse at 400, then randomizes each piece's direction. */
export function gibVelocity(impact:THREE.Vector3,random=Math.random) {
  const base=impact.clone();base.z+=1;base.normalize();
  return base.add(new THREE.Vector3(random()*2-1,random()*2-1,random())).normalize().multiplyScalar(400);
}

/** A position-based skeleton preview, not Source VPhysics. Bone lengths and torso diagonals are constrained. */
export class SkeletonRagdoll {
  readonly points:THREE.Vector3[];
  private previous:THREE.Vector3[];
  private readonly edges:{a:number;b:number;length:number}[]=[];
  private readonly initial:THREE.Vector3[];
  private accumulated=0;
  private age=0;
  sleeping=false;
  constructor(private matrices:THREE.Matrix4[],private parents:number[],velocity:THREE.Vector3,private floor:number,names:string[]=[]) {
    this.points=matrices.map(m=>new THREE.Vector3().setFromMatrixPosition(m));this.initial=this.points.map(p=>p.clone());
    this.previous=this.points.map((p,i)=>p.clone().addScaledVector(velocity,-1/120).add(new THREE.Vector3(0,(i%3-1)*.02,0)));
    parents.forEach((p,i)=>{if(p>=0)this.edges.push({a:p,b:i,length:this.points[p].distanceTo(this.points[i])});});
    // Short diagonals stop the spine and pelvis from folding into a zero-volume chain.
    parents.forEach((p,i)=>{const grand=p>=0?parents[p]:-1;if(grand>=0 && /spine|pelvis|neck|head/i.test(names[i] ?? ""))this.edges.push({a:grand,b:i,length:this.points[grand].distanceTo(this.points[i])});});
  }
  step(dt:number) {
    if(this.sleeping)return false;
    this.age+=dt;if(this.age>=12)this.sleeping=true;
    this.accumulated+=Math.min(.1,dt);
    while(this.accumulated>=1/120-1e-9){const h=1/120;this.accumulated-=h;
      this.points.forEach((p,i)=>{const old=p.clone();p.addScaledVector(p.clone().sub(this.previous[i]),.99).add(new THREE.Vector3(0,0,-800*h*h));this.previous[i].copy(old);});
      for(let k=0;k<10;k++){
        for(const e of this.edges){const a=this.points[e.a],b=this.points[e.b],d=b.clone().sub(a),len=d.length();if(len>1e-8){d.multiplyScalar((len-e.length)/len*.5);a.add(d);b.sub(d);}}
        this.points.forEach((p,i)=>{if(p.z<this.floor+2){p.z=this.floor+2;this.previous[i].x=THREE.MathUtils.lerp(this.previous[i].x,p.x,.25);this.previous[i].y=THREE.MathUtils.lerp(this.previous[i].y,p.y,.25);this.previous[i].z=p.z;}});
      }
    }
  }
  pose(rootInverse:THREE.Matrix4) {
    const world=this.matrices.map((m,i)=>{
      const rotation=new THREE.Quaternion();m.decompose(new THREE.Vector3(),rotation,new THREE.Vector3());
      const child=this.parents.findIndex((p,j)=>p===i && this.initial[j].distanceTo(this.initial[i])>1);
      if(child>=0){const from=this.initial[child].clone().sub(this.initial[i]).normalize(),to=this.points[child].clone().sub(this.points[i]).normalize();rotation.premultiply(new THREE.Quaternion().setFromUnitVectors(from,to));}
      return new THREE.Matrix4().compose(this.points[i],rotation,new THREE.Vector3(1,1,1));
    });
    const pos=new Float32Array(world.length*3),quat=new Float32Array(world.length*4);
    world.forEach((m,i)=>{const local=(this.parents[i]>=0?world[this.parents[i]].clone().invert():rootInverse.clone()).multiply(m);const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();local.decompose(p,q,s);p.toArray(pos,i*3);q.toArray(quat,i*4);});
    return {pos,quat};
  }
}

/**
 * A gib: a C_PhysPropClientside of the break model. It fades (StartFadeOut) after its break block's "fadetime" (20 s when the block names none,
 * breakmodel_t's default), over FADEOUT_TIME, then is gone.
 */
interface Piece {group:THREE.Group;simulation:ArticulatedRagdoll|null;skeleton:THREE.Skeleton|null;age:number;fadeTime:number;faded?:boolean}
/** C_PhysPropClientside's FADEOUT_TIME: how long a gib takes to fade once its time is up. */
const GIB_FADEOUT_TIME=1;
/** g_pszBDayGibs (tf_player_shared.cpp): the four confetti pieces, then the silly gibs Pyrovision shows. */
const BDAY_GIBS=["models/effects/bday_gib01.mdl","models/effects/bday_gib02.mdl","models/effects/bday_gib03.mdl","models/effects/bday_gib04.mdl",
  ...["balloon","burger","boot","bolt","can","clock","fish","gear1","gear2","gear3","gear4","gear5","hubcap","licenseplate","spring1","spring2","teeth","tire"].map(n=>`models/player/gibs/gibs_${n}.mdl`)];
/** Everything about one gib model that does not depend on the victim: loaded once and shared by every character that bursts into it. */
interface GibAsset {model:ModelData;materials:Map<string,MaterialData|null>;metadata:ParticleModelInfo;physics:ModelPhysics;rig:Rig;surfaceprop:string;meshes:{mesh:ModelData["bodyParts"][number]["models"][number]["meshes"][number];geo:THREE.BufferGeometry}[]}
interface Reaction {dropped?:boolean;actor:Actor;clip:Actor["playback"]["clip"];time:number;playing:boolean;hidden:boolean;rootInverse:THREE.Matrix4;ragdoll?:SkeletonRagdoll|ArticulatedRagdoll;pieces:Piece[];savedPose:ReturnType<Actor["snapshotCustomPose"]>;floor:number}
export class HitReactions {
  enabled=true;
  frozen=false;
  private camera:THREE.Camera|undefined;
  private bloodPrepared=false;
  private entries=new Map<Actor,Reaction>();
  /** One blood effect for every victim (see BloodPool); created when the first hit needs it. */
  private bloodSink:BloodSink|null=null;
  /** The blood gibs leave on the floor (one layer for the whole scene). */
  private decalSink:DecalSink|null=null;
  /** Arrows left in bodies and walls by the Huntsman (one layer for the whole scene). */
  private stuck:StuckArrows|null=null;
  private definitions=new Map<string,Promise<GibDefinition[]>>();
  private physics=new Map<string,ModelPhysics>();
  private pendingPhysics=new Map<string,Promise<ModelPhysics>>();
  private getPhysics(path:string){let pending=this.pendingPhysics.get(path);if(!pending){pending=modelPhysics(path).then(p=>{this.physics.set(path,p);return p;});this.pendingPhysics.set(path,pending);pending.catch(()=>this.pendingPhysics.delete(path));}return pending;}
  private collisionModels=new Map<string,ParticleModelInfo>();
  private gibAssets=new Map<string,Promise<GibAsset>>();
  private gibGeometries:THREE.BufferGeometry[]=[];
  private disposed=false;
  /** Loads (once) what a gib model needs: its mesh data, materials, attachments, physics, skeleton and shared geometry. */
  private gibAsset(path:string,load:ShellLoader){
    let pending=this.gibAssets.get(path);
    if(!pending){
      pending=(async()=>{
        const [{model,materials},metadata,physics,surfaceprop]=await Promise.all([load(path),loadParticleModel(path),this.getPhysics(path),modelSurfaceprop(path).catch(()=>"")]);
        const meshes:GibAsset["meshes"]=[];
        for(const part of model.bodyParts)for(const mesh of part.models[0]?.meshes ?? []){const geo=buildGeometry(mesh,false).geo;this.gibGeometries.push(geo);meshes.push({mesh,geo});}
        if(this.disposed)for(const m of meshes)m.geo.dispose();
        return {model,materials,metadata,physics,rig:new Rig(model.bones),surfaceprop:surfaceprop||"default",meshes};
      })();
      this.gibAssets.set(path,pending);
      pending.catch(()=>this.gibAssets.delete(path));
    }
    return pending;
  }
  private gibDefinitions(path:string){let pending=this.definitions.get(path);if(!pending){pending=playerGibs(path);this.definitions.set(path,pending);pending.catch(()=>this.definitions.delete(path));}return pending;}
  /**
   * What the local player sees gibs as: Pyrovision (the Pyroland setting) and the birthday (the World panel's holiday). Pyrovision turns
   * every gib into a silly one (C_TFPlayer::CheckAndUpdateGibType); the birthday makes three in four a party gib (InitPlayerGibs).
   */
  vision={pyro:false,birthday:false};
  /** Each character's silly gibs and birthday gibs, picked once (InitPlayerGibs picks them when the player is set up). */
  private gibPicks=new WeakMap<Actor,{silly:number[];birthday:(number|null)[]}>();
  /** The gibs a character bursts into as the local player sees them: its model's, or their Pyrovision and birthday stand-ins. */
  private visibleGibs(actor:Actor,definitions:GibDefinition[]):GibDefinition[]{
    if(!this.vision.pyro && !this.vision.birthday)return definitions;
    let picks=this.gibPicks.get(actor);
    if(!picks || picks.silly.length!==definitions.length){
      // (RandomInt(4, 21): the silly ones, not the four confetti pieces; on the birthday RandomFloat(0,1) < 0.75 any of the 22)
      picks={silly:definitions.map(()=>4+Math.floor(Math.random()*(BDAY_GIBS.length-4))),birthday:definitions.map(()=>Math.random()<0.75?Math.floor(Math.random()*BDAY_GIBS.length):null)};
      this.gibPicks.set(actor,picks);
    }
    const p=picks;
    return definitions.map((d,i)=>this.vision.pyro?{...d,model:BDAY_GIBS[p.silly[i]]}:p.birthday[i]!==null?{...d,model:BDAY_GIBS[p.birthday[i]!]}:d);
  }
  /** Whether an item falls off its wearer when he dies (`drop_type` "drop"). */
  dropsItem:((itemId:number)=>boolean)|null=null;
  /** The loader of models (as the gibs' and the dropped items' are read). */
  private loader:ShellLoader|null=null;
  /**
   * His worn items that fall off when he dies, gibbed or not (C_TFRagdoll::CreateWearableGibs, C_TFPlayer::DropWearable): each a physics
   * object of its own from where it was on him, thrown as the gibs are (the burst's velocity turned a random way, its speed kept, 2.5 % more
   * or less; the burst's spin), fading after 15 s. They come off him (the ragdoll goes on without them).
   */
  private async dropWearables(actor:Actor,entry:Reaction,root:THREE.Matrix4,direction:THREE.Vector3,spin:THREE.Vector3,floor:number){
    const load=this.loader;if(!load || !this.dropsItem)return;
    const worn=actor.wornItems().filter(w=>w.itemId!==undefined && this.dropsItem!(w.itemId) && !!w.data.path);if(!worn.length)return;
    await this.dropModels(actor,entry,root,worn.map(w=>({item:w,fadeTime:15,
      velocity:()=>gibVelocity(direction).normalize().multiplyScalar(400).multiplyScalar(1+(Math.random()*0.05-0.025)),
      angular:(matrix:THREE.Matrix4)=>spin.clone().applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix)))})),floor);
  }
  /** Which held weapon a character drops when it dies (its item: the one in hand, unless its script says DontDrop; null: none). */
  dropsWeapon:((actor:Actor)=>number|null)|null=null;
  /**
   * The weapon in his hand falls from it as he dies, ragdolled or gibbed (CTFPlayer::DropAmmoPack: a pack that looks like it, from his
   * weapon_bone, CTFAmmoPack::InitAmmoPack's impulse: a little up or to his side, 100 to 150 units a second, at most 300, turning up to
   * 100 degrees a second about its own axis), gone after 30 s (its DieContext).
   */
  private async dropWeapon(actor:Actor,entry:Reaction,root:THREE.Matrix4,floor:number){
    const id=this.dropsWeapon?.(actor);if(id===null || id===undefined)return;
    const held=actor.heldItem(id);if(!held?.data.path)return;
    const yaw=new THREE.Vector3(1,0,0).applyMatrix4(new THREE.Matrix4().extractRotation(root.clone().multiply(actor.particleRootFrame())));
    const right=new THREE.Vector3(yaw.y,-yaw.x,0).normalize(),up=new THREE.Vector3(0,0,1);
    await this.dropModels(actor,entry,root,[{item:held,fadeTime:30,velocity:()=>{
      const v=up.clone().multiplyScalar(Math.random()*0.5-0.25).addScaledVector(right,Math.random()*0.5-0.25);
      if(v.lengthSq()<1e-6)v.set(0,0,1);
      v.normalize().multiplyScalar(100+Math.random()*50);
      return v.length()>300?v.setLength(300):v;
    },angular:(matrix:THREE.Matrix4)=>new THREE.Vector3(0,Math.random()*100*Math.PI/180,0).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix)))}],floor);
  }
  /** Models that come off him as he dies (his droppable wearables, his weapon): each a physics object from where it was on him. */
  private async dropModels(actor:Actor,entry:Reaction,root:THREE.Matrix4,list:{item:ReturnType<Actor["wornItems"]>[number];fadeTime:number;velocity:()=>THREE.Vector3;angular:(matrix:THREE.Matrix4)=>THREE.Vector3}[],floor:number){
    const load=this.loader;if(!load)return;
    const frames0=list.map(({item:w})=>root.clone().multiply(actor.particleBoneFrame(w.classBone)!));
    const assets=await Promise.all(list.map(({item:w})=>this.gibAsset(w.data.path!,load).catch(()=>null)));
    if(this.entries.get(actor)!==entry)return;
    const dropped=new Set<number>();
    list.forEach(({item:w,fadeTime,velocity:makeVelocity,angular:makeAngular},n)=>{
      const asset=assets[n];if(!asset || !asset.model.bones.length)return;
      const {model,physics,rig,meshes,materials}=asset;
      // (where its root is on him, its model's bind pose carried there)
      const matrix=frames0[n].clone().multiply(rig.bindWorld[w.root].clone().invert());
      const velocity=makeVelocity();
      const angular=makeAngular(matrix);
      const frames=rig.bindWorld.map(m=>matrix.clone().multiply(m));
      const simulation=this.inWorld(new ArticulatedRagdoll(model,frames,physics,velocity,this.worldOf?.()?floor-4096:floor,angular));
      simulation.onImpact=(point,speed)=>{if(this.enabled && !this.frozen)this.impactSound(asset.surfaceprop,point,speed);};
      const group=new THREE.Group();
      const renderBones=model.bones.map(()=>{const b=new THREE.Bone();b.matrixAutoUpdate=false;b.matrixWorldAutoUpdate=false;return b;});
      const skeleton=new THREE.Skeleton(renderBones,rig.poseToBone);
      frames.forEach((m,i)=>renderBones[i].matrixWorld.copy(m));skeleton.update();
      for(const {mesh,geo} of meshes){
        const material=this.materials.material(materials.get(mesh.materials[w.skin] ?? mesh.material) ?? null);
        const object=new THREE.SkinnedMesh(geo,material);object.bindMode=THREE.DetachedBindMode;object.bind(skeleton,new THREE.Matrix4());
        object.frustumCulled=false;group.add(object);
      }
      const wrapper=new THREE.Group();wrapper.matrixAutoUpdate=false;wrapper.matrix.copy(SOURCE_TO_VIEWER);wrapper.add(group);this.scene.add(wrapper);group.userData.wrapper=wrapper;
      entry.pieces.push({group,simulation,skeleton,age:0,fadeTime});
      dropped.add(w.index);
    });
    if(dropped.size){actor.setDroppedItems(new Set([...(actor.droppedItems ?? []),...dropped]));entry.dropped=true;}
  }
  /**
   * The particle systems a burst's gibs carry, as their models' keyvalues start them on them (C_BaseAnimating: a class gib's
   * blood_trail_red_01_goop at its bloodpoint): each with where it is now (view space), null once the gib is gone.
   */
  onGibEffects:((owner:object,effects:{system:string;follow:boolean;frame:()=>THREE.Matrix4|null}[])=>void)|null=null;
  /** A gib burst on the birthday or in Pyrovision: its confetti and (the birthday's) its song (C_TFRagdoll::CreateTFGibs). */
  onPartyGib:((actor:Actor,birthday:boolean)=>void)|null=null;
  /**
   * The impact sounds of one frame (vphysics_sound.h AddImpactSound / PlayImpactSounds): one a surface property, its volume the sum of
   * that frame's impacts of it (at most 1), from where the loudest struck, at the fastest speed.
   */
  private impactSounds=new Map<string,{point:THREE.Vector3;volume:number;loudest:number;speed:number}>();
  /**
   * A gib striking the map (CCollisionEvent::PostCollision: only after 0.1 s since its last strike and faster than 70 in/s), heard on
   * CHAN_STATIC: as loud as (speed / 320)² up to full, its surface's impact sound (ObjectSound).
   */
  private impactSound(surfaceprop:string,point:THREE.Vector3,speed:number){
    if(speed<=70)return;
    const volume=Math.min(1,speed*speed/(320*320));
    const merged=this.impactSounds.get(surfaceprop) ?? (this.impactSounds.size>4?this.impactSounds.values().next().value:undefined);
    if(merged){if(volume>merged.loudest){merged.loudest=volume;merged.point.copy(point);}merged.volume+=volume;merged.speed=Math.max(merged.speed,speed);return;}
    this.impactSounds.set(surfaceprop,{point:point.clone(),volume,loudest:volume,speed});
  }
  private playImpactSounds(){
    if(!this.impactSounds.size)return;
    const sounds=[...this.impactSounds];this.impactSounds.clear();
    void impactTables().then(t=>{
      // (the surface struck: the map's, which the gib's collision does not tell; the default surface's: as hard as concrete)
      const hit=t.surfaces.default;
      for(const [prop,s] of sounds){
        const surface=t.surfaces[prop] ?? t.surfaces.default;if(!surface?.impactHard)continue;
        // hard, unless what it struck is softer than its threshold or it was slower than its hard speed (flesh: 500 in/s)
        const soft=!!surface.impactSoft && ((hit?.hardness ?? 1)<(surface.hardThreshold ?? 0.5) || ((surface.hardVelocity ?? 0)>0 && (surface.hardVelocity ?? 0)>s.speed));
        const at=s.point.clone().applyMatrix4(SOURCE_TO_VIEWER),volume=Math.min(1,s.volume);
        const ear=this.camera?.position;
        void startSoundEntry(soft?surface.impactSoft!:surface.impactHard,(level)=>volume*(ear?soundGain(level,ear.distanceTo(at)):1));
      }
    });
  }
  /** Loads the gibs of a character's model ahead of the first explosion, so that its pieces appear in the frame it bursts. */
  private preloadGibs(path:string,load:ShellLoader){
    void this.gibDefinitions(path).then(definitions=>Promise.all([...definitions,...(this.vision.pyro || this.vision.birthday ? BDAY_GIBS.map(model=>({...definitions[0],model})) : [])].map(d=>this.gibAsset(d.model,load)))).catch(error=>console.error("Gib assets unavailable",error));
  }
  async prepare(load?:ShellLoader){if(load)this.loader=load;if(this.enabled && !this.bloodPrepared){this.bloodPrepared=true;void prepareBlood().catch(e=>{this.bloodPrepared=false;console.error("Blood assets unavailable",e);});}await Promise.all(this.actors().map(async actor=>{const path=actor.particleModel?.path;if(!path)return;if(load&&this.enabled){this.preloadGibs(path,load);this.decals();}
    await Promise.all([!this.collisionModels.has(path)?loadParticleModel(path).then(m=>this.collisionModels.set(path,m)).catch(e=>console.error("Character hitboxes unavailable",e)):null,
      !this.physics.has(path)?this.getPhysics(path).catch(e=>console.error("Character physics unavailable",e)):null]);
  }));}
  constructor(private scene:THREE.Scene,private actors:()=>Actor[],private materials:SourceMaterials,private createPool:()=>BloodSink=()=>new BloodPool(),private createDecals:()=>DecalSink=()=>new BloodDecals()){}
  original(actor:Actor){const e=this.entries.get(actor);return e ? {pose:e.savedPose,time:e.time,playing:e.playing} : null;}
  has(actor:Actor){return this.entries.has(actor);}
  /** Whether some ragdoll or gib is still moving (their skeletons move without their meshes' transforms changing, which the shadow pass cannot see). */
  get animating(){for(const e of this.entries.values()){if(e.ragdoll && !e.ragdoll.sleeping)return true;for(const p of e.pieces)if(p.simulation && !p.simulation.sleeping)return true;}return false;}
  /** Releases the shared gib geometry (the scene is being torn down). */
  dispose(){this.disposed=true;this.reset();for(const geo of this.gibGeometries)geo.dispose();this.gibGeometries=[];this.gibAssets.clear();}
  setEnabled(enabled:boolean){this.enabled=enabled;if(!enabled)this.reset();}
  freeze(){this.frozen=true;this.bloodSink?.freeze();}
  /** The blood on the ground and its splats go (a new scene): the characters lying dead stay as they are. */
  clearBlood(){this.bloodSink?.dispose();this.bloodSink=null;this.decalSink?.group.removeFromParent();this.decalSink?.dispose();this.decalSink=null;}
  reset(){for(const actor of [...this.entries.keys()])this.remove(actor);this.bloodSink?.dispose();this.bloodSink=null;this.decalSink?.dispose();this.decalSink=null;this.stuck?.dispose();this.stuck=null;this.frozen=false;}
  remove(actor:Actor){const e=this.entries.get(actor);if(!e)return;this.entries.delete(actor);this.stuck?.clearActor(actor);actor.setReactionHidden(false);actor.setTauntPropsGone?.(false);actor.endLive();actor.setClip(e.clip);actor.playback.time=e.time;actor.playback.playing=e.playing;actor.poseBones();if(e.dropped)actor.setDroppedItems(null);for(const p of e.pieces){(p.group.userData.wrapper as THREE.Group|undefined)?.removeFromParent();p.group.removeFromParent();p.skeleton?.dispose();}}
  /** The floor under a character where it stands (Source z), for its ragdoll and gibs to land on; null: the floor the caller gave. */
  groundOf:((actor:Actor)=>number|null)|null=null;
  /**
   * The map's solid geometry for bodies to fall on and against (a box swept through it, Source space; see ArticulatedRagdoll.world), or
   * null while there is none: then they stop on the floor alone.
   */
  worldOf:(()=>ArticulatedRagdoll["world"])|null=null;
  /** A body in the map: it collides with it, and the floor plane is only a net far below (it can fall off a ledge, down stairs). */
  private inWorld(sim:ArticulatedRagdoll){const world=this.worldOf?.() ?? null;if(world)sim.world=world;return sim;}
  private begin(actor:Actor,floor:number){
    const root=TO_SOURCE.clone().multiply(actor.particleRootFrame());
    floor=this.groundOf?.(actor) ?? floor;
    const entry:Reaction={actor,clip:actor.playback.clip,time:actor.playback.time,playing:actor.playback.playing,hidden:false,rootInverse:root.clone().invert(),pieces:[],savedPose:actor.snapshotCustomPose(),floor};
    // (his taunt props are gone as he goes down: the ragdoll has his wearables only, and the taunt ends with him)
    this.entries.set(actor,entry);actor.playback.playing=false;actor.setTauntPropsGone?.(true);return {entry,root};
  }
  /**
   * Where a segment first meets a character (its posed hitboxes, or its bounds when its model has none), widened by `hull`: the distance,
   * the bone and hitbox, and the point (in `traceBest`, only while the result is the one that was asked for). No allocation: projectiles ask
   * this twice per frame each, and a flame every shot. A character the segment cannot get near is skipped before any hitbox is looked at.
   */
  private hitActor(actor:Actor,start:THREE.Vector3,end:THREE.Vector3,hull:number,limit:number,out:{distance:number;bone:number;box:number}):boolean{
    const model=this.collisionModels.get(actor.particleModel?.path ?? "");
    if(model?.hitboxes.length){
      traceRoot.copy(TO_SOURCE).multiply(actor.particleRootFrame(traceFrame));
      // a character is within about 150 units (times its scale) of its feet whatever it is doing: a sphere round that rules most of a crowd out
      const e=traceRoot.elements,scale=Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]),1e-6);
      traceCenter.set(e[12],e[13],e[14]+45*scale);
      if(distanceToSegment(traceCenter,start,end)>150*scale+hull)return false;
      let found=false;
      for(const [index,box] of model.hitboxes.entries()){
        const bone=actor.particleBoneFrame(box.bone);if(!bone)continue;
        traceMatrix.multiplyMatrices(traceRoot,bone);traceInverse.copy(traceMatrix).invert();
        traceBounds.min.copy(box.min);traceBounds.max.copy(box.max);
        if(hull){const m=traceInverse.elements;traceExtent.set(Math.abs(m[0])+Math.abs(m[4])+Math.abs(m[8]),Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]),Math.abs(m[2])+Math.abs(m[6])+Math.abs(m[10])).multiplyScalar(hull);traceBounds.min.sub(traceExtent);traceBounds.max.add(traceExtent);}
        if(!segmentBoxHit(traceStart.copy(start).applyMatrix4(traceInverse),traceEnd.copy(end).applyMatrix4(traceInverse),traceBounds,tracePoint))continue;
        tracePoint.applyMatrix4(traceMatrix);
        const distance=tracePoint.distanceTo(start);
        if(distance<limit && (!found || distance<out.distance)){found=true;out.distance=distance;out.bone=box.bone;out.box=index;traceHit.copy(tracePoint);}
      }
      return found;
    }
    const bounds=actor.computeBounds(new THREE.Box3()).applyMatrix4(TO_SOURCE).expandByScalar(hull);
    if(!segmentBoxHit(start,end,bounds,tracePoint))return false;
    const distance=tracePoint.distanceTo(start);
    if(distance>=limit)return false;
    out.distance=distance;out.bone=-1;out.box=-1;traceHit.copy(tracePoint);return true;
  }
  private readonly traceResult={distance:0,bone:-1,box:-1};
  /** The first character along a segment. */
  /** Whether an attack of one character goes through another (a teammate's, with friendly fire off: CTraceFilterIgnoreTeammates). */
  passes:(owner:Actor,actor:Actor)=>boolean=()=>false;
  /** `teammates`: a melee swing, which strikes teammates too (no damage: CTFGameRules::FPlayerCanTakeDamage). */
  trace(owner:Actor,start:THREE.Vector3,end:THREE.Vector3,hull=0,skip?:(actor:Actor)=>boolean,teammates=false){
    let nearest=start.distanceTo(end)+1e-6,found:Actor|null=null,foundBone=-1,foundBox=-1;
    const result=this.traceResult;
    for(const actor of this.actors()){
      if(actor===owner || this.has(actor) || skip?.(actor) || (!teammates && this.passes(owner,actor)))continue;
      if(this.hitActor(actor,start,end,hull,nearest,result)){nearest=result.distance;found=actor;foundBone=result.bone;foundBox=result.box;traceBest.copy(traceHit);}
    }
    return found ? {point:traceBest.clone(),actor:found,bone:foundBone,box:foundBox} : null;
  }
  /**
   * Every character along a segment, the nearest first (a flame goes through a character and out the other side, so what stands behind
   * one is set alight as well; a bullet does not, and uses `trace`). `out` is emptied and filled; each character is there once.
   */
  traceAll(owner:Actor,start:THREE.Vector3,end:THREE.Vector3,hull:number,out:Actor[]):Actor[]{
    out.length=0;
    const length=start.distanceTo(end)+1e-6,result=this.traceResult,distances:number[]=[];
    for(const actor of this.actors()){
      if(actor===owner || this.has(actor) || this.passes(owner,actor))continue;
      if(this.hitActor(actor,start,end,hull,length,result)){
        let at=out.length;while(at>0 && distances[at-1]>result.distance)at--;
        out.splice(at,0,actor);distances.splice(at,0,result.distance);
      }
    }
    return out;
  }
  /** The first ragdoll (a corpse still lying there, not one burst into gibs) along a segment, by its hitboxes as it lies. */
  traceCorpse(start:THREE.Vector3,end:THREE.Vector3,hull=0){
    let nearest=start.distanceTo(end)+1e-6,found:{actor:Actor;point:THREE.Vector3;bone:number;distance:number}|null=null;
    for(const [actor,e] of this.entries){
      if(!(e.ragdoll instanceof ArticulatedRagdoll) || e.hidden)continue;
      if(this.hitActor(actor,start,end,hull,nearest,this.traceResult)){nearest=this.traceResult.distance;found={actor,point:traceHit.clone(),bone:this.traceResult.bone,distance:nearest};}
    }
    return found;
  }
  /**
   * A shot or a blow on a ragdoll (C_TFRagdoll::ImpactTrace): a push of 4000 along it on the body it struck (a blast's, on the whole
   * body), and its blood; the ragdoll wakes.
   */
  shoveCorpse(actor:Actor,bone:number,direction:THREE.Vector3,point?:THREE.Vector3,scale=1){
    const r=this.entries.get(actor)?.ragdoll;if(!(r instanceof ArticulatedRagdoll))return;
    r.push(bone>=0?bone:0,direction.clone().normalize().multiplyScalar(4000*scale));
    if(point && !this.frozen)this.blood(point.clone(),direction);
  }
  /** A blast reaching the ragdolls about it: each pushed away from it, as hard as its damage there (CalculateExplosiveDamageForce). */
  blastCorpses(position:THREE.Vector3,radius:number,damage:number){
    for(const [,e] of this.entries){
      const r=e.ragdoll;if(!(r instanceof ArticulatedRagdoll) || e.hidden)continue;
      const centre=r.bodies[0]?.p;if(!centre)continue;
      const distance=centre.distanceTo(position);if(distance>radius)continue;
      const force=Math.min(FORCE_CLAMP,damage*(1-0.5*distance/radius)*75*4);
      r.push(r.bodies[0].bone,centre.clone().sub(position).normalize().multiplyScalar(force));
    }
  }
  /** The group of a character's hitbox (1: the head, HITGROUP_HEAD), for a headshot. */
  hitGroup(actor:Actor,box:number){return box>=0?this.collisionModels.get(actor.particleModel?.path ?? "")?.hitboxes[box]?.group ?? 0:0;}
  private arrows(){
    if(!this.stuck){this.stuck=new StuckArrows();this.scene.add(this.stuck.group);}
    return this.stuck;
  }
  /**
   * A Huntsman arrow reaching a character (tf_projectile_arrow.cpp). It lies inside the hitbox it struck; the victim dies, and the
   * arrow either stays in its body, following the bone through the ragdoll, or, when a wall is within PIN_RANGE along its path,
   * pins the ragdoll there with the bolt left in the wall. `model` is the flying arrow (copied); `world` gives the scene bounds.
   * Returns the point of impact, or null when the segment hits nobody.
   */
  arrowStrike(owner:Actor,start:THREE.Vector3,end:THREE.Vector3,direction:THREE.Vector3,model:THREE.Object3D,floor:number,world:()=>THREE.Box3,
    kills:(hit:{actor:Actor;point:THREE.Vector3;bone:number;box:number})=>boolean=()=>true){
    const hit=this.trace(owner,start,end);if(!hit)return null;
    if(!this.enabled)return hit.point;
    const {actor,bone}=hit,box=bone>=0?this.collisionModels.get(actor.particleModel?.path ?? "")?.hitboxes[hit.box]:undefined;
    const boneMatrix=box?StuckArrows.boneMatrix(actor,box.bone):null;
    const dir=direction.clone().normalize();
    let spot=hit.point;
    if(box&&boneMatrix){const aabb=transformedBox(boneMatrix,box.min,box.max);spot=arrowSpot(aabb.min,aabb.max);}
    // (one it does not kill keeps the arrow in him: CTFProjectile_Arrow sticks it to the bone it struck)
    if(!kills(hit)){this.bleed(hit.point,dir);if(box)this.arrows().attach(model.clone(),actor,box.bone,new THREE.Matrix4().compose(spot,model.quaternion,new THREE.Vector3(1,1,1)));return hit.point;}
    if(!this.has(actor))this.ragdoll(actor,dir,floor,hit.point,"generic",undefined,hit.bone);
    if(!this.has(actor))return hit.point;
    const arrow=model.clone();
    const placed=new THREE.Matrix4().compose(spot,model.quaternion,new THREE.Vector3(1,1,1));
    const bounds=world(),wall=bounds.containsPoint(spot)?wallAlong(spot,dir,bounds):null,ragdoll=this.entries.get(actor)?.ragdoll;
    if(wall && box && ragdoll instanceof ArticulatedRagdoll && ragdoll.pin(box.bone,pinPosition(wall.point,dir))){
      this.arrows().fix(arrow,placed.setPosition(boltPlacement(wall.point,dir)));
    }else if(box)this.arrows().attach(arrow,actor,box.bone,placed);
    return hit.point;
  }
  private decals(){
    if(!this.decalSink){this.decalSink=this.createDecals();this.scene.add(this.decalSink.group);}
    return this.decalSink;
  }
  private blood(position:THREE.Vector3,direction:THREE.Vector3){
    if(!this.bloodSink){this.bloodSink=this.createPool();this.scene.add(this.bloodSink.group);if(this.frozen)this.bloodSink.freeze();}
    this.bloodSink.emit(position,direction,this.camera);
  }
  /** A character goes down (CTFPlayer::DeathSound picks its sound by how): ragdolled by a shot or a swing, or burst by a blast. */
  onDown:((actor:Actor,how:"generic"|"melee"|"explosion")=>void)|null=null;
  /**
   * A character dies and goes limp (C_TFRagdoll::CreateTFRagdoll): its ragdoll starts from the pose it was in, moving as the player
   * was (`velocity`, Source units a second: the game gives it the player's own; still when not given), under the damage force of what killed it, `force` (kg·in/s; a bullet's 2400 along `direction` when not
   * given) on the body of the bone it struck (`bone`, the force bone; -1: the pelvis), each axis clamped to ±15000 as the player keeps it.
   */
  ragdoll(actor:Actor,direction:THREE.Vector3,floor:number,hitPosition?:THREE.Vector3,how:"generic"|"melee"="generic",force?:THREE.Vector3,bone=-1,velocity=new THREE.Vector3()){
    if(!this.enabled || this.has(actor) || !actor.particleModel)return;
    this.onDown?.(actor,how);
    const {entry,root}=this.begin(actor,floor),bones=actor.particleModel.bones;
    floor=entry.floor;
    const frames=bones.map((_,i)=>root.clone().multiply(actor.particleBoneFrame(i)!));
    const push=(force ?? direction.clone().normalize().multiplyScalar(BULLET_FORCE)).clone().clampScalar(-FORCE_CLAMP,FORCE_CLAMP);
    if(hitPosition)this.blood(hitPosition.clone(),direction);
    const physics=this.physics.get(actor.particleModel.path);
    if(physics?.solids.length){const ragdoll=this.inWorld(new ArticulatedRagdoll(actor.particleModel,frames,physics,velocity,this.worldOf?.()?floor-4096:floor));ragdoll.push(bone>=0?bone:0,push);entry.ragdoll=ragdoll;}
    // (no physics: the whole body takes the push, as a character of about 100 kg)
    else entry.ragdoll=new SkeletonRagdoll(frames,bones.map(b=>b.parent),push.divideScalar(100).add(velocity),floor,bones.map(b=>b.name));
    // (his droppable items fall off him as he ragdolls too: C_TFRagdoll::CreateWearableGibs, after the ragdoll, with a spin of its own)
    void this.dropWearables(actor,entry,root,direction,new THREE.Vector3(Math.random()*120,Math.random()*120,0).multiplyScalar(Math.PI/180),floor);
    void this.dropWeapon(actor,entry,root,floor);
  }
  /** A hit that does not kill: the blood where it struck (the game's blood impact, TraceBleed). */
  bleed(point:THREE.Vector3,direction:THREE.Vector3){if(this.enabled && !this.frozen)this.blood(point.clone(),direction);}
  explodeActor(actor:Actor,direction:THREE.Vector3,floor:number,load:ShellLoader,blood=true){
    if(!this.enabled || this.has(actor))return;
    void this.gib(actor,direction,floor,load,blood).catch(error=>console.error("Could not explode character",error));
  }
  /**
   * The box the game measures a blast against: the player collision hull (tf_gamerules.cpp g_TFViewVectors, -24..24 by 0..82 around the
   * feet, scaled with the model), found by RadiusDamage through CollisionProp()->CalcNearestPoint. It does not skin the mesh, so a
   * crowd costs nothing per victim.
   */
  blastHull(actor:Actor){
    const root=TO_SOURCE.clone().multiply(actor.particleRootFrame()),p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();root.decompose(p,q,s);
    s.set(Math.abs(s.x)||1,Math.abs(s.y)||1,Math.abs(s.z)||1);
    return new THREE.Box3(new THREE.Vector3(p.x-24*s.x,p.y-24*s.y,p.z),new THREE.Vector3(p.x+24*s.x,p.y+24*s.y,p.z+82*s.z));
  }
  /** Most gib pieces that stay in the scene (twelve or so per character): the oldest ones go when a crowd's worth has burst. */
  static readonly MAX_GIB_PIECES=400;
  private dropPieces(e:Reaction){
    for(const p of e.pieces){(p.group.userData.wrapper as THREE.Group|undefined)?.removeFromParent();p.group.removeFromParent();p.skeleton?.dispose();}
    e.pieces=[];
  }
  /** The pieces' fade (C_PhysPropClientside::ClientThink): each goes see-through over GIB_FADEOUT_TIME once its fade time is up, then is gone. */
  private fadeGibs(e:Reaction,dt:number){
    if(!e.pieces.length)return;
    let gone=false;
    for(const p of e.pieces){
      p.age+=dt;
      if(p.age<p.fadeTime)continue;
      const alpha=1-(p.age-p.fadeTime)/GIB_FADEOUT_TIME;
      if(alpha<=0){(p.group.userData.wrapper as THREE.Group|undefined)?.removeFromParent();p.group.removeFromParent();p.skeleton?.dispose();this.fadedMaterials(p,null);gone=true;continue;}
      this.fadedMaterials(p,alpha);
    }
    if(gone)e.pieces=e.pieces.filter(p=>p.age<p.fadeTime+GIB_FADEOUT_TIME);
  }
  /** A fading piece draws with materials of its own (the shared ones stay opaque), at `alpha`; null lets them go. */
  private fadedMaterials(p:Piece,alpha:number|null){
    p.group.traverse(o=>{
      const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
      if(alpha===null){if(p.faded){const m=mesh.material as THREE.Material;m.dispose();}return;}
      if(!p.faded){const own=(mesh.material as THREE.Material).clone();own.transparent=true;own.depthWrite=false;mesh.material=own;}
      (mesh.material as THREE.Material).opacity=alpha;
    });
    if(alpha!==null)p.faded=true;
  }
  /** Removes the pieces of the oldest gibbed characters (the character stays gone) while there are more than MAX_GIB_PIECES. */
  private trimGibs(){
    let total=0;for(const e of this.entries.values())total+=e.pieces.length;
    for(const e of this.entries.values()){ // the map keeps the order the characters burst in
      if(total<=HitReactions.MAX_GIB_PIECES)break;
      if(!e.pieces.length)continue;
      total-=e.pieces.length;this.dropPieces(e);
    }
  }
  /** Blood bursts of one explosion: the nearest victims only, so a crowd does not flood the particle systems. */
  static readonly BLOOD_PER_EXPLOSION=8;
  /**
   * Who a blast reaches (RadiusDamage: the characters whose hull is within its radius), the nearest first, each with how far it is for the
   * damage (CTFRadiusDamageInfo::ApplyToEntity: the nearer of its feet and its middle) and the way from the blast to its middle.
   */
  blastVictims(owner:Actor,position:THREE.Vector3,radius:number){
    const victims:{actor:Actor;direction:THREE.Vector3;distance:number;centre:THREE.Vector3}[]=[];
    if(!this.enabled || radius<=0)return victims;
    for(const actor of this.actors())if(actor!==owner && !this.has(actor)) {
      const box=this.blastHull(actor);
      if(box.distanceToPoint(position)>radius)continue;
      const centre=box.getCenter(new THREE.Vector3()),feet=new THREE.Vector3(centre.x,centre.y,box.min.z);
      victims.push({actor,direction:centre.clone().sub(position).normalize(),distance:Math.min(position.distanceTo(centre),position.distanceTo(feet)),centre});
    }
    return victims.sort((x,y)=>x.distance-y.distance);
  }
  /** A character burst by a blast that killed it (CTFPlayer::ShouldGib); `blood` false past the first few of one explosion. */
  burst(actor:Actor,direction:THREE.Vector3,floor:number,load:ShellLoader,blood=true){
    if(!this.enabled || this.has(actor))return;
    void this.gib(actor,direction,floor,load,blood).catch(error=>console.error("Could not load player gibs",error));
  }
  private async gib(actor:Actor,direction:THREE.Vector3,floor:number,load:ShellLoader,blood=true){
    this.loader=load;
    const path=actor.particleModel?.path;if(!path)return;
    this.onDown?.(actor,"explosion");
    const {entry,root}=this.begin(actor,floor);floor=entry.floor;
    if(blood)this.blood(this.blastHull(actor).getCenter(new THREE.Vector3()),direction);
    const model=actor.particleModel!,boneFrames=model.bones.map((_,i)=>root.clone().multiply(actor.particleBoneFrame(i)!));
    try {
      const definitions=this.visibleGibs(actor,await this.gibDefinitions(path));if(!definitions.length)throw Error(`No break models in ${path}`);
      if(this.vision.pyro || this.vision.birthday)this.onPartyGib?.(actor,this.vision.birthday);
      // every piece loads at once (and is usually cached already), so the whole burst appears in one frame
      const assets=await Promise.all(definitions.map(d=>this.gibAsset(d.model,load)));
      if(this.entries.get(actor)!==entry)return;
      const pieces:Piece[]=[];entry.pieces=pieces;
      // one spin for the whole burst (CreatePlayerGibs: RandomFloat(0,120) about x and y, none about z, in degrees a second), which each
      // piece takes about its own axes (IPhysicsObject::AddVelocity's angular velocity is in the object's space)
      const spin=new THREE.Vector3(Math.random()*120,Math.random()*120,0).multiplyScalar(Math.PI/180);
      definitions.forEach((definition,n)=>{
        const {model:gib,metadata,physics,rig,meshes,materials}=assets[n],group=new THREE.Group();
        let matrix=root.clone();
        const bone=model.bones.findIndex(b=>b.name.toLowerCase()===definition.bone.toLowerCase());
        if(bone>=0)matrix.copy(boneFrames[bone]);
        else {const attachment=metadata.attachments.find(a=>a.name.toLowerCase()==="placementorigin");const origin=attachment ? new THREE.Vector3().setFromMatrixPosition(rig.bindWorld[attachment.bone].clone().multiply(attachment.local)) : new THREE.Vector3();matrix.multiply(new THREE.Matrix4().makeTranslation(...new THREE.Vector3().fromArray(definition.offset).sub(origin).toArray()));}

        const velocity=new THREE.Vector3().fromArray(definition.velocity);if(!velocity.lengthSq())velocity.copy(gibVelocity(direction));else velocity.transformDirection(root).multiplyScalar(new THREE.Vector3().fromArray(definition.velocity).length());
        // (BreakModelCreateSingle: the velocity off by up to 2.5 %, then the piece's burst away from the origin)
        velocity.multiplyScalar(1+(Math.random()*0.05-0.025));
        const burst=new THREE.Vector3().setFromMatrixPosition(matrix).sub(new THREE.Vector3().setFromMatrixPosition(root));velocity.addScaledVector(burst.normalize(),definition.burst);
        const angular=spin.clone().applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix)));
        const frames=rig.bindWorld.map(m=>matrix.clone().multiply(m));
        const simulation=gib.bones.length?this.inWorld(new ArticulatedRagdoll(gib,frames,physics,velocity,this.worldOf?.()?floor-4096:floor,angular)):null;
        const surfaceprop=assets[n].surfaceprop;
        if(simulation)simulation.onImpact=(point,speed)=>{
          if(!this.enabled || this.frozen)return;
          if(metadata.bloodSplat && !this.vision.pyro)this.decals().add(point,new THREE.Vector3(0,0,1));
          this.impactSound(surfaceprop,point,speed);
        };
        const renderBones=gib.bones.map(()=>{const b=new THREE.Bone();b.matrixAutoUpdate=false;b.matrixWorldAutoUpdate=false;return b;});
        const skeleton=renderBones.length?new THREE.Skeleton(renderBones,rig.poseToBone):null;
        frames.forEach((m,i)=>renderBones[i].matrixWorld.copy(m));skeleton?.update();
        for(const {mesh,geo} of meshes){
          const material=this.materials.material(materials.get(mesh.materials[actor.particleTeam] ?? mesh.material) ?? null);
          const object=skeleton?new THREE.SkinnedMesh(geo,material):new THREE.Mesh(geo,material);
          if(object instanceof THREE.SkinnedMesh){object.bindMode=THREE.DetachedBindMode;object.bind(skeleton!,new THREE.Matrix4());}
          object.frustumCulled=false;group.add(object);
        }
        if(!simulation)matrix.decompose(group.position,group.quaternion,group.scale);
        pieces.push({group,simulation,skeleton,age:0,fadeTime:definition.fadeTime>0?definition.fadeTime:Infinity});
      });
      entry.hidden=true;actor.setReactionHidden(true);this.stuck?.clearActor(actor);
      // (each gib's own particles: its trail of blood)
      const effects:{system:string;follow:boolean;frame:()=>THREE.Matrix4|null}[]=[];
      pieces.forEach((p,n)=>{
        const metadata=assets[n].metadata;
        for(const effect of metadata.effects ?? []){
          const attachment=effect.attachment?metadata.attachments.find(a=>a.name.toLowerCase()===effect.attachment!.toLowerCase()):null;
          if(effect.attachment && !attachment)continue;
          effects.push({system:effect.name,follow:effect.follow,frame:()=>{
            if(!p.group.parent || !p.skeleton || (p.faded && p.age>=p.fadeTime+GIB_FADEOUT_TIME))return null;
            const bone=p.skeleton.bones[attachment?.bone ?? 0];if(!bone)return null;
            const m=SOURCE_TO_VIEWER.clone().multiply(bone.matrixWorld);
            return attachment?m.multiply(attachment.local):m;
          }});
        }
      });
      if(effects.length)this.onGibEffects?.(entry,effects);
      void this.dropWearables(actor,entry,root,direction,spin,floor);
      void this.dropWeapon(actor,entry,root,floor);
      for(const piece of pieces){const wrapper=new THREE.Group();wrapper.matrixAutoUpdate=false;wrapper.matrix.copy(SOURCE_TO_VIEWER);wrapper.add(piece.group);this.scene.add(wrapper);piece.group.userData.wrapper=wrapper;}
      this.trimGibs();
    }catch(error){if(this.entries.get(actor)===entry){this.remove(actor);const down=this.onDown;this.onDown=null;this.ragdoll(actor,direction,floor);this.onDown=down;}throw error;}
  }
  step(dt:number,camera?:THREE.Camera){
    if(camera)this.camera=camera;
    this.bloodSink?.step(dt,camera,this.frozen);
    if(this.frozen)return;
    this.stuck?.step(dt);
    // Every awake articulated body costs solver time: with many of them, each gets fewer constraint iterations (looser joints, same motion).
    let awake=0;for(const e of this.entries.values()){if(e.ragdoll instanceof ArticulatedRagdoll && !e.ragdoll.sleeping)awake++;for(const p of e.pieces)if(p.simulation && p.simulation.joints.length && !p.simulation.sleeping)awake++;}
    const passes=awake<=4?SOLVER_PASSES:awake<=8?16:10;
    for(const e of this.entries.values()){
      if(e.ragdoll && (e.ragdoll instanceof ArticulatedRagdoll?e.ragdoll.step(dt,passes):e.ragdoll.step(dt))!==false)e.actor.setLive(e.ragdoll.pose(e.rootInverse));
      for(const p of e.pieces)if(p.simulation && p.skeleton && p.simulation.step(dt,passes)!==false){
        p.simulation.worlds().forEach((m,i)=>p.skeleton!.bones[i].matrixWorld.copy(m));p.skeleton.update();
      }
      this.fadeGibs(e,dt);
    }
    this.playImpactSounds();
  }
}
