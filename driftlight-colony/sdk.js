/* Optional CrazyGames HTML5 v3 integration. Standalone play is entirely local. */
let sdk=null,playing=false,mutedByPlatform=false,readFailed=false;
const muteListeners=new Set();
function applySettings(settings){if(typeof settings?.muteAudio!=="boolean")return;mutedByPlatform=settings.muteAudio;for(const fn of muteListeners)fn(mutedByPlatform)}
export const platformMuted=()=>mutedByPlatform;
export function onMuteChange(fn){muteListeners.add(fn);fn(mutedByPlatform);return()=>muteListeners.delete(fn)}
const key='driftlight-colony-v1';
export async function initialize(){
 if(!window.CrazyGames?.SDK&&(new URLSearchParams(location.search).has('crazygames')||document.referrer.includes('crazygames.com')||location.hostname.endsWith('.crazygames.com'))){
  await new Promise(resolve=>{const el=document.createElement('script');el.src='https://sdk.crazygames.com/crazygames-sdk-v3.js';el.onload=resolve;el.onerror=resolve;document.head.append(el);setTimeout(resolve,2500)})
 }
 try{const candidate=window.CrazyGames?.SDK;if(candidate){await Promise.race([candidate.init(),new Promise((_,rej)=>setTimeout(()=>rej(new Error('SDK timeout')),2500))]);sdk=candidate;applySettings(sdk.game?.settings);try{sdk.game?.addSettingsChangeListener?.(applySettings)}catch{}}}catch{sdk=null}
 if(!sdk&&new URLSearchParams(location.search).get("muteAudio")==="true")applySettings({muteAudio:true});
}
export function start(){if(!playing){playing=true;try{sdk?.game?.gameplayStart()}catch{}}}
export function stop(){if(playing){playing=false;try{sdk?.game?.gameplayStop()}catch{}}}
export function save(value){if(readFailed)return false;try{const raw=JSON.stringify(value);if(sdk){if(!sdk.data||new TextEncoder().encode(raw).length>950000)return false;sdk.data.setItem(key,raw);return true}localStorage.setItem(key,raw);return true}catch{return false}}
export function load(){try{if(sdk&&!sdk.data)throw Error("SDK data unavailable");const raw=sdk?sdk.data.getItem(key):localStorage.getItem(key);return raw==null?null:JSON.parse(raw)}catch{readFailed=true;return null}}
export const isConnected=()=>!!sdk;
