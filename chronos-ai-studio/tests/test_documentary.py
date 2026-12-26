import io
import json
import math
import struct
import tempfile
import time
import unittest
import wave
import zipfile
from pathlib import Path
from fastapi.testclient import TestClient
from chronos.documentary import Documentary, bbox_for, camera_at, progressive_path, canal_diagram, VOICE_EQ
from chronos.documentary_project import validate_import
from chronos.api import create_app

def fixture():
    return {"title":"Map rendering fixture","duration":1.0,
        "atlases":{"regional":[20,20,45,40]},
        "shots":[{"type":"map","start":0,"end":1,"atlas":"regional",
        "camera_start":[32,30,20],"camera_end":[32,30,18],
        "routes":[{"points":[[32.3,31.25],[32.55,29.97]],"color":"gold","start":0,"end":1}],
        "labels":[{"at":[31,30],"text":"Egypt","kind":"region"}]}],
        "captions":[{"start":0.05,"end":0.95,"text":"Technical fixture."}]}

def wave_fixture():
    stream=io.BytesIO()
    with wave.open(stream,"wb") as f:
        f.setparams((1,2,8000,8000,"NONE","not compressed"))
        f.writeframes(b"".join(struct.pack("<h",round(2000*math.sin(i*2*math.pi*400/8000))) for i in range(8000)))
    return stream.getvalue()

def bundle(plan=None,extra=None):
    raw=io.BytesIO()
    with zipfile.ZipFile(raw,"w",zipfile.ZIP_DEFLATED) as z:
        z.writestr("plan.json",json.dumps(plan or fixture()))
        for f in ("narration.wav","score.wav","effects.wav"):z.writestr(f,wave_fixture())
        if extra:z.writestr(extra,b"unexpected")
    return raw.getvalue()

class DocumentaryTests(unittest.TestCase):
    def test_camera(self):
        self.assertEqual(camera_at((32,30,20),(30,28,10),0),(32,30,20))
        self.assertEqual(camera_at((32,30,20),(30,28,10),1),(30,28,10))
        self.assertEqual(bbox_for((0,0),16),( -8,-4.5,8,4.5))
    def test_route_progress_is_distance_proportional(self):
        seq,point=progressive_path([(0,0),(4,0),(4,2)],.5)
        self.assertEqual(point,(3,0))
        self.assertEqual(progressive_path([(0,0),(4,0),(4,2)],1)[1],(4,2))
    def test_camera_and_captions_validation(self):
        p=fixture();p["shots"][0]["camera_end"]=[70,40,10]
        with self.assertRaises(ValueError):validate_import(p)
        p=fixture();p["captions"].append({"start":.5,"end":.99,"text":"Overlap"})
        with self.assertRaises(ValueError):validate_import(p)
    def test_frames_change(self):
        d=Documentary(fixture(),".",(320,180))
        start=d.frame(.3);end=d.frame(.7)
        self.assertEqual(start.size,(320,180))
        self.assertNotEqual(start.tobytes(),end.tobytes())
    def test_animated_construction_schematic(self):
        p=fixture()
        p["shots"]=[{"type":"canal_diagram","start":0,"end":1,"headline":"Construction"}]
        validate_import(p)
        d=Documentary(p,".",(640,360))
        self.assertNotEqual(d.frame(.15).tobytes(),d.frame(.85).tobytes())
    def test_voice_eq_reduces_rumble(self):
        import subprocess,numpy as np
        rate=48000;t=np.arange(rate)/rate
        a=(.2*np.sin(2*np.pi*110*t)+.2*np.sin(2*np.pi*2800*t)).astype("<f4")
        proc=subprocess.run(["ffmpeg","-v","error","-f","f32le","-ar",str(rate),"-ac","1","-i","-","-af",VOICE_EQ,"-f","f32le","-"],input=a.tobytes(),capture_output=True,check=True)
        b=np.frombuffer(proc.stdout,dtype="<f4")
        def ratio(x):
            x=x[4800:];spec=np.abs(np.fft.rfft(x*np.hanning(len(x))))**2;hz=np.fft.rfftfreq(len(x),1/rate)
            return 10*np.log10(spec[(hz>95)&(hz<125)].sum()/spec[(hz>2700)&(hz<2900)].sum())
        self.assertLess(ratio(b),ratio(a)-5)
    def test_import_approval_and_actual_render(self):
        with tempfile.TemporaryDirectory() as root,TestClient(create_app(Path(root),token="")) as client:
            self.assertEqual(client.post("/api/documentary/import",content=bundle(extra="../bad")).status_code,422)
            res=client.post("/api/documentary/import",content=bundle());self.assertEqual(res.status_code,201,res.text)
            p=res.json();pid=p["id"];base=f"/api/projects/{pid}"
            self.assertEqual(p["status"],"awaiting_script_approval")
            self.assertEqual(client.get(base+"/export").status_code,403)
            self.assertEqual(client.get(base+"/preview/video.mp4").status_code,404)
            res=client.post(base+"/script-decision",json={"approve":True,"revision":p["revision"]})
            self.assertEqual(res.status_code,200,res.text)
            for _ in range(120):
                p=client.get(base).json()
                if p["status"]!="rendering":break
                time.sleep(.25)
            self.assertEqual(p["status"],"awaiting_final_approval",p.get("error"))
            self.assertTrue(p["qa"]["passed"],p["qa"])
            self.assertEqual(client.get(base+"/export").status_code,403)
            self.assertEqual(client.get(base+"/preview/video.mp4").status_code,200)
            r=client.post(base+"/final-decision",json={"approve":True,"revision":p["revision"]})
            self.assertEqual(r.status_code,200,r.text)
            self.assertEqual(client.get(base+"/export").status_code,200)

if __name__=="__main__":unittest.main()
