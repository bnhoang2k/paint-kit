# Notes: swatch 00 Plain

Every number on the page, with its source or "builder" and why. A swatch is a bar built to be exported as a tileable
material, so it follows `bars/` notes. Short-side units (ss): 1 is the canvas's shorter side (640 px at the swatch's view).
Relief, relief height and fine grain are controller-ruled fixture values (see their rows and Gate); the rest are the builder's, chosen before any reading.

## Copy or build

Build. No bar is a tileable material. The page copies bar 11's shape-field call and its key. It is a test patch for the
export path, not a real surface.

## Surface (the paint call)

| Number | Value | Source | Why |
|---|---|---|---|
| View | 640 x 640 | builder | A square, so the one tile fills the frame; 640 is a round size that fits the checks' 320 to 2560 range |
| Tile | 0.5 m, repeat true | builder | A hand-sized test patch; repeat true so the export checks the tiling |
| Relief | `pkTileFbm`, 3 cells per tile, 4 octaves | controller ruling (fixture), 2026-12-04 | Chosen after the render and detail checks read the first values flat (0.03 ss, no grain: render std 0.0199 < 0.024) and bar 11's cited values flat (render std 0.0183). 00-plain is a test fixture for the export path and makes no look claim. No threshold was loosened. Real swatches (wood onward) still follow AGENTS.md §3. |
| Relief height | 0.06 ss | controller ruling (fixture), 2026-12-04 | Same text as Relief row |
| Fine grain | 48 cells per tile, 0.004 ss at detail 1 | controller ruling (fixture), 2026-12-04 | Same text as Relief row |
| Seed | `uSeed` hashed to the noise seed | builder | Every random number comes from the seed; another seed is another texture, not a shifted one |
| Material | `materials.matte({ tone: 0 })` | builder | The plainest material: diffuse in the ground colour; the law is relief |
| Key | dir [0.55, 0.3, 0.78], level 0.9 | builder | Raked from the right so relief shows; level near bar 11's 0.85 |
| Detail | 0.6 | builder | The kit's bars' detail |
| Palette | `--ground`, `--ink`, `--accent` | builder | Warm light surface; light and dark schemes both set |
| Laws | relief | the brief | Matte declares relief; the key moves shading where the surface has relief |

## Gate

`paint-kit gate swatches/00-plain --seeds N` at seeds 1, 2 and 3; final result below the history.

Failed readings, kept:
- First values (0.03 ss, period 3, no grain): render std 0.0199 < 0.024; detail failed in the dark scheme (share 0.0368 / 0.0362 / 0.0364).
- Bar 11's cited values (0.03 ss, 2 cells, grain 200 cells / 0.0005 ss): render std 0.0183 < 0.024 at seeds 1, 2, 3; detail also failed at seed 3 (light, relief fails at detail 0).

Final values (0.06 ss, 3 cells, grain 48 / 0.004): `passed` at seed 1, at seed 2 and at seed 3 (one run each).

## Detail scale (Task 9)

`tile.detailScaleMm` (size kind: a period (the 48-cell grain fills its cell)) 10.4: the finest structure the dial adds is the fine grain, 48 cells across the 0.5 m tile (the page's `RELIEF.fine`, a controller ruling) = 10.4 mm cells. That is coarser than the default view's 0.78 mm per px, so the rule reads it at the standard view.
