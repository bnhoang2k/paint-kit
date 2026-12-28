# Notes: swatch plaster

Reference: a hand-trowelled lime or gypsum plaster wall (soft low lumps, flat trowel strokes with a soft ridge where a pass ends over the last,
a faint lime-wash mottle, fine sand grain at the detail dial). No photo was measured: it is the real object as I know it, so every number is
"builder" with its reason unless a source is named. Short-side units (ss): 1 is one tile (1.5 m), so 0.001 ss is 1.5 mm.

## Copy or build

Build. The page copies 00-plain's paint call (one key, matte, default ortho camera) with `fields.plaster`. Plain `materials.matte`: the
relief is real (4.95 mm lumps, ridges near 1 mm), so neither `colourLed` nor `plain` is honest. The swatch reads the swatch-scale floors
(REFERENCE.md, "Swatch-scale limits").

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 1.5 | brief (bar 02's SURFACES) | |
| repeat | true | brief | |
| lumps | 4 cells per tile (37 cm) | builder | soft low lumps tens of cm across |
| trowel | 36 cells per tile (4.2 cm) | builder | one stroke a few cm across (the owner's description of a trowel stroke) |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as wood | one side light |
| detail | 0.6 | builder, as wood | |
| detailScaleMm | 1 | builder | the sand grain's cell, below |
| palette | ground oklch(0.86 0.025 85), ink oklch(0.78 0.035 78); dark scheme set | builder | warm off-white lime; the ink sits a little under the ground so full mottle coverage shifts the tone by about 0.08 L |

## Field numbers (`PLASTER_LOOK` in src/engine/fields/plaster.ts)

| Number | Value | Source | Why |
|---|---|---|---|
| lumpHeight, lumpOctaves | 0.0033 ss = 4.95 mm scale, 3 octaves | web search found no standard figure for a finished plaster wall; site guidance gives 3 mm (satin paint) to 5 mm (matt emulsion) under a 2 m straightedge (a method statement and a how-to page, not a standard; ASTM C926's 6 mm in 3 m is the base's tolerance). Builder: kept at the 5 mm figure | the lumps stay visible under the key. Set after the first sheet read (4 mm gave height range 0.00263 and lumps too faint), at or under the 5 mm figure; not raised past it to clear a floor |
| patchCells, patchOctaves, patchLo, patchHi | 6, 2, -0.05, 0.1 | builder | flat patches about 25 cm across, a soft edge |
| flatten | 0.75 | builder | the trowel pressed the lumps down inside a patch |
| patchStep | 0.0002 ss = 0.3 mm | builder | a patch sits a little proud |
| ridgeHeight | 0.00055 ss = 0.8 mm | builder (reference: a stroke's ridge is well under 1 mm to about 1 mm) | the soft ridge where one pass ends over the last |
| ridgeWidth | 0.12 stroke cell = 5 mm | builder | a soft ridge |
| strokeHalfLength, strokeHalfWidth | 0.8, 0.5 cell | builder | overlapping flat sweeps a few cm across |
| strokeEdgeSoft | 0.15 cell | builder | a stroke's side fades over a sixth of its width, so no hard edge |
| strokeJitter, ridgeMin | 0.5 cell, 0.4 | builder | seeded place, direction and strength vary |
| mottleInk, mottleCells, mottleShare | 0.55, 3 / 9 / 27 cells (50 / 17 / 5.5 cm), 0.5 / 0.3 / 0.2 | builder (reference: soft cloudy tone shifts of a few percent lightness, no hard blobs) | lime-wash mottle at three scales through ink |
| grainCells, grainHeight | 1500 per tile = 1 mm cells; 0.0002 ss = 0.3 mm at detail 1 | grading: plastering sand is 0/2 mm (BS EN 13139 lists 0/1, 0/2 and 0/4 mm preferred sizes, suppliers sell 0/2 mm for plastering); no grading table verified, so builder from the reference | sand grains up to 2 mm make a surface feature of about 1 mm; a grain stands a fraction of its size proud of the lime skin. A grain finer than 0.35 to 0.5 cycles per pixel fades out, so no small picture holds aliased grain |

Set before any detail reading: grain size and the detail scale (Task 9). Burnish sheen (flatter patches with lower roughness) is deferred to
wave 2: it needs a field roughness channel the kit lacks, and printing ink for it gave visible tone blobs (rounds 1 and 2, below).

## Detail scale

`tile.detailScaleMm` 1 = the sand grain's period (size kind: a period, the grain fills its cell) (1500 cells on 1.5 m). The detail check reads the page with one period across 4 px:
0.25 mm per px, a 6000 px sheet, of which it draws and reads the centre 640 x 640 lit (REFERENCE.md, "detail"). Readings seed 1: light 0.0484 / 0.9758 / 1.0352
(rise 20.40), dark 0.1473 / 0.9766 / 1.0369 (rise 6.04). The share saturates at detail 0.5: at this scale the grain is most of the fine energy.

## Honest readings against the floors (seed 1 unless named)

Height range 0.00331 to 0.00358 over seeds 1 to 3 (floor `relight.minRelief` 0.003: a thin margin of 1.10 x; it passes). Render std 0.0171
(`render.blankStdSwatch` 0.002). Relight frame change light 0.0063, dark 0.0109 (`relight.reliefDiffSwatch` 0.003; the art floor 0.013 was
never meant for a 1.5 m wall). Export relit frame change 0.0080.

## History (what failed and why)

1. First build: ink-printed burnish patches read as camouflage blobs; 4 mm lumps barely visible; height range 0.00263, render 0.0235.
2. Lumps 4.95 mm, ink token close to ground: height range passed, frame change 0.0029, render 0.0183, detail fell.
3. Trowel strokes added, burnish ink dropped: still under the art floors (render 0.0165, frame change 0.0060); detail still fell.
4. Mottle added: detail unchanged (mottle is low frequency). The sand grain at 240 cells was faded out at the standard view.
5. Owner rulings: swatch-scale floors; detail read at the scale of the swatch's own structure (period across 4 px).

## Looked at

Lit sheet (keys A and B, both schemes, seeds 1 to 3) and the colour picture tiled 3 x 3 (seed 1, 1024 px export), the normal picture
beside it. It reads as a subtle limewashed or painted plaster wall: soft cloudy tone shifts, no seam, no hard blobs. It is flat and soft:
under the key the lumps and trowel strokes show only as faint crinkle lines, so it can read as plain painted wall or paper rather than
hand-trowelled plaster, and the mottle's three broad clouds read as a slightly digital "clouds" fill. Tiled 3 x 3 there is no visible seam;
a faint repeat shows as the same darker clouds recurring at tile spacing, mild, not a grid. Burnish sheen is absent (wave 2).
