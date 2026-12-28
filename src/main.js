import * as T from 'three';
import {physics,navigation,fx,setup} from './fx.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {App} from '@capacitor/app';

// ---------- shell basics ----------
const $=id=>document.getElementById(id);
const R=(a,b)=>a+Math.random()*(b-a), RI=n=>Math.random()*n|0, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const store={get(k,d){try{const v=localStorage.getItem('inf3d_'+k);return v===null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('inf3d_'+k,JSON.stringify(v))}catch{}}};

const renderer=new T.WebGLRenderer({canvas:$('c'),antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
const camera=new T.PerspectiveCamera(60,1,.1,200);
let scene, world;
function resize(){const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
addEventListener('resize',resize);addEventListener('orientationchange',()=>setTimeout(resize,60));resize();

renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
const focus=new T.Vector3();
let anims=[];
const GEO={box:new RoundedBoxGeometry(1,1,1,2,.08),ball:new T.SphereGeometry(.5,18,14),cyl:new T.CylinderGeometry(.5,.5,1,24),cone:new T.ConeGeometry(.5,1,16),gem:new T.OctahedronGeometry(.5)};
const MATS={};
const mat=c=>MATS[c]||(MATS[c]=new T.MeshStandardMaterial({color:c,roughness:.62,metalness:.14}));
function mesh(kind,c,sx=1,sy=sx,sz=sx,x=0,y=0,z=0,parent=world){const m=new T.Mesh(GEO[kind]||kind,mat(c));m.scale.set(sx,sy,sz);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m}
const group=(x=0,y=0,z=0,parent=world)=>{const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g};
const focusHit=()=>G?.hit?.()||focus;
function cam(x,y,z,lx=0,ly=0,lz=0){focus.set(lx,ly,lz);const k=camera.aspect<1?Math.min(1.7,.85/camera.aspect+.15):1;camera.position.set(lx+(x-lx)*k,ly+(y-ly)*k,lz+(z-lz)*k);camera.lookAt(lx,ly,lz)}

// ---------- sound ----------
let ac,muted=store.get('mute',false);
function beep(f=440,d=.08,type='square',v=.06){if(muted)return;try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();const o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+d);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+d)}catch{}}

// ---------- skins ----------
const SKINS=[['Sunny',0xffc233,0,'Street legend • yellow jacket'],['Mint',0x2ee6a6,50,'Tactical runner • mint jacket'],['Rose',0xff5d8f,120,'Pro racer • rose suit'],['Sky',0x4cc9ff,220,'Sky driver • blue jacket'],['Violet',0xb07cff,350,'Arena fighter • violet suit'],['Snow',0xf4f7ff,500,'Boss look • snow jacket']];
// validate saved data: corrupt/old localStorage must never crash the menu
let coins=store.get('coins',0);if(!Number.isFinite(coins)||coins<0)coins=0;coins=Math.floor(coins);
let owned=store.get('owned',[0]);if(!Array.isArray(owned))owned=[0];owned=[...new Set(owned.filter(i=>Number.isInteger(i)&&i>=0&&i<SKINS.length))];if(!owned.includes(0))owned.unshift(0);
let skin=store.get('skin',0);if(!Number.isInteger(skin)||skin<0||skin>=SKINS.length||!owned.includes(skin))skin=0;
if(typeof muted!=='boolean')muted=false;
const hero=()=>SKINS[skin][1];

// ---------- VoxelTools-style voxel shatter + Jolt Physics ----------
let parts=[];
function burst(p,c,n=14){const cols=[c,0xffc233,0xffffff];
  if(n>=14)for(let i=0;i<14;i++){const s=R(.18,.34),m=mesh('box',cols[i%3],s);m.position.set(p.x+R(-.3,.3),p.y+R(.1,.6),p.z+R(-.3,.3));if(!physics.add(m,s,s,s,R(-6,6),R(4,10),R(-6,6))){world.remove(m);break}}
  for(let i=0;i<n;i++){const m=mesh('box',cols[i%3],.16);m.position.copy(p);parts.push({m,v:new T.Vector3(R(-4.5,4.5),R(2,8),R(-4.5,4.5)),t:.75})}}
let shake=0;

// ---------- Terrain3D-style heightmap & UniRig-style skeletal character ----------
function sky(c){const k=document.createElement('canvas');k.width=2;k.height=256;const x=k.getContext('2d'),g=x.createLinearGradient(0,0,0,256),b=new T.Color(c);
  g.addColorStop(0,'#'+b.clone().multiplyScalar(.45).getHexString());g.addColorStop(.6,'#'+b.getHexString());g.addColorStop(1,'#'+b.clone().lerp(new T.Color(0xffc9a8),.35).getHexString());
  x.fillStyle=g;x.fillRect(0,0,2,256);const t=new T.CanvasTexture(k);t.colorSpace=T.SRGBColorSpace;return t}
// procedural 3D terrain hills outside the playable road/arena
function terrain3d(edge,w=70,d=120,colA=0x1e5631,colB=0x2e7d32){
  const g=new T.PlaneGeometry(w,d,28,28);g.rotateX(-Math.PI/2);
  const pos=g.attributes.position,cols=new Float32Array(pos.count*3),c1=new T.Color(colA),c2=new T.Color(colB),tmp=new T.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i)-45,ax=Math.abs(x);
    const k=clamp((ax-edge)/8,0,1);
    const h=k*(Math.sin(x*.22)*Math.cos(z*.18)*2.6+Math.sin(x*.5+z*.3)*.9+1.1);
    pos.setY(i,h-.32);pos.setZ(i,z);
    tmp.copy(c1).lerp(c2,clamp(h/4,0,1));cols[i*3]=tmp.r;cols[i*3+1]=tmp.g;cols[i*3+2]=tmp.b;
  }
  g.setAttribute('color',new T.BufferAttribute(cols,3));g.computeVertexNormals();
  const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:.05}));
  m.receiveShadow=true;world.add(m);return m;
}
// trees, neon streetlamps, and cyber buildings scrolling toward the camera
function roadside(edge,speedOf){terrain3d(edge+1.5);const all=[];for(let i=0;i<18;i++)for(const side of[-1,1]){const g=group(side*(edge+R(.8,3)),0,6-i*5+R(-1,1));
      if(Math.random()<.55){mesh('cyl',0x8d5524,.35,1.2,.35,0,.6,0,g);mesh('cone',0x2ecc71,1.8,1.8,1.8,0,2,0,g);mesh('cone',0x55e08a,1.3,1.4,1.3,0,2.9,0,g)}
      else{const h=R(2.5,6.5);mesh('box',[0x6c5ce7,0xfd9644,0x45aaf2,0xfc5c65][RI(4)],2,h,2,side*1.2,h/2,0,g);for(let y=1;y<h-.4;y+=1.1)mesh('box',0xfff3b0,.05,.45,.45,side*.18,y,0,g)}
      if(i%3===0){mesh('cyl',0x2c3e50,.1,2.6,.1,-side*.4,1.3,0,g);mesh('box',0x4cc9ff,.35,.1,.18,-side*.25,2.6,0,g)}
      all.push(g)}
  anims.push(dt=>{for(const g of all){g.position.z+=speedOf()*dt;if(g.position.z>10)g.position.z-=90}})}
// soft floating shapes in the distance
function floaters(c,n=22,follow=false){const g=group();const list=[];for(let i=0;i<n;i++){const m=mesh(i%2?'gem':'ball',c,R(.3,1.1),R(.3,1.1),R(.3,1.1),R(-22,22),R(-6,18),R(-34,-18),g);m.castShadow=m.receiveShadow=false;list.push({m,p:R(0,6),y:m.position.y})}
  anims.push((dt,t)=>{if(follow)g.position.set(focus.x,focus.y,focus.z);for(const o of list){o.m.rotation.y+=dt*.5;o.m.position.y=o.y+Math.sin(t+o.p)*.8}})}
