# Notes: swatch pages

Reference: the cut side (fore-edge) of a book's page block seen edge-on: cream paper leaves stacked, each a thin ridge with a crack to the next, the
cracks uneven. No photo was measured: it is the real object as I know it, judged against a trade paperback's fore-edge, so every number is "builder"
with its reason unless a source is named. Short-side units (ss): 1 is one tile (6 cm), so 0.001 ss is 0.06 mm.

## Copy or build

Build. The page copies cloth's paint call (one key, default ortho camera) with `fields.pageEdges` and `materials.paper()` in place of matte. Paper
is a relief material, so no `colourLed` or `plain` option applies (matte's options, and paper has none). The swatch reads the swatch-scale floors
(REFERENCE.md, "Swatch-scale limits"). Ridges run along u (across the tile) and the leaves stack up v.

Kit change in this unit: `materials.paper`'s own fibre noise (strands at seeded angles, a pulp grain) was not tiled, so its picture would carry a
seam. `materials.paper` now has `glslTiled`, used under the "export-tiled" variant only (as matte's colour variation, Task 7): the live source is
byte-identical (sha256 of `materials.paper().glsl` for the plain, scorch, transmit and varnish options, before and after: 7081b07d, c1963cfa,
efd80879, 027dae97).

Kit change in Task 12 (rectangular letters): paper sizes its fibre in mm on a sheet of real size (`PaintOptions.metres`; REFERENCE.md, `materials.paper`
"On a sheet of real size"), at the art pages' own scale, 96 / 25.4 = 3.7795 reference px per mm (the CSS pixel, 1/96 inch, at device ratio 1, where the
art pages are judged). This page passes `metres: TILE.metres`, so its 0.06 m tile is 226.8 reference px and its fibre is the same size in mm on the live
page, at the detail check's close view and in every exported picture. Before, the live fibre was counted in sheet pixels (finer in mm at the 4800 px close
view than on the 640 px page) and the tiled fibre at fixed counts standing for a 640 px sheet (10.67 px per mm, 2.8 times finer than the art pages' scale).
On a metric sheet paper also keeps the dial contract: its strands' tone stays at detail 0 and the dial scales only its pulp's tone (REFERENCE.md).

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 0.06 | brief (bar 02's SURFACES) | |
| repeat | true | brief | |
| leaves | 160 per tile = 0.375 mm a leaf | stage-kit's placeholder pages picture, which this replaces (60 mm, 160 leaves); one ridge is a few sheets: book paper is about 0.07 to 0.12 mm a sheet (a trade-paperback figure from memory, not checked), so a visible ridge is about 4 sheets that cling together | a ridge of 4 px at the 640 px sheet, so the dial's check and the default view both resolve it; a true 0.1 mm leaf would be a pitch under 1.1 px, which the view cannot show |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as cloth | one side light |
| detail | 0.6 | builder, as cloth | |
| palette | ground oklch(0.9 0.03 88), ink oklch(0.55 0.05 70), accent oklch(0.78 0.05 80); dark scheme set | builder | cream paper with a yellowed shadow tone for the gaps; ink is a share-weighted mix, so the ground stays the page's colour |
| material | materials.paper() default (fibre 1, translucency 0.3) | builder | paper's own fibre micro relief at the dial; its soft wrap is lost in the export (below) |

## Field numbers (`PAGE_EDGES_LOOK` in src/engine/fields/page-edges.ts)

| Number | Value | Source | Why |
|---|---|---|---|
| leafHeight | 0.0045 ss = 0.27 mm at the tallest leaf | builder, set before any reading | the cut edge of a bound block is not flush: leaves stand a few tenths of a millimetre proud or back from their neighbours; the relief law's floor (`relight.minRelief` 0.003 ss, 0.18 mm here) is a limit I read before choosing it, so this is a real, not a tuned, protrusion at the top of the range |
| protrudeMin | 0.35 | builder | the least proud leaf stands at 35 percent of the most |
| gapMin, gapMax | 0.12, 0.40 of a pitch (0.045 to 0.15 mm) | builder | uneven cracks: most leaves nearly touch, some part |
| profilePower | 2 (mean 2/3) | the owner's decision (2026-12-04): rounder ridges, after the export check showed the steep sides do not survive an 8-bit normal picture | a soft rounded ridge; it halves the steepest slope (was 4: flat top, steep sides) |
| alongCells, alongShare | 6 per tile (1 cm), 0.25 | builder | a leaf stands a little higher and lower along its length, by up to 25 percent |
| fibreCells | 1200 per tile each way (0.05 mm) | builder, no figure verified: a cellulose fibre is about 20 to 40 um wide (recollection, not checked), judged at 50 um as a bundle | the cut edge's fibre ends read as fine roughness |
| fibreHeight | 0.0003 ss = 0.018 mm at detail 1 | builder: about a third of the 50 um bundle width | a fibre end stands a fraction of its width |
| fadeFrom, fadeTo | 0.35, 0.5 | the kit's other fields' fade | a ridge or bump finer than about 2 px fades to its mean |
| toneInk, toneLeaf, toneGap | 0.5, 0.5, 0.5 | builder | a faint tone per leaf (age and yellowing differ by sheet) and the gaps carrying up to a quarter of the ink token (dust and shadow in the crack) |

The strand and pulp counts of paper's tiled fibre term are paper's 0.035, 0.21 and 0.45 cells per reference pixel x the tile's 226.8 reference px
(`metres` 0.06 x 1000 x 3.7795), rounded to whole counts per tile: 8 along a strand, 48 across, 102 of pulp (`STRANDS_METRIC_TILED`); they run along x,
y and the diagonal in place of seeded angles. (Before Task 12: 22, 134 and 288, the rates on a 640 px sheet.)

## Anti-alias rule (the kit's, not a look number)

The gaps (0.12 to 0.40 of a 4 px pitch, so 0.5 to 1.6 px) and the ridge sides (the earlier power-4 profile) are narrower than a pixel at the 640 px view, which
is above Nyquist (a structure under 2 px cannot be sampled without alias, so the live page and the exported pictures alias differently). The field
therefore draws no transition narrower than about 1 px: each pixel is the mean of 8 taps across a box along the leaf coordinate, `aaPx` = 1 px wide,
from fwidth; once the pitch is under about 2 px (the fade) the box grows to a whole pitch and the pixel is the leaf's mean. `aaPx` 1.0 is builder, standing
for Nyquist; it is not a look number and the look numbers (leaves 160, gap range, leafHeight; profilePower is the owner's 2) are unchanged by it. The same code draws
the live page and the pictures. Found by the export check at seed 1 (before the rule: worstTenthDE 2.113 over 1.65, and the same with matte in place of
paper), then ruled an anti-alias defect, not a look or limit question; written here before the re-read.

## Detail scale

`tile.detailScaleMm` 0.05 = the fibre roughness noise's cell (size kind: a period; the roughness fills its cell: 1200 cells per 60 mm tile,
`PAGE_EDGES_LOOK.fibreCells`). The ridges (`leafHeight` 0.0045, the 160 leaves) are macro relief and do not scale with the dial. The check opens
the page with one period across 4 px: 0.0125 mm per px, a 4800 px sheet (under the 8192 cap), finer than the default view (0.094). Written before the gate run.

## What is lost in the export (paper's wrap)

Paper is a soft diffuser: its light wraps a little round slopes (`m.wrap` 0.2 + 0.5 x translucency 0.3 = 0.35), so a slope facing away from the lamp
is not fully dark. A picture set (colour, normal, roughness) has nowhere to store that, and three.js's standard material does not wrap. So the
round-trip compares against the reduced model (wrap zeroed), as the exported surface will light. In stage-kit the page edges will read slightly
harder-shaded than this page, with the shadowed side of each ridge darker and no soft fill. Paper's other features (transmit, varnish, scorch) are
not used here.

## What the export check carries (fibre and wrap)

The reduced model loses paper's wrap: the live page's slopes facing away from the lamp are lit softly (wrap 0.35), the exported pictures are lit as
three.js's standard material lights them, so those slopes read darker. The round trip compares against the reduced model for that reason. Also, the
live checks of this swatch (relight, detail, render) judge paper's untiled fibre (snoise strands at seeded angles), while the shipped pictures carry
the tiled fibre (pkTileNoise, whole counts per tile, strands along x, y and the diagonal). The export compare uses the tiled terms on both sides
("reduced-tiled"), so it tests the pipeline, not that the two noises match.

## History

1. Profile power 4 with the anti-alias box: export worstTenthDE 21.120 (untiled paper in the pictures), 2.113 (reduced model reads the tiled terms), 1.908 (anti-alias box), over 1.65. The owner chose rounder ridges (power 2).

## Honest readings against the floors

Seeds 1 / 2 / 3, profile power 2, paper's fibre in mm and its strands' tone kept at detail 0 (Task 12). Height range 0.00481 / 0.00504 / 0.00487 (floor
`relight.minRelief` 0.003). Detail (close view 0.0125 mm per px, a 4800 px sheet) share 0.2052 / 0.2136 / 0.2348 at detail 0 / 0.5 / 1, rise 0.1439 light
(seed 2: 0.2059 / 0.2188 / 0.2487, rise 0.2076; seed 3 passes; minimum 0.02). Export meanDE 0.434 / 0.373 / 0.376, worstTenthDE 1.631 / 1.080 / 1.067 (limit 1.65: seed 1 is close),
seams color 0.082, normal 0.023 / 0.024 / 0.023, rough 0.093 levels. The rise is lower than with the fibre in sheet pixels (0.7893 at seed 1): at the
4800 px close view that fibre was 7.5 times finer in mm than on the page, so it added fine energy no shipped picture carries; now the dial's fine energy
is the page edges' own fibre roughness.

Before Task 12 (fibre in sheet pixels, tiled counts 22, 134, 288): detail share 0.2052 / 0.2508 / 0.3671, rise 0.7893 (seed 2: 0.9160, seed 3: 0.9614);
export meanDE 0.435 / 0.381 / 0.375, worstTenthDE 1.621 / 1.129 / 1.066, seams color 0.167 / 0.159 / 0.191, normal 0.024, rough 0.190 / 0.180 / 0.217.

## Looked at

Lit sheet (keys A and B, both schemes, seeds 1 to 3) and the colour picture tiled 3 x 3 (seed 1, 1024 px export). It reads as the cut edge of a paperback:
cream leaves with faint tone bands, no plastic or painted-on light; at detail 1 paper's fibres show as a fine diagonal hatch over the ridges (before Task 12;
with the fibre in mm the normal picture shows soft blotches a few px across in place of the fine speckle, and the colour picture reads the same leaves). Tiled 3 x 3 there
is no seam; the same light and dark groups of leaves recur at tile spacing (a mild band pattern at 6 cm), not a grid. Leaves are regular by nature.
