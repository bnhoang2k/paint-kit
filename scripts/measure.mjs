// Measures the numbers behind each threshold in src/checks/thresholds.json (plan Task 20, Step 1), with the checks'
// own code from dist/, so a threshold is set from the same reading the gate makes:
//   - every kept bar (bars/*) at seeds 1 to 3, light and dark (the gate reads render and palette in light only, and
//     relight and detail in both since Phase 2 Task 2; dark is read here too, for the record);
//   - the control (controls/*), three live runs, on the checks that apply to it;
//   - the planted faults (test/faults/*) each threshold has to keep failing, at seeds 1 to 3.
// Phase 2 Task 25 adds the readings behind the thresholds set in Phase 2 (shadow, iridescence, film, burn, tone): the
// relight kind's new measured keys on the kept bars, the new laws' planted faults, and a `tone` kind on its test pages.
// Phase 4 adds one kind per new law (Task 6: `fill`, the fill law's own reading with no limit in use), each with its
// planted faults (FAULTS) and honest test pages (PAGES), and a view on a cell: a kind with `perView` reads every view in
// a target's bar.json (`views`), and the cell's URL takes that view's query (the gate's `viewTarget`) where it takes the
// bar's `query` alone otherwise. A default-view cell keeps its old id; another view's id names it, `<target>@<view>`.
// A law's own reading (each `<law>SchemeReading` kind below) takes the gate's air rule (src/checks/laws/ctx.ts
// `lawSchemeReading` and `airRule`): every law but the halo law reads with each light in the air at `scatter: null`, so
// a reading on a page with a halo reads the surface alone, as the gate does (Task 29 ruling 0).
// Each reading is one cell (target x check x seed x scheme, and view for a perView kind). Cells are written to the JSON file as they finish and a
// cell already there is skipped, so a long run can be split into short ones (`--budget`).
//
// Usage (run `pnpm build` first):
//   node scripts/measure.mjs --out <cells.json> [--budget <seconds>] [--only <substring of a cell id>] [--bars <list>] [--dry]
//   node scripts/measure.mjs --table <cells.json> [--md <table.md>]
//   node scripts/measure.mjs --limits
// The file's first key, "#run", names the engine's commit and the browser: a run on another engine refuses to add to it. A
// reading that crashes is printed, never stored, and the run exits 1. `--table` and `--limits` print where a limit disagrees with
// its readings (src/checks/limit-rule.ts), the new ones and those kept in thresholds.json. Neither writes a limit.
// The first form prints "complete" when every cell is in the file, else "partial: <n> cells left".
// `--bars 07,10` keeps only the cells on those kept bars (a folder name or its number prefix), read by any kind (a bar
// listed in a law kind's PAGES is read there as a page), and their own planted fault copies (test/faults/<kind>-<bar folder>-*,
// test/faults/relight-<bar folder>-*): no other fault, page or control cell. A law kind's cell on a target with more than one
// view is read only where the gate tests that law (LAW_OF, Task 43 step 3); elsewhere it is written `undeclared`. `--dry` prints how many cells
// are left to run, by kind, and runs none.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadBar } from "../dist/src/bar.js";
import { loadSwatch } from "../dist/src/swatch.js";
import * as banding from "../dist/src/checks/banding-grain.js";
import { ExportPartial, readExport } from "../dist/src/checks/export.js";
import { shareAt } from "../dist/src/checks/detail.js";
import { hasHook, hideText, open } from "../dist/src/checks/frames.js";
import { allViews, resolveTarget, viewTarget } from "../dist/src/checks/target.js";
import { cameraCheckReading } from "../dist/src/checks/camera-checks.js";
import { absorbMeasured, absorbSchemeReading } from "../dist/src/checks/laws/absorb.js";
import { bounceMeasured, bounceSchemeReading } from "../dist/src/checks/laws/bounce.js";
import { fillMeasured, fillSchemeReading } from "../dist/src/checks/laws/fill.js";
import { goboMeasured, goboSchemeReading } from "../dist/src/checks/laws/gobo.js";
import { mirrorMeasured, mirrorSchemeReading } from "../dist/src/checks/laws/mirror.js";
import { reflectMeasured, reflectSchemeReading } from "../dist/src/checks/laws/reflect.js";
import { ALONE_DETAIL, DT as OCEAN_DT, oceanMeasured, oceanSchemeReading, SEA_ALONE_BANDS, SEA_GRID, seaGrid, waveFitter } from "../dist/src/checks/laws/ocean.js";
import { analyticGust, analyticSample, analyticWaves } from "../dist/src/engine/ocean/analytic.js";
import { omega } from "../dist/src/engine/ocean/spectrum.js";
import { conserveMeasured, conserveSchemeReading } from "../dist/src/checks/laws/conserve.js";
import { footprintMeasured, footprintSchemeReading } from "../dist/src/checks/laws/footprint.js";
import { lawSchemeReading } from "../dist/src/checks/laws/ctx.js";
import { readSeaSlope } from "../dist/src/checks/laws/sea-slope.js";
import { haloMeasured, haloSchemeReading } from "../dist/src/checks/laws/halo.js";
import { hazeMeasured, hazeSchemeReading } from "../dist/src/checks/laws/haze.js";
import { headroomMeasured, headroomSchemeReading } from "../dist/src/checks/laws/headroom.js";
import { skyMeasured, skySchemeReading } from "../dist/src/checks/laws/sky.js";
import { transmitPaperMeasured, transmitPaperSchemeReading } from "../dist/src/checks/laws/transmit-paper.js";
import { disagreements, quietFaults, withReadings } from "../dist/src/checks/limit-rule.js";
import { faultSwitch } from "../dist/src/checks/fault-page.js";
import { closeBrowsers, openPage } from "../dist/src/checks/harness.js";
import { meanOklab, oklabDistance } from "../dist/src/checks/image.js";
import * as palette from "../dist/src/checks/palette.js";
import * as relight from "../dist/src/checks/relight.js";
import * as render from "../dist/src/checks/render.js";
import { REPO_ROOT } from "../dist/src/checks/root.js";
import { serveRoot } from "../dist/src/checks/serve.js";
import * as text from "../dist/src/checks/text-contrast.js";

const SEEDS = [1, 2, 3];
const SCHEMES = ["light", "dark"];

// ---------------------------------------------------------------------------------------------------------------
// Readings that are not a check's own `measured` (the check reads them but does not report them).

/**
 * detail's high-frequency share at detail 0, 0.5 and 1, without its nested relight runs. Each share comes from the
 * check's own `shareAt` (text hidden, ink off, finish off: grain 0 and the halftone screen hidden), so the read
 * cannot drift from the gate's.
 */
async function detailShares(target, opts) {
  const shares = [];
  for (const d of [0, 0.5, 1]) {
    const share = await shareAt(target, opts, d, opts.dark === true);
    if (share === null) return { status: "partial", line: "no hook", measured: {} };
    shares.push(share);
  }
  const [s0, s5, s1] = shares;
  const rise = s0 > 0 ? (s1 - s0) / s0 : 0;
  const strict = s0 < s5 && s5 < s1 ? 1 : 0;
  return { status: "measured", line: "", measured: { "share.0": s0, "share.0.5": s5, "share.1": s1, rise, strict } };
}

const relLum = (d, o) => {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(d[o]) + 0.7152 * f(d[o + 1]) + 0.0722 * f(d[o + 2]);
};
const quantile = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))] : NaN;
};

/**
 * text.litLevel's quantity: on the paint text-contrast scores against (text ink off, picture ink on), the level of
 * the sheet the page's lights leave unlit, as a fraction of the frame's 99th percentile (the reference litLevel
 * multiplies). Unlit = pixels whose relative luminance moves by under 0.002 when every lamp, glow and key is set to
 * level 0 (ambient alone left). Reported: the unlit pixels' median and p95 over p99, and the lit pixels' p5 over p99.
 */
async function litLevel(target, opts) {
  const t = target.bar && "t0" in target.bar.alive ? target.bar.alive.t0 : 1;
  const h = await open(target, opts, { t });
  try {
    if (!(await hasHook(h))) return { status: "partial", line: "no hook", measured: {} };
    await hideText(h);
    await h.hook('__paint.setInk(false, "text")');
    const on = await h.shot();
    const lights = await h.hook("__paint.lights()");
    for (const [i, l] of lights.entries()) if (l.id !== "ambient") await h.hook(`__paint.setLight(${i}, { level: 0 })`);
    const off = await h.shot();
    const lumOn = [];
    const unlit = [];
    const lit = [];
    for (let p = 0; p < on.w * on.h; p++) {
      const a = relLum(on.data, p * 4);
      lumOn.push(a);
      (Math.abs(a - relLum(off.data, p * 4)) < 0.002 ? unlit : lit).push(a);
    }
    const p99 = quantile(lumOn, 0.99);
    return {
      status: "measured",
      line: "",
      measured: {
        p99,
        unlitShare: unlit.length / lumOn.length,
        "unlit.p50": quantile(unlit, 0.5) / p99,
        "unlit.p95": quantile(unlit, 0.95) / p99,
        "lit.p5": quantile(lit, 0.05) / p99,
        "lit.p50": quantile(lit, 0.5) / p99,
      },
    };
  } finally {
    await h.close();
  }
}

/**
 * tone.minSplit's quantity, as test/pages/tone.test.ts's `split()` reads it: the OKLab distance between the mean colour
 * of the toned card and the mean colour of the desk beside it, in the boxes the page gives as `window.__tone`, at
 * 960 x 600, dpr 1, t 2, detail 0.5. Only pages that set `window.__tone` can be read (no kept bar does).
 */
async function toneSplit(target, opts) {
  const h = await openPage(target.url, { dpr: 1, width: 960, height: 600, t: 2, detail: 0.5, paints: true, ...opts });
  try {
    const boxes = await h.hook("window.__tone");
    if (!boxes?.card || !boxes?.desk) return { status: "partial", line: "no window.__tone boxes", measured: {} };
    const f = await h.shot();
    if (h.errors.length) return { status: "error", line: h.errors.join("; "), measured: {} };
    const inBox = (b) => (i) => {
      const x = i % f.w;
      const y = Math.floor(i / f.w);
      return x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
    };
    const card = meanOklab(f, inBox(boxes.card));
    const desk = meanOklab(f, inBox(boxes.desk));
    return { status: "measured", line: "", measured: { split: oklabDistance(card, desk), "card.L": card[0], "desk.L": desk[0] } };
  } finally {
    await h.close();
  }
}

/** The fill law's reading in the cell's scheme, as measured keys (`fillMeasured`); partial with its reason when it cannot read. */
async function fillReading(target, opts) {
  const r = await fillSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: fillMeasured(r) };
}

/** The bounce law's reading in the cell's scheme, as measured keys (`bounceMeasured`); partial with its reason when it cannot read. */
async function bounceReading(target, opts) {
  const r = await bounceSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: bounceMeasured(r) };
}

/** The gobo law's reading in the cell's scheme, as measured keys (`goboMeasured`); partial with its reason when it cannot read. */
async function goboReading(target, opts) {
  const r = await goboSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: goboMeasured(r) };
}

/** The transmit law's paper branch reading in the cell's scheme (`transmitPaperMeasured`); partial with its reason when it cannot read. */
async function transmitPaperReading(target, opts) {
  const r = await transmitPaperSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: transmitPaperMeasured(r) };
}

/** The absorb law's reading in the cell's scheme, as measured keys (`absorbMeasured`); partial with its reason when it cannot read. */
async function absorbReading(target, opts) {
  const r = await absorbSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: absorbMeasured(r) };
}

/** The conserve law's reading in the cell's scheme, as measured keys (`conserveMeasured`); partial with its reason when it cannot read. */
async function conserveReading(target, opts) {
  const r = await conserveSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: conserveMeasured(r) };
}

/** The ocean law's reading in the cell's scheme, as measured keys (`oceanMeasured`); partial with its reason when it cannot read. */
async function oceanReading(target, opts) {
  const r = await oceanSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: oceanMeasured(r) };
}

/**
 * Phase 4 Task 5 fix round 4: relight.oceanWaveAgainst's two sides on one honest analytic page cell, read at detail 1 (the
 * clause's ALONE_DETAIL, so the page's own perWave is the clause's reading). Honest: the worst own share against its heading of
 * the split waves of bands 0 to SEA_ALONE_BANDS - 1. Fault: each of those waves frozen and reversed, the twin's exact fault
 * amplitudes (a frozen wave holds A(0) = A(t0) e^{i omega t0}; a reversed wave's coefficient on its heading is conj(A(t))) with the
 * GPU's own fit error for that wave added (GPU fit + fault - twin honest fit), the nearest of each. No GPU fault page freezes one wave.
 */
