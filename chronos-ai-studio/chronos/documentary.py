"""Keyframed, full-frame documentary rendering and multitrack audio finishing.

This module is an explicit opt-in production renderer, not an automatic source
of geographic or historical claims. Approved production plans supply the map
camera, geographic overlays, cutaways, narration and licensed sound stems.
"""
from __future__ import annotations
import argparse
import json
import math
import subprocess
from functools import lru_cache
from pathlib import Path
from typing import Any
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

LAND = Path(__file__).parent / "assets" / "land_50m.json"
GOLD = (251, 209, 111)
IVORY = (247, 242, 223)
BLUE = (112, 214, 231)
RED = (224, 122, 89)
WIDE = (-58, -43, 105, 65)
COLORS = {"gold": GOLD, "blue": BLUE, "red": RED, "ivory": IVORY}

def clamp(v): return max(0., min(1., v))
def ease(v):
    v=clamp(v); return v*v*(3-2*v)
def mix(a,b,t): return a+(b-a)*t
def camera_at(a,b,t): return tuple(mix(x,y,ease(t)) for x,y in zip(a,b))

@lru_cache(maxsize=128)
def face(n:int, serif:bool=False, bold:bool=False):
    f = "DejaVuSerif" if serif else "DejaVuSans"
    if bold: f += "-Bold"
    p=Path("/usr/share/fonts/truetype/dejavu")/(f+".ttf")
    return ImageFont.truetype(str(p),n) if p.exists() else ImageFont.load_default(size=n)

def project(lonlat, bounds, size):
    x,y=lonlat; west,south,east,north=bounds
    return ((x-west)/(east-west)*size[0],(north-y)/(north-south)*size[1])

def bbox_for(center,span,aspect=16/9):
    x,y=center; h=span/aspect
    return (x-span/2,y-h/2,x+span/2,y+h/2)

def noise(rng,size,grid):
    # Smooth seeded procedural texture; deliberately not claimed as measured elevation.
    w,h=size
    small=Image.fromarray(rng.integers(0,256,size=(max(2,round(grid*h/w)),grid),dtype=np.uint8))
    return np.asarray(small.resize(size,Image.Resampling.BICUBIC),dtype=np.float32)/255-.5

class Atlas:
    def __init__(self,bounds,size=(3000,1688),seed=291):
        self.bounds=tuple(bounds); self.size=size
        self.background=self._make(seed)
    def _make(self,seed):
        w,h=self.size; rng=np.random.default_rng(seed)
        mask=Image.new("L",self.size,0); d=ImageDraw.Draw(mask)
        polygons=json.loads(LAND.read_text())["polygons"]
        for rings in polygons:
            if len(rings[0])<4: continue
            p=[project(q,self.bounds,self.size) for q in rings[0]]
            if max(x for x,y in p)<0 or min(x for x,y in p)>w or max(y for x,y in p)<0 or min(y for x,y in p)>h:continue
            d.polygon(p,fill=255)
            for hole in rings[1:]: d.polygon([project(q,self.bounds,self.size) for q in hole],fill=0)
        land=np.asarray(mask,dtype=np.float32)/255
        near=np.asarray(mask.filter(ImageFilter.GaussianBlur(13)),dtype=np.float32)/255
        near2=np.asarray(mask.filter(ImageFilter.GaussianBlur(52)),dtype=np.float32)/255
        low=noise(rng,self.size,17); mid=noise(rng,self.size,70)
        high=noise(rng,self.size,230); fine=noise(rng,self.size,700)
        west,south,east,north=self.bounds
        x=np.linspace(west,east,w,dtype=np.float32)[None,:]; y=np.linspace(north,south,h,dtype=np.float32)[:,None]
        # Regional climatic palette, simulated shaded relief (not real elevation).
        def patch(cx,cy,sx,sy):return np.exp(-(((x-cx)/sx)**2+((y-cy)/sy)**2))
        arid=np.clip(.93*patch(13,24,30,14)+.74*patch(47,24,24,14)+.58*patch(19,-24,15,9)+.46*patch(65,28,24,9)+low*.22,0,1)
        moist=np.clip(.65*patch(18,2,24,14)+.42*patch(15,48,28,13)+.53*patch(76,18,20,16),0,1)
        # Directional relief lighting from multiscale synthesized texture.
        field=low*.9+mid*.50+high*.28+fine*.10
        gy,gx=np.gradient(field)
        shade=np.clip((-gx-gy)*66,-.36,.36)
        texture=low*23+mid*28+high*20+fine*8+shade*43
        base=np.empty((h,w,3),dtype=np.float32)
        sea=np.stack([13+near2*25+near*25+low*9,43+near2*44+near*38+low*14,63+near2*47+near*28+low*16],axis=-1)
        for i,(g,a,m) in enumerate([(96,195,54),(119,161,105),(87,110,72)]):
            base[:,:,i]=(g+(a-g)*arid+(m-g)*moist*(1-arid))+texture
        # Natural light coastline and atmospheric grading.
        edge=np.maximum(0,land-near)*.9
        base[:,:,0]+=edge*28;base[:,:,1]+=edge*25;base[:,:,2]+=edge*16
        final=np.clip(sea*(1-land[:,:,None])+base*land[:,:,None],0,255).astype(np.uint8)
        return Image.fromarray(final,"RGB")
    def view(self,bounds,size):
        x1,y1=project((bounds[0],bounds[3]),self.bounds,self.size)
        x2,y2=project((bounds[2],bounds[1]),self.bounds,self.size)
        if x1<-.2 or y1<-.2 or x2>self.size[0]+.2 or y2>self.size[1]+.2:
            raise ValueError("camera is outside the atlas")
        return self.background.transform(size,Image.Transform.EXTENT,(x1,y1,x2,y2),Image.Resampling.BICUBIC)

