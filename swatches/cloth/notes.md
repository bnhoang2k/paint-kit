# Notes: swatch cloth

Reference: a plain-weave linen or cotton cloth (one thread over, one under; uneven yarn with slubs). No photo was measured: it is the real
object as I know it, judged against a mid-weight linen tea towel or shirting, so every number is "builder" with its reason unless a source is named.
Short-side units (ss): 1 is one tile (4 cm), so 0.001 ss is 0.04 mm.

## Copy or build

Build. The page copies plaster's paint call (one key, matte, default ortho camera) with `fields.weave`, promoted from `test/smoke/linen-card`'s
thread field (that page drew the threads on a card with a cut edge, with sheet/paper; here the weave is the whole surface). Plain `materials.matte`:
the relief is real (about 0.13 mm at the dial's 0.6), so neither `colourLed` nor `plain` is honest. The swatch reads the swatch-scale floors
(REFERENCE.md, "Swatch-scale limits").

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 0.04 | brief (bar 02's SURFACES) | |
| repeat | true | brief | |
| threads | 64 per tile = 16 per cm (0.625 mm pitch) | builder (judged against a mid-weight linen; no count table verified) | a visible weave at 4 cm; 64 is even, which the field needs |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as plaster | one side light |
| detail | 0.6 | builder, as plaster | |
| palette | ground oklch(0.93 0.008 90), ink oklch(0.86 0.01 88); dark scheme set | builder | pale and near-neutral (chroma under 0.011), so stage-kit's multiply tint gives the colour (red, green); ink a little under the ground for the per-thread tone |

## Field numbers (`WEAVE_LOOK` in src/engine/fields/weave.ts)

| Number | Value | Source | Why |
|---|---|---|---|
| threadHeight | 0.0055 ss = 0.22 mm at detail 1 (0.13 mm at 0.6) | builder, set before any reading (reference: crimp relief of a medium cloth is about 0.1 to 0.3 mm) | a thread stands about its own half thickness above the one it crosses under |
| underShare | 0.35 | builder | a thread that dips under a crossing one sits at 35 percent of its over height |
| threadSpread | 0.2 | builder | linen yarn is uneven: thickness varies by 20 percent per thread, seeded |
| slubCells, slubShare | 6 per tile (6.7 mm), 0.3 | builder | slubs: slow thickening along a thread by up to 15 percent |
| toneInk, toneThread | 0.5, 0.6 | builder | a faint shade per thread through the ink token, which sits a little under the ground |
| striations | 12 per thread = 768 per tile (period 0.0521 mm) | builder, no figure verified: linen technical fibre bundles are about 40-100 um wide (my recollection of linen literature, not checked); judged at the lower end, 52 um, on a 0.3 mm yarn (about 6 across) | the yarn's surface reads as fine fibre lines |
| striationTilt | 290 whole cycles along the tile | derived, then rounded to a whole count so it tiles: the surface fibres lie at tan(angle) = pi d / P with yarn d 0.3 mm and P 2.5 mm per turn (400 turns per metre, builder) = 0.377, the same twist angle as before (a ridge shifts P / pi = 1/pi = 0.318 of a turn across the yarn); 12 x 64 x 0.377 = 289.6, rounded to 290 | the striations tilt like real fibres |
| striationHeight | 0.0003 ss = 0.012 mm at detail 1 | builder: about a quarter of the 52 um bundle width | a fibre line stands a fraction of its width |
| fadeFrom, fadeTo | 0.35, 0.5 | the kit's other fields' fade | a ridge finer than about 2 px fades out |
| profile | 1 - (2f)^2 across a thread | builder | a rounded cross-section |

## Detail scale

`tile.detailScaleMm` 0.0521 = the fibre striation period (size kind: a period, the striations fill each yarn; 768 per 40 mm tile,
`WEAVE_LOOK.striations` 12 x `threads` 64). The 2.5 mm twist ridges of the earlier build are dropped; the striations are the twist's visible form
(same angle). The weave (threadHeight 0.0055, the thread cells) is macro relief and does not scale with the dial. The check opens the page with one
period across 4 px: 0.0130 mm per px, a 3072 px sheet (under the 8192 cap), finer than the default view (0.0625). Written before the gate run.

## Honest readings against the floors (seeds 1 to 3)

Height range 0.00315 to 0.00363 (floor `relight.minRelief` 0.003; thin, a margin of about 1.05 x at detail 0, with no number tuned). Render std 0.0894.
Detail (close view 0.01303 mm per px, a 3071 px sheet) share 0.1108 / 0.3307 / 0.6097 at detail 0 / 0.5 / 1, rise 4.50 (seed 2: 4.72). Export seams
color 0.013, normal 0.012, rough 0.074 levels.

## History

1. Whole weave scaled by the dial: flat at detail 0, relief 0.00189, detail rise -0.12 (fail).
2. Weave always present, 2.5 mm twist ridges at the dial: relief pass, detail rise -0.0076 (fail; the ridges added no fine energy at the standard view).
3. Weave always present, fibre striations (52 um, tilted at the twist angle) at the dial: all pass. The 2.5 mm twist ridges are dropped.

## Looked at

Lit sheet (keys A and B, both schemes, seeds 1 to 3) and the colour picture tiled 3 x 3 (seed 1, 1024 px export). It reads as fine pale linen:
a regular thread grid with faint per-thread tone, no plastic or painted-on light. At the 640 px sheet the weave is subtle and the striations
only show at a close view. Tiled 3 x 3 there is no seam; the per-thread tone shows as a faint plaid and the same bands recur at tile spacing, mild,
not a grid. A weave is a regular grid at thread scale by design.
