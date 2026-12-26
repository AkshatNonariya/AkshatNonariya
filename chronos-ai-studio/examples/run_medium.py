"""Run a deliberately approved educational fixture. Not for automatic production use."""
import json
from pathlib import Path
from chronos.models import Brief, Decision
from chronos.store import Store
from chronos.pipeline import Pipeline
from chronos.render import export
if __name__=="__main__":
    base=Path(__file__).resolve().parent
    b=Brief.model_validate_json((base/"medium_brief.json").read_text())
    store=Store(base.parent/"data"/"medium-demo")
    pipe=Pipeline(store)
    p=store.create(b.model_dump(mode="json"))
    pipe.start(p["id"],p["revision"])
    p=pipe.plan(p["id"]); assert p["status"]=="awaiting_script_approval",p.get("error")
    print("Script words",p["script"]["word_count"],"Estimated seconds",p["preflight"]["estimated_narration_seconds"],flush=True)
    p=pipe.decide_plan(p["id"],Decision(approve=True,revision=p["revision"],note="Automated medium fixture: script approval"))
    p=pipe.produce(p["id"])
    assert p["status"]=="awaiting_final_approval",p.get("error")
    print("Technical QA:",json.dumps(p["qa"]),flush=True)
    assert 240 <= p["render"]["seconds"] <= 480, p["render"]
    p=pipe.decide_final(p["id"],Decision(approve=True,revision=p["revision"],note="Automated medium fixture: final approval"))
    print("Export:",export(p,store.directory(p["id"])),flush=True)