// articulated skeletal hero rig (UniRig-inspired joints: hip, torso, head, upper/lower limbs)
function runner(c){
  const g=group(),hip=group(0,.82,0,g),torso=group(0,0,0,hip);
  mesh('box',0x1b1f32,.72,.28,.44,0,.02,0,hip);
  mesh('box',c,.78,.72,.48,0,.44,0,torso);
  mesh('box',0x1b1f32,.36,.52,.52,0,.44,0,torso);
  mesh('box',0x2d3436,.42,.48,.22,0,.46,-.26,torso);
  const head=group(0,.9,0,torso);
  mesh('ball',0xffe0bd,.54,.58,.54,0,.2,0,head);
  mesh('box',0x111111,.46,.14,.14,0,.24,.23,head);
  mesh('box',0x1f2438,.58,.18,.62,0,.44,.04,head);
  const seg=(x,y,col,w,h,parent)=>{const j=group(x,y,0,parent);mesh('box',col,w,h,w,0,-h/2,0,j);return j};
  const arm=(x)=>{const sh=seg(x,.74,c,.21,.4,torso),el=seg(0,-.4,0x1f2438,.18,.38,sh);mesh('box',0x111111,.22,.14,.22,0,-.4,0,el);return{sh,el}};
  const leg=(x)=>{const hp=seg(x,-.06,0x1f2438,.26,.42,hip),kn=seg(0,-.42,0x2d3436,.22,.4,hp);mesh('box',c,.26,.16,.36,0,-.4,.06,kn);return{hp,kn}};
  const la=arm(-.52),ra=arm(.52),ll=leg(-.2),rl=leg(.2);
  g.run=(t,air)=>{
    const s=Math.sin(t*14),a=air?.85:s*.95;
    ll.hp.rotation.x=a;rl.hp.rotation.x=-a;
    ll.kn.rotation.x=air?.7:Math.max(0,-s)*1.1;rl.kn.rotation.x=air?.7:Math.max(0,s)*1.1;
    la.sh.rotation.x=air?-2.4:-a*.85;ra.sh.rotation.x=air?-2.4:a*.85;
    la.el.rotation.x=-.6;ra.el.rotation.x=-.6;
    torso.rotation.x=air?.12:.18;torso.rotation.y=air?0:s*.12;
    hip.position.y=air?.86:.82+Math.abs(Math.cos(t*14))*.08;
  };
  g.pose=(mode,t=0)=>{
    const b=Math.sin(t*6)*.06;
    ll.hp.rotation.x=-.18;rl.hp.rotation.x=.22;ll.kn.rotation.x=.28;rl.kn.rotation.x=.28;
    hip.position.y=.78+Math.abs(b)*.4;torso.rotation.x=.08;torso.rotation.y=0;
    la.sh.rotation.x=-1.1+b;ra.sh.rotation.x=-1.1-b;la.el.rotation.x=-1.3;ra.el.rotation.x=-1.3;
    if(mode==='punch'){torso.rotation.y=-.45;torso.rotation.x=.22;ra.sh.rotation.x=-1.65;ra.el.rotation.x=-.1;la.sh.rotation.x=-1.4;la.el.rotation.x=-1.7}
    else if(mode==='block'){hip.position.y=.68;torso.rotation.x=.2;la.sh.rotation.x=-1.7;ra.sh.rotation.x=-1.7;la.el.rotation.x=-1.9;ra.el.rotation.x=-1.9}
    else if(mode==='dodge'){torso.rotation.x=-.28;torso.rotation.y=.35;hip.position.y=.72}
    else if(mode==='stun'){torso.rotation.x=-.35;la.sh.rotation.x=-.5;ra.sh.rotation.x=-.5;la.el.rotation.x=-.3;ra.el.rotation.x=-.3}
  };
  return g;
}

// ---------- state ----------
let G=null, cur=null, score=0, alive=false, paused=false, run=null, overAt=0;
const api={
  add(n=1){if(!alive)return;score+=n;coins+=1;beep(520+Math.min(score,30)*18,.07,'triangle');hud()},
  die(){if(!alive)return;alive=false;overAt=performance.now();shake=.45;fx.play('Blow1',focusHit(),.6);beep(120,.35,'sawtooth',.12);store.set('coins',coins);
    const best=store.get('best_'+cur.id,0);if(score>best)store.set('best_'+cur.id,score);
    if(run){run.lives--;run.total+=score}
    setTimeout(()=>showOver(score>best),550)},
};

// =================================================================
//  GAMES  (each returns {update(dt,t), tap?, swipe?, move?, up?})
// =================================================================
const GAMES=[];
const game=(id,name,icon,color,help,goal,make)=>GAMES.push({id,name,icon,color,help,goal,make});

// 1. Lane runner
game('lane','Lane Dash','🏃',0x243b6b,'Swipe ← → lane badlo, ↑ ya tap se jump',12,()=>{
  cam(0,5,8,0,1,-5);
  mesh('box',0x34495e,7.5,.2,120,0,-.1,-45);
  const lines=[];for(let i=0;i<40;i++)for(const x of[-1.15,1.15])lines.push(mesh('box',0x8fa3c4,.08,.02,1.4,x,.02,-i*3));
  const p=runner(hero());let lane=0,y=0,vy=0,speed=11,next=0,obs=[],tm=0;
  mesh('box',0x3a7d44,40,.1,120,0,-.3,-45);roadside(4.2,()=>alive?speed:0);
  const jump=()=>{if(y<=0){vy=8.5;beep(300,.1,'sine')}};
  physics.solid(0,-.5,0,9,1,20);
  return{hit:()=>p.position,tap:jump,swipe(d){if(d==='left')lane=Math.max(-1,lane-1);if(d==='right')lane=Math.min(1,lane+1);if(d==='up')jump()},
  update(dt){speed=Math.min(26,speed+dt*.3);
    tm+=dt;vy-=24*dt;y=Math.max(0,y+vy*dt);p.run(tm,y>0);p.rotation.z=(p.position.x-lane*2.3)*.12;p.position.x+=(lane*2.3-p.position.x)*Math.min(1,dt*14);p.position.y=y;
    for(const l of lines){l.position.z+=speed*dt;if(l.position.z>6)l.position.z-=120}
    next-=speed*dt;if(next<=0){next=R(9,13);const free=RI(3)-1;
      for(const x of[-1,0,1])if(x!==free&&Math.random()<.7){const low=Math.random()<.35;const m=mesh('box',low?0xffb347:0xe74c3c,1.6,low?.6:2.4,.8,x*2.3,low?.3:1.2,-70);obs.push({m,h:low?.6:2.4})}
      obs.push({m:mesh('box',0x000000,.01,.01,.01,0,-5,-70),h:0,mark:true})}
    for(const o of obs){o.m.position.z+=speed*dt;const z=o.m.position.z;
      if(!o.mark&&Math.abs(z)<.7&&Math.abs(o.m.position.x-p.position.x)<1.2&&y<o.h-.1){api.die();burst(p.position,hero())}
      if(o.mark&&!o.done&&z>0){o.done=true;api.add()}}
    obs=obs.filter(o=>o.m.position.z<8||!world.remove(o.m));
  }}});

// 2. Traffic dodge
game('traffic','Traffic Weave','🚗',0x1d4e4a,'Left/right hold karke gaadi chalao',10,()=>{
  cam(0,9,8,0,0,-6);
  mesh('box',0x2d3436,9,.2,120,0,-.1,-45);for(const x of[-4.7,4.7])mesh('box',0xf1c40f,.2,.3,120,x,.1,-45);
  const car=(c,x,z)=>{const g=group(x,0,z);mesh('box',c,1.3,.5,2.3,0,.5,0,g);mesh('box',0xdfe9f3,1.1,.45,1.1,0,.95,.1,g);for(const a of[-.68,.68])for(const b of[-.7,.7]){const w=group(a,.28,b,g);mesh('cyl',0x111111,.56,.26,.56,0,0,0,w).rotation.z=Math.PI/2;mesh('box',0xbdc3c7,.28,.34,.09,0,0,0,w);anims.push(dt=>w.rotation.x-=dt*14)}
    for(const a of[-.4,.4]){mesh('box',0xfff7c2,.25,.15,.05,a,.55,-1.17,g);mesh('box',0xff2d2d,.25,.15,.05,a,.55,1.17,g)}return g};
  const p=car(hero(),0,1);let dir=0,keys=0,speed=14,next=0,obs=[];mesh('box',0x2f8f83,40,.1,120,0,-.3,-45);roadside(5.4,()=>alive?speed:0);
  physics.solid(0,-.5,0,10,1,20);
  return{hit:()=>p.position,down(x){dir=x<0?-1:1},up(){dir=0},keyHold(k){keys=k},
  update(dt){speed=Math.min(34,speed+dt*.45);const d=keys||dir;
    p.position.x=clamp(p.position.x+d*8.5*dt,-3.8,3.8);p.rotation.y=-d*.18;p.rotation.z=d*.06;
    next-=speed*dt;if(next<=0){next=R(7,11);obs.push({m:car([0xe74c3c,0x3498db,0x9b59b6,0xecf0f1][RI(4)],[-3.2,-1.1,1.1,3.2][RI(4)],-70)})}
    for(const o of obs){o.m.position.z+=speed*.75*dt;const q=o.m.position;
      if(Math.abs(q.z-p.position.z)<2.1&&Math.abs(q.x-p.position.x)<1.25){burst(p.position,hero());api.die()}
      if(!o.done&&q.z>p.position.z+2){o.done=true;api.add()}}
    obs=obs.filter(o=>o.m.position.z<12||!world.remove(o.m));
  }}});

