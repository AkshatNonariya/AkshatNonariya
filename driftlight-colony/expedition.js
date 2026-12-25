/* Original seeded, deterministic spacecraft expedition simulation. */
export const FIELD={w:1000,h:650,dock:{x:90,y:325}};
export const RESEARCH={
 drive:{name:'Ion drive',desc:'Flight speed +22% per level.',cost:{ore:25,alloy:8},requires:null},
 laser:{name:'Pulse emitter',desc:'Mining and combat damage +45% per level.',cost:{ore:20,alloy:12,crystal:4},requires:null},
 shield:{name:'Shield lattice',desc:'Hull integrity +30 per level.',cost:{alloy:15,crystal:7,signal:2},requires:'drive'},
 cargo:{name:'Cargo expansion',desc:'Carry 12 extra minerals per level.',cost:{ore:35,alloy:16,signal:3},requires:'laser'}
};
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function prng(seed){let x=seed>>>0;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}}
export function initPilot(game){
 const old=game.pilot||{};const upgrades={};for(const k of Object.keys(RESEARCH))upgrades[k]=clamp(Number.isInteger(old.upgrades?.[k])?old.upgrades[k]:0,0,3);
 return game.pilot={runs:clamp(Number.isInteger(old.runs)?old.runs:0,0,99999),successes:clamp(Number.isInteger(old.successes)?old.successes:0,0,99999),rare:clamp(Number.isFinite(old.rare)?old.rare:0,0,99999),upgrades};
}
export function researchCost(pilot,key){const item=RESEARCH[key];if(!item)return null;let level=pilot.upgrades[key]||0;if(level>=3)return null;return Object.fromEntries(Object.entries(item.cost).map(([k,v])=>[k,Math.ceil(v*(1+level*.8))]))}
export function research(pilot,sector,key){const item=RESEARCH[key],cost=researchCost(pilot,key);if(!item||!cost)return 'Fully researched.';if(item.requires&&!pilot.upgrades[item.requires])return 'Requires '+RESEARCH[item.requires].name+' level 1.';if(Object.entries(cost).some(([k,v])=>sector.resources[k]<v))return 'Insufficient resources.';for(const [k,v] of Object.entries(cost))sector.resources[k]-=v;pilot.upgrades[key]++;return ''}
export const stats=p=>({speed:160*(1+.22*p.upgrades.drive),damage:28*(1+.45*p.upgrades.laser),hull:100+p.upgrades.shield*30,capacity:32+p.upgrades.cargo*12});
const missions=[
 {type:'mine',name:'Mineral survey',description:'Mine 6 units of ore, then return to the dock.',goal:6,reward:{ore:12,alloy:5,signal:2}},
 {type:'rescue',name:'Lost signal',description:'Reach the stranded probe and bring it home.',goal:1,reward:{alloy:10,crystal:5,signal:4}},
 {type:'combat',name:'Guardian patrol',description:'Disable 2 rogue drones and return to the dock.',goal:2,reward:{alloy:14,signal:5}},
 {type:'rare',name:'Prismatic anomaly',description:'Mine 2 prismatic minerals and return to the dock.',goal:2,reward:{crystal:12,signal:5}}
];
export function createFlight(seed,sector,pilot){
 const r=prng((seed+sector*2987+pilot.runs*18539)>>>0),cfg=stats(pilot),mission=missions[pilot.runs%missions.length];
 const rocks=[{x:267,y:325,kind:'ore',hp:40,max:40,r:30,id:0},{x:436,y:178,kind:'rare',hp:60,max:60,r:33,id:1},{x:391,y:475,kind:'crystal',hp:45,max:45,r:29,id:2}];
 for(let i=0;i<10;i++){const kind=r()<.18?'rare':r()<.38?'crystal':'ore';const rad=20+r()*17,x=235+r()*690,y=80+r()*475;if(rocks.some(a=>dist(a,{x,y})<76))continue;rocks.push({x,y,kind,hp:40,max:40,r:rad,id:i+3})}
 return {seed,sector,mission,ship:{x:120,y:325,vx:0,vy:0,angle:0,hull:cfg.hull},cfg,rocks,drone:[{x:695,y:142,hp:42,max:42,id:1},{x:805,y:472,hp:42,max:42,id:2},{x:880,y:270,hp:50,max:50,id:3}],meteors:Array.from({length:5},(_,i)=>({x:360+r()*680,y:35+r()*590,dx:-(28+r()*35),dy:18+r()*25,r:12+r()*10,id:i})),probe:{x:580,y:480,found:false},cargo:{ore:0,alloy:0,crystal:0,signal:0},minedOre:0,rare:0,kills:0,rescue:0,elapsed:0,beam:null,effects:[],events:[],ended:false,hit:0,flash:0,banked:false};
}
export const cargoCount=f=>f.cargo.ore+f.cargo.crystal+f.cargo.alloy;
export function progress(f){return f.mission.type==='mine'?f.minedOre:f.mission.type==='rescue'?f.rescue:f.mission.type==='combat'?f.kills:f.rare}
export const ready=f=>progress(f)>=f.mission.goal;
function collect(f,kind,n){const got=Math.max(0,Math.min(n,f.cfg.capacity-cargoCount(f)));if(kind==='ore'){f.cargo.ore+=got;f.minedOre+=got}else if(kind==='rare'){f.cargo.crystal+=got;f.rare+=got;f.cargo.signal+=Math.floor(got/2)}else f.cargo.crystal+=got;return got}
export function flightStep(f,dt,input={}){
 if(f.ended)return;dt=clamp(dt,0,.08);if(!dt)return;f.elapsed+=dt;f.beam=null;f.hit=Math.max(0,f.hit-dt);f.flash=Math.max(0,f.flash-dt);for(const effect of f.effects)effect.life-=dt;f.effects=f.effects.filter(e=>e.life>0);if(f.events.length>30)f.events.splice(0,f.events.length-30);
 let dx=input.dx||0,dy=input.dy||0;if(input.target){const a=input.target;dx=a.x-f.ship.x;dy=a.y-f.ship.y;if(Math.hypot(dx,dy)<9){dx=0;dy=0}}
 const len=Math.hypot(dx,dy), p=f.ship,approach=input.target?Math.min(1,len/42):1;if(len){dx/=len;dy/=len;p.angle=Math.atan2(dy,dx)}else{dx=dy=0}
 const alpha=Math.min(1,dt*7);p.vx+=(dx*f.cfg.speed*approach-p.vx)*alpha;p.vy+=(dy*f.cfg.speed*approach-p.vy)*alpha;
 p.x=clamp(p.x+p.vx*dt,22,FIELD.w-22);p.y=clamp(p.y+p.vy*dt,25,FIELD.h-25);
 const nearDock=dist(p,FIELD.dock)<75;
 if(nearDock)p.hull=Math.min(f.cfg.hull,p.hull+dt*19);
 if(!f.probe.found&&dist(p,f.probe)<42){f.probe.found=true;f.rescue=1;f.events.push('Probe recovered — return to dock');f.flash=.45}
 for(const m of f.meteors){m.x+=m.dx*dt;m.y+=m.dy*dt;if(m.x<220){m.x=FIELD.w+30;m.y=(m.y+181)%FIELD.h}if(m.y>FIELD.h+30)m.y=-25;if(!nearDock&&dist(p,m)<m.r+17&&f.hit===0){p.hull-=16;f.hit=.65;f.events.push('Meteor impact')}}
 for(const d of f.drone){if(d.hp<=0)continue;const range=dist(p,d);if(range<320&&!nearDock&&range>43){d.x+=(p.x-d.x)/range*43*dt;d.y+=(p.y-d.y)/range*43*dt}if(!nearDock&&range<66){p.hull-=dt*11;f.hit=Math.max(f.hit,.12)}}
 if(input.fire){
  const enemies=f.drone.filter(d=>d.hp>0&&dist(d,p)<177).sort((a,b)=>dist(a,p)-dist(b,p));
  const rocks=f.rocks.filter(a=>a.hp>0&&dist(a,p)<155+a.r).sort((a,b)=>dist(a,p)-dist(b,p));
  const target=enemies[0]||rocks[0];if(target){
   f.beam={x:target.x,y:target.y,kind:enemies[0]?'combat':'mining'};target.hp-=f.cfg.damage*dt;
   if(target.hp<=0){
    if(enemies[0]){f.kills++;f.cargo.alloy+=Math.min(3,f.cfg.capacity-cargoCount(f));f.events.push('Rogue drone disabled')}
    else{const n=collect(f,target.kind,target.kind==='ore'?8:target.kind==='rare'?3:7);f.events.push(n?('Recovered '+n+' '+target.kind):'Cargo full — return to dock')}
    f.effects.push({x:target.x,y:target.y,kind:enemies[0]?'combat':target.kind,life:.8});f.flash=.45;
   }
  }
 }
 if(p.hull<=0){p.hull=0;f.ended=true;f.events.push('Ship disabled — pilot recovered. Cargo lost.')}
}
export const canDock=f=>!f.ended&&dist(f.ship,FIELD.dock)<75;
export function dock(f,pilot,sector){
 if(!canDock(f)||f.banked)return null;f.ended=true;f.banked=true;
 const bonus=ready(f)?f.mission.reward:{},reward={};for(const k of ['ore','alloy','crystal','signal']){reward[k]=(f.cargo[k]||0)+(bonus[k]||0);sector.resources[k]=Math.min(99999,sector.resources[k]+reward[k])}
 pilot.runs++;pilot.rare+=f.rare;if(ready(f))pilot.successes++;return {reward,complete:ready(f)};
}
export function abandon(f,pilot){if(!f.banked){f.ended=true;f.banked=true;pilot.runs++;return true}return false}
