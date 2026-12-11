import { spawnSync } from "node:child_process";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const output = join(root, "artifacts");
const { version } = JSON.parse(
  await readFile(join(root, "package.json"), "utf8"),
);
const extensionZip = `readslot-${version}-chrome.zip`;
const movie = join(root, "marketing/video/out/readslot-demo.mp4");
await mkdir(output, { recursive: true });
const measure = spawnSync(
  "ffmpeg",
  [
    "-hide_banner",
    "-i",
    movie,
    "-af",
    "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json",
    "-vn",
    "-sn",
    "-dn",
    "-f",
    "null",
    "-",
  ],
  { encoding: "utf8" },
);
if (measure.status !== 0) throw new Error(measure.stderr);
const levels = JSON.parse(
  measure.stderr.slice(
    measure.stderr.lastIndexOf("{"),
    measure.stderr.lastIndexOf("}") + 1,
  ),
);
for (const key of [
  "input_i",
  "input_tp",
  "input_lra",
  "input_thresh",
  "target_offset",
])
  if (!Number.isFinite(Number(levels[key])))
    throw new Error("Invalid loudness measurement");
const filter = `loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=${levels.input_i}:measured_TP=${levels.input_tp}:measured_LRA=${levels.input_lra}:measured_thresh=${levels.input_thresh}:offset=${levels.target_offset}:linear=true`;
const normalize = spawnSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-y",
    "-i",
    movie,
    "-c:v",
    "copy",
    "-af",
    filter,
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-t",
    "60",
    "-movflags",
    "+faststart",
    join(output, "readslot-demo.mp4"),
  ],
  { encoding: "utf8" },
);
if (normalize.status !== 0) throw new Error(normalize.stderr);
await copyFile(join(root, ".output", extensionZip), join(output, extensionZip));
await copyFile(
  join(root, "marketing/video/out/readslot-demo.srt"),
  join(output, "readslot-demo.srt"),
);
await copyFile(
  join(root, "marketing/video/out/opening.png"),
  join(output, "readslot-poster.png"),
);
const probe = spawnSync(
  "ffprobe",
  [
    "-v",
    "error",
    "-show_streams",
    "-show_format",
    "-of",
    "json",
    join(output, "readslot-demo.mp4"),
  ],
  { encoding: "utf8" },
);
if (probe.status !== 0) throw new Error(probe.stderr);
const metadata = JSON.parse(probe.stdout);
const video = metadata.streams.find((stream) => stream.codec_type === "video");
const audio = metadata.streams.find((stream) => stream.codec_type === "audio");
if (
  video?.width !== 1920 ||
  video?.height !== 1080 ||
  video?.r_frame_rate !== "30/1" ||
  video?.codec_name !== "h264" ||
  video?.pix_fmt !== "yuv420p" ||
  audio?.codec_name !== "aac" ||
  Math.abs(Number(metadata.format.duration) - 60) > 0.1
)
  throw new Error("Unexpected final movie metadata");
const files = {};
for (const filename of [
  "readslot-demo.mp4",
  "readslot-demo.srt",
  "readslot-poster.png",
  extensionZip,
]) {
  const data = await readFile(join(output, filename));
  files[filename] = {
    bytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
  };
}
await writeFile(
  join(output, "manifest.json"),
  JSON.stringify(
    {
      durationSeconds: Number(metadata.format.duration),
      video: {
        codec: video.codec_name,
        width: video.width,
        height: video.height,
        fps: 30,
        frames: Number(video.nb_frames),
      },
      audio: {
        codec: audio.codec_name,
        sampleRate: Number(audio.sample_rate),
        channels: audio.channels,
        targetLufs: -16,
        targetTruePeakDb: -1.5,
      },
      files,
    },
    null,
    2,
  ) + "\n",
);
await writeFile(
  join(output, "SHA256SUMS"),
  Object.entries(files)
    .map(([name, value]) => `${value.sha256}  ${name}`)
    .join("\n") + "\n",
);
console.log({ output, files });
