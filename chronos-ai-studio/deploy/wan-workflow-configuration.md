# Connect Wan 2.2 through an operator-managed ComfyUI worker

1. On a compatible GPU worker, install ComfyUI and the desired Wan 2.2 text-to-video model and assets using official instructions. Models, custom nodes and hardware are intentionally not bundled.
2. Use the official Wan 2.2 workflow template or a workflow you control. Run it manually first; produce a silent landscape MP4 with SaveVideo or an equivalent output node.
3. Export the workflow in **API format**, not editor format. In its node inputs, replace the positive prompt string with the exact string `__CHRONOS_PROMPT__`, the output filename prefix with `__CHRONOS_PREFIX__`, and optionally replace the sampler seed with the string `__CHRONOS_SEED__`. CHRONOS substitutes typed values before sending the graph.
4. Set `CHRONOS_COMFY_URL` to your private ComfyUI base URL and `CHRONOS_COMFY_WORKFLOW` to the trusted API JSON path (in Compose, mount under `/workflows`). If an HTTPS gateway accepts bearer tokens, set `CHRONOS_COMFY_TOKEN` as a secret.
5. Select Wan in the production brief. Only cinematic scenes request the GPU service, and only after the script approval gate. CHRONOS submits the graph, waits for its specific prompt ID, downloads the associated output file, validates duration/video track/size, and composites it with the original graphics and narration.
6. If the worker fails, the pipeline records render failure instead of quietly replacing the advanced engine. Fix the service and retry, or reject/revise the brief.

Operator controls the workflow; project input cannot supply arbitrary graph JSON, URLs, filenames or commands. Use a private network/HTTPS authenticated gateway. Do not expose an unauthenticated ComfyUI endpoint to the public internet.

Official references:
- https://github.com/Comfy-Org/docs/blob/main/development/comfyui-server/comms_routes.mdx
- https://comfy.org/hub/workflows/wan-2-2-5b-video-generation-f83ee3caa04e/
- https://huggingface.co/Comfy-Org/Wan-2.2

The HTTP protocol and response format are tested using a mock transport. Actual model inference is not tested in the development environment and may vary by your workflow/ComfyUI release.
