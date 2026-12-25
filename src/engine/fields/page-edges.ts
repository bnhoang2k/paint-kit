// `pageEdges`: the side of a book's page block seen edge-on, seamless across one tile, for a swatch (a tileable material). One tile is one square
// of the cut edge, leaves stacked up the tile (up v) and running across it (along u). It writes height, coverage and ink:
// - height, in short-side units (1 is one tile): each leaf is a thin ridge, a rounded edge (high in its middle, falling to 0 at its two sides)
//   followed by a gap down to 0. Each leaf has its own seeded gap (a share of the pitch) and its own seeded protrusion, and a slow tiling noise
//   along the leaf lifts and lowers it, so the gaps and the heights are uneven. The ridges are the page block's macro relief and are always there;
//   the detail dial adds paper-fibre roughness along each ridge (fine tiling noise, `fibreCells` per tile each way).
// - ink: a faint tone per leaf (seeded) plus a dark share in the gaps (dust and shadow in the crack), so the block is not one flat tone.
//
// Tiling: `leaves` is a whole number, every noise is a tiling noise with whole cell counts, leaf ids are wrapped by `leaves`, and the field sets
// `tiles: true`. Anti-alias rule (the kit's, not a look number): no transition is drawn narrower than about 1 px (`aaPx`, builder, standing for
// Nyquist). The gaps (0.12 to 0.4 of a pitch) and the ridge sides are sub-pixel at a 4 px pitch, so each pixel is the mean of 8 taps across a 1 px box
// along the leaf coordinate (from fwidth); live page and exported pictures run the same code. Every look number is `PAGE_EDGES_LOOK` below, each with its row in swatches/pages/notes.md.
import type { Field } from "../types.ts";
import { glFloat } from "./wood.ts";
import { shape } from "./shape.ts";

export type PageEdgesOptions = {
  /** Leaves (visible ridges) per tile: a whole number, at least 2 (160 on a 6 cm tile is 0.375 mm a leaf). */
  leaves: number;
};

/** The field's fixed look numbers (each has its row in swatches/pages/notes.md, "builder" with its reason). Lengths in tiles (1 tile is the swatch's width, 6 cm). */
export const PAGE_EDGES_LOOK = {
  /** The tallest a leaf stands, in tiles (0.0045 of 6 cm is 0.27 mm). */
  leafHeight: 0.0045,
  /** A leaf's protrusion is this share of leafHeight at least (a seeded number takes it up to 1). */
  protrudeMin: 0.35,
  /** A leaf's gap is a seeded share of its pitch, between these. */
  gapMin: 0.12,
  gapMax: 0.4,
  /** The cross-section's sharpness: height = 1 - |2u - 1|^profilePower across the ridge (2: a soft rounded ridge, mean 1 - 1/3 = 2/3; the owner's decision of 2026-12-04, rounder ridges). */
  profilePower: 2,
  profileMean: 2 / 3,
  /** Along each leaf, a tiling noise with this many cells per tile (whole) lifts or lowers it by up to this share. */
  alongCells: 6,
  alongShare: 0.25,
  /** Paper-fibre roughness, the detail dial's fine structure: a tiling noise with this many cells per tile each way (whole; 1200 on 6 cm is 0.05 mm), height at detail 1 in tiles (0.0003 of 6 cm is 0.018 mm). A bump finer than about 2 px fades out. */
  fibreCells: 1200,
  fibreHeight: 0.0003,
  fadeFrom: 0.35,
  fadeTo: 0.5,
  /** Anti-alias box width along the leaf coordinate, in pixels: the kit's rule (no transition drawn narrower than a pixel is above Nyquist), builder, standing for Nyquist. */
  aaPx: 1.0,
  /** Ink coverage: toneInk scales a seeded leaf share (toneLeaf) plus a gap share (toneGap), 0..1 each. */
  toneInk: 0.5,
  toneLeaf: 0.5,
  toneGap: 0.5,
} as const;

/** Throws unless `x` is a whole number. */
function whole(name: string, x: number): number {
  if (!Number.isInteger(x)) throw new RangeError(`pageEdges: ${name} must be a whole number so the field tiles, got ${x}`);
  return x;
}

/** Throws unless `leaves` is a whole number of at least 2 and the look numbers are sound (checked once, when a field is built). */
function checkLook(opts: PageEdgesOptions): void {
  const L = PAGE_EDGES_LOOK;
  whole("leaves", opts.leaves);
  if (!(opts.leaves >= 2)) throw new RangeError(`pageEdges: leaves must be at least 2, got ${opts.leaves}`);
  whole("PAGE_EDGES_LOOK alongCells", L.alongCells);
  whole("PAGE_EDGES_LOOK fibreCells", L.fibreCells);
  if (!(L.gapMin > 0 && L.gapMin <= L.gapMax && L.gapMax < 1)) throw new RangeError(`pageEdges: the gap range must be 0 < gapMin <= gapMax < 1, got ${L.gapMin}..${L.gapMax}`);
}

