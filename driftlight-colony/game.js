import {initPilot,createFlight,RESEARCH,researchCost,research,dock,abandon,MISSIONS,SHIPS,rankName,selectShip,dailyContract,makeCheckpoint,restoreCheckpoint} from './expedition.js';
import {FlightView} from './flight.js';
import {newGame,current,SECTORS,RES,BUILDINGS,CONTRACTS,contractList,grid,canPay,reason,build,upgrade,upgradeCost,salvage,scan,tick,claim,launch,launchCost,validateSave,tileAt} from './engine.js';
import {Renderer,icon} from './render.js';
import * as platform from './sdk.js';
const $=id=>document.getElementById(id);
const types=['drill','solar','refinery','relay','habitat'];
const labels={ore:'ore',alloy:'alloy',crystal:'crystal',signal:'signal'};
const glyph={ore:'◆',alloy:'▰',crystal:'✦',signal:'⌁'};
const fmtCost=c=>Object.entries(c).filter(([k,v])=>v>0).map(([k,v])=>glyph[k]+' '+v+' '+labels[k]).join(' · ');
await platform.initialize();
let game=platform.load();if(!validateSave(game))game=newGame();
let pilot=initPilot(game),flight=null,pendingFlight=restoreCheckpoint(game,pilot);
let s=current(game),selected=null,hover=null,blueprint=s.contract===0?'drill':null,paused=false,muted=!!game.settings?.muted,toastTimer,last=performance.now(),lastUI=0,lastSave=0,t=0,audio=null,master=null;
const soundMuted=()=>muted||platform.platformMuted();
function syncAudio(){if(master)master.gain.setValueAtTime(soundMuted()?0:1,audio.currentTime)}
function audioBus(){if(!audio){audio=new AudioContext();master=audio.createGain();master.connect(audio.destination);syncAudio()}if(audio.state==="suspended")audio.resume().catch(()=>{});return master}
const renderer=new Renderer($('world'));
const flightView=new FlightView($('flightWorld'),event=>flightSound(event));
function audioCue(ok=true){if(soundMuted())return;try{const bus=audioBus();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.setValueAtTime(ok?540:190,audio.currentTime);o.frequency.exponentialRampToValueAtTime(ok?760:115,audio.currentTime+.1);g.gain.setValueAtTime(.035,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.12);o.connect(g).connect(bus);o.start();o.stop(audio.currentTime+.13)}catch{}}
function flightSound(event){if(soundMuted())return;try{const bus=audioBus();const bad=/impact|disabled —/.test(event),o=audio.createOscillator(),g=audio.createGain();o.type=bad?'sawtooth':event.includes('drone')?'triangle':'sine';o.frequency.setValueAtTime(bad?125:620,audio.currentTime);o.frequency.exponentialRampToValueAtTime(bad?48:1100,audio.currentTime+.18);g.gain.setValueAtTime(.045,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.24);o.connect(g).connect(bus);o.start();o.stop(audio.currentTime+.25)}catch{}}
function notify(msg,ok=true){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600);audioCue(ok)}
function persist(){game.checkpoint=makeCheckpoint(flight||pendingFlight,pilot);game.savedAt=Date.now();game.settings={...game.settings,muted};$('saveState').textContent=platform.save(game)?(platform.isConnected()?'SDK SAVE':'SAVED LOCALLY'):'SAVE UNAVAILABLE'}
function selectType(type){blueprint=blueprint===type?null:type;selected=null;update();$('hint').textContent=blueprint?BUILDINGS[type].desc+' Select a tile.':'Select a tile to inspect.'}
for(const [i,type] of types.entries()){const b=BUILDINGS[type],btn=document.createElement('button');btn.className='blueprint';btn.dataset.type=type;btn.title=b.desc;btn.setAttribute('aria-label',b.name+', '+fmtCost(b.cost));btn.innerHTML='<img class="bpicon" alt="" src="'+icon(type)+'"><div><strong>'+b.name+'</strong><small class="cost">'+fmtCost(b.cost)+'</small></div><span class="number">'+(i+1)+'</span>';btn.addEventListener('click',()=>selectType(type));$('buildbar').append(btn)}
function updateGuide(){
 const active=s.index===0&&s.contract<4&&!game.settings?.guideDismissed;
 const guide=$('guide');guide.hidden=!active;
 const completed=contractList(s)[s.contract]?.test(s);
 const steps=[
 ['Establish your outpost','Select Extractor (1), then choose an amber ore tile. The starter deposit pulses.','drill'],
 ['Power your colony','Select Solar field (2), then build on empty gray rock.','solar'],
 ['Refine materials','Select Forge (3), then build on an empty rock tile to produce alloy.','refinery'],
 ['Unlock research','Place Extractor on purple crystal, then build a Signal array (4).','relay']
 ];
 const step=steps[s.contract];
 const signature=active?s.contract+':'+completed:'off';
 if(guide.dataset.step!==signature){guide.dataset.step=signature;if(active){$('guideStep').textContent='STARTER GUIDE · '+(s.contract+1)+' / 4';$('guideTitle').textContent=completed?'Collect your reward':step[0];$('guideText').textContent=completed?'Your objective is complete. Claim the reward in Mission Log to continue.':step[1]}}
 $('claim').classList.toggle('guide-target',Boolean(active&&completed));
 document.querySelectorAll('.blueprint').forEach(b=>b.classList.toggle('guide-target',Boolean(active&&!completed&&(s.contract===3&&!s.tiles.some(t=>t.terrain==='crystal'&&t.building?.type==='drill')?b.dataset.type==='drill':b.dataset.type===step?.[2]))));
}
$('guideSkip').onclick=()=>{game.settings={...game.settings,guideDismissed:true};persist();update()};
$('guideShow').onclick=()=>{game.settings={...game.settings,guideDismissed:false};persist();update();$('modal').close()};
function update(){
 $('fly').textContent=pendingFlight?'▶ Resume flight':'✦ Fly ship';$('discardFlight').hidden=!pendingFlight;$('research').disabled=Boolean(pendingFlight);$('operations').disabled=Boolean(pendingFlight);
 $('flightRecord').textContent=pilot.successes+(pilot.successes===1?' mission won':' missions won');$('pilotRank').textContent=rankName(pilot)+' · '+pilot.xp+' XP';$('lastFlight').hidden=!pilot.lastReport;$('lastFlight').textContent=pilot.lastReport;
 for(const k of RES)$(k).textContent=Math.floor(s.resources[k]+1e-6).toLocaleString('en');const p=grid(s);
 $('powerValue').textContent=p.demand+' / '+p.supply.toFixed(p.supply%1?1:0);$('powerBar').style.width=Math.min(100,p.demand/Math.max(p.supply,1)*100)+'%';$('powerBar').style.background=p.factor<1?'#f0aa7b':'';$('powerStatus').textContent=p.factor<1?'OVERLOAD':'STABLE';$('powerStatus').style.color=p.factor<1?'#f0aa7b':'';$('powerHint').textContent=p.factor<1?'Reduced output: '+Math.round(p.factor*100)+'%. Add solar fields.':'All systems operational';
 const c=contractList(s)[s.contract];$('missionCount').textContent=String(Math.min(s.contract+1,5)).padStart(2,'0')+' / 05';$('missionTitle').textContent=c?.title||'Sector complete';$('missionDesc').textContent=c?.desc||'Launch your next expedition when ready.';$('missionBar').style.width=(s.contract+(c?.test(s)?1:0))/CONTRACTS.length*100+'%';$('reward').textContent=c?'Reward: '+fmtCost(c.reward):'All contracts fulfilled';$('claim').disabled=!c||!c.test(s);$('claim').textContent=c?'Claim reward':'Completed';
 $('sectorNo').textContent=String(s.index+1).padStart(2,'0');$('sectorName').textContent=SECTORS[s.index].name;$('sectorSubtitle').textContent=SECTORS[s.index].subtitle+' · '+Math.round(SECTORS[s.index].solar*100)+'% sunlight';$('sectorProgress').textContent=game.sectors.length+' / 3';
 if($('sectors').dataset.signature!==game.sectors.length+':'+game.active){$('sectors').dataset.signature=game.sectors.length+':'+game.active;$('sectors').replaceChildren();SECTORS.forEach((sec,i)=>{const b=document.createElement('button');b.textContent='0'+(i+1);b.title=sec.name;b.setAttribute('aria-label',sec.name);b.classList.toggle('active',i===game.active);b.disabled=i>=game.sectors.length;b.onclick=()=>switchSector(i);$('sectors').append(b)})}
 $('launch').disabled=s.contract<CONTRACTS.length||!canPay(s,launchCost)||game.active!==game.sectors.length-1||game.completed;$('launch').textContent=game.completed?'Expedition accomplished':s.index===2?'Activate beacon':'Launch expedition';$('launch').title='Requires '+fmtCost(launchCost)+' and all contracts.';
 const tile=selected?tileAt(s,selected.x,selected.y):null;$('tileCoords').textContent=tile?tile.x+', '+tile.y:'—';
 $('tileName').textContent=tile?.building?BUILDINGS[tile.building.type].name+' · Lv '+tile.building.level:tile?({ore:'Ore deposit',crystal:'Crystal vein',rock:'Basalt ground',anomaly:tile.scanned?'Surveyed anomaly':'Uncharted anomaly'}[tile.terrain]):'Choose a tile';
 $('tileDesc').textContent=tile?.building?BUILDINGS[tile.building.type].desc:tile?({ore:'Place an extractor here.',crystal:'Place an extractor for research fuel.',rock:'Clear ground for construction.',anomaly:tile.scanned?'Clear ground for construction.':'Survey for a one-time supply cache.'}[tile.terrain]):'Inspect deposits and structures.';
 const uc=upgradeCost(tile);$('upgrade').hidden=!uc;$('upgrade').disabled=!uc||!canPay(s,uc);$('upgrade').title=uc?'Upgrade: '+fmtCost(uc):'';$('salvage').hidden=!tile?.building||tile.building.type==='core';$('scan').hidden=!tile||tile.terrain!=='anomaly'||tile.scanned;
 document.querySelectorAll('.blueprint').forEach(btn=>{const type=btn.dataset.type;btn.classList.toggle('selected',blueprint===type);btn.classList.toggle('unaffordable',!canPay(s,BUILDINGS[type].cost));btn.setAttribute('aria-pressed',String(blueprint===type))});
 const locked=platform.platformMuted(),effective=soundMuted();$('mute').textContent=effective?'×♪':'♪';$('mute').disabled=locked;$('mute').title=locked?'Audio muted by CrazyGames':'Toggle sound';$('mute').setAttribute('aria-label',locked?'Audio muted by CrazyGames':effective?'Unmute sound':'Mute sound');$('mute').setAttribute('aria-pressed',String(effective));updateGuide();
}
function switchSector(i){if(i>=game.sectors.length)return;game.active=i;s=current(game);selected=null;hover=null;blueprint=null;renderer.zoom=1;persist();update();notify('Entered '+SECTORS[i].name)}
function act(tile){if(paused||!tile)return;selected=tile;if(blueprint&&!tile.building){const err=build(s,tile,blueprint);if(err){notify(err,false)}else{notify(BUILDINGS[blueprint].name+' operational');blueprint=null;persist();$('hint').textContent='Select another blueprint or inspect a tile.'}}else{blueprint=null;$('hint').textContent=tile.building?'Inspect, upgrade or salvage your structure.':tile.terrain==='anomaly'&&!tile.scanned?'Survey this anomaly for supplies.':'Select a blueprint to construct.'}update()}
const world=$('world');
world.addEventListener('pointermove',e=>{const r=world.getBoundingClientRect();hover=renderer.hit(s,e.clientX-r.left,e.clientY-r.top)});
world.addEventListener('pointerleave',()=>hover=null);
world.addEventListener('pointerup',e=>{if(e.button!==0)return;const r=world.getBoundingClientRect();act(renderer.hit(s,e.clientX-r.left,e.clientY-r.top))});
world.addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' '].includes(e.key)){e.preventDefault();const tile=selected||tileAt(s,4,4);if(e.key==='Enter'||e.key===' '){act(tile);return}const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];selected=tileAt(s,tile.x+delta[0],tile.y+delta[1])||tile;update()}});
function zoom(v){renderer.zoom=Math.max(.75,Math.min(1.15,v))}$('zoomIn').onclick=()=>zoom(renderer.zoom+.1);$('zoomOut').onclick=()=>zoom(renderer.zoom-.1);$('zoomReset').onclick=()=>zoom(1);
$('claim').onclick=()=>{if(claim(s)){notify('Contract complete! Supplies delivered.');persist();update()}};
$('upgrade').onclick=()=>{const err=upgrade(s,selected);if(!err){notify('Structure upgraded');persist()}else notify(err,false);update()};
$('salvage').onclick=()=>{if(salvage(s,selected)){notify('Structure salvaged · 65% base materials recovered');persist();update()}};
$('scan').onclick=()=>{if(scan(s,selected)){notify('Anomaly surveyed · supply cache recovered');persist();update()}};
$('launch').onclick=()=>{if(launch(game)){if(game.completed){persist();update();openModal('Expedition accomplished','<p>You established three outposts and activated the deep-space beacon. Your colonies remain available to develop. Continue building or start a fresh seeded expedition.</p>',true)}else{switchSector(game.active);notify(SECTORS[s.index].story)}}};
$('mute').onclick=()=>{if(platform.platformMuted())return;muted=!muted;syncAudio();persist();update()};
function openModal(title,body,reset=false){if($('modal').open)return;paused=true;platform.stop();persist();$('modalTitle').textContent=title;$('modalBody').innerHTML=body;$('newGame').hidden=!reset;$('guideShow').hidden=title!=='How to play'||s.index!==0||s.contract>=4;$('suspendFlight').hidden=!flight||flight.ended;$('modal').showModal()}
$('modal').addEventListener('close',()=>{paused=false;last=performance.now();platform.start();update()});
$('pause').onclick=()=>openModal('Expedition paused','<p>Your colony is safely paused. Progress is saved on this device or your connected CrazyGames profile.</p>',true);
$('help').onclick=()=>openModal('How to play','<ol><li>Choose <strong>Extractor</strong> and select an orange ore tile. Claim your first contract.</li><li>Build solar fields for power and forges to turn ore into alloy.</li><li>Harvest purple crystal deposits and build signal arrays for research.</li><li>Complete five contracts to unlock the next sector. Survey teal anomalies for extra resources. Use Fly ship for active asteroid mining, drone battles and rescue missions; dock to bank cargo. The Mission board offers selectable missions, an optional daily contract, unlockable ship classes and a three-wave fleet encounter. Pause a flight to save it and return to the colony. Press E or Shield to block incoming fire.</li></ol><p>Click or tap tiles to inspect structures. Upgrade them or salvage them for materials. Keyboard: 1–5 select a blueprint, arrows select map tiles, Enter builds or inspects, Escape clears selection.</p>');
$('newGame').onclick=()=>{if(!$('modal').dataset.confirm){$('modal').dataset.confirm='yes';$('modalTitle').textContent='Start over?';$('modalBody').innerHTML='<p>This replaces the current saved expedition with a new asteroid layout. Resume to keep your existing colony.</p>';$('newGame').textContent='Confirm new expedition';return}game=newGame();pilot=initPilot(game);pendingFlight=null;s=current(game);selected=null;hover=null;blueprint='drill';renderer.zoom=1;persist();$('modal').close();notify('A fresh frontier awaits.')};
$('suspendFlight').onclick=()=>{if(!flight||flight.ended)return;pendingFlight=flight;exitFlight('Flight saved · resume anytime');$('modal').close()};
$('modal').addEventListener('close',()=>{delete $('modal').dataset.confirm;$('newGame').textContent='New expedition'});
document.addEventListener('keydown',e=>{if(paused||flight||e.repeat)return;if(/^[1-5]$/.test(e.key))selectType(types[Number(e.key)-1]);if(e.key==='Escape'){blueprint=null;selected=null;update()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){persist();platform.stop();flightView.keys.clear();flightView.pressed=false}else if(!paused)platform.start();last=performance.now()});window.addEventListener('pagehide',()=>{persist();platform.stop()});
function frame(now){const dt=Math.min((now-last)/1000,.25);last=now;if(!paused&&!document.hidden){t+=dt;for(const sector of game.sectors)tick(sector,dt);if(flight){flightView.step(dt);if(flight.ended&&!flight.banked){abandon(flight,pilot);persist()}}if(now-lastUI>200){update();lastUI=now}if(now-lastSave>5000){persist();lastSave=now}}if(!document.hidden){if(flight)flightView.render();else renderer.render(s,t,selected,hover,blueprint)}requestAnimationFrame(frame)}
function enterFlight(choice,day){if(flight||paused)return;if(pendingFlight){if(game.active!==pendingFlight.sector)switchSector(pendingFlight.sector);flight=pendingFlight;pendingFlight=null}else flight=createFlight(game.seed,s.index,pilot,typeof choice==='string'?choice:undefined,day);$('flightScreen').hidden=false;$('game').classList.add('flight-hidden');flightView.begin(flight);$('flightWorld').focus();audioCue();persist();platform.start()}
function exitFlight(msg){flightView.end();flight=null;$('flightScreen').hidden=true;$('game').classList.remove('flight-hidden');renderer.resize();persist();update();notify(msg)}
$('fly').onclick=()=>enterFlight();
$('discardFlight').onclick=()=>{if(pendingFlight&&confirm('Discard this saved flight? Unbanked cargo will be lost.')){abandon(pendingFlight,pilot);pendingFlight=null;persist();update()}};
let chosenMission='mine',startChoice=null,startDay='',boardDay='';
function missionBoard(){
 const daily=dailyContract();boardDay=daily.day;const record=pilot.daily[daily.day];$('dailyName').textContent=daily.mission.name;$('dailyDetail').textContent=(record?'Completed · Best '+record.seconds+'s · Replay anytime':fmtCost(daily.bonus)+' first-completion bonus')+' · '+daily.day;
 $('opRank').textContent=rankName(pilot);$('opStats').textContent=pilot.successes+' completed · '+pilot.runs+' attempted · '+pilot.wins.fleet+' fleet victories';$('opXP').textContent=pilot.xp+' XP';
 const ships=$('shipChoices');ships.replaceChildren();for(const [id,ship] of Object.entries(SHIPS)){
  const b=document.createElement('button');b.className='ship-select';b.setAttribute('aria-pressed',String(pilot.ship===id));b.disabled=pilot.successes<ship.unlock;
  const n=document.createElement('strong');n.textContent=ship.name;const d=document.createElement('small');d.textContent=ship.desc+(b.disabled?' · Unlock: '+ship.unlock+' wins':'');b.append(n,d);b.onclick=()=>{if(selectShip(pilot,id)){persist();missionBoard()}};ships.append(b)
 }
 const list=$('missionChoices');list.replaceChildren();for(const m of MISSIONS){const b=document.createElement('button');b.className='mission-select';b.disabled=pilot.successes<m.unlock;b.setAttribute('aria-pressed',String(chosenMission===m.type));const n=document.createElement('strong');n.textContent=m.name+' · '+m.difficulty;const d=document.createElement('small');d.textContent=m.description;const r=document.createElement('small');r.className='mission-detail';r.textContent=b.disabled?'Win '+m.unlock+' mission to unlock':fmtCost(m.reward)+' · '+m.xp+' XP'+(pilot.records[m.type]?' · Best '+pilot.records[m.type].seconds+'s':'');b.append(n,d,r);b.onclick=()=>{chosenMission=m.type;missionBoard()};list.append(b)}
 $('opsLaunch').textContent='Launch '+MISSIONS.find(m=>m.type===chosenMission).name;
}
$('operations').onclick=()=>{paused=true;platform.stop();chosenMission='mine';startChoice=null;startDay='';missionBoard();$('operationsDialog').showModal()};
$('operationsClose').onclick=()=>$('operationsDialog').close();
$('dailyLaunch').onclick=()=>{startChoice=dailyContract(boardDay).mission.type;startDay=boardDay;$('operationsDialog').close()};
$('opsLaunch').onclick=()=>{startChoice=chosenMission;startDay='';$('operationsDialog').close()};
$('operationsDialog').addEventListener('close',()=>{paused=false;last=performance.now();platform.start();update();if(startChoice){const choice=startChoice;startChoice=null;enterFlight(choice,startDay);startDay=''}});

