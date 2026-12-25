// The sky law (Phase 4 Task 24; spec, "Laws, checks and faults", `sky`, and Behaviors 25 and 38: "the sky emits light.
// No light lights it, and no material draws it"). No light declares it: it needs a perspective camera with the horizon
// in frame, which the page decides, so a bar lists it in bar.json. Its camera rule (relight.ts `CAMERA_MAPS`) is
// `{ needs }`: under the ortho camera no ray misses the plane, so there is no visible sky, and the law reads partial
// and names the camera before this file reads anything; a host camera reads partial the same way.
//
// Reading (`readSky`), on the page frozen at relight's time, text hidden, in the linear output (the harness's
// `linearLuminance` over the whole frame: `__paint.linear`'s scene-linear light with no shoulder, grain, encode or
// dither, RGBA16F, rows top down, as per-pixel luminance). Every quantity is a per-pixel Rec. 709 luminance Y of that
// frame. Three patches, each found from the camera's own maths (view.ts
// `frameToPage`, the shade pass's rays), never from a reading:
// - the dome: the pixels whose ray misses the plane, and whose four corners SKY_MARGIN px away miss it too (the miss
//   region of a plane is a half-plane of the frame, so the corners' misses hold for the whole square: no pixel the GPU
//   rounds onto the sheet's side of the horizon is read);
// - the matte: the pixels whose ray meets the sheet on a fully covered texel with no ink, on a slot whose material
//   mirrors nothing (every material but `materials.water`, the one kit material that sets a mirror share in wave 1);
// - the pool: the same on the water's slot.
// Frames, each at the sky's level L (its declared `level`) and at 2L (`setLight(sky, { level })`):
// - the whole frame (the dome's reading: its Y);
// - the sky at `mirror: 0`, and at `fill: 0, mirror: 0`: the matte's fill alone is the first minus the second;
// - the sky at `fill: 0`: the pool's reflection alone is it minus the sky at `fill: 0, mirror: 0`.
// (a) per patch, the departure from double: sum over the patch of |X(2L) - 2 X(L)| over sum of 2 X(L), where X is the
//   patch's quantity per pixel (a per-pixel sum, so a part that rises and a part that falls cannot cancel).
// (b) every other light that is on, has a numeric level and puts no light into the dome (not the sky, not a
//   `Light.dome` light: lights.sun, whose disc and glow are the dome's own light and part (c)'s business, and not a
//   `Light.inAir` light: a lamp's halo, which lights the dome by design; `skyRoles`) at twice its
//   level, then all of them at level 0, each against the whole frame as declared: the dome's sum of |Y' - Y| over its
//   sum of Y, on the dome's pixels outside every dome light's disc and glow (`outsideSuns`); the reading is the worse.
// (c) only on a page with a light that emits into the dome and is on (lights.sun; with none, (c) is not judged), at the
//   sun's two test positions (`moveLight`), every other light as declared:
//   - the disc's place: the centroid of the dome pixels brighter than half the dome's brightest pixel in the linear
//     read (the disc is SUN_DISC_GAIN, 1024, times the light on a face square to the sun, and the glow's peak about 10
//     times it, so only the disc clears half) against `sunDiscPixel` of the direction the hook reports for the light
//     there (`__paint.lights()`), in px; the reading is the worse position;
//   - the highlight on the strip: on the pixels whose ray meets a fully covered, uninked texel of a material that
//     declares the highlight law, with every other light at level 0, the sun's specular on and off, read as the
//     highlight law reads it (`specularCentroid`, `brightCentroid`), judged by `highlightVerdict`. The motion it
//     expects is the glint's on the frame: a flat mirror shows the sun along the mirrored direction (its z, the
//     sheet's normal, negated), so `sunDiscPixel` of that direction at each position is where the glint goes.
// While a light that puts light into the air is on (`inAir`: a lamp's halo), (a) reads the dome as partial and says why
// (DOME_HALO): the halo adds to the dome and does not double with the sky, and no page yet tests the sky with a halo.
// Partial when no sky is on (a `lights.studio` surround reads partial), the camera is not a perspective one (`readSky` checks it again for a direct caller), the
// sky's level is not above 0, the linear read throws the float-targets error (headroom.ts `linearReadError`), a patch
// holds under MIN_SET_PX pixels or the sky adds no light to it (each partial alone: the others are still judged), or
// the dome's (b) cannot be read. Not applicable, which leaves the verdict as it was: the matte patch on a page with no
// non-mirroring material, (b) with no light but the sky and the dome lights on, and (c)'s strip highlight on a page where no
// material declares the highlight law (the disc's place is still read). Any other error from the linear read fails the law
// with its message.
//
// Verdict (`skyVerdict`): (a) each read patch's departure is under `relight.skyScale`; (b) the dome's change is under
// `relight.skyOthers` (one part in a thousand, the plan's bound); (c) the disc is within `relight.sunPlace` px of
// sunDiscPixel at both positions, and `highlightVerdict` passes the strip's highlight (`relight.highlightShift`,
// `relight.brightShift`). A fail outranks a partial.
import { isBare, readSheet } from "./surface.ts";
import { sunDiscPixel } from "../../engine/camera.ts";
import { swing as swingDir } from "../../engine/lights/basic.ts";
import { SUN_DISC, SUN_GLOW } from "../../engine/lights/sun.ts";
import type { Vec3 } from "../../engine/palette.ts";
import type { Camera } from "../../engine/types.ts";
import { lightOn } from "../../engine/types.ts";
import { round } from "../frames.ts";
import { luminance } from "../image.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, json, lightBack, MIN_SET_PX, restore, surroundLight, type Ctx, type LawMaterial, type LawPart, type LawResult, type LightInfo, lawSchemeReading } from "./ctx.ts";
import { linearReadError } from "./headroom.ts";
import { brightCentroid, highlightVerdict, specularCentroid, type HighlightReading } from "./highlight-verdict.ts";
import { frameRay, frameToPage, lawCamera, type LawView } from "./view.ts";
import type { ThresholdName } from "../threshold.ts";

