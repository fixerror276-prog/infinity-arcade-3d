// Jolt Physics (debris), Recast Navigation (enemy paths), Effekseer (effects)
import * as T from 'three';
import initJolt from 'jolt-physics/wasm-compat';
import {init as initRecast, NavMeshQuery} from 'recast-navigation';
import {generateSoloNavMesh} from 'recast-navigation/generators';

// ---------- Jolt ----------
let J, jolt, bodies, debris=[];
async function setupJolt(){
  J=await initJolt();
  const STATIC=0, MOVING=1;
  const pairs=new J.ObjectLayerPairFilterTable(2);pairs.EnableCollision(STATIC,MOVING);pairs.EnableCollision(MOVING,MOVING);
  const bp=new J.BroadPhaseLayerInterfaceTable(2,2);
  bp.MapObjectToBroadPhaseLayer(STATIC,new J.BroadPhaseLayer(0));bp.MapObjectToBroadPhaseLayer(MOVING,new J.BroadPhaseLayer(1));
  const s=new J.JoltSettings();s.mObjectLayerPairFilter=pairs;s.mBroadPhaseLayerInterface=bp;
  s.mObjectVsBroadPhaseLayerFilter=new J.ObjectVsBroadPhaseLayerFilterTable(bp,2,pairs,2);
  jolt=new J.JoltInterface(s);J.destroy(s);bodies=jolt.GetPhysicsSystem().GetBodyInterface();
}
function body(sx,sy,sz,p,dynamic){
  const half=new J.Vec3(sx/2,sy/2,sz/2),shape=new J.BoxShape(half,Math.min(.02,sy/4)),pos=new J.RVec3(p.x,p.y,p.z),rot=new J.Quat(0,0,0,1);
  const cs=new J.BodyCreationSettings(shape,pos,rot,dynamic?J.EMotionType_Dynamic:J.EMotionType_Static,dynamic?1:0);
  const b=bodies.CreateBody(cs);bodies.AddBody(b.GetID(),dynamic?J.EActivation_Activate:J.EActivation_DontActivate);
  J.destroy(cs);J.destroy(pos);J.destroy(rot);J.destroy(half);return b;
}
const drop=b=>{const id=b.GetID();bodies.RemoveBody(id);bodies.DestroyBody(id)};
let statics=[];
export const physics={
  reset(){if(!jolt)return;debris.forEach(d=>{drop(d.b);d.m.removeFromParent()});statics.forEach(drop);debris=[];statics=[]},
  solid(x,y,z,sx,sy,sz){if(jolt)statics.push(body(sx,sy,sz,{x,y,z},false))},
  // hands a mesh over to the physics world
  add(mesh,sx,sy,sz,vx=0,vy=0,vz=0,life=2.5){if(!jolt)return false;
    if(debris.length>60){const d=debris.shift();drop(d.b);d.m.removeFromParent()}
    const b=body(sx,sy,sz,mesh.position,true),v=new J.Vec3(vx,vy,vz),w=new J.Vec3(Math.random()*8-4,Math.random()*8-4,Math.random()*8-4);
    bodies.SetLinearVelocity(b.GetID(),v);bodies.SetAngularVelocity(b.GetID(),w);J.destroy(v);J.destroy(w);debris.push({m:mesh,b,t:life});return true},
  step(dt){if(!jolt||!debris.length)return;jolt.Step(dt,1);
    for(const d of debris){const p=d.b.GetPosition(),q=d.b.GetRotation();d.m.position.set(p.GetX(),p.GetY(),p.GetZ());d.m.quaternion.set(q.GetX(),q.GetY(),q.GetZ(),q.GetW());d.t-=dt}
    debris=debris.filter(d=>d.t>0||(drop(d.b),d.m.removeFromParent(),false))},
};

// ---------- Recast ----------
let recastReady=false;
// floor size x size, walls: [{x,z,w,d}]
export function navigation(size,walls){
  if(!recastReady)return null;
  const pos=[],ind=[];
  const box=(x,y,z,w,h,d)=>{const g=new T.BoxGeometry(w,h,d);g.translate(x,y,z);const base=pos.length/3;pos.push(...g.attributes.position.array);for(const i of g.index.array)ind.push(base+i);g.dispose()};
  box(0,-.5,0,size,1,size);for(const w of walls)box(w.x,1.5,w.z,w.w,3,w.d);
  const r=generateSoloNavMesh(pos,ind,{cs:.25,ch:.2,walkableRadius:2,walkableHeight:5,walkableClimb:1});
  if(!r.success)return null;
  const q=new NavMeshQuery(r.navMesh);
  let dead=false;return{path(a,b){if(dead)return[];const res=q.computePath({x:a.x,y:0,z:a.z},{x:b.x,y:0,z:b.z});return res.success?res.path:[]},destroy(){if(dead)return;dead=true;q.destroy();r.navMesh.destroy()}};
}

// ---------- Effekseer ----------
let efk, ctx; const effects={};
function setupEffekseer(renderer){return new Promise(resolve=>{let settled=false;const done=()=>{if(!settled){settled=true;resolve()}};
  const E=window.effekseer;if(!E)return done();
  E.initRuntime('fx/effekseer.wasm',()=>{
    ctx=E.createContext();ctx.init(renderer.getContext());ctx.setRestorationOfStatesFlag(false);efk=ctx;
    for(const n of['Blow1','Cure1','ToonHit'])effects[n]=ctx.loadEffect(`fx/${n}.efkefc`,1,()=>{},m=>console.warn('effect',n,m));
    renderer.resetState();done()},()=>done())})}
export const fx={
  play(name,p,scale=1){const e=effects[name];if(!efk||!e||!e.isLoaded)return;const h=efk.play(e,p.x,p.y,p.z);if(h)h.setScale(scale,scale,scale)},
  clear(){efk?.stopAll()},
  render(renderer,camera,dt){if(!efk)return;camera.updateMatrixWorld();efk.setProjectionMatrix(camera.projectionMatrix.elements);efk.setCameraMatrix(camera.matrixWorldInverse.elements);efk.update(dt*60);renderer.resetState();efk.draw();renderer.resetState()},
};

export const setup=renderer=>Promise.allSettled([setupJolt(),initRecast().then(()=>recastReady=true),setupEffekseer(renderer)])
  .then(r=>r.forEach(x=>x.status==='rejected'&&console.error(x.reason)));
