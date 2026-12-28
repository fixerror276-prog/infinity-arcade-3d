import * as T from 'three';
import {physics,navigation,fx,setup} from './fx.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {App} from '@capacitor/app';
import {VOICE} from './voice.js';
import {MODELS} from './models.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';

// ---------- shell basics ----------
const $=id=>document.getElementById(id);
const R=(a,b)=>a+Math.random()*(b-a), RI=n=>Math.random()*n|0, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const store={get(k,d){try{const v=localStorage.getItem('inf3d_'+k);return v===null?d:JSON.parse(v)}catch{return d}},set(k,v){try{localStorage.setItem('inf3d_'+k,JSON.stringify(v))}catch{}}};

// ---------- graphics quality (Low/Medium/High/Ultra, persisted, auto default) ----------
const QUALITY={low:{pr:1,shadow:0,bloom:0,weather:0,particles:.4,env:.25},medium:{pr:1.25,shadow:1024,bloom:0,weather:.5,particles:.7,env:.35},high:{pr:1.6,shadow:1024,bloom:.25,weather:1,particles:1,env:.45},ultra:{pr:2,shadow:2048,bloom:.35,weather:1.4,particles:1.4,env:.7}};
let quality=store.get('quality',null);
if(!QUALITY[quality])quality=(navigator.hardwareConcurrency>=8&&(navigator.deviceMemory||4)>=4)?'high':'medium';
const Q=()=>QUALITY[quality];
let dynPR=Q().pr;
const renderer=new T.WebGLRenderer({canvas:$('c'),antialias:true,powerPreference:'high-performance'});
renderer.outputColorSpace=T.SRGBColorSpace;
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
const camera=new T.PerspectiveCamera(60,1,.1,200);
let scene, world;
const pmrem=new T.PMREMGenerator(renderer);const envTex=pmrem.fromScene(new RoomEnvironment(),.04).texture;
let composer=null,bloomPass=null,renderPass=null;
function applyQuality(){dynPR=Math.min(Q().pr,devicePixelRatio||1);renderer.shadowMap.enabled=Q().shadow>0;renderer.shadowMap.type=T.PCFSoftShadowMap;resize()}
function resize(){const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio||1,dynPR));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  if(composer)composer.setSize(w,h)}
function setupComposer(){if(!scene)return;
  if(Q().bloom>0){if(!composer){composer=new EffectComposer(renderer);renderPass=new RenderPass(scene,camera);bloomPass=new UnrealBloomPass(new T.Vector2(innerWidth,innerHeight),Q().bloom,.45,.92);composer.addPass(renderPass);composer.addPass(bloomPass);composer.addPass(new OutputPass())}
    renderPass.scene=scene;bloomPass.strength=Q().bloom;composer.setPixelRatio(Math.min(devicePixelRatio||1,dynPR));composer.setSize(innerWidth,innerHeight)}
  else composer=null}
addEventListener('resize',resize);addEventListener('orientationchange',()=>setTimeout(resize,60));resize();

renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
const focus=new T.Vector3();
let anims=[];
const GEO={box:new RoundedBoxGeometry(1,1,1,2,.08),ball:new T.SphereGeometry(.5,18,14),cyl:new T.CylinderGeometry(.5,.5,1,24),cone:new T.ConeGeometry(.5,1,16),gem:new T.OctahedronGeometry(.5)};
const MATS={};
const mat=c=>MATS[c]||(MATS[c]=new T.MeshStandardMaterial({color:c,roughness:.62,metalness:.14}));
function mesh(kind,c,sx=1,sy=sx,sz=sx,x=0,y=0,z=0,parent=world){const m=new T.Mesh(GEO[kind]||kind,mat(c));m.scale.set(sx,sy,sz);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m}
const group=(x=0,y=0,z=0,parent=world)=>{const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g};
const focusHit=()=>G?.hit?.()||focus;
let camSnap=true;const camFocus=new T.Vector3();
function cam(x,y,z,lx=0,ly=0,lz=0){focus.set(lx,ly,lz);const k=camera.aspect<1?Math.min(1.7,.85/camera.aspect+.15):1;
  const tx=lx+(x-lx)*k,ty=ly+(y-ly)*k,tz=lz+(z-lz)*k;
  if(camSnap){camera.position.set(tx,ty,tz);camFocus.set(lx,ly,lz);camSnap=false}
  else{camera.position.x+=(tx-camera.position.x)*.14;camera.position.y+=(ty-camera.position.y)*.14;camera.position.z+=(tz-camera.position.z)*.14;
    camFocus.x+=(lx-camFocus.x)*.18;camFocus.y+=(ly-camFocus.y)*.18;camFocus.z+=(lz-camFocus.z)*.18}
  camera.lookAt(camFocus)}

// ---------- sound ----------
let ac,muted=store.get('mute',false);
function audioCtx(){ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();return ac}
function beep(f=440,d=.08,type='square',v=.06,pan=0){if(muted)return;try{const a=audioCtx(),o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,a.currentTime);g.gain.exponentialRampToValueAtTime(.001,a.currentTime+d);
  let out=g;if(a.createStereoPanner){const p=a.createStereoPanner();p.pan.value=clamp(pan,-1,1);g.connect(p);out=p}o.connect(g);out.connect(a.destination);o.start();o.stop(a.currentTime+d)}catch{}}
function noiseSfx(d=.2,v=.12,freq=900,pan=0){if(muted)return;try{const a=audioCtx(),len=a.sampleRate*d,buf=a.createBuffer(1,len,a.sampleRate),ch=buf.getChannelData(0);
  for(let i=0;i<len;i++)ch[i]=(Math.random()*2-1)*(1-i/len);
  const src=a.createBufferSource();src.buffer=buf;const f=a.createBiquadFilter();f.type='lowpass';f.frequency.value=freq;const g=a.createGain();g.gain.value=v;
  let out=g;if(a.createStereoPanner){const p=a.createStereoPanner();p.pan.value=clamp(pan,-1,1);g.connect(p);out=p}
  src.connect(f);f.connect(g);out.connect(a.destination);src.start()}catch{}}
const sfxCoin=()=>{beep(988,.07,'sine',.07);setTimeout(()=>beep(1319,.12,'sine',.07),55)};
const sfxPunch=()=>{noiseSfx(.12,.16,700);beep(90,.12,'sine',.14)};
const sfxCrash=()=>{noiseSfx(.45,.2,420);beep(55,.4,'sawtooth',.12)};
const voiceCache={};
function playVoice(name){if(muted||!VOICE[name])return;try{const a=voiceCache[name]||(voiceCache[name]=new Audio(VOICE[name]));a.currentTime=0;a.volume=.92;a.play().catch(()=>{})}catch{}}
let introVoicePlayed=false;
addEventListener('pointerdown',()=>{if(!introVoicePlayed){introVoicePlayed=true;playVoice('intro')}},{once:false});
let engine=null;
function engineSet(on,speed=0){try{if(muted)on=false;
  if(on&&!engine){const a=audioCtx(),o=a.createOscillator(),o2=a.createOscillator(),g=a.createGain(),f=a.createBiquadFilter();
    o.type='sawtooth';o2.type='square';f.type='lowpass';f.frequency.value=650;g.gain.value=.028;o.connect(f);o2.connect(f);f.connect(g);g.connect(a.destination);o.start();o2.start();engine={o,o2,g}}
  if(engine&&on){const base=55+speed*3.4;engine.o.frequency.setTargetAtTime(base,ac.currentTime,.08);engine.o2.frequency.setTargetAtTime(base*1.5+3,ac.currentTime,.08)}
  if(engine&&!on){engine.o.stop();engine.o2.stop();engine=null}}catch{}}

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
function burst(p,c,n=14){n=Math.max(3,Math.round(n*Q().particles));const cols=[c,0xffc233,0xffffff];
  if(n>=14)for(let i=0;i<14;i++){const s=R(.18,.34),m=mesh('box',cols[i%3],s);m.position.set(p.x+R(-.3,.3),p.y+R(.1,.6),p.z+R(-.3,.3));if(!physics.add(m,s,s,s,R(-6,6),R(4,10),R(-6,6))){world.remove(m);break}}
  for(let i=0;i<n;i++){const m=mesh('box',cols[i%3],.16);m.position.copy(p);parts.push({m,v:new T.Vector3(R(-4.5,4.5),R(2,8),R(-4.5,4.5)),t:.75})}}
