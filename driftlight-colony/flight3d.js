/* Original Driftlight spacecraft and asteroid meshes. Three.js is bundled locally
   under its MIT license; flight simulation and input remain in expedition.js. */
import {WebGLRenderer,Scene,OrthographicCamera,Group,Mesh,MeshStandardMaterial,MeshBasicMaterial,BufferGeometry,Float32BufferAttribute,BoxGeometry,CylinderGeometry,IcosahedronGeometry,OctahedronGeometry,SphereGeometry,Color,Vector3,DirectionalLight,HemisphereLight,PointLight,ACESFilmicToneMapping,SRGBColorSpace,CanvasTexture,RepeatWrapping} from './vendor/three.js';
import {FIELD} from './expedition.js';

const TAU=Math.PI*2,TILT=.34,COS=Math.cos(TILT);
const random=i=>{const v=Math.sin(i*12.9898+19.23)*43758.5453;return v-Math.floor(v)};
const pos=(g,x,y,z)=>{g.position.set(x,y,z);return g};
const add=(g,geo,material,x=0,y=0,z=0)=>{const m=pos(new Mesh(geo,material),x,y,z);g.add(m);return m};
const mat=(color,metalness=.65,roughness=.45,extra={})=>new MeshStandardMaterial({color,metalness,roughness,...extra});
function polygonPrism(points,z0,z1,bevel=.12){
 const v=[],cx=points.reduce((n,p)=>n+p[0],0)/points.length,cy=points.reduce((n,p)=>n+p[1],0)/points.length;
 let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];area+=a[0]*b[1]-b[0]*a[1]}
 if(area<0)points=[...points].reverse();
 const base=points.map(([x,y])=>[x,y,z0]),edge=points.map(([x,y])=>[x,y,z1-(z1-z0)*.3]),top=points.map(([x,y])=>[cx+(x-cx)*(1-bevel),cy+(y-cy)*(1-bevel),z1]);
 const tri=(a,b,c)=>v.push(...a,...b,...c);for(let i=0;i<points.length;i++){const j=(i+1)%points.length;tri([cx,cy,z1],top[i],top[j]);tri(base[i],base[j],edge[j]);tri(base[i],edge[j],edge[i]);tri(edge[i],edge[j],top[j]);tri(edge[i],top[j],top[i]);tri([cx,cy,z0],base[j],base[i])}
 const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(v,3));geo.setAttribute('uv',new Float32BufferAttribute(v.flatMap((x,i)=>i%3===0?[x/24+.5,v[i+1]/24+.5]:[]),2));geo.computeVertexNormals();return geo;
}
const hull=(g,points,z0,z1,m,b)=>add(g,polygonPrism(points,z0,z1,b),m);
const box=(g,x,y,z,w,h,d,m)=>add(g,new BoxGeometry(w,h,d),m,x,y,z);
const cyl=(g,x,y,z,r,h,m,axis='x')=>{const n=add(g,new CylinderGeometry(r,r,h,12),m,x,y,z);if(axis==='x')n.rotation.z=Math.PI/2;else if(axis==='z')n.rotation.x=Math.PI/2;return n};
function panelTexture(){
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#a7a8a5';x.fillRect(0,0,128,128);
 for(let i=0;i<550;i++){x.fillStyle=i%2?'#50575a30':'#fff4dc2a';x.fillRect(random(i*4)*128,random(i*4+1)*128,1+random(i*4+2)*5,.7)}
 for(let j=0;j<4;j++)for(let i=0;i<4;i++){const a=i*32,b=j*32;x.strokeStyle='#424747';x.lineWidth=1.2;x.strokeRect(a+.5,b+.5,31,31);x.strokeStyle='#e1d7bb';x.strokeRect(a+2,b+2,28,28)}
 const t=new CanvasTexture(c);t.wrapS=t.wrapT=RepeatWrapping;t.colorSpace=SRGBColorSpace;return t;
}
// Batch fixed armor components by material to keep draw calls practical on browser GPUs.
function batch(group){
 const buckets=new Map();for(const mesh of group.children){
  if(!mesh.isMesh)continue;mesh.updateMatrix();const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();geo.applyMatrix4(mesh.matrix);
  const p=geo.getAttribute('position'),n=geo.getAttribute('normal'),u=geo.getAttribute('uv'),b=buckets.get(mesh.material)||{p:[],n:[],u:[]};
  for(let i=0;i<p.count;i++){b.p.push(p.getX(i),p.getY(i),p.getZ(i));b.n.push(n.getX(i),n.getY(i),n.getZ(i));b.u.push(u?u.getX(i):0,u?u.getY(i):0)}
  buckets.set(mesh.material,b);geo.dispose();mesh.geometry.dispose();
 }
 group.clear();for(const [m,b] of buckets){const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(b.p,3));geo.setAttribute('normal',new Float32BufferAttribute(b.n,3));geo.setAttribute('uv',new Float32BufferAttribute(b.u,2));add(group,geo,m)}
 return group;
}
function buildShip(enemy,tex){
 const g=new Group(),h=mat(enemy?'#a18a7f':'#afbbc2',.72,.46),silver=mat(enemy?'#c19478':'#d2d7cd',.65,.38),dark=mat('#26343d',.62,.55),black=mat('#0a141c',.35,.65),panel=mat(enemy?'#a47a68':'#9daeb2',.65,.52,{map:tex}),gold=mat('#9b6c45',.7,.4);
 const color=enemy?'#ff4e22':'#63efdb',em=mat(color,.2,.48,{emissive:color,emissiveIntensity:2.3}),glass=mat(enemy?'#4c2520':'#163d52',.35,.22,{emissive:enemy?'#7c2113':'#197e9b',emissiveIntensity:.45});
 // Broad armored keel; exaggerated bevels make the real three-dimensional mesh readable at flight scale.
 hull(g,[[35,0],[23,11],[8,15],[-18,13],[-31,8],[-32,-8],[-18,-13],[8,-15],[23,-11]],-4,4,dark,.2);
 hull(g,[[34,0],[18,10],[3,12],[-23,9],[-28,0],[-23,-9],[3,-12],[18,-10]],2,8,h,.15);
 hull(g,[[27,0],[14,5],[-5,8],[-22,6],[-25,0],[-22,-6],[-5,-8],[14,-5]],7,11,silver,.22);
 hull(g,[[22,0],[12,5],[4,4],[5,-4],[12,-5]],10,13,glass,.16);
 hull(g,[[-5,4],[-16,4],[-22,0],[-16,-4],[-5,-4]],10,15,dark,.12);
 box(g,-10,0,15,9,4,1.1,panel);box(g,-17,0,15,2,5,.8,silver);
 for(const s of [-1,1]){
  hull(g,[[15,s*8],[-8,s*25],[-29,s*24],[-30,s*14],[-17,s*9]],-3,3,dark,.11);
  hull(g,[[12,s*9],[-10,s*22],[-27,s*21],[-25,s*13],[-15,s*9]],2,6,h,.14);
  hull(g,[[-7,s*14],[-23,s*15],[-26,s*19],[-11,s*20]],6,8,panel,.08);
  hull(g,[[10,s*9],[18,s*8],[21,s*11],[9,s*15]],3,7,dark,.1);
  cyl(g,22,s*10,5,1.4,11,silver);
  cyl(g,-26,s*17,2,4.7,14,dark);cyl(g,-30,s*17,2,4.1,2,gold);cyl(g,-33,s*17,2,3.3,2,em);
  box(g,-19,s*17,9,8,1.1,1,em);box(g,7,s*9,10,1.5,1.5,1,em);
  for(let j=0;j<5;j++){box(g,-21+j*3,s*12,7.1,1.4,3,1,black);box(g,-22+j*4,s*7,9.2,2.3,1.1,1.2,panel)}
 }
 cyl(g,-29,0,0,4.5,7,black);cyl(g,-32,0,0,3,1.9,em);
 // Stub sensor mast, hull running lights and exhaust ports.
 box(g,-9,0,16,1,1,4,dark);box(g,-9,0,18,2,2,1,em);
 for(let j=0;j<5;j++)box(g,-18+j*5,-3,11.4,1.4,.8,.5,em);
 return batch(g);
}
function buildCapital(tex){
 const g=new Group(),armor=mat('#99877c',.72,.46),shadow=mat('#262330',.7,.5),deck=mat('#77615b',.55,.48,{map:tex}),glow=mat('#ff7d3e',.2,.4,{emissive:'#ff4810',emissiveIntensity:2.1}),gold=mat('#b2815a',.75,.4);
 hull(g,[[64,0],[42,23],[7,34],[-50,30],[-62,14],[-62,-14],[-50,-30],[7,-34],[42,-23]],-7,4,shadow,.18);
 hull(g,[[60,0],[39,19],[5,29],[-47,25],[-55,0],[-47,-25],[5,-29],[39,-19]],3,12,armor,.17);
 hull(g,[[38,0],[17,12],[-22,14],[-43,8],[-43,-8],[-22,-14],[17,-12]],11,19,deck,.13);
 hull(g,[[12,0],[-2,9],[-20,8],[-29,0],[-20,-8],[-2,-9]],19,25,shadow,.16);box(g,-9,0,25,13,6,2,glow);
 for(const side of [-1,1]){
  hull(g,[[24,side*17],[-16,side*35],[-50,side*40],[-60,side*27],[-35,side*19]],-1,9,armor,.13);
  for(let i=0;i<4;i++){box(g,-38+i*15,side*21,11,8,6,4,shadow);cyl(g,-33+i*15,side*21,14,1.6,11,gold)}
  for(let i=0;i<6;i++){box(g,-45+i*12,side*29,8,5,1.7,1,glow)}
  cyl(g,-55,side*25,1,7,20,shadow);cyl(g,-66,side*25,1,5.7,3,glow)
 }cyl(g,-61,0,0,9,15,shadow);cyl(g,-69,0,0,6.5,3,glow);return batch(g)
}
function rockGeometry(seed){
 const geo=new IcosahedronGeometry(1,6),p=geo.attributes.position,colors=[];
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),n=Math.sin(x*9+seed)*Math.cos(y*12+seed*.5)*Math.sin(z*11-seed);
  const coarse=Math.sin(x*3+seed)*Math.sin(y*4.5+seed)*Math.cos(z*5.2);
  const d=1+coarse*.19+n*.095+Math.sin(x*24+y*21+z*17)*.035;
  p.setXYZ(i,x*d,y*d*.85,z*d*.85);
  const m=.41+.15*coarse+.13*n+(z+.5)*.06;const c=new Color().setRGB(m*.82,m*.77,m*.72);colors.push(c.r,c.g,c.b);
 }geo.setAttribute('color',new Float32BufferAttribute(colors,3));geo.computeVertexNormals();return geo;
}
const mineralColors={ore:'#ffac52',crystal:'#a577ff',rare:'#57efdc'};
// Procedural non-repeating mineral surface: noise, weathered grains and crater scars.
function rockTexture(){
 const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d'),img=ctx.createImageData(256,256);
 const hash=(x,y)=>random(x*71+y*193),fade=x=>x*x*(3-2*x),mix=(a,b,t)=>a+(b-a)*t;
 function noise(x,y){const ix=Math.floor(x),iy=Math.floor(y),fx=fade(x-ix),fy=fade(y-iy);return mix(mix(hash(ix,iy),hash(ix+1,iy),fx),mix(hash(ix,iy+1),hash(ix+1,iy+1),fx),fy)}
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const n=.49*noise(x/34,y/34)+.24*noise(x/11,y/11)+.16*noise(x/4,y/4)+.11*hash(x,y),v=80+n*156,k=(y*256+x)*4;img.data[k]=v;img.data[k+1]=v*.96;img.data[k+2]=v*.89;img.data[k+3]=255;
 }ctx.putImageData(img,0,0);
 for(let i=0;i<34;i++){const x=random(i*11+1)*256,y=random(i*11+2)*256,r=2+random(i*11+3)*13,g=ctx.createRadialGradient(x-r*.2,y-r*.15,0,x,y,r);g.addColorStop(0,'#03040383');g.addColorStop(.63,'#19171555');g.addColorStop(.84,'#f4d8b542');g.addColorStop(1,'#0000');ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)}
 const t=new CanvasTexture(c);t.wrapS=t.wrapT=RepeatWrapping;t.colorSpace=SRGBColorSpace;return t;
}
function buildRock(seed,kind,tex){
 const g=new Group(),rock=mat('#c9c2b4',.04,.94,{vertexColors:true,flatShading:true,map:tex,bumpMap:tex,bumpScale:.055});add(g,rockGeometry(seed),rock);
 if(kind){
  const color=mineralColors[kind],crystal=mat(color,.25,.29,{emissive:color,emissiveIntensity:.22,flatShading:true});
  for(let i=0;i<6;i++){const angle=i*2.399+seed,rr=.16+random(seed*9+i)*.45,x=Math.cos(angle)*rr,y=Math.sin(angle)*rr;
   const z=.71-Math.hypot(x,y)*.35,c=add(g,new OctahedronGeometry(.22+random(seed+i)*.10,0),crystal,x,y,z+.11);
   c.scale.set(.65,.65,1.65);c.rotation.set(random(i*9+seed)*.65-.3,random(i*17+seed)*.6-.3,i*2.45);
  }
 }return g;
}
function buildDock(){
 const g=new Group(),A=mat('#70868a',.64,.4),B=mat('#303d49',.65,.55),E=mat('#6af1d6',.2,.4,{emissive:'#2cdabe',emissiveIntensity:1.5});
 const pts=Array.from({length:8},(_,i)=>[Math.cos(i*TAU/8)*31,Math.sin(i*TAU/8)*27]);
 hull(g,pts,-5,3,B,.16);hull(g,pts.map(p=>p.map(x=>x*.84)),3,6,A,.13);
 for(let i=0;i<8;i++){const a=i*TAU/8,arm=box(g,Math.cos(a)*34,Math.sin(a)*30,1,14,7,6,B);arm.rotation.z=a;const lamp=box(g,Math.cos(a)*38,Math.sin(a)*33,5,7,3,2,E);lamp.rotation.z=a}
 hull(g,[[18,0],[0,15],[-18,0],[0,-15]],6,7,B,.05);box(g,0,0,8,18,2,1,E);box(g,0,0,8,2,14,1,E);return g;
}
function buildProbe(){
 const g=new Group(),m=mat('#a8c3c6'),e=mat('#54dcff',.2,.3,{emissive:'#35c9ff',emissiveIntensity:1.7});
 add(g,new SphereGeometry(7,12,8),m);for(const s of [-1,1]){box(g,0,s*11,0,14,6,2,mat('#2e526f'));box(g,0,s*8,0,2,4,2,m)}add(g,new SphereGeometry(3,10,8),e,0,0,7);return g;
}
export class Flight3D{
 constructor(){
  this.available=false;this.objects=new Map();this.canvas=document.createElement('canvas');
  this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.available=false;this.reason='WebGL context lost';});
  try{
   const gl=this.canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'high-performance'});
   if(!gl){this.reason='WebGL2 is unavailable in this browser';return;}
   this.renderer=new WebGLRenderer({canvas:this.canvas,context:gl,alpha:true,antialias:true});this.renderer.setClearColor(0,0);this.renderer.outputColorSpace=SRGBColorSpace;this.renderer.toneMapping=ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.16;
   this.scene=new Scene();this.camera=new OrthographicCamera(-FIELD.w/2,FIELD.w/2,FIELD.h/2,-FIELD.h/2,1,3000);
   this.camera.position.set(0,-Math.sin(TILT)*1100,Math.cos(TILT)*1100);this.camera.lookAt(0,0,0);
   this.scene.add(new HemisphereLight('#c5deff','#4e3530',1.65));
   const sun=new DirectionalLight('#ffd2a2',3.1);sun.position.set(350,370,750);this.scene.add(sun);
   const rim=new DirectionalLight('#66aaff',1.15);rim.position.set(-450,-230,360);this.scene.add(rim);
   this.flash=new PointLight('#ffad65',0,160,2);this.scene.add(this.flash);
   const tex=panelTexture();this.rockTex=rockTexture();this.templates={player:buildShip(false,tex),enemy:buildShip(true,tex),boss:buildCapital(tex),dock:buildDock(),probe:buildProbe()};
   this.available=true;
  }catch(e){console.warn('3D renderer unavailable; using Canvas graphics.',e);this.available=false;this.reason='3D initialization failed';this.renderer?.dispose()}
 }
 begin(f){if(!this.available)return;for(const o of this.objects.values()){this.scene.remove(o);if(o.userData.ownsGeometry){o.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose()}})}}this.objects.clear();this.f=f}
 resize(scale){if(!this.available)return;const n=Math.min(1.5,Math.max(.55,scale*(globalThis.devicePixelRatio||1)));const w=Math.round(FIELD.w*n),h=Math.round(FIELD.h*n);if(this.canvas.width!==w||this.canvas.height!==h)this.renderer.setSize(w,h,false)}
 object(key,kind,seed=0,mineral=null){if(this.objects.has(key))return this.objects.get(key);const template=this.templates[kind];const model=template?template.clone(true):buildRock(seed,mineral,this.rockTex);if(!template)model.userData.ownsGeometry=true;this.scene.add(model);this.objects.set(key,model);return model}
 place(o,x,y,z=0){o.position.set(x-FIELD.w/2,(FIELD.h/2-y)/COS,z)}
 render(f,scale){
  if(!this.available)return false;
  try{
   if(this.f!==f)this.begin(f);this.resize(scale);
   const t=f.elapsed,p=f.ship,d=FIELD.dock,shown=new Set();
   const obj=(key,kind,x,y,z=0,seed=0,mineral=null)=>{const o=this.object(key,kind,seed,mineral);this.place(o,x,y,z);o.visible=true;shown.add(key);return o};
   obj('dock','dock',d.x,d.y,-3);if(!f.probe.found){const o=obj('probe','probe',f.probe.x,f.probe.y,0);o.rotation.z=t*.35}
   for(const a of f.rocks){if(a.hp<=0)continue;const o=obj('rock'+a.id,'rock',a.x,a.y,-3,a.id+31,a.kind);o.scale.setScalar(a.r*.96);o.rotation.set(.27+random(a.id)*.5,.15,t*.025+a.id*.9)}
   for(const m of f.meteors){const o=obj('meteor'+m.id,'rock',m.x,m.y,-2,m.id+173);o.scale.setScalar(m.r*.95);o.rotation.set(t*.3+m.id,t*.23,t*.18)}
   for(const d of f.drone){if(d.hp<=0)continue;const o=obj('enemy'+d.id,d.role==='boss'?'boss':'enemy',d.x,d.y,1.5);o.scale.setScalar(d.role==='gunship'?1.3:d.role==='fighter'?.82:1);o.rotation.set(.13*Math.cos(t*2+d.id),.07,-Math.atan2(p.y-d.y,p.x-d.x))}
   for(const a of f.allies){const wing=obj('ally'+a.id,'player',a.x,a.y,1);wing.scale.setScalar(.53);wing.rotation.z=-p.angle}
   const o=obj('player','player',p.x,p.y,2);o.scale.set(f.shipClass==='interceptor'?1.05:1,f.shipClass==='bulwark'?1.22:f.shipClass==='interceptor'?.78:1,f.shipClass==='bulwark'?1.18:1);o.rotation.set(.16*Math.sin(t*2)*Math.min(1,Math.hypot(p.vx,p.vy)/100),-.07,-p.angle);
   for(const [key,model] of this.objects)if(!shown.has(key))model.visible=false;
   const impact=f.beam||f.effects.at(-1);if(impact){this.flash.color.set(f.beam?.kind==='mining'?'#70ffdb':'#ff993c');this.place(this.flash,impact.x,impact.y,22);this.flash.intensity=f.beam?3300:4500*(impact.life/.8)}else this.flash.intensity=0;
   this.renderer.render(this.scene,this.camera);return true;
  }catch(e){console.warn('3D flight failed; Canvas fallback enabled.',e);this.available=false;this.reason='3D rendering failed';return false}
 }
}
