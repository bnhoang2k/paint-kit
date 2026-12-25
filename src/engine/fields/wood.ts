// `wood`: a flat-sawn oak desk top, glued from boards, seamless across one tile, for a swatch (a tileable material). One tile is one
// square of top with the grain running up the tile (along y). It writes height, coverage and ink:
// - ink, the wood's colour: the growth rings, seen as the earlywood band of each ring (darker, where oak's large pores sit) against the
//   smooth, lighter latewood; open pores (short dark dashes along the grain, in the earlywood only); a faint broad blotch and a mineral
//   streak; fine fibre streaks. The material prints it from the page's ink token over its ground token. Pores and fibres are fine
//   structure, so they ride the detail dial; rings and figure do not.
// - height, in short-side units: a faint step where the latewood stands proud of the earlywood, the pores' dips and the fibres at detail.
//   A sanded, oiled top is nearly flat, so the colour carries the look (a page draws it with `materials.matte({ colourLed })`).
//
// The ring coordinate comes from the log, not from bows added to straight lines. A tree's rings are nested cones about its pith; a flat
// saw cut is a plane at a distance d from the pith, tipped off the pith's axis by a small angle (grain runout). On the cut, the radius at a
// point a distance X across the board from the pith line is R = sqrt(X^2 + d^2), and the plane's tip adds rings along the board, so the
// ring coordinate is r = year(R / w) + M v, with w the mean ring width and M the rings the cut climbs per tile along the grain. Each ring's
// line is then a hyperbola-like arch whose tip points along the board (where the cut is tangent to that ring), arches nest and stack along
// the board (one tip every 1 / M tile), and far from the pith line the lines run near straight, slanting by the runout. That is the
// cathedral figure of flat-sawn oak, and the arches are as broad as the board allows (half-width about sqrt(2 d w M dv) a distance dv
// below a tip). `year` maps radius to growth years with uneven ring widths (a seeded smooth noise of the radius that never turns back).
// Each board's arches progress unevenly, as a real log's do (fix round 5): the climb along the board is a seeded sum of harmonics, so
// the tips bunch and spread and successive arches broaden where the climb slows and narrow where it speeds; and the pith line wanders
// across the board (the log's crook), so the tips wander sideways and the arches lean. Neither makes a closed loop (an "eye", which
// reads as a knot): r has a local extreme only where both its slopes are 0; across the board that happens only on the tip line, where
// dR/dX = 0, and there the pith's wander moves R by dR/dX x the wander = 0, so dr/dv = M x the climb's slope, which stays above 0
// (the harmonics' weights sum under 1). The cut's depth d stays fixed per board: its change would move R at the tip too.
//
// Tiling: the top is `boards` boards across one tile, each its own log (pith place, d, M, its direction along the board and its noise come
// from the seed and the board's index), with a straight glue joint between boards, as a glued oak top has. Across the tile the boards
// repeat; along it, M is a whole number, so r(v + 1) = r(v) + M and every ring-profile value (which reads fract(r)) repeats; every other
// noise is a tiling noise, depends on the radius only, or is periodic in v. So the field repeats exactly and sets `tiles: true`. The ring profile is
// band-limited by the pixel footprint (`fwidth(r)`): a ring finer than about 2 px fades to its average colour, the earlywood share of its
// width, so where rings are too fine to draw, wide rings still read lighter and narrow ones darker, as on real wood seen from afar. Every
// look number is `WOOD_LOOK` below, each with its row in swatches/wood/notes.md.
//
// Pores are drawn by area (fix round 5): each pore cell holds one vessel, a line `vessel` wide (tile units) at a seeded place across
// the cell, and a pixel prints the share of its footprint the line covers (an exact box filter), so the mean pore ink over a region is
// the vessels' area share there at any resolution: a 640, 1024 or 2048 px picture carries the same mean pore ink, and a close view
// shows each vessel at its true width.
import type { Field } from "../types.ts";
import { shape } from "./shape.ts";

