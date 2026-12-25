// The conserve law (Phase 4 Task 3; "light conservation below the horizon"). `lights.artistSky` declares it under
// `below: "bounce"`: what the sky gives below the horizon never exceeds the sky it mirrors, follows water's Fresnel curve,
// and meets the sky at the horizon. It reads no frame (relight.ts `CAMERA_MAPS.conserve` is null): it reads the engine's own
// `pkSurround` and `pkSurroundFill` through `__paint.surroundProbe` (no sun disc or glow: the sky's own radiance only), so
// a fault in the engine's GLSL reaches it and no twin is read.
//
// Reading (`readConserve`), directions built in float64 and passed as the probe's input; u below is the angle below the
// horizon, in degrees, and F(u) = 0.02 + 0.98 (1 - sin u)^5 (water's Schlick curve, f0 0.02, the engine's own constants).
// U_SET, FILL_TILTS, SEAM_DEG and the four azimuths (the sun's, +90 and -90 degrees from it, opposite) were fixed before
// any reading.
// (b) the page's own sky, first: for each azimuth and u in U_SET, the radiance toward the below direction w over the
//     radiance toward its mirror m = w - 2 (w . up) up, per channel; a row keeps the largest and the smallest channel.
// (a) the furnace: the sky made even (`setLight(sky, { haze: zenith's token and strength, warm: strength 0, sol:
//     strength 0 })`, so the radiance L is the zenith's colour in every direction above), then the same rows against the
//     radiance at the mirror (which is L), and the fill at normals tilted FILL_TILTS degrees toward each azimuth over L
//     (the mean of the above readings): the largest channel.
// (c) the seam: at u = +/-SEAM_DEG degrees, |below - above| / above, per channel, the largest, at each azimuth.
// Verdict (`conserveVerdict`):
// (a) every furnace row's largest ratio is at most 1 + `relight.conserveBound`, and |ln(ratio / F(u))| of its largest and
//     smallest is under `relight.conserveFresnel`; every fill is at most 1 + the bound (the sky is even, and the half
//     below the horizon gives F L, so a fill is L at most);
// (b) the same two limits on each directional row (the page's own sky);
// (c) every seam is under `relight.conserveSeam`.
// Partial when the light is not an artist sky with `below: "bounce"` and a level above 0, or the page has no surround probe
// (no float render targets).
import { lawVerdict, restore, surroundLight, json, lawSchemeReading, type Ctx, type LawPart, type LawResult } from "./ctx.ts";
import { round } from "../frames.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import type { Vec3 } from "../../engine/palette.ts";

/** The elevations below the horizon the rows read, degrees (fixed before any reading; the brief's U_SET). */
export const U_SET = [0.25, 0.5, 1, 2, 3.6, 6.3, 10, 20, 40];
/** The fill's normal tilts from up, degrees: 0 to 85 (fixed before any reading). */
export const FILL_TILTS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 85];
/** The seam's angle either side of the horizon, degrees (the brief's 0.05). */
export const SEAM_DEG = 0.05;
/** The azimuths, degrees from the sun's about up. */
export const AZIMUTHS = [0, 90, 180, 270];

/** Water's reflectance at u degrees below the horizon: Schlick, f0 0.02, as the engine's `pkSurround` writes it. */
export function fresnelAt(deg: number): number {
  const c = Math.min(1, Math.max(0, Math.sin((deg * Math.PI) / 180)));
  return 0.02 + 0.98 * (1 - c) ** 5;
}

/** One below-horizon row: the radiance over a reference, per channel: the largest (`hi`) and the smallest (`lo`) channel. */
export type Row = { az: number; deg: number; hi: number; lo: number };
export type FillRow = { az: number; tilt: number; hi: number };
export type SeamRow = { az: number; diff: number };

export type ConserveReading = { notRead: string } | { furnace: Row[]; fill: FillRow[]; directional: Row[]; seam: SeamRow[] };

export type ConserveLimits = { bound: number; fresnel: number; seam: number };

const worst = <T>(rows: T[], by: (r: T) => number): { v: number; row: T | null } =>
  rows.reduce<{ v: number; row: T | null }>((m, r) => (by(r) > m.v ? { v: by(r), row: r } : m), { v: -Infinity, row: null });
