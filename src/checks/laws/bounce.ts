// The bounce law (Phase 4 Task 7; spec, "Laws, checks and faults", `bounce`, and Behavior 16, "the bounce carries the
// ground token's colour, lights only faces turned from `up`, and goes with its key"). No light declares it: it needs a
// face turned from up, which the page decides, so a bar lists it in bar.json.
//
// Reading (`readBounce`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is added to
// lightness, so it would bend the difference between two frames):
// - the light is the first that is on and has a `bounce` option (`props.bounce` an object: `lights.key`'s). The bounce
//   alone is the frame with it minus the frame with `setLight(i, { bounce: null })`, in linear light;
// - the read set: the frame's pixels on fully covered texels with no ink, whose channels stay under the finish's
//   shoulder (finish.ts `_shoulder`, knee 0.8 linear: over it a frame is no longer linear) in every frame with the key on;
// - each pixel's normal comes from the sheet's height (`__paint.sheetRegion`, the sheet at its own resolution) by the
//   central difference the shade pass takes (one texel each side, short-side units: the float sheet's), turned by the
//   page's tilt (`__paint.tilt()`, `turnOfTilt`), so `x = 1 - dot(n, up)` with up from `__paint.up()`. Written here from
//   the shade pass's contract, not from its code. The material's micro relief is not in the sheet, so it is not in n;
//   on an 8-bit sheet the shade pass takes three texels each side and this n is noisier;
// - (a) the same difference with the light at level 0 (`{ level: 0 }`, then `{ level: 0, bounce: null }`), as a share
//   of the difference with it on: mean luminance off over mean luminance on;
// - (b) the bounce's tint: the bounce's light over the key's own light on the same pixels, per channel, summed over the
//   set (sum of the bounce / sum of the frame without it, a linear gain) as a colour, its OKLab (a / L, b / L). The key's
//   colour and the surface's albedo are in both sums, so the gain is the ground's colour times a number: its hue is the
//   ground token's. Then the same with the ground token swapped with another token through `setPalette` (the first
//   accent, else the ink), beside the ground's own colour before and after; then the palette put back. The move is how
//   far the tint moves along the ground's own change, as a share of that change (1: the tint follows the ground all the
//   way; 0: it ignores it);
// - (c) the bounce's strength against `x` at each pixel: the least-squares line `y = a + b x`, y the bounce's linear
//   luminance, and its rise share `b mean(x) / mean(y)` = 1 - a / mean(y): 1 when the bounce is in proportion to
//   1 - n.up (none on a face along up), 0 when it ignores the face's turn.
// Partial when no light with a bounce is on, the light's direction is at or under the ground's horizon (dot(l, up) at or
// under 0: the ground below is unlit, so it returns nothing), fewer than MIN_SET_PX pixels of the set have n.up under 0.9
// (a flat page under up at +z: every face looks along up, so the bounce shows nothing there), or x spans too little to
// fit a line (`X_SPREAD_MIN`).
//
// Verdict (`bounceVerdict`): (a) the share left with the light at level 0 is under `relight.bounceGone`; (b) the tint's
// move along the ground's change is over `relight.bounceHue`; (c) the rise share is over `relight.bounceSlope`. A bounce
// that adds no light with the light on fails all three. (b) is partial when the swap cannot move the ground's colour.
import { isBare, readSheet, texelOf } from "./surface.ts";
import { linearToOklab, type Vec3 } from "../../engine/palette.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lightOn } from "../../engine/types.ts";
import { lawVerdict, fitLine, inlineTokens, json, LIN8, MIN_SET_PX, putTokensBack, restore, SHOULDER_KNEE, tokenColours, turnOfTilt, unsetLine, type Ab, type Ctx, type LawResult, lawSchemeReading, type LawPart } from "./ctx.ts";

export type { Ab } from "./ctx.ts";

/** A pixel counts as turned from up when its n.up is under this: the brief's partial rule (no pixel under 0.9). */
export const TURNED_UP = 0.9;
/**
 * The least spread (standard deviation) of x = 1 - n.up over the read set for (c) to fit a line. Builder (set before any
 * reading, kept): 0.02 is about the whole range of x over faces tipped from 0 to 11 degrees off up (x = 1 - cos theta,
 * 1 - cos 11 degrees = 0.018). A set spread less than that turns less than such faces do, and the bounce on it varies by
 * under 1% of what a face turned straight down gets (x / 2), so the line's slope would be the albedo's and the dither's
 * noise, not the faces' turn. (On a wall, up at +y, x = 1 - sin of a face's tilt, so walls spread far more: the test
 * wall reads 0.31 to 0.39.)
 */
export const X_SPREAD_MIN = 0.02;

