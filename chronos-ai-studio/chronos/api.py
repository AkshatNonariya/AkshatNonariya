"""Single-worker FastAPI dashboard and authenticated API."""
import hmac
import io
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, Depends, HTTPException, Header, Request, Query
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError
from . import config
from .models import Brief, Decision
from .pipeline import Pipeline
from .providers import get_provider
from .render import export
from .animation import engine_options
from .voice import voice_options
from .store import Store, Conflict, NotFound
from .youtube import YoutubePublisher, UploadRequest, PublisherError

def create_app(root=config.DATA, token=config.TOKEN, provider=None, youtube_factory=None):
    store=Store(root)
    pipeline=Pipeline(store,provider)
    publisher=youtube_factory(store) if youtube_factory else YoutubePublisher(store,config.YOUTUBE_CLIENT_ID,config.YOUTUBE_CLIENT_SECRET,config.YOUTUBE_REDIRECT_URI,enabled=bool(token))
    @asynccontextmanager
    async def lifespan(app):
        # Single-process deployment. Mark interrupted jobs recoverable on restart.
        for p in store.list():
            if p["status"] in {"planning","rendering"}:
                store.change(p["id"],[p["status"]],p["status"]+"_failed",
                    {"error":"Worker restarted before completing this job. Retry when ready."},p["revision"])
        publisher.recover()
        pool=ThreadPoolExecutor(max_workers=1,thread_name_prefix="chronos")
        app.state.pool=pool
        yield
        pool.shutdown(wait=True,cancel_futures=False)

    app=FastAPI(title="CHRONOS AI Studio",version="0.4.0",lifespan=lifespan)
    app.state.store=store
    app.state.pipeline=pipeline
    app.state.publisher=publisher
    def auth(authorization: str | None=Header(default=None)):
        if token and not hmac.compare_digest(authorization or "","Bearer "+token):
            raise HTTPException(401,"Studio token required")
    guard=[Depends(auth)]
    @app.exception_handler(Conflict)
    async def conflict(_,exc):
        from fastapi.responses import JSONResponse
        return JSONResponse({"detail":str(exc)},status_code=409)
    @app.exception_handler(NotFound)
    async def notfound(_,exc):
        from fastapi.responses import JSONResponse
        return JSONResponse({"detail":str(exc)},status_code=404)

    @app.exception_handler(PublisherError)
    async def youtube_error(_,exc):
        from fastapi.responses import JSONResponse
        return JSONResponse({"detail":str(exc)},status_code=409)

    @app.get("/api/youtube/status",dependencies=guard)
    def yt_status():return publisher.status()
    @app.post("/api/youtube/connect",dependencies=guard)
    def yt_connect():return {"authorization_url":publisher.connect_url()}
    @app.get("/api/youtube/callback",response_class=HTMLResponse)
    def yt_callback(state:str="",code:str="",error:str|None=None):
        try:
            publisher.complete(state,code,error)
            message="YouTube channel connected. Return to Studio to review the channel and approve uploads."
            code=200
        except PublisherError:
            message="Authorization could not be completed. Return to Studio and start the connection again."
            code=400
        return HTMLResponse("<!doctype html><meta charset=utf-8><title>YouTube connection</title><h1>"+message+"</h1><p><a href='/'>Return to CHRONOS Studio</a></p>",status_code=code,headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"})
    @app.post("/api/youtube/disconnect",dependencies=guard)
    def yt_disconnect():return publisher.disconnect()
    @app.post("/api/projects/{pid}/youtube-upload",dependencies=guard,status_code=202)
    def yt_upload(pid:str,req:UploadRequest):
        p=publisher.approve(pid,req)
        app.state.pool.submit(publisher.run,pid)
        return p
    @app.post("/api/projects/{pid}/youtube-resume",dependencies=guard,status_code=202)
    def yt_resume(pid:str,revision:int=Query(ge=0)):
        p=publisher.resume(pid,revision)
        app.state.pool.submit(publisher.run,pid)
        return p

    @app.post("/api/projects/{pid}/youtube-thumbnail",dependencies=guard)
    def yt_thumbnail(pid:str,revision:int=Query(ge=0)):
        return publisher.thumbnail(pid,revision)

    @app.get("/health")
    def health():
        return {"status":"ok"}
    @app.get("/api/settings",dependencies=guard)
    def settings():
        import shutil
        return {"provider":provider.name if provider else "Offline draft","model":getattr(provider,"model",None),
            "render_available":bool(shutil.which("ffmpeg") and shutil.which("ffprobe")),"budget":"No paid API required",
            "approval":"Required for rendering, final export and private YouTube upload","youtube":publisher.status(),"deployment":"Single-worker CPU + optional private GPU worker","visual_engines":engine_options(),"voice_engines":voice_options(),"model_status":provider.status() if provider and hasattr(provider,"status") else {"configured":False,"reachable":False}}
    def check_engines(brief):
        if not engine_options().get(brief.visual_engine):
            raise HTTPException(422,"Visual engine is not configured on this worker")
        if not voice_options().get(brief.voice_engine):
            raise HTTPException(422,"Voice engine is not configured on this worker")
    @app.get("/api/projects",dependencies=guard)
    def projects():
        return store.list()
    @app.post("/api/projects",dependencies=guard,status_code=201)
    def create(brief: Brief):
        check_engines(brief)
        return store.create(brief.model_dump(mode="json"))
    @app.post("/api/documentary/import",dependencies=guard,status_code=201)
    async def documentary_import(request:Request):
        import tempfile, zipfile, wave
        from .documentary_project import MAX_BYTES, import_bundle
        from PIL import UnidentifiedImageError
        with tempfile.NamedTemporaryFile(dir=root,suffix=".zip") as f:
            size=0
            async for chunk in request.stream():
                size+=len(chunk)
                if size>MAX_BYTES:raise HTTPException(413,"Documentary bundle exceeds 90 MB")
                f.write(chunk)
            f.flush()
            try:return import_bundle(store,f.name)
            except (ValueError,TypeError,KeyError,IndexError,AttributeError,OverflowError,EOFError,zipfile.BadZipFile,wave.Error,UnidentifiedImageError,Image.DecompressionBombError) as exc:
                raise HTTPException(422,"Invalid documentary bundle: "+str(exc)[:250]) from exc
    @app.get("/api/projects/{pid}",dependencies=guard)
    def project(pid:str):
        return store.get(pid)
    @app.put("/api/projects/{pid}/brief",dependencies=guard)
    def edit(pid:str,brief:Brief,revision:int=Query(ge=0)):
        if store.get(pid).get("documentary_plan"):raise Conflict("Import a revised documentary bundle instead")
        check_engines(brief)
        return store.change(pid,["draft","rejected","planning_failed","render_failed"],"draft",{"brief":brief.model_dump(mode="json"),"agents":[],"approvals":[],"error":None,**{k:None for k in ("research","plan","script","storyboard","packaging","preflight","render","qa")}},revision)
    @app.put("/api/projects/{pid}/reference",dependencies=guard)
    async def reference(pid:str,request:Request,revision:int=Query(ge=0)):
        p=store.get(pid)
        if p["status"]!="draft" or p["revision"]!=revision:
            raise Conflict("Reference images may be uploaded to the current draft only")
        content=bytearray()
        async for chunk in request.stream():
            content.extend(chunk)
            if len(content)>8*1024*1024: raise HTTPException(413,"Maximum 8 MB")
        try:
            with Image.open(io.BytesIO(content)) as im:
                if im.format not in {"JPEG","PNG","WEBP"} or im.width*im.height>16_000_000:
                    raise ValueError("Image must be PNG, JPEG, or WebP under 16 megapixels")
                im.load()
                asset=ImageOps.exif_transpose(im).convert("RGB")
                asset.thumbnail((1280,720))
            # Normalize image bytes, never use an untrusted filename.
            normalized=io.BytesIO(); asset.save(normalized,format="PNG")
        except (UnidentifiedImageError,OSError,ValueError,Image.DecompressionBombError) as exc:
            raise HTTPException(400,"Invalid or oversized reference image") from exc
        new=store.change(pid,["draft"],"draft",{"has_reference":True},revision)
        (store.directory(pid)/"reference.png").write_bytes(normalized.getvalue())
        return new
    @app.post("/api/projects/{pid}/plan",dependencies=guard,status_code=202)
    def plan(pid:str,revision:int=Query(ge=0)):
        p=pipeline.start(pid,revision)
        app.state.pool.submit(pipeline.plan,pid)
        return p
    @app.post("/api/projects/{pid}/script-decision",dependencies=guard)
    def decision(pid:str,decision:Decision):
        p=pipeline.decide_plan(pid,decision)
        if decision.approve: app.state.pool.submit(pipeline.produce,pid)
        return p
    @app.post("/api/projects/{pid}/retry-render",dependencies=guard,status_code=202)
    def retry(pid:str,revision:int=Query(ge=0)):
        result=pipeline.retry_render(pid,revision)
        app.state.pool.submit(pipeline.produce,pid)
        return result
    @app.post("/api/projects/{pid}/final-decision",dependencies=guard)
    def final(pid:str,decision:Decision):
        return pipeline.decide_final(pid,decision)
    @app.get("/api/projects/{pid}/preview/{filename}",dependencies=guard)
    def preview(pid:str,filename:str):
        p=store.get(pid)
        if p["status"] not in ["awaiting_final_approval","released"] or filename not in ("video.mp4","thumbnail.png","captions.srt","captions.vtt","script.txt","render-manifest.json"):
            raise HTTPException(404,"Preview unavailable")
        file=store.directory(pid)/filename
        if not file.is_file(): raise HTTPException(404,"File missing")
        return FileResponse(file)
    @app.get("/api/projects/{pid}/export",dependencies=guard)
    def download(pid:str):
        p=store.get(pid)
        if p["status"]!="released": raise HTTPException(403,"Final approval required")
        return FileResponse(export(p,store.directory(pid)),filename="chronos-export.zip")
    app.mount("/",StaticFiles(directory=config.ROOT/"chronos"/"static",html=True),name="dashboard")
    return app

app=create_app(provider=get_provider())