/** The smallest ratio the fit takes the log of: a sky of 0 below the horizon reads ln(1e-12) = -27.6, a finite number a JSON reading keeps. */
const RATIO_FLOOR = 1e-12;
const fit = (r: Row) => Math.max(Math.abs(Math.log(Math.max(r.hi, RATIO_FLOOR) / fresnelAt(r.deg))), Math.abs(Math.log(Math.max(r.lo, RATIO_FLOOR) / fresnelAt(r.deg))));

/** The numbers the verdict judges: each part's worst excess over 1 and worst Fresnel misfit, the fill's excess, and the worst seam. */
export function conserveNumbers(r: Exclude<ConserveReading, { notRead: string }>) {
  const fb = worst(r.furnace, (x) => x.hi);
  const ff = worst(r.furnace, fit);
  const fl = worst(r.fill, (x) => x.hi);
  const db = worst(r.directional, (x) => x.hi);
  const df = worst(r.directional, fit);
  const sm = worst(r.seam, (x) => x.diff);
  return {
    furnaceBound: fb.v - 1,
    furnaceBoundAt: fb.row,
    furnaceFresnel: ff.v,
    furnaceFresnelAt: ff.row,
    fill: fl.v - 1,
    fillAt: fl.row,
    dirBound: db.v - 1,
    dirBoundAt: db.row,
    dirFresnel: df.v,
    dirFresnelAt: df.row,
    seam: sm.v,
    seamAt: sm.row,
  };
}

/** The measured keys of a reading (none when it was not read). */
export function conserveMeasured(r: ConserveReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = conserveNumbers(r);
  return {
    "conserve.furnaceBound": n.furnaceBound,
    "conserve.furnaceFresnel": n.furnaceFresnel,
    "conserve.fill": n.fill,
    "conserve.dirBound": n.dirBound,
    "conserve.dirFresnel": n.dirFresnel,
    "conserve.seam": n.seam,
  };
}

/** The conserve law's verdict: (a), (b) and (c), each named in the line. */
export function conserveVerdict(r: ConserveReading, lim: ConserveLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `conserve PARTIAL (${r.notRead})`, measured: {} };
  const n = conserveNumbers(r);
  const at = (x: Row | FillRow | SeamRow | null) => (x && "deg" in x ? ` at ${x.deg} degrees below, azimuth ${x.az}` : x && "tilt" in x ? ` at tilt ${x.tilt}, azimuth ${x.az}` : x ? ` at azimuth ${x.az}` : "");
  const part = (tag: string, checks: { ok: boolean; text: string }[]): LawPart => {
    const bad = checks.filter((c) => !c.ok);
    return { tag, status: bad.length ? "fail" : "pass", text: (bad.length ? bad : checks).map((c) => c.text).filter(Boolean).join(", and ") };
  };
  const over = round(1 + lim.bound, 4);
  // A reading that is not a finite number is never judged by the order of numbers (NaN is under and over nothing): it fails its part.
  const bad = (rows: (Row | FillRow | SeamRow)[]) => rows.find((x) => Object.values(x).some((v) => typeof v === "number" && !Number.isFinite(v)));
  const finite = (rows: (Row | FillRow | SeamRow)[]) => {
    const x = bad(rows);
    return { ok: !x, text: x ? `a reading is not a number${at(x)}, so the sky below cannot be judged` : "" };
  };
  const a = part("a", [
    finite([...r.furnace, ...r.fill]),
    {
      ok: n.furnaceBound <= lim.bound,
      text:
        n.furnaceBound <= lim.bound
          ? `on an even sky the sky below is at most ${round(1 + n.furnaceBound, 4)} of the sky above (limit ${over})`
          : `on an even sky the sky below is ${round(1 + n.furnaceBound, 4)} of the sky above${at(n.furnaceBoundAt)}, over ${over}: it gives more light than it mirrors`,
    },
    {
      ok: n.furnaceFresnel < lim.fresnel,
      text:
        n.furnaceFresnel < lim.fresnel
          ? `it follows Fresnel to ${round(n.furnaceFresnel, 4)} in ln, under ${lim.fresnel}`
          : `it does not follow Fresnel: ln of its ratio to F is ${round(n.furnaceFresnel, 4)}${at(n.furnaceFresnelAt)}, not under ${lim.fresnel}`,
    },
    {
      ok: n.fill <= lim.bound,
      text: n.fill <= lim.bound ? `its fill is at most ${round(1 + n.fill, 4)} of the sky` : `its fill is ${round(1 + n.fill, 4)} of the sky${at(n.fillAt)}, over ${over}`,
    },
  ]);
  const b = part("b", [
    finite(r.directional),
    {
      ok: n.dirBound <= lim.bound,
      text:
        n.dirBound <= lim.bound
          ? `on the page's sky each direction below is at most ${round(1 + n.dirBound, 4)} of its mirror (limit ${over})`
          : `on the page's sky a direction below is ${round(1 + n.dirBound, 4)} of its mirror${at(n.dirBoundAt)}, over ${over}`,
    },
    {
      ok: n.dirFresnel < lim.fresnel,
      text:
        n.dirFresnel < lim.fresnel
          ? `it follows Fresnel to ${round(n.dirFresnel, 4)} in ln, under ${lim.fresnel}`
          : `it does not follow Fresnel: ln of its ratio to F is ${round(n.dirFresnel, 4)}${at(n.dirFresnelAt)}, not under ${lim.fresnel}`,
    },
  ]);
  const c = part("c", [
    finite(r.seam),
    {
      ok: n.seam < lim.seam,
      text:
        n.seam < lim.seam
          ? `at ${SEAM_DEG} degrees either side of the horizon the sky differs by at most ${round(n.seam, 4)} of itself, under ${lim.seam}`
          : `the sky does not meet itself at the horizon: at ${SEAM_DEG} degrees either side it differs by ${round(n.seam, 4)} of itself${at(n.seamAt)}, not under ${lim.seam}`,
    },
  ]);
  const parts = [a, b, c];
  return lawVerdict("conserve", parts, conserveMeasured(r), { a: ["conserveBound", "conserveFresnel"], b: ["conserveBound", "conserveFresnel"], c: ["conserveSeam"] });
}

