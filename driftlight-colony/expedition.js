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
export const SHIPS={
 surveyor:{name:'Surveyor',desc:'Balanced exploration ship',unlock:0,speed:1,hull:1,cargo:0,combat:1,mining:1},
 interceptor:{name:'Interceptor',desc:'Fast fighter · +25% speed and damage, lighter hull',unlock:1,speed:1.25,hull:.8,cargo:-4,combat:1.25,mining:.85},
 bulwark:{name:'Bulwark',desc:'Heavy escort · +35% hull, slower movement',unlock:2,speed:.86,hull:1.35,cargo:4,combat:1.15,mining:1},
 prospector:{name:'Prospector',desc:'Mining rig · +12 cargo and +30% mining',unlock:3,speed:.92,hull:1,cargo:12,combat:.85,mining:1.3}
};
export const rankName=p=>p.xp>=500?'Fleet commander':p.xp>=250?'Navigator':p.xp>=100?'Vanguard':'Cadet';
const safeInt=(v,max=999999)=>clamp(Number.isInteger(v)?v:0,0,max);
export function initPilot(game){
 const old=game.pilot||{},upgrades={};for(const k of Object.keys(RESEARCH))upgrades[k]=safeInt(old.upgrades?.[k],3);
 const successes=safeInt(old.successes,99999),runs=Math.max(successes,safeInt(old.runs,99999)),ship=Object.hasOwn(SHIPS,old.ship)&&successes>=SHIPS[old.ship].unlock?old.ship:'surveyor';
 const wins={};for(const id of ['mine','rescue','combat','rare','fleet'])wins[id]=safeInt(old.wins?.[id],99999);
 return game.pilot={runs,successes,rare:safeInt(old.rare,99999),xp:Math.min(999999,Math.max(successes*35,safeInt(old.xp))),ship,upgrades,wins,lastReport:typeof old.lastReport==='string'?old.lastReport.slice(0,180):''};
}
export function selectShip(pilot,id){if(!Object.hasOwn(SHIPS,id)||pilot.successes<SHIPS[id].unlock)return false;pilot.ship=id;return true}
export function researchCost(pilot,key){const item=RESEARCH[key];if(!item)return null;let level=pilot.upgrades[key]||0;if(level>=3)return null;return Object.fromEntries(Object.entries(item.cost).map(([k,v])=>[k,Math.ceil(v*(1+level*.8))]))}
export function research(pilot,sector,key){const item=RESEARCH[key],cost=researchCost(pilot,key);if(!item||!cost)return 'Fully researched.';if(item.requires&&!pilot.upgrades[item.requires])return 'Requires '+RESEARCH[item.requires].name+' level 1.';if(Object.entries(cost).some(([k,v])=>sector.resources[k]<v))return 'Insufficient resources.';for(const [k,v] of Object.entries(cost))sector.resources[k]-=v;pilot.upgrades[key]++;return ''}
export const stats=p=>{const s=SHIPS[p.ship]||SHIPS.surveyor,damage=28*(1+.45*p.upgrades.laser);return {speed:160*(1+.22*p.upgrades.drive)*s.speed,damage,hull:Math.round((100+p.upgrades.shield*30)*s.hull),capacity:32+p.upgrades.cargo*12+s.cargo,combatDamage:damage*s.combat,miningDamage:damage*s.mining}};
export const MISSIONS=[
 {type:'mine',name:'Mineral survey',description:'Mine 6 units of ore, then return to the dock.',goal:6,reward:{ore:12,alloy:5,signal:2},difficulty:'Easy',xp:35,unlock:0},
 {type:'rescue',name:'Lost signal',description:'Reach the stranded probe and bring it home.',goal:1,reward:{alloy:10,crystal:5,signal:4},difficulty:'Moderate',xp:45,unlock:0},
 {type:'combat',name:'Guardian patrol',description:'Disable 2 rogue drones and return to the dock.',goal:2,reward:{alloy:14,signal:5},difficulty:'Moderate',xp:55,unlock:0},
 {type:'rare',name:'Prismatic anomaly',description:'Mine 2 prismatic minerals and return to the dock.',goal:2,reward:{crystal:12,signal:5},difficulty:'Moderate',xp:50,unlock:0},
 {type:'fleet',name:'Siege of the Red Meridian',description:'Defeat three enemy waves, including the Meridian dreadnought. Return alive to bank the reward.',goal:10,reward:{ore:20,alloy:45,crystal:18,signal:12},difficulty:'Hard',xp:125,unlock:1}
];
const waveRoles=[['fighter','fighter','gunship'],['fighter','fighter','fighter','gunship'],['fighter','fighter','boss']];
const roleStats={fighter:{hp:39,speed:68,range:195,damage:6,cool:2.7},gunship:{hp:68,speed:42,range:230,damage:9,cool:3.3},boss:{hp:175,speed:24,range:295,damage:14,cool:3.7}};
export function fleetWave(f,wave){
 const list=waveRoles[wave]||[];return list.map((role,i)=>{const q=roleStats[role],hp=Math.round(q.hp*(1+f.sector*.12));return {id:100+wave*10+i,role,x:740+(i%2)*145,y:125+i*(400/Math.max(1,list.length-1)),hp,max:hp,cd:1+i*.65,telegraph:0}})
}
export function createFlight(seed,sector,pilot,choice){
 const r=prng((seed+sector*2987+pilot.runs*18539)>>>0),cfg=stats(pilot),mission=MISSIONS.find(m=>m.type===choice&&pilot.successes>=m.unlock)||MISSIONS[pilot.runs%4];
 const rocks=[{x:267,y:325,kind:'ore',hp:40,max:40,r:30,id:0},{x:436,y:178,kind:'rare',hp:60,max:60,r:33,id:1},{x:391,y:475,kind:'crystal',hp:45,max:45,r:29,id:2}];
 for(let i=0;i<10;i++){const kind=r()<.18?'rare':r()<.38?'crystal':'ore';const rad=20+r()*17,x=235+r()*690,y=80+r()*475;if(rocks.some(a=>dist(a,{x,y})<76))continue;rocks.push({x,y,kind,hp:40,max:40,r:rad,id:i+3})}
 const f={seed,sector,mission,shipClass:pilot.ship||'surveyor',ship:{x:120,y:325,vx:0,vy:0,angle:0,hull:cfg.hull},cfg,rocks,drone:[{x:695,y:142,hp:42,max:42,id:1},{x:805,y:472,hp:42,max:42,id:2},{x:880,y:270,hp:50,max:50,id:3}],meteors:Array.from({length:5},(_,i)=>({x:360+r()*680,y:35+r()*590,dx:-(28+r()*35),dy:18+r()*25,r:12+r()*10,id:i})),probe:{x:580,y:480,found:false},cargo:{ore:0,alloy:0,crystal:0,signal:0},minedOre:0,rare:0,kills:0,rescue:0,elapsed:0,beam:null,effects:[],events:[],ended:false,hit:0,flash:0,banked:false,wave:0,waveDelay:0,bolts:[],guard:0,guardCooldown:0,allies:[],wingBeams:[]};
 if(mission.type==='fleet'){f.drone=fleetWave(f,0);f.allies=[{x:110,y:276,id:1},{x:110,y:374,id:2}];f.events.push('Meridian fleet detected — wave 1 of 3. Press E or Shield to block incoming fire.')}
 return f;
}
export const cargoCount=f=>f.cargo.ore+f.cargo.crystal+f.cargo.alloy;
export function progress(f){return f.mission.type==='mine'?f.minedOre:f.mission.type==='rescue'?f.rescue:(f.mission.type==='combat'||f.mission.type==='fleet')?f.kills:f.rare}
export const ready=f=>progress(f)>=f.mission.goal;
function collect(f,kind,n){const got=Math.max(0,Math.min(n,f.cfg.capacity-cargoCount(f)));if(kind==='ore'){f.cargo.ore+=got;f.minedOre+=got}else if(kind==='rare'){f.cargo.crystal+=got;f.rare+=got;f.cargo.signal+=Math.floor(got/2)}else f.cargo.crystal+=got;return got}
function enemyDown(f,d){d.hp=0;f.kills++;f.cargo.alloy+=Math.max(0,Math.min(d.role==='boss'?8:3,f.cfg.capacity-cargoCount(f)));f.events.push(d.role==='boss'?'Meridian dreadnought destroyed!':d.role?'Hostile '+d.role+' disabled':'Rogue drone disabled');f.effects.push({x:d.x,y:d.y,kind:'combat',life:.8});f.flash=.45}
function hurt(f,n,msg){if(f.guard>0){f.flash=.22;return}f.ship.hull-=n;f.hit=Math.max(f.hit,.18);if(msg)f.events.push(msg)}
function fireBolt(f,d,p){
 const a=Math.atan2(p.y-d.y,p.x-d.x),spread=d.role==='boss'?[-.32,0,.32]:[0],q=roleStats[d.role];
 for(const off of spread){if(f.bolts.length>=80)break;const angle=a+off,vel=d.role==='boss'?148:175;f.bolts.push({x:d.x,y:d.y,vx:Math.cos(angle)*vel,vy:Math.sin(angle)*vel,damage:q.damage,life:3.6})}
}
export function flightStep(f,dt,input={}){
 if(f.ended)return;dt=clamp(dt,0,.08);if(!dt)return;f.elapsed+=dt;f.beam=null;f.hit=Math.max(0,f.hit-dt);f.flash=Math.max(0,f.flash-dt);f.guard=Math.max(0,f.guard-dt);f.guardCooldown=Math.max(0,f.guardCooldown-dt);f.wingBeams=[];
 if(input.guard&&f.guardCooldown===0){f.guard=1.65;f.guardCooldown=7;f.events.push('Shield burst activated')}
 for(const effect of f.effects)effect.life-=dt;f.effects=f.effects.filter(e=>e.life>0);if(f.events.length>30)f.events.splice(0,f.events.length-30);
 let dx=input.dx||0,dy=input.dy||0;if(input.target){const a=input.target;dx=a.x-f.ship.x;dy=a.y-f.ship.y;if(Math.hypot(dx,dy)<9){dx=0;dy=0}}
 const len=Math.hypot(dx,dy),p=f.ship,approach=input.target?Math.min(1,len/42):1;if(len){dx/=len;dy/=len;p.angle=Math.atan2(dy,dx)}else{dx=dy=0}
 const alpha=Math.min(1,dt*7);p.vx+=(dx*f.cfg.speed*approach-p.vx)*alpha;p.vy+=(dy*f.cfg.speed*approach-p.vy)*alpha;
 p.x=clamp(p.x+p.vx*dt,22,FIELD.w-22);p.y=clamp(p.y+p.vy*dt,25,FIELD.h-25);
 const nearDock=dist(p,FIELD.dock)<75;
 if(nearDock)p.hull=Math.min(f.cfg.hull,p.hull+dt*19);
 if(!f.probe.found&&dist(p,f.probe)<42){f.probe.found=true;f.rescue=1;f.events.push('Probe recovered — return to dock');f.flash=.45}
 for(const m of f.meteors){m.x+=m.dx*dt;m.y+=m.dy*dt;if(m.x<220){m.x=FIELD.w+30;m.y=(m.y+181)%FIELD.h}if(m.y>FIELD.h+30)m.y=-25;if(!nearDock&&dist(p,m)<m.r+17&&f.hit===0){hurt(f,16,'Meteor impact');f.hit=.65}}
 for(const d of f.drone){if(d.hp<=0)continue;const range=dist(p,d);
  if(!d.role){if(range<320&&!nearDock&&range>43){d.x+=(p.x-d.x)/range*43*dt;d.y+=(p.y-d.y)/range*43*dt}if(!nearDock&&range<66)hurt(f,dt*11);continue}
  const q=roleStats[d.role];d.cd=Math.max(0,d.cd-dt);
  if(!nearDock&&range<460&&range>q.range*.57){d.x+=(p.x-d.x)/range*q.speed*dt;d.y+=(p.y-d.y)/range*q.speed*dt}
  if(!nearDock&&range<q.range&&d.cd===0&&d.telegraph===0)d.telegraph=.65;
  if(d.telegraph>0){d.telegraph=Math.max(0,d.telegraph-dt);if(d.telegraph===0){if(!nearDock&&range<q.range+70)fireBolt(f,d,p);d.cd=q.cool}}
 }
 for(const b of f.bolts){b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;if(!nearDock&&dist(b,p)<18){b.life=0;hurt(f,b.damage,'Enemy laser impact')}}
 f.bolts=f.bolts.filter(b=>b.life>0&&b.x>-30&&b.x<FIELD.w+30&&b.y>-30&&b.y<FIELD.h+30);
 if(input.fire){
  const enemies=f.drone.filter(d=>d.hp>0&&dist(d,p)<(d.role==='boss'?208:177)).sort((a,b)=>dist(a,p)-dist(b,p));
  const rocks=f.rocks.filter(a=>a.hp>0&&dist(a,p)<155+a.r).sort((a,b)=>dist(a,p)-dist(b,p)),target=enemies[0]||rocks[0];
  if(target){const enemy=Boolean(enemies[0]);f.beam={x:target.x,y:target.y,kind:enemy?'combat':'mining'};target.hp-=(enemy?f.cfg.combatDamage:f.cfg.miningDamage)*dt;
   if(target.hp<=0){if(enemy)enemyDown(f,target);else{const n=collect(f,target.kind,target.kind==='ore'?8:target.kind==='rare'?3:7);f.events.push(n?('Recovered '+n+' '+target.kind):'Cargo full — return to dock');f.effects.push({x:target.x,y:target.y,kind:target.kind,life:.8});f.flash=.45}}
  }
 }
 // Escort drones follow the pilot, fire only when the pilot is engaging the fleet, and cannot farm from safety.
 for(const [i,a] of f.allies.entries()){const tx=clamp(p.x-42,25,975),ty=clamp(p.y+(i?48:-48),25,625);a.x+=(tx-a.x)*Math.min(1,dt*5);a.y+=(ty-a.y)*Math.min(1,dt*5);
  if(!nearDock&&input.fire){const d=f.drone.filter(d=>d.hp>0&&dist(d,a)<190).sort((x,y)=>dist(x,a)-dist(y,a))[0];if(d){f.wingBeams.push({x:a.x,y:a.y,tx:d.x,ty:d.y});d.hp-=5*dt;if(d.hp<=0)enemyDown(f,d)}}
 }
 if(f.mission.type==='fleet'&&f.drone.every(d=>d.hp<=0)&&f.wave<2){if(f.waveDelay===0){f.waveDelay=3;f.events.push('Wave '+(f.wave+1)+' cleared — reinforcements incoming')}else{f.waveDelay=Math.max(0,f.waveDelay-dt);if(f.waveDelay===0){f.wave++;f.drone.push(...fleetWave(f,f.wave));f.events.push(f.wave===2?'DREADNOUGHT APPROACHING — dodge the charged volley':'Enemy reinforcement wave 2 of 3')}}}
 if(p.hull<=0){p.hull=0;f.ended=true;f.events.push('Ship disabled — pilot recovered. Cargo lost.')}
}
export const canDock=f=>!f.ended&&dist(f.ship,FIELD.dock)<75;
export function dock(f,pilot,sector){
 if(!canDock(f)||f.banked)return null;f.ended=true;f.banked=true;
 const bonus=ready(f)?f.mission.reward:{},reward={};for(const k of ['ore','alloy','crystal','signal']){reward[k]=(f.cargo[k]||0)+(bonus[k]||0);sector.resources[k]=Math.min(99999,sector.resources[k]+reward[k])}
 const complete=ready(f),xp=complete?f.mission.xp:0;pilot.runs++;pilot.rare+=f.rare;if(complete){pilot.successes++;pilot.xp=Math.min(999999,pilot.xp+xp);pilot.wins[f.mission.type]=(pilot.wins[f.mission.type]||0)+1}pilot.lastReport=(complete?'Completed ':'Returned from ')+f.mission.name+(complete?' · +'+xp+' XP':' · partial cargo')+' · '+Math.floor(f.elapsed)+'s';return {reward,complete,xp};
}
export function abandon(f,pilot){if(!f.banked){f.ended=true;f.banked=true;pilot.runs++;pilot.lastReport='Aborted '+f.mission.name+' · cargo lost';return true}return false}
