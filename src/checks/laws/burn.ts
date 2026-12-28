// The burn law: the front moves on, scorches the paper, and its ember lights what is near.
//
// - burn (Phase 2 Task 21): a burning sheet (`fields.burn`, paper scorch, `lights.ember`). The page is frozen at five
//   times across the bar's `alive` window (t0 + k (t1 - t0) / 4), else t 1 to 5 (`burnTimes`). Three parts:
//   (a) the front only advances: the burned share (`__paint.sheet()` grid cells with coverage under 0.5) never drops
//   between neighbouring times by more than `relight.burnJitter` (`shareDrop`; `burn.jitter`). A share that holds at
//   every time is partial: the front did not move, so there is nothing to judge.
//   (b) paper the front passes darkens: the same pixels at a time their sheet texel has param 0 at full coverage
//   (`relight.fullCoverage`) and at the next time, when it has param in (0, 0.5) at full coverage, with the ember at
//   level 0 in both frames. The mean per-pixel drop of relative luminance (linear Y, 0..1) must be over
//   `relight.scorchDrop` (`scorchReading`; `burn.scorchDrop`, `burn.scorchPx`). Same pixels, so neither place nor the
//   ember's light stands in for scorch. Under BURN_MIN_PX such pixels is partial.
//   (c) the ember tints by distance from the front: per pixel, ember on against off, on paper ahead of the front only
//   (param 0, full coverage). Distance is Euclidean on the sheet, in short-side units, to the nearest texel the burn
//   has reached: param above 0 (`frontDistance`). Ground and holes are not the front, so a card's edges on the page's
//   ground are not read as one. Within 0.6 x the ember's `reach` the mean warmth gain (the OKLab (a, b) change
//   projected on the ember's own hue, `lightAb`) must be above 0; beyond 1.2 x reach the frames must match within
//   `relight.ambientBand` (mean absolute 8-bit RGB difference / 255), the tint law's own limits read by distance from
//   a line source instead of a circle. And the light fades out to reach: the mean added relative luminance (on minus
//   off) in the outer quarter of reach [0.75, 1) over that in the inner quarter [0, 0.25) must be under
//   `relight.emberFade` (`emberReading`; `burn.ember.fade`), and the inner quarter must gain light. The fade is read on
//   light, not warmth: warmth rises away from the front, as paper reaches the finish's knee (burn.html light: 94-97% of
//   paper at 8-bit 231 with the ember off) and as the ember's colour cools from core to the more saturated edge.
//   Fewer than BURN_MIN_PX pixels near, beyond or in either quarter is partial, never a pass; a page with no ember
//   light reads (c) partial. Pixels of all five times are pooled.
//   Known gaps: (a) passes a retreat under relight.burnJitter (0.073 of the grid, F / 2 of the retreat fault, as the
//   gap rule gives when honest pages read 0); (b) is an absolute drop set by the dark scheme, so a light-scheme scorch
//   at a few percent of its strength passes; no light or material declares burn, so a page lists it in bar.json.
//   Planted faults: test/faults/burn-retreat (a), burn-clean-wipe (b), burn-glow-dark, burn-glow-flat and
//   burn-glow-step (c). Honest pages: test/pages/burn.html, its ?from=point and its ?card=1 (a card on the ground).
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import { srgbToOklab } from "../image.ts";
import { type Ctx, emberLight, type LawPart, type LawResult, lawVerdict, MIN_SET_PX, RELIGHT_T, restore, shot, unsetLine } from "./ctx.ts";
import { linLum } from "./pixels.ts";
import { SHEET_READ, texelOf } from "./surface.ts";
import { lightAb } from "./tint.ts";

/** Pixels each burn reading needs (scorch pixels, near and beyond the front): MIN_SET_PX, about a 20 x 20 px patch. */
export const BURN_MIN_PX = MIN_SET_PX;

/** The tint law's inner and outer fractions of a light's reach: near is within 0.6 x, beyond is past 1.2 x. */
export const EMBER_NEAR = 0.6;

