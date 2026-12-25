// The `export` check (Phase 5 Task 6): proves a swatch's exported picture set. A swatch is a bar built to be exported as an
// unlit, tileable set (`paint-kit export`: colour, normal and roughness pictures). The check exports the set into a scratch folder,
// relights it with the kit's own lights (`materials.picture` on a flat sheet, src/checks/export-relit.html) and asks, per seed:
//   (1) round trip: the relit page looks like the live swatch drawn in the reduced model (`__paint.setReduced(true)`: what
//       three.js's standard material can show), under the same light, at each of the key's two test positions. Per pixel
//       OKLab distance x 100: `meanDE` (the mean) and `worstTenthDE` (the mean of the worst tenth of the pixels); each is
//       the worse of the two positions.
//   (2) the colour picture is the same whichever way the light points: the colour picture exported with the key at each of
//       its two test positions, written as the export writes it (JPEG bytes, or PNG for a swatch that declares a PNG colour
//       picture) and decoded, differs by `keyDrift` at most (the largest absolute 8-bit
//       channel difference). Without it a light baked into the colour would be lit a second time by three.js.
//   (3) relief survives: the `relight` relief law, read on the relit page (a flat sheet, so the law reads the picture
//       material's own slope, laws/picture-slope.ts). The key moves the light on the relit
//       pictures as on the live page, so the law's frame change is judged too (fault export-wood-flat-normal).
//       A plain-paint swatch (`materials.matte({ plain })`, plain.ts's reasons) skips that floor too, with its reason on the line, and fails if
//       its picture's slope reaches it ("claims plain but has structure"; `plainSlopeRelief`).
//   (4) each picture tiles: unless `tile.repeat` is false, the swatch is drawn twice by `__paint.exportMaps`, once as it is and once with
//       every tiling field's domain shifted by half a tile in x and y (`opts.shift`, `ctx.tileShift`, honoured in one place, shape.ts's main).
//       For a field that repeats exactly, the shifted picture IS the first picture rolled by half a tile in both axes. Per picture
//       (colour, normal, roughness), on the raw floats before any 8-bit encoding, the reading is the largest mean of |shifted - rolled|
//       along any single column or row, in 8-bit levels summed over the three channels (`periodicityOf`): 0 for a picture that tiles, at any
//       contrast; a field that does not tile (a ring count that is not whole) lights part of the picture, an edge-only fault lights its
//       one line. One limit per picture (`export.seam.color`, `.normal`, `.rough`).
// Order inside a seed (task 6 ruling): the live page is read first, and closed, before any export runs on a page.
// The compare is 1:1 (the pictures are as large as the view, up to 1024 px on the short side), so a live pixel sits on a picture texel centre
// and the clamped half texel at the tile edge does not blend; when the view's short side is over 1024 px the pictures are smaller
// than the frame, and a border of ceil(view / size) frame px is left out of the compare (the half texel blends toward the clamp
// there). The border is named in the line.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { exportDims } from "../engine/export.ts";
import { hasHook, hideText, open } from "./frames.ts";
import { openPage, type Rgba } from "./harness.ts";
import { srgbToOklab } from "./image.ts";
import { RELIGHT_T } from "./laws/ctx.ts";
import { checkScheme, KEY_KINDS } from "./relight.ts";
import { plainOf } from "./colour-led.ts";
import { REPO_ROOT } from "./root.ts";
import { serveRoot } from "./serve.ts";
import { threshold, type ThresholdName } from "./threshold.ts";

/** The table's `export.` limits, without the prefix. */
type ExportLimit = ThresholdName extends infer N ? (N extends `export.${infer K}` ? K : never) : never;
import type { Applies, CheckOpts, CheckResult, Target } from "./types.ts";

/**
 * Builder number: the largest picture the check exports, on its SHORT side (as `--size` counts it), so a big view costs a 1024 px export,
 * not the view's size. On the short side, so a non-square swatch whose short side is the shipped `--size` (1024 x 1325, a US letter) is
 * compared 1:1 with the pictures that ship; a square view reads the same either way.
 */
export const CHECK_MAX_SIZE = 1024;
/** The share of pixels the "worst tenth" means. */
const TENTH = 0.1;
export const applies: Applies = async (target) => (target.swatch !== undefined ? true : { skip: "the page is not a swatch (no swatch.json)" });

