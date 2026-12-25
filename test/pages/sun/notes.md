# sun test page: builder's values

This page tests `lights.sun` (Phase 4 Task 25): its disc and glow in the visible sky, its light below and at the
horizon, `__paint.sky()`, and the laws the sun declares (`headroom`, and the key's `relief`) or the page lists (`sky`,
whose part (c) is Task 25 part B). It tests the engine and its laws, not a look, and is not held to a pass on every
check. Every value below was chosen before any check read this page. None was changed after a reading. Do not copy
them into a bar.

- The camera (builder, a geometric criterion stated before any reading): `{ kind: "perspective", eye: [0, -0.64941,
  0.13222], target: [0, 0, 0], up: [0, 0, 1], fovY: 60 }`.
  - Why not test/pages/sky's camera (fovY 40): the sun's two test positions are the key's, the declared direction and
    that direction swung 60 degrees about up. At 960 x 600 fovY 40 gives a horizontal field of 60.4 degrees, so two
    directions 60 degrees apart sit on the frame's edges. fovY 60 gives 85.5 degrees: placed 30 degrees either side of
    the camera's forward, both sit inside (columns 799 and 161, row 79, from `sunDiscPixel`).
  - The criterion: the declared sun's glint on a flat face (its mirror point) falls on the sheet's centre row (y 0), and
    the bottom row meets the sheet's near edge (y -0.5). With the sun e = 10 degrees up at azimuth 30 degrees, the
    camera's pitch p has tan p = tan e / cos 30 (p = 11.508 degrees), and the eye's height h solves
    h / tan p - h / tan(p + 30) = 0.5: h = 0.13222, eye y = -h / tan p = -0.64941. Computed with `cameraRay`,
    `hitPlane` and `sheetToPixel` (src/engine/camera.ts) at 960 x 600 before any page reading: the first row whose
    middle ray meets the plane is 194; the sheet's far edge draws at row 255; its near edge at the bottom row; the two
    glints at sheet x +0.375 and -0.375 on y 0.
- The sun (builder): `dir: [0.4924, 0.85287, 0.17365]`, 10 degrees up and 30 degrees right of forward (a low sun, as
  the sea bar's golden hour; the swung test position is 30 degrees left). `level: 0.85`, bars/04-paper-shred's key level
  (a kept bar whose key passes relief; ruling 3). `kelvin: 3500`, a low sun's warm light. `tint` the key's default.
  `disc` the default, 0.27 degrees. Level 0.85 is not above white, so headroom's part (b) is not judged here; the disc
  is above 1.0 by its nature (row (h)).
- The disc's radiance (builder, accepted by the driver; lights/sun.ts `SUN_DISC_GAIN`): 1024 x S, where S is the light
  a white face square to the sun gets. A real disc is pi / Omega x S, about 45 000 x S at 0.27 degrees, which overflows
  binary16's largest finite value, 65504, so the RGBA16F linear target would hold Inf. 1024 is the largest power of two
  that keeps a level-4 sun (test/pages/headroom's level) at the key's lowest reference (0.2) finite at twice its level,
  as the headroom law draws it: 1024 x (4 / 0.2) x 2 = 40960, under 65504; 2048 gives 81920, over it.
- The glow's share, 0.1 (builder, lights/sun.ts `SUN_GLOW.share`): the order of a clear sky's aerosol optical depth at
  550 nm, the share of a sunbeam the low air scatters round the sun.
- The glow's radius, 10 degrees (builder, lights/sun.ts `SUN_GLOW.radius`): about where the aureole round a low sun
  fades into the sky to the eye.
- The relief (ruling 3, cited): `fields.sheet({ warp: 0.45 })` at detail 0.6, bars/04-paper-shred's sheet and detail,
  and `lights.ambient(0.15)`, bars/04's ambient. The matte (`materials.matte({ tone: 0 })`, test/pages/sky's) covers
  every part of the sheet but the strip and the pool, so it carries the reading.
- The sheen strip (builder): slot 2, |x| <= 0.7 and |y| <= 0.06 short-side units, across the sheet through both glints;
  `materials.sheen({ tone: 0.5, roughness: 0.05, anisotropy: 0.1 })`, test/pages/camera's strip (scene.js `SHEEN`).
- The pool (builder): test/pages/sky's still pool (`fields.water({ waves: 6, speed: 0, depth: 0, floor: 1.0 })`,
  `materials.water({ under })` over the ground token's tone), in a small box, slot 1: x -0.6 to -0.3, y 0.12 to 0.4, on
  the sheet, behind the strip and left of the glints. About 5% of the sheet, so the matte carries relief (ruling 3); it
  gives the sky law's part (a) its pool patch.
- The sky: test/pages/sky's, `lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })`, listed last. The tokens are
  test/pages/sky's (test/pages/rig's).
- Bare ground (ruling 1): between the horizon (row 194) and the sheet's far edge (row 255), and beside the sheet's near
  rows, the rays meet the plane beyond the sheet: coverage 0, so headroom's part (c) reads its premultiplied-over path
  on a real page.
- Row (e), the highlight law on the sun, reads test/pages/sun-glint, an ortho page of its own (Task 25 part B round 2):
  the highlight law's camera rule reads partial under any perspective camera, and through the ortho camera a straight-down
  view sees no glint of a sun 10 degrees up on this sheet.
- Seeds 1 to 3 (bar.json). The pool is still and the sheet's warp is seeded.

## Row values (test/pages/sun/sun.test.ts)

Each is builder, set before any reading, with its reason in the test's comment: `EDGE` 2^-20 (the cosine band at the
disc's edge left out of the set comparison), `REL` 2^-10 (half-float rounding plus the float32 maths), `PLACE` 0.5 px
(half the pixel grid's step), the dome column 300, rows 5 to 184 (left of the declared sun's glow, above the horizon).
