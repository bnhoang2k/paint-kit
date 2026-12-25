# Notes: swatch wood

Reference: a flat-sawn oak desk top, sanded and oiled, grain along its length. No photo was measured: the reference is the real object as I
know it from general knowledge, so every number is "builder" with its reason, and a "reference" reason says what real oak does.
Short-side units (ss): 1 is one tile (0.6 m), so 0.001 ss is 0.6 mm.

## Copy or build

Build. No bar is a tileable material; the page copies 00-plain's paint call (one key, matte, default ortho camera) with `fields.wood`.

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| Tile | 0.6 m, repeat true | brief (bar 02's `DeskTop` metres) | The desk top's real depth |
| View | 640 x 640 | builder | As 00-plain: one tile fills the frame |
| Rings | 240 per tile at the mean width (2.5 mm) | builder (the controller's brief asked for rings 1 to 5 mm apart; no outside source was verified) | The middle of that range; the width noise below spreads it |
| Figure | 1 | builder | The full runout range below; 0 would be straight lines |
| Pores | 1 | builder | Oak is ring-porous (open grained): the maximum (Hamburg atlas: "Wood ring-porous") |
| Material | `materials.matte({ tone: 0, colourLed })` | owner's decision 2026-12-04 | A sanded, oiled top is nearly flat: heights at most 0.0007 tile (0.42 mm) so the colour carries the look and the detail check reads it there |
| Palette | ground oklch(0.76 0.075 78), ink oklch(0.3 0.06 50), accent oklch(0.55 0.08 65); dark scheme set | builder | Pale oiled oak latewood and dark brown earlywood |
| Key | dir [0.55, 0.3, 0.78], level 0.9 | builder | As 00-plain |
| Detail | 0.6 | builder | The kit's bars' detail |

## Field numbers (`WOOD_LOOK` in src/engine/fields/wood.ts)

Rebuilt in fix round 4 from the log's geometry (the field's header says how); round 5 added each board's arch progression and drew
pores by area. All numbers were set from the reference or the look before any check was read, except `vessel`, which is cited (see the
round 4 review below for why it was added).

| Number | Value | Source | Why |
|---|---|---|---|
| Boards | 2 per tile (0.3 m each) | builder | A desk top is glued from boards; two give each board room for broad cathedral arches (three at 0.2 m made narrow arch chains) |
| Pith place | the board's middle +- 0.22 of its width | builder | The arches sit off centre, as on most flat-sawn boards |
| Cut depth d | 0.25 to 0.5 tile (150 to 300 mm) | builder (round 5, by eye) | A flat-sawn board from a large log, away from the pith; a deeper cut gives broader arches (half-width grows as sqrt(d)). Fixed per board: a depth that changes along the board would move the radius at the tip and could close a loop |
| Runout M | 2 to 4 rings per tile, whole | builder (round 5, by eye: 4 to 9 stacked about 20 near-identical chevrons per 3x3 column, a zipper) | 2 to 4 arch tips per 0.6 m, one every 15 to 30 cm |
| Climb wobble | 0.8 in all, over harmonics 1 to 8 with seeded squared weights and seeded phases, per board | builder (round 5) | Each board's own uneven progression: the tips bunch and spread and the arches broaden where the climb slows; the sum under 1 keeps the climb going, so no closed loop |
| Pith wander | 0.012 tile (7 mm) in all, harmonics 1 and 2, seeded per board | builder (round 5, by eye: 0.025 made the edge grain wavy) | The log's crook: the tips wander sideways and the arches lean; it moves no radius at a tip, so it closes no loop (header of wood.ts) |
| Eccentric growth | up to 0.15 | builder | The two sides of a pith differ, as real growth is eccentric |
| Ring width noise | widthShift 0.27, cells of 1.6 rings | builder (inside the brief's 1 to 5 mm) | A ring is 2.5 mm / (1 +- 1.5 x 0.27) / (1 +- 0.15 eccentric): 1.55 mm to 4.94 mm at the extremes, inside 1 to 5 mm; groups of rings share a growth rate |
| Earlywood band | 0.001 tile (0.6 mm) radial, kept between 0.12 and 0.65 of a ring | reference: Hamburg wood atlas, oak earlywood vessels 130-290-420 um ("average tangential vessel diameter"); builder: two mean vessels wide | The band of large pores, fixed in width, so narrow rings read darker |
| Band edges | 0.02 ring at least, never under one pixel; both edges alike | builder | An asymmetric soft edge read as a lit bevel (embossed) in round 4's first try |
| Fade | 0.3 to 0.5 rings per pixel | builder (kept from round 2) | Rings finer than about 2 px fade to the band's mean share, so no moire |
| Ring strength | 0.75 + 0.5 x a smooth noise, cells of 3 rings | builder | Neighbouring rings differ in darkness |
| Earlywood ink | 0.32 | builder (by eye; no outside source gives an ink strength) | The visible contrast: darker earlywood against lighter latewood |
| Pore ink | 0.4 x the share of the pixel the vessel's line covers (exact box filter) | builder (ink); reference (vessel) | Dark open pores in oiled oak; the mean pore ink is the vessels' area share at any resolution (round 5) |
| Vessel | 290 um (0.29 / 600 tile) | reference: Hamburg wood atlas mean tangential vessel diameter | Each pore is a line this wide; a pixel prints the share of its footprint the line covers |
| Pore lattice | 300 x 100 cells per tile (2 x 6 mm), one vessel per cell, placed in the cell's middle half (poreJitter 0.5) | builder | Dashes along the grain a few mm long, only in the earlywood band; the seeded place keeps the vessels off a grid |
| Pore threshold | 0.75 - 0.75 x pores x detail, soft 0.12 | builder | Almost none at detail 0; at detail 1 about half the band |
| Blotch | ink 0.07, 2 x 2 cells, 3 octaves | builder | A faint broad colour drift |
| Streak | ink 0.05, 40 x 3 cells | builder | A faint mineral streak along the grain |
| Fibres | ink 0.04 at detail 1, 192 x 12 cells | builder (kept) | A faint streak along the grain at the dial's top |
| Latewood step | 0.0001 tile (0.06 mm) | builder (kept) | The harder latewood stands a little proud after sanding |
| Pore dip | 0.0005 tile (0.3 mm) x the line's cover | builder (kept) | Open pores; about one vessel diameter (atlas) deep. No depth source was found (round 3). Band-limited as the pore ink is (round 5) |
| Fibre ripple | 0.0001 tile at detail 1 | builder (kept) | The faintest fine relief |

## Look reviews

Controller review of the first 3x3: "carved sand ripples, cheap". Changes made for the reference's sake: relief cut from 0.004 to a faint ring step and pores; rings made a
cone-cut arch figure instead of a wavy warp; ring widths vary; arch places are warped and swing several times per tile.
Second 3x3 (a 3x3 tile view, seed 1): nested pointed arches and eyes show, ring widths vary, relief is faint. It still shows a vertical
rhythm (the arch pattern repeats top to bottom at the tile's height, and the eyes read a little like knots); no seam line. Not signed off.

## Look reviews, round 2

Changes: arches are three open chevrons (`archAmp` 0.15 / 0.12 / 0.10, checked in code to have no fold, so no closed eye); rings fade to their mean colour by pixel footprint (`fwidth`, 0.3 to 0.5 rings per pixel), so no moire; latewood ink cut from 0.42 to 0.22 (builder: the first look was too contrasty; no published number was found); pore placement is jittered by a seeded tiling noise, so no grid shows. Tiling bug found by the new seam reading and fixed: the arch distance along the grain was wrapped with `min(dv, 1 - dv)`, which goes wrong when the warp or the export shift pushes the coordinate outside 0..1; it now uses `abs(fract(x + 0.5) - 0.5)`.
3x3 (a 3x3 tile view, seed 1). Sheet: the contact sheet. Not signed off.

## Look reviews, round 3

Controller: reads as straight-grained softwood. Changes: arch tip rounded (distance sqrt(d^2 + e^2) - e, e = 0.07 tile, builder), which removes the hard V creases; arch bows now sum under the no-fold limit (0.1 + 0.06 + 0.04 = 0.2 tile, summed slope 0.82), because three overlapping arches at the old amplitudes summed to a slope above 1, which made the pale eye mark that repeated as a column in the 3x3; warp octaves 3 to 2 (less small ripple); pores only in the earlywood band, fewer (threshold slope 0.35); latewood ink 0.22 to 0.28 (builder). Pore density is a builder number: no source for vessels per mm2 was verified.
3x3 (a 3x3 tile view, seed 1); sheet: the contact sheet. Still wavy straight grain: the no-fold limit caps the cathedral arches. Not signed off.

## Look reviews, round 4

Rebuilt the ring coordinate: rings come from each board's log (radius on a cut at depth d from the pith, plus a whole-number climb along
the board), so arches are as broad as the geometry allows, stacked along the board, with near-straight edge grain; the top is two glued
boards per tile, so the arch columns tile with a joint, not a fold. The ring profile is now an earlywood band (darker, with pore dashes)
against lighter latewood, with both edges alike: the first try had a soft inner edge and a sharp outer one, which read as an embossed
bevel in the colour picture. The colour picture carries no light (keyDrift 0 at seeds 1 to 3).
Round-trip reading (export.worstTenthDE, limit 1.65): with pores drawn a pixel wide at full ink it read 1.701 at seed 1 (pore ink off:
1.001; pore height off: 1.705, so the pore colour, not the shading, was off). The cause is a pore drawn several times wider than oak's
vessels; pore ink is now scaled by the share of a pixel one 290 um vessel covers (cited, atlas), and it reads 1.185 / 1.178 / 1.217.
3x3 (a 3x3 tile view, seed 1); sheet: the contact sheet.
Reads as flat-sawn cathedral grain. Not signed off: the arches in one column are near copies, the two columns repeat as stripes in the
3x3, and at this size the pores are faint, so it reads as flat-sawn ash or oak rather than plainly oak.

## Look reviews, round 5

Re-review: the 3x3 showed six identical arch chains, each about 20 near-identical chevrons at even spacing (a zipper). Changes: each board
has its own seeded arch progression (a climb over 8 harmonics with squared seeded weights, so a few lead) and a pith that wanders across
the board (harmonics 1 and 2), so tips wander sideways, spacing varies and arches lean, still with no closed loop and still tiling; fewer,
broader arches (runout 2 to 4, depth 0.25 to 0.5 tile); ring widths inside 1 to 5 mm (widthShift 0.5 to 0.27). Pores are lines one vessel
wide drawn by area, so the mean pore ink no longer rises with the export size.
Mean colour of the export colour picture (linear albedo R / G / B, seed 1), pores on, then pores off:
640 px 0.48335 / 0.31558 / 0.14815, 0.48471 / 0.31659 / 0.14864; 1024 px 0.48403 / 0.31626 / 0.14852, 0.48532 / 0.31721 / 0.14898;
2048 px 0.48470 / 0.31692 / 0.14888, 0.48589 / 0.31777 / 0.14928. The pores' share of R: -0.00136, -0.00129, -0.00119 (before: rising
0.31 : 0.50 : 1.0 with size).
3x3 (a 3x3 tile view, seed 1; seed 2 has its own view); sheet:
the contact sheet. Reads as flat-sawn cathedral grain with uneven arches, but each board
still reads as one chain of stacked tongue-shaped arch tips, and the tips' earlywood fills them dark, so it reads as a stylized figured
wood more than plainly oak. Not signed off.

## Gate (open)

Heights: the Hamburg wood atlas gives oak's average tangential vessel diameter as 130-290-420 um (https://www-archiv.fdm.uni-hamburg.de/b-online/wood/english/fagqu-wh.htm, verified by fetch in rounds 3 and 4). It gives no pore depth, so the heights stay builder.
Relief: since 2026-12-22 relight holds the top by its slope (0.02269 to 0.02317 at seeds 1 to 3, over `relight.minSwatchSlope` 0.011); before, it skipped as colour-led. The export check holds its normal picture to `relight.minPictureSlope`, re-measured with this swatch as a kept page (0.014 in round 4; 0.010 in round 5, after the pores drawn at a vessel's width lowered the wood's slope to 0.01759 to 0.01850; readings in src/checks/thresholds.json).
Detail (round 5): read the colour-led way at the close view (`detail.closeMmPerPx` 0.145 mm per px, the centre 640 x 640 of 4138 x 4138),
the share rises strictly at seeds 1 to 3, light / dark rise 0.2504 / 0.2755, 0.2806 / 0.2925, 0.2702 / 0.3021 (seed 1 light 0.2323 / 0.2502 /
0.2905). With all ink off it still rises 0.1790 light at seed 1: the true-size pore dips, lit, follow the dial on their own, so a fault that
freezes only the colour detail passes (test/faults/detail-wood-colour-flat; open).
Export seams: periodicity limits in src/checks/thresholds.json (`export.seam.*`): wood reads color 1.648 / 1.810 / 1.710, normal 0.001, rough 0.007 to 0.009 at seeds 1 to 3.

## Detail scale (Task 9)

`tile.detailScaleMm` 0.29, a feature WIDTH (not a period): the finest feature the dial adds is the oak vessels, 290 um wide (Hamburg wood atlas, mean tangential vessel diameter, cited above). The vessels are sparse: one per 2 x 6 mm cell (the pore lattice, 300 x 100 cells per tile, `poreCells` in `WOOD_LOOK`), so their period is 2 mm; a period read at 2 mm / 4 px = 0.5 mm per px would leave a 0.29 mm pore sub-pixel and could not see what the dial adds. The detail check reads at the 8192 px cap (0.0732 mm per px; 0.29 mm / 4 would need 8276 px).
