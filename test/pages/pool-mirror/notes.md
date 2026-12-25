# pool-mirror test page: builder's values

This page tests the mirror law (the water's Fresnel reflection of the sky, `lights.sky`'s spec term with
`materials.water`'s `f0` and `mirror`). It tests a law, not a look, and is not held to a pass on every check. Every
value below was chosen before any check read this page, and none was changed after a reading. Do not copy them into a
bar.

- The pool: `fields.water({ waves: 6, speed: 0, depth: 0, floor: 1.0 })`, test/pages/pool-depth's pool with no rise
  and no `metres` (nothing absorbs here). Rate 0 and wave height 0: a still pool, so the water's normal is the sheet's
  and only the tilt turns it; the law's Schlick prediction then holds for every pixel at one cosine. The index is the
  field's default, 1.33, so f0 = 0.0201.
- One floor tone (builder): ramp position 0, the ground token, from a 1 x 1 picture as bar 05's floor. A warm sand
  under a blue sky, so the floor's colour and the sky's differ in hue and the law's (b) and (c) have a direction to
  read along.
- The palette and the sky are test/pages/rig's (Task 6): light `--ground oklch(0.93 0.02 85)`, `--ink oklch(0.48 0.13
  250)`, `--accent oklch(0.8 0.06 230)`; dark `--ground oklch(0.3 0.02 70)`, `--ink oklch(0.62 0.12 250)`, `--accent
  oklch(0.8 0.05 230)`; `lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })`, the zenith on the ink's stop and the
  horizon on the accent's, so the law's (c) swaps the ink and the accent (the ramp places both by role; two accents
  would re-sort by lightness).
- `lights.ambient(0.5)` (builder): a plain light whose diffuse does not change with the tilt, so the frame with the
  sky's fill and mirror at 0 is the same at every tilt on an honest page, and a sky painted into the water's colour
  shows there. Level 0.5 (builder, from the finish's knee, not from a reading): the light floor reads about 0.4 linear
  under it, so the floor plus the reflection at 80 degrees (about 0.4 of the sky's 0.42 there) and plus the
  `fresnel-constant` fault's half share stay under the finish's shoulder (0.8 linear), where a frame is linear.
- `up: [0, 0.98481, 0.17365]` (builder, from the law's geometry): 80 degrees from the sheet's normal toward +y. The law
  turns the surface by `setTilt([0, b])` for b = 0, 20, 40, 60, 80, so the mirror direction turns from the sheet's
  normal to 160 degrees from it, toward +y. Up at 80 degrees is the middle of that sweep, so every mirror direction
  stays above the sky's horizon (its cosine to up runs 0.17 to 1, the same at 0 and at 80 degrees). With up at +z the
  mirror directions past 45 degrees would point below the horizon, where the sky gives nothing.
- `?ior=<n>` and the `ior15` view (`ior=1.5`, fix round 1, the controller's ruling): the water field's index of
  refraction, so the law also reads f0 = 0.04 on the pixels. 1.5 is a common glass's index, far enough from water's
  1.33 that a water whose f0 ignores the field's index fails (a) there (a planted f0 at 1.33 read 0.6903).
- `tilt: { max: 80, drive: "none" }` (the brief): the page turns only through setTilt; with no setTilt call it draws
  as a page with no tilt option (the identity tilt row, test/pages/tilt.test.ts).
- Detail 0.5 (the default), seeds 1 to 3 (bar.json). The pool is still and the floor plain, so the seeds look alike.