// 3. Stacker
game('stack','Stack Tower','🧱',0x4a235a,'Tap karke block sahi jagah giraao',8,()=>{
  let w=4,d=4,y=0,x=0,z=0,axis='x',t=0,n=0,camY=0;const col=i=>new T.Color().setHSL((i*.045)%1,.7,.6).getHex();
  mesh('box',0x6c5ce7,4,6,4,0,-3.5,0);
  let m;physics.solid(0,-3.5,0,4,6,4);
  const spawn=()=>{n++;axis=n%2?'x':'z';y+=1;m=mesh('box',col(n),w,1,d,x,y-1,z);t=0};spawn();
  return{hit:()=>m.position,tap(){const off=m.position[axis]-(axis==='x'?x:z),size=axis==='x'?w:d,over=size-Math.abs(off);
      if(over<=0){if(!physics.add(m,m.scale.x,1,m.scale.z))world.remove(m);api.die();return}
      if(Math.abs(off)<.18){m.position[axis]=axis==='x'?x:z;beep(900,.15,'sine');fx.play('Cure1',m.position,1)}
      else{const c=(axis==='x'?x:z)+off/2;if(axis==='x'){x=c;w=over}else{z=c;d=over}m.position[axis]=c;m.scale[axis]=over;
        const cut=m.position.clone();cut[axis]=c+Math.sign(off)*(over+Math.abs(off))/2;const cw=axis==='x'?Math.abs(off):w,cd=axis==='z'?Math.abs(off):d;
        const piece=mesh('box',col(n),cw,1,cd);piece.position.copy(cut);if(!physics.add(piece,cw,1,cd,axis==='x'?Math.sign(off):0,0,axis==='z'?Math.sign(off):0))world.remove(piece)}
      physics.solid(m.position.x,m.position.y,m.position.z,m.scale.x,1,m.scale.z);
      api.add();spawn()},
  update(dt){t+=dt*Math.min(4,1.8+n*.05);if(alive)m.position[axis]=(axis==='x'?x:z)-Math.cos(t)*5.5;
    camY+=(y-camY)*Math.min(1,dt*5);cam(10,camY+8,10,0,camY-1.5,0)}}});

// 4. Spiral drop
game('spiral','Spiral Drop','🌀',0x14324f,'Drag karke tower ghumao, gap se girao',12,()=>{
  const tower=group();mesh('cyl',0xb2bec3,1.6,600,1.6,0,-290,0,tower);
  const N=12,A=Math.PI*2/N,seg=new T.CylinderGeometry(3,3,.4,4,1,false,-A/2,A);
  const wedge=new T.RingGeometry(.8,3,3,1,-A/2,A);const shape=new T.ExtrudeGeometry((()=>{const s=new T.Shape();s.absarc(0,0,3,-A/2,A/2,false);s.absarc(0,0,.8,A/2,-A/2,true);return s})(),{depth:.4,bevelEnabled:false});shape.rotateX(-Math.PI/2);
  let floors=[],made=0;
  const floor=()=>{const y=-made*3.2,g=group(0,y,0,tower),gap=RI(N),kinds=[];
    for(let i=0;i<N;i++){const open=(i-gap+N)%N<3;const bad=!open&&made>1&&Math.random()<Math.min(.3,.08+made*.006);kinds[i]=open?0:bad?2:1;
      if(!open){const m=mesh(shape,bad?0xe74c3c:0x00cec9,1,1,1,0,0,0,g);m.rotation.y=i*A}}
    floors.push({g,y,kinds});made++};
  for(let i=0;i<8;i++)floor();
  const b=mesh('ball',hero(),.8,.8,.8,0,2,2);let vy=0,last=null;
  return{hit:()=>b.position,move(dx){tower.rotation.y+=dx*.012},keyHold(k){this.k=k},
  update(dt){tower.rotation.y+=(this.k||0)*3.2*dt;const py=b.position.y;vy=Math.max(-13,vy-22*dt);b.position.y+=vy*dt;
    const f=floors[0];
    if(vy<0&&py-.4>=f.y+.4&&b.position.y-.4<f.y+.4){
      // world angle of ball is -90deg in shape space (+z)
      let a=(-Math.PI/2-tower.rotation.y)%(Math.PI*2);if(a<0)a+=Math.PI*2;const i=Math.round(a/A)%N,k=f.kinds[i];
      if(k===0){floors.shift();tower.remove(f.g);floor();api.add()}
      else if(k===2){api.die();burst(b.position,hero());b.visible=false;vy=0}
      else{b.position.y=f.y+.8;vy=8.5;beep(220,.05,'sine')}}
    cam(0,b.position.y+6,10,0,b.position.y-1.5,0)}}});

// 5. Zigzag
game('zigzag','Zigzag Road','⚡',0x5a2d0c,'Tap karke direction badlo, road se mat giro',15,()=>{
  let tiles=[],tx=0,tz=0,run=5;
  const add=(x,z)=>tiles.push({x,z,m:mesh('box',0xfab1a0,1.6,4,1.6,x,-2,z),gem:Math.random()<.2?mesh('gem',0x74f7ff,.6,.8,.6,x,.8,z):null});
  for(let i=0;i<5;i++)add(0,-i*1.6+1.6*2),tz=-i*1.6+3.2;
  let dirX=true;const grow=()=>{if(run--<=0){dirX=!dirX;run=RI(4)}dirX?tx+=1.6:tz-=1.6;add(tx,tz)};
  for(let i=0;i<40;i++)grow();
  const b=mesh('ball',hero(),.7,.7,.7,0,.35,0);let h=false,speed=5,vy=0,dist=0;
  return{hit:()=>b.position,tap(){h=!h;beep(400,.04)},
  update(dt){speed=Math.min(10,speed+dt*.09);const s=speed*dt;h?b.position.x+=s:b.position.z-=s;h?b.rotation.z-=s*2.8:b.rotation.x-=s*2.8;
    const on=tiles.some(t=>Math.abs(t.x-b.position.x)<.95&&Math.abs(t.z-b.position.z)<.95);
    if(!on){api.die()}
    dist+=s;if(dist>2.4){dist=0;api.add()}
    for(const t of tiles){if(t.gem){t.gem.rotation.y+=dt*3;if(Math.hypot(t.x-b.position.x,t.z-b.position.z)<.6){world.remove(t.gem);t.gem=null;api.add(3)}}}
    while(tiles.length&&(tiles[0].z-b.position.z>9||b.position.x-tiles[0].x>9)){const t=tiles.shift();world.remove(t.m);if(t.gem)world.remove(t.gem);grow()}
    cam(b.position.x-4,9,b.position.z+8,b.position.x+1,0,b.position.z-2)},
  dead(dt){vy-=20*dt;b.position.y+=vy*dt}}});