$('home').onclick=()=>{flightView.keys.clear();flightView.pressed=false;flightView.target={x:90,y:325};$('flightWorld').focus()};
let replayChoice=null;
$('dock').onclick=()=>{if(!flight)return;const f=flight,r=dock(f,pilot,s);if(!r)return;exitFlight(r.complete?'Mission complete!':'Cargo secured.');
 replayChoice={type:f.mission.type,day:f.dailyKey};$('debriefTitle').textContent=r.complete?'Mission accomplished':'Cargo secured';$('debriefMission').textContent=f.mission.name+(r.complete?' · Objective complete':' · Objective unfinished');$('debriefTime').textContent=r.seconds+'s';$('debriefHull').textContent=r.hull+'%';$('debriefXP').textContent='+'+r.xp+' XP';$('debriefLoot').textContent=fmtCost(r.reward)||'No materials';$('debriefBonus').textContent=[r.record?'Personal best!':'',r.dailyBonus?'Daily bonus included.':''].filter(Boolean).join(' ');paused=true;platform.stop();$('debriefDialog').showModal()};
let replay=false;$('debriefDone').onclick=()=>$('debriefDialog').close();$('debriefReplay').onclick=()=>{replay=true;$('debriefDialog').close()};$('debriefDialog').addEventListener('close',()=>{paused=false;last=performance.now();platform.start();if(replay&&replayChoice)enterFlight(replayChoice.type,replayChoice.day);replay=false});

