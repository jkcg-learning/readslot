"""Render the owner's Phonon clone locally and fit each narration to its scene in seconds."""

import argparse
import json
import subprocess
from pathlib import Path

import ptts

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--voice", required=True, type=Path)
args = parser.parse_args()
video = Path(__file__).resolve().parents[1]
raw = video.parents[1] / ".local" / "narration"
raw.mkdir(parents=True, exist_ok=True)
output = video / "public"
output.mkdir(parents=True, exist_ok=True)
scenes = json.loads((video / "scenes.json").read_text())
tts = ptts.TTS(lang="en", quant="q8", seed=424242)
tts.add_voice("owner", str(args.voice.resolve()))
report = []
for index, scene in enumerate(scenes):
    original = raw / f"scene-{index}.wav"
    duration = tts.save(str(original), scene["narration"], voice="owner", seed=424242 + index)
    speed = max(1.0, duration / (scene["duration"] - 0.15))
    if speed > 1.35:
        raise RuntimeError(f"Scene {index} needs shorter narration: {duration:.2f} seconds")
    target = output / f"narration-{index}.wav"
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-y", "-i", str(original),
        "-af", f"atempo={speed:.6f},apad,atrim=duration={scene['duration']}",
        "-ar", "48000", "-ac", "1", str(target),
    ], check=True)
    report.append({"scene": index, "raw_seconds": duration, "slot_seconds": scene["duration"], "speed": speed})
    print(f"Scene {index}: {duration:.2f}s voice, {scene['duration']}s scene", flush=True)
(raw / "report.json").write_text(json.dumps(report, indent=2) + "\n")
print("Owner-clone narration rendered locally.", flush=True)
