# Notes: swatch trim_paint

Reference: one brushed coat of eggshell over wood on door and window trim (soft ridges along the stroke, a faint grain showing through, low gloss).
No photo measured: every number is "builder". I searched for a real brush-ridge height and spacing (Abbott's levelling page, PCI/Ashland roller
profilometry) and found no figure, so none is cited. Short-side units (ss): 1 is one tile (0.5 m), so 0.00004 ss is 20 um.

## Copy or build

Build. The page copies 00-plain's paint call (one key, matte, default ortho camera) with `fields.brushed`.

## Plain paint (the owner's decision of 2026-12-04)

The page is `materials.matte({ plain })`. Reason: one coat of eggshell on trim has ridges tens of micrometres high and 2 mm apart, under the
relief floor (0.003 ss, 1.5 mm) and too fine for a 640 px picture (0.78 mm per px) to shade or tilt; its colour is one flat paint with a faint
grain showing through. So the relief law and the export picture-slope floor cannot see it (readings at the
honest sizes: slope 0.0056 against `relight.minSwatchSlope` 0.011; picture slope 0.00321 against 0.010). Both are skipped, with the reason on
their lines. Render's blank-frame floor holds it (luminance std 0.0155 over 0.002, 2026-12-22; before, skipped). The seam,
relit-colour, baked-light and roughness checks still guard it. Close-up brush noise is not judged: it is a wave 2 item. Three.js lighting
carries the trim in the scene.

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 0.5 | brief (bar 02's SURFACES) | |
| repeat | true | brief | |
| strokes | 250 (one ridge per 2 mm) | builder | bristle-clump scale of a trim brush |
| angle | 0 (ridges up the tile) | builder | the stroke runs along the board |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as wood | one side light |
| detail | 0.6 | builder, as wood | |

## Field numbers (BRUSHED_LOOK)

| Number | Value | Source | Why |
|---|---|---|---|
| ridgeHeight | 0.00004 ss = 20 um peak above the middle, 40 um peak to valley | builder | a dried coat is tens of um thick; a ridge is a fraction of it. Not raised to pass a check |
| harmonic3 | 0.25 | builder | uneven bristle-clump edge |
| wanderCycles, wanderCells | 0.6 cycles, 12 x 6 cells | builder | ridges meander about 1 mm; slope checked under the climb |
| ampMin, ampCells | 0.2, 25 x 5 | builder | ridges swell and fade along the stroke |
| fadeFrom, fadeTo | 0.35, 0.5 cycles per px | builder | a ridge under 2 px fades, so no picture holds an aliased ridge |
| ghostInk, ghostCells | 0.1, 160 x 4 | builder | grain showing faintly through the paint |
| fibreInk, fibreCells | 0.04 at detail 1, 480 x 12 | builder | fine grain at the dial |
| gloss | the kit's ink: spec 0.08, rough 0.5 (shade.ts printInk) | builder | low gloss; matte has no rough option, the paint is the ink printed at about full coverage |
| palette | ground = bare wood tan, ink = warm white paint (light); dark scheme darker | builder | the ghost shows the ground through the ink |

## Looked at

Read the lit sheet (keys A and B) and the colour picture tiled 3 x 3 (seed 1, 1024 px export), with the normal picture beside it. Reads as a smooth warm-white
paint with faint vertical grain streaks; no seam, and no repeat that reads as a grid, though the broad streak banding runs the full height and
shows a faint column rhythm across tiles. The brush ridges are not visible in the sheet or the picture at this scale (by design: wave 2). It reads
plain, not as brushed paint.

## Detail scale (Task 9)

`tile.detailScaleMm` (size kind: a period (the fibre cell, 480 across 0.5 m, fills its cell)) 1.04: the finest structure the dial adds is the fine fibre ink, 480 cells across the 0.5 m tile (`fibreCells`, above) = 1.04 mm cells. Builder (the fibre lattice is a builder number). The check reads at 0.26 mm per px (1923 px), on the unlit colour picture.