export type WoodOptions = {
  /** Growth rings per tile at the mean ring width (the mean width is 1 / rings of a tile); at least 1. */
  rings: number;
  /** How far the cut climbs through the rings along the board, 0 (straight lines, no arches) to 1 (the full runout, `WOOD_LOOK.runout`). */
  figure: number;
  /** How many pores, 0 (none) to 1 (open-grained, as oak). */
  pores: number;
};

/** The field's fixed look numbers (each has its row in swatches/wood/notes.md, cited or "builder"). Lengths in tiles (1 tile is the swatch's width). */
export const WOOD_LOOK = {
  /** Boards glued across one tile (whole). */
  boards: 2,
  /** The pith line's place across its board: the board's middle plus up to this share of the board either side. */
  pithSpread: 0.22,
  /** The cut's distance from the pith, in tiles, from the first number to the second (seeded per board). */
  depth: [0.25, 0.5] as const,
  /** Rings the cut climbs per tile along the grain at figure 1 (seeded per board, rounded to a whole number so the board tiles). */
  runout: [2, 4] as const,
  /**
   * The climb is uneven along the board (the log's taper): v is replaced by v + sum of a_n sin(2 pi (n v + phase_n)) / (2 pi n) for
   * n = 1 to `climbHarmonics`, with seeded weights a_n (squared hashes, so a few lead) that sum to `climbWobble` (under 1, so the climb never stops: no closed loop) and
   * seeded phases, per board. The arch tips bunch and spread, and arches broaden where the climb slows.
   */
  climbWobble: 0.8,
  climbHarmonics: 8,
  /**
   * The pith line wanders across its board along the grain (the log's crook): pith + sum of p_n sin(2 pi (n v + phase_n)) for n = 1, 2,
   * seeded weights summing to this many tiles, per board. The tips wander sideways and the arches lean (no closed loop: header).
   */
  pithWander: 0.012,
  /** Eccentric growth: the radius gains up to this share of X on one side of the pith (seeded per board), so the two sides differ. */
  eccentric: 0.15,
  /**
   * Uneven ring widths: year = rho + widthShift x widthCell x a smooth noise of rho / widthCell (a value noise; widthShift x 1.5 must
   * stay under 1 so year never turns back). A ring is w / (1 +- 1.5 widthShift) / (1 +- eccentric) wide: at 240 rings per 0.6 m tile,
   * 2.5 / 1.405 / 1.15 = 1.55 mm to 2.5 / 0.595 / 0.85 = 4.94 mm, inside 1 to 5 mm.
   */
  widthShift: 0.27,
  widthCell: 1.6,
  /** The earlywood band's radial width, in tiles, and the band's share of a ring kept between these two numbers. */
  earlywood: 0.001,
  earlyShare: [0.12, 0.65] as const,
  /** The band's edges, in rings: no softer than this, and never sharper than one pixel's footprint. Both edges alike, so the band never reads as a lit bevel. */
  edge: 0.02,
  /** A ring finer than this many rings per pixel starts to fade to its average colour, and is fully faded at the second number (2 px is 0.5 rings per px). */
  fadeFrom: 0.3,
  fadeTo: 0.5,
  /** Each ring's darkness varies: strengthMin + strengthRange x a smooth noise of the year, cells of this many rings. */
  strengthMin: 0.75,
  strengthRange: 0.5,
  strengthCell: 3,
  /** Ink of the earlywood band at full strength, a pore at full detail, the broad blotch, the mineral streak, the fibres at detail 1. */
  earlyInk: 0.32,
  poreInk: 0.4,
  blotchInk: 0.07,
  streakInk: 0.05,
  fibreInk: 0.04,
  /** Blotch lattice cells per tile (whole, both ways) and octaves; streak lattice cells across and along. */
  blotchCells: 2,
  blotchOctaves: 3,
  streakCells: [40, 3] as const,
  /**
   * An oak earlywood vessel's width, in tiles (290 um on the 0.6 m tile: the Hamburg wood atlas's mean tangential vessel diameter,
   * 130-290-420 um). Each vessel is a line this wide, and a pixel prints the share of its footprint the line covers, so the pores'
   * mean ink does not depend on the resolution: a dash drawn a pixel wide at full ink would be a vessel several times too wide.
   */
  vessel: 0.29 / 600,
  /** Pore lattice: cells across and along one tile (whole); one vessel per cell, its line placed within the cell's middle `poreJitter` share. */
  poreCells: [300, 100] as const,
  poreJitter: 0.5,
  /** A pore is the pore noise over a threshold: poreThreshold - poreSlope x pores x detail, soft over poreWidth (the noise is about -1..1). */
  poreThreshold: 0.75,
  poreSlope: 0.75,
  poreWidth: 0.12,
  /** Heights, short-side units (1 is one tile): the latewood's step, a pore's dip, the fibre ripple at detail 1. */
  ringHeight: 0.0001,
  poreHeight: 0.0005,
  fibreHeight: 0.0001,
  /** Fibre lattice: cells across one tile, along it. */
  fibreCells: [192, 12] as const,
} as const;

