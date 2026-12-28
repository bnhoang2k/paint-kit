// The transmit law: glass passes the light behind it. Paper that passes light is judged in transmit-paper.ts.
//
// - transmit: on every light behind the sheet (a light whose props say `behind: true`; none fails the law, as the
//   glass is then lit from the front only). Until the checks-scope round (2026-11-15) it read only the first light
//   behind, so a second light behind (bar 06's wash) counted as "not from behind" in (a), and a second light behind
//   that spilled or stood still went unread in (c) and (b). "The glass" is the pixels whose sheet slot is a material
//   declaring the law, with coverage above 0 (frame pixels map to sheet texels as for highlight). Four conditions,
//   all required:
//   (a) lit mainly from behind: with every light as declared, over the brightest 5% (by linear luminance) of the
//   fully covered glass pixels (coverage at least `relight.fullCoverage`), the lights behind's share of their light,
//   (on - off) / on in linear luminance with EVERY light behind at level 0 together for "off", averaged, must be at
//   least `relight.transmitShare`. Their joint contribution, not the strongest one's: the law asks whether the
//   glass is lit mainly from behind, and every light behind is behind. Turned off together, not summed one by one:
//   the finish's shoulder is not additive, so two lights that each clip a tile alone would each read a share near 0.
//   A glass that ignores the light behind and is lit from the front reads 0 (glass-front-lit).
//   (b) the glow moves, for each light behind in turn: every other light at level 0, that light is moved between its
//   test positions, and the brightest 5% of the glass pixels by its gain (linear luminance on minus off) at the two
//   positions must overlap (intersection over union) under `relight.transmitOverlap`. Each light, not the first: a
//   light behind whose glow stands still is the fault whichever slot it sits in (glass-glow-static-second). It is
//   read below the knee, as the caustic is: the light is halved from its declared level (at most TRANSMIT_DIMS times)
//   until no fully covered glass pixel reaches KNEE_8BIT (an edge pixel mixes in the ground, which on a light page is
//   over the knee unlit), since clipped tiles tie at white and their set cannot show where the light went. A glow
//   drawn at a fixed place lights the same pixels at both (glass-glow-static); one that adds nothing to the glass
//   fails. `transmit.overlap` and `transmit.level` are the worst over the lights (largest overlap, lowest level);
//   each light's are `transmit.overlap.<i>` and `transmit.level.<i>`.
//   (c) the ground stays unlit: with every light as declared, then every light behind at level 0 together, the
//   pixels outside the glass (coverage 0, or another material's slot) must change by at most `relight.ambientBand`
//   (mean absolute 8-bit difference, 0..1), as the tint law's "beyond the radius". The mean is taken for each light
//   behind inside its OWN radius of its centre (the whole frame when it has no `at` and `radius`; a moving glow's
//   `at` is its centre at the frozen time, as `__paint.lights()` reports it), and the largest decides. Per light,
//   not over the union of the circles (checks fix round 1, 2026-11-15; the checks-scope round's union let a wide
//   light's circle dilute a small light's spill: glass-spill-small passed it at 0.00475). With one light behind this
//   is the law as it was. The engine routes a light behind only through materials that pass it, so this reads 0 on
//   an honest page; a surface between the tiles that passes the light (glass-spill; glass-spill-second, where only
//   the second light's radius holds it; glass-spill-small, where only the first, small light's does) does not.
//   `transmit.outside` is the largest; each light's is `transmit.outside.<i>`.
//   (d) the tiles vary (checks fix round 2, 2026-11-15, the owner's ruling "Add a tile-variation rule now": lit glass
//   tiles must vary in brightness, some blown to white and others dimmer). The tiles are the 4-connected components
//   of the fully covered glass pixels that do not touch the frame's border and hold the 9 x 9 patch about their
//   centroid (`tileFaces`). Each tile has two faces over that patch, so rims and grain do not decide it: its luma
//   face, the mean encoded Rec. 709 luma (the bar 06 report's method), and its white face, the mean of each pixel's
//   dimmest channel (encoded, 0..1): white is every channel at white. Not the brightest channel, as the knee tests
//   here read a pixel: that reads "clipped", and a pale tinted tile clips its main channel under a wash alone
//   (glimmer-no-swell-drift reads 0.991 to 0.995 on it, bar 06 0.993 to 0.995; checks fix round 3, correction 1).
//   Coloured glass blown only in its main channel therefore fails (d1), as the ruling says "white". With n tiles, top the brightest luma
//   face and low the lower-quartile luma face (dimmest first, index floor(0.25 (n - 1))): (d1) some tile is blown to
//   white, its white face at least TILE_WHITE (252 / 255, within 3 levels of 255; why at the constant), and (d2)
//   top - low is at least `relight.tileSpread`. The lower quartile, not the median (the reference's own tile median
//   is 1.000 at one frame) nor the dimmest (one odd tile would pass a flat page): at least a quarter of the tiles
//   clearly dimmer. (d) is read at TILE_MOMENTS (t = 1, 2, 3), each on the frame at the declared lights and the glass
//   read at that time, and passes when one moment meets (d1) and (d2) together; one moment's white tile is never
//   paired with another moment's spread (checks fix round 3, review-checks-fix2 Minor 4: a drifting swell between
//   tiles at t = 2 is over one a second later). Under MIN_TILES (5) tiles at a moment, that moment cannot judge, as
//   the lower quartile is then the dimmest; when no moment reads 5 tiles the law is partial, named "too few tiles
//   to judge variation", never a pass (checks fix round 3, review-checks-fix2 I2: a mosaic whose joints are fully
//   covered reads as one tile). Faults: glimmer-flat-bright-drift (flat, drifting; passed every check on 8b6c77c),
//   glimmer-no-swell-drift (bar 06 with no swell: varied, but no tile reaches white; passed (d) on 799f2f2, when (d1)
//   was the knee, 231). `transmit.tiles`, `.tileWhite`, `.tileTop`, `.tileLow`, `.tileSpread` and `.tileT` are the
//   deciding moment's (the one that meets (d), else the nearest to it); `transmit.<key>.t<t>` each moment's.
//   Measured too: transmit.peak, the brightest glass pixel's encoded luminance at the declared levels (0..1): a
//   strongly backlit tile reaches near-white through the finish's shoulder, not through a colour literal.
//   This is the glass branch. Paper that passes light (a slot `__paint.materials()` reports `transmit: true` for, that
//   does not declare the law) has its own branch, src/checks/laws/transmit-paper.ts (Phase 4 Task 9); `transmit`
//   below picks the branch by the page's materials.
import { lumAt } from "../../engine/colour.ts";
import { worst } from "../combine.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { type Ctx, json, type LawMaterial, type LawResult, litBehind, materialsOf, RELIGHT_T, restore, shot, MIN_SET_PX } from "./ctx.ts";
import { atKnee, encLum, linLum } from "./pixels.ts";
import { overlap } from "./sample.ts";
import { readSheet, texelOf } from "./surface.ts";
import { paperSlots, transmitPaper } from "./transmit-paper.ts";

