"""Import independently authored documentary timelines into the existing review gates."""
import io
import json
import math
import re
import tempfile
import wave
import zipfile
from pathlib import Path
from PIL import Image, ImageOps
from .documentary import Documentary, render_video, validate_plan, bbox_for, COLORS
from .models import Brief
from .store import stamp
from .render import probe, timestamp

MAX_BYTES=90*1024*1024
STEMS=("narration.wav","score.wav","effects.wav")
SAFE_IMAGE=re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.png\Z")

def validate_import(plan):
    """Reject malformed, huge, non-local, or out-of-atlas timeline data."""
    validate_plan(plan)
    if not isinstance(plan.get("title"),str) or not 3<=len(plan["title"])<=180:
        raise ValueError("title required")
    if not plan.get("captions") or len(plan["captions"])>1000:
        raise ValueError("A reviewed narration transcript is required")
    if len(plan["atlases"])>12:raise ValueError("too many atlases")
    for bounds in plan["atlases"].values():
        if len(bounds)!=4 or not all(isinstance(x,(float,int)) and math.isfinite(x) for x in bounds):
            raise ValueError("invalid atlas bounds")
        a,b,c,d=bounds
        if not -58<=a<c<=105 or not -43<=b<d<=65:raise ValueError("atlas exceeds bundled geographic extent")
    previous=0
    for cue in plan["captions"]:
        if cue["start"]<previous or not isinstance(cue["text"],str) or not 1<=len(cue["text"])<=500:
            raise ValueError("caption overlap or text length")
        previous=cue["end"]
    for shot in plan["shots"]:
        for key in ("headline","subhead","tag"):
            if key in shot and (not isinstance(shot[key],str) or len(shot[key])>120):raise ValueError("invalid overlay text")
        if shot["type"]=="canal_diagram":continue
        if shot["type"]=="illustration":
            if not SAFE_IMAGE.fullmatch(shot["asset"]):raise ValueError("Only local, safe PNG asset names are allowed")
            continue
        bounds=plan["atlases"][shot["atlas"]]
        for key in ("camera_start","camera_end"):
            b=bbox_for(shot[key][:2],shot[key][2])
            if not (bounds[0]<=b[0]<b[2]<=bounds[2] and bounds[1]<=b[1]<b[3]<=bounds[3]):
                raise ValueError("camera outside atlas")
        if len(shot.get("routes",[]))>12 or len(shot.get("labels",[]))>40 or len(shot.get("pulses",[]))>20:
            raise ValueError("too many overlay objects")
        for r in shot.get("routes",[]):
            if len(r["points"])>1000 or not 1<=r.get("width",4)<=12:raise ValueError("invalid route complexity")
            for point in r["points"]:
                if len(point)!=2 or not all(isinstance(x,(int,float)) and math.isfinite(x) for x in point):raise ValueError("invalid route point")
        for obj in shot.get("labels",[])+shot.get("pulses",[]):
            if len(obj["at"])!=2 or not all(isinstance(x,(int,float)) and math.isfinite(x) for x in obj["at"]):raise ValueError("invalid overlay point")
            if obj.get("color","ivory") not in COLORS:raise ValueError("unknown overlay color")
            if "text" in obj and (not isinstance(obj["text"],str) or len(obj["text"])>80 or not .5<=obj.get("scale",1)<=2):
                raise ValueError("invalid label")
    return plan

