// `brushed`: dried brush marks on painted trim, seamless across one tile, for a swatch (a tileable material). One tile is one square of
// painted board. The brush ridges run along one axis (up the tile for angle 0, across it for angle 90) over a faint ghost of the wood's
// grain. It writes height, coverage and ink:
// - height, in short-side units: the ridges. Each is a sine of a phase that climbs `strokes` whole cycles across the tile and wanders by a
//   seeded tiling noise (so the ridges meander and never fold: the wander's slope stays far under the climb's), with a weaker third
//   harmonic for the uneven, bristle-clump edge, and an amplitude that swells and fades along the stroke (a tiling noise stretched
//   along it). A ridge finer than about 2 px fades out (`fwidth` of its phase), so a small picture holds no aliased ridge.
// - ink, the paint's coverage over the bare wood: paint is printed from the page's ink token over its ground token, so ink 1 is
//   paint alone. The ink falls a little where the grain telegraphs through (a streak noise stretched along the grain, plus fine fibres
//   at the detail dial), letting the ground (the wood) show faintly. The paint's low gloss comes from the kit's ink (spec 0.08, rough 0.5).
//
// Tiling: `strokes` is a whole number, so the phase gains a whole number of cycles across the tile; every noise is a tiling noise with
// whole cell counts; the angle is 0 or 90 only, since a ridge at another angle has no whole count along both axes. The field sets
// `tiles: true`. Every look number is `BRUSHED_LOOK` below, each with its row in swatches/trim_paint/notes.md.
import type { Field } from "../types.ts";
import { glFloat } from "./wood.ts";
import { shape } from "./shape.ts";

export type BrushedOptions = {
  /** Brush ridges per tile across the stroke direction (a whole number, at least 1). */
  strokes: number;
  /** The stroke direction in degrees: 0 runs the ridges up the tile (along y), 90 across it (along x). No other angle tiles. */
  angle: 0 | 90;
};

/** The field's fixed look numbers (each has its row in swatches/trim_paint/notes.md, cited or "builder"). Lengths in tiles (1 tile is the swatch's width). */
export const BRUSHED_LOOK = {
  /** A ridge's peak height above its trough's middle, in tiles (0.00004 of a 0.5 m tile is 20 um: 40 um peak to valley). */
  ridgeHeight: 0.00004,
  /** The third harmonic's share of the ridge's height, and its seeded phase's place in the ridge. */
  harmonic3: 0.25,
  /** The ridge phase wanders by up to this many cycles (a tiling noise, cells across and along the stroke, whole). The wander's slope must stay under the climb's: checked. */
  wanderCycles: 0.6,
  wanderCells: [12, 6] as const,
  /** The ridge's amplitude is ampMin + (1 - ampMin) x a tiling noise along the stroke (cells across and along, whole). */
  ampMin: 0.2,
  ampCells: [25, 5] as const,
  /** A ridge finer than this many cycles per pixel starts to fade out, and is gone at the second number (0.5 is 2 px per cycle). */
  fadeFrom: 0.35,
  fadeTo: 0.5,
  /** The most of the ground the grain's ghost shows through the paint (ink falls from 1 by up to this), the fine fibres' share at detail 1. */
  ghostInk: 0.1,
  fibreInk: 0.04,
  /** Ghost lattice: cells across the grain and along it (whole); fibre lattice likewise. */
  ghostCells: [160, 4] as const,
  fibreCells: [480, 12] as const,
} as const;

/** Throws unless `x` is a whole number: a lattice count that must divide into the tile. */
function whole(name: string, x: number): number {
  if (!Number.isInteger(x)) throw new RangeError(`brushed: ${name} must be a whole number so the field tiles, got ${x}`);
  return x;
}