export const EMBER_BEYOND = 1.2;

/**
 * The fade's two bands, as fractions of reach: the inner quarter [0, 0.25) and the outer quarter [0.75, 1). A light that
 * falls to 0 at reach differs most there (the ember's (1 - k^2)^2 is 0.97 at k 0.125 and 0.055 at k 0.875); a glow
 * flat to reach reads about 1 whatever the knee does. Chosen before any reading (Task 21 fix round 1, I2).
 */
export const EMBER_FADE_INNER = 0.25;

export const EMBER_FADE_OUTER = 0.75;

/** The burn law's five frozen times: across the bar's `alive` window, else t 1 to 5. */
export function burnTimes(alive?: { t0: number; t1: number } | { rests: string }): number[] {
  if (alive && "t0" in alive) return [0, 1, 2, 3, 4].map((k) => alive.t0 + (k * (alive.t1 - alive.t0)) / 4);
  return [1, 2, 3, 4, 5];
}

/** Share of the sheet grid where the paper is gone: coverage under a half, the blend's own cut. */
export const burnedShare = (coverage: ArrayLike<number>) => {
  let n = 0;
  for (let k = 0; k < coverage.length; k++) if (coverage[k]! < 0.5) n++;
  return coverage.length ? n / coverage.length : 0;
};

/** The sheet at full resolution as one code per texel: -1 where coverage is under `full`, else the param (to 1e-4). */
export type BurnTexels = { w: number; h: number; code: number[] };

/** Runs in the page (stringified): the sheet region's codes. Self-contained. */
export function burnTexels(g: { w: number; h: number; coverage: ArrayLike<number>; param: ArrayLike<number> }, full: number): BurnTexels {
  const code: number[] = new Array(g.w * g.h);
  for (let k = 0; k < g.w * g.h; k++) code[k] = g.coverage[k]! < full ? -1 : Math.round(g.param[k]! * 1e4) / 1e4;
  return { w: g.w, h: g.h, code };
}

/** One frozen time: the sheet's codes and the frame with the ember as declared (`on`, null with no ember) and at level 0. */
export type BurnFrame = { t: number; tex: BurnTexels; on: Rgba | null; off: Rgba };

export type ScorchReading = { drop: number; n: number };

/**
 * (c)'s reading: mean warmth within EMBER_NEAR x reach (`near` px); mean change beyond EMBER_BEYOND x reach (`beyond`
 * px); the mean added relative luminance in the inner and outer quarters of reach, and `fade`, outer over inner (null
 * when either quarter is empty or the inner one gains no light).
 */
export type EmberReading = { warmth: number; near: number; diff: number; beyond: number; inner: number; innerN: number; outer: number; outerN: number; fade: number | null };

export type BurnReading = { times: number[]; shares: number[]; scorch: ScorchReading; ember: EmberReading | { why: string } };

export type BurnLimits = { jitter: number; scorch: number; band: number; fade: number };

/** The largest drop of the burned share between neighbouring times (0 when it never drops). */
export function shareDrop(shares: readonly number[]): number {
  let d = 0;
  for (let k = 1; k < shares.length; k++) d = Math.max(d, shares[k - 1]! - shares[k]!);
  return d;
}

/**
 * Per texel, the Euclidean distance in short-side units to the nearest texel the burn has reached (code above 0: param
 * above 0 at full coverage); 0 on those texels, Infinity everywhere when the burn has reached none. The exact
 * squared distance transform of Felzenszwalb and Huttenlocher (2012), by columns then rows.
 */
