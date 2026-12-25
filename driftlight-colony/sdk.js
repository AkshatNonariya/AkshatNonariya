/* Optional CrazyGames HTML5 v3 integration. Standalone play is entirely local. */
let sdk=null,playing=false;
const key='driftlight-colony-v1';
export async function initialize(){
 if(!window.CrazyGames?.SDK&&(new URLSearchParams(location.search).has('crazygames')||document.referrer.includes('crazygames.com')||location.hostname.endsWith('.crazygames.com'))){
  await new Promise(resolve=>{const el=document.createElement('script');el.src='https://sdk.crazygames.com/crazygames-sdk-v3.js';el.onload=resolve;el.onerror=resolve;document.head.append(el);setTimeout(resolve,2500)})
 }
 try{const candidate=window.CrazyGames?.SDK;if(candidate){await Promise.race([candidate.init(),new Promise((_,rej)=>setTimeout(()=>rej(new Error('SDK timeout')),2500))]);sdk=candidate}}catch{sdk=null}
}
export function start(){if(!playing){playing=true;try{sdk?.game?.gameplayStart()}catch{}}}
export function stop(){if(playing){playing=false;try{sdk?.game?.gameplayStop()}catch{}}}
export function save(value){try{const raw=JSON.stringify(value);if(sdk?.data){sdk.data.setItem(key,raw);return true}localStorage.setItem(key,raw);return true}catch{return false}}
export function load(){try{return JSON.parse(sdk?.data?sdk.data.getItem(key):localStorage.getItem(key))}catch{return null}}
export const isConnected=()=>!!sdk;
