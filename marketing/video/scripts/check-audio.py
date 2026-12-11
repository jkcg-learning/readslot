"""Check narration locally using a small speech model; no video or voice upload occurs."""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("video", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[3]
pcm = subprocess.check_output([
    "ffmpeg", "-v", "error", "-i", str(args.video), "-f", "f32le",
    "-ac", "1", "-ar", "16000", "pipe:1",
])
model = WhisperModel("tiny.en", device="cpu", compute_type="int8", download_root=str(root / ".cache/whisper"))
segments, info = model.transcribe(np.frombuffer(pcm, dtype=np.float32), beam_size=3, language="en", condition_on_previous_text=False, vad_filter=True)
result = [{"start": segment.start, "end": segment.end, "text": segment.text} for segment in segments]
report = root / ".local/narration/transcript.json"
report.parent.mkdir(parents=True, exist_ok=True)
report.write_text(json.dumps(result, indent=2) + "\n")
for segment in result:
    print(f"{segment['start']:.1f}-{segment['end']:.1f}: {segment['text']}", flush=True)