/**
 * The size of the pictures the check exports for a view: 1:1 with the view (the short side `size` is the view's own, so the long side
 * is the view's too) up to `CHECK_MAX_SIZE` on the short side, as `--size` counts it, else the short side is `CHECK_MAX_SIZE` and the
 * long side follows at the view's aspect. `border`: the frame px left out of the compare when the pictures are smaller than the view
 * (0 for 1:1).
 */
export function checkPictureSize(view: { width: number; height: number }): { size: number; dims: { width: number; height: number; aspect: number }; border: number } {
  const long = Math.max(view.width, view.height);
  const short = Math.min(view.width, view.height);
  const size = Math.min(short, CHECK_MAX_SIZE);
  const dims = exportDims(size, view);
  const have = Math.max(dims.width, dims.height);
  return { size, dims, border: have >= long ? 0 : Math.ceil(long / have) };
}

/** The mean of the largest tenth of `v` (at least one value); NaN for none. */
export function worstTenth(v: ArrayLike<number>): number {
  const n = v.length;
  if (n === 0) return NaN;
  const sorted = Float64Array.from(v as ArrayLike<number>).sort();
  const k = Math.max(1, Math.ceil(n * TENTH));
  let s = 0;
  for (let i = n - k; i < n; i++) s += sorted[i]!;
  return s / k;
}

/** The median of `v`; NaN for none. */
export function median(v: ArrayLike<number>): number {
  const n = v.length;
  if (n === 0) return NaN;
  const sorted = Float64Array.from(v as ArrayLike<number>).sort();
  return n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
}

/**
 * The per-pixel OKLab distance x 100 between two same-size frames, over the pixels `border` px or more from every edge:
 * `mean`, `worstTenth` and the pixel count. A frame size mismatch throws.
 */
export function frameDistance(a: Rgba, b: Rgba, border = 0): { mean: number; worstTenth: number; px: number } {
  if (a.w !== b.w || a.h !== b.h) throw new Error(`export: frames differ in size: ${a.w}x${a.h} vs ${b.w}x${b.h}`);
  const d: number[] = [];
  for (let y = border; y < a.h - border; y++) {
    for (let x = border; x < a.w - border; x++) {
      const o = (y * a.w + x) * 4;
      const p = srgbToOklab(a.data[o]!, a.data[o + 1]!, a.data[o + 2]!);
      const q = srgbToOklab(b.data[o]!, b.data[o + 1]!, b.data[o + 2]!);
      d.push(100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
  }
  let s = 0;
  for (const x of d) s += x;
  return { mean: s / d.length, worstTenth: worstTenth(d), px: d.length };
}

/** The largest absolute difference of two same-size RGBA byte pictures over R, G and B (8-bit levels). */
export function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) throw new Error(`export: pictures differ in size: ${a.length} vs ${b.length} bytes`);
  let m = 0;
  for (let i = 0; i < a.length; i++) {
    if (i % 4 === 3) continue;
    m = Math.max(m, Math.abs(a[i]! - b[i]!));
  }
  return m;
}

/**
 * The periodicity reading's body, as source: one function for the page (it runs on the raw floats, which are too big to pass out) and
 * for the unit tests (`periodicityOf` below is this source). `a` is the unshifted picture and `b` the picture drawn with the domain
 * shifted by half a tile, both as 8-bit levels, `n` x `n` x 3 (row-major, three channels per pixel). For a tile, b[x, y] =
 * a[(x + n/2) % n, (y + n/2) % n]. It returns the largest mean over one column or one row of |b - rolled a| summed over the channels,
 * and where it is.
 */
export const PERIODICITY_SRC = `
  const h = Math.floor(n / 2);
  const col = new Float64Array(n), row = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    const ry = (y + h) % n;
    for (let x = 0; x < n; x++) {
      const rx = (x + h) % n, i = (y * n + x) * 3, j = (ry * n + rx) * 3;
      const d = Math.abs(b[i] - a[j]) + Math.abs(b[i + 1] - a[j + 1]) + Math.abs(b[i + 2] - a[j + 2]);
      col[x] += d;
      row[y] += d;
    }
  }
  let level = 0, axis = "x", at = 0;
  for (let k = 0; k < n; k++) {
    if (col[k] / n > level) { level = col[k] / n; axis = "x"; at = k; }
    if (row[k] / n > level) { level = row[k] / n; axis = "y"; at = k; }
  }
  return { level, axis, at };
`;