/** The transmit law's share of the glass's pixels read as its brightest (the caustic's 5%). */
const TRANSMIT_SHARE = 0.05;

/** The most times the light behind is halved to bring the glass under the knee (to 1/256 of its level). */
const TRANSMIT_DIMS = 8;

/** Indexes of the `share` brightest kept entries of `v` (ties included), as a 0/1 mask. */
function topMask(v: Float32Array, keep: Uint8Array, share: number): Uint8Array {
  const read: number[] = [];
  for (let p = 0; p < v.length; p++) if (keep[p]) read.push(v[p]!);
  const mask = new Uint8Array(v.length);
  if (!read.length) return mask;
  const sorted = Float32Array.from(read).sort();
  const cut = sorted[Math.max(0, Math.floor(sorted.length * (1 - share)))]!;
  for (let p = 0; p < v.length; p++) if (keep[p] && v[p]! >= cut) mask[p] = 1;
  return mask;
}

/** Per-pixel linear luminance of a frame. */
const linear = (fr: Rgba): Float32Array => {
  const f = linLum(fr);
  const v = new Float32Array(fr.w * fr.h);
  for (let p = 0; p < v.length; p++) v[p] = f(p * 4);
  return v;
};

/** One light behind's reading for (b): its glowing pixels' overlap between its two test positions, read alone. */
export type TransmitMove = { light: number; overlap: number | null; gain: [number, number]; level: number; clear: boolean };

