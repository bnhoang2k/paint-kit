// `weave`: a plain-weave cloth (linen, cotton or wool), seamless across one tile, for a swatch (a tileable material). One tile is one square
// of cloth. It writes height, coverage and ink, and slot when the cloth is yarn-dyed:
// - height, in short-side units (1 is one tile): a plain weave. `threads` warp threads run up the tile and `threads` weft threads run across
//   it; each warp thread goes over one weft and under the next, and the weft does the reverse. A thread's height is its rounded cross-section
//   (high on its middle, low at its edges) times its lift (high where it crosses over, low where it dips under). Each thread has its own seeded
//   thickness (uneven yarn), and a slow tiling noise along it thickens it in slubs. The weave is the cloth's macro relief and is always there; the
//   detail dial adds fibre striations, fine ridges along each thread tilted at the twist angle. A plied yarn (`WEAVE_YARNS.wool`) also shows its
//   twist as grooves between the plies (macro, always there), and a hairy yarn adds fuzz at the dial.
// - ink: faint tone variation, one shade per thread (seeded) plus the slubs' share, so the cloth is not one flat tone.
// - slot (yarn-dyed cloth only, `warp` set): the colour is in the yarn. Warp and weft each run a repeating sequence of yarn colours, the sett, as
//   runs of [slot, threads]. At each point the yarn on top gives the slot, so where two runs of one colour cross the cloth is solid, and where two
//   colours cross it is a fine checker of both (a plaid, a check or a stripe is only a sett). The page gives one material per slot, each in its
//   own tone, so every yarn colour comes from the page's tokens.
//
// Tiling: `threads` is a whole EVEN number (even so the over-under parity matches across the tile edge), every sett's repeat divides `threads`
// (so the colour closes on the tile edge), every noise is a tiling noise with whole cell counts, thread ids are wrapped by `threads`, and the
// field sets `tiles: true`. Every look number is a yarn's (`WEAVE_LOOK`, `WEAVE_YARNS`), each with its row in its swatch's notes.md.
import type { Field, SheetChannel } from "../types.ts";
import { glFloat, TILE_SEED, wholeFor } from "./tile.ts";
import { shape } from "./shape.ts";

/** A sett: a repeating sequence of yarn colours, as runs of [material slot 0..3, whole thread count of at least 1]. */
export type WeaveSett = ReadonlyArray<readonly [slot: number, threads: number]>;

/** A named yarn: "fine" (the default, `WEAVE_LOOK`, swatches/cloth), "linen" (coarse slubby linen) or "wool" (thick two-ply wool). */
export type WeaveYarnName = "fine" | "linen" | "wool";

export type WeaveOptions = {
  /** Threads per tile in each direction: a whole even number, at least 2 (64 on a 4 cm tile is 16 threads per cm). */
  threads: number;
  /** The yarn's look (`WEAVE_YARNS`). Default "fine". */
  yarn?: WeaveYarnName;
  /** The warp's colour sett (yarn-dyed cloth): runs of [slot, threads] that repeat across the tile; their sum must divide `threads`. Unset, the cloth is one colour and the field writes no slot. */
  warp?: WeaveSett;
  /** The weft's colour sett, as `warp`. Default the warp's (a balanced plaid). Needs `warp`. */
  weft?: WeaveSett;
};

/** The thread count `WEAVE_LOOK`'s numbers were set at (swatches/cloth). */
const FINE_THREADS = 64;

/**
 * The fine yarn's fixed look numbers at `FINE_THREADS` threads per tile (each has its row in swatches/cloth/notes.md, "builder" with its reason).
 * Lengths in tiles (1 tile is the swatch's width, 4 cm). At another count the yarn keeps its shape: its height, twist and slubs follow the thread's width.
 */
