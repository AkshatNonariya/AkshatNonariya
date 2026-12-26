"""Create a clean, deployable Docker Space directory. Never transfers files or credentials."""
import argparse
import shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def prepare(target):
    target=target.resolve()
    if target.exists():raise SystemExit("Destination must not already exist")
    target.mkdir(parents=True)
    for name in ("chronos","vendor"):
        shutil.copytree(ROOT/name,target/name,ignore=shutil.ignore_patterns("__pycache__","*.pyc"))
    for name in ("requirements.txt","Dockerfile",".dockerignore",".gitignore"):
        shutil.copy2(ROOT/name,target/name)
    shutil.copy2(ROOT/"deploy"/"SPACE_README.md",target/"README.md")
    # In an ephemeral Space choose writable container storage, no paid volume.
    file=target/"Dockerfile"
    text=file.read_text().replace("CHRONOS_DATA=/data","CHRONOS_DATA=/tmp/chronos").replace("-u 10001 studio","-u 1000 studio")
    file.write_text(text)
    return target
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__);p.add_argument("destination",type=Path)
    print(prepare(p.parse_args().destination))