/** (c) per light behind: the ground's mean change inside that light's own radius (all lights behind off together), over `px` pixels. */
export type TransmitGround = { light: number; outside: number; px: number };

/** `glassPx`: the fully covered glass pixels (a) reads. `tiles`: (d)'s tile faces (`tileFaces`) at each moment read (TILE_MOMENTS), faces in no order. */
export type TransmitReading = { share: number | null; glassPx: number; grounds: TransmitGround[]; peak: number; moves: TransmitMove[]; tiles: TileMoment[] };

/**
 * (c)'s ground readings: for each light behind, the mean absolute 8-bit change (0..1) between `on` and `off` over the
 * pixels outside the glass inside that light's own circle (`radius` short-side units about `at`, page fractions), or
 * over the whole frame when the light has no `at` or no `radius` (a light with no place lights everywhere it can).
 */
export function transmitGrounds(on: Rgba, off: Rgba, glassPx: Uint8Array, lights: { light: number; at?: [number, number] | undefined; radius?: number | undefined }[]): TransmitGround[] {
  const W = on.w;
  const H = on.h;
  const side = Math.min(W, H);
  return lights.map(({ light, at, radius }) => {
    const near = (p: number) => !at || !radius || Math.hypot((p % W) + 0.5 - at[0] * W, Math.floor(p / W) + 0.5 - at[1] * H) / side <= radius;
    let d = 0;
    let m = 0;
    for (let p = 0; p < W * H; p++) {
      if (glassPx[p] || !near(p)) continue;
      for (let k = 0; k < 3; k++) d += Math.abs(on.data[p * 4 + k]! - off.data[p * 4 + k]!);
      m++;
    }
    return { light, outside: m ? d / (m * 3 * 255) : NaN, px: m };
  });
}

/** Side of the square patch a tile's face is read over, px: the bar 06 report's 9 x 9 tile-centre patch. */
const FACE = 9;

/**
 * (d) judges the tiles' variation at a moment only with at least this many tiles: the smallest n where the lower
 * quartile (index floor(0.25 (n - 1))) is not the dimmest tile (checks fix round 3, review-checks-fix2 I2).
 */
export const MIN_TILES = 5;

/**
 * (d1): a tile is blown to white when its white face (the mean dimmest channel: every channel) reaches 252 / 255,
 * within 3 levels of 255 (checks fix round 3, review-checks-fix2 I1, stated before measuring; the channel corrected
 * after the first measurement, header (d)). From the finish (src/engine/finish.ts,
 * knee 0.8 linear, out = k + 0.2 (1 - exp(-(c - k) / 0.2))): the shoulder's output reaches 252 at a linear input of
 * 1.2, 1.5 x the knee's, and from there a doubling of the light moves it under 3 levels: the tile has stopped
 * answering more light. The shoulder is per channel, so this is asked of every channel. 252 is OKLab L 0.991 for a
 * neutral, within half a palette.visibleMove (0.02) of white. The face is a mean over the grain (colourless, OKLab L):
 * at the default grain (0.04) a fully blown face reads 253.3 (the grain dips under 255 and clips over it), so a
 * blown tile clears 252 by 1.3 levels; a page with grain over about 0.07 cannot reach
 * it (a known limit). Not the knee (231, where the shoulder starts): bar 06's wash alone puts every tile over it
 * (glimmer-flat-white). Not derived from bar 06, glass.html or any fault.
 */
