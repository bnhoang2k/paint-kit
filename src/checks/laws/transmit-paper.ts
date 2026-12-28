// The transmit law's paper branch (Phase 4 Task 9; spec, "Laws, checks and faults", `transmit`, paper branch, and
// Behavior 17, "paper passes light from behind in its own tone, and printed ink blocks it"). A light with
// `behind: true` declares transmit; the law's `transmit` (transmit.ts) runs this branch on the paper slots
// that pass light (`__paint.materials()` reports `transmit: true`) and do not declare the law themselves (glass does,
// and keeps the glass branch).
//
// Reading (`readTransmitPaper`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is
// added to lightness, so it would bend each pixel's difference):
// - the paper is the frame's pixels on fully covered texels (coverage at least `relight.fullCoverage`) of a paper slot;
//   bare paper has no ink there, printed paper has ink at least PAPER_INK; the ground is the pixels on texels with
//   coverage 0 (no surface);
// - the lights behind are every light whose props say `behind: true`; the front light is the first key or lamp that
//   is on and not behind (its test positions are what (c) moves). Every light is read at its declared level times one
//   factor k, halved from 1 (at most PAPER_DIMS times) until no paper pixel reaches the finish's knee in the frames
//   with the light behind on, so the frames are linear light;
// - Y is linear luminance (Rec. 709 weights on the decoded 8-bit channels). The frames, the front light at test
//   position p: F1p (as declared, times k), F0p (every light behind at level 0), Q0p and Q1p (the same with every paper
//   slot made opaque, `setMaterial(slot, { transmit: 0 })`);
// - (a) the gain: over bare paper, sum(Y(F10) - Y(F00)) / sum(Y(F10)), the share of the paper's light the light behind
//   gives; and its tone (fix round 1): the OKLab chromaticity (a / L, b / L) of the summed linear gain against the
//   predicted one, the paper's albedo times the colour of the lights behind. The albedo is read, not assumed: the
//   opaque paper under one reference light alone (the first ambient, key or lamp in front that is on; specular 0),
//   summed over bare paper per channel and divided by that light's colour. A light's colour is the engine's
//   `paletteLight(kelvin, tint, ramp)` on the ramp built from the page's tokens (the ambient's D65 at tint 0.3), each
//   light behind weighted by its level. The distance between the two chromaticities is the tone reading. No reference
//   light, or tokens unset: the tone is not read, and (a) is partial;
// - (b) ink blocks it, on the same pixels (fix round 1): over the printed pixels, the gain with the ink as declared over
//   the gain on those same pixels with `__paint.setInk(false)` (bare paper there), so where the ink sits in a pool
//   does not decide it. The ink is put back after;
// - (c) the gain follows the light behind: (c1) with every light behind at level 0, the paper reads as opaque paper:
//   sum over the paper of |Y(F00) - Y(Q00)| over sum(Y(F10)); (c2) it does not move when the front light moves: the
//   gain over opaque paper, g_p = Y(F1p) - Y(Q1p) per bare pixel, sum |g_0 - g_1| over sum (g_0 + g_1) / 2. No front
//   light on: (c2) is not read, and the line says so (a page lit from behind alone has no front light to move). (c2)
//   is printed, not judged: the honest pages read 0.011 to 0.027 (8-bit rounding of four frames, per pixel) and
//   backlight-painted 0.033 to 0.049, a margin under 1.5 (Task 9 part B report), so no limit was set; (c1) is the part
//   of (c) that fails backlight-painted;
// - (d) the bare ground gains nothing: at the declared levels (no dimming), between the frame as declared and the frame
//   with every light behind at level 0, each ground pixel's largest channel change (8-bit, 0..1); the reading is their
//   GROUND_SHARE quantile (fix round 1; the mean is printed beside it). A mean over the whole ground hides a spill
//   along the sheet's edge, which covers a small part of it.
//
// Verdict (`transmitPaperVerdict`): (a) the gain share is over `relight.paperTransmitGain` and the tone distance under
// `relight.paperTransmitTone`; (b) the ink's share of the same pixels' bare gain is under `relight.paperInkBlock`
// (partial with under MIN_SET_PX printed pixels, or when they gain nothing with the ink off); (c1) is under
// `relight.paperTransmitResidual`; (d) is at or under `relight.paperGroundBand`. Partial, not a pass, when the paper
// reaches the knee even at the last dimming. Faults: test/faults/backlight-through-ink (no 1 - ink: fails (b)),
// test/faults/backlight-painted (the gain added to the paper's colour: fails (a) and (c)), test/faults/backlight-untoned
// (the pass without the paper's colour: fails (a)'s tone), each again on test/pages/paper-back-lamp, and
// test/faults/backlight-ground-spill (the light behind on the bare ground: fails (d); paper-back only, as the lamp's
// cone does not reach paper-back-lamp's ground).
import { atKnee, yOf } from "./pixels.ts";
import { readSheet, texelOf } from "./surface.ts";
import { paletteLight } from "../../engine/lights/basic.ts";
import { buildRamp, linearToOklab, type Ramp, type Vec3 } from "../../engine/palette.ts";
import { lightOn } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, json, LIN8, lightBack, litBehind, MIN_SET_PX, restore, setMaterial, tokenColours, type Ctx, type LawMaterial, type LawResult, type LightInfo, lawSchemeReading, type LawPart } from "./ctx.ts";
import type { ThresholdName } from "../threshold.ts";