// 6. Flappy
game('flap','Flappy Cube','🐤',0x0b5563,'Tap karke udo, pillars ke beech se niklo',8,()=>{
  cam(2,0,13,2,0,0);mesh('box',0x27ae60,60,1,4,0,-6,0);
  const b=mesh('box',hero(),.8,.8,.8,-1.5,0,0);let vy=0,pipes=[],next=0,started=false;
  const wings=[-1,1].map(z=>mesh('box',0xffffff,.55,.14,.5,-.1,0,z*.62,b));mesh('cone',0xff7f11,.35,.45,.35,.68,-.05,0,b).rotation.z=-Math.PI/2;mesh('ball',0x111111,.18,.18,.18,.32,.22,.45,b);
  anims.push((dt,t)=>wings.forEach((w,i)=>w.rotation.x=Math.sin(t*(vy>0?30:12))*.7*(i?-1:1)));
  physics.solid(0,-6,0,60,1,4);
  return{hit:()=>b.position,tap(){started=true;vy=6.6;beep(350,.06,'sine')},
  update(dt){if(!started){b.position.y=Math.sin(performance.now()/300)*.3;return}
    vy-=18*dt;b.position.y+=vy*dt;b.rotation.z=clamp(vy*.08,-.8,.5);
    const sp=Math.min(8,4.5+score*.08);next-=sp*dt;
    if(next<=0){next=6;const c=R(-2.4,2.8),gap=Math.max(3,4-score*.03);
      pipes.push({c,gap,a:mesh('box',0x55efc4,1.4,12,1.4,13,c+gap/2+6,0),b:mesh('box',0x55efc4,1.4,12,1.4,13,c-gap/2-6,0)})}
    for(const p of pipes){p.a.position.x-=sp*dt;p.b.position.x-=sp*dt;const x=p.a.position.x;
      if(Math.abs(x-b.position.x)<1.05&&Math.abs(b.position.y-p.c)>p.gap/2-.35){burst(b.position,hero());api.die()}
      if(!p.done&&x<b.position.x-1){p.done=true;api.add()}}
    pipes=pipes.filter(p=>p.a.position.x>-12||(world.remove(p.a),world.remove(p.b),false));
    if(b.position.y<-5.1||b.position.y>7)api.die()}}});

// 7. Road hopper
game('hop','Road Hopper','🐸',0x1e5128,'Tap/↑ aage, swipe ← → side',10,()=>{
  let rows=[],row=0,col=0,far=0,made=-4;
  const p=group();mesh('box',hero(),.8,.7,.8,0,.55,0,p);mesh('box',0x111111,.15,.15,.1,-.2,.75,-.42,p);mesh('box',0x111111,.15,.15,.1,.2,.75,-.42,p);
  const make=()=>{const i=made++,road=i>1&&Math.random()<.65;const g=group(0,0,-i*1.4);
    mesh('box',road?0x2d3436:(i%2?0x6ab04c:0x7ed56f),30,.4,1.4,0,-.2,0,g);
    const cars=[];if(road){const v=R(2,3.5+Math.min(4,i*.05))*(Math.random()<.5?-1:1),off=R(0,8);for(let k=0;k<2;k++)cars.push({m:mesh('box',[0xe74c3c,0xf39c12,0x3498db][RI(3)],2,.8,1,k*11+off-11,.45,0,g),v})}
    rows.push({i,g,cars})};
  while(made<18)make();
  const step=(r,c)=>{row=Math.max(far-2,row+r);col=clamp(col+c,-5,5);beep(500,.04,'sine');if(row>far){far=row;api.add()}while(made<far+18)make()};
  physics.solid(0,-.5,-60,40,1,200);
  return{hit:()=>p.position,tap(){step(1,0)},swipe(d){d==='up'?step(1,0):d==='down'?step(-1,0):d==='left'?step(0,-1):step(0,1)},
  update(dt){p.position.x+=(col*1.3-p.position.x)*Math.min(1,dt*18);p.position.z+=(-row*1.4-p.position.z)*Math.min(1,dt*18);
    const gap=Math.min(1,Math.hypot(col*1.3-p.position.x,-row*1.4-p.position.z)/1.4);p.position.y=Math.sin(gap*Math.PI)*.7;p.scale.set(1-gap*.15,1+gap*.3,1-gap*.15);
    for(const r of rows)for(const c of r.cars){c.m.position.x+=c.v*dt;if(c.m.position.x>11)c.m.position.x=-11;if(c.m.position.x<-11)c.m.position.x=11;
      if(r.i===row&&Math.abs(c.m.position.x-p.position.x)<1.35&&Math.abs(p.position.z+row*1.4)<.6){p.scale.y=.25;api.die()}}
    rows=rows.filter(r=>r.i>far-8||(world.remove(r.g),false));
    cam(3,9,p.position.z+8,0,0,p.position.z-2)}}});

// 8. Charge jump
game('jump','Block Jump','🦘',0x3b1f5e,'Dabaye rakho power ke liye, chhodo to jump',8,()=>{
  let list=[],x=0;const plat=(px,w)=>list.push({x:px,w,m:mesh('box',new T.Color().setHSL(Math.random(),.6,.6).getHex(),w,3,2.5,px,-1.5,0)});
  plat(0,2.6);const more=()=>{const last=list[list.length-1],w=R(1.2,2.6);x=last.x+last.w/2+R(1,4.2)+w/2;plat(x,w)};more();more();
  const b=mesh('box',hero(),.8,.8,.8,0,.4,0);let idx=0,power=0,charging=false,fly=false,vx=0,vy=0;
  return{hit:()=>b.position,down(){if(!fly){charging=true;power=0}},up(){if(charging){charging=false;fly=true;vx=2+power*8;vy=7+power*3;b.scale.y=.8;beep(300+power*400,.1,'sine')}},
  update(dt){if(charging){power=Math.min(1,power+dt*.85);b.scale.y=.8-power*.45;b.position.y=b.scale.y/2}
    if(fly){vy-=22*dt;b.position.x+=vx*dt;const py=b.position.y;b.position.y+=vy*dt;b.rotation.z-=dt*6;
      if(vy<0&&py>=.4&&b.position.y<=.4){const j=list.findIndex(p=>Math.abs(p.x-b.position.x)<p.w/2+.3);
        if(j>=0){fly=false;b.position.y=.4;b.rotation.z=0;if(j>idx){api.add(j-idx);idx=j;more();if(idx>3){world.remove(list.shift().m);idx--}}}}
      if(b.position.y<-6)api.die()}
    cam(b.position.x+1,4,11,b.position.x+2.5,0,0)},
  dead(dt){vy-=22*dt;b.position.y+=vy*dt}}});

// 9. Color gate
game('color','Color Gate','🎨',0x222244,'Tap se color badlo, same color wali deewar se niklo',10,()=>{
  cam(0,4,8,0,1,-4);mesh('box',0x3d3d5c,4,.2,100,0,-.1,-40);
  const C=[0xff4757,0x2ed573,0x1e90ff];let k=0,speed=9,next=0,walls=[];const b=mesh('ball',C[0],1.2,1.2,1.2,0,.6,0);
  physics.solid(0,-.5,0,4,1,30);
  return{hit:()=>b.position,tap(){k=(k+1)%3;b.material=mat(C[k]);beep(300+k*150,.06)},
  update(dt){speed=Math.min(22,speed+dt*.22);b.rotation.x-=speed*dt;next-=speed*dt;
    if(next<=0){next=13;const c=RI(3);walls.push({c,m:mesh('box',C[c],4,2.8,.3,0,1.4,-50)})}
    for(const w of walls){w.m.position.z+=speed*dt;if(!w.done&&w.m.position.z>-.6){w.done=true;if(w.c===k){api.add();burst(w.m.position,C[k],20);w.m.visible=false}else{api.die();burst(b.position,C[k])}}}
    walls=walls.filter(w=>w.m.position.z<8||!world.remove(w.m))}}});

// 10. Tunnel
game('tunnel','Tunnel Spin','🕳️',0x05050f,'Drag ya ← → se tunnel ghumao, blocks se bacho',10,()=>{
  cam(0,-.6,5,0,-1.2,-6);const spin=group();const N=10,A=Math.PI*2/N;let rings=[],slabs=[],speed=12,next=0;
  const slot=(i,r,o)=>{const a=i*A;o.position.x=Math.cos(a)*r;o.position.y=Math.sin(a)*r;o.rotation.z=a+Math.PI/2};
  for(let k=0;k<20;k++){const g=group(0,0,-k*4,spin);for(let i=0;i<N;i++)slot(i,3.4,mesh('box',(i+k)%2?0x273c75:0x40407a,2.15,.15,3.8,0,0,0,g));rings.push(g)}
  const b=mesh('ball',hero(),.7,.7,.7,0,-2.9,0);
  return{hit:()=>b.position,move(dx){spin.rotation.z+=dx*.012},keyHold(k){this.k=k},
  update(dt){speed=Math.min(30,speed+dt*.35);spin.rotation.z+=(this.k||0)*3.5*dt;b.rotation.x-=speed*dt;
    for(const g of rings){g.position.z+=speed*dt;if(g.position.z>6)g.position.z-=80}
    next-=speed*dt;if(next<=0){next=R(11,15);const gap=RI(N),n=Math.min(6,2+(score/5|0));
      const g=group(0,0,-65,spin);const ids=[...Array(N).keys()].filter(i=>i!==gap).sort(()=>Math.random()-.5).slice(0,n);
      for(const i of ids)slot(i,2.7,mesh('box',0xff6b6b,1.6,1.3,.7,0,0,0,g));slabs.push({g,ids})}
    for(const s of slabs){s.g.position.z+=speed*dt;
      if(!s.done&&s.g.position.z>-.3){s.done=true;let a=(-Math.PI/2-spin.rotation.z)%(Math.PI*2);if(a<0)a+=Math.PI*2;
        if(s.ids.includes(Math.round(a/A)%N)){api.die();burst(b.position,hero())}else api.add()}}
    slabs=slabs.filter(s=>s.g.position.z<6||!spin.remove(s.g))}}});

