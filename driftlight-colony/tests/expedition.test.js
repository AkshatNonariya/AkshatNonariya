import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,current} from '../engine.js';
import {initPilot,createFlight,flightStep,ready,dock,canDock,research,researchCost,stats,abandon,progress} from '../expedition.js';
const setup=()=>{const g=newGame(42);const p=initPilot(g);return {g,p,s:current(g),f:createFlight(g.seed,0,p)}};
const run=(f,seconds,input)=>{for(let i=0;i<seconds*50;i++)flightStep(f,.02,input)};
test('legacy colony saves receive pilot state without losing resources',()=>{const g=newGame(2);const before=structuredClone(g.sectors);const p=initPilot(g);assert.deepEqual(g.sectors,before);assert.equal(p.runs,0);assert.equal(stats(p).hull,100)});
test('mine starter ore and bank completed mission once',()=>{const {p,s,f}=setup();run(f,1,{target:{x:220,y:325}});run(f,2,{fire:true});assert.ok(f.cargo.ore>=6);assert.ok(ready(f));run(f,2,{target:{x:90,y:325}});assert.ok(canDock(f));const ore=s.resources.ore;const result=dock(f,p,s);assert.ok(result.complete);assert.ok(s.resources.ore>ore);assert.equal(p.successes,1);assert.equal(dock(f,p,s),null)});
test('research prerequisites and upgrades alter ship stats',()=>{const {p,s}=setup();assert.match(research(p,s,'shield'),/Requires/);assert.equal(research(p,s,'drive'),'');assert.ok(stats(p).speed>160);assert.equal(researchCost(p,'drive').ore,45);assert.match(research(p,s,'shield'),/Insufficient/);assert.equal(research(p,s,'laser'),'');assert.ok(stats(p).damage>28)});
test('procedural field repeatability and mission progression',()=>{const {g,p,f}=setup();assert.deepEqual(createFlight(g.seed,0,p),f);abandon(f,p);assert.equal(abandon(f,p),false);const next=createFlight(g.seed,0,p);assert.equal(next.mission.type,'rescue');assert.notDeepEqual(next.rocks,f.rocks)});
test('rescue probe and mining rare ore',()=>{const {p,f}=setup();p.runs=1;f.ship.x=f.probe.x;f.ship.y=f.probe.y;flightStep(f,.02,{});assert.equal(f.rescue,1);const r=f.rocks.find(a=>a.kind==='rare');f.ship.x=r.x;f.ship.y=r.y;for(const d of f.drone)d.hp=0;run(f,3,{fire:true});assert.ok(f.rare>=3);assert.ok(f.cargo.signal>=1)});
test('enemy hit, meteor collision, and ship disable',()=>{const {f}=setup();const d=f.drone[0];f.ship.x=d.x;f.ship.y=d.y;run(f,2,{fire:true});assert.ok(f.kills>=1);assert.ok(f.ship.hull<100);f.ship.hull=1;const m=f.meteors[0];f.ship.x=m.x;f.ship.y=m.y;f.hit=0;flightStep(f,.02,{});assert.equal(f.ended,true);assert.equal(canDock(f),false)});
test('capacity cannot exceed ship max',()=>{const {f}=setup();f.cargo.ore=31;f.ship.x=f.rocks[0].x;f.ship.y=f.rocks[0].y;run(f,2,{fire:true});assert.equal(f.cargo.ore,32)});