export const WEAVE_LOOK = {
  /** A thread's height at full detail and full lift, in tiles (0.0055 of 4 cm is 0.22 mm). */
  threadHeight: 0.0055,
  /** A thread under a crossing thread sits at this share of its over height (the lift runs from this to 1). */
  underShare: 0.35,
  /** Each thread's thickness is 1 + threadSpread x (a seeded number in -1..1). */
  threadSpread: 0.2,
  /** Fibre striations, the detail dial's fine structure: fine ridges along each yarn, the surface fibres' slant. `striations` per thread (whole; 12 on a 0.625 mm thread is a 52 um bundle), tilted at the twist angle tan = pi d / P (d 0.3 mm yarn, P 2.5 mm per turn: 0.377) so `striationTilt` = round(12 x 64 x 0.377) = 290 whole cycles along the tile, height at detail 1 in tiles (0.0003 of 4 cm is 0.012 mm). A ridge finer than about 2 px fades out. */
  striations: 12,
  striationTilt: 290,
  striationHeight: 0.0003,
  fadeFrom: 0.35,
  fadeTo: 0.5,
  /** Slubs: a tiling noise along each thread, this many cells along the tile (whole), thickening a thread by up to this share. */
  slubCells: 6,
  slubShare: 0.3,
  /** Thread tone: ink coverage, a seeded share per thread plus the slub noise's share (0..1 each), scaled by toneInk. */
  toneInk: 0.5,
  toneThread: 0.6,
} as const;

/**
 * A yarn whose lengths are in thread pitches (1 is the distance from one thread to the next), so it keeps its shape at any thread count. The
 * field turns each into whole counts per tile when it is built. Each number has its row in the notes.md of the swatch that uses the yarn.
 */
export type WeaveYarn = {
  /** A thread's height at full lift, in pitches. */
  height: number;
  /** A thread under a crossing thread sits at this share of its over height. */
  underShare: number;
  /** Each thread's thickness is 1 + spread x (a seeded number in -1..1). */
  spread: number;
  /** The cross-section is 1 - |2f / width|^profilePower across a thread (f -0.5..0.5): 2 is round, higher is fuller and flatter on top. */
  profilePower: number;
  /** The lift along a thread is 0.5 + 0.5 sign(s) |s|^liftPower of the over-under sine s: 1 is the sine, under 1 holds a float high along its length and dives at the crossing. */
  liftPower: number;
  /** The yarn's width, in pitches: widthMid where it rides on top (full lift), narrowing to widthEnd where it dives under (no lift). */
  widthMid: number;
  widthEnd: number;
  /** Slub cells along a thread are this many pitches long (the count per tile is rounded to a whole number, at least 1). */
  slubPitches: number;
  /** A slub thickens a thread by up to this share. */
  slubShare: number;
  /** The slub noise is raised to this power before it thickens: 1 is a smooth swell, higher keeps a few short thick slubs. */
  slubPower: number;
  /** Plies twisted together (0: a singles yarn, no ply grooves). */
  plies: number;
  /** One turn of the twist is this many pitches long along the yarn (the count per tile is rounded to a whole number of turns). */
  twistPitches: number;
  /** The surface fibres' slant against the yarn's axis, tan = pi d / P (d the yarn's width, P one turn). */
  twistTan: number;
  /** How deep the grooves between plies cut, as a share of the thread's height (0 none). */
  plyShare: number;
  /** Fibre striations per thread (whole), and their height at detail 1, in pitches. */
  striations: number;
  striationHeight: number;
  /** Fuzz at the dial: tiling noise cells per pitch (the count per tile is rounded to a whole number), and its height at detail 1, in pitches (0 none). */
  fuzzPerPitch: number;
  fuzzHeight: number;
  /** Colour inside a yarn, all as ink coverage (the page's ink token, a darker fibre colour): toneInk x a seeded share per thread (toneThread) and the slubs' share; heatherInk x a tone that wanders along the yarn (cells heatherPitches long); hatchInk x the twist, one ply lighter and the next darker along the twist angle. */
  toneInk: number;
  toneThread: number;
  heatherPitches: number;
  heatherInk: number;
  hatchInk: number;
  /** The colour edge between two yarns is drawn ragged over this width, in pitches: fibres of each yarn lie over its neighbour (0: a hard edge). */
  edgePitches: number;
};