/** A GLSL float literal: always has a decimal point (a whole value would otherwise read as an int), never an exponent. */
export function glFloat(x: number): string {
  if (!Number.isFinite(x)) throw new RangeError(`wood: ${x} is not a GLSL float`);
  const s = String(x);
  if (/e/i.test(s)) return x.toFixed(10).replace(/0+$/, "").replace(/\.$/, ".0");
  return s.includes(".") ? s : `${s}.0`;
}

/** Throws unless `x` is a whole number: a lattice count that must divide into the tile. */
function whole(name: string, x: number): number {
  if (!Number.isInteger(x)) throw new RangeError(`wood: ${name} must be a whole number so the field tiles, got ${x}`);
  return x;
}

/** Throws unless every count that has to be whole for the field to repeat is whole, and `year` never turns back (checked once, when a field is built). */
function checkLook(): void {
  const L = WOOD_LOOK;
  [L.boards, L.blotchCells, ...L.streakCells, ...L.poreCells, ...L.fibreCells].forEach((x, i) => whole(`WOOD_LOOK count ${i}`, x));
  // The value noise's slope is at most 1.5 (smoothstep's) times the largest step between two values (1), so year' >= 1 - widthShift x 1.5.
  if (!(L.widthShift * 1.5 < 1)) throw new RangeError(`wood: widthShift ${L.widthShift} x 1.5 is not under 1, so year could turn back and rings fold`);
  if (!(L.climbWobble < 1)) throw new RangeError(`wood: climbWobble ${L.climbWobble} is not under 1, so the climb could stop and close a loop`);
  whole("WOOD_LOOK climbHarmonics", L.climbHarmonics);
  if (!(L.eccentric < 1)) throw new RangeError(`wood: eccentric ${L.eccentric} is not under 1, so the radius could turn back`);
}

