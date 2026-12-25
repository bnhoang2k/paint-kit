# Swatches

A swatch is a page built to be exported as a material: a sheet of one material under one `lights.key`, square when it tiles
(a sheet that does not tile, such as a letter, keeps its own aspect),
checked by the gate like a bar. Each folder holds `index.html`, `swatch.json` (a `bar.json` plus `name` and `tile`) and
`notes.md`.

| Swatch | Metres | Fits | Wrong for |
|---|---|---|---|
| `00-plain` | 0.5 | Tests of the export path: plain matte with soft bumpy relief that tiles. | Any real surface: it is a builder's test patch with no reference. |
| `wood` | 0.6 | A desk top: flat-sawn oak glued from two boards, cathedral arches, pores in the earlywood, sanded and oiled (colour-led matte), tiles. | Quarter-sawn or end grain, varnished or glossy wood, anything not oak-like. |
| `trim_paint` | 0.5 | Door and window trim: one brushed coat of eggshell over wood, plain paint (matte, 2 mm ridges at 20 um, faint grain showing through, low gloss), tiles. | Gloss paint, close-up brush noise (wave 2), bare or stained wood. |
| `plaster` | 1.5 | A hand-trowelled lime or gypsum plaster wall: soft 5 mm lumps, flat trowel strokes with soft ridges under 1 mm, lime-wash mottle, sand grain at the dial; default matte, tiles. | Glossy or burnished plaster (sheen is wave 2), rough-cast or stucco, painted drywall. |
| `cloth` | 0.04 | A pale plain-weave linen or cotton cloth: 16 threads per cm over and under, uneven yarn with slubs, fibre striations at the dial; default matte, near-neutral ground so a tint gives the colour, tiles. | Twill, knit or printed cloth, a deep or saturated cloth colour (tint it in stage-kit), the cloth's fold or drape. |
| `linen_coarse` | 0.08 | Seat cushions: a coarse natural linen, 7 threads per cm, full floats, very uneven slubby yarn with a light mottle and twist in its colour, fibre striations at the dial; default matte, a pale oatmeal near neutral so a tint gives the colour, tiles. | Fine linen or cotton (use `cloth`), twill, a deep or saturated cloth colour (tint it in stage-kit), the cloth's fold or drape. |
| `wool_plaid` | 0.192 (one repeat) | A wool throw: a yarn-dyed block check, four equal 4.8 cm bands (brown, rust, pumpkin orange, golden tan) from the page's tokens, thick two-ply yarn 3 mm in plump near-touching floats, heathered with the twist in its colour, ragged fibre edges between colours, ply grooves, fuzz at the dial; four default mattes, one per yarn colour, tiles; colour JPEG at quality 1.0 (notes.md). | Any other sett or colours without editing the page, tartan or pin-striped plaid, twill, knit, a printed check, the throw's fringe, fold or drape. |
| `pages` | 0.06 | The cut side of a book's page block: 160 leaves a tile as soft rounded ridges with uneven gaps and a faint tone per leaf, paper fibre roughness at the dial; `materials.paper` (its wrap is lost in the export), tiles. | A book's cover, spine or page face, pages fanned or curled, a block much thicker or thinner than 6 cm. |
| `letter_written` | 0.2159 (short side; US letter, aspect 1.294) | The written face of a letter: eleven lines of slanted hand-writing in blue-black ink on cream writing paper (colour-led paper, fibre in mm), one whole sheet that does not tile; colour picture PNG for its hairline strokes. | Tiling, any other words or layout, a folded or crumpled sheet, paper that inverts in a dark scheme. |
| `letter_blank` | 0.2159 (short side; US letter, aspect 1.294) | The blank back of the same sheet: plain cream writing paper with its own faint fibre and tone (colour-led paper), one whole sheet that does not tile. | Tiling, textured or laid paper, card stock, a printed or written face. |
