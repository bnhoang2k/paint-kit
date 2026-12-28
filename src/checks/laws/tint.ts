// The tint law: a glow or an ember tints what is near it, and nothing far from it.
//
// - tint: on each light that declares tint in its turn (a glow, or an ember read by its `region`: Light.region), inside 0.6 x its radius, the mean OKLab hue with the glow on must be nearer the
//   glow's hue (its ramp positions, from the page's tokens; partial when a token is unset) than with it off, and the chroma must rise. Beyond
//   1.2 x its radius the frames must match: mean absolute difference within `relight.ambientBand`. With under
//   MIN_SET_PX pixels beyond 1.2 x the radius (a circle that holds a front across the whole frame) the law is partial: it
//   cannot judge the fade; with that few inside, it cannot judge the tint.
import { emberColour } from "../../engine/lights/ember.ts";
import { pageToSheet } from "../../engine/lights/lamp.ts";
import { buildRamp, linearToOklch, rampAt } from "../../engine/palette.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { srgbToOklab } from "../image.ts";
import { type Ctx, type LawResult, type LightInfo, MIN_SET_PX, shot, tintLight, tokenColours, unsetLine } from "./ctx.ts";
import { frameToPage, hostVerdict, lawCamera, type LawView } from "./view.ts";

// The highlight law's verdict and centroids live in src/checks/laws/highlight-verdict.ts (re-exported here).

const hueOf = (a: number, b: number) => {
  const d = (Math.atan2(b, a) * 180) / Math.PI;
  return d < 0 ? d + 360 : d;
};

export const hueDistance = (p: number, q: number) => {
  const d = Math.abs(p - q) % 360;
  return d > 180 ? 360 - d : d;
};

/** The CPU twin of the GLSL `ramp(t)`: t 0..1 walks the 5 stops, mixed in OKLab. */
/**
 * A tinting light's own hue as an OKLab (a, b) direction: the mean of its colours, a glow's ramp positions or an ember's
 * heat colours (edge and core) pulled to the ramp, built from the page's palette tokens. `unset` names tokens the page
 * leaves unset (the hue is then unknown). Shared by the tint law and the burn law's (c).
 */
export async function lightAb(c: Ctx, info: LightInfo): Promise<{ ab: [number, number] } | { unset: string[] }> {
  const tok = await tokenColours(c);
  if ("unset" in tok) return tok;
  const [ground, ink, ...accents] = tok.colours;
  const ramp = buildRamp(ground!, ink!, accents);
  const hues = info.props.hues as "accents" | number[];
  const colours =
    info.id === "ember"
      ? (info.props.kelvin as number[]).map((k) => emberColour(k, ramp, info.props.pull as number))
      : (hues === "accents" ? [0.25, 0.5, 0.75] : hues).map((t) => rampAt(ramp, t));
  let ga = 0;
  let gb = 0;
  for (const col of colours) {
    const [, C, hue] = linearToOklch(col);
    ga += (C * Math.cos((hue * Math.PI) / 180)) / colours.length;
    gb += (C * Math.sin((hue * Math.PI) / 180)) / colours.length;
  }
  return { ab: [ga, gb] };
}

/**
 * Under a camera, each frame pixel's distance on the sheet's plane from the page point `at`, short-side units (the
 * tint law's region): the page point the pixel's centre shows (view.ts `frameToPage`), both taken to the sheet's frame.
 * NaN where the pixel's ray misses the plane.
 */
export function tintDistances(v: LawView, at: [number, number]): Float32Array {
  const a = v.w / v.h;
  const C = pageToSheet([at[0], at[1], 0], a);
  const d = new Float32Array(v.w * v.h);
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const q = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
      if (!q) {
        d[y * v.w + x] = NaN;
        continue;
      }
      const P = pageToSheet([q[0], q[1], 0], a);
      d[y * v.w + x] = Math.hypot(P[0] - C[0], P[1] - C[1]);
    }
  return d;
}

