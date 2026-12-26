# CHRONOS AI Studio

CPU-first, approval-gated, multi-agent YouTube production workspace. Version 0.1.0 is an executable MVP, based on the MIT-licensed [youtube-agent-skill](https://github.com/Jakeschincariol/youtube-agent-skill) toolkit by Jakeschincariol. Its original license, skills, and Python utilities are in `vendor/youtube-agent-skill/`. See `UPSTREAM.md` there for provenance.

## What's implemented

- **Mixed niches**, English narration, hybrid motion graphics, default target of five minutes (supported medium range 4–8 minutes).
- Eight checkpointed role agents: researcher, strategy, scriptwriter, storyboard, packaging, editorial QA, voice/motion render, and technical QA.
- Separate deterministic offline agents and optional local/self-hosted Ollama-backed research, strategy, scriptwriting and packaging. The offline path builds an evidence-based draft from your supplied notes; it is not autonomous web research.
- SQLite state, revision checks, restart recovery, audit log, failed-render retry.
- Human approval is mandatory before rendering and again before the final export. The API enforces these checks, not just the UI.
- Original procedural graphics, optional user-owned reference image, animated 2D and cinematic-style scenes, English synthesized narration, H.264/AAC MP4, approximate SRT subtitles, thumbnail, metadata, chapter suggestions, edit review and zipped export.
- Upstream hook scoring, title linting, chapter suggestions and dead-air review execute on actual project outputs. These are heuristics, not predicted view counts.
- Responsive, token-protected single-user web workspace and REST API.
- Docker deployment packaging and GitHub Actions test/demo-artifact workflow.

## Run locally

Prerequisites: Python 3.12, FFmpeg/ffprobe with the `flite`, `zoompan` filters and H.264/AAC encoding (FFmpeg packages vary by platform), and fonts such as DejaVu Sans. Use a Linux CPU instance for the simplest setup. No GPU or paid AI key is required.

```sh
python -m venv .venv
# Linux/macOS:
source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn chronos.api:app --host 127.0.0.1 --port 7860 --workers 1
```

Open `http://127.0.0.1:7860`. Add a topic and substantive research notes, optionally upload a licensed image, click Create & run planning, review the script, approve rendering, inspect the video, then approve the export.

Without sources, an offline draft is intentionally generic and may fail the 4–8 minute duration check. Give the studio roughly 600–900 words' worth of substantive source material or configure a model. Do not publish until you have independently verified sources, captions, media rights and claims.

## Optional AI model

Run Ollama on a machine or private network you control, pull a suitable model, and set:

```sh
export OLLAMA_URL=http://127.0.0.1:11434
export OLLAMA_MODEL=qwen2.5:3b
python -m uvicorn chronos.api:app --host 127.0.0.1 --port 7860 --workers 1
```

Model calls use JSON contracts with validated source IDs and duration ranges. The adapter is optional, not a hosted free inference guarantee. No model is installed by this application. In cloud deployment use a private/secured Ollama endpoint; do not expose an unauthenticated Ollama service to the public internet.

## Cloud deployment

Build the included Dockerfile with a provider accepting custom containers and durable storage. Configure a private project with CPU resources, the following environment variables, and a persistent writable data volume.

| Variable | Purpose |
|---|---|
| APP_ENV | production |
| CHRONOS_DATA | /data (mount persistent storage here) |
| CHRONOS_TOKEN | random secret of at least 24 characters |
| PORT | 7860 or provider-assigned port |
| OLLAMA_URL / OLLAMA_MODEL | optional private model endpoint and model |

```sh
docker build -t chronos-ai-studio .
# CHRONOS_TOKEN must be set in your environment (generate privately).
docker run --rm -p 127.0.0.1:7860:7860 -e CHRONOS_TOKEN -v chronos_data:/data chronos-ai-studio
```

Place the production service behind HTTPS; the application requires the token for all project API and media/export routes. Use one worker and one replica (SQLite and the in-process job queue are intentionally single-instance); restrict access and set storage/compute quotas externally. Docker daemon access and a cloud account are not bundled. Free-tier limits, persistence and runtime availability depend on the selected provider; do not enable paid resources without authorization.

GitHub Actions can test the repo and render a fixture in the cloud, uploading an export artifact. This is a cloud CI job, not a live deployment. The workflow has not been executed on GitHub in this environment. The sample CLI approvals apply to fixtures only.

## Tests

```sh
python -m unittest discover -s tests -v
node --check chronos/static/app.js
python -m chronos.cli demo --output demo-data
PYTHONPATH=. python examples/run_medium.py
```

The medium fixture is original educational material; no live YouTube upload occurs. The example is intentionally pre-approved for testing, records its fixture decisions, and does not bypass production endpoints.

## Architecture

```text
Brief -> Research -> Strategy -> Scriptwriter -> Storyboard -> Packaging
      -> Editorial QA -> [Human approval 1] -> Voice & Motion -> Technical QA
      -> [Human approval 2] -> Export ZIP
```

The API exposes health, settings, project creation and edit, planning, revision-bound decisions, rendering retry, authenticated media preview and approved ZIP download. See the interactive OpenAPI docs at `/docs`.

## Current limitations / next steps

- MVP single-user server. Not an internet-scale multi-tenant SaaS; no billing, OAuth users, distributed queues or automated storage cleanup.
- Offline mode is deterministic (not a language model); the optional Ollama integration has a test double and still requires verification against your chosen running model.
- Source URLs are stored for review, not fetched automatically. User notes are unverified; the studio does not claim independent fact checking.
- Hybrid visuals are original 2D motion graphics plus simple cinematic-style graphics and optional user-provided still images. This is not learned text-to-video, photorealistic 3D, Blender, or Wan video generation. No licensed stock footage or music is fetched.
- Captions use proportional timings, not speech recognition; listen and correct before uploading. Synthetic speech may need improvement.
- The 4–8 minute target is a QA gate for regular productions. Preview mode is exempt. Actual duration depends on spoken text. Rejected projects can revise the brief and replan; preview renders are not automatically publication-ready.
- YouTube upload is deliberately manual; no OAuth tokens or account publishing permission are present.
- Docker configuration is provided, but requires a Docker-enabled environment and an actual hosting account. Browser E2E could not run in the build environment because its installed Chromium command lacked the browser executable.
