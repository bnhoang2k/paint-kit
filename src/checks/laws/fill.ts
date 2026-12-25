// The fill law (Phase 4 Task 6; spec, "Laws, checks and faults", `fill`, and Behavior 15, "under the rig, a shadow takes
// the sky light's colour, and the colour goes when the sky goes"). No light declares it: it needs a sky and a shadow from
// another light, so a bar lists it in bar.json.
//
// Reading (`readFill`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is added to
// lightness, so it would bend each pixel's key share), and the sky at `mirror: 0` so its reflection is not read:
// - the key is the first light that is on and masks its own light, by a cast `shadow`, a `gobo` or both (else the first
//   key or lamp: then nothing is in its shadow and the law is partial), the sky the first surround that is on (a `lights.studio` reads partial: the law has no twin for its fill)
//   (`__paint.lights()` marks it `surround`). A gobo is the key's shadow on a flat sheet (spec, Decisions: "the gobo
//   gives the key a shadow on a flat sheet, and the fill law reads it");
// - the key's shadow: pixels the key's light reaches less with a masking term on than with that term off
//   (`shadow: null`, `gobo: null`; any 8-bit drop; the frames are drawn alike, so a pixel the term misses reads the same
//   in both). A key with both terms takes the union: a pixel either term darkens is a place the key gives less, which
//   is what the spec's shadow is, and each term alone then reads as it would on its own. The law reads one tone: the
//   material slot with the most shadowed pixels, its fully covered texels with no ink;
// - the low set is that slot's shadowed pixels: the spec's shadow itself (Behavior 15), so a shadow lit by nothing reads
//   as one. Under MIN_SET_PX (400, the laws' floor for a set: fewer pixels and the grain and dither no longer average
//   out of the set's colour) the law is partial;
// - the high set is the slot's highest tenth of key share, (Y_on - Y_off) / Y_on in linear luminance from the frame with
//   the key on and with it at level 0: the same tone where the key gives most;
// - a set's colour is its OKLab a and b over its L, summed over the set (the chromaticity: OKLab scales L, a and b alike
//   by the cube root of a colour's brightness, so a set dimmer by any factor keeps it, and a black pixel adds nothing).
//   The sky light's colour is the same of what a face along up gathers from it (`skyGather` at cosine 1), built from
//   the page's tokens, so a fault in the engine cannot move the reference;
// - (b) the same two sets in the frame with the sky at `fill: 0`;
// - (c) the sky's colour as the low set shows it, with the slot's own colour divided out: per channel, the sky's own
//   light there (the frame with its fill on minus off) summed over the set, over the key's own light on the same pixels
//   with every masking term off (the key on minus at level 0), times the key's colour from the page's tokens
//   (`paletteLight`, the key's kelvin and tint on the tokens' ramp), as OKLab a and b over L (`skyThrough`). The albedo
//   is in both sums, so it cancels per channel, as bounce.ts (b) divides by the key's own light. Then the same with the
//   tokens at the sky's zenith and horizon swapped through `setPalette` (every frame shot again under the new tokens),
//   beside the sky light's colour the swap gives; then the palette put back. The sky's own light is read, not the low
//   set's whole colour: the swap also brightens or dims the sky, which moves the whole colour along the key's own hue
//   (a fill in the key's hue moved toward a paler sky that way). The albedo is divided out because a swap can move the
//   slot's own tone: with the sky on the ink and the ground (as bar 01's day has; it does not list fill), the paper
//   itself turns from pale to dark, and that change would swamp the sky's. Pixels over the finish's shoulder with the
//   key unmasked are left out.
// Why the chromaticity and not the mean a, b (the brief's words): with the sky's fill off the key's shadow is black,
// and a black pixel's a, b (0, 0) sits nearer a pale sky's than a lit warm pixel's does, so a mean a, b reads a shift
// there that is only the shadow's darkness; over L the black pixels weigh nothing and a key-lit pixel reads the key's
// colour whatever its brightness. The line still prints the plain mean OKLab b drop the spec names. A shadow black
// with the sky on as well (the sky's fill masked by the key's shadow) gives the low set no colour: (a) fails.
//
// Verdict (`fillVerdict`): (a) the low set's colour is nearer the sky light's colour than the high set's, by more than
// `relight.fillShift` (shift = distance of the high set minus distance of the low set); (b) with the sky's fill off the
// shift's size is under `relight.fillGone`; (c) after the swap the sky's colour as the low set shows it moves toward
// the sky light's new colour (along the sky colour's own change) by more than `relight.fillMove`; a fill that adds no
// light there fails (c). (c) is partial when the zenith or the horizon is not on a token's stop, both sit on one token, or the
// swap leaves the ramp as it was (two accents swapped: the ramp sorts accents by lightness, `accentStops`).
import { isBare, readSheet, texelOf } from "./surface.ts";
import { accentStops, buildRamp, linearToOklab, type Vec3 } from "../../engine/palette.ts";
import { skyColours, skyGather } from "../../engine/lights/sky.ts";
import { paletteLight } from "../../engine/lights/basic.ts";
import { lightOn } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import { srgbToOklab } from "../image.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, firstOf, inlineTokens, json, LIN8, MIN_SET_PX, type Ab, putTokensBack, restore, SHOULDER_KNEE, surroundLight, tokenColours, unsetLine, type Ctx, type LawResult, lawSchemeReading, type LawPart } from "./ctx.ts";