let shake=0;

// ---------- Terrain3D-style heightmap & UniRig-style skeletal character ----------
let timeOfDay=0; // 0 sunset, 1 night, 2 dawn — shifts each run
function sky(c){const k=document.createElement('canvas');k.width=512;k.height=512;const x=k.getContext('2d'),b=new T.Color(c),g=x.createLinearGradient(0,0,0,512);
  const pal=[['#05071a','#7b2d8b','#ff7a3c'],['#02030d','#1b1440','#3b2d8b'],['#0a1836','#8b4d7b','#ffb37a']][timeOfDay];
  g.addColorStop(0,pal[0]);g.addColorStop(.38,'#'+b.clone().multiplyScalar(.55).getHexString());g.addColorStop(.68,'#'+b.getHexString());g.addColorStop(.86,pal[1]);g.addColorStop(1,pal[2]);
  x.fillStyle=g;x.fillRect(0,0,512,512);
  for(let i=0;i<70;i++){x.fillStyle=`rgba(255,255,255,${.25+Math.random()*.7})`;x.fillRect(Math.random()*512,Math.random()*300,2,2)}
  const sun=x.createRadialGradient(256,430,8,256,430,150);sun.addColorStop(0,'rgba(255,190,90,.95)');sun.addColorStop(.35,'rgba(255,90,140,.45)');sun.addColorStop(1,'rgba(255,90,140,0)');
  x.fillStyle=sun;x.fillRect(0,250,512,262);
  x.fillStyle='#0a0e24';let bx=0;while(bx<512){const bw=22+Math.random()*46,bh=55+Math.random()*130;x.fillRect(bx,512-bh,bw,bh);
    for(let wy=512-bh+8;wy<500;wy+=13)for(let wx=bx+5;wx<bx+bw-6;wx+=11)if(Math.random()<.55){x.fillStyle=['#ffd54a','#4cc9ff','#ff5d8f'][RI(3)];x.fillRect(wx,wy,5,7);x.fillStyle='#0a0e24'}
    bx+=bw+4}
  const t=new T.CanvasTexture(k);t.colorSpace=T.SRGBColorSpace;return t}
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
const wetMat=c=>new T.MeshStandardMaterial({color:c,roughness:.32,metalness:.18,envMapIntensity:.55});
function weather(kind='rain'){
  if(Q().weather<=0)return;
  const n=Math.round(340*Q().weather),pos=new Float32Array(n*3);
  for(let i=0;i<n;i++){pos[i*3]=R(-16,16);pos[i*3+1]=R(0,18);pos[i*3+2]=R(-46,8)}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));
  const pts=new T.Points(geo,new T.PointsMaterial({color:kind==='rain'?0x9fd4ff:0xffc9a0,size:kind==='rain'?.045:.07,transparent:true,opacity:kind==='rain'?.34:.28,depthWrite:false}));
  world.add(pts);
  anims.push(dt=>{const a=geo.attributes.position.array;
    for(let i=0;i<n;i++){a[i*3+1]-=dt*(kind==='rain'?17:2.2);a[i*3]+=dt*(kind==='rain'?-2.4:1.6);a[i*3+2]+=dt*(kind==='rain'?5:2);
      if(a[i*3+1]<0){a[i*3+1]=18;a[i*3]=focus.x+R(-16,16);a[i*3+2]=focus.z+R(-46,8)}}
    geo.attributes.position.needsUpdate=true});
}
function dust(p,c=0xcfd8ff,n=3){if(Q().particles<=0)return;n=Math.max(1,Math.round(n*Q().particles));
  for(let i=0;i<n;i++){const m=mesh('ball',c,.16);m.material=new T.MeshBasicMaterial({color:c,transparent:true,opacity:.5,depthWrite:false});
    m.position.set(p.x+R(-.5,.5),p.y+R(.05,.3),p.z+R(.6,1.4));parts.push({m,v:new T.Vector3(R(-1.5,1.5),R(.6,2),R(3,6)),t:.55})}}
function roadside(edge,speedOf){terrain3d(edge+1.5,70,120,0x101736,0x1d2a52);const all=[];
  const winCols=[0xffd54a,0x4cc9ff,0xff5d8f,0x2ee6a6];const winMats=winCols.map(c=>new T.MeshBasicMaterial({color:c}));
  for(let i=0;i<14;i++)for(const side of[-1,1]){const g=group(side*(edge+R(2,4.2)),0,6-i*5+R(-1,1));
      if(Math.random()<.3){mesh('cyl',0x2a1c14,.32,1.1,.32,0,.55,0,g);mesh('cone',0x0f5132,1.7,1.9,1.7,0,2,0,g);mesh('cone',0x147a4d,1.25,1.5,1.25,0,2.9,0,g)}
      else{const h=R(2.4,5.6),bw=R(1.8,2.8);mesh('box',[0x141b3d,0x1b1440,0x101c38,0x241238][RI(4)],bw,h,2.2,side*1.3,h/2,0,g);
        for(let y=.8;y<h-.3;y+=1.05)for(let wz=-.7;wz<=.7;wz+=.7)if(Math.random()<.55){const w=mesh('box',0xffffff,.06,.46,.34,side*(1.3-bw/2)-side*.02,y,wz,g);w.material=winMats[RI(4)];w.castShadow=w.receiveShadow=false}
        const sign=mesh('box',0xffffff,.08,R(1,2.2),.28,side*(1.3-bw/2)-side*.05,h-.9,R(-.6,.6),g);sign.material=winMats[RI(4)];sign.castShadow=sign.receiveShadow=false}
      if(i%2===0){mesh('cyl',0x232a44,.09,2.7,.09,-side*.5,1.35,0,g);const lamp=mesh('ball',0xffe9a8,.34,.34,.34,-side*.35,2.75,0,g);lamp.material=new T.MeshBasicMaterial({color:0xffe9a8});lamp.castShadow=false;
        const glow=new T.Mesh(new T.PlaneGeometry(1.6,1.6),new T.MeshBasicMaterial({color:0xffc233,transparent:true,opacity:.16,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}));glow.position.set(-side*.35,2.75,0);g.add(glow)}
      all.push(g)}
  anims.push((dt,t)=>{for(const g of all){g.position.z+=speedOf()*dt;g.rotation.z=Math.sin(t*1.7+g.position.z*.35)*.018;if(g.position.z>11)g.position.z-=70}})}
// soft floating shapes in the distance
function floaters(c,n=22,follow=false){const g=group();const list=[];for(let i=0;i<n;i++){const m=mesh(i%2?'gem':'ball',c,R(.3,1.1),R(.3,1.1),R(.3,1.1),R(-22,22),R(-6,18),R(-34,-18),g);m.castShadow=m.receiveShadow=false;list.push({m,p:R(0,6),y:m.position.y})}
  anims.push((dt,t)=>{if(follow)g.position.set(focus.x,focus.y,focus.z);for(const o of list){o.m.rotation.y+=dt*.5;o.m.position.y=o.y+Math.sin(t+o.p)*.8}})}


// ---------- Blender GLB models (hero + supercar), procedural fallback stays ----------
const modelCache={},modelWait={hero:[],car:[]};
function loadModel(name,cb){
  if(modelCache[name]){cb(modelCache[name]);return}
  modelWait[name].push(cb);
  if(modelWait[name].length>1)return;
  try{
    const bin=atob(MODELS[name]),buf=new ArrayBuffer(bin.length),u=new Uint8Array(buf);
    for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    new GLTFLoader().parse(buf,'',gltf=>{modelCache[name]=gltf.scene;modelWait[name].splice(0).forEach(f=>f(gltf.scene))},
      ()=>{modelWait[name].length=0});
  }catch{modelWait[name].length=0}
}
function cloneModel(name,color){
  const src=modelCache[name];if(!src)return null;
  const o=src.clone(true);
  o.traverse(m=>{if(m.isMesh){m.castShadow=m.receiveShadow=true;
    if(m.material?.name==='Jacket'){m.material=m.material.clone();m.material.color=new T.Color(color)}}});
  return o;
}

