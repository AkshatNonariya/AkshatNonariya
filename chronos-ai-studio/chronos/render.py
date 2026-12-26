"""Original motion graphics, optional Blender/Wan scene rendering, measured narration and MP4 exports."""
import json
import math
import shutil
import subprocess
import textwrap
import uuid
import zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from .voice import synthesize
from .animation import choose_engine, blender_clip, wan_clip

def run(args, cwd, timeout=300):
    result=subprocess.run(args,cwd=cwd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"{args[0]} exited {result.returncode}: {result.stderr[-1500:]}")
    return result.stdout

def probe(path):
    data=json.loads(run(["ffprobe","-v","error","-show_format","-show_streams","-of","json",str(path.resolve())],path.parent))
    return {"seconds":float(data["format"]["duration"]),"streams":[s["codec_type"] for s in data["streams"]],
        "width":next((s.get("width") for s in data["streams"] if s["codec_type"]=="video"),None),
        "height":next((s.get("height") for s in data["streams"] if s["codec_type"]=="video"),None)}

def font(size,bold=False):
    options=[f"/usr/share/fonts/truetype/dejavu/DejaVuSans{'-Bold' if bold else ''}.ttf",
      f"/usr/share/fonts/truetype/liberation2/LiberationSans-{'Bold' if bold else 'Regular'}.ttf"]
    for p in options:
        if Path(p).exists(): return ImageFont.truetype(p,size)
    return ImageFont.load_default(size)

def lines(draw,text,f,maxwidth):
    out=[]; line=""
    for w in text.split():
        if draw.textlength(w,font=f)>maxwidth:
            w=w[:30]+"…"
        attempt=(line+" "+w).strip()
        if line and draw.textlength(attempt,font=f)>maxwidth:
            out.append(line); line=w
        else: line=attempt
    if line: out.append(line)
    return out