/**
 * A pixel is printed when its sheet ink is at least this. Builder (Task 9 part B, chosen before any reading): a pixel
 * more ink than paper. Under it, the paper's own share (1 - ink) is the larger part of what passes.
 */
export const PAPER_INK = 0.5;
/**
 * (d) reads this quantile of the ground pixels' changes. Builder (fix round 1, chosen before any reading): a spill along
 * the sheet's edge one pixel wide covers about 1% of test/pages/paper-back's ground (its card's perimeter is about 2450
 * px, its ground about 216000 px), so the 99th percentile still sees it, and up to 1% of stray pixels cannot decide it.
 */
export const GROUND_SHARE = 0.99;
/** The most times every light is halved to bring the paper under the knee (to 1/256 of its level). */
export const PAPER_DIMS = 8;

/** The paper slots the branch reads: materials that pass light from behind and do not declare transmit (glass does). */
export const paperSlots = (mats: LawMaterial[]): number[] => mats.flatMap((m, k) => (m.transmit === true && !m.laws.includes("transmit") ? [k] : []));

/** The paper branch's reading; `notRead` when it cannot read (no light behind, too little bare paper). */
export type PaperTransmitReading =
  | { notRead: string; fail?: true }
  | {
      /** The factor every light was read at, and whether the paper was then under the knee. */
      level: number;
      clear: boolean;
      barePx: number;
      inkPx: number;
      groundPx: number;
      /** (a): the light behind's share of bare paper's light. */
      gain: number;
      /** (a)'s tone: the gain's chromaticity and the predicted one (OKLab a / L, b / L); `tone` the distance, or why it is not read. */
      gainAb: [number, number] | null;
      predictAb: [number, number] | null;
      tone: number | { notRead: string };
      /** (b): the mean gain on the printed pixels with the ink as declared, and on the same pixels with the ink off. */
      inkGain: number;
      inkOffGain: number;
      /** (c1): the paper with every light behind at 0, against opaque paper, a share of the paper's light. */
      residual: number;
      /** (c2): the gain over opaque paper's change between the front light's test positions; null with no front light or no gain. */
      move: number | null;
      /** The front light moved, or -1. */
      front: number;
      /** (d): the GROUND_SHARE quantile of the ground pixels' largest channel change (8-bit, 0..1), and the mean change. */
      ground: number;
      groundMean: number;
    };

export type PaperTransmitLimits = { gain: number; tone: number; ink: number; residual: number; ground: number };

