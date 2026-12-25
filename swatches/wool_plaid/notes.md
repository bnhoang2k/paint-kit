# Notes: swatch wool_plaid

Reference: a woven wool throw, a yarn-dyed block check (thick soft wool yarn in a plain weave, about 3 mm a yarn, visibly twisted and a little
uneven; warp and weft each run four equal bands about 5 cm wide, dark chocolate brown, rust red, pumpkin orange and golden tan, with no pin lines
and no cream; like colours cross as solid squares and unlike colours as a fine checker; a slight fuzz). Sources: the coordinator's round 3 brief,
read from the owner's reference pictures of the throw over the armchair's arm and of its fringe (painted pictures in warm evening light with leaf
shadows, not measured; only the cloth's structure and colours were read from them, not the light). Every number is "builder" with its reason
unless a source is named. Short-side units (ss): 1 is one tile (19.2 cm). Pitch: 192 / 64 = 3 mm.

## Copy or build

Build, copying swatches/cloth's paint call (one key, default ortho camera) with `fields.weave({ threads: 64, yarn: "wool", warp: SETT })` and
four default `materials.matte`, one per yarn colour (slot), each in its own tone. Plain matte: the relief is real (about 1 mm of crimp), so
neither `colourLed` nor `plain` is honest. The swatch reads the swatch-scale floors (REFERENCE.md, "Swatch-scale limits").

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 0.192 | round 3 brief | one whole repeat: four bands of 16 threads at 3 mm |
| repeat | true | brief | |
| threads | 64 per tile, pitch 3 mm | round 3 brief | even, which the field needs; the sett's 64 divides it |
| sett (warp and weft) | brown 16, rust 16, orange 16, gold 16 | round 3 brief, read from the owner's pictures (a calm broad block check) | four equal 4.8 cm bands, no pin lines; a balanced check (the weft runs the warp's sett) |
| slots and tones | 0 golden tan (ground, tone 0), 1 pumpkin orange, 2 rust, 3 brown (the three accents by lightness, stops 1, 2, 3: tones 0.25, 0.5, 0.75) | the ramp's rule (three accents fill stops 1 to 3 by lightness) | each yarn colour is a token |
| palette | gold oklch(0.74 0.095 78), orange oklch(0.63 0.135 55), rust oklch(0.49 0.12 36), brown oklch(0.31 0.055 38); ink oklch(0.42 0.075 58); dark scheme the same hues dimmed, in the same lightness order | builder, read from the owner's fringe close-up and kept a little less saturated than it looks there (warm light) | four warm tones, no cream. The ink is the fibre colour the heather and twist print over every yarn: a warm mid brown, so heather darkens the gold toward a deeper gold, not grey-brown (round 2's near-black ink did), and it reads as lighter fibres on the brown |
| export.colorQuality | 1.0, with its reason in swatch.json | measured (below) | the lowest of 0.95, 0.97 and 1.0 that passes the export check at seeds 1 to 3 |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as cloth | one side light |
| detail | 0.6 | builder, as cloth | |

## Field numbers (`WEAVE_YARNS.wool` in src/engine/fields/weave.ts; lengths in pitches)

| Number | Value | Source | Why |
|---|---|---|---|
| height | 0.35 pitch = 1.05 mm at full lift | builder | a soft 3 mm yarn flattens; its crown stands about a third of its width over the yarn it crosses |
| underShare | 0.2 | builder, set in round 2 with the float shape | a yarn diving under its neighbour sits low, so the float on top owns its cell |
| liftPower | 0.5 | builder (round 2) | the float stays high along its length and dives at the crossing, so it reads plump, not pinched |
| widthMid, widthEnd | 0.97, 0.55 pitch | builder (round 2), judged against the owner's close-up of the throw (plump floats that nearly touch) | the yarn is fullest where it rides on top and narrows where it dives; 0.97 leaves a hairline gap |
| spread | 0.12 | builder | "a little uneven": thickness varies by 12 percent per thread |
| profilePower | 3 | builder | a fuller, flatter-topped yarn |
| slubPitches, slubShare, slubPower | 8.5 pitches (3 cm; 6 cells per tile), 0.25, 1 | builder | a slow swell along the yarn, not slubs |
| plies, twistPitches, plyShare | 2, 2.86 pitches (8.6 mm a turn at the 3 mm pitch; 22 whole turns per tile, 44 grooves), 0.3 | builder (a woollen yarn's twist of about 100 turns per metre, my recollection of a twist multiplier of about 70 at count Nm 2; not checked) | the yarn reads visibly twisted |
| twistTan | 1.1 | derived: tan = pi d / P with d 1 pitch and P 2.86 pitches (the yarn numbers are in pitches, so the angle holds at 3 mm) | the grooves, striations and the colour's twist slant at about 48 degrees |
| striations | 16 per thread (period 0.1875 mm at the 3 mm pitch) | builder | loose fibre bundles of about 0.2 mm; the count also keeps the detail view's sheet near 3072 px |
| striationHeight | 0.012 pitch = 0.042 mm at detail 1 | builder, about a fifth of the bundle | |
| fuzzPerPitch, fuzzHeight | 8 per pitch (512 cells per tile, 0.375 mm), 0.02 pitch = 0.06 mm at detail 1 | builder | a slight fuzz over yarns and gaps alike, at the dial |
| toneInk, toneThread | 0.1, 0.6 | builder | a faint shade per thread and its slubs |
| heatherPitches, heatherInk | 3 pitches (9 mm; 21 cells per tile), 0.22 | builder (round 2), judged against the owner's close-up (each yarn's tone wanders along it) | heathered yarn |
| hatchInk | 0.2 | builder (round 2) | the twist shows in the colour: one ply a little darker than the other, slanting at the twist angle |
| edgePitches | 0.17 pitch = 0.51 mm at the 3 mm pitch | builder (round 2): wool fibre ends stand out about half a millimetre from a yarn (my judgment of a woollen throw, not measured) | the colour edge between two yarns is ragged over 0.6 mm, fibre noise in 0.44 mm cells |