// ---------- PHOTO characters: real adult heroes cropped from the sheet, in-game ----------
// Sheet layout (assets/media/hero-characters.jpg): 6 heroes in a row, top section.
const PHOTO_X=[.371,.479,.582,.685,.788,.898];
const photoTex={},photoWait=[];
let photoImg=null,photoTried=false;
function makePhotoTex(i,upper){
  const key=i+(upper?'u':'f');if(photoTex[key])return photoTex[key];
  const cv=document.createElement('canvas');cv.width=256;cv.height=upper?256:512;const x=cv.getContext('2d');
  const W=photoImg.naturalWidth,H=photoImg.naturalHeight,cx=PHOTO_X[i]*W;
  const sy=.04*H,sh=(upper?.19:.355)*H,sw=(upper?.105:.088)*W;
  x.save();x.beginPath();x.ellipse(128,cv.height/2,120,cv.height/2-4,0,0,Math.PI*2);x.clip();try{x.filter='brightness(1.12) saturate(1.18) contrast(1.04)'}catch{}
  x.drawImage(photoImg,cx-sw/2,sy,sw,sh,0,0,256,cv.height);
  const fade=x.createRadialGradient(128,cv.height/2,cv.height*.18,128,cv.height/2,cv.height*.52);
  fade.addColorStop(0,'rgba(5,7,26,0)');fade.addColorStop(.78,'rgba(5,7,26,0)');fade.addColorStop(1,'rgba(5,7,26,.88)');
  x.fillStyle=fade;x.fillRect(0,0,256,cv.height);x.restore();
  const rim=x.createLinearGradient(0,0,256,cv.height);
  rim.addColorStop(0,'#ffc233');rim.addColorStop(.5,'#ff5d8f');rim.addColorStop(1,'#4cc9ff');
  x.strokeStyle=rim;x.lineWidth=6;x.beginPath();x.ellipse(128,cv.height/2,120,cv.height/2-4,0,0,Math.PI*2);x.stroke();
  const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;photoTex[key]=t;return t;
}
function photoSprite(i,upper,w,h){
  const m=new T.SpriteMaterial({transparent:true,depthWrite:false,toneMapped:false});
  const sp=new T.Sprite(m);sp.scale.set(w,h,1);sp.renderOrder=5;
  const apply=()=>{m.map=makePhotoTex(i,upper);m.needsUpdate=true;sp.visible=true;sp.userData.ready=true;sp.userData.onReady?.()};
  sp.visible=false;
  if(photoImg)apply();
  else{photoWait.push(apply);
    if(!photoTried){photoTried=true;const im=new Image();
      im.onload=()=>{photoImg=im;photoWait.splice(0).forEach(f=>f())};
      im.onerror=()=>{photoWait.length=0}; // fallback: 3D rig stays visible
      im.src='media/hero-characters.jpg'}}
  return sp;
}
// articulated skeletal hero rig (UniRig-inspired joints: hip, torso, head, upper/lower limbs)
function runner(c){
  const g=group(),hip=group(0,.82,0,g),torso=group(0,0,0,hip);
  const photoIdx=c===hero()?skin:(skin===4?5:4);
  const photo=photoSprite(photoIdx,true,1.85,2.55);photo.position.set(0,1.24,.06);g.add(photo);
  const shadow=new T.Mesh(new T.CircleGeometry(.52,24),new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.38,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.03;shadow.scale.y=.55;g.add(shadow);
  photo.userData.onReady=()=>{hip.visible=false};
  let bl=null,blLimbs={};
  loadModel('hero',()=>{bl=cloneModel('hero',c);if(!bl)return;bl.scale.setScalar(.92);g.add(bl);hip.visible=false;
    for(const n of['ArmL','ArmR','LegL','LegR'])blLimbs[n]=bl.getObjectByName(n)});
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
    photo.position.y=1.24+(air?.16:Math.abs(Math.cos(t*14))*.1);
    if(bl){bl.position.y=air?.12:Math.abs(Math.cos(t*14))*.07;
      if(blLimbs.ArmL)blLimbs.ArmL.rotation.x=air?-2.2:-a*.9;if(blLimbs.ArmR)blLimbs.ArmR.rotation.x=air?-2.2:a*.9;
      if(blLimbs.LegL)blLimbs.LegL.rotation.x=a;if(blLimbs.LegR)blLimbs.LegR.rotation.x=-a}photo.material.rotation=air?-.07:Math.sin(t*14)*.055;
    const sq=air?1.04:1-Math.abs(Math.cos(t*14))*.045;photo.scale.set(1.85/Math.sqrt(sq),2.55*sq,1);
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
    photo.position.y=1.24+Math.abs(b)*.5-(mode==='block'?.15:0);photo.material.rotation=mode==='punch'?.16:mode==='dodge'?-.22:mode==='stun'?-.3:Math.sin(t*6)*.03;
    const ps=mode==='punch'?1.09:mode==='block'?.93:1;photo.scale.set(1.85*ps,2.55*ps,1);
    if(bl){if(blLimbs.ArmR)blLimbs.ArmR.rotation.x=mode==='punch'?-1.7:-1.05;
      if(blLimbs.ArmL)blLimbs.ArmL.rotation.x=mode==='block'?-1.6:-1.05;
      if(blLimbs.LegL)blLimbs.LegL.rotation.x=-.18;if(blLimbs.LegR)blLimbs.LegR.rotation.x=.22}
  };
  return g;
}


// ---------- promo-style supercar with photo driver ----------
function superCar(c,x,z,player){
  const g=group(x,0,z);
  const paint=new T.MeshStandardMaterial({color:c,roughness:.28,metalness:.65});
  const dark=new T.MeshStandardMaterial({color:0x0d1226,roughness:.18,metalness:.7});
  const body=new T.Mesh(GEO.box,paint);body.scale.set(1.42,.42,2.7);body.position.y=.44;body.castShadow=body.receiveShadow=true;g.add(body);
  const nose=new T.Mesh(GEO.box,paint);nose.scale.set(1.3,.3,.85);nose.position.set(0,.36,-1.55);nose.rotation.x=.16;nose.castShadow=true;g.add(nose);
  const cabin=new T.Mesh(GEO.box,dark);cabin.scale.set(1.02,.42,1.25);cabin.position.set(0,.82,.18);cabin.castShadow=true;g.add(cabin);
  const stripe=new T.Mesh(GEO.box,dark);stripe.scale.set(.34,.06,2.75);stripe.position.y=.67;g.add(stripe);
  for(const a of[-.62,.62]){const fin=new T.Mesh(GEO.box,dark);fin.scale.set(.1,.34,.4);fin.position.set(a,.78,1.28);g.add(fin)}
  const wing=new T.Mesh(GEO.box,paint);wing.scale.set(1.66,.09,.48);wing.position.set(0,.98,1.34);wing.castShadow=true;g.add(wing);
  const wheels=[];
  for(const a of[-.74,.74])for(const b of[-.92,.92]){const w=group(a,.32,b,g);
    const tire=new T.Mesh(new T.CylinderGeometry(.34,.34,.3,22),new T.MeshStandardMaterial({color:0x0a0a12,roughness:.9}));tire.rotation.z=Math.PI/2;tire.castShadow=true;w.add(tire);
    const hub=new T.Mesh(new T.CylinderGeometry(.19,.19,.32,6),new T.MeshStandardMaterial({color:0xd7dee8,roughness:.25,metalness:.85}));hub.rotation.z=Math.PI/2;w.add(hub);
    wheels.push(w)}
  for(const a of[-.46,.46]){
    const hl=new T.Mesh(GEO.box,new T.MeshBasicMaterial({color:0xfff3b0}));hl.scale.set(.34,.13,.06);hl.position.set(a,.5,-1.92);g.add(hl);
    const tl=new T.Mesh(GEO.box,new T.MeshBasicMaterial({color:0xff2244}));tl.scale.set(.38,.12,.06);tl.position.set(a,.56,1.37);g.add(tl)}
  const glow=new T.Mesh(new T.PlaneGeometry(2.1,3.5),new T.MeshBasicMaterial({color:c,transparent:true,opacity:.12,blending:T.AdditiveBlending,depthWrite:false}));
  glow.rotation.x=-Math.PI/2;glow.position.y=.04;g.add(glow);
  const flame=mesh('cone',0x35c4ff,.55,1.7,.55,0,.42,2.15,g);flame.rotation.x=Math.PI/2;
  flame.material=new T.MeshBasicMaterial({color:0x35c4ff,transparent:true,opacity:.85,blending:T.AdditiveBlending,depthWrite:false});flame.visible=false;
  const flame2=mesh('cone',0xff7a18,.34,1.15,.34,0,.42,1.95,g);flame2.rotation.x=Math.PI/2;
  flame2.material=new T.MeshBasicMaterial({color:0xff7a18,transparent:true,opacity:.9,blending:T.AdditiveBlending,depthWrite:false});flame2.visible=false;
  g.userData.flame=flame;g.userData.flame2=flame2;
  if(player){g.scale.setScalar(1.22);const drv=photoSprite(skin,true,.95,.95);drv.position.set(0,1.3,.34);g.add(drv);
    const light=new T.PointLight(0x9fd8ff,7,9);light.position.set(0,.7,-2.4);g.add(light)}
  anims.push(dt=>{for(const w of wheels)w.rotation.x-=dt*16});
  loadModel('car',()=>{const bc=cloneModel('car',c);if(!bc)return;
    // hide procedural body parts, keep glow/flame/driver/light
    for(const ch of[...g.children])if(ch!==glow&&ch!==flame&&ch!==flame2&&ch.type!=='Sprite'&&ch.type!=='PointLight')ch.visible=false;
    bc.rotation.y=Math.PI;g.add(bc);
    const bw=[];bc.traverse(o=>{if(o.name==='Wheel')bw.push(o)});
    anims.push(dt=>{for(const w of bw)w.rotation.x+=dt*16})});
  return g;
}