def import_bundle(store,bundle_path):
    """Read only allowlisted root members; never extract arbitrary zip paths."""
    with tempfile.TemporaryDirectory(dir=store.root) as staging:
        staging=Path(staging)
        with zipfile.ZipFile(bundle_path) as z:
            infos=z.infolist()
            names=[i.filename for i in infos]
            if len(names)>30 or len(set(names))!=len(names) or sum(i.file_size for i in infos)>MAX_BYTES:
                raise ValueError("bundle too large or duplicate members")
            if "plan.json" not in names or z.getinfo("plan.json").file_size>512_000:
                raise ValueError("plan.json missing or oversized")
            plan=validate_import(json.loads(z.read("plan.json")))
            images={s["asset"] for s in plan["shots"] if s["type"]=="illustration"}
            allowed={"plan.json",*STEMS,*images}
            if set(names)!=allowed:raise ValueError("unexpected or missing bundle members")
            for audio in STEMS:
                raw=z.read(audio)
                with wave.open(io.BytesIO(raw),"rb") as f:
                    if f.getnchannels() not in (1,2) or f.getsampwidth()!=2 or not 8000<=f.getframerate()<=48000 or abs(f.getnframes()/f.getframerate()-plan["duration"])>1:
                        raise ValueError("stems must be PCM16 WAV, within one second of timeline duration")
                (staging/audio).write_bytes(raw)
            for name in images:
                if z.getinfo(name).file_size>15*1024*1024:raise ValueError("image too large")
                with Image.open(io.BytesIO(z.read(name))) as f:
                    if f.format!="PNG" or f.width*f.height>20_000_000:raise ValueError("invalid PNG")
                    f.load()
                    im=ImageOps.exif_transpose(f).convert("RGB")
                    im.thumbnail((2560,1440));im.save(staging/name)
        sources=[{"label":str(s["label"])[:160],"url":s.get("url"),"note":"Imported documentary evidence; review before approval."} for s in plan.get("sources",[])][:12]
        brief=Brief(topic=plan["title"],preview=plan["duration"]<240,minutes=max(4,min(8,math.ceil(plan["duration"]/60))),sources=sources).model_dump(mode="json")
        p=store.create(brief);directory=store.directory(p["id"])/"documentary-assets";directory.mkdir()
        for f in staging.iterdir():f.replace(directory/f.name)
        transcript=" ".join(x["text"] for x in plan["captions"])
        board=[{"title":s.get("headline",s["type"]),"mode":s["type"],"visual":s["type"],"estimated_seconds":round(s["end"]-s["start"],2),"narration":" ".join(c["text"] for c in plan["captions"] if s["start"]<=c["start"]<s["end"]),"source_ids":list(range(1,len(sources)+1))} for s in plan["shots"]]
        return store.change(p["id"],["draft"],"awaiting_script_approval",{
            "documentary_plan":plan,"plan":{"target_seconds":plan["duration"]},
            "research":{"sources":sources},"script":{"provider":"Imported, editor-authored timeline","word_count":len(transcript.split())},
            "storyboard":board,"packaging":{"title":plan["title"],"thumbnail_text":plan["title"],"description":"\n".join(plan.get("media_notes",[])),"hook":{"score":0},"title_lint":{"score":0}},
            "preflight":{"warnings":["Imported timeline and media; editorial and rights approval required."],"estimated_narration_seconds":plan["duration"]},
            "agents":[{"name":"Documentary Import","state":"done","started":stamp(),"finished":stamp()}]
        },p["revision"])

def render_project(project,directory, size=(1280,720)):
    plan=project["documentary_plan"];validate_import(plan);assets=directory/"documentary-assets"
    video=directory/"video.mp4"
    render_video(plan,assets,video,*(assets/s for s in STEMS),size=size)
    # Choose the middle of first shot to avoid introductory fades.
    d=Documentary(plan,assets,size)
    d.frame((plan["shots"][0]["start"]+plan["shots"][0]["end"])/2).save(directory/"thumbnail.png")
    srt="\n".join(f"{i}\n{timestamp(c['start'])} --> {timestamp(c['end'])}\n{c['text']}\n" for i,c in enumerate(plan["captions"],1))
    (directory/"captions.srt").write_text(srt,encoding="utf-8")
    (directory/"captions.vtt").write_text("WEBVTT\n\n"+re.sub(r"(\d{2}:\d{2}:\d{2}),(\d{3})",r"\1.\2",srt),encoding="utf-8")
    (directory/"script.txt").write_text("\n".join(x["text"] for x in plan["captions"]),encoding="utf-8")
    (directory/"storyboard.json").write_text(json.dumps(plan,indent=2),encoding="utf-8")
    (directory/"metadata.json").write_text(json.dumps({"title":plan["title"],"sources":plan.get("sources",[]),"media_notes":plan.get("media_notes",[]),"caption_note":"Imported cue times; verify against actual spoken words."},indent=2),encoding="utf-8")
    (directory/"render-manifest.json").write_text(json.dumps({"visual_engine":"documentary","shots":plan["shots"],"audio_buses":["narration","score","effects"],"audio_profile":"voice-first EQ, dual sidechain ducking, -16 LUFS target","source":"editor-imported timeline"},indent=2),encoding="utf-8")
    return {**probe(video),"mode":"Documentary","visual_engines":["documentary"],"voice_engine":"imported narration","caption_timing":"editor-provided","files":["video.mp4","captions.srt","captions.vtt","thumbnail.png","metadata.json","storyboard.json","script.txt","render-manifest.json"]}