/** Why (a) does not read the dome while a lamp's halo is on (header): the halo is light in the dome that is not the sky's. */
export const DOME_HALO = "a lamp's halo lights the dome";

/**
 * Which lights the law treats how (header), by index into `lights`, the sky at `sky`. `others`: (b)'s, every light that
 * is on, has a numeric level and puts no light into the dome (not the sky, not `dome`, not `inAir`). `suns`: the `dome`
 * lights that are on, (c)'s. `halos`: the `inAir` lights that are on, whose light in the dome makes (a)'s dome partial.
 */
export function skyRoles(lights: readonly LightInfo[], sky: number): { others: number[]; suns: number[]; halos: number[] } {
  return {
    others: lights.flatMap((l, i) => (i !== sky && !l.dome && !l.inAir && lightOn(l) && typeof l.props["level"] === "number" ? [i] : [])),
    suns: lights.flatMap((l, i) => (l.dome && lightOn(l) ? [i] : [])),
    halos: lights.flatMap((l, i) => (l.inAir && lightOn(l) ? [i] : [])),
  };
}

/** The margin (builder), px, the dome's pixels keep from the horizon: two pixels, so the GPU's float rounding of a ray at the horizon cannot put a sheet pixel into the dome. */
export const SKY_MARGIN = 2;

/** The three patches the law reads, in the order its line names them. */
export const SKY_PATCHES = ["dome", "matte", "pool"] as const;
export type SkyPatchName = (typeof SKY_PATCHES)[number];

/** One patch's reading for (a): how many pixels, the sum of its quantity at L, and its departure from double; or why it is not read. */
/** `notApplicable`: the page has no slot of that kind (no non-mirroring material, so no matte), which leaves the verdict as it was. */
export type SkyPatch = { notRead: string } | { notApplicable: string } | { px: number; at1: number; departure: number };

/** The sky law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type SkyReading =
  | { notRead: string }
  | { broken: string }
  | {
      sky: number;
      level: number;
      patches: Record<SkyPatchName, SkyPatch>;
      /** (b): the lights changed and the dome's change at twice their levels and at level 0; or why it is not read. */
      others: { notRead: string } | { notApplicable: string } | { lights: number[]; doubled: number; off: number };
      /** (c): the sun's disc and highlight at its two test positions; or why it is not read, or not judged (no sun). */
      sun: SunPart;
    };

/** (c) at one test position: where sunDiscPixel puts the disc's centre, the disc's centroid in the linear read, how far apart they are (px), and the disc's pixels. */
export type SunPlace = { at: [number, number]; centroid: [number, number]; off: number; px: number };

/** (c)'s reading: not judged on a page with no light that emits into the dome; not read, with why; or the two places and the strip's highlight. */
export type SunPart = { notJudged: string } | { notRead: string } | { light: number; places: [SunPlace, SunPlace]; /** The swing (degrees) of test position 1; under SUN_SWING it was shrunk to keep the disc in view. */ swing?: number; highlight: HighlightReading | { notApplicable: string } };

/**
 * Whether the sun's strip has nothing to be read on: no material on the page declares the highlight law (an all-water
 * sea until `materials.water` declares it). The disc's place is still read; the strip's highlight is then not applicable.
 */