/** The kit's named yarns in pitch units (the fine yarn stays `WEAVE_LOOK`, in tiles, as swatches/cloth set it). Rows: swatches/linen_coarse/notes.md and swatches/wool_plaid/notes.md. */
export const WEAVE_YARNS = {
  /** Coarse slubby linen, about 7 threads per cm: a singles yarn, very uneven, with short thick slubs, a mottled tone. */
  linen: {
    height: 0.3,
    underShare: 0.25,
    spread: 0.3,
    profilePower: 2.5,
    liftPower: 0.6,
    widthMid: 0.92,
    widthEnd: 0.6,
    slubPitches: 12,
    slubShare: 0.9,
    slubPower: 2.5,
    plies: 0,
    twistPitches: 3,
    twistTan: 0.5,
    plyShare: 0,
    striations: 12,
    striationHeight: 0.012,
    fuzzPerPitch: 8,
    fuzzHeight: 0,
    toneInk: 0.5,
    toneThread: 0.6,
    heatherPitches: 4,
    heatherInk: 0.5,
    hatchInk: 0.2,
    edgePitches: 0.07,
  },
  /** Thick soft two-ply wool, about 3.5 mm a yarn: plump floats that nearly touch, a visible twist, heathered, fuzz at the dial. */
  wool: {
    height: 0.35,
    underShare: 0.2,
    spread: 0.12,
    profilePower: 3,
    liftPower: 0.5,
    widthMid: 0.97,
    widthEnd: 0.55,
    slubPitches: 8.5,
    slubShare: 0.25,
    slubPower: 1,
    plies: 2,
    twistPitches: 2.86,
    twistTan: 1.1,
    plyShare: 0.3,
    striations: 16,
    striationHeight: 0.012,
    fuzzPerPitch: 8,
    fuzzHeight: 0.02,
    toneInk: 0.1,
    toneThread: 0.6,
    heatherPitches: 3,
    heatherInk: 0.22,
    hatchInk: 0.2,
    edgePitches: 0.17,
  },
} as const satisfies Record<Exclude<WeaveYarnName, "fine">, WeaveYarn>;

/** A named yarn's look in tiles at `n` threads per tile, every lattice count rounded to a whole number per tile. */
type YarnLook = {
  threadHeight: number;
  underShare: number;
  threadSpread: number;
  profilePower: number;
  liftPower: number;
  widthMid: number;
  widthEnd: number;
  striations: number;
  striationTilt: number;
  striationHeight: number;
  fadeFrom: number;
  fadeTo: number;
  slubCells: number;
  slubShare: number;
  slubPower: number;
  plies: number;
  turnCycles: number;
  plyCycles: number;
  turnAcross: number;
  plyShare: number;
  fuzzCells: number;
  fuzzHeight: number;
  toneInk: number;
  toneThread: number;
  heatherCells: number;
  heatherInk: number;
  hatchInk: number;
  edge: number;
};

const whole = wholeFor("weave");

/** A pitch-unit yarn as tile-unit numbers at `n` threads per tile, each lattice count rounded to a whole number. */
export function yarnLook(y: WeaveYarn, n: number): YarnLook {
  // Whole turns of the twist per tile; a plied yarn shows `plies` grooves per turn, so its groove count is a whole multiple of the plies.
  const turnCycles = Math.max(1, Math.round(n / y.twistPitches));
  return {
    threadHeight: y.height / n,
    underShare: y.underShare,
    threadSpread: y.spread,
    profilePower: y.profilePower,
    liftPower: y.liftPower,
    widthMid: y.widthMid,
    widthEnd: y.widthEnd,
    striations: y.striations,
    striationTilt: Math.round(y.striations * n * y.twistTan),
    striationHeight: y.striationHeight / n,
    fadeFrom: WEAVE_LOOK.fadeFrom,
    fadeTo: WEAVE_LOOK.fadeTo,
    slubCells: Math.max(1, Math.round(n / y.slubPitches)),
    slubShare: y.slubShare,
    slubPower: y.slubPower,
    plies: y.plies,
    turnCycles,
    plyCycles: y.plies * turnCycles,
    // A ply follows the twist angle: along the yarn it advances one turn per twistPitches, so across one pitch a turn's phase shifts
    // 1 / (twistPitches x twistTan) cycles.
    turnAcross: 1 / (y.twistPitches * y.twistTan),
    plyShare: y.plyShare,
    fuzzCells: Math.max(1, Math.round(n * y.fuzzPerPitch)),
    fuzzHeight: y.fuzzHeight / n,
    toneInk: y.toneInk,
    toneThread: y.toneThread,
    heatherCells: Math.max(1, Math.round(n / y.heatherPitches)),
    heatherInk: y.heatherInk,
    hatchInk: y.hatchInk,
    edge: y.edgePitches / n,
  };
}

