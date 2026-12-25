// One-off, kept for re-runs (Phase 4 Task 9 step 1): renders bar 15 at seed 1, t 4 s, 960 x 540, dpr 1, the headline
// hidden, reads the LINEAR frame (`__paint.linear`, as the headroom law does) and compares it with the accepted
// candidate's linear frame, a numpy file (float32, shape 540 x 960 x 3, C order) whose path is the first argument or
// the PARITY_NPY environment variable. The file's sha256 must be the one named below. No tuning: it only measures.
//   Usage (after `pnpm build`): node scripts/parity-bar15.mjs [<CMB.linear.npy>] [--mask x,y,w,h] [--query <extra>]
// Limits (the controller's): mean absolute difference under 1e-4 and maximum under 1e-3, per channel.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeBrowsers, openPage } from "../dist/src/checks/harness.js";
import { serveRoot } from "../dist/src/checks/serve.js";

const SHA = "42ca92a1526db59cd48be6c0f190c0d96e1d8e6064600acae3e5c5d690d5785d";
const MEAN_LIMIT = 1e-4;
const MAX_LIMIT = 1e-3;
const W = 960;
const H = 540;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const [, v] = args.splice(i, 2);
  return v;
};
const maskArg = flag("--mask");
const query = flag("--query") ?? "";
const noSha = args.includes("--no-sha") && args.splice(args.indexOf("--no-sha"), 1).length === 1; // a stand-in reference (the fault page's frame): the sha check is skipped and the output says so
const pagePath = flag("--page") ?? "bars/15-golden-sea/index.html";
const dumpPath = flag("--dump"); // write the page's linear frame as a .npy here (to make a stand-in reference)
const npyPath = args[0] ?? process.env.PARITY_NPY;
if (!npyPath && !dumpPath) throw new Error("usage: node scripts/parity-bar15.mjs <CMB.linear.npy> (or set PARITY_NPY)");

let ref;
if (!dumpPath) {
const raw = readFileSync(npyPath);
const sha = createHash("sha256").update(raw).digest("hex");
console.log(`sha256 ${sha === SHA ? "matches" : "DIFFERS from"} ${SHA}${noSha ? " (--no-sha: a stand-in reference)" : ""}`);
if (sha !== SHA && !noSha) process.exit(2);
// .npy v1: magic (6), version (2), header length (2, little endian), header, then the data.
const hlen = raw.readUInt16LE(8);
const header = raw.subarray(10, 10 + hlen).toString("latin1");
if (!header.includes("'<f4'") || !header.includes(`(${H}, ${W}, 3)`) || header.includes("'fortran_order': True")) throw new Error(`unexpected npy header: ${header}`);
ref = new Float32Array(raw.buffer.slice(raw.byteOffset + 10 + hlen, raw.byteOffset + raw.length));
if (ref.length !== W * H * 3) throw new Error(`npy holds ${ref.length} floats, expected ${W * H * 3}`);
}

const srv = await serveRoot(root);
let mine;
try {
  const p = await openPage(`${srv.url}/${pagePath}${query ? `?${query}` : ""}`, { seed: 1, t: 4, width: W, height: H, dpr: 1 });
  await p.page.evaluate(() => { document.querySelector("main").style.display = "none"; });
  const data = await p.page.evaluate(async ({ w, h }) => {
    const l = await window.__paint.linear(0, 0, w, h);
    return Array.from(l.data);
  }, { w: W, h: H });
  if (p.errors?.length) console.log("page errors", p.errors);
  mine = Float32Array.from(data); // RGBA, rows top down
  await p.page.context().close();
} finally {
  await closeBrowsers();
  await srv.close();
}

if (dumpPath) {
  const { writeFileSync } = await import("node:fs");
  const hdr = `{'descr': '<f4', 'fortran_order': False, 'shape': (${H}, ${W}, 3), }`;
  const padded = hdr.padEnd(Math.ceil((hdr.length + 11) / 64) * 64 - 1, " ") + "\n";
  const out = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = mine[i * 4 + c];
  const head = Buffer.alloc(10 + padded.length);
  head.write("\x93NUMPY", 0, "latin1"); head[6] = 1; head[7] = 0; head.writeUInt16LE(padded.length, 8); head.write(padded, 10, "latin1");
  writeFileSync(dumpPath, Buffer.concat([head, Buffer.from(out.buffer)]));
  console.log(`wrote ${dumpPath}`);
  process.exit(0);
}
let region = [0, 0, W, H];
if (maskArg) region = maskArg.split(",").map(Number);
const [rx, ry, rw, rh] = region;
const sum = [0, 0, 0], mx = [0, 0, 0], refMean = [0, 0, 0], mineMean = [0, 0, 0];
let n = 0;
for (let y = ry; y < ry + rh; y++) {
  for (let x = rx; x < rx + rw; x++) {
    for (let c = 0; c < 3; c++) {
      const a = mine[(y * W + x) * 4 + c], b = ref[(y * W + x) * 3 + c];
      const d = Math.abs(a - b);
      sum[c] += d; if (d > mx[c]) mx[c] = d;
      refMean[c] += b; mineMean[c] += a;
    }
    n++;
  }
}
const f = (v) => v.map((s) => s.toExponential(3)).join("  ");
console.log(`region x ${rx} y ${ry} w ${rw} h ${rh} (${n} px)`);
console.log(`mean |diff| R G B: ${f(sum.map((s) => s / n))}   limit ${MEAN_LIMIT}`);
console.log(`max  |diff| R G B: ${f(mx)}   limit ${MAX_LIMIT}`);
console.log(`mean value  ref: ${f(refMean.map((s) => s / n))}   page: ${f(mineMean.map((s) => s / n))}`);
// The record: near half (rows 270 to 539) and far half (rows 0 to 269) apart, whatever the region.
for (const [name, y0, y1] of [["near half", 270, 540], ["far half", 0, 270]]) {
  const sm = [0, 0, 0], mxx = [0, 0, 0]; let m = 0;
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) { m++; for (let c = 0; c < 3; c++) { const d = Math.abs(mine[(y * W + x) * 4 + c] - ref[(y * W + x) * 3 + c]); sm[c] += d; if (d > mxx[c]) mxx[c] = d; } }
  console.log(`${name} (rows ${y0}-${y1 - 1}) mean |diff| R G B: ${f(sm.map((v) => v / m))}   max: ${f(mxx)}`);
}
const ok = sum.every((s) => s / n < MEAN_LIMIT) && mx.every((m) => m < MAX_LIMIT);
console.log(ok ? "parity: within limits" : "parity: OUTSIDE limits");
process.exit(ok ? 0 : 1);