/** The bounce law's reading; `notRead` when it cannot read. */
export type BounceReading =
  | { notRead: string }
  | {
      light: number;
      /** The bounce's declared level. */
      level: number;
      /** dot(l, up) for the light's direction. */
      lUp: number;
      /** The read set's size, and how many of its pixels have n.up under TURNED_UP. */
      px: number;
      turnedPx: number;
      /** The spread (standard deviation) of x = 1 - n.up over the set. */
      xSpread: number;
      /** Mean linear luminance of the bounce alone with the light on, and with the light at level 0. */
      on: number;
      off: number;
      /** The bounce's tint (header), null when the key adds no light; the ground token's colour. */
      tint: Ab | null;
      ground: Ab;
      /** The same after the swap, or why the swap is not read. */
      swap: { tint: Ab | null; ground: Ab; with: string } | { notRead: string };
      /** (c): the least-squares line's intercept and slope of the bounce's luminance on x, and the means. */
      line: { a: number; b: number; meanX: number; meanY: number };
    };

export type BounceLimits = { gone: number; hue: number; slope: number };

/** The numbers the verdict judges: (a)'s share left (null: no bounce light), (b)'s move (null: not read or no tint), (c)'s rise share. */
export function bounceNumbers(r: Exclude<BounceReading, { notRead: string }>): { gone: number | null; move: number | null; rise: number | null } {
  const gone = r.on > 0 ? r.off / r.on : null;
  let move: number | null = null;
  if (!("notRead" in r.swap) && r.tint && r.swap.tint) {
    const d: Ab = [r.swap.ground[0] - r.ground[0], r.swap.ground[1] - r.ground[1]];
    const len2 = d[0] * d[0] + d[1] * d[1];
    move = ((r.swap.tint[0] - r.tint[0]) * d[0] + (r.swap.tint[1] - r.tint[1]) * d[1]) / len2;
  }
  const rise = r.on > 0 && r.line.meanY > 0 ? (r.line.b * r.line.meanX) / r.line.meanY : null;
  return { gone, move, rise };
}

/** The measured keys of a reading (none when it was not read). */
export function bounceMeasured(r: BounceReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = bounceNumbers(r);
  return {
    ...(n.gone === null ? {} : { "bounce.gone": n.gone }),
    ...(n.move === null ? {} : { "bounce.hue": n.move }),
    ...(n.rise === null ? {} : { "bounce.slope": n.rise }),
    "bounce.on": r.on,
    "bounce.turnedPx": r.turnedPx,
    "bounce.xSpread": r.xSpread,
  };
}

/** The bounce law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function bounceVerdict(r: BounceReading, lim: BounceLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `bounce PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const n = bounceNumbers(r);
  const ab = (p: Ab) => `(${round(p[0])}, ${round(p[1])})`;
  const where = `over ${r.px} px, ${r.turnedPx} with n.up under ${TURNED_UP}`;
  if (n.gone === null) {
    const t = `the bounce adds no light with light ${r.light} on (level ${r.level}, dot(l, up) ${round(r.lUp, 3)}), ${where}`;
    for (const tag of ["a", "b", "c"]) parts.push({ tag, status: "fail", text: t });
  } else {
    // (a)
    const t = `with light ${r.light} at level 0 the bounce keeps ${round(n.gone)} of its light (${round(r.off, 6)} of ${round(r.on, 6)} mean linear luminance, ${where})`;
    parts.push(n.gone < lim.gone ? { tag: "a", status: "pass", text: `${t}, under ${lim.gone}` } : { tag: "a", status: "fail", text: `the bounce stays with its key off: ${t}, not under ${lim.gone}` });
    // (b)
    if ("notRead" in r.swap) parts.push({ tag: "b", status: "partial", text: r.swap.notRead });
    else if (!r.tint || !r.swap.tint) parts.push({ tag: "b", status: "fail", text: "the key adds no light under the bounce, so the bounce's tint over it cannot be read" });
    else {
      const t = `the bounce's tint over the key's light reads ${ab(r.tint)} and the ground ${ab(r.ground)} in OKLab a, b over L; with the ground swapped with ${r.swap.with} the ground reads ${ab(r.swap.ground)} and the tint ${ab(r.swap.tint)}: it moves ${round(n.move!, 3)} of the ground's change`;
      parts.push(n.move! > lim.hue ? { tag: "b", status: "pass", text: `${t}, over ${lim.hue}` } : { tag: "b", status: "fail", text: `the bounce's colour does not follow the ground token: ${t}, not over ${lim.hue}` });
    }
    // (c)
    const L = r.line;
    const c = `the bounce's linear luminance on x = 1 - n.up fits ${round(L.a, 6)} + ${round(L.b, 6)} x (x from mean ${round(L.meanX, 3)}, spread ${round(r.xSpread, 3)}): it rises with the face's turn from up by ${n.rise === null ? "nothing" : round(n.rise, 3)} of its mean`;
    parts.push(n.rise !== null && n.rise > lim.slope ? { tag: "c", status: "pass", text: `${c}, over ${lim.slope}` } : { tag: "c", status: "fail", text: `the bounce does not fall on faces turned from up: ${c}, not over ${lim.slope}` });
  }
  return lawVerdict("bounce", parts, bounceMeasured(r), { a: ["bounceGone"], b: ["bounceHue"], c: ["bounceSlope"] });
}

/** The first light that is on and has a `bounce` option (`props.bounce` an object), or -1. */
export const bounceLight = (c: Pick<Ctx, "lights">) =>
  c.lights.findIndex((l) => typeof l.props["bounce"] === "object" && l.props["bounce"] !== null && lightOn(l));