export const noStrip = (mats: readonly LawMaterial[]): string | null =>
  mats.some((m) => m.laws.includes("highlight")) ? null : "no material on the page declares the highlight law, so the sun's highlight has no strip to be read on";

/** The limits: (a) `relight.skyScale`, (b) `relight.skyOthers`, (c) `relight.sunPlace` (px), and the highlight law's `relight.highlightShift` and `relight.brightShift`. */
export type SkyLimits = { scale: number; others: number; place: number; shift: number; bright: number };

const WORD = { pass: "pass", fail: "FAIL", partial: "PARTIAL" } as const;
const WHAT: Record<SkyPatchName, string> = {
  dome: "the dome (the rays that miss the plane)",
  matte: "the matte's fill alone (the sky at mirror 0 less the sky at fill 0, mirror 0)",
  pool: "the pool's reflection alone (the sky at fill 0 less the sky at fill 0, mirror 0)",
};

/** (b)'s reading: the worse of the two changes. */
const othersOf = (o: { doubled: number; off: number }) => Math.max(o.doubled, o.off);

/** The measured keys of a reading (none when it was not read). */
export function skyMeasured(r: SkyReading): Record<string, number> {
  if ("notRead" in r || "broken" in r) return {};
  const m: Record<string, number> = {};
  const read = SKY_PATCHES.flatMap((n) => {
    const p = r.patches[n];
    if ("notRead" in p || "notApplicable" in p) return [];
    m[`sky.${n}`] = p.departure;
    m[`sky.${n}Px`] = p.px;
    return [p.departure];
  });
  if (read.length) m["sky.scale"] = Math.max(...read);
  if (!("notRead" in r.others) && !("notApplicable" in r.others)) m["sky.others"] = othersOf(r.others);
  if ("places" in r.sun) {
    m["sky.sunPlace"] = Math.max(r.sun.places[0].off, r.sun.places[1].off);
    m["sky.sunPx"] = Math.min(r.sun.places[0].px, r.sun.places[1].px);
    // The strip's highlight shifts, as highlightVerdict measures them (no limit in use).
    if (!("notApplicable" in r.sun.highlight)) {
      const hm = highlightVerdict(r.sun.highlight, 0, 0).measured;
      if (hm["highlight.shift"] !== undefined) m["sky.sunShift"] = hm["highlight.shift"];
      if (hm["highlight.brightShift"] !== undefined) m["sky.sunBright"] = hm["highlight.brightShift"];
    }
  }
  return m;
}

/** The sky law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export function skyVerdict(r: SkyReading, lim: SkyLimits): LawResult {
  if ("broken" in r) return { status: "fail", line: `sky FAIL (the linear read throws: ${r.broken})`, measured: {} };
  if ("notRead" in r) return { status: "partial", line: `sky PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  // (a), one part per patch.
  for (const n of SKY_PATCHES) {
    const p = r.patches[n];
    if ("notApplicable" in p) {
      parts.push({ tag: "a", status: "skip", text: `${n}: not applicable: ${p.notApplicable}` });
      continue;
    }
    if ("notRead" in p) {
      parts.push({ tag: "a", status: "partial", text: `${n}: ${p.notRead}` });
      continue;
    }
    const t = `doubling the sky's level (${round(r.level, 3)} to ${round(2 * r.level, 3)}) moves ${WHAT[n]} over ${p.px} px from double by ${round(p.departure, 6)} of it`;
    parts.push(p.departure < lim.scale ? { tag: "a", status: "pass", text: `${t}, under ${lim.scale}` } : { tag: "a", status: "fail", text: `${n} does not scale with the sky: ${t}, not under ${lim.scale}` });
  }
  // (b)
  if ("notApplicable" in r.others) parts.push({ tag: "b", status: "skip", text: `not applicable: ${r.others.notApplicable}` });
  else if ("notRead" in r.others) parts.push({ tag: "b", status: "partial", text: r.others.notRead });
  else {
    const o = r.others;
    const t = `with lights ${o.lights.join(", ")} at twice their levels the dome changes by ${round(o.doubled, 6)} of its light, and with them at level 0 by ${round(o.off, 6)}`;
    parts.push(
      othersOf(o) < lim.others
        ? { tag: "b", status: "pass", text: `${t}, under ${lim.others}` }
        : { tag: "b", status: "fail", text: `the visible sky follows the page's other lights: ${t}, not under ${lim.others}` },
    );
  }
  // (c): not judged with no sun; else the disc's place at both positions, and the strip's highlight by highlightVerdict.
  const measured = skyMeasured(r);
  const sun = r.sun;
  if ("notJudged" in sun) parts.push({ tag: "c", status: "skip", text: `not judged: ${sun.notJudged}` });
  else if ("notRead" in sun) parts.push({ tag: "c", status: "partial", text: sun.notRead });
  else {
    const [p0, p1] = sun.places;
    const off = Math.max(p0.off, p1.off);
    const where = (p: SunPlace) => `(${round(p.centroid[0], 1)}, ${round(p.centroid[1], 1)}) over ${p.px} px against sunDiscPixel (${round(p.at[0], 1)}, ${round(p.at[1], 1)})`;
    const t = `light ${sun.light}'s disc sits at ${where(p0)} at test position 0 and at ${where(p1)} at test position 1: at worst ${round(off, 2)} px off${sun.swing === undefined ? "" : `; key B: swung ${sun.swing} degrees to keep the sun in view`}`;
    parts.push(off <= lim.place ? { tag: "c", status: "pass", text: `${t}, within ${lim.place}` } : { tag: "c", status: "fail", text: `the sun's disc is not where its light is: ${t}, not within ${lim.place}` });
    if ("notApplicable" in sun.highlight) parts.push({ tag: "c", status: "skip", text: `on the strip: not applicable: ${sun.highlight.notApplicable}`, strip: true });
    else {
      const hv = highlightVerdict(sun.highlight, lim.shift, lim.bright);
      parts.push({ tag: "c", status: hv.status === "skip" ? "partial" : hv.status, text: `on the strip, toward the glint the mirrored direction places: ${hv.line}` });
    }
  }
  return lawVerdict("sky", parts, measured, { a: ["skyScale"], b: ["skyOthers"], c: ["sunPlace", "highlightShift", "brightShift"] });
}

/**
 * The highlight law's verdict under a perspective camera: the sky law's part (c) (the sun's disc and the highlight on its
 * strip, read toward the glint the mirrored direction places), when the sky law was read in the same relight run. The
 * worst judged (c) part wins (fail over partial over pass). Null (the highlight law stays partial, as under any camera
 * before) when the sky law was not read, or judged no (c): no dome light on the page, so the sky law has no sun to read.
 */