/** Throws unless `sett` is a list of [slot 0..3, whole count of at least 1] runs whose repeat divides `threads`. Returns the repeat. */
function checkSett(which: string, sett: WeaveSett, threads: number): number {
  if (!Array.isArray(sett) || sett.length === 0) throw new RangeError(`weave: ${which} must be a list of [slot, threads] runs, at least one`);
  let sum = 0;
  sett.forEach((run, k) => {
    if (!Array.isArray(run) || run.length !== 2) throw new RangeError(`weave: ${which}[${k}] must be [slot, threads], got ${JSON.stringify(run)}`);
    const [slot, count] = run;
    if (!(Number.isInteger(slot) && slot >= 0 && slot <= 3)) throw new RangeError(`weave: ${which}[${k}] slot must be a whole number 0..3 (a material slot), got ${slot}`);
    if (!(Number.isInteger(count) && count >= 1)) throw new RangeError(`weave: ${which}[${k}] threads must be a whole number of at least 1, got ${count}`);
    sum += count;
  });
  if (threads % sum !== 0)
    throw new RangeError(
      `weave: the ${which} sett repeats every ${sum} threads, which does not divide threads (${threads}), so its colours would not close on the tile edge`,
    );
  return sum;
}

/** Throws unless `threads` is a whole even number of at least 2 and the setts close on the tile edge; returns the named yarn's look, or null for the fine yarn (checked once, when a field is built). */
function checkLook(opts: WeaveOptions): YarnLook | null {
  whole("threads", opts.threads);
  if (!(opts.threads >= 2)) throw new RangeError(`weave: threads must be at least 2, got ${opts.threads}`);
  if (opts.threads % 2 !== 0) throw new RangeError(`weave: threads must be even so the over-under pattern repeats across the tile edge, got ${opts.threads}`);
  if (opts.weft !== undefined && opts.warp === undefined) throw new RangeError("weave: weft needs warp (a yarn-dyed cloth sets the warp's sett; the weft defaults to it)");
  if (opts.warp !== undefined) checkSett("warp", opts.warp, opts.threads);
  if (opts.weft !== undefined) checkSett("weft", opts.weft, opts.threads);
  const L0 = WEAVE_LOOK;
  whole("WEAVE_LOOK slubCells", L0.slubCells);
  whole("WEAVE_LOOK striations", L0.striations);
  whole("WEAVE_LOOK striationTilt", L0.striationTilt);
  if (!(L0.underShare >= 0 && L0.underShare <= 1)) throw new RangeError(`weave: underShare must be 0..1, got ${L0.underShare}`);
  const name = opts.yarn ?? "fine";
  if (name === "fine") return null;
  const y = (WEAVE_YARNS as Record<string, WeaveYarn>)[name];
  if (y === undefined) throw new RangeError(`weave: yarn must be one of fine, ${Object.keys(WEAVE_YARNS).join(", ")}; got ${JSON.stringify(name)}`);
  const L = yarnLook(y, opts.threads);
  for (const k of ["slubCells", "striations", "striationTilt", "plyCycles", "turnCycles", "fuzzCells", "heatherCells"] as const) whole(k, L[k]);
  if (!(L.underShare >= 0 && L.underShare <= 1)) throw new RangeError(`weave: underShare must be 0..1, got ${L.underShare}`);
  if (!(L.profilePower >= 1)) throw new RangeError(`weave: profilePower must be at least 1, got ${L.profilePower}`);
  if (!(L.slubPower >= 1)) throw new RangeError(`weave: slubPower must be at least 1, got ${L.slubPower}`);
  if (!(L.liftPower > 0 && L.liftPower <= 1)) throw new RangeError(`weave: liftPower must be in (0, 1], got ${L.liftPower}`);
  if (!(L.widthEnd > 0 && L.widthEnd <= L.widthMid && L.widthMid <= 1)) throw new RangeError(`weave: widths must hold 0 < widthEnd <= widthMid <= 1 (a yarn stays in its own pitch), got ${L.widthEnd}, ${L.widthMid}`);
  return L;
}

