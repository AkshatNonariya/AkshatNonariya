"""Local-only control panel for the official Wan2.2 single-GPU CLI."""
import argparse
import base64
import binascii
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

MODELS = {
    "ti2v-5B": {"name": "TI2V 5B", "folder": "Wan2.2-TI2V-5B", "modes": ["text", "image"],
                "sizes": ["1280*704", "704*1280"], "vram": 24},
    "t2v-A14B": {"name": "T2V A14B", "folder": "Wan2.2-T2V-A14B", "modes": ["text"],
                 "sizes": ["1280*720", "720*1280", "832*480", "480*832"], "vram": 80},
    "i2v-A14B": {"name": "I2V A14B", "folder": "Wan2.2-I2V-A14B", "modes": ["image"],
                 "sizes": ["1280*720", "720*1280", "832*480", "480*832"], "vram": 80},
}
WEB = Path(__file__).resolve().parent / "web"
MAX_IMAGE = 10 * 1024 * 1024
MAX_BODY = 15 * 1024 * 1024
JOB_ID = re.compile(r"[a-f0-9]{32}")
ACTIVE = {"queued", "running", "cancelling"}
TERMINAL = {"completed", "failed", "cancelled"}


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def gpu_info():
    """Report physical NVIDIA GPU readings, not assumed CUDA availability."""
    try:
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total,memory.used,utilization.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=5, check=True
        )
        gpus = []
        for line in result.stdout.splitlines():
            name, total, used, util = [value.strip() for value in line.rsplit(",", 3)]
            gpus.append({"name": name, "totalMiB": int(total), "usedMiB": int(used),
                         "utilization": int(util) if util.isdigit() else None})
        return gpus
    except (OSError, subprocess.SubprocessError, ValueError):
        return []


def image_bytes(value):
    if not isinstance(value, str) or len(value) > 14 * 1024 * 1024:
        raise ValueError("Choose a PNG, JPEG or WebP image of at most 10 MiB.")
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError("Invalid image upload.") from exc
    if not raw or len(raw) > MAX_IMAGE:
        raise ValueError("Image must be at most 10 MiB.")
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        suffix = ".png"
    elif raw.startswith(b"\xff\xd8\xff"):
        suffix = ".jpg"
    elif raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        suffix = ".webp"
    else:
        raise ValueError("Only PNG, JPEG and WebP images are supported.")
    # Verify the decoder as well when the Wan environment includes Pillow.
    try:
        from PIL import Image
    except ImportError:
        return raw, suffix
    try:
        import io
        with Image.open(io.BytesIO(raw)) as img:
            if img.width * img.height > 40_000_000:
                raise ValueError("Image is too large (40 megapixel limit).")
            img.verify()
    except Exception as exc:
        raise ValueError("Invalid or oversized image.") from exc
    return raw, suffix


def validate(data):
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    task = data.get("model")
    model = MODELS.get(task) if isinstance(task, str) else None
    mode = data.get("mode")
    prompt = data.get("prompt")
    size = data.get("size")
    if not model or mode not in model["modes"]:
        raise ValueError("Select a model compatible with this generation mode.")
    if size not in model["sizes"]:
        raise ValueError("Resolution is not supported by the selected model.")
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 4000 or "\x00" in prompt:
        raise ValueError("Enter a prompt between 1 and 4,000 characters.")
    frames = data.get("frames")
    steps = data.get("steps")
    seed = data.get("seed")
    if type(frames) is not int or frames not in range(5, 122, 4):
        raise ValueError("Frames must be 4n+1, between 5 and 121.")
    if type(steps) is not int or not 1 <= steps <= 100:
        raise ValueError("Sampling steps must be between 1 and 100.")
    if type(seed) is not int or not -1 <= seed <= 2**32 - 1:
        raise ValueError("Seed must be -1 (random) or between 0 and 4294967295.")
    image = image_bytes(data.get("image")) if mode == "image" else None
    return {"model": task, "mode": mode, "prompt": prompt.strip(), "size": size,
            "frames": frames, "steps": steps, "seed": seed,
            "offload": data.get("offload", True) is not False}, image