export const TILE_WHITE = 252 / 255;

/** (d) is read at these times: the check's frozen T and one second either side (checks fix round 3, Minor 4). */
export const TILE_MOMENTS = [RELIGHT_T - 1, RELIGHT_T, RELIGHT_T + 1];

/** One tile's (d) faces over its centre patch: `luma` the mean encoded Rec. 709 luma, `white` the mean dimmest channel (both 0..1). */
export type TileFace = { luma: number; white: number };

/** (d) at one moment: its time and the faces read on the frame there. */
export type TileMoment = { t: number; faces: TileFace[] };

/**
 * (d)'s tile faces on the frame `fr`: the 4-connected components of `full` (the fully covered glass pixels), each
 * read as a tile when it does not touch the frame's border and the FACE x FACE patch about its centroid (rounded)
 * lies wholly in it. Over that patch a tile's luma face is the mean encoded Rec. 709 luma and its white face the mean
 * of each pixel's dimmest channel, so the rim and the grain do not decide it. Returns one face per tile read.
 */
export function tileFaces(fr: Rgba, full: Uint8Array): TileFace[] {
  const { w, h, data } = fr;
  const label = new Int32Array(w * h).fill(-1);
  const faces: TileFace[] = [];
  const stack: number[] = [];
  const half = (FACE - 1) / 2;
  let next = 0;
  for (let p0 = 0; p0 < w * h; p0++) {
    if (!full[p0] || label[p0] !== -1) continue;
    const id = next++;
    let sx = 0;
    let sy = 0;
    let n = 0;
    let border = false;
    label[p0] = id;
    stack.push(p0);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      sx += x;
      sy += y;
      n++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && full[q] && label[q] === -1) {
          label[q] = id;
          stack.push(q);
        }
      }
    }
    if (border) continue;
    const cx = Math.round(sx / n);
    const cy = Math.round(sy / n);
    let luma = 0;
    let white = 0;
    let inside = true;
    for (let y = cy - half; y <= cy + half && inside; y++) {
      for (let x = cx - half; x <= cx + half; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h || label[y * w + x] !== id) {
          inside = false;
          break;
        }
        const o = (y * w + x) * 4;
        luma += lumAt(data, o);
        white += Math.min(data[o]!, data[o + 1]!, data[o + 2]!);
      }
    }
    if (inside) faces.push({ luma: luma / (255 * FACE * FACE), white: white / (255 * FACE * FACE) });
  }
  return faces;
}

/** (d)'s statistics at one moment: the whitest white face, the brightest luma face, the lower-quartile luma face (dimmest first, index floor(0.25 (n - 1))) and the spread between those two. Null under MIN_TILES. */
export function tileSpread(faces: TileFace[]): { n: number; white: number; top: number; low: number; spread: number } | null {
  if (faces.length < MIN_TILES) return null;
  const sorted = faces.map((f) => f.luma).sort((a, b) => a - b);
  const top = sorted[sorted.length - 1]!;
  const low = sorted[Math.floor(0.25 * (sorted.length - 1))]!;
  return { n: faces.length, white: Math.max(...faces.map((f) => f.white)), top, low, spread: top - low };
}

/**
 * The transmit law's verdict: (a), (b) and (c) must all pass; each failing one is named. (b) holds for every light
 * behind: one whose glow does not move, or adds nothing, fails it. `transmit.overlap`, `.level` are the worst over
 * the lights behind (the largest overlap, the lowest level); each light's are kept as `transmit.overlap.<light>`.
 * (c) takes the largest of the per-light ground readings (`transmit.outside`); each is `transmit.outside.<light>`.
 * (d) judges each moment with at least MIN_TILES faces (`tileSpread`) and passes when one meets (d1) and (d2)
 * together; when no moment has MIN_TILES faces, the law is partial ("too few tiles to judge variation").
 */
