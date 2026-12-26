"""Narration engines and measured cue timing. Each cue is independently synthesized,
then assembled as PCM; timestamps measure actual samples, not estimated words."""
import re
import shutil
import subprocess
import wave
from pathlib import Path
from . import config

RATE=44100
GAP=0.12
TAIL=0.45

def caption_chunks(text):
    text=" ".join(text.replace("\x00"," ").split())
    out=[]
    for sentence in re.split(r"(?<=[.!?;])\s+",text):
        words=sentence.split()
        chunk=[]
        for word in words:
            if chunk and (len(chunk)>=13 or len(" ".join(chunk+[word]))>84):
                out.append(" ".join(chunk)); chunk=[]
            chunk.append(word)
        if chunk: out.append(" ".join(chunk))
    if not out: raise ValueError("Narration cannot be empty")
    return out

def command(args,cwd,timeout=180):
    p=subprocess.run(args,cwd=cwd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout)
    if p.returncode: raise RuntimeError(f"{Path(args[0]).name} failed: {p.stderr.decode(errors='replace')[-500:]}")
    return p

def ready_piper():
    return bool(shutil.which("piper") and config.PIPER_MODEL and Path(config.PIPER_MODEL).is_file() and Path(str(config.PIPER_MODEL)+".json").is_file())

def voice_options():
    return {"flite":bool(shutil.which("ffmpeg")),"piper":ready_piper()}

def synthesize(text, directory, stem, engine="flite"):
    if engine not in {"flite","piper"}: raise ValueError("Unknown narration engine")
    if engine=="piper" and not ready_piper(): raise RuntimeError("Piper requires a configured local .onnx model and .onnx.json config")
    directory=directory.resolve()
    pcm=directory/f"{stem}-voice.wav"
    cues=[]; position=0
    with wave.open(str(pcm),"wb") as full:
        full.setnchannels(1);full.setsampwidth(2);full.setframerate(RATE)
        for i,chunk in enumerate(caption_chunks(text)):
            prefix=f"{stem}-cue{i:03d}"
            txt=directory/(prefix+".txt");raw=directory/(prefix+"-raw.wav");clean=directory/(prefix+".wav")
            txt.write_text(chunk,encoding="utf-8")
            if engine=="flite":
                command(["ffmpeg","-v","error","-y","-f","lavfi","-i",f"flite=textfile={txt.name}:voice=slt",raw.name],directory)
            else:
                command(["piper","-m",str(Path(config.PIPER_MODEL).resolve()),"-f",str(raw),"--",chunk],directory)
            command(["ffmpeg","-v","error","-y","-i",raw.name,"-ar",str(RATE),"-ac","1","-c:a","pcm_s16le",clean.name],directory)
            with wave.open(str(clean),"rb") as wav:
                n=wav.getnframes(); payload=wav.readframes(n)
            if n<=0: raise RuntimeError("Voice engine produced empty audio")
            start=position/RATE
            full.writeframes(payload);position+=n
            cues.append({"text":chunk,"start":start,"end":position/RATE})
            silence=round(RATE*GAP);full.writeframes(b"\0"*(silence*2));position+=silence
            for file in (txt,raw,clean): file.unlink(missing_ok=True)
        tail=round(RATE*TAIL); full.writeframes(b"\0"*(tail*2));position+=tail
    final=directory/f"{stem}.wav"
    command(["ffmpeg","-v","error","-y","-i",pcm.name,"-af","loudnorm=I=-16:TP=-1.5:LRA=11","-ar",str(RATE),"-ac","1","-c:a","pcm_s16le",final.name],directory)
    pcm.unlink()
    with wave.open(str(final),"rb") as wav: actual=wav.getnframes()/wav.getframerate()
    if abs(actual-position/RATE)>0.12: raise RuntimeError("Unexpected narration duration drift")
    return {"path":final,"seconds":actual,"cues":cues,"engine":engine,"timing":"measured synthesized cue boundaries"}