// ---------- golden-hour snow mountains / forest / worn rifle (Arena Survivor) ----------
function scratchTex(base='#2b2f26',scratch='#9aa08c'){
  const cv=document.createElement('canvas');cv.width=cv.height=256;const x=cv.getContext('2d');
  x.fillStyle=base;x.fillRect(0,0,256,256);
  for(let i=0;i<2600;i++){x.fillStyle=`rgba(${RI(70)},${RI(70)},${RI(50)},${Math.random()*.25})`;x.fillRect(Math.random()*256,Math.random()*256,2,2)}
  x.strokeStyle=scratch;for(let i=0;i<70;i++){x.globalAlpha=.15+Math.random()*.55;x.lineWidth=Math.random()<.2?2:1;
    x.beginPath();const a=Math.random()*256,b=Math.random()*256;x.moveTo(a,b);x.lineTo(a+R(-46,46),b+R(-12,12));x.stroke()}
  x.globalAlpha=1;const t=new T.CanvasTexture(cv);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;return t;
}
let rifleTex=null;
function rifle(){
  rifleTex=rifleTex||scratchTex();
  const worn=new T.MeshStandardMaterial({map:rifleTex,roughness:.48,metalness:.72,envMapIntensity:.9});
  const metal=new T.MeshStandardMaterial({color:0x15181d,roughness:.32,metalness:.9,envMapIntensity:1.1});
  const wood=new T.MeshStandardMaterial({map:scratchTex('#4a2f1d','#8a6a48'),roughness:.72,metalness:.05});
  const g=new T.Group();
  const part=(geo,m,x,y,z,rx=0,ry=0,rz=0)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.castShadow=true;g.add(o);return o};
  part(new T.BoxGeometry(.11,.17,.78),worn,0,0,0);                       // receiver
  part(new T.CylinderGeometry(.028,.028,.62,14),metal,0,.035,.68,Math.PI/2); // barrel
  part(new T.CylinderGeometry(.045,.045,.16,14),metal,0,.035,1.02,Math.PI/2); // muzzle brake
  part(new T.BoxGeometry(.09,.34,.15),worn,0,-.24,.12,.32);              // curved-look magazine
  part(new T.BoxGeometry(.10,.20,.42),wood,0,-.03,-.55,-.1);             // stock
  part(new T.BoxGeometry(.09,.24,.11),wood,0,-.20,-.22,.45);             // grip
  part(new T.BoxGeometry(.10,.13,.30),worn,0,-.10,.42);                  // handguard
  part(new T.CylinderGeometry(.05,.05,.34,16),metal,0,.17,.02,Math.PI/2); // scope tube
  part(new T.CylinderGeometry(.065,.065,.07,16),metal,0,.17,.20,Math.PI/2);
  const lens=part(new T.CircleGeometry(.052,16),new T.MeshBasicMaterial({color:0x7fd4ff}),0,.17,.24);
  part(new T.BoxGeometry(.05,.09,.05),metal,0,.09,.02);                  // scope mount
  const flash=new T.Mesh(new T.ConeGeometry(.17,.55,10),new T.MeshBasicMaterial({color:0xffc233,transparent:true,opacity:.95,blending:T.AdditiveBlending,depthWrite:false}));
  flash.rotation.x=Math.PI/2;flash.position.set(0,.035,1.32);flash.visible=false;g.add(flash);
  const glow=new T.PointLight(0xffa63c,0,7);glow.position.set(0,.1,1.35);g.add(glow);
  g.userData.flash=flash;g.userData.glow=glow;
  return g;
}
function sfxShot(){noiseSfx(.16,.20,2600,R(-.4,.4));beep(120,.09,'square',.10)}
function sfxBulletPass(){if(muted)return;try{const a=audioCtx(),len=a.sampleRate*.32,buf=a.createBuffer(1,len,a.sampleRate),ch=buf.getChannelData(0);
  for(let i=0;i<len;i++)ch[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/len);
  const src=a.createBufferSource();src.buffer=buf;const f=a.createBiquadFilter();f.type='bandpass';f.Q.value=7;
  f.frequency.setValueAtTime(3200,a.currentTime);f.frequency.exponentialRampToValueAtTime(700,a.currentTime+.3);
  const g=a.createGain();g.gain.value=.16;let out=g;
  if(a.createStereoPanner){const pn=a.createStereoPanner();pn.pan.setValueAtTime(-.85,a.currentTime);pn.pan.linearRampToValueAtTime(.85,a.currentTime+.3);g.connect(pn);out=pn}
  src.connect(f);f.connect(g);out.connect(a.destination);src.start()}catch{}}