export function transmitVerdict(r: TransmitReading, minShare: number, maxOverlap: number, band: number, minSpread: number): LawResult {
  const known = r.moves.filter((m) => m.overlap !== null);
  const worst = known.length ? Math.max(...known.map((m) => m.overlap!)) : null;
  const level = r.moves.length ? Math.min(...r.moves.map((m) => m.level)) : 1;
  const clear = r.moves.every((m) => m.clear);
  // A ground of a few pixels is not read; the others still decide.
  const ground = r.grounds.filter((g) => g.px >= MIN_SET_PX).reduce<TransmitGround | null>((w, g) => (w === null || g.outside > w.outside ? g : w), null);
  // Glass to the page's edges leaves no ground for a light to spill on, as paper to the edges does (transmit-paper.ts, (d)).
  const bare = r.grounds.filter((g) => g.px !== 0);
  const thinGround = bare.filter((g) => !(g.px >= MIN_SET_PX));
  const outside = ground?.outside ?? NaN;
  const measured: Record<string, number> = { ...(ground ? { "transmit.outside": outside } : {}), "transmit.peak": r.peak, "transmit.level": level, "transmit.behind": r.moves.length };
  for (const g of r.grounds) if (g.px >= MIN_SET_PX) measured[`transmit.outside.${g.light}`] = g.outside;
  if (r.share !== null) measured["transmit.share"] = r.share;
  if (worst !== null) measured["transmit.overlap"] = worst;
  // (d), per moment: (d1) and (d2) are judged together at each moment, never across moments.
  const reads = r.tiles.map((m) => ({ t: m.t, n: m.faces.length, s: tileSpread(m.faces) }));
  const judged = reads.flatMap((x) => (x.s ? [{ t: x.t, ...x.s }] : []));
  const blown = (x: (typeof judged)[number]) => x.white >= TILE_WHITE;
  const varied = (x: (typeof judged)[number]) => x.spread >= minSpread;
  // The deciding moment: the first that meets both, else the nearest to it (the larger of its two shortfalls least).
  const near = (x: (typeof judged)[number]) => Math.min(x.white / TILE_WHITE, x.spread / minSpread);
  const decide = judged.find((x) => blown(x) && varied(x)) ?? judged.reduce<(typeof judged)[number] | null>((b, x) => (b === null || near(x) > near(b) ? x : b), null);
  for (const x of reads) {
    measured[`transmit.tiles.t${x.t}`] = x.n;
    if (x.s) Object.assign(measured, { [`transmit.tileWhite.t${x.t}`]: x.s.white, [`transmit.tileSpread.t${x.t}`]: x.s.spread });
  }
  measured["transmit.tiles"] = decide ? decide.n : Math.max(0, ...reads.map((x) => x.n));
  if (decide) Object.assign(measured, { "transmit.tileT": decide.t, "transmit.tileWhite": decide.white, "transmit.tileTop": decide.top, "transmit.tileLow": decide.low, "transmit.tileSpread": decide.spread });
  for (const m of r.moves) {
    if (m.overlap !== null) measured[`transmit.overlap.${m.light}`] = m.overlap;
    measured[`transmit.level.${m.light}`] = m.level;
  }
  const many = r.moves.length > 1;
  const who = (m: TransmitMove) => (many ? ` ${m.light}` : "");
  const problems: string[] = [];
  if (r.share !== null && r.share < minShare)
    problems.push(`the light${many ? "s" : ""} behind give${many ? "" : "s"} ${round(r.share, 3)} of the brightest glass pixels' light, under ${minShare}: the glass is lit mainly from the front`);
  for (const m of r.moves) {
    if (m.gain[0] <= 0 || m.gain[1] <= 0) problems.push(`the light behind${who(m)} changes nothing on the glass at test position ${m.gain[0] <= 0 ? 0 : 1}`);
    else if (m.overlap !== null && m.overlap >= maxOverlap)
      problems.push(`the same glass pixels glow with the light behind${who(m)} at both test positions: overlap ${round(m.overlap, 3)}, at or over ${maxOverlap}`);
  }
  if (outside > band)
    problems.push(`the light${many ? "s" : ""} behind change${many ? "" : "s"} pixels outside the glass by ${round(outside, 5)} within ${many ? `light ${ground!.light}'s radius` : "its radius"}, over ${band}: ${many ? "they light" : "it lights"} the ground`);
  const at = (ts: number[]) => `t ${ts.join(", ")}`;
  if (judged.length && !judged.some((x) => blown(x) && varied(x))) {
    const ts = at(judged.map((x) => x.t));
    if (!judged.some(blown)) {
      const w = judged.reduce((b, x) => (x.white > b.white ? x : b));
      problems.push(`no glass tile is blown to white at ${ts}: the whitest tile face reads ${round(w.white, 3)} at t ${w.t} (its dimmest channel), under ${round(TILE_WHITE, 3)}`);
    }
    if (!judged.some(varied)) {
      const v = judged.reduce((b, x) => (x.spread > b.spread ? x : b));
      problems.push(`the glass tiles are flat at ${ts}: the brightest tile face ${round(v.top, 3)} is within ${round(v.spread, 3)} of the lower quartile ${round(v.low, 3)} at t ${v.t}, under ${minSpread}`);
    }
    if (judged.some(blown) && judged.some(varied))
      problems.push(`no moment has a tile blown to white and a quarter of the tiles clearly dimmer together: a tile is blown to white at ${at(judged.filter(blown).map((x) => x.t))}, the tiles vary at ${at(judged.filter(varied).map((x) => x.t))}`);
  }
  const glows = r.moves
    .map((m) => `${many ? `light ${m.light}: ` : ""}${m.overlap === null ? "?" : round(m.overlap, 3)} (read at ${round(m.level, 4)} x its level${m.clear ? "" : ", still at the knee"})`)
    .join(", ");
  const facts =
    `the light${many ? "s" : ""} behind give${many ? "" : "s"} ${r.share === null ? "?" : round(r.share, 3)} of the brightest glass pixels' light; ${many ? "" : "its "}glowing pixels at the two test positions overlap ${glows}` +
    (r.grounds.length && !bare.length ? "; no ground shows within reach of the light behind, so none is judged" : `; outside the glass ${many ? "they change" : "it changes"} the frame by ${round(outside, 5)}${many ? ` at most (${r.grounds.map((g) => `within light ${g.light}'s radius ${round(g.outside, 5)}`).join(", ")})` : ""}`) +
    `; brightest glass pixel ${round(r.peak, 3)}` +
    `; tiles ${reads
      .map((x) =>
        x.s
          ? `at t ${x.t}: ${x.s.n}, whitest face ${round(x.s.white, 3)}, brightest ${round(x.s.top, 3)}, lower quartile ${round(x.s.low, 3)}, spread ${round(x.s.spread, 3)}`
          : `at t ${x.t}: ${x.n}, under ${MIN_TILES}`,
      )
      .join("; ")}`;
  if (problems.length) return { status: "fail", line: `transmit FAIL (${problems.join("; ")}; ${facts})`, measured };
  if (r.share === null) return { status: "partial", line: `transmit PARTIAL (no glass pixel on the frame is fully covered; ${facts})`, measured };
  if (r.glassPx < MIN_SET_PX) return { status: "partial", line: `transmit PARTIAL (only ${r.glassPx} glass px are fully covered, under ${MIN_SET_PX}; ${facts})`, measured };
  if (thinGround.length)
    return { status: "partial", line: `transmit PARTIAL (whether the ground stays unlit is not read: ${thinGround.map((g) => `${g.px} px outside the glass lie within light ${g.light}'s radius`).join(", ")}, under ${MIN_SET_PX}; ${facts})`, measured };
  if (!clear) return { status: "partial", line: `transmit PARTIAL (the glass reaches the finish's knee even at ${round(level, 4)} x a light's level, so where it glows cannot be read; ${facts})`, measured };
  if (!judged.length)
    return { status: "partial", line: `transmit PARTIAL (too few tiles to judge variation: at most ${measured["transmit.tiles"]} read at a moment, under ${MIN_TILES}; ${facts})`, measured };
  return onlyMeasured("transmit", { status: "pass", line: `transmit pass (${facts})`, measured }, { ...r, grounds: bare }, r.grounds.length ? /^(grounds|tiles\.\d+\.faces)$/ : /^tiles\.\d+\.faces$/);
}

/**
 * The transmit law: the paper branch (src/checks/laws/transmit-paper.ts) on the paper slots that pass light from
 * behind (`__paint.materials()` reports `transmit: true`, and the slot does not declare the law), the glass branch
 * (`transmitGlass`) on the slots that declare it. A page with paper that passes light and no glass reads the paper
 * branch alone; a page with both reads both, and the worse status decides; any other page reads the glass branch, as
 * before the paper branch (Phase 4 Task 9).
 */
export async function transmit(c: Ctx): Promise<LawResult> {
  const mats = await materialsOf(c);
  const paper = paperSlots(mats);
  if (!paper.length) return transmitGlass(c, mats);
  const p = await transmitPaper(c, paper);
  if (!mats.some((m) => m.laws.includes("transmit"))) return p;
  await restore(c);
  const g = await transmitGlass(c, mats);
  return { status: worst([p.status, g.status]), line: `${p.line}; ${g.line}`, measured: { ...g.measured, ...p.measured } };
}

/** The transmit law's glass branch (the header's (a) to (d)) on the slots whose material declares the law. */
async function transmitGlass(c: Ctx, mats: LawMaterial[]): Promise<LawResult> {
  const behind = litBehind(c);
  if (!behind.length) return { status: "fail", line: "transmit FAIL (no light sits behind the sheet: the glass that declares the law is lit from the front only)", measured: {} };
  const slots = new Set(mats.flatMap((m, k) => (m.laws.includes("transmit") ? [k] : [])));
  const readGrid = () => readSheet(c.h);
  const grid = await readGrid();
  const full = c.th("relight.fullCoverage");
  type Props = { level?: number; at?: [number, number]; radius?: number };
  const props = (i: number) => c.lights[i]!.props as Props;
  const declared = (i: number) => props(i).level ?? 1;
  const setLevel = (i: number, level: number) => c.h.hook(`__paint.setLight(${i}, { level: ${json(level)} })`);

  // (a) and (c): every light as declared, then every light behind off together.
  const all = await shot(c);
  for (const i of behind) await setLevel(i, 0);
  const noBack = await shot(c);
  for (const i of behind) await setLevel(i, declared(i));
  const W = all.w;
  const H = all.h;
  // The glass (coverage above 0 in a declaring slot) and its fully covered pixels, on the frame, from a sheet reading.
  const glassOf = (g: typeof grid) => {
    const glass = new Uint8Array(W * H);
    const whole = new Uint8Array(W * H);
    for (let p = 0; p < W * H; p++) {
      const t = texelOf(g, p, W, H);
      const cov = g.coverage[t]!;
      const isGlass = cov > 0 && slots.has(Math.round(g.slot[t]!));
      glass[p] = isGlass ? 1 : 0;
      whole[p] = isGlass && cov >= full ? 1 : 0;
    }
    return { glass, whole };
  };
  const { glass: glassPx, whole: fullPx } = glassOf(grid);
  const la = linear(all);
  const lb = linear(noBack);
  const brightest = topMask(la, fullPx, TRANSMIT_SHARE);
  let s = 0;
  let n = 0;
  let peak = 0;
  const enc = encLum(all);
  for (let p = 0; p < W * H; p++) {
    if (fullPx[p]) peak = Math.max(peak, enc(p * 4));
    if (!brightest[p]) continue;
    s += la[p]! > 0 ? Math.max(0, la[p]! - lb[p]!) / la[p]! : 0;
    n++;
  }
  const share = n ? s / n : null;
  // (c) per light behind, inside its own radius of its centre (the whole frame when it has no `at` and `radius`).
  const grounds = transmitGrounds(all, noBack, glassPx, behind.map((i) => ({ light: i, at: props(i).at, radius: props(i).radius })));
  // (d) the tiles vary: at each moment, the frame at the declared lights and the glass read at that time.
  const tiles: TileMoment[] = [];
  try {
    for (const t of TILE_MOMENTS) {
      if (t === RELIGHT_T) {
        tiles.push({ t, faces: tileFaces(all, fullPx) });
        continue;
      }
      await c.h.hook(`__paint.setTime(${t})`);
      const g = await readGrid();
      tiles.push({ t, faces: tileFaces(await shot(c), glassOf(g).whole) });
    }
  } finally {
    await c.h.hook(`__paint.setTime(${RELIGHT_T})`);
  }

  // Fully covered glass only: an edge pixel mixes the ground in, and a light ground sits above the knee unlit.
  const kneeOnGlass = (fr: Rgba) => {
    for (let p = 0; p < W * H; p++) if (fullPx[p] && atKnee(fr, p)) return true;
    return false;
  };
  const gainOn = (v: Float32Array) => {
    let g = 0;
    for (let p = 0; p < v.length; p++) if (glassPx[p]) g = Math.max(g, v[p]!);
    return g;
  };
  // (b): each light behind in turn, alone, at both test positions, dimmed below the knee.
  const moves: TransmitMove[] = [];
  for (const i of behind) {
    for (const j of c.lights.keys()) await setLevel(j, j === i ? declared(j) : 0);
    let level = 1;
    let on: [Rgba, Rgba] = [all, all];
    let clear = false;
    for (let k = 0; k <= TRANSMIT_DIMS; k++) {
      await setLevel(i, declared(i) * level);
      await c.h.hook(`__paint.moveLight(${i}, 0)`);
      const a = await shot(c);
      await c.h.hook(`__paint.moveLight(${i}, 1)`);
      const b = await shot(c);
      on = [a, b];
      if (!kneeOnGlass(a) && !kneeOnGlass(b)) {
        clear = true;
        break;
      }
      if (k < TRANSMIT_DIMS) level /= 2;
    }
    await setLevel(i, 0);
    const off = linear(await shot(c));
    const gains = on.map((fr) => {
      const v = linear(fr);
      for (let p = 0; p < v.length; p++) v[p] = v[p]! - off[p]!;
      return v;
    });
    const gain: [number, number] = [gainOn(gains[0]!), gainOn(gains[1]!)];
    const ov = gain[0] > 0 && gain[1] > 0 ? overlap(topMask(gains[0]!, glassPx, TRANSMIT_SHARE), topMask(gains[1]!, glassPx, TRANSMIT_SHARE)) : null;
    moves.push({ light: i, overlap: ov, gain, level, clear });
    // Put the light back where it was declared before the next one is read.
    await c.h.hook(`__paint.setLight(${i}, ${json(c.lights[i]!.props)})`);
  }
  return transmitVerdict(
    { share, glassPx: fullPx.reduce((n, v) => n + v, 0), grounds, peak, moves, tiles },
    c.th("relight.transmitShare"),
    c.th("relight.transmitOverlap"),
    c.th("relight.ambientBand"),
    c.th("relight.tileSpread"),
  );
}