$('flightExit').onclick=()=>{if(!flight)return;if(flight.ended||confirm('Leave this flight? Unbanked cargo will be lost.')){abandon(flight,pilot);exitFlight('Returned to colony')}};
$('flightPause').onclick=()=>{flightView.keys.clear();flightView.pressed=false;openModal('Flight paused','<p>Your flight is paused and saved. You can close the game and resume from Flight Operations later.</p>')};
function updateResearch(){const tree=$('researchTree');tree.replaceChildren();for(const [key,item] of Object.entries(RESEARCH)){const level=pilot.upgrades[key],cost=researchCost(pilot,key),row=document.createElement('div');row.className='research-card';const info=document.createElement('div');const name=document.createElement('strong');name.textContent=item.name+' · Lv '+level+'/3';const desc=document.createElement('p');desc.textContent=item.desc+(item.requires?' Requires '+RESEARCH[item.requires].name+' Lv 1.':'');const price=document.createElement('small');price.textContent=cost?fmtCost(cost):'Research complete';info.append(name,desc,price);const btn=document.createElement('button');btn.className='secondary';btn.textContent=cost?'Upgrade':'Max';btn.disabled=!cost||(item.requires&&!pilot.upgrades[item.requires])||!canPay(s,cost);btn.onclick=()=>{const err=research(pilot,s,key);if(!err){persist();update();audioCue()}updateResearch()};row.append(info,btn);tree.append(row)}}
$('research').onclick=()=>{paused=true;platform.stop();updateResearch();$('researchDialog').showModal()};
$('researchClose').onclick=$('researchDone').onclick=()=>$('researchDialog').close();
$('researchDialog').addEventListener('close',()=>{paused=false;last=performance.now();platform.start();update()});
platform.onMuteChange(()=>{syncAudio();update()});update();if(s.contract>0)$('hint').textContent='Build your colony or launch a flight from Flight Operations.';else $('hint').textContent='Extractor selected. Place it on the pulsing amber ore tile, then claim the first contract.';persist();platform.start();requestAnimationFrame(frame);