def progressive_path(points,progress):
    """Return a distance-proportional partial path and moving marker location."""
    if len(points)<2:raise ValueError("route needs 2+ points")
    lengths=[math.dist(a,b) for a,b in zip(points,points[1:])]
    remaining=sum(lengths)*clamp(progress); drawn=[points[0]]
    for a,b,d in zip(points,points[1:],lengths):
        if remaining>=d: drawn.append(b);remaining-=d
        else:
            k=remaining/d if d else 0;drawn.append(tuple(mix(x,y,k) for x,y in zip(a,b)));break
    return drawn,drawn[-1]

def vessel(draw, head, heading, color, scale=1., phase=0.):
    """An animated, direction-aware ship silhouette and two wake trails."""
    x,y=head; dx,dy=heading
    length=max(math.hypot(dx,dy),.001);dx/=length;dy/=length
    px,py=-dy,dx
    def pt(a,b):return (x+(dx*a+px*b)*scale,y+(dy*a+py*b)*scale)
    # Flowing wake dashes; modulated with time, independent of route reveal.
    for i in range(3):
        lead=12+i*8+(phase%1)*7
        for sign in (-1,1):
            draw.line([pt(-lead,sign*(4+i*2)),pt(-lead-5,sign*(7+i*2))],fill=(195,232,236,max(30,175-i*42)),width=max(1,round(1.4*scale)))
    body=[pt(14,0),pt(6,5),pt(-9,5),pt(-13,3),pt(-13,-3),pt(-9,-5),pt(6,-5)]
    draw.polygon(body,fill=(*IVORY,255),outline=(11,29,38,255),width=max(1,round(1.5*scale)))
    draw.polygon([pt(5,3.2),pt(-5,3.2),pt(-5,-3.2),pt(5,-3.2)],fill=(*color,255),outline=(12,32,36,220))
    draw.line([pt(1,-3),pt(1,3)],fill=(22,40,45,255),width=max(1,round(scale)))
    draw.ellipse([pt(-7,0)[0]-2*scale,pt(-7,0)[1]-2*scale,pt(-7,0)[0]+2*scale,pt(-7,0)[1]+2*scale],fill=(29,49,54,255))

