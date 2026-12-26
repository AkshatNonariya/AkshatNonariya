"""CLI for explicit, fixture-only automated integration demo."""
import argparse
from pathlib import Path
from .models import Brief, Source, Decision
from .store import Store
from .pipeline import Pipeline
from .render import export

def demo(output:Path,visual_engine="motion"):
    store=Store(output)
    pipe=Pipeline(store)
    brief=Brief(topic="How to evaluate a claim",preview=True,visual_engine=visual_engine,sources=[Source(label="Demo notes",note="A useful check is to compare the claim with its original source and inspect the context.")])
    p=store.create(brief.model_dump(mode="json"))
    pipe.start(p["id"],p["revision"]); p=pipe.plan(p["id"])
    if p["status"]!="awaiting_script_approval": raise RuntimeError(p["error"])
    p=pipe.decide_plan(p["id"],Decision(approve=True,revision=p["revision"],note="Automated fixture only: approved script"))
    p=pipe.produce(p["id"])
    if p["status"]!="awaiting_final_approval" or not p["qa"]["passed"]: raise RuntimeError(p.get("error") or p["qa"])
    p=pipe.decide_final(p["id"],Decision(approve=True,revision=p["revision"],note="Automated fixture only: approved technical test"))
    path=export(p,store.directory(p["id"]))
    print("Fixture state:",p["status"],"Duration:",p["render"]["seconds"],"seconds", "QA:",p["qa"]["passed"],"Export:",path)
    return path

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="command",required=True)
    d=sub.add_parser("demo");d.add_argument("--output",type=Path,default=Path("demo-data"));d.add_argument("--visual-engine",choices=["motion","blender"],default="motion")
    args=parser.parse_args()
    if args.command=="demo": demo(args.output.resolve(),args.visual_engine)

if __name__=="__main__": main()