/** A colour as OKLab (a / L, b / L): see the header (the shared type, ctx.ts). */
export type { Ab } from "./ctx.ts";

/** The fill law's reading; `notRead` when it cannot read (no sky, no key, too little in the key's shadow). */
export type FillReading =
  | { notRead: string }
  | {
      key: number;
      sky: number;
      slot: number;
      /** The low set: the slot's pixels in the key's shadow. */
      shadowPx: number;
      slotPx: number;
      /** The high set: the slot's highest tenth of key share. */
      highPx: number;
      /** The sky light's colour, from the page's tokens. */
      ref: Ab;
      /** The low set's colour; null when the shadow is black with the sky on. */
      low: Ab | null;
      high: Ab;
      /** The plain mean OKLab b of the low and the high set (the spec's printed drop). */
      bLow: number;
      bHigh: number;
      /** The two sets with the sky's fill off; `low` null when the low set gets no light then. */
      gone: { low: Ab | null; high: Ab };
      /** The sky's colour as the low set shows it (its own light over the key's unmasked light, times the key's colour; `skyThrough`); null when the fill adds none there. */
      fillLow: Ab | null;
      /** The same with the zenith and horizon tokens swapped, and the sky light's colour then, or why the swap is not read. */
      swap: { fill: Ab | null; ref: Ab } | { notRead: string };
    };

export type FillLimits = { shift: number; gone: number; move: number };

const dist = (p: Ab, q: Ab) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/**
 * The numbers the verdict judges: (a)'s shift (null: the shadow is black with the sky on), (b)'s shift with the fill off
 * (null: no light), (c)'s move (null: not read, or `noFill`: the fill adds no light to the low set).
 */
export function fillNumbers(r: Exclude<FillReading, { notRead: string }>): { shift: number | null; gone: number | null; move: number | null; noFill: boolean; bDrop: number } {
  const shift = r.low === null ? null : dist(r.high, r.ref) - dist(r.low, r.ref);
  const gone = r.gone.low === null ? null : dist(r.gone.high, r.ref) - dist(r.gone.low, r.ref);
  let move: number | null = null;
  const noFill = !("notRead" in r.swap) && (r.fillLow === null || r.swap.fill === null);
  if (!("notRead" in r.swap) && r.fillLow && r.swap.fill) {
    const d: Ab = [r.swap.ref[0] - r.ref[0], r.swap.ref[1] - r.ref[1]];
    const len = Math.hypot(d[0], d[1]);
    move = ((r.swap.fill[0] - r.fillLow[0]) * d[0] + (r.swap.fill[1] - r.fillLow[1]) * d[1]) / len;
  }
  return { shift, gone, move, noFill, bDrop: r.bHigh - r.bLow };
}