// 11. Pin throw
game('pin','Pin Spin','📌',0x4a1525,'Tap se pin maaro, doosri pin se mat takrao',10,()=>{
  cam(0,0,13,0,-.8,0);const wheel=group(0,1,0);const core=mesh('cyl',0xf8c291,3,1,3,0,0,0,wheel);core.rotation.x=Math.PI/2;
  let pins=[],level=0,left=0,t=0,fly=null;
  const pin=(parent,c)=>{const g=group(0,0,0,parent);mesh('box',0xdfe6e9,.1,1.6,.1,0,.8,0,g);mesh('ball',c,.45,.45,.45,0,0,0,g);return g};
  const stick=(a,c)=>{const g=pin(wheel,c);g.position.set(Math.cos(a)*2.8,Math.sin(a)*2.8,0);g.rotation.z=a+Math.PI/2;pins.push({a,g})};
  const newLevel=()=>{pins.forEach(p=>wheel.remove(p.g));pins=[];level++;left=6+Math.min(6,level);for(let i=0;i<Math.min(5,level);i++)stick(i*Math.PI*2/Math.min(5,level)+R(0,.4),0x74b9ff)};newLevel();
  const ready=pin(world,hero());ready.position.set(0,-4.6,0);
  return{hit:()=>wheel.position,tap(){if(!fly){fly=pin(world,hero());fly.position.set(0,-4.6,0);beep(600,.04)}},
  update(dt){t+=dt;const s=level>2?1.6+Math.sin(t*1.3)*1.4:1.4+level*.25;wheel.rotation.z+=s*dt*(level%2?1:-1);
    if(fly){fly.position.y+=30*dt;if(fly.position.y>=-1.8){const a=-Math.PI/2-wheel.rotation.z;world.remove(fly);fly=null;
      const hit=pins.some(p=>Math.abs(Math.atan2(Math.sin(p.a-a),Math.cos(p.a-a)))<.17);
      stick(a,hit?0xff0000:hero());if(hit)api.die();else{api.add();if(--left<=0){burst(wheel.position,0xf8c291,30);newLevel()}}}}}}});

// 12. Arena survivor
game('arena','Arena Survivor','⚔️',0x1b2a1b,'Finger drag / arrows se bhago; hero khud shoot karta hai',15,()=>{
  cam(0,17,10,0,0,0);mesh('box',0x3b5d3b,18,.4,18,0,-.2,0);
  const p=runner(hero());p.scale.setScalar(.7);let foes=[],shots=[],tx=0,tz=0,k={x:0,z:0},cool=0,sp=0,t=0;
  const walls=[{x:-4,z:-3,w:4,d:.8},{x:4,z:3,w:4,d:.8},{x:3.5,z:-4,w:.8,d:3.5},{x:-3.5,z:4,w:.8,d:3.5}];
  for(const w of walls){mesh('box',0x8d9db6,w.w,1.2,w.d,w.x,.6,w.z);physics.solid(w.x,.6,w.z,w.w,1.2,w.d)}
  physics.solid(0,-.5,0,18,1,18);
  const nav=navigation(24,walls),inWall=(x,z,r)=>walls.some(w=>Math.abs(x-w.x)<w.w/2+r&&Math.abs(z-w.z)<w.d/2+r);
  return{hit:()=>p.position,dispose(){nav?.destroy()},move(dx,dy){tx+=dx*.035;tz+=dy*.035},keyAxis(x,z){k={x,z}},
  update(dt){t+=dt;tx=clamp(tx+k.x*7*dt,-8.5,8.5);tz=clamp(tz+k.z*7*dt,-8.5,8.5);
    const d=Math.hypot(tx-p.position.x,tz-p.position.z),m=Math.min(d,8*dt);if(d>.01){const nx=p.position.x+(tx-p.position.x)/d*m,nz=p.position.z+(tz-p.position.z)/d*m;if(!inWall(nx,p.position.z,.45))p.position.x=nx;if(!inWall(p.position.x,nz,.45))p.position.z=nz;
      p.rotation.y=Math.atan2(tx-p.position.x,tz-p.position.z);p.run(t,false);
      if(inWall(tx,tz,.45)){tx=p.position.x;tz=p.position.z}}else p.pose('idle',t);
    sp-=dt;if(sp<=0){sp=Math.max(.3,1.3-t*.015);const a=R(0,6.28);const f=mesh('ball',0xe84393,1,1,1,Math.cos(a)*12,.6,Math.sin(a)*12);for(const x of[-.22,.22]){mesh('ball',0xffffff,.28,.28,.28,x,.12,.42,f);mesh('cone',0x6c1d45,.22,.4,.22,x*1.4,.55,0,f)}foes.push(f)}
    cool-=dt;if(cool<=0&&foes.length){cool=Math.max(.22,.55-t*.004);const f=foes.reduce((a,b)=>a.position.distanceTo(p.position)<b.position.distanceTo(p.position)?a:b);
      const v=f.position.clone().sub(p.position).setY(0).normalize().multiplyScalar(18);const m=mesh('ball',0xfff200,.35);m.position.copy(p.position);shots.push({m,v,t:1.2})}
    const fs=Math.min(5,2+t*.03);
    for(const f of foes){const l=Math.hypot(p.position.x-f.position.x,p.position.z-f.position.z);f.userData.r=(f.userData.r||0)-dt;if(f.userData.r<=0){f.userData.r=.3;f.userData.path=nav?.path(f.position,p.position)}
      const way=f.userData.path?.find(q=>Math.hypot(q.x-f.position.x,q.z-f.position.z)>.3)||p.position;const v=new T.Vector3(way.x-f.position.x,0,way.z-f.position.z),vl=v.length()||1;f.position.addScaledVector(v,fs*dt/vl);f.rotation.y=Math.atan2(v.x,v.z);const w=Math.sin(t*10+f.id);f.position.y=.6+Math.abs(w)*.25;f.scale.set(1+w*.08,1-w*.08,1+w*.08);if(l<.85){burst(p.position,hero());api.die()}}
    for(const s of shots){s.m.position.addScaledVector(s.v,dt);s.t-=dt;if(inWall(s.m.position.x,s.m.position.z,.1))s.t=0;
      const i=foes.findIndex(f=>Math.hypot(f.position.x-s.m.position.x,f.position.z-s.m.position.z)<.7);
      if(i>=0){burst(foes[i].position,0xe84393,8);fx.play('ToonHit',foes[i].position,.5);{const c=mesh('box',0xe84393,.5);c.position.copy(foes[i].position);if(!physics.add(c,.5,.5,.5,s.v.x*.3,5,s.v.z*.3,1.5))world.remove(c)}world.remove(foes[i]);foes.splice(i,1);s.t=0;api.add()}}
    shots=shots.filter(s=>s.t>0||(world.remove(s.m),false))}}});