const LIN = LIN8;
const W = [0.2126, 0.7152, 0.0722] as const;

/** A linear colour as OKLab (a / L, b / L); null when it is black or not positive. */
export function chromaOf(c: Vec3): Ab | null {
  if (!(c[0] > 0 || c[1] > 0 || c[2] > 0)) return null;
  const [L, a, b] = linearToOklab(c.map((v) => Math.max(v, 0)) as Vec3);
  return L > 1e-9 ? [a / L, b / L] : null;
}

/** The bounce's tint on a set: per channel, the sum of (with - without) over the sum of without, as a colour (header). */
export function tintOf(withB: Rgba, without: Rgba, set: Int32Array): Ab | null {
  const d: Vec3 = [0, 0, 0];
  const f: Vec3 = [0, 0, 0];
  for (const p of set)
    for (let k = 0; k < 3; k++) {
      const o = LIN[without.data[p * 4 + k]!]!;
      d[k] = d[k]! + LIN[withB.data[p * 4 + k]!]! - o;
      f[k] = f[k]! + o;
    }
  if (!(f[0] > 0 && f[1] > 0 && f[2] > 0)) return null;
  return chromaOf([d[0] / f[0], d[1] / f[1], d[2] / f[2]]);
}

/** Mean linear luminance of (a - b) over the set. */
export function meanLumDiff(a: Rgba, b: Rgba, set: Int32Array): number {
  let s = 0;
  for (const p of set) for (let k = 0; k < 3; k++) s += W[k]! * (LIN[a.data[p * 4 + k]!]! - LIN[b.data[p * 4 + k]!]!);
  return set.length ? s / set.length : 0;
}

/**
 * Each texel's x = 1 - dot(n, up): n from the height's central difference (one texel each side, short-side units, x right
 * and y up; rows run top down, so up the sheet is the row above), turned by `turn` (rows), as the shade pass's normal.
 */
export function upAway(grid: { height: ArrayLike<number>; w: number; h: number }, up: Vec3, turn: number[][]): Float64Array {
  const { w, h } = grid;
  const side = Math.min(w, h);
  const at = (x: number, y: number) => grid.height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  const out = new Float64Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = (at(x + 1, y) - at(x - 1, y)) * side * 0.5;
      const sy = (at(x, y - 1) - at(x, y + 1)) * side * 0.5;
      const len = Math.hypot(sx, sy, 1);
      const n = [-sx / len, -sy / len, 1 / len];
      const t = turn.map((row) => row[0]! * n[0]! + row[1]! * n[1]! + row[2]! * n[2]!);
      out[y * w + x] = 1 - (t[0]! * up[0] + t[1]! * up[1] + t[2]! * up[2]);
    }
  return out;
}


