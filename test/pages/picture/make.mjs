// Writes the 64 x 64 test set beside it: color.png (flat colour, sRGB bytes), normal.png (a raised disc: a spherical cap
// of radius 30 texels, cut at 24 texels from the centre, flat beyond; tangent space, +X right, +Y up, n * 0.5 + 0.5) and
// rough.png (green 0.5). Run: node test/pages/picture/make.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import path from "node:path";

const N = 64;
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
function png(pixel) {
  const raw = Buffer.alloc(N * (N * 3 + 1));
  for (let y = 0; y < N; y++) {
    raw[y * (N * 3 + 1)] = 0;
    for (let x = 0; x < N; x++) pixel(x, y).forEach((v, i) => (raw[y * (N * 3 + 1) + 1 + x * 3 + i] = v));
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(N, 0);
  ihdr.writeUInt32BE(N, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const here = path.dirname(new URL(import.meta.url).pathname);
writeFileSync(path.join(here, "color.png"), png(() => [150, 140, 128]));
writeFileSync(path.join(here, "rough.png"), png(() => [0, 128, 0]));
writeFileSync(
  path.join(here, "normal.png"),
  png((x, y) => {
    const dx = x + 0.5 - N / 2;
    const dy = -(y + 0.5 - N / 2); // picture rows run top down; +Y is up
    const r = Math.hypot(dx, dy);
    const R = 30;
    const CUT = 24;
    const n = r < CUT ? [dx / R, dy / R, Math.sqrt(R * R - r * r) / R] : [0, 0, 1];
    return n.map((v) => Math.round((v * 0.5 + 0.5) * 255));
  }),
);
// The planted fault's normal picture (test/faults/picture-flat-normal-picture): every texel (0, 0, 1), no bump at all.
writeFileSync(path.join(here, "../../faults/picture-flat-normal-picture/normal.png"), png(() => [128, 128, 255]));