export function highlightFromSky(skyResult: LawResult | undefined): LawResult | null {
  const c = (skyResult?.parts ?? []).filter((p) => p.tag === "c" && p.status !== "skip");
  // The strip read nothing (no material declares the highlight law): the disc's place is not a highlight, so a pass or a
  // partial becomes partial, naming it; a fail in the disc's place stays a fail.
  const noStripRead = (skyResult?.parts ?? []).find((p) => p.strip && p.status === "skip");
  if (!c.length && !noStripRead) return null;
  const status = c.some((p) => p.status === "fail") ? "fail" : noStripRead || c.some((p) => p.status === "partial") ? "partial" : "pass";
  if (noStripRead) c.push({ ...noStripRead, status: "partial" });
  const word = { pass: "pass", fail: "FAIL", partial: "PARTIAL" }[status];
  return { status, line: `highlight ${word} (judged by sky (c): ${c.map((p) => `${p.status === "pass" ? "" : `${WORD[p.status as "fail" | "partial"]}: `}${p.text}`).join("; ")})`, measured: {} };
}

/** The linear read over the whole frame as per-pixel luminance (the harness's `linearLuminance`), rows top down. */
const linearY = async (c: Ctx): Promise<{ w: number; h: number; y: Float32Array }> => {
  const [w, h] = await c.h.hook<[number, number]>("[innerWidth, innerHeight]");
  return c.h.linearLuminance(0, 0, w, h);
};

/** (a) on one patch: sum |X2 - 2 X1| over sum 2 X1, X = a - b per pixel (b absent: X = a). Null when X1 sums to 0 or under. */
export function departure(set: Int32Array, a1: ArrayLike<number>, a2: ArrayLike<number>, b1?: ArrayLike<number>, b2?: ArrayLike<number>): { at1: number; departure: number } | null {
  let off = 0;
  let at1 = 0;
  for (const p of set) {
    const x1 = a1[p]! - (b1 ? b1[p]! : 0);
    const x2 = a2[p]! - (b2 ? b2[p]! : 0);
    off += Math.abs(x2 - 2 * x1);
    at1 += x1;
  }
  return at1 > 0 ? { at1, departure: off / (2 * at1) } : null;
}

/** (b) on the dome: sum |Y' - Y| over sum Y. */
export function change(set: Int32Array, base: ArrayLike<number>, moved: ArrayLike<number>): number {
  let d = 0;
  let s = 0;
  for (const p of set) {
    d += Math.abs(moved[p]! - base[p]!);
    s += base[p]!;
  }
  return s > 0 ? d / s : Infinity;
}