// 13. Catch
game('catch','Sky Catch','🧺',0x10345c,'Basket khiskao: gems pakdo, bombs chhodo, gem miss mat karo',10,()=>{
  cam(0,4,13,0,3,0);mesh('box',0x55a630,30,1,5,0,-1,0);
  const b=group();mesh('box',hero(),2,.3,1.4,0,.1,0,b);for(const x of[-1,1])mesh('box',hero(),.2,.9,1.4,x,.5,0,b);
  let items=[],next=0,tx=0,k=0,t=0;
  physics.solid(0,-1,0,30,1,5);
  return{hit:()=>b.position,move(dx){tx=clamp(tx+dx*.025,-4.5,4.5)},keyHold(v){k=v},
  update(dt){t+=dt;tx=clamp(tx+k*9*dt,-4.5,4.5);b.position.x+=(tx-b.position.x)*Math.min(1,dt*18);
    next-=dt;if(next<=0){next=Math.max(.45,1.15-t*.012);const bad=Math.random()<.28;items.push({bad,v:Math.min(11,4+t*.1),m:mesh(bad?'ball':'gem',bad?0x2d2d2d:0x00f5d4,.9,bad?.9:1.2,.9,R(-4.5,4.5),10,0)})}
    for(const o of items){o.m.position.y-=o.v*dt;o.m.rotation.y+=dt*3;const q=o.m.position;
      if(q.y<1&&q.y>0&&Math.abs(q.x-b.position.x)<1.35){o.gone=true;if(o.bad){burst(q,0xff7675,30);api.die()}else{api.add();burst(q,0x00f5d4,6)}}
      else if(q.y<-.3){o.gone=true;if(!o.bad)api.die()}}
    items=items.filter(o=>!o.gone||(world.remove(o.m),false))}}});

// 14. Car racing against rivals
game('race','Turbo Race','🏎️',0x1b4f72,'← → se steer, upar swipe / Space = nitro. Sabko overtake karo!',10,()=>{
  cam(0,5,9,0,0,-9);mesh('box',0x34495e,10,.2,140,0,-.1,-55);mesh('box',0x2e8b57,44,.1,140,0,-.3,-55);physics.solid(0,-.5,0,10,1,24);
  const lines=[];for(let i=0;i<36;i++){for(const x of[-1.7,1.7])lines.push(mesh('box',0xffffff,.12,.02,1.6,x,.02,-i*4));for(const x of[-5.2,5.2])lines.push(mesh('box',i%2?0xe74c3c:0xffffff,.35,.25,3.9,x,.1,-i*4))}
  const car=(c,x,z)=>{const g=group(x,0,z);mesh('box',c,1.3,.38,2.5,0,.42,0,g);mesh('box',0x1e272e,.85,.35,1,0,.78,.2,g);mesh('box',c,1.6,.1,.45,0,.95,1.15,g);
    for(const a of[-.75,.75])for(const b of[-.8,.8]){const w=group(a,.3,b,g);mesh('cyl',0x111111,.6,.32,.6,0,0,0,w).rotation.z=Math.PI/2;mesh('box',0xbdc3c7,.34,.36,.09,0,0,0,w);anims.push(dt=>w.rotation.x-=dt*18)}
    for(const a of[-.42,.42]){mesh('box',0xfff7c2,.28,.14,.06,a,.48,-1.27,g);mesh('box',0xff2d2d,.28,.14,.06,a,.48,1.27,g)}
    const flame=mesh('cone',0xff7a18,.55,1.5,.55,0,.42,1.95,g);flame.rotation.x=Math.PI/2;flame.visible=false;g.userData.flame=flame;return g};
  roadside(6,()=>alive?v:0);
  const p=car(hero(),0,1);let keys=0,drag=0,v=18,nitro=0,cool=0,next=0,rivals=[];
  const boost=()=>{if(cool<=0){nitro=2;cool=6;fx.play('Cure1',p.position,.8);beep(160,.5,'sawtooth')}};
  return{hit:()=>p.position,keyHold(k){keys=k},down(x){drag=x<0?-1:1},up(){drag=0},swipe(d){if(d==='up')boost()},
  update(dt){nitro-=dt;cool-=dt;const base=Math.min(34,18+score*.5);v+=((nitro>0?base*1.6:base)-v)*Math.min(1,dt*3);
    const d=keys||drag;p.position.x=clamp(p.position.x+d*9*dt,-4.2,4.2);p.rotation.y=-d*.2;p.rotation.z=d*.05;const fl=p.userData.flame;if(fl){fl.visible=nitro>0;if(fl.visible){const s=1+Math.sin(performance.now()*.05)*.25;fl.scale.set(s,s,s)}}
    for(const l of lines){l.position.z+=v*dt;if(l.position.z>8)l.position.z-=144}
    next-=v*dt;if(next<=0){next=R(12,18);rivals.push({m:car([0xe74c3c,0x9b59b6,0xecf0f1,0x16a085][RI(4)],[-3.4,0,3.4][RI(3)],-75),s:R(9,14),sway:R(0,6)})}
    for(const r of rivals){r.m.position.z+=(v-r.s)*dt;r.sway+=dt;r.m.position.x=clamp(r.m.position.x+Math.sin(r.sway)*dt*.7,-4.2,4.2);const q=r.m.position;
      if(Math.abs(q.z-p.position.z)<2.3&&Math.abs(q.x-p.position.x)<1.3){burst(p.position,hero());api.die()}
      if(!r.done&&q.z>p.position.z+2.3){r.done=true;api.add()}}
    rivals=rivals.filter(r=>r.m.position.z<12||!world.remove(r.m));
  }}});

// 15. Fighting
game('fight','Street Fighter Arena','🥊',0x641e16,'Tap = punch, neeche swipe / ↓ = block, ← → dodge. Laal ! dikhe to bacho',5,()=>{
  cam(0,4,9,0,1.6,0);mesh('box',0x8e6e53,11,.4,6,0,-.2,0);for(const y of[.8,1.5])mesh('box',0xecf0f1,11,.08,.08,0,y,-3);physics.solid(0,-.2,0,11,.4,6);
  const me=runner(hero()),foe=runner(0x8e44ad);me.position.set(-1.1,0,0);me.rotation.y=Math.PI/2;foe.position.set(1.1,0,0);foe.rotation.y=-Math.PI/2;
  const mark=group(1.1,3.3,0);mesh('box',0xff1e1e,.22,.6,.22,0,.2,0,mark);mesh('ball',0xff1e1e,.26,.26,.26,0,-.3,0,mark);mark.visible=false;
  const bar=(x,c)=>mesh('box',c,2.4,.22,.1,x,3.9,0);const hb=bar(-2,0x2ecc71),fb=bar(2,0xe74c3c);
  let hp=5,max=3,fh=3,wait=1.4,warn=0,mine=0,his=0,block=0,dodge=0,stun=0,t=0;
  const bars=()=>{hb.scale.x=Math.max(.01,2.4*hp/5);fb.scale.x=Math.max(.01,2.4*fh/max)};
  return{hit:()=>me.position,
  tap(){if(mine>0||block>0)return;mine=.28;beep(200,.06);if(dodge<=0){const open=warn<=0;fh-=open?1:.5;fx.play('ToonHit',{x:.8,y:1.5,z:0},.45);stun=.12;
      if(warn>0&&warn<.2)fh-=.5;if(fh<=0){api.add();burst(foe.position,0x8e44ad,20);max=Math.min(8,max+.7);fh=max;hp=Math.min(5,hp+1);wait=1.2;warn=0}bars()}},
  swipe(d){if(d==='down')block=.65;if(d==='left'||d==='right'){dodge=.5;beep(500,.05,'sine')}},
  update(dt){t+=dt;mine-=dt;block-=dt;dodge-=dt;stun-=dt;his-=dt;
    if(warn>0){warn-=dt;if(warn<=0){his=.28;if(dodge<=0){hp-=block>0?.25:1.25;shake=.2;beep(block>0?700:90,.15,'sawtooth');fx.play('Blow1',{x:-1.1,y:1.5,z:0},.5);bars();if(hp<=0){burst(me.position,hero());me.visible=false;api.die()}}wait=Math.max(.45,1.3-score*.09)*R(.7,1.5)}}
    else{wait-=dt;if(wait<=0)warn=Math.max(.34,.7-score*.04)}
    mark.visible=warn>0;
    me.position.x=-1.1+(mine>0?.6:0)-(dodge>0?.9:0);foe.position.x=1.1-(his>0?.6:0)+(stun>0?.2:0);
    me.pose(mine>0?'punch':block>0?'block':dodge>0?'dodge':'idle',t);
    foe.pose(his>0?'punch':stun>0?'stun':warn>0?'dodge':'idle',t+1.5);
    me.rotation.z=block>0?.2:0;foe.rotation.z=warn>0?-.18:0}}});