function snowScene(){
  scene.background=sky(0x35507e);scene.fog=new T.Fog(0xcf9a72,38,110);
  const sun=new T.DirectionalLight(0xffa64d,1.55);sun.position.set(-26,9,-20);sun.castShadow=Q().shadow>0;
  sun.shadow.mapSize.set(Q().shadow||1024,Q().shadow||1024);
  Object.assign(sun.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:1,far:90});sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.0004;sun.shadow.radius=5;scene.add(sun,sun.target);
  scene.add(new T.HemisphereLight(0xbfd6ff,0xffe0c0,.5));
  // snow ground with sparkle
  const ground=new T.Mesh(new T.CircleGeometry(60,40),new T.MeshStandardMaterial({color:0x9fb4cc,roughness:.65,metalness:.05,envMapIntensity:.5}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-.42;ground.receiveShadow=true;world.add(ground);
  const sparkN=Math.round(260*Q().particles),sp=new Float32Array(sparkN*3);
  for(let i=0;i<sparkN;i++){sp[i*3]=R(-24,24);sp[i*3+1]=.03;sp[i*3+2]=R(-24,24)}
  const sg=new T.BufferGeometry();sg.setAttribute('position',new T.BufferAttribute(sp,3));
  world.add(new T.Points(sg,new T.PointsMaterial({color:0xffffff,size:.07,transparent:true,opacity:.85,depthWrite:false})));
  // high-poly-ish displaced mountains, snow caps over rock (vertex colours)
  const rockTex=scratchTex('#5a5e66','#c9ced6');
  for(let i=0;i<11;i++){
    const a=i/11*Math.PI*2+R(-.14,.14),dist=R(34,52),h=R(13,24),rad=R(9,16);
    const geo=new T.ConeGeometry(rad,h,42,7);
    const pos=geo.attributes.position,cols=new Float32Array(pos.count*3);
    const snow=new T.Color(0xf4f8ff),rock=new T.Color(0x565b66),warm=new T.Color(0x8a6a58),tmp=new T.Color();
    for(let j=0;j<pos.count;j++){
      const x=pos.getX(j),y=pos.getY(j),z=pos.getZ(j),k=(y+h/2)/h;
      const n=Math.sin(Math.atan2(z,x)*7+i)*.14+Math.sin(y*1.4+i*3)*.08;
      pos.setX(j,x*(1+n*(1-k)));pos.setZ(j,z*(1+n*(1-k)));
      tmp.copy(rock).lerp(warm,Math.max(0,Math.sin(Math.atan2(z,x)*3+i))*.18);
      if(k>.34+Math.sin(Math.atan2(z,x)*9)*.08)tmp.lerp(snow,clamp((k-.34)*2.6,0,1));
      cols[j*3]=tmp.r;cols[j*3+1]=tmp.g;cols[j*3+2]=tmp.b;
    }
    geo.setAttribute('color',new T.BufferAttribute(cols,3));geo.computeVertexNormals();
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,map:rockTex,roughness:.82,metalness:.04,flatShading:true}));
    m.position.set(Math.cos(a)*dist,h/2-.5,Math.sin(a)*dist);m.castShadow=m.receiveShadow=true;world.add(m);
  }
  // pine forest, instanced, snow tips
  const treeN=Math.round(110*Q().particles)+30;
  const trunkI=new T.InstancedMesh(new T.CylinderGeometry(.09,.14,1.1,7),new T.MeshStandardMaterial({color:0x4a2f1d,roughness:.9}),treeN);
  const pineI=new T.InstancedMesh(new T.ConeGeometry(.95,3.1,9),new T.MeshStandardMaterial({color:0x14532d,roughness:.85,flatShading:true}),treeN);
  const tipI=new T.InstancedMesh(new T.ConeGeometry(.42,1.1,9),new T.MeshStandardMaterial({color:0xf4f8ff,roughness:.55,flatShading:true}),treeN);
  const dummy=new T.Object3D();
  for(let i=0;i<treeN;i++){
    const a=R(0,Math.PI*2),dist=R(13.5,30),x=Math.cos(a)*dist,z=Math.sin(a)*dist,sc=R(.75,1.7);
    dummy.rotation.set(0,R(0,6.28),Math.sin(i)*.02);
    dummy.position.set(x,.5*sc,z);dummy.scale.setScalar(sc);dummy.updateMatrix();trunkI.setMatrixAt(i,dummy.matrix);
    dummy.position.y=(1.1+1.45)*sc;dummy.updateMatrix();pineI.setMatrixAt(i,dummy.matrix);
    dummy.position.y=(1.1+2.75)*sc;dummy.updateMatrix();tipI.setMatrixAt(i,dummy.matrix);
  }
  for(const im of[trunkI,pineI,tipI]){im.castShadow=im.receiveShadow=true;world.add(im)}
  // snow-capped rocks
  for(let i=0;i<14;i++){
    const a=R(0,Math.PI*2),dist=R(11,20),sc=R(.5,1.5);
    const rock=new T.Mesh(new T.DodecahedronGeometry(sc,1),new T.MeshStandardMaterial({map:rockTex,color:0x9aa0ab,roughness:.85,flatShading:true}));
    rock.position.set(Math.cos(a)*dist,sc*.35,Math.sin(a)*dist);rock.rotation.set(R(0,3),R(0,3),0);
    rock.castShadow=rock.receiveShadow=true;world.add(rock);
    const cap=new T.Mesh(new T.SphereGeometry(sc*.82,14,8),new T.MeshStandardMaterial({color:0xf7faff,roughness:.5}));
    cap.scale.y=.32;cap.position.set(rock.position.x,sc*.82,rock.position.z);cap.castShadow=true;world.add(cap);
  }
  weather('dust'); // drifting snow/dust in golden light
}
// ---------- state ----------
let G=null, cur=null, score=0, alive=false, paused=false, run=null, overAt=0;
const api={
  add(n=1){if(!alive)return;score+=n;coins+=1;sfxCoin();hud()},
  die(){if(!alive)return;alive=false;overAt=performance.now();shake=.45;fx.play('Blow1',focusHit(),.6);sfxCrash();engineSet(false);store.set('coins',coins);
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
  cam(0,4.1,6.8,0,1.1,-5);
  const laneRoad=mesh('box',0x161a2e,7.5,.2,120,0,-.1,-45);laneRoad.material=wetMat(0x252d4d);weather('rain');for(const x of[-3.85,3.85]){const e=mesh('box',x<0?0xff5d8f:0x4cc9ff,.16,.34,120,x,.08,-45);e.material=new T.MeshBasicMaterial({color:x<0?0xff5d8f:0x4cc9ff})}
  const lines=[];for(let i=0;i<40;i++)for(const x of[-1.15,1.15]){const l=mesh('box',0xffe9a8,.09,.02,1.4,x,.02,-i*3);l.material=new T.MeshBasicMaterial({color:0xffe9a8});lines.push(l)}
  const p=runner(hero());let lane=0,y=0,vy=0,speed=11,next=0,obs=[],tm=0;
  mesh('box',0x101736,44,.1,120,0,-.3,-45);roadside(4.2,()=>alive?speed:0);
  const jump=()=>{if(y<=0){vy=8.5;beep(300,.1,'sine')}};
  physics.solid(0,-.5,0,9,1,20);
  return{hit:()=>p.position,tap:jump,swipe(d){if(d==='left')lane=Math.max(-1,lane-1);if(d==='right')lane=Math.min(1,lane+1);if(d==='up')jump()},
  update(dt){speed=Math.min(26,speed+dt*.3);
    tm+=dt;const wasAir=y>0;vy-=24*dt;y=Math.max(0,y+vy*dt);if(wasAir&&y===0){dust(p.position,0xffe9a8,5);beep(140,.08,'sine',.08)}p.run(tm,y>0);p.rotation.z=(p.position.x-lane*2.3)*.12;p.position.x+=(lane*2.3-p.position.x)*Math.min(1,dt*14);p.position.y=y;
    for(const l of lines){l.position.z+=speed*dt;if(l.position.z>6)l.position.z-=120}
    next-=speed*dt;if(next<=0){next=R(9,13);const free=RI(3)-1;
      for(const x of[-1,0,1])if(x!==free&&Math.random()<.7){const low=Math.random()<.35;const m=mesh('box',low?0xffb347:0x2a1030,1.6,low?.6:2.4,.8,x*2.3,low?.3:1.2,-70);if(!low){const strip=mesh('box',0xff2d55,1.66,.18,.86,0,.75,0,m);strip.material=new T.MeshBasicMaterial({color:0xff2d55});const strip2=mesh('box',0xffd54a,1.66,.14,.86,0,-.55,0,m);strip2.material=new T.MeshBasicMaterial({color:0xffd54a})}obs.push({m,h:low?.6:2.4})}
      obs.push({m:mesh('box',0x000000,.01,.01,.01,0,-5,-70),h:0,mark:true})}
    for(const o of obs){o.m.position.z+=speed*dt;const z=o.m.position.z;
      if(!o.mark&&Math.abs(z)<.7&&Math.abs(o.m.position.x-p.position.x)<1.2&&y<o.h-.1){api.die();burst(p.position,hero())}
      if(o.mark&&!o.done&&z>0){o.done=true;api.add()}}
    obs=obs.filter(o=>o.m.position.z<8||!world.remove(o.m));
  }}});