class Studio:
    def __init__(self, wan_dir, models_dir, data_dir, python=sys.executable):
        self.wan_dir = Path(wan_dir).resolve()
        self.models_dir = Path(models_dir).resolve()
        self.data_dir = Path(data_dir).resolve()
        self.python = str(python)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.jobs = {}
        self.process = None
        self.running_id = None
        self.signal = threading.Event()
        self.stopping = False
        for entry in self.data_dir.glob("*/job.json"):
            if not JOB_ID.fullmatch(entry.parent.name):
                continue
            try:
                job = json.loads(entry.read_text(encoding="utf-8"))
                if job["id"] != entry.parent.name:
                    continue
                self.jobs[job["id"]] = job
                if job["status"] in ACTIVE:
                    job.update(status="failed", finishedAt=now(), message="Studio stopped before this job finished.")
                    self.persist(job)
            except (OSError, KeyError, ValueError, TypeError):
                continue
        self.worker = threading.Thread(target=self.work, daemon=True)
        self.worker.start()

    def persist(self, job):
        dest = self.data_dir / job["id"] / "job.json"
        temp = dest.with_suffix(".tmp")
        temp.write_text(json.dumps(job, ensure_ascii=False, indent=2), encoding="utf-8")
        temp.replace(dest)

    def checkpoint(self, task):
        return self.models_dir / MODELS[task]["folder"]

    def checkpoint_found(self, task):
        path = self.checkpoint(task)
        try:
            return path.is_dir() and any(path.iterdir())
        except OSError:
            return False

    def status(self):
        return {"engine": (self.wan_dir / "generate.py").is_file(),
                "gpus": gpu_info(),
                "models": {key: {**model, "found": self.checkpoint_found(key)}
                           for key, model in MODELS.items()}}

    def preflight(self):
        """Explicitly probe the configured inference interpreter, not this server's Python."""
        script = (
            "import json,sys,importlib.util; "
            "import torch; "
            "print(json.dumps({'python':sys.version.split()[0],"
            "'torch':str(torch.__version__),"
            "'cudaVersion':torch.version.cuda,"
            "'cudaReady':bool(torch.cuda.is_available()),"
            "'flashAttention':importlib.util.find_spec('flash_attn') is not None}))"
        )
        result = {"engine": (self.wan_dir / "generate.py").is_file(),
                  "gpus": gpu_info(), "models": {key: self.checkpoint_found(key) for key in MODELS},
                  "runtime": None, "runtimeError": None}
        try:
            proc = subprocess.run([self.python, "-c", script], capture_output=True,
                                  text=True, timeout=25, check=True, cwd=self.wan_dir)
            result["runtime"] = json.loads(proc.stdout.strip().splitlines()[-1])
        except subprocess.TimeoutExpired:
            result["runtimeError"] = "Python/CUDA probe timed out."
        except (OSError, subprocess.SubprocessError, ValueError, IndexError):
            result["runtimeError"] = "Cannot import PyTorch in the configured Wan environment."
        return result

    def history(self):
        with self.lock:
            return [dict(job) for job in sorted(self.jobs.values(),
                                                key=lambda row: row["createdAt"], reverse=True)]

    def logs(self, job_id):
        path = self.data_dir / job_id / "job.log"
        if not path.is_file():
            return ""
        with path.open("rb") as file:
            file.seek(max(0, path.stat().st_size - 32000))
            return file.read().decode("utf-8", errors="replace")

    def get(self, job_id):
        with self.lock:
            if job_id not in self.jobs:
                raise KeyError("Job not found.")
            return dict(self.jobs[job_id])

    def submit(self, data):
        settings, image = validate(data)
        if settings["seed"] == -1:
            settings["seed"] = secrets.randbelow(2**32)
        if not (self.wan_dir / "generate.py").is_file():
            raise ValueError("Wan2.2 is not configured. See the setup guide.")
        if not self.checkpoint_found(settings["model"]):
            raise ValueError("The selected checkpoint directory is missing or empty.")
        if not gpu_info():
            raise ValueError("No NVIDIA GPU detected by nvidia-smi. Check the driver and environment.")
        with self.lock:
            if self.stopping:
                raise ValueError("Studio is shutting down.")
            if sum(job["status"] in ACTIVE for job in self.jobs.values()) >= 8:
                raise ValueError("Queue is full (8 jobs). Cancel or wait for an existing job.")
            job_id = uuid.uuid4().hex
            job_dir = self.data_dir / job_id
            job_dir.mkdir()
            try:
                if image:
                    raw, suffix = image
                    (job_dir / ("reference" + suffix)).write_bytes(raw)
                job = {"id": job_id, **settings, "status": "queued", "createdAt": now(),
                       "startedAt": None, "finishedAt": None, "message": "Waiting for the GPU",
                       "imageFile": "reference" + image[1] if image else None}
                self.persist(job)
                self.jobs[job_id] = job
            except OSError:
                shutil.rmtree(job_dir, ignore_errors=True)
                raise
            self.signal.set()
            return dict(job)

    def command(self, job):
        folder = self.data_dir / job["id"]
        args = [self.python, "-u", str(self.wan_dir / "generate.py"),
                "--task", job["model"], "--size", job["size"],
                "--ckpt_dir", str(self.checkpoint(job["model"])),
                "--save_file", str(folder / "output.mp4"),
                "--prompt=" + job["prompt"], "--frame_num", str(job["frames"]),
                "--sample_steps", str(job["steps"]), "--base_seed", str(job["seed"]),
                "--offload_model", "True" if job["offload"] else "False",
                "--convert_model_dtype"]
        if job["offload"]:
            args.append("--t5_cpu")
        if job["imageFile"]:
            args.extend(["--image", str(folder / job["imageFile"])])
        return args

    def cancel(self, job_id):
        with self.lock:
            job = self.jobs[job_id]
            if job["status"] == "queued":
                job.update(status="cancelled", message="Cancelled before starting", finishedAt=now())
            elif job["status"] == "running":
                job.update(status="cancelling", message="Stopping inference")
                if self.running_id == job_id and self.process:
                    process = self.process
                    try:
                        process.terminate()
                    except ProcessLookupError:
                        pass
                    def kill_if_needed():
                        try:
                            process.wait(timeout=10)
                        except subprocess.TimeoutExpired:
                            process.kill()
                    threading.Thread(target=kill_if_needed, daemon=True).start()
            self.persist(job)
            return dict(job)

    def work(self):
        while not self.stopping:
            self.signal.wait()
            with self.lock:
                if self.stopping:
                    return
                queued = [job for job in self.jobs.values() if job["status"] == "queued"]
                if not queued:
                    self.signal.clear()
                    continue
                job = min(queued, key=lambda item: item["createdAt"])
                job_id = job["id"]
                folder = self.data_dir / job_id
                job.update(status="running", startedAt=now(), message="Wan inference is running")
                self.persist(job)
                self.running_id = job_id
                log = None
                try:
                    log = (folder / "job.log").open("wb")
                    self.process = subprocess.Popen(self.command(job), cwd=self.wan_dir,
                                                    stdout=log, stderr=subprocess.STDOUT,
                                                    shell=False)
                    process = self.process
                except OSError as exc:
                    if log:
                        log.close()
                    job.update(status="failed", message=str(exc), finishedAt=now())
                    self.persist(job)
                    self.running_id = self.process = None
                    continue
            try:
                code = process.wait()
            finally:
                log.close()
            with self.lock:
                output = folder / "output.mp4"
                if job["status"] == "cancelling":
                    status, message = "cancelled", "Inference stopped"
                elif code == 0 and output.is_file() and output.stat().st_size:
                    status, message = "completed", "Video ready"
                else:
                    status, message = "failed", f"Inference exited with code {code}. Review the log."
                job.update(status=status, message=message, finishedAt=now())
                self.running_id = self.process = None
                self.persist(job)

    def close(self):
        with self.lock:
            self.stopping = True
            for job in list(self.jobs.values()):
                if job["status"] in {"queued", "running"}:
                    self.cancel(job["id"])
            self.signal.set()
        self.worker.join(timeout=12)