/** The field's fragment code (`field(uv, q)`), with every `WOOD_LOOK` number written in. Exported so a planted-fault page can copy it. */
export function woodGlsl(): string {
  checkLook();
  const L = WOOD_LOOK;
  const F = glFloat;
  return `
uniform vec4 uWood; // not-colour: rings per tile, figure 0..1, pores 0..1, unused
// A smooth value noise of x (cells of 1), seeded by k: its value and its slope d/dx.
vec2 woodNoise1(float x, float k) {
  float i = floor(x), f = x - i;
  float a = hash11(i * 1.731 + k), b = hash11((i + 1.0) * 1.731 + k);
  float s = f * f * (3.0 - 2.0 * f);
  return vec2(mix(a, b, s), (b - a) * 6.0 * f * (1.0 - f)); // not-colour: a value and its slope
}
// A board's uneven climb along the grain, periodic in y with period 1 (a tile): y + sum of a_n sin(2 pi (n y + phase_n)) / (2 pi n),
// seeded weights a_n summing to the wobble (its slope stays above 1 - the wobble, so the climb never stops).
float woodClimb(float y, float k) {
  float total = 0.0, sum = 0.0;
  // Squared weights, so a few harmonics lead and the progression is irregular rather than an even ripple.
  for (int n = 1; n <= ${L.climbHarmonics}; n++) { float h = hash11(k + 0.71 + float(n) * 0.137); total += h * h; }
  for (int n = 1; n <= ${L.climbHarmonics}; n++) {
    float fn = float(n);
    float h = hash11(k + 0.71 + fn * 0.137);
    float a = ${F(L.climbWobble)} * h * h / total;
    sum += a * sin(6.2831853 * (fn * y + hash11(k + 0.79 + fn * 0.211))) / (6.2831853 * fn);
  }
  return y + sum;
}
// A board's pith wander across it, periodic in y: sum of p_n sin(2 pi (n y + phase_n)) for n = 1, 2, seeded weights summing to the wander.
float woodPithWander(float y, float k) {
  float w1 = hash11(k + 0.31), w2 = hash11(k + 0.37);
  return ${F(L.pithWander)} * (w1 * sin(6.2831853 * (y + hash11(k + 0.41))) + w2 * sin(6.2831853 * (2.0 * y + hash11(k + 0.43)))) / (w1 + w2);
}
// The share of the pixel footprint [x - px / 2, x + px / 2] that a line [c - lw / 2, c + lw / 2] covers (all in tiles): an exact box filter.
float woodLineCover(float x, float c, float lw, float px) {
  return max(0.0, min(x + 0.5 * px, c + 0.5 * lw) - max(x - 0.5 * px, c - 0.5 * lw)) / px;
}
vec4 field(vec2 uv, vec2 q) {
  float rings = uWood.x, figure = uWood.y, pores = uWood.z;
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0)); // not-colour: noise seed offsets
  float w = 1.0 / rings; // the mean ring width, in tiles
  // The board this point lies on, and where across it (fract: the export's shift can move uv outside 0..1).
  float across = fract(uv.x) * ${F(L.boards)};
  float b = floor(across);
  float bx = (across - b) / ${F(L.boards)};
  float k = b * 17.0 + uSeed * 3.71; // the board's own seed
  float pith = (0.5 + ${F(L.pithSpread)} * (2.0 * hash11(k + 0.13) - 1.0)) / ${F(L.boards)};
  float d = mix(${F(L.depth[0])}, ${F(L.depth[1])}, hash11(k + 0.29));
  float m = floor(figure * mix(${F(L.runout[0])}, ${F(L.runout[1])}, hash11(k + 0.47)) + 0.5); // whole, so the board tiles along the grain
  m *= hash11(k + 0.61) < 0.5 ? -1.0 : 1.0; // which way the board's arches point
  float ecc = ${F(L.eccentric)} * (2.0 * hash11(k + 0.83) - 1.0);
  // The radius on the cut, in mean rings, and the growth year at that radius (uneven ring widths). The pith wanders along the board.
  float x = bx - pith - woodPithWander(uv.y, k);
  float rho = (sqrt(x * x + d * d) + ecc * x) / w;
  vec2 wn = woodNoise1(rho / ${F(L.widthCell)}, k * 0.37 + 11.0);
  float year = rho + ${F(L.widthShift * L.widthCell)} * wn.x;
  float yearSlope = 1.0 + ${F(L.widthShift)} * wn.y; // years per mean ring: a ring here is w / yearSlope wide
  // The climb along the board, uneven but always forward (climbWobble), so tips bunch and spread; periodic in v, so the board tiles.
  float r = year + m * woodClimb(uv.y, k);
  float fw = fwidth(r); // rings per pixel
  float fade = smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, fw);
  float t = fract(r);
  // The earlywood band: the first part of each ring, as wide as oak's band of large pores, so its share grows as the ring narrows.
  float e = clamp(${F(L.earlywood)} * yearSlope / w, ${F(L.earlyShare[0])}, ${F(L.earlyShare[1])});
  float soft = max(${F(L.edge)}, fw);
  float band = smoothstep(0.0, soft, t) * (1.0 - smoothstep(e, e + soft, t));
  // Band-limit: a ring finer than about 2 px fades to its mean, the band's share.
  float eb = mix(band, e, fade);
  vec2 sn = woodNoise1(year / ${F(L.strengthCell)}, k * 0.53 + 29.0);
  float strength = ${F(L.strengthMin)} + ${F(L.strengthRange)} * sn.x;
  // Blotch and mineral streak (tiling noise; the streak is long along the grain).
  vec2 bc = vec2(${F(L.blotchCells)}); // not-colour: blotch lattice cells
  float blotch = pkTileFbm(uv * bc, bc, ${L.blotchOctaves}, seed + 7.7) * 0.5 + 0.5;
  vec2 sc = vec2(${F(L.streakCells[0])}, ${F(L.streakCells[1])}); // not-colour: streak lattice cells across and along
  float streak = pkTileNoise(uv * sc, sc, seed + 11.3) * 0.5 + 0.5;
  // Pores: one vessel per pore cell, a line one vessel wide (WOOD_LOOK.vessel) along the grain at a seeded place across the cell, drawn where the pore noise
  // (read on the line, so a dash runs along it) is over the threshold, only in the earlywood band; fine structure, so the dial scales
  // them. A pixel prints the share of its footprint each line covers (the cell's and its two neighbours'), so the mean is the vessels'
  // area share at any resolution.
  vec2 pc = vec2(${F(L.poreCells[0])}, ${F(L.poreCells[1])}); // not-colour: pore lattice cells across and along
  float thr = ${F(L.poreThreshold)} - ${F(L.poreSlope)} * pores * uDetail;
  float px = max(fwidth(uv.x), 1e-6); // tiles per pixel across
  float ci = floor(uv.x * pc.x), rj = mod(floor(uv.y * pc.y), pc.y);
  float pore = 0.0;
  for (int j = -1; j <= 1; j++) {
    float cj = ci + float(j);
    float c = (cj + 0.5 + ${F(L.poreJitter)} * (hash11(mod(cj, pc.x) * 1.913 + rj * 0.173 + uSeed * 0.59) - 0.5)) / pc.x;
    float pn = pkTileNoise(vec2(c, uv.y) * pc, pc, seed + 19.9);
    pore += smoothstep(thr, thr + ${F(L.poreWidth)}, pn) * woodLineCover(uv.x, c, ${F(L.vessel)}, px);
  }
  pore = min(pore, 1.0) * eb;
  // Fibres: a fine streak along the grain, scaled by the dial.
  vec2 fc = vec2(${F(L.fibreCells[0])}, ${F(L.fibreCells[1])}); // not-colour: fibre lattice cells across and along
  float fibre = pkTileNoise(uv * fc, fc, seed + 23.1);
  float ink = ${F(L.earlyInk)} * eb * strength + ${F(L.poreInk)} * pore + ${F(L.blotchInk)} * blotch + ${F(L.streakInk)} * streak + uDetail * ${F(L.fibreInk)} * fibre;
  float h = ${F(L.ringHeight)} * (1.0 - eb) - ${F(L.poreHeight)} * pore + uDetail * ${F(L.fibreHeight)} * fibre;
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), 0.0);
}
`;
}

export function wood(opts: WoodOptions): Field {
  const field = shape({
    writes: ["height", "coverage", "ink"],
    tiles: true,
    uniforms: {
      uWood: [Math.max(1, opts.rings), Math.min(1, Math.max(0, opts.figure)), Math.min(1, Math.max(0, opts.pores)), 0],
    },
    glsl: woodGlsl(),
  });
  return { ...field, props: { ...opts }, with: (p) => wood({ ...opts, ...p } as WoodOptions) };
}
