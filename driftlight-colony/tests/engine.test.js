import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,current,createSector,grid,tileAt,build,upgrade,salvage,scan,tick,claim,launch,validateSave,CONTRACTS,contractList,SECTORS,canPay,launchCost} from '../engine.js';
const newS=()=>current(newGame(42));
const find=(s,terrain)=>s.tiles.find(t=>t.terrain===terrain&&!t.building);
test('seeded maps are reproducible and distinct with viable starter deposits',()=>{assert.deepEqual(createSector(42),createSector(42));assert.notDeepEqual(createSector(42).tiles,createSector(43).tiles);for(let i=0;i<3;i++){const s=createSector(42,i);assert.equal(tileAt(s,4,4).building.type,'core');assert.equal(tileAt(s,5,4).terrain,'ore');assert.equal(tileAt(s,4,5).terrain,'crystal')}});
test('placement validates terrain, materials and occupancy',()=>{const s=newS(),t=find(s,'rock');assert.match(build(s,t,'drill'),/deposit/);assert.equal(build(s,t,'solar'),'');assert.equal(s.resources.ore,63);assert.match(build(s,t,'solar'),/occupied/);s.resources.ore=0;assert.match(build(s,find(s,'ore'),'drill'),/materials/)});
test('grid powers automation and scales with solar supply',()=>{const s=newS(),t=tileAt(s,5,4);build(s,t,'drill');const before=s.resources.ore;tick(s,5);assert.ok(s.resources.ore>before+10);s.resources.ore=1000;s.resources.alloy=1000;for(let i=0;i<4;i++)build(s,find(s,'rock'),'refinery');assert.ok(grid(s).factor<1);const a=grid(s).factor;build(s,find(s,'rock'),'solar');assert.ok(grid(s).factor>a)});
test('refining and research consume inputs, never negative',()=>{const s=newS();build(s,find(s,'rock'),'refinery');build(s,find(s,'rock'),'relay');s.resources.ore=.01;s.resources.crystal=.01;tick(s,5);assert.ok(s.resources.ore>=0);assert.ok(s.resources.crystal>=0);assert.ok(s.resources.alloy>4);assert.ok(s.resources.signal>0)});
test('upgrade and salvage have bounded levels and no material creation',()=>{const s=newS(),t=find(s,'ore');build(s,t,'drill');s.resources.alloy=100;s.resources.ore=100;s.resources.crystal=100;assert.equal(upgrade(s,t),'');assert.equal(upgrade(s,t),'');assert.match(upgrade(s,t),/Maximum/);assert.equal(t.building.level,3);const ore=s.resources.ore;assert.ok(salvage(s,t));assert.ok(s.resources.ore-ore<28);assert.equal(salvage(s,t),false)});
test('anomaly rewards can only be collected once',()=>{const s=newS(),t=find(s,'anomaly')||{terrain:'anomaly',scanned:false};const a=s.resources.ore;assert.equal(scan(s,t),true);assert.equal(s.resources.ore,a+18);assert.equal(scan(s,t),false)});
function complete(s){
 let wait=(predicate,max=400)=>{for(let i=0;i<max&&!predicate();i++)tick(s,5);assert.ok(predicate(),'goal reachable')};
 let put=(type,terrain)=>{const t=find(s,terrain);assert.ok(t);const result=build(s,t,type);assert.equal(result,'');return t};
 assert.equal(claim(s),false);
 const oreTile=tileAt(s,5,4);assert.equal(build(s,oreTile,'drill'),'');assert.ok(claim(s));
 const bay=s.index===1?s.tiles.find(t=>t.terrain==='rock'&&!t.building&&Math.abs(t.x-oreTile.x)+Math.abs(t.y-oreTile.y)===1):null; const solar=s.tiles.find(t=>t.terrain==='rock'&&!t.building&&t!==bay);assert.equal(build(s,solar,'solar'),'');assert.ok(claim(s));
 wait(()=>s.resources.ore>=40&&s.resources.alloy>=6);assert.equal(build(s,s.tiles.find(t=>t.terrain==='rock'&&!t.building&&t!==bay),'refinery'),'');assert.ok(claim(s));
 wait(()=>s.resources.ore>=53&&s.resources.alloy>=12);put('drill','crystal');const relay=s.tiles.find(t=>t.terrain==='rock'&&!t.building&&t!==bay);assert.equal(build(s,relay,'relay'),'');assert.ok(claim(s));
 if(s.index===1){assert.ok(bay);wait(()=>s.resources.ore>=30&&s.resources.alloy>=18&&s.resources.crystal>=5);assert.equal(build(s,bay,'habitat'),'')}
 if(s.index===2){wait(()=>s.resources.ore>=20&&s.resources.alloy>=12);assert.equal(upgrade(s,relay),'')}
 wait(()=>contractList(s)[s.contract].test(s));assert.ok(claim(s));wait(()=>canPay(s,launchCost))
}
test('all three sectors can be won through normal production, no cheats',()=>{const g=newGame(8675309);assert.equal(launch(g),false);for(let i=0;i<SECTORS.length;i++){assert.equal(g.active,i);complete(current(g));assert.ok(launch(g));}assert.equal(g.completed,true);assert.equal(launch(g),false);assert.ok(validateSave(g));assert.equal(g.sectors.length,3)});
test('saves survive JSON roundtrip and malformed saves are rejected',()=>{assert.ok(validateSave(JSON.parse(JSON.stringify(newGame(5)))));for(const v of [null,{}, {version:1,seed:1,active:0},{...newGame(3),active:99}])assert.equal(validateSave(v),false);const g=newGame(9);current(g).resources.ore=-10;assert.equal(validateSave(g),false)});