/** A GLSL function `float <name>(float id)`: the slot of thread `id` (wrapped by the sett's repeat) as the sett's runs give it. */
function settGlsl(name: string, sett: WeaveSett): string {
  const F = glFloat;
  const sum = sett.reduce((s, [, c]) => s + c, 0);
  let edge = 0;
  const lines = sett.map(([slot, count], k) => {
    edge += count;
    return k === sett.length - 1 ? `  return ${F(slot)};` : `  if (k < ${F(edge)}) return ${F(slot)};`;
  });
  return `float ${name}(float id) {
  float k = pkWrap(id, ${F(sum)}); // not-colour: the thread's place in the sett's repeat
${lines.join("\n")}
}`;
}

/** The field's fragment code (`field(uv, q)`), with every look number written in. Exported so a planted-fault page can copy it. */
export function weaveGlsl(opts: WeaveOptions): string {
  const L = checkLook(opts);
  const settFns = opts.warp !== undefined ? `\n${settGlsl("weaveWarpSlot", opts.warp)}\n${settGlsl("weaveWeftSlot", opts.weft ?? opts.warp)}` : "";
  return L === null ? fineGlsl(opts, settFns) : yarnGlsl(opts, L, settFns);
}

/** The fine yarn's code, written exactly as swatches/cloth was built (WEAVE_LOOK); a sett adds only the slot. */
function fineGlsl(opts: WeaveOptions, settFns: string): string {
  const finer = opts.threads / FINE_THREADS;
  const L = {
    ...WEAVE_LOOK,
    threadHeight: WEAVE_LOOK.threadHeight / finer,
    striationHeight: WEAVE_LOOK.striationHeight / finer,
    striationTilt: Math.round(WEAVE_LOOK.striationTilt * finer),
    slubCells: Math.max(1, Math.round(WEAVE_LOOK.slubCells * finer)),
  };
  const F = glFloat;
  const slotOut =
    opts.warp !== undefined
      ? `
  // Yarn-dyed: the yarn on top gives the slot (the material, so the colour), wrapped by the sett's repeat.
  float slot = warp.x >= weft.x ? weaveWarpSlot(pkWrap(floor(uv.x * n), n)) : weaveWeftSlot(pkWrap(floor(uv.y * n), n));
  return vec4(h, 1.0, clamp(${F(L.toneInk)} * tone, 0.0, 1.0), slot);`
      : `
  return vec4(h, 1.0, clamp(${F(L.toneInk)} * tone, 0.0, 1.0), 0.0);`;
  return `
uniform vec4 uWeave; // not-colour: threads per tile, unused, unused, unused${settFns}
// One thread family: the thread across axis a (x for a warp thread, y for a weft), running along b. Returns (height 0..1+, tone 0..1).
vec2 weaveThread(float a, float b, float n, float salt, vec2 seed, float parity) {
  float ia = floor(a * n);
  float f = fract(a * n) - 0.5;
  float id = pkWrap(ia, n); // not-colour: wrapped thread id
  float sgn = mod(id, 2.0) * 2.0 - 1.0; // not-colour: thread parity, -1 or 1
  float r = hash21(vec2(id, salt) + seed * 157.0); // not-colour: seeded thread number
  float thick = 1.0 + ${F(L.threadSpread)} * (r * 2.0 - 1.0);
  float lift = 0.5 + 0.5 * parity * (-sgn) * sin(3.14159265 * b * n); // not-colour: over (1) or under (0) along the thread
  float slub = pkTileNoise(vec2(b * ${F(L.slubCells)}, id * 0.37 + salt), vec2(${F(L.slubCells)}, n), seed + salt) * 0.5 + 0.5;
  float prof = max(0.0, 1.0 - 4.0 * f * f);
  float body = prof * (${F(L.underShare)} + (1.0 - ${F(L.underShare)}) * lift) * thick * (1.0 + ${F(L.slubShare)} * (slub - 0.5));
  // Fibre striations at the dial: fine ridges along the yarn, ${L.striations} per thread, tilted at the twist angle (${L.striationTilt} whole cycles along the tile), faded out finer than about 2 px.
  float fw = max(fwidth(a), fwidth(b)) * ${F(L.striations)} * n; // striation cycles per pixel
  float stri = sin(6.2831853 * (${F(L.striations)} * f + ${F(L.striationTilt)} * b + r)) * (1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, fw));
  float h = body + uDetail * ${F(L.striationHeight / L.threadHeight)} * prof * lift * stri;
  return vec2(h, mix(r, slub, ${F(1 - L.toneThread)}));
}
vec4 field(vec2 uv, vec2 q) {
${TILE_SEED}
  float n = uWeave.x;
  vec2 warp = weaveThread(uv.x, uv.y, n, 0.0, seed, 1.0);
  vec2 weft = weaveThread(uv.y, uv.x, n, 5.0, seed, -1.0);
  float h = ${F(L.threadHeight)} * max(warp.x, weft.x);
  float tone = warp.x >= weft.x ? warp.y : weft.y;${slotOut}
}
`;
}