export function frontDistance(code: ArrayLike<number>, w: number, h: number): Float64Array {
  const BIG = 1e20;
  const g = new Float64Array(w * h);
  // Reached means param above 0. Ground and holes (coverage under full, code -1) are not the front: a card's edges
  // on the page's ground are paper the burn has not reached, and behind a front the scorch band (param 0 to 1) always
  // lies between the paper and the hole (Task 21 fix round 1, I1).
  for (let k = 0; k < w * h; k++) g[k] = code[k]! > 0 ? 0 : BIG;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (len: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    const cut = (q: number) => (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    for (let q = 1; q < len; q++) {
      let s = cut(q);
      while (s <= z[k]!) {
        k--;
        s = cut(q);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1]! < q) k++;
      d[q] = (q - v[k]!) ** 2 + f[v[k]!]!;
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x]!;
    pass(h);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y]!;
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x]!;
    pass(w);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x]!;
  }
  const side = Math.min(w, h);
  for (let k = 0; k < w * h; k++) g[k] = g[k]! >= BIG / 2 ? Infinity : Math.sqrt(g[k]!) / side;
  return g;
}

/** (b): the mean drop of relative luminance of the same pixels, from param 0 at one time to param in (0, 0.5) at the next. */
export function scorchReading(frames: readonly BurnFrame[]): ScorchReading {
  let s = 0;
  let n = 0;
  for (let k = 1; k < frames.length; k++) {
    const a = frames[k - 1]!;
    const b = frames[k]!;
    const ya = linLum(a.off);
    const yb = linLum(b.off);
    for (let p = 0; p < a.off.w * a.off.h; p++) {
      if (a.tex.code[texelOf(a.tex, p, a.off.w, a.off.h)] !== 0) continue;
      const after = b.tex.code[texelOf(b.tex, p, b.off.w, b.off.h)]!;
      if (!(after > 0 && after < 0.5)) continue;
      s += ya(p * 4) - yb(p * 4);
      n++;
    }
  }
  return { drop: n ? s / n : 0, n };
}

/** (c): warmth near the front, change beyond it and the fade of the added light out to reach, ahead of the front only. */
export function emberReading(frames: readonly BurnFrame[], ab: [number, number], reach: number): EmberReading {
  const len = Math.hypot(ab[0], ab[1]);
  const u = len > 0 ? [ab[0] / len, ab[1] / len] : [0, 0];
  let warm = 0;
  let near = 0;
  let diff = 0;
  let beyond = 0;
  let inner = 0;
  let innerN = 0;
  let outer = 0;
  let outerN = 0;
  for (const f of frames) {
    const on = f.on;
    if (!on) continue;
    const off = f.off;
    const yOn = linLum(on);
    const yOff = linLum(off);
    const dist = frontDistance(f.tex.code, f.tex.w, f.tex.h);
    for (let p = 0; p < on.w * on.h; p++) {
      const ti = texelOf(f.tex, p, on.w, on.h);
      if (f.tex.code[ti] !== 0) continue;
      const d = dist[ti]!;
      if (!Number.isFinite(d)) continue;
      const o = p * 4;
      if (d > EMBER_BEYOND * reach) {
        diff += (Math.abs(on.data[o]! - off.data[o]!) + Math.abs(on.data[o + 1]! - off.data[o + 1]!) + Math.abs(on.data[o + 2]! - off.data[o + 2]!)) / (3 * 255);
        beyond++;
        continue;
      }
      if (d >= reach) continue;
      const [, a1, b1] = srgbToOklab(on.data[o]!, on.data[o + 1]!, on.data[o + 2]!);
      const [, a0, b0] = srgbToOklab(off.data[o]!, off.data[o + 1]!, off.data[o + 2]!);
      const gain = (a1 - a0) * u[0]! + (b1 - b0) * u[1]!;
      // The fade is read on the light the ember adds, not on its warmth. Two things make warmth rise away from the
      // front: the paper reaching the finish's knee (burn.html light: 94-97% of paper pixels at 8-bit 231 with the
      // ember off, warmth peaking at 0.6 to 0.8 x reach), and the ember's own colour cooling from core to the more
      // saturated edge (dark: warmth per unit of added light 1.7 at 0 to 0.2 x reach, 3.5 at 0.8 to 1). The added
      // light stays monotone under the clamp.
      const added = yOn(o) - yOff(o);
      if (d < EMBER_FADE_INNER * reach) {
        inner += added;
        innerN++;
      } else if (d >= EMBER_FADE_OUTER * reach) {
        outer += added;
        outerN++;
      }
      if (d < EMBER_NEAR * reach) {
        warm += gain;
        near++;
      }
    }
  }
  const innerMean = innerN ? inner / innerN : 0;
  const outerMean = outerN ? outer / outerN : 0;
  return {
    warmth: near ? warm / near : 0,
    near,
    diff: beyond ? diff / beyond : 0,
    beyond,
    inner: innerMean,
    innerN,
    outer: outerMean,
    outerN,
    fade: innerN && outerN && innerMean > 0 ? outerMean / innerMean : null,
  };
}

