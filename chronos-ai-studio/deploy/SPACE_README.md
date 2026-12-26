---
title: Chronos AI Studio
emoji: 🎬
colorFrom: blue
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

CHRONOS AI Studio is an approval-gated video production workspace. Set a private
`CHRONOS_TOKEN` secret (minimum 24 characters) in your Space settings before
starting. CPU Basic is sufficient for the no-model 2D motion engine. Select
"motion" in the brief for a lightweight run. The application will require the
token for all project, media and export APIs.

Free Space runtime storage is ephemeral, and the app can sleep. Export finished
projects before a restart. This is not an always-on hosted database. The optional
Wan and Ollama workers require separately configured endpoints and compute.
This build does not allocate paid resources.
