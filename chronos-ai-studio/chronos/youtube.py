"""Single-owner YouTube publisher. Private uploads only, after an explicit third gate.

Credentials and resumable session URLs never enter project JSON or exported files.
Google is the only permitted network destination. Interrupted uploads are resumed,
never silently restarted after a session has been created.
"""
from __future__ import annotations
import base64
import hashlib
import json
import os
import re
import secrets
import tempfile
import threading
import time
from pathlib import Path
from urllib.parse import urlencode, urlsplit
import httpx
from pydantic import BaseModel, Field, field_validator
from .store import Conflict, stamp

AUTH_URL="https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL="https://oauth2.googleapis.com/token"
CHANNELS_URL="https://www.googleapis.com/youtube/v3/channels"
UPLOAD_URL="https://www.googleapis.com/upload/youtube/v3/videos"
THUMBNAIL_URL="https://www.googleapis.com/upload/youtube/v3/thumbnails/set"
SCOPES=("https://www.googleapis.com/auth/youtube.upload","https://www.googleapis.com/auth/youtube.readonly")
CHUNK=8*1024*1024
ID_RE=re.compile(r"[A-Za-z0-9_-]{11}\Z")
CHANNEL_RE=re.compile(r"UC[A-Za-z0-9_-]{22}\Z")

class PublisherError(RuntimeError):pass
class UncertainUpload(PublisherError):pass

class UploadRequest(BaseModel):
    revision:int=Field(ge=0)
    channel_id:str
    title:str=Field(min_length=1,max_length=100)
    description:str=Field(default="",max_length=5000)
    tags:list[str]=Field(default_factory=list,max_length=30)
    category_id:str=Field(default="27",pattern=r"^[0-9]{1,3}$")
    made_for_kids:bool
    approve:bool
    @field_validator("title")
    @classmethod
    def clean_title(cls,v):
        v=v.strip()
        if not v or any(c in v for c in "<>"):raise ValueError("Enter a valid title")
        return v
    @field_validator("description")
    @classmethod
    def desc_bytes(cls,v):
        if len(v.encode("utf-8"))>5000 or any(c in v for c in "<>"):raise ValueError("Description exceeds YouTube limits")
        return v
    @field_validator("tags")
    @classmethod
    def tags_limit(cls,v):
        v=[t.strip() for t in v if t.strip()]
        if sum(len(t)+3 for t in v)>500 or any("<" in t or ">" in t for t in v):raise ValueError("Tags exceed YouTube limit")
        return v

def private_json(path:Path,obj):
    path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    fd,tmp=tempfile.mkstemp(dir=path.parent,prefix=".writing-")
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as f:
            json.dump(obj,f);f.flush();os.fsync(f.fileno())
        os.chmod(tmp,0o600);os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)

def file_hash(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda:f.read(1024*1024),b""):h.update(b)
    return h.hexdigest()

def session_url(value):
    p=urlsplit(value)
    if p.scheme!="https" or p.hostname not in {"www.googleapis.com","youtube.googleapis.com"} or p.port not in {None,443} or p.username or p.password or p.path!="/upload/youtube/v3/videos" or p.fragment:
        raise PublisherError("Google returned an unexpected resumable upload URL")
    return value

def received(response,total):
    r=response.headers.get("Range")
    if not r:return 0
    m=re.fullmatch(r"bytes=0-(\d+)",r)
    if not m or not 0<int(m.group(1))+1<=total:raise UncertainUpload("Unexpected resumable upload offset; check YouTube Studio")
    return int(m.group(1))+1