export type SeamReading = { level: number; axis: "x" | "y"; at: number };
export const periodicityOf = new Function("a", "b", "n", PERIODICITY_SRC) as (a: ArrayLike<number>, b: ArrayLike<number>, n: number) => SeamReading;

/** Runs in the page: draws the swatch as it is and shifted by half a tile, and reads each picture's periodicity on the raw maps. */
const PERIODICITY = (size: number) => `(() => {
  const periodicity = (a, b, n) => { ${PERIODICITY_SRC} };
  const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); // linearToSrgb, src/engine/export.ts
  const levels = (m, kind) => {
    const n = m.size, out = new Float32Array(n * n * 3);
    for (let p = 0; p < n * n; p++) for (let c = 0; c < 3; c++) {
      const v = m[kind][p * 4 + (kind === "rough" ? 1 : c)];
      out[p * 3 + c] = 255 * (kind === "albedo" ? srgb(v) : kind === "normal" ? v * 0.5 + 0.5 : v);
    }
    return out;
  };
  // exportMaps puts the live sheet and the unshifted domain back itself, in its own finally.
  const a = __paint.exportMaps(${size}, ${size}); // a picture that repeats is square (swatch.ts)
  const b = __paint.exportMaps(${size}, ${size}, { shift: 0.5 });
  const n = a.size;
  return ["albedo", "normal", "rough"].map((k) => periodicity(levels(a, k), levels(b, k), n));
})()`;

/** The three pictures, by the name their thresholds and measured keys carry (`export.seam.color`). */
export const SEAM_PICTURES = ["color", "normal", "rough"] as const;
export type SeamPicture = (typeof SEAM_PICTURES)[number];

/** Thrown when the swatch uses something the relit page cannot rebuild: the check is PARTIAL, with this text as its line. */
export class ExportPartial extends Error {}

/** The ids of the lights the relit page can rebuild with `lights[id](props)`. */
const REBUILDABLE_LIGHTS: readonly string[] = ["key", "lamp", "glow", "sky", "sun", "studio", "ambient", "artistSky"];

export type ExportReading = {
  meanDE: number;
  worstTenthDE: number;
  keyDrift: number;
  /** One reading per picture; null when `tile.repeat` is false (the swatch does not promise a tile). */
  seams: { name: SeamPicture; reading: SeamReading }[] | null;
  /** The `relight` relief law read on the relit page (a plain-paint swatch: `plainSlopeRelief`). */
  relief: { status: string; line: string; measured: Record<string, number> };
  /** The live swatch's plain-paint reasons, or null when it is not plain: the picture-slope floor is then skipped (it fails if reached). */
  plain: string[] | null;
  size: number;
  border: number;
  px: number;
  positions: number;
};

const toBase = (target: Target) => new URL(target.url).origin;

/** Runs in a page: fetches each picture, decodes it with no colour conversion, returns its RGBA bytes as base64. */
const DECODE = (urls: string[]) => `(async () => {
  const out = [];
  for (const url of ${JSON.stringify(urls)}) {
    const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let s = "";
    for (let i = 0; i < px.length; i += 0x8000) s += String.fromCharCode(...px.subarray(i, i + 0x8000));
    out.push({ w: bmp.width, h: bmp.height, data: btoa(s) });
  }
  return out;
})()`;

/**
 * Reads everything the check judges, with no threshold in use (scripts/measure.mjs reads the same numbers). Throws
 * `ExportPartial` when the swatch uses a camera or a light the relit page cannot rebuild, and the export's own error text
 * when the export refuses the swatch (the gate turns a throw into a partial).
 */
