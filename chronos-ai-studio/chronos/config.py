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
PIPER_MODEL = os.getenv("CHRONOS_PIPER_MODEL", "")
BLENDER_BIN = os.getenv("CHRONOS_BLENDER_BIN", "blender")
COMFY_URL = os.getenv("CHRONOS_COMFY_URL", "")
COMFY_WORKFLOW = os.getenv("CHRONOS_COMFY_WORKFLOW", "")
COMFY_TIMEOUT = min(3600, max(30, int(os.getenv("CHRONOS_COMFY_TIMEOUT", "900"))))
OLLAMA_TOKEN = os.getenv("CHRONOS_OLLAMA_TOKEN", "")
COMFY_TOKEN = os.getenv("CHRONOS_COMFY_TOKEN", "")

# Owner OAuth credentials: set privately on the worker, never commit to Git.
YOUTUBE_CLIENT_ID = os.getenv("CHRONOS_YOUTUBE_CLIENT_ID", "")
YOUTUBE_CLIENT_SECRET = os.getenv("CHRONOS_YOUTUBE_CLIENT_SECRET", "")
YOUTUBE_REDIRECT_URI = os.getenv("CHRONOS_YOUTUBE_REDIRECT_URI", "")