async function oceanWaveReading(target, opts) {
  const r = await oceanSchemeReading(target, { ...opts, detail: ALONE_DETAIL }, "light");
  if ("notRead" in r) return { status: "partial", line: r.notRead, measured: {} };
  const wind = { speed: 10, heading: -Math.PI / 2 + 0.35 }; // test/pages/ocean-analytic.html's wind
  const seed = opts.seed, t0 = 2;
  const waves = analyticWaves(seed, wind);
  const g = seaGrid(SEA_GRID.n, SEA_GRID.side, (p) => analyticGust(seed, wind, p));
  const fit = waveFitter(g, waves, true);
  const at = (t) => {
    const s = g.pts.map((p) => analyticSample(waves, seed, wind, p, t, ALONE_DETAIL));
    return fit(Float64Array.from(s, (o) => o.h), { x: Float64Array.from(s, (o) => o.slope[0]), y: Float64Array.from(s, (o) => o.slope[1]) }).map((f) => [f.re, f.im]);
  };
  const H0 = at(t0), H1 = at(t0 + OCEAN_DT);
  const share = (F0, F1, th) => {
    const sn = Math.sin(th), c = Math.cos(th);
    const nr = F0[0] * c - F0[1] * sn - F1[0], ni = F0[0] * sn + F0[1] * c - F1[1];
    const a = [ni / (2 * sn), -nr / (2 * sn)], b = [F0[0] - a[0], F0[1] - a[1]];
    return (b[0] ** 2 + b[1] ** 2) / (a[0] ** 2 + a[1] ** 2 + b[0] ** 2 + b[1] ** 2);
  };
  let honest = 0, frozen = Infinity, reversed = Infinity;
  waves.forEach((w, j) => {
    const pw = r.perWave[j];
    if (pw.band >= SEA_ALONE_BANDS || !Number.isFinite(pw.against)) return;
    const om = omega([(2 * Math.PI) / w.lambda, 0]), th = om * OCEAN_DT;
    const add = (G, F, Hh) => [G[0] + F[0] - Hh[0], G[1] + F[1] - Hh[1]];
    const A0 = [H0[j][0] * Math.cos(om * t0) - H0[j][1] * Math.sin(om * t0), H0[j][0] * Math.sin(om * t0) + H0[j][1] * Math.cos(om * t0)];
    honest = Math.max(honest, pw.against);
    frozen = Math.min(frozen, share(add(pw.a0, A0, H0[j]), add(pw.a1, A0, H1[j]), th));
    reversed = Math.min(reversed, share(add(pw.a0, [H0[j][0], -H0[j][1]], H0[j]), add(pw.a1, [H1[j][0], -H1[j][1]], H1[j]), th));
  });
  return { status: "measured", line: "", measured: { ...oceanMeasured(r), "ocean.waveHonest": honest, "ocean.waveFrozenGpu": frozen, "ocean.waveReversedGpu": reversed } };
}
/** The 29 seeds of 1 to 200 whose analytic sea cuts a wave (seaCut, at detail 0, 0.5 and 1 alike), and the gate's seeds 1 to 3. */
const OCEAN_CUT_SEEDS = [1, 2, 3, 22, 23, 29, 30, 31, 33, 48, 55, 61, 62, 67, 71, 91, 102, 113, 119, 125, 126, 127, 131, 138, 146, 152, 157, 168, 171, 172, 174, 179];

/** The headroom law's reading in the cell's scheme, as measured keys (`headroomMeasured`); partial with its reason when it cannot read, an error when the linear read breaks. */
async function headroomReading(target, opts) {
  const r = await headroomSchemeReading(target, opts, opts.dark ? "dark" : "light");
  if ("broken" in r) return { status: "error", line: `the linear read throws: ${r.broken}`, measured: {} };
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: headroomMeasured(r) };
}

/** The sky law's reading in the cell's scheme, as measured keys (`skyMeasured`); partial with its reason when it cannot read, an error when the linear read breaks. */
async function skyReading(target, opts) {
  const r = await skySchemeReading(target, opts, opts.dark ? "dark" : "light");
  if ("broken" in r) return { status: "error", line: `the linear read throws: ${r.broken}`, measured: {} };
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: skyMeasured(r) };
}

/** The haze law's reading in the cell's scheme, as measured keys (`hazeMeasured`); partial with its reason when it cannot read, an error when the linear read breaks. */
async function hazeReading(target, opts) {
  const r = await hazeSchemeReading(target, opts, opts.dark ? "dark" : "light");
  if ("broken" in r) return { status: "error", line: `the linear read throws: ${r.broken}`, measured: {} };
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: hazeMeasured(r) };
}

/** The footprint law's reading in the cell's scheme, as measured keys (`footprintMeasured`); partial with its reason when it cannot read, an error when the linear read breaks. */
async function footprintReading(target, opts) {
  const r = await footprintSchemeReading(target, opts, opts.dark ? "dark" : "light");
  if ("broken" in r) return { status: "error", line: r.broken, measured: {} };
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: footprintMeasured(r) };
}

/**
 * Phase 4 Task 4b, the relief law's sea branch (src/checks/laws/sea-slope.ts `readSeaSlope`): the sea's rms slope at the
 * law's instant (t 2, key `seaRelief.slope`) and at three other instants fixed before any reading (1, 3.6, 5 s: keys
 * `seaRelief.slope1`, `.slope36`, `.slope5`), so the scatter over time is read beside the limit. Not a check's own reading.
 */
async function seaReliefReading(target, opts) {
  const m = await lawSchemeReading("relief", target, opts, opts.dark ? "dark" : "light", async (c) => ({
    slope: await readSeaSlope(c, 2), slope1: await readSeaSlope(c, 1), slope36: await readSeaSlope(c, 3.6), slope5: await readSeaSlope(c, 5),
  }));
  if (m.slope === undefined || m.slope === null) return { status: "partial", line: m.slope === null ? "the sea cannot be probed" : "no ocean field", measured: {} };
  return { status: "measured", line: "", measured: { "seaRelief.slope": m.slope, "seaRelief.slope1": m.slope1, "seaRelief.slope36": m.slope36, "seaRelief.slope5": m.slope5 } };
}

/** The halo law's reading in the cell's scheme, as measured keys (`haloMeasured`); partial with its reason when it cannot read, an error when the linear read breaks. */
async function haloReading(target, opts) {
  const r = await haloSchemeReading(target, opts, opts.dark ? "dark" : "light");
  if ("broken" in r) return { status: "error", line: `the linear read throws: ${r.broken}`, measured: {} };
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: haloMeasured(r) };
}

/** The reflect law's reading in the cell's scheme, as measured keys (`reflectMeasured`); partial with its reason when it cannot read. */
async function reflectReading(target, opts) {
  const r = await reflectSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: reflectMeasured(r) };
}

/** The mirror law's reading in the cell's scheme, as measured keys (`mirrorMeasured`); partial with its reason when it cannot read. */
async function mirrorReading(target, opts) {
  const r = await mirrorSchemeReading(target, opts, opts.dark ? "dark" : "light");
  return "notRead" in r ? { status: "partial", line: r.notRead, measured: {} } : { status: "measured", line: "", measured: mirrorMeasured(r) };
}

// halftone.litSplit is not reproduced here. Its reading is test/pages/halftone.test.ts's 'halftone after light'
// block (screenCells, decileSplit, moveSplit, readScreen: about 130 lines, with the frozen view and two-frame waits
// that file sets up), and a second copy could drift from the one its test asserts. Its readings print as LIT lines in
// `pnpm test:pages -t 'halftone lit'` (test/pages/halftone-lit.html and test/faults/halftone-lit-fixed, seeds 1 to
// 3, light and dark). That reading needs the page's `window.__screen` and `window.setScreen`, which no kept bar sets.

// ---------------------------------------------------------------------------------------------------------------
// The cells.

