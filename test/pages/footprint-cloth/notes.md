# footprint-cloth test page: builder's values

The footprint law's second page (Phase 4 Task 28 part C, the driver's ruling 8): paper and denim on a twill under the
low camera, the sun and the sky. Its detail is baked into the sheet (the twill's relief, the paper's fibres, the denim's
warp and weft colour), so far away it is read through the sheet's mips by the pixel's footprint (parts D1 to F). It
tests the engine and a law, not a look. bar.json lists the `footprint` law; the sun declares `relief` and `headroom`
itself. test/pages/footprint/footprint.test.ts reads it; the planted fault test/faults/footprint-unfiltered is a copy.

Every value below was chosen and written here before any check or law read this page. None was changed after a
reading. Do not copy them into a bar.

- The scene: lab/footprint-baked's cloth scene (part E's, from the experiment EXP-001, exp-001-report.md):
  `fields.sheet({ warp: 0.35 })`, then a shape field that writes height, direction and slot: on the sheet's left half
  (q.x < 0) it leaves the slot (0, paper); on its right half it writes the twill's relief (`twillRelief`, 48 wales per
  short side at 63 degrees, GLSL_TWILL) and direction (`twillDir`) and slot 1. Materials `materials.paper()` and
  `materials.denim({ wear: 0.5 })`. 48 wales is the coverage matrix's first pitch (task-28e-report.md).
- The camera: test/pages/sky's low camera, `{ kind: "perspective", eye: [0, -0.72596, 0.13211], target: [0, 0, 0],
  up: [0, 0, 1], fovY: 40 }`, part E's `CAMERAS.low` (the brief's "the low camera"). At 960 x 600 the plane's first row
  is 150 and the sheet's far edge draws at row 240 (cameraRay, hitPlane): between them the plane past the sheet is
  bare ground, which no part of the law reads.
- The sun: test/pages/sun's level 0.85 and kelvin 3500. Its direction is builder, by the criterion test/pages/footprint
  states: straight ahead (+y), at the elevation whose mirror point on a flat plane lies on the middle row of the far
  third of the sheet's rows. The sheet's rows are 240 to 599 (360 rows), so the far third is rows 240 to 359 and its
  middle row 300; the middle column's ray there runs 10.3486 degrees below the horizontal (cameraRay at 960 x 600), so
  `dir: [0, 0.98373, 0.17964]`. Its disc then sits just above the frame's top (sunDiscPixel row -10.8); its glow is in
  the sky, which the law does not read. The sheet's far third is used here, not the plane's, because past the sheet the
  plane is bare ground.
- `lights.ambient(0.15)` and `lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })`: test/pages/sun's.
- The tokens: test/pages/sky's (rig's), light and dark, as the lab page's.
- Detail 0.5 (the default, the lab page's), seeds 1 to 3 (bar.json; the sheet's warp is seeded).
- `?camera=ortho` draws the same call through the ortho camera, where the law reads partial and names the camera.
- The gate reads this page as "partial", by design. Denim declares the highlight law itself, and the highlight
  law's camera rule (CAMERA_MAPS, Task 23) reads partial under any perspective camera. test/pages/sun records the
  same rule for its row (e).
  - The footprint, relief and headroom laws pass at seeds 1 to 3.
  - So the page rows assert the footprint law's verdict, not the gate's exit code.
  - This is the driver's ruling (Task 28 part C). It applies to this page only and changes no law.

## What the law reads here (written before any reading)

- The far third: the frame pixels whose ray meets the plane on the sheet, each with every pixel within FOOT_ERODE (2)
  px on the sheet and on the same slot (so neither the sheet's far edge nor the paper-denim seam moves under the
  half-pixel shift), in the third of those rows nearest the horizon. Rows 240 to 359 before the erosion.
- The sun's path: on matte paper and rough denim the column profile has no narrow glint; its width at half height
  would be whatever the brightest run of columns is (the denim half or the paper half, clipped). So bar.json declares
  no sun path (`footprint: { sunPath: false }`, driver's ruling 3, fixed before the readings under it), and the law
  reads (a) and (b)'s mean only here; (b) is judged on the mean alone. The page is in the gap rule's honest set for
  (a) and the mean, not for the width.
  On the water page, which declares one, the width is reported, never judged (the owner's decision, Task 28 part C): it cannot separate footprint-dropped
  (the honest water page reads 0.04769 at its weakest, footprint-dropped 0.005005 at its nearest: inverted;
  scripts/measure.mjs, 30 cells at 26842e3), and (b)'s mean catches that fault with a margin of 3.33 under
  relight.footprintMean (0.012).
- (a) is judged by the truth (driver's ruling 2, fixed before the readings under it): each half-pixel shift's change
  minus the 4x reference's change under the same camera turn, its display frames box-averaged 4 x 4 down onto this
  frame's pixels, over the same far third. The larger of sideways and down.
- The 4x reference: this page opened at 3840 x 2400, dpr 1, box-averaged 4 x 4. The sheet is then 3840 x 2400 texels:
  what is defined in short-side units (the warp, the twill's wales) draws the same, and what is sized in texels (the
  paper's fibres) is four times finer in short-side units, which in the far third the footprint fades at both sizes.
