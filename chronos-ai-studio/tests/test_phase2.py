import json
import tempfile
import unittest
import shutil
import subprocess
from pathlib import Path
import httpx
from chronos.animation import configured_graph,video_output,WanClient,choose_engine,visual_preset
from chronos.voice import caption_chunks,synthesize
from chronos.providers import Ollama
from chronos.models import Brief
from chronos.render import probe
from chronos.api import create_app
from fastapi.testclient import TestClient

class AnimationTests(unittest.TestCase):
    def setUp(self):
        self.template={"1":{"class_type":"CLIPTextEncode","inputs":{"text":"__CHRONOS_PROMPT__"}},
                       "2":{"class_type":"KSampler","inputs":{"seed":"__CHRONOS_SEED__"}},
                       "3":{"class_type":"SaveVideo","inputs":{"filename_prefix":"__CHRONOS_PREFIX__"}}}
    def test_operator_graph_substitution(self):
        prompt='{"class_type":"NotARealNode"}'
        graph=configured_graph(self.template,prompt,23,"chronos_test")
        self.assertEqual(graph["1"]["inputs"]["text"],prompt)
        self.assertEqual(graph["2"]["inputs"]["seed"],23)
        self.assertEqual(graph["3"]["inputs"]["filename_prefix"],"chronos_test")
        self.assertEqual(self.template["2"]["inputs"]["seed"],"__CHRONOS_SEED__")
        with self.assertRaises(ValueError):configured_graph({"nodes":[]},prompt,1,"test")
    def test_output_validation(self):
        def response(filename="clip.mp4",subfolder="chronos",type_="output"):
            return {"id":{"status":{"completed":True,"status_str":"success"},"outputs":{"3":{"videos":[{"filename":filename,"subfolder":subfolder,"type":type_}]}}}}
        self.assertEqual(video_output(response(),"id")["filename"],"clip.mp4")
        for invalid in [response("../evil.mp4"),response("clip.mp4","../input"),response("clip.mp4","/tmp"),response("clip.mp4",type_="input"),response("clip.png")]:
            with self.assertRaises(RuntimeError):video_output(invalid,"id")
    def test_engine_selection(self):
        self.assertEqual(choose_engine("wan","infographic"),"motion")
        self.assertEqual(choose_engine("wan","cinematic"),"wan")
        self.assertEqual(visual_preset("Orbit","solar system"),"orbit")
        self.assertEqual(visual_preset("Evidence","data analysis"),"network")
    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg required")
    def test_wan_http_contract_and_real_video_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            scratch=Path(tmp);mock=scratch/"fixture.mp4"
            subprocess.run(["ffmpeg","-v","error","-y","-f","lavfi","-i","color=c=blue:s=160x90:d=1","-c:v","libx264","-pix_fmt","yuv420p",str(mock)],check=True)
            data=mock.read_bytes(); calls=[]
            def handler(request):
                calls.append(request.url.path)
                if request.url.path=="/prompt":
                    body=json.loads(request.content)
                    self.assertEqual(body["prompt"]["1"]["inputs"]["text"],"Original abstract educational scene")
                    self.assertEqual(body["prompt"]["2"]["inputs"]["seed"],42)
                    return httpx.Response(200,json={"prompt_id":"fixture-id"})
                if request.url.path=="/history/fixture-id":
                    return httpx.Response(200,json={"fixture-id":{"status":{"completed":True},"outputs":{"3":{"videos":[{"filename":"mock.mp4","subfolder":"","type":"output"}]}}}})
                if request.url.path=="/view":
                    self.assertEqual(request.url.params["filename"],"mock.mp4")
                    return httpx.Response(200,content=data)
                return httpx.Response(404)
            client=WanClient("http://comfy.local",timeout=8,transport=httpx.MockTransport(handler))
            result,meta=client.generate(self.template,"Original abstract educational scene",scratch/"returned.mp4",seed=42,poll_interval=0)
            self.assertEqual(calls,["/prompt","/history/fixture-id","/view"])
            self.assertIn("video",probe(result)["streams"]);self.assertEqual(meta["seed"],42)

class VoiceTests(unittest.TestCase):
    def test_caption_chunks(self):
        message="One statement is here. The next statement is longer and contains many more ideas that deserve careful consideration before we decide."
        chunks=caption_chunks(message)
        self.assertEqual(" ".join(chunks),message)
        self.assertTrue(all(len(x.split())<=13 for x in chunks))
    @unittest.skipUnless(shutil.which("ffmpeg"),"FFmpeg required")
    def test_real_measured_audio(self):
        with tempfile.TemporaryDirectory() as tmp:
            result=synthesize("Verify the original source. Compare its context carefully.",Path(tmp),"test")
            self.assertEqual(len(result["cues"]),2)
            a,b=result["cues"]
            self.assertEqual(a["start"],0)
            self.assertGreater(b["start"],a["end"])
            self.assertLess(b["end"],result["seconds"])
            self.assertIn("audio",probe(result["path"])["streams"])

class OllamaTests(unittest.TestCase):
    def test_http_status_and_generation(self):
        def handler(request):
            if request.url.path=="/api/tags":return httpx.Response(200,json={"models":[{"name":"fixture:3b"}]})
            if request.url.path=="/api/chat":
                self.assertEqual(json.loads(request.content)["model"],"fixture:3b")
                return httpx.Response(200,json={"done":True,"message":{"content":'{"angle":"Verified fixture"}'}})
            return httpx.Response(404)
        model=Ollama("http://model.local","fixture:3b",httpx.MockTransport(handler))
        self.assertTrue(model.status()["model_available"])
        self.assertEqual(model.generate("Role",{"example":1}),{"angle":"Verified fixture"})
    def test_unreachable_model(self):
        def handler(request):raise httpx.ConnectError("Test failure",request=request)
        model=Ollama("http://model.local","fixture:3b",httpx.MockTransport(handler))
        self.assertFalse(model.status()["reachable"])

class Phase2ApiTests(unittest.TestCase):
    def test_settings_and_unknown_engines(self):
        with tempfile.TemporaryDirectory() as tmp:
            with TestClient(create_app(Path(tmp),"test-token")) as c:
                h={"Authorization":"Bearer test-token"}
                r=c.get("/api/settings",headers=h).json()
                self.assertTrue(r["visual_engines"]["motion"]);self.assertTrue(r["voice_engines"]["flite"])
                self.assertEqual(c.post("/api/projects",headers=h,json={"topic":"A sample","voice_engine":"unknown"}).status_code,422)
    def test_failed_render_can_revise_and_resets_approvals(self):
        with tempfile.TemporaryDirectory() as tmp:
            app=create_app(Path(tmp))
            with TestClient(app) as c:
                p=c.post("/api/projects",json={"topic":"A sample"}).json()
                store=app.state.store
                failed=store.change(p["id"],["draft"],"render_failed",{"approvals":[{"gate":"script","approved":True}],"error":"test"})
                revised=c.put(f"/api/projects/{p['id']}/brief?revision={failed['revision']}",json={"topic":"Revised sample"})
                self.assertEqual(revised.status_code,200)
                self.assertEqual(revised.json()["status"],"draft")
                self.assertEqual(revised.json()["approvals"],[])

    def test_unconfigured_wan_is_rejected(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            with patch("chronos.api.engine_options",return_value={"motion":True,"wan":False}):
                with TestClient(create_app(Path(tmp))) as c:
                    self.assertEqual(c.post("/api/projects",json={"topic":"A sample","visual_engine":"wan"}).status_code,422)

if __name__=="__main__":unittest.main()
