"""Optional original Blender geometry and configured Wan/ComfyUI video adapter."""
import json,os,re,secrets,shutil,subprocess,time,urllib.parse
from pathlib import Path
import httpx
from . import config

MAX_VIDEO_BYTES=100*1024*1024
VIDEO_EXTENSIONS={".mp4",".webm",".mov",".mkv"}

def blender_available():
    return bool(shutil.which(config.BLENDER_BIN))

def wan_configured():
    return bool(config.COMFY_URL and config.COMFY_WORKFLOW and Path(config.COMFY_WORKFLOW).is_file())

def engine_options():
    return {"motion":True,"auto":True,"blender":blender_available(),"wan":wan_configured()}

def choose_engine(requested,mode):
    if requested not in {"auto","motion","blender","wan"}: raise ValueError("Invalid visual engine")
    if mode!="cinematic":return "motion"
    if requested=="auto":return "blender" if blender_available() else "motion"
    return requested

def visual_preset(title,topic):
    words=set(re.findall(r"[a-z]+",(title+" "+topic).lower()))
    if words & {"galaxy","orbit","space","planet","stars","satellite","cosmos","earth","moon","universe"}:return "orbit"
    if words & {"ai","network","technology","internet","computer","machine","evidence","claim","source","data","research"}:return "network"
    return "data"

def blender_clip(directory,stem,title,topic,preview=True):
    if not blender_available():raise RuntimeError("Blender is not installed on this worker")
    directory=directory.resolve()
    frames=8 if preview else 16
    out=directory/f"{stem}-frames";out.mkdir(exist_ok=True)
    preset=visual_preset(title,topic)
    width,height=(320,180) if preview else (480,270)
    cmd=[config.BLENDER_BIN,"-b","-t","2","--factory-startup","-P",str(config.ROOT/"chronos"/"blender_scene.py"),"--",str(out),preset,str(frames),str(width),str(height)]
    result=subprocess.run(cmd,cwd=directory,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=240,text=True,
                          env={**os.environ,"LIBGL_ALWAYS_SOFTWARE":os.environ.get("LIBGL_ALWAYS_SOFTWARE","1")})
    if result.returncode or len(list(out.glob("frame*.png")))!=frames: raise RuntimeError("Blender rendering failed: "+result.stdout[-700:])
    target=directory/f"{stem}-broll.mp4"
    from .render import run
    # Rendered keyframes form a reversible periodic camera/geometry motion.
    run(["ffmpeg","-v","error","-y","-framerate","4","-i",str(out/"frame%04d.png"),"-vf","fps=24,format=yuv420p","-c:v","libx264","-preset","fast","-crf","22","-an",target.name],directory)
    shutil.rmtree(out)
    return target,{"engine":"blender","preset":preset,"rendered_frames":frames}

def configured_graph(template,prompt,seed,prefix):
    """Replace typed sentinels only. Never interpret prompt as executable graph or path."""
    replacements={"__CHRONOS_PROMPT__":prompt,"__CHRONOS_SEED__":seed,"__CHRONOS_PREFIX__":prefix}
    seen=set()
    def walk(x):
        if isinstance(x,dict):return {k:walk(v) for k,v in x.items()}
        if isinstance(x,list):return [walk(v) for v in x]
        if isinstance(x,str) and x in replacements:seen.add(x);return replacements[x]
        return x
    graph=walk(template)
    if not isinstance(graph,dict) or not {"__CHRONOS_PROMPT__","__CHRONOS_PREFIX__"}.issubset(seen):
        raise ValueError("Workflow API JSON must contain prompt and output-prefix placeholders")
    if not graph or any(not isinstance(node,dict) or not isinstance(node.get("class_type"),str) or not isinstance(node.get("inputs"),dict) for node in graph.values()):
        raise ValueError("Use ComfyUI API-format workflow, not editor-format JSON")
    return graph

def video_output(history,prompt_id):
    job=history.get(prompt_id)
    if not job:return None
    status=job.get("status",{})
    if status.get("status_str")=="error":raise RuntimeError("ComfyUI reported workflow failure")
    if not status.get("completed",False):return None
    for node in job.get("outputs",{}).values():
        for key in ("videos","gifs","images"):
            for item in node.get(key,[]):
                name=item.get("filename","")
                sub=item.get("subfolder","")
                if (Path(name).suffix.lower() in VIDEO_EXTENSIONS and re.fullmatch(r"[A-Za-z0-9_. -]+",name)
                    and re.fullmatch(r"[A-Za-z0-9_./ -]*",sub) and not sub.startswith("/") and ".." not in sub.split("/")
                    and item.get("type")=="output"):
                    return {"filename":name,"subfolder":sub,"type":"output"}
    raise RuntimeError("ComfyUI completed without a supported output video")

class WanClient:
    def __init__(self,base=config.COMFY_URL,timeout=config.COMFY_TIMEOUT,transport=None,token=config.COMFY_TOKEN):
        u=urllib.parse.urlparse(base)
        if u.scheme not in {"http","https"} or not u.netloc or u.username or u.password or u.query or u.fragment:
            raise ValueError("Configure an HTTP(S) ComfyUI base URL without credentials or query")
        self.base=base.rstrip("/")
        self.timeout=timeout
        self.transport=transport
        self.headers={"Authorization":"Bearer "+token} if token else {}
    def generate(self,template,prompt,target,seed=None,poll_interval=2):
        seed=secrets.randbelow(2**31) if seed is None else seed
        prefix="chronos_"+secrets.token_hex(8)
        graph=configured_graph(template,prompt,seed,prefix)
        deadline=time.monotonic()+self.timeout
        with httpx.Client(timeout=min(self.timeout,60),follow_redirects=False,transport=self.transport,trust_env=False,headers=self.headers) as client:
            r=client.post(self.base+"/prompt",json={"prompt":graph})
            r.raise_for_status()
            payload=r.json()
            prompt_id=payload.get("prompt_id","")
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}",prompt_id):raise RuntimeError("Invalid ComfyUI prompt ID")
            while time.monotonic()<deadline:
                response=client.get(self.base+"/history/"+prompt_id);response.raise_for_status()
                output=video_output(response.json(),prompt_id)
                if output:break
                time.sleep(poll_interval)
            else:raise TimeoutError("ComfyUI rendering timed out")
            temp=target.with_suffix(".download")
            try:
                with client.stream("GET",self.base+"/view",params=output) as response:
                    response.raise_for_status()
                    total=0
                    with open(temp,"wb") as f:
                        for block in response.iter_bytes(65536):
                            total+=len(block)
                            if total>MAX_VIDEO_BYTES:raise RuntimeError("Generated clip exceeds 100 MB")
                            if time.monotonic()>deadline:raise TimeoutError("Video download timed out")
                            f.write(block)
                from .render import probe
                info=probe(temp)
                if "video" not in info["streams"] or not 0.1<=info["seconds"]<=60:raise RuntimeError("Invalid generated clip")
                temp.replace(target)
            finally:temp.unlink(missing_ok=True)
        return target,{"engine":"wan-comfyui","seed":seed,"prompt_id":prompt_id,"workflow":"operator-configured API graph"}

def wan_clip(directory,stem,title,topic,visual):
    if not wan_configured():raise RuntimeError("Wan requires a configured private ComfyUI server and exported API workflow")
    template=json.loads(Path(config.COMFY_WORKFLOW).read_text())
    prompt=f"Original cinematic educational B-roll for {topic}. Scene: {title}. Visual direction: {visual}. No text overlay, no logos; landscape composition, smooth slow motion."
    return WanClient().generate(template,prompt,directory/f"{stem}-broll.mp4")
