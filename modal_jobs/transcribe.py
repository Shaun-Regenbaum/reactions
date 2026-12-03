"""Transcribe a local recording with large-v3 on a temporary Modal app.

Usage (from the repository root):
    modal run modal_jobs/transcribe.py --audio /path/to/audio.mp3 --output transcript.json

Optional: --language he (otherwise detected automatically).
Audio is uploaded to Modal. Only model weights are stored in the cache volume.
Diarization is not implemented: speaker is always null, even with HF_TOKEN set.
"""

import io
import json
import os
from pathlib import Path
import tempfile

import modal


MODEL = "large-v3"
CACHE_DIR = "/model-cache"
MAX_AUDIO_BYTES = 256 * 1024 * 1024

app = modal.App("reactions-prototype-transcribe")
weights = modal.Volume.from_name(
    "reactions-prototype-whisper-weights", create_if_missing=True
)
image = (
    modal.Image.from_registry(
        "nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04", add_python="3.11"
    )
    .apt_install("libgomp1")
    .pip_install("faster-whisper==1.2.1", "ctranslate2==4.6.0")
    .env({"HF_HOME": CACHE_DIR, "HF_HUB_DISABLE_TELEMETRY": "1"})
)


@app.function(
    image=image,
    gpu="L4",
    timeout=3600,
    scaledown_window=60,
    max_containers=1,
    volumes={CACHE_DIR: weights},
)
def transcribe(audio_bytes: bytes, language: str = "") -> dict:
    from faster_whisper import WhisperModel

    if not audio_bytes or len(audio_bytes) > MAX_AUDIO_BYTES:
        raise ValueError("Audio must be nonempty and no larger than 256 MiB.")
    model = WhisperModel(
        MODEL,
        device="cuda",
        compute_type="float16",
        download_root=CACHE_DIR,
    )
    # Save downloaded weights before inference so a later failure keeps the cache.
    weights.commit()
    segments, info = model.transcribe(
        io.BytesIO(audio_bytes),
        language=language or None,
        task="transcribe",
        beam_size=5,
        vad_filter=True,
        condition_on_previous_text=False,
    )
    # Inference happens while consuming this iterator, not at transcribe().
    result = [
        {
            "id": segment.id,
            "text": segment.text.strip(),
            "start": segment.start,
            "end": segment.end,
            "speaker": None,
        }
        for segment in segments
    ]
    return {
        "segments": result,
        "language": info.language,
        "language_probability": info.language_probability,
        "duration": info.duration,
        "duration_after_vad": info.duration_after_vad,
        "timestamp_unit": "seconds",
        "model": MODEL,
        "engine": "faster-whisper",
        "task": "transcribe",
        "diarization": {"status": "not_implemented"},
    }


@app.local_entrypoint()
def main(audio: str, output: str, language: str = ""):
    source = Path(audio).expanduser().resolve(strict=True)
    destination = Path(output).expanduser().resolve()
    if not source.is_file():
        raise ValueError("--audio must point to a local file.")
    if source == destination:
        raise ValueError("--output must not overwrite the input audio.")
    if destination.exists() and not destination.is_file():
        raise ValueError("--output must be a file path, not a directory.")
    if not 0 < source.stat().st_size <= MAX_AUDIO_BYTES:
        raise ValueError("Audio must be nonempty and no larger than 256 MiB.")
    with source.open("rb") as handle:
        audio_bytes = handle.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes or len(audio_bytes) > MAX_AUDIO_BYTES:
        raise ValueError("Audio changed size while reading; expected nonempty audio up to 256 MiB.")

    destination.parent.mkdir(parents=True, exist_ok=True)
    # Check write access before paying for inference; replace atomically on success.
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=destination.parent,
            prefix=f".{destination.name}.", suffix=".tmp", delete=False,
        ) as handle:
            temporary_path = Path(handle.name)
            result = transcribe.remote(audio_bytes, language.strip().lower())
            result["source"] = source.name
            json.dump(result, handle, ensure_ascii=False, indent=2, allow_nan=False)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary_path, destination)
        temporary_path = None
    finally:
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)
    print(f"Saved {len(result['segments'])} segments to {destination}")
