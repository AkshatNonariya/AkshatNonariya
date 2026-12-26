"""Optional self-hosted LLM adapter. No commercial API is required."""
import json
import urllib.request
from .config import OLLAMA_URL, OLLAMA_MODEL

class Ollama:
    name = "Ollama"
    def __init__(self, url=OLLAMA_URL, model=OLLAMA_MODEL):
        self.url=url.rstrip("/")
        self.model=model

    def generate(self, system, user):
        payload={"model":self.model,"stream":False,"format":"json",
                 "messages":[{"role":"system","content":system},{"role":"user","content":json.dumps(user)}],
                 "options":{"temperature":0.25}}
        req=urllib.request.Request(self.url+"/api/chat",data=json.dumps(payload).encode(),
             headers={"Content-Type":"application/json"},method="POST")
        with urllib.request.urlopen(req,timeout=180) as response:
            result=json.load(response)
        return json.loads(result["message"]["content"])

def get_provider():
    return Ollama() if OLLAMA_URL else None
