"use strict";
const $ = id => document.getElementById(id);
const localModels = {
  "ti2v-5B": {name:"TI2V 5B", modes:["text","image"],sizes:["1280*704","704*1280"],vram:24,found:false},
  "t2v-A14B": {name:"T2V A14B", modes:["text"],sizes:["1280*720","720*1280","832*480","480*832"],vram:80,found:false},
  "i2v-A14B": {name:"I2V A14B", modes:["image"],sizes:["1280*720","720*1280","832*480","480*832"],vram:80,found:false}
};
let state = {mode:"text", models:localModels, gpus:[], engine:false, online:false, jobs:[], selected:null, busy:false};
let imageUrl = null, polling = false, displayedVideo = "", logJob = null, lastLog = "", formError = "";
const ACTIVE = new Set(["queued","running","cancelling"]);
const capitalize = value => value.charAt(0).toUpperCase() + value.slice(1);
const fmt = value => String(value).replace("*"," × ");
function put(id, value){$(id).textContent=value;}
function element(tag, text, className){const item=document.createElement(tag); if(text!==undefined)item.textContent=text; if(className)item.className=className; return item;}
async function api(path, data){
  const options = data === undefined ? {} : {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)};
  const response = await fetch(path, options);
  const result = await response.json();
  if(!response.ok) throw new Error(result.error || "Request failed.");
  return result;
}
function populateModels(){
  const previous = $("model").value;
  $("model").replaceChildren();
  for(const [key,model] of Object.entries(state.models)){
    if(!model.modes.includes(state.mode))continue;
    const label = model.name + (key==="ti2v-5B" ? " · Hybrid" : " · Expert") + (model.found ? "" : " · Checkpoint missing");
    const option = element("option", label); option.value=key; $("model").append(option);
  }
  if([...$("model").options].some(option=>option.value===previous)) $("model").value=previous;
  populateSizes();
}
function populateSizes(){
  const model = state.models[$("model").value] || localModels["ti2v-5B"];
  const prior = $("size").value;
  $("size").replaceChildren();
  model.sizes.forEach(value=>{const option=element("option",fmt(value));option.value=value;$("size").append(option);});
  if(model.sizes.includes(prior))$("size").value=prior;
  put("modelHint", "Official example: " + model.vram + " GB VRAM · " + (model.found?"Checkpoint directory detected":"Checkpoint not detected"));
  updateReady();
}
function updateReady(){
  const model = state.models[$("model").value];
  let notice = "", ready = false;
  if(!state.online) notice="Connect to the local server to enable generation.";
  else if(!state.engine) notice="Wan2.2 engine not found. Configure the official repository.";
  else if(!state.gpus.length) notice="No NVIDIA GPU detected. Check your drivers and runtime.";
  else if(!model || !model.found) notice="Download the selected model checkpoint into the models directory.";
  else if(state.jobs.filter(j=>ACTIVE.has(j.status)).length>=8) notice="Queue is full. Wait for an existing job or cancel one.";
  else {
    ready=true;
    const total=state.gpus[0].totalMiB/1024;
    notice = total < model.vram ? "GPU detected, but below the official "+model.vram+" GB example. Inference may run out of memory." : "GPU and checkpoint directory detected. Ready to queue.";
  }
  $("generate").disabled=!ready||state.busy;
  $("formNotice").className="notice"+(formError?" error":ready&&state.gpus[0].totalMiB/1024>=model.vram?" ready":"");
  put("formNotice",formError||notice);
}
function setMode(mode){
  state.mode=mode; formError="";
  document.querySelectorAll(".mode").forEach(button=>{const active=button.dataset.mode===mode; button.classList.toggle("selected",active);button.setAttribute("aria-pressed",String(active));});
  $("imageArea").hidden=mode!=="image";
  $("image").required=mode==="image";
  populateModels();
}
function updateSystem(){
  $("connection").className="pill"+(state.online?" online":"");
  $("connection").replaceChildren(element("i"),document.createTextNode(state.online?" Server connected":" Disconnected"));
  $("engineDot").className="signal"+(state.engine?" good":"");
  put("engineLabel",state.engine?"Engine detected":"Engine not configured");
  put("engineValue",state.engine?"Detected":state.online?"Not found":"Offline");
  put("engineDetail",state.engine?"generate.py located":"Set the official Wan directory");
  const gpu=state.gpus[0];
  if(gpu){
    put("gpu",gpu.name);put("gpuDetail",state.gpus.length>1?state.gpus.length+" physical GPUs detected; single-worker mode":"NVIDIA GPU detected");
    put("memory",(gpu.usedMiB/1024).toFixed(1)+" / "+(gpu.totalMiB/1024).toFixed(1)+" GiB");
    $("memoryBar").value=gpu.totalMiB>0?Math.min(100,gpu.usedMiB/gpu.totalMiB*100):0;
    put("utilization",gpu.utilization===null?"Utilization unavailable":gpu.utilization+"% GPU utilization");
  }else{
    put("gpu",state.online?"Not detected":"Offline");put("gpuDetail","nvidia-smi");
    put("memory","—");$("memoryBar").value=0;put("utilization","No GPU telemetry");
  }
  updateReady();
}
function renderJobs(){
  const jobs = state.jobs;
  const active=jobs.filter(j=>ACTIVE.has(j.status));
  put("navCount",jobs.length); put("historyCount",jobs.length+" job"+(jobs.length===1?"":"s"));
  put("queueCount",active.length);put("queueDetail",active.some(j=>j.status==="running")?"GPU worker running":"Single GPU worker");
  $("emptyHistory").hidden=jobs.length>0;
  if(!state.selected && jobs.length)state.selected=jobs[0].id;
  const body=$("historyBody");body.replaceChildren();
  for(const job of jobs){
    const tr=element("tr");if(job.id===state.selected)tr.classList.add("selected");
    const prompt=element("td");
    const button=element("button",job.prompt,"job-link");button.type="button";button.title=job.prompt;
    button.addEventListener("click",()=>{
      state.selected=job.id;renderJobs();updatePreview();loadLog();$("studio").scrollIntoView({behavior:"smooth"});
    });prompt.append(button);
    const status=element("td");status.append(element("span",capitalize(job.status),"status-tag "+job.status));
    tr.append(prompt,element("td",state.models[job.model]?.name||job.model),element("td",fmt(job.size)),status,element("td",new Date(job.createdAt).toLocaleString()));
    body.append(tr);
  }
}
function updatePreview(){
  const job=state.jobs.find(j=>j.id===state.selected);
  const video=$("video"),download=$("download");
  $("reuse").hidden=!job;
  $("cancel").hidden=!job||!["queued","running"].includes(job.status);
  $("cancel").disabled=!state.online;
  download.hidden=!job||job.status!=="completed";
  video.hidden=download.hidden; $("emptyState").hidden=!video.hidden;
  $("jobStatus").className="status-tag "+(job?.status||"neutral");
  put("jobStatus",job?capitalize(job.status):"No job");
  put("previewSubtitle",job?job.prompt.slice(0,100):"Select a job to view its result.");
  put("jobMeta",job?[fmt(job.size),job.frames+" frames",state.models[job.model]?.name||job.model,"seed "+job.seed].join(" · "):"No output selected");
  if(job?.status==="completed"){
    const src="/api/jobs/"+job.id+"/video";
    if(displayedVideo!==src){video.src=src;displayedVideo=src;}
    download.href=src;download.download="wan-"+job.id.slice(0,8)+".mp4";
  }else{
    if(displayedVideo){video.removeAttribute("src");video.load();displayedVideo="";}
    const titles={queued:"Waiting for the GPU",running:"Rendering your video",cancelling:"Stopping inference",failed:"Generation failed",cancelled:"Job cancelled"};
    put("previewTitle",job?titles[job.status]||"Job status":"Your canvas awaits");
    put("previewDescription",job?job.message:"Generate a video and your result will appear here.");
  }
}
async function loadLog(){
  const id=state.selected;
  if(!id){put("log","Waiting for a generation job.");return;}
  try{
    const {log}=await api("/api/jobs/"+id+"/log");
    if(state.selected!==id)return;
    if(logJob!==id||lastLog!==log){
      const pre=$("log");
      const follow=logJob!==id||pre.scrollHeight-pre.clientHeight-pre.scrollTop<40;
      pre.textContent=log||"Waiting for process output…";
      if(follow)pre.scrollTop=pre.scrollHeight;
      logJob=id;lastLog=log;
    }
  }catch{if(state.selected===id)put("log","Log unavailable. Check the local server connection.");}
}
async function refresh(){
  if(polling)return;
  polling=true;
  try{
    const [status,jobs]=await Promise.all([api("/api/status"),api("/api/jobs")]);
    const changed=JSON.stringify(status.models)!==JSON.stringify(state.models);
    Object.assign(state,{online:true,engine:status.engine,gpus:status.gpus,models:status.models,jobs});
    if(changed)populateModels();
    updateSystem();renderJobs();updatePreview();await loadLog();
  }catch{
    Object.assign(state,{online:false,engine:false,gpus:[]});updateSystem();
  }finally{polling=false;}
}
function readImage(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(",")[1]);
    reader.onerror=()=>reject(new Error("Unable to read the selected file."));
    reader.readAsDataURL(file);
  });
}
document.querySelectorAll(".mode").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
document.querySelectorAll(".nav-link").forEach(link=>link.addEventListener("click",()=>{
  document.querySelectorAll(".nav-link").forEach(item=>item.classList.toggle("active",item===link));
}));
$("model").addEventListener("change",()=>{formError="";populateSizes();});
$("prompt").addEventListener("input",()=>{put("charCount",$("prompt").value.length+" / 4000");formError="";updateReady();});
$("example").addEventListener("click",()=>{
  $("prompt").value=state.mode==="text"?"A slow cinematic tracking shot across a rain-soaked futuristic city at dusk, glowing storefronts reflected in puddles, drifting mist, natural movement, 35mm film lighting.":"Animate the scene with a gentle camera dolly forward, natural environmental movement, subtle parallax, and consistent lighting; preserve the reference subject.";
  $("prompt").dispatchEvent(new Event("input"));
});
$("image").addEventListener("change",()=>{
  const file=$("image").files[0];
  if(imageUrl)URL.revokeObjectURL(imageUrl);
  imageUrl=null;formError="";
  $("imagePreview").hidden=true;
  if(file){
    if(file.size>10*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){
      formError="Choose a PNG, JPEG or WebP image up to 10 MiB."; $("image").value="";
    }else{imageUrl=URL.createObjectURL(file);$("imagePreview").src=imageUrl;$("imagePreview").hidden=false;}
  }
  updateReady();
});
$("generateForm").addEventListener("submit",async event=>{
  event.preventDefault();
  if(state.busy||$("generate").disabled)return;
  state.busy=true;formError="";updateReady();
  try{
    const data={model:$("model").value,mode:state.mode,prompt:$("prompt").value,
      size:$("size").value,frames:Number($("frames").value),steps:Number($("steps").value),
      seed:Number($("seed").value),offload:$("offload").checked};
    if(state.mode==="image"){
      const file=$("image").files[0];
      if(!file)throw new Error("Choose a reference image.");
      data.image=await readImage(file);
    }
    const job=await api("/api/jobs",data);
    state.selected=job.id;
    state.jobs=[job,...state.jobs.filter(item=>item.id!==job.id)];
    renderJobs();updatePreview();loadLog();
  }catch(error){formError=error.message;}
  finally{state.busy=false;updateReady();refresh();}
});
$("cancel").addEventListener("click",async ()=>{
  const id=state.selected;if(!id)return;
  $("cancel").disabled=true;
  try{
    const job=await api("/api/jobs/"+id+"/cancel",{});
    state.jobs=state.jobs.map(item=>item.id===id?job:item);
    renderJobs();updatePreview();
  }catch(error){put("previewDescription",error.message);}
  finally{refresh();}
});
$("reuse").addEventListener("click",()=>{
  const job=state.jobs.find(item=>item.id===state.selected);
  if(!job)return;
  setMode(job.mode);
  $("model").value=job.model;populateSizes();
  $("size").value=job.size;$("frames").value=String(job.frames);
  $("steps").value=job.steps;$("seed").value=job.seed;$("offload").checked=job.offload;
  $("prompt").value=job.prompt;$("prompt").dispatchEvent(new Event("input"));
  if(job.mode==="image"){
    $("image").value="";$("image").dispatchEvent(new Event("change"));
    formError="Choose the original reference image to reproduce this job.";updateReady();
  }
  $("generateForm").scrollIntoView({behavior:"smooth"});
  $("prompt").focus({preventScroll:true});
});
$("preflight").addEventListener("click",async()=>{
  const button=$("preflight"),out=$("preflightResult");
  button.disabled=true;out.hidden=false;out.textContent="Checking the configured Python environment and CUDA…";
  try{
    const r=await api("/api/preflight");
    const runtime=r.runtime;
    const details=runtime?["Python "+runtime.python,"PyTorch "+runtime.torch,"CUDA "+(runtime.cudaReady?"ready":"not available"),"CUDA build "+(runtime.cudaVersion||"none"),"FlashAttention "+(runtime.flashAttention?"detected":"not detected")]:[r.runtimeError||"Python probe unavailable"];
    details.push(r.engine?"Wan source detected":"Wan source missing",r.gpus.length+" NVIDIA GPU(s) detected",Object.values(r.models).filter(Boolean).length+" checkpoint folder(s) found");
    out.textContent=details.join(" · ");
  }catch(error){out.textContent="Preflight unavailable: "+error.message;}
  finally{button.disabled=false;}
});
$("refresh").addEventListener("click",()=>refresh());
populateModels();
refresh();
setInterval(refresh,3000);
