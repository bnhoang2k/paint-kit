// `plaster`: a hand-trowelled lime or gypsum plaster wall, seamless across one tile, for a swatch (a tileable material). One tile is one
// square of wall. It writes height, coverage and ink:
// - height, in short-side units (1 is one tile): soft, low lumps (a tiling fbm of a few cells per tile and three octaves), flattened inside
//   flat patches (a tiling fbm mask: the trowel pressed the lumps down), a faint step where a patch sits a little proud, the trowel's own
//   strokes (overlapping flat-bottomed sweeps, each a few cm across, with a soft ridge where a pass ends over the last), and (at the
//   detail dial) fine sand grain.
// - strokes: one stroke per cell of a lattice of `trowel` cells across a tile. A cell's stroke has a seeded place, direction and ridge
//   strength (hashed from the cell wrapped by the lattice count, so they tile); each cell reads its 3 x 3 neighbours, so strokes overlap
//   across cell edges and the highest ridge wins.
// - ink: lime-wash mottle only (three scales of soft tonal cloud). Burnish's lower roughness needs a field roughness channel, which the kit lacks (sheen deferred to wave 2).
//
// Tiling: `lumps` and `trowel` are whole numbers, every noise is a tiling noise with whole cell counts, and the field sets `tiles: true`.
// Every look number is `PLASTER_LOOK` below, each with its row in swatches/plaster/notes.md.
import type { Field } from "../types.ts";
import { glFloat } from "./wood.ts";
import { shape } from "./shape.ts";

export type PlasterOptions = {
  /** Lump cells across one tile, a whole number, at least 1: one cell is the lumps' base size. */
  lumps: number;
  /** Trowel-stroke cells across one tile, a whole number, at least 1: one cell holds one stroke (36 on 1.5 m is a stroke about 4 cm across). */
  trowel: number;
};

/** The field's fixed look numbers (each has its row in swatches/plaster/notes.md, "builder" with its reason). Lengths in tiles (1 tile is the swatch's width, 1.5 m). */
export const PLASTER_LOOK = {
  /** The lumps' height scale: the fbm (about -0.7..0.7) times this, in tiles (0.0033 of 1.5 m is 4.95 mm). */
  lumpHeight: 0.0033,
  lumpOctaves: 3,
  /** The trowel mask is smoothstep(patchLo, patchHi, fbm); lumps keep (1 - flatten) of their height inside a patch. */
  patchOctaves: 2,
  patchLo: -0.05,
  patchHi: 0.1,
  flatten: 0.75,
  /** A patch sits this proud of the plaster around it, in tiles (0.0002 of 1.5 m is 0.3 mm). */
  patchStep: 0.0002,
  /** Lime-wash mottle, ink coverage: soft cloudy tone shifts at three scales (cells per tile, whole; 1.5 m tile: 50 cm, 17 cm, 5.5 cm), each with its share; the sum is scaled by mottleInk. The page's ink token sits a little off its ground, so full coverage shifts the tone by that much. */
  mottleInk: 0.55,
  mottleCells: [3, 9, 27] as const,
  mottleShare: [0.5, 0.3, 0.2] as const,
  /** Flat-patch lattice: cells per tile (whole). */
  patchCells: 6,
  /** A stroke's ridge: peak height in tiles (0.00055 of 1.5 m is 0.8 mm), the ridge's width scale and the stroke's half length and half width, in stroke cells. */
  ridgeHeight: 0.00055,
  ridgeWidth: 0.12,
  strokeHalfLength: 0.8,
  strokeHalfWidth: 0.5,
  /** The stroke's edge softness, in stroke cells (builder): the smoothstep runs from strokeHalfWidth - this up to strokeHalfWidth across the stroke. */
  strokeEdgeSoft: 0.15,
  /** A stroke's place wanders from its cell's middle by up to this many cells; its ridge strength is ridgeMin + (1 - ridgeMin) x a seeded number. */
  strokeJitter: 0.5,
  ridgeMin: 0.4,
  /** Sand grain at detail 1: cells per tile, height in tiles (0.0002 of 1.5 m is 0.3 mm). A grain finer than about 2 px fades out. */
  grainCells: 1500,
  grainHeight: 0.0002,
  fadeFrom: 0.35,
  fadeTo: 0.5,
} as const;

/** Throws unless `x` is a whole number: a lattice count that must divide into the tile. */
function whole(name: string, x: number): number {
  if (!Number.isInteger(x)) throw new RangeError(`plaster: ${name} must be a whole number so the field tiles, got ${x}`);
  return x;
}

/** Throws unless every count that has to be whole for the field to repeat is whole and at least 1, and the look numbers are sound (checked once, when a field is built). */
function checkLook(opts: PlasterOptions): void {
  const L = PLASTER_LOOK;
  for (const [name, x] of [["lumps", opts.lumps], ["trowel", opts.trowel]] as const) {
    whole(name, x);
    if (!(x >= 1)) throw new RangeError(`plaster: ${name} must be at least 1, got ${x}`);
  }
  [L.lumpOctaves, L.patchOctaves, L.patchCells, L.grainCells, ...L.mottleCells].forEach((x, i) => whole(`PLASTER_LOOK count ${i}`, x));
  if (!(L.patchLo < L.patchHi)) throw new RangeError(`plaster: patchLo (${L.patchLo}) must be under patchHi (${L.patchHi})`);
  if (!(L.flatten >= 0 && L.flatten <= 1)) throw new RangeError(`plaster: flatten must be 0..1, got ${L.flatten}`);
}