/** The field's fragment code (`field(uv, q)`), with every `PAGE_EDGES_LOOK` number written in. Exported so a planted-fault page can copy it. */
export function pageEdgesGlsl(opts: PageEdgesOptions): string {
  checkLook(opts);
  const L = PAGE_EDGES_LOOK;
  const TAPS = 8;
  const F = glFloat;
  return `
uniform vec4 uPages; // not-colour: leaves per tile, unused, unused, unused
// One leaf sample at (x, y): (height, profile, cover, tone number). Called at several taps across the pixel (the anti-alias rule below).
vec4 pageLeaf(float x, float y, float n, vec2 seed) {
  float t = fract(y * n);
  float id = floor(mod(floor(y * n) + 0.5, n)); // not-colour: wrapped leaf id
  float rGap = hash21(vec2(id, 1.0) + seed * 157.0); // not-colour: seeded gap number
  float rLift = hash21(vec2(id, 2.0) + seed * 157.0); // not-colour: seeded protrusion number
  float rTone = hash21(vec2(id, 3.0) + seed * 157.0); // not-colour: seeded tone number
  float gap = ${F(L.gapMin)} + ${F(L.gapMax - L.gapMin)} * rGap;
  float body = 1.0 - gap;
  float u = t / body;
  float prof = u <= 1.0 ? 1.0 - pow(abs(2.0 * u - 1.0), ${F(L.profilePower)}) : 0.0;
  float along = pkTileNoise(vec2(x * ${F(L.alongCells)}, id * 0.37 + 3.1), vec2(${F(L.alongCells)}, n), seed);
  float lift = ${F(L.leafHeight)} * (${F(L.protrudeMin)} + (1.0 - ${F(L.protrudeMin)}) * rLift) * (1.0 + ${F(L.alongShare)} * along);
  return vec4(lift * prof, prof, smoothstep(0.0, 0.2, prof), rTone);
}
vec4 field(vec2 uv, vec2 q) {
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0)); // not-colour: noise seed offsets
  float n = uPages.x;
  // Anti-alias rule (the kit's, not a look number): the gaps and the ridge sides are drawn narrower than a pixel, which is above Nyquist, so the
  // live page and the exported pictures would alias differently. Each pixel is the mean of ${TAPS} taps across a box along the leaf coordinate,
  // ${F(L.aaPx)} px wide (from fwidth; builder, standing for Nyquist), so no transition is drawn narrower than that. Once the ridges are finer than
  // about 2 px the box grows to a whole pitch (the fade), so the pixel is the leaf's mean.
  float fwY = fwidth(uv.y);
  float fade = smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, fwY * n);
  float span = ${F(L.aaPx)} * fwY + fade / n;
  vec4 avg = vec4(0.0);
  for (int i = 0; i < ${TAPS}; i++) avg += pageLeaf(uv.x, uv.y + ((float(i) + 0.5) / ${F(TAPS)} - 0.5) * span, n, seed);
  avg /= ${F(TAPS)};
  float cover = avg.z;
  float prof = avg.y;
  // Paper-fibre roughness at the dial, on the ridge only: fine tiling noise, faded out finer than about 2 px.
  float fibreFade = 1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, max(fwidth(uv.x), fwY) * ${F(L.fibreCells)});
  float fibre = pkTileNoise(uv * ${F(L.fibreCells)}, vec2(${F(L.fibreCells)}), seed + 9.0) * uDetail * ${F(L.fibreHeight)} * fibreFade;
  float h = avg.x + fibre * prof;
  float ink = clamp(${F(L.toneInk)} * (${F(L.toneLeaf)} * avg.w + ${F(L.toneGap)} * (1.0 - cover)), 0.0, 1.0);
  return vec4(h, 1.0, ink, 0.0);
}
`;
}

export function pageEdges(opts: PageEdgesOptions): Field {
  const field = shape({
    writes: ["height", "coverage", "ink"],
    tiles: true,
    uniforms: { uPages: [opts.leaves, 0, 0, 0] },
    glsl: pageEdgesGlsl(opts),
  });
  return { ...field, props: { ...opts }, with: (p) => pageEdges({ ...opts, ...p } as PageEdgesOptions) };
}
