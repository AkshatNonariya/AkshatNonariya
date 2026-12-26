# CHRONOS AI Studio

CPU-first, approval-gated, multi-agent YouTube production workspace. Version 0.2.0 is an executable Phase 2 MVP, based on the MIT-licensed [youtube-agent-skill](https://github.com/Jakeschincariol/youtube-agent-skill) toolkit by Jakeschincariol. Its original license, skills, and Python utilities are in `vendor/youtube-agent-skill/`. See `UPSTREAM.md` there for provenance.

## What's implemented

- **Mixed niches**, English narration, hybrid motion graphics, default target of five minutes (supported medium range 4–8 minutes).
- Eight checkpointed role agents: researcher, strategy, scriptwriter, storyboard, packaging, editorial QA, voice/motion render, and technical QA.
- Separate deterministic offline agents and optional local/self-hosted Ollama-backed research, strategy, scriptwriting and packaging. The offline path builds an evidence-based draft from your supplied notes; it is not autonomous web research.
- SQLite state, revision checks, restart recovery, audit log, failed-render retry.
- Human approval is mandatory before rendering and again before the final export. The API enforces these checks, not just the UI.
- Original CPU motion graphics, optional user-owned reference image, actual Blender 3D scene animation, optional operator-configured Wan/ComfyUI video worker, English CPU narration or optional neural Piper voice, H.264/AAC MP4, measured-cue SRT/WebVTT subtitles, thumbnail, metadata, chapter suggestions, edit review and zipped export.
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
python -m uvicorn chronos.api:app --host 127.0.0.1 --port 7860 --workers 1 --no-access-log
```

Open `http://127.0.0.1:7860`. Add a topic and substantive research notes, optionally upload a licensed image, click Create & run planning, review the script, approve rendering, inspect the video, then approve the export.

Without sources, an offline draft is intentionally generic and may fail the 4–8 minute duration check. Give the studio roughly 600–900 words' worth of substantive source material or configure a model. Do not publish until you have independently verified sources, captions, media rights and claims.

## Optional AI model

Run Ollama on a machine or private network you control, pull a suitable model, and set:

```sh
export OLLAMA_URL=http://127.0.0.1:11434
export OLLAMA_MODEL=qwen2.5:3b
python -m uvicorn chronos.api:app --host 127.0.0.1 --port 7860 --workers 1 --no-access-log
```

Model calls use JSON contracts with validated source IDs and duration ranges. The adapter is optional, not a hosted free inference guarantee. The studio checks the configured endpoint and installed-model availability through its authenticated settings endpoint. For a private HTTPS gateway, set the optional secret CHRONOS_OLLAMA_TOKEN. No model is installed by this application. In cloud deployment use a private/secured Ollama endpoint; do not expose an unauthenticated Ollama service to the public internet.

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

GitHub Actions can test the repo and render a fixture in the cloud, uploading an export artifact. This is a cloud CI job, not a live deployment. The workflow has not been executed on GitHub in this environment. The sample CLI approvals apply to fixtures only. Phase 2 CI adds a real Blender preview job, a Docker build/start smoke job, and a deployable Docker Space artifact.

## Phase 2 production engines

### Visuals

Choose **Auto**, **Motion**, **Blender**, or **Wan** on the dashboard. Existing
projects default to Motion; new dashboard projects default to Auto. Auto never
invokes the GPU service. Motion is CPU-only. Blender adds short original 3D
animation loops to cinematic scenes (orbit, network or data geometry). The 2D
infographic scenes remain in the edit, keeping a hybrid production style.

Install Blender locally or build the optional Docker variant:

```sh
docker build --build-arg WITH_BLENDER=1 -t chronos-blender .
```

Blender preview uses 8 rendered frames and regular video uses 16 rendered frames
per cinematic clip, assembled into loops for the scene duration. This is a
lightweight, original visual system rather than photorealistic AI animation.
Wan uses an operator-provided GPU endpoint and API-format workflow, with no
silent fallback. See [configuration](deploy/wan-workflow-configuration.md).

### Narration and captions

The default Flite backend is offline. Optional Piper neural voice requires the
`piper` executable and a licensed voice model (.onnx and .onnx.json). If using Docker, build with WITH_PIPER=1 and mount the licensed voice files on the worker. Set
`CHRONOS_PIPER_MODEL=/path/to/voice.onnx`; ensure the executable is installed on
the worker. Review the individual voice's license before publishing. Both engines
write measured cue timestamps; final QA checks positive, monotonic, in-range
caption intervals. The render manifest records the actual engine for every scene.

### Free CPU cloud package

Run:

```sh
python scripts/prepare_space.py space-package
```

Create a Docker Space in your own Hugging Face account using CPU Basic hardware
and upload the generated directory's contents. Set the private `CHRONOS_TOKEN`
secret (at least 24 random characters) in the Space settings. Use Motion to avoid
GPU requirements. The generated Docker image uses ephemeral writable storage
for the free option: projects can be lost on restart, so export finished work.
No paid persistent volume, GPU, or inference provider is provisioned.

Official settings: https://huggingface.co/docs/hub/en/spaces-sdks-docker and
https://huggingface.co/docs/hub/spaces-overview . For permanent data use a
user-controlled durable volume on your own Docker host.

## Tests

```sh
python -m unittest discover -s tests -v
node --check chronos/static/app.js
python -m chronos.cli demo --output demo-data
python -m chronos.cli demo --output blender-demo --visual-engine blender
PYTHONPATH=. python examples/run_medium.py --visual-engine blender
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
- Hybrid visuals combine the original 2D graphics with real procedural Blender 3D geometry when the Blender engine is selected. The optional Wan/ComfyUI adapter supports true text-to-video when connected to a working GPU worker; no model weights or GPU service are bundled. No licensed stock footage or music is fetched.
- Caption cues are synthesized separately, timed using actual PCM sample counts, and exported as SRT and WebVTT. This is not word-level forced alignment; review pronunciation, sentence pacing and timing before uploading.
- The 4–8 minute target is a QA gate for regular productions. Preview mode is exempt. Actual duration depends on spoken text. Rejected projects can revise the brief and replan; preview renders are not automatically publication-ready.
- YouTube upload is deliberately manual; no OAuth tokens or account publishing permission are present.
- Docker and Compose configuration are provided, plus a Docker Space package builder. Live hosting still requires your cloud account and secrets; free hardware can sleep and lose ephemeral data. Browser E2E is not verified in this development environment.

## Phase 3 — documentary production

Version 0.3.0 adds an editorial timeline renderer that is distinct from the
legacy graphic-card workflow. It generates full-frame maps with actual
public-domain Natural Earth coastline data, procedural shaded texture,
keyframed cameras, animated routes and vessel markers, location pulses,
geographic labels, full-frame illustration cutaways and cinematic titles.
The audio finisher independently levels narration, score and effects, ducks
the original score beneath the voice and limits the final stereo mix.

### Import an editor-authored documentary

Use **Import documentary** in the dashboard or send a ZIP as the raw request
body to `POST /api/documentary/import` (bearer token if configured). The ZIP must
contain only these root-level files:

- `plan.json`: a contiguous timeline, geographic bounds, camera keys, route
  points, labels, pulse cues, source URLs, media notes and narration captions.
  See `examples/suez_documentary.json` for a complete 40-second plan.
- `narration.wav`, `score.wav`, `effects.wav`: original or authorized PCM16
  stems, mono or stereo, 8–48 kHz, aligned to the timeline (within one second).
- PNG art for each illustration shot; filenames must be simple basenames.

Import validates media, scope, file sizes, caption order and camera bounds.
The project enters `awaiting_script_approval` immediately. The imported script
and media notes are visible before rendering. The existing script approval,
technical QA, playback and final approval gate then apply; export remains
locked until the viewer approves. Rejected imports can be revised by
uploading a new bundle. Nothing is automatically published.

For local rendering of a review pilot (not an approval or release):

```bash
python -m chronos.documentary examples/suez_documentary.json \
  --assets /path/to/illustrations --narration /path/to/narration.wav \
  --score /path/to/score.wav --effects /path/to/effects.wav \
  --output documentary-preview.mp4
```

The CLI renders 1080p by default; `--preview` renders 720p. The example needs
an original/authorized `canal-construction.png` and independently generated
or recorded audio stems; media files are not committed to Git. The example
is intentionally short for creative approval. Longer imported timelines can
run 4–8 minutes.

The chart is **illustrative geography**, not measured terrain or satellite
footage. Supported atlas extent currently covers Europe, Africa and western
Asia. Adding other regions requires licensed/public-domain geography. This
phase does not automatically author editorial timelines via an LLM; the
existing multi-agent drafting workflow remains available for legacy visual
engines. Automatic research-to-documentary scene generation and hosted
voice/music generation are future integration work. No extra paid service
is necessary for rendering imported assets.

## Phase 4 — narration-first sound, motion graphics and YouTube publishing

- The documentary mastering engine centers the spoken voice, high-passes
  narration at 110 Hz, reduces low/mid muddiness, adds modest presence EQ,
  compresses vocal dynamics and ducks both separately levelled score and
  effects. Final target is -16 LUFS with true-peak limiting. Playback review
  is still required; this is not guaranteed speech recognition or voice cloning.
- Map routes have directional ship silhouettes, animated wake dashes, flowing
  route accents and progressive traces. The Suez example adds a conceptual,
  animated construction diagram and more active illustration camera/dust.
  The diagram is illustrative, not surveyed or archival footage.
- Approved media can now be uploaded privately through official Google OAuth
  and resumable YouTube Data API v3 uploads. The dashboard displays the
  verified destination, metadata/audience, final upload approval, progress,
  recovery and private YouTube Studio link. An explicit follow-up action can
  set the approved thumbnail. Captions remain available for manual upload.
- [YouTube setup guide](YOUTUBE_SETUP.md) explains Google Cloud API activation,
  private server environment variables, OAuth connection and safe recovery.
  Real Google channel consent and a live upload are still untested; automated
  tests exercise the HTTP integration with mocked Google responses.
