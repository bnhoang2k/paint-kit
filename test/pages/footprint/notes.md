# footprint test page: builder's values

This page tests detail sized to the screen (Phase 4 Task 28) and the `footprint` law on formula water that runs to
the horizon, under a low sun ahead of the camera and the sky. It tests the engine and a law, not a look. bar.json lists
the `footprint` law; the sun declares `relief` and `headroom` itself. test/pages/footprint/footprint.test.ts reads it,
with test/pages/footprint-cloth (the second page the law reads, driver's ruling 8) and the three planted faults.

Every value below was chosen and written here before any check or law read this page. None was changed after a
reading. Do not copy them into a bar.

- The camera: test/pages/sky's low camera, `{ kind: "perspective", eye: [0, -0.72596, 0.13211], target: [0, 0, 0],
  up: [0, 0, 1], fovY: 40 }` (its notes have the derivation: the horizon a quarter of the frame down, the bottom row on
  the sheet's near edge). It is the camera part E measured baked detail under (lab/footprint-baked `CAMERAS.low`,
  EXP-001's), and the brief's "low camera". Computed from `cameraRay` and `hitPlane` (src/engine/camera.ts) at
  960 x 600, before any reading: the first row whose middle ray meets the plane is 150; the sheet's far edge draws at
  row 240.
- The water (bar 05's, `bars/05-pool-light` `WATER`): `fields.water({ waves: 6, speed: 1, depth: 0.6, floor: 1.0,
  horizon: true })`. `horizon: true` (Task 28 part A) defines PK_FIELD_UNBOUNDED under the perspective camera, so the
  water runs past the sheet's edges to the horizon: the brief's "formula water to the horizon". The water covers every
  slot (slot 0, the sheet's default), so the page has one material. Bar 05's `metres` and `absorb` are left out
  (builder): the law reads the surface's light, not the depth's colour, and an absorbing material needs `metres`.
- The material: test/pages/sky's `materials.water({ under })` over one floor tone (ramp position 0, the ground token,
  from a 1 x 1 picture).
- The sun: test/pages/sun's level 0.85 and kelvin 3500 (bars/04's key level; a low sun's kelvin). Its direction is
  builder, from a geometric criterion stated before any reading: straight ahead of the camera (azimuth along +y, the
  camera's forward on the plane), at the elevation whose mirror point on a flat plane lies on the middle row of the far
  third of the plane's rows, so the law's (b) reads the sun's path. The plane's rows are 150 to 599 (450 rows), so the
  far third is rows 150 to 299 and its middle row 225. The middle column's ray at row 225 runs 5.1491 degrees below the
  horizontal (cameraRay at 960 x 600), so the sun's elevation is 5.1491 degrees: `dir: [0, 0.99596, 0.08975]`. Its disc
  then draws at frame (480, 72) (`sunDiscPixel`), in the sky, which no part of the law reads. Part A's report
  (concern 2) is why the glint must be in the far third: the slope spread widens the highlight there, and it also
  blurs the sky's reflection (lights/sky.ts `pkSurroundSpread`), so (b) separates `footprint-dropped` from the honest
  page there.
- `lights.ambient(0.15)` and `lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })`: test/pages/sun's (and
  test/pages/sky's sky).
- The tokens: test/pages/sky's (rig's), light and dark.
- Detail 0.5 (test/pages/sky's, the default), seeds 1 to 3 (bar.json). The time is the relight time the law reads at
  (ctx.ts RELIGHT_T, 2 s); the water is not still (speed 1), so the seeds and the time pick the waves' phases. bar.json's alive window, t 2 to 3.6 s (builder: bar 05's 1.6 s window, starting at the relight time), is where the waves are read moving.
- `?camera=ortho` draws the same call through the ortho camera, where the law reads partial and names the camera.

## What the law reads here (written before any reading)

- The far third: the frame pixels whose ray meets the plane (here past the sheet too, because the water runs to the
  horizon), each with every pixel within FOOT_ERODE (2) px on the same slot, in the third of those rows nearest the
  horizon. Rows 150 to 299 before the erosion.
- (a) is judged by the truth (driver's ruling 2, fixed before the readings under it): each half-pixel shift's change
  minus the 4x reference's change under the same camera turn (half a page pixel is 2 of its pixels), its display
  frames box-averaged 4 x 4 down onto this frame's pixels, over the same far third. The larger of sideways and down.
  A move down carries the sky's vertical gradient near the horizon through the mirror, which the reference carries
  too, so only the alias a missing filter adds is left.
- (b)'s width: bar.json declares the sun path (`footprint: { sunPath: true }`, driver's ruling 3), so the width at
  half height is read and printed here, and on the two faults copied from this page (their bar.json is this one's,
  with their own id and title).
  The width is reported, never judged (the owner's decision, Task 28 part C): it cannot separate footprint-dropped
  (the honest water page reads 0.04769 at its weakest, footprint-dropped 0.005005 at its nearest: inverted;
  scripts/measure.mjs, 30 cells at 26842e3), and (b)'s mean catches that fault with a margin of 3.60 under
  relight.footprintMean (0.012; 3.36 over the weakest honest reading). Known gap (owner ruling): sea-mask-pixel's failure
  under (b) and bar 15's pass are evidenced by the measured record in that threshold's why only, not by a page test here,
  because a bar 15 cell takes about 130 s, past the 120 s page-test cap. The row "(b) reads 16 instants" guards the time
  stepping: 16 per-instant means each of the page and the reference, and the page's spread above 1e-4 (fixed before any
  reading; a loop that skipped the steps gives spread 0).
- The 4x reference: this page opened at 3840 x 2400, dpr 1, its linear luminance box-averaged 4 x 4 down to 960 x 600.
  The water is defined in short-side units, so the reference draws the same waves (a 3840 x 2400 sheet); its footprint is a quarter of the
  page's, so it draws the waves the page fades between 2.5 and 8 px and fades only those under 2.5 px of a quarter
  pixel.