/** The field's fragment code (`field(uv, q)`), with every `PLASTER_LOOK` number written in. Exported so a planted-fault page can copy it. */
export function plasterGlsl(opts: PlasterOptions): string {
  checkLook(opts);
  const L = PLASTER_LOOK;
  const F = glFloat;
  return `
uniform vec4 uPlaster; // not-colour: lump cells per tile, stroke cells per tile, unused, unused
vec4 field(vec2 uv, vec2 q) {
  vec2 seed = vec2(hash11(uSeed * 1.37), hash11(uSeed * 2.91 + 5.0)); // not-colour: noise seed offsets
  vec2 lc = vec2(uPlaster.x); // not-colour: lump lattice cells
  vec2 tc = vec2(${F(L.patchCells)}); // not-colour: flat-patch lattice cells
  vec2 sc = vec2(uPlaster.y); // not-colour: stroke lattice cells
  float lump = pkTileFbm(uv * lc, lc, ${L.lumpOctaves}, seed + 3.1);
  float tf = pkTileFbm(uv * tc, tc, ${L.patchOctaves}, seed + 9.7);
  float pm = smoothstep(${F(L.patchLo)}, ${F(L.patchHi)}, tf);
  vec2 gc = vec2(${F(L.grainCells)}); // not-colour: grain lattice cells
  float fw = max(fwidth(uv.x), fwidth(uv.y)) * ${F(L.grainCells)}; // grain cycles per pixel
  float grain = pkTileNoise(uv * gc, gc, seed + 13.3) * (1.0 - smoothstep(${F(L.fadeFrom)}, ${F(L.fadeTo)}, fw));
  // The strokes: each cell's stroke has a ridge at its leading end; the 3 x 3 neighbours overlap, the highest ridge wins.
  vec2 sp = uv * sc;
  vec2 c0 = floor(sp);
  float ridge = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 cell = c0 + vec2(float(i), float(j)); // not-colour: stroke cell
      vec2 w = floor(mod(cell + 0.5, sc)); // not-colour: wrapped cell id
      vec2 r1 = hash22(w + seed * 157.0 + 11.0); // not-colour: seeded stroke place
      vec2 r2 = hash22(w + seed * 157.0 + 37.0); // not-colour: seeded stroke direction and strength
      vec2 centre = cell + 0.5 + (r1 - 0.5) * 2.0 * ${F(L.strokeJitter)}; // not-colour: stroke centre in cells
      float ang = 3.14159265 * r2.x;
      vec2 d = vec2(cos(ang), sin(ang)); // not-colour: stroke direction
      vec2 p = sp - centre;
      float a = dot(p, d);
      float b = dot(p, vec2(-d.y, d.x));
      float e = (a - ${F(L.strokeHalfLength)}) / ${F(L.ridgeWidth)};
      float side = 1.0 - smoothstep(${F(L.strokeHalfWidth)} - ${F(L.strokeEdgeSoft)}, ${F(L.strokeHalfWidth)}, abs(b));
      float k = exp(-e * e) * side * (${F(L.ridgeMin)} + (1.0 - ${F(L.ridgeMin)}) * r2.y);
      ridge = max(ridge, k);
    }
  }
  float h = ${F(L.ridgeHeight)} * ridge + ${F(L.lumpHeight)} * lump * (1.0 - ${F(L.flatten)} * pm) + ${F(L.patchStep)} * pm + uDetail * ${F(L.grainHeight)} * grain;
  // Lime-wash mottle: three tiling noises, broad to fine, each 0..1.
  float mot = 0.0;
  for (int m = 0; m < 3; m++) {
    vec2 mc = vec2(m == 0 ? ${F(L.mottleCells[0])} : (m == 1 ? ${F(L.mottleCells[1])} : ${F(L.mottleCells[2])})); // not-colour: mottle lattice cells
    float share = m == 0 ? ${F(L.mottleShare[0])} : (m == 1 ? ${F(L.mottleShare[1])} : ${F(L.mottleShare[2])});
    mot += share * (pkTileNoise(uv * mc, mc, seed + 17.9 + float(m) * 5.3) * 0.5 + 0.5);
  }
  float ink = ${F(L.mottleInk)} * mot;
  return vec4(h, 1.0, clamp(ink, 0.0, 1.0), 0.0);
}
`;
}

export function plaster(opts: PlasterOptions): Field {
  const field = shape({
    writes: ["height", "coverage", "ink"],
    tiles: true,
    uniforms: { uPlaster: [opts.lumps, opts.trowel, 0, 0] },
    glsl: plasterGlsl(opts),
  });
  return { ...field, props: { ...opts }, with: (p) => plaster({ ...opts, ...p } as PlasterOptions) };
}
