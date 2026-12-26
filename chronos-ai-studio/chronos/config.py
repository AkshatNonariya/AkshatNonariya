from pathlib import Path
import os

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.environ.get("CHRONOS_DATA", ROOT / "data")).resolve()
VENDOR = ROOT / "vendor" / "youtube-agent-skill"
TOKEN = os.environ.get("CHRONOS_TOKEN", "")
PRODUCTION = os.environ.get("APP_ENV") == "production"
if PRODUCTION and len(TOKEN) < 24:
    raise RuntimeError("Production requires CHRONOS_TOKEN of at least 24 characters")
OLLAMA_URL = os.getenv("OLLAMA_URL", "")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
