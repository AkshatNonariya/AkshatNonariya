import test from 'node:test';
import assert from 'node:assert/strict';
let seq=0;
async function adapter({sdk=null,search=''}={}){
 const data=new Map(),events=[];globalThis.window=sdk?{CrazyGames:{SDK:sdk}}:{};globalThis.location={search,hostname:'localhost'};globalThis.document={referrer:''};globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>{events.push(k);data.set(k,v)}};
 const p=await import('../sdk.js?case='+seq++);await p.initialize();return {p,data,events};
}
test('platform mute is initialized and reacts to settings changes',async()=>{let listener;const {p}=await adapter({sdk:{init:async()=>{},game:{settings:{muteAudio:true},addSettingsChangeListener:fn=>listener=fn},data:{getItem:()=>null,setItem:()=>{}}}});const states=[];p.onMuteChange(v=>states.push(v));assert.equal(p.platformMuted(),true);listener({muteAudio:false});listener({disableChat:true});assert.deepEqual(states,[true,false]);assert.equal(p.platformMuted(),false)});
test('standalone supports local save and explicit mute preview',async()=>{const {p,events}=await adapter({search:'?muteAudio=true'});assert.ok(p.platformMuted());assert.equal(p.load(),null);assert.ok(p.save({version:1}));assert.deepEqual(p.load(),{version:1});assert.equal(events.length,1)});
test('connected SDK never silently falls back or overwrites after a read error',async()=>{let writes=0;const {p,events}=await adapter({sdk:{init:async()=>{},game:{},data:{getItem:()=>{throw Error('unavailable')},setItem:()=>writes++}}});assert.equal(p.load(),null);assert.equal(p.save({version:1}),false);assert.equal(writes,0);assert.equal(events.length,0)});
test('SDK data module handles normal saves and rejects oversize payloads',async()=>{let value=null;const {p,events}=await adapter({sdk:{init:async()=>{},game:{},data:{getItem:()=>value,setItem:(k,v)=>value=v}}});assert.equal(p.load(),null);assert.ok(p.save({version:1}));assert.deepEqual(p.load(),{version:1});assert.equal(p.save({huge:'x'.repeat(960000)}),false);assert.equal(events.length,0)});