/** The burn law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function burnVerdict(r: BurnReading, lim: BurnLimits): LawResult {
  const parts: LawPart[] = [];
  const measured: Record<string, number> = {};
  // (a)
  const drop = shareDrop(r.shares);
  measured["burn.jitter"] = drop;
  const shares = `burned share at t ${r.times.map((t) => round(t, 2)).join(", ")}: ${r.shares.map((s) => round(s, 4)).join(", ")}`;
  if (Math.max(...r.shares) === Math.min(...r.shares)) parts.push({ tag: "a", status: "partial", text: `${shares}; the share never changes, so the front's motion cannot be judged` });
  else if (drop > lim.jitter) parts.push({ tag: "a", status: "fail", text: `the front moves back: ${shares}; the share drops by ${round(drop, 4)}, over ${lim.jitter}` });
  else parts.push({ tag: "a", status: "pass", text: `${shares}; largest drop ${round(drop, 4)}, within ${lim.jitter}` });
  // (b)
  measured["burn.scorchPx"] = r.scorch.n;
  if (r.scorch.n < BURN_MIN_PX) parts.push({ tag: "b", status: "partial", text: `${r.scorch.n} px pass from unburned paper into the scorch band's first half between two times, under ${BURN_MIN_PX}` });
  else {
    measured["burn.scorchDrop"] = r.scorch.drop;
    const facts = `the same ${r.scorch.n} px, ember off, drop by ${round(r.scorch.drop, 5)} relative luminance once the front passes`;
    parts.push(r.scorch.drop > lim.scorch ? { tag: "b", status: "pass", text: `${facts}, over ${lim.scorch}` } : { tag: "b", status: "fail", text: `paper behind the front is not darker: ${facts}, not over ${lim.scorch}` });
  }
  // (c)
  const e = r.ember;
  if ("why" in e) parts.push({ tag: "c", status: "partial", text: e.why });
  else {
    measured["burn.ember.warmth"] = e.warmth;
    measured["burn.ember.near"] = e.near;
    measured["burn.ember.beyond"] = e.beyond;
    if (e.beyond) measured["burn.ember.beyondDiff"] = e.diff;
    measured["burn.ember.innerPx"] = e.innerN;
    measured["burn.ember.outerPx"] = e.outerN;
    if (e.fade !== null) measured["burn.ember.fade"] = e.fade;
    const fadeText = `added light ${round(e.outer, 5)} at ${EMBER_FADE_OUTER} to 1 x reach (${e.outerN} px) over ${round(e.inner, 5)} under ${EMBER_FADE_INNER} x reach (${e.innerN} px)${e.fade === null ? "" : `, fade ${round(e.fade, 4)}`}`;
    const facts = `ahead of the front, within ${EMBER_NEAR} x reach warmth ${round(e.warmth, 5)} over ${e.near} px; beyond ${EMBER_BEYOND} x reach the frames differ by ${round(e.diff, 5)} over ${e.beyond} px; ${fadeText}`;
    const bands = e.innerN >= BURN_MIN_PX && e.outerN >= BURN_MIN_PX;
    const problems: string[] = [];
    if (e.near >= BURN_MIN_PX && !(e.warmth > 0)) problems.push("the ember does not warm the paper near the front");
    if (e.beyond >= BURN_MIN_PX && e.diff > lim.band) problems.push(`beyond its reach the ember still changes the frame by ${round(e.diff, 5)}, over ${lim.band}`);
    if (bands && !(e.inner > 0)) problems.push("the ember adds no light near the front");
    else if (bands && e.fade !== null && !(e.fade < lim.fade)) problems.push(`the light the ember adds does not fade toward its reach: outer over inner quarter ${round(e.fade, 4)}, not under ${lim.fade}`);
    const thin = [e.near < BURN_MIN_PX && `within ${EMBER_NEAR} x reach`, e.beyond < BURN_MIN_PX && `beyond ${EMBER_BEYOND} x reach`, !bands && `in the inner or outer quarter of reach`].filter(Boolean);
    if (problems.length) parts.push({ tag: "c", status: "fail", text: `${problems.join("; ")}; ${facts}` });
    else if (thin.length) parts.push({ tag: "c", status: "partial", text: `under ${BURN_MIN_PX} px ${thin.join(", ")} of the front, so the ember cannot be judged; ${facts}` });
    else parts.push({ tag: "c", status: "pass", text: facts });
  }
  return lawVerdict("burn", parts, measured, { a: ["burnJitter"], b: ["scorchDrop"], c: ["ambientBand", "emberFade"] }, r);
}

/** The burn law's reading on an open page: five frozen times, the ember as declared and at level 0. */
async function readBurn(c: Ctx): Promise<BurnReading> {
  const times = burnTimes(c.target.bar?.alive);
  // The bar declares burn, not the ember, and (c) is the ember's clause: an ember left at level 0 must fail it (warmth 0),
  // not read partial as "no ember". So an ember that is off is still read; emberLight's skip is for laws a light declares.
  const on = emberLight(c);
  const e = on >= 0 ? on : c.lights.findIndex((l) => l.id === "ember");
  let hue: { ab: [number, number] } | { why: string } = { why: "no ember light on the page" };
  if (e >= 0) {
    const h = await lightAb(c, c.lights[e]!);
    hue = "unset" in h ? { why: `${unsetLine(h.unset)}, so the ember's hue is unknown` } : h;
  }
  const full = c.th("relight.fullCoverage");
  const texels = `(${burnTexels.toString()})(${SHEET_READ}, ${full})`;
  const shares: number[] = [];
  const frames: BurnFrame[] = [];
  try {
    for (const t of times) {
      await c.h.hook(`__paint.setTime(${t})`);
      shares.push(burnedShare((await c.h.hook<{ coverage: number[] }>("__paint.sheet()")).coverage));
      const tex = await c.h.hookPacked<BurnTexels>(texels);
      const on = e >= 0 ? await shot(c) : null;
      frames.push({ t, tex, on, off: on! });
    }
    if (e >= 0) {
      await c.h.hook(`__paint.setLight(${e}, { level: 0 })`);
      for (const f of frames) {
        await c.h.hook(`__paint.setTime(${f.t})`);
        f.off = await shot(c);
      }
    } else for (const f of frames) f.off = (await c.h.hook(`__paint.setTime(${f.t})`), await shot(c));
  } finally {
    await restore(c);
    await c.h.hook(`__paint.setTime(${RELIGHT_T})`);
  }
  const reach = e >= 0 ? (c.lights[e]!.props.reach as number) : 0;
  const ember = "ab" in hue ? emberReading(frames, hue.ab, reach) : hue;
  return { times, shares, scorch: scorchReading(frames), ember };
}

export async function burn(c: Ctx): Promise<LawResult> {
  return burnVerdict(await readBurn(c), { jitter: c.th("relight.burnJitter"), scorch: c.th("relight.scorchDrop"), band: c.th("relight.ambientBand"), fade: c.th("relight.emberFade") });
}
