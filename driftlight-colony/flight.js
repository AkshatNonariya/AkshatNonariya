import {FIELD,flightStep,canDock,cargoCount,ready,progress} from './expedition.js';
const $=id=>document.getElementById(id);
const C={ore:'#ffb56f',crystal:'#b687ff',rare:'#5de6df'};
function rnd(i){const v=Math.sin(i*12.9898+77.23)*43758.5453;return v-Math.floor(v)}
const poly=(c,pts,fill,stroke,w=1)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}};
const line=(c,pts,color,w=1)=>{c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=w;c.stroke()};
function ring(c,x,y,r,col,width=1,ry=r){c.beginPath();c.ellipse(x,y,r,ry,0,0,Math.PI*2);c.strokeStyle=col;c.lineWidth=width;c.stroke()}
function glow(c,x,y,r,col){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)}
function label(c,s,x,y,fill='#c9e1ef',size=13){c.font='600 '+size+'px system-ui';c.fillStyle=fill;c.textAlign='center';c.fillText(s,x,y)}
export function drawNebula(c,w,h,scheme=0){
 const color=['#376fc3','#8857d5','#ca6d47'][scheme]||'#376fc3';
 const bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#030711');bg.addColorStop(.48,'#11172e');bg.addColorStop(1,'#040a16');c.fillStyle=bg;c.fillRect(0,0,w,h);
 for(let i=0;i<32;i++){const x=w*(.12+i*.027),y=h*(.74-i*.014+Math.sin(i*.51)*.15);const r=Math.max(w,h)*(.13+rnd(i+30)*.14);glow(c,x,y,r,color+['0d','13','1a'][i%3])}
 for(let i=0;i<290;i++){const x=rnd(i*4+8)*w,y=rnd(i*4+9)*h,s=rnd(i*4+10);c.fillStyle='rgba(190,217,255,'+(.18+s*.7)+')';c.fillRect(x,y,s>.96?2:1,s>.96?2:1);if(s>.986){glow(c,x,y,12,'#90ccff44');line(c,[[x-4,y],[x+4,y]],'#c0e4ff88',.7);line(c,[[x,y-4],[x,y+4]],'#c0e4ff88',.7)}}
}
function asteroid(c,x,y,r,kind,id,time){
 c.save();c.translate(x,y);const col=C[kind]||'#94a9bc';
 c.fillStyle='#0005';c.beginPath();c.ellipse(4,r*.48,r*.96,r*.44,0,0,Math.PI*2);c.fill();
 const pts=Array.from({length:9},(_,i)=>{const a=i/9*Math.PI*2,rr=r*(.83+rnd(id*37+i)*.2);return [Math.cos(a)*rr,Math.sin(a)*rr*.79]});
 const base=c.createLinearGradient(-r,-r,r,r);base.addColorStop(0,'#81939d');base.addColorStop(.32,'#46566a');base.addColorStop(1,'#172436');
 poly(c,pts.map(([a,b])=>[a+3,b+8]),'#142332','#33495c');poly(c,pts,base,'#9aa9b96d',1);
 for(let i=0;i<9;i++){const a=pts[i],b=pts[(i+1)%pts.length];poly(c,[a,b,[Math.sin(i)*r*.25,Math.cos(i)*r*.17]],i%2?'#9ca8c21c':'#07132555');}
 for(let i=0;i<8;i++){const a=(rnd(id*31+i*2)-.5)*r*1.25,b=(rnd(id*51+i*3)-.5)*r*.85;ring(c,a,b,1.2+rnd(i)*3,'#0d1a2f99',1,(1.2+rnd(i)*3)*.5)}
 if(kind){glow(c,0,-4,r*1.35,col+'38');for(let i=0;i<5;i++){const a=(rnd(id*19+i*4)-.5)*r*1.3,b=(rnd(id*27+i*6)-.5)*r*.85,sz=r*(.12+rnd(i+5)*.1);poly(c,[[a-sz,b],[a,b-sz*1.9],[a+sz,b],[a,b+sz*.55]],col,'#e3f7ff80');poly(c,[[a,b-sz*1.9],[a+sz,b],[a,b+sz*.55]],'#09162755');}}
 c.restore()
}
// Hand-built, original layered spacecraft artwork. Cached in local canvases so detail
// does not increase the per-frame geometry cost; the simulation dimensions are unchanged.
const shipSprites=new Map();
function shipSprite(enemy){
 if(shipSprites.has(enemy))return shipSprites.get(enemy);
 const art=document.createElement('canvas');art.width=192;art.height=160;const c=art.getContext('2d');c.translate(96,80);c.scale(2,2);
 const accent=enemy?'#ff855d':'#75f9d8',lit=enemy?'#c9b0a0':'#bac8ca',mid=enemy?'#65514c':'#687c82';
 function armor(points,side=false){
  const g=c.createLinearGradient(-28,-19,24,23);g.addColorStop(0,side?'#434851':'#e5dfc6');g.addColorStop(.3,side?'#262d32':lit);g.addColorStop(.55,side?'#171d25':mid);g.addColorStop(1,'#151b21');poly(c,points,g,'#171b20',.75);
 }
 // Engine nacelles, shadow hull and raised dorsal armor separated by dark seams.
 for(const k of [-1,1]){
  armor([[2,k*7],[-9,k*24],[-27,k*23],[-26,k*12],[-14,k*7]],true);
  armor([[6,k*6],[-8,k*21],[-28,k*21],[-24,k*12],[-13,k*7]]);
  armor([[-12,k*11],[-25,k*11],[-31,k*15],[-30,k*19],[-14,k*19]]);
  poly(c,[[-29,k*14],[-34,k*15],[-34,k*19],[-29,k*20]],'#17272b','#505b5e');
  for(let j=0;j<4;j++)line(c,[[-27+j*3,k*13],[-27+j*3,k*18]],'#171d25',.7);
  line(c,[[-25,k*20],[-9,k*20],[1,k*8]],'#e1bda976',.85);
  glow(c,-31,k*17,6,accent+'77');line(c,[[-33,k*15],[-33,k*19]],accent,1.5);
 }
 armor([[35,0],[18,-8],[6,-14],[-15,-12],[-29,-7],[-33,0],[-29,8],[-15,13],[6,15],[18,9]],true);
 armor([[35,-2],[20,-8],[7,-12],[-16,-9],[-29,-5],[-30,1],[-14,8],[6,10],[22,4]]);
 armor([[32,-2],[20,-6],[8,-6],[-7,-3],[-22,-4],[-26,0],[-6,4],[11,4],[23,1]]);
 poly(c,[[17,-4],[10,-7],[1,-6],[4,-2],[11,0],[20,-1]],'#14252d','#4c696b',.7);
 line(c,[[3,-5],[10,-5],[16,-2]],accent,1.1);
 for(let j=0;j<7;j++){
  const x=-23+j*5;line(c,[[x,-7+Math.abs(j-3)*.6],[x+2,-3]],'#242d34',.7);
  line(c,[[x,5],[x+3,8]],'#3a454a',.7);
  c.fillStyle=j%2===0?accent:'#dcb17f';c.fillRect(x,3.5,.9,.7);
 }
 // Paired gun housings and small hardware details.
 for(const k of [-1,1]){
  armor([[12,k*9],[23,k*7],[22,k*11],[11,k*13]],true);
  line(c,[[20,k*9],[29,k*8]],'#adb8b7',1.3);
  line(c,[[9,k*11],[15,k*10]],accent,.7);
 }
 line(c,[[34,-2],[20,-8],[7,-12],[-14,-9]],'#f8d6b4a8',.85);
 c.fillStyle='#111b20';c.fillRect(-28,-3,5,6);line(c,[[-28,-2],[-28,2]],accent,2);
 shipSprites.set(enemy,art);return art;
}
function ship(c,x,y,a,time,enemy=false,moving=true,drawHull=true,size=1){
 c.save();c.translate(x,y);c.rotate(a);c.scale(size,size);const accent=enemy?'#ff9369':'#70f7dd';
 if(moving){
  const len=25+Math.sin(time*29)*7;
  c.save();c.globalCompositeOperation='screen';
  for(const y of [-17,0,17]){
   const x=y===0?-29:-33;glow(c,x-6,y,26,accent+'52');
   const g=c.createLinearGradient(x-len,y,x,y);g.addColorStop(0,accent+'00');g.addColorStop(.4,accent+'35');g.addColorStop(.85,accent+'c5');g.addColorStop(1,'#fff8de');
   poly(c,[[x,y-3],[x-len,y],[x,y+3]],g);line(c,[[x-7,y],[x,y]],'#fff9e8',1.5);
  }c.restore();
 }
 if(drawHull){const art=shipSprite(enemy);c.drawImage(art,-48,-40,96,80)}c.restore();
}
function cinematicPlanet(c,w,h,scheme){
 const x=w*.79,y=h*.19,r=Math.min(w,h)*.25,accent=['#ffc394','#b5a1ff','#ffb578'][scheme]||'#ffc394';
 glow(c,x-r*.54,y-r*.28,r*2.2,accent+'21');
 c.save();c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
 const surface=c.createRadialGradient(x-r*.65,y-r*.48,r*.02,x+r*.17,y+r*.22,r*1.37);
 surface.addColorStop(0,'#c69c7d');surface.addColorStop(.32,'#67534e');surface.addColorStop(.57,'#29232b');surface.addColorStop(.82,'#090b13');surface.addColorStop(1,'#020408');c.fillStyle=surface;c.fillRect(x-r,y-r,r*2,r*2);
 for(let i=0;i<220;i++){
  const a=rnd(i*11+8)*Math.PI*2,d=Math.sqrt(rnd(i*11+12))*r;
  const u=x+Math.cos(a)*d,v=y+Math.sin(a)*d,sz=r*(.015+rnd(i+10)*.10);
  const shade=(u-x)*.7+(v-y)*.4<r*.1?'#d6a88a12':'#00000038';
  glow(c,u,v,sz,shade);
 }
 c.restore();c.beginPath();c.arc(x,y,r,2.8,4.94);c.strokeStyle=accent+'aa';c.lineWidth=1.5;c.stroke();
 glow(c,x-r*.87,y-r*.48,r*.42,accent+'46');glow(c,x-r*.87,y-r*.48,r*.09,'#fff1c9a0');
}
function drawBattleSky(c,w,h,scheme,art){
 if(art?.complete&&art.naturalWidth){
  const ratio=Math.max(w/art.naturalWidth,h/art.naturalHeight),iw=art.naturalWidth*ratio,ih=art.naturalHeight*ratio;
  c.save();c.drawImage(art,(w-iw)/2,(h-ih)/2,iw,ih);c.fillStyle='#03081438';c.fillRect(0,0,w,h);
  if(scheme){c.fillStyle=scheme===1?'#29208023':'#df6a1820';c.fillRect(0,0,w,h)}
  c.restore();return;
 }
 drawNebula(c,w,h,scheme);
 // Warm, high-contrast nebular dust inspired by cinematic space photography.
 const scale=Math.max(w,h),palette=['#d78a4c','#925dc6','#d37541'],color=palette[scheme]||palette[0];
 for(let i=0;i<140;i++){
  const f=i/140,x=w*(.12+f*.93)+(rnd(i+340)-.5)*w*.32,y=h*(.13+f*.72+Math.sin(f*12)*.10)+(rnd(i+500)-.5)*h*.35;
  const r=scale*(.025+.09*rnd(i*9+2));glow(c,x,y,r,color+['0c','13','1a','25'][i%4]);
 }
 for(let i=0;i<190;i++){const x=rnd(i*5+650)*w,y=rnd(i*5+651)*h,r=rnd(i*5+652);c.fillStyle='rgba(255,214,171,'+(.08+r*.5)+')';c.fillRect(x,y,r> .97?2:1,1)}
 cinematicPlanet(c,w,h,scheme);
 const vignette=c.createRadialGradient(w*.5,h*.47,Math.min(w,h)*.18,w*.5,h*.47,Math.max(w,h)*.68);vignette.addColorStop(0,'#00000000');vignette.addColorStop(1,'#010308d9');c.fillStyle=vignette;c.fillRect(0,0,w,h);
}
export class FlightView{
 constructor(canvas,onEvent=()=>{}){this.onEvent=onEvent;this.canvas=canvas;this.c=canvas.getContext('2d');this.resize();new ResizeObserver(()=>this.resize()).observe(canvas);this.keys=new Set();this.target=null;this.pressed=false;this.trail=[];this.bg=document.createElement('canvas');this.art=new Image();this.art.onload=()=>{this.bgSig=''};this.art.src=new URL('./assets/battle-nebula.webp',import.meta.url).href;
 this.prefer3D=new URLSearchParams(location.search).get('graphics')!=='2d';this.scene3d=null;this.loading3D=false;this.renderQuality=1;this.frameAvg=1/60;this.qualityTime=0;this.focusCamera=false;this.cameraZoom=1;this.guardQueued=false;this.cameraLast=performance.now();
 $('focusCam').addEventListener('click',()=>{this.focusCamera=!this.focusCamera;$('focusCam').setAttribute('aria-pressed',String(this.focusCamera))});
 $('quality3d').addEventListener('click',()=>{this.prefer3D=!(this.prefer3D&&this.scene3d?.available);if(this.prefer3D&&!this.scene3d?.available)this.ensure3D();this.quality()});this.quality();
 $('guard').onclick=()=>{if(this.active){this.guardQueued=true;canvas.focus()}};
 canvas.addEventListener('pointerdown',e=>{if(!this.active)return;const b=canvas.getBoundingClientRect();this.target={x:(e.clientX-b.left-this.ox)/this.scale,y:(e.clientY-b.top-this.oy)/this.scale};canvas.focus()});
 document.addEventListener('keydown',e=>{if(!this.active||document.querySelector('dialog[open]'))return;if(e.key.toLowerCase()==='e'&&!e.repeat){e.preventDefault();this.guardQueued=true;return}if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D',' '].includes(e.key)){e.preventDefault();this.keys.add(e.key.toLowerCase());if(e.key!==' ')this.target=null}});
 document.addEventListener('keyup',e=>this.keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{this.keys.clear();this.pressed=false});
 const fire=$('beam');fire.addEventListener('pointerdown',e=>{e.preventDefault();fire.setPointerCapture(e.pointerId);this.pressed=true});for(const ev of ['pointerup','pointercancel','lostpointercapture'])fire.addEventListener(ev,()=>this.pressed=false);
 }
 resize(){const b=this.canvas.getBoundingClientRect();this.w=b.width;this.h=b.height;const d=Math.min(devicePixelRatio||1,2);this.canvas.width=Math.max(1,Math.round(this.w*d));this.canvas.height=Math.max(1,Math.round(this.h*d));this.c.setTransform(d,0,0,d,0,0);this.baseScale=this.scale=Math.max(.01,Math.min(this.w/FIELD.w,this.h/FIELD.h));this.ox=(this.w-FIELD.w*this.scale)/2;this.oy=(this.h-FIELD.h*this.scale)/2;this.bgSig=''}
 async ensure3D(){
  if(this.loading3D||this.scene3d?.available||!this.prefer3D)return;this.loading3D=true;this.quality();
  try{const {Flight3D}=await import('./flight3d.js');if(this.prefer3D){this.scene3d=new Flight3D();if(this.active)this.scene3d.begin(this.f)}}catch(e){this.scene3d={available:false,reason:'3D assets unavailable'};console.warn('3D assets unavailable; using Canvas fallback.',e)}finally{this.loading3D=false;this.quality()}
 }
 quality(){const b=$('quality3d'),ok=this.prefer3D&&this.scene3d?.available;b.textContent=ok?'3D':this.loading3D?'3D…':'2D';b.setAttribute('aria-pressed',String(Boolean(ok)));b.title=ok?'Switch to lightweight Canvas graphics':this.scene3d?.reason||'Enable 3D graphics (if supported)';this.canvas.dataset.renderer=ok?'webgl':'canvas'}
 begin(f){this.f=f;this.focusCamera=false;this.cameraZoom=1;this.guardQueued=false;this.cameraLast=performance.now();$('focusCam').setAttribute('aria-pressed','false');if(this.prefer3D&&!this.scene3d?.available)this.ensure3D();this.scene3d?.begin?.(f);this.quality();this.active=true;this.target=null;this.keys.clear();this.trail=[];this.pressed=false;this.resize();this.lastEvent='';this.lastUI=f.elapsed;this.ui()}
 end(){this.active=false;this.keys.clear();this.target=null;this.pressed=false;this.guardQueued=false}
 step(dt){if(!this.active)return;this.frameAvg=this.frameAvg*.96+dt*.04;this.qualityTime+=dt;if(this.qualityTime>3){if(this.frameAvg>1/28)this.renderQuality=Math.max(.65,this.renderQuality-.15);else if(this.frameAvg<1/55)this.renderQuality=Math.min(1,this.renderQuality+.15);this.qualityTime=0}const f=this.f,dx=(this.keys.has('d')||this.keys.has('arrowright')?1:0)-(this.keys.has('a')||this.keys.has('arrowleft')?1:0),dy=(this.keys.has('s')||this.keys.has('arrowdown')?1:0)-(this.keys.has('w')||this.keys.has('arrowup')?1:0);const input={dx,dy,target:dx||dy?null:this.target,fire:this.keys.has(' ')||this.pressed,guard:this.guardQueued};this.guardQueued=false;for(let left=dt;left>0;left-=.05)flightStep(f,Math.min(.05,left),input);if(Math.hypot(f.ship.vx,f.ship.vy)>10){this.trail.push({x:f.ship.x,y:f.ship.y,a:1});if(this.trail.length>25)this.trail.shift()}for(const x of this.trail)x.a-=dt*1.7;this.trail=this.trail.filter(x=>x.a>0);const event=f.events.at(-1);if(event&&event!==this.lastEvent){this.onEvent(event);this.lastEvent=event}if(f.elapsed-this.lastUI>.10||f.ended){this.ui();this.lastUI=f.elapsed}}
 ui(){const f=this.f;if(!f)return;$('flightTitle').textContent=f.mission.name;$('flightObjective').textContent=f.mission.description;$('flightProgress').textContent=Math.min(progress(f),f.mission.goal)+' / '+f.mission.goal;$('flightHull').textContent=Math.ceil(f.ship.hull)+' / '+f.cfg.hull;$('flightHullBar').style.width=(f.ship.hull/f.cfg.hull*100)+'%';$('flightCargo').textContent=cargoCount(f)+' / '+f.cfg.capacity;$('flightCargoBar').style.width=(cargoCount(f)/f.cfg.capacity*100)+'%';$('flightStatus').textContent=f.events.at(-1)||f.mission.description;$('flightReady').textContent=f.ended?'SHIP DISABLED':ready(f)?'OBJECTIVE COMPLETE — DOCK':f.mission.type==='fleet'?'WAVE '+(f.wave+1)+' / 3'+(f.waveDelay>0?' · REINFORCEMENTS':''):f.dailyKey?'DAILY CONTRACT':'EXPEDITION ACTIVE';$('flightShield').textContent=f.guard>0?'ACTIVE':f.guardCooldown>0?f.guardCooldown.toFixed(1)+'s':'Ready';$('flightShieldBar').style.width=(f.guard>0?100:Math.max(0,1-f.guardCooldown/7)*100)+'%';$('guard').disabled=f.guardCooldown>0||f.ended;$('guard').textContent=f.guard>0?'Shield active':f.guardCooldown>0?'Shield '+Math.ceil(f.guardCooldown)+'s':'◇ Shield (E)';$('dock').disabled=!canDock(f);$('dock').textContent=f.ended?'Ship disabled':'Dock & bank cargo';$('flightOre').textContent=f.cargo.ore;$('flightCrystal').textContent=f.cargo.crystal;$('flightRare').textContent=f.rare}
 render(){if(!this.active||!this.w||!this.h)return;const c=this.c,f=this.f,t=f.elapsed,w=this.w,h=this.h;
 // Focus mode eases the camera towards the ship; screen-to-world input uses the same transform.
 const now=performance.now(),delta=Math.min(.35,Math.max(0,(now-this.cameraLast)/1000));this.cameraLast=now;const desired=this.focusCamera?1.55:1;this.cameraZoom+=(desired-this.cameraZoom)*(1-Math.exp(-delta*9));if(Math.abs(desired-this.cameraZoom)<.001)this.cameraZoom=desired;
 const sc=this.scale=this.baseScale*this.cameraZoom,worldW=FIELD.w*sc,worldH=FIELD.h*sc;
 const axis=(size,world,point)=>world<=size?(size-world)/2:Math.min(0,Math.max(size-world,size/2-point*sc));
 this.ox=axis(w,worldW,f.ship.x);this.oy=axis(h,worldH,f.ship.y);
 const three=Boolean(this.prefer3D&&this.scene3d?.render?.(f,this.baseScale*this.renderQuality));if(this.canvas.dataset.renderer!==(three?'webgl':'canvas'))this.quality();
 if(this.bgSig!==w+':'+h+':'+f.sector){this.bg.width=Math.max(1,Math.round(w));this.bg.height=Math.max(1,Math.round(h));drawBattleSky(this.bg.getContext('2d'),w,h,f.sector,this.art);this.bgSig=w+':'+h+':'+f.sector}
 c.clearRect(0,0,w,h);c.drawImage(this.bg,0,0,w,h);c.save();c.translate(this.ox,this.oy);c.scale(sc,sc);
 c.strokeStyle='#6da1c629';c.strokeRect(10,10,FIELD.w-20,FIELD.h-20);
 for(let i=0;i<10;i++){line(c,[[i*100,10],[i*100,640]],'#77aed20b');line(c,[[10,i*70],[990,i*70]],'#77aed20b')}
 const dock=FIELD.dock;glow(c,dock.x,dock.y,95,'#35daca44');ring(c,dock.x,dock.y,66,'#44d8d56b',1.5);ring(c,dock.x,dock.y,46,'#84fff0',2,25);
 if(!three)poly(c,[[dock.x-32,dock.y],[dock.x,dock.y-18],[dock.x+32,dock.y],[dock.x,dock.y+18]],'#294e68','#9bdeda',2);
 for(const a of f.rocks){if(a.hp<=0)continue;if(three){glow(c,a.x,a.y,a.r*1.45,(C[a.kind]||'#aabbcc')+'20')}else asteroid(c,a.x,a.y,a.r,a.kind,a.id,t)}
 for(const m of f.meteors){
  const x=m.x,y=m.y,tailX=x-m.dx*.95,tailY=y-m.dy*.95,g=c.createLinearGradient(tailX,tailY,x,y);g.addColorStop(0,'#ff8b3600');g.addColorStop(.72,'#ed723957');g.addColorStop(1,'#ffd297ce');
  line(c,[[tailX,tailY],[x,y]],g,Math.max(2,m.r*.65));glow(c,x,y,m.r*2.3,'#ff954b55');if(!three)asteroid(c,x,y,m.r,null,50+m.id,t)
 }
 if(!f.probe.found){const p=f.probe;glow(c,p.x,p.y,44,'#5be8f077');ring(c,p.x,p.y,23+(Math.sin(t*3)+1)*6,'#6eeff788',1.5);if(!three)poly(c,[[p.x,p.y-11],[p.x+10,p.y],[p.x,p.y+11],[p.x-10,p.y]],'#7cd8e8','#e7fcff')}
 for(const d of f.drone){if(d.hp<=0)continue;const size=d.role==='boss'?2.05:d.role==='gunship'?1.35:d.role==='fighter'?.82:1;ship(c,d.x,d.y,Math.atan2(f.ship.y-d.y,f.ship.x-d.x),t,true,true,!three,size)}
 for(const a of f.allies)ship(c,a.x,a.y,f.ship.angle,t,false,true,!three,.53);
 for(const a of this.trail){glow(c,a.x,a.y,13,'rgba(40,194,255,'+(a.a*.13)+')')}
 const p=f.ship;ring(c,p.x,p.y,25,'#9feef255',1.3);ship(c,p.x,p.y,p.angle,t,false,Math.hypot(p.vx,p.vy)>5,!three,f.shipClass==='bulwark'?1.15:f.shipClass==='interceptor'?.9:1);
 if(three)c.drawImage(this.scene3d.canvas,0,0,FIELD.w,FIELD.h);
 label(c,'HOME DOCK',dock.x,dock.y+50,'#85fff0',12);
 for(const a of f.rocks){if(a.hp<=0)continue;if(a.kind==='rare')label(c,'PRISM',a.x,a.y+a.r+15,C.rare,11);if(a.hp<a.max){line(c,[[a.x-20,a.y-a.r-7],[a.x+20,a.y-a.r-7]],'#1d3045',5);line(c,[[a.x-20,a.y-a.r-7],[a.x-20+40*a.hp/a.max,a.y-a.r-7]],C[a.kind],4)}}
 if(!f.probe.found)label(c,'DISTRESS PROBE',f.probe.x,f.probe.y+37,'#7ee7ff',11);
 for(const d of f.drone){if(d.hp<=0)continue;const boss=d.role==='boss',width=boss?104:38,y=d.y-(boss?60:d.role==='gunship'?37:29);line(c,[[d.x-width/2,y],[d.x+width/2,y]],'#221620',5);line(c,[[d.x-width/2,y],[d.x-width/2+width*d.hp/d.max,y]],boss?'#ffb779':'#ff7e80',4);if(boss)label(c,'MERIDIAN DREADNOUGHT',d.x,y-8,'#ffd7b1',11);if(d.telegraph>0){ring(c,d.x,d.y,boss?65:34,'#ff9a5cb0',2);line(c,[[d.x,d.y],[p.x,p.y]],'#ff9a5c44',1.2);glow(c,d.x,d.y,36,'#ffa76555')}}
 for(const b of f.bolts){const len=Math.hypot(b.vx,b.vy)||1,dx=b.vx/len*17,dy=b.vy/len*17;c.save();c.globalCompositeOperation='screen';line(c,[[b.x-dx,b.y-dy],[b.x,b.y]],'#ff8d4278',7);line(c,[[b.x-dx,b.y-dy],[b.x,b.y]],'#fff2c4',2);glow(c,b.x,b.y,13,'#ff632d88');c.restore()}
 for(const b of f.wingBeams){line(c,[[b.x,b.y],[b.tx,b.ty]],'#5ac8ff60',5);line(c,[[b.x,b.y],[b.tx,b.ty]],'#a4e9ff',1.4)}
 if(f.guard>0){glow(c,p.x,p.y,51,'#6acbff42');ring(c,p.x,p.y,43,'#94e3ff',2.4);ring(c,p.x,p.y,48,'#77b9ff66',1)}
 if(f.waveDelay>0){label(c,'WAVE CLEARED · NEXT WAVE IN '+Math.ceil(f.waveDelay),FIELD.w*.5,58,'#ffdcad',17)}
 if(f.hit>0){ring(c,p.x,p.y,36,'#ff8276aa',3);for(const d of f.drone){if(d.hp<=0||Math.hypot(d.x-p.x,d.y-p.y)>66)continue;c.save();c.globalCompositeOperation='screen';line(c,[[d.x,d.y],[p.x,p.y]],'#ff71355a',10);line(c,[[d.x,d.y],[p.x,p.y]],'#ff9a60',2.7);line(c,[[d.x,d.y],[p.x,p.y]],'#fff2ca',.9);glow(c,p.x,p.y,25,'#ff985c66');c.restore()}}
 if(f.beam){const b=f.beam,col=b.kind==='combat'?'#ffbc8a':'#70fbe3';c.save();c.globalCompositeOperation='screen';line(c,[[p.x,p.y],[b.x,b.y]],col+'20',23);line(c,[[p.x,p.y],[b.x,b.y]],col+'70',10);line(c,[[p.x,p.y],[b.x,b.y]],col,3.8);line(c,[[p.x,p.y],[b.x,b.y]],'#fffbe9',1.4);glow(c,p.x,p.y,22,col+'66');glow(c,b.x,b.y,41,col+'99');glow(c,b.x,b.y,12,'#fff1c9d9');c.restore();for(let i=0;i<7;i++){const a=t*5+i*2.4;line(c,[[b.x,b.y],[b.x+Math.cos(a)*(9+rnd(i)*20),b.y+Math.sin(a)*(9+rnd(i)*20)]],col,1.3)}}
 for(const effect of f.effects){const k=1-effect.life/.8,color=effect.kind==='combat'?'#ffa86b':C[effect.kind]||'#d5f3ff';c.save();c.globalCompositeOperation='screen';glow(c,effect.x,effect.y,18+k*48,color+'60');glow(c,effect.x,effect.y,Math.max(1,18*(1-k)),'#fff5c6bd');ring(c,effect.x,effect.y,8+k*48,color+'58',1.3);c.restore();for(let i=0;i<24;i++){const a=i*2.399,rad=6+k*(40+rnd(i*33)*52),x=effect.x+Math.cos(a)*rad,y=effect.y+Math.sin(a)*rad;c.globalAlpha=effect.life/.8;line(c,[[x,y],[x+Math.cos(a)*(5+8*(1-k)),y+Math.sin(a)*(5+8*(1-k))]],i%3?'#ffc393':color,1.1+rnd(i)*2);if(i%4===0)glow(c,x,y,6,color+'70');c.globalAlpha=1}}
 if(this.target){ring(c,this.target.x,this.target.y,13,'#9aeaf270',1);line(c,[[this.target.x-17,this.target.y],[this.target.x+17,this.target.y]],'#88c4dc55')}
 label(c,'PILOT',p.x,p.y+35,'#c6fff8',12);c.restore()
 }
}
