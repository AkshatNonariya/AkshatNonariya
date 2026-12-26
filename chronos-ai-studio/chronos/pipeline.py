"""Stateful multi-agent orchestrator with checkpoints and mandatory approvals."""
from . import agents
from .providers import get_provider
from .render import render, final_qa
from .store import stamp, Conflict

class Pipeline:
    def __init__(self, store, provider=None):
        self.store=store
        self.provider=provider

    def start(self,pid,revision=None):
        p=self.store.get(pid)
        if p.get("documentary_plan"):raise Conflict("Import a revised documentary bundle to change the approved timeline")
        return self.store.change(pid,["draft","rejected","planning_failed"],"planning",
            {"agents":[],"approvals":[],"error":None,**{k:None for k in ("research","plan","script","storyboard","packaging","preflight","render","qa")}},revision if revision is not None else p["revision"])

    def stage(self,pid,state,name,key,fn):
        p=self.store.get(pid)
        if p["status"]!=state: raise Conflict("Unexpected pipeline state")
        log=p["agents"]+[{"name":name,"state":"running","started":stamp()}]
        p=self.store.change(pid,[state],state,{"agents":log},p["revision"])
        try:
            result=fn(p)
        except Exception:
            log[-1]={**log[-1],"state":"failed","finished":stamp()}
            self.store.change(pid,[state],state,{"agents":log},p["revision"])
            raise
        log[-1]={**log[-1],"state":"done","finished":stamp()}
        return self.store.change(pid,[state],state,{key:result,"agents":log},p["revision"])

    def plan(self,pid):
        s="planning"
        try:
            self.stage(pid,s,"Research Agent","research",lambda p:agents.research(p["brief"],self.provider))
            self.stage(pid,s,"Strategy Agent","plan",lambda p:agents.strategy(p["brief"],p["research"],self.provider))
            self.stage(pid,s,"Scriptwriter Agent","script",lambda p:agents.write_script(p["brief"],p["research"],p["plan"],self.provider))
            self.stage(pid,s,"Storyboard Agent","storyboard",lambda p:agents.storyboard(p["script"],p["plan"],self.provider))
            self.stage(pid,s,"Packaging Agent","packaging",lambda p:agents.packaging(p["brief"],p["research"],p["plan"],p["script"],self.provider))
            self.stage(pid,s,"Editorial QA Agent","preflight",lambda p:agents.preflight(p["brief"],p["research"],p["script"],p["storyboard"],p["packaging"],p["plan"]))
            return self.store.change(pid,[s],"awaiting_script_approval",{})
        except Exception as e:
            return self.store.change(pid,[s],"planning_failed",{"error":str(e)[:1800]})

    def decide_plan(self,pid,decision):
        p=self.store.get(pid)
        if p["status"]!="awaiting_script_approval": raise Conflict("No script awaiting approval")
        approval={"gate":"script","approved":decision.approve,"note":decision.note,"at":stamp(),"revision":decision.revision}
        return self.store.change(pid,["awaiting_script_approval"],"rendering" if decision.approve else "rejected",
            {"approvals":p["approvals"]+[approval],"error":None},decision.revision)

    def produce(self,pid):
        s="rendering"
        p=self.store.get(pid)
        if p["status"]!=s or not p["approvals"] or p["approvals"][-1]["gate"]!="script" or not p["approvals"][-1]["approved"]:
            raise Conflict("Script approval required before production")
        directory=self.store.directory(pid)
        try:
            if p.get("documentary_plan"):
                from .documentary_project import render_project
                self.stage(pid,s,"Voice & Motion Agent","render",lambda p:render_project(p,directory,(1280,720) if p["brief"]["preview"] else (1920,1080)))
            else:
                self.stage(pid,s,"Voice & Motion Agent","render",lambda p:render(p,directory))
            self.stage(pid,s,"Technical QA Agent","qa",lambda p:final_qa(p,directory))
            return self.store.change(pid,[s],"awaiting_final_approval",{})
        except Exception as e:
            return self.store.change(pid,[s],"render_failed",{"error":str(e)[:1800]})

    def retry_render(self,pid,revision):
        p=self.store.get(pid)
        if not p["approvals"] or p["approvals"][-1]["gate"]!="script" or not p["approvals"][-1]["approved"]:
            raise Conflict("Script approval required")
        return self.store.change(pid,["render_failed"],"rendering",{"error":None},revision)

    def decide_final(self,pid,decision):
        p=self.store.get(pid)
        if p["status"]!="awaiting_final_approval": raise Conflict("No final video awaiting approval")
        if decision.approve and not p["qa"]["passed"]: raise Conflict("Technical QA must pass")
        approval={"gate":"final","approved":decision.approve,"note":decision.note,"at":stamp(),"revision":decision.revision}
        patch={"approvals":p["approvals"]+[approval]}
        if decision.approve:
            from .youtube import file_hash
            path=self.store.directory(pid)/"video.mp4"
            if not path.is_file() or path.is_symlink():raise Conflict("Final video is missing")
            thumb=self.store.directory(pid)/"thumbnail.png"
            patch.update({"approved_video_sha256":file_hash(path),"approved_video_bytes":path.stat().st_size,
                "approved_thumbnail_sha256":file_hash(thumb) if thumb.is_file() and not thumb.is_symlink() else None})
        return self.store.change(pid,["awaiting_final_approval"],"released" if decision.approve else "rejected",patch,decision.revision)