/** A named yarn's code: floats fullest where they ride on top, heathered colour with the twist in it, ragged colour edges. */
function yarnGlsl(opts: WeaveOptions, L: YarnLook, settFns: string): string {
  const F = glFloat;
  const slubShaped = L.slubPower === 1 ? "" : `\n  slub = pow(max(slub, 0.0), ${F(L.slubPower)});`;
  const slubMid = L.slubPower === 1 ? "0.5" : F(Math.pow(0.5, L.slubPower));
  const ply =
    L.plyShare > 0
      ? `\n  // Ply grooves: ${L.plies} per turn of the twist, ${L.plyCycles} whole cycles along the tile, slanting at the twist angle; a groove cuts ${L.plyShare} of the height.
  float plyRidge = 0.5 + 0.5 * cos(6.2831853 * ${F(L.plies)} * turn); // not-colour: 1 on a ply's crown, 0 in a groove
  body *= 1.0 - ${F(L.plyShare)} * (1.0 - plyRidge);`
      : "";
  const fuzz =
    L.fuzzHeight > 0
      ? `\n  // Fuzz at the dial: loose fibre ends, a tiling noise of ${L.fuzzCells} cells per tile over threads and gaps alike, faded out finer than about 2 px.
  float zw = max(fwidth(uv.x), fwidth(uv.y)) * ${F(L.fuzzCells)};
  float fz = pkTileNoise(uv * ${F(L.fuzzCells)}, vec2(${F(L.fuzzCells)}), seed + 11.0) * 0.5 + 0.5;
  h += uDetail * ${F(L.fuzzHeight)} * fz * (1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, zw));`
      : "";
  const slotOut =
    opts.warp !== undefined
      ? `
  // Yarn-dyed: the yarn on top at the jittered point gives the slot (the material, so the colour), wrapped by the sett's repeat.
  float slot = onWarp ? weaveWarpSlot(pkWrap(floor(cu.x * n), n)) : weaveWeftSlot(pkWrap(floor(cu.y * n), n));`
      : `
  float slot = 0.0;`;
  return `
uniform vec4 uWeave; // not-colour: threads per tile, unused, unused, unused${settFns}
// One yarn: the thread across axis a (x for a warp thread, y for a weft), running along b. Returns (height 0..1+, ink 0..1).
vec2 weaveYarn(float a, float b, float n, float salt, vec2 seed, float parity) {
  float ia = floor(a * n);
  float f = fract(a * n) - 0.5;
  float id = pkWrap(ia, n); // not-colour: wrapped thread id
  float sgn = mod(id, 2.0) * 2.0 - 1.0; // not-colour: thread parity, -1 or 1
  float r = hash21(vec2(id, salt) + seed * 157.0); // not-colour: seeded thread number
  float thick = 1.0 + ${F(L.threadSpread)} * (r * 2.0 - 1.0);
  // Over (1) or under (0) along the thread: the sine raised to liftPower holds the float high along its length and dives at the crossing.
  float sw = parity * (-sgn) * sin(3.14159265 * b * n); // not-colour: the over-under sine
  float lift = 0.5 + 0.5 * sign(sw) * pow(abs(sw), ${F(L.liftPower)});
  float slub = pkTileNoise(vec2(b * ${F(L.slubCells)}, id * 0.37 + salt), vec2(${F(L.slubCells)}, n), seed + salt) * 0.5 + 0.5;${slubShaped}
  float swell = thick * (1.0 + ${F(L.slubShare)} * (slub - ${slubMid}));
  // The yarn is widest where it rides on top and narrows where it dives under, so a float swells in its middle.
  float width = min(1.0, (${F(L.widthEnd)} + ${F(L.widthMid - L.widthEnd)} * lift) * swell);
  float prof = max(0.0, 1.0 - pow(abs(2.0 * f) / width, ${F(L.profilePower)}));
  float body = prof * (${F(L.underShare)} + (1.0 - ${F(L.underShare)}) * lift) * swell;
  // The twist: ${L.turnCycles} whole turns along the tile, the phase slanting across the yarn at the twist angle.
  float turn = ${F(L.turnCycles)} * b + ${F(L.turnAcross)} * f + r; // not-colour: twist phase, in turns${ply}
  // Fibre striations at the dial: fine ridges along the yarn, ${L.striations} per thread, tilted at the twist angle (${L.striationTilt} whole cycles along the tile), faded out finer than about 2 px.
  float fw = max(fwidth(a), fwidth(b)) * ${F(L.striations)} * n; // striation cycles per pixel
  float stri = sin(6.2831853 * (${F(L.striations)} * f + ${F(L.striationTilt)} * b + r)) * (1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, fw));
  float h = body + uDetail * ${F(L.striationHeight / L.threadHeight)} * prof * lift * stri;
  // Colour inside the yarn, as ink (the darker fibre token): a share per thread and its slubs, a tone that wanders along it, and the twist (one ply, or one turn, lighter than the next).
  float wander = pkTileNoise(vec2(b * ${F(L.heatherCells)}, id * 0.53 + salt + 2.0), vec2(${F(L.heatherCells)}, n), seed + salt + 3.0) * 0.5 + 0.5;
  float hatch = 0.5 + 0.5 * cos(6.2831853 * turn); // not-colour: the twist's tone, one turn a cycle
  float ink = ${F(L.toneInk)} * mix(slub, r, ${F(L.toneThread)}) + ${F(L.heatherInk)} * wander + ${F(L.hatchInk)} * hatch;
  return vec2(h, ink);
}
vec4 field(vec2 uv, vec2 q) {
${TILE_SEED}
  float n = uWeave.x;
  vec2 warp = weaveYarn(uv.x, uv.y, n, 0.0, seed, 1.0);
  vec2 weft = weaveYarn(uv.y, uv.x, n, 5.0, seed, -1.0);
  float h = ${F(L.threadHeight)} * max(warp.x, weft.x);${fuzz}
  // Colour edges: which yarn's colour shows is read at a point moved by fibre noise up to half of ${F(L.edge)} tiles each way, so the edge
  // between two yarns is ragged over that width (fibres of each lie over the other), not a one-pixel line. Cells ${L.fuzzCells} per tile.
  vec2 jit = vec2(pkTileNoise(uv * ${F(L.fuzzCells)}, vec2(${F(L.fuzzCells)}), seed + 21.0), pkTileNoise(uv * ${F(L.fuzzCells)}, vec2(${F(L.fuzzCells)}), seed + 23.0)); // not-colour: fibre offset, about -1..1
  vec2 cu = uv + ${F(L.edge * 0.5)} * jit;
  vec2 cWarp = weaveYarn(cu.x, cu.y, n, 0.0, seed, 1.0);
  vec2 cWeft = weaveYarn(cu.y, cu.x, n, 5.0, seed, -1.0);
  bool onWarp = cWarp.x >= cWeft.x;
  float ink = onWarp ? cWarp.y : cWeft.y;${slotOut}
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), slot);
}
`;
}

export function weave(opts: WeaveOptions): Field {
  const writes: SheetChannel[] = opts.warp !== undefined ? ["height", "coverage", "ink", "slot"] : ["height", "coverage", "ink"];
  const field = shape({
    writes,
    tiles: true,
    uniforms: { uWeave: [opts.threads, 0, 0, 0] },
    glsl: weaveGlsl(opts),
  });
  return { ...field, props: { ...opts }, with: (p) => weave({ ...opts, ...p } as WeaveOptions) };
}
