import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const source = "marketing/video/public/live-stream.webm";
const captions = "artifacts/readslot-live-stream.srt";
const output = "artifacts/readslot-live-stream.mp4";
const poster = "artifacts/readslot-live-poster.png";
const font = "/System/Library/Fonts/Supplemental/Arial.ttf";
const fontBold = "/System/Library/Fonts/Supplemental/Arial Bold.ttf";

const caption = (text, start, end) =>
  `drawtext=fontfile='${fontBold}':text='${text}':fontsize=40:fontcolor=0x16352F:x=900:y=620:enable='between(t\\,${start}\\,${end})'`;
const filter = [
  "[0:v]fps=30,scale=-2:1000:flags=lanczos[panel]",
  "[1:v][panel]overlay=120:(H-h)/2:shortest=1[framed]",
  [
    `[framed]drawtext=fontfile='${fontBold}':text='ReadSlot':fontsize=72:fontcolor=0x16352F:x=900:y=220`,
    `drawtext=fontfile='${font}':text='Live Groq draft':fontsize=36:fontcolor=0x3E6B62:x=900:y=320`,
    `drawtext=fontfile='${font}':text='openai/gpt-oss-20b':fontsize=28:fontcolor=0x5C675F:x=900:y=380`,
    `drawtext=fontfile='${font}':text='Synthetic page. You approve what stays.':fontsize=24:fontcolor=0x5C675F:x=900:y=440`,
    caption("Ten minutes. One next page.", 0, 2.2),
    caption("The shelf stays on this computer.", 2.2, 4.8),
    caption("Groq drafts only when you ask.", 4.8, 6.2),
    caption("The reply streams in as JSON.", 6.2, 8.6),
    caption("ReadSlot checks the schema.", 8.6, 10.4),
    caption("Nothing is kept until you approve.", 10.4, 14),
  ].join(",") + "[v]",
].join(";");

const render = spawnSync(
  "ffmpeg",
  [
    "-y",
    "-i",
    source,
    "-f",
    "lavfi",
    "-i",
    "color=c=0xF4F1E8:s=1920x1080:r=30",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=channel_layout=stereo:sample_rate=48000",
    "-filter_complex",
    filter,
    "-map",
    "[v]",
    "-map",
    "2:a",
    "-shortest",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    output,
  ],
  { stdio: "inherit" },
);
if (render.status !== 0) process.exit(render.status ?? 1);

const still = spawnSync(
  "ffmpeg",
  ["-y", "-ss", "6.7", "-i", output, "-frames:v", "1", poster],
  { stdio: "inherit" },
);
if (still.status !== 0) process.exit(still.status ?? 1);

const mp4 = readFileSync(output);
const srt = readFileSync(captions);
const png = readFileSync(poster);
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
writeFileSync(
  "artifacts/live-manifest.json",
  `${JSON.stringify(
    {
      kind: "live-groq-stream",
      narration: "none",
      source:
        "Playwright recording of the unpacked side panel during one explicit Groq request",
      model: "openai/gpt-oss-20b",
      synthetic: true,
      files: {
        "readslot-live-stream.mp4": { bytes: mp4.length, sha256: digest(mp4) },
        "readslot-live-stream.srt": { bytes: srt.length, sha256: digest(srt) },
        "readslot-live-poster.png": { bytes: png.length, sha256: digest(png) },
      },
    },
    null,
    2,
  )}\n`,
);
console.log("Packaged live demo");
