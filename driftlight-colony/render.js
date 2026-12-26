import {drawNebula} from './flight.js';
import {SECTORS,grid} from './engine.js';
const poly=(ctx,pts,fill,stroke,width=1)=>{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}};
const line=(c,p,color,w=1)=>{c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=color;c.lineWidth=w;c.stroke()};
function prism(c,x,y,w,h,depth,colors){const sheen=c.createLinearGradient(x-w,y-h,x+w,y+h);sheen.addColorStop(0,'#cfe8ef');sheen.addColorStop(.12,colors[0]);sheen.addColorStop(.8,colors[0]);sheen.addColorStop(1,'#263d55');const l=[x-w,y],t=[x,y-h],r=[x+w,y],b=[x,y+h];poly(c,[l,b,[b[0],b[1]+depth],[l[0],l[1]+depth]],colors[1],'#10232c');poly(c,[b,r,[r[0],r[1]+depth],[b[0],b[1]+depth]],colors[2],'#10232c');poly(c,[l,t,r,b],sheen,'#7193a36f');line(c,[[l[0]+2,l[1]],[t[0],t[1]+2],[r[0]-2,r[1]]],'#c9eff650',.8)}
function box(c,x,y,w,h,depth,colors){prism(c,x,y-depth,w,h,depth,colors)}
function ellipse(c,x,y,rx,ry,color){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill()}
function glow(c,x,y,r,color){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)}
function crystal(c,x,y,col='#b58df7',dark='#7554af',sz=1){c.save();c.translate(x,y);c.scale(sz,sz);poly(c,[[-6,1],[-4,-15],[1,-22],[7,-10],[7,3],[0,7]],col,'#a7b5e5');poly(c,[[1,-22],[1,4],[7,3],[7,-10]],dark);poly(c,[[-4,-15],[1,-22],[1,4],[-6,1]],'#d8c5f4');c.restore()}
export function drawStructure(c,type,x,y,scale=1,time=0,level=1,powered=true){
 c.save();c.translate(x,y);c.scale(scale,scale);
 ellipse(c,1,7,25,13,'#030a13ce');glow(c,0,1,32,powered?'#60dbd226':'#f8a56e1b');
 prism(c,0,0,23,12,5,['#506878','#2a3e50','#1d3040']);
 const metal=['#87b2bc','#46687a','#36566a'],light=['#9bd9d2','#477d85','#32616b'],gold=['#d2a173','#94684a','#6d4e3f'];
 if(type==='core'){
 box(c,0,-3,17,10,22,metal);box(c,0,-22,13,7,5,light);
 poly(c,[[-12,-18],[0,-11],[12,-18],[12,-10],[0,-3],[-12,-10]],'#26384a');
 for(let i=-1;i<=1;i++)line(c,[[i*5-1,-15+Math.abs(i)*2],[i*5+2,-13+Math.abs(i)*2]],'#85ffe1',2);
 box(c,-14,6,6,3,9,metal);box(c,14,6,6,3,9,metal);
 line(c,[[0,-26],[0,-39]],'#a2d8dd',2);glow(c,0,-39,14,'#4defd49a');ellipse(c,0,-39,3,3,'#bafff0');
 }else if(type==='drill'){
 box(c,-5,0,12,7,13,gold);box(c,7,-3,10,6,8,metal);
 line(c,[[-3,-13],[-3,-32],[14,-34],[14,-16]],'#e6b17e',4);
 line(c,[[14,-16],[14,-5]],'#c5dae3',3);poly(c,[[10,-4],[18,-4],[14,5]],'#e8bd8c');
 if(powered){glow(c,14,-5,16,'#ffb96369');ellipse(c,14+(Math.sin(time*4)*5),4,2,1,'#ffce87')}
 }else if(type==='solar'){
 box(c,0,0,5,4,15,metal);
 for(const side of [-1,1]){const x=side*11;poly(c,[[x-12,-18],[x,-25],[x+13,-17],[x+1,-9]],'#254d79','#699dc8',1.4);for(let i=1;i<4;i++)line(c,[[x-12+i*6,-18-i*3.5],[x+1+i*6,-9-i*4]],'#4b9abe',.7);line(c,[[x-5,-22],[x+7,-13]],'#69b6dd',.8)}
 }else if(type==='refinery'){
 box(c,-5,0,16,9,18,metal);box(c,11,4,7,4,13,gold);
 box(c,-9,-19,5,3,11,gold);box(c,6,-13,5,3,14,metal);
 ellipse(c,-9,-29,4,2,'#f2a671');if(powered){for(let i=0;i<3;i++){const f=(time*.65+i/3)%1;ellipse(c,-9+f*11,-29-f*21,2+f*3,2+f*3,'rgba(155,179,185,'+(.34*(1-f))+')')}}
 line(c,[[-13,-8],[-2,-2],[8,-7]],'#ffc18b',2)
 }else if(type==='relay'){
 box(c,0,1,13,7,10,metal);line(c,[[0,-11],[0,-30]],'#a1bfc3',3);
 c.save();c.translate(0,-30);c.rotate(-.5);ellipse(c,0,0,16,7,'#c2b1dc');ellipse(c,0,-2,12,4,'#6a6d9b');line(c,[[0,0],[2,-12]],'#c4f1ec',2);c.restore();
 if(powered){const rr=11+((time*12)%15);c.strokeStyle='#a8a2fa70';c.lineWidth=1;c.beginPath();c.arc(1,-38,rr,-2.9,-.2);c.stroke()}
 }else if(type==='habitat'){
 box(c,0,1,16,10,11,light);ellipse(c,0,-10,13,9,'#5b969c');ellipse(c,0,-12,10,7,'#a3dad3');ellipse(c,2,-14,6,3,'#d6f2e2');
 for(const d of [-1,1]){box(c,d*17,4,5,3,8,metal);ellipse(c,d*17,-5,2,2,'#7ef6d1')}
 }
 for(let j=-1;j<=1;j++){line(c,[[j*6-2,8+Math.abs(j)*2],[j*6+2,9+Math.abs(j)*2]],powered?'#82fff0':'#d6a082',1.2)}
 if(level>1){for(let i=1;i<level;i++)ellipse(c,-19+i*6,12,2.5,1.8,'#c7ebde')}
 c.restore();
}
export function icon(type){const c=document.createElement('canvas');c.width=100;c.height=100;drawStructure(c.getContext('2d'),type,50,62,1.55,0,1,true);return c.toDataURL()}
function rng(seed){return ((Math.sin(seed*12.9898+78.233)*43758.5453)%1+1)%1}
const palettes=[['#354a50','#3c5357','#435b60','#30464e','#40545a'],['#48415d','#4d4868','#56516e','#3e405d','#504664'],['#58483d','#605347','#6c5444','#504439','#655748']];
export class Renderer{
 constructor(canvas){this.canvas=canvas;this.c=canvas.getContext('2d');this.zoom=1;this.bg=document.createElement('canvas');this.bgSig='';this.resize();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas)}
 resize(){const b=this.canvas.getBoundingClientRect();this.w=b.width;this.h=b.height;const dpr=Math.min(devicePixelRatio||1,2);this.canvas.width=Math.max(1,Math.round(this.w*dpr));this.canvas.height=Math.max(1,Math.round(this.h*dpr));this.c.setTransform(dpr,0,0,dpr,0,0)}
 metrics(){let k=Math.max(14,Math.min(this.w/10.9,(this.h-72)/5.75))*this.zoom;return {k,ox:this.w/2,oy:this.h*.51-4}}
 point(x,y){const{k,ox,oy}=this.metrics();return [ox+(x-y)*k/2,oy+(x+y-9)*k/4]}
 hit(s,x,y){const{k}=this.metrics();return [...s.tiles].reverse().find(t=>{const [a,b]=this.point(t.x,t.y);return Math.abs(x-a)/(k/2)+Math.abs(y-b)/(k/4)<=1})||null}
 render(s,time,selected,hover,type){
 const c=this.c,w=this.w,h=this.h;if(!w||!h)return;c.clearRect(0,0,w,h);
 if(this.bgSig!==w+':'+h+':'+s.index){this.bg.width=Math.round(w);this.bg.height=Math.round(h);const b=this.bg.getContext('2d');drawNebula(b,w,h,s.index);
 const px=w*.84,py=h*.22,pr=Math.min(w,h)*.185;glow(b,px,py,pr*1.55,SECTORS[s.index].color+'3b');const g=b.createRadialGradient(px-pr*.45,py-pr*.45,pr*.04,px,py,pr);g.addColorStop(0,'#d5e4f4');g.addColorStop(.17,SECTORS[s.index].color);g.addColorStop(.64,'#25354c');g.addColorStop(1,'#080c17');b.fillStyle=g;b.beginPath();b.arc(px,py,pr,0,Math.PI*2);b.fill();b.save();b.beginPath();b.arc(px,py,pr,0,Math.PI*2);b.clip();for(let i=0;i<14;i++){b.strokeStyle='#c4e3fc13';b.lineWidth=pr*.07;b.beginPath();b.ellipse(px,py+(i-7)*pr*.13,pr,pr*.19,-.4,0,Math.PI*2);b.stroke()}b.restore();b.strokeStyle='#a0d8ff59';b.lineWidth=1;b.beginPath();b.ellipse(px,py,pr*1.52,pr*.35,-.34,0,Math.PI*2);b.stroke();this.bgSig=w+':'+h+':'+s.index}
 c.drawImage(this.bg,0,0,w,h);
 const{k,ox,oy}=this.metrics(), scale=k/60;ellipse(c,ox,oy+k*1.8,k*4.25,k*1.9,'#05081245');
 const tiles=[...s.tiles].sort((a,b)=>(a.x+a.y)-(b.x+b.y)||a.x-b.x);
 const power=grid(s).factor>.5;
 for(const t of tiles){
 const[x,y]=this.point(t.x,t.y),hw=k/2,hh=k/4;const pts=[[x-hw,y],[x,y-hh],[x+hw,y],[x,y+hh]];
 const height=k*.24+(t.variant%3)*k*.075;
 poly(c,[pts[0],pts[3],[x,y+hh+height],[x-hw,y+height]],'#283740','#19282f',.6);
 poly(c,[pts[3],pts[2],[x+hw,y+height],[x,y+hh+height]],'#1d2a34','#17242e',.6);
 const surface=c.createLinearGradient(x-hw,y-hh,x+hw,y+hh);surface.addColorStop(0,palettes[s.index][t.variant]);surface.addColorStop(.52,palettes[s.index][(t.variant+1)%5]);surface.addColorStop(1,'#172737');poly(c,pts,surface,'#657e9059',.8);
 // Fractured rock strata, beveled surface facets and highlights.
 for(let j=0;j<5;j++){const frac=(j+1)/6;const a=x-hw+hw*frac,b=y+hh*frac;line(c,[[a,b],[a+rng(t.x*23+t.y*17+j)*hw*.1,b+height*.39],[a-hw*.035,b+height*.73]],j%2?'#89a4b329':'#0a132db2',.8)}
 const facetX=x+(rng(t.x*30+t.y*90)-.5)*hw*.58,facetY=y+(rng(t.y*11+t.x*19)-.5)*hh*.58;poly(c,[[x-hw,y],[x,y-hh],[facetX,facetY]],'#a4c0ce15');poly(c,[[x+hw,y],[x,y+hh],[facetX,facetY]],'#020b1833');
 for(let j=0;j<4;j++){const xx=x+(rng(j+t.x*22+t.y*43)-.5)*hw,yy=y+(rng(j*2+t.x*41+t.y*15)-.5)*hh;ellipse(c,xx,yy,2.2*scale,1.1*scale,'#121d2a85');ellipse(c,xx-.6*scale,yy-.7*scale,1.1*scale,.5*scale,'#95acb342')}

 // surface chips for basalt texture
 for(let j=0;j<3;j++){const xx=x+(rng(t.x*97+t.y*31+j)*2-1)*hw*.45,yy=y+(rng(t.y*71+t.x*23+j)*2-1)*hh*.45;ellipse(c,xx,yy,1.1*scale,.6*scale,'#82979b44')}
 if(t.terrain==='ore'){glow(c,x,y,k*.43,'#ffb26025');for(let i=0;i<5;i++){let xx=x+(-14+i*7)*scale,yy=y+Math.sin(i*3)*5*scale;poly(c,[[xx-4*scale,yy],[xx,yy-5*scale],[xx+6*scale,yy-1*scale],[xx+2*scale,yy+4*scale]],'#d59465','#f3bc8b',.6)}}
 if(t.terrain==='crystal'){glow(c,x,y,k*.52,'#ad80ff40');crystal(c,x-6*scale,y+2*scale,'#c3a7fb','#6f62b0',scale*.75);crystal(c,x+6*scale,y+4*scale,'#aa8bea','#6f62b0',scale*.5)}
 if(t.terrain==='anomaly'&&!t.scanned){glow(c,x,y,k*.48,'#53edda74');c.strokeStyle='#8ff8de';c.lineWidth=1.1;c.beginPath();c.ellipse(x,y,10*scale,6*scale,0,0,Math.PI*2);c.stroke();ellipse(c,x,y,3*scale,2*scale,'#b9ffe8')}
 const sel=selected?.x===t.x&&selected?.y===t.y,hov=hover?.x===t.x&&hover?.y===t.y;
 if(s.contract===0&&t.x===5&&t.y===4&&!t.building)poly(c,pts,'rgba(255,191,106,'+(.12+.09*Math.sin(time*3))+')','#ffc484',2);
 if(sel||hov)poly(c,pts,sel?'#64e6cc35':'#e8f6ff22',sel?'#68f6d9':'#d4edf7',2);
 if(t.building){glow(c,x,y,k*.55,power?'#55e8d822':'#f0926318');drawStructure(c,t.building.type,x,y,scale*.93,time,t.building.level,power);if(!power&&t.building.type!=='core'&&t.building.type!=='solar')ellipse(c,x,y-k*.65,3*scale,3*scale,'#ffa776')}
 else if(sel&&type) {c.save();c.globalAlpha=.52;drawStructure(c,type,x,y,scale*.93,time);c.restore()}
 }
 // a moving survey drone orbiting the asteroid
 const dx=ox+Math.cos(time*.17)*k*4.3,dy=oy+Math.sin(time*.17)*k*1.9-k*.2;for(let j=1;j<12;j++){const a=time*.17-j*.012;glow(c,ox+Math.cos(a)*k*4.3,oy+Math.sin(a)*k*1.9-k*.2,8*scale,'rgba(90,215,245,'+(.15*(1-j/12))+')')}
 glow(c,dx,dy,12*scale,'#7bf5e673');poly(c,[[dx-7*scale,dy],[dx,dy-3*scale],[dx+8*scale,dy],[dx,dy+4*scale]],'#bde6e5','#365e70',1);ellipse(c,dx-7*scale,dy,2*scale,1.5*scale,'#63e2cc')
 }
}
