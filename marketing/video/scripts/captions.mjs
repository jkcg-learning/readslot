import { readFile, writeFile, mkdir } from "node:fs/promises";

const scenes = JSON.parse(
  await readFile(new URL("../scenes.json", import.meta.url), "utf8"),
);
const report = JSON.parse(
  await readFile(
    new URL("../../../.local/narration/report.json", import.meta.url),
    "utf8",
  ),
);
const captions = scenes.flatMap((scene, index) => {
  const phrases = scene.narration
    .match(/[^.!?]+[.!?]?/g)
    .map((text) => text.trim());
  const total = phrases.reduce(
    (sum, text) => sum + text.split(/\s+/).length,
    0,
  );
  const speechMs = (report[index].raw_seconds / report[index].speed) * 1000;
  let at = scene.start * 1000;
  return phrases.map((text) => {
    const startMs = at;
    at += (speechMs * text.split(/\s+/).length) / total;
    return { text, startMs, endMs: at, timestampMs: null, confidence: null };
  });
});
await writeFile(
  new URL("../captions.json", import.meta.url),
  `${JSON.stringify(captions, null, 2)}\n`,
);
const stamp = (value) => {
  const milliseconds = Math.round(value);
  return `${String(Math.floor(milliseconds / 3600000)).padStart(2, "0")}:${String(Math.floor(milliseconds / 60000) % 60).padStart(2, "0")}:${String(Math.floor(milliseconds / 1000) % 60).padStart(2, "0")},${String(milliseconds % 1000).padStart(3, "0")}`;
};
await mkdir(new URL("../out/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../out/readslot-demo.srt", import.meta.url),
  captions
    .map(
      (caption, index) =>
        `${index + 1}\n${stamp(caption.startMs)} --> ${stamp(caption.endMs)}\n${caption.text}\n`,
    )
    .join("\n"),
);