/** The three patches' pixels from the camera and the sheet's grid (header). */
function patchesOf(v: LawView, grid: { slot: number[]; ink: number[]; coverage: number[]; w: number; h: number }, full: number, water: number): Record<SkyPatchName, Int32Array> {
  const misses = (x: number, y: number) => frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]) === null;
  const m = SKY_MARGIN;
  const dome: number[] = [];
  const matte: number[] = [];
  const pool: number[] = [];
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const at = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
      const p = y * v.w + x;
      if (!at) {
        if (misses(x - m, y - m) && misses(x + m, y - m) && misses(x - m, y + m) && misses(x + m, y + m)) dome.push(p);
        continue;
      }
      const tx = Math.floor(at[0] * grid.w);
      const ty = Math.floor(at[1] * grid.h);
      if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) continue;
      const t = ty * grid.w + tx;
      if (!isBare(grid, t, full)) continue;
      (Math.round(grid.slot[t]!) === water ? pool : matte).push(p);
    }
  return { dome: Int32Array.from(dome), matte: Int32Array.from(matte), pool: Int32Array.from(pool) };
}

type Grid = { slot: number[]; ink: number[]; coverage: number[]; w: number; h: number };
const unit = (v: readonly number[]): Vec3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};

/**
 * (b)'s dome: the dome's pixels outside every dome light's disc and glow. Why: a sun's disc and glow are its own light
 * in the dome, not the sky's, and part (c) reads them; (b) asks whether the dome follows the lights that do not emit
 * into it, and a disc 1024 times the light on a face square to the sun would swamp the sum of Y that (b) divides by.
 * Each sun's cap is centred on sunDiscPixel's point (the direction `dir` seen from the eye) with the glow's stated
 * radius (lights/sun.ts SUN_GLOW.radius: past it the glow is exactly 0; the disc's own radius when that is wider).
 * Under a perspective camera that cap is not a circle of fixed px, so each pixel's ray is tested against its cone: a
 * pixel is kept when the angle from its ray to `dir` is over the radius.
 */
export function outsideSuns(v: LawView, set: Int32Array, suns: readonly { dir: readonly number[]; radius: number }[]): Int32Array {
  if (!suns.length) return set;
  const caps = suns.map((u) => ({ l: unit(u.dir), cos: Math.cos((u.radius * Math.PI) / 180) }));
  return set.filter((p) => {
    const r = frameRay(v, [((p % v.w) + 0.5) / v.w, (Math.floor(p / v.w) + 0.5) / v.h]);
    if (!r) return true;
    return caps.every((c) => r.dir[0] * c.l[0] + r.dir[1] * c.l[1] + r.dir[2] * c.l[2] < c.cos);
  });
}

/** The key's second test position swings its `dir` this many degrees about the view axis (lights/basic.ts). */
export const SUN_SWING = 60;
/** The step the swing search shrinks by, in degrees. */
export const SWING_STEP = 0.5;

/** Points taken round the disc's rim to test it against the frame. */
const RIM_POINTS = 32;

/** Whether the whole disc (radius `disc` degrees about `dir`) lies in the frame: its centre and RIM_POINTS rim points all do. */
export function discInFrame(camera: Camera, dir: Vec3, disc: number, view: { w: number; h: number }): boolean {
  const inside = (d: Vec3) => {
    const at = sunDiscPixel(camera, d, view);
    return !!at && at[0] >= 0 && at[0] <= view.w && at[1] >= 0 && at[1] <= view.h;
  };
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  const c: Vec3 = [dir[0] / len, dir[1] / len, dir[2] / len];
  if (!inside(c)) return false;
  // Two unit vectors square to c: the rim is cos(disc) c + sin(disc) (cos(a) e1 + sin(a) e2).
  const ref: Vec3 = Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const x = [c[1] * ref[2] - c[2] * ref[1], c[2] * ref[0] - c[0] * ref[2], c[0] * ref[1] - c[1] * ref[0]];
  const xl = Math.hypot(x[0]!, x[1]!, x[2]!);
  const e1: Vec3 = [x[0]! / xl, x[1]! / xl, x[2]! / xl];
  const e2: Vec3 = [c[1] * e1[2] - c[2] * e1[1], c[2] * e1[0] - c[0] * e1[2], c[0] * e1[1] - c[1] * e1[0]];
  const r = (disc * Math.PI) / 180;
  for (let k = 0; k < RIM_POINTS; k++) {
    const a = (2 * Math.PI * k) / RIM_POINTS;
    const q: Vec3 = [0, 1, 2].map((i) => Math.cos(r) * c[i]! + Math.sin(r) * (Math.cos(a) * e1[i]! + Math.sin(a) * e2[i]!)) as Vec3;
    if (!inside(q)) return false;
  }
  return true;
}