test('mission board and ship unlocks are validated and persisted',async()=>{
 const {MISSIONS,selectShip,rankName}=await import('../expedition.js');const {g,p,s,f}=setup();
 assert.equal(selectShip(p,'interceptor'),false);assert.equal(createFlight(g.seed,0,p,'fleet').mission.type,'mine');
 run(f,2,{fire:true});const result=dock(f,p,s);assert.equal(result.xp,35);assert.equal(p.wins.mine,1);assert.equal(p.xp,35);assert.equal(selectShip(p,'interceptor'),true);
 const fighter=createFlight(g.seed,0,p,'combat');assert.ok(fighter.cfg.speed>160);assert.ok(fighter.cfg.hull<100);assert.equal(fighter.mission.type,'combat');
 assert.equal(createFlight(g.seed,0,p,'fleet').mission.type,'fleet');assert.equal(initPilot(JSON.parse(JSON.stringify(g))).ship,'interceptor');assert.equal(rankName(p),'Cadet');assert.equal(MISSIONS.length,5);
});
test('shield blocks enemy bolts, expires and has a cooldown',()=>{
 const {f}=setup();f.ship.x=370;f.ship.y=325;f.meteors=[];f.drone=[];f.bolts=[{x:370,y:325,vx:0,vy:0,damage:14,life:2}];
 flightStep(f,.02,{guard:true});assert.equal(f.ship.hull,100);assert.ok(f.guard>0);assert.ok(f.guardCooldown>0);
 run(f,2,{});assert.equal(f.guard,0);f.bolts=[{x:f.ship.x,y:f.ship.y,vx:0,vy:0,damage:14,life:2}];flightStep(f,.02,{guard:true});assert.equal(f.ship.hull,86);
 run(f,6,{});flightStep(f,.02,{guard:true});assert.ok(f.guard>0);
});
test('fleet mission is beatable through ordinary steering, fire, shield and repairs',()=>{
 const {g,p,s}=setup();p.successes=1;p.runs=1;p.xp=35;const f=createFlight(g.seed,0,p,'fleet');let retreat=false;
 // A cautious player circles opponents; retreating to the dock repairs the hull.
 for(let i=0;i<250*50&&!ready(f)&&!f.ended;i++){
  const ship=f.ship,range=d=>Math.hypot(d.x-ship.x,d.y-ship.y),alive=f.drone.filter(d=>d.hp>0).sort((a,b)=>range(a)-range(b));
  if(ship.hull<38)retreat=true;if(retreat&&ship.hull>92)retreat=false;
  const d=alive[0];let target;
  if(retreat)target={x:90,y:325};
  else if(d){const a=Math.atan2(ship.y-d.y,ship.x-d.x)+.6;target={x:Math.max(25,Math.min(975,d.x+Math.cos(a)*115)),y:Math.max(25,Math.min(625,d.y+Math.sin(a)*115))}}
  else target={x:90,y:325};
  flightStep(f,.02,{target,fire:!retreat,guard:!retreat&&f.bolts.some(b=>Math.hypot(b.x-ship.x,b.y-ship.y)<60)});
 }
 assert.ok(ready(f),'fleet must be winnable; kills='+f.kills+' hull='+f.ship.hull+' wave='+f.wave);assert.equal(f.kills,10);assert.equal(f.wave,2);assert.ok(f.drone.some(d=>d.role==='boss'&&d.hp===0));assert.ok(f.ship.hull>0);
 run(f,12,{target:{x:90,y:325},guard:true});assert.ok(canDock(f));const res=dock(f,p,s);assert.equal(res.xp,125);assert.equal(p.wins.fleet,1);assert.equal(dock(f,p,s),null);assert.equal(p.xp,160);
});

test('daily layout is stable across attempts and first completion bonus is awarded only once',async()=>{
 const {dailyContract}=await import('../expedition.js');const {g,p,s}=setup(),day='2026-12-26',contract=dailyContract(day);
 assert.equal(dailyContract('2026-02-30'),null);
 const a=createFlight(g.seed,0,p,undefined,day);p.runs+=1;const b=createFlight(g.seed,0,p,undefined,day);assert.deepEqual(a.rocks,b.rocks);assert.equal(a.mission.type,contract.mission.type);
 assert.notEqual(dailyContract('2026-12-27').mission.type,contract.mission.type);
 for(const f of [a,b]){f.minedOre=f.rare=f.kills=10;f.rescue=1;f.elapsed=f===a?20:15;const r=dock(f,p,s);assert.ok(r.complete);assert.equal(r.dailyBonus,f===a);assert.equal(r.reward.alloy,(f.mission.reward.alloy||0)+(f===a?15:0));assert.equal(r.reward.signal,(f.mission.reward.signal||0)+(f===a?5:0));assert.ok(r.record);}
 assert.equal(p.daily[day].seconds,15);assert.equal(p.records[contract.mission.type].seconds,15);assert.deepEqual(initPilot(JSON.parse(JSON.stringify(g))).daily,p.daily);
});
test('checkpoint restores active state and rejects invalid, stale or banked flights',async()=>{
 const {makeCheckpoint,restoreCheckpoint}=await import('../expedition.js');const {g,p,s,f}=setup();
 run(f,1,{target:{x:220,y:325},guard:true});run(f,2,{fire:true});
 g.checkpoint=makeCheckpoint(f,p);const serialized=JSON.parse(JSON.stringify(g));const restored=restoreCheckpoint(serialized,initPilot(serialized));
 assert.deepEqual(restored.ship,f.ship);assert.deepEqual(restored.cargo,f.cargo);assert.equal(restored.elapsed,f.elapsed);assert.equal(restored.guardCooldown,f.guardCooldown);
 const invalid=structuredClone(g);invalid.checkpoint.state.ship.hull=-3;assert.equal(restoreCheckpoint(invalid,p),null);
 const malformed=structuredClone(g);malformed.checkpoint.state.drone=[{role:'unknown'}];assert.equal(restoreCheckpoint(malformed,p),null);
 run(restored,3,{target:{x:90,y:325}});assert.ok(dock(restored,p,s).complete);assert.equal(makeCheckpoint(restored,p),null);assert.equal(restoreCheckpoint(g,p),null);
});
test('fleet checkpoint preserves wave and active bolts without accepting a corrupted role',async()=>{
 const {makeCheckpoint,restoreCheckpoint}=await import('../expedition.js');const {g,p}=setup();p.successes=1;p.runs=1;const f=createFlight(g.seed,0,p,'fleet');
 f.wave=1;f.bolts=[{x:200,y:300,vx:100,vy:0,damage:6,life:2}];f.guardCooldown=3;g.checkpoint=makeCheckpoint(f,p);
 const r=restoreCheckpoint(g,p);assert.equal(r.wave,1);assert.deepEqual(r.bolts,f.bolts);assert.equal(r.guardCooldown,3);
 g.checkpoint.state.drone[0].role='bad';assert.equal(restoreCheckpoint(g,p),null);
});
