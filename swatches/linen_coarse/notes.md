# Notes: swatch linen_coarse

Reference: a coarse natural linen for seat cushions (a clearly visible plain weave, about 6 to 8 threads per cm, uneven slubby yarn, warm
oatmeal; also dyed slate blue for a pillow, so the swatch stays pale and near neutral for a tint). Sources: the brief, and the owner's
reference pictures of the armchair's seat and back cushions (painted pictures in warm evening light with leaf shadows, not measured; only
the cloth's structure and colour were read from them, not the light). Every number is "builder" with its reason unless a source is named.
Short-side units (ss): 1 is one tile (8 cm), so 0.001 ss is 0.08 mm. Pitch: one thread to the next, 80 / 56 = 1.43 mm.

## Copy or build

Build, copying swatches/cloth's paint call (one key, default `materials.matte`, default ortho camera) with `fields.weave({ threads: 56,
yarn: "linen" })`. Plain matte: the relief is real (about 0.4 mm of crimp), so neither `colourLed` nor `plain` is honest. The swatch reads
the swatch-scale floors (REFERENCE.md, "Swatch-scale limits").

## Page numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 0.08 | builder | 56 threads at 7 per cm, an even count; twice cloth's 4 cm so a slub does not recur every 4 cm |
| repeat | true | brief | |
| threads | 56 per tile = 7 per cm | brief (6 to 8 per cm) | the middle of the range; even, which the field needs |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as cloth | one side light |
| detail | 0.6 | builder, as cloth | |
| palette | ground oklch(0.88 0.02 82), ink oklch(0.8 0.024 78); dark scheme set | builder | a pale oatmeal, chroma 0.02 (cloth is 0.008): a hint of the reference's warmth that still takes a multiply tint; ink a little under the ground for the per-thread tone |

## Field numbers (`WEAVE_YARNS.linen` in src/engine/fields/weave.ts; lengths in pitches)

| Number | Value | Source | Why |
|---|---|---|---|
| height | 0.3 pitch = 0.43 mm at full lift | builder (a coarse linen yarn about 0.7 mm thick stands about half its thickness over the thread it crosses) | crimp relief of a coarse cloth |
| underShare | 0.25 | builder, set in round 2 with the float shape | a thread diving under its neighbour sits low |
| liftPower | 0.6 | builder (round 2) | the float stays high along its length, a little less than wool's |
| widthMid, widthEnd | 0.92, 0.6 pitch | builder (round 2), judged against the owner's cushion close-ups | floats swell in the middle; linen is firmer than wool, so a little more gap |
| spread | 0.3 | builder | coarse linen is very uneven: thickness varies by 30 percent per thread, seeded |
| profilePower | 2.5 | builder (round 2) | a round yarn, a little fuller than the fine cloth's |
| slubPitches, slubShare, slubPower | 12 pitches (17 mm; 5 cells per tile), 0.9, 2.5 | builder | slubs: the noise raised to 2.5, so most of a thread keeps its thickness and a few short spots thicken by up to about 75 percent |
| plies, plyShare | 0, 0 | builder | a singles yarn: no ply grooves |
| twistPitches, twistTan | 3 pitches (4.3 mm a turn; 19 whole turns per tile), 0.5 | builder (tan = pi d / P with d 0.7 mm and P about 4.4 mm; no twist table verified) | the striations' slant and the twist in the colour |
| striations | 12 per thread (period 0.119 mm) | builder, as cloth's count (linen fibre bundles of about 40 to 100 um, my recollection of linen literature, not checked) | fine fibre lines at the dial |
| striationHeight | 0.012 pitch = 0.017 mm at detail 1 | builder, about a seventh of the bundle | |
| fuzzHeight | 0 | builder | linen is a smooth, low-hair fibre (fuzzPerPitch 8 still sets the edge noise's cells, 0.18 mm) |
| toneInk, toneThread | 0.5, 0.6 | builder, as cloth | a faint shade per thread through the ink token |
| heatherPitches, heatherInk | 4 pitches (5.7 mm; 14 cells per tile), 0.5 | builder (round 2), judged against the owner's cushions (a mottled oatmeal) | the ink token sits only 0.08 L under the ground, so this is a light mottle |
| hatchInk | 0.2 | builder (round 2) | a light twist streak in the colour |
| edgePitches | 0.07 pitch = 0.1 mm | builder (round 2): linen is low-hair, so its fibre edge is narrow | the tone edge between threads is ragged over 0.1 mm |

## Detail scale

`tile.detailScaleMm` 0.119 = the fibre striation period (a period: the striations fill each yarn; 1.43 mm / 12). The weave is macro relief and
does not scale with the dial. The check opens the page at 0.0298 mm per px, a 2689 px sheet. Written before the gate run.

## Honest readings against the floors (seeds 1 to 3)

Gate at seeds 1, 2, 3 (round 2 field): every check passes. Seed 1: sheet height range 0.00908 (floor 0.003), render std 0.0992, detail rise 1.47
(0.1747 / 0.2565 / 0.4317), export meanDE 0.292, worstTenthDE 0.989, keyDrift 0, seams color 0.013, normal 0.017, rough 0.064. Seed 2: export
meanDE 0.294, worstTenthDE 0.958. The colour picture is the kit's 0.92 JPEG (89.7 KB at 1024 px): one colour, so no sharp yarn edges.

## Looked at

The 1024 px colour and normal pictures (seed 1), beside the owner's seat and back cushion close-ups. Close now: a coarse visible plain weave whose
floats swell in the middle, uneven threads with a few thick slubs, and a light mottle and twist streak in the colour, not a flat tone. Still off: the
colour is paler and greyer than the cushions (kept near neutral on purpose for a tint); the reference's soft sheen and its fine fibre hatch at the
scale of single fibres are not drawn; the mottle reads a little blotchy in places at the tile's scale. Folds, piping and drape are out of scope.
