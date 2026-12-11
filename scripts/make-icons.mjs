import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit++)
      value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
  }
  return (value ^ 0xffffffff) >>> 0;
}
function chunk(name, data) {
  const type = Buffer.from(name);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([length, type, data, crc]);
}
mkdirSync("public", { recursive: true });
for (const size of [16, 48, 128]) {
  const pixels = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const px = (x / size) * 128;
      const py = (y / size) * 128;
      const rounded =
        Math.hypot(
          Math.max(19 - px, 0, px - 109),
          Math.max(19 - py, 0, py - 109),
        ) <= 19;
      let color = [23, 106, 86, rounded ? 255 : 0];
      const book = px > 25 && px < 103 && py > 32 && py < 96;
      const edge =
        book &&
        (px < 31 ||
          px > 97 ||
          Math.abs(px - 64) < 3 ||
          Math.abs(py - (38 + Math.abs(px - 64) * -0.15)) < 3 ||
          Math.abs(py - (91 - Math.abs(px - 64) * 0.15)) < 3);
      if (edge) color = [244, 246, 223, 255];
      const clock = Math.hypot(px - 96, py - 34);
      if (clock < 19) color = [23, 106, 86, 255];
      if (
        (clock < 15 && clock > 12) ||
        (Math.abs(px - 96) < 1.8 && py > 25 && py < 35) ||
        (Math.abs(py - 34) < 1.8 && px > 95 && px < 103)
      )
        color = [222, 226, 164, 255];
      const offset = y * (size * 4 + 1) + 1 + x * 4;
      color.forEach((value, index) => {
        pixels[offset + index] = value;
      });
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  writeFileSync(
    `public/icon-${size}.png`,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(pixels)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
