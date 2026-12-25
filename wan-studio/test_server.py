"""Smoke tests against a temporary inference stub, never real model weights."""
import json
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest.mock import patch
from http.server import ThreadingHTTPServer

from server import Studio, Handler, validate

GPU = [{"name": "Test GPU", "totalMiB": 24576, "usedMiB": 1000, "utilization": 10}]
REQUEST = {"model": "ti2v-5B", "mode": "text", "prompt": "-- A local test", "size": "1280*704",
           "frames": 17, "steps": 5, "seed": 42, "offload": True}
STUB = """import pathlib, sys, time
args = sys.argv
print('TEST ONLY: fake inference process', flush=True)
if '--prompt=slow' in args:
    time.sleep(30)
if '--prompt=fail' in args:
    sys.exit(1)
pathlib.Path(args[args.index('--save_file') + 1]).write_bytes(b'test-video-file')
"""


class StudioTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.wan = self.root / "Wan2.2"
        self.wan.mkdir()
        (self.wan / "generate.py").write_text(STUB)
        checkpoint = self.wan / "Wan2.2-TI2V-5B"
        checkpoint.mkdir()
        (checkpoint / "test-weight").touch()
        self.gpu_patch = patch("server.gpu_info", return_value=GPU)
        self.gpu_patch.start()
        self.studio = Studio(self.wan, self.wan, self.root / "data", sys.executable)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.studio = self.studio
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.studio.close()
        self.gpu_patch.stop()
        self.temp.cleanup()

    def request(self, route, data=None, headers=None):
        h = headers or {}
        if data is not None:
            h = {"Content-Type": "application/json", **h}
        request = urllib.request.Request(self.url + route,
                                         data=json.dumps(data).encode() if data is not None else None,
                                         headers=h)
        with urllib.request.urlopen(request, timeout=5) as response:
            return response.status, response.read()

    def wait(self, job_id, expected):
        deadline = time.time() + 5
        while time.time() < deadline:
            job = self.studio.get(job_id)
            if job["status"] == expected:
                return job
            time.sleep(0.02)
        self.fail(f"Job did not reach {expected}: {job}")

    def test_static_and_status(self):
        code, page = self.request("/")
        self.assertEqual(code, 200)
        self.assertIn(b"Wan Studio", page)
        for path in ("/style.css", "/app.js"):
            self.assertEqual(self.request(path)[0], 200)
        status = json.loads(self.request("/api/status")[1])
        self.assertTrue(status["models"]["ti2v-5B"]["found"])
        self.assertTrue(status["engine"])
        self.assertEqual(status["gpus"], GPU)

    def test_job_video_log_and_persistence(self):
        code, body = self.request("/api/jobs", REQUEST)
        self.assertEqual(code, 201)
        job_id = json.loads(body)["id"]
        self.wait(job_id, "completed")
        self.assertEqual(json.loads(self.request("/api/jobs")[1])[0]["status"], "completed")
        self.assertIn(b"TEST ONLY", self.request(f"/api/jobs/{job_id}/log")[1])
        self.assertEqual(self.request(f"/api/jobs/{job_id}/video")[1], b"test-video-file")
        self.assertEqual(self.request(f"/api/jobs/{job_id}/video", headers={"Range": "bytes=0-3"}), (206, b"test"))
        self.assertEqual(json.loads((self.root / "data" / job_id / "job.json").read_text())["status"], "completed")

    def test_cancel_and_queue(self):
        slow = self.studio.submit({**REQUEST, "prompt": "slow"})
        self.wait(slow["id"], "running")
        queued = self.studio.submit(REQUEST)
        self.assertEqual(queued["status"], "queued")
        self.request(f"/api/jobs/{queued['id']}/cancel", {})
        self.assertEqual(self.studio.get(queued["id"])["status"], "cancelled")
        self.request(f"/api/jobs/{slow['id']}/cancel", {})
        self.wait(slow["id"], "cancelled")

    def test_random_seed_is_recorded(self):
        with patch("server.secrets.randbelow", return_value=789):
            job = self.studio.submit({**REQUEST, "seed": -1})
        self.assertEqual(job["seed"], 789)
        self.wait(job["id"], "completed")
        self.assertEqual(self.studio.get(job["id"])["seed"], 789)

    def test_preflight(self):
        with patch("server.subprocess.run") as run:
            run.return_value.stdout = '{"python":"3.12","torch":"2.4","cudaVersion":"12.4","cudaReady":true,"flashAttention":true}'
            code, body = self.request("/api/preflight")
        self.assertEqual(code, 200)
        self.assertTrue(json.loads(body)["runtime"]["cudaReady"])

    def test_failure(self):
        job = self.studio.submit({**REQUEST, "prompt": "fail"})
        self.wait(job["id"], "failed")

    def test_validation_and_origin(self):
        for value in ({**REQUEST, "frames": 16}, {**REQUEST, "mode": "image"}, {**REQUEST, "size": "999*999"}):
            with self.assertRaises(ValueError):
                validate(value)
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.request("/api/jobs", REQUEST, {"Origin": "https://example.com"})
        self.assertEqual(error.exception.code, 403)
        with self.assertRaises(urllib.error.HTTPError) as error:
            self.request("/api/jobs", {**REQUEST, "model": "invalid"})
        self.assertEqual(error.exception.code, 400)


if __name__ == "__main__":
    unittest.main()