// 2. Traffic dodge
game('traffic','Traffic Weave','🚗',0x1d4e4a,'Left/right hold karke gaadi chalao',10,()=>{
  cam(0,9,8,0,0,-6);
  const trRoad=mesh('box',0x161a2e,9,.2,120,0,-.1,-45);trRoad.material=wetMat(0x252d4d);weather('rain');for(const x of[-4.7,4.7]){const e=mesh('box',0x4cc9ff,.18,.3,120,x,.1,-45);e.material=new T.MeshBasicMaterial({color:0x4cc9ff})}
  const car=(c,x,z,pl)=>superCar(c,x,z,pl);
  const p=car(hero(),0,1,true);let dir=0,keys=0,speed=14,next=0,obs=[];mesh('box',0x101736,44,.1,120,0,-.3,-45);roadside(5.4,()=>alive?speed:0);
  physics.solid(0,-.5,0,10,1,20);
  return{hit:()=>p.position,down(x){dir=x<0?-1:1},up(){dir=0},keyHold(k){keys=k},
  update(dt){speed=Math.min(34,speed+dt*.45);engineSet(alive,speed);const d=keys||dir;
    p.position.x=clamp(p.position.x+d*8.5*dt,-3.8,3.8);p.rotation.y+=(-d*.24-p.rotation.y)*Math.min(1,dt*7);p.rotation.z+=(d*.07-p.rotation.z)*Math.min(1,dt*7);if(d)dust(p.position,0xcfd8ff,1);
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
  const p=runner(hero());p.scale.setScalar(.82);let hopT=0;
  const make=()=>{const i=made++,road=i>1&&Math.random()<.65;const g=group(0,0,-i*1.4);
    mesh('box',road?0x161a2e:(i%2?0x14532d:0x166534),30,.4,1.4,0,-.2,0,g);
    const cars=[];if(road){const v=R(2,3.5+Math.min(4,i*.05))*(Math.random()<.5?-1:1),off=R(0,8);for(let k=0;k<2;k++){const cm=superCar([0xe74c3c,0xf39c12,0x3498db][RI(3)],k*11+off-11,0);cm.rotation.y=v>0?-Math.PI/2:Math.PI/2;g.add(cm);cars.push({m:cm,v})}}
    rows.push({i,g,cars})};
  while(made<18)make();
  const step=(r,c)=>{row=Math.max(far-2,row+r);col=clamp(col+c,-5,5);beep(500,.04,'sine');if(row>far){far=row;api.add()}while(made<far+18)make()};
  physics.solid(0,-.5,-60,40,1,200);
  return{hit:()=>p.position,tap(){step(1,0)},swipe(d){d==='up'?step(1,0):d==='down'?step(-1,0):d==='left'?step(0,-1):step(0,1)},
  update(dt){hopT+=dt;p.run(hopT,false);p.position.x+=(col*1.3-p.position.x)*Math.min(1,dt*18);p.position.z+=(-row*1.4-p.position.z)*Math.min(1,dt*18);
    const gap=Math.min(1,Math.hypot(col*1.3-p.position.x,-row*1.4-p.position.z)/1.4);p.position.y=Math.sin(gap*Math.PI)*.7;
    for(const r of rows)for(const c of r.cars){c.m.position.x+=c.v*dt;if(c.m.position.x>11)c.m.position.x=-11;if(c.m.position.x<-11)c.m.position.x=11;
      if(r.i===row&&Math.abs(c.m.position.x-p.position.x)<1.35&&Math.abs(p.position.z+row*1.4)<.6){api.die()}}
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
  cam(0,8.2,11,0,0,-2);snowScene();const arenaFloor=mesh('box',0xdfeaf6,18,.4,18,0,-.2,0);arenaFloor.material=new T.MeshStandardMaterial({color:0x8fa6c4,roughness:.6,metalness:.04,envMapIntensity:.35});
  for(let i=-4;i<=4;i++){for(const [w,d,x,z] of [[18,.07,0,i*2],[.07,18,i*2,0]]){const gl=mesh('box',0x9fc4e8,w,.03,d,x,.02,z);gl.material=new T.MeshBasicMaterial({color:0x9fc4e8})}}
  const p=runner(hero());p.scale.setScalar(1.3);const gun=rifle();gun.scale.setScalar(1.35);gun.position.set(.58,1.18,.42);gun.rotation.y=0;p.add(gun);let flashT=0;let foes=[],shots=[],tx=0,tz=0,k={x:0,z:0},cool=0,sp=0,t=0;
  const walls=[{x:-4,z:-3,w:4,d:.8},{x:4,z:3,w:4,d:.8},{x:3.5,z:-4,w:.8,d:3.5},{x:-3.5,z:4,w:.8,d:3.5}];
  for(const w of walls){const wall=mesh('box',0x6b7280,w.w,1.2,w.d,w.x,.6,w.z);wall.material=new T.MeshStandardMaterial({map:scratchTex('#5a5e66','#c9ced6'),roughness:.85});const cap=mesh('box',0xf7faff,w.w,.16,w.d,w.x,1.26,w.z);cap.material=new T.MeshStandardMaterial({color:0xf7faff,roughness:.5});physics.solid(w.x,.6,w.z,w.w,1.2,w.d)}
  physics.solid(0,-.5,0,18,1,18);
  const nav=navigation(24,walls),inWall=(x,z,r)=>walls.some(w=>Math.abs(x-w.x)<w.w/2+r&&Math.abs(z-w.z)<w.d/2+r);
  return{hit:()=>p.position,dispose(){nav?.destroy()},move(dx,dy){tx+=dx*.035;tz+=dy*.035},keyAxis(x,z){k={x,z}},
  update(dt){t+=dt;tx=clamp(tx+k.x*7*dt,-8.5,8.5);tz=clamp(tz+k.z*7*dt,-8.5,8.5);
    const d=Math.hypot(tx-p.position.x,tz-p.position.z),m=Math.min(d,8*dt);if(d>.01){const nx=p.position.x+(tx-p.position.x)/d*m,nz=p.position.z+(tz-p.position.z)/d*m;if(!inWall(nx,p.position.z,.45))p.position.x=nx;if(!inWall(p.position.x,nz,.45))p.position.z=nz;
      p.rotation.y=Math.atan2(tx-p.position.x,tz-p.position.z);p.run(t,false);
      if(inWall(tx,tz,.45)){tx=p.position.x;tz=p.position.z}}else p.pose('idle',t);
    sp-=dt;if(sp<=0){sp=Math.max(.3,1.3-t*.015);const a=R(0,6.28);const f=mesh('ball',0xe84393,1,1,1,Math.cos(a)*12,.6,Math.sin(a)*12);for(const x of[-.22,.22]){mesh('ball',0xffffff,.28,.28,.28,x,.12,.42,f);mesh('cone',0x6c1d45,.22,.4,.22,x*1.4,.55,0,f)}foes.push(f)}
    cool-=dt;flashT-=dt;gun.userData.flash.visible=flashT>0;gun.userData.glow.intensity=flashT>0?14:0;
    if(cool<=0&&foes.length){cool=Math.max(.22,.55-t*.004);const f=foes.reduce((a,b)=>a.position.distanceTo(p.position)<b.position.distanceTo(p.position)?a:b);
      p.rotation.y=Math.atan2(f.position.x-p.position.x,f.position.z-p.position.z);
      const v=f.position.clone().sub(p.position).setY(0).normalize().multiplyScalar(22);
      const m=mesh('box',0xffe27a,.09,.09,.85);m.material=new T.MeshBasicMaterial({color:0xffe27a});
      m.position.copy(p.position).add(new T.Vector3(Math.sin(p.rotation.y)*.9,1.22,Math.cos(p.rotation.y)*.9));
      m.lookAt(m.position.clone().add(v));shots.push({m,v,t:1.2});
      flashT=.07;sfxShot();if(Math.random()<.3)setTimeout(sfxBulletPass,90)}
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
  cam(0,4.2,7.6,0,0,-8);const raceRoad=mesh('box',0x161a2e,10,.2,140,0,-.1,-55);raceRoad.material=wetMat(0x252d4d);weather('dust');mesh('box',0x101736,48,.1,140,0,-.3,-55);physics.solid(0,-.5,0,10,1,24);
  const lines=[];for(let i=0;i<36;i++){for(const x of[-1.7,1.7])lines.push(mesh('box',0xffffff,.12,.02,1.6,x,.02,-i*4));for(const x of[-5.2,5.2])lines.push(mesh('box',i%2?0xe74c3c:0xffffff,.35,.25,3.9,x,.1,-i*4))}
  const car=(c,x,z,pl)=>superCar(c,x,z,pl);
  roadside(6,()=>alive?v:0);
  const p=car(hero(),0,1,true);let keys=0,drag=0,v=18,nitro=0,cool=0,next=0,rivals=[];
  const boost=()=>{if(cool<=0){nitro=2;cool=6;fx.play('Cure1',p.position,.8);beep(160,.5,'sawtooth')}};
  return{hit:()=>p.position,keyHold(k){keys=k},down(x){drag=x<0?-1:1},up(){drag=0},swipe(d){if(d==='up')boost()},
  update(dt){nitro-=dt;cool-=dt;const base=Math.min(34,18+score*.5);v+=((nitro>0?base*1.6:base)-v)*Math.min(1,dt*3);engineSet(alive,v);
    const targetFov=nitro>0?70:60;if(Math.abs(camera.fov-targetFov)>.05){camera.fov+=(targetFov-camera.fov)*Math.min(1,dt*5);camera.updateProjectionMatrix()}
    if(nitro>0||Math.abs(keys||drag)>0)dust(p.position,nitro>0?0x7fd4ff:0xcfd8ff,2);
    const d=keys||drag;p.position.x=clamp(p.position.x+d*9*dt,-4.2,4.2);p.rotation.y+=(-d*.26-p.rotation.y)*Math.min(1,dt*7);p.rotation.z+=(d*.07-p.rotation.z)*Math.min(1,dt*7);for(const fl of[p.userData.flame,p.userData.flame2])if(fl){fl.visible=nitro>0;if(fl.visible){const s=1+Math.sin(performance.now()*.05)*.3;fl.scale.set(s,s,s)}}
    for(const l of lines){l.position.z+=v*dt;if(l.position.z>8)l.position.z-=144}
    next-=v*dt;if(next<=0){next=R(12,18);rivals.push({m:car([0xe74c3c,0x9b59b6,0xecf0f1,0x16a085][RI(4)],[-3.4,0,3.4][RI(3)],-75),s:R(9,14),sway:R(0,6)})}
    for(const r of rivals){r.m.position.z+=(v-r.s)*dt;r.sway+=dt;r.m.position.x=clamp(r.m.position.x+Math.sin(r.sway)*dt*.7,-4.2,4.2);const q=r.m.position;
      if(Math.abs(q.z-p.position.z)<2.3&&Math.abs(q.x-p.position.x)<1.3){burst(p.position,hero());api.die()}
      if(!r.done&&q.z>p.position.z+2.3){r.done=true;api.add()}}
    rivals=rivals.filter(r=>r.m.position.z<12||!world.remove(r.m));
  }}});

// 15. Fighting
game('fight','Street Fighter Arena','🥊',0x641e16,'Tap = punch, neeche swipe / ↓ = block, ← → dodge. Laal ! dikhe to bacho',5,()=>{
  cam(0,3.4,7.4,0,1.5,0);mesh('box',0x141a38,11,.4,6,0,-.2,0);
  for(const [w,d,x,z,c] of [[11,.18,0,-3,0xff5d8f],[11,.18,0,3,0x4cc9ff],[.18,6,-5.5,0,0xffd54a],[.18,6,5.5,0,0xffd54a]]){const e=mesh('box',c,w,.12,d,x,.05,z);e.material=new T.MeshBasicMaterial({color:c})}
  for(const y of[.8,1.5])for(const z of[-3,3]){const r=mesh('box',z<0?0xff5d8f:0x4cc9ff,11,.07,.07,0,y,z);r.material=new T.MeshBasicMaterial({color:z<0?0xff5d8f:0x4cc9ff})}
  roadside(7.5,()=>0);physics.solid(0,-.2,0,11,.4,6);
  const me=runner(hero()),foe=runner(0x8e44ad);me.position.set(-1.1,0,0);me.rotation.y=Math.PI/2;foe.position.set(1.1,0,0);foe.rotation.y=-Math.PI/2;
  const mark=group(1.1,3.3,0);mesh('box',0xff1e1e,.22,.6,.22,0,.2,0,mark);mesh('ball',0xff1e1e,.26,.26,.26,0,-.3,0,mark);mark.visible=false;
  const bar=(x,c)=>mesh('box',c,2.4,.22,.1,x,3.9,0);const hb=bar(-2,0x2ecc71),fb=bar(2,0xe74c3c);
  let hp=5,max=3,fh=3,wait=1.4,warn=0,mine=0,his=0,block=0,dodge=0,stun=0,t=0;
  const bars=()=>{hb.scale.x=Math.max(.01,2.4*hp/5);fb.scale.x=Math.max(.01,2.4*fh/max)};
  return{hit:()=>me.position,
  tap(){if(mine>0||block>0)return;mine=.28;sfxPunch();shake=Math.max(shake,.07);if(dodge<=0){const open=warn<=0;fh-=open?1:.5;fx.play('ToonHit',{x:.8,y:1.5,z:0},.45);stun=.12;
      if(warn>0&&warn<.2)fh-=.5;if(fh<=0){api.add();burst(foe.position,0x8e44ad,20);max=Math.min(8,max+.7);fh=max;hp=Math.min(5,hp+1);wait=1.2;warn=0}bars()}},
  swipe(d){if(d==='down')block=.65;if(d==='left'||d==='right'){dodge=.5;beep(500,.05,'sine')}},
  update(dt){t+=dt;mine-=dt;block-=dt;dodge-=dt;stun-=dt;his-=dt;
    if(warn>0){warn-=dt;if(warn<=0){his=.28;if(dodge<=0){hp-=block>0?.25:1.25;shake=.2;beep(block>0?700:90,.15,'sawtooth');fx.play('Blow1',{x:-1.1,y:1.5,z:0},.5);bars();if(hp<=0){burst(me.position,hero());me.visible=false;api.die()}}wait=Math.max(.45,1.3-score*.09)*R(.7,1.5)}}
    else{wait-=dt;if(wait<=0)warn=Math.max(.34,.7-score*.04)}
    mark.visible=warn>0;
    me.position.x+=((-1.1+(mine>0?.6:0)-(dodge>0?.9:0))-me.position.x)*Math.min(1,dt*16);foe.position.x+=((1.1-(his>0?.6:0)+(stun>0?.2:0))-foe.position.x)*Math.min(1,dt*16);
    me.pose(mine>0?'punch':block>0?'block':dodge>0?'dodge':'idle',t);
    foe.pose(his>0?'punch':stun>0?'stun':warn>0?'dodge':'idle',t+1.5);
    me.rotation.z=block>0?.2:0;foe.rotation.z=warn>0?-.18:0}}});

// 16. Survival: falling floor
game('survive','Island Survive','🌋',0x3a0d0d,'Drag / arrows se bhago. Laal tile girne wali hai!',15,()=>{
  cam(0,11.5,7.5,0,0,0);const tiles=[];for(let i=0;i<6;i++)for(let j=0;j<6;j++){const x=(i-2.5)*2,z=(j-2.5)*2;tiles.push({x,z,m:mesh('box',0x3a2c4a,1.85,.6,1.85,x,-.3,z),st:0,t:0})}
  const lava=mesh('box',0xff5722,60,.2,60,0,-7,0);lava.material=new T.MeshBasicMaterial({color:0xff4d00});const lavaGlow=new T.PointLight(0xff6a00,60,34);lavaGlow.position.set(0,-3,0);world.add(lavaGlow);const p=runner(hero());p.scale.setScalar(1.0);p.position.set(1,0,1);
  let tx=1,tz=1,k={x:0,z:0},next=1,t=0,sec=0,vy=0;
  return{hit:()=>p.position,move(dx,dy){tx=clamp(tx+dx*.035,-6,6);tz=clamp(tz+dy*.035,-6,6)},keyAxis(x,z){k={x,z}},
  update(dt){t+=dt;sec+=dt;if(sec>=1){sec-=1;api.add()}
    tx=clamp(tx+k.x*7*dt,-6,6);tz=clamp(tz+k.z*7*dt,-6,6);const dx=tx-p.position.x,dz=tz-p.position.z,d=Math.hypot(dx,dz);
    if(d>.05){const m=Math.min(d,7*dt);p.position.x+=dx/d*m;p.position.z+=dz/d*m;p.rotation.y=Math.atan2(dx,dz)}p.run(t,false);if(d<=.05)p.run(0,false);
    next-=dt;if(next<=0){next=Math.max(.22,.9-t*.012);const solid=tiles.filter(q=>q.st===0);const near=solid.filter(q=>Math.hypot(q.x-p.position.x,q.z-p.position.z)<2.5);
      if(solid.length>6){const q=(Math.random()<.4&&near.length?near:solid)[RI(Math.random()<.4&&near.length?near.length:solid.length)]||solid[0];q.st=1;q.t=Math.max(.6,1.2-t*.008);q.m.material=mat(0xe74c3c)}}
    for(const q of tiles){if(q.st===1){q.t-=dt;q.m.position.y=-.3+Math.sin(t*40)*.05;if(q.t<=0){q.st=2;q.t=3}}
      else if(q.st===2){q.t-=dt;q.m.position.y=Math.max(-7,q.m.position.y-9*dt);if(q.t<=0){q.st=0;q.m.position.y=-.3;q.m.material=mat(0x3a2c4a)}}}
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
  cam(0,5,9,0,1.5,-6);const trRoad=mesh('box',0x161a2e,9,.2,120,0,-.1,-45);trRoad.material=wetMat(0x252d4d);weather('rain');roadside(5.6,()=>alive?9:0);const p=runner(hero());let lane=0,z=-40,t=0,doors=[],ans=0;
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
  if(run&&alive&&score>=cur.goal){alive=false;run.total+=score;beep(880,.3,'sine',.1);fx.play('Cure1',focusHit(),.8);toast('Level clear! ✔');playVoice('clear');const thisRun=run;setTimeout(()=>{if(run===thisRun&&!paused&&G)start(pickNext())},900)}}
let toastTimer=0;function toast(s){$('toast').textContent=s;$('toast').style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.opacity=0,1600)}
function show(id){for(const s of['menu','over','pause'])$(s).hidden=s!==id;$('top').hidden=id==='menu'}
function start(g){G?.dispose?.();G=null;physics.reset();fx.clear();engineSet(false);cur=g;score=0;alive=true;paused=false;parts=[];shake=0;camSnap=true;camera.fov=60;camera.updateProjectionMatrix();timeOfDay=(timeOfDay+1)%3;
  anims=[];focus.set(0,0,0);scene=new T.Scene();scene.background=sky(g.color);scene.fog=new T.Fog(0x141033,36,95);
  scene.environment=envTex;scene.environmentIntensity=Q().env;
  scene.add(new T.HemisphereLight(0xcfe4ff,0x2a1845,timeOfDay===1?1.05:1.45));const sun=new T.DirectionalLight(timeOfDay===1?0x9fc4ff:0xffd9b0,timeOfDay===1?.8:1.25);sun.castShadow=Q().shadow>0;sun.shadow.mapSize.set(Q().shadow||1024,Q().shadow||1024);sun.shadow.bias=-.0004;sun.shadow.radius=4;Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:1,far:70});sun.shadow.camera.updateProjectionMatrix();scene.add(sun,sun.target);
  anims.push(()=>{sun.position.set(focus.x+6,focus.y+18,focus.z+9);sun.target.position.copy(focus)});
  world=new T.Group();scene.add(world);camera.position.set(0,5,10);G=g.make();setupComposer();if(g.id==='race'||g.id==='traffic')setTimeout(()=>{if(cur===g&&alive)playVoice('race')},450);if(!['tunnel','lane','traffic','race'].includes(g.id))floaters(new T.Color(g.color).lerp(new T.Color(0xffffff),.22).getHex(),22,true);G.update(0,0);
  show(null);hud();toast(g.name+': '+g.help)}
let bag=[];
function pickNext(){if(!bag.length)bag=[...GAMES].sort(()=>Math.random()-.5);let g=bag.pop();if(g===cur&&bag.length){bag.unshift(g);g=bag.pop()}return g}
function showOver(record){if(alive||!G||!cur)return;
  let title=record?'🏆 Naya record!':'Game Over',txt=`${cur.name}: ${score}`,btn='Dobara khelo';
  if(run){if(run.lives>0){title='Life gayi!';txt=`Bachi lives: ${run.lives} • Total ${run.total}`;btn='Agla game'}
    else{const b=store.get('best_inf',0);if(run.total>b)store.set('best_inf',run.total);title='Infinity Run khatam';txt=`Total score ${run.total} • Best ${Math.max(b,run.total)}`;btn='Nayi Run'}}
  playVoice('over');$('otitle').textContent=title;$('otext').textContent=txt;$('again').textContent=btn;show('over')}
function again(){if(!cur&&!run){menu();return}if(run){if(run.lives<=0)run={lives:3,total:0};start(pickNext())}else start(cur)}
function infinity(){run={lives:3,total:0};bag=[];start(pickNext())}
function menu(){G?.dispose?.();physics.reset();fx.clear();engineSet(false);G=null;run=null;alive=false;paused=false;store.set('coins',coins);
  $('coins').textContent=coins;$('ibest').textContent=store.get('best_inf',0);
  $('grid').innerHTML='';GAMES.forEach(g=>{const b=document.createElement('button');b.className='card';b.style.background='#'+g.color.toString(16).padStart(6,'0');
    b.innerHTML=`<i>${g.icon}</i><b>${g.name}</b><small>Best ${store.get('best_'+g.id,0)}</small>`;b.onclick=()=>start(g);$('grid').appendChild(b)});
  $('skins').innerHTML='';SKINS.forEach(([n,c,cost,desc],i)=>{const b=document.createElement('button');b.className='skin'+(i===skin?' on':'');b.style.borderColor='#'+c.toString(16).padStart(6,'0');
    b.innerHTML='';b.append(document.createTextNode(owned.includes(i)?n:`${n} 🪙${cost}`));const sm=document.createElement('small');sm.textContent=desc;b.appendChild(sm);
    b.onclick=()=>{if(!owned.includes(i)){if(coins<cost){toast('Coins kam hain');return}coins-=cost;owned.push(i);store.set('owned',owned);store.set('coins',coins)}skin=i;store.set('skin',i);menu()};$('skins').appendChild(b)});
  $('mute').textContent=muted?'🔇 Sound off':'🔊 Sound on';const qs=$('quality');if(qs)qs.value=quality;show('menu')}
const pause=v=>{if(!G||!alive)return;paused=v;show(v?'pause':null)};
$('inf').onclick=infinity;$('again').onclick=again;$('pbtn').onclick=()=>pause(true);$('resume').onclick=()=>pause(false);
$('home').onclick=$('home2').onclick=menu;
$('mute').onclick=()=>{muted=!muted;store.set('mute',muted);if(muted)engineSet(false);menu()};
const qSel=$('quality');if(qSel)qSel.onchange=()=>{quality=qSel.value;store.set('quality',quality);applyQuality();toast('Graphics: '+quality.toUpperCase())};
applyQuality();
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
let prev=performance.now(),fpsAcc=0,fpsN=0;
function loop(now){requestAnimationFrame(loop);const dt=clamp((now-prev)/1000,0,.033);prev=now;
  if(!scene||paused)return;
  if(G){if(alive)G.update(dt,now/1000);else G.dead?.(dt)}
  for(const a of anims)a(dt,now/1000);physics.step(dt);
  for(const p of parts){p.t-=dt;p.v.y-=16*dt;p.m.position.addScaledVector(p.v,dt);p.m.scale.setScalar(.22*Math.max(.1,p.t/.7));p.m.rotation.x+=dt*9}
  parts=parts.filter(p=>p.t>0||(world.remove(p.m),false));
  // dynamic resolution: drop pixel ratio if fps stays low, recover when smooth
  fpsAcc+=dt;fpsN++;if(fpsAcc>1.6){const fps=fpsN/fpsAcc;fpsAcc=0;fpsN=0;
    if(fps<42&&dynPR>1){dynPR=Math.max(1,dynPR-.25);resize()}
    else if(fps>57&&dynPR<Math.min(Q().pr,devicePixelRatio||1)){dynPR=Math.min(Q().pr,devicePixelRatio||1,dynPR+.25);resize()}}
  const render=()=>composer?composer.render():renderer.render(scene,camera);
  if(shake>0){shake-=dt;renderer.resetState();const o=new T.Vector3(R(-1,1),R(-1,1),0).multiplyScalar(Math.max(0,shake)*.5);camera.position.add(o);render();camera.position.sub(o)}
  else render();
  if(G)fx.render(renderer,camera,dt)}
setup(renderer).then(()=>{menu();requestAnimationFrame(loop);window.__ready=true});
window.__t={GAMES,start,infinity,state:()=>({id:cur?.id,score,alive,lives:run?.lives})};
if(window.Capacitor?.isNativePlatform())App.addListener('backButton',()=>{if(!$('menu').hidden)App.exitApp();else if(live())pause(true);else menu()});