/**
 * The per-channel ratio of `a` over the reference `b`: the largest (`hi`) and smallest (`lo`) channel. A channel whose
 * reference is 0 is judged, not dropped: equal zeros are equal (the ratio is `expected`, what that row should read), and a
 * nonzero value over a zero reference is Infinity, which the verdict fails.
 */
export function channelRatios(a: readonly number[], b: readonly number[], expected: number): { hi: number; lo: number } {
  const r = [0, 1, 2].map((k) => (b[k] === 0 ? (a[k] === 0 ? expected : Infinity) : a[k]! / b[k]!));
  return { hi: Math.max(...r), lo: Math.min(...r) };
}
/** The same for a difference: |a - b| / b per channel, the largest; equal zeros read 0, a nonzero over a zero reference Infinity. */
const channelDiff = (a: readonly number[], b: readonly number[]): number =>
  Math.max(...[0, 1, 2].map((k) => (b[k] === 0 ? (a[k] === 0 ? 0 : Infinity) : Math.abs(a[k]! - b[k]!) / b[k]!)));

type Probe = { radiance: Vec3[]; fill: Vec3[] } | null;
const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: number[]): Vec3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!);
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const cross = (a: number[], b: number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const rad = (d: number) => (d * Math.PI) / 180;

/** The azimuth frame about `up`: e1 along the sun's horizontal part (any horizontal direction when the sun is overhead), e2 = up x e1. */
export function azimuthFrame(up: number[], sun: number[]): { e1: Vec3; e2: Vec3 } {
  const u = unit(up);
  const s = dot(sun, u);
  let h: number[] = [sun[0]! - s * u[0], sun[1]! - s * u[1], sun[2]! - s * u[2]];
  if (Math.hypot(h[0]!, h[1]!, h[2]!) < 1e-9) h = Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0]);
  const e1 = unit(h);
  return { e1, e2: cross(u, e1) };
}

/** The unit direction at azimuth `az` and elevation `el` (both degrees; negative below the horizon) about `up`. */
export function directionAt(f: { e1: Vec3; e2: Vec3 }, up: number[], az: number, el: number): Vec3 {
  const u = unit(up);
  const [ca, sa, ce, se] = [Math.cos(rad(az)), Math.sin(rad(az)), Math.cos(rad(el)), Math.sin(rad(el))];
  return unit([0, 1, 2].map((i) => ce * (ca * f.e1[i]! + sa * f.e2[i]!) + se * u[i]!));
}

type Tone = { token: string; strength: number };