class Handler(BaseHTTPRequestHandler):
    server_version = "WanStudio/1.0"
    protocol_version = "HTTP/1.0"

    @property
    def studio(self):
        return self.server.studio

    def response_headers(self, content_type, length, status=200, extra=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()

    def respond(self, value, status=200):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.response_headers("application/json; charset=utf-8", len(body), status)
        self.wfile.write(body)

    def trusted(self, mutation=False):
        port = self.server.server_port
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        if self.headers_get("Host") not in hosts:
            return False
        origin = self.headers_get("Origin")
        if mutation and origin is not None and origin not in {"http://" + h for h in hosts}:
            return False
        if mutation and self.headers_get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            return False
        return True

    def headers_get(self, name):
        # BaseHTTPRequestHandler exposes incoming HTTP headers as an instance attribute.
        return self.headers.get(name)

    def send_bytes(self, content_type, body):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def serve_video(self, path):
        size = path.stat().st_size
        start, end, code = 0, size - 1, 200
        range_header = self.headers_get("Range")
        if range_header:
            match = re.fullmatch(r"bytes=(\d*)-(\d*)", range_header)
            try:
                if not match or not (match[1] or match[2]):
                    raise ValueError
                if match[1]:
                    start = int(match[1])
                    end = min(size - 1, int(match[2])) if match[2] else size - 1
                else:
                    start = max(0, size - int(match[2]))
                if start > end or start >= size:
                    raise ValueError
                code = 206
            except ValueError:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
        self.send_response(code)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        with path.open("rb") as video:
            video.seek(start)
            remaining = end - start + 1
            while remaining:
                chunk = video.read(min(256 * 1024, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)

    def do_GET(self):
        if not self.trusted():
            self.respond({"error": "Use http://127.0.0.1 on the configured port."}, 403)
            return
        path = urlsplit(self.path).path
        static = {"/": ("index.html", "text/html; charset=utf-8"),
                  "/style.css": ("style.css", "text/css; charset=utf-8"),
                  "/app.js": ("app.js", "text/javascript; charset=utf-8")}
        try:
            if path in static:
                name, content_type = static[path]
                self.send_bytes(content_type, (WEB / name).read_bytes())
            elif path == "/api/status":
                self.respond(self.studio.status())
            elif path == "/api/preflight":
                self.respond(self.studio.preflight())
            elif path == "/api/jobs":
                self.respond(self.studio.history())
            elif m := re.fullmatch(r"/api/jobs/([a-f0-9]{32})/(log|video)", path):
                job = self.studio.get(m[1])
                if m[2] == "log":
                    self.respond({"log": self.studio.logs(m[1])})
                elif job["status"] == "completed":
                    self.serve_video(self.studio.data_dir / m[1] / "output.mp4")
                else:
                    self.respond({"error": "Video is not ready."}, 404)
            else:
                self.respond({"error": "Not found."}, 404)
        except (KeyError, FileNotFoundError):
            self.respond({"error": "Not found."}, 404)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_POST(self):
        if not self.trusted(mutation=True):
            self.respond({"error": "Cross-origin request blocked."}, 403)
            return
        try:
            if self.headers_get("Content-Type") != "application/json":
                raise ValueError("Expected application/json.")
            length = int(self.headers_get("Content-Length") or "0")
            if not 0 < length <= MAX_BODY:
                raise ValueError("Invalid or oversized request.")
            data = json.loads(self.rfile.read(length))
            path = urlsplit(self.path).path
            if path == "/api/jobs":
                self.respond(self.studio.submit(data), 201)
            elif m := re.fullmatch(r"/api/jobs/([a-f0-9]{32})/cancel", path):
                self.respond(self.studio.cancel(m[1]))
            else:
                self.respond({"error": "Not found."}, 404)
        except (ValueError, TypeError, UnicodeError) as exc:
            self.respond({"error": str(exc)}, 400)
        except KeyError:
            self.respond({"error": "Job not found."}, 404)
        except OSError as exc:
            self.respond({"error": f"Local I/O error: {exc}"}, 500)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wan-dir", required=True, help="Path to the official Wan2.2 clone")
    parser.add_argument("--models-dir", help="Directory containing original Wan checkpoint folders (default: wan-dir)")
    parser.add_argument("--data-dir", default=str(Path(__file__).resolve().parent / "data"))
    parser.add_argument("--python", default=sys.executable, help="Python executable in the Wan environment")
    parser.add_argument("--port", type=int, default=7860)
    args = parser.parse_args()
    studio = Studio(args.wan_dir, args.models_dir or args.wan_dir, args.data_dir, args.python)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.studio = studio
    print(f"Wan Studio: http://127.0.0.1:{server.server_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        studio.close()


if __name__ == "__main__":
    main()