/** The measured keys of a reading (none when it was not read). */
export function transmitPaperMeasured(r: PaperTransmitReading): Record<string, number> {
  if ("notRead" in r) return {};
  return {
    "transmit.paper.gain": r.gain,
    ...(typeof r.tone === "number" ? { "transmit.paper.tone": r.tone } : {}),
    ...(r.inkPx >= MIN_SET_PX && r.inkOffGain > 0 ? { "transmit.paper.ink": r.inkGain / r.inkOffGain } : {}),
    "transmit.paper.residual": r.residual,
    ...(r.move === null ? {} : { "transmit.paper.move": r.move }),
    "transmit.paper.ground": r.ground,
    "transmit.paper.groundMean": r.groundMean,
    "transmit.paper.level": r.level,
    "transmit.paper.barePx": r.barePx,
    "transmit.paper.inkPx": r.inkPx,
    "transmit.paper.groundPx": r.groundPx,
    ...(r.gainAb ? { "transmit.paper.gainA": r.gainAb[0], "transmit.paper.gainB": r.gainAb[1] } : {}),
    ...(r.predictAb ? { "transmit.paper.predictA": r.predictAb[0], "transmit.paper.predictB": r.predictAb[1] } : {}),
  };
}

/** The paper branch's verdict: (a) to (d), each named in the line; a fail outranks a partial. */
export function transmitPaperVerdict(r: PaperTransmitReading, lim: PaperTransmitLimits): LawResult {
  if ("notRead" in r) return { status: r.fail ? "fail" : "partial", line: `transmit ${r.fail ? "FAIL" : "PARTIAL"} (paper: ${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const ab = (v: [number, number] | null) => (v ? `(${round(v[0], 3)}, ${round(v[1], 3)})` : "?");
  const share = `the light behind gives ${round(r.gain, 4)} of the ${r.barePx} bare paper px's light`;
  const bright = r.gain > lim.gain;
  const tone =
    typeof r.tone === "number"
      ? `its colour (OKLab a / L, b / L) ${ab(r.gainAb)} is ${round(r.tone, 4)} from the paper's albedo times the light's ${ab(r.predictAb)}`
      : `its tone is not read: ${r.tone.notRead}`;
  const toned = typeof r.tone === "number" ? r.tone < lim.tone : null;
  if (!bright) parts.push({ tag: "a", status: "fail", text: `the paper does not brighten with the light behind: ${share}, not over ${lim.gain}; ${tone}` });
  else if (toned === false) parts.push({ tag: "a", status: "fail", text: `the light behind does not come through in the paper's tone: ${share}, over ${lim.gain}; ${tone}, not under ${lim.tone}` });
  else if (toned === null) parts.push({ tag: "a", status: "partial", text: `${share}, over ${lim.gain}; ${tone}` });
  else parts.push({ tag: "a", status: "pass", text: `${share}, over ${lim.gain}; ${tone}, under ${lim.tone}` });
  if (r.inkPx < MIN_SET_PX) parts.push({ tag: "b", status: "partial", text: `${r.inkPx} printed px (ink at least ${PAPER_INK}), under ${MIN_SET_PX}` });
  else if (!(r.inkOffGain > 0)) parts.push({ tag: "b", status: "partial", text: "the printed px gain nothing with the ink off, so the ink's share cannot be read" });
  else {
    const b = r.inkGain / r.inkOffGain;
    const t = `the ${r.inkPx} printed px gain ${round(b, 4)} of what the same px gain with the ink off`;
    parts.push(b < lim.ink ? { tag: "b", status: "pass", text: `${t}, under ${lim.ink}` } : { tag: "b", status: "fail", text: `printed ink passes the light as bare paper does: ${t}, not under ${lim.ink}` });
  }
  const c1 = `with the light behind at level 0 the paper differs from opaque paper by ${round(r.residual, 5)} of its light`;
  const c1bad = r.residual >= lim.residual;
  // (c2) is printed, not judged (header).
  const c2 =
    r.front < 0
      ? "no front light is on, so none moves"
      : r.move === null
        ? "nothing is gained over opaque paper, so its move with the front light is not read"
        : `the gain over opaque paper changes by ${round(r.move, 5)} of itself when front light ${r.front} moves (printed, not judged)`;
  parts.push(
    c1bad
      ? { tag: "c", status: "fail", text: `the gain does not follow the light behind's level: ${c1}, not under ${lim.residual}; ${c2}` }
      : { tag: "c", status: "pass", text: `${c1}, under ${lim.residual}; ${c2}` },
  );
  const g = `the ${r.groundPx} ground px change by ${round(r.ground, 5)} at their ${GROUND_SHARE} quantile (mean ${round(r.groundMean, 5)})`;
  // A page that is paper to its edges has no ground to light; a few ground pixels cannot say.
  if (r.groundPx === 0) parts.push({ tag: "d", status: "skip", text: "not judged: no bare ground shows on this page" });
  else if (!(r.groundPx >= MIN_SET_PX)) parts.push({ tag: "d", status: "partial", text: `${r.groundPx} ground px, under ${MIN_SET_PX}` });
  else parts.push(r.ground <= lim.ground ? { tag: "d", status: "pass", text: `${g}, at or under ${lim.ground}` } : { tag: "d", status: "fail", text: `the light behind lights the bare ground: ${g}, over ${lim.ground}` });
  const knee = r.clear ? `read at ${round(r.level, 4)} x every light's level` : `the paper reaches the finish's knee even at ${round(r.level, 4)} x every light's level, so its light is not linear`;
  return lawVerdict("transmit", parts, transmitPaperMeasured(r), { a: ["paperTransmitGain", "paperTransmitTone"], b: ["paperInkBlock"], c: ["paperTransmitResidual"], d: ["paperGroundBand"] }, r, { note: `paper, ${knee}: `, atBest: r.clear ? undefined : "partial", answers: /^groundPx$/ });
}

/** OKLab chromaticity (a / L, b / L) of a linear colour, or null when it is black or not brighter than black. */
const chroma = (c: Vec3): [number, number] | null => {
  if (!(c[0] > 0 || c[1] > 0 || c[2] > 0) || c.some((x) => x < 0)) return null;
  const [L, a, b] = linearToOklab(c);
  return L > 0 ? [a / L, b / L] : null;
};

/** A front or back light's colour as the engine resolves it (`paletteLight`), before its level. */
function lightColour(l: LightInfo, ramp: Ramp): Vec3 {
  if (l.id === "ambient") return paletteLight(6504, 0.3, ramp);
  return paletteLight((l.props.kelvin as number | undefined) ?? 6504, (l.props.tint as number | undefined) ?? 0.15, ramp);
}

/** The paper branch's reading on an open page (header). Puts every light, material and the grain back. */
export async function readTransmitPaper(c: Ctx, slots: number[]): Promise<PaperTransmitReading> {
  const behind = litBehind(c);
  if (!behind.length) return { notRead: "no light sits behind the sheet: the paper that passes light is lit from the front only", fail: true };
  const front = c.lights.findIndex((l, i) => !behind.includes(i) && (l.id === "key" || l.id === "lamp") && lightOn(l));
  const grain = await c.h.hook<number>("__paint.grain()");
  try {
    await c.h.hook("__paint.setGrain(0)");
    const grid = await readSheet(c.h);
    const declared = (i: number) => (c.lights[i]!.props.level as number | undefined) ?? 1;
    const levelled = c.lights.flatMap((l, i) => (typeof l.props.level === "number" ? [i] : []));
    /** A frame: every light declared, the front light at `step` (none: declared place), each level times k, those behind times `back`. */
    const frame = async (k: number, back: 0 | 1, step: 0 | 1 | null) => {
      for (const i of c.lights.keys()) await lightBack(c, i);
      if (step !== null && front >= 0) await c.h.hook(`__paint.moveLight(${front}, ${step})`);
      for (const i of levelled) {
        const lv = declared(i) * k * (behind.includes(i) ? back : 1);
        if (lv !== declared(i)) await c.h.hook(`__paint.setLight(${i}, { level: ${json(lv)} })`);
      }
      return c.h.shot();
    };
    const first = await c.h.shot();
    const W = first.w;
    const H = first.h;
    const full = c.th("relight.fullCoverage");
    const texel = (p: number) => texelOf(grid, p, W, H);
    const paper: number[] = [];
    const bare: number[] = [];
    const ink: number[] = [];
    const ground: number[] = [];
    const inSlot = new Set(slots);
    for (let p = 0; p < W * H; p++) {
      const t = texel(p);
      const cov = grid.coverage[t]!;
      if (cov === 0) ground.push(p);
      if (!(cov >= full) || !inSlot.has(Math.round(grid.slot[t]!))) continue;
      paper.push(p);
      if (grid.ink[t]! === 0) bare.push(p);
      else if (grid.ink[t]! >= PAPER_INK) ink.push(p);
    }
    if (bare.length < MIN_SET_PX) return { notRead: `${bare.length} bare paper px (fully covered, no ink) on the frame, under ${MIN_SET_PX}` };
    const knee = (f: Rgba) => paper.some((p) => atKnee(f, p));
    // The dimming: every light by one factor, until the frames with the light behind on are under the knee.
    let k = 1;
    let clear = false;
    let F10 = first;
    let F11 = first;
    for (let d = 0; d <= PAPER_DIMS; d++) {
      F10 = await frame(k, 1, 0);
      F11 = front >= 0 ? await frame(k, 1, 1) : F10;
      if (!knee(F10) && !knee(F11)) {
        clear = true;
        break;
      }
      if (d < PAPER_DIMS) k /= 2;
    }
    const F00 = await frame(k, 0, 0);
    const D1 = await frame(1, 1, null);
    const D0 = await frame(1, 0, null);
    // (b) on the same pixels: the printed pixels with the ink off.
    let N10 = F10;
    let N00 = F00;
    if (ink.length >= MIN_SET_PX) {
      try {
        await c.h.hook("__paint.setInk(false)");
        N10 = await frame(k, 1, 0);
        N00 = await frame(k, 0, 0);
      } finally {
        await c.h.hook("__paint.setInk(true)");
      }
    }
    for (const s of slots) await setMaterial(c, s, { transmit: 0 });
    const Q00 = await frame(k, 0, 0);
    const Q10 = await frame(k, 1, 0);
    const Q11 = front >= 0 ? await frame(k, 1, 1) : Q10;
    // (a)'s tone: the opaque paper under the reference light alone (specular 0), and the colours it needs.
    const ref = c.lights.findIndex((l, i) => !behind.includes(i) && ["ambient", "key", "lamp"].includes(l.id) && lightOn(l));
    let refFrame: Rgba | null = null;
    if (ref >= 0) {
      for (const i of c.lights.keys()) await lightBack(c, i);
      for (const i of levelled) await c.h.hook(`__paint.setLight(${i}, { level: ${json(i === ref ? declared(i) * k : 0)} })`);
      if (c.lights[ref]!.id !== "ambient") await c.h.hook(`__paint.setLight(${ref}, { specular: 0 })`);
      refFrame = await c.h.shot();
    }
    const tok = await tokenColours(c);

    let on = 0;
    let gainSum = 0;
    const lin = (f: Rgba, p: number, ch: number) => LIN8[f.data[p * 4 + ch]!]!;
    const gainRgb: Vec3 = [0, 0, 0];
    const refRgb: Vec3 = [0, 0, 0];
    for (const p of bare) {
      on += yOf(F10, p);
      gainSum += yOf(F10, p) - yOf(F00, p);
      for (let ch = 0; ch < 3; ch++) {
        gainRgb[ch]! += lin(F10, p, ch) - lin(F00, p, ch);
        if (refFrame) refRgb[ch]! += lin(refFrame, p, ch);
      }
    }
    let predict: Vec3 | null = null;
    let toneWhy = "";
    if (!refFrame) toneWhy = "no ambient, key or lamp in front is on to read the paper's albedo under";
    else if ("unset" in tok) toneWhy = `the palette tokens ${tok.unset.join(", ")} are unset`;
    else {
      const [g, i, ...acc] = tok.colours;
      const ramp = buildRamp(g!, i!, acc.slice(0, 3));
      const refC = lightColour(c.lights[ref]!, ramp);
      const backC: Vec3 = [0, 0, 0];
      for (const b of behind) {
        const lc = lightColour(c.lights[b]!, ramp);
        for (let ch = 0; ch < 3; ch++) backC[ch]! += lc[ch]! * declared(b);
      }
      predict = [0, 1, 2].map((ch) => (refC[ch]! > 0 ? (refRgb[ch]! / refC[ch]!) * backC[ch]! : 0)) as Vec3;
    }
    const gainAb = chroma(gainRgb);
    const predictAb = predict ? chroma(predict) : null;
    const tone: number | { notRead: string } =
      gainAb && predictAb ? Math.hypot(gainAb[0] - predictAb[0], gainAb[1] - predictAb[1]) : { notRead: toneWhy || (gainAb ? "the predicted colour is black" : "the paper gains no light from behind") };
    let inkSum = 0;
    let inkOff = 0;
    for (const p of ink) {
      inkSum += yOf(F10, p) - yOf(F00, p);
      inkOff += yOf(N10, p) - yOf(N00, p);
    }
    let resid = 0;
    let paperOn = 0;
    for (const p of paper) {
      resid += Math.abs(yOf(F00, p) - yOf(Q00, p));
      paperOn += yOf(F10, p);
    }
    let moved: number | null = null;
    if (front >= 0) {
      let diff = 0;
      let mean = 0;
      for (const p of bare) {
        const g0 = yOf(F10, p) - yOf(Q10, p);
        const g1 = yOf(F11, p) - yOf(Q11, p);
        diff += Math.abs(g0 - g1);
        mean += (g0 + g1) / 2;
      }
      moved = mean > 0 ? diff / mean : null;
    }
    let gd = 0;
    const gpx = new Float32Array(ground.length);
    ground.forEach((p, n) => {
      let most = 0;
      for (let ch = 0; ch < 3; ch++) {
        const d = Math.abs(D1.data[p * 4 + ch]! - D0.data[p * 4 + ch]!);
        gd += d;
        most = Math.max(most, d);
      }
      gpx[n] = most / 255;
    });
    gpx.sort();
    return {
      level: k,
      clear,
      barePx: bare.length,
      inkPx: ink.length,
      groundPx: ground.length,
      gain: on > 0 ? gainSum / on : 0,
      gainAb,
      predictAb,
      tone,
      inkGain: ink.length ? inkSum / ink.length : 0,
      inkOffGain: ink.length ? inkOff / ink.length : 0,
      residual: paperOn > 0 ? resid / paperOn : resid > 0 ? 1 : 0,
      move: moved,
      front,
      ground: gpx.length ? gpx[Math.floor(GROUND_SHARE * (gpx.length - 1))]! : 0,
      groundMean: ground.length ? gd / (ground.length * 3 * 255) : 0,
    };
  } finally {
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The limits the verdict reads, from thresholds.json (or the bar's own). */
export const paperLimits = (th: (n: ThresholdName) => number): PaperTransmitLimits => ({
  gain: th("relight.paperTransmitGain"),
  tone: th("relight.paperTransmitTone"),
  ink: th("relight.paperInkBlock"),
  residual: th("relight.paperTransmitResidual"),
  ground: th("relight.paperGroundBand"),
});

/** The paper branch relight's `transmit` runs on `slots` (`paperSlots`). */
export async function transmitPaper(c: Ctx, slots: number[]): Promise<LawResult> {
  return transmitPaperVerdict(await readTransmitPaper(c, slots), paperLimits(c.th));
}

/** The paper branch's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function transmitPaperSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<PaperTransmitReading> {
  return lawSchemeReading("transmit", target, opts, scheme, async (c) => {
    const slots = paperSlots(await c.h.hook<LawMaterial[]>("__paint.materials()"));
    if (!slots.length) return { notRead: "no paper slot passes light from behind (materials.paper with transmit)" };
    return readTransmitPaper(c, slots);
  });
}