// 16. Survival: falling floor
game('survive','Island Survive','🌋',0x3a0d0d,'Drag / arrows se bhago. Laal tile girne wali hai!',15,()=>{
  cam(0,14,9,0,0,0);const tiles=[];for(let i=0;i<6;i++)for(let j=0;j<6;j++){const x=(i-2.5)*2,z=(j-2.5)*2;tiles.push({x,z,m:mesh('box',0xc8a26b,1.85,.6,1.85,x,-.3,z),st:0,t:0})}
  mesh('box',0xff5722,60,.2,60,0,-7,0);const p=runner(hero());p.scale.setScalar(.75);p.position.set(1,0,1);
  let tx=1,tz=1,k={x:0,z:0},next=1,t=0,sec=0,vy=0;
  return{hit:()=>p.position,move(dx,dy){tx=clamp(tx+dx*.035,-6,6);tz=clamp(tz+dy*.035,-6,6)},keyAxis(x,z){k={x,z}},
  update(dt){t+=dt;sec+=dt;if(sec>=1){sec-=1;api.add()}
    tx=clamp(tx+k.x*7*dt,-6,6);tz=clamp(tz+k.z*7*dt,-6,6);const dx=tx-p.position.x,dz=tz-p.position.z,d=Math.hypot(dx,dz);
    if(d>.05){const m=Math.min(d,7*dt);p.position.x+=dx/d*m;p.position.z+=dz/d*m;p.rotation.y=Math.atan2(dx,dz)}p.run(t,false);if(d<=.05)p.run(0,false);
    next-=dt;if(next<=0){next=Math.max(.22,.9-t*.012);const solid=tiles.filter(q=>q.st===0);const near=solid.filter(q=>Math.hypot(q.x-p.position.x,q.z-p.position.z)<2.5);
      if(solid.length>6){const q=(Math.random()<.4&&near.length?near:solid)[RI(Math.random()<.4&&near.length?near.length:solid.length)]||solid[0];q.st=1;q.t=Math.max(.6,1.2-t*.008);q.m.material=mat(0xe74c3c)}}
    for(const q of tiles){if(q.st===1){q.t-=dt;q.m.position.y=-.3+Math.sin(t*40)*.05;if(q.t<=0){q.st=2;q.t=3}}
      else if(q.st===2){q.t-=dt;q.m.position.y=Math.max(-7,q.m.position.y-9*dt);if(q.t<=0){q.st=0;q.m.position.y=-.3;q.m.material=mat(0xc8a26b)}}}
    if(!tiles.some(q=>q.st<2&&Math.abs(q.x-p.position.x)<1.05&&Math.abs(q.z-p.position.z)<1.05))api.die()},
  dead(dt){vy-=20*dt;p.position.y+=vy*dt}}});

// 17. Brain: memory
game('memory','Brain Memory','🧠',0x17202a,'Chamakne wala order yaad rakho, phir usi order mein tap karo',5,()=>{
  cam(0,9,7,0,0,0);const base=[0xc0392b,0x27ae60,0x2980b9,0xd4ac0d],lit=[0xff8a80,0x8dffb0,0x8ad4ff,0xfff59d],note=[262,330,392,523];
  const pads=[[-1.6,-1.6],[1.6,-1.6],[-1.6,1.6],[1.6,1.6]].map(([x,z],i)=>mesh('box',base[i],2.8,.8,2.8,x,0,z));
  let seq=[RI(4),RI(4)],i=0,show=true,clock=.9,on=-1,onT=0,idle=0;
  const flash=j=>{on=j;onT=.32;pads[j].material=mat(lit[j]);beep(note[j],.3,'sine',.12)};
  const press=j=>{if(show||!alive)return;idle=0;flash(j);if(j!==seq[i]){api.die();return}
    if(++i===seq.length){api.add();fx.play('Cure1',{x:0,y:1,z:0},1);seq.push(RI(4));i=0;show=true;clock=.9}};
  const ray=new T.Raycaster();
  return{hit:()=>pads[0].position,
  down(x,y){ray.setFromCamera(new T.Vector2(x/innerWidth*2,-y/innerHeight*2),camera);const h=ray.intersectObjects(pads)[0];if(h)press(pads.indexOf(h.object))},
  swipe(d){press({left:0,up:1,down:2,right:3}[d])},
  update(dt){if(on>=0){onT-=dt;pads[on].position.y=-.25;if(onT<=0){pads[on].material=mat(base[on]);pads[on].position.y=0;on=-1}}
    if(show){clock-=dt;if(clock<=0){if(i<seq.length){flash(seq[i++]);clock=Math.max(.35,.65-seq.length*.02)}else{show=false;i=0;idle=0}}}
    else if((idle+=dt)>8)api.die()}}});

// 18. Brain: quick maths
game('math','Math Gate','➗',0x0e3b43,'Sahi jawab wale darwaze mein jao: ← → swipe',8,()=>{
  cam(0,5,9,0,1.5,-6);mesh('box',0x2c3e50,9,.2,120,0,-.1,-45);const p=runner(hero());let lane=0,z=-40,t=0,doors=[],ans=0;
  const label=(txt,w,h,c)=>{const k=document.createElement('canvas');k.width=256;k.height=Math.round(256*h/w);const x=k.getContext('2d');x.fillStyle=c;x.fillRect(0,0,256,k.height);x.fillStyle='#fff';x.font='bold 62px system-ui';x.textAlign='center';x.textBaseline='middle';x.fillText(txt,128,k.height/2);
    const tx=new T.CanvasTexture(k);tx.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:tx}));world.add(m);return m};
  const ask=()=>{doors.forEach(d=>{world.remove(d);d.material.map?.dispose();d.material.dispose();d.geometry.dispose()});const n=4+score*2,a=2+RI(n),b=2+RI(n),op=score>3&&Math.random()<.35?'×':Math.random()<.5?'+':'−';
    const u=op==='×'?2+a%9:a,v=op==='×'?2+b%9:b,val=op==='×'?u*v:op==='+'?u+v:u-v;ans=RI(3)-1;const off=[-3,-2,-1,1,2,3,10].sort(()=>Math.random()-.5);let j=0;
    doors=[-1,0,1].map(l=>{const d=label(String(l===ans?val:val+off[j++]),2.3,2.4,'#6c3483');d.position.set(l*2.5,1.3,0);return d});
    const q=label(`${u} ${op} ${v} = ?`,5,1.4,'#1a5276');q.position.set(0,4,0);doors.push(q);z=-42};ask();
  return{hit:()=>p.position,swipe(d){if(d==='left')lane=Math.max(-1,lane-1);if(d==='right')lane=Math.min(1,lane+1)},
  update(dt){t+=dt;p.run(t,false);p.position.x+=(lane*2.5-p.position.x)*Math.min(1,dt*12);z+=Math.min(17,9+score*.4)*dt;for(const d of doors)d.position.z=z;
    if(z>=0){if(lane===ans){api.add();fx.play('Cure1',p.position,.4);ask()}else{burst(p.position,hero());api.die()}}}}});

// =================================================================
//  shell
// =================================================================
function hud(){if(!cur)return;const se=$('score');if(se.textContent!=String(score)&&score)se.animate([{transform:'scale(1.6)',color:'#ffd54a'},{transform:'scale(1)',color:'#fff'}],240);se.textContent=score;
  $('info').textContent=run?`∞ ${'❤'.repeat(Math.max(0,run.lives))}  Total ${run.total+(alive?score:0)}  Goal ${cur.goal}`:`Best ${Math.max(score,store.get('best_'+cur.id,0))}`;
  if(run&&alive&&score>=cur.goal){alive=false;run.total+=score;beep(880,.3,'sine',.1);fx.play('Cure1',focusHit(),.8);toast('Level clear! ✔');const thisRun=run;setTimeout(()=>{if(run===thisRun&&!paused&&G)start(pickNext())},900)}}
let toastTimer=0;function toast(s){$('toast').textContent=s;$('toast').style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.opacity=0,1600)}
function show(id){for(const s of['menu','over','pause'])$(s).hidden=s!==id;$('top').hidden=id==='menu'}
function start(g){G?.dispose?.();G=null;physics.reset();fx.clear();cur=g;score=0;alive=true;paused=false;parts=[];shake=0;
  anims=[];focus.set(0,0,0);scene=new T.Scene();scene.background=sky(g.color);scene.fog=new T.Fog(g.color,34,88);
  scene.add(new T.HemisphereLight(0xffffff,0x445566,2.2));const sun=new T.DirectionalLight(0xffffff,1.4);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:1,far:70});sun.shadow.camera.updateProjectionMatrix();scene.add(sun,sun.target);
  anims.push(()=>{sun.position.set(focus.x+6,focus.y+18,focus.z+9);sun.target.position.copy(focus)});
  world=new T.Group();scene.add(world);camera.position.set(0,5,10);G=g.make();if(!['tunnel','lane','traffic','race'].includes(g.id))floaters(new T.Color(g.color).lerp(new T.Color(0xffffff),.22).getHex(),22,true);G.update(0,0);
  show(null);hud();toast(g.name+': '+g.help)}