/**
 * The swing for a sun's second test position (owner's rule, Decision 7: the largest swing up to 60 degrees that keeps
 * the disc in frame): from SUN_SWING down in SWING_STEP steps, the first at which the WHOLE disc (radius `disc`
 * degrees, its rim as well as its centre) lies inside the frame; null when none above 0 does. Fixed before any
 * reading: it depends only on the camera, the view, the declared direction and the disc's size.
 */
export function swingInView(camera: Camera, dir: Vec3, disc: number, view: { w: number; h: number }): number | null {
  for (let deg = SUN_SWING; deg > 0; deg -= SWING_STEP) if (discInFrame(camera, swingDir(dir, deg), disc, view)) return deg;
  return null;
}

/** (c) on an open page whose sun is light `i` (header): the disc's place and the strip's highlight at both test positions. */
/** Why a sun at `dir` cannot be read (it is at or below the horizon of `up`, so no disc draws), else null. */
export function sunBelowHorizon(dir: Vec3, up: Vec3, step: number): string | null {
  const d = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
  return d <= 0 ? `at test position ${step} the sun is at or below the horizon (its direction dotted with up is ${round(d, 3)}), so no disc draws and none can be read` : null;
}
async function readSun(c: Ctx, v: LawView, i: number, dome: Int32Array, grid: Grid, full: number, mats: LawMaterial[], frameY: () => Promise<Float32Array>): Promise<SunPart> {
  const glossy = mats.flatMap((m, k) => (m.laws.includes("highlight") ? [k] : []));
  const noGloss = noStrip(mats);
  const strip = new Uint8Array(v.w * v.h);
  let read = 0;
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const at = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
      if (!at) continue;
      const tx = Math.floor(at[0] * grid.w);
      const ty = Math.floor(at[1] * grid.h);
      if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) continue;
      const t = ty * grid.w + tx;
      if (isBare(grid, t, full) && glossy.includes(Math.round(grid.slot[t]!))) {
        strip[y * v.w + x] = 1;
        read++;
      }
    }
  const name = `the strip (${glossy.map((k) => `${mats[k]!.id} slot ${k}`).join(", ")})`;
  const keep = (p: number) => strip[p] === 1;
  const declared = (c.lights[i]!.props["specular"] as number | undefined) ?? 1;
  const places: SunPlace[] = [];
  const specular: ([number, number] | null)[] = [];
  const bright: ([number, number] | null)[] = [];
  const glint: number[][] = [];
  let used = SUN_SWING;
  for (const step of [0, 1] as const) {
    await c.h.hook(`__paint.moveLight(${i}, ${step})`);
    if (step === 1 && c.lights[i]!.id === "sun") {
      // Keep the swung disc in the frame: the search runs on the declared direction, before any reading.
      await c.h.hook(`__paint.moveLight(${i}, 0)`);
      const d0 = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props["dir"] as Vec3;
      const found = swingInView(v.camera, d0, (c.lights[i]!.props["disc"] as number | undefined) ?? SUN_DISC, v);
      if (found === null) return { notRead: `no swing above 0 degrees keeps the sun's whole disc in the ${v.w} x ${v.h} frame, so test position 1 cannot be read` };
      used = found;
      if (found !== SUN_SWING) await c.h.hook(`__paint.moveLight(${i}, 1, ${found})`);
      else await c.h.hook(`__paint.moveLight(${i}, 1)`);
    }
    const dir = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props["dir"] as Vec3;
    const up = await c.h.hook<Vec3>("__paint.up ? __paint.up() : [0, 0, 1]");
    const under = sunBelowHorizon(dir, up, step);
    if (under) return { notRead: under };
    const at = sunDiscPixel(v.camera, dir, v);
    if (!at || !(at[0] >= 0 && at[0] <= v.w && at[1] >= 0 && at[1] <= v.h))
      return { notRead: `at test position ${step} the sun's disc centre (sunDiscPixel) is ${at ? `at (${round(at[0], 1)}, ${round(at[1], 1)}), off the ${v.w} x ${v.h} frame` : "behind the eye"}` };
    // The sky's own glint: a flat mirror shows the sun along its direction with z (the sheet's normal) negated.
    const g = sunDiscPixel(v.camera, [dir[0], dir[1], -dir[2]], v);
    if (!g) return { notRead: `at test position ${step} the sun's mirrored direction is behind the eye, so its glint has no place on the frame` };
    const y = await frameY();
    let top = 0;
    for (const p of dome) top = Math.max(top, y[p]!);
    if (!(top > 0)) return { notRead: `the dome is black at test position ${step}, so no disc can be read` };
    let n = 0;
    let sx = 0;
    let sy = 0;
    for (const p of dome)
      if (y[p]! > top / 2) {
        n++;
        sx += (p % v.w) + 0.5;
        sy += Math.floor(p / v.w) + 0.5;
      }
    const centroid: [number, number] = [sx / n, sy / n];
    places.push({ at, centroid, off: Math.hypot(centroid[0] - at[0], centroid[1] - at[1]), px: n });
    if (noGloss) continue;
    // The highlight, as the highlight law reads it: the sun alone lights the frame, its specular on, then off.
    for (const j of c.lights.keys()) if (j !== i) await c.h.hook(`__paint.setLight(${j}, { level: 0 })`);
    const on = await c.h.shot();
    await c.h.hook(`__paint.setLight(${i}, { specular: 0 })`);
    const off = await c.h.shot();
    await c.h.hook(`__paint.setLight(${i}, { specular: ${json(declared)} })`);
    for (const j of c.lights.keys()) if (j !== i) await lightBack(c, j);
    if (on.w !== v.w || on.h !== v.h) return { notRead: `the display frame is ${on.w} x ${on.h}, not the linear read's ${v.w} x ${v.h}, so the strip's pixels cannot be matched` };
    specular.push(specularCentroid(on, off, keep));
    bright.push(brightCentroid(luminance(on), on.w, on.h, 0.01, keep));
    // shiftAlong reads a motion as (x right, y up): the glint's frame point with its y negated.
    glint.push([g[0], -g[1]]);
  }
  const pair = <T>(a: T[]) => [a[0]!, a[1]!] as [T, T];
  if (noGloss) return { light: i, places: pair(places), ...(used === SUN_SWING ? {} : { swing: used }), highlight: { notApplicable: noGloss } };
  const highlight: HighlightReading = {
    specular: pair(specular),
    bright: pair(bright),
    read,
    dir: pair(glint),
    dull: [],
    offFrame: read ? [] : [name],
    slots: [{ name, slot: glossy[0]!, specular: pair(specular), bright: pair(bright) }],
  };
  return { light: i, places: pair(places), ...(used === SUN_SWING ? {} : { swing: used }), highlight };
}

