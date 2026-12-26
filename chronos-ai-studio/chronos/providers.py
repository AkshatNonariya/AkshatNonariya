"""Optional self-hosted Ollama adapter. No commercial API is required."""
import json
from urllib.parse import urlparse
import httpx
from .config import OLLAMA_URL, OLLAMA_MODEL, OLLAMA_TOKEN

class Ollama:
    name = "Ollama"
    def __init__(self,url=OLLAMA_URL,model=OLLAMA_MODEL,transport=None,token=OLLAMA_TOKEN):
        parsed=urlparse(url)
        if parsed.scheme not in {"http","https"} or not parsed.netloc or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise ValueError("Configure a private HTTP(S) Ollama endpoint without URL credentials")
        self.url=url.rstrip("/")
        self.model=model
        self.transport=transport
        self.headers={"Authorization":"Bearer "+token} if token else {}

    def status(self):
        try:
            with httpx.Client(timeout=5,follow_redirects=False,transport=self.transport,trust_env=False,headers=self.headers) as client:
                response=client.get(self.url+"/api/tags");response.raise_for_status()
                models=[m.get("name") or m.get("model") for m in response.json().get("models",[])]
            available=self.model in models or self.model+":latest" in models
            return {"configured":True,"reachable":True,"model":self.model,"model_available":available}
        except (httpx.HTTPError,ValueError):
            return {"configured":True,"reachable":False,"model":self.model,"model_available":False}

    def generate(self, system, user):
        payload={"model":self.model,"stream":False,"format":"json",
                 "messages":[{"role":"system","content":system},{"role":"user","content":json.dumps(user)}],
                 "options":{"temperature":0.25}}
        with httpx.Client(timeout=180,follow_redirects=False,transport=self.transport,trust_env=False,headers=self.headers) as client:
            response=client.post(self.url+"/api/chat",json=payload)
            response.raise_for_status();result=response.json()
        if result.get("done") is not True:raise RuntimeError("Ollama returned an incomplete response")
        content=result.get("message",{}).get("content")
        if not isinstance(content,str) or len(content)>200000:raise ValueError("Invalid model response")
        parsed=json.loads(content)
        if not isinstance(parsed,dict):raise ValueError("Ollama must return a JSON object")
        return parsed

def get_provider():
    return Ollama() if OLLAMA_URL else None