/** How each measurement runs: on a page (`run`) or on a control (`control`); `both` when the check reads both schemes itself. */
const KINDS = {
  render: { run: render.check, control: render.controlCheck },
  palette: { run: palette.check },
  // perView since Task 43 step 3: the gate runs banding-grain and text-contrast once per view (gate.ts CHECKS).
  banding: { run: banding.check, control: banding.controlCheck, both: true, perView: true },
  // relight.check reads both schemes and suffixes its keys; a cell reads one scheme (opts.dark) with plain keys.
  // Its planted faults are read in both schemes too (`faultSchemes`), as the gate reads every page in both: the
  // relief limit's nearest fault is paper-mud in dark (Phase 2 Task 2b).
  relight: { run: (target, opts) => relightRun(target, opts), faultSchemes: ["light", "dark"], perView: true },
  // The detail check also runs relight at detail 0 on every bar (its macro-relief floor), so a relight threshold's kept
  // range includes these readings. Light and dark, as the detail check reads both since Phase 2 Task 2 (dark cells
  // added in Task 2b for the relative relief).
  relight0: { run: (target, opts) => relightRun(target, { ...opts, detail: 0 }) },
  // Faults read in light and dark since Phase 2 Task 2c (the check reads both schemes; detail.minRise is set on both).
  // Its test pages are read at seed 1 only (`pageSeeds`): they have no bar.json, so the gate and their tests run them
  // at seed 1.
  detail: { run: detailShares, faultSchemes: ["light", "dark"], pageSeeds: [1] },
  text: { run: text.check, control: text.controlCheck, both: true, perView: true },
  lit: { run: litLevel },
  // Read on test pages and faults only (`pagesOnly`): the reading needs the page's window.__tone boxes. Light and dark,
  // seeds 1 to 3, as tone.test.ts reads it.
  tone: { run: toneSplit, pagesOnly: true, faultSchemes: ["light", "dark"] },
  // Phase 4 Task 6: the fill law's reading (src/checks/laws/fill.ts, `fillSchemeReading`) with no limit in use, on its
  // test pages (the rig, and since Task 14a the gobo page) and planted faults, light and dark, seeds 1 to 3 (relight
  // reads both schemes). Task 14a read each page or fault in its own process (--only "|<rel>|fill|"): in its first run a page
  // read after another page's cells came back wrong; that did not reproduce in a 3-cell run, so it is an open harness
  // follow-up.
  fill: { run: fillReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 7: the bounce law's reading (src/checks/laws/bounce.ts, `bounceSchemeReading`) with no limit in use, on
  // its two test pages and planted faults, light and dark, seeds 1 to 3. No kept bar lists bounce (spec, by decision).
  bounce: { run: bounceReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 8: the gobo law's reading (src/checks/laws/gobo.ts, `goboSchemeReading`) with no limit in use, on its
  // test page and planted faults, light and dark, seeds 1 to 3. Bar 01's day view lists gobo (Task 14); it joins PAGES in Task 43 step 3.
  gobo: { run: goboReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 9: the transmit law's paper branch (src/checks/laws/transmit-paper.ts, `transmitPaperSchemeReading`)
  // with no limit in use, on its two test pages and planted faults, light and dark, seeds 1 to 3. No kept bar has paper
  // that passes light (spec, by decision).
  transmitPaper: { run: transmitPaperReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 10: the absorb law's reading (src/checks/laws/absorb.ts, `absorbSchemeReading`) with no limit in use, on
  // its two test pages and planted faults, light and dark, seeds 1 to 3. No kept bar lists absorb (spec: bar 05's floor
  // is flat at the gate's time, by decision).
  absorb: { run: absorbReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 11: the mirror law's reading (src/checks/laws/mirror.ts, `mirrorSchemeReading`) with no limit in use, on
  // its test page and planted faults, light and dark, seeds 1 to 3. No kept bar lists mirror (spec: bar 05 has no tilt).
  // Task 2d adds bar 15 as a page (a sea) and its fault sea-fresnel-flat; a cell reads the law at relight's time, and the
  // instant scatter is read by `mirrorSchemeReading(target, opts, scheme, t)`.
  mirror: { run: mirrorReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 32 part B: the reflect law's reading (src/checks/laws/reflect.ts, `reflectSchemeReading`) with no limit in
  // use, on its test page and planted faults, light and dark, seeds 1 to 3. No kept bar lists reflect yet (Task 33).
  reflect: { run: reflectReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 38's kind `ocean` read the FFT ocean page; it went with the FFT grid on 2026-12-03 (no bar ran it).
  // Phase 4 Task 5: the same law on the analytic sea (test/pages/ocean-analytic.html), at the page's detail (0.5), at detail 0 (the
  // detail check runs relight at detail 0, where the fine waves are drawn at 0.15) and at detail 1, the faults at seeds 1 to 3 and
  // the honest page at seeds 1 to 3 and the 29 seeds that cut a wave (fix round 4). The thresholds' 24-seed honest sets at detail
  // 0, 0.5 and 1 ran through oceanSchemeReading in a loop (see the thresholds' why). oceanAnalyticWide is relight.oceanWaveAgainst's
  // reading (oceanWaveReading) on the honest page at seeds 0 to 200, detail 1.
  oceanAnalytic: { run: oceanReading, pagesOnly: true, faultSchemes: ["light"], perView: true, pageSeeds: OCEAN_CUT_SEEDS },
  oceanAnalytic0: { run: (target, opts) => oceanReading(target, { ...opts, detail: 0 }), pagesOnly: true, faultSchemes: ["light"], perView: true, pageSeeds: OCEAN_CUT_SEEDS },
  oceanAnalytic1: { run: (target, opts) => oceanReading(target, { ...opts, detail: 1 }), pagesOnly: true, faultSchemes: ["light"], perView: true, pageSeeds: OCEAN_CUT_SEEDS },
  oceanAnalyticWide: { run: oceanWaveReading, pagesOnly: true, faultSchemes: ["light"], perView: true, pageSeeds: Array.from({ length: 201 }, (_, i) => i) },
  // Phase 4 Task 3: the conserve law's reading (src/checks/laws/conserve.ts, `conserveSchemeReading`) with no limit in use, on
  // its test page and planted faults, light and dark, seeds 1 to 3. No kept bar lists conserve yet (bar 15 will, Task 9).
  conserve: { run: conserveReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // The same at detail 0: the detail check runs relight at detail 0 (relight0's precedent), so (a)'s honest range and
  // (c)'s printed ride include these readings.
  // Phase 4 Task 16: the headroom law's reading (src/checks/laws/headroom.ts, `headroomSchemeReading`) with no limit in
  // use, on its test pages and planted faults, light and dark, seeds 1 to 3. No kept bar lists headroom; lights.sun
  // declares it (Task 25), and its test page is read too. The reading's lit floor takes k from relight.headroomRatio's
  // value (k = 3 / ratio, headroom.ts `litSteps`), so which pixels count follows the threshold; the verdict is not used.
  headroom: { run: headroomReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 24: the sky law's reading (src/checks/laws/sky.ts, `skySchemeReading`) with no limit in use, on its test
  // page and planted fault, light and dark, seeds 1 to 3. No kept bar lists sky yet (the sea bar, bar 15, will).
  sky: { run: skyReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 26: the haze law's reading (src/checks/laws/haze.ts, `hazeSchemeReading`) with no limit in use, on its
  // test page and planted faults, light and dark, seeds 1 to 3. No kept bar lists haze yet (the sea bar, bar 15, will).
  haze: { run: hazeReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // The same reading at detail 0 (the half-float floor's re-read, final-fix round: bar 15 seeds 1 to 3, both schemes, detail 0).
  haze0: { run: (target, opts) => hazeReading(target, { ...opts, detail: 0 }), pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 27: the halo law's reading (src/checks/laws/halo.ts, `haloSchemeReading`) with no limit in use, on its
  // test page and planted faults, light and dark, seeds 1 to 3. Bar 01's lamp declares halo at night (Task 29); it joins PAGES in Task 43 step 3.
  halo: { run: haloReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 28 part C: the footprint law's reading (src/checks/laws/footprint.ts, `footprintSchemeReading`) with no
  // limit in use, on its two test pages and planted faults, light and dark, seeds 1 to 3. No kept bar lists footprint
  // yet (the sea bar, bar 15, will).
  footprint: { run: footprintReading, pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // The same reading at detail 0 on the honest pages and bar 15 (the owner's revert of 8c154ce, 2026-12-02): the detail
  // check runs relight at detail 0 (relight0's precedent), and the 16-instant limit was first set without these cells.
  footprint0: { run: (target, opts) => footprintReading(target, { ...opts, detail: 0 }), pagesOnly: true, faultSchemes: ["light", "dark"], perView: true },
  // Phase 4 Task 4b: the relief law's sea branch (`seaReliefReading`: the sea's rms slope at four instants).
  // THE HONEST SET, fixed here before the detail 0 readings of fix round 1 (the first round read the page's own detail only,
  // and the reviewer found bar 15 reads lower at detail 0): the FFT ocean page (test/pages/ocean), the analytic page
  // (test/pages/ocean-analytic.html) and bar 15 (bars/15-golden-sea); seeds 1 to 3; light AND dark; detail 0 (kind seaRelief0)
  // AND the page's own detail (kind seaRelief); the four instants 2, 1, 3.6 and 5 s. THE RULE: relight.minSeaSlope is half of
  // the weakest reading over every one of those cells and instants (not only t 2), because the law reads at `c.t`, which a
  // view or a query can move; the faults (sea-flat on each sea) read 0.
  seaRelief: { run: seaReliefReading, pagesOnly: true, faultSchemes: ["light", "dark"] },
  seaRelief0: { run: (target, opts) => seaReliefReading(target, { ...opts, detail: 0 }), pagesOnly: true, faultSchemes: ["light", "dark"] },
  // Phase 4 Task 23 fix round 1: the camera checks (src/checks/camera-checks.ts `cameraCheckReading`) on the camera
  // pages, light and dark, seeds 1 to 3. Their faults are check-side one-off edits (no page can carry them: a check fault
  // has no __PAINT_TEST_FAULT switch), so FAULTS lists none; the fault side is this kind run again on a dist built with
  // the edit in place, into its own cells file (task-23-report.md, fix round 1).
  camera: { run: (target, opts) => cameraCheckReading(target, opts, opts.dark ? "dark" : "light"), pagesOnly: true, faultSchemes: ["light", "dark"] },
  // Phase 5 Task 6: the export check's own reading (src/checks/export.ts readExport) with no limit in use, on swatches/00-plain
  // and the five export-00-plain-* faults, seeds 1 to 3, the light scheme (the export opens its own light-scheme page).
  // A swatch folder has swatch.json, not bar.json (`barOf`).
  export: { run: exportReading, pagesOnly: true },
};

/** The export check's reading as a cell: its five keys, and per picture the periodicity reading (the largest mean |shifted - rolled| along a column or row, in levels). */
async function exportReading(target, opts) {
  let r;
  try {
    r = await readExport(target, opts);
  } catch (e) {
    if (e instanceof ExportPartial) return { status: "partial", line: `export PARTIAL (${e.message})`, measured: {} };
    throw e;
  }
  const measured = { meanDE: r.meanDE, worstTenthDE: r.worstTenthDE, ...(r.keyDrift === null ? {} : { keyDrift: r.keyDrift }), "relief.pictureSlope": r.relief.measured["relief.pictureSlope"], size: r.size, px: r.px };
  // One seam reading per picture (color, normal, rough): the largest mean |shifted - rolled| along one column or row, in 8-bit levels summed over R, G, B (the threshold `export.seam.<picture>` is set from it), and where it sits.
  for (const s of r.seams ?? []) {
    measured[`seam.${s.name}`] = s.reading.level;
    measured[`seam.${s.name}.at`] = s.reading.at;
  }
  return { status: r.relief.status === "fail" ? "fail" : "read", line: `export read: ${r.relief.line}`, measured };
}

/** Planted faults and the measurements whose thresholds they test. Read at seeds 1 to 3. */
const FAULTS = {
  export: ["export-00-plain-baked-light", "export-00-plain-flat-normal", "export-00-plain-rough-inverted", "export-00-plain-seam", "export-00-plain-seam-edge", "export-wood-baked-light", "export-wood-flat-normal", "export-wood-rough-inverted", "export-wood-seam", "export-wood-seam-partial"],
  render: ["core-blank"],
  // palette-named-stale (Phase 4 Task 2) fails S3 by design: its moved share is a real reading on palette.moveShare's scale (Task 43 step 3).
  palette: ["core-nopalette", "lights-baked", "lights-glow-cached", "core-band-mostly-baked", "cloth-accent-baked", "palette-named-stale"],
  banding: ["core-nofinish", "core-nograin", "core-grain2x", "cloth-grain2x", "paper-hotspot", "core-fieldnoise"],
  relight: [
    "core-blank", "lights-flat", "lights-baked", "paper-mud", "cloth-gloss-off", "cloth-spec-frozen", "cloth-sheen-static", "cloth-painted-streak", "relight-01-lamp-on-paper", "relight-mud-near-black", "lights-nofalloff", "lights-overhead-nofalloff",
    // Phase 2's laws (Task 25): shadow, iridescence (foil), the film branch, burn.
    "shadow-baked", "shadow-ground-leak", "shadow-reads-ink", "shadow-same-side", "shadow-spec-only",
    "iridescence-clock", "iridescence-fixed-light", "iridescence-fixed-surface", "iridescence-flat-normal", "iridescence-flat-normal-foil", "iridescence-no-groove", "iridescence-place-hue", "iridescence-place-hue-drift", "iridescence-pointer-x", "iridescence-white",
    "film-clock", "film-clock-metal", "film-drift", "film-drift-metal", "film-fixed-light", "film-fixed-light-metal", "film-fixed-surface", "film-fixed-surface-metal", "film-no-angle", "film-no-angle-metal", "film-no-angle-steel", "film-no-thickness", "film-no-thickness-metal", "film-place-hue", "film-place-hue-metal", "film-view-normal", "film-view-normal-metal",
    "burn-clean-wipe", "burn-glow-dark", "burn-glow-flat", "burn-glow-step", "burn-retreat",
    // Phase 4 Task 25: the sun's light on the sheet at a baked direction (relief on the sheet's pixels, perspective).
    "sun-sheet-fixed",
  ],
  detail: ["cloth-detail-dead", "detail-03-halftone-resolve", "detail-04-paper-shred", "core-blank", "paper-mud", "paper-hotspot"],
  text: ["core-blank", "paper-mud", "paper-mud-plain", "paper-mud-shadow", "paper-mud-wordy", "paper-mud-partial", "paper-mud-pinhole", "paper-mud-lattice", "glimmer-flat", "glimmer-flat-ambient"],
  lit: ["paper-unlit", "paper-bright-ground"],
  tone: ["tone-split-none"],
  fill: ["fill-grey", "fill-painted", "fill-shadowed", "fill-gobo-shadowed", "fill-stale-palette"],
  bounce: ["bounce-constant", "bounce-white", "bounce-even", "bounce-constant-card", "bounce-white-card"],
  gobo: ["gobo-on-albedo", "gobo-fixed", "gobo-tilt-slide"],
  transmitPaper: ["backlight-through-ink", "backlight-painted", "backlight-through-ink-lamp", "backlight-painted-lamp", "backlight-untoned", "backlight-untoned-lamp", "backlight-ground-spill"],
  absorb: ["absorb-flat-tint", "absorb-grey", "absorb-flat-tint-step", "absorb-grey-step"],
  // mirror-stale-palette: the engine fault 'fill-stale-palette' (every surround resolved against the first palette)
  // planted on test/pages/pool-mirror, the fault side of the mirror law's (c).
  // sea-fresnel-flat (Phase 4 Task 2d): a copy of bar 15 whose sea's Fresnel reads the plane's normal, not each wave's facet:
  // fails (a) on a sea (the expected curve is Schlick averaged over the sea's own normals). The same fault on the analytic page
  // (test/pages/ocean-analytic.html?fault=sea-fresnel-flat) is read by hand, a query cell not being one this script reads.
  // mirror-part-stale and sea-part-stale (owner item 2): the engine fault 'surround-part-stale' (every surround resolved two
  // thirds against the first palette) on test/pages/pool-mirror and on a copy of bar 15, (c)'s near miss: a reflection that
  // follows a token swap a third of the way. studio-panel-baked (owner item 2 fix round): each studio panel's colour resolved
  // once while the walls follow, so (c)'s swap of the walls and the hue panel is followed only in part.
  mirror: ["fresnel-constant", "fresnel-albedo", "fresnel-f0-fixed", "fresnel-exponent", "mirror-stale-palette", "mirror-part-stale", "sea-fresnel-flat", "sea-part-stale", "studio-panel-baked"],
  // Task 32 part B: the engine faults on copies of test/pages/reflect: the panel painted into the albedo ((c)), the
  // reflection read with the untilted normal and with its ray's sign flipped ((a)), the blur's weights not normalised ((d)).
  reflect: ["reflect-painted", "reflect-fixed", "reflect-half-tilt", "reflect-with-tilt", "reflect-unkept"],
  // Phase 4 Task 5: slow (every wave at 0.5 omega) and slow-long (waves over 8.97 m only) fail (a); flat fails (c); against fails (c)'s wind clause.
  oceanAnalytic: ["ocean-analytic-slow", "ocean-analytic-slow-long", "ocean-analytic-flat", "ocean-analytic-against"],
  oceanAnalytic0: ["ocean-analytic-slow", "ocean-analytic-slow-long", "ocean-analytic-flat", "ocean-analytic-against"],
  oceanAnalytic1: ["ocean-analytic-slow", "ocean-analytic-slow-long", "ocean-analytic-flat", "ocean-analytic-against"],
  // conserve-clamp fails (b)'s bound; conserve-zero fails (c); conserve-mirror-one fails (a)'s Fresnel fit; conserve-fill-double fails (a)'s fill bound.
  conserve: ["conserve-clamp", "conserve-zero", "conserve-mirror-one", "conserve-fill-double"],
  headroom: ["linear-clamped", "linear-shouldered", "linear-encoded", "linear-clamped-lamp", "linear-shouldered-lamp", "linear-encoded-lamp"],
  // sky-albedo fails (b); sky-fill-unscaled (the sky's fill divided by its zenith's luminance) fails (a), (a)'s fault side.
  // Task 25: sun-fixed (the sun's disc at a baked direction, test/pages/sun's copy) fails (c), relight.sunPlace's fault side;
  // sun-in-sky (the sun's light in the visible sky outside its cap) fails (a) on the dome with the cutout in place.
  sky: ["sky-albedo", "sky-fill-unscaled", "sun-fixed", "sun-in-sky"],
  // fog-constant-grey (a fixed grey in place of the sky's light) fails (b); haze-screen-gradient (the haze reads the
  // distance through the camera it was painted with) fails (c) alone.
  // haze-screen-row (the share kept from the pixel's screen row) holds the row fit, (c)'s row half; it fails (a) too.
  haze: ["fog-constant-grey", "haze-screen-gradient", "haze-screen-row"],
  // halo-fixed (the halo round the declared bulb) fails (a); scatter-march-no-jitter (an eight-step march) fails (d).
  halo: ["halo-fixed", "scatter-march-no-jitter"],
  // footprint-none (pkDrawn returns 1) fails (a) on test/pages/footprint; footprint-dropped (the water's slope spread not
  // returned) fails (b) there; footprint-unfiltered (the sheet read at level 0 under the perspective camera) fails (a)
  // on test/pages/footprint-cloth.
  // Phase 4 Task 6b and 6c add bar 15's sea (the page below) and two faults that read on it: sea-mask-pixel (the glint's masks
  // about the pixel's slope and spread) fails (b) at seed 1; sea-spread-linear (the spread's 1 - wr, not 1 - wr^2) reads
  // under the limit alone (0.0091, 0.0080, 0.0125 at seeds 1 and 2 light and dark), so the footprint law does not catch it; the ocean-analytic probe row's spread bound does.
  footprint: ["footprint-none", "footprint-dropped", "footprint-unfiltered", "sea-mask-pixel", "sea-spread-linear"],
  // sea-flat (Task 4b): a copy of bar 15 (analytic sea) and sea-flat-fft (a copy of test/pages/ocean, the FFT sea), each with
  // the sea's waves removed: the rms slope must read 0. sea-sun-sheet-fixed (bar 15 with the sun's sheet share frozen) is read
  // by the relief law itself (the gate's relight --laws relief), not here. The FFT page and sea-flat-fft went with the FFT
  // grid on 2026-12-03 (no bar ran it); the limit's honest set above is the one it was measured on.
  seaRelief: ["sea-flat"],
  seaRelief0: ["sea-flat"],
};

/**
 * A kind's planted faults: its FAULTS list, plus, for the kinds in COPY_KINDS, every folder test/faults/<kind>-<NN>-*
 * there when the run starts (a fault planted on a copy of kept bar NN, such as relight-12-burn-card-<fault>), each once.
 * Only relight globs (Task 25): render-, palette- and detail- copies exist too, and globbing them would add cells to
 * readings those kinds' thresholds were not set on.
 */
const COPY_KINDS = ["relight"];
/**
 * Phase 4 Task 43: a new law's planted faults on a second page. A copy of a kept bar is named test/faults/relight-<bar>-<fault>
 * (the plan's name), but the reading is its law's, so each is read by its law's kind and left out of the relight glob above
 * (a relight cell on it would read relief on a page whose fault is another law's). Copies of test pages (the studio's) are named
 * <fault>-<page> and listed in the kind's FAULTS entry like any page copy. The faults that cannot fail on a second page have no
 * copy (the Task 43 report), so this lists only the copies that exist.
 */
const LAW_COPIES = {
  gobo: ["relight-01-lamp-on-paper-gobo-on-albedo", "relight-01-lamp-on-paper-gobo-fixed"],
  halo: ["relight-01-lamp-on-paper-halo-fixed", "relight-01-lamp-on-paper-scatter-march-no-jitter"],
  mirror: ["relight-15-golden-sea-fresnel-constant", "relight-15-golden-sea-fresnel-albedo", "fresnel-constant-studio", "fresnel-albedo-studio"],
  sky: ["relight-15-golden-sea-sun-fixed"],
  haze: ["relight-15-golden-sea-fog-constant-grey", "relight-15-golden-sea-haze-screen-gradient"],
};
const LAW_COPY_FOLDERS = new Set(Object.values(LAW_COPIES).flat());

/**
 * Task 43 step 3: the law each law kind reads. On a target with more than one view (bar 01 and its copies), a cell of
 * such a kind is read only at a view where the gate tests that law: the view's laws (the bar's for the default view)
 * plus every law the page's parts declare there (`__paint.laws()`; relight.ts `checkScheme`). Bar 01 sets the light
 * that is off in a mode to level 0, and a light at level 0 declares no law, so the gate reads gobo in day only and
 * halo at night only. Elsewhere the cell is written `undeclared`, with no reading, so it cannot feed a limit.
 */
const LAW_OF = {
  fill: "fill", bounce: "bounce", gobo: "gobo", transmitPaper: "transmit", absorb: "absorb", mirror: "mirror", reflect: "reflect",
  oceanAnalytic: "ocean", oceanAnalytic0: "ocean", oceanAnalytic1: "ocean",
  oceanAnalyticWide: "ocean", conserve: "conserve", headroom: "headroom", sky: "sky", haze: "haze", haze0: "haze", halo: "halo",
  footprint: "footprint", footprint0: "footprint",
};
/**
 * Task 43 step 3: the relight kind on a kit-only bar (bar 15) reads every declared law but those its own law kinds read on
 * that bar (OWN_KIND_LAWS; the bar is in each one's PAGES), through checkScheme's `only`. A relight cell on bar 15 read
 * whole took 363 s, past the shell's limit; the laws are read one after another with the page put back between them
 * (ctx.ts `restore`), so the split reads the same values. `only` skips the custom-material pass, which a kit-only
 * bar has nothing for; any other page is read whole, as the gate reads it.
 */
const OWN_KIND_LAWS = ["sky", "haze", "mirror", "footprint", "ocean", "headroom", "conserve"];
async function relightRun(target, opts) {
  const scheme = opts.dark ? "dark" : "light";
  if (target.bar?.kitOnly !== true) return relight.checkScheme(target, opts, scheme);
  const declared = await declaredAt(target, opts);
  if (declared === null) return relight.checkScheme(target, opts, scheme);
  const only = [...new Set(declared)].filter((l) => !OWN_KIND_LAWS.includes(l));
  if (!only.length) return { status: "skip", line: "every declared law is read by its own kind", measured: {} };
  const r = await relight.checkScheme(target, opts, scheme, only);
  return { ...r, line: `[relight read for ${only.join(", ")}; ${OWN_KIND_LAWS.filter((l) => declared.includes(l)).join(", ")} by their own kinds] ${r.line}` };
}
/** The laws the gate tests on `target` at its view (relight.ts `checkScheme`'s `declared`), or null when the page has no hook. */
async function declaredAt(target, opts) {
  const h = await open(target, opts, { t: 2 });
  try {
    if (!(await hasHook(h))) return null;
    return [...(target.view?.laws ?? target.bar?.laws ?? []), ...(await h.hook("__paint.laws()"))];
  } finally {
    await h.close();
  }
}
/** A folder with a page: its own index.html, or a planted fault that is a switch on a live page (fault.json). */
const hasPage = (dir) => existsSync(path.join(dir, "index.html")) || faultSwitch(dir) !== null;
function faultsOf(kind) {
  const dir = path.join(REPO_ROOT, "test/faults");
  const copies = COPY_KINDS.includes(kind) && existsSync(dir) ? readdirSync(dir).sort().filter((n) => new RegExp(`^${kind}-\\d\\d-`).test(n) && !LAW_COPY_FOLDERS.has(n) && hasPage(path.join(dir, n))) : [];
  const lawCopies = (LAW_COPIES[kind] ?? []).filter((n) => hasPage(path.join(dir, n)));
  return [...new Set([...(FAULTS[kind] ?? []), ...copies, ...lawCopies])];
}

/** Planted faults whose fault is planted under prefers-color-scheme: dark only; read in dark, seeds 1 to 3 (Phase 2 Task 2b). */
const DARK_FAULTS = {
  relight: ["relight-dark-01-lamp-on-paper", "relight-dark-02-denim-zip"],
  detail: ["detail-dark-01-lamp-on-paper", "detail-dark-04-paper-shred"],
};

/**
 * Honest test pages an existing rule was derived on (not kept bars), seeds 1 to 3 unless the kind sets `pageSeeds`, in
 * the schemes the kind reads faults in (relight: light and dark, Phase 2 Task 3). For relight and lit they are read for
 * comparison only. For detail (Phase 2 Task 2c fix round 1) the honest side of detail.minRise is the kept bars plus
 * every test page whose own test asserts it passes detail: core (checks-basic.test.ts), lights (relight.test.ts,
 * detail-dial.test.ts), water (relight.test.ts, water.test.ts), grown (grown.test.ts), cloth (cloth.test.ts) and glass
 * (glass.test.ts). glass-white and lights-overhead are read for the record; no test asserts that they pass detail.
 */
// test/pages/kit-only is not listed and must never join PAGES as a kept page: it renders near blank by design (it
// exists for the parts check), so its frame would sit on the kept side of a threshold.
const PAGES = {
  relight: ["test/pages/lights.html", "test/pages/lights-overhead.html", "test/pages/cloth.html", "test/pages/islands.html"],
  lit: ["test/pages/paper.html"],
  detail: ["test/pages/core.html", "test/pages/lights.html", "test/pages/water.html", "test/pages/grown.html", "test/pages/cloth.html", "test/pages/glass.html", "test/pages/glass-white.html", "test/pages/lights-overhead.html"],
  // tone.minSplit's honest side (no kept bar exposes the card and desk boxes the reading needs).
  tone: ["test/pages/tone.html"],
  fill: ["test/pages/rig", "test/pages/gobo"],
  bounce: ["test/pages/bounce", "test/pages/bounce-card"],
  // Task 43 step 3: bars 01, 10 and 15 as kept pages for the laws they declare (bar 01: gobo in day, halo at night; bar 10:
  // reflect; bar 15: sky, the analytic sea, headroom and conserve, beside mirror, haze, footprint and the sea's relief, which
  // already list it). A bar page is read at the bar's seeds 1 to 3, whatever the kind's pageSeeds.
  gobo: ["test/pages/gobo", "bars/01-lamp-on-paper"],
  transmitPaper: ["test/pages/paper-back", "test/pages/paper-back-lamp"],
  absorb: ["test/pages/pool-depth", "test/pages/pool-step"],
  // Phase 4 Task 2d: bar 15 (a sea under a perspective camera: the expected share is Schlick averaged over its own normals) and
  // the analytic page (read by hand at its default query; it has no folder page here) join the honest side.
  // Owner item 2 fix round: every page whose tests run the mirror law joins, the analytic page by its own file.
  mirror: ["test/pages/pool-mirror", "test/pages/studio", "test/pages/camera-mirror", "test/pages/sky-all-water", "test/pages/artist-sky.html", "test/pages/ocean-analytic.html", "bars/15-golden-sea"],
  reflect: ["test/pages/reflect", "bars/10-foil-card"],
  oceanAnalytic: ["test/pages/ocean-analytic.html", "bars/15-golden-sea"],
  oceanAnalytic0: ["test/pages/ocean-analytic.html", "bars/15-golden-sea"],
  oceanAnalytic1: ["test/pages/ocean-analytic.html"],
  oceanAnalyticWide: ["test/pages/ocean-analytic.html"],
  conserve: ["test/pages/conserve", "bars/15-golden-sea"],
  headroom: ["test/pages/headroom", "test/pages/headroom-lamp", "test/pages/sun", "bars/15-golden-sea"],
  // Task 43 step 3: every page with a lights.sun (it declares sky) joins, as the mirror law's owner item 2 round did for mirror.
  sky: ["test/pages/sky", "test/pages/sun", "bars/15-golden-sea", "test/pages/artist-sky.html", "test/pages/ocean-analytic.html", "test/pages/sun-glint", "test/pages/sky-all-water", "test/pages/footprint", "test/pages/footprint-cloth"],
  haze: ["test/pages/haze", "bars/15-golden-sea"],
  haze0: ["test/pages/haze", "bars/15-golden-sea"],
  halo: ["test/pages/halo", "bars/01-lamp-on-paper"],
  footprint: ["test/pages/footprint", "test/pages/footprint-cloth", "bars/15-golden-sea"],
  footprint0: ["test/pages/footprint", "test/pages/footprint-cloth", "bars/15-golden-sea"],
  seaRelief: ["test/pages/ocean-analytic.html", "bars/15-golden-sea"],
  seaRelief0: ["test/pages/ocean-analytic.html", "bars/15-golden-sea"],
  camera: ["test/pages/camera-lamp", "test/pages/camera-shadow", "test/pages/camera-tint"],
  // Phase 5 Task 6: the honest side of export.* (a swatch is read at its own swatch.json seeds, 1 to 3).
  export: ["swatches/00-plain", "swatches/wood"],
};

function targetsOf(group) {
  const dir = path.join(REPO_ROOT, group);
  return existsSync(dir) ? readdirSync(dir).sort().filter((n) => hasPage(path.join(dir, n))).map((n) => `${group}/${n}`) : [];
}

/** The bar.json beside a target (a folder's own, a page file's folder's), or null. */
function barOf(rel) {
  const own = path.join(REPO_ROOT, rel);
  const fault = faultSwitch(own);
  const abs = fault && !existsSync(path.join(own, "bar.json")) ? path.join(REPO_ROOT, fault.page) : own;
  const dir = abs.endsWith(".html") ? path.dirname(abs) : abs;
  if (existsSync(path.join(dir, "swatch.json"))) return loadSwatch(dir);
  return existsSync(path.join(dir, "bar.json")) ? loadBar(dir) : null;
}

/** The views a cell of `kind` reads on `rel`: every view in its bar.json for a perView kind, else the default alone. */
const viewsOf = (kind, rel) => (KINDS[kind].perView ? allViews({ bar: barOf(rel) }).map((v) => v.name) : ["default"]);
/** A cell's id part for its target: the target, and `@<view>` for a view that is not the default. */
const at = (rel, view) => (view === "default" ? rel : `${rel}@${view}`);

function cells() {
  const out = [];
  const bars = targetsOf("bars");
  const controls = targetsOf("controls");
  for (const [kind, k] of Object.entries(KINDS)) {
    const schemes = k.both ? ["both"] : (k.schemes ?? SCHEMES);
    for (const b of k.pagesOnly ? [] : bars) {
      if (kind === "lit" && !(loadBar(path.join(REPO_ROOT, b)).text?.lit?.length > 0)) continue;
      for (const view of viewsOf(kind, b)) for (const seed of SEEDS) for (const scheme of schemes) out.push({ id: `bar|${at(b, view)}|${kind}|${seed}|${scheme}`, group: "bar", rel: b, view, kind, seed, scheme });
    }
    if (k.control) for (const c of controls) for (const run of SEEDS) out.push({ id: `control|${c}|${kind}|${run}|live`, group: "control", rel: c, view: "default", kind, seed: run, scheme: "live" });
    for (const f of faultsOf(kind)) for (const view of viewsOf(kind, `test/faults/${f}`)) for (const seed of SEEDS) for (const scheme of k.both ? ["both"] : (k.faultSchemes ?? ["light"])) out.push({ id: `fault|${at(`test/faults/${f}`, view)}|${kind}|${seed}|${scheme}`, group: "fault", rel: `test/faults/${f}`, view, kind, seed, scheme });
    for (const f of DARK_FAULTS[kind] ?? []) for (const seed of SEEDS) out.push({ id: `fault|test/faults/${f}|${kind}|${seed}|dark`, group: "fault", rel: `test/faults/${f}`, view: "default", kind, seed, scheme: "dark" });
    for (const p of PAGES[kind] ?? []) for (const view of viewsOf(kind, p)) for (const seed of p.startsWith("bars/") ? SEEDS : (k.pageSeeds ?? SEEDS)) for (const scheme of k.both ? ["both"] : (k.faultSchemes ?? ["light"])) out.push({ id: `page|${at(p, view)}|${kind}|${seed}|${scheme}`, group: "page", rel: p, view, kind, seed, scheme });
  }
  return out;
}

function targetOf(rel, base, control, view = "default") {
  // Opened as the gate opens it: the bar's own URL parameters (`query`, e.g. bar 12's burnAt=0), its files, a planted fault's live page.
  const t = resolveTarget(path.join(REPO_ROOT, rel), { control }, base);
  // Another view: its query in place of the bar's, and its laws (the gate's viewTarget).
  return viewTarget(t, allViews(t).find((v) => v.name === view));
}

/**
 * The `--bars` filter: null keeps every cell; else a bar cell on a listed bar, or a fault cell on a listed bar's own
 * copy (test/faults/<kind>-<bar folder>-*, or test/faults/relight-<bar folder>-* for a Task 43 law copy, read by its law's kind). A listed name matches a folder name or its number prefix ("07").
 */
function barFilter(list) {
  if (!list) return null;
  const names = list.split(",").map((s) => s.trim()).filter(Boolean);
  const folders = targetsOf("bars").map((b) => b.slice("bars/".length)).filter((f) => names.some((n) => f === n || f.startsWith(`${n}-`)));
  if (!folders.length) throw new Error(`--bars ${list}: no bar folder matches`);
  return (c) => ((c.group === "bar" || c.group === "page") && folders.includes(c.rel.slice("bars/".length))) || (c.group === "fault" && folders.some((f) => c.rel.startsWith(`test/faults/${c.kind}-${f}-`) || c.rel.startsWith(`test/faults/relight-${f}-`)));
}

/** What the readings were made with: the engine's sources as one tree id (uncommitted edits included) and the browser build. */
async function runOf() {
  const git = (...a) => execFileSync("git", a, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  const engine = `${git("rev-parse", "HEAD:src/engine")}${git("status", "--porcelain", "--", "src/engine") ? " + uncommitted edits" : ""}`;
  const h = await openPage("about:blank", { dpr: 1 });
  try {
    return { commit: git("rev-parse", "HEAD"), engine, browser: h.page.context().browser().version() };
  } finally {
    await h.close();
  }
}

async function measure(outFile, budget, only, bars, dry) {
  const done = existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : {};
  const keep = barFilter(bars);
  const wanted = () => cells().filter((c) => !(c.id in done) && (!only || c.id.includes(only)) && (!keep || keep(c)));
  const todo = wanted();
  if (dry) {
    const by = {};
    for (const c of todo) by[c.kind] = (by[c.kind] ?? 0) + 1;
    console.log(`${todo.length} cells left: ${JSON.stringify(by)}`);
    return;
  }
  const run = await runOf();
  const was = done["#run"];
  if (was ? was.engine !== run.engine || was.browser !== run.browser : Object.keys(done).length > 0) {
    await closeBrowsers();
    throw new Error(`${outFile} was measured with ${was ? `engine ${was.engine}, browser ${was.browser}` : "an unnamed engine"}; this is engine ${run.engine}, browser ${run.browser}. Write to a new file.`);
  }
  if (!was) done["#run"] = run;
  const t0 = performance.now();
  const server = await serveRoot(REPO_ROOT);
  let n = 0;
  const crashed = [];
  try {
    for (const c of todo) {
      if ((performance.now() - t0) / 1000 > budget) break;
      const control = c.group === "control";
      const target = targetOf(c.rel, server.url, control, c.view ?? "default");
      const k = KINDS[c.kind];
      const opts = control ? {} : { seed: c.seed, ...(c.scheme === "dark" ? { dark: true } : {}) };
      const s = performance.now();
      let r;
      try {
        const law = control ? undefined : LAW_OF[c.kind];
        const declared = law && allViews(target).length > 1 ? await declaredAt(target, opts) : undefined;
        if (declared && !declared.includes(law)) r = { status: "undeclared", line: `the gate does not test ${law} at view ${c.view ?? "default"} (declared: ${[...new Set(declared)].join(", ")})`, measured: {} };
        else r = await (control ? k.control : k.run)(target, opts);
      } catch (e) {
        crashed.push(c.id);
        console.log(`${c.id}: CRASHED, not stored: ${String(e?.message ?? e).split("\n")[0]}`);
        continue;
      }
      done[c.id] = { ...c, status: r.status, line: r.line.slice(0, 400), measured: r.measured, ms: Math.round(performance.now() - s) };
      writeFileSync(outFile, JSON.stringify(done, null, 1));
      n++;
      console.log(`${c.id}: ${r.status} (${done[c.id].ms} ms)`);
    }
  } finally {
    await server.close();
    await closeBrowsers();
  }
  const left = wanted().length;
  console.log(left === 0 ? `complete (${n} measured this run)` : `partial: ${left} cells left (${n} measured this run)`);
  if (crashed.length) {
    console.error(`${crashed.length} reading(s) crashed and were not stored; run again to retry them`);
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The table: for each threshold, the readings behind it.

/**
 * Each row: the threshold, the measurement kind, and how to read a cell's value(s). `gated` names the schemes the gate
 * reads for a bar (the kept range is taken over those; the others are shown beside it).
 */
const ROWS = [
  ["render.blankStd", "render", (m) => [m.std], ["light"]],
  ["palette.moveShare", "palette", (m) => [m.movedShare], ["light"]],
  ["banding.maxRun", "banding", (m) => [m["run.light"], m["run.dark"], m["run.live"]], ["both", "live"]],
  ["banding.maxRunDown", "banding", (m) => [m["runDown.light"], m["runDown.dark"], m["runDown.live"]], ["both", "live"]],
  ["banding.smoothMax (mask share)", "banding", (m) => [m["share.light"], m["share.dark"], m["share.live"]], ["both", "live"]],
  ["grain.floor / grain.ceiling", "banding", (m) => [m["grain.light"], m["grain.dark"]], ["both"]],
  // relief.diff is relative since Phase 2 Task 2b: mean RGB change over mean RGB brightness; read in both schemes.
  ["relight.reliefDiff (relative)", "relight", (m) => [m["relief.diff"]], ["light", "dark"]],
  ["relight.reliefDiff (relative, detail 0)", "relight0", (m) => [m["relief.diff"]], ["light", "dark"]],
  // The raw floor under the relative change (Task 2b fix round 3): relief.rawDiff, mean absolute RGB difference / 255.
  ["relight.reliefRawFloor", "relight", (m) => [m["relief.rawDiff"]], ["light", "dark"]],
  ["relight.reliefRawFloor (detail 0)", "relight0", (m) => [m["relief.rawDiff"]], ["light", "dark"]],
  ["relight.minRelief", "relight", (m) => [m["relief.heightRange"]], ["light"]],
  ["relight.highlightShift", "relight", (m) => [m["highlight.shift"]], ["light"]],
  // Per material slot since Phase 2 Task 3: the judged slot's brightest-1% shift; the whole frame's beside it.
  ["relight.brightShift", "relight", (m) => [m["highlight.brightShift"]], ["light", "dark"]],
  ["relight.brightShift (whole frame, not gated)", "relight", (m) => [m["highlight.brightShift.frame"]], ["light", "dark"]],
  ["relight.highlightShift (detail 0)", "relight0", (m) => [m["highlight.shift"]], ["light"]],
  ["relight.brightShift (detail 0)", "relight0", (m) => [m["highlight.brightShift"]], ["light", "dark"]],
  // Per page since Phase 2 Task 3: span over the page's own fit rms (the widest fit's) must be at least the value.
  ["relight.falloffSpan (span / fit rms)", "relight", (m) => [m["falloff.span"] === undefined ? undefined : m["falloff.span"] / m["falloff.rms"]], ["light", "dark"]],
  ["relight.falloffSpan (fit rms)", "relight", (m) => [m["falloff.rms"]], ["light", "dark"]],
  ["relight.falloffSpan (span)", "relight", (m) => [m["falloff.span"]], ["light", "dark"]],
  ["relight.falloffSlack (|p - 2|)", "relight", (m) => [m["falloff.exponent"] === undefined ? undefined : Math.abs(m["falloff.exponent"] - 2)], ["light"]],
  ["relight.ambientBand (falloff 1.5 x cone)", "relight", (m) => [m["falloff.outsideDiff"]], ["light"]],
  ["relight.ambientBand (transmit outside)", "relight", (m) => [m["transmit.outside"]], ["light"]],
  ["relight.causticOverlap", "relight", (m) => [m["caustic.overlap"]], ["light"]],
  ["relight.causticConcentration", "relight", (m) => [m["caustic.concentration"]], ["light"]],
  ["relight.causticConcentration (detail 0)", "relight0", (m) => [m["caustic.concentration"]], ["light"]],
  ["relight.transmitShare", "relight", (m) => [m["transmit.share"]], ["light"]],
  ["relight.transmitOverlap", "relight", (m) => [m["transmit.overlap"]], ["light"]],
  ["relight.tileSpread", "relight", (m) => [m["transmit.tileSpread"]], ["light"]],
  ["relight.tileSpread (detail 0)", "relight0", (m) => [m["transmit.tileSpread"]], ["light"]],
  ["relight.tileWhite (252/255 = 0.9882)", "relight", (m) => [m["transmit.tileWhite"]], ["light"]],
  ["text.rangeFloor (min of light, dark)", "text", (m) => [m["light.range"] === undefined ? m.range : Math.min(m["light.range"], m["dark.range"])], ["both", "live"]],
  ["text.rangeFloor (light; dark)", "text", (m) => [m["light.range"], m["dark.range"], m.range], ["both", "live"]],
  ["text.rangePaintMin (paint share)", "text", (m) => [m["light.paint"], m["dark.paint"]], ["both"]],
  ["text.litLevel (unlit p95 / p99)", "lit", (m) => [m["unlit.p95"]], ["light", "dark"]],
  ["text.litLevel (lit p5 / p99)", "lit", (m) => [m["lit.p5"]], ["light", "dark"]],
  // Gated in both schemes since Phase 2 Task 2 (the check reads both); shares read with the finish grain off since Task 2c.
  ["detail.minRise", "detail", (m) => [m.rise], ["light", "dark"]],
  // Phase 2 (Task 25). Each label says which side of the value an honest page must read. The relight check reads light
  // and dark, so both are gated. A cell with no reading for a key (the page does not declare that law) is left out.
  // shadow.depth is the smaller of the two test positions' deepest relative darkening (shadow.depth.<k>).
  ["relight.shadowDark (shadow depth; kept must be over)", "relight", (m) => [m["shadow.depth"]], ["light", "dark"]],
  ["relight.shadowShift (px against the light's move; kept must be at or over)", "relight", (m) => [m["shadow.shift"]], ["light", "dark"]],
  // The mask share at each test position must reach it where the sheet's height blocks the light; the smaller decides.
  ["relight.shadowNone (smaller mask share; kept must be at or over)", "relight", (m) => [min2(m["shadow.share.0"], m["shadow.share.1"])], ["light", "dark"]],
  // The share the sheet's height blocks at each test position: at or over the value means the law expects a shadow.
  ["relight.shadowNone (predicted share at positions 0 / 1; over means a shadow is expected)", "relight", (m) => [m["shadow.predicted.0"], m["shadow.predicted.1"]], ["light", "dark"]],
  ["relight.iridescenceShift (key / tilt; kept must be over)", "relight", (m) => [m["iridescence.light"], m["iridescence.tilt"]], ["light", "dark"]],
  ["relight.iridescenceMatch (kept must be under)", "relight", (m) => [m["iridescence.match"]], ["light", "dark"]],
  ["relight.iridescenceApart (kept must be over)", "relight", (m) => [m["iridescence.apart"]], ["light", "dark"]],
  ["relight.iridescenceSpread (kept must be over)", "relight", (m) => [m["iridescence.spread"]], ["light", "dark"]],
  ["relight.filmShift (key / tilt; kept must be over)", "relight", (m) => [m["iridescence.film.key"], m["iridescence.film.tilt"]], ["light", "dark"]],
  ["relight.filmMatch (kept must be under)", "relight", (m) => [m["iridescence.film.match"]], ["light", "dark"]],
  ["relight.filmApart (kept must be over)", "relight", (m) => [m["iridescence.film.apart"]], ["light", "dark"]],
  // Written only when (e) is read (the page's (b) noise under the limit).
  ["relight.filmSpread (kept must be under)", "relight", (m) => [m["iridescence.film.spread"]], ["light", "dark"]],
  ["relight.burnJitter (largest share drop; kept must be at or under)", "relight", (m) => [m["burn.jitter"]], ["light", "dark"]],
  ["relight.scorchDrop (kept must be over)", "relight", (m) => [m["burn.scorchDrop"]], ["light", "dark"]],
  ["relight.emberFade (outer / inner quarter; kept must be under)", "relight", (m) => [m["burn.ember.fade"]], ["light", "dark"]],
  // Phase 4 Task 6, the fill law (src/checks/laws/fill.ts): read on its test pages (test/pages/rig, test/pages/gobo) and its planted
  // faults only (no kept bar lists fill yet), so kept is empty and the page and fault rows carry it.
  ["relight.fillShift (low tenth's colour nearer the sky's than the high tenth's; honest must be over)", "fill", (m) => [m["fill.shift"]], ["light", "dark"]],
  ["relight.fillGone ((b) the shift's size with the sky's fill off; honest must be under)", "fill", (m) => [m["fill.gone"]], ["light", "dark"]],
  ["relight.fillMove ((c) the fill's move toward the swapped sky; honest must be over)", "fill", (m) => [m["fill.move"]], ["light", "dark"]],
  ["fill.bDrop (OKLab b, high tenth minus low tenth; printed, not gated)", "fill", (m) => [m["fill.bDrop"]], ["light", "dark"]],
  // Phase 4 Task 7, the bounce law (src/checks/laws/bounce.ts): read on its two test pages (test/pages/bounce, a wall
  // with up at +y; test/pages/bounce-card, a tipped card with up at +z) and its planted faults only (no kept bar lists
  // bounce), so kept is empty and the page and fault rows carry it.
  ["relight.bounceGone ((a) the bounce's share left with its key at level 0; honest must be under)", "bounce", (m) => [m["bounce.gone"]], ["light", "dark"]],
  ["relight.bounceHue ((b) the tint's move along the ground's swap, a share of it; honest must be over)", "bounce", (m) => [m["bounce.hue"]], ["light", "dark"]],
  ["relight.bounceSlope ((c) the bounce's rise with 1 - n.up, a share of its mean; honest must be over)", "bounce", (m) => [m["bounce.slope"]], ["light", "dark"]],
  // Phase 4 Task 8, the gobo law (src/checks/laws/gobo.ts): read on its test page (test/pages/gobo) and its planted
  // faults only (no kept bar lists gobo yet), so kept is empty and the page and fault rows carry it.
  ["relight.goboShift ((a) measured slide's distance from the oracle's, short-side units; honest must be under)", "gobo", (m) => [m["gobo.shift"]], ["light", "dark"]],
  ["relight.goboFill ((b) the sky's fill kept in the pattern's dark part, a share; honest must be over)", "gobo", (m) => [m["gobo.fill"]], ["light", "dark"]],
  ["relight.goboGone ((c) the pattern's spread with its light at level 0, a share of it on; honest must be under)", "gobo", (m) => [m["gobo.gone"]], ["light", "dark"]],
  ["gobo.slide (the oracle's slide, short-side units; printed, not gated)", "gobo", (m) => [m["gobo.slide"]], ["light", "dark"]],
  // Phase 4 Task 9, the transmit law's paper branch (src/checks/laws/transmit-paper.ts): read on its two test pages
  // (test/pages/paper-back, a key behind; test/pages/paper-back-lamp, a lamp behind) and its planted faults only (no
  // kept bar has paper that passes light), so kept is empty and the page and fault rows carry it.
  ["relight.paperTransmitGain ((a) the light behind's share of bare paper's light; honest must be over)", "transmitPaper", (m) => [m["transmit.paper.gain"]], ["light", "dark"]],
  ["relight.paperTransmitTone ((a) the gain's OKLab a/L, b/L distance from the paper's albedo times the light's; honest must be under)", "transmitPaper", (m) => [m["transmit.paper.tone"]], ["light", "dark"]],
  ["relight.paperInkBlock ((b) printed px's gain over the same px's gain with the ink off; honest must be under)", "transmitPaper", (m) => [m["transmit.paper.ink"]], ["light", "dark"]],
  ["relight.paperTransmitResidual ((c1) the paper with the light behind at 0 against opaque paper; honest must be under)", "transmitPaper", (m) => [m["transmit.paper.residual"]], ["light", "dark"]],
  ["transmit.paper.move ((c2) the gain over opaque paper's change with the front light's move; printed, not gated: margin under 1.5)", "transmitPaper", (m) => [m["transmit.paper.move"]], ["light", "dark"]],
  ["relight.paperGroundBand ((d) the ground px's largest channel change, 0.99 quantile; honest must be at or under)", "transmitPaper", (m) => [m["transmit.paper.ground"]], ["light", "dark"]],
  ["transmit.paper.groundMean ((d)'s mean absolute 8-bit change; printed, not gated)", "transmitPaper", (m) => [m["transmit.paper.groundMean"]], ["light", "dark"]],
  ["transmit.paper.level (the factor every light was read at; printed, not gated)", "transmitPaper", (m) => [m["transmit.paper.level"]], ["light", "dark"]],
  ["transmit.paper colour (gain a/L, b/L; predicted a/L, b/L; printed, not gated)", "transmitPaper", (m) => [m["transmit.paper.gainA"], m["transmit.paper.gainB"], m["transmit.paper.predictA"], m["transmit.paper.predictB"]], ["light", "dark"]],
  // Phase 4 Task 10, the absorb law (src/checks/laws/absorb.ts): read on its two test pages (test/pages/pool-depth, a
  // sloped floor; test/pages/pool-step, one tone at two depths) and its planted faults only (no kept bar lists absorb),
  // so kept is empty and the page and fault rows carry it.
  ["relight.absorbFit ((a) the worst channel's residual rms of ln(ratio) on depth, a share of its spread; honest must be under)", "absorb", (m) => [m["absorb.fit"]], ["light", "dark"]],
  ["relight.absorbOrder ((a) the steeper of green's and blue's slopes over red's; honest must be under)", "absorb", (m) => [m["absorb.order"]], ["light", "dark"]],
  ["relight.absorbShallow ((b) the lines' colour at no depth, OKLab distance from the floor tone; honest must be under)", "absorb", (m) => [m["absorb.shallow"]], ["light", "dark"]],
  ["absorb fits (red, green, blue; printed, not gated)", "absorb", (m) => [m["absorb.fitR"], m["absorb.fitG"], m["absorb.fitB"]], ["light", "dark"]],
  ["absorb slopes (red, green, blue, ln per short side of depth; printed, not gated)", "absorb", (m) => [m["absorb.slopeR"], m["absorb.slopeG"], m["absorb.slopeB"]], ["light", "dark"]],
  ["absorb.px (grid points read, depth spread; printed, not gated)", "absorb", (m) => [m["absorb.px"], m["absorb.depthSpread"]], ["light", "dark"]],
  // Phase 4 Task 11, the mirror law (src/checks/laws/mirror.ts): read on its test page (test/pages/pool-mirror) and its
  // planted faults only (no kept bar lists mirror), so kept is empty and the page and fault rows carry it.
  ["relight.mirrorFit ((a) the worst |ln(share / Schlick)| of the reflection's share over five tilts; honest must be under)", "mirror", (m) => [m["mirror.fit"]], ["light", "dark"]],
  ["relight.mirrorGone ((b) the frame with the sky's mirror at 0 against the frame with the sky at level 0, per-pixel |dY| over Y, worst tilt; honest must be under)", "mirror", (m) => [m["mirror.gone"]], ["light", "dark"]],
  ["mirror.goneLit ((b) the fewest px the frame with no sky lights, over the tilts; printed, not gated)", "mirror", (m) => [m["mirror.goneLit"]], ["light", "dark"]],
  ["relight.mirrorMove ((c) the share of the expected reflection's change the reflection takes, over (a)'s factor, linear RGB; honest must be over)", "mirror", (m) => [m["mirror.move"]], ["light", "dark"]],
  ["mirror.moveWant / mirror.moveNoise ((c) the expected change's length and the dither noise u, linear RGB; partial under 10 u; printed, not gated)", "mirror", (m) => [m["mirror.moveWant"], m["mirror.moveNoise"]], ["light", "dark"]],
  ["mirror shares (0, 20, 40, 60, 80 deg; printed, not gated)", "mirror", (m) => [m["mirror.share0"], m["mirror.share20"], m["mirror.share40"], m["mirror.share60"], m["mirror.share80"]], ["light", "dark"]],
  ["mirror.px (px read; printed, not gated)", "mirror", (m) => [m["mirror.px"]], ["light", "dark"]],
  // Phase 4 Task 32 part B, the reflect law (src/checks/laws/reflect.ts): read on its test page (test/pages/reflect) and its
  // planted faults only (no kept bar lists reflect yet), so kept is empty and the page and fault rows carry it.
  ["relight.reflectShift ((a) the worst slot's px between the panel image's move and mirrorShift's; honest must be under)", "reflect", (m) => [m["reflect.shift"]], ["light", "dark"]],
  ["reflect.along ((a) the least share of the move along mirrorShift's; printed, not gated)", "reflect", (m) => [m["reflect.along"]], ["light", "dark"]],
  ["relight.reflectGone ((c) the frame with the mirror at 0 against the frame with no surround, per-pixel |dY| over Y, worst tilt; honest must be under)", "reflect", (m) => [m["reflect.gone"]], ["light", "dark"]],
  ["relight.reflectEnergy ((d) the worst |ln(E / E_sharpest)| of the light per column over the strips; honest must be under)", "reflect", (m) => [m["reflect.energy"]], ["light", "dark"]],
  ["reflect widths (slots 0, 1, 2 px at the first tilt; printed, not gated)", "reflect", (m) => [m["reflect.width0"], m["reflect.width1"], m["reflect.width2"]], ["light", "dark"]],
  ["reflect peaks (slots 0, 1, 2, 8-bit codes of A - W; printed, not gated)", "reflect", (m) => [m["reflect.peak0"], m["reflect.peak1"], m["reflect.peak2"]], ["light", "dark"]],
  // Phase 4 Task 5, the ocean law on the analytic sea: one limit per band (relight.oceanDispersionAnalytic0 to 3), (c) with its own.
  ...["oceanAnalytic", "oceanAnalytic0", "oceanAnalytic1"].flatMap((kind) => {
    const at = kind === "oceanAnalytic0" ? "detail 0" : kind === "oceanAnalytic1" ? "detail 1" : "page detail";
    return [
      ...[0, 1, 2, 3].map((i) => [`relight.oceanDispersionAnalytic${i} (${at}; band ${i}'s weighted phase error, rad; honest must be under)`, kind, (m) => [m[`ocean.band${i}.phase`]], ["light"]]),
      [`relight.oceanSpectrumAnalytic (${at}; the worst band's |ln(share / predicted share)|; honest must be under)`, kind, (m) => [m["ocean.spectrum"]], ["light"]],
      [`relight.oceanAgainstShare (${at}; the wind clause: against / (along + against); honest must be under)`, kind, (m) => [m["ocean.against"] / (m["ocean.along"] + m["ocean.against"])], ["light"]],
      [`relight.oceanWaveAgainst (${at}, read alone at detail 1; the worst own share against its heading of the waves of bands 0 to 2; honest must be under)`, kind, (m) => [m["ocean.waveAgainst"]], ["light"]],
    ];
  }),
  ["relight.oceanWaveAgainst (seeds 0 to 200 at detail 1: the honest worst own share, then the nearest frozen and reversed wave with the GPU's fit error; honest under, faults over)", "oceanAnalyticWide", (m) => [m["ocean.waveHonest"], m["ocean.waveFrozenGpu"], m["ocean.waveReversedGpu"]], ["light"]],
  // Phase 4 Task 3, the conserve law (src/checks/laws/conserve.ts): read on its test page (test/pages/conserve) and its
  // planted faults only (no kept bar lists conserve yet), so kept is empty and the page and fault rows carry it.
  ["relight.conserveBound ((a) the furnace's largest sky below over sky above, less 1; honest must be at or under)", "conserve", (m) => [m["conserve.furnaceBound"]], ["light", "dark"]],
  ["relight.conserveBound ((a) the fill's largest value over the even sky's L, less 1; honest must be at or under)", "conserve", (m) => [m["conserve.fill"]], ["light", "dark"]],
  ["relight.conserveBound ((b) the page's sky: the largest below over its mirror, less 1; honest must be at or under)", "conserve", (m) => [m["conserve.dirBound"]], ["light", "dark"]],
  ["relight.conserveFresnel ((a) the furnace's largest |ln(ratio / F)|; honest must be under)", "conserve", (m) => [m["conserve.furnaceFresnel"]], ["light", "dark"]],
  ["relight.conserveFresnel ((b) the page's sky: the largest |ln(ratio / F)|; honest must be under)", "conserve", (m) => [m["conserve.dirFresnel"]], ["light", "dark"]],
  ["relight.conserveSeam ((c) |below - above| / above at 0.05 degrees; honest must be under)", "conserve", (m) => [m["conserve.seam"]], ["light", "dark"]],
  // Phase 4 Task 16, the headroom law (src/checks/laws/headroom.ts): read on its two test pages (test/pages/headroom, a
  // key at level 4; test/pages/headroom-lamp, a lamp at level 3 at its aim) and its planted faults only (no kept bar
  // lists headroom), so kept is empty and the page and fault rows carry it.
  ["relight.headroomRatio ((a) the largest |r - 2| of the light's own linear light at 2L over L, raw (the half-float rounding left in); honest must be under)", "headroom", (m) => [m["headroom.ratio"]], ["light", "dark"]],
  ["relight.headroomAboveWhite ((b) the brightest 8 x 8 px patch's linear luminance at L, judged for a level above 1; honest must be above)", "headroom", (m) => [m["headroom.bright"]], ["light", "dark"]],
  ["relight.headroomFinish ((c) the largest |finish(linear) - display| in 8-bit levels, less the rounding; honest must be at or under)", "headroom", (m) => [m["headroom.finish"]], ["light", "dark"]],
  ["headroom ratios (r's least and largest, the ratio of the sums; printed, not gated)", "headroom", (m) => [m["headroom.ratioLeast"], m["headroom.ratioMost"], m["headroom.ratioSums"]], ["light", "dark"]],
  // Phase 4 Task 24, the sky law (src/checks/laws/sky.ts): read on its test page (test/pages/sky) and its planted fault
  // only (no kept bar lists sky), so kept is empty and the page and fault rows carry it.
  ["relight.skyScale ((a) the worst patch's per-pixel departure from double, sum |X(2L) - 2 X(L)| over sum 2 X(L); honest must be under)", "sky", (m) => [m["sky.scale"]], ["light", "dark"]],
  ["sky patches ((a) the dome, the matte's fill, the pool's reflection; printed, not gated)", "sky", (m) => [m["sky.dome"], m["sky.matte"], m["sky.pool"]], ["light", "dark"]],
  ["relight.skyOthers ((b) the dome's sum |Y' - Y| over sum Y with the other lights doubled or off, the worse; honest must be under)", "sky", (m) => [m["sky.others"]], ["light", "dark"]],
  ["sky px (the dome, the matte, the pool; printed, not gated)", "sky", (m) => [m["sky.domePx"], m["sky.mattePx"], m["sky.poolPx"]], ["light", "dark"]],
  // Task 25, part (c) on test/pages/sun and test/faults/sun-fixed.
  ["relight.sunPlace ((c) the disc's centroid off sunDiscPixel, px, the worse test position; honest must be at or under)", "sky", (m) => [m["sky.sunPlace"]], ["light", "dark"]],
  ["sun (c) (the disc's px, the strip's highlight shift and brightest-1% shift along the glint, px; printed, not gated)", "sky", (m) => [m["sky.sunPx"], m["sky.sunShift"], m["sky.sunBright"]], ["light", "dark"]],
  // Phase 4 Task 26, the haze law (src/checks/laws/haze.ts): read on its test page (test/pages/haze) and its planted
  // faults only (no kept bar lists haze), so kept is empty and the page and fault rows carry it. relight.hazeFit is one
  // limit for every line fit: (a), (b2) and (c)'s distance fit must be under it, (c)'s row fit at or over it.
  ["relight.hazeFit ((a) the worst stripe's misfit sqrt(1 - r^2) of ln keepHat on distance, page camera; honest must be under)", "haze", (m) => [m["haze.fit"]], ["light", "dark"]],
  ["relight.hazeFit ((b2) the worst stripe's misfit of ln keepHat on distance with the sky at level 0; honest must be under)", "haze", (m) => [m["haze.darkFit"]], ["light", "dark"]],
  ["relight.hazeFit ((c) the worst stripe's misfit on distance, camera tipped (up, or down where up has no stripe); honest must be under)", "haze", (m) => [m["haze.pitchFit"]], ["light", "dark"]],
  ["relight.hazeFit ((c) the least stripe's misfit on the screen row, camera tipped up; honest must be at or over)", "haze", (m) => [m["haze.rowFit"]], ["light", "dark"]],
  ["relight.hazeMove ((b1) the farthest tenth's move toward the swapped sky over the haze share the page's air predicts there; honest must be over)", "haze", (m) => [m["haze.move"]], ["light", "dark"]],
  ["haze (b1) parts (the raw share of the sky's change, the air's predicted share 1 - keep; printed, not gated)", "haze", (m) => [m["haze.moveRaw"], m["haze.movePredicted"]], ["light", "dark"]],
  ["haze (detail 0) misfits ((a) worst stripe, (b2) level 0, (c) tipped; printed, not gated)", "haze0", (m) => [m["haze.fit"], m["haze.darkFit"], m["haze.pitchFit"]], ["light", "dark"]],
  ["haze slopes ((a) the largest per-stripe slope, (b2) the largest at level 0; printed, not gated)", "haze", (m) => [m["haze.slope"], m["haze.darkSlope"]], ["light", "dark"]],
  ["haze px ((a) the fewest per stripe, (b1) the far tenth, (c) the fewest per stripe; printed, not gated)", "haze", (m) => [m["haze.px"], m["haze.movePx"], m["haze.pitchPx"]], ["light", "dark"]],
  // Read on test pages only (no kept bar sets window.__tone): kept is empty, the page and fault rows carry it.
  ["tone.minSplit (card-desk OKLab distance; honest must be over)", "tone", (m) => [m.split], ["light", "dark"]],
  // Phase 4 Task 23 fix round 1: the camera checks (camera-laws.test.ts rows (a2), (b2), (b3), (f2)).
  ["relight.cameraFalloffTwin", "camera", (m) => [m["camera.falloffGap"]], ["light", "dark"]],
  ["relight.cameraShadowSide (position 0)", "camera", (m) => [m["camera.shadowSide.0"]], ["light", "dark"]],
  ["relight.cameraShadowSide (position 1, not judged)", "camera", (m) => [m["camera.shadowSide.1"]], ["light", "dark"]],
  ["relight.cameraShadowShare", "camera", (m) => [m["camera.shadowShareGap.0"] === undefined ? undefined : Math.max(m["camera.shadowShareGap.0"], m["camera.shadowShareGap.1"])], ["light", "dark"]],
  // Phase 4 Task 4b, the relief law's sea branch (src/checks/laws/sea-slope.ts): the sea's rms slope at the law's instant
  // (t 2) and at 1, 3.6 and 5 s, on test/pages/ocean, test/pages/ocean-analytic.html and bars/15-golden-sea, and on the sea-flat faults.
  ["relight.minSeaSlope (the sea's rms slope, t 2, then 1, 3.6, 5 s; honest must be over, the fault reads 0)", "seaRelief", (m) => [m["seaRelief.slope"], m["seaRelief.slope1"], m["seaRelief.slope36"], m["seaRelief.slope5"]], ["light"]],
  // Phase 5 Task 6, the export check (src/checks/export.ts): read on swatches/00-plain (the page rows) and the five export-00-plain-* faults;
  // no kept bar is a swatch, so kept is empty. Each cell is the worse of the key's two positions; the seam keys are the largest over the pictures.
  ["export.meanDE (mean OKLab distance x 100, live reduced vs relit pictures; honest must be under)", "export", (m) => [m.meanDE], ["light"]],
  ["export.worstTenthDE (mean of the worst tenth of the pixels' distance x 100; honest must be under)", "export", (m) => [m.worstTenthDE], ["light"]],
  ["export.keyDrift (largest 8-bit difference of the colour picture across the key's two positions; honest must be under)", "export", (m) => [m.keyDrift], ["light"]],
  ["export.seam.color (largest mean |picture drawn shifted by half a tile - picture rolled by half a tile| along one column or row, 8-bit levels summed over R, G, B, the color picture; honest must be under)", "export", (m) => [m["seam.color"]], ["light"]],
  ["export.seam.normal (largest mean |picture drawn shifted by half a tile - picture rolled by half a tile| along one column or row, 8-bit levels summed over R, G, B, the normal picture; honest must be under)", "export", (m) => [m["seam.normal"]], ["light"]],
  ["export.seam.rough (largest mean |picture drawn shifted by half a tile - picture rolled by half a tile| along one column or row, 8-bit levels summed over R, G, B, the rough picture; honest must be under)", "export", (m) => [m["seam.rough"]], ["light"]],
  ["relight.minPictureSlope read on the relit page (the picture's rms slope; printed, not gated here)", "export", (m) => [m["relief.pictureSlope"]], ["light"]],
  ["relight.cameraTintTwin", "camera", (m) => [m["camera.tintGap"]], ["light", "dark"]],
  // Phase 4 Task 27, the halo law (src/checks/laws/halo.ts): read on its test page (test/pages/halo) and its planted
  // faults only (no kept bar lists halo yet), so kept is empty and the page and fault rows carry it.
  ["relight.haloCentre ((a) the half-max core's centroid off the bulb's foot, px, the worse test position; honest must be at or under)", "halo", (m) => [m["halo.centre"]], ["light", "dark"]],
  ["relight.haloFit ((b) the profile's misfit against the closed form along the foot's row; honest must be under)", "halo", (m) => [m["halo.fit"]], ["light", "dark"]],
  ["relight.haloBand ((d) the largest ratio of a run of equal 8-bit values to a perfect ramp's run at its centre, where the closed form moves at least banding.smoothMax per px; honest must be at or under)", "halo", (m) => [m["halo.band"]], ["light", "dark"]],
  ["halo (d) worst run (its px and a perfect ramp's px there; printed, not gated)", "halo", (m) => [m["halo.bandRun"], m["halo.bandIdeal"]], ["light", "dark"]],
  ["halo (c) (the bare ground's least and mean halo alone, the largest |halo alone| at level 0; printed, not gated)", "halo", (m) => [m["halo.bareLeast"], m["halo.bareMean"], m["halo.zero"]], ["light", "dark"]],
  ["halo px (the core at its smaller, (d)'s steep px, the bare px; the peak; printed, not gated)", "halo", (m) => [m["halo.corePx"], m["halo.runPx"], m["halo.barePx"], m["halo.peak"]], ["light", "dark"]],
  // Phase 4 Task 28 part C, the footprint law (src/checks/laws/footprint.ts): read on its two test pages
  // (test/pages/footprint, test/pages/footprint-cloth) and its planted faults only (no kept bar lists footprint yet).
  ["relight.footprintShimmer ((a) the far third's mean |change| in 8-bit levels after a half-pixel turn minus its 4x reference's under the same turn, the larger of sideways and down (driver's ruling 2); honest must be under)", "footprint", (m) => [m["footprint.shimmer"]], ["light", "dark"]],
  ["footprint (a) parts (over the reference sideways, down; printed, not gated)", "footprint", (m) => [m["footprint.shimmerX"], m["footprint.shimmerY"]], ["light", "dark"]],
  ["footprint (a) raw (the page's change sideways, down; the reference's sideways, down; printed, not gated)", "footprint", (m) => [m["footprint.shimmerPageX"], m["footprint.shimmerPageY"], m["footprint.shimmerRefX"], m["footprint.shimmerRefY"]], ["light", "dark"]],
  ["relight.footprintMean ((b) |the far third's mean linear luminance over the 4x reference's - 1|, summed over 16 instants (the owner's item 1); honest must be under)", "footprint", (m) => [m["footprint.mean"]], ["light", "dark"]],
  ["footprint (b) width (|the sun path's width at half height over the 4x reference's - 1|, read only where bar.json declares a sun path (driver's ruling 3); reported, not gated: the owner's decision, it cannot separate footprint-dropped)", "footprint", (m) => [m["footprint.width"]], ["light", "dark"]],
  ["footprint (b) parts (the page's and the reference's mean, width px; printed, not gated)", "footprint", (m) => [m["footprint.meanPage"], m["footprint.meanRef"], m["footprint.widthPage"], m["footprint.widthRef"]], ["light", "dark"]],
  ["footprint px and reference (far third px, the reference's scale and ms; printed, not gated)", "footprint", (m) => [m["footprint.px"], m["footprint.refScale"], m["footprint.refMs"]], ["light", "dark"]],
];

const min2 = (a, b) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));
const fmt = (x) => (x === undefined || x === null || Number.isNaN(x) ? "-" : Math.abs(x) >= 100 ? x.toFixed(1) : Math.abs(x) >= 1 ? x.toFixed(3) : x.toPrecision(4));
/** Percentile by linear interpolation between order statistics (type 7), as a spreadsheet's PERCENTILE. */
const pct = (xs, q) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return NaN;
  const x = q * (s.length - 1);
  const i = Math.floor(x);
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (x - i);
};
const vals = (cs, read) => cs.flatMap((c) => read(c.measured ?? {}).filter((v) => typeof v === "number" && Number.isFinite(v)));

function table(inFile, mdFile) {
  const { "#run": run, ...cellsOf } = JSON.parse(readFileSync(inFile, "utf8"));
  const all = Object.values(cellsOf);
  const th = JSON.parse(readFileSync(path.join(REPO_ROOT, "src/checks/thresholds.json"), "utf8"));
  const lines = ["# Task 20 measurements", "", run ? `Engine ${run.engine} at commit ${run.commit}, browser ${run.browser}.` : "The file does not name its engine.", "", `Cells: ${all.length}. Kept bars at seeds 1 to 3; "gated" is the schemes the gate reads; "other" is the rest (dark for checks the gate reads in light). Percentiles by linear interpolation.`, ""];
  const summary = {};
  for (const [key, kind, read, gated] of ROWS) {
    const base = key.split(" ")[0];
    const value = th[base]?.value;
    const of = (group, schemes) => all.filter((c) => c.group === group && c.kind === kind && (!schemes || schemes.includes(c.scheme)));
    const kept = vals(of("bar", gated), read);
    const other = vals(of("bar").filter((c) => !gated.includes(c.scheme)), read);
    const ctl = vals(of("control"), read);
    lines.push(`## ${key} (value ${value ?? "-"})`, "");
    lines.push(`kept (gated, n ${kept.length}): p5 ${fmt(pct(kept, 0.05))}, p95 ${fmt(pct(kept, 0.95))}, min ${fmt(Math.min(...kept))}, max ${fmt(Math.max(...kept))}`);
    if (other.length) lines.push(`kept (other scheme, n ${other.length}): p5 ${fmt(pct(other, 0.05))}, p95 ${fmt(pct(other, 0.95))}, min ${fmt(Math.min(...other))}, max ${fmt(Math.max(...other))}`);
    if (ctl.length) lines.push(`control (n ${ctl.length}): ${ctl.map(fmt).join(", ")}`);
    lines.push("", "| target | scheme | seed 1 | seed 2 | seed 3 |", "|---|---|---|---|---|");
    const rows = new Map();
    for (const c of all.filter((x) => x.kind === kind)) {
      const v = read(c.measured ?? {});
      if (!v.some((x) => typeof x === "number" && Number.isFinite(x))) continue;
      const k = `${c.group === "bar" ? "" : `${c.group}: `}${at(c.rel, c.view ?? "default")} | ${c.scheme}`;
      if (!rows.has(k)) rows.set(k, {});
      rows.get(k)[c.seed] = v.filter((x) => typeof x === "number").map(fmt).join(" / ") + (c.status === "fail" || c.status === "partial" || c.status === "error" ? ` (${c.status})` : "");
    }
    for (const [k, r] of rows) lines.push(`| ${k.replace(" | ", " | ")} | ${r[1] ?? "-"} | ${r[2] ?? "-"} | ${r[3] ?? "-"} |`);
    lines.push("");
    summary[key] = { value, kept: { n: kept.length, p5: pct(kept, 0.05), p95: pct(kept, 0.95), min: Math.min(...kept), max: Math.max(...kept) }, other: other.length ? { p5: pct(other, 0.05), p95: pct(other, 0.95), min: Math.min(...other), max: Math.max(...other) } : null, control: ctl };
  }
  const md = lines.join("\n");
  if (mdFile) writeFileSync(mdFile, md);
  console.log(JSON.stringify(summary, null, 1));
  printDisagreements(Object.fromEntries(Object.entries(th).map(([name, l]) => [name, nearest(name, l, all)])));
  printQuietFaults(th, all);
}

/** The rows of the table that a limit judges. */
const gatedRows = (name) => ROWS.filter(([key]) => key.split(" ")[0] === name && !/not gated|detail 0|printed/.test(key));

/** A limit with the nearest readings in the cells (`withReadings`). A kind read on pages alone (`pagesOnly`) has its honest side there, bars included. */
function nearest(name, l, all) {
  const of = (groups) => gatedRows(name).flatMap(([, kind, read, gated]) => vals(all.filter((c) => groups(kind).includes(c.group) && c.kind === kind && gated.includes(c.scheme)), read));
  return withReadings(l, of((kind) => (KINDS[kind]?.pagesOnly ? ["bar", "page"] : ["bar"])), of(() => ["fault"]));
}

/** Prints the planted faults whose readings pass every limit of their kind. The gate may still fail one on a part that has no limit. */
function printQuietFaults(th, all) {
  const reads = Object.entries(th).flatMap(([name, limit]) =>
    gatedRows(name).flatMap(([, kind, read, gated]) => all.filter((c) => c.group === "fault" && c.kind === kind && gated.includes(c.scheme)).map((c) => ({ fault: `${at(c.rel, c.view ?? "default")} (${kind}, seed ${c.seed}, ${c.scheme})`, limit, values: vals([c], read) }))),
  );
  const quiet = quietFaults(reads);
  if (quiet.length) console.log(`\nPlanted faults that read honest on every limit of their kind (check that the gate still fails each):\n  ${quiet.join("\n  ")}`);
}

/** Prints, for each limit, where its readings and its rule disagree with its value. Never writes one. */
function printDisagreements(limits) {
  const bad = Object.entries(limits).map(([name, l]) => [name, l, disagreements(l)]).filter(([, , d]) => d.length);
  console.log(bad.length ? "\nLimits their readings do not give (nothing is written; change one by hand, with its reason):" : "\nEvery limit agrees with its readings.");
  for (const [name, l, d] of bad) console.log(`  ${name} = ${l.value} (${l.kind}): ${d.join("; ")}`);
}

// ---------------------------------------------------------------------------------------------------------------

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
if (arg("--table")) table(arg("--table"), arg("--md"));
else if (args.includes("--limits")) printDisagreements(JSON.parse(readFileSync(path.join(REPO_ROOT, "src/checks/thresholds.json"), "utf8")));
else if (arg("--out")) await measure(arg("--out"), Number(arg("--budget") ?? Infinity), arg("--only"), arg("--bars"), args.includes("--dry"));
else {
  console.error("usage: node scripts/measure.mjs --out <cells.json> [--budget <s>] [--only <id part>] [--bars <list>] [--dry] | --table <cells.json> [--md <md>] | --limits");
  process.exit(2);
}