export async function readExport(target: Target, opts: CheckOpts): Promise<ExportReading> {
  // Loaded here, not at the top: export-write imports the gate, which imports this file (the registry), so a top-level import would make a cycle.
  const { exportSwatch, colorFileOf } = await import("./export-write.ts");
  const swatch = target.swatch;
  if (swatch === undefined || target.file === undefined) throw new Error("export: the target is not a swatch folder");
  const seed = opts.seed ?? swatch.seeds[0] ?? 1;
  const view = swatch.view ?? { width: 640, height: 640 };
  // The pictures are the view's own width x height (its aspect, `exportDims`), unless the short side passes CHECK_MAX_SIZE: then they are scaled down to it.
  const { size, dims, border } = checkPictureSize(view);

  // (1) The live swatch in the reduced model, light scheme, at each key position. Read and closed before any export.
  const live = await open(target, { ...opts, seed, dark: false }, { t: RELIGHT_T, hold: true });
  const frames: Rgba[] = [];
  let lights: { id: string; props: Record<string, unknown> }[];
  let tokens: { names: { ground: string; ink: string; accents: string[] }; values: Record<string, string> };
  let key = -1;
  let plainWhy: string[] | null = null;
  try {
    if (!(await hasHook(live))) throw new Error("export: the page has no window.__paint hook");
    await hideText(live);
    plainWhy = await plainOf(live);
    lights = await live.hook<{ id: string; props: Record<string, unknown> }[]>("__paint.lights().map((l) => ({ id: l.id, props: l.props }))");
    key = lights.findIndex((l) => KEY_KINDS.includes(l.id));
    tokens = await live.hook(`(() => {
      const t = __paint.tokens();
      if (!t) throw new Error("export: the page's palette does not list its tokens (use fromPage)");
      const names = [t.ground, t.ink, ...t.accents, ...Object.values(t.named ?? {})];
      const cs = getComputedStyle(document.documentElement);
      const values = {};
      for (const n of names) values[n.replace(/^var\\((.*)\\)$/, "$1")] = cs.getPropertyValue(n.replace(/^var\\((.*)\\)$/, "$1")).trim();
      return { names: { ground: t.ground.replace(/^var\\((.*)\\)$/, "$1"), ink: t.ink.replace(/^var\\((.*)\\)$/, "$1"), accents: t.accents.map((a) => a.replace(/^var\\((.*)\\)$/, "$1")) }, values };
    })()`);
    // The relit page is one default ortho camera and kit lights with plain-data props: anything else is not rebuilt, so not judged.
    const cam = await live.hook<string>("JSON.stringify(__paint.camera ? __paint.camera() : { kind: 'ortho' })");
    if (cam !== '{"kind":"ortho"}') throw new ExportPartial(`the swatch's camera is ${cam}, not the default ortho one the relit page draws, so the set was not compared`);
    const plain = await live.hook<boolean[]>(`(() => {
      const ok = (v) => v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (Array.isArray(v) && v.every(ok)) || v === undefined || (typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype && Object.values(v).every(ok));
      return __paint.lights().map((l) => ok(l.props));
    })()`);
    lights.forEach((l, i) => {
      if (!plain[i] || !REBUILDABLE_LIGHTS.includes(l.id)) throw new ExportPartial(`light ${i} (${l.id}) is not one the relit page can rebuild from plain-data props, so the set was not compared`);
    });
    await live.hook("__paint.setReduced(true)");
    frames.push(await live.shot());
    if (key >= 0) {
      await live.hook(`__paint.moveLight(${key}, 1)`);
      frames.push(await live.shot());
    }
  } finally {
    await live.close();
  }

  // (2) Export the set twice (the key as declared, and at its second position) into a scratch folder the kit's server serves.
  mkdirSync(path.join(REPO_ROOT, "out"), { recursive: true });
  let scratch: string | undefined;
  let server: { url: string; close(): Promise<void> } | undefined;
  try {
    scratch = mkdtempSync(path.join(REPO_ROOT, "out", "export-check-"));
    server = await serveRoot(REPO_ROOT);
    const rel = path.relative(REPO_ROOT, scratch).split(path.sep).join("/");
    const dir = target.source ?? path.dirname(target.file);
    const base = { size, seed, detail: swatch.detail, baseUrl: toBase(target) };
    await exportSwatch(dir, path.join(scratch, "a"), base);
    if (key >= 0) await exportSwatch(dir, path.join(scratch, "b"), { ...base, moveKey: true });
    const file = (sub: string, kind: string) => `${server!.url}/${rel}/${sub}/${swatch.name}_${kind}`;
    // The colour picture as the export writes it: JPEG, or PNG for a swatch that declares it (export-write.ts `colorFileOf`).
    const color = `color.${colorFileOf(swatch).ext}`;
    const urls = [file("a", color), file("a", "normal.png"), file("a", "rough.png"), ...(key >= 0 ? [file("b", color)] : [])];

    // The pictures as written, decoded (what three.js reads).
    const dec = await openPage(`${server!.url}/package.json`, { width: 64, height: 64, dpr: 1 });
    let pics: { w: number; h: number; px: Buffer }[];
    try {
      const r = await dec.hook<{ w: number; h: number; data: string }[]>(DECODE(urls));
      pics = r.map((p) => ({ w: p.w, h: p.h, px: Buffer.from(p.data, "base64") }));
    } finally {
      await dec.close();
    }
    const keyDrift = key >= 0 ? maxAbsDiff(pics[0]!.px, pics[3]!.px) : 0;
    let seams: ExportReading["seams"] = null;
    if (swatch.tile.repeat !== false) {
      const pg = await open(target, { ...opts, seed, dark: false }, { t: RELIGHT_T, hold: true });
      try {
        const r = await pg.hook<SeamReading[]>(PERIODICITY(size));
        seams = SEAM_PICTURES.map((name, i) => ({ name, reading: r[i]! }));
      } finally {
        await pg.close();
      }
    }

    // (3) The relit page: the swatch's own lights and tokens on the exported pictures.
    const cfg = { color: urls[0], normal: urls[1], rough: urls[2], metres: swatch.tile.metres, lights, tokens, detail: swatch.detail, seed };
    const relitUrl = `${server!.url}/src/checks/export-relit.html?cfg=${encodeURIComponent(JSON.stringify(cfg))}`;
    const relit = await openPage(relitUrl, { width: view.width, height: view.height, dpr: 1, seed, detail: swatch.detail, t: RELIGHT_T, dark: false });
    const relitFrames: Rgba[] = [];
    try {
      await hideText(relit);
      await relit.hook("__paint.setReduced(true)"); // the same shading variant as the live read
      relitFrames.push(await relit.shot());
      if (key >= 0) {
        await relit.hook(`__paint.moveLight(${key}, 1)`);
        relitFrames.push(await relit.shot());
      }
    } finally {
      await relit.close();
    }
    const dist = frames.map((f, i) => frameDistance(f, relitFrames[i]!, border));
    // (4) The relief law on the relit page (a flat sheet: the law reads the picture's own slope).
    const rel0 = await checkScheme({ url: relitUrl, bar: target.bar, control: false }, { seed }, "light", ["relief"]);
    const minSlope = threshold("relight.minPictureSlope", target.bar);
    const rel1 = plainWhy ? plainSlopeRelief(rel0, minSlope, plainWhy) : rel0;
    return {
      meanDE: Math.max(...dist.map((d) => d.mean)),
      worstTenthDE: Math.max(...dist.map((d) => d.worstTenth)),
      keyDrift,
      seams,
      relief: { status: rel1.status, line: rel1.line, measured: rel1.measured },
      plain: plainWhy,
      size,
      border,
      px: dist[0]!.px,
      positions: frames.length,
    };
  } finally {
    await server?.close();
    if (scratch !== undefined) rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * The relief reading of a plain-paint swatch (`materials.matte({ plain })`): the picture-slope floor is skipped, with the reason on the line,
 * and the swatch fails if its picture slope reaches the floor ("claims plain but has structure"). Partial when the slope was not read. Pure.
 */
export function plainSlopeRelief(read: { status: string; line: string; measured: Record<string, number> }, limit: number, reasons: readonly string[]): { status: "pass" | "fail" | "partial"; line: string; measured: Record<string, number> } {
  const slope = read.measured["relief.pictureSlope"];
  const why = `plain paint (${reasons.join(" / ")})`;
  if (typeof slope !== "number" || !Number.isFinite(slope)) return { status: "partial", line: `relief PARTIAL (the relit page's picture slope was not read; ${why}; the law read: ${read.line})`, measured: read.measured };
  const measured = { ...read.measured, "relief.plain": 1 };
  return slope >= limit
    ? { status: "fail", line: `relief FAIL (the swatch claims plain but has structure: its picture's rms slope ${f(slope, 5)} reaches the picture-slope floor ${limit}; ${why})`, measured }
    : { status: "pass", line: `relief skip (the picture-slope floor ${limit} is skipped: ${why}; rms slope ${f(slope, 5)})`, measured };
}

const f = (x: number, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : String(x));

/** The limits as `check` reads them: the seam limit is one per picture. */
export type ExportLimits = {
  meanDE: number;
  worstTenthDE: number;
  keyDrift: number;
  seam: Record<SeamPicture, number>;
};

/** The verdict on a reading: the lines of what failed, or the pass line. Pure, so a unit test can plant a reading. */
export function exportVerdict(r: ExportReading, lim: ExportLimits): CheckResult {
  const problems: string[] = [];
  if (!(r.meanDE <= lim.meanDE)) problems.push(`the relit swatch is off the live one: mean OKLab distance x100 ${f(r.meanDE)} over ${lim.meanDE}`);
  if (!(r.worstTenthDE <= lim.worstTenthDE)) problems.push(`the worst tenth of its pixels is off: ${f(r.worstTenthDE)} over ${lim.worstTenthDE}`);
  if (!(r.keyDrift <= lim.keyDrift)) problems.push(`the colour picture follows the light: it differs by ${f(r.keyDrift, 0)} levels between the key's two positions, over ${lim.keyDrift}`);
  if (r.relief.status === "fail") problems.push(`the relit swatch lost its relief: ${r.relief.line}`);
  for (const s of r.seams ?? []) {
    const k = s.reading;
    if (!(k.level <= lim.seam[s.name])) {
      problems.push(`the ${s.name} picture has a seam: drawn shifted by half a tile it differs from itself rolled by half a tile by ${f(k.level)} levels (summed over R, G, B, the mean along ${k.axis} ${k.at}), over ${lim.seam[s.name]}`);
    }
  }
  const measured: Record<string, number> = { meanDE: r.meanDE, worstTenthDE: r.worstTenthDE, keyDrift: r.keyDrift, size: r.size, px: r.px };
  for (const s of r.seams ?? []) {
    measured[`seam.${s.name}`] = s.reading.level;
    measured[`seam.${s.name}.at`] = s.reading.at;
  }
  const seamText = r.seams ? `seams ${r.seams.map((s) => `${s.name} ${f(s.reading.level)}`).join(", ")} levels` : "seams not read (tile.repeat is false)";
  const read = `${r.size} px pictures, ${r.positions} key position${r.positions > 1 ? "s" : ""}${r.border ? `, ${r.border} px border left out` : ""}; meanDE ${f(r.meanDE)}, worstTenthDE ${f(r.worstTenthDE)}, keyDrift ${f(r.keyDrift, 0)}; relief ${r.relief.status}; ${seamText}`;
  if (problems.length > 0) return { name: "export", status: "fail", line: `export FAIL (${problems.join("; ")}; ${read})`, measured };
  const status = r.relief.status === "pass" ? "pass" : "partial";
  // A plain-paint swatch prints its skip (the reason) on the pass line.
  const tail = status !== "pass" || r.relief.measured["relief.plain"] ? `; ${r.relief.line}` : "";
  return { name: "export", status, line: `export ${status === "pass" ? "pass" : "PARTIAL"} (${read}${tail})`, measured };
}

/** The `export` check: reads the swatch (`readExport`) and judges it against its thresholds. PARTIAL when the relit page cannot rebuild the swatch. */
export async function check(target: Target, opts: CheckOpts): Promise<CheckResult> {
  let r: ExportReading;
  try {
    r = await readExport(target, opts);
  } catch (e) {
    if (e instanceof ExportPartial) return { name: "export", status: "partial", line: `export PARTIAL (${e.message})`, measured: {} };
    throw e;
  }
  const lim = (n: ExportLimit) => threshold(`export.${n}`, target.bar);
  const seam = Object.fromEntries(SEAM_PICTURES.map((p) => [p, lim(`seam.${p}`)])) as Record<SeamPicture, number>;
  return exportVerdict(r, { meanDE: lim("meanDE"), worstTenthDE: lim("worstTenthDE"), keyDrift: lim("keyDrift"), seam });
}
