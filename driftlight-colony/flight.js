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
function ship(c,x,y,a,time,enemy=false,moving=true){
 c.save();c.translate(x,y);c.rotate(a);const accent=enemy?'#ff796a':'#76f7e8';
 if(moving){const len=19+Math.sin(time*28)*5;glow(c,-24,0,35,accent+'65');poly(c,[[-18,-5],[-len-20,0],[-18,5]],accent+'96');poly(c,[[-17,-2],[-len-10,0],[-17,2]],'#effaff')}
 const g=c.createLinearGradient(-10,-20,10,20);g.addColorStop(0,'#e3f4ff');g.addColorStop(.43,enemy?'#b66568':'#668bba');g.addColorStop(1,'#23384c');poly(c,[[24,0],[4,-8],[-9,-22],[-18,-16],[-10,-4],[-20,0],[-10,4],[-18,16],[-9,22],[4,8]],g,'#9cbfda',1.4);
 poly(c,[[14,0],[1,-5],[-5,0],[1,5]],'#193e62',accent);poly(c,[[-2,-7],[-13,-14],[-10,-6]],'#273f5a');poly(c,[[-2,7],[-13,14],[-10,6]],'#273f5a');line(c,[[-8,-17],[-15,-12]],accent,2);line(c,[[-8,17],[-15,12]],accent,2);c.restore()
}
export class FlightView{
 constructor(canvas,onEvent=()=>{}){this.onEvent=onEvent;this.canvas=canvas;this.c=canvas.getContext('2d');this.resize();new ResizeObserver(()=>this.resize()).observe(canvas);this.keys=new Set();this.target=null;this.pressed=false;this.trail=[];this.bg=document.createElement('canvas');
 canvas.addEventListener('pointerdown',e=>{if(!this.active)return;const b=canvas.getBoundingClientRect();this.target={x:(e.clientX-b.left-this.ox)/this.scale,y:(e.clientY-b.top-this.oy)/this.scale};canvas.focus()});
 document.addEventListener('keydown',e=>{if(!this.active)return;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D',' '].includes(e.key)){e.preventDefault();this.keys.add(e.key.toLowerCase());if(e.key!==' ')this.target=null}});
 document.addEventListener('keyup',e=>this.keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{this.keys.clear();this.pressed=false});
 const fire=$('beam');fire.addEventListener('pointerdown',e=>{e.preventDefault();fire.setPointerCapture(e.pointerId);this.pressed=true});for(const ev of ['pointerup','pointercancel','lostpointercapture'])fire.addEventListener(ev,()=>this.pressed=false);
 }
 resize(){const b=this.canvas.getBoundingClientRect();this.w=b.width;this.h=b.height;const d=Math.min(devicePixelRatio||1,2);this.canvas.width=Math.max(1,Math.round(this.w*d));this.canvas.height=Math.max(1,Math.round(this.h*d));this.c.setTransform(d,0,0,d,0,0);this.scale=Math.max(.01,Math.min(this.w/FIELD.w,this.h/FIELD.h));this.ox=(this.w-FIELD.w*this.scale)/2;this.oy=(this.h-FIELD.h*this.scale)/2;this.bgSig=''}
 begin(f){this.f=f;this.active=true;this.target=null;this.keys.clear();this.trail=[];this.pressed=false;this.resize();this.lastEvent='';this.lastUI=0;this.ui()}
 end(){this.active=false;this.keys.clear();this.target=null;this.pressed=false}
 step(dt){if(!this.active)return;const f=this.f,dx=(this.keys.has('d')||this.keys.has('arrowright')?1:0)-(this.keys.has('a')||this.keys.has('arrowleft')?1:0),dy=(this.keys.has('s')||this.keys.has('arrowdown')?1:0)-(this.keys.has('w')||this.keys.has('arrowup')?1:0);const input={dx,dy,target:dx||dy?null:this.target,fire:this.keys.has(' ')||this.pressed};for(let left=dt;left>0;left-=.05)flightStep(f,Math.min(.05,left),input);if(Math.hypot(f.ship.vx,f.ship.vy)>10){this.trail.push({x:f.ship.x,y:f.ship.y,a:1});if(this.trail.length>25)this.trail.shift()}for(const x of this.trail)x.a-=dt*1.7;this.trail=this.trail.filter(x=>x.a>0);const event=f.events.at(-1);if(event&&event!==this.lastEvent){this.onEvent(event);this.lastEvent=event}if(f.elapsed-this.lastUI>.10||f.ended){this.ui();this.lastUI=f.elapsed}}
 ui(){const f=this.f;if(!f)return;$('flightTitle').textContent=f.mission.name;$('flightObjective').textContent=f.mission.description;$('flightProgress').textContent=Math.min(progress(f),f.mission.goal)+' / '+f.mission.goal;$('flightHull').textContent=Math.ceil(f.ship.hull)+' / '+f.cfg.hull;$('flightHullBar').style.width=(f.ship.hull/f.cfg.hull*100)+'%';$('flightCargo').textContent=cargoCount(f)+' / '+f.cfg.capacity;$('flightCargoBar').style.width=(cargoCount(f)/f.cfg.capacity*100)+'%';$('flightStatus').textContent=f.events.at(-1)||f.mission.description;$('flightReady').textContent=ready(f)?'OBJECTIVE COMPLETE — DOCK':'EXPEDITION ACTIVE';$('dock').disabled=!canDock(f);$('dock').textContent=f.ended?'Ship disabled':'Dock & bank cargo';$('flightOre').textContent=f.cargo.ore;$('flightCrystal').textContent=f.cargo.crystal;$('flightRare').textContent=f.rare}
 render(){if(!this.active||!this.w||!this.h)return;const c=this.c,f=this.f,t=f.elapsed,sc=this.scale,w=this.w,h=this.h;
 if(this.bgSig!==w+':'+h+':'+f.sector){this.bg.width=Math.max(1,Math.round(w));this.bg.height=Math.max(1,Math.round(h));drawNebula(this.bg.getContext('2d'),w,h,f.sector);this.bgSig=w+':'+h+':'+f.sector}
 c.clearRect(0,0,w,h);c.drawImage(this.bg,0,0,w,h);c.save();c.translate(this.ox,this.oy);c.scale(sc,sc);
 c.strokeStyle='#6da1c629';c.strokeRect(10,10,FIELD.w-20,FIELD.h-20);
 for(let i=0;i<10;i++){line(c,[[i*100,10],[i*100,640]],'#77aed20b');line(c,[[10,i*70],[990,i*70]],'#77aed20b')}
 const dock=FIELD.dock;glow(c,dock.x,dock.y,95,'#35daca44');ring(c,dock.x,dock.y,66,'#44d8d56b',1.5);ring(c,dock.x,dock.y,46,'#84fff0',2,25);poly(c,[[dock.x-32,dock.y],[dock.x,dock.y-18],[dock.x+32,dock.y],[dock.x,dock.y+18]],'#294e68','#9bdeda',2);label(c,'HOME DOCK',dock.x,dock.y+50,'#85fff0',12);
 for(const a of f.rocks){if(a.hp<=0)continue;asteroid(c,a.x,a.y,a.r,a.kind,a.id,t);if(a.kind==='rare')label(c,'PRISM',a.x,a.y+a.r+15,C.rare,11);if(a.hp<a.max){line(c,[[a.x-20,a.y-a.r-7],[a.x+20,a.y-a.r-7]],'#1d3045',5);line(c,[[a.x-20,a.y-a.r-7],[a.x-20+40*a.hp/a.max,a.y-a.r-7]],C[a.kind],4)}}
 for(const m of f.meteors){const fl=35;line(c,[[m.x-m.dx*.74,m.y-m.dy*.74],[m.x,m.y]],'#f4a16a77',8);glow(c,m.x,m.y,m.r*2,'#ff954b55');asteroid(c,m.x,m.y,m.r,null,50+m.id,t)}
 if(!f.probe.found){const p=f.probe;glow(c,p.x,p.y,44,'#5be8f077');ring(c,p.x,p.y,23+(Math.sin(t*3)+1)*6,'#6eeff788',1.5);poly(c,[[p.x,p.y-11],[p.x+10,p.y],[p.x,p.y+11],[p.x-10,p.y]],'#7cd8e8','#e7fcff');label(c,'DISTRESS PROBE',p.x,p.y+37,'#7ee7ff',11)}
 for(const d of f.drone){if(d.hp<=0){if(f.flash>0)glow(c,d.x,d.y,45*f.flash,'#ffb77a55');continue}ship(c,d.x,d.y,Math.atan2(f.ship.y-d.y,f.ship.x-d.x),t,true);line(c,[[d.x-19,d.y-29],[d.x-19+38*d.hp/d.max,d.y-29]],'#ff7e80',3)}
 for(const a of this.trail){glow(c,a.x,a.y,13,'rgba(40,194,255,'+(a.a*.13)+')')}
 const p=f.ship;ring(c,p.x,p.y,25,'#9feef255',1.3);ship(c,p.x,p.y,p.angle,t,false,Math.hypot(p.vx,p.vy)>5);
 if(f.hit>0)ring(c,p.x,p.y,36,'#ff8276aa',3);
 if(f.beam){const b=f.beam,col=b.kind==='combat'?'#ffbc8a':'#70fbe3';line(c,[[p.x,p.y],[b.x,b.y]],col+'44',13);line(c,[[p.x,p.y],[b.x,b.y]],col,3);glow(c,b.x,b.y,29,col+'99');for(let i=0;i<7;i++){const a=t*5+i*2.4;line(c,[[b.x,b.y],[b.x+Math.cos(a)*(9+rnd(i)*20),b.y+Math.sin(a)*(9+rnd(i)*20)]],col,1.3)}}
 for(const effect of f.effects){const k=1-effect.life/.8,color=effect.kind==='combat'?'#ffa86b':C[effect.kind]||'#d5f3ff';glow(c,effect.x,effect.y,15+k*39,color+'50');for(let i=0;i<15;i++){const a=i*2.399,rad=6+k*(40+rnd(i*33)*30),x=effect.x+Math.cos(a)*rad,y=effect.y+Math.sin(a)*rad;c.globalAlpha=effect.life/.8;line(c,[[x,y],[x+Math.cos(a)*8,y+Math.sin(a)*8]],color,2);c.globalAlpha=1}}
 if(this.target){ring(c,this.target.x,this.target.y,13,'#9aeaf270',1);line(c,[[this.target.x-17,this.target.y],[this.target.x+17,this.target.y]],'#88c4dc55')}
 label(c,'PILOT',p.x,p.y+35,'#c6fff8',12);c.restore()
 }
}