## Detail scale

`tile.detailScaleMm` 0.1875 = the fibre striation period (a period: the striations fill each yarn; 3 mm / 16). The fuzz cell (0.375 mm) is
coarser. The weave and the ply grooves are macro relief and do not scale with the dial. The check opens the page at 0.0469 mm per px, a 4096 px
sheet. Written before the gate run.

## Honest readings against the floors (seeds 1 to 3)

Every check passes at seeds 1, 2, 3 (round 3 block check, colour quality 1.0). Seed 1: sheet height range 0.00338 (floor 0.003: a thin margin of
1.13 x, the yarn's height is the round 2 number in pitches and the pitch shrank from 3.5 to 3 mm; nothing was tuned to it), render std 0.1312,
detail rise 2.14 (0.1224 / 0.2059 / 0.3838), export meanDE 0.257, worstTenthDE 0.748, keyDrift 0, seams color 0.370, normal 0.013, rough 0.103.
Seed 2: height range 0.00340, detail rise 2.15, export meanDE 0.255, worstTenthDE 0.714.

The colour quality, read with the export check on this sett (light scheme, 640 px pictures, seed 1; each value fails or passes at all three seeds
alike):

| JPEG quality | meanDE (limit 0.85) | worstTenthDE (limit 1.65) | result | 1024 px colour file |
|---|---|---|---|---|
| 0.92 (kit default) | 1.126 | 3.009 | fail | |
| 0.95 | 0.947 | 2.696 | fail | |
| 0.97 | 0.823 | 2.547 | fail (worst tenth) | |
| 1.0 | 0.257 | 0.748 | pass | 1.62 MB (417 KB at 512 px) |

Round 2's sett read the same way (0.92 failed at 1.064, 1.0 passed at 0.265; PNG passed at 1.41 MB, a scratch probe only, not allowed for a
repeating tile). Cause, found in round 1 by probes on a scratch build: the same field with every slot in one tone passed at 0.92, so JPEG at 0.92
smears the colour edges between yarns, which come every few pixels where two bands cross. The planted copy without the declared quality,
`test/faults/export-wool_plaid-jpeg-default`, fails the export check at every seed (meanDE 1.126). The 512 px set is written at the same quality;
the export check reads 640 px pictures, so its limits are not read at 512.

## Looked at

The 1024 px colour picture (seed 1), and the same tiled 4 x 3 at 200 px a tile, beside the owner's pictures of the throw. Close now: a calm broad
block check of four warm tones with no pin lines and no cream; the gold stays golden under the heather; plump near-touching floats, heathered yarn
with the twist in its colour, ragged fibre edges between colours. Still off: the bands run as a light-to-dark ramp (brown, rust, orange, gold, the
order the brief set), so the tiled check reads as stepped diagonals; the owner's throw reads more as dark against light with stronger value contrast
and a deeper, more dominant brown. Tiled small, each mixed square shows a fine pixel checker where the reference reads as a heathered mid tone (a
mipmapped texture at chair distance averages it, a 200 px tile without mips does not). The colour still reads painted rather than fibrous close up.
The fuzzy halo past a yarn's silhouette, the fringe, and the throw's folds and drape cannot show on a flat tile.