/** The bounce law's reading on an open page (header). Puts every light, the grain and the palette back. */
export async function readBounce(c: Ctx): Promise<BounceReading> {
  const i = bounceLight(c);
  if (i < 0) return { notRead: "no light with a bounce is on" };
  const props = c.lights[i]!.props;
  const level = Number((props["bounce"] as { level?: unknown }).level);
  const up = await c.h.hook<Vec3>("__paint.up ? __paint.up() : [0, 0, 1]");
  const dir = Array.isArray(props["dir"]) ? (props["dir"] as number[]) : null;
  const dl = dir ? Math.hypot(dir[0]!, dir[1]!, dir[2]!) : 0;
  const lUp = dir && dl > 0 ? (dir[0]! * up[0] + dir[1]! * up[1] + dir[2]! * up[2]) / dl : 1;
  if (!(lUp > 0)) return { notRead: `light ${i}'s direction is at or under the ground's horizon (dot(l, up) ${round(lUp, 3)}), so the ground below is unlit and returns nothing` };
  const tok = await tokenColours(c);
  if ("unset" in tok) return { notRead: `${unsetLine(tok.unset)}, so the ground's colour is unknown` };
  const partner = tok.names.length > 2 ? 2 : 1;
  const grain = await c.h.hook<number>("__paint.grain()");
  const inline = await inlineTokens(c, tok.names);
  let swapped = false;
  try {
    await c.h.hook("__paint.setGrain(0)");
    const grid = await readSheet(c.h);
    const tilt = await c.h.hook<[number, number]>("__paint.tilt()");
    const shotWith = async (p: Record<string, unknown> | null) => {
      await c.h.hook(`__paint.setLight(${i}, null)`);
      if (p) await c.h.hook(`__paint.setLight(${i}, ${json(p)})`);
      return c.h.shot();
    };
    const on = await shotWith(null);
    const bare = await shotWith({ bounce: null });
    const on0 = await shotWith({ level: 0 });
    const bare0 = await shotWith({ level: 0, bounce: null });
    await c.h.hook(`__paint.setLight(${i}, null)`);
    // (b): the ground swapped with its partner token.
    const g0 = chromaOf(tok.colours[0]!);
    const g1 = chromaOf(tok.colours[partner]!);
    let onS: Rgba | null = null;
    let bareS: Rgba | null = null;
    let swapNot: string | null = null;
    if (!g0 || !g1) swapNot = `the ground or ${tok.names[partner]} is black, so it has no hue to follow`;
    else if (Math.hypot(g1[0] - g0[0], g1[1] - g0[1]) < 1e-6) swapNot = `${tok.names[0]} and ${tok.names[partner]} have one hue, so a swap cannot move the ground's colour`;
    else {
      swapped = true;
      await c.h.hook(`__paint.setPalette(${json({ [tok.names[0]!]: tok.css[partner], [tok.names[partner]!]: tok.css[0] })})`);
      onS = await shotWith(null);
      bareS = await shotWith({ bounce: null });
      await c.h.hook(`__paint.setLight(${i}, null)`);
    }
    // The read set.
    const full = c.th("relight.fullCoverage");
    const xs = upAway(grid, up, turnOfTilt(tilt));
    const texel = (p: number) => texelOf(grid, p, on.w, on.h);
    const keyOn = [on, bare, ...(onS && bareS ? [onS, bareS] : [])];
    const set: number[] = [];
    const x: number[] = [];
    let turnedPx = 0;
    for (let p = 0; p < on.w * on.h; p++) {
      const t = texel(p);
      if (!isBare(grid, t, full)) continue;
      let over = false;
      for (const f of keyOn) for (let k = 0; k < 3 && !over; k++) over = LIN[f.data[p * 4 + k]!]! > SHOULDER_KNEE;
      if (over) continue;
      set.push(p);
      x.push(xs[t]!);
      if (1 - xs[t]! < TURNED_UP) turnedPx++;
    }
    if (turnedPx < MIN_SET_PX)
      return { notRead: `${turnedPx} px of the ${set.length} read have n.up under ${TURNED_UP}, under ${MIN_SET_PX}: every face looks along up (up ${json(up.map((v) => Math.round(v * 1000) / 1000))}), so the bounce has nothing to light` };
    const S = Int32Array.from(set);
    const y = set.map((p) => {
      let s = 0;
      for (let k = 0; k < 3; k++) s += W[k]! * (LIN[on.data[p * 4 + k]!]! - LIN[bare.data[p * 4 + k]!]!);
      return s;
    });
    const L = fitLine(x, y);
    if (L.spread < X_SPREAD_MIN) return { notRead: `x = 1 - n.up spreads ${round(L.spread, 4)} over the ${set.length} px read, under ${X_SPREAD_MIN}: too little turn between faces to fit the bounce's rise` };
    const swap = swapNot !== null ? { notRead: swapNot } : { tint: tintOf(onS!, bareS!, S), ground: g1!, with: tok.names[partner]! };
    return {
      light: i,
      level,
      lUp,
      px: set.length,
      turnedPx,
      xSpread: L.spread,
      on: L.meanY,
      off: meanLumDiff(on0, bare0, S),
      tint: tintOf(on, bare, S),
      ground: g0 ?? [0, 0],
      swap,
      line: { a: L.a, b: L.b, meanX: L.meanX, meanY: L.meanY },
    };
  } finally {
    if (swapped) await putTokensBack(c, tok.names, inline);
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function bounce(c: Ctx): Promise<LawResult> {
  return bounceVerdict(await readBounce(c), { gone: c.th("relight.bounceGone"), hue: c.th("relight.bounceHue"), slope: c.th("relight.bounceSlope") });
}

/** The bounce law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function bounceSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<BounceReading> {
  return lawSchemeReading("bounce", target, opts, scheme, readBounce);
}