/** Throws unless every count that has to be whole for the field to repeat is whole, and a ridge's wander never turns its phase back (checked once, when a field is built). */
function checkLook(opts: BrushedOptions): void {
  const L = BRUSHED_LOOK;
  whole("strokes", opts.strokes);
  if (!(opts.strokes >= 1)) throw new RangeError(`brushed: strokes must be at least 1, got ${opts.strokes}`);
  if (opts.angle !== 0 && opts.angle !== 90) throw new RangeError(`brushed: angle must be 0 or 90 so the field tiles (a ridge at another angle has no whole count along both axes), got ${opts.angle}`);
  [...L.wanderCells, ...L.ampCells, ...L.ghostCells, ...L.fibreCells].forEach((x, i) => whole(`BRUSHED_LOOK count ${i}`, x));
  // The wander is wanderCycles x a value noise (slope under 3 x its cells per tile: smoothstep's 1.5 times a step of up to 2), the climb is strokes cycles per tile.
  const wanderSlope = L.wanderCycles * 3 * Math.max(...L.wanderCells);
  if (!(wanderSlope < opts.strokes)) throw new RangeError(`brushed: the ridge wander (slope up to ${wanderSlope} cycles per tile) must stay under strokes (${opts.strokes}) so no ridge folds back`);
}

/** The field's fragment code (`field(uv, q)`), with every `BRUSHED_LOOK` number written in. Exported so a planted-fault page can copy it. */
export function brushedGlsl(opts: BrushedOptions): string {
  checkLook(opts);
  const L = BRUSHED_LOOK;
  const F = glFloat;
  return `
uniform vec4 uBrush; // not-colour: strokes per tile, angle flag (0 along y, 1 along x), unused, unused
vec4 field(vec2 uv, vec2 q) {
  float strokes = uBrush.x;
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0)); // not-colour: noise seed offsets
  // a runs across the ridges, b along them (the stroke direction).
  vec2 ab = uBrush.y > 0.5 ? uv.yx : uv; // not-colour: across and along coordinates
  float a = ab.x, b = ab.y;
  vec2 wc = vec2(${F(L.wanderCells[0])}, ${F(L.wanderCells[1])}); // not-colour: wander lattice cells across and along
  float wander = pkTileNoise(vec2(a, b) * wc, wc, seed + 3.1);
  float phase = strokes * a + ${F(L.wanderCycles)} * wander;
  float fw = fwidth(phase); // cycles per pixel
  float fade1 = 1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, fw);
  float fade3 = 1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, 3.0 * fw);
  vec2 ac = vec2(${F(L.ampCells[0])}, ${F(L.ampCells[1])}); // not-colour: amplitude lattice cells across and along
  float amp = ${F(L.ampMin)} + (1.0 - ${F(L.ampMin)}) * (pkTileNoise(vec2(a, b) * ac, ac, seed + 9.7) * 0.5 + 0.5);
  float ph3 = hash11(uSeed * 0.77 + 2.0);
  float ridge = fade1 * sin(6.2831853 * phase) + ${F(L.harmonic3)} * fade3 * sin(6.2831853 * (3.0 * phase + ph3));
  float h = ${F(L.ridgeHeight)} * amp * ridge;
  // The grain's ghost: a streak noise along the grain (the stroke direction), and fine fibres at the dial.
  vec2 gc = vec2(${F(L.ghostCells[0])}, ${F(L.ghostCells[1])}); // not-colour: ghost lattice cells across and along
  float ghost = pkTileNoise(vec2(a, b) * gc, gc, seed + 13.3) * 0.5 + 0.5;
  vec2 fc = vec2(${F(L.fibreCells[0])}, ${F(L.fibreCells[1])}); // not-colour: fibre lattice cells across and along
  float fibre = pkTileNoise(vec2(a, b) * fc, fc, seed + 17.9);
  float ink = 1.0 - ${F(L.ghostInk)} * ghost - uDetail * ${F(L.fibreInk)} * (fibre * 0.5 + 0.5);
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), 0.0);
}
`;
}

export function brushed(opts: BrushedOptions): Field {
  const field = shape({
    writes: ["height", "coverage", "ink"],
    tiles: true,
    uniforms: { uBrush: [opts.strokes, opts.angle === 90 ? 1 : 0, 0, 0] },
    glsl: brushedGlsl(opts),
  });
  return { ...field, props: { ...opts }, with: (p) => brushed({ ...opts, ...p } as BrushedOptions) };
}
