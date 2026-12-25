# Wan Studio

A local-first video generation workspace for the official [Wan2.2](https://github.com/Wan-Video/Wan2.2) engine. This is an independent interface, not an official Wan Team product.

## What's included

- Dark, responsive browser dashboard with text-to-video and image-to-video inputs.
- TI2V-5B, T2V-A14B, and I2V-A14B model selection with task-specific resolutions.
- Reference image uploads; frame count, steps, seed, and memory-saving controls.
- Actual `nvidia-smi` GPU telemetry and checkpoint-directory detection.
- On-demand Python/PyTorch/CUDA preflight probe (actual configured interpreter).
- Reuse previous generation settings; random seeds are resolved and stored before inference. Reattach the original image for repeat image jobs.
- Single-GPU inference queue (up to eight active jobs), cancellation, persisted job history, logs, MP4 preview and download.

No render is simulated. The app calls the installed official `generate.py` CLI with a Python subprocess. Speech-to-video and Wan-Animate are not included in this version.

## Requirements

- Python 3.10+ for this dashboard; use a Python version supported by your Wan/PyTorch installation.
- Official Wan2.2 source, its CUDA-enabled dependencies, and at least one set of model weights.
- Compatible NVIDIA GPU and current driver. The official examples use 24 GB VRAM for TI2V-5B and 80 GB for the A14B models. Lower-memory configurations may fail; disk and system RAM needs are separate.
- Git and ample free disk space for model checkpoints.

The dashboard itself uses the Python standard library and does not require Node.js, a cloud API key, or a frontend build.

## Quick start

Use the same GPU-enabled Linux/WSL or other supported environment for inference and the dashboard. The official build instructions are the source of truth for platform-specific dependencies, especially FlashAttention.

1. Clone the two repositories into the same parent folder.

   ```sh
   git clone https://github.com/Wan-Video/Wan2.2.git
   git clone https://github.com/AkshatNonariya/AkshatNonariya.git
   ```

2. Prepare the official Wan environment and download the 5B hybrid model. Follow the [official installation guide](https://github.com/Wan-Video/Wan2.2/blob/main/README.md#run-wan22) and [PyTorch install guide](https://pytorch.org/get-started/locally/) to select a CUDA build compatible with your driver. In the activated environment, from the Wan2.2 directory:

   ```sh
   pip install -r requirements.txt
   pip install -U huggingface_hub
   hf download Wan-AI/Wan2.2-TI2V-5B --local-dir ./Wan2.2-TI2V-5B
   ```

   If FlashAttention fails, install the other dependencies and follow the upstream troubleshooting guide before proceeding. Verify the NVIDIA driver and CUDA-enabled PyTorch:

   ```sh
   nvidia-smi
   python -c "import torch; print(torch.__version__, torch.cuda.is_available())"
   ```

3. Go back to the parent folder, then start the dashboard using the same activated Python environment.

   ```sh
   cd ..
   cd AkshatNonariya/wan-studio
   python server.py --wan-dir ../../Wan2.2
   ```

4. Open **http://127.0.0.1:7860** in your browser, select a detected model and generate a video.

To run other checkpoints, download the original weights from [Wan-AI on Hugging Face](https://huggingface.co/Wan-AI/). The models directory should contain `Wan2.2-TI2V-5B`, `Wan2.2-T2V-A14B`, and/or `Wan2.2-I2V-A14B` as subfolders. Custom paths:

```sh
python server.py --wan-dir /path/to/Wan2.2 --models-dir /path/to/models --python /path/to/venv/bin/python --port 7860
```

Use **Run preflight** in System overview to inspect Python, PyTorch, CUDA and FlashAttention availability.

Checkpoint detection checks that a directory exists and contains files, not that every weight is valid. Physical GPU telemetry is not a substitute for verifying CUDA-enabled PyTorch. Use the runtime log if inference fails.

## Privacy and deployment

The server binds to 127.0.0.1, rejects cross-origin writes, and does not execute shell commands supplied by the browser. Prompts, reference images, videos and logs remain in the local `data/` directory and are excluded from Git. Data persists until you delete it. This is a single-user local tool without multi-user authentication; **do not expose it publicly**. A stopped server marks unfinished jobs as failed on restart.

Run tests from this folder with `python -m unittest -v`. They use a temporary fake inference CLI to check job orchestration without downloading models; they do not validate real GPU generation.

## Attribution

Wan Studio is an independent dashboard built around [Wan-Video/Wan2.2](https://github.com/Wan-Video/Wan2.2). Wan2.2 and its weights are distributed under their upstream Apache-2.0 license. Model code and weights are not bundled.