/** The measured keys of a reading (none when it was not read). A black shadow reads shift 0. */
export function fillMeasured(r: FillReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = fillNumbers(r);
  return {
    "fill.shift": n.shift ?? 0,
    "fill.bDrop": n.bDrop,
    "fill.gone": n.gone === null ? 0 : Math.abs(n.gone),
    ...(n.move === null ? {} : { "fill.move": n.move }),
    "fill.shadowPx": r.shadowPx,
    "fill.highPx": r.highPx,
  };
}

/** The fill law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function fillVerdict(r: FillReading, lim: FillLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `fill PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const n = fillNumbers(r);
  const ab = (p: Ab) => `(${round(p[0])}, ${round(p[1])})`;
  // (a)
  const sets = `on slot ${r.slot}, the ${r.shadowPx} px in the key's shadow read ${r.low ? ab(r.low) : "black"} and the highest tenth of key share (${r.highPx} px) ${ab(r.high)} in OKLab a, b over L, the sky light ${ab(r.ref)}; OKLab b drops by ${round(n.bDrop)} from the highest tenth to the shadow`;
  if (n.shift === null) parts.push({ tag: "a", status: "fail", text: `the key's shadow is black with the sky on, so it takes no light from the sky: ${sets}` });
  else
    parts.push(
      n.shift > lim.shift
        ? { tag: "a", status: "pass", text: `${sets}; the shadow is ${round(n.shift)} nearer the sky, over ${lim.shift}` }
        : { tag: "a", status: "fail", text: `the key's shadow does not move toward the sky light's colour: ${sets}; the shadow is ${round(n.shift)} nearer the sky, not over ${lim.shift}` },
    );
  // (b)
  if (n.gone === null) parts.push({ tag: "b", status: "pass", text: "with the sky's fill off the shadow gets no light, so no shift is left" });
  else if (Math.abs(n.gone) < lim.gone) parts.push({ tag: "b", status: "pass", text: `with the sky's fill off the shift is ${round(n.gone)}, under ${lim.gone}` });
  else parts.push({ tag: "b", status: "fail", text: `the shift stays with the sky's fill off: ${round(n.gone)} (${ab(r.gone.low!)} against ${ab(r.gone.high)}), not under ${lim.gone}` });
  // (c)
  if ("notRead" in r.swap) parts.push({ tag: "c", status: "partial", text: r.swap.notRead });
  else if (n.noFill) parts.push({ tag: "c", status: "fail", text: "the sky's fill adds no light to the shadow, so the shadow's colour cannot follow the sky's tokens" });
  else {
    const t = `the sky's colour as the shadow shows it (its own light over the key's unmasked light there, times the key's colour) reads ${ab(r.fillLow!)}; with the sky's zenith and horizon tokens swapped the sky light reads ${ab(r.swap.ref)} and the shadow shows ${ab(r.swap.fill!)}: it moves ${round(n.move!)} toward the sky's new colour`;
    parts.push(n.move! > lim.move ? { tag: "c", status: "pass", text: `${t}, over ${lim.move}` } : { tag: "c", status: "fail", text: `the shadow's colour does not follow the sky's tokens: ${t}, not over ${lim.move}` });
  }
  return lawVerdict("fill", parts, fillMeasured(r), { a: ["fillShift"], b: ["fillGone"], c: ["fillMove"] });
}

/** A linear colour as OKLab (a / L, b / L). */
const chromaOf = (c: Vec3): Ab => {
  const [L, a, b] = linearToOklab(c);
  return [a / L, b / L];
};

/** A set's OKLab (sum a / sum L, sum b / sum L) in a frame (null when the set is black), and its mean b. */
function setColour(f: Rgba, set: Int32Array): { ab: Ab | null; b: number } {
  let L = 0;
  let a = 0;
  let b = 0;
  for (const p of set) {
    const [l, aa, bb] = srgbToOklab(f.data[p * 4]!, f.data[p * 4 + 1]!, f.data[p * 4 + 2]!);
    L += l;
    a += aa;
    b += bb;
  }
  return { ab: L > 1e-9 ? [a / L, b / L] : null, b: set.length ? b / set.length : 0 };
}

