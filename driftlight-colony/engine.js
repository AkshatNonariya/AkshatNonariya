/* Driftlight Colony — deterministic, dependency-free simulation */
export const SIZE=10;
export const RES=['ore','alloy','crystal','signal'];
export const BUILDINGS={
 core:{name:'Command hub',desc:'Generates ore & grid power.',cost:{},power:-6,base:0},
 drill:{name:'Extractor',desc:'Harvests ore or crystals from a deposit.',cost:{ore:28},power:2},
 solar:{name:'Solar field',desc:'Adds six units of grid power.',cost:{ore:22,alloy:3},power:-6},
 refinery:{name:'Forge',desc:'Converts ore to structural alloy.',cost:{ore:40,alloy:6},power:3},
 relay:{name:'Signal array',desc:'Converts crystals into research signals.',cost:{ore:25,alloy:12},power:3},
 habitat:{name:'Drone bay',desc:'Boosts adjacent extractors & forges by 35%.',cost:{ore:30,alloy:18,crystal:5},power:2},
};
export const SECTORS=[
 {name:'The Shale Belt',subtitle:'First light',color:'#709eaa',ore:.24,crystal:.10,solar:1,story:'Establish a self-sustaining outpost on the fractured asteroid.'},
 {name:'Violet Reach',subtitle:'Deep survey',color:'#9d82ce',ore:.17,crystal:.20,solar:.75,story:'Rich crystal veins, dimmer sunlight. Optimize your power grid.'},
 {name:'Ember Verge',subtitle:'Final frontier',color:'#ce9872',ore:.32,crystal:.12,solar:1.25,story:'Abundant minerals and fierce sunlight. Construct a deep-space beacon.'}
];
export const CONTRACTS=[
 {title:'First extraction',desc:'Construct an extractor on an ore deposit.',test:s=>s.tiles.some(t=>t.terrain==='ore'&&t.building?.type==='drill'),reward:{ore:18,alloy:5}},
 {title:'Power the frontier',desc:'Build a solar field.',test:s=>count(s,'solar')>=1,reward:{ore:25,alloy:6}},
 {title:'Material science',desc:'Construct a forge on open ground.',test:s=>count(s,'refinery')>=1,reward:{ore:20,alloy:10}},
 {title:'Beyond the horizon',desc:'Harvest crystals and build a signal array.',test:s=>s.tiles.some(t=>t.terrain==='crystal'&&t.building?.type==='drill')&&count(s,'relay')>=1,reward:{ore:30,alloy:15,crystal:8}},
 {title:'Launch readiness',desc:'Stockpile 30 alloy and 12 signal.',test:s=>s.resources.alloy>=30&&s.resources.signal>=12,reward:{ore:40,alloy:8,crystal:10}},
];
export function contractList(s){
 if(s.index===0)return CONTRACTS;
 const last=s.index===1?{title:'Drone logistics',desc:'Build a drone bay next to an extractor, then stockpile 30 alloy and 12 signal.',test:s=>s.resources.alloy>=30&&s.resources.signal>=12&&s.tiles.some(t=>t.building?.type==='drill'&&adjacency(s,t)>0),reward:{ore:35,alloy:10,crystal:8}}:{title:'Deep-space beacon',desc:'Upgrade a signal array to level 2. Stockpile 45 alloy and 20 signal.',test:s=>s.resources.alloy>=45&&s.resources.signal>=20&&s.tiles.some(t=>t.building?.type==='relay'&&t.building.level>=2),reward:{ore:45,alloy:12,crystal:12}};
 return [...CONTRACTS.slice(0,4),last];
}
function rand(seed){let v=seed>>>0;return ()=>{v+=0x6D2B79F5;let t=v;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296}}
export function count(s,type){return s.tiles.filter(t=>t.building?.type===type).length}
export function createSector(seed,index=0){
 const r=rand((seed+index*19081)>>>0),tiles=[],sector=SECTORS[index];
 for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
 const dist=Math.hypot(x-4.5,y-4.5);if(dist>5.35||(dist>4.6&&r()<.25))continue;
 const v=r();let terrain=v<sector.ore?'ore':v<sector.ore+sector.crystal?'crystal':v>.95?'anomaly':'rock';
 if(x===4&&y===4)terrain='rock';
 if(x===5&&y===4)terrain='ore';if(x===4&&y===5)terrain='crystal';if(x===3&&y===4)terrain='rock';if(x===4&&y===3)terrain='rock';if(x===6&&y===4)terrain='rock';
 tiles.push({x,y,terrain,variant:Math.floor(r()*5),building:x===4&&y===4?{type:'core',level:1}:null,scanned:false});
 }
 return {index,tiles,resources:{ore:85,alloy:22,crystal:8,signal:0},contract:0,elapsed:0,earned:0};
}
export function newGame(seed=Date.now()>>>0){return {version:1,seed,active:0,sectors:[createSector(seed)],completed:false,settings:{muted:false},savedAt:Date.now()}}
export const current=g=>g.sectors[g.active];
export const tileAt=(s,x,y)=>s.tiles.find(t=>t.x===x&&t.y===y);
export const canPay=(s,c)=>Object.entries(c).every(([k,v])=>s.resources[k]+1e-7>=v);
function pay(s,c){Object.entries(c).forEach(([k,v])=>s.resources[k]=Math.max(0,s.resources[k]-v))}
function give(s,c){Object.entries(c).forEach(([k,v])=>s.resources[k]=Math.min(99999,s.resources[k]+v))}
export function grid(s){
 let supply=0,demand=0;for(const t of s.tiles){const b=t.building;if(!b)continue;const p=BUILDINGS[b.type].power;if(p<0)supply+=-p*b.level*(b.type==='solar'?SECTORS[s.index].solar:1);else demand+=p*b.level}
 return {supply,demand,factor:demand?Math.min(1,supply/demand):1};
}
export function reason(s,t,type){
 if(!t)return 'Select an accessible tile.';
 if(!BUILDINGS[type]||type==='core')return 'Select a structure.';
 if(t.building)return 'This tile is occupied.';
 if(type==='drill'&&!['ore','crystal'].includes(t.terrain))return 'Extractors require an ore or crystal deposit.';
 if(type!=='drill'&&t.terrain!=='rock'&&!(t.terrain==='anomaly'&&t.scanned))return 'Build here only on clear ground.';
 if(!canPay(s,BUILDINGS[type].cost))return 'Not enough materials.';
 return '';
}
export function build(s,t,type){const problem=reason(s,t,type);if(problem)return problem;pay(s,BUILDINGS[type].cost);t.building={type,level:1};return ''}
export function upgradeCost(t){if(!t?.building||t.building.type==='core'||t.building.level>=3)return null;const n=t.building.level;return {ore:20*n,alloy:12*n,crystal:3*(n-1)}}
export function upgrade(s,t){const c=upgradeCost(t);if(!c)return 'Maximum level or unavailable.';if(!canPay(s,c))return 'Not enough materials.';pay(s,c);t.building.level++;return ''}
export function salvage(s,t){if(!t?.building||t.building.type==='core')return false;const cost=BUILDINGS[t.building.type].cost;give(s,Object.fromEntries(Object.entries(cost).map(([k,v])=>[k,Math.floor(v*.65)])));t.building=null;return true}
export function scan(s,t){if(!t||t.terrain!=='anomaly'||t.scanned||t.building)return false;t.scanned=true;give(s,{ore:18,alloy:5,crystal:6,signal:2});return true}
function adjacency(s,t){return s.tiles.filter(a=>Math.abs(a.x-t.x)+Math.abs(a.y-t.y)===1&&a.building?.type==='habitat').reduce((a,t)=>a+t.building.level,0)}
export function tick(s,dt){
 dt=Math.min(Math.max(dt,0),5);if(!dt)return;
 const power=grid(s).factor;const delta={ore:.65*dt,alloy:0,crystal:0,signal:0};s.elapsed+=dt;
 for(const t of s.tiles){const b=t.building;if(!b||b.type!=='drill')continue;const efficiency=power*b.level*(1+.35*adjacency(s,t)*power);delta[t.terrain]+=dt*efficiency*(t.terrain==='ore'?1.8:.85)}
 give(s,delta);
 for(const t of s.tiles){const b=t.building;if(!b)continue;const rate=dt*power*b.level;
 if(b.type==='refinery'){const target=rate*(1+.35*adjacency(s,t)*power);const used=Math.min(s.resources.ore,1.5*target);s.resources.ore-=used;give(s,{alloy:used*.62})}
 if(b.type==='relay'){const used=Math.min(s.resources.crystal,.28*rate);s.resources.crystal-=used;give(s,{signal:used*2.2})}
 }
}
export function claim(s){const c=contractList(s)[s.contract];if(!c||!c.test(s))return false;give(s,c.reward);s.contract++;s.earned++;return true}
export const launchCost={alloy:30,signal:12};
export function launch(g){const s=current(g);if(s.contract<CONTRACTS.length||!canPay(s,launchCost))return false;if(g.active<g.sectors.length-1||g.completed)return false;if(s.index===SECTORS.length-1){if(g.completed)return false;pay(s,launchCost);g.completed=true;return true}pay(s,launchCost);g.sectors.push(createSector(g.seed,s.index+1));g.active++;return true}
export function validateSave(v){
 if(!v||v.version!==1||!Number.isInteger(v.seed)||v.seed<0||!Array.isArray(v.sectors)||v.sectors.length<1||v.sectors.length>SECTORS.length||!Number.isInteger(v.active)||!v.sectors[v.active])return false;
 try{return v.sectors.every((s,i)=>s.index===i&&Number.isInteger(s.contract)&&s.contract>=0&&s.contract<=CONTRACTS.length&&Number.isFinite(s.elapsed)&&s.elapsed>=0&&RES.every(k=>Number.isFinite(s.resources[k])&&s.resources[k]>=0&&s.resources[k]<=99999)&&Array.isArray(s.tiles)&&s.tiles.length<=100&&s.tiles.some(t=>t.building?.type==='core'&&t.x===4&&t.y===4)&&new Set(s.tiles.map(t=>t.x+','+t.y)).size===s.tiles.length&&s.tiles.every(t=>Number.isInteger(t.x)&&Number.isInteger(t.y)&&t.x>=0&&t.y>=0&&t.x<SIZE&&t.y<SIZE&&['rock','ore','crystal','anomaly'].includes(t.terrain)&&(!t.building||(Object.hasOwn(BUILDINGS,t.building.type)&&Number.isInteger(t.building.level)&&t.building.level>=1&&t.building.level<=3))))}catch{return false}
}