def route_overlay(draw, points, color, progress, width, marker=True, time=0., scale=1.):
    # Muted surveyed path, then live route stroke and a bright travelling head.
    draw.line(points,fill=(*color,80),width=max(1,width//2),joint="curve")
    drawn,head=progressive_path(points,progress)
    if len(drawn)>1:
        draw.line(drawn,fill=(13,25,30,155),width=width+max(3,round(5*scale)),joint="curve")
        draw.line(drawn,fill=(*color,230),width=width,joint="curve")
        # Bright moving segments provide visible flow even at full reveal.
        for q in range(4):
            pct=(time*.09+q*.24)%1
            if .025<pct<progress:
                _,a=progressive_path(points,pct-.020)
                _,b=progressive_path(points,pct)
                draw.line([a,b],fill=(*IVORY,195),width=max(2,width//2))
    if marker and progress>0:
        _,prev=progressive_path(points,max(0,progress-.009))
        if math.dist(head,prev)<.01:prev=points[0]
        vessel(draw,head,(head[0]-prev[0],head[1]-prev[1]),color,scale*1.1,time*2)

def canal_diagram(size,p,t):
    """Original animated explanatory cutaway; deliberately not a surveyed cross section."""
    w,h=size;k=w/1280
    im=Image.new("RGBA",size,(16,35,44,255));d=ImageDraw.Draw(im)
    def pt(x,y):return (round(x*w),round(y*h))
    # Low-profile isometric terrain block, inset faces and a continuously deepening channel.
    d.polygon([pt(.09,.40),pt(.76,.22),pt(.91,.43),pt(.24,.63)],fill=(191,157,103))
    d.polygon([pt(.09,.40),pt(.24,.63),pt(.24,.76),pt(.09,.53)],fill=(91,68,52))
    d.polygon([pt(.24,.63),pt(.91,.43),pt(.91,.56),pt(.24,.76)],fill=(125,92,64))
    for i in range(1,7):
        y=i/7*.13
        d.line([pt(.24,.63+y),pt(.91,.43+y)],fill=(150,110,75),width=max(1,round(k)))
    # Two calm water bodies, a trench joining them, flowing water when dug.
    left=[pt(.09,.40),pt(.25,.358),pt(.39,.56),pt(.24,.63)]
    right=[pt(.62,.257),pt(.76,.22),pt(.91,.43),pt(.76,.47)]
    d.polygon(left,fill=(43,112,139));d.polygon(right,fill=(43,112,139))
    a=np.array(pt(.28,.477));b=np.array(pt(.77,.346));vec=b-a;norm=np.array([-vec[1],vec[0]])/np.linalg.norm(vec)
    # Excavated segment grows from shore. Dark rock bottom and raised edges.
    cut=ease(p);end=a+vec*cut;half=26*k
    def pos(q,o=0):return tuple((a+vec*q+norm*o).astype(int))
    if cut>0:
        d.polygon([pos(0,-half),pos(cut,-half),pos(cut,half),pos(0,half)],fill=(113,80,55))
        d.polygon([pos(0,-half*.55),pos(cut,-half*.55),pos(cut,half*.55),pos(0,half*.55)],fill=(46,105,128))
        d.line([pos(0,-half),pos(cut,-half)],fill=(244,206,145),width=max(1,round(2*k)))
        d.line([pos(0,half),pos(cut,half)],fill=(88,65,49),width=max(1,round(2*k)))
        for j in range(12):
            q=(j/12+t*.25)%1
            if q<cut-.035:
                d.line([pos(q,-half*.22),pos(q+.022,-half*.22)],fill=(128,214,223),width=max(1,round(2*k)))
        # Active excavation head advances with the cut, with excavation grains.
        for i in range(10):
            angle=i*2.399+t*2;rad=(i%5+1)*2.7*k
            x,y=end+np.array([math.cos(angle)*rad,math.sin(angle)*rad])
            d.ellipse((x-2*k,y-2*k,x+2*k,y+2*k),fill=(245,213,154))
    d.text(pt(.13,.29),"Mediterranean",font=face(round(22*k),False,True),fill=IVORY)
    d.text(pt(.71,.17),"Red Sea",font=face(round(22*k),False,True),fill=IVORY)
    d.text(pt(.09,.085),"THE CANAL",font=face(round(22*k),False,True),fill=GOLD)
    d.text(pt(.09,.145),"A passage through the isthmus",font=face(round(36*k),True,True),fill=IVORY)
    d.rounded_rectangle([pt(.11,.87),pt(.89,.884)],radius=max(1,round(4*k)),fill=(62,82,87))
    d.rounded_rectangle([pt(.11,.87),pt(.11+.78*cut,.884)],radius=max(1,round(4*k)),fill=GOLD)
    d.text(pt(.11,.835),"1859",font=face(round(22*k),False,True),fill=IVORY,anchor="ls")
    d.text(pt(.89,.835),"1869",font=face(round(22*k),False,True),fill=IVORY,anchor="rs")
    d.text(pt(.5,.955),"Illustrative construction schematic · not to scale",font=face(round(15*k)),fill=(160,188,196),anchor="mm")
    return im

def label(d,xy,name,scale=1,color=IVORY,kind="place",alpha=255):
    x,y=xy
    if kind=="water":
        f=face(round(20*scale),True);d.text((x,y),name,font=f,anchor="mm",fill=(*color,alpha),stroke_width=1,stroke_fill=(7,24,36,140))
    elif kind=="region":
        f=face(round(29*scale),False,True);d.text((x,y),name.upper(),font=f,anchor="mm",fill=(*color,alpha),stroke_width=2,stroke_fill=(22,32,27,125))
    else:
        r=round(4*scale);d.ellipse((x-r,y-r,x+r,y+r),fill=(*color,alpha),outline=(23,33,37,200),width=1)
        d.text((x+11*scale,y-7*scale),name,font=face(round(19*scale),False,True),fill=(*color,alpha),stroke_width=2,stroke_fill=(12,25,28,220))

def vignette(size):
    w,h=size; x=np.linspace(-1,1,w)[None,:];y=np.linspace(-1,1,h)[:,None]
    light=(np.maximum(0,(x*x+y*y)-.23)*53+np.maximum(0,(y-.4))*25)
    alpha=np.clip(light,0,110).astype(np.uint8)
    lay=Image.new("RGBA",size,(5,16,23,0));lay.putalpha(Image.fromarray(alpha));return lay

def validate_plan(plan):
    if not isinstance(plan,dict):raise ValueError("plan must be an object")
    duration=plan["duration"]; shots=plan["shots"]
    if not 1<=duration<=480 or not shots or len(shots)>100:raise ValueError("invalid duration or shot count")
    prior=0
    for s in shots:
        if abs(s["start"]-prior)>1e-6 or s["end"]<=s["start"]:raise ValueError("shots must be contiguous")
        if s["type"] not in {"map","illustration","canal_diagram"}:raise ValueError("unknown shot type")
        if s["type"]=="map":
            if s.get("atlas") not in plan["atlases"]:raise ValueError("unknown atlas")
            for key in ("camera_start","camera_end"):
                c=s[key]
                if len(c)!=3 or not all(math.isfinite(x) for x in c) or c[2]<=0:raise ValueError("bad camera")
            for r in s.get("routes",[]):
                if len(r["points"])<2 or r["end"]<=r["start"]:raise ValueError("invalid route")
                if r["color"] not in COLORS:raise ValueError("unknown route color")
        if s["type"]=="illustration" and "asset" not in s:raise ValueError("illustration needs an asset")
        prior=s["end"]
    if abs(prior-duration)>1e-6:raise ValueError("timeline duration mismatch")
    for cue in plan.get("captions",[]):
        if not 0<=cue["start"]<cue["end"]<=duration:raise ValueError("caption outside timeline")
    return plan

class Documentary:
    def __init__(self,plan,asset_root,size=(1920,1080)):
        self.plan=validate_plan(plan);self.size=size;self.scale=size[0]/1280
        self.asset_root=Path(asset_root).resolve()
        self.atlases={};self.stills={};self.vignette=vignette(size)
    def _asset(self,name):
        path=(self.asset_root/name).resolve()
        if not path.is_relative_to(self.asset_root):raise ValueError("asset escapes root")
        return path
    def _atlas(self,name):
        if name not in self.atlases:
            self.atlases[name]=Atlas(self.plan["atlases"][name],(3200,1800))
        return self.atlases[name]
    def frame(self,t):
        s=next((s for s in self.plan["shots"] if s["start"]<=t<s["end"]),self.plan["shots"][-1])
        p=clamp((t-s["start"])/(s["end"]-s["start"]));w,h=self.size;k=self.scale
        if s["type"]=="map":
            a=self._atlas(s["atlas"]);cx,cy,span=camera_at(s["camera_start"],s["camera_end"],p)
            bounds=bbox_for((cx,cy),span,w/h)
            im=a.view(bounds,self.size)
            lyr=Image.new("RGBA",self.size);d=ImageDraw.Draw(lyr)
            for r in s.get("routes",[]):
                if t<r["start"]:continue
                points=[project(q,bounds,self.size) for q in r["points"]]
                pct=ease((t-r["start"])/(r["end"]-r["start"]))
                route_overlay(d,points,COLORS[r["color"]],pct,round(r.get("width",4)*k),r.get("marker",True),t,k)
            for item in s.get("labels",[]):
                if t<item.get("appear",s["start"]):continue
                x,y=project(item["at"],bounds,self.size)
                if x<35*k or x>w-50*k or y<30*k or y>h-50*k:continue
                if s.get("headline") and t>=s.get("headline_at",s["start"]) and y>h*.69 and x<w*.77:
                    if item.get("kind")=="water": y=h*.66
                    elif item.get("kind")!="place": continue
                label(d,(x,y),item["text"],k*item.get("scale",1),COLORS[item.get("color","ivory")],item.get("kind","place"),round(255*ease((t-item.get("appear",s["start"]))/0.5)))
            for pin in s.get("pulses",[]):
                if t<pin["start"]:continue
                x,y=project(pin["at"],bounds,self.size);color=COLORS[pin.get("color","gold")]
                z=((t-pin["start"])%1.6)/1.6;r=(9+31*z)*k
                d.ellipse((x-r,y-r,x+r,y+r),outline=(*color,round(175*(1-z))),width=max(1,round(2*k)))
                d.ellipse((x-5*k,y-5*k,x+5*k,y+5*k),fill=(*color,255))
            im=Image.alpha_composite(im.convert("RGBA"),lyr)
        elif s["type"]=="canal_diagram":
            return canal_diagram(self.size,p,t).convert("RGB")
        else:
            name=s["asset"]
            if name not in self.stills:
                with Image.open(self._asset(name)) as f:self.stills[name]=ImageOps.fit(f.convert("RGB"),(2304,1296),method=Image.Resampling.LANCZOS)
            src=self.stills[name]
            iw,ih=src.size;zoom=1.025+.16*ease(p);cw=iw/zoom;ch=ih/zoom
            x=(iw-cw)*(.24+.35*p);y=(ih-ch)*.45
            im=src.transform(self.size,Image.Transform.EXTENT,(x,y,x+cw,y+ch),Image.Resampling.BICUBIC).convert("RGBA")
            dust=Image.new("RGBA",self.size);dd=ImageDraw.Draw(dust)
            for i in range(24):
                xx=(i*.173+t*.019)%1*w; yy=(.46+(i*.091)%0.40-t*.004)*h
                radius=(1.2+(i%4)*.55)*k
                alpha=int(18+14*(.5+.5*math.sin(t+i)))
                dd.ellipse((xx-radius,yy-radius,xx+radius,yy+radius),fill=(244,218,170,alpha))
            im=Image.alpha_composite(im,dust)
        im=Image.alpha_composite(im.convert("RGBA"),self.vignette)
        # Editorial type sits directly on the map, never in a slide-card.
        lyr=Image.new("RGBA",self.size);d=ImageDraw.Draw(lyr)
        margin=round(53*k)
        if s.get("headline"):
            show=s.get("headline_at",s["start"])
            if t>=show:
                a=round(255*ease((t-show)/.75))
                x,y=margin,round(h*.78)
                d.text((x,y),s["headline"],font=face(round(min(42,700/max(1,len(s["headline"]))*2.0)*k),True,True),fill=(*IVORY,a),stroke_width=2,stroke_fill=(8,20,25,a),anchor="ls")
                if s.get("subhead"):
                    d.text((x,y+round(29*k)),s["subhead"],font=face(round(19*k)),fill=(*GOLD,a),stroke_width=1,stroke_fill=(8,20,25,a),anchor="ls")
        if s["type"]=="illustration":
            d.text((margin,h-margin), "Illustrative reconstruction",font=face(round(15*k)),fill=(*IVORY,200),stroke_width=1,stroke_fill=(8,20,25,180),anchor="ls")
        if s.get("tag"):
            d.text((margin,margin),s["tag"],font=face(round(15*k),False,True),fill=(*IVORY,230),stroke_width=1,stroke_fill=(8,20,25,190))
        im=Image.alpha_composite(im,lyr)
        # Short cinematic fades at the start/end only; cuts preserve motion/tempo.
        exposure=min(1.,t/.45,(self.plan["duration"]-t)/.65)
        if exposure<1:im=Image.blend(Image.new("RGBA",self.size,(4,12,18,255)),im,clamp(exposure))
        return im.convert("RGB")

def _ff(args):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    if p.returncode:raise RuntimeError(p.stderr[-1800:])
    return p.stdout

VOICE_EQ="highpass=f=110:p=2,equalizer=f=180:t=q:w=1.0:g=-3.5,equalizer=f=330:t=q:w=1.1:g=-2.5,equalizer=f=2800:t=q:w=0.9:g=2.8,equalizer=f=4800:t=q:w=1.1:g=1.2"

def mix_audio(narration,score,effects,out,duration):
    """Voice-first master: centered EQ/compression, bass-controlled beds and dual ducking."""
    args=["ffmpeg","-v","error","-y","-i",str(narration),"-i",str(score),"-i",str(effects)]
    f=(
        "[0:a]aformat=channel_layouts=mono,"+VOICE_EQ+",acompressor=threshold=0.12:ratio=2.5:attack=9:release=160,loudnorm=I=-17:LRA=7:TP=-2,aresample=48000,aformat=channel_layouts=stereo,apad,asplit=3[voice][key1][key2];"
        "[1:a]highpass=f=100:p=2,equalizer=f=160:t=q:w=0.8:g=-4,equalizer=f=2500:t=q:w=0.7:g=-2.5,loudnorm=I=-33:LRA=8:TP=-6,aresample=48000,aformat=channel_layouts=stereo,apad[music];"
        "[music][key1]sidechaincompress=threshold=0.045:ratio=6:attack=12:release=390[duck];"
        "[2:a]highpass=f=105:p=2,equalizer=f=220:t=q:w=0.9:g=-3,loudnorm=I=-37:LRA=10:TP=-7,aresample=48000,aformat=channel_layouts=stereo,apad[fx];"
        "[fx][key2]sidechaincompress=threshold=0.050:ratio=4:attack=15:release=300[duckfx];"
        "[voice][duck][duckfx]amix=inputs=3:duration=longest:normalize=0,alimiter=limit=0.89:level=0,afade=t=out:st="+str(max(0,duration-.45))+":d=0.45,loudnorm=I=-16:LRA=7:TP=-1.5,aresample=48000[out]"
    )
    _ff(args+["-filter_complex_threads","2","-filter_complex",f,"-map","[out]","-t",str(duration),"-c:a","pcm_s16le",str(out)])

def render_video(plan,assets,output,narration,score,effects,size=(1920,1080),fps=24):
    output=Path(output).resolve();output.parent.mkdir(parents=True,exist_ok=True)
    d=Documentary(plan,assets,size);duration=plan["duration"];w,h=size
    temp=output.with_suffix(".silent.mp4");mixpath=output.with_suffix(".mix.wav")
    mix_audio(narration,score,effects,mixpath,duration)
    proc=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","rgb24","-s",f"{w}x{h}","-r",str(fps),"-i","-","-an","-c:v","libx264","-threads","4","-preset","fast","-crf","19","-pix_fmt","yuv420p",str(temp)],stdin=subprocess.PIPE,stderr=subprocess.PIPE)
    try:
        for i in range(round(duration*fps)):proc.stdin.write(d.frame(i/fps).tobytes())
        proc.stdin.close();err=proc.stderr.read();proc.stderr.close();code=proc.wait()
        if code:raise RuntimeError(err.decode(errors="replace")[-1800:])
    except BaseException:
        proc.kill();proc.wait();
        if proc.stdin and not proc.stdin.closed:proc.stdin.close()
        if proc.stderr and not proc.stderr.closed:proc.stderr.close()
        raise
    _ff(["ffmpeg","-v","error","-y","-i",str(temp),"-i",str(mixpath),"-map","0:v","-map","1:a","-c:v","copy","-c:a","aac","-b:a","192k","-t",str(duration),"-movflags","+faststart",str(output)])
    temp.unlink()
    return output

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("plan",type=Path);p.add_argument("--assets",type=Path,required=True);p.add_argument("--narration",type=Path,required=True);p.add_argument("--score",type=Path,required=True);p.add_argument("--effects",type=Path,required=True);p.add_argument("--output",type=Path,required=True);p.add_argument("--preview",action="store_true")
    a=p.parse_args()
    plan=json.loads(a.plan.read_text())
    render_video(plan,a.assets,a.output,a.narration,a.score,a.effects,(1280,720) if a.preview else (1920,1080))
if __name__=="__main__":main()