const toLinear = (v: number) => LIN8[v]!;

/**
 * The sky's colour as a set of pixels shows it, with the pixels' own colour divided out (the header, (c)): per channel,
 * the sky's own light there (`on` minus `dark`, its fill off) summed over the set, over the key's own unmasked light
 * there (`bare` minus `off`, the key at level 0) summed over the same pixels, times the key's colour from the page's
 * tokens. The albedo is in both sums, so it cancels per channel and the sky's colour is left (bounce.ts (b) divides by
 * the key's own light the same way). Only pixels whose unmasked frame sits under the finish's shoulder in every channel
 * count (over it a frame is no longer linear light). As OKLab (a / L, b / L); null when the sky adds no light there or
 * the key gives none.
 */
export function skyThrough(on: Rgba, dark: Rgba, bare: Rgba, off: Rgba, set: Int32Array, keyColour: Vec3): Ab | null {
  const sky: Vec3 = [0, 0, 0];
  const key: Vec3 = [0, 0, 0];
  for (const p of set) {
    if (![0, 1, 2].every((k) => toLinear(bare.data[p * 4 + k]!) < SHOULDER_KNEE)) continue;
    for (let k = 0; k < 3; k++) {
      sky[k] = sky[k]! + toLinear(on.data[p * 4 + k]!) - toLinear(dark.data[p * 4 + k]!);
      key[k] = key[k]! + toLinear(bare.data[p * 4 + k]!) - toLinear(off.data[p * 4 + k]!);
    }
  }
  if (!(0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2] > 0) || !key.every((v) => v > 0)) return null;
  const [L, a, b] = linearToOklab([0, 1, 2].map((k) => Math.max(0, (sky[k]! / key[k]!) * keyColour[k]!)) as Vec3);
  return L > 1e-9 ? [a / L, b / L] : null;
}

/** The masking terms a light carries, in a fixed order: its cast `shadow` and its `gobo`, each when set. */
function maskTerms(props: Record<string, unknown>): ("shadow" | "gobo")[] {
  return (["shadow", "gobo"] as const).filter((t) => typeof props[t] === "object" && props[t] !== null);
}

/** The index of the first light that is on and masks its own light: a cast `shadow`, a `gobo`, or both. */
const shadeLight = (c: Pick<Ctx, "lights">) => c.lights.findIndex((l) => lightOn(l) && maskTerms(l.props).length > 0);

const yOf = (f: Rgba, p: number) => 0.2126 * toLinear(f.data[p * 4]!) + 0.7152 * toLinear(f.data[p * 4 + 1]!) + 0.0722 * toLinear(f.data[p * 4 + 2]!);
const sumOf = (f: Rgba, p: number) => f.data[p * 4]! + f.data[p * 4 + 1]! + f.data[p * 4 + 2]!;

/**
 * The token whose colour fills the ramp stop at position `t`, as an index into `[ground, ink, ...accents]`: the ground at
 * 0, the ink at 1, an accent at the stop the ramp places it on (palette.ts `accentStops`, which `buildRamp` uses), else
 * null (a position between stops, or an empty stop).
 */
export function tokenAt(colours: Vec3[], t: number): number | null {
  if (t === 0) return 0;
  if (t === 1) return 1;
  const stop = t * 4;
  if (!Number.isInteger(stop)) return null;
  const k = accentStops(colours[0]!, colours[1]!, colours.slice(2)).indexOf(stop);
  return k >= 0 ? k + 2 : null;
}

/** The sky light's colour (a face along up) from these token colours and the sky's props. */
const skyRef = (colours: Vec3[], props: Record<string, unknown>): Ab => {
  const ramp = buildRamp(colours[0]!, colours[1]!, colours.slice(2));
  const z = skyColours({ level: 1, zenith: Number(props["zenith"]), horizon: Number(props["horizon"]) }, ramp);
  return chromaOf(skyGather(z.zenith, z.horizon, 1));
};