def graphic(path, title, topic, mode, index, total, thumbnail=False, user_image=None):
    w,h=1280,720
    img=Image.new("RGB",(w,h),"#081221")
    dr=ImageDraw.Draw(img)
    for y in range(h):
        t=y/h
        dr.line((0,y,w,y),fill=(int(8+9*t),int(18+12*t),int(33+24*t)))
    teal="#68f3d1"; subtle="#234253"; white="#f0f6fc"; muted="#9baebd"
    for x in range(0,w,64): dr.line((x,0,x,h),fill="#142738",width=1)
    for y in range(0,h,64): dr.line((0,y,w,y),fill="#142738",width=1)
    if mode=="cinematic":
        for r in range(270,15,-14):
            dr.ellipse((975-r,352-r,975+r,352+r),outline=(21+int(r/16),68+int(r/6),85+int(r/8)),width=3)
        dr.ellipse((869,244,1081,456),fill="#17485c",outline=teal,width=4)
        dr.arc((765,292,1185,411),0,360,fill=teal,width=4)
        dr.line((975,80,975,624),fill="#37576a",width=2)
    else:
        centers=[(904,195),(1094,350),(904,505)]
        for x,y in centers:
            dr.line((x,y,975,350),fill="#42748a",width=4)
            dr.ellipse((x-61,y-61,x+61,y+61),fill="#123446",outline=teal,width=3)
            dr.ellipse((x-15,y-15,x+15,y+15),fill=teal)
        dr.ellipse((923,298,1027,402),fill="#246d75",outline=white,width=4)
    if user_image and Path(user_image).is_file():
        with Image.open(user_image) as raw:
            asset=raw.convert("RGB"); asset.thumbnail((420,420))
            img.paste(asset,(975-asset.width//2,350-asset.height//2))
    dr.rounded_rectangle((64,82,730,636),radius=28,fill="#0a1928",outline="#2d4c5d",width=2)
    dr.rectangle((94,114,144,121),fill=teal)
    dr.text((94,144),"CHRONOS / "+("STUDIO" if thumbnail else f"SCENE {index:02d}"),font=font(22,True),fill=teal)
    tf=font(54 if thumbnail else 48,True)
    tl=lines(dr,title,tf,570)
    if len(tl)>4: tl=tl[:4]; tl[-1]=tl[-1][:24]+"…"
    for j,line in enumerate(tl): dr.text((94,204+j*61),line,font=tf,fill=white)
    for j,line in enumerate(lines(dr,topic,font(25),570)[:2]): dr.text((94,483+j*34),line,font=font(25),fill=muted)
    if not thumbnail:
        dr.text((94,570),mode.upper()+"  /  "+str(index)+" OF "+str(total),font=font(18,True),fill=teal)
        dr.rectangle((94,605,675,609),fill=subtle); dr.rectangle((94,605,94+int(581*index/total),609),fill=teal)
    img.save(path)

def timestamp(seconds):
    ms=round(seconds*1000); return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"

def captions(narration,start,duration,counter):
    chunks=textwrap.wrap(narration,width=75,break_long_words=False) or [narration]
    n=sum(len(x.split()) for x in chunks); elapsed=start; out=[]
    for j,c in enumerate(chunks):
        end=start+duration if j==len(chunks)-1 else elapsed+duration*len(c.split())/max(n,1)
        counter+=1; out.append(f"{counter}\n{timestamp(elapsed)} --> {timestamp(end)}\n{c}\n")
        elapsed=end
    return out,counter

def render(project, directory):
    directory.mkdir(parents=True,exist_ok=True)
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError("FFmpeg and ffprobe are required")
    board=project["storyboard"]; brief=project["brief"]
    clips=[]; cue=[]; chapters=[]; manifest=[]; elapsed=0; i_cue=0
    width,height=(640,360) if brief["preview"] else (1280,720)
    fps=24
    for i,s in enumerate(board,1):
        stem=f"scene{i:02}"
        narration=s["narration"].replace("\x00"," ")
        (directory/f"{stem}.txt").write_text(narration,encoding="utf-8")
        voice=synthesize(narration,directory,stem,brief.get("voice_engine","flite"))
        dur=voice["seconds"]
        frames=math.ceil(dur*fps); clip=f"{stem}.mp4"
        engine=choose_engine(brief.get("visual_engine","motion"),s["mode"])
        user_image=directory/"reference.png" if s["mode"]=="cinematic" and engine=="motion" else None
        graphic(directory/f"{stem}.png",s["title"],brief["topic"],s["mode"],i,len(board),user_image=user_image)
        encoding=["-c:v","libx264","-threads","2","-preset","fast","-crf","23","-pix_fmt","yuv420p","-c:a","aac","-b:a","112k","-ar","44100","-ac","1"]
        visual_meta={"engine":"motion"}
        if engine=="motion":
            motion="zoompan=z='min(zoom+0.00025,1.05)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d="+str(frames)+f":s={width}x{height}:fps={fps}"
            run(["ffmpeg","-v","error","-y","-i",f"{stem}.png","-i",f"{stem}.wav","-vf",motion,
                "-t",f"{frames/fps:.5f}",*encoding,"-shortest",clip],directory)
        else:
            if engine=="blender":
                broll,visual_meta=blender_clip(directory,stem,s["title"],brief["topic"],brief["preview"])
            elif engine=="wan":
                broll,visual_meta=wan_clip(directory,stem,s["title"],brief["topic"],s["visual"])
            else: raise ValueError("Unknown engine")
            # Fit the original/generated visual into a right-hand cinematic viewport.
            # The title and topic remain readable in the typographic card at left.
            vw=round(width*0.36/2)*2;vh=round(vw*9/16/2)*2
            x=round(width*0.60/2)*2;y=round((height-vh)/2/2)*2
            vf=f"[0:v]scale={width}:{height},setsar=1[base];[1:v]fps={fps},scale={vw}:{vh}:force_original_aspect_ratio=increase,crop={vw}:{vh},setsar=1[b];[base][b]overlay={x}:{y}:shortest=1[v]"
            run(["ffmpeg","-v","error","-y","-filter_complex_threads","1","-loop","1","-framerate",str(fps),"-i",f"{stem}.png",
                "-stream_loop","-1","-i",str(broll),"-i",f"{stem}.wav","-filter_complex",vf,"-map","[v]","-map","2:a:0",
                "-t",f"{frames/fps:.5f}",*encoding,"-shortest",clip],directory)
        real=probe(directory/clip)["seconds"]
        for span in voice["cues"]:
            i_cue+=1
            cue.append(f"{i_cue}\n{timestamp(elapsed+span['start'])} --> {timestamp(elapsed+span['end'])}\n{span['text']}\n")
        chapters.append({"start":round(elapsed,3),"title":s["title"],"source_ids":s["source_ids"]})
        manifest.append({"scene":i,"title":s["title"],"start":round(elapsed,3),"seconds":round(real,3),"visual":visual_meta,
                         "voice":voice["engine"],"caption_timing":voice["timing"],"caption_count":len(voice["cues"])})
        elapsed+=real; clips.append(f"file '{clip}'")
    (directory/"concat.txt").write_text("\n".join(clips)+"\n")
    run(["ffmpeg","-v","error","-y","-f","concat","-safe","1","-i","concat.txt","-c","copy","-movflags","+faststart","video.mp4"],directory)
    srt="\n".join(cue)
    (directory/"captions.srt").write_text(srt,encoding="utf-8")
    import re
    vtt=re.sub(r"(\d{2}:\d{2}:\d{2}),(\d{3})",r"\1.\2",srt)
    (directory/"captions.vtt").write_text("WEBVTT\n\n"+vtt,encoding="utf-8")
    graphic(directory/"thumbnail.png",project["packaging"]["thumbnail_text"],brief["topic"],"cinematic",1,1,True)
    metadata={**project["packaging"],"chapters":chapters,"caption_note":"Measured synthesized cue boundaries; review timing and pronunciation.","source_note":"User-supplied sources; not independently verified"}
    (directory/"metadata.json").write_text(json.dumps(metadata,indent=2,ensure_ascii=False))
    (directory/"render-manifest.json").write_text(json.dumps(manifest,indent=2,ensure_ascii=False))
    (directory/"storyboard.json").write_text(json.dumps(board,indent=2,ensure_ascii=False))
    (directory/"script.txt").write_text("\n\n".join(s["title"]+"\n"+s["narration"] for s in board),encoding="utf-8")
    # Use real source timings to produce suggested chapters and edit decision list.
    from .config import VENDOR
    import sys
    for slug, script, output in [("yt-edit","deadair.py","edit-review.json"),("yt-chapters","chapters.py","suggested-chapters.json")]:
        try:
            result=run([sys.executable,str(VENDOR/"skills"/slug/script),"captions.srt","--json"],directory)
            json.loads(result)
            (directory/output).write_text(result)
        except (RuntimeError,ValueError):
            (directory/output).write_text(json.dumps({"warning":"Upstream tool could not produce suggestions; review manually."}))
    info=probe(directory/"video.mp4")
    return {**info,"mode":"Hybrid / "+", ".join(sorted({m["visual"]["engine"] for m in manifest})), "visual_engines":sorted({m["visual"]["engine"] for m in manifest}),"voice_engine":brief.get("voice_engine","flite"),"caption_timing":"measured synthesized cue boundaries","files":["video.mp4","captions.srt","captions.vtt","thumbnail.png","metadata.json","storyboard.json","script.txt","edit-review.json","suggested-chapters.json","render-manifest.json"]}

def final_qa(project, directory):
    result=project["render"]; warnings=[]
    if not project["brief"]["preview"] and not 240<=result["seconds"]<=480:
        warnings.append(f"Actual video is {result['seconds']:.1f}s; medium target is 240–480s.")
    if project["brief"]["preview"]: warnings.append("This is a short preview, not a medium-length publish-ready video.")
    duration_ok=project["brief"]["preview"] or 240<=result["seconds"]<=480
    mandatory=duration_ok and {"video","audio"}.issubset(result["streams"]) and all((directory/p).is_file() and (directory/p).stat().st_size for p in result["files"])
    import re
    def sec(ts):
        h,m,s,ms=map(int,re.split("[:,]",ts));return h*3600+m*60+s+ms/1000
    spans=re.findall(r"([0-9]{2}:[0-9]{2}:[0-9]{2},[0-9]{3}) --> ([0-9]{2}:[0-9]{2}:[0-9]{2},[0-9]{3})",(directory/"captions.srt").read_text())
    ends=[(sec(a),sec(b)) for a,b in spans]
    captions_ok=bool(ends) and all(a<b and (i==0 or a>=ends[i-1][1]) for i,(a,b) in enumerate(ends)) and ends[-1][1]<=result["seconds"]+0.1
    mandatory=mandatory and captions_ok
    if not captions_ok:warnings.append("Caption continuity or duration check failed.")
    warnings.extend(["Imported narration cue times require listening review." if project.get("documentary_plan") else "Measured TTS cue boundaries still require listening review.","Review narration and rendered visuals.","Source claims and media usage rights require human verification."])
    return {"passed":bool(mandatory),"warnings":warnings,"actual_seconds":round(result["seconds"],2),
            "resolution":f"{result['width']}×{result['height']}","streams":result["streams"],"caption_check":captions_ok,"cue_count":len(ends),"visual_engines":result.get("visual_engines",[]),"voice_engine":result.get("voice_engine","flite")}

def export(project, directory):
    if project["status"]!="released": raise PermissionError("Final approval required")
    target=directory/"chronos-export.zip"
    temp=directory/("export-"+uuid.uuid4().hex+".tmp")
    with zipfile.ZipFile(temp,"w",zipfile.ZIP_DEFLATED) as z:
        for filename in project["render"]["files"]: z.write(directory/filename,filename)
        for key in ("brief","research","qa","approvals"):
            z.writestr(f"{key}.json",json.dumps(project[key],indent=2,ensure_ascii=False))
    temp.replace(target)
    return target