let bag=[];
function pickNext(){if(!bag.length)bag=[...GAMES].sort(()=>Math.random()-.5);let g=bag.pop();if(g===cur&&bag.length){bag.unshift(g);g=bag.pop()}return g}
function showOver(record){if(alive||!G||!cur)return;
  let title=record?'🏆 Naya record!':'Game Over',txt=`${cur.name}: ${score}`,btn='Dobara khelo';
  if(run){if(run.lives>0){title='Life gayi!';txt=`Bachi lives: ${run.lives} • Total ${run.total}`;btn='Agla game'}
    else{const b=store.get('best_inf',0);if(run.total>b)store.set('best_inf',run.total);title='Infinity Run khatam';txt=`Total score ${run.total} • Best ${Math.max(b,run.total)}`;btn='Nayi Run'}}
  $('otitle').textContent=title;$('otext').textContent=txt;$('again').textContent=btn;show('over')}
function again(){if(!cur&&!run){menu();return}if(run){if(run.lives<=0)run={lives:3,total:0};start(pickNext())}else start(cur)}
function infinity(){run={lives:3,total:0};bag=[];start(pickNext())}
function menu(){G?.dispose?.();physics.reset();fx.clear();G=null;run=null;alive=false;paused=false;store.set('coins',coins);
  $('coins').textContent=coins;$('ibest').textContent=store.get('best_inf',0);
  $('grid').innerHTML='';GAMES.forEach(g=>{const b=document.createElement('button');b.className='card';b.style.background='#'+g.color.toString(16).padStart(6,'0');
    b.innerHTML=`<i>${g.icon}</i><b>${g.name}</b><small>Best ${store.get('best_'+g.id,0)}</small>`;b.onclick=()=>start(g);$('grid').appendChild(b)});
  $('skins').innerHTML='';SKINS.forEach(([n,c,cost,desc],i)=>{const b=document.createElement('button');b.className='skin'+(i===skin?' on':'');b.style.borderColor='#'+c.toString(16).padStart(6,'0');
    b.innerHTML='';b.append(document.createTextNode(owned.includes(i)?n:`${n} 🪙${cost}`));const sm=document.createElement('small');sm.textContent=desc;b.appendChild(sm);
    b.onclick=()=>{if(!owned.includes(i)){if(coins<cost){toast('Coins kam hain');return}coins-=cost;owned.push(i);store.set('owned',owned);store.set('coins',coins)}skin=i;store.set('skin',i);menu()};$('skins').appendChild(b)});
  $('mute').textContent=muted?'🔇 Sound off':'🔊 Sound on';show('menu')}
const pause=v=>{if(!G||!alive)return;paused=v;show(v?'pause':null)};
$('inf').onclick=infinity;$('again').onclick=again;$('pbtn').onclick=()=>pause(true);$('resume').onclick=()=>pause(false);
$('home').onclick=$('home2').onclick=menu;
$('mute').onclick=()=>{muted=!muted;store.set('mute',muted);menu()};
const closeMedia=()=>{const v=$('mvid');v.pause();v.removeAttribute('src');v.load();v.hidden=true;$('mimg').hidden=true;$('mediaModal').hidden=true};
$('mclose').onclick=closeMedia;$('mediaModal').onclick=e=>{if(e.target===$('mediaModal'))closeMedia()};
document.querySelectorAll('[data-vid]').forEach(b=>b.onclick=()=>{const v=$('mvid');$('mimg').hidden=true;v.hidden=false;v.src=b.dataset.vid;$('mediaModal').hidden=false;v.play().catch(()=>{})});
document.querySelectorAll('[data-img]').forEach(b=>b.onclick=()=>{$('mvid').hidden=true;const im=$('mimg');im.src=b.dataset.img;im.hidden=false;$('mediaModal').hidden=false});
document.addEventListener('visibilitychange',()=>{if(document.hidden){held.clear();ptr=null;try{G?.up?.()}catch{}pause(true)}});
addEventListener('blur',()=>{held.clear();axes()});
// app-open intro: tap to skip, auto-hide; CSS fallback hides it even if this never runs
(()=>{const intro=$('intro');if(!intro)return;const hide=()=>intro.classList.add('done');
  intro.addEventListener('pointerdown',hide,{once:true});setTimeout(hide,3100);setTimeout(()=>intro.remove(),4200)})();

// ---------- input ----------
const live=()=>G&&alive&&!paused;
let ptr=null;const cv=$('c');
cv.addEventListener('pointerdown',e=>{if(!live()||ptr)return;try{cv.setPointerCapture(e.pointerId)}catch{}ptr={id:e.pointerId,x:e.clientX,y:e.clientY,lx:e.clientX,ly:e.clientY,swiped:false};G.down?.(e.clientX-innerWidth/2,e.clientY-innerHeight/2)});
cv.addEventListener('pointermove',e=>{if(!ptr||e.pointerId!==ptr.id||!live())return;G.move?.(e.clientX-ptr.lx,e.clientY-ptr.ly);ptr.lx=e.clientX;ptr.ly=e.clientY;
  const dx=e.clientX-ptr.x,dy=e.clientY-ptr.y;if(!ptr.swiped&&G.swipe&&Math.hypot(dx,dy)>30){ptr.swiped=true;G.swipe(Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down'))}});
const end=e=>{if(!ptr||e.pointerId!==ptr.id)return;const s=ptr.swiped;ptr=null;if(!live())return;G.up?.();
  // swipe games register a tap on release; others on press
  if(G.swipe&&!s&&e.type==='pointerup')G.tap?.()};
cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
cv.addEventListener('pointerdown',e=>{if(live()&&!G.swipe&&ptr&&e.pointerId===ptr.id)G.tap?.()});
const held=new Set();const DIR={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',a:'left',d:'right',w:'up',s:'down'};
function axes(){if(!G)return;const x=held.has('right')-held.has('left'),z=held.has('down')-held.has('up');
  // drag-rotate games turn the opposite way to the movement
  G.keyHold?.(x);G.keyAxis?.(x,z)}
addEventListener('keydown',e=>{const d=DIR[e.key];if(e.key==='Escape')return pause(!paused);
  if(e.key===' '||d)e.preventDefault();
  if((e.key===' '||e.key==='Enter')&&!$('over').hidden){if(!e.repeat&&performance.now()-overAt>800)again();return}
  if(!live())return;
  if(d){held.add(d);axes();if(!e.repeat)G.swipe?.(d)}
  if(e.key===' '&&!e.repeat){G.down?.(0,0);G.tap?.()}});
addEventListener('keyup',e=>{const d=DIR[e.key];if(d){held.delete(d);axes()}if(e.key===' '&&live())G.up?.()});

// ---------- loop ----------
let prev=performance.now();
function loop(now){requestAnimationFrame(loop);const dt=clamp((now-prev)/1000,0,.033);prev=now;
  if(!scene||paused)return;
  if(G){if(alive)G.update(dt,now/1000);else G.dead?.(dt)}
  for(const a of anims)a(dt,now/1000);physics.step(dt);
  for(const p of parts){p.t-=dt;p.v.y-=16*dt;p.m.position.addScaledVector(p.v,dt);p.m.scale.setScalar(.22*Math.max(.1,p.t/.7));p.m.rotation.x+=dt*9}
  parts=parts.filter(p=>p.t>0||(world.remove(p.m),false));
  if(shake>0){shake-=dt;renderer.resetState();const o=new T.Vector3(R(-1,1),R(-1,1),0).multiplyScalar(Math.max(0,shake)*.5);camera.position.add(o);renderer.render(scene,camera);camera.position.sub(o)}
  else renderer.render(scene,camera);
  if(G)fx.render(renderer,camera,dt)}
setup(renderer).then(()=>{menu();requestAnimationFrame(loop);window.__ready=true});
window.__t={GAMES,start,infinity,state:()=>({id:cur?.id,score,alive,lives:run?.lives})};
if(window.Capacitor?.isNativePlatform())App.addListener('backButton',()=>{if(!$('menu').hidden)App.exitApp();else if(live())pause(true);else menu()});