/** The conserve law's reading on an open page (header). Puts the sky back as declared. */
export async function readConserve(c: Ctx): Promise<ConserveReading> {
  const si = surroundLight(c);
  const light = si < 0 ? null : c.lights[si]!;
  if (!light) return { notRead: "the page has no sky that is on, so there is no sky below the horizon to read" };
  if (light.id !== "artistSky") return { notRead: `the page's sky is ${light.id}, not lights.artistSky, so it has no second bounce to read` };
  const p = light.props as { below?: string; level?: number; sun: number[]; zenith: Tone; haze: Tone; warm: Tone; sol: Tone };
  if (p.below !== "bounce") return { notRead: 'the sky has no second bounce (below is "none"), so it gives nothing below the horizon to conserve' };
  if (!((p.level ?? 1) > 0)) return { notRead: "the sky's level is 0, so there is no sky to conserve" };
  const up = unit(await c.h.hook<number[]>("__paint.up()"));
  const frame = azimuthFrame(up, p.sun);
  const probe = (dirs: Vec3[], normals: Vec3[]) => c.h.hook<Probe>(`__paint.surroundProbe(${json(dirs)}, ${json(dirs.map((_, i) => normals[i] ?? up))})`);
  const below = (az: number, deg: number) => directionAt(frame, up, az, -deg);
  const mirror = (az: number, deg: number) => directionAt(frame, up, az, deg);
  const grid = AZIMUTHS.flatMap((az) => U_SET.map((deg) => ({ az, deg })));
  const n = grid.length;
  try {
    // (b) and (c): the page's own sky.
    const dirsB: Vec3[] = [...grid.map((g) => below(g.az, g.deg)), ...grid.map((g) => mirror(g.az, g.deg)), ...AZIMUTHS.flatMap((az) => [below(az, SEAM_DEG), mirror(az, SEAM_DEG)])];
    const pb = await probe(dirsB, []);
    if (!pb) return { notRead: "the page has no surround probe (it draws without float render targets)" };
    const directional = grid.map((g, i) => ({ az: g.az, deg: g.deg, ...channelRatios(pb.radiance[i]!, pb.radiance[n + i]!, fresnelAt(g.deg)) }));
    const seam = AZIMUTHS.map((az, j) => {
      const lo = pb.radiance[2 * n + 2 * j]!;
      const hi = pb.radiance[2 * n + 2 * j + 1]!;
      return { az, diff: channelDiff(lo, hi) };
    });
    // (a): the even sky: the zenith's tone everywhere (the haze's when the zenith's strength is 0, which `checked()` allows).
    const tone = p.zenith.strength > 0 ? p.zenith : p.haze;
    if (!(tone.strength > 0)) return { notRead: "the sky's zenith and haze both have strength 0, so no even sky of nonzero radiance can be made" };
    await c.h.hook(`__paint.setLight(${si}, ${json({ zenith: tone, haze: tone, warm: { ...p.warm, strength: 0 }, sol: { ...p.sol, strength: 0 } })})`);
    const tilts = AZIMUTHS.flatMap((az) =>
      FILL_TILTS.map((tilt) => ({ az, tilt, n: unit([0, 1, 2].map((i) => Math.cos(rad(tilt)) * up[i]! + Math.sin(rad(tilt)) * (Math.cos(rad(az)) * frame.e1[i]! + Math.sin(rad(az)) * frame.e2[i]!))) })),
    );
    const dirsA = [...grid.map((g) => below(g.az, g.deg)), ...grid.map((g) => mirror(g.az, g.deg))];
    const pa = await probe(dirsA, tilts.map((t) => t.n));
    if (!pa) return { notRead: "the page has no surround probe (it draws without float render targets)" };
    const furnace = grid.map((g, i) => ({ az: g.az, deg: g.deg, ...channelRatios(pa.radiance[i]!, pa.radiance[n + i]!, fresnelAt(g.deg)) }));
    const above = pa.radiance.slice(n, 2 * n);
    const L = [0, 1, 2].map((k) => above.reduce((s, v) => s + v[k]!, 0) / above.length);
    const fill = tilts.map((t, i) => ({ az: t.az, tilt: t.tilt, hi: Math.max(...[0, 1, 2].map((k) => (L[k] === 0 ? (pa.fill[i]![k] === 0 ? 0 : Infinity) : pa.fill[i]![k]! / L[k]!))) }));
    return { furnace, fill, directional, seam };
  } finally {
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function conserve(c: Ctx): Promise<LawResult> {
  return conserveVerdict(await readConserve(c), { bound: c.th("relight.conserveBound"), fresnel: c.th("relight.conserveFresnel"), seam: c.th("relight.conserveSeam") });
}

/** The conserve law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function conserveSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<ConserveReading> {
  return lawSchemeReading("conserve", target, opts, scheme, readConserve);
}