/** The sky law's reading on an open page (header). Puts every light back. */
export async function readSky(c: Ctx): Promise<SkyReading> {
  const sky = surroundLight(c);
  if (sky < 0) return { notRead: "no sky light (a surround) is on" };
  if (c.lights[sky]!.id !== "sky" && c.lights[sky]!.id !== "artistSky") return { notRead: `the surround is lights.${c.lights[sky]!.id}: the law reads lights.sky's visible dome, and a studio's visible room is not that two-colour sky` };
  const cam = await lawCamera(c);
  if (cam.kind !== "perspective") return { notRead: `the page draws through ${cam.kind === "ortho" ? "the ortho camera, where no ray misses the plane" : "a host camera"}, so there is no visible sky the law can find` };
  const level = c.lights[sky]!.props["level"];
  if (typeof level !== "number" || !(level > 0)) return { notRead: `the sky's level is ${json(level)}, not a number above 0` };
  const mats = c.mats ?? (await c.h.hook<LawMaterial[]>("__paint.materials()"));
  const water = mats.findIndex((m) => m.id === "water");
  // (b) changes the lights that put no light into the dome; a dome light (lights.sun) is (c)'s, and a halo (inAir) lights
  // the dome by design, so (a) reads the dome as partial while one is on (header).
  const { others, suns, halos } = skyRoles(c.lights, sky);
  try {
    const grid = await readSheet(c.h);
    let size: { w: number; h: number } | null = null;
    const frame = async (props: Record<string, unknown> | null): Promise<Float32Array> => {
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      if (props) await c.h.hook(`__paint.setLight(${sky}, ${json(props)})`);
      const lin = await linearY(c);
      size ??= { w: lin.w, h: lin.h };
      return lin.y;
    };
    const at = async (lv: number) => ({
      whole: await frame(lv === level ? null : { level: lv }),
      noMirror: await frame({ level: lv, mirror: 0 }),
      noFill: await frame({ level: lv, fill: 0 }),
      neither: await frame({ level: lv, fill: 0, mirror: 0 }),
    });
    let f1: Awaited<ReturnType<typeof at>>;
    let f2: Awaited<ReturnType<typeof at>>;
    try {
      f1 = await at(level);
      f2 = await at(2 * level);
    } catch (e) {
      return linearReadError(e);
    }
    await c.h.hook(`__paint.setLight(${sky}, null)`);
    const v: LawView = { camera: cam, w: size!.w, h: size!.h };
    const all = patchesOf(v, grid, c.th("relight.fullCoverage"), water);
    // (a) and (b) read the dome outside every sun's disc and glow (outsideSuns): the sun's light in the dome does not
    // double with the sky and does not follow the other lights, and it is (c)'s to read. With no sun it is the dome itself.
    const sets = { ...all, dome: outsideSuns(v, all.dome, suns.map((k) => ({ dir: c.lights[k]!.props["dir"] as number[], radius: Math.max((c.lights[k]!.props["disc"] as number | undefined) ?? SUN_DISC, SUN_GLOW.radius) }))) };
    const patch = (n: SkyPatchName, d: { at1: number; departure: number } | null, none: string): SkyPatch => {
      const set = sets[n];
      if (n === "matte" && !mats.some((m) => m.id !== "water")) return { notApplicable: "the page has no material that mirrors nothing (every slot is materials.water), so it has no matte" };
      if (set.length < MIN_SET_PX) return { notRead: `${set.length} px, under ${MIN_SET_PX}${none ? ` (${none})` : ""}` };
      if (!d) return { notRead: `the sky adds no light to its ${set.length} px, so its doubling cannot be read` };
      return { px: set.length, ...d };
    };
    const patches: Record<SkyPatchName, SkyPatch> = {
      dome: halos.length
        ? { notRead: `${DOME_HALO} (light${halos.length > 1 ? "s" : ""} ${halos.join(", ")}), and no page yet tests the sky with a halo` }
        : patch("dome", departure(sets.dome, f1.whole, f2.whole), "the frame shows little or no sky above the horizon outside the suns' discs and glows"),
      matte: patch("matte", departure(sets.matte, f1.noMirror, f2.noMirror, f1.neither, f2.neither), "fully covered sheet with no ink on a slot that mirrors nothing"),
      pool: patch("pool", departure(sets.pool, f1.noFill, f2.noFill, f1.neither, f2.neither), water < 0 ? "no material mirrors the sky (materials.water)" : "fully covered water with no ink"),
    };
    // (b): the other lights at twice their levels, then at 0, against the whole frame as declared (f1.whole).
    let otherReading: Extract<SkyReading, { others: unknown }>["others"];
    if (!others.length) otherReading = { notApplicable: suns.length ? "the page has no light but the sky and its suns that is on, so no light that does not emit into the dome can be changed" : "the page has no light but the sky that is on, so no other light can be changed" };
    else if (sets.dome.length < MIN_SET_PX) otherReading = { notRead: `the dome holds ${sets.dome.length} px outside the suns' discs and glows, under ${MIN_SET_PX}` };
    else {
      const moved = async (f: number) => {
        for (const i of others) await c.h.hook(`__paint.setLight(${i}, ${json({ level: f * (c.lights[i]!.props["level"] as number) })})`);
        const y = await frame(null);
        for (const i of others) await c.h.hook(`__paint.setLight(${i}, null)`);
        return y;
      };
      try {
        const doubled = change(sets.dome, f1.whole, await moved(2));
        const off = change(sets.dome, f1.whole, await moved(0));
        otherReading = { lights: others, doubled, off };
      } catch (e) {
        return linearReadError(e);
      }
    }
    // (c): the first sun that is on; with none, not judged.
    let sunPart: SunPart;
    if (!suns.length) sunPart = { notJudged: "no light on the page emits into the dome (lights.sun)" };
    else if (all.dome.length < MIN_SET_PX) sunPart = { notRead: `the dome holds ${all.dome.length} px, under ${MIN_SET_PX}` };
    else {
      try {
        sunPart = await readSun(c, v, suns[0]!, all.dome, grid, c.th("relight.fullCoverage"), mats, () => frame(null));
      } catch (e) {
        return linearReadError(e);
      }
    }
    return { sky, level, patches, others: otherReading, sun: sunPart };
  } finally {
    await restore(c);
  }
}

/** The sky law's limits from the thresholds. */
export const skyLimits = (th: (n: ThresholdName) => number): SkyLimits => ({
  scale: th("relight.skyScale"),
  others: th("relight.skyOthers"),
  place: th("relight.sunPlace"),
  shift: th("relight.highlightShift"),
  bright: th("relight.brightShift"),
});

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function sky(c: Ctx): Promise<LawResult> {
  return skyVerdict(await readSky(c), skyLimits(c.th));
}

/** The sky law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function skySchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<SkyReading> {
  return lawSchemeReading("sky", target, opts, scheme, readSky);
}
