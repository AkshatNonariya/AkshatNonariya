import tempfile
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from chronos.api import create_app
from chronos.models import Brief, Decision, Source
from chronos.pipeline import Pipeline
from chronos.render import export, probe
from chronos.store import Store, Conflict, NotFound
import shutil
import zipfile
import time

class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.store=Store(Path(self.tmp.name))
        self.pipe=Pipeline(self.store)
        self.p=self.store.create(Brief(topic="Evaluate a claim",preview=True,sources=[Source(label="Example",note="Compare a claim with its original source.")]).model_dump(mode="json"))
    def tearDown(self): self.tmp.cleanup()
    def plan(self):
        self.pipe.start(self.p["id"],self.p["revision"])
        return self.pipe.plan(self.p["id"])
    def test_plan_and_provenance(self):
        p=self.plan()
        self.assertEqual(p["status"],"awaiting_script_approval")
        self.assertEqual(len(p["agents"]),6)
        self.assertEqual(p["research"]["evidence"][0]["id"],1)
        self.assertEqual(p["storyboard"][1]["source_ids"],[1])
        self.assertIn("score",p["packaging"]["title_lint"])
        self.assertIn("score",p["packaging"]["hook"])
    def test_no_render_without_approval(self):
        p=self.plan()
        with self.assertRaises(Conflict): self.pipe.produce(p["id"])
        with self.assertRaises(PermissionError): export(p,self.store.directory(p["id"]))
    def test_optimistic_approval(self):
        p=self.plan()
        with self.assertRaises(Conflict):
            self.pipe.decide_plan(p["id"],Decision(approve=True,revision=p["revision"]-1))
        p=self.pipe.decide_plan(p["id"],Decision(approve=False,revision=p["revision"]))
        self.assertEqual(p["status"],"rejected")
        self.assertFalse(p["approvals"][-1]["approved"])
        with self.assertRaises(Conflict): self.pipe.produce(p["id"])
    def test_persistence_and_path_validation(self):
        p=self.plan()
        reloaded=Store(Path(self.tmp.name)).get(p["id"])
        self.assertEqual(reloaded["status"],p["status"])
        self.assertEqual(reloaded["packaging"],p["packaging"])
        with self.assertRaises(NotFound): self.store.directory("../outside")
    def test_default_medium_and_no_unverified_claims(self):
        p=self.store.create(Brief(topic="A topic without notes").model_dump(mode="json"))
        self.pipe.start(p["id"],p["revision"]); p=self.pipe.plan(p["id"])
        self.assertEqual(p["plan"]["target_seconds"],300)
        self.assertGreater(len(p["preflight"]["warnings"]),0)
        self.assertEqual(p["script"]["provider"],"Offline draft")
    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"FFmpeg required")
    def test_real_render_and_two_gates(self):
        p=self.plan()
        p=self.pipe.decide_plan(p["id"],Decision(approve=True,revision=p["revision"]))
        p=self.pipe.produce(p["id"])
        self.assertEqual(p["status"],"awaiting_final_approval",p.get("error"))
        self.assertTrue(p["qa"]["passed"])
        directory=self.store.directory(p["id"])
        info=probe(directory/"video.mp4")
        self.assertGreater(info["seconds"],3)
        self.assertIn("audio",info["streams"]); self.assertIn("video",info["streams"])
        self.assertEqual(info["width"],640)
        with self.assertRaises(PermissionError): export(p,directory)
        p=self.pipe.decide_final(p["id"],Decision(approve=True,revision=p["revision"]))
        self.assertEqual(p["status"],"released")
        with zipfile.ZipFile(export(p,directory)) as z:
            self.assertIsNone(z.testzip())
            self.assertIn("video.mp4",z.namelist())
            self.assertIn("approvals.json",z.namelist())
            self.assertIn("captions.srt",z.namelist())
    def test_invalid_final_state(self):
        with self.assertRaises(Conflict):
            self.pipe.decide_final(self.p["id"],Decision(approve=True,revision=0))

class ModelContractTests(unittest.TestCase):
    def test_mocked_model_role_contracts(self):
        class Model:
            name="Test double"
            def __init__(self): self.calls=[]
            def generate(self,system,user):
                self.calls.append(system)
                if "research agent" in system: return {"angle":"Explore carefully","questions":["What supports it?","What is uncertain?"]}
                if "story strategy" in system: return {"hook":"What do you know?","outline":[{"title":"Start","purpose":"Hook","source_ids":[]},{"title":"Evidence","purpose":"Inspect","source_ids":[1]},{"title":"End","purpose":"Conclude","source_ids":[]}]}
                if "scriptwriter" in system: return {"scenes":[{"title":"Start","narration":"Let's ask a specific question about the evidence before we draw any conclusions.","visual":"Motion graphics","source_ids":[]},{"title":"Evidence","narration":"The supplied notes suggest we compare the original source and its surrounding context.","visual":"Diagram","source_ids":[1]},{"title":"End","narration":"Review the evidence, look for uncertainties, and decide what should be checked next.","visual":"Closing","source_ids":[]}]}
                return {"title":"Evaluate a Claim: 3 Questions","thumbnail_text":"LOOK CLOSER","description":"Draft","tags":["claim"]}
        with tempfile.TemporaryDirectory() as tmp:
            model=Model(); store=Store(Path(tmp));pipe=Pipeline(store,model)
            p=store.create(Brief(topic="Evaluate a claim",preview=True,sources=[Source(label="Evidence",note="Compare the source and context.")]).model_dump(mode="json"))
            pipe.start(p["id"],p["revision"]);p=pipe.plan(p["id"])
            self.assertEqual(p["status"],"awaiting_script_approval",p.get("error"))
            self.assertEqual(len(model.calls),4)
            self.assertEqual(p["script"]["provider"],"Test double")
            self.assertEqual(p["storyboard"][1]["source_ids"],[1])

class ApiTests(unittest.TestCase):
    def test_api_auth_and_plan(self):
        with tempfile.TemporaryDirectory() as tmp:
            with TestClient(create_app(Path(tmp),"test-token")) as c:
                self.assertEqual(c.get("/health").status_code,200)
                self.assertEqual(c.get("/api/projects").status_code,401)
                self.assertEqual(c.get("/").status_code,200)
                h={"Authorization":"Bearer test-token"}
                r=c.post("/api/projects",headers=h,json={"topic":"An example","preview":True})
                self.assertEqual(r.status_code,201); p=r.json(); pid=p["id"]
                self.assertEqual(c.get(f"/api/projects/{pid}/export",headers=h).status_code,403)
                self.assertEqual(c.post(f"/api/projects/{pid}/plan?revision=0",headers=h).status_code,202)
                for _ in range(50):
                    p=c.get(f"/api/projects/{pid}",headers=h).json()
                    if p["status"]!="planning": break
                    time.sleep(.05)
                self.assertEqual(p["status"],"awaiting_script_approval")
                self.assertEqual(c.post(f"/api/projects/{pid}/script-decision",headers=h,json={"approve":False,"revision":0}).status_code,409)
                self.assertEqual(c.post(f"/api/projects/{pid}/script-decision",headers=h,json={"approve":False,"revision":p["revision"]}).json()["status"],"rejected")
    def test_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            with TestClient(create_app(Path(tmp))) as c:
                self.assertEqual(c.post("/api/projects",json={"topic":"x","minutes":15}).status_code,422)
                p=c.post("/api/projects",json={"topic":"Test topic"}).json()
                self.assertEqual(c.put(f"/api/projects/{p['id']}/reference?revision=0",content=b"not an image").status_code,400)

if __name__=="__main__": unittest.main()
