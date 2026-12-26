# CHRONOS AI Studio v0.1.0 — implementation verification

Date: 2026-12-26

## Local integration tests

- `python -m unittest discover -s tests -v`: **10 passed**, 0 failures.
- Tests cover persisted planning, provenance and upstream linters, default medium target, access token, input validation, script and final approvals, stale revision rejection, state/path validation, a real narrated short MP4 with ZIP integrity, and an Ollama interface test double covering four role calls.
- `node --check chronos/static/app.js`: passed.
- `python -m compileall -q chronos`: passed.

## Full medium fixture

`PYTHONPATH=. python examples/run_medium.py` completed.

| Measurement | Observed |
|---|---:|
| Requested duration | 5 minutes |
| Script words | 736 |
| Actual duration | 263.853 seconds (4:24) |
| Video codec | H.264 |
| Audio codec | AAC |
| Resolution | 1280×720 |
| Technical QA | Passed |
| ZIP integrity | Passed |
| Suggested chapters | Upstream tool returned valid |
| Final state | Released (automated fixture approvals only) |

The fixture MP4 frame was inspected. Visuals are simple CPU-generated original motion graphics and synthetic narration; captions require listening review. Upstream hookscore.py emits an unclosed-file ResourceWarning from the original script, but the scoring results and tests succeed. FastAPI's test client emits a dependency deprecation warning in the available environment.

## Not verified

- Browser E2E: local browser launcher exists but underlying Chromium executable is missing. API and JS syntax were tested; full visual and browser interaction testing remains open.
- Docker daemon not installed. The container build is prepared but unexecuted.
- Live Ollama model inference was not run, only the JSON adapter contract was tested with a test double.
- Remote GitHub Actions and live cloud deployment were not run. No remote repository was modified; original upstream is read-only to the user's connection.
- No YouTube account access, OAuth or publishing was attempted.
