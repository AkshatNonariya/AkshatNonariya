import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
from chronos.api import create_app
from chronos.store import Store,Conflict
from chronos.youtube import YoutubePublisher,UploadRequest,PublisherError,private_json,SCOPES,file_hash

CHANNEL="UC"+"a"*22
VIDEO="abc123def45"
SESSION="https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=secret-session"

class Google:
    def __init__(self):
        self.initializations=0;self.ranges=[];self.channel=CHANNEL;self.received=0;self.fail_after=None;self.expired=False;self.private=True;self.bad_url=False;self.probes=0;self.metadata=None;self.thumbnails=0
    def response(self):
        return httpx.Response(201,json={"id":VIDEO,"snippet":{"channelId":self.channel},"status":{"privacyStatus":"private" if self.private else "public"}})
    def __call__(self,request):
        url=request.url
        if url.host=="oauth2.googleapis.com":
            return httpx.Response(200,json={"access_token":"access-secret","refresh_token":"refresh-secret","scope":" ".join(SCOPES)})
        if url.path=="/youtube/v3/channels":
            return httpx.Response(200,json={"items":[{"id":self.channel,"snippet":{"title":"Fixture channel"}}]})
        if url.path=="/upload/youtube/v3/thumbnails/set":
            self.thumbnails+=1;return httpx.Response(200,json={"items":[]})
        if url.path=="/upload/youtube/v3/videos" and request.method=="POST":
            self.initializations+=1;self.metadata=json.loads(request.content)
            return httpx.Response(200,headers={"Location":"https://evil.example/upload/youtube/v3/videos" if self.bad_url else SESSION})
        if url.path=="/upload/youtube/v3/videos" and request.method=="PUT":
            r=request.headers.get("Content-Range","");self.ranges.append(r)
            if r.startswith("bytes */"):
                self.probes+=1
                if self.expired:return httpx.Response(404)
                return httpx.Response(308,headers={"Range":f"bytes=0-{self.received-1}"} if self.received else {})
            if self.fail_after is not None and self.received>=self.fail_after:
                self.fail_after=None
                raise httpx.ReadError("interrupted",request=request)
            total=int(r.split("/")[-1])
            self.received+=len(request.content)
            return self.response() if self.received==total else httpx.Response(308,headers={"Range":f"bytes=0-{self.received-1}"})
        self.fail_request=True
        return httpx.Response(500)

def make_publisher(store,g):
    return YoutubePublisher(store,"fixture-client","fixture-secret","http://localhost:7860/api/youtube/callback",httpx.MockTransport(g))
def connect(pub):
    state=parse_qs(urlsplit(pub.connect_url()).query)["state"][0]
    return pub.complete(state,"fixture-code")
def project(store,release=True):
    p=store.create({"topic":"Fixture"})
    video=store.directory(p["id"])/"video.mp4";video.write_bytes(b"test-mp4-fixture")
    thumbnail=store.directory(p["id"])/"thumbnail.png";thumbnail.write_bytes(b"fixture-png")
    if release:p=store.change(p["id"],["draft"],"released",{"qa":{"passed":True},"approvals":[{"gate":"final","approved":True}],"approved_video_sha256":file_hash(video),"approved_video_bytes":video.stat().st_size,"approved_thumbnail_sha256":file_hash(thumbnail)},p["revision"])
    return p
def request(p,**kwargs):
    return UploadRequest(**{"revision":p["revision"],"channel_id":CHANNEL,"title":"Demo","description":"Original pilot","tags":["history"],"category_id":"27","made_for_kids":False,"approve":True,**kwargs})

class YoutubeTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.store=Store(Path(self.temp.name));self.g=Google();self.pub=make_publisher(self.store,self.g)
    def tearDown(self):self.temp.cleanup()
    def test_oauth_state_pkce_and_private_credentials(self):
        q=parse_qs(urlsplit(self.pub.connect_url()).query);self.assertEqual(q["code_challenge_method"],["S256"])
        with self.assertRaises(PublisherError):self.pub.complete("incorrect","code")
        status=self.pub.complete(q["state"][0],"code")
        self.assertEqual(status["channel_id"],CHANNEL)
        self.assertNotIn("refresh-secret",json.dumps(status))
        self.assertEqual(os.stat(self.pub.credentials).st_mode&0o777,0o600)
        with self.assertRaises(PublisherError):self.pub.complete(q["state"][0],"code")
    def test_requires_real_final_gate_and_explicit_approval(self):
        connect(self.pub);p=project(self.store,False)
        with self.assertRaises(Conflict):self.pub.approve(p["id"],request(p))
        p=project(self.store)
        with self.assertRaises(Conflict):self.pub.approve(p["id"],request(p,approve=False))
        with self.assertRaises(Conflict):self.pub.approve(p["id"],request(p,channel_id="UC"+"z"*22))
        self.assertEqual(self.g.initializations,0)
    def test_api_success_and_no_duplicate(self):
        with tempfile.TemporaryDirectory() as d,TestClient(create_app(Path(d),token="test-token",youtube_factory=lambda s:make_publisher(s,self.g))) as client:
            headers={"Authorization":"Bearer test-token"};pub=client.app.state.publisher
            self.assertEqual(client.post("/api/youtube/connect").status_code,401)
            # Stateful credential flow and callback; no token or session data in project payload.
            r=client.post("/api/youtube/connect",headers=headers).json()
            state=parse_qs(urlsplit(r["authorization_url"]).query)["state"][0]
            self.assertEqual(client.get("/api/youtube/callback",params={"state":state,"code":"fixture-code"}).status_code,200)
            p=project(pub.store);route=f"/api/projects/{p['id']}/youtube-upload"
            r=client.post(route,headers=headers,json=request(p).model_dump());self.assertEqual(r.status_code,202,r.text)
            for _ in range(100):
                p=pub.store.get(p["id"])
                if p["youtube"]["state"] not in {"queued","uploading"}:break
                time.sleep(.03)
            self.assertEqual(p["youtube"]["state"],"uploaded",p)
            self.assertEqual(p["youtube"]["video_id"],VIDEO)
            self.assertEqual(self.g.metadata["status"]["privacyStatus"],"private")
            self.assertFalse(self.g.metadata["status"]["selfDeclaredMadeForKids"])
            self.assertEqual(client.post(route,headers=headers,json=request(p).model_dump()).status_code,409)
            self.assertEqual(self.g.initializations,1)
            thumb=client.post(f"/api/projects/{p['id']}/youtube-thumbnail?revision={p['revision']}",headers=headers)
            self.assertEqual(thumb.status_code,200,thumb.text);self.assertEqual(self.g.thumbnails,1)
            self.assertNotIn("secret-session",json.dumps(p));self.assertNotIn("refresh-secret",json.dumps(p))
    def test_interrupted_resumes_same_session(self):
        connect(self.pub);p=project(self.store);self.g.fail_after=8
        with patch("chronos.youtube.CHUNK",8):
            p=self.pub.approve(p["id"],request(p));self.pub.run(p["id"])
            p=self.store.get(p["id"]);self.assertEqual(p["youtube"]["state"],"interrupted")
            p=self.pub.resume(p["id"],p["revision"]);self.pub.run(p["id"])
        p=self.store.get(p["id"])
        self.assertEqual(p["youtube"]["state"],"uploaded",p)
        self.assertEqual(self.g.initializations,1);self.assertEqual(self.g.probes,1)
        self.assertIn("bytes 8-15/16",self.g.ranges)
    def test_expired_session_requires_review(self):
        connect(self.pub);p=project(self.store);self.g.fail_after=8
        with patch("chronos.youtube.CHUNK",8):
            p=self.pub.approve(p["id"],request(p));self.pub.run(p["id"])
            p=self.store.get(p["id"]);self.g.expired=True
            self.pub.resume(p["id"],p["revision"]);self.pub.run(p["id"])
        p=self.store.get(p["id"]);self.assertEqual(p["youtube"]["state"],"needs_review")
        with self.assertRaises(Conflict):self.pub.resume(p["id"],p["revision"])
        self.assertEqual(self.g.initializations,1)
    def test_receipt_and_channel_verified(self):
        connect(self.pub);p=project(self.store)
        self.pub.approve(p["id"],request(p));self.g.channel="UC"+"b"*22;self.pub.run(p["id"])
        p=self.store.get(p["id"]);self.assertEqual(p["youtube"]["state"],"interrupted");self.assertEqual(self.g.initializations,0)
    def test_unexpected_visibility_does_not_claim_success(self):
        connect(self.pub);p=project(self.store);self.g.private=False
        self.pub.approve(p["id"],request(p));self.pub.run(p["id"])
        self.assertEqual(self.store.get(p["id"])["youtube"]["state"],"needs_review")
    def test_session_host_allowlist(self):
        connect(self.pub);p=project(self.store);self.g.bad_url=True
        self.pub.approve(p["id"],request(p));self.pub.run(p["id"])
        self.assertEqual(self.g.received,0)
        self.assertEqual(self.store.get(p["id"])["youtube"]["state"],"interrupted")
    def test_changed_video_is_blocked(self):
        connect(self.pub);p=project(self.store)
        (self.store.directory(p["id"])/"video.mp4").write_bytes(b"changed")
        with self.assertRaises(Conflict):self.pub.approve(p["id"],request(p))
        self.assertEqual(self.g.initializations,0)
    def test_restart_recovery_requires_resume(self):
        connect(self.pub);p=project(self.store)
        self.pub.approve(p["id"],request(p));self.pub.recover()
        self.assertEqual(self.store.get(p["id"])["youtube"]["state"],"interrupted")
        self.assertEqual(self.g.initializations,0)

if __name__=="__main__":unittest.main()