/** The fill law's reading on an open page (header). Puts every light, the grain and the palette back. */
export async function readFill(c: Ctx): Promise<FillReading> {
  const sky = surroundLight(c);
  if (sky < 0) return { notRead: "no sky light (a surround) is on" };
  if (c.lights[sky]!.id !== "sky") return { notRead: `the surround is lights.${c.lights[sky]!.id}: the law reads the sky light's colour from lights.sky's zenith and horizon (skyGather), and has no twin for this surround's fill` };
  const caster = shadeLight(c);
  const key = caster >= 0 ? caster : firstOf(c, ["key", "lamp"]);
  if (key < 0) return { notRead: "no key or lamp light is on, so there is no key share to read" };
  if (caster < 0) return { notRead: `nothing is in the key's shadow: ${c.lights[key]!.id} ${key} casts none and has no gobo` };
  const masks = maskTerms(c.lights[key]!.props);
  const tok = await tokenColours(c);
  if ("unset" in tok) return { notRead: `${unsetLine(tok.unset)}, so the sky light's colour is unknown` };
  const skyProps = c.lights[sky]!.props;
  const ref = skyRef(tok.colours, skyProps);
  const grain = await c.h.hook<number>("__paint.grain()");
  const inline = await inlineTokens(c, tok.names);
  let swapped = false;
  try {
    await c.h.hook("__paint.setGrain(0)");
    const mirror0 = () => c.h.hook(`__paint.setLight(${sky}, { mirror: 0 })`);
    await mirror0();
    const grid = await readSheet(c.h);
    const on = await c.h.shot();
    await c.h.hook(`__paint.setLight(${key}, { level: 0 })`);
    const off = await c.h.shot();
    await c.h.hook(`__paint.setLight(${key}, null)`);
    // One frame per masking term with that term off (the union below), and the key's light with every term off: the
    // light the key would give each pixel unmasked, which (c) divides by.
    const unmasked: Rgba[] = [];
    for (const term of masks) {
      await c.h.hook(`__paint.setLight(${key}, ${json({ [term]: null })})`);
      unmasked.push(await c.h.shot());
      await c.h.hook(`__paint.setLight(${key}, null)`);
    }
    const bareProps = json(Object.fromEntries(masks.map((t) => [t, null])));
    const bareShot = async (): Promise<Rgba> => {
      await c.h.hook(`__paint.setLight(${key}, ${bareProps})`);
      const f = await c.h.shot();
      await c.h.hook(`__paint.setLight(${key}, null)`);
      return f;
    };
    const bare = masks.length === 1 ? unmasked[0]! : await bareShot();
    const full = c.th("relight.fullCoverage");
    const texel = (p: number) => texelOf(grid, p, on.w, on.h);
    const px = on.w * on.h;
    const slotOf = new Int32Array(px).fill(-1);
    const shaded = new Uint8Array(px);
    const counts = new Map<number, number>();
    for (let p = 0; p < px; p++) {
      const t = texel(p);
      if (!isBare(grid, t, full)) continue;
      slotOf[p] = Math.round(grid.slot[t]!);
      if (unmasked.some((f) => sumOf(f, p) > sumOf(on, p))) {
        shaded[p] = 1;
        counts.set(slotOf[p]!, (counts.get(slotOf[p]!) ?? 0) + 1);
      }
    }
    if (!counts.size) return { notRead: "no pixel is in the key's shadow" };
    const [slot, shadowPx] = [...counts].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0]!;
    if (shadowPx < MIN_SET_PX) return { notRead: `${shadowPx} px of slot ${slot} are in the key's shadow, under ${MIN_SET_PX} (too few for the grain to average out of the shadow's colour)` };
    const lowList: number[] = [];
    const shares: { p: number; s: number }[] = [];
    for (let p = 0; p < px; p++) {
      if (slotOf[p] !== slot) continue;
      if (shaded[p]) lowList.push(p);
      const y = yOf(on, p);
      if (y > 0) shares.push({ p, s: (y - yOf(off, p)) / y });
    }
    shares.sort((p, q) => p.s - q.s);
    const tenth = Math.floor(shares.length / 10);
    if (tenth < MIN_SET_PX) return { notRead: `slot ${slot}'s highest tenth of key share holds ${tenth} lit px, under ${MIN_SET_PX}` };
    const low = Int32Array.from(lowList);
    const high = Int32Array.from(shares.slice(-tenth), (x) => x.p);
    const lo = setColour(on, low);
    const hi = setColour(on, high);
    if (!hi.ab) return { notRead: "the highest tenth of key share is black" };
    await c.h.hook(`__paint.setLight(${sky}, { mirror: 0, fill: 0 })`);
    const dark = await c.h.shot();
    await c.h.hook(`__paint.setLight(${sky}, null)`);
    await mirror0();
    const gone = { low: setColour(dark, low).ab, high: setColour(dark, high).ab ?? hi.ab };
    const ramp = (cols: Vec3[]) => buildRamp(cols[0]!, cols[1]!, cols.slice(2));
    const keyProps = c.lights[key]!.props;
    const keyColour = (cols: Vec3[]) => paletteLight(Number(keyProps["kelvin"] ?? 6504), Number(keyProps["tint"] ?? 0.15), ramp(cols));
    const fillLow = skyThrough(on, dark, bare, off, low, keyColour(tok.colours));
    // (c): the tokens at the sky's zenith and horizon, swapped.
    const zt = tokenAt(tok.colours, Number(skyProps["zenith"]));
    const ht = tokenAt(tok.colours, Number(skyProps["horizon"]));
    let swap: { fill: Ab | null; ref: Ab } | { notRead: string };
    if (zt === null || ht === null) swap = { notRead: `the sky's ${zt === null ? `zenith (${skyProps["zenith"]})` : `horizon (${skyProps["horizon"]})`} is not on a token's ramp stop, so no token swap reaches it` };
    else if (zt === ht) swap = { notRead: `the sky's zenith and horizon sit on one token, ${tok.names[zt]}, so a swap changes nothing` };
    else {
      const cols = tok.colours.slice();
      [cols[zt], cols[ht]] = [cols[ht]!, cols[zt]!];
      const after = skyRef(cols, skyProps);
      if (dist(after, ref) < 1e-6) swap = { notRead: `swapping ${tok.names[zt]} and ${tok.names[ht]} leaves the ramp as it was (the ramp sorts accents by lightness), so the sky's colour cannot change` };
      else {
        swapped = true;
        await c.h.hook(`__paint.setPalette(${json({ [tok.names[zt]!]: tok.css[ht], [tok.names[ht]!]: tok.css[zt] })})`);
        const onS = await c.h.shot();
        await c.h.hook(`__paint.setLight(${sky}, { mirror: 0, fill: 0 })`);
        const darkS = await c.h.shot();
        await c.h.hook(`__paint.setLight(${sky}, null)`);
        await mirror0();
        // The key's own light under the new tokens, unmasked and at level 0: the swap can move the slot's own tone.
        const bareS = await bareShot();
        await c.h.hook(`__paint.setLight(${key}, { level: 0 })`);
        const offS = await c.h.shot();
        await c.h.hook(`__paint.setLight(${key}, null)`);
        swap = { fill: skyThrough(onS, darkS, bareS, offS, low, keyColour(cols)), ref: after };
      }
    }
    return { key, sky, slot, shadowPx, slotPx: shares.length, highPx: tenth, ref, low: lo.ab, high: hi.ab, bLow: lo.b, bHigh: hi.b, gone, fillLow, swap };
  } finally {
    if (swapped) await putTokensBack(c, tok.names, inline);
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function fill(c: Ctx): Promise<LawResult> {
  return fillVerdict(await readFill(c), { shift: c.th("relight.fillShift"), gone: c.th("relight.fillGone"), move: c.th("relight.fillMove") });
}

/** The fill law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function fillSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<FillReading> {
  return lawSchemeReading("fill", target, opts, scheme, readFill);
}