export async function tint(c: Ctx): Promise<LawResult> {
  // The light that declares tint, whose turn it is: a glow on the front (a glow behind the sheet declares transmit instead), or an
  // ember. A light that gives a `region` (Light.region: an ember lights a band along its front) is read by that circle,
  // as `__paint.lights()` reports it at the frozen time; a glow by its `at` and `radius`.
  const i = tintLight(c);
  if (i < 0) return { status: "partial", line: "tint PARTIAL (no glow light)", measured: {} };
  const info = c.lights[i]!;
  const g = { ...(info.props as { at: [number, number]; radius: number; hues: "accents" | number[] }), ...info.region };
  const hue = await lightAb(c, info);
  if ("unset" in hue) return { status: "partial", line: `tint PARTIAL (${unsetLine(hue.unset)}, so the glow's hue is unknown)`, measured: {} };
  const glowHue = hueOf(hue.ab[0], hue.ab[1]);
  const cam = await lawCamera(c);
  if (cam.kind === "host") return hostVerdict("tint", cam)!;

  const on = await shot(c);
  await c.h.hook(`__paint.setLight(${i}, { level: 0 })`);
  const off = await shot(c);
  const side = Math.min(on.w, on.h);
  const cx = g.at[0] * on.w;
  const cy = g.at[1] * on.h;
  // A pixel's distance from the glow's centre on the sheet, short-side units. Ortho: in the frame, as it always was.
  // A camera (Task 23): the sheet point the pixel shows (view.ts `frameToPage`) from the centre; NaN where the ray
  // misses the plane, so the pixel is in neither region.
  const tinted = cam.kind === "ortho" ? null : tintDistances({ camera: cam, w: on.w, h: on.h }, g.at);
  const dist = tinted ? (p: number) => tinted[p]! : (p: number) => Math.hypot((p % on.w) + 0.5 - cx, Math.floor(p / on.w) + 0.5 - cy) / side;
  const mean = (fr: Rgba) => {
    let a = 0;
    let b = 0;
    let n = 0;
    for (let p = 0; p < fr.w * fr.h; p++) {
      if (!(dist(p) < 0.6 * g.radius)) continue;
      const [, aa, bb] = srgbToOklab(fr.data[p * 4]!, fr.data[p * 4 + 1]!, fr.data[p * 4 + 2]!);
      a += aa;
      b += bb;
      n++;
    }
    return { C: Math.hypot(a / n, b / n), h: hueOf(a / n, b / n), n };
  };
  const mOn = mean(on);
  const mOff = mean(off);
  if (mOn.n < MIN_SET_PX) return { status: "partial", line: `tint PARTIAL (${mOn.n} px of the frame lie inside 0.6 x its radius ${round(g.radius, 3)}, under ${MIN_SET_PX}, so its tint cannot be judged)`, measured: {} };
  let s = 0;
  let n = 0;
  for (let p = 0; p < on.w * on.h; p++) {
    if (!(dist(p) > 1.2 * g.radius)) continue;
    for (let k = 0; k < 3; k++) s += Math.abs(on.data[p * 4 + k]! - off.data[p * 4 + k]!);
    n++;
  }
  // Too few pixels beyond 1.2 x the radius (a circle holding a front across the whole frame): "nothing beyond" cannot be
  // judged, so the law is partial there, never a pass by default.
  const empty = n < MIN_SET_PX;
  const beyondDiff = empty ? 0 : s / (n * 3 * 255);
  const hueGain = hueDistance(mOff.h, glowHue) - hueDistance(mOn.h, glowHue);
  const chromaGain = mOn.C - mOff.C;
  const measured: Record<string, number> = { "tint.hueGain": hueGain, "tint.chromaGain": chromaGain, ...(empty ? {} : { "tint.beyondDiff": beyondDiff }) };
  const band = c.th("relight.ambientBand");
  const inside = `inside, hue ${round(mOff.h, 1)} -> ${round(mOn.h, 1)} toward the glow's ${round(glowHue, 1)}, chroma ${round(mOff.C)} -> ${round(mOn.C)}`;
  const facts = empty ? `${inside}; ${n ? `only ${n} px lie` : "no pixel lies"} beyond 1.2 x radius` : `${inside}; beyond 1.2 x radius the frames differ by ${round(beyondDiff, 5)}`;
  const problems: string[] = [];
  if (!(hueGain > 0)) problems.push("the glow does not move the hue toward its own");
  if (!(chromaGain > 0)) problems.push("the glow does not raise the chroma");
  if (beyondDiff > band) problems.push(`beyond its radius the glow still changes the frame by ${round(beyondDiff, 5)}, over ${band}`);
  if (problems.length) return { status: "fail", line: `tint FAIL (${problems.join("; ")}; ${facts})`, measured };
  if (empty) return { status: "partial", line: `tint PARTIAL (${n ? `only ${n} px` : "nothing"} beyond 1.2 x its radius ${round(g.radius, 3)} to read, so the fade cannot be judged; ${inside})`, measured };
  return onlyMeasured("tint", { status: "pass", line: `tint pass (${facts})`, measured }, measured);
}