class YoutubePublisher:
    def __init__(self,store,client_id="",client_secret="",redirect_uri="",transport=None,enabled=True):
        self.store=store
        self.client_id=client_id;self.client_secret=client_secret;self.redirect_uri=redirect_uri
        p=urlsplit(redirect_uri)
        safe_redirect=(p.scheme=="https" and bool(p.hostname) or p.scheme=="http" and p.hostname in {"localhost","127.0.0.1"}) and p.path=="/api/youtube/callback" and not p.query and not p.fragment and not p.username and not p.password
        self.configured=bool(enabled and client_id and client_secret and safe_redirect)
        self.private=store.root/".youtube"
        self.credentials=self.private/"account.json"
        self.pending={}
        self.lock=threading.RLock()
        self.transport=transport
    def client(self):
        return httpx.Client(timeout=httpx.Timeout(75,connect=15),follow_redirects=False,transport=self.transport)
    def account(self):
        if not self.credentials.is_file():return None
        try:
            x=json.loads(self.credentials.read_text())
            return x if x.get("refresh_token") and CHANNEL_RE.fullmatch(x.get("channel_id","")) else None
        except (OSError,ValueError):return None
    def status(self):
        a=self.account() if self.configured else None
        return {"configured":self.configured,"connected":bool(a),"channel_id":a.get("channel_id") if a else None,"channel_title":a.get("channel_title") if a else None,"privacy":"private"}
    def require_configured(self):
        if not self.configured:raise PublisherError("Configure Google OAuth credentials and a protected Studio first")
    def connect_url(self):
        self.require_configured()
        with self.lock:
            now=time.monotonic()
            self.pending={k:v for k,v in self.pending.items() if v["expiry"]>now}
            if len(self.pending)>=8:raise PublisherError("Too many pending authorizations")
            state=secrets.token_urlsafe(32);verifier=secrets.token_urlsafe(48)
            self.pending[state]={"verifier":verifier,"expiry":now+600}
        challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        return AUTH_URL+"?"+urlencode({"client_id":self.client_id,"redirect_uri":self.redirect_uri,"response_type":"code","scope":" ".join(SCOPES),"access_type":"offline","prompt":"consent select_account","state":state,"code_challenge":challenge,"code_challenge_method":"S256"})
    def _token(self,client,params):
        try:
            r=client.post(TOKEN_URL,data={"client_id":self.client_id,"client_secret":self.client_secret,**params})
            if r.status_code!=200:raise PublisherError("Google authorization expired, denied, or misconfigured. Reconnect the account.")
            obj=r.json();access=obj.get("access_token")
            if not access:raise PublisherError("Google did not return an access token")
            if obj.get("scope") and not set(SCOPES)<=set(obj["scope"].split()):raise PublisherError("Both upload and channel identity permissions are required")
            return obj
        except (httpx.HTTPError,ValueError):raise PublisherError("Could not authorize with Google") from None
    def _channel(self,client,token):
        try:
            r=client.get(CHANNELS_URL,params={"part":"snippet","mine":"true","maxResults":2},headers={"Authorization":"Bearer "+token})
            if r.status_code!=200:raise PublisherError("Could not read the authorized YouTube channel")
            items=r.json().get("items",[])
            if len(items)!=1 or not CHANNEL_RE.fullmatch(items[0].get("id","")):raise PublisherError("Authorize exactly one YouTube channel; check that your account has a channel")
            return {"channel_id":items[0]["id"],"channel_title":str(items[0].get("snippet",{}).get("title","YouTube channel"))[:200]}
        except (httpx.HTTPError,ValueError):raise PublisherError("Could not verify the authorized YouTube channel") from None
    def complete(self,state,code,error=None):
        self.require_configured()
        with self.lock:
            entry=self.pending.pop(state or "",None)
            if not entry or entry["expiry"]<time.monotonic():raise PublisherError("OAuth request expired or invalid; start again from Studio")
            if error or not code:raise PublisherError("Authorization was declined")
            if any((p.get("youtube") or {}).get("state") in {"queued","uploading"} for p in self.store.list()):
                raise PublisherError("Wait for the current upload before switching channels")
            with self.client() as c:
                t=self._token(c,{"code":code,"grant_type":"authorization_code","redirect_uri":self.redirect_uri,"code_verifier":entry["verifier"]})
                if not t.get("refresh_token"):raise PublisherError("No refresh token returned; reconnect and grant offline access")
                channel=self._channel(c,t["access_token"])
                private_json(self.credentials,{**channel,"refresh_token":t["refresh_token"]})
        return self.status()
    def disconnect(self):
        with self.lock:
            if any((p.get("youtube") or {}).get("state") in {"queued","uploading"} for p in self.store.list()):
                raise Conflict("Wait for the current upload before disconnecting")
            self.credentials.unlink(missing_ok=True)
        return self.status()
    def _access(self,client,channel_id):
        a=self.account()
        if not a or a["channel_id"]!=channel_id:raise PublisherError("Reconnect the same approved YouTube channel")
        t=self._token(client,{"grant_type":"refresh_token","refresh_token":a["refresh_token"]})
        channel=self._channel(client,t["access_token"])
        if channel["channel_id"]!=channel_id:raise PublisherError("The active Google channel differs from the approved channel")
        return t["access_token"]
    def _session_file(self,pid):
        # Store validates ID, preventing path traversal.
        self.store.directory(pid)
        return self.private/(pid+".json")
    def _artifact(self,p):
        if p["status"]!="released" or not p.get("qa",{}).get("passed") or not any(a.get("gate")=="final" and a.get("approved") is True for a in p.get("approvals",[])):
            raise Conflict("Final video approval and technical QA are required")
        f=self.store.directory(p["id"])/"video.mp4"
        if not f.is_file() or f.is_symlink() or not f.stat().st_size:raise Conflict("Approved video file is missing")
        if not p.get("approved_video_sha256"):raise Conflict("This older release has no media fingerprint. Import and approve a fresh render before uploading.")
        if f.stat().st_size!=p.get("approved_video_bytes") or file_hash(f)!=p["approved_video_sha256"]:
            raise Conflict("Video bytes no longer match the final approval")
        return f
    def approve(self,pid,req:UploadRequest):
        self.require_configured()
        if not req.approve:raise Conflict("Explicit approval to upload this private video is required")
        with self.lock:
            p=self.store.get(pid);f=self._artifact(p)
            if p.get("youtube"):raise Conflict("This project already has an upload record; resume it rather than creating another")
            a=self.account()
            if not a or req.channel_id!=a["channel_id"]:raise Conflict("Connect and select the intended YouTube channel")
            upload={"state":"queued","channel_id":a["channel_id"],"channel_title":a["channel_title"],"privacy":"private","title":req.title,"description":req.description,"tags":req.tags,"category_id":req.category_id,"made_for_kids":req.made_for_kids,"approved_at":stamp(),"sha256":file_hash(f),"total_bytes":f.stat().st_size,"uploaded_bytes":0}
            return self.store.change(pid,["released"],"released",{"youtube":upload},req.revision)
    def resume(self,pid,revision):
        self.require_configured()
        with self.lock:
            p=self.store.get(pid);f=self._artifact(p);u=p.get("youtube") or {}
            if u.get("state") not in {"interrupted","failed"}:raise Conflict("Only interrupted or failed uploads can resume")
            if file_hash(f)!=u["sha256"]:raise Conflict("Video changed after upload approval")
            a=self.account()
            if not a or a["channel_id"]!=u["channel_id"]:raise Conflict("Reconnect the originally approved YouTube channel")
            return self.store.change(pid,["released"],"released",{"youtube":{**u,"state":"queued","message":None}},revision)
    def thumbnail(self,pid,revision):
        self.require_configured()
        with self.lock:
            p=self.store.get(pid);u=p.get("youtube") or {}
            if p["revision"]!=revision:raise Conflict("Project state changed")
            self._artifact(p)
            if u.get("state")!="uploaded" or not ID_RE.fullmatch(u.get("video_id","")):raise Conflict("Verified private upload required")
            path=self.store.directory(pid)/"thumbnail.png"
            if not path.is_file() or path.is_symlink() or file_hash(path)!=p.get("approved_thumbnail_sha256"):raise Conflict("Approved thumbnail missing or changed")
            if path.stat().st_size>2*1024*1024:raise Conflict("Thumbnail exceeds the conservative 2 MB limit; use YouTube Studio")
            with self.client() as c:
                token=self._access(c,u["channel_id"])
                try:
                    response=c.post(THUMBNAIL_URL,params={"videoId":u["video_id"],"uploadType":"media"},headers={"Authorization":"Bearer "+token,"Content-Type":"image/png"},content=path.read_bytes())
                except httpx.HTTPError:raise PublisherError("Thumbnail request interrupted; check YouTube Studio") from None
                if response.status_code not in (200,201):
                    raise PublisherError("YouTube refused the thumbnail; check channel eligibility or processing in YouTube Studio")
            return self._mark(pid,thumbnail="set",thumbnail_at=stamp())
    def _mark(self,pid,**changes):
        p=self.store.get(pid)
        return self.store.change(pid,["released"],"released",{"youtube":{**p["youtube"],**changes}},p["revision"])
    def recover(self):
        for p in self.store.list():
            if (p.get("youtube") or {}).get("state") in {"queued","uploading"}:
                self._mark(p["id"],state="interrupted",message="Worker restarted; resume explicitly from Studio.")
    def _receipt(self,pid,response,session,u):
        try:
            obj=response.json();video_id=obj.get("id","")
            if not ID_RE.fullmatch(video_id) or obj.get("status",{}).get("privacyStatus")!="private" or obj.get("snippet",{}).get("channelId")!=u["channel_id"]:
                raise ValueError
        except (ValueError,TypeError,AttributeError):
            raise UncertainUpload("Upload response could not verify private visibility and channel. Check YouTube Studio before taking action.") from None
        # Persist the successful receipt before marking the public project record.
        private_json(self._session_file(pid),{"receipt":video_id})
        self._mark(pid,state="uploaded",video_id=video_id,uploaded_bytes=u["total_bytes"],message="Private video accepted by YouTube; processing may still be underway.",completed_at=stamp())
    def _put(self,c,url,token,headers,content):
        try:return c.put(session_url(url),headers={"Authorization":"Bearer "+token,**headers},content=content)
        except httpx.HTTPError:raise PublisherError("Connection interrupted; resume the existing upload") from None
    def run(self,pid):
        p=self.store.get(pid);u=p.get("youtube") or {}
        if u.get("state")!="queued":return
        try:
            self._mark(pid,state="uploading",message=None)
            f=self._artifact(p)
            if file_hash(f)!=u["sha256"] or f.stat().st_size!=u["total_bytes"]:raise UncertainUpload("Approved video bytes changed; do not upload")
            path=self._session_file(pid)
            saved=json.loads(path.read_text()) if path.exists() else {}
            if saved.get("receipt"):
                vid=saved["receipt"]
                if not ID_RE.fullmatch(vid):raise UncertainUpload("Stored receipt invalid; check YouTube Studio")
                self._mark(pid,state="uploaded",video_id=vid,uploaded_bytes=u["total_bytes"],message="Recovered private upload receipt.",completed_at=stamp());return
            with self.client() as c:
                token=self._access(c,u["channel_id"]);total=u["total_bytes"]
                url=saved.get("url")
                if url:
                    url=session_url(url)
                    response=self._put(c,url,token,{"Content-Length":"0","Content-Range":f"bytes */{total}"},b"")
                    if response.status_code in (200,201):self._receipt(pid,response,saved,u);return
                    if response.status_code in (404,410):raise UncertainUpload("Upload session expired. Check YouTube Studio for an existing video; no duplicate will be created.")
                    if response.status_code!=308:raise PublisherError("Could not check upload session; reconnect or resume later")
                    offset=received(response,total)
                else:
                    metadata={"snippet":{"title":u["title"],"description":u["description"],"tags":u["tags"],"categoryId":u["category_id"],"defaultLanguage":"en"},"status":{"privacyStatus":"private","selfDeclaredMadeForKids":u["made_for_kids"]}}
                    try:
                        response=c.post(UPLOAD_URL,params={"uploadType":"resumable","part":"snippet,status","notifySubscribers":"false"},json=metadata,headers={"Authorization":"Bearer "+token,"X-Upload-Content-Type":"video/mp4","X-Upload-Content-Length":str(total)})
                    except httpx.HTTPError:raise PublisherError("Could not create resumable session; no media was sent") from None
                    if response.status_code not in (200,201) or not response.headers.get("Location"):raise PublisherError("YouTube refused the upload session; verify account and API quota")
                    url=session_url(response.headers["Location"]);private_json(path,{"url":url});offset=0
                self._mark(pid,uploaded_bytes=offset)
                with f.open("rb") as source:
                    while offset<total:
                        source.seek(offset);data=source.read(min(CHUNK,total-offset))
                        end=offset+len(data)-1
                        if not data:raise UncertainUpload("Approved video file changed")
                        response=self._put(c,url,token,{"Content-Length":str(len(data)),"Content-Type":"video/mp4","Content-Range":f"bytes {offset}-{end}/{total}"},data)
                        if response.status_code in (200,201):self._receipt(pid,response,saved,u);return
                        if response.status_code in (404,410):raise UncertainUpload("Upload session expired; check YouTube Studio before another upload")
                        if response.status_code!=308:raise PublisherError("Upload paused by YouTube; resume the existing session")
                        next_offset=received(response,total)
                        if next_offset<=offset or next_offset>end+1:raise PublisherError("Upload paused because confirmed byte progress stalled")
                        offset=next_offset;self._mark(pid,uploaded_bytes=offset)
                raise UncertainUpload("All bytes transferred but no verified video receipt arrived; check YouTube Studio")
        except Conflict as e:self._mark(pid,state="needs_review",message=str(e))
        except UncertainUpload as e:self._mark(pid,state="needs_review",message=str(e))
        except PublisherError as e:self._mark(pid,state="interrupted",message=str(e))
        except Exception:self._mark(pid,state="failed",message="Upload could not complete; reconnect or resume. No new session will be created if one is recorded.")
