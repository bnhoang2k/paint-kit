# reflect test page: builder's values

This page tests the `reflect` law (Phase 4 Task 32 part B): a studio panel's reflection on glossy slots moves with the
tilt as `mirrorShift` predicts, holds still with the clock, goes with the surround's mirror, and widens with roughness
while keeping its light. It tests the law, not a look. Every value below was written here before any check or test read
this page, and none was changed after a reading. Do not copy them into a bar.

- The frame: 960 x 600 (the harness's), so a short side is 600 px and the sheet spans x in [-0.8, 0.8], y in
  [-0.5, 0.5] short sides. `up` is the default [0, 0, 1], so every ray above the card is above the studio's horizon.
- The card (builder): one flat `fields.shape` (height 0, coverage 1 everywhere), so every glossy pixel's normal is the
  sheet's and only the tilt turns it. Four regions side by side, centres x = -0.45, -0.15, 0.15, 0.45, each 0.24 wide
  (half 0.12) and 0.9 tall (half 0.45), 0.06 apart: slots 0 to 2 the sheen strips, slot 3 the foil patch. Around them
  the sheet is bare ground (coverage 0), since a paint takes at most four materials. No ink anywhere (the law leaves
  inked pixels out).
- The strips (builder): `materials.sheen({ roughness, anisotropy: 0 })` at roughness 0.13, 0.16, 0.21 and its default tone
  (the ground). Anisotropy 0 so each lobe is round (the blur's slope sigma is roughness / sqrt 2: 0.092, 0.113, 0.148).
  Three steps far enough apart that each strip's blur is clearly wider than the last (below). They were written 0.1, 0.4
  and 0.7 (sigma 0.093, 0.112, 0.151) until sheen took one width scale at every anisotropy (ANISO_ROUND,
  shade.ts): the numbers changed so that the strips' widths did not.
- The foil patch (builder): `materials.foil({ spacing: 1.5, orders: 2, pull: 0.3, pullTarget: "nearest" })`, foil.html's
  defaults, grooves straight up the page (foil.html's left half), its default roughness 0.3. It declares iridescence,
  so its grating share takes the panel as a light (ruling 3) and ruling 11's row reads the iridescence law on it.
- The studio (builder): `level: 1`, `walls: 0.5` (mid-ramp: a wall that is neither token, dim against the panel), and one
  panel. The law reads the panel's image with the walls' reflection taken out (the law's header), so the walls'
  colour only has to stay under the knee.
- The panel: `dir: [0, 0, 1]` (straight overhead: head-on its image sits at the sheet's centre row), `size: [150, 8]`,
  `kelvin: 6500`, `level: 3`.
  - Its width: 150 degrees, so on the face its half-width is distance x tan 75 = 0.3 x 3.73 = 1.12 short sides. Under the
    ortho camera a flat mirror shows a panel point X at p = X - (X.z / r.z) r; tilts about the horizontal axis keep
    r.x = 0, so the image spans x in [-1.12, 1.12], past the whole sheet: a band across all four regions, ending at
    least 0.55 short sides beyond the outer regions' edges (over 3 sigma of the roughest strip's blur, below), so no
    region's columns see the band's ends.
  - Its height: 8 degrees, half-height 0.3 x tan 4 = 0.021 short sides, about 13 px, so the sharpest strip shows a band
    about 25 px tall and the blur's widening is clear against it.
  - Radiance 3 (6500 K tinted toward the ground, luminance about 1, x 3). The sheen's f0 is its dim body's luminance:
    0.6 x a step from the ink toward the ground at 0.3 in OKLab, about 0.14 in the light scheme (ink L 0.48) and about
    0.04 in the dark (ground L 0.3, the darker end). The sharp head-on reflection is then about 0.42 linear (light) and
    0.11 (dark); with the key's diffuse (about 0.1) and the ambient's (about 0.03) the brightest glossy pixel sits near
    0.55 linear, under the finish's knee (0.8).
- `distance: 0.3` (builder). The law's tilts are [0, -6] and [0, 6] (its header). The mirror ray turns by twice the tilt,
  so the panel's centre shows at y = -0.3 tan(2b): +-0.064 short sides, about +-38 px from the centre row, and the move
  between the two tilts is about 77 px. The blur widens the band by 2 x distance x the slope sigma: about 0.056, 0.067
  and 0.091 short sides (33, 40 and 54 px) for the three strips. The roughest band's 3 sigma (163 px) plus the tilt's
  38 px stays inside the strips' 270 px half-height, so no strip clips its band at either tilt and its summed light is
  all on the sheet. A larger distance moves the band more per degree but spreads the rough strips past their ends.
- `lights.key({ dir: [0.55, 0.05, 0.83], level: 0.85 })`: foil.html's key, so the iridescence law (ruling 11) reads the
  foil as it does on foil.html. Its own highlight cancels in every difference the reflect law takes.
- `lights.ambient(0.2)` (builder, the studio page's reason): a light that does not change with the tilt and lights the
  strips with the studio off, so the law's (c) has a lit frame to show a residual on.
- `tilt: { max: 20, drive: "none" }` (the plan's): the page tilts only through setTilt.
